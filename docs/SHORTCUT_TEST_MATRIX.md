# Legacy WebView2 Keyboard Shortcut Matrix (`src-tauri/`)

> **Note:** The primary Windows 11 release is **`rustpad/`** (pure Rust + Slint, zero WebView2). Use this matrix only when testing the legacy `src-tauri/` / WebView2 reference build. Every shortcut marked **Yes** must call `preventDefault()` before WebView2 processes its browser default.

| Chord | Action | WebView2 Reserved | Menus Closed | Menus Open | Notes |
| --- | --- | --- | --- | --- | --- |
| `Ctrl+N` | New Tab | Yes | [ ] | [ ] | Must not open second OS window |
| `Ctrl+O` | Open… | Yes | [ ] | [ ] | Opens native Windows dialog |
| `Ctrl+S` | Save | Yes | [ ] | [ ] | Atomic save; must not trigger Save Webpage |
| `Ctrl+Shift+S` | Save As… | Yes | [ ] | [ ] | Opens native Save dialog |
| `Ctrl+Alt+S` | Save All | No | [ ] | [ ] | Saves all dirty tabs |
| `Ctrl+W` | Close Tab | Yes | [ ] | [ ] | Prompts if dirty |
| `Ctrl+Tab` | Next Tab | Yes | [ ] | [ ] | Cycles tabs |
| `Ctrl+Shift+Tab` | Previous Tab | Yes | [ ] | [ ] | Cycles tabs backward |
| `Ctrl+P` | Print… | Yes | [ ] | [ ] | Prints clean plain-text mirror |
| `Ctrl+F` | Find… | Yes | [ ] | [ ] | Opens Rustpad bar, NOT WebView2 find |
| `F3` | Find Next | Yes | [ ] | [ ] | Advances match |
| `Shift+F3` | Find Previous | Yes | [ ] | [ ] | Reverses match |
| `Ctrl+H` | Replace… | Yes | [ ] | [ ] | Must not open history |
| `Ctrl+G` | Go To Line… | Yes | [ ] | [ ] | Opens modal |
| `F5` | Time / Date | Yes | [ ] | [ ] | Must NOT reload WebView! |
| `Ctrl+}` | Match Bracket | No | [ ] | [ ] | Jumps to pair |
| `Alt+X` | Unicode Hex Toggle | No | [ ] | [ ] | `2014` ↔ `—` |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom | Yes | [ ] | [ ] | Adjusts editor zoom only |
| `Alt+Z` | Word Wrap | No | [ ] | [ ] | Toggles wrap |
| `Ctrl+,` | Settings | No | [ ] | [ ] | Opens/closes Settings |
| `Ctrl+B` / `Ctrl+I` | Bold / Italic | No | [ ] | [ ] | Active in Markdown Raw mode only |
