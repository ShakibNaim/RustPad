import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, ShieldAlert, Trash2, Wrench } from 'lucide-react';
import type {
  PlatformBridge,
  WindowsIntegrationStatus,
} from '../../platform/bridge.ts';

interface WindowsIntegrationSectionProps {
  bridge: PlatformBridge;
  onNotify: (kind: 'info' | 'warn' | 'error', title: string, detail?: string) => void;
}

const FOCUS_RING =
  'focus-visible:outline-2 focus-visible:outline-[#d97757] focus-visible:outline-offset-2';

function StatusLabel({ ok, okText, offText }: { ok: boolean; okText: string; offText: string }) {
  return (
    <span className={`text-xs font-medium ${ok ? 'text-[#7eb282]' : 'text-[#9b9da3]'}`}>
      {ok ? okText : offText}
    </span>
  );
}

export function WindowsIntegrationSection({
  bridge,
  onNotify,
}: WindowsIntegrationSectionProps) {
  const [status, setStatus] = useState<WindowsIntegrationStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [showExtensions, setShowExtensions] = useState(false);
  const [confirmPortable, setConfirmPortable] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const next = await bridge.getWindowsIntegrationStatus();
      setStatus(next);
    } catch (err) {
      onNotify('error', 'Diagnostics unavailable', String(err ?? 'Unable to inspect status.'));
    }
  }, [bridge, onNotify]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleRepair = useCallback(
    async (confirmedPortable = false) => {
      if (!status) return;
      if (status.edition === 'portable' && !confirmedPortable) {
        setConfirmPortable(true);
        return;
      }
      setConfirmPortable(false);
      setBusy(true);
      try {
        const res = await bridge.repairWindowsIntegration(confirmedPortable);
        setStatus(res.status);
        onNotify(res.ok ? 'info' : 'warn', res.ok ? 'Integration updated' : 'Integration notice', res.message);
      } catch (err) {
        onNotify('error', 'Repair failed', String(err ?? 'Unexpected registry error.'));
      } finally {
        setBusy(false);
      }
    },
    [bridge, onNotify, status]
  );

  const handleRemove = useCallback(async () => {
    setBusy(true);
    try {
      const res = await bridge.removeWindowsIntegration();
      setStatus(res.status);
      onNotify(res.ok ? 'info' : 'warn', res.ok ? 'Integration removed' : 'Removal skipped', res.message);
    } catch (err) {
      onNotify('error', 'Removal failed', String(err ?? 'Unexpected registry error.'));
    } finally {
      setBusy(false);
    }
  }, [bridge, onNotify]);

  const handleOpenDefaults = useCallback(async () => {
    const res = await bridge.openWindowsDefaultApps();
    if (!res.ok) {
      onNotify('warn', 'Could not open Default Apps', res.message);
    }
  }, [bridge, onNotify]);

  return (
    <section className="space-y-2" aria-label="Windows Integration Diagnostics">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-xs font-semibold text-[#c9cbd0]">Windows Integration</h2>
        {bridge.runtime === 'tauri' && status?.supported && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadStatus()}
            className={`text-[11px] text-[#9b9da3] hover:text-[#f0f0f2] inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${FOCUS_RING}`}
          >
            <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      <div className="divide-y divide-[#2c2e34] bg-[#202124] border border-[#32343a] rounded-md overflow-hidden">
        {bridge.runtime !== 'tauri' || !status?.supported ? (
          <div className="px-4 py-3 flex items-center justify-between gap-6">
            <div>
              <div className="text-[13px] text-[#e6e6e8]">Desktop-only diagnostics</div>
              <div className="mt-0.5 text-[11px] text-[#8e9198] leading-snug">
                Open With registration, Explorer context menu, New → Text Document, and Windows Default Apps checks run inside the Windows 11 desktop build.
              </div>
            </div>
            <span className="text-xs text-[#8e9198] shrink-0">Windows 11 only</span>
          </div>
        ) : (
          <>
            <div className="px-4 py-3 flex items-center justify-between gap-6">
              <div>
                <div className="text-[13px] text-[#e6e6e8]">Edition & ownership</div>
                <div className="mt-0.5 text-[11px] text-[#8e9198] leading-snug">
                  {status.edition === 'portable'
                    ? 'Portable mode never modifies the Windows registry automatically.'
                    : 'Installer edition manages per-user (HKCU) entries with an ownership ledger.'}
                  {status.ownerKind && (
                    <span className="block mt-0.5 text-[#a7a9b0]">
                      Active ledger owner: <span className="text-[#e6e6e8]">{status.ownerKind}</span>
                      {status.ownedByCurrentExe ? ' (this copy)' : ''}
                    </span>
                  )}
                </div>
              </div>
              <span className="text-xs text-[#c9cbd0] capitalize shrink-0">{status.edition}</span>
            </div>

            {(status.ledgerInProgress || !status.ledgerSchemaValid) && (
              <div className="px-4 py-2.5 flex items-start gap-2.5 bg-[#2a211d]">
                <ShieldAlert className="w-4 h-4 text-[#d97757] shrink-0 mt-0.5" />
                <div className="text-[11px] text-[#e6e6e8] leading-snug">
                  {status.ledgerInProgress
                    ? 'A previous registration update was interrupted. Run Repair to complete it safely.'
                    : 'Ownership ledger schema is unrecognized. Removal is blocked to protect other apps.'}
                </div>
              </div>
            )}

            <div className="px-4 py-3 flex items-center justify-between gap-6">
              <div className="text-[13px] text-[#e6e6e8]">App Capabilities &amp; Default Apps</div>
              <StatusLabel ok={status.appRegistered} okText="Registered" offText="Not registered" />
            </div>

            <div className="px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-6">
                <div>
                  <div className="text-[13px] text-[#e6e6e8]">Open With supported extensions</div>
                  <div className="mt-0.5 text-[11px] text-[#8e9198]">
                    Rustpad never hijacks existing defaults; pick it in Windows Default Apps anytime.
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs text-[#c9cbd0] tabular-nums">
                    {status.registeredExtensionsCount} / {status.supportedExtensions.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowExtensions((v) => !v)}
                    className={`text-[11px] text-[#d97757] hover:underline rounded ${FOCUS_RING}`}
                  >
                    {showExtensions ? 'Hide' : 'View list'}
                  </button>
                </div>
              </div>
              {showExtensions && (
                <div className="bg-[#191a1e] border border-[#2c2e34] rounded px-3 py-2 text-[11px] font-mono text-[#a7a9b0] leading-relaxed max-h-28 overflow-y-auto">
                  {status.supportedExtensions.join('  ')}
                </div>
              )}
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-6">
              <div className="text-[13px] text-[#e6e6e8]">Right-click “Open with Rustpad”</div>
              <StatusLabel ok={status.contextMenuRegistered} okText="Registered" offText="Not registered" />
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-6">
              <div className="text-[13px] text-[#e6e6e8]">Explorer “New → Text Document”</div>
              <StatusLabel ok={status.newTextDocRegistered} okText="Registered" offText="Missing" />
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-6">
              <div>
                <div className="text-[13px] text-[#e6e6e8]">Explorer launch &amp; single-instance tabs</div>
                <div className="mt-0.5 text-[11px] text-[#8e9198]">
                  Max file size on disk: 50 MB (v0.2.0 policy, consistent across all open methods).
                </div>
              </div>
              <StatusLabel ok={status.explorerLaunchReady} okText="Ready" offText="Unavailable" />
            </div>

            {confirmPortable && (
              <div className="px-4 py-3 bg-[#1d1e22] space-y-2.5">
                <div className="text-xs text-[#e6e6e8] leading-snug">
                  Register this <strong className="font-semibold">portable</strong> copy of Rustpad in your current-user Windows registry? This adds Open With entries, right-click “Open with Rustpad”, and “New → Text Document” under <code className="text-[#c9cbd0]">HKCU</code>. You can remove them anytime here.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRepair(true)}
                    className={`h-7 px-3 rounded text-xs font-medium bg-[#d97757] text-[#141518] hover:bg-[#e18566] disabled:opacity-50 ${FOCUS_RING}`}
                  >
                    Confirm &amp; Register
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmPortable(false)}
                    className={`h-7 px-3 rounded text-xs bg-[#2f3137] text-[#e6e6e8] hover:bg-[#3a3d45] ${FOCUS_RING}`}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleOpenDefaults()}
                  className={`h-8 px-3 rounded text-xs font-medium inline-flex items-center gap-1.5 bg-[#d97757] text-[#141518] hover:bg-[#e18566] disabled:opacity-50 ${FOCUS_RING}`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Windows Default Apps</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRepair(false)}
                  className={`h-8 px-3 rounded text-xs inline-flex items-center gap-1.5 bg-[#2f3137] text-[#e6e6e8] hover:bg-[#3a3d45] disabled:opacity-50 ${FOCUS_RING}`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>{status.edition === 'portable' ? 'Register Integration…' : 'Repair Integration'}</span>
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRemove()}
                className={`h-8 px-3 rounded text-xs inline-flex items-center gap-1.5 bg-transparent border border-[rgba(224,108,117,0.45)] text-[#e06c75] hover:bg-[rgba(224,108,117,0.12)] disabled:opacity-50 ${FOCUS_RING}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
