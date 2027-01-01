/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AmbiguousEncodingDialog,
  ExternalChangeDialog,
  GoToLineDialog,
  RecoveryDialog,
  ShortcutsDialog,
  ToastStack,
  UnsavedChangesDialog,
} from './components/Dialogs.tsx';
import { MenuBar } from './components/MenuBar.tsx';
import { StatusBar } from './components/StatusBar.tsx';
import { detectLanguage, getLanguageMeta } from './editor/languages.ts';
import { RustpadEditor, type RustpadEditorHandle } from './editor/RustpadEditor.tsx';
import {
  countMatchesCancellable,
  type SearchOptions,
} from './editor/searchEngine.ts';
import {
  applyLineEnding,
  decodeBytes,
  redecodeRawBytes,
} from './features/encoding/encoding.ts';
import { FindReplaceBar } from './features/find-replace/FindReplaceBar.tsx';
import { MarkdownToolbar } from './features/markdown/MarkdownToolbar.tsx';
import { SafeMarkdownPreview } from './features/markdown/SafeMarkdownPreview.tsx';
import {
  evaluateSnapshotEligibility,
  hashText,
} from './features/recovery/hash.ts';
import { SettingsView } from './features/settings/SettingsView.tsx';
import { TabStrip } from './features/tabs/TabStrip.tsx';
import { getPlatformBridge } from './platform/bridge.ts';
import {
  DEFAULT_SETTINGS,
  type EditorLiveMetrics,
  type EditorSettings,
  type EncodingId,
  type ExternalChangeNotice,
  type LanguageId,
  type LineEnding,
  type PersistedSessionIndex,
  type RecentFileEntry,
  type RecoverySnapshot,
  type TabDocument,
  type ToastMessage,
} from './types.ts';

const SETTINGS_KEY = 'rustpad.settings.v1';
const SESSION_KEY = 'rustpad.session.v1';
const RECENT_KEY = 'rustpad.recent.v1';

const SAMPLE_RUST = `use std::fs::{self, File};
use std::io::{self, Write};
use std::path::Path;

/// Writes content safely via a temp file in the destination directory,
/// flushes to disk, and swaps atomically so interrupted saves never truncate.
pub fn save_file_atomic(target: &Path, bytes: &[u8]) -> io::Result<()> {
    let dir = target.parent().unwrap_or_else(|| Path::new("."));
    let tmp_path = dir.join(format!(
        ".{}.rustpad.tmp",
        target.file_name().and_then(|n| n.to_str()).unwrap_or("buffer")
    ));

    let mut file = File::create(&tmp_path)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);

    fs::rename(&tmp_path, target)
}
`;

const SAMPLE_MARKDOWN = `# Rustpad

Fast, quiet, AI-free Windows 11 Notepad alternative with Graphite Mica dark styling.

## What's ready

- **Tabbed editing** with drag-to-reorder, middle-click close, and dirty confirmation
- **25 languages** lazy-loaded on demand via CodeMirror 6 viewport rendering
- **Atomic save & crash recovery** backed by monotonic generation checks
- **Encoding integrity** for \`UTF-8\`, \`UTF-8 BOM\`, \`UTF-16 LE\`, and ambiguous \`ANSI\`

| Shortcut | Action |
| --- | --- |
| \`Ctrl+N\` / \`Ctrl+W\` | New / Close tab |
| \`Ctrl+F\` / \`Ctrl+H\` | Find / Replace |
| \`Ctrl+G\` | Go to line |
| \`F5\` | Insert Time / Date |
| \`Alt+X\` | Toggle Unicode hex |
| \`Ctrl+}\` | Jump to matching bracket |

Switch between **Raw** and **Formatted** mode using the top-right button or status bar.
`;

function genId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<EditorSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function loadRecent(): RecentFileEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentFileEntry[]) : [];
  } catch {
    return [];
  }
}

function makeTab(params: {
  id?: string;
  title: string;
  content: string;
  filePath?: string;
  languageId?: LanguageId | 'auto';
  encoding?: EncodingId;
  lineEnding?: LineEnding;
  diskMtimeMs?: number;
  readOnly?: boolean;
}): TabDocument {
  const langId = params.languageId ?? 'auto';
  const resolved = langId === 'auto' ? detectLanguage(params.title, params.content) : langId;
  const contentHash = hashText(params.content);
  return {
    id: params.id ?? genId(),
    title: params.title,
    filePath: params.filePath,
    docGeneration: 1,
    isDirty: false,
    savedContentHash: contentHash,
    diskContentHash: params.filePath ? contentHash : undefined,
    diskMtimeMs: params.diskMtimeMs,
    languageId: langId,
    resolvedLanguage: resolved,
    encoding: params.encoding ?? 'utf-8',
    encodingConfidence: 'exact',
    lineEnding: params.lineEnding ?? 'CRLF',
    markdownView: 'raw',
    cursor: { anchor: 0, head: 0 },
    scrollTop: 0,
    updatedAt: Date.now(),
    initialContent: params.content,
    contentVersion: 1,
    readOnly: params.readOnly,
  };
}

function createInitialTabs(settings: EditorSettings): TabDocument[] {
  return [
    makeTab({
      title: 'main.rs',
      content: SAMPLE_RUST,
      encoding: settings.defaultEncoding,
      lineEnding: 'LF',
    }),
    makeTab({
      title: 'notes.md',
      content: SAMPLE_MARKDOWN,
      encoding: settings.defaultEncoding,
      lineEnding: settings.defaultLineEnding,
    }),
    makeTab({
      title: 'Untitled.txt',
      content: '',
      encoding: settings.defaultEncoding,
      lineEnding: settings.defaultLineEnding,
    }),
  ];
}

