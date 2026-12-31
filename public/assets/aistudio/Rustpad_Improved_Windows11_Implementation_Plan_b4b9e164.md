# Rustpad — Improved Windows 11 Notepad Alternative
## Implementation plan · Rust-powered desktop edition

> **Upgrade rule: improve only; do not downgrade.** Preserve every feature, workflow, visual decision, shortcut, language, encoding, and behavior in the original Rustpad plan. This revision upgrades the delivery target from a browser-only web app to a lightweight Windows desktop application and adds reliability, security, performance, and release requirements.

---

## 1. Product definition

Build **Rustpad**, a fast, quiet, privacy-first Windows 11 text editor and Notepad alternative.

It must open directly into the editor, remain responsive, and avoid unnecessary features or background work. It is not an IDE, cloud notes app, AI writing tool, or Electron application.

### Non-negotiable principles

- No AI, Copilot, accounts, cloud sync, telemetry, analytics, ads, tracking, or network calls at runtime.
- No Electron, Monaco, embedded database server, plugin marketplace, or unnecessary background service.
- No feature removals from the original plan.
- No forced sign-in, onboarding wizard, welcome marketing, or upgrade prompts.
- Local-first by default; documents remain on the user's device.
- Keep the original Graphite Mica dark visual direction and muted rust accent.
- The application must remain useful offline after installation.

## 2. Technology architecture

### Recommended stack

| Layer | Technology | Responsibility |
|---|---|---|
| Desktop shell | Tauri 2 | Native Windows window, lifecycle, packaging and OS integration |
| Core/backend | Rust | File I/O, encoding, recovery, filesystem watching and safe commands |
| UI | React + TypeScript | Tabs, menus, settings, dialogs and status bar |
| Editor | CodeMirror 6 | Editing, selection, undo/redo, viewport rendering and language support |
| Styling | Existing CSS/Tailwind setup | Graphite Mica design; avoid adding a large component library |
| Session metadata | Small versioned JSON or SQLite | Settings, tab metadata and recovery index |
| Large document/recovery data | App-local files, optionally SQLite after profiling | Durable local drafts and snapshots |

