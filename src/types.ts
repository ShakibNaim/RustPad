export type LineEnding = 'CRLF' | 'LF' | 'CR';
export type EncodingId = 'utf-8' | 'utf-8-bom' | 'utf-16le' | 'ansi';
export type EncodingConfidence = 'exact' | 'ambiguous';
export type MarkdownViewMode = 'raw' | 'formatted';
export type LineNumbersPolicy = 'auto' | 'on' | 'off';
export type SpellcheckPolicy = 'smart' | 'on' | 'off';
export type StartupBehavior = 'restore' | 'new';

export type LanguageId =
  | 'plaintext'
  | 'rust'
  | 'typescript'
  | 'javascript'
  | 'jsx'
  | 'tsx'
  | 'python'
  | 'json'
  | 'toml'
  | 'yaml'
  | 'html'
  | 'css'
  | 'sql'
  | 'c'
  | 'cpp'
  | 'csharp'
  | 'go'
  | 'java'
  | 'bash'
  | 'powershell'
  | 'markdown'
  | 'xml'
  | 'ini'
  | 'diff'
  | 'log';

export interface LanguageMeta {
  id: LanguageId;
  label: string;
  extensions: string[];
  isCodeOrMarkup: boolean;
  allowSpellcheck: boolean;
}

export interface TabCursor {
  anchor: number;
  head: number;
}

export interface TabDocument {
  id: string;
  title: string;
  /** Canonical path on desktop (Tauri) or display path/handle key in preview */
  filePath?: string;
  /** Monotonic counter incremented on every edit or save to prevent stale recovery overwrites */
  docGeneration: number;
  /** Whether the buffer currently differs from savedContentHash */
  isDirty: boolean;
  /** Hash of the last successfully saved/opened content */
  savedContentHash: string;
  /** Last known disk modification timestamp (ms) for external-change checks */
  diskMtimeMs?: number;
  /** Last known disk content hash for external-change checks */
  diskContentHash?: string;
  /** Language selection; 'auto' detects from filename/content */
  languageId: LanguageId | 'auto';
  /** Resolved active language */
  resolvedLanguage: LanguageId;
  /** Detected or user-chosen encoding */
  encoding: EncodingId;
  /** Exact vs ambiguous legacy decoding */
  encodingConfidence: EncodingConfidence;
  /** Raw bytes preserved when legacy encoding is ambiguous until user confirms */
  pendingRawBytes?: Uint8Array;
  /** Detected line ending format */
  lineEnding: LineEnding;
  /** Whether original file contained mixed line endings */
  hasMixedLineEndings?: boolean;
  /** Markdown Raw vs Formatted preview state */
  markdownView: MarkdownViewMode;
  /** Saved cursor position for restoration */
  cursor: TabCursor;
  /** Saved vertical scroll offset for restoration */
  scrollTop: number;
  /** Timestamp of last edit */
  updatedAt: number;
  /** True when user opted to keep highlighting enabled despite exceeding processing budget */
  forceHighlight?: boolean;
  /** True when editor fell back to lightweight plain-text mode due to budget/long line */
  budgetFallbackReason?: string;
  /** Active recovery snapshot id */
  snapshotId?: string;
  /** Initial content loaded when mounting or reloading editor (kept outside hot React keystroke state) */
  initialContent: string;
  /** Increment to force CodeMirror to reload initialContent (e.g., on disk reload / recovery restore) */
  contentVersion: number;
  /** Optional read-only flag when file permissions deny editing/saving */
  readOnly?: boolean;
}

export interface EditorSettings {
  fontFamily: string;
  fontSize: number;
  fontWeight: 400 | 500;
  lineHeight: number;
  tabSize: 2 | 4 | 8;
  indentWithSpaces: boolean;
  wordWrap: boolean;
  lineNumbers: LineNumbersPolicy;
  showStatusBar: boolean;
  showMarkdownToolbar: boolean;
  spellcheck: SpellcheckPolicy;
  startupBehavior: StartupBehavior;
  defaultEncoding: EncodingId;
  defaultLineEnding: LineEnding;
  zoomPercent: number;
  recoveryEnabled: boolean;
  recoveryDebounceMs: number;
  recoveryMaxSnapshots: number;
  /** Max file size (bytes) before auto-switching syntax highlighting to lightweight plain-text fallback */
  highlightSizeBudgetBytes: number;
  /** Max single line length (chars) before auto-disabling per-line syntax highlighting */
  longLineBudgetChars: number;
  /** Max file size (bytes) for automatic live match counting without explicit search submit */
  liveSearchBudgetBytes: number;
}

