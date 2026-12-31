import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { redecodeRawBytes } from '../features/encoding/encoding.ts';
import { SHORTCUT_MANIFEST } from '../features/shortcuts/shortcuts.ts';
import type {
  ExternalChangeNotice,
  RecoverySnapshot,
  TabDocument,
  ToastMessage,
} from '../types.ts';

function ModalBackdrop({
  children,
  onClose,
  widthClass = 'max-w-md',
}: {
  children: React.ReactNode;
  onClose: () => void;
  widthClass?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${widthClass} bg-[#27282c] border border-[#3a3d45] rounded-lg shadow-2xl overflow-hidden text-[#e6e6e8]`}
        role="dialog"
        aria-modal="true"
      >
        {children}
      </div>
    </div>
  );
}

export function UnsavedChangesDialog({
  tabTitle,
  onSave,
  onDontSave,
  onCancel,
}: {
  tabTitle: string;
  onSave: () => void;
  onDontSave: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalBackdrop onClose={onCancel}>
      <div className="p-5">
        <h2 className="text-[15px] font-semibold text-[#f0f0f2]">Rustpad</h2>
        <p className="mt-2 text-sm text-[#c7c9ce] leading-relaxed">
          Do you want to save changes to <span className="text-[#f0f0f2] font-medium">{tabTitle}</span>?
        </p>
      </div>
      <div className="px-5 py-3.5 bg-[#202124] border-t border-[#32343a] flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onSave}
          className="h-8 px-4 rounded text-xs font-medium bg-[#d97757] hover:bg-[#e48a6c] text-[#141518] transition-colors"
        >
          Save
        </button>
        <button
          type="button"
          onClick={onDontSave}
          className="h-8 px-4 rounded text-xs font-medium bg-[#2f3137] hover:bg-[#3a3d45] text-[#e6e6e8] transition-colors"
        >
          Don&apos;t save
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="h-8 px-4 rounded text-xs font-medium bg-transparent border border-[#3a3d45] hover:bg-[#2f3137] text-[#c7c9ce] transition-colors"
        >
          Cancel
        </button>
      </div>
    </ModalBackdrop>
  );
}

export function GoToLineDialog({
  currentLine,
  totalLines,
  onSubmit,
  onClose,
}: {
  currentLine: number;
  totalLines: number;
  onSubmit: (line: number) => void;
  onClose: () => void;
}) {
  const [val, setVal] = useState(String(currentLine));
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseInt(val, 10);
    if (!Number.isNaN(num) && num >= 1) {
      onSubmit(Math.min(num, totalLines));
      onClose();
    }
  };

  return (
    <ModalBackdrop onClose={onClose} widthClass="max-w-xs">
      <form onSubmit={submit}>
        <div className="p-5">
          <h2 className="text-[15px] font-semibold text-[#f0f0f2]">Go to line</h2>
          <label className="block mt-3 text-xs text-[#9b9da3]">
            Line number (1 – {totalLines.toLocaleString()})
          </label>
          <input
            ref={inputRef}
            type="number"
            min={1}
            max={totalLines}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            className="mt-1.5 w-full h-9 px-3 rounded bg-[#191a1e] border border-[#3a3d45] focus:border-[#d97757] text-sm text-[#f0f0f2] tabular-nums focus:outline-none"
          />
        </div>
        <div className="px-5 py-3 bg-[#202124] border-t border-[#32343a] flex items-center justify-end gap-2">
          <button
            type="submit"
            className="h-8 px-4 rounded text-xs font-medium bg-[#d97757] hover:bg-[#e48a6c] text-[#141518]"
          >
            Go to
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded text-xs font-medium bg-[#2f3137] hover:bg-[#3a3d45] text-[#e6e6e8]"
          >
            Cancel
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function AmbiguousEncodingDialog({
  tab,
  onSelectDecoding,
  onClose,
}: {
  tab: TabDocument;
  onSelectDecoding: (strategy: 'win1252' | 'latin1' | 'utf8-lossy' | 'utf16le') => void;
  onClose: () => void;
}) {
  const [strategy, setStrategy] = useState<'win1252' | 'latin1' | 'utf8-lossy' | 'utf16le'>('win1252');

  const previewText = tab.pendingRawBytes
    ? redecodeRawBytes(tab.pendingRawBytes.subarray(0, 600), strategy, tab.lineEnding).text
    : tab.initialContent.slice(0, 600);

  return (
    <ModalBackdrop onClose={onClose} widthClass="max-w-lg">
      <div className="p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#d9a05b] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-[15px] font-semibold text-[#f0f0f2]">
              Ambiguous character encoding
            </h2>
            <p className="mt-1.5 text-xs text-[#b5b7be] leading-relaxed">
              <span className="text-[#f0f0f2] font-medium">{tab.title}</span> contains byte sequences that are not valid UTF-8. Original bytes are preserved safely until you pick a decoding.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {(
            [
              ['win1252', 'Windows-1252 (ANSI)'],
              ['latin1', 'ISO-8859-1 (Latin-1)'],
              ['utf8-lossy', 'UTF-8 (lossy)'],
              ['utf16le', 'UTF-16 LE'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStrategy(id)}
              className={`h-7 px-3 rounded text-xs border transition-colors ${
                strategy === id
                  ? 'bg-[rgba(217,119,87,0.16)] border-[rgba(217,119,87,0.5)] text-[#e48a6c]'
                  : 'bg-[#191a1e] border-[#32343a] text-[#c7c9ce] hover:bg-[#2f3137]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <pre className="mt-3 p-3 rounded bg-[#16171a] border border-[#32343a] text-xs font-mono text-[#e6e6e8] max-h-44 overflow-auto whitespace-pre-wrap break-words select-text">
          {previewText || '(Empty preview)'}
        </pre>
      </div>
      <div className="px-5 py-3 bg-[#202124] border-t border-[#32343a] flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => onSelectDecoding(strategy)}
          className="h-8 px-4 rounded text-xs font-medium bg-[#d97757] hover:bg-[#e48a6c] text-[#141518]"
        >
          Apply decoding
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-8 px-4 rounded text-xs font-medium bg-[#2f3137] hover:bg-[#3a3d45] text-[#e6e6e8]"
        >
          Keep raw warning
        </button>
      </div>
    </ModalBackdrop>
  );
}

export function ExternalChangeDialog({
  notice,
  currentContent,
  onReload,
  onKeepCurrent,
}: {
  notice: ExternalChangeNotice;
  currentContent: string;
  onReload: () => void;
  onKeepCurrent: () => void;
}) {
  const [showCompare, setShowCompare] = useState(false);

  const curLines = currentContent.split('\n');
  const diskLines = notice.diskContent.split('\n');
  const maxLines = Math.min(Math.max(curLines.length, diskLines.length), 200);

  return (
    <ModalBackdrop onClose={onKeepCurrent} widthClass={showCompare ? 'max-w-3xl' : 'max-w-md'}>
      <div className="p-5">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#d9a05b] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[#f0f0f2]">
              {notice.isDeleted ? 'File removed on disk' : 'File changed outside Rustpad'}
            </h2>
            <p className="mt-1.5 text-xs text-[#b5b7be] leading-relaxed">
              {notice.isDeleted
                ? `${notice.title} was deleted or moved externally. Your open buffer is preserved safely.`
                : `${notice.title} was modified by another program. Rustpad will never silently overwrite external edits.`}
            </p>
          </div>
        </div>

        {showCompare && !notice.isDeleted && (
          <div className="mt-4 border border-[#32343a] rounded overflow-hidden">
            <div className="grid grid-cols-2 bg-[#16171a] border-b border-[#32343a] text-[11px] font-medium text-[#9b9da3]">
              <div className="px-3 py-1.5 border-r border-[#32343a]">Current Buffer</div>
              <div className="px-3 py-1.5">Version on Disk</div>
            </div>
            <div className="max-h-64 overflow-y-auto font-mono text-[11px] bg-[#191a1e]">
              {Array.from({ length: maxLines }).map((_, idx) => {
                const a = curLines[idx] ?? '';
                const b = diskLines[idx] ?? '';
                const diff = a !== b;
                return (
                  <div
                    key={idx}
                    className={`grid grid-cols-2 border-b border-[#22242a] ${
                      diff ? 'bg-[rgba(217,119,87,0.08)]' : ''
                    }`}
                  >
                    <div className="px-2.5 py-0.5 border-r border-[#2b2d33] whitespace-pre-wrap break-all text-[#dcdde0]">
                      <span className="inline-block w-7 text-[#63666f] tabular-nums select-none">
                        {idx + 1}
                      </span>
                      {a}
                    </div>
                    <div className="px-2.5 py-0.5 whitespace-pre-wrap break-all text-[#dcdde0]">
                      <span className="inline-block w-7 text-[#63666f] tabular-nums select-none">
                        {idx + 1}
                      </span>
                      {b}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
      <div className="px-5 py-3 bg-[#202124] border-t border-[#32343a] flex items-center justify-between gap-2">
        <div>
          {!notice.isDeleted && (
            <button
              type="button"
              onClick={() => setShowCompare((v) => !v)}
              className="h-8 px-3 rounded text-xs font-medium text-[#c9cbd0] hover:bg-[#2f3137]"
            >
              {showCompare ? 'Hide Compare' : 'Compare'}
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          {!notice.isDeleted && (
            <button
              type="button"
              onClick={onReload}
              className="h-8 px-4 rounded text-xs font-medium bg-[#d97757] hover:bg-[#e48a6c] text-[#141518]"
            >
              Reload from disk
            </button>
          )}
          <button
            type="button"
            onClick={onKeepCurrent}
            className="h-8 px-4 rounded text-xs font-medium bg-[#2f3137] hover:bg-[#3a3d45] text-[#e6e6e8]"
          >
            Keep current
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function RecoveryDialog({
  snapshots,
  onRestoreOne,
  onRestoreAll,
  onDiscardOne,
  onDiscardAll,
  onClose,
}: {
  snapshots: RecoverySnapshot[];
  onRestoreOne: (snap: RecoverySnapshot) => void;
  onRestoreAll: () => void;
  onDiscardOne: (snap: RecoverySnapshot) => void;
  onDiscardAll: () => void;
  onClose: () => void;
}) {
  return (
    <ModalBackdrop onClose={onClose} widthClass="max-w-lg">
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold text-[#f0f0f2]">
              Recover unsaved documents
            </h2>
            <p className="mt-1 text-xs text-[#9b9da3] leading-relaxed">
              The previous session did not close cleanly. Only snapshots verified newer than saved files are listed.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close recovery dialog"
            className="p-1 rounded text-[#9b9da3] hover:bg-[#33363d] hover:text-[#f0f0f2]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 divide-y divide-[#32343a] border border-[#32343a] rounded bg-[#1d1e22] max-h-60 overflow-y-auto">
          {snapshots.map((snap) => (
            <div key={snap.snapshotId} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[#f0f0f2] truncate">{snap.title}</div>
                <div className="text-[11px] text-[#8a8d94] tabular-nums">
                  Gen {snap.docGeneration} · {snap.content.length.toLocaleString()} chars ·{' '}
                  {new Date(snap.savedAt).toLocaleString()}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onRestoreOne(snap)}
                  className="h-7 px-2.5 rounded text-xs bg-[rgba(217,119,87,0.16)] border border-[rgba(217,119,87,0.45)] text-[#e48a6c] hover:bg-[rgba(217,119,87,0.26)]"
                >
                  Restore
                </button>
                <button
                  type="button"
                  onClick={() => onDiscardOne(snap)}
                  className="h-7 px-2.5 rounded text-xs text-[#9b9da3] hover:bg-[#2f3137] hover:text-[#e6e6e8]"
                >
                  Discard
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="px-5 py-3 bg-[#202124] border-t border-[#32343a] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onDiscardAll}
          className="h-8 px-3 rounded text-xs font-medium text-[#9b9da3] hover:bg-[#2f3137] hover:text-[#e6e6e8]"
        >
          Discard all
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRestoreAll}
            className="h-8 px-4 rounded text-xs font-medium bg-[#d97757] hover:bg-[#e48a6c] text-[#141518]"
          >
            Restore all
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded text-xs font-medium bg-[#2f3137] hover:bg-[#3a3d45] text-[#e6e6e8]"
          >
            Later
          </button>
        </div>
      </div>
    </ModalBackdrop>
  );
}

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const groups = ['File', 'Edit', 'View', 'Tabs', 'Markdown'] as const;
  return (
    <ModalBackdrop onClose={onClose} widthClass="max-w-xl">
      <div className="px-5 py-4 border-b border-[#32343a] flex items-center justify-between">
        <div>
          <h2 className="text-[15px] font-semibold text-[#f0f0f2]">Keyboard shortcuts</h2>
          <p className="text-[11px] text-[#8f929a] mt-0.5">
            Chords marked W2 intercept Windows WebView2 browser defaults.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close shortcuts dialog"
          className="p-1 rounded text-[#9b9da3] hover:bg-[#33363d] hover:text-[#f0f0f2]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 max-h-[65vh] overflow-y-auto space-y-5">
        {groups.map((group) => {
          const items = SHORTCUT_MANIFEST.filter((s) => s.group === group);
          return (
            <div key={group}>
              <h3 className="text-xs font-semibold text-[#d97757] mb-2">{group}</h3>
              <div className="divide-y divide-[#303238] border border-[#303238] rounded bg-[#1d1e22]">
                {items.map((s) => (
                  <div
                    key={s.id}
                    className="px-3 py-1.5 flex items-center justify-between gap-4 text-xs"
                  >
                    <span className="text-[#dcdde0]">
                      {s.label}
                      {s.webview2Reserved && (
                        <span
                          className="ml-2 text-[10px] text-[#8a8d94]"
                          title={s.notes ?? 'Intercepted WebView2 shortcut'}
                        >
                          W2
                        </span>
                      )}
                    </span>
                    <kbd className="font-mono text-[11px] text-[#c7c9ce] bg-[#27282c] border border-[#34373e] rounded px-1.5 py-0.5">
                      {s.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </ModalBackdrop>
  );
}

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="rp-no-print fixed bottom-10 right-4 z-50 flex flex-col gap-2 max-w-sm">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="px-3.5 py-2.5 rounded-md bg-[#27282c] border border-[#3a3d45] shadow-2xl flex items-start gap-2.5 text-xs text-[#e6e6e8]"
        >
          {t.kind === 'error' || t.kind === 'warn' ? (
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                t.kind === 'error' ? 'text-[#e06c75]' : 'text-[#d9a05b]'
              }`}
            />
          ) : t.kind === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#7eb282]" />
          ) : (
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#d97757]" />
          )}
          <div className="flex-1 min-w-0">
            <div className="font-medium text-[#f0f0f2]">{t.text}</div>
            {t.detail && <div className="mt-0.5 text-[11px] text-[#9b9da3]">{t.detail}</div>}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
            className="text-[#8a8d94] hover:text-[#f0f0f2]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