**Architecture clarification:** Tauri is a Rust-powered desktop app whose interface is rendered by the Windows WebView2 runtime. It is not a fully Rust-rendered GUI. This is the recommended low-bloat compromise because it preserves React and CodeMirror while moving privileged file operations into Rust. WebView2 is included with Windows 11. [Tauri architecture](https://v2.tauri.app/concept/architecture/) · [WebView versions](https://v2.tauri.app/reference/webview-versions/)

Do not add a database merely for fashion. Start with versioned local metadata plus durable document snapshots. Introduce SQLite only if measured recovery/indexing needs justify it. Never put very large document bodies into `localStorage`.

### Suggested project structure

```text
rustpad/
├── src/                         # React UI
│   ├── app/
│   ├── components/
│   ├── editor/
│   ├── features/
│   │   ├── tabs/
│   │   ├── file-io/
│   │   ├── find-replace/
│   │   ├── markdown/
│   │   ├── settings/
│   │   └── session/
│   ├── styles/
│   └── main.tsx
├── src-tauri/
│   ├── src/
│   │   ├── commands/
│   │   ├── file_io/
│   │   ├── encoding/
│   │   ├── recovery/
│   │   ├── watcher/
│   │   └── lib.rs
│   ├── capabilities/
│   ├── icons/
│   ├── Cargo.toml
│   └── tauri.conf.json
├── package.json
└── README.md
```

Keep Rust commands narrow and typed. The frontend should request operations; it should not receive unrestricted filesystem access.

## 3. Original feature set — preserve in full

All items below remain in scope.

### Editing and tabs

- Full-viewport editor on launch.
- Multiple tabs, new tab, close tab, drag-to-reorder and middle-click close.
- Dirty-state indicator and Save / Don't Save / Cancel confirmation.
- Tab context menu: Close, Close Others, Close to Right, Duplicate, Copy File Name.
- Session restoration including content, cursor, selection, scroll position, language and dirty state.
- Multi-level undo/redo, bracket matching, selection, clipboard, indentation and tab-size controls.
- Word wrap, zoom, line numbers, status bar and font preferences.

### File operations

- Open, Save, Save As, Save All, Revert and recent files.
- Native Windows open/save dialogs.
- Drag-and-drop files onto the application.
- File association support for text and supported code/config formats, with user consent.
- Preserve detected encoding and line endings unless the user explicitly converts them.
- Dirty-state tracking against the last successfully saved snapshot.
- External file-change detection with a safe reload/keep-current/compare decision. Never silently overwrite external changes.
- Clear errors for access denied, missing files, locked files, invalid paths and failed writes.

### Encoding and line endings

Retain support for:
- UTF-8
- UTF-8 BOM
- UTF-16 LE
- ANSI / Windows code page where it can be identified reliably

Retain:
- CRLF
- LF
- CR

Do not silently label an unknown legacy byte sequence as ANSI and pretend it was decoded losslessly. If detection is ambiguous, explain the uncertainty and offer a safe choice. Preserve original bytes or keep the document in a recoverable state until the user chooses.

### Find and replace

- Ctrl+F and Ctrl+H.
- Match case, whole word, regex, wrap-around, previous/next, replace and replace all.
- Live match count and current match index.
- Safe invalid-regex handling without crashing or freezing the editor.
- Search highlighting and keyboard navigation.

### Markdown

- Context-sensitive formatting strip only for Markdown documents/mode.
- Bold, italic, strikethrough, headings, lists, inline code, code blocks, links, table insertion and clear formatting.
- Raw / Formatted view.
- Safe rendering: never inject untrusted Markdown HTML directly into the DOM.
- Preserve source text exactly when switching between raw and formatted views.

### Language support

Keep automatic detection and syntax highlighting for all originally listed formats:
Plain Text, Rust, TypeScript, JavaScript, JSX/TSX, Python, JSON, TOML, YAML, HTML, CSS/SCSS, SQL, C, C++, C#, Go, Java, Shell/Bash, PowerShell, Markdown, XML, INI/Properties/ENV, Diff/Patch and Log.

- Auto-enable line numbers for code, markup and config files.
- Hide them by default for plain text and logs, while allowing manual override.
- Disable smart spellcheck for code and logs by default.
- Do not eagerly load every language parser if it increases startup cost; lazy-load language support on demand while ensuring the editor is immediately usable.

### Settings and status bar

Preserve the original settings for font family, size and weight; line height; tab width; indentation; word wrap; line numbers; status bar; Markdown toolbar; spellcheck; startup behavior; default encoding and line ending; session reset.

Preserve interactive status metadata for Ln/Col, character count, zoom, line endings, encoding, language and Markdown view state.

### Original shortcuts

Preserve all shortcuts already specified in the source plan, including Ctrl+N, Ctrl+O, Ctrl+S, Ctrl+W, Ctrl+F, Ctrl+H, Ctrl+G, F3, F5, Ctrl+Alt+S, Ctrl+}, Alt+X, undo/redo and standard clipboard shortcuts. Resolve shortcut conflicts explicitly and document the final mapping. Keyboard shortcuts must work when menus are closed.

---

## 4. Rust backend responsibilities

Move these responsibilities out of browser-only APIs and into Rust:

1. Open/save/read/write and Save As.
2. Encoding detection and byte-accurate encoding.
3. Line-ending detection and conversion.
4. Atomic save strategy and backup/recovery handling.
5. File metadata and external-change detection.
6. Session recovery persistence.
7. Recent-file metadata.
8. Optional file watching, with watching enabled only for open documents and disposed when no longer needed.

### Safe save strategy

- Write to a temporary file in the destination directory.
- Flush and close the temporary file.
- Replace the target using a platform-appropriate safe operation.
- Retain a recoverable previous version until the new save succeeds.
- Never clear the dirty flag until the write succeeds.
- Handle permissions, disk-full errors, file locks and interrupted writes.
- Preserve file attributes where practical and avoid changing unrelated metadata.

