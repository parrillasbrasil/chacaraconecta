/**
 * CHÁCARA CONECTA — SERVICE WORKER PUSH HANDLER (CICLO C14.4)
 * Desenvolvido por MODTRAX | Versão 0.3.0
 *
 * Importado pelo Workbox Service Worker gerado via vite-plugin-pwa.
 * Trata recebimento real de notificações Web Push em segundo plano (`push`)
 * e abertura/foco do aplicativo ao tocar na notificação (`notificationclick`).
 */

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Chácara Conecta',
    body: 'Você recebeu uma nova atualização da comunidade.',
    url: '/',
    tag: 'chacara-conecta-general',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : payload.title,
          body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim() : payload.body,
          url: typeof parsed.url === 'string' && parsed.url.startsWith('/') ? parsed.url : '/',
          tag: typeof parsed.tag === 'string' && parsed.tag.trim() ? parsed.tag.trim() : payload.tag,
          image:
            typeof parsed.image === 'string' && parsed.image.startsWith('https://')
              ? parsed.image
              : undefined,
        };
      }
    } catch {
      const text = event.data.text();
      if (text && text.trim()) {
        payload.body = text.trim();
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      image: payload.image,
      renotify: true,
      data: {
        url: payload.url,
        receivedAt: Date.now(),
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl =
    (event.notification && event.notification.data && event.notification.data.url) || '/';
  const targetUrl = typeof rawUrl === 'string' && rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '/';
  const absoluteUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const sameOrigin = clientList.filter((c) => c.url && c.url.startsWith(self.location.origin));
      const client = sameOrigin.find((c) => c.focused) || sameOrigin[0];
      if (client) {
        // App já aberto: pede ao próprio app para trocar de tela (sem recarregar) e o traz para frente.
        // Se o app não confirmar em 1,5 s (ainda carregando, versão antiga), carrega o endereço direto.
        const acked = new Promise((resolve) => {
          try {
            const channel = new MessageChannel();
            const timer = setTimeout(() => resolve(false), 1500);
            channel.port1.onmessage = () => {
              clearTimeout(timer);
              resolve(true);
            };
            client.postMessage({ type: 'chacara-open-url', url: targetUrl }, [channel.port2]);
          } catch {
            resolve(false);
          }
        });
        const focused = 'focus' in client ? client.focus().catch(() => client) : Promise.resolve(client);
        return Promise.all([acked, focused]).then(([ok]) => {
          if (ok) return undefined;
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(absoluteUrl).catch(() =>
              self.clients.openWindow ? self.clients.openWindow(absoluteUrl) : undefined,
            );
          }
          return self.clients.openWindow ? self.clients.openWindow(absoluteUrl) : undefined;
        });
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(absoluteUrl);
      }
      return undefined;
    }),
  );
});
