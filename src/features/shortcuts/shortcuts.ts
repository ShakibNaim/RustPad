export interface ShortcutSpec {
  id: string;
  group: 'File' | 'Edit' | 'View' | 'Tabs' | 'Markdown';
  label: string;
  keys: string;
  webview2Reserved: boolean;
  notes?: string;
}

/**
 * Authoritative Windows 11 Notepad + Rustpad keyboard shortcut table.
 * WebView2-reserved chords are explicitly flagged so automated test suites
 * verify preventDefault() interception with menus open and closed.
 */
export const SHORTCUT_MANIFEST: ShortcutSpec[] = [
  { id: 'new_tab', group: 'File', label: 'New Tab', keys: 'Ctrl+N', webview2Reserved: true, notes: 'Intercepts WebView2 new window' },
  { id: 'open', group: 'File', label: 'Open…', keys: 'Ctrl+O', webview2Reserved: true, notes: 'Intercepts browser open file' },
  { id: 'save', group: 'File', label: 'Save', keys: 'Ctrl+S', webview2Reserved: true, notes: 'Intercepts browser save page' },
  { id: 'save_as', group: 'File', label: 'Save As…', keys: 'Ctrl+Shift+S', webview2Reserved: true },
  { id: 'save_all', group: 'File', label: 'Save All', keys: 'Ctrl+Alt+S', webview2Reserved: false },
  { id: 'close_tab', group: 'Tabs', label: 'Close Tab', keys: 'Ctrl+W', webview2Reserved: true, notes: 'Intercepts browser close tab' },
  { id: 'next_tab', group: 'Tabs', label: 'Next Tab', keys: 'Ctrl+Tab', webview2Reserved: true },
  { id: 'prev_tab', group: 'Tabs', label: 'Previous Tab', keys: 'Ctrl+Shift+Tab', webview2Reserved: true },
  { id: 'print', group: 'File', label: 'Print…', keys: 'Ctrl+P', webview2Reserved: true, notes: 'Intercepts WebView2 print dialog' },

  { id: 'undo', group: 'Edit', label: 'Undo', keys: 'Ctrl+Z', webview2Reserved: false },
  { id: 'redo', group: 'Edit', label: 'Redo', keys: 'Ctrl+Y', webview2Reserved: false },
  { id: 'find', group: 'Edit', label: 'Find…', keys: 'Ctrl+F', webview2Reserved: true, notes: 'Intercepts browser native find bar' },
  { id: 'find_next', group: 'Edit', label: 'Find Next', keys: 'F3', webview2Reserved: true, notes: 'Intercepts browser find next' },
  { id: 'find_prev', group: 'Edit', label: 'Find Previous', keys: 'Shift+F3', webview2Reserved: true },
  { id: 'replace', group: 'Edit', label: 'Replace…', keys: 'Ctrl+H', webview2Reserved: true, notes: 'Intercepts browser history shortcut' },
  { id: 'goto_line', group: 'Edit', label: 'Go To Line…', keys: 'Ctrl+G', webview2Reserved: true, notes: 'Intercepts browser find next alias' },
  { id: 'select_all', group: 'Edit', label: 'Select All', keys: 'Ctrl+A', webview2Reserved: false },
  { id: 'timestamp', group: 'Edit', label: 'Time / Date', keys: 'F5', webview2Reserved: true, notes: 'Intercepts browser page reload!' },
  { id: 'match_bracket', group: 'Edit', label: 'Match Bracket', keys: 'Ctrl+}', webview2Reserved: false },
  { id: 'unicode_hex', group: 'Edit', label: 'Unicode Hex Toggle', keys: 'Alt+X', webview2Reserved: false },

  { id: 'zoom_in', group: 'View', label: 'Zoom In', keys: 'Ctrl++', webview2Reserved: true, notes: 'Intercepts browser page zoom' },
  { id: 'zoom_out', group: 'View', label: 'Zoom Out', keys: 'Ctrl+-', webview2Reserved: true, notes: 'Intercepts browser page zoom' },
  { id: 'zoom_reset', group: 'View', label: 'Restore Default Zoom', keys: 'Ctrl+0', webview2Reserved: true, notes: 'Intercepts browser zoom reset' },
  { id: 'word_wrap', group: 'View', label: 'Toggle Word Wrap', keys: 'Alt+Z', webview2Reserved: false },
  { id: 'settings', group: 'View', label: 'Settings', keys: 'Ctrl+,', webview2Reserved: false },

  { id: 'md_bold', group: 'Markdown', label: 'Bold (Markdown)', keys: 'Ctrl+B', webview2Reserved: false },
  { id: 'md_italic', group: 'Markdown', label: 'Italic (Markdown)', keys: 'Ctrl+I', webview2Reserved: false },
];

export function formatTimestamp(): string {
  const now = new Date();
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const date = now.toLocaleDateString();
  return `${time} ${date}`;
}
