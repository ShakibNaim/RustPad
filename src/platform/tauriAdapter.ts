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

type InvokeFn = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

function getInvoke(): InvokeFn {
  const w = window as unknown as {
    __TAURI_INTERNALS__: { invoke: InvokeFn };
  };
  return w.__TAURI_INTERNALS__.invoke;
}

interface RustFileOpenDto {
  title: string;
  file_path: string;
  raw_bytes: number[];
  mtime_ms: number;
  read_only: boolean;
}

interface RustSaveDto {
  title: string;
  file_path: string;
  mtime_ms: number;
  bytes_written: number;
}

interface RustLaunchPayloadDto {
  files: RustFileOpenDto[];
  errors: { path: string; message: string }[];
}

interface RustWinStatusDto {
  supported: boolean;
  edition: 'installer' | 'portable' | 'non-windows';
  owner_kind: string | null;
  owner_exe_path: string | null;
  owned_by_current_exe: boolean;
  app_registered: boolean;
  open_with_registered: boolean;
  context_menu_registered: boolean;
  new_text_doc_registered: boolean;
  explorer_launch_ready: boolean;
  registered_extensions_count: number;
  supported_extensions: string[];
  ledger_in_progress: boolean;
  ledger_schema_valid: boolean;
  auto_updater_enabled: boolean;
  app_version: string;
}

interface RustWinActionResultDto {
  ok: boolean;
  message: string;
  status: RustWinStatusDto;
}

function mapWinStatus(dto: RustWinStatusDto): WindowsIntegrationStatus {
  return {
    supported: dto.supported,
    edition: dto.edition,
    ownerKind: dto.owner_kind,
    ownerExePath: dto.owner_exe_path,
    ownedByCurrentExe: dto.owned_by_current_exe,
    appRegistered: dto.app_registered,
    openWithRegistered: dto.open_with_registered,
    contextMenuRegistered: dto.context_menu_registered,
    newTextDocRegistered: dto.new_text_doc_registered,
    explorerLaunchReady: dto.explorer_launch_ready,
    registeredExtensionsCount: dto.registered_extensions_count,
    supportedExtensions: dto.supported_extensions,
    ledgerInProgress: dto.ledger_in_progress,
    ledgerSchemaValid: dto.ledger_schema_valid,
    autoUpdaterEnabled: dto.auto_updater_enabled,
    appVersion: dto.app_version,
  };
}

/**
 * Native Tauri 2 adapter — routes all privileged file, encoding, atomic save,
 * recovery snapshot, single-instance queue, and Windows integration commands into Rust.
 */
