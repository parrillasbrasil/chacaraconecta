/**
 * Envio Web Push com a infraestrutura VAPID existente (variáveis VAPID_* do runtime).
 */
import * as webpush from 'web-push';
import type { PushSender } from './engine';

export function createWebPushSender(): PushSender {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:contato@modtrax.com.br').trim();
  let configured = publicKey.length >= 20 && privateKey.length >= 20;
  if (configured) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
    } catch {
      configured = false;
    }
  }
  return {
    configured,
    async send(sub, payloadJson) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payloadJson,
          { TTL: 24 * 3600, urgency: 'normal' },
        );
        return { ok: true };
      } catch (err) {
        const statusCode = Number((err as { statusCode?: number }).statusCode || 0);
        return { ok: false, statusCode, error: err instanceof Error ? err.message : String(err) };
      }
    },
  };
}
