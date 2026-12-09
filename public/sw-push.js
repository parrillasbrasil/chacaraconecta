/**
 * CHÁCARA CONECTA — SERVICE WORKER PUSH HANDLER (CICLO C14.4)
 * Desenvolvido por MODTRAX | Versão 0.2.0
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
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(targetUrl).catch(() => client);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
