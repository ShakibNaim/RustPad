import { ExternalLink } from 'lucide-react';

const LATEST_RELEASE_URL = 'https://github.com/ShakibNaim/RustPad/releases/latest';

export function WindowsIntegrationSection() {
  return (
    <section className="space-y-2" aria-label="Windows Integration">
      <div className="px-1">
        <h2 className="text-xs font-semibold text-[#c9cbd0]">Windows Integration</h2>
      </div>

      <div className="bg-[#202124] border border-[#32343a] rounded-md px-4 py-3 flex items-center justify-between gap-6">
        <div className="text-[13px] text-[#e6e6e8]">
          Windows integration is available only in the Rustpad desktop app.
        </div>
        <a
          href={LATEST_RELEASE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 inline-flex items-center gap-1.5 text-xs font-medium text-[#d97757] hover:underline rounded focus-visible:outline-2 focus-visible:outline-[#d97757] focus-visible:outline-offset-2"
        >
          <span>Latest release</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </section>
  );
}
