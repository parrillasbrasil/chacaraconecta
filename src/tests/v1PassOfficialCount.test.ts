/**
 * v1.5.1 — Chácara Pass mostrava "0 de 0 eventos" em produção.
 *
 * Causa: sem documento de edição em /passEditions, a tela do morador montava uma
 * edição de reserva copiada da DEMONSTRAÇÃO, cujos officialEventIds são os IDs dos
 * 6 modelos (evt-2027-carnaval-chacara…). Os eventos publicados pelo formulário têm
 * outros IDs (evt-festa-junina-2027-2027…) e nunca eram contados. Rascunhos também
 * entravam na contagem.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  CommunityEvent,
  EventStatus,
  getOfficialEventsForEdition,
} from '../domain/models';

const ev = (eventId: string, startDate: string, status: EventStatus, extra: Partial<CommunityEvent> = {}) =>
  ({
    eventId,
    tenantId: 'chacara-das-nascentes',
    title: eventId,
    startDate,
    endDate: startDate,
    status,
    passEditionYear: 2027,
    passCountsForEdition: true,
    ...extra,
  }) as CommunityEvent;

// Retrato dos eventos de produção em 09/12/2026
const PRODUCTION_EVENTS = [
  ev('evt-2027-natal-encantado', '2027-12-18', EventStatus.DRAFT),
  ev('evt-festa-junina-2027-2027', '2027-06-12', EventStatus.PUBLISHED),
  ev('evt-halloween-2027-2027', '2027-10-30', EventStatus.PUBLISHED),
  ev('evt-natal-encantado-2027-2027', '2027-12-11', EventStatus.PUBLISHED),
  ev('evt-piquete-do-chacara-2027-2027', '2027-09-18', EventStatus.PUBLISHED),
  ev('evt-saint-patrick-s-day-2027-2027', '2027-03-13', EventStatus.PUBLISHED),
  ev('evt-teste-2027', '2027-02-19', EventStatus.PUBLISHED),
];

describe('Chácara Pass — contagem de eventos oficiais', () => {
  it('sem edição configurada, conta todos os eventos publicados do ano (6), sem rascunhos', () => {
    const official = getOfficialEventsForEdition(PRODUCTION_EVENTS, 2027, undefined);
    expect(official.map((e) => e.eventId)).toEqual([
      'evt-teste-2027',
      'evt-saint-patrick-s-day-2027-2027',
      'evt-festa-junina-2027-2027',
      'evt-piquete-do-chacara-2027-2027',
      'evt-halloween-2027-2027',
      'evt-natal-encantado-2027-2027',
    ]);
  });

  it('rascunho nunca conta, mesmo se estiver na lista configurada da edição', () => {
    const official = getOfficialEventsForEdition(PRODUCTION_EVENTS, 2027, [
      'evt-2027-natal-encantado',
      'evt-teste-2027',
    ]);
    expect(official.map((e) => e.eventId)).toEqual(['evt-teste-2027']);
  });

  it('cancelados e eventos marcados como "não conta" ficam de fora', () => {
    const events = [
      ...PRODUCTION_EVENTS,
      ev('evt-cancelado', '2027-05-01', EventStatus.CANCELLED),
      ev('evt-extra', '2027-05-02', EventStatus.PUBLISHED, { passCountsForEdition: false }),
    ];
    expect(getOfficialEventsForEdition(events, 2027, undefined)).toHaveLength(6);
  });

  it('edição configurada no painel continua valendo (lista explícita de oficiais)', () => {
    const official = getOfficialEventsForEdition(PRODUCTION_EVENTS, 2027, [
      'evt-festa-junina-2027-2027',
      'evt-halloween-2027-2027',
    ]);
    expect(official).toHaveLength(2);
  });

  it('a tela do morador não usa mais os IDs da demonstração como reserva', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '..', 'components', 'pass', 'ResidentChacaraPass.tsx'),
      'utf8',
    );
    const start = src.indexOf('const edition = useMemo<PassEdition>');
    const end = src.indexOf('}, [activeTenant.tenantId, editions, selectedEditionYear]);', start);
    expect(end).toBeGreaterThan(start);
    const block = src.slice(start, end);
    expect(block).toContain('officialEventIds: undefined');
    // Rascunhos não aparecem no passaporte do morador
    expect(src).toContain('evt.status !== EventStatus.DRAFT');
  });
});
