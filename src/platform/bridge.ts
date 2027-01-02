import type {
  EncodingId,
  FileOpenResult,
  FileOperationResult,
  LineEnding,
  RecoverySnapshot,
} from '../types.ts';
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
  method: 'fs_access' | 'download';
}

export interface ExternalCheckResult {
  changed: boolean;
  isDeleted?: boolean;
  mtimeMs?: number;
  rawBytes?: Uint8Array;
}

export interface PlatformBridge {
  openFileDialog(): Promise<FileOperationResult<FileOpenResult[]>>;
  readFilePath(filePath: string): Promise<FileOperationResult<FileOpenResult>>;
  saveFile(payload: SavePayload): Promise<FileOperationResult<SaveSuccess>>;
  saveFileAs(payload: SavePayload): Promise<FileOperationResult<SaveSuccess>>;
  checkExternalChange(
    tabId: string,
    filePath: string | undefined,
    lastKnownMtimeMs: number | undefined
  ): Promise<ExternalCheckResult>;
  saveDocBody(tabId: string, content: string): Promise<void>;
  loadDocBody(tabId: string): Promise<string | undefined>;
  deleteDocBody(tabId: string): Promise<void>;
  writeRecoverySnapshot(snapshot: RecoverySnapshot, maxSnapshots: number): Promise<void>;
  listRecoverySnapshots(): Promise<RecoverySnapshot[]>;
  deleteRecoverySnapshot(snapshotId: string): Promise<void>;
  clearAllLocalData(): Promise<void>;
}

let cachedBridge: PlatformBridge | null = null;

export function getPlatformBridge(): PlatformBridge {
  if (cachedBridge) return cachedBridge;
  cachedBridge = createWebAdapter();
  return cachedBridge;
}
