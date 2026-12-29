import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../lib/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-[var(--bg-elevated)] border border-[#8BF000]/45 hover:bg-[#8BF000] hover:text-[#070A05] text-xs font-semibold text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
        title="Install Renova Ops on this device"
      >
        <Download size={13} />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] hover:border-[#8BF000] text-xs font-semibold text-[var(--text-primary)] transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone size={13} />
          <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="surface-panel max-w-sm w-full p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    Install Renova Ops
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    Add to your iPhone or iPad Home Screen for full-screen access.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <X size={16} />
                </button>
              </div>
              <ol className="text-xs text-[var(--text-secondary)] space-y-2 list-decimal pl-4 leading-relaxed">
                <li>
                  Tap the <strong className="text-[var(--text-primary)]">Share</strong> button in
                  Safari&rsquo;s toolbar.
                </li>
                <li>
                  Scroll down and select{' '}
                  <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-[var(--text-primary)]">Add</strong> to launch Renova
                  Ops in standalone mode.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="btn-primary w-full text-xs"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
