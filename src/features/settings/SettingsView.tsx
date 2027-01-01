import React from 'react';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import type {
  EditorSettings,
  EncodingId,
  LineEnding,
  LineNumbersPolicy,
  SpellcheckPolicy,
  StartupBehavior,
} from '../../types.ts';

import type { PlatformBridge } from '../../platform/bridge.ts';
import { WindowsIntegrationSection } from './WindowsIntegrationSection.tsx';

interface SettingsViewProps {
  settings: EditorSettings;
  runtime: 'tauri' | 'web-preview';
  bridge: PlatformBridge;
  onNotify: (kind: 'info' | 'warn' | 'error', title: string, detail?: string) => void;
  onUpdate: (patch: Partial<EditorSettings>) => void;
  onResetSettings: () => void;
  onClearSession: () => void;
  onBack: () => void;
  onSimulateAmbiguousEncoding: () => void;
  onSimulateExternalChange: () => void;
  onSimulateRecoveryCheck: () => void;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-semibold text-[#c9cbd0] px-1">{title}</h2>
      <div className="divide-y divide-[#2c2e34] bg-[#202124] border border-[#32343a] rounded-md overflow-hidden">
        {children}
      </div>
    </section>
  );
}

function Row({
  label,
  description,
  control,
}: {
  label: React.ReactNode;
  description?: string;
  control: React.ReactNode;
}) {
  return (
    <div className="px-4 py-3 flex items-center justify-between gap-6">
      <div className="min-w-0">
        <div className="text-[13px] text-[#e6e6e8]">{label}</div>
        {description && (
          <div className="mt-0.5 text-[11px] text-[#8e9198] leading-snug">{description}</div>
        )}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`w-10 h-5 rounded-full transition-colors relative border ${
        checked
          ? 'bg-[#d97757] border-[#d97757]'
          : 'bg-[#191a1e] border-[#454851]'
      }`}
    >
      <span
        className={`block w-3.5 h-3.5 rounded-full transition-transform ${
          checked
            ? 'translate-x-[21px] bg-[#141518]'
            : 'translate-x-[2px] bg-[#a7a9b0]'
        }`}
      />
    </button>
  );
}

const SELECT_CLS =
  'h-8 px-2.5 bg-[#191a1e] border border-[#34373e] focus:border-[#d97757] focus-visible:outline-2 focus-visible:outline-[#d97757] focus-visible:outline-offset-2 rounded text-xs text-[#e6e6e8] focus:outline-none';

