import type {
  EncodingId,
  FileOpenResult,
  FileOperationResult,
  LineEnding,
  RecoverySnapshot,
} from '../types.ts';
import { createTauriAdapter } from './tauriAdapter.ts';
import { createWebAdapter } from './webAdapter.ts';

export interface SavePayload {
  tabId: string;
  title: string;
  filePath?: string;
  content: string;
  encoding: EncodingId;
  lineEnding: LineEnding;
  expectedDiskMtimeMs?: number;
}

export interface SaveSuccess {
  title: string;
  filePath?: string;
  mtimeMs: number;
  bytesWritten: number;
  method: 'tauri_atomic' | 'fs_access' | 'download';
}

export interface ExternalCheckResult {
  changed: boolean;
  isDeleted?: boolean;
  mtimeMs?: number;
  rawBytes?: Uint8Array;
}

export interface PlatformBridge {
  readonly runtime: 'tauri' | 'web-preview';
  openFileDialog(): Promise<FileOperationResult<FileOpenResult[]>>;
  readFilePath(filePath: string): Promise<FileOperationResult<FileOpenResult>>;
  saveFile(payload: SavePayload): Promise<FileOperationResult<SaveSuccess>>;
  saveFileAs(payload: SavePayload): Promise<FileOperationResult<SaveSuccess>>;
  checkExternalChange(
    tabId: string,
    filePath: string | undefined,
    lastKnownMtimeMs: number | undefined
  ): Promise<ExternalCheckResult>;
  watchFile(tabId: string, filePath: string): Promise<void>;
  unwatchFile(tabId: string): Promise<void>;
  saveDocBody(tabId: string, content: string): Promise<void>;
  loadDocBody(tabId: string): Promise<string | undefined>;
  deleteDocBody(tabId: string): Promise<void>;
  writeRecoverySnapshot(snapshot: RecoverySnapshot, maxSnapshots: number): Promise<void>;
  listRecoverySnapshots(): Promise<RecoverySnapshot[]>;
  deleteRecoverySnapshot(snapshotId: string): Promise<void>;
  clearAllLocalData(): Promise<void>;
}

interface TauriInternals {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { __TAURI_INTERNALS__?: TauriInternals };
  return typeof w.__TAURI_INTERNALS__?.invoke === 'function';
}

let cachedBridge: PlatformBridge | null = null;

export function getPlatformBridge(): PlatformBridge {
  if (cachedBridge) return cachedBridge;
  cachedBridge = isTauriRuntime() ? createTauriAdapter() : createWebAdapter();
  return cachedBridge;
}
