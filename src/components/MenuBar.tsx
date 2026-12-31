import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import type { EditorSettings, RecentFileEntry } from '../types.ts';

interface MenuBarProps {
  settings: EditorSettings;
  recentFiles: RecentFileEntry[];
  hasFilePath: boolean;
  isMarkdown: boolean;
  markdownFormatted: boolean;
  onNewTab: () => void;
  onOpen: () => void;
  onOpenRecent: (entry: RecentFileEntry) => void;
  onClearRecent: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onSaveAll: () => void;
  onRevert: () => void;
  onCloseTab: () => void;
  onCloseAllTabs: () => void;
  onPrint: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDelete: () => void;
  onFind: () => void;
  onFindNext: () => void;
  onFindPrev: () => void;
  onReplace: () => void;
  onGoToLine: () => void;
  onSelectAll: () => void;
  onTimestamp: () => void;
  onMatchBracket: () => void;
  onUnicodeHex: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onToggleWordWrap: () => void;
  onToggleStatusBar: () => void;
  onCycleLineNumbers: () => void;
  onToggleMarkdownView: () => void;
  onOpenShortcuts: () => void;
}

type OpenMenu = 'file' | 'edit' | 'view' | null;

function MenuItem({
  label,
  shortcut,
  onClick,
  disabled,
  checked,
}: {
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
  checked?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="w-full px-3 py-1.5 text-left text-xs text-[#e6e6e8] hover:bg-[#33363d] disabled:opacity-40 disabled:hover:bg-transparent flex items-center justify-between gap-6 whitespace-nowrap transition-colors"
    >
      <span className="inline-flex items-center gap-2">
        <span className="w-3.5 inline-flex items-center justify-center text-[#d97757]">
          {checked ? <Check className="w-3.5 h-3.5" /> : null}
        </span>
        <span>{label}</span>
      </span>
      {shortcut && <span className="text-[11px] text-[#8a8d94] tabular-nums">{shortcut}</span>}
    </button>
  );
}

function Divider() {
  return <div className="my-1 border-t border-[#34373e]" />;
}

