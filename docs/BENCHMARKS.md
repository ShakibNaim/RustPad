# Rustpad Benchmark Matrix

Record **actual measured values** from a stripped Windows 11 x64 release build (`cargo tauri build`) on representative hardware. Do not fabricate or estimate numbers.

## Environment

- Hardware / CPU / RAM: `TBD`
- Storage (NVMe / SSD / HDD): `TBD`
- Windows 11 build: `TBD`
- WebView2 version: `TBD`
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

## Edition Comparison (Windows 11 Task Manager)

Record real Task Manager measurements comparing the earlier **Rustpad (Tauri 2 + WebView2)** build against **Rustpad Native v0.2.1 (Slint Fluent Dark + `ropey`)**:

| Metric | Previous Rustpad v0.2.0 (Tauri + WebView2) | Rustpad Native v0.2.1 (Single-Process) |
| --- | --- | --- |
| Total Windows Processes (Idle) | `TBD` | `TBD` (single process expected) |
| Total Working Set RAM — 1 Empty Tab (MB) | `TBD` | `TBD` |
| Total Working Set RAM — 5 Code/MD Tabs (MB) | `TBD` | `TBD` |
| Cold Launch to Ready Cursor (ms) | `TBD` | `TBD` |
| Portable Executable Size (MB) | `TBD` | `TBD` |
