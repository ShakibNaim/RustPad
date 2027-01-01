import { encodeTextToBytes } from '../features/encoding/encoding.ts';
import type {
  FileOpenResult,
  FileOperationResult,
  RecoverySnapshot,
} from '../types.ts';
import type {
  ExternalCheckResult,
  LaunchPayload,
  PlatformBridge,
  SavePayload,
  SaveSuccess,
  WindowsIntegrationActionResult,
  WindowsIntegrationStatus,
} from './bridge.ts';
import {
  idbClearAll,
  idbDeleteDocBody,
  idbDeleteFileHandle,
  idbDeleteSnapshot,
  idbGetDocBody,
  idbGetFileHandle,
  idbListSnapshots,
  idbPutSnapshot,
  idbSetDocBody,
  idbSetFileHandle,
} from './idb.ts';

interface FsaWritable {
  write: (data: Blob | Uint8Array | BufferSource) => Promise<void>;
  close: () => Promise<void>;
}

interface FsaFileHandle {
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<FsaWritable>;
  queryPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<string>;
  requestPermission?: (opts: { mode: 'read' | 'readwrite' }) => Promise<string>;
}

type WindowWithFsa = Window & {
  showOpenFilePicker?: (opts?: Record<string, unknown>) => Promise<FsaFileHandle[]>;
  showSaveFilePicker?: (opts?: Record<string, unknown>) => Promise<FsaFileHandle>;
};

// In-memory handle map backed by IndexedDB so open files survive page refresh where permitted
const handleCache = new Map<string, FsaFileHandle>();

function triggerHiddenFileInput(): Promise<FileOperationResult<FileOpenResult[]>> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.style.display = 'none';
    let settled = false;

    const cleanup = () => {
      if (input.parentNode) input.parentNode.removeChild(input);
    };

    input.addEventListener('change', async () => {
      settled = true;
      const files = Array.from(input.files ?? []);
      cleanup();
      if (files.length === 0) {
        resolve({ ok: false, errorCode: 'CANCELLED' });
        return;
      }
      try {
        const results: FileOpenResult[] = await Promise.all(
          files.map(async (f) => ({
            title: f.name,
            filePath: `local:${f.name}`,
            rawBytes: new Uint8Array(await f.arrayBuffer()),
            mtimeMs: f.lastModified || Date.now(),
          }))
        );
        resolve({ ok: true, data: results });
      } catch (err) {
        resolve({
          ok: false,
          errorCode: 'IO_ERROR',
          message: err instanceof Error ? err.message : 'Unable to read selected file.',
        });
      }
    });

    window.addEventListener(
      'focus',
      () => {
        setTimeout(() => {
          if (!settled) {
            cleanup();
            resolve({ ok: false, errorCode: 'CANCELLED' });
          }
        }, 400);
      },
      { once: true }
    );

    document.body.appendChild(input);
    input.click();
  });
}

function triggerBlobDownload(bytes: Uint8Array, filename: string): void {
  const safeCopy = new Uint8Array(bytes.length);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy.buffer], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Browser preview adapter — strictly for the sandbox preview environment.
 * Uses IndexedDB for durable large document storage and crash-recovery snapshots,
 * and File System Access API when permitted (with clean upload/download fallback).
 */
