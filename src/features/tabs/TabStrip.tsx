import React, { useEffect, useRef, useState } from 'react';
import { Plus, Settings, X } from 'lucide-react';
import type { TabDocument } from '../../types.ts';

interface TabStripProps {
  tabs: TabDocument[];
  activeTabId: string | null;
  settingsOpen: boolean;
  onSelectTab: (id: string) => void;
  onNewTab: () => void;
  onCloseTab: (id: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseToRight: (id: string) => void;
  onDuplicateTab: (id: string) => void;
  onReorderTabs: (sourceId: string, targetId: string) => void;
  onToggleSettings: () => void;
  onCopyFileName: (name: string) => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  tabId: string;
}

export function TabStrip({
  tabs,
  activeTabId,
  settingsOpen,
  onSelectTab,
  onNewTab,
  onCloseTab,
  onCloseOthers,
  onCloseToRight,
  onDuplicateTab,
  onReorderTabs,
  onToggleSettings,
  onCopyFileName,
}: TabStripProps) {
  const [dragTabId, setDragTabId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const contextTab = menu ? tabs.find((t) => t.id === menu.tabId) : undefined;
  const contextIndex = menu ? tabs.findIndex((t) => t.id === menu.tabId) : -1;

  return (
    <div className="rp-no-print h-10 bg-[#141518] border-b border-[#292b31] flex items-end px-2 gap-1 shrink-0">
      {/* Subtle wordmark — clean single text element */}
      <div className="h-9 px-2.5 flex items-center shrink-0 mr-1">
        <span className="text-[13px] font-semibold tracking-tight whitespace-nowrap">
          <span className="text-[#d97757]">Rust</span>
          <span className="text-[#f0f0f2]">pad</span>
        </span>
      </div>

      {/* Scrollable browser-style tabs */}
      <div
        className="flex-1 flex items-end gap-0.5 overflow-x-auto rp-tab-scroll min-w-0"
        role="tablist"
        aria-label="Open documents"
      >
        {tabs.map((tab) => {
          const isActive = !settingsOpen && tab.id === activeTabId;
          const isDragOver = dragOverId === tab.id && dragTabId !== tab.id;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              draggable
              onDragStart={(e) => {
                setDragTabId(tab.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', tab.id);
              }}
              onDragOver={(e) => {
                if (!dragTabId || dragTabId === tab.id) return;
                e.preventDefault();
                setDragOverId(tab.id);
              }}
              onDragLeave={() => {
                if (dragOverId === tab.id) setDragOverId(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const src = e.dataTransfer.getData('text/plain') || dragTabId;
                if (src && src !== tab.id) {
                  onReorderTabs(src, tab.id);
                }
                setDragTabId(null);
                setDragOverId(null);
              }}
              onDragEnd={() => {
                setDragTabId(null);
                setDragOverId(null);
              }}
              onClick={() => onSelectTab(tab.id)}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault();
                  onCloseTab(tab.id);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ x: e.clientX, y: e.clientY, tabId: tab.id });
              }}
              title={tab.filePath && !tab.filePath.startsWith('local:') && !tab.filePath.startsWith('fsa:') ? tab.filePath : tab.title}
              className={`group relative h-[34px] max-w-[210px] min-w-[116px] px-3 flex items-center gap-2 rounded-t-md cursor-pointer transition-colors shrink-0 select-none ${
                isActive
                  ? 'bg-[#202124] text-[#f0f0f2] border-x border-t border-[#32343a]'
                  : 'bg-transparent text-[#9b9da3] hover:bg-[#1c1d21] hover:text-[#d8dae0] border-x border-t border-transparent'
              } ${isDragOver ? 'ring-1 ring-[#d97757]' : ''}`}
            >
              {/* Subtle 2px top rust edge on active tab */}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[2px] bg-[#d97757] rounded-t-md"
                />
              )}

              <span className="flex-1 text-xs font-medium truncate">
                {tab.title}
              </span>

              {/* Unsaved dirty dot or close button */}
              <button
                type="button"
                aria-label={tab.isDirty ? `Close ${tab.title} (unsaved changes)` : `Close ${tab.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(tab.id);
                }}
                className="w-5 h-5 inline-flex items-center justify-center rounded hover:bg-[#32343a] text-[#9b9da3] hover:text-[#f0f0f2] transition-colors shrink-0"
              >
                {tab.isDirty ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-[#d97757] group-hover:hidden" />
                    <X className="w-3 h-3 hidden group-hover:block" />
                  </>
                ) : (
                  <X className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                )}
              </button>
            </div>
          );
        })}

        {/* New tab button */}
        <button
          type="button"
          onClick={onNewTab}
          title="New tab (Ctrl+N)"
          aria-label="New tab"
          className="h-[30px] w-[30px] mb-[2px] ml-0.5 inline-flex items-center justify-center rounded text-[#9b9da3] hover:text-[#f0f0f2] hover:bg-[#24262b] transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Far-right Settings button */}
      <div className="h-9 flex items-center shrink-0 pl-1">
        <button
          type="button"
          onClick={onToggleSettings}
          title="Settings (Ctrl+,)"
          aria-label="Settings"
          aria-pressed={settingsOpen}
          className={`h-7 w-7 inline-flex items-center justify-center rounded transition-colors ${
            settingsOpen
              ? 'bg-[rgba(217,119,87,0.16)] text-[#e48a6c]'
              : 'text-[#9b9da3] hover:text-[#f0f0f2] hover:bg-[#24262b]'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Tab right-click context menu */}
      {menu && contextTab && (
        <div
          ref={menuRef}
          style={{ left: Math.min(menu.x, window.innerWidth - 190), top: menu.y }}
          className="fixed z-50 w-44 py-1 bg-[#27282c] border border-[#32343a] rounded-md shadow-xl text-xs text-[#e6e6e8]"
          role="menu"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCloseTab(contextTab.id);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#33363d] flex items-center justify-between"
          >
            <span>Close</span>
            <span className="text-[#8a8d94]">Ctrl+W</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={tabs.length <= 1}
            onClick={() => {
              onCloseOthers(contextTab.id);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#33363d] disabled:opacity-40"
          >
            Close Others
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={contextIndex >= tabs.length - 1}
            onClick={() => {
              onCloseToRight(contextTab.id);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#33363d] disabled:opacity-40"
          >
            Close to Right
          </button>
          <div className="my-1 border-t border-[#34373e]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDuplicateTab(contextTab.id);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#33363d]"
          >
            Duplicate Tab
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onCopyFileName(contextTab.title);
              setMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#33363d]"
          >
            Copy File Name
          </button>
        </div>
      )}
    </div>
  );
}
