# Native Rustpad Keyboard Shortcut Matrix (`rustpad/`)

> **Note:** Verify these shortcuts in the pure-Rust **Slint** desktop app (`rustpad/`, zero WebView2). The interactive browser demo (`src/`) may differ from native behavior.

| Chord | Action | Menus Closed | Menus / Popovers Open | Notes |
| --- | --- | :---: | :---: | --- |
| `Ctrl+N` | New Tab | [ ] | [ ] | Opens a new untitled tab inside the same window |
| `Ctrl+O` | Open… | [ ] | [ ] | Opens native Windows file dialog |
| `Ctrl+S` | Save | [ ] | [ ] | Atomic temp-file write + `sync_all` + `.rustpad.bak` rollback |
| `Ctrl+Shift+S` | Save As… | [ ] | [ ] | Opens native Save dialog |
| `Ctrl+Alt+S` | Save All | [ ] | [ ] | Saves all dirty tabs |
| `Ctrl+W` | Close Tab | [ ] | [ ] | Shows `Save / Don't Save / Cancel` prompt if dirty |
| `Ctrl+Tab` | Next Tab | [ ] | [ ] | Cycles tabs forward |
| `Ctrl+Shift+Tab` | Previous Tab | [ ] | [ ] | Cycles tabs backward |
| `Ctrl+F` | Find… | [ ] | [ ] | Opens floating Find card (pre-fills single-line selection) |
| `F3` | Find Next | [ ] | [ ] | Advances match |
| `Shift+F3` | Find Previous | [ ] | [ ] | Reverses match |
| `Ctrl+H` | Replace… | [ ] | [ ] | Opens Find & Replace card |
| `Ctrl+G` | Go To Line… | [ ] | [ ] | Opens Go To Line modal |
| `F5` | Insert Time / Date | [ ] | [ ] | Inserts UTC `YYYY-MM-DD HH:MM` timestamp |
| `Ctrl+}` | Match Bracket | [ ] | [ ] | Jumps to matching `()[]{}` pair |
| `Alt+X` | Unicode Hex Toggle | [ ] | [ ] | Toggles `2014` ↔ `—` |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom In / Out / Reset | [ ] | [ ] | Clamped 50%–250% |
| `Alt+Z` | Word Wrap | [ ] | [ ] | Toggles line wrapping |
| `Ctrl+,` | Settings | [ ] | [ ] | Opens full-page Settings view |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo | [ ] | [ ] | Also `Ctrl+Shift+Z` for Redo |
| `Ctrl+A` | Select All | [ ] | [ ] | Selects entire active buffer |
