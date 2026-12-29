import { useCallback, useEffect, useState } from 'react';
import { detectAndroidRuntime, type RuntimeInstallInfo } from './androidPlayStore';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let sharedDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();

function notifyListeners() {
  promptListeners.forEach((fn) => fn());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    sharedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyListeners();
  });
  window.addEventListener('appinstalled', () => {
    sharedDeferredPrompt = null;
    notifyListeners();
  });
}

export function registerAppServiceWorker(onUpdateAvailable?: (reg: ServiceWorkerRegistration) => void) {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const isLocalhost =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (window.location.protocol !== 'https:' && !isLocalhost) return;

  window.addEventListener(
    'load',
    () => {
      fetch('/sw.js', { cache: 'no-store' })
        .then((res) => {
          const ct = res.headers.get('content-type') || '';
          if (!res.ok || (!ct.includes('javascript') && !ct.includes('ecmascript'))) {
            return;
          }
          return navigator.serviceWorker
            .register('/sw.js', { scope: '/' })
            .then((reg) => {
              if (reg.waiting && navigator.serviceWorker.controller) {
                onUpdateAvailable?.(reg);
              }
              reg.addEventListener('updatefound', () => {
                const installing = reg.installing;
                if (!installing) return;
                installing.addEventListener('statechange', () => {
                  if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                    onUpdateAvailable?.(reg);
                  }
                });
              });
            });
        })
        .catch(() => {
          // Service worker registration skipped (e.g. restricted iframe or pre-restart dev server)
        });
    },
    { once: true }
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    sharedDeferredPrompt
  );
  const [runtime, setRuntime] = useState<RuntimeInstallInfo>(() => {
    if (typeof window === 'undefined') return { mode: 'browser', label: 'Web Browser' };
    return detectAndroidRuntime({
      displayModeStandalone: window.matchMedia('(display-mode: standalone)').matches,
      iosStandalone: Boolean((window.navigator as unknown as { standalone?: boolean }).standalone),
      referrer: document.referrer || '',
      userAgent: window.navigator.userAgent || '',
    });
  });
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const syncRuntime = () => {
      setRuntime(
        detectAndroidRuntime({
          displayModeStandalone: window.matchMedia('(display-mode: standalone)').matches,
          iosStandalone: Boolean((window.navigator as unknown as { standalone?: boolean }).standalone),
          referrer: document.referrer || '',
          userAgent: window.navigator.userAgent || '',
        })
      );
    };
    const syncPrompt = () => setDeferredPrompt(sharedDeferredPrompt);

    syncRuntime();
    setIsIOS(/iphone|ipad|ipod/i.test(window.navigator.userAgent || ''));

    promptListeners.add(syncPrompt);
    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener?.('change', syncRuntime);
    window.addEventListener('appinstalled', syncRuntime);

    return () => {
      promptListeners.delete(syncPrompt);
      mq.removeEventListener?.('change', syncRuntime);
      window.removeEventListener('appinstalled', syncRuntime);
    };
  }, []);

  const install = useCallback(async () => {
    const promptEvent = sharedDeferredPrompt || deferredPrompt;
    if (!promptEvent) return false;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      sharedDeferredPrompt = null;
      setDeferredPrompt(null);
      notifyListeners();
      return true;
    }
    return false;
  }, [deferredPrompt]);

  const isInstalled = runtime.mode === 'standalone' || runtime.mode === 'twa';

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isTWA: runtime.mode === 'twa',
    runtime,
    isIOS,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}
