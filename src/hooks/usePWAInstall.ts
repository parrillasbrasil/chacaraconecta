/**
 * CHÁCARA CONECTA — HOOKS DE PWA, ATUALIZAÇÃO DE SERVICE WORKER E CONECTIVIDADE (CICLO C20)
 * Desenvolvido por MODTRAX | Versão 0.6.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isCapacitorNative, setIsCapacitorNative] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));

    const hasCapacitor = Boolean(
      (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.(),
    );
    setIsCapacitorNative(hasCapacitor);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  const platformLabel = isCapacitorNative
    ? 'Android Nativo (Capacitor)'
    : isInstalled
      ? 'Aplicativo Instalado (PWA)'
      : isIOS
        ? 'Safari no iPhone / iPad'
        : isAndroid
          ? 'Navegador Android'
          : 'Navegador Desktop';

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isAndroid,
    isCapacitorNative,
    platformLabel,
    install,
  };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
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

export function usePWAUpdate() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const updateFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return;
    }

    let cancelled = false;
    void import('virtual:pwa-register')
      .then(({ registerSW }) => {
        if (cancelled) return;
        updateFnRef.current = registerSW({
          immediate: true,
          onNeedRefresh() {
            setNeedRefresh(true);
          },
          onOfflineReady() {
            setOfflineReady(true);
          },
          onRegisteredSW(_swUrl, registration) {
            if (registration) {
              registrationRef.current = registration;
            }
          },
        });
      })
      .catch(() => {
        // Ambiente sem service worker registrado (ex.: testes unitários)
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const updateServiceWorker = useCallback(async () => {
    if (updateFnRef.current) {
      await updateFnRef.current(true);
      return;
    }
    window.location.reload();
  }, []);

  const checkForUpdates = useCallback(async (): Promise<'updated' | 'current' | 'unavailable'> => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return 'unavailable';
    }
    setCheckingUpdate(true);
    try {
      const reg = registrationRef.current || (await navigator.serviceWorker.getRegistration());
      if (!reg) return 'unavailable';
      registrationRef.current = reg;
      await reg.update();
      if (reg.waiting) {
        setNeedRefresh(true);
        return 'updated';
      }
      return 'current';
    } catch {
      return 'unavailable';
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  const dismissUpdate = useCallback(() => {
    setNeedRefresh(false);
    setOfflineReady(false);
  }, []);

  return {
    needRefresh,
    offlineReady,
    checkingUpdate,
    updateServiceWorker,
    checkForUpdates,
    dismissUpdate,
  };
}
