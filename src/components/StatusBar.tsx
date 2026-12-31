import React, { useEffect, useRef, useState } from 'react';
import { getLanguageMeta, LANGUAGES } from '../editor/languages.ts';
import { formatEncodingLabel } from '../features/encoding/encoding.ts';
import type {
  EditorLiveMetrics,
  EncodingId,
  LanguageId,
  LineEnding,
  TabDocument,
} from '../types.ts';

interface StatusBarProps {
  tab: TabDocument;
  metrics: EditorLiveMetrics;
  zoomPercent: number;
  onGoToLine: () => void;
  onSetZoom: (zoom: number) => void;
  onSetLineEnding: (eol: LineEnding) => void;
  onSetEncoding: (encoding: EncodingId) => void;
  onSetLanguage: (lang: LanguageId | 'auto') => void;
  onToggleMarkdownView: () => void;
  onForceHighlight: () => void;
  onOpenEncodingPrompt: () => void;
}

type Popover = 'zoom' | 'eol' | 'encoding' | 'lang' | null;

const ZOOM_PRESETS = [75, 90, 100, 110, 125, 150, 175, 200];
const EOL_OPTIONS: LineEnding[] = ['CRLF', 'LF', 'CR'];
const ENCODING_OPTIONS: Array<{ id: EncodingId; label: string }> = [
  { id: 'utf-8', label: 'UTF-8' },
  { id: 'utf-8-bom', label: 'UTF-8 with BOM' },
  { id: 'utf-16le', label: 'UTF-16 LE' },
  { id: 'ansi', label: 'ANSI (Windows-1252)' },
];