export function SettingsView({
  settings,
  runtime,
  bridge,
  onNotify,
  onUpdate,
  onResetSettings,
  onClearSession,
  onBack,
  onSimulateAmbiguousEncoding,
  onSimulateExternalChange,
  onSimulateRecoveryCheck,
}: SettingsViewProps) {
  return (
    <div className="h-full overflow-y-auto bg-[#191a1e]">
      <div className="max-w-2xl mx-auto px-6 py-6 space-y-6 pb-20">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="h-8 w-8 inline-flex items-center justify-center rounded text-[#c9cbd0] hover:bg-[#27282c] hover:text-[#f0f0f2]"
              aria-label="Back to editor"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-lg font-semibold text-[#f0f0f2]">Settings</h1>
              <p className="text-xs text-[#8e9198]">
                Local-only preferences · Zero telemetry · Zero AI
              </p>
            </div>
          </div>
          <span className="text-[11px] text-[#8e9198]">
            {runtime === 'tauri' ? 'Desktop Adapter' : 'Web Demo (may differ from native app)'}
          </span>
        </div>

        {/* Appearance (strict dark-only) */}
        <Section title="Appearance">
          <Row
            label="Theme"
            description="Rustpad uses Graphite Mica Dark exclusively with muted rust accents. No light mode is included."
            control={<span className="text-xs text-[#c9cbd0]">Graphite Mica Dark</span>}
          />
          <Row
            label="Font family"
            description="Local and installed monospace or UI fonts (no runtime font downloads)."
            control={
              <select
                value={settings.fontFamily}
                onChange={(e) => onUpdate({ fontFamily: e.target.value })}
                className={SELECT_CLS}
              >
                <option value="JetBrains Mono">JetBrains Mono</option>
                <option value="IBM Plex Mono">IBM Plex Mono</option>
                <option value="Cascadia Code">Cascadia Code</option>
                <option value="Consolas">Consolas</option>
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
              </select>
            }
          />
          <Row
            label="Font size"
            control={
              <select
                value={settings.fontSize}
                onChange={(e) => onUpdate({ fontSize: Number(e.target.value) })}
                className={`${SELECT_CLS} tabular-nums`}
              >
                {[11, 12, 13, 13.5, 14, 15, 16, 18, 20, 22, 24, 28].map((s) => (
                  <option key={s} value={s}>
                    {s} px
                  </option>
                ))}
              </select>
            }
          />
          <Row
            label="Font weight"
            control={
              <select
                value={settings.fontWeight}
                onChange={(e) => onUpdate({ fontWeight: Number(e.target.value) as 400 | 500 })}
                className={SELECT_CLS}
              >
                <option value={400}>Regular (400)</option>
                <option value={500}>Medium (500)</option>
              </select>
            }
          />
          <Row
            label="Line height"
            control={
              <select
                value={settings.lineHeight}
                onChange={(e) => onUpdate({ lineHeight: Number(e.target.value) })}
                className={`${SELECT_CLS} tabular-nums`}
              >
                {[1.35, 1.45, 1.58, 1.7, 1.85].map((lh) => (
                  <option key={lh} value={lh}>
                    {lh}
                  </option>
                ))}
              </select>
            }
          />
        </Section>

        {/* Editor behavior */}
        <Section title="Editor">
          <Row
            label="Word wrap"
            description="Wrap long lines to fit the editor viewport."
            control={
              <Toggle
                checked={settings.wordWrap}
                onChange={(wordWrap) => onUpdate({ wordWrap })}
                label="Word wrap"
              />
            }
          />
          <Row
            label="Line numbers"
            description="Auto shows gutter line numbers for code, markup, and config files only."
            control={
              <select
                value={settings.lineNumbers}
                onChange={(e) => onUpdate({ lineNumbers: e.target.value as LineNumbersPolicy })}
                className={SELECT_CLS}
              >
                <option value="auto">Auto (code only)</option>
                <option value="on">Always on</option>
                <option value="off">Always off</option>
              </select>
            }
          />
          <Row
            label="Tab width"
            control={
              <select
                value={settings.tabSize}
                onChange={(e) => onUpdate({ tabSize: Number(e.target.value) as 2 | 4 | 8 })}
                className={`${SELECT_CLS} tabular-nums`}
              >
                <option value={2}>2 spaces</option>
                <option value={4}>4 spaces</option>
                <option value={8}>8 spaces</option>
              </select>
            }
          />
          <Row
            label="Indent with spaces"
            description="Disable to insert literal tab characters."
            control={
              <Toggle
                checked={settings.indentWithSpaces}
                onChange={(indentWithSpaces) => onUpdate({ indentWithSpaces })}
                label="Indent with spaces"
              />
            }
          />
          <Row
            label="Status bar"
            control={
              <Toggle
                checked={settings.showStatusBar}
                onChange={(showStatusBar) => onUpdate({ showStatusBar })}
                label="Show status bar"
              />
            }
          />
          <Row
            label="Markdown formatting toolbar"
            description="Appears automatically only when editing Markdown files."
            control={
              <Toggle
                checked={settings.showMarkdownToolbar}
                onChange={(showMarkdownToolbar) => onUpdate({ showMarkdownToolbar })}
                label="Markdown formatting toolbar"
              />
            }
          />
          <Row
            label="Spellcheck"
            description="Smart mode enables spellcheck for prose and disables it for code, configs, and logs."
            control={
              <select
                value={settings.spellcheck}
                onChange={(e) => onUpdate({ spellcheck: e.target.value as SpellcheckPolicy })}
                className={SELECT_CLS}
              >
                <option value="smart">Smart (prose only)</option>
                <option value="on">Always on</option>
                <option value="off">Off</option>
              </select>
            }
          />
        </Section>

        {/* Files & startup */}
        <Section title="Files & Startup">
          <Row
            label="When Rustpad starts"
            control={
              <select
                value={settings.startupBehavior}
                onChange={(e) => onUpdate({ startupBehavior: e.target.value as StartupBehavior })}
                className={SELECT_CLS}
              >
                <option value="restore">Open content from previous session</option>
                <option value="new">Start a new session</option>
              </select>
            }
          />
          <Row
            label="Default encoding"
            control={
              <select
                value={settings.defaultEncoding}
                onChange={(e) => onUpdate({ defaultEncoding: e.target.value as EncodingId })}
                className={SELECT_CLS}
              >
                <option value="utf-8">UTF-8</option>
                <option value="utf-8-bom">UTF-8 BOM</option>
                <option value="utf-16le">UTF-16 LE</option>
                <option value="ansi">ANSI (Windows-1252)</option>
              </select>
            }
          />
          <Row
            label="Default line ending"
            control={
              <select
                value={settings.defaultLineEnding}
                onChange={(e) => onUpdate({ defaultLineEnding: e.target.value as LineEnding })}
                className={SELECT_CLS}
              >
                <option value="CRLF">CRLF (Windows)</option>
                <option value="LF">LF (Unix / macOS)</option>
                <option value="CR">CR (Classic Mac)</option>
              </select>
            }
          />
        </Section>

        {/* Crash recovery & performance budgets */}
        <Section title="Recovery & Large-File Budgets">
          <Row
            label="Crash-resistant recovery snapshots"
            description="Writes separate monotonic snapshots after a short debounce; never overwrites your source file."
            control={
              <Toggle
                checked={settings.recoveryEnabled}
                onChange={(recoveryEnabled) => onUpdate({ recoveryEnabled })}
                label="Enable crash recovery snapshots"
              />
            }
          />
          <Row
            label="Maximum retained snapshots"
            control={
              <select
                value={settings.recoveryMaxSnapshots}
                onChange={(e) => onUpdate({ recoveryMaxSnapshots: Number(e.target.value) })}
                className={`${SELECT_CLS} tabular-nums`}
              >
                {[10, 25, 50, 100].map((n) => (
                  <option key={n} value={n}>
                    {n} snapshots
                  </option>
                ))}
              </select>
            }
          />
          <Row
            label="Syntax highlight size budget"
            description="Files larger than this threshold automatically use lightweight plain-text mode."
            control={
              <select
                value={settings.highlightSizeBudgetBytes}
                onChange={(e) =>
                  onUpdate({ highlightSizeBudgetBytes: Number(e.target.value) })
                }
                className={`${SELECT_CLS} tabular-nums`}
              >
                <option value={1 * 1024 * 1024}>1 MB</option>
                <option value={5 * 1024 * 1024}>5 MB (default)</option>
                <option value={10 * 1024 * 1024}>10 MB</option>
                <option value={25 * 1024 * 1024}>25 MB</option>
              </select>
            }
          />
          <Row
            label="Long line budget"
            description="Lines exceeding this character count disable highlighting to prevent layout freezes."
            control={
              <select
                value={settings.longLineBudgetChars}
                onChange={(e) => onUpdate({ longLineBudgetChars: Number(e.target.value) })}
                className={`${SELECT_CLS} tabular-nums`}
              >
                <option value={4000}>4,000 chars</option>
                <option value={12000}>12,000 chars (default)</option>
                <option value={25000}>25,000 chars</option>
              </select>
            }
          />
        </Section>

        {/* Windows 11 desktop integration & diagnostics */}
        <WindowsIntegrationSection bridge={bridge} onNotify={onNotify} />

        {/* Verification & reset */}
        <Section title="Data & Safety Verification">
          <Row
            label="Test safety dialogs"
            description="Preview ambiguous-encoding, external-change diff, and recovery flows directly."
            control={
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <button
                  type="button"
                  onClick={onSimulateAmbiguousEncoding}
                  className="h-7 px-2.5 rounded text-[11px] bg-[#2f3137] hover:bg-[#3a3d45] text-[#e6e6e8]"
                >
                  Encoding
                </button>
                <button
                  type="button"
                  onClick={onSimulateExternalChange}
                  className="h-7 px-2.5 rounded text-[11px] bg-[#2f3137] hover:bg-[#3a3d45] text-[#e6e6e8]"
                >
                  Ext Change
                </button>
                <button
                  type="button"
                  onClick={onSimulateRecoveryCheck}
                  className="h-7 px-2.5 rounded text-[11px] bg-[#2f3137] hover:bg-[#3a3d45] text-[#e6e6e8]"
                >
                  Recovery
                </button>
              </div>
            }
          />
          <Row
            label="Reset preferences"
            description="Restore all editor preferences to factory defaults."
            control={
              <button
                type="button"
                onClick={onResetSettings}
                className="h-8 px-3 rounded text-xs inline-flex items-center gap-1.5 bg-[#2f3137] hover:bg-[#3a3d45] text-[#e6e6e8]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset defaults</span>
              </button>
            }
          />
          <Row
            label="Clear session & recovery data"
            description="Removes cached tabs, snapshots, and recent file entries from local storage."
            control={
              <button
                type="button"
                onClick={onClearSession}
                className="h-8 px-3 rounded text-xs bg-transparent border border-[rgba(224,108,117,0.45)] text-[#e06c75] hover:bg-[rgba(224,108,117,0.12)]"
              >
                Clear local data
              </button>
            }
          />
        </Section>

        {/* About */}
        <Section title="About">
          <Row
            label={
              <span className="font-semibold tracking-tight">
                <span className="text-[#d97757]">Rust</span>
                <span className="text-[#f0f0f2]">pad</span>
              </span>
            }
            description="Lightweight, bloat-free, AI-free dark-mode Windows 11 Notepad alternative."
            control={<span className="text-xs text-[#9b9da3] tabular-nums">Version 0.2.2</span>}
          />
          <Row
            label="Auto-updater"
            description="Updates are never fetched in the background. Download new releases manually from GitHub."
            control={<span className="text-xs text-[#9b9da3]">Off (offline only)</span>}
          />
          <Row
            label="Created by"
            description="Native Windows app built in pure Rust (Slint, ropey, syntect). This interactive browser demo (React + CodeMirror 6) may differ from the native app."
            control={<span className="text-xs font-medium text-[#f0f0f2]">Naibur Shakib</span>}
          />
          <Row
            label="Privacy commitment"
            description="100% offline-capable. No AI, no accounts, no analytics, no telemetry, and no outbound tracking."
            control={<span className="text-xs text-[#7eb282]">Local only</span>}
          />
        </Section>
      </div>
    </div>
  );
}