export function createWebAdapter(): PlatformBridge {
  const nonWindowsStatus: WindowsIntegrationStatus = {
    supported: false,
    edition: 'non-windows',
    ownerKind: null,
    ownerExePath: null,
    ownedByCurrentExe: false,
    appRegistered: false,
    openWithRegistered: false,
    contextMenuRegistered: false,
    newTextDocRegistered: false,
    explorerLaunchReady: false,
    registeredExtensionsCount: 0,
    supportedExtensions: [],
    ledgerInProgress: false,
    ledgerSchemaValid: true,
    autoUpdaterEnabled: false,
    appVersion: '0.2.2',
  };

  return {
    runtime: 'web-preview',

    async takeLaunchPayload(): Promise<LaunchPayload> {
      return { files: [], errors: [] };
    },

    onLaunchQueueUpdated(): () => void {
      return () => {};
    },

    async getWindowsIntegrationStatus(): Promise<WindowsIntegrationStatus> {
      return nonWindowsStatus;
    },

    async repairWindowsIntegration(): Promise<WindowsIntegrationActionResult> {
      return {
        ok: false,
        message: 'Windows integration is only available in the Windows 11 desktop build.',
        status: nonWindowsStatus,
      };
    },

    async removeWindowsIntegration(): Promise<WindowsIntegrationActionResult> {
      return {
        ok: false,
        message: 'Windows integration is only available in the Windows 11 desktop build.',
        status: nonWindowsStatus,
      };
    },

    async openWindowsDefaultApps(): Promise<{ ok: boolean; message?: string }> {
      return {
        ok: false,
        message: 'Windows Default Apps is only available in the Windows 11 desktop build.',
      };
    },

    async openFileDialog(): Promise<FileOperationResult<FileOpenResult[]>> {
      const win = window as WindowWithFsa;
      if (typeof win.showOpenFilePicker === 'function') {
        try {
          const handles = await win.showOpenFilePicker({ multiple: true });
          const results: FileOpenResult[] = [];
          for (const handle of handles) {
            const file = await handle.getFile();
            const handleKey = `fsa:${file.name}:${file.size}:${file.lastModified}`;
            handleCache.set(handleKey, handle);
            await idbSetFileHandle(handleKey, handle);
            results.push({
              title: file.name,
              filePath: handleKey,
              rawBytes: new Uint8Array(await file.arrayBuffer()),
              mtimeMs: file.lastModified || Date.now(),
            });
          }
          return { ok: true, data: results };
        } catch (err) {
          const name = err instanceof Error ? err.name : '';
          if (name === 'AbortError') return { ok: false, errorCode: 'CANCELLED' };
          // SecurityError inside cross-origin iframes -> gracefully fall back to <input type="file">
          return triggerHiddenFileInput();
        }
      }
      return triggerHiddenFileInput();
    },

    async readFilePath(filePath: string): Promise<FileOperationResult<FileOpenResult>> {
      let handle = handleCache.get(filePath);
      if (!handle) {
        handle = (await idbGetFileHandle(filePath)) as FsaFileHandle | undefined;
        if (handle) handleCache.set(filePath, handle);
      }
      if (!handle) {
        return {
          ok: false,
          errorCode: 'NOT_FOUND',
          message: 'File handle unavailable in browser preview. Re-open the file manually.',
        };
      }
      try {
        if (handle.queryPermission && handle.requestPermission) {
          let perm = await handle.queryPermission({ mode: 'read' });
          if (perm !== 'granted') perm = await handle.requestPermission({ mode: 'read' });
          if (perm !== 'granted') {
            return { ok: false, errorCode: 'ACCESS_DENIED', message: 'Read permission denied.' };
          }
        }
        const file = await handle.getFile();
        return {
          ok: true,
          data: {
            title: file.name,
            filePath,
            rawBytes: new Uint8Array(await file.arrayBuffer()),
            mtimeMs: file.lastModified || Date.now(),
          },
        };
      } catch (err) {
        return {
          ok: false,
          errorCode: 'IO_ERROR',
          message: err instanceof Error ? err.message : 'Unable to read file.',
        };
      }
    },

    async saveFile(payload: SavePayload): Promise<FileOperationResult<SaveSuccess>> {
      const bytes = encodeTextToBytes(payload.content, payload.encoding, payload.lineEnding);
      const handle =
        payload.filePath
          ? handleCache.get(payload.filePath) ??
            ((await idbGetFileHandle(payload.filePath)) as FsaFileHandle | undefined)
          : undefined;

      if (handle && payload.filePath) {
        try {
          if (handle.queryPermission && handle.requestPermission) {
            let perm = await handle.queryPermission({ mode: 'readwrite' });
            if (perm !== 'granted') perm = await handle.requestPermission({ mode: 'readwrite' });
            if (perm !== 'granted') {
              return { ok: false, errorCode: 'ACCESS_DENIED', message: 'Write permission denied.' };
            }
          }
          const writable = await handle.createWritable();
          const safeCopy = new Uint8Array(bytes.length);
          safeCopy.set(bytes);
          await writable.write(safeCopy.buffer);
          await writable.close();
          const file = await handle.getFile();
          return {
            ok: true,
            data: {
              title: file.name,
              filePath: payload.filePath,
              mtimeMs: file.lastModified || Date.now(),
              bytesWritten: bytes.byteLength,
              method: 'fs_access',
            },
          };
        } catch (err) {
          return {
            ok: false,
            errorCode: 'IO_ERROR',
            message: err instanceof Error ? err.message : 'Failed to write file.',
          };
        }
      }

      // No direct handle — invoke Save As / Download fallback
      if (payload.filePath && payload.filePath.startsWith('local:')) {
        triggerBlobDownload(bytes, payload.title);
        return {
          ok: true,
          data: {
            title: payload.title,
            filePath: payload.filePath,
            mtimeMs: Date.now(),
            bytesWritten: bytes.byteLength,
            method: 'download',
          },
        };
      }
      return this.saveFileAs(payload);
    },

    async saveFileAs(payload: SavePayload): Promise<FileOperationResult<SaveSuccess>> {
      const bytes = encodeTextToBytes(payload.content, payload.encoding, payload.lineEnding);
      const win = window as WindowWithFsa;
      if (typeof win.showSaveFilePicker === 'function') {
        try {
          const handle = await win.showSaveFilePicker({ suggestedName: payload.title });
          const writable = await handle.createWritable();
          const safeCopy = new Uint8Array(bytes.length);
          safeCopy.set(bytes);
          await writable.write(safeCopy.buffer);
          await writable.close();
          const file = await handle.getFile();
          const handleKey = `fsa:${file.name}:${Date.now()}`;
          handleCache.set(handleKey, handle);
          await idbSetFileHandle(handleKey, handle);
          return {
            ok: true,
            data: {
              title: file.name,
              filePath: handleKey,
              mtimeMs: file.lastModified || Date.now(),
              bytesWritten: bytes.byteLength,
              method: 'fs_access',
            },
          };
        } catch (err) {
          const name = err instanceof Error ? err.name : '';
          if (name === 'AbortError') return { ok: false, errorCode: 'CANCELLED' };
          // Fall through to Blob download inside restricted iframes
        }
      }
      triggerBlobDownload(bytes, payload.title);
      return {
        ok: true,
        data: {
          title: payload.title,
          filePath: payload.filePath ?? `local:${payload.title}`,
          mtimeMs: Date.now(),
          bytesWritten: bytes.byteLength,
          method: 'download',
        },
      };
    },

    async checkExternalChange(
      _tabId: string,
      filePath: string | undefined,
      lastKnownMtimeMs: number | undefined
    ): Promise<ExternalCheckResult> {
      if (!filePath || !filePath.startsWith('fsa:')) return { changed: false };
      const handle =
        handleCache.get(filePath) ??
        ((await idbGetFileHandle(filePath)) as FsaFileHandle | undefined);
      if (!handle) return { changed: false };
      try {
        if (handle.queryPermission && (await handle.queryPermission({ mode: 'read' })) !== 'granted') {
          return { changed: false };
        }
        const file = await handle.getFile();
        if (lastKnownMtimeMs && file.lastModified > lastKnownMtimeMs) {
          return {
            changed: true,
            mtimeMs: file.lastModified,
            rawBytes: new Uint8Array(await file.arrayBuffer()),
          };
        }
      } catch {
        return { changed: true, isDeleted: true };
      }
      return { changed: false };
    },

    async watchFile(): Promise<void> {
      // Browser preview checks on window focus instead of native OS watchers
    },

    async unwatchFile(tabId: string): Promise<void> {
      await idbDeleteFileHandle(tabId);
    },

    async saveDocBody(tabId: string, content: string): Promise<void> {
      await idbSetDocBody(tabId, content);
    },

    async loadDocBody(tabId: string): Promise<string | undefined> {
      return idbGetDocBody(tabId);
    },

    async deleteDocBody(tabId: string): Promise<void> {
      await idbDeleteDocBody(tabId);
    },

    async writeRecoverySnapshot(
      snapshot: RecoverySnapshot,
      maxSnapshots: number
    ): Promise<void> {
      await idbPutSnapshot(snapshot);
      // Enforce bounded retention cleanup
      const all = await idbListSnapshots();
      if (all.length > maxSnapshots) {
        const sorted = [...all].sort((a, b) => a.savedAt - b.savedAt);
        const overflow = sorted.slice(0, all.length - maxSnapshots);
        await Promise.all(overflow.map((s) => idbDeleteSnapshot(s.snapshotId)));
      }
    },

    async listRecoverySnapshots(): Promise<RecoverySnapshot[]> {
      return idbListSnapshots();
    },

    async deleteRecoverySnapshot(snapshotId: string): Promise<void> {
      await idbDeleteSnapshot(snapshotId);
    },

    async clearAllLocalData(): Promise<void> {
      handleCache.clear();
      await idbClearAll();
    },
  };
}
