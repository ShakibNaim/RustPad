import React, { useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Replace,
  ReplaceAll,
  X,
} from 'lucide-react';
import type { SearchOptions } from '../../editor/searchEngine.ts';

interface FindReplaceBarProps {
  open: boolean;
  replaceOpen: boolean;
  options: SearchOptions;
  replaceText: string;
  matchCount: number;
  currentMatchIndex: number;
  matchCapped: boolean;
  counting: boolean;
  error: string | null;
  onOptionsChange: (next: SearchOptions) => void;
  onReplaceTextChange: (value: string) => void;
  onToggleReplaceOpen: () => void;
  onFindNext: () => void;
  onFindPrev: () => void;
  onReplace: () => void;
  onReplaceAll: () => void;
  onClose: () => void;
}

export function FindReplaceBar({
  open,
  replaceOpen,
  options,
  replaceText,
  matchCount,
  currentMatchIndex,
  matchCapped,
  counting,
  error,
  onOptionsChange,
  onReplaceTextChange,
  onToggleReplaceOpen,
  onFindNext,
  onFindPrev,
  onReplace,
  onReplaceAll,
  onClose,
}: FindReplaceBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [open]);

  if (!open) return null;

  const statusText = error
    ? 'Invalid regex'
    : !options.query
      ? ''
      : counting
        ? '…'
        : matchCount === 0
          ? 'No results'
          : `${currentMatchIndex > 0 ? currentMatchIndex : '–'} of ${matchCount}${matchCapped ? '+' : ''}`;

  const toggleClass = (active: boolean) =>
    `h-6 px-1.5 rounded text-[11px] font-medium transition-colors border ${
      active
        ? 'bg-[rgba(217,119,87,0.16)] border-[rgba(217,119,87,0.45)] text-[#e48a6c]'
        : 'bg-transparent border-transparent text-[#9b9da3] hover:bg-[#33363d] hover:text-[#e6e6e8]'
    }`;

  return (
    <div
      className="rp-no-print absolute top-2 right-3 z-20 w-[390px] max-w-[calc(100%-24px)] bg-[#242529] border border-[#34373e] rounded-md shadow-2xl p-2 flex flex-col gap-1.5"
      role="dialog"
      aria-label="Find and replace"
    >
      {/* Find Row */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleReplaceOpen}
          title={replaceOpen ? 'Hide Replace' : 'Show Replace (Ctrl+H)'}
          aria-label="Toggle Replace row"
          className="h-7 w-6 inline-flex items-center justify-center rounded text-[#9b9da3] hover:bg-[#33363d] hover:text-[#f0f0f2] shrink-0"
        >
          {replaceOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        </button>

        <div className="flex-1 flex items-center bg-[#191a1e] border border-[#34373e] focus-within:border-[#d97757] rounded px-2 h-7 min-w-0">
          <input
            ref={inputRef}
            type="text"
            value={options.query}
            onChange={(e) => onOptionsChange({ ...options, query: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.shiftKey) onFindPrev();
                else onFindNext();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Find"
            className="flex-1 bg-transparent text-xs text-[#e6e6e8] placeholder-[#6c7078] focus:outline-none min-w-0"
            aria-label="Find text"
          />
          {statusText && (
            <span
              className={`ml-1.5 text-[11px] tabular-nums whitespace-nowrap shrink-0 ${
                error ? 'text-[#e06c75]' : 'text-[#8e9198]'
              }`}
            >
              {statusText}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onFindPrev}
          title="Previous match (Shift+F3)"
          aria-label="Previous match"
          className="h-7 w-7 inline-flex items-center justify-center rounded text-[#c9cbd0] hover:bg-[#33363d] hover:text-[#f0f0f2] shrink-0"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onFindNext}
          title="Next match (F3)"
          aria-label="Next match"
          className="h-7 w-7 inline-flex items-center justify-center rounded text-[#c9cbd0] hover:bg-[#33363d] hover:text-[#f0f0f2] shrink-0"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Close (Esc)"
          aria-label="Close find bar"
          className="h-7 w-7 inline-flex items-center justify-center rounded text-[#9b9da3] hover:bg-[#33363d] hover:text-[#f0f0f2] shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Options row */}
      <div className="pl-7 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onOptionsChange({ ...options, caseSensitive: !options.caseSensitive })}
            className={toggleClass(options.caseSensitive)}
            title="Match case"
            aria-pressed={options.caseSensitive}
          >
            Aa
          </button>
          <button
            type="button"
            onClick={() => onOptionsChange({ ...options, wholeWord: !options.wholeWord })}
            className={toggleClass(options.wholeWord)}
            title="Match whole word"
            aria-pressed={options.wholeWord}
          >
            ab
          </button>
          <button
            type="button"
            onClick={() => onOptionsChange({ ...options, regex: !options.regex })}
            className={toggleClass(options.regex)}
            title="Use regular expression"
            aria-pressed={options.regex}
          >
            .*
          </button>
        </div>
        {error && (
          <span className="text-[11px] text-[#e06c75] truncate" title={error}>
            {error}
          </span>
        )}
      </div>

      {/* Replace row */}
      {replaceOpen && (
        <div className="pl-7 flex items-center gap-1.5">
          <input
            type="text"
            value={replaceText}
            onChange={(e) => onReplaceTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (e.ctrlKey || e.metaKey) onReplaceAll();
                else onReplace();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Replace"
            className="flex-1 h-7 bg-[#191a1e] border border-[#34373e] focus:border-[#d97757] rounded px-2 text-xs text-[#e6e6e8] placeholder-[#6c7078] focus:outline-none min-w-0"
            aria-label="Replace text"
          />
          <button
            type="button"
            onClick={onReplace}
            title="Replace current match (Enter)"
            className="h-7 px-2 inline-flex items-center gap-1 rounded text-xs text-[#d6d8dd] bg-[#2f3137] hover:bg-[#3a3d45] whitespace-nowrap shrink-0"
          >
            <Replace className="w-3 h-3" />
            <span>Replace</span>
          </button>
          <button
            type="button"
            onClick={onReplaceAll}
            title="Replace all matches (Ctrl+Enter)"
            className="h-7 px-2 inline-flex items-center gap-1 rounded text-xs text-[#d6d8dd] bg-[#2f3137] hover:bg-[#3a3d45] whitespace-nowrap shrink-0"
          >
            <ReplaceAll className="w-3 h-3" />
            <span>All</span>
          </button>
        </div>
      )}
    </div>
  );
}