export default function App() {
  const bridge = useMemo(() => getPlatformBridge(), []);

  const [settings, setSettings] = useState<EditorSettings>(() => loadSettings());
  const [recentFiles, setRecentFiles] = useState<RecentFileEntry[]>(() => loadRecent());
  const [tabs, setTabs] = useState<TabDocument[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [goToOpen, setGoToOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pendingCloseId, setPendingCloseId] = useState<string | null>(null);
  const [encodingModalTabId, setEncodingModalTabId] = useState<string | null>(null);
  const [externalNotice, setExternalNotice] = useState<ExternalChangeNotice | null>(null);
  const [recoveryQueue, setRecoveryQueue] = useState<RecoverySnapshot[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [printText, setPrintText] = useState('');

  // Find & Replace state
  const [findOpen, setFindOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [searchOpts, setSearchOpts] = useState<SearchOptions>({
    query: '',
    caseSensitive: false,
    wholeWord: false,
    regex: false,
  });
  const [replaceText, setReplaceText] = useState('');
  const [matchCount, setMatchCount] = useState(0);
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const [matchCapped, setMatchCapped] = useState(false);
  const [matchCounting, setMatchCounting] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const [metrics, setMetrics] = useState<EditorLiveMetrics>({
    line: 1,
    col: 1,
    totalLines: 1,
    totalChars: 0,
    selectedChars: 0,
    selectedLines: 0,
    wordCount: 0,
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const editorRef = useRef<RustpadEditorHandle | null>(null);
  const bodyBuffersRef = useRef<Map<string, string>>(new Map());
  const snapshotTimersRef = useRef<Map<string, number>>(new Map());
  const tabsRef = useRef<TabDocument[]>(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef<string | null>(activeTabId);
  activeTabIdRef.current = activeTabId;
  const settingsRef = useRef<EditorSettings>(settings);
  settingsRef.current = settings;

  const pushToast = useCallback(
    (kind: ToastMessage['kind'], text: string, detail?: string) => {
      const id = genId();
      setToasts((prev) => [...prev.slice(-3), { id, kind, text, detail }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, kind === 'error' ? 5200 : 2800);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const persistSessionIndex = useCallback(
    (nextTabs: TabDocument[], nextActiveId: string | null, cleanShutdown = false) => {
      const index: PersistedSessionIndex = {
        version: 1,
        activeTabId: nextActiveId,
        cleanShutdown,
        tabs: nextTabs.map((t) => ({
          id: t.id,
          title: t.title,
          filePath: t.filePath,
          docGeneration: t.docGeneration,
          isDirty: t.isDirty,
          savedContentHash: t.savedContentHash,
          diskMtimeMs: t.diskMtimeMs,
          diskContentHash: t.diskContentHash,
          languageId: t.languageId,
          encoding: t.encoding,
          encodingConfidence: t.encodingConfidence,
          lineEnding: t.lineEnding,
          markdownView: t.markdownView,
          cursor: t.cursor,
          scrollTop: t.scrollTop,
          updatedAt: t.updatedAt,
          readOnly: t.readOnly,
        })),
      };
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(index));
      } catch {
        // Ignore quota error on tiny index
      }
    },
    []
  );

  // Sync settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore
    }
  }, [settings]);

  // Sync recent files to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(recentFiles.slice(0, 15)));
    } catch {
      // Ignore
    }
  }, [recentFiles]);

  // Hydrate session & detect unclean shutdown / eligible crash-recovery snapshots
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let restoredTabs: TabDocument[] = [];
      let restoredActiveId: string | null = null;
      let wasUnclean = false;

      if (settings.startupBehavior === 'restore') {
        try {
          const raw = localStorage.getItem(SESSION_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as PersistedSessionIndex;
            if (parsed.version === 1 && Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
              wasUnclean = !parsed.cleanShutdown;
              restoredTabs = await Promise.all(
                parsed.tabs.map(async (meta) => {
                  const body = (await bridge.loadDocBody(meta.id)) ?? '';
                  bodyBuffersRef.current.set(meta.id, body);
                  const resolved =
                    meta.languageId === 'auto'
                      ? detectLanguage(meta.title, body)
                      : meta.languageId;
                  return {
                    ...meta,
                    resolvedLanguage: resolved,
                    initialContent: body,
                    contentVersion: 1,
                  };
                })
              );
              restoredActiveId = parsed.activeTabId ?? restoredTabs[0].id;
            }
          }
        } catch {
          restoredTabs = [];
        }
      }

      if (cancelled) return;

      if (restoredTabs.length === 0) {
        const defaults = createInitialTabs(settings);
        for (const t of defaults) {
          bodyBuffersRef.current.set(t.id, t.initialContent);
          await bridge.saveDocBody(t.id, t.initialContent).catch(() => {});
        }
        restoredTabs = defaults;
        restoredActiveId = defaults[0].id;
      }

      setTabs(restoredTabs);
      setActiveTabId(restoredActiveId);
      persistSessionIndex(restoredTabs, restoredActiveId, false);
      setHydrated(true);

      // Check monotonic crash recovery snapshots if previous exit was unclean
      if (settings.recoveryEnabled && wasUnclean) {
        try {
          const snaps = await bridge.listRecoverySnapshots();
          const eligible = snaps.filter((s) => {
            const existing = restoredTabs.find((t) => t.id === s.tabId);
            return evaluateSnapshotEligibility(
              s,
              existing
                ? {
                    docGeneration: existing.docGeneration,
                    savedContentHash: existing.savedContentHash,
                    diskContentHash: existing.diskContentHash,
                  }
                : undefined
            ).eligible;
          });
          if (!cancelled && eligible.length > 0) {
            setRecoveryQueue(eligible);
          }
        } catch {
          // Ignore unreadable snapshot index
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // Run once on initial boot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist index whenever tabs/activeTabId change (metadata only — never hot bodies)
  useEffect(() => {
    if (!hydrated) return;
    persistSessionIndex(tabs, activeTabId, false);
  }, [tabs, activeTabId, hydrated, persistSessionIndex]);

  // Flush clean shutdown flag & active cursor/scroll on unload
  useEffect(() => {
    const handleUnload = () => {
      const curId = activeTabIdRef.current;
      const curSnap = editorRef.current?.getCursorAndScroll();
      const updated = tabsRef.current.map((t) =>
        t.id === curId && curSnap
          ? { ...t, cursor: { anchor: curSnap.anchor, head: curSnap.head }, scrollTop: curSnap.scrollTop }
          : t
      );
      persistSessionIndex(updated, curId, true);
    };
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
    };
  }, [persistSessionIndex]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0] ?? null,
    [tabs, activeTabId]
  );

  // Sync live editor cursor/scroll before switching tabs
  const snapshotActiveCursor = useCallback(() => {
    const curId = activeTabIdRef.current;
    const editor = editorRef.current;
    if (!curId || !editor) return;
    const snap = editor.getCursorAndScroll();
    const content = editor.getContent();
    bodyBuffersRef.current.set(curId, content);
    void bridge.saveDocBody(curId, content).catch(() => {});
    setTabs((prev) =>
      prev.map((t) =>
        t.id === curId
          ? { ...t, cursor: { anchor: snap.anchor, head: snap.head }, scrollTop: snap.scrollTop }
          : t
      )
    );
  }, [bridge]);

  const recordRecent = useCallback((tab: TabDocument, sizeBytes: number) => {
    if (!tab.filePath) return;
    const entry: RecentFileEntry = {
      id: tab.filePath,
      title: tab.title,
      filePath: tab.filePath,
      language: tab.resolvedLanguage,
      sizeBytes,
      lastOpenedAt: Date.now(),
    };
    setRecentFiles((prev) => [entry, ...prev.filter((r) => r.filePath !== entry.filePath)].slice(0, 15));
  }, []);

  const scheduleRecoverySnapshot = useCallback(
    (tabId: string) => {
      const existingTimer = snapshotTimersRef.current.get(tabId);
      if (existingTimer) window.clearTimeout(existingTimer);

      const delay = settingsRef.current.recoveryDebounceMs;
      const timer = window.setTimeout(async () => {
        snapshotTimersRef.current.delete(tabId);
        const tab = tabsRef.current.find((t) => t.id === tabId);
        const content =
          activeTabIdRef.current === tabId && editorRef.current
            ? editorRef.current.getContent()
            : bodyBuffersRef.current.get(tabId) ?? '';
        bodyBuffersRef.current.set(tabId, content);
        await bridge.saveDocBody(tabId, content).catch(() => {});

        if (!tab || !settingsRef.current.recoveryEnabled) return;

        const currentHash = hashText(content);
        const isActuallyDirty = currentHash !== tab.savedContentHash;
        if (!isActuallyDirty) return;

        const snapId = `snap-${tab.id}`;
        const cursor =
          activeTabIdRef.current === tabId && editorRef.current
            ? editorRef.current.getCursorAndScroll()
            : { anchor: tab.cursor.anchor, head: tab.cursor.head, scrollTop: tab.scrollTop };

        const snapshot: RecoverySnapshot = {
          snapshotId: snapId,
          tabId: tab.id,
          title: tab.title,
          filePath: tab.filePath,
          docGeneration: tab.docGeneration,
          savedContentHash: tab.savedContentHash,
          snapshotContentHash: currentHash,
          content,
          encoding: tab.encoding,
          lineEnding: tab.lineEnding,
          languageId: tab.languageId,
          cursor: { anchor: cursor.anchor, head: cursor.head },
          scrollTop: cursor.scrollTop,
          isDirty: true,
          savedAt: Date.now(),
        };
        await bridge
          .writeRecoverySnapshot(snapshot, settingsRef.current.recoveryMaxSnapshots)
          .catch(() => {});
      }, delay);

      snapshotTimersRef.current.set(tabId, timer);
    },
    [bridge]
  );

  const handleContentDirtyChange = useCallback(
    (tabId: string, _isDirtyHint: boolean, _len: number, generationBump: boolean) => {
      const content =
        activeTabIdRef.current === tabId && editorRef.current
          ? editorRef.current.getContent()
          : bodyBuffersRef.current.get(tabId) ?? '';
      bodyBuffersRef.current.set(tabId, content);

      const contentHash = hashText(content);
      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const dirty = contentHash !== t.savedContentHash;
          const nextGen = generationBump ? t.docGeneration + 1 : t.docGeneration;
          if (t.isDirty === dirty && !generationBump) return t;
          return {
            ...t,
            isDirty: dirty,
            docGeneration: nextGen,
            updatedAt: Date.now(),
          };
        })
      );

      scheduleRecoverySnapshot(tabId);
    },
    [scheduleRecoverySnapshot]
  );

  const handleBudgetFallback = useCallback((tabId: string, reason: string | undefined) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === tabId && t.budgetFallbackReason !== reason
          ? { ...t, budgetFallbackReason: reason }
          : t
      )
    );
  }, []);

  const handleSelectTab = useCallback(
    (id: string) => {
      if (settingsOpen) setSettingsOpen(false);
      if (id === activeTabIdRef.current) return;
      snapshotActiveCursor();
      setActiveTabId(id);
    },
    [settingsOpen, snapshotActiveCursor]
  );

  const handleNewTab = useCallback(() => {
    snapshotActiveCursor();
    const existingUntitled = tabsRef.current.filter((t) => /^Untitled(-\d+)?\.txt$/.test(t.title)).length;
    const title = existingUntitled === 0 ? 'Untitled.txt' : `Untitled-${existingUntitled + 1}.txt`;
    const tab = makeTab({
      title,
      content: '',
      encoding: settingsRef.current.defaultEncoding,
      lineEnding: settingsRef.current.defaultLineEnding,
    });
    bodyBuffersRef.current.set(tab.id, '');
    void bridge.saveDocBody(tab.id, '').catch(() => {});
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
    setSettingsOpen(false);
  }, [bridge, snapshotActiveCursor]);

  const openDecodedBytesAsTab = useCallback(
    (params: {
      title: string;
      filePath?: string;
      rawBytes: Uint8Array;
      mtimeMs: number;
      readOnly?: boolean;
    }) => {
      const decoded = decodeBytes(params.rawBytes, settingsRef.current.defaultLineEnding);
      const existing = params.filePath
        ? tabsRef.current.find((t) => t.filePath === params.filePath)
        : undefined;
      if (existing) {
        snapshotActiveCursor();
        setActiveTabId(existing.id);
        setSettingsOpen(false);
        return;
      }

      const contentHash = hashText(decoded.text);
      const resolved = detectLanguage(params.title, decoded.text);
      const tab: TabDocument = {
        id: genId(),
        title: params.title,
        filePath: params.filePath,
        docGeneration: 1,
        isDirty: false,
        savedContentHash: contentHash,
        diskContentHash: contentHash,
        diskMtimeMs: params.mtimeMs,
        languageId: 'auto',
        resolvedLanguage: resolved,
        encoding: decoded.encoding,
        encodingConfidence: decoded.confidence,
        pendingRawBytes: decoded.rawBytes,
        lineEnding: decoded.lineEnding,
        hasMixedLineEndings: decoded.hasMixedLineEndings,
        markdownView: 'raw',
        cursor: { anchor: 0, head: 0 },
        scrollTop: 0,
        updatedAt: Date.now(),
        initialContent: decoded.text,
        contentVersion: 1,
        readOnly: params.readOnly,
      };
      bodyBuffersRef.current.set(tab.id, decoded.text);
      void bridge.saveDocBody(tab.id, decoded.text).catch(() => {});
      if (tab.filePath) {
        void bridge.watchFile(tab.id, tab.filePath);
      }
      setTabs((prev) => [...prev, tab]);
      setActiveTabId(tab.id);
      setSettingsOpen(false);
      recordRecent(tab, params.rawBytes.byteLength);

      if (decoded.confidence === 'ambiguous') {
        setEncodingModalTabId(tab.id);
      }
    },
    [bridge, recordRecent, snapshotActiveCursor]
  );

  const handleOpen = useCallback(async () => {
    const res = await bridge.openFileDialog();
    if (!res.ok) {
      if (res.errorCode !== 'CANCELLED') {
        pushToast('error', 'Unable to open file', res.message);
      }
      return;
    }
    for (const file of res.data ?? []) {
      openDecodedBytesAsTab(file);
    }
  }, [bridge, openDecodedBytesAsTab, pushToast]);

  // Drain cold-start and secondary single-instance launch files in exact order
  useEffect(() => {
    if (!hydrated || bridge.runtime !== 'tauri') return;
    let cancelled = false;
    const drainQueue = () => {
      void bridge.takeLaunchPayload().then((payload) => {
        if (cancelled) return;
        for (const err of payload.errors) {
          const shortName = err.path.split(/[\\/]/).pop() || err.path;
          pushToast('warn', `Could not open ${shortName}`, err.message);
        }
        for (const file of payload.files) {
          const targetKey = file.filePath?.toLowerCase();
          const existing = targetKey
            ? tabsRef.current.find((t) => t.filePath?.toLowerCase() === targetKey)
            : undefined;
          if (existing) {
            handleSelectTab(existing.id);
          } else {
            openDecodedBytesAsTab(file);
          }
        }
      });
    };
    drainQueue();
    const unlisten = bridge.onLaunchQueueUpdated(drainQueue);
    return () => {
      cancelled = true;
      unlisten();
    };
  }, [bridge, handleSelectTab, hydrated, openDecodedBytesAsTab, pushToast]);

  const handleOpenRecent = useCallback(
    async (entry: RecentFileEntry) => {
      const existing = tabsRef.current.find((t) => t.filePath === entry.filePath);
      if (existing) {
        handleSelectTab(existing.id);
        return;
      }
      const res = await bridge.readFilePath(entry.filePath);
      if (!res.ok || !res.data) {
        pushToast('warn', 'Cannot re-open recent file', res.message ?? 'File unavailable.');
        return;
      }
      openDecodedBytesAsTab(res.data);
    },
    [bridge, handleSelectTab, openDecodedBytesAsTab, pushToast]
  );

  const saveTab = useCallback(
    async (tabId: string, forceSaveAs = false): Promise<boolean> => {
      const tab = tabsRef.current.find((t) => t.id === tabId);
      if (!tab) return false;

      if (tab.encodingConfidence === 'ambiguous' && tab.pendingRawBytes) {
        setEncodingModalTabId(tab.id);
        pushToast('warn', 'Confirm encoding before saving', 'Original bytes are preserved safely.');
        return false;
      }

      const content =
        activeTabIdRef.current === tabId && editorRef.current
          ? editorRef.current.getContent()
          : bodyBuffersRef.current.get(tabId) ?? tab.initialContent;

      const payload = {
        tabId: tab.id,
        title: tab.title,
        filePath: forceSaveAs ? undefined : tab.filePath,
        content,
        encoding: tab.encoding,
        lineEnding: tab.lineEnding,
        expectedDiskMtimeMs: tab.diskMtimeMs,
      };

      const res = forceSaveAs
        ? await bridge.saveFileAs(payload)
        : await bridge.saveFile(payload);

      if (!res.ok || !res.data) {
        if (res.errorCode !== 'CANCELLED') {
          pushToast('error', `Failed to save ${tab.title}`, res.message ?? 'Write error.');
        }
        return false;
      }

      const saved = res.data;
      const newHash = hashText(content);
      const nextResolved =
        tab.languageId === 'auto' ? detectLanguage(saved.title, content) : tab.languageId;

      setTabs((prev) =>
        prev.map((t) =>
          t.id === tabId
            ? {
                ...t,
                title: saved.title,
                filePath: saved.filePath,
                isDirty: false,
                docGeneration: t.docGeneration + 1,
                savedContentHash: newHash,
                diskContentHash: newHash,
                diskMtimeMs: saved.mtimeMs,
                resolvedLanguage: nextResolved,
                hasMixedLineEndings: false,
                updatedAt: Date.now(),
              }
            : t
        )
      );

      // Clear recovery snapshot ONLY after verified write success
      await bridge.deleteRecoverySnapshot(`snap-${tab.id}`).catch(() => {});
      recordRecent({ ...tab, title: saved.title, filePath: saved.filePath, resolvedLanguage: nextResolved }, saved.bytesWritten);
      pushToast(
        'ok',
        `Saved ${saved.title}`,
        saved.method === 'download'
          ? 'Downloaded copy (sandbox preview)'
          : saved.method === 'tauri_atomic'
            ? 'Atomic write verified'
            : 'Saved directly to disk'
      );
      return true;
    },
    [bridge, pushToast, recordRecent]
  );

  const handleSaveAll = useCallback(async () => {
    const dirtyTabs = tabsRef.current.filter((t) => t.isDirty);
    if (dirtyTabs.length === 0) {
      pushToast('info', 'All tabs are saved');
      return;
    }
    for (const t of dirtyTabs) {
      await saveTab(t.id, false);
    }
  }, [pushToast, saveTab]);

  const handleRevert = useCallback(async () => {
    const tab = activeTab;
    if (!tab || !tab.filePath) return;
    const res = await bridge.readFilePath(tab.filePath);
    if (!res.ok || !res.data) {
      pushToast('error', 'Revert failed', res.message);
      return;
    }
    const decoded = decodeBytes(res.data.rawBytes, tab.lineEnding);
    const newHash = hashText(decoded.text);
    bodyBuffersRef.current.set(tab.id, decoded.text);
    await bridge.saveDocBody(tab.id, decoded.text).catch(() => {});
    await bridge.deleteRecoverySnapshot(`snap-${tab.id}`).catch(() => {});
    setTabs((prev) =>
      prev.map((t) =>
        t.id === tab.id
          ? {
              ...t,
              initialContent: decoded.text,
              contentVersion: t.contentVersion + 1,
              isDirty: false,
              docGeneration: t.docGeneration + 1,
              savedContentHash: newHash,
              diskContentHash: newHash,
              diskMtimeMs: res.data!.mtimeMs,
              encoding: decoded.encoding,
              encodingConfidence: decoded.confidence,
              pendingRawBytes: decoded.rawBytes,
              lineEnding: decoded.lineEnding,
              hasMixedLineEndings: decoded.hasMixedLineEndings,
            }
          : t
      )
    );
    pushToast('ok', `Reverted ${tab.title}`);
  }, [activeTab, bridge, pushToast]);

  const forceRemoveTab = useCallback(
    (tabId: string) => {
      const pendingTimer = snapshotTimersRef.current.get(tabId);
      if (pendingTimer) {
        window.clearTimeout(pendingTimer);
        snapshotTimersRef.current.delete(tabId);
      }
      bodyBuffersRef.current.delete(tabId);
      void bridge.deleteDocBody(tabId).catch(() => {});
      void bridge.deleteRecoverySnapshot(`snap-${tabId}`).catch(() => {});
      void bridge.unwatchFile(tabId).catch(() => {});

      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        const remaining = prev.filter((t) => t.id !== tabId);
        if (remaining.length === 0) {
          const fresh = makeTab({
            title: 'Untitled.txt',
            content: '',
            encoding: settingsRef.current.defaultEncoding,
            lineEnding: settingsRef.current.defaultLineEnding,
          });
          bodyBuffersRef.current.set(fresh.id, '');
          setActiveTabId(fresh.id);
          return [fresh];
        }
        if (activeTabIdRef.current === tabId) {
          const nextTab = remaining[Math.min(idx, remaining.length - 1)];
          setActiveTabId(nextTab.id);
        }
        return remaining;
      });
    },
    [bridge]
  );

  const requestCloseTab = useCallback(
    (tabId: string) => {
      const tab = tabsRef.current.find((t) => t.id === tabId);
      if (!tab) return;
      if (tab.isDirty) {
        setPendingCloseId(tabId);
      } else {
        forceRemoveTab(tabId);
      }
    },
    [forceRemoveTab]
  );

  const handleCloseOthers = useCallback(
    (keepId: string) => {
      const toClose = tabsRef.current.filter((t) => t.id !== keepId);
      const dirty = toClose.find((t) => t.isDirty);
      if (dirty) {
        setPendingCloseId(dirty.id);
        pushToast('info', 'Unsaved tab found', `Save or discard ${dirty.title} first.`);
        return;
      }
      toClose.forEach((t) => forceRemoveTab(t.id));
    },
    [forceRemoveTab, pushToast]
  );

  const handleCloseToRight = useCallback(
    (id: string) => {
      const idx = tabsRef.current.findIndex((t) => t.id === id);
      if (idx === -1) return;
      const toClose = tabsRef.current.slice(idx + 1);
      const dirty = toClose.find((t) => t.isDirty);
      if (dirty) {
        setPendingCloseId(dirty.id);
        return;
      }
      toClose.forEach((t) => forceRemoveTab(t.id));
    },
    [forceRemoveTab]
  );

  const handleCloseAllTabs = useCallback(() => {
    const dirty = tabsRef.current.find((t) => t.isDirty);
    if (dirty) {
      setPendingCloseId(dirty.id);
      return;
    }
    const fresh = makeTab({
      title: 'Untitled.txt',
      content: '',
      encoding: settingsRef.current.defaultEncoding,
      lineEnding: settingsRef.current.defaultLineEnding,
    });
    for (const t of tabsRef.current) {
      void bridge.deleteDocBody(t.id).catch(() => {});
      void bridge.unwatchFile(t.id).catch(() => {});
    }
    bodyBuffersRef.current.clear();
    bodyBuffersRef.current.set(fresh.id, '');
    setTabs([fresh]);
    setActiveTabId(fresh.id);
  }, [bridge]);

  const handleDuplicateTab = useCallback(
    (id: string) => {
      const src = tabsRef.current.find((t) => t.id === id);
      if (!src) return;
      const content =
        activeTabIdRef.current === id && editorRef.current
          ? editorRef.current.getContent()
          : bodyBuffersRef.current.get(id) ?? src.initialContent;
      const dup = makeTab({
        title: `${src.title} (copy)`,
        content,
        languageId: src.languageId,
        encoding: src.encoding,
        lineEnding: src.lineEnding,
      });
      bodyBuffersRef.current.set(dup.id, content);
      setTabs((prev) => [...prev, dup]);
      setActiveTabId(dup.id);
    },
    []
  );

  const handleReorderTabs = useCallback((sourceId: string, targetId: string) => {
    setTabs((prev) => {
      const srcIdx = prev.findIndex((t) => t.id === sourceId);
      const tgtIdx = prev.findIndex((t) => t.id === targetId);
      if (srcIdx === -1 || tgtIdx === -1 || srcIdx === tgtIdx) return prev;
      const next = [...prev];
      const [moved] = next.splice(srcIdx, 1);
      next.splice(tgtIdx, 0, moved);
      return next;
    });
  }, []);

  // External change check on window focus
  useEffect(() => {
    const onFocus = async () => {
      const tab = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
      if (!tab || !tab.filePath) return;
      const check = await bridge.checkExternalChange(tab.id, tab.filePath, tab.diskMtimeMs);
      if (!check.changed) return;
      if (check.isDeleted) {
        setExternalNotice({
          tabId: tab.id,
          title: tab.title,
          filePath: tab.filePath,
          diskContent: '',
          diskContentHash: '',
          diskMtimeMs: Date.now(),
          encoding: tab.encoding,
          lineEnding: tab.lineEnding,
          isDeleted: true,
        });
        return;
      }
      if (!check.rawBytes) return;
      const decoded = decodeBytes(check.rawBytes, tab.lineEnding);
      const diskHash = hashText(decoded.text);
      if (diskHash === tab.diskContentHash) return;
      setExternalNotice({
        tabId: tab.id,
        title: tab.title,
        filePath: tab.filePath,
        diskContent: decoded.text,
        diskContentHash: diskHash,
        diskMtimeMs: check.mtimeMs ?? Date.now(),
        encoding: decoded.encoding,
        lineEnding: decoded.lineEnding,
      });
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [bridge]);

  // Cancellable Find & Replace synchronization
  useEffect(() => {
    if (!findOpen) {
      editorRef.current?.clearSearchQuery();
      searchAbortRef.current?.abort();
      setMatchCount(0);
      setCurrentMatchIndex(0);
      setSearchError(null);
      setMatchCounting(false);
      return;
    }

    editorRef.current?.applySearchQuery(searchOpts, replaceText);
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    if (!searchOpts.query) {
      setMatchCount(0);
      setCurrentMatchIndex(0);
      setMatchCapped(false);
      setSearchError(null);
      setMatchCounting(false);
      return;
    }

    const content = editorRef.current?.getContent() ?? '';
    const sel = editorRef.current?.getSelection() ?? { from: 0, to: 0 };

    if (content.length > settings.liveSearchBudgetBytes && searchOpts.regex) {
      setSearchError(null);
      setMatchCounting(false);
      setMatchCount(0);
      return;
    }

    setMatchCounting(true);
    const timer = window.setTimeout(() => {
      void countMatchesCancellable(content, searchOpts, sel.from, sel.to, controller.signal).then(
        (res) => {
          if (res.cancelled || controller.signal.aborted) return;
          setMatchCounting(false);
          setMatchCount(res.total);
          setCurrentMatchIndex(res.currentIndex);
          setMatchCapped(res.capped);
          setSearchError(res.error);
        }
      );
    }, 90);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [findOpen, searchOpts, replaceText, activeTabId, settings.liveSearchBudgetBytes]);

  const refreshMatchIndexAfterJump = useCallback(() => {
    if (!searchOpts.query) return;
    const content = editorRef.current?.getContent() ?? '';
    const sel = editorRef.current?.getSelection() ?? { from: 0, to: 0 };
    const controller = new AbortController();
    void countMatchesCancellable(content, searchOpts, sel.from, sel.to, controller.signal).then(
      (res) => {
        if (!res.cancelled) {
          setMatchCount(res.total);
          setCurrentMatchIndex(res.currentIndex);
          setMatchCapped(res.capped);
        }
      }
    );
  }, [searchOpts]);

  const handlePrint = useCallback(() => {
    const content = editorRef.current?.getContent() ?? activeTab?.initialContent ?? '';
    const eolFormatted = activeTab
      ? applyLineEnding(content, activeTab.lineEnding)
      : content;
    setPrintText(eolFormatted);
    requestAnimationFrame(() => window.print());
  }, [activeTab]);

  const updateActiveTab = useCallback((patch: Partial<TabDocument>) => {
    const curId = activeTabIdRef.current;
    if (!curId) return;
    setTabs((prev) => prev.map((t) => (t.id === curId ? { ...t, ...patch } : t)));
  }, []);

  const toggleMarkdownView = useCallback(() => {
    if (!activeTab) return;
    if (activeTab.markdownView === 'raw') {
      snapshotActiveCursor();
      const content = editorRef.current?.getContent() ?? activeTab.initialContent;
      updateActiveTab({ markdownView: 'formatted', initialContent: content });
    } else {
      updateActiveTab({ markdownView: 'raw' });
      requestAnimationFrame(() => editorRef.current?.focus());
    }
  }, [activeTab, snapshotActiveCursor, updateActiveTab]);

  const adjustZoom = useCallback((delta: number) => {
    setSettings((s) => ({
      ...s,
      zoomPercent: Math.max(50, Math.min(300, s.zoomPercent + delta)),
    }));
  }, []);

  // Capture-phase global keyboard shortcut handler (intercepts WebView2-reserved chords!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (ctrl && !e.shiftKey && !e.altKey && key === 'n') {
        e.preventDefault();
        handleNewTab();
        return;
      }
      if (ctrl && !e.shiftKey && !e.altKey && key === 'o') {
        e.preventDefault();
        void handleOpen();
        return;
      }
      if (ctrl && !e.shiftKey && !e.altKey && key === 's') {
        e.preventDefault();
        if (activeTabIdRef.current) void saveTab(activeTabIdRef.current, false);
        return;
      }
      if (ctrl && e.shiftKey && !e.altKey && key === 's') {
        e.preventDefault();
        if (activeTabIdRef.current) void saveTab(activeTabIdRef.current, true);
        return;
      }
      if (ctrl && !e.shiftKey && e.altKey && key === 's') {
        e.preventDefault();
        void handleSaveAll();
        return;
      }
      if (ctrl && !e.shiftKey && !e.altKey && key === 'w') {
        e.preventDefault();
        if (activeTabIdRef.current) requestCloseTab(activeTabIdRef.current);
        return;
      }
      if (ctrl && key === 'tab') {
        e.preventDefault();
        const list = tabsRef.current;
        if (list.length <= 1) return;
        const idx = list.findIndex((t) => t.id === activeTabIdRef.current);
        const nextIdx = e.shiftKey
          ? (idx - 1 + list.length) % list.length
          : (idx + 1) % list.length;
        handleSelectTab(list[nextIdx].id);
        return;
      }
      if (ctrl && !e.shiftKey && !e.altKey && key === 'p') {
        e.preventDefault();
        handlePrint();
        return;
      }
      if (ctrl && !e.shiftKey && !e.altKey && key === 'f') {
        e.preventDefault();
        const sel = editorRef.current?.getSelection().text;
        if (sel && !sel.includes('\n')) {
          setSearchOpts((o) => ({ ...o, query: sel }));
        }
        setFindOpen(true);
        return;
      }
      if (ctrl && !e.shiftKey && !e.altKey && key === 'h') {
        e.preventDefault();
        const sel = editorRef.current?.getSelection().text;
        if (sel && !sel.includes('\n')) {
          setSearchOpts((o) => ({ ...o, query: sel }));
        }
        setFindOpen(true);
        setReplaceOpen(true);
        return;
      }
      if (ctrl && !e.shiftKey && !e.altKey && key === 'g') {
        e.preventDefault();
        setGoToOpen(true);
        return;
      }
      if (e.key === 'F3') {
        e.preventDefault();
        if (!findOpen) setFindOpen(true);
        if (e.shiftKey) editorRef.current?.findPrevMatch();
        else editorRef.current?.findNextMatch();
        refreshMatchIndexAfterJump();
        return;
      }
      if (e.key === 'F5') {
        e.preventDefault();
        editorRef.current?.insertTimestamp();
        return;
      }
      if (ctrl && (e.key === '}' || e.key === ']')) {
        e.preventDefault();
        editorRef.current?.jumpToMatchingBracket();
        return;
      }
      if (!ctrl && e.altKey && key === 'x') {
        e.preventDefault();
        editorRef.current?.toggleUnicodeHex();
        return;
      }
      if (!ctrl && e.altKey && key === 'z') {
        e.preventDefault();
        setSettings((s) => ({ ...s, wordWrap: !s.wordWrap }));
        return;
      }
      if (ctrl && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        adjustZoom(10);
        return;
      }
      if (ctrl && e.key === '-') {
        e.preventDefault();
        adjustZoom(-10);
        return;
      }
      if (ctrl && e.key === '0') {
        e.preventDefault();
        setSettings((s) => ({ ...s, zoomPercent: 100 }));
        return;
      }
      if (ctrl && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
        return;
      }
      // Markdown Ctrl+B / Ctrl+I only when active tab is Markdown raw view
      const curTab = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
      if (ctrl && !e.shiftKey && !e.altKey && curTab?.resolvedLanguage === 'markdown' && curTab.markdownView === 'raw') {
        if (key === 'b') {
          e.preventDefault();
          editorRef.current?.wrapSelection('**', '**', 'bold');
        } else if (key === 'i') {
          e.preventDefault();
          editorRef.current?.wrapSelection('*', '*', 'italic');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    adjustZoom,
    findOpen,
    handleNewTab,
    handleOpen,
    handlePrint,
    handleSaveAll,
    handleSelectTab,
    refreshMatchIndexAfterJump,
    requestCloseTab,
    saveTab,
  ]);

  // Full-window drag & drop local file opening
  const handleWindowDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault();
      if (!dragActive) setDragActive(true);
    }
  };
  const handleWindowDragLeave = (e: React.DragEvent) => {
    if (e.currentTarget === e.target) setDragActive(false);
  };
  const handleWindowDrop = async (e: React.DragEvent) => {
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) {
      setDragActive(false);
      return;
    }
    e.preventDefault();
    setDragActive(false);
    const MAX_DROP_BYTES = 50 * 1024 * 1024;
    for (const file of Array.from(e.dataTransfer.files)) {
      if (file.size > MAX_DROP_BYTES) {
        const mb = (file.size / (1024 * 1024)).toFixed(1);
        pushToast(
          'error',
          `Cannot open ${file.name}`,
          `File is ${mb} MB on disk, exceeding Rustpad v0.2.0's 50 MB on-disk file limit.`
        );
        continue;
      }
      const safeTitle =
        file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '').trim() || 'Untitled.txt';
      const buf = new Uint8Array(await file.arrayBuffer());
      openDecodedBytesAsTab({
        title: safeTitle,
        filePath: `local:${safeTitle}`,
        rawBytes: buf,
        mtimeMs: file.lastModified || Date.now(),
      });
    }
  };

  // Safety dialog preview helpers inside Settings
  const simulateAmbiguousEncoding = () => {
    // Valid Windows-1252 bytes ("Caf\xE9 — \x93smart quotes\x94") that fail strict UTF-8
    const bytes = new Uint8Array([
      0x43, 0x61, 0x66, 0xe9, 0x20, 0x97, 0x20, 0x93, 0x6c, 0x65, 0x67, 0x61,
      0x63, 0x79, 0x20, 0x41, 0x4e, 0x53, 0x49, 0x94, 0x0d, 0x0a, 0x50, 0x72,
      0x69, 0x63, 0x65, 0x3a, 0x20, 0x80, 0x34, 0x32, 0x2e, 0x30, 0x30,
    ]);
    openDecodedBytesAsTab({
      title: 'legacy-sample.txt',
      rawBytes: bytes,
      mtimeMs: Date.now(),
    });
  };

  const simulateExternalChange = () => {
    if (!activeTab) return;
    const current = editorRef.current?.getContent() ?? activeTab.initialContent;
    setExternalNotice({
      tabId: activeTab.id,
      title: activeTab.title,
      filePath: activeTab.filePath,
      diskContent: `${current}\n// Modified externally at ${new Date().toLocaleTimeString()}\n`,
      diskContentHash: hashText(`ext-${Date.now()}`),
      diskMtimeMs: Date.now() + 1000,
      encoding: activeTab.encoding,
      lineEnding: activeTab.lineEnding,
    });
    setSettingsOpen(false);
  };

  const simulateRecoveryCheck = () => {
    const sample: RecoverySnapshot = {
      snapshotId: `demo-snap-${Date.now()}`,
      tabId: genId(),
      title: 'crash-draft.rs',
      docGeneration: 4,
      savedContentHash: '0000000000000000-00000000',
      snapshotContentHash: hashText('fn recovered() { println!("OK"); }'),
      content: 'fn recovered() {\n    // Recovered from monotonic snapshot\n    println!("Zero data loss");\n}\n',
      encoding: 'utf-8',
      lineEnding: 'LF',
      languageId: 'rust',
      cursor: { anchor: 0, head: 0 },
      scrollTop: 0,
      isDirty: true,
      savedAt: Date.now() - 45_000,
    };
    setRecoveryQueue([sample]);
    setSettingsOpen(false);
  };

  const restoreSnapshot = useCallback(
    (snap: RecoverySnapshot) => {
      const tab = makeTab({
        id: snap.tabId,
        title: snap.title,
        filePath: snap.filePath,
        content: snap.content,
        languageId: snap.languageId,
        encoding: snap.encoding,
        lineEnding: snap.lineEnding,
      });
      tab.isDirty = true;
      tab.docGeneration = snap.docGeneration + 1;
      tab.savedContentHash = snap.savedContentHash;
      tab.cursor = snap.cursor;
      tab.scrollTop = snap.scrollTop;
      bodyBuffersRef.current.set(tab.id, snap.content);
      setTabs((prev) => [...prev.filter((t) => t.id !== tab.id), tab]);
      setActiveTabId(tab.id);
      setRecoveryQueue((prev) => prev.filter((s) => s.snapshotId !== snap.snapshotId));
      void bridge.deleteRecoverySnapshot(snap.snapshotId).catch(() => {});
      pushToast('ok', `Recovered ${snap.title}`);
    },
    [bridge, pushToast]
  );

  const pendingCloseTab = pendingCloseId ? tabs.find((t) => t.id === pendingCloseId) : undefined;
  const encodingModalTab = encodingModalTabId
    ? tabs.find((t) => t.id === encodingModalTabId)
    : undefined;
  const isMarkdown = activeTab?.resolvedLanguage === 'markdown';
  const showMdBar =
    Boolean(isMarkdown) && settings.showMarkdownToolbar && !settingsOpen;

  return (
    <div
      className="h-full w-full flex flex-col bg-[#191a1e] text-[#e6e6e8] overflow-hidden relative"
      onDragOver={handleWindowDragOver}
      onDragLeave={handleWindowDragLeave}
      onDrop={handleWindowDrop}
    >
      {/* Print-only mirror matching native Windows 11 Notepad output */}
      <pre className="rp-print-only">{printText}</pre>

      {/* Top tab strip */}
      <TabStrip
        tabs={tabs}
        activeTabId={activeTabId}
        settingsOpen={settingsOpen}
        onSelectTab={handleSelectTab}
        onNewTab={handleNewTab}
        onCloseTab={requestCloseTab}
        onCloseOthers={handleCloseOthers}
        onCloseToRight={handleCloseToRight}
        onDuplicateTab={handleDuplicateTab}
        onReorderTabs={handleReorderTabs}
        onToggleSettings={() => setSettingsOpen((v) => !v)}
        onCopyFileName={(name) => {
          navigator.clipboard?.writeText(name).catch(() => {});
          pushToast('info', 'Copied file name', name);
        }}
      />

      {/* Native-style menu bar */}
      {!settingsOpen && (
        <MenuBar
          settings={settings}
          recentFiles={recentFiles}
          hasFilePath={Boolean(activeTab?.filePath)}
          isMarkdown={Boolean(isMarkdown)}
          markdownFormatted={activeTab?.markdownView === 'formatted'}
          onNewTab={handleNewTab}
          onOpen={() => void handleOpen()}
          onOpenRecent={(entry) => void handleOpenRecent(entry)}
          onClearRecent={() => setRecentFiles([])}
          onSave={() => activeTab && void saveTab(activeTab.id, false)}
          onSaveAs={() => activeTab && void saveTab(activeTab.id, true)}
          onSaveAll={() => void handleSaveAll()}
          onRevert={() => void handleRevert()}
          onCloseTab={() => activeTab && requestCloseTab(activeTab.id)}
          onCloseAllTabs={handleCloseAllTabs}
          onPrint={handlePrint}
          onUndo={() => editorRef.current?.undo()}
          onRedo={() => editorRef.current?.redo()}
          onCut={() => editorRef.current?.cut()}
          onCopy={() => editorRef.current?.copy()}
          onPaste={() => void editorRef.current?.paste()}
          onDelete={() => editorRef.current?.deleteSelection()}
          onFind={() => setFindOpen(true)}
          onFindNext={() => {
            setFindOpen(true);
            editorRef.current?.findNextMatch();
            refreshMatchIndexAfterJump();
          }}
          onFindPrev={() => {
            setFindOpen(true);
            editorRef.current?.findPrevMatch();
            refreshMatchIndexAfterJump();
          }}
          onReplace={() => {
            setFindOpen(true);
            setReplaceOpen(true);
          }}
          onGoToLine={() => setGoToOpen(true)}
          onSelectAll={() => editorRef.current?.selectAll()}
          onTimestamp={() => editorRef.current?.insertTimestamp()}
          onMatchBracket={() => editorRef.current?.jumpToMatchingBracket()}
          onUnicodeHex={() => editorRef.current?.toggleUnicodeHex()}
          onZoomIn={() => adjustZoom(10)}
          onZoomOut={() => adjustZoom(-10)}
          onZoomReset={() => setSettings((s) => ({ ...s, zoomPercent: 100 }))}
          onToggleWordWrap={() => setSettings((s) => ({ ...s, wordWrap: !s.wordWrap }))}
          onToggleStatusBar={() =>
            setSettings((s) => ({ ...s, showStatusBar: !s.showStatusBar }))
          }
          onCycleLineNumbers={() =>
            setSettings((s) => ({
              ...s,
              lineNumbers:
                s.lineNumbers === 'auto'
                  ? 'on'
                  : s.lineNumbers === 'on'
                    ? 'off'
                    : 'auto',
            }))
          }
          onToggleMarkdownView={toggleMarkdownView}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
      )}

      {/* Context-sensitive Markdown formatting strip */}
      {showMdBar && activeTab && (
        <MarkdownToolbar
          viewMode={activeTab.markdownView}
          onToggleViewMode={toggleMarkdownView}
          onBold={() => editorRef.current?.wrapSelection('**', '**', 'bold')}
          onItalic={() => editorRef.current?.wrapSelection('*', '*', 'italic')}
          onStrikethrough={() => editorRef.current?.wrapSelection('~~', '~~', 'text')}
          onHeading={(lvl) => editorRef.current?.prefixSelectedLines(`${'#'.repeat(lvl)} `)}
          onBulletList={() => editorRef.current?.prefixSelectedLines('- ')}
          onNumberedList={() => editorRef.current?.prefixSelectedLines((i) => `${i + 1}. `)}
          onInlineCode={() => editorRef.current?.wrapSelection('`', '`', 'code')}
          onCodeBlock={() => editorRef.current?.wrapSelection('\n```\n', '\n```\n', 'code')}
          onLink={() => editorRef.current?.wrapSelection('[', '](https://example.com)', 'link text')}
          onInsertTable={() =>
            editorRef.current?.insertText(
              '\n| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Value 1 | Value 2 | Value 3 |\n'
            )
          }
          onClearFormatting={() => editorRef.current?.clearMarkdownFormatting()}
        />
      )}

      {/* Main viewport */}
      <main className="flex-1 min-h-0 relative overflow-hidden">
        {settingsOpen ? (
          <SettingsView
            settings={settings}
            runtime={bridge.runtime}
            bridge={bridge}
            onNotify={(kind, title, detail) =>
              pushToast(kind === 'info' ? 'ok' : kind, title, detail)
            }
            onUpdate={(patch) => setSettings((s) => ({ ...s, ...patch }))}
            onResetSettings={() => {
              setSettings({ ...DEFAULT_SETTINGS });
              pushToast('ok', 'Preferences restored to defaults');
            }}
            onClearSession={async () => {
              await bridge.clearAllLocalData().catch(() => {});
              localStorage.removeItem(SESSION_KEY);
              localStorage.removeItem(RECENT_KEY);
              setRecentFiles([]);
              const defaults = createInitialTabs(settings);
              bodyBuffersRef.current.clear();
              defaults.forEach((d) => bodyBuffersRef.current.set(d.id, d.initialContent));
              setTabs(defaults);
              setActiveTabId(defaults[0].id);
              setSettingsOpen(false);
              pushToast('ok', 'Local session and recovery snapshots cleared');
            }}
            onBack={() => setSettingsOpen(false)}
            onSimulateAmbiguousEncoding={simulateAmbiguousEncoding}
            onSimulateExternalChange={simulateExternalChange}
            onSimulateRecoveryCheck={simulateRecoveryCheck}
          />
        ) : activeTab ? (
          <>
            <FindReplaceBar
              open={findOpen}
              replaceOpen={replaceOpen}
              options={searchOpts}
              replaceText={replaceText}
              matchCount={matchCount}
              currentMatchIndex={currentMatchIndex}
              matchCapped={matchCapped}
              counting={matchCounting}
              error={searchError}
              onOptionsChange={setSearchOpts}
              onReplaceTextChange={setReplaceText}
              onToggleReplaceOpen={() => setReplaceOpen((v) => !v)}
              onFindNext={() => {
                editorRef.current?.findNextMatch();
                refreshMatchIndexAfterJump();
              }}
              onFindPrev={() => {
                editorRef.current?.findPrevMatch();
                refreshMatchIndexAfterJump();
              }}
              onReplace={() => {
                editorRef.current?.replaceCurrentMatch();
                refreshMatchIndexAfterJump();
              }}
              onReplaceAll={() => {
                editorRef.current?.replaceAllMatches();
                refreshMatchIndexAfterJump();
              }}
              onClose={() => {
                setFindOpen(false);
                editorRef.current?.focus();
              }}
            />

            {activeTab.resolvedLanguage === 'markdown' && activeTab.markdownView === 'formatted' ? (
              <SafeMarkdownPreview
                source={bodyBuffersRef.current.get(activeTab.id) ?? activeTab.initialContent}
              />
            ) : (
              <RustpadEditor
                ref={editorRef}
                tab={activeTab}
                settings={settings}
                onContentDirtyChange={handleContentDirtyChange}
                onMetricsChange={setMetrics}
                onBudgetFallback={handleBudgetFallback}
              />
            )}
          </>
        ) : null}

        {/* Drag-and-drop overlay */}
        {dragActive && (
          <div className="absolute inset-0 z-40 bg-[#141518]/85 border-2 border-dashed border-[#d97757] flex items-center justify-center pointer-events-none">
            <div className="text-sm font-medium text-[#f0f0f2]">
              Drop file to open in Rustpad
            </div>
          </div>
        )}
      </main>

      {/* Bottom status bar */}
      {!settingsOpen && settings.showStatusBar && activeTab && (
        <StatusBar
          tab={activeTab}
          metrics={metrics}
          zoomPercent={settings.zoomPercent}
          onGoToLine={() => setGoToOpen(true)}
          onSetZoom={(zoomPercent) => setSettings((s) => ({ ...s, zoomPercent }))}
          onSetLineEnding={(lineEnding) => {
            updateActiveTab({
              lineEnding,
              hasMixedLineEndings: false,
              isDirty: true,
              docGeneration: activeTab.docGeneration + 1,
            });
            pushToast('info', `Line endings set to ${lineEnding}`);
          }}
          onSetEncoding={(encoding) => {
            updateActiveTab({
              encoding,
              encodingConfidence: 'exact',
              pendingRawBytes: undefined,
            });
            pushToast('info', `Encoding set to ${encoding.toUpperCase()}`);
          }}
          onSetLanguage={(languageId) => {
            const content =
              editorRef.current?.getContent() ?? activeTab.initialContent;
            const resolvedLanguage =
              languageId === 'auto'
                ? detectLanguage(activeTab.title, content)
                : languageId;
            updateActiveTab({
              languageId,
              resolvedLanguage,
              forceHighlight: undefined,
              markdownView: resolvedLanguage === 'markdown' ? activeTab.markdownView : 'raw',
            });
            if (resolvedLanguage !== 'plaintext') {
              pushToast('info', `Syntax: ${getLanguageMeta(resolvedLanguage).label}`);
            }
          }}
          onToggleMarkdownView={toggleMarkdownView}
          onForceHighlight={() => updateActiveTab({ forceHighlight: true, budgetFallbackReason: undefined })}
          onOpenEncodingPrompt={() => setEncodingModalTabId(activeTab.id)}
        />
      )}

      {/* Dialogs */}
      {pendingCloseTab && (
        <UnsavedChangesDialog
          tabTitle={pendingCloseTab.title}
          onSave={async () => {
            const id = pendingCloseTab.id;
            setPendingCloseId(null);
            const ok = await saveTab(id, false);
            if (ok) forceRemoveTab(id);
          }}
          onDontSave={() => {
            const id = pendingCloseTab.id;
            setPendingCloseId(null);
            forceRemoveTab(id);
          }}
          onCancel={() => setPendingCloseId(null)}
        />
      )}

      {goToOpen && (
        <GoToLineDialog
          currentLine={metrics.line}
          totalLines={metrics.totalLines}
          onSubmit={(line) => editorRef.current?.goToLine(line)}
          onClose={() => setGoToOpen(false)}
        />
      )}

      {encodingModalTab && (
        <AmbiguousEncodingDialog
          tab={encodingModalTab}
          onSelectDecoding={(strategy) => {
            if (encodingModalTab.pendingRawBytes) {
              const decoded = redecodeRawBytes(
                encodingModalTab.pendingRawBytes,
                strategy,
                encodingModalTab.lineEnding
              );
              const hash = hashText(decoded.text);
              bodyBuffersRef.current.set(encodingModalTab.id, decoded.text);
              setTabs((prev) =>
                prev.map((t) =>
                  t.id === encodingModalTab.id
                    ? {
                        ...t,
                        initialContent: decoded.text,
                        contentVersion: t.contentVersion + 1,
                        savedContentHash: hash,
                        encoding: decoded.encoding,
                        encodingConfidence: 'exact',
                        pendingRawBytes: undefined,
                        isDirty: false,
                      }
                    : t
                )
              );
            } else {
              updateActiveTab({ encodingConfidence: 'exact' });
            }
            setEncodingModalTabId(null);
            pushToast('ok', `Decoded with ${strategy}`);
          }}
          onClose={() => setEncodingModalTabId(null)}
        />
      )}

      {externalNotice && (
        <ExternalChangeDialog
          notice={externalNotice}
          currentContent={
            activeTab?.id === externalNotice.tabId && editorRef.current
              ? editorRef.current.getContent()
              : bodyBuffersRef.current.get(externalNotice.tabId) ?? ''
          }
          onReload={() => {
            const n = externalNotice;
            const newHash = hashText(n.diskContent);
            bodyBuffersRef.current.set(n.tabId, n.diskContent);
            setTabs((prev) =>
              prev.map((t) =>
                t.id === n.tabId
                  ? {
                      ...t,
                      initialContent: n.diskContent,
                      contentVersion: t.contentVersion + 1,
                      isDirty: false,
                      docGeneration: t.docGeneration + 1,
                      savedContentHash: newHash,
                      diskContentHash: newHash,
                      diskMtimeMs: n.diskMtimeMs,
                      encoding: n.encoding,
                      lineEnding: n.lineEnding,
                    }
                  : t
              )
            );
            void bridge.deleteRecoverySnapshot(`snap-${n.tabId}`).catch(() => {});
            setExternalNotice(null);
            pushToast('ok', `Reloaded ${n.title} from disk`);
          }}
          onKeepCurrent={() => {
            const n = externalNotice;
            setTabs((prev) =>
              prev.map((t) =>
                t.id === n.tabId
                  ? {
                      ...t,
                      isDirty: true,
                      diskMtimeMs: n.diskMtimeMs,
                      diskContentHash: n.diskContentHash || t.diskContentHash,
                    }
                  : t
              )
            );
            setExternalNotice(null);
          }}
        />
      )}

      {recoveryQueue.length > 0 && (
        <RecoveryDialog
          snapshots={recoveryQueue}
          onRestoreOne={restoreSnapshot}
          onRestoreAll={() => {
            recoveryQueue.forEach(restoreSnapshot);
            setRecoveryQueue([]);
          }}
          onDiscardOne={(snap) => {
            void bridge.deleteRecoverySnapshot(snap.snapshotId).catch(() => {});
            setRecoveryQueue((prev) => prev.filter((s) => s.snapshotId !== snap.snapshotId));
          }}
          onDiscardAll={() => {
            recoveryQueue.forEach((s) => {
              void bridge.deleteRecoverySnapshot(s.snapshotId).catch(() => {});
            });
            setRecoveryQueue([]);
          }}
          onClose={() => setRecoveryQueue([])}
        />
      )}

      {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
