import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../lib/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const [waitingReg, setWaitingReg] = useState<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<ServiceWorkerRegistration>;
      if (custom.detail) setWaitingReg(custom.detail);
    };
    window.addEventListener('renova-sw-update', handler);
    return () => window.removeEventListener('renova-sw-update', handler);
  }, []);

  const handleApplyUpdate = () => {
    if (!waitingReg?.waiting) return;
    waitingReg.waiting.postMessage({ type: 'SKIP_WAITING' });
    setWaitingReg(null);
    window.location.reload();
  };

  if (isOnline && !waitingReg) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex flex-col gap-2 max-w-xs">
      {!isOnline && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-full bg-amber-500 text-slate-950 px-3.5 py-2 text-xs font-bold shadow-xl"
        >
          <WifiOff size={14} className="shrink-0" />
          <span>Offline — showing cached app shell</span>
        </div>
      )}
      {waitingReg && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-card)] border border-[#8BF000]/40 px-3.5 py-2.5 text-xs shadow-2xl">
          <span className="text-[var(--text-primary)] font-medium">New version ready</span>
          <button
            type="button"
            onClick={handleApplyUpdate}
            className="inline-flex items-center gap-1 rounded-full bg-[#8BF000] text-[#070A05] px-2.5 py-1 text-[11px] font-bold hover:bg-[#9DFF14]"
          >
            <RefreshCw size={11} />
            Update
          </button>
        </div>
      )}
    </div>
  );
}
