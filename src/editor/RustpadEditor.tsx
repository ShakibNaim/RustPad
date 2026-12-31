import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  undo,
} from '@codemirror/commands';
import {
  bracketMatching,
  indentUnit,
  syntaxTree,
} from '@codemirror/language';
import {
  findNext,
  findPrevious,
  highlightSelectionMatches,
  replaceAll,
  replaceNext,
  SearchQuery,
  setSearchQuery,
} from '@codemirror/search';
import { Compartment, EditorSelection, EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { convertUnicodeHexAtCursor } from '../features/encoding/encoding.ts';
import { formatTimestamp } from '../features/shortcuts/shortcuts.ts';
import type {
  EditorLiveMetrics,
  EditorSettings,
  LanguageId,
  TabDocument,
} from '../types.ts';
import { rustpadThemeExtensions } from './cmTheme.ts';
import { getLanguageMeta, loadLanguageExtension } from './languages.ts';
import type { SearchOptions } from './searchEngine.ts';

export interface RustpadEditorHandle {
  focus: () => void;
  getContent: () => string;
  getSelection: () => { from: number; to: number; text: string };
  getCursorAndScroll: () => { anchor: number; head: number; scrollTop: number };
  undo: () => void;
  redo: () => void;
  cut: () => void;
  copy: () => void;
  paste: () => Promise<void>;
  deleteSelection: () => void;
  selectAll: () => void;
  insertText: (text: string) => void;
  insertTimestamp: () => void;
  goToLine: (lineNumber: number) => void;
  jumpToMatchingBracket: () => void;
  toggleUnicodeHex: () => boolean;
  wrapSelection: (before: string, after?: string, placeholder?: string) => void;
  prefixSelectedLines: (prefix: string | ((index: number) => string)) => void;
  clearMarkdownFormatting: () => void;
  applySearchQuery: (opts: SearchOptions, replaceText?: string) => void;
  findNextMatch: () => boolean;
  findPrevMatch: () => boolean;
  replaceCurrentMatch: () => boolean;
  replaceAllMatches: () => boolean;
  clearSearchQuery: () => void;
}

interface RustpadEditorProps {
  tab: TabDocument;
  settings: EditorSettings;
  onContentDirtyChange: (
    tabId: string,
    isDirty: boolean,
    contentLength: number,
    generationBump: boolean
  ) => void;
  onMetricsChange: (metrics: EditorLiveMetrics) => void;
  onBudgetFallback: (tabId: string, reason: string | undefined) => void;
}

const FONT_STACK_MAP: Record<string, string> = {
  'JetBrains Mono': '"JetBrains Mono", "Cascadia Code", Consolas, ui-monospace, monospace',
  'IBM Plex Mono': '"IBM Plex Mono", "Cascadia Mono", Consolas, ui-monospace, monospace',
  'Cascadia Code': '"Cascadia Code", "Cascadia Mono", Consolas, ui-monospace, monospace',
  'Consolas': 'Consolas, "Cascadia Mono", ui-monospace, monospace',
  'Plus Jakarta Sans': '"Plus Jakarta Sans", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
};

function findMaxLineSampleLength(text: string): number {
  let maxLen = 0;
  let cur = 0;
  // Fast bounded scan (first 250k chars) to detect minified / extremely long lines
  const limit = Math.min(text.length, 250_000);
  for (let i = 0; i < limit; i++) {
    if (text.charCodeAt(i) === 10) {
      if (cur > maxLen) maxLen = cur;
      cur = 0;
    } else {
      cur++;
    }
  }
  return Math.max(maxLen, cur);
}

function resolveLineNumbers(tab: TabDocument, settings: EditorSettings): boolean {
  if (settings.lineNumbers === 'on') return true;
  if (settings.lineNumbers === 'off') return false;
  return getLanguageMeta(tab.resolvedLanguage).isCodeOrMarkup;
}

function resolveSpellcheck(tab: TabDocument, settings: EditorSettings): boolean {
  if (settings.spellcheck === 'on') return true;
  if (settings.spellcheck === 'off') return false;
  return getLanguageMeta(tab.resolvedLanguage).allowSpellcheck;
}

function jumpMatchingBracket(view: EditorView): boolean {
  const { state } = view;
  const pos = state.selection.main.head;
  const doc = state.doc.toString();
  const pairs: Record<string, [string, 1 | -1]> = {
    '(': [')', 1],
    '[': [']', 1],
    '{': ['}', 1],
    ')': ['(', -1],
    ']': ['[', -1],
    '}': ['{', -1],
  };

  let start = pos;
  let ch = doc[pos];
  if (!pairs[ch] && pos > 0 && pairs[doc[pos - 1]]) {
    start = pos - 1;
    ch = doc[start];
  }
  const spec = pairs[ch];
  if (!spec) return false;

  const [target, dir] = spec;
  let depth = 0;
  const limit = Math.min(doc.length, 150_000);
  let i = start;
  let steps = 0;
  while (i >= 0 && i < doc.length && steps < limit) {
    const c = doc[i];
    if (c === ch) depth++;
    else if (c === target) {
      depth--;
      if (depth === 0) {
        view.dispatch({
          selection: EditorSelection.cursor(i + (dir === 1 ? 1 : 0)),
          scrollIntoView: true,
        });
        return true;
      }
    }
    i += dir;
    steps++;
  }
  // Suppress unused import lint on syntaxTree if not needed
  void syntaxTree;
  return false;
}

function computeMetrics(state: EditorState, includeWords: boolean): EditorLiveMetrics {
  const main = state.selection.main;
  const line = state.doc.lineAt(main.head);
  const selectedChars = Math.abs(main.to - main.from);
  let selectedLines = 0;
  if (selectedChars > 0) {
    const fromLine = state.doc.lineAt(main.from).number;
    const toLine = state.doc.lineAt(main.to).number;
    selectedLines = toLine - fromLine + 1;
  }

  let wordCount = 0;
  if (includeWords && state.doc.length <= 250_000) {
    const text = state.doc.toString().trim();
    wordCount = text ? text.split(/\s+/).length : 0;
  }

  return {
    line: line.number,
    col: main.head - line.from + 1,
    totalLines: state.doc.lines,
    totalChars: state.doc.length,
    selectedChars,
    selectedLines,
    wordCount,
  };
}

export const RustpadEditor = forwardRef<RustpadEditorHandle, RustpadEditorProps>(
  function RustpadEditor(
    { tab, settings, onContentDirtyChange, onMetricsChange, onBudgetFallback },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);

    const langCompartment = useRef(new Compartment());
    const wrapCompartment = useRef(new Compartment());
    const gutterCompartment = useRef(new Compartment());
    const indentCompartment = useRef(new Compartment());
    const spellCompartment = useRef(new Compartment());
    const readOnlyCompartment = useRef(new Compartment());

    const activeTabRef = useRef(tab);
    activeTabRef.current = tab;

    const callbacksRef = useRef({
      onContentDirtyChange,
      onMetricsChange,
      onBudgetFallback,
    });
    callbacksRef.current = {
      onContentDirtyChange,
      onMetricsChange,
      onBudgetFallback,
    };

    const metricsTimerRef = useRef<number | null>(null);
    const loadedLangRef = useRef<{ tabId: string; lang: LanguageId; fallback: boolean } | null>(null);

    // Mount CodeMirror once per tab ID / forced contentVersion
    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;

      const showGutter = resolveLineNumbers(tab, settings);
      const enableSpell = resolveSpellcheck(tab, settings);
      const indentStr = settings.indentWithSpaces ? ' '.repeat(settings.tabSize) : '\t';

      const updateListener = EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          callbacksRef.current.onContentDirtyChange(
            activeTabRef.current.id,
            true,
            update.state.doc.length,
            true
          );
        }
        if (update.docChanged || update.selectionSet) {
          if (metricsTimerRef.current !== null) {
            window.clearTimeout(metricsTimerRef.current);
          }
          // Immediate lightweight Ln/Col update; debounce word count on edits
          const immediate = computeMetrics(update.state, false);
          callbacksRef.current.onMetricsChange(immediate);
          metricsTimerRef.current = window.setTimeout(() => {
            if (viewRef.current) {
              callbacksRef.current.onMetricsChange(computeMetrics(viewRef.current.state, true));
            }
          }, 180);
        }
      });

      const state = EditorState.create({
        doc: tab.initialContent,
        selection: {
          anchor: Math.min(tab.cursor.anchor, tab.initialContent.length),
          head: Math.min(tab.cursor.head, tab.initialContent.length),
        },
        extensions: [
          history(),
          drawSelection(),
          bracketMatching(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          highlightSelectionMatches(),
          EditorState.tabSize.of(settings.tabSize),
          indentCompartment.current.of(indentUnit.of(indentStr)),
          wrapCompartment.current.of(settings.wordWrap ? EditorView.lineWrapping : []),
          gutterCompartment.current.of(showGutter ? lineNumbers() : []),
          spellCompartment.current.of(
            EditorView.contentAttributes.of({
              spellcheck: enableSpell ? 'true' : 'false',
              autocorrect: enableSpell ? 'on' : 'off',
              autocapitalize: 'off',
            })
          ),
          readOnlyCompartment.current.of(EditorState.readOnly.of(Boolean(tab.readOnly))),
          langCompartment.current.of([]),
          keymap.of([indentWithTab, ...historyKeymap, ...defaultKeymap]),
          ...rustpadThemeExtensions,
          updateListener,
        ],
      });

      const view = new EditorView({ state, parent: host });
      viewRef.current = view;
      loadedLangRef.current = null;

      // Restore scroll offset safely on next frame
      requestAnimationFrame(() => {
        if (viewRef.current === view && tab.scrollTop > 0) {
          view.scrollDOM.scrollTop = tab.scrollTop;
        }
      });

      callbacksRef.current.onMetricsChange(computeMetrics(view.state, true));

      return () => {
        if (metricsTimerRef.current !== null) {
          window.clearTimeout(metricsTimerRef.current);
          metricsTimerRef.current = null;
        }
        view.destroy();
        viewRef.current = null;
      };
      // Recreate only when switching tab id or explicit content reload (revert/recovery/disk reload)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tab.id, tab.contentVersion]);

    // Lazy-load language grammar with explicit large-file & extremely-long-line budgets
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;

      const text = view.state.doc.toString();
      const approxBytes = text.length;
      const exceedsSize = approxBytes > settings.highlightSizeBudgetBytes;
      const maxLineLen = exceedsSize ? 0 : findMaxLineSampleLength(text);
      const exceedsLineLen = maxLineLen > settings.longLineBudgetChars;

      let fallbackReason: string | undefined;
      if (!tab.forceHighlight && tab.resolvedLanguage !== 'plaintext') {
        if (exceedsSize) {
          fallbackReason = `File exceeds ${(settings.highlightSizeBudgetBytes / (1024 * 1024)).toFixed(0)} MB highlighting budget`;
        } else if (exceedsLineLen) {
          fallbackReason = `Line length (${maxLineLen.toLocaleString()} chars) exceeds ${settings.longLineBudgetChars.toLocaleString()} budget`;
        }
      }

      const effectiveLang: LanguageId = fallbackReason ? 'plaintext' : tab.resolvedLanguage;
      callbacksRef.current.onBudgetFallback(tab.id, fallbackReason);

      const prev = loadedLangRef.current;
      if (prev && prev.tabId === tab.id && prev.lang === effectiveLang && prev.fallback === Boolean(fallbackReason)) {
        return;
      }
      loadedLangRef.current = {
        tabId: tab.id,
        lang: effectiveLang,
        fallback: Boolean(fallbackReason),
      };

      let cancelled = false;
      loadLanguageExtension(effectiveLang).then((ext) => {
        if (cancelled || !viewRef.current) return;
        viewRef.current.dispatch({
          effects: langCompartment.current.reconfigure(ext ?? []),
        });
      });

      return () => {
        cancelled = true;
      };
    }, [
      tab.id,
      tab.contentVersion,
      tab.resolvedLanguage,
      tab.forceHighlight,
      settings.highlightSizeBudgetBytes,
      settings.longLineBudgetChars,
    ]);

    // Reconfigure word wrap dynamically without recreating editor
    useEffect(() => {
      viewRef.current?.dispatch({
        effects: wrapCompartment.current.reconfigure(
          settings.wordWrap ? EditorView.lineWrapping : []
        ),
      });
    }, [settings.wordWrap]);

    // Reconfigure line numbers dynamically
    useEffect(() => {
      const show = resolveLineNumbers(tab, settings);
      viewRef.current?.dispatch({
        effects: gutterCompartment.current.reconfigure(show ? lineNumbers() : []),
      });
    }, [settings.lineNumbers, tab.resolvedLanguage]);

    // Reconfigure spellcheck dynamically
    useEffect(() => {
      const enable = resolveSpellcheck(tab, settings);
      viewRef.current?.dispatch({
        effects: spellCompartment.current.reconfigure(
          EditorView.contentAttributes.of({
            spellcheck: enable ? 'true' : 'false',
            autocorrect: enable ? 'on' : 'off',
            autocapitalize: 'off',
          })
        ),
      });
    }, [settings.spellcheck, tab.resolvedLanguage]);

    // Reconfigure indent unit dynamically
    useEffect(() => {
      const indentStr = settings.indentWithSpaces ? ' '.repeat(settings.tabSize) : '\t';
      viewRef.current?.dispatch({
        effects: [
          indentCompartment.current.reconfigure(indentUnit.of(indentStr)),
        ],
      });
    }, [settings.tabSize, settings.indentWithSpaces]);

    // Reconfigure read-only flag dynamically
    useEffect(() => {
      viewRef.current?.dispatch({
        effects: readOnlyCompartment.current.reconfigure(
          EditorState.readOnly.of(Boolean(tab.readOnly))
        ),
      });
    }, [tab.readOnly]);

    useImperativeHandle(ref, () => ({
      focus() {
        viewRef.current?.focus();
      },
      getContent() {
        return viewRef.current?.state.doc.toString() ?? '';
      },
      getSelection() {
        const view = viewRef.current;
        if (!view) return { from: 0, to: 0, text: '' };
        const { from, to } = view.state.selection.main;
        return { from, to, text: view.state.sliceDoc(from, to) };
      },
      getCursorAndScroll() {
        const view = viewRef.current;
        if (!view) return { anchor: 0, head: 0, scrollTop: 0 };
        const { anchor, head } = view.state.selection.main;
        return { anchor, head, scrollTop: view.scrollDOM.scrollTop };
      },
      undo() {
        if (viewRef.current) undo(viewRef.current);
      },
      redo() {
        if (viewRef.current) redo(viewRef.current);
      },
      cut() {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        if (from === to) return;
        const text = view.state.sliceDoc(from, to);
        navigator.clipboard?.writeText(text).catch(() => {});
        view.dispatch({ changes: { from, to, insert: '' }, userEvent: 'delete.cut' });
        view.focus();
      },
      copy() {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        if (from === to) return;
        navigator.clipboard?.writeText(view.state.sliceDoc(from, to)).catch(() => {});
        view.focus();
      },
      async paste() {
        const view = viewRef.current;
        if (!view) return;
        try {
          const text = await navigator.clipboard.readText();
          const { from, to } = view.state.selection.main;
          view.dispatch({
            changes: { from, to, insert: text },
            selection: EditorSelection.cursor(from + text.length),
            userEvent: 'input.paste',
          });
          view.focus();
        } catch {
          // Clipboard read permission denied in sandbox
        }
      },
      deleteSelection() {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        if (from === to) return;
        view.dispatch({ changes: { from, to, insert: '' }, userEvent: 'delete' });
        view.focus();
      },
      selectAll() {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({
          selection: EditorSelection.single(0, view.state.doc.length),
        });
        view.focus();
      },
      insertText(text: string) {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: text },
          selection: EditorSelection.cursor(from + text.length),
          scrollIntoView: true,
        });
        view.focus();
      },
      insertTimestamp() {
        this.insertText(formatTimestamp());
      },
      goToLine(lineNumber: number) {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
        const line = view.state.doc.line(clamped);
        view.dispatch({
          selection: EditorSelection.cursor(line.from),
          scrollIntoView: true,
        });
        view.focus();
      },
      jumpToMatchingBracket() {
        if (viewRef.current) {
          jumpMatchingBracket(viewRef.current);
          viewRef.current.focus();
        }
      },
      toggleUnicodeHex() {
        const view = viewRef.current;
        if (!view) return false;
        const { anchor, head } = view.state.selection.main;
        const conv = convertUnicodeHexAtCursor(view.state.doc.toString(), anchor, head);
        if (!conv) return false;
        view.dispatch({
          changes: { from: conv.from, to: conv.to, insert: conv.insert },
          selection: EditorSelection.cursor(conv.from + conv.insert.length),
          scrollIntoView: true,
        });
        return true;
      },
      wrapSelection(before: string, after = before, placeholder = 'text') {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        const selected = view.state.sliceDoc(from, to) || placeholder;
        const inserted = `${before}${selected}${after}`;
        view.dispatch({
          changes: { from, to, insert: inserted },
          selection: EditorSelection.single(
            from + before.length,
            from + before.length + selected.length
          ),
          scrollIntoView: true,
        });
        view.focus();
      },
      prefixSelectedLines(prefix: string | ((idx: number) => string)) {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        const startLine = view.state.doc.lineAt(from);
        const endLine = view.state.doc.lineAt(to);
        const changes: Array<{ from: number; to: number; insert: string }> = [];
        for (let ln = startLine.number; ln <= endLine.number; ln++) {
          const line = view.state.doc.line(ln);
          const p = typeof prefix === 'function' ? prefix(ln - startLine.number) : prefix;
          changes.push({ from: line.from, to: line.from, insert: p });
        }
        view.dispatch({ changes, scrollIntoView: true });
        view.focus();
      },
      clearMarkdownFormatting() {
        const view = viewRef.current;
        if (!view) return;
        const { from, to } = view.state.selection.main;
        const targetFrom = from === to ? view.state.doc.lineAt(from).from : from;
        const targetTo = from === to ? view.state.doc.lineAt(to).to : to;
        const raw = view.state.sliceDoc(targetFrom, targetTo);
        const cleaned = raw
          .replace(/^#{1,6}\s+/gm, '')
          .replace(/^>\s?/gm, '')
          .replace(/^[-*+]\s+/gm, '')
          .replace(/^\d+\.\s+/gm, '')
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/__(.*?)__/g, '$1')
          .replace(/~~(.*?)~~/g, '$1')
          .replace(/`([^`]+)`/g, '$1')
          .replace(/\*([^*]+)\*/g, '$1')
          .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
        view.dispatch({
          changes: { from: targetFrom, to: targetTo, insert: cleaned },
          scrollIntoView: true,
        });
        view.focus();
      },
      applySearchQuery(opts: SearchOptions, replaceText = '') {
        const view = viewRef.current;
        if (!view) return;
        const query = new SearchQuery({
          search: opts.query,
          caseSensitive: opts.caseSensitive,
          wholeWord: opts.wholeWord,
          regexp: opts.regex,
          replace: replaceText,
        });
        view.dispatch({ effects: setSearchQuery.of(query) });
      },
      findNextMatch() {
        return viewRef.current ? findNext(viewRef.current) : false;
      },
      findPrevMatch() {
        return viewRef.current ? findPrevious(viewRef.current) : false;
      },
      replaceCurrentMatch() {
        return viewRef.current ? replaceNext(viewRef.current) : false;
      },
      replaceAllMatches() {
        return viewRef.current ? replaceAll(viewRef.current) : false;
      },
      clearSearchQuery() {
        const view = viewRef.current;
        if (!view) return;
        view.dispatch({
          effects: setSearchQuery.of(new SearchQuery({ search: '' })),
        });
      },
    }));

    const effectiveFontSize = (settings.fontSize * settings.zoomPercent) / 100;
    const fontFamily = FONT_STACK_MAP[settings.fontFamily] ?? FONT_STACK_MAP['JetBrains Mono'];

    return (
      <div
        ref={hostRef}
        className="w-full h-full overflow-hidden bg-[#191a1e] select-text"
        style={{
          fontFamily,
          fontSize: `${effectiveFontSize}px`,
          fontWeight: settings.fontWeight,
          lineHeight: settings.lineHeight,
        }}
      />
    );
  }
);