Use Rust's standard filesystem APIs where appropriate; Tauri's filesystem plugin is optional, not mandatory. Keep the dependency surface small. [Tauri filesystem guidance](https://v2.tauri.app/plugin/file-system/)

### Security boundary

- Use Tauri capabilities with least-privilege permissions.
- Grant file access only through user-selected files and explicitly required app-data locations.
- Do not grant unrestricted filesystem scopes to the WebView.
- Validate every path and operation in Rust.
- Keep command inputs typed and bounded.
- Use a restrictive Content Security Policy.
- No remote content, remote scripts or external font downloads at runtime.
- Do not expose shell execution or arbitrary command execution to the frontend.

[Tauri security model](https://v2.tauri.app/security/) · [Capabilities](https://v2.tauri.app/security/capabilities/)

---

## 5. Reliability and data-loss prevention

This is a critical upgrade, not an optional extra.

- Autosave recovery snapshots after a short debounce, and immediately on important lifecycle events where possible.
- Keep recovery data separate from the original source file. Autosave must not unexpectedly overwrite the user's file.
- Use atomic snapshot writes and versioned recovery metadata.
- On startup, detect an unclean previous shutdown and offer recovery for unsaved documents.
- Preserve the last known good snapshot if a newer snapshot is incomplete or corrupt.
- Keep recovery storage bounded with configurable retention and safe cleanup.
- Do not delete a recovery snapshot until the corresponding document is safely saved or the user explicitly discards it.
- Handle application close, Windows shutdown and process termination without assuming every exit event will run.
- Test crashes and forced termination, not just normal closing.

---

## 6. Performance requirements

Do not promise arbitrary file sizes or 60 FPS without benchmarks. Define a repeatable performance test suite and publish measured results.

### Performance design

- Keep CodeMirror 6; do not replace it with Monaco or a plain textarea overlay.
- Use CodeMirror's viewport-based rendering and incremental updates.
- Avoid full-document React state updates on every keystroke.
- Keep editor state in the editor engine; synchronize only required metadata.
- Debounce persistence, status calculations and expensive derived values.
- Do not run whole-document parsing, spellchecking or regex work synchronously on every keystroke.
- Lazy-load language packages and Markdown preview code.
- Avoid unnecessary React rerenders and large UI dependencies.
- Use background work for expensive indexing or file processing, with cancellation and progress where needed.
- Keep syntax highlighting graceful for huge or pathological files; allow a lightweight/plain-text fallback without losing content.
- Make sure opening a large file does not block the UI while reading or decoding it.

### Benchmark matrix

Test at minimum:
- 1 KB, 100 KB, 1 MB, 10 MB and 50 MB text files.
- Short lines, very long lines, many-line logs and dense syntax-highlighted source.
- Open, initial render, typing, selection, find, replace, scroll, save and close.
- Multiple open tabs and session restore.

Record cold startup, warm startup, time-to-first-edit, memory at idle, memory with large files, input latency, save duration and recovery duration. Establish target budgets after measuring a release build on representative Windows 11 hardware. Do not fake benchmark results.

---

## 7. Windows 11 experience

Preserve the Graphite Mica design:
- Editor canvas: `#191a1e`
- Gutter: `#16171a`
- Tab strip: `#141518`
- Chrome: `#202124`
- Menus and elevated surfaces: `#27282c`
- Borders: `#32343a`
- Primary text: `#e6e6e8`
- Secondary text: `#9b9da3`
- Rust accent: `#d97757`

Preserve Plus Jakarta Sans for UI and JetBrains Mono as the editor default, with the original font alternatives. Keep the restrained syntax palette, hairline dividers, single-line controls, subtle transitions and reduced-motion support.

Improve desktop behavior:
- Correct Windows title-bar, minimize, maximize, restore and close behavior.
- Remember window size and position; recover safely if a monitor is disconnected.
- Support Windows scaling/DPI and display changes.
- Native file dialogs and standard keyboard behavior.
- Respect Windows accessibility settings where possible.
- Do not fake native controls if they behave incorrectly.
- Do not add a tray process or startup-at-login behavior by default.

The app is dark-only as originally specified. Do not introduce a theme switcher or light mode.

---

## 8. Packaging and distribution

- Target Windows 11 x64 first.
- Produce a signed installer when a signing certificate is available.
- Provide a clean uninstall path.
- Keep user documents and recovery data outside the install directory.
- Do not bundle a fixed WebView2 runtime on Windows 11; use the system runtime to avoid a huge installer.
- Provide a clear error and installation guidance if WebView2 is missing or damaged.
- Build optimized release binaries; strip unnecessary debug symbols from distribution builds while retaining separate symbols for diagnostics.
- Pin and audit dependencies; avoid adding crates or npm packages without a clear need.
- Provide reproducible build instructions and a dependency inventory.
- Do not implement an auto-updater in the first release unless explicitly approved; it adds network and maintenance complexity.

Tauri supports Windows installer packaging through NSIS and MSI. [Windows installer documentation](https://v2.tauri.app/distribute/windows-installer/)

---

## 9. Testing and acceptance criteria

A feature is not complete merely because its button exists.

### Functional acceptance
- Every original feature and shortcut works.
- Open/save round-trips preserve supported encoding and line endings.
- Dirty-state and close confirmation are accurate.
- Session restore restores content, cursor, selection, scroll and language.
- Crash recovery can restore unsaved work after forced termination.
- Markdown preview safely renders untrusted documents.
- Search and replace work with literal and regex searches.
- External file modifications never silently destroy edits.
- App remains fully usable offline.

### Quality acceptance
- No data loss in automated save/recovery tests.
- No unhandled errors for common file permission and disk failures.
- No telemetry or unexpected outbound requests.
- No unrestricted filesystem permission exposed to the UI.
- No severe input lag in the agreed benchmark suite.
- No visual regressions against the approved Graphite Mica design.
- Installer and uninstaller behave correctly on a clean Windows 11 machine.

### Required test cases
- Empty file, Unicode, emoji, combining marks and mixed line endings.
- UTF-8 BOM and UTF-16 LE round-trips.
- Ambiguous legacy encoding.
- Read-only file, locked file, deleted file and external modification.
- Disk-full or simulated write failure.
- App crash during autosave and during save.
- Many tabs, very large file, very long line and malformed Markdown.
- Display scaling changes and window moved between monitors.

---

## 10. Implementation order

1. **Foundation:** Tauri 2 shell, Rust command boundary, React UI, release build and Graphite Mica shell.
2. **Editor parity:** CodeMirror 6 integration, tabs, menus, shortcuts, status bar and all original editing behavior.
3. **Native file layer:** Rust open/save/save-as, dialogs, drag-and-drop, encoding and line endings.
4. **Reliability:** Dirty tracking, atomic saves, recovery snapshots, session restore and external-change handling.
5. **Productivity:** Find/replace, Go To Line, Markdown toolbar/preview, language detection and spellcheck policy.
6. **Settings:** Complete settings page, recent files, window state and preferences.
7. **Optimization:** Benchmark, profile, remove unnecessary dependencies and fix measured bottlenecks.
8. **Release hardening:** Security review, automated tests, installer, uninstall and clean-machine verification.

Do not skip reliability and data-integrity work to make the first demo look finished.

---

## 11. Explicit non-goals

To protect the no-bloat promise, do not add:
- AI writing, Copilot or AI summaries.
- Cloud accounts, sync or online storage.
- Telemetry, analytics, ads or tracking.
- Extensions marketplace or plugin system.
- Terminal, debugger, project explorer or IDE features.
- Monaco or Electron.
- A large UI framework for simple menus and dialogs.
- Background indexing of the user's entire drive.
- Automatic file edits or silent external-file overwrites.

---

## 12. Final build instruction

Build Rustpad as a polished, lightweight Windows 11 desktop notepad alternative using **Rust + Tauri 2 + React/TypeScript + CodeMirror 6**.

Treat the original Rustpad plan as the minimum feature contract. Preserve all original functionality, shortcuts, languages, encodings, Markdown tools, settings, visual styling and workflows. The changes in this revision are upgrades to the application architecture, native Windows integration, file safety, recovery, security, testing and release quality—not permission to simplify or remove existing features.

Prioritize correctness and data safety first, responsiveness second, and visual polish throughout. Keep the app quiet, immediate, offline, private and free of unnecessary dependencies.