export function createTauriAdapter(): PlatformBridge {
  return {
    runtime: 'tauri',

    async takeLaunchPayload(): Promise<LaunchPayload> {
      try {
        const invoke = getInvoke();
        const res = await invoke<RustLaunchPayloadDto>('take_launch_payload');
        return {
          files: (res?.files ?? []).map((f) => ({
            title: f.title,
            filePath: f.file_path,
            rawBytes: new Uint8Array(f.raw_bytes),
            mtimeMs: f.mtime_ms,
            readOnly: f.read_only,
          })),
          errors: res?.errors ?? [],
        };
      } catch {
        return { files: [], errors: [] };
      }
    },

    onLaunchQueueUpdated(callback: () => void): () => void {
      const w = window as unknown as {
        __TAURI_INTERNALS__?: {
          transformCallback?: (cb: () => void, once?: boolean) => number;
          unregisterCallback?: (id: number) => void;
          invoke: InvokeFn;
        };
      };
      const internals = w.__TAURI_INTERNALS__;
      if (!internals?.transformCallback) return () => {};
      let active = true;
      let unlistenId: number | null = null;
      const handlerId = internals.transformCallback(() => {
        if (active) callback();
      }, false);
      void internals
        .invoke<number>('plugin:event|listen', {
          event: 'rustpad://launch-queue-updated',
          target: { kind: 'Any' },
          handler: handlerId,
        })
        .then((id) => {
          if (active) {
            unlistenId = id;
          } else {
            void internals.invoke('plugin:event|unlisten', {
              event: 'rustpad://launch-queue-updated',
              eventId: id,
            });
          }
        })
        .catch(() => {
          // Non-fatal fallback: cold-start drain still works
        });
      return () => {
        active = false;
        if (unlistenId !== null) {
          void internals.invoke('plugin:event|unlisten', {
            event: 'rustpad://launch-queue-updated',
            eventId: unlistenId,
          });
        }
        internals.unregisterCallback?.(handlerId);
      };
    },

    async getWindowsIntegrationStatus(): Promise<WindowsIntegrationStatus> {
      const dto = await getInvoke()<RustWinStatusDto>('get_windows_integration_status');
      return mapWinStatus(dto);
    },

    async repairWindowsIntegration(
      confirmPortableOverride: boolean
    ): Promise<WindowsIntegrationActionResult> {
      const res = await getInvoke()<RustWinActionResultDto>('repair_windows_integration', {
        confirmPortableOverride,
      });
      return {
        ok: res.ok,
        message: res.message,
        status: mapWinStatus(res.status),
      };
    },

    async removeWindowsIntegration(): Promise<WindowsIntegrationActionResult> {
      const res = await getInvoke()<RustWinActionResultDto>('remove_windows_integration');
      return {
        ok: res.ok,
        message: res.message,
        status: mapWinStatus(res.status),
      };
    },

    async openWindowsDefaultApps(): Promise<{ ok: boolean; message?: string }> {
      try {
        await getInvoke()('open_windows_default_apps');
        return { ok: true };
      } catch (err) {
        return { ok: false, message: String(err ?? 'Could not open Windows Default Apps.') };
      }
    },

    async openFileDialog(): Promise<FileOperationResult<FileOpenResult[]>> {
      try {
        const invoke = getInvoke();
        const files = await invoke<RustFileOpenDto[] | null>('open_file_dialog');
        if (!files || files.length === 0) {
          return { ok: false, errorCode: 'CANCELLED' };
        }
        return {
          ok: true,
          data: files.map((f) => ({
            title: f.title,
            filePath: f.file_path,
            rawBytes: new Uint8Array(f.raw_bytes),
            mtimeMs: f.mtime_ms,
            readOnly: f.read_only,
          })),
        };
      } catch (err) {
        return mapRustError(err);
      }
    },

    async readFilePath(filePath: string): Promise<FileOperationResult<FileOpenResult>> {
      try {
        const invoke = getInvoke();
        const f = await invoke<RustFileOpenDto>('read_file_bytes', { path: filePath });
        return {
          ok: true,
          data: {
            title: f.title,
            filePath: f.file_path,
            rawBytes: new Uint8Array(f.raw_bytes),
            mtimeMs: f.mtime_ms,
            readOnly: f.read_only,
          },
        };
      } catch (err) {
        return mapRustError(err);
      }
    },

    async saveFile(payload: SavePayload): Promise<FileOperationResult<SaveSuccess>> {
      if (!payload.filePath) {
        return this.saveFileAs(payload);
      }
      try {
        const invoke = getInvoke();
        const res = await invoke<RustSaveDto>('save_file_atomic_cmd', {
          request: {
            path: payload.filePath,
            content: payload.content,
            encoding: payload.encoding,
            line_ending: payload.lineEnding,
            expected_mtime_ms: payload.expectedDiskMtimeMs ?? null,
          },
        });
        return {
          ok: true,
          data: {
            title: res.title,
            filePath: res.file_path,
            mtimeMs: res.mtime_ms,
            bytesWritten: res.bytes_written,
            method: 'tauri_atomic',
          },
        };
      } catch (err) {
        return mapRustError(err);
      }
    },

    async saveFileAs(payload: SavePayload): Promise<FileOperationResult<SaveSuccess>> {
      try {
        const invoke = getInvoke();
        const res = await invoke<RustSaveDto | null>('save_file_as_dialog', {
          request: {
            suggested_name: payload.title,
            content: payload.content,
            encoding: payload.encoding,
            line_ending: payload.lineEnding,
          },
        });
        if (!res) return { ok: false, errorCode: 'CANCELLED' };
        return {
          ok: true,
          data: {
            title: res.title,
            filePath: res.file_path,
            mtimeMs: res.mtime_ms,
            bytesWritten: res.bytes_written,
            method: 'tauri_atomic',
          },
        };
      } catch (err) {
        return mapRustError(err);
      }
    },

    async checkExternalChange(
      _tabId: string,
      filePath: string | undefined,
      lastKnownMtimeMs: number | undefined
    ): Promise<ExternalCheckResult> {
      if (!filePath) return { changed: false };
      try {
        const invoke = getInvoke();
        const res = await invoke<{
          changed: boolean;
          is_deleted: boolean;
          mtime_ms?: number;
          raw_bytes?: number[];
        }>('check_file_external_state', {
          path: filePath,
          last_mtime_ms: lastKnownMtimeMs ?? null,
        });
        return {
          changed: res.changed,
          isDeleted: res.is_deleted,
          mtimeMs: res.mtime_ms,
          rawBytes: res.raw_bytes ? new Uint8Array(res.raw_bytes) : undefined,
        };
      } catch {
        return { changed: false };
      }
    },

    async watchFile(tabId: string, filePath: string): Promise<void> {
      try {
        await getInvoke()('watch_file', { tabId, path: filePath });
      } catch {
        // Non-fatal; polling fallback still protects against silent overwrites
      }
    },

    async unwatchFile(tabId: string): Promise<void> {
      try {
        await getInvoke()('unwatch_file', { tabId });
      } catch {
        // Ignore on close
      }
    },

    async saveDocBody(tabId: string, content: string): Promise<void> {
      await getInvoke()('write_doc_cache', { tabId, content });
    },

    async loadDocBody(tabId: string): Promise<string | undefined> {
      const invoke = getInvoke();
      const res = await invoke<string | null>('read_doc_cache', { tabId });
      return res ?? undefined;
    },

    async deleteDocBody(tabId: string): Promise<void> {
      await getInvoke()('delete_doc_cache', { tabId });
    },

    async writeRecoverySnapshot(
      snapshot: RecoverySnapshot,
      maxSnapshots: number
    ): Promise<void> {
      await getInvoke()('write_recovery_snapshot', { snapshot, maxSnapshots });
    },

    async listRecoverySnapshots(): Promise<RecoverySnapshot[]> {
      const invoke = getInvoke();
      return await invoke<RecoverySnapshot[]>('list_recovery_snapshots');
    },

    async deleteRecoverySnapshot(snapshotId: string): Promise<void> {
      await getInvoke()('delete_recovery_snapshot', { snapshotId });
    },

    async clearAllLocalData(): Promise<void> {
      await getInvoke()('clear_recovery_store');
    },
  };
}

function mapRustError<T>(err: unknown): FileOperationResult<T> {
  const msg = String(err ?? 'Unknown file error');
  const lower = msg.toLowerCase();
  if (lower.includes('cancel')) return { ok: false, errorCode: 'CANCELLED' };
  if (lower.includes('permission') || lower.includes('denied')) {
    return { ok: false, errorCode: 'ACCESS_DENIED', message: msg };
  }
  if (lower.includes('not found') || lower.includes('no such file')) {
    return { ok: false, errorCode: 'NOT_FOUND', message: msg };
  }
  if (lower.includes('locked') || lower.includes('in use') || lower.includes('sharing')) {
    return { ok: false, errorCode: 'FILE_LOCKED', message: msg };
  }
  if (lower.includes('space') || lower.includes('disk full')) {
    return { ok: false, errorCode: 'DISK_FULL', message: msg };
  }
  if (lower.includes('invalid path')) {
    return { ok: false, errorCode: 'INVALID_PATH', message: msg };
  }
  return { ok: false, errorCode: 'IO_ERROR', message: msg };
}
