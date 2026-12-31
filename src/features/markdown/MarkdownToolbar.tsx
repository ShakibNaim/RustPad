import React from 'react';
import {
  Bold,
  Code,
  Eraser,
  Eye,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Strikethrough,
  Table,
} from 'lucide-react';
import type { MarkdownViewMode } from '../../types.ts';

interface MarkdownToolbarProps {
  viewMode: MarkdownViewMode;
  onToggleViewMode: () => void;
  onBold: () => void;
  onItalic: () => void;
  onStrikethrough: () => void;
  onHeading: (level: 1 | 2 | 3) => void;
  onBulletList: () => void;
  onNumberedList: () => void;
  onInlineCode: () => void;
  onCodeBlock: () => void;
  onLink: () => void;
  onInsertTable: () => void;
  onClearFormatting: () => void;
}

function ToolButton({
  title,
  onClick,
  disabled,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled}
      className="h-7 w-7 inline-flex items-center justify-center rounded text-[#c7c9ce] hover:text-[#f0f0f2] hover:bg-[#2f3137] disabled:opacity-35 disabled:hover:bg-transparent transition-colors shrink-0"
    >
      {children}
    </button>
  );
}

export function MarkdownToolbar({
  viewMode,
  onToggleViewMode,
  onBold,
  onItalic,
  onStrikethrough,
  onHeading,
  onBulletList,
  onNumberedList,
  onInlineCode,
  onCodeBlock,
  onLink,
  onInsertTable,
  onClearFormatting,
}: MarkdownToolbarProps) {
  const isFormatted = viewMode === 'formatted';

  return (
    <div
      className="rp-no-print h-9 px-3 bg-[#1d1e22] border-b border-[#2b2d33] flex items-center justify-between gap-2 overflow-x-auto rp-tab-scroll"
      role="toolbar"
      aria-label="Markdown formatting toolbar"
    >
      <div className="flex items-center gap-0.5 shrink-0">
        <ToolButton title="Bold (Ctrl+B)" onClick={onBold} disabled={isFormatted}>
          <Bold className="w-3.5 h-3.5" />
        </ToolButton>
        <ToolButton title="Italic (Ctrl+I)" onClick={onItalic} disabled={isFormatted}>
          <Italic className="w-3.5 h-3.5" />
        </ToolButton>
        <ToolButton title="Strikethrough" onClick={onStrikethrough} disabled={isFormatted}>
          <Strikethrough className="w-3.5 h-3.5" />
        </ToolButton>

        <span className="mx-1.5 h-4 w-px bg-[#32343a]" aria-hidden="true" />

        <ToolButton title="Heading 1" onClick={() => onHeading(1)} disabled={isFormatted}>
          <Heading1 className="w-3.5 h-3.5" />
        </ToolButton>
        <ToolButton title="Heading 2" onClick={() => onHeading(2)} disabled={isFormatted}>
          <Heading2 className="w-3.5 h-3.5" />
        </ToolButton>
        <ToolButton title="Heading 3" onClick={() => onHeading(3)} disabled={isFormatted}>
          <Heading3 className="w-3.5 h-3.5" />
        </ToolButton>

        <span className="mx-1.5 h-4 w-px bg-[#32343a]" aria-hidden="true" />

        <ToolButton title="Bullet list" onClick={onBulletList} disabled={isFormatted}>
          <List className="w-3.5 h-3.5" />
        </ToolButton>
        <ToolButton title="Numbered list" onClick={onNumberedList} disabled={isFormatted}>
          <ListOrdered className="w-3.5 h-3.5" />
        </ToolButton>

        <span className="mx-1.5 h-4 w-px bg-[#32343a]" aria-hidden="true" />

        <ToolButton title="Inline code" onClick={onInlineCode} disabled={isFormatted}>
          <Code className="w-3.5 h-3.5" />
        </ToolButton>
        <ToolButton title="Code block" onClick={onCodeBlock} disabled={isFormatted}>
          <FileCode2 className="w-3.5 h-3.5" />
        </ToolButton>
        <ToolButton title="Insert link" onClick={onLink} disabled={isFormatted}>
          <Link2 className="w-3.5 h-3.5" />
        </ToolButton>
        <ToolButton title="Insert table" onClick={onInsertTable} disabled={isFormatted}>
          <Table className="w-3.5 h-3.5" />
        </ToolButton>

        <span className="mx-1.5 h-4 w-px bg-[#32343a]" aria-hidden="true" />

        <ToolButton title="Clear formatting" onClick={onClearFormatting} disabled={isFormatted}>
          <Eraser className="w-3.5 h-3.5" />
        </ToolButton>
      </div>

      <button
        type="button"
        onClick={onToggleViewMode}
        className={`h-6 px-2.5 rounded text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors border ${
          isFormatted
            ? 'bg-[rgba(217,119,87,0.14)] border-[rgba(217,119,87,0.45)] text-[#e48a6c]'
            : 'bg-transparent border-[#32343a] text-[#c7c9ce] hover:bg-[#2f3137] hover:text-[#f0f0f2]'
        }`}
        title="Toggle between Raw Markdown and safe Formatted view"
      >
        <Eye className="w-3 h-3" />
        <span>{isFormatted ? 'Raw' : 'Formatted'}</span>
      </button>
    </div>
  );
}
