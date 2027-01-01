<div align="center">

<img src="./docs/rustpad-banner.svg" alt="Rustpad — Lightweight Windows 11 Notepad Alternative" width="100%" />

<br />

# <span style="color:#d97757;">Rust</span>pad

**A fast, quiet, bloat-free, 100% AI-free dark-mode Windows 11 Notepad alternative.**  
Powered by **pure Rust + Slint + `ropey` + `syntect` + `pulldown-cmark`** (zero WebView2, zero Electron).

![Platform](https://img.shields.io/badge/Platform-Windows%2011%20x64-191a1e?style=flat-square&logo=windows11&logoColor=d97757)
![Backend](https://img.shields.io/badge/App-Pure%20Rust%20%2B%20Slint-191a1e?style=flat-square&logo=rust&logoColor=d97757)
![WebView](https://img.shields.io/badge/WebView2%20%2F%20Electron-None-191a1e?style=flat-square)
![Privacy](https://img.shields.io/badge/Telemetry-Zero-191a1e?style=flat-square&color=7eb282)
![AI](https://img.shields.io/badge/AI%20%2F%20Copilot-None-191a1e?style=flat-square&color=d97757)
[![CI](https://github.com/ShakibNaim/RustPad/actions/workflows/ci.yml/badge.svg)](https://github.com/ShakibNaim/RustPad/actions/workflows/ci.yml)
[![Latest Release](https://img.shields.io/github/v/release/ShakibNaim/RustPad?style=flat-square&color=d97757&label=Release)](https://github.com/ShakibNaim/RustPad/releases/latest)

<br />

**[Download Latest Windows 11 Installer & Portable `.exe`](https://github.com/ShakibNaim/RustPad/releases/latest)** &nbsp;·&nbsp; **[Try Interactive Web Demo](https://shakibnaim.github.io/RustPad/)** *(may differ from native app)*

</div>

---

## Why Rustpad?

Windows 11 Notepad gained helpful features like tabs and Markdown—along with bloat and AI writing prompts many users never asked for. **Rustpad** keeps the immediacy and native workflow of Windows 11 Notepad while removing every distraction:

- **Zero AI / Copilot** — no rewrite buttons, no chatbots, no cloud API calls
- **Zero telemetry** — no analytics, no accounts, no ads, no tracking, 100% offline
- **Zero WebView2 / Electron / Monaco bloat** — single-process pure-Rust Windows 11 desktop binary using **Slint**, **`ropey`**, **`syntect`**, and **`pulldown-cmark`**
- **Graphite Mica Dark only** — `#191a1e` canvas, `#202124` chrome, `#d97757` subtle rust accents, no light mode
- **Safe by design** — atomic temp-file saves with `sync_all`, local crash recovery snapshots, ambiguous-encoding warnings, and strict per-user registry ownership ledger

---

## Which App Is the Primary Product?

**`rustpad/` is the sole native Windows 11 product.** The legacy `src-tauri/` directory has been removed and its native assets (`icon.ico`, `128x128.png`, NSIS bitmaps) now live inside `rustpad/assets/`.

| Directory | Status | Stack | Purpose |
| :--- | :--- | :--- | :--- |
| **`rustpad/`** | **Primary Product (v0.2.2)** | Pure Rust + Slint + `ropey` + `syntect` + `pulldown-cmark` + NSIS | Official Windows 11 desktop releases (`Rustpad_0.2.2_x64-setup.exe` & `Rustpad_0.2.2_x64-portable.exe`). Single-process, zero WebView2. |
| **`src/`** | **Interactive Web Demo** | React + TypeScript + CodeMirror 6 | Browser-based demo deployed to GitHub Pages (`npm run dev` / `npm run build`). Behavior, shortcuts, and file APIs may differ from the native Windows app. |

---

## Feature Overview

| Category | What's Included (`rustpad/` v0.2.2) |
| :--- | :--- |
| **Tabs & Session** | Browser-style connected tabs, middle-click close, dirty indicators, `Save / Don't Save / Cancel` prompts, right-click context menu (`Close`, `Close Others`, `Close to Right`, `Duplicate`, `Copy File Name`), local session restore (content, preferences, recent files). |
| **Syntax Highlighting** | **25 formats** via `syntect`: Plain Text, Rust, TypeScript, TSX, JavaScript, JSX, Python, JSON, TOML, YAML, HTML, CSS/SCSS, SQL, C, C++, C#, Go, Java, Shell/Bash, PowerShell, Markdown, XML, INI/Properties/ENV, Diff/Patch, and Log. |
| **Windows 11 Parity** | `File` / `Edit` / `View` menus, `Recent Files`, `Save All`, `Revert to Saved`, `Time / Date (F5)`, `Go To Line (Ctrl+G)`, `Zoom (Ctrl+±/0)`, `Word Wrap (Alt+Z)`, `Match Bracket (Ctrl+})`, `Unicode Hex Toggle (Alt+X)`, interactive status bar popovers, and full-page **Settings** view. |
| **Markdown Tools** | Context-sensitive formatting strip shown **only** on Markdown tabs + zero-HTML native `pulldown-cmark` **Raw / Formatted** block preview. |
| **Encoding & Line Endings** | Exact BOM sniffing and round-trips for `UTF-8`, `UTF-8 BOM`, `UTF-16 LE`, and `ANSI` plus `CRLF`, `LF`, and `CR` (including mixed-EOL detection). Ambiguous legacy bytes are flagged and preserved safely until you pick a decoding. |
| **Find & Replace** | Floating card (`Ctrl+F` / `Ctrl+H`) with Match Case, Whole Word, Regex, nested-quantifier ReDoS safety guard, 256-char pattern limit, `1 MB` compiled regex cap, and 450 ms time budget. |
| **Reliability & Safety** | Exclusive atomic temp-file writes (`create_new(true)` + PID/nonce + `flush` + `sync_all` + `.rustpad.bak` rollback), 50 MB on-disk read/write cap, and local crash-recovery session persistence. |
| **Smart Defaults** | Auto line numbers (on for code/markup/config, off for Plain Text/Log), pure-user HKCU Windows 11 Explorer integration (66 Open With types, Default Apps, context menu, `New → Text Document`), and token-authenticated single-instance tab forwarding. |

---

## Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│            Rustpad Desktop App (rustpad/ · Single Process)           │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Slint UI (Graphite Mica Dark · Windows 11 Notepad layout)     │  │
│  │  Tabs · File/Edit/View · MD Bar · Status Popovers · Settings   │  │
│  └───────────────────────────┬────────────────────────────────────┘  │
│                              ▼                                       │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Pure-Rust Editor Engine                                       │  │
│  │  editor.rs (ropey + syntect) · markdown.rs (pulldown-cmark)    │  │
│  │  file_io.rs (atomic + .bak)  · encoding.rs (BOM/ANSI/EOL)      │  │
│  │  search.rs (ReDoS guard)     · win_integration.rs (HKCU)       │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

> **Note:** Running `npm run dev` launches the **interactive browser demo** (`src/`, React + CodeMirror 6 + IndexedDB / File System Access adapter), which may differ from the native Windows app. Shipped Windows 11 executables are built exclusively from **`rustpad/`** by [`.github/workflows/release.yml`](./.github/workflows/release.yml).

---

## Building the Windows App (`rustpad/`)

[`rustpad/`](./rustpad/Cargo.toml) builds **Rustpad** with **Slint (`fluent-dark`) + `ropey` + `syntect` + `pulldown-cmark`**, published as both an **NSIS setup installer** and a **portable `.exe`**:

- **Windows 11 Notepad & gen 1/2 interface**: connected browser-style tabs, `File` / `Edit` / `View` menus with `Recent Files`, interactive status bar popovers, `Save / Don't Save / Cancel` confirmation, and full-page card-based **Settings** view
- **All 25 languages** with lazy viewport highlighting (`syntect`) + plain-text / log line-number defaults
- **Context-sensitive Markdown tools** + safe native block **Preview** (zero HTML injection)
- **Full Windows 11 integration**: embedded custom icon & VersionInfo, per-user installer with **Start Menu shortcut**, **Desktop shortcut**, and **Explorer integration** checkboxes, clean uninstaller, 66 Open With file extensions, Default Apps, `Open with Rustpad` context menu, `New → Text Document`, and single-instance tab forwarding
- **Exact encodings & EOLs** (`UTF-8`, `UTF-8 BOM`, `UTF-16 LE`, `ANSI` + `CRLF`/`LF`/`CR`)
- **Atomic temp/fsync saves**, Find & Replace with ReDoS safety budget, and local session recovery

```bash
# Test and build Rustpad
cargo test --manifest-path rustpad/Cargo.toml
cargo build --release --manifest-path rustpad/Cargo.toml
makensis.exe /INPUTCHARSET UTF8 /DVERSION=0.2.2 rustpad/installer/rustpad.nsi
```

---

## Keyboard Shortcuts

| Shortcut | Action | Shortcut | Action |
| :--- | :--- | :--- | :--- |
| `Ctrl+N` | New Tab | `Ctrl+F` | Find… |
| `Ctrl+O` | Open… | `F3` / `Shift+F3` | Find Next / Previous |
| `Ctrl+S` | Save | `Ctrl+H` | Replace… |
| `Ctrl+Shift+S` | Save As… | `Ctrl+G` | Go To Line… |
| `Ctrl+Alt+S` | Save All | `F5` | Insert Time / Date |
| `Ctrl+W` | Close Tab | `Ctrl+}` | Match Bracket |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / Previous Tab | `Alt+X` | Unicode Hex Toggle (`2014` ↔ `—`) |
| `Ctrl+Z` / `Ctrl+Y` | Undo / Redo | `Alt+Z` | Toggle Word Wrap |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom In / Out / Reset | `Ctrl+,` | Settings |
| `Ctrl+B` / `Ctrl+I` | Bold / Italic (Markdown Raw) | `Ctrl+A` | Select All |

> See [`docs/SHORTCUT_TEST_MATRIX.md`](./docs/SHORTCUT_TEST_MATRIX.md) for the native `rustpad/` keyboard shortcut verification checklist. The interactive web demo (`src/`) may differ from the native app (for example, it also includes browser-style `Ctrl+P` printing and drag-to-reorder tabs).

---

## Security & Privacy Safeguards

Every claim below is enforced directly inside `rustpad/` (and verified on PRs by [`.github/workflows/ci.yml`](./.github/workflows/ci.yml)):

- **Bounded canonical file I/O (`rustpad/src/file_io.rs`)**: Reads canonicalize paths (`fs::canonicalize`), verify `meta.is_file()`, and enforce a strict **50 MB** on-disk limit for both reads and writes.
- **Exclusive atomic writes (`rustpad/src/file_io.rs`)**: Temp files are opened with `create_new(true)` plus PID and nanosecond nonce, flushed with `flush()` + `sync_all()`, swapped via `.rustpad.bak`, and rolled back automatically on failure.
- **Zero-HTML native Markdown preview (`rustpad/src/markdown.rs`)**: `pulldown-cmark` parses directly into typed Slint `MarkdownBlock` structs (zero HTML or WebView rendering) and blocks `javascript:`, `data:`, `vbscript:`, control characters, and protocol-relative (`//`) URLs.
- **ReDoS & memory protection (`rustpad/src/search.rs`)**: Blocks nested-quantifier regex patterns (e.g. `(a+)+`), caps pattern length at 256 chars, caps compiled regex size at `1 MB`, and stops scanning after 450 ms.
- **Token-authenticated single-instance IPC (`rustpad/src/single_instance.rs`)**: Binds strictly to loopback (`127.0.0.1:0`) and validates a per-process random token before accepting or acknowledging forwarded file paths.
- **Strict per-user Windows ownership ledger (`rustpad/src/win_integration.rs`)**: Writes strictly under `HKCU` (zero UAC admin elevation) and isolates `installer` vs `portable` ownership so uninstalling never deletes the other mode's registrations.
- **Zero network, AI, or auto-updater (`rustpad/Cargo.toml`)**: Verified in CI to contain no HTTP client, telemetry, or AI SDK crates; **Auto-updater: Off** is surfaced inside **Settings → About**.

---

## Building & Signing for Windows 11 x64

### Prerequisites
- **Rust** stable (`rustup`, MSVC target `x86_64-pc-windows-msvc`) — for the primary desktop app (`rustpad/`)
- **NSIS** (`makensis.exe`) — for building the Windows 11 installer (`rustpad/installer/rustpad.nsi`)
- **Node.js** 20+ — for the interactive web preview (`src/`) and core unit tests

### Local Development & Verification

```bash
# Primary desktop app (pure Rust + Slint)
cargo test --manifest-path rustpad/Cargo.toml
cargo build --release --manifest-path rustpad/Cargo.toml
makensis.exe /INPUTCHARSET UTF8 /DVERSION=0.2.2 rustpad/installer/rustpad.nsi

# Web preview & shared core unit tests
npm install
npm run test:core
npm run lint
npm run build
```

The desktop executable is output to `rustpad/target/release/rustpad.exe`.

### Automated GitHub Actions (CI, `cargo audit`, Renderer Benchmarks & Releases)

- **[`.github/workflows/ci.yml`](./.github/workflows/ci.yml)** runs on pull requests, pushes to `main`, and a **weekly Monday 06:00 UTC schedule**:
  - Verifies `LICENSE`, version alignment, removal of `src-tauri/`, presence of `rustpad/assets/*`, offline/AI-free dependencies, NSIS ASCII strings, and the interactive web demo build/tests.
  - Runs **`cargo audit`** (fails on security vulnerabilities, reports other advisories as warnings). Exceptions are permitted only in [`rustpad/audit-exceptions.toml`](./rustpad/audit-exceptions.toml) with a specific advisory ID, written reason, and future `review_by` date enforced by `scripts/validate-audit-exceptions.mjs`.
  - Runs Windows x64 `cargo test` (including save/reopen, session recovery, encodings, ReDoS guard, Markdown safety, and isolated HKCU `.txt` ledger capture/restore tests), checks the `rustpad` crate for compiler warnings, and executes a **silent install → verify → silent uninstall → `.txt` settings restoration** smoke test.
  - Compares three Slint renderer configurations (`dual` default vs `--no-default-features --features renderer-software` vs `renderer-femtovg`) for `.exe` size and 3-second idle Working Set RAM in the workflow summary.
- **[`.github/workflows/release.yml`](./.github/workflows/release.yml)** is gated on **`cargo audit`** and publishes isolated release channels:
  - **Pushes to `main`** publish **pre-releases** under `v<version>-pre.<short-sha>` (`prerelease: true`, `make_latest: false`) and never modify or delete assets on a stable release.
  - **Explicit `v*` tags** (e.g. `v0.2.2`, without `-pre`/`-alpha`/`-beta`/`-rc`) publish as the **Latest** stable release (`prerelease: false`, `make_latest: true`).

Each release publishes:
- **`Rustpad_<version>_x64-setup.exe`** — Per-user NSIS installer (Start Menu & Desktop shortcut checkboxes, 66 Open With types, Default Apps, `New → Text Document`, right-click menu, single-instance tabs, uninstall-first Reinstall/Uninstall/Cancel flow, and keep/erase user data prompt)
- **`Rustpad_<version>_x64-portable.exe`** — Standalone portable executable
- **`SHA256SUMS.txt`** — SHA-256 verification manifest

### Code Signing Status (Unsigned Builds + SHA-256 Verification)

Rustpad Windows executables are currently **unsigned** (no `.pfx` secrets and no self-signed certificates are used for public releases). Windows SmartScreen may show an *Unknown publisher* prompt on first launch. Verify your downloaded executable against `SHA256SUMS.txt` in PowerShell before running:

```powershell
Get-FileHash .\Rustpad_0.2.2_x64-setup.exe -Algorithm SHA256
Get-FileHash .\Rustpad_0.2.2_x64-portable.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

We plan to **reapply to SignPath** once the project is more established; `release.yml` retains a commented optional SignPath integration hook.

### Interactive Web Demo (GitHub Pages) & Search Metadata

[`.github/workflows/pages.yml`](./.github/workflows/pages.yml) builds and deploys the interactive browser demo (`src/`), social share card (`og-image.png`), `robots.txt`, and `sitemap.xml` to `https://shakibnaim.github.io/RustPad/` on every push to `main`. The demo runs entirely in the browser and may differ from the native Windows app.

- **GitHub Pages:** In **Repository → Settings → Pages**, set **Source** to **GitHub Actions** once.
- **Google Search Console:** Add `https://shakibnaim.github.io/RustPad/` as a URL prefix property, submit `sitemap.xml`, and click **Request Indexing**.

---

## Documentation

- [`docs/BENCHMARKS.md`](./docs/BENCHMARKS.md) — Repeatable Windows 11 release benchmark matrix (`1 KB` to `50 MB`) and Slint renderer comparison table for `rustpad/`
- [`docs/SHORTCUT_TEST_MATRIX.md`](./docs/SHORTCUT_TEST_MATRIX.md) — Native `rustpad/` keyboard shortcut verification checklist
- [`rustpad/audit-exceptions.toml`](./rustpad/audit-exceptions.toml) — Committed `cargo audit` exception policy (specific advisory ID, written reason, and review date)

---

## Author

Created by **Naibur Shakib**.

## License

[Apache-2.0](./LICENSE) — Copyright 2026-2027 Naibur Shakib.
