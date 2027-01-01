# Rustpad Benchmark Matrix

Record **actual measured values** from a stripped Windows 11 x64 release build (`cargo build --release --manifest-path rustpad/Cargo.toml`) on representative hardware. Do not fabricate or estimate numbers.

## Environment

- Hardware / CPU / RAM: `TBD`
- Storage (NVMe / SSD / HDD): `TBD`
- Windows 11 build: `TBD`
- Desktop backend: `Pure Rust (Slint, zero WebView2)`
- Rustpad commit / version: `TBD`

## Test Matrix

| File Size | Profile | Open (ms) | First Edit (ms) | Typing p95 (ms) | Find/Cancel (ms) | Save Atomic (ms) | Peak RAM (MB) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 KB | Short lines (`.txt`) | | | | | | | |
| 100 KB | Rust source (`.rs`) | | | | | | | |
| 1 MB | Dense JSON/TS | | | | | | | |
| 10 MB | Multi-line log | | | | | | | Budget fallback expected > 5 MB |
| 10 MB | Single extremely long line | | | | | | | Long-line fallback expected > 12,000 chars |
| 50 MB | Large log/text | | | | | | | Verify UI responsiveness & bounded memory |

## Concurrency & Lifecycle

- Cold startup (ms): `TBD`
- Warm startup (ms): `TBD`
- Idle RAM with 1 empty tab (MB): `TBD`
- RAM with 3× 10 MB tabs open concurrently (MB): `TBD`
- Session restore with 10 tabs (ms): `TBD`
- Forced termination (`taskkill /F`) mid-autosave recovery check: `TBD`
- Forced termination (`taskkill /F`) mid-save rollback integrity check: `TBD`

## Version Comparison (Windows 11 Task Manager)

Record real Task Manager measurements comparing **Rustpad v0.2.0** against **Rustpad v0.2.2**:

| Metric | Rustpad v0.2.0 | Rustpad v0.2.2 |
| --- | --- | --- |
| Total Windows Processes (Idle) | `TBD` | `TBD` |
| Total Working Set RAM — 1 Empty Tab (MB) | `TBD` | `TBD` |
| Total Working Set RAM — 5 Code/MD Tabs (MB) | `TBD` | `TBD` |
| Cold Launch to Ready Cursor (ms) | `TBD` | `TBD` |
| Portable Executable Size (MB) | `TBD` | `TBD` |

## Slint Renderer Comparison (Windows CI)

Measured automatically by `.github/workflows/ci.yml` using optional Cargo features (`--no-default-features --features renderer-software` and `--features renderer-femtovg`) vs the current default dual-renderer build. Default release builds keep both renderers until real Windows measurements are recorded and reviewed.

| Variant | Cargo Flags | EXE Size (MB) | Idle RAM @ 3s (MB) | Startup Check |
| --- | --- | :---: | :---: | :---: |
| Dual (default) | *(default: `renderer-software` + `renderer-femtovg`)* | `TBD` | `TBD` | `TBD` |
| Software-only | `--no-default-features --features renderer-software` | `TBD` | `TBD` | `TBD` |
| FemtoVG-only | `--no-default-features --features renderer-femtovg` | `TBD` | `TBD` | `TBD` |