export const DEFAULT_SETTINGS: EditorSettings = {
  fontFamily: 'JetBrains Mono',
  fontSize: 13.5,
  fontWeight: 400,
  lineHeight: 1.58,
  tabSize: 4,
  indentWithSpaces: true,
  wordWrap: false,
  lineNumbers: 'auto',
  showStatusBar: true,
  showMarkdownToolbar: true,
  spellcheck: 'smart',
  startupBehavior: 'restore',
  defaultEncoding: 'utf-8',
  defaultLineEnding: 'CRLF',
  zoomPercent: 100,
  recoveryEnabled: true,
  recoveryDebounceMs: 1200,
  recoveryMaxSnapshots: 25,
  highlightSizeBudgetBytes: 5 * 1024 * 1024, // 5 MB
  longLineBudgetChars: 12000,
  liveSearchBudgetBytes: 2 * 1024 * 1024, // 2 MB
};

export interface RecentFileEntry {
  id: string;
  title: string;
  filePath: string;
  language: LanguageId;
  sizeBytes: number;
  lastOpenedAt: number;
}

export interface RecoverySnapshot {
  snapshotId: string;
  tabId: string;
  title: string;
  filePath?: string;
  /** Monotonic generation counter when snapshot was written */
  docGeneration: number;
  /** Content hash of the last successfully saved disk version at snapshot time */
  savedContentHash: string;
  /** Content hash of the snapshot body itself */
  snapshotContentHash: string;
  content: string;
  encoding: EncodingId;
  lineEnding: LineEnding;
  languageId: LanguageId | 'auto';
  cursor: TabCursor;
  scrollTop: number;
  isDirty: boolean;
  savedAt: number;
}

export interface ExternalChangeNotice {
  tabId: string;
  title: string;
  filePath?: string;
  diskContent: string;
  diskContentHash: string;
  diskMtimeMs: number;
  encoding: EncodingId;
  lineEnding: LineEnding;
  isDeleted?: boolean;
}

export interface FileOpenResult {
  title: string;
  filePath?: string;
  rawBytes: Uint8Array;
  mtimeMs: number;
  readOnly?: boolean;
}

export type FileErrorCode =
  | 'ACCESS_DENIED'
  | 'NOT_FOUND'
  | 'FILE_LOCKED'
  | 'DISK_FULL'
  | 'INVALID_PATH'
  | 'CANCELLED'
  | 'IO_ERROR';

export interface FileOperationResult<T = void> {
  ok: boolean;
  data?: T;
  errorCode?: FileErrorCode;
  message?: string;
}

export interface EditorLiveMetrics {
  line: number;
  col: number;
  totalLines: number;
  totalChars: number;
  selectedChars: number;
  selectedLines: number;
  wordCount: number;
}

export interface ToastMessage {
  id: string;
  kind: 'info' | 'warn' | 'error' | 'ok';
  text: string;
  detail?: string;
}

export interface PersistedSessionIndex {
  version: number;
  activeTabId: string | null;
  cleanShutdown: boolean;
  tabs: Array<{
    id: string;
    title: string;
    filePath?: string;
    docGeneration: number;
    isDirty: boolean;
    savedContentHash: string;
    diskMtimeMs?: number;
    diskContentHash?: string;
    languageId: LanguageId | 'auto';
    encoding: EncodingId;
    encodingConfidence: EncodingConfidence;
    lineEnding: LineEnding;
    markdownView: MarkdownViewMode;
    cursor: TabCursor;
    scrollTop: number;
    updatedAt: number;
    readOnly?: boolean;
  }>;
}
