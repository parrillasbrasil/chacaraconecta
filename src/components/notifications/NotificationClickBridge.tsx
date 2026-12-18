/**
 * CHÁCARA CONECTA — PONTE DO TOQUE NO PUSH
 *
 * Quando o morador toca numa notificação com o app já aberto, o Service Worker
 * (public/sw-push.js) envia `chacara-open-url`. Aqui o app confirma o recebimento
 * e navega até a tela do conteúdo, sem recarregar a página.
 */

import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export function NotificationClickBridge(): null {
  const navigate = useNavigate();

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: unknown } | null;
      if (!data || data.type !== 'chacara-open-url') return;
      const url = typeof data.url === 'string' ? data.url : '/';
      if (!url.startsWith('/') || url.startsWith('//')) return;
      event.ports?.[0]?.postMessage({ ok: true });
      // `state.pushAt` garante uma nova navegação mesmo se o endereço for o mesmo da tela atual
      navigate(url, { state: { pushAt: Date.now() } });
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    navigator.serviceWorker.startMessages?.();
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);

  return null;
}