export function StatusBar({
  tab,
  metrics,
  zoomPercent,
  onGoToLine,
  onSetZoom,
  onSetLineEnding,
  onSetEncoding,
  onSetLanguage,
  onToggleMarkdownView,
  onForceHighlight,
  onOpenEncodingPrompt,
}: StatusBarProps) {
  const [popover, setPopover] = useState<Popover>(null);
  const [langFilter, setLangFilter] = useState('');
  const barRef = useRef<HTMLDivElement | null>(null);
  const filterRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!popover) return;
    if (popover === 'lang') {
      requestAnimationFrame(() => filterRef.current?.focus());
    }
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setPopover(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopover(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [popover]);

  const langMeta = getLanguageMeta(tab.resolvedLanguage);
  const filteredLangs = LANGUAGES.filter((l) =>
    l.label.toLowerCase().includes(langFilter.trim().toLowerCase()) ||
    l.id.toLowerCase().includes(langFilter.trim().toLowerCase())
  );

  const itemBtn =
    'h-full px-2.5 inline-flex items-center hover:bg-[#2a2c32] hover:text-[#f0f0f2] transition-colors whitespace-nowrap shrink-0 tabular-nums';

  return (
    <div
      ref={barRef}
      className="rp-no-print h-7 bg-[#202124] border-t border-[#2b2d33] text-[11px] text-[#a7a9b0] flex items-center justify-between px-1 shrink-0 relative z-20"
    >
      {/* Left real document coordinates & counts */}
      <div className="flex items-center h-full min-w-0">
        <button
          type="button"
          onClick={onGoToLine}
          className={itemBtn}
          title="Go to line (Ctrl+G)"
        >
          Ln {metrics.line.toLocaleString()}, Col {metrics.col.toLocaleString()}
        </button>

        <span className="h-3.5 w-px bg-[#32343a]" aria-hidden="true" />

        {metrics.selectedChars > 0 ? (
          <span className="px-2.5 tabular-nums whitespace-nowrap text-[#c9cbd0]">
            {metrics.selectedChars.toLocaleString()} selected
            {metrics.selectedLines > 1 ? ` (${metrics.selectedLines} lines)` : ''}
          </span>
        ) : (
          <span className="px-2.5 tabular-nums whitespace-nowrap">
            {metrics.totalChars.toLocaleString()} chars
            {metrics.wordCount > 0 ? ` · ${metrics.wordCount.toLocaleString()} words` : ''}
          </span>
        )}

        {tab.readOnly && (
          <>
            <span className="h-3.5 w-px bg-[#32343a]" aria-hidden="true" />
            <span className="px-2.5 text-[#d9a05b] whitespace-nowrap">Read-only</span>
          </>
        )}

        {tab.hasMixedLineEndings && (
          <>
            <span className="h-3.5 w-px bg-[#32343a]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setPopover(popover === 'eol' ? null : 'eol')}
              className="h-full px-2.5 text-[#d9a05b] hover:bg-[#2a2c32] whitespace-nowrap"
              title="File originally contained mixed line endings; click to normalize"
            >
              Mixed EOL
            </button>
          </>
        )}

        {tab.budgetFallbackReason && (
          <>
            <span className="h-3.5 w-px bg-[#32343a]" aria-hidden="true" />
            <button
              type="button"
              onClick={onForceHighlight}
              className="h-full px-2.5 text-[#d9a05b] hover:bg-[#2a2c32] whitespace-nowrap"
              title={`${tab.budgetFallbackReason}. Click to override and enable highlighting anyway.`}
            >
              Plain (budget)
            </button>
          </>
        )}
      </div>

      {/* Right interactive Windows 11 metadata controls */}
      <div className="flex items-center h-full shrink-0">
        {tab.resolvedLanguage === 'markdown' && (
          <>
            <button
              type="button"
              onClick={onToggleMarkdownView}
              className={`${itemBtn} ${tab.markdownView === 'formatted' ? 'text-[#e48a6c]' : ''}`}
              title="Toggle Raw / Formatted Markdown view"
            >
              {tab.markdownView === 'formatted' ? 'Formatted' : 'Raw MD'}
            </button>
            <span className="h-3.5 w-px bg-[#32343a]" aria-hidden="true" />
          </>
        )}

        {/* Zoom */}
        <div className="relative h-full">
          <button
            type="button"
            onClick={() => setPopover(popover === 'zoom' ? null : 'zoom')}
            className={itemBtn}
            title="Zoom level"
          >
            {zoomPercent}%
          </button>
          {popover === 'zoom' && (
            <div className="absolute right-0 bottom-8 w-28 py-1 bg-[#27282c] border border-[#32343a] rounded-md shadow-2xl">
              {ZOOM_PRESETS.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => {
                    onSetZoom(z);
                    setPopover(null);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-xs tabular-nums hover:bg-[#33363d] ${
                    z === zoomPercent ? 'text-[#e48a6c]' : 'text-[#e6e6e8]'
                  }`}
                >
                  {z}%
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="h-3.5 w-px bg-[#32343a]" aria-hidden="true" />

        {/* Line endings */}
        <div className="relative h-full">
          <button
            type="button"
            onClick={() => setPopover(popover === 'eol' ? null : 'eol')}
            className={itemBtn}
            title="Line ending format (click to convert)"
          >
            {tab.lineEnding}
          </button>
          {popover === 'eol' && (
            <div className="absolute right-0 bottom-8 w-36 py-1 bg-[#27282c] border border-[#32343a] rounded-md shadow-2xl">
              {EOL_OPTIONS.map((eol) => (
                <button
                  key={eol}
                  type="button"
                  onClick={() => {
                    onSetLineEnding(eol);
                    setPopover(null);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-xs hover:bg-[#33363d] flex items-center justify-between ${
                    eol === tab.lineEnding ? 'text-[#e48a6c]' : 'text-[#e6e6e8]'
                  }`}
                >
                  <span>{eol}</span>
                  <span className="text-[10px] text-[#7f828a]">
                    {eol === 'CRLF' ? 'Windows' : eol === 'LF' ? 'Unix' : 'Classic'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="h-3.5 w-px bg-[#32343a]" aria-hidden="true" />

        {/* Encoding */}
        <div className="relative h-full">
          <button
            type="button"
            onClick={() => {
              if (tab.encodingConfidence === 'ambiguous') {
                onOpenEncodingPrompt();
              } else {
                setPopover(popover === 'encoding' ? null : 'encoding');
              }
            }}
            className={`${itemBtn} ${tab.encodingConfidence === 'ambiguous' ? 'text-[#d9a05b]' : ''}`}
            title={
              tab.encodingConfidence === 'ambiguous'
                ? 'Ambiguous legacy encoding — click to inspect and choose decoding'
                : 'Character encoding for saving'
            }
          >
            {formatEncodingLabel(tab.encoding, tab.encodingConfidence)}
          </button>
          {popover === 'encoding' && (
            <div className="absolute right-0 bottom-8 w-44 py-1 bg-[#27282c] border border-[#32343a] rounded-md shadow-2xl">
              {ENCODING_OPTIONS.map((enc) => (
                <button
                  key={enc.id}
                  type="button"
                  onClick={() => {
                    onSetEncoding(enc.id);
                    setPopover(null);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-xs hover:bg-[#33363d] ${
                    enc.id === tab.encoding ? 'text-[#e48a6c]' : 'text-[#e6e6e8]'
                  }`}
                >
                  {enc.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <span className="h-3.5 w-px bg-[#32343a]" aria-hidden="true" />

        {/* Searchable language picker */}
        <div className="relative h-full">
          <button
            type="button"
            onClick={() => {
              setLangFilter('');
              setPopover(popover === 'lang' ? null : 'lang');
            }}
            className={itemBtn}
            title="Select syntax highlighting language"
          >
            {tab.budgetFallbackReason ? 'Plain Text' : langMeta.label}
          </button>
          {popover === 'lang' && (
            <div className="absolute right-0 bottom-8 w-56 bg-[#27282c] border border-[#32343a] rounded-md shadow-2xl overflow-hidden">
              <div className="p-1.5 border-b border-[#34373e]">
                <input
                  ref={filterRef}
                  type="text"
                  value={langFilter}
                  onChange={(e) => setLangFilter(e.target.value)}
                  placeholder="Filter languages…"
                  className="w-full h-7 px-2 bg-[#191a1e] border border-[#34373e] focus:border-[#d97757] rounded text-xs text-[#e6e6e8] placeholder-[#6c7078] focus:outline-none"
                />
              </div>
              <div className="max-h-64 overflow-y-auto py-1">
                <button
                  type="button"
                  onClick={() => {
                    onSetLanguage('auto');
                    setPopover(null);
                  }}
                  className={`w-full px-3 py-1.5 text-left text-xs hover:bg-[#33363d] ${
                    tab.languageId === 'auto' ? 'text-[#e48a6c]' : 'text-[#c9cbd0]'
                  }`}
                >
                  Auto-detect ({langMeta.label})
                </button>
                <div className="my-1 border-t border-[#34373e]" />
                {filteredLangs.map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => {
                      onSetLanguage(lang.id);
                      setPopover(null);
                    }}
                    className={`w-full px-3 py-1.5 text-left text-xs hover:bg-[#33363d] ${
                      tab.languageId === lang.id ? 'text-[#e48a6c]' : 'text-[#e6e6e8]'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