export function MenuBar(props: MenuBarProps) {
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [recentHovered, setRecentHovered] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) {
      setRecentHovered(false);
      return;
    }
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenu]);

  const act = (fn: () => void) => () => {
    setOpenMenu(null);
    fn();
  };

  const triggerClass = (id: OpenMenu) =>
    `h-6 px-2.5 text-xs rounded transition-colors whitespace-nowrap shrink-0 ${
      openMenu === id
        ? 'bg-[#2f3137] text-[#f0f0f2]'
        : 'text-[#c9cbd0] hover:bg-[#2a2c32] hover:text-[#f0f0f2]'
    }`;

  return (
    <div
      ref={barRef}
      className="rp-no-print h-8 px-2 bg-[#202124] border-b border-[#2b2d33] flex items-center gap-0.5 shrink-0 relative z-30"
      role="menubar"
      aria-label="Application menu bar"
    >
      {/* File Menu */}
      <div className="relative">
        <button
          type="button"
          className={triggerClass('file')}
          onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}
          onMouseEnter={() => openMenu && setOpenMenu('file')}
        >
          File
        </button>
        {openMenu === 'file' && (
          <div className="absolute left-0 top-7 w-56 py-1 bg-[#27282c] border border-[#32343a] rounded-md shadow-2xl">
            <MenuItem label="New Tab" shortcut="Ctrl+N" onClick={act(props.onNewTab)} />
            <MenuItem label="Open…" shortcut="Ctrl+O" onClick={act(props.onOpen)} />

            {/* Recent submenu */}
            <div
              className="relative"
              onMouseEnter={() => setRecentHovered(true)}
              onMouseLeave={() => setRecentHovered(false)}
            >
              <button
                type="button"
                className="w-full px-3 py-1.5 text-left text-xs text-[#e6e6e8] hover:bg-[#33363d] flex items-center justify-between gap-4"
              >
                <span className="inline-flex items-center gap-2">
                  <span className="w-3.5" />
                  <span>Recent Files</span>
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-[#8a8d94]" />
              </button>
              {recentHovered && (
                <div className="absolute left-full top-0 ml-0.5 w-64 py-1 bg-[#27282c] border border-[#32343a] rounded-md shadow-2xl">
                  {props.recentFiles.length === 0 ? (
                    <div className="px-3 py-2 text-xs text-[#7d8088]">No recent files</div>
                  ) : (
                    <>
                      {props.recentFiles.slice(0, 10).map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          onClick={act(() => props.onOpenRecent(entry))}
                          className="w-full px-3 py-1.5 text-left text-xs text-[#e6e6e8] hover:bg-[#33363d] truncate"
                          title={entry.filePath}
                        >
                          {entry.title}
                        </button>
                      ))}
                      <Divider />
                      <button
                        type="button"
                        onClick={act(props.onClearRecent)}
                        className="w-full px-3 py-1.5 text-left text-xs text-[#9b9da3] hover:bg-[#33363d] hover:text-[#e6e6e8]"
                      >
                        Clear Recent List
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <Divider />
            <MenuItem label="Save" shortcut="Ctrl+S" onClick={act(props.onSave)} />
            <MenuItem label="Save As…" shortcut="Ctrl+Shift+S" onClick={act(props.onSaveAs)} />
            <MenuItem label="Save All" shortcut="Ctrl+Alt+S" onClick={act(props.onSaveAll)} />
            <MenuItem label="Revert to Saved" onClick={act(props.onRevert)} disabled={!props.hasFilePath} />
            <Divider />
            <MenuItem label="Print…" shortcut="Ctrl+P" onClick={act(props.onPrint)} />
            <Divider />
            <MenuItem label="Close Tab" shortcut="Ctrl+W" onClick={act(props.onCloseTab)} />
            <MenuItem label="Close All Tabs" onClick={act(props.onCloseAllTabs)} />
          </div>
        )}
      </div>

      {/* Edit Menu */}
      <div className="relative">
        <button
          type="button"
          className={triggerClass('edit')}
          onClick={() => setOpenMenu(openMenu === 'edit' ? null : 'edit')}
          onMouseEnter={() => openMenu && setOpenMenu('edit')}
        >
          Edit
        </button>
        {openMenu === 'edit' && (
          <div className="absolute left-0 top-7 w-56 py-1 bg-[#27282c] border border-[#32343a] rounded-md shadow-2xl">
            <MenuItem label="Undo" shortcut="Ctrl+Z" onClick={act(props.onUndo)} />
            <MenuItem label="Redo" shortcut="Ctrl+Y" onClick={act(props.onRedo)} />
            <Divider />
            <MenuItem label="Cut" shortcut="Ctrl+X" onClick={act(props.onCut)} />
            <MenuItem label="Copy" shortcut="Ctrl+C" onClick={act(props.onCopy)} />
            <MenuItem label="Paste" shortcut="Ctrl+V" onClick={act(props.onPaste)} />
            <MenuItem label="Delete" shortcut="Del" onClick={act(props.onDelete)} />
            <Divider />
            <MenuItem label="Find…" shortcut="Ctrl+F" onClick={act(props.onFind)} />
            <MenuItem label="Find Next" shortcut="F3" onClick={act(props.onFindNext)} />
            <MenuItem label="Find Previous" shortcut="Shift+F3" onClick={act(props.onFindPrev)} />
            <MenuItem label="Replace…" shortcut="Ctrl+H" onClick={act(props.onReplace)} />
            <MenuItem label="Go To Line…" shortcut="Ctrl+G" onClick={act(props.onGoToLine)} />
            <Divider />
            <MenuItem label="Select All" shortcut="Ctrl+A" onClick={act(props.onSelectAll)} />
            <MenuItem label="Time / Date" shortcut="F5" onClick={act(props.onTimestamp)} />
            <MenuItem label="Match Bracket" shortcut="Ctrl+}" onClick={act(props.onMatchBracket)} />
            <MenuItem label="Unicode Hex Toggle" shortcut="Alt+X" onClick={act(props.onUnicodeHex)} />
          </div>
        )}
      </div>

      {/* View Menu */}
      <div className="relative">
        <button
          type="button"
          className={triggerClass('view')}
          onClick={() => setOpenMenu(openMenu === 'view' ? null : 'view')}
          onMouseEnter={() => openMenu && setOpenMenu('view')}
        >
          View
        </button>
        {openMenu === 'view' && (
          <div className="absolute left-0 top-7 w-60 py-1 bg-[#27282c] border border-[#32343a] rounded-md shadow-2xl">
            <MenuItem label="Zoom In" shortcut="Ctrl++" onClick={act(props.onZoomIn)} />
            <MenuItem label="Zoom Out" shortcut="Ctrl+-" onClick={act(props.onZoomOut)} />
            <MenuItem label="Restore Default Zoom" shortcut="Ctrl+0" onClick={act(props.onZoomReset)} />
            <Divider />
            <MenuItem
              label="Word Wrap"
              shortcut="Alt+Z"
              checked={props.settings.wordWrap}
              onClick={act(props.onToggleWordWrap)}
            />
            <MenuItem
              label={`Line Numbers (${
                props.settings.lineNumbers === 'auto'
                  ? 'Auto'
                  : props.settings.lineNumbers === 'on'
                    ? 'On'
                    : 'Off'
              })`}
              onClick={act(props.onCycleLineNumbers)}
            />
            <MenuItem
              label="Status Bar"
              checked={props.settings.showStatusBar}
              onClick={act(props.onToggleStatusBar)}
            />
            {props.isMarkdown && (
              <>
                <Divider />
                <MenuItem
                  label="Formatted Markdown View"
                  checked={props.markdownFormatted}
                  onClick={act(props.onToggleMarkdownView)}
                />
              </>
            )}
            <Divider />
            <MenuItem label="Keyboard Shortcuts…" onClick={act(props.onOpenShortcuts)} />
          </div>
        )}
      </div>
    </div>
  );
}
