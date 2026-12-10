/**
 * v1 — Comunicados na tela inicial do morador (os 3 mais importantes).
 */
import { describe, expect, it } from 'vitest';
import { pickHomeAnnouncements } from '../domain/homeAnnouncements';
import type { Announcement } from '../domain/models';

const ann = (id: string, priority: Announcement['priority'], publishedAt: string, status: Announcement['status'] = 'published'): Announcement => ({
  announcementId: id,
  tenantId: 't',
  title: id,
  body: 'texto',
  category: 'Geral',
  priority,
  publishedAt,
  expiresAt: '',
  channels: ['app'],
  status,
  authorId: 'a',
});

describe('v1 — Comunicados na home', () => {
  it('urgentes e de alta prioridade primeiro, depois os mais recentes; no máximo 3', () => {
    const list = [
      ann('antigo', 'normal', '01/11/2026'),
      ann('recente', 'normal', '09/12/2026'),
      ann('alta', 'high', '02/12/2026'),
      ann('urgente', 'urgent', '01/12/2026'),
      ann('meio', 'normal', '05/12/2026, 10:30'),
    ];
    expect(pickHomeAnnouncements(list).map((a) => a.announcementId)).toEqual(['urgente', 'alta', 'recente']);
  });

  it('ignora rascunhos e expirados', () => {
    const list = [ann('rascunho', 'urgent', '10/12/2026', 'draft'), ann('exp', 'urgent', '10/12/2026', 'expired'), ann('ok', 'normal', '01/12/2026')];
    expect(pickHomeAnnouncements(list).map((a) => a.announcementId)).toEqual(['ok']);
  });

  it('lista vazia não quebra', () => {
    expect(pickHomeAnnouncements([])).toEqual([]);
  });
});
