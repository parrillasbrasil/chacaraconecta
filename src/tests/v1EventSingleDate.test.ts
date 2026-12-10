/**
 * v1.4.5 — Eventos com apenas data de início e local padrão "Rua da Mata"
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_EVENT_LOCATION, validateEventInput } from '../domain/models';

const root = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const managerSrc = read('src/components/admin/AdminEventsManager.tsx');

describe('Eventos — somente data de início', () => {
  it('formulário não tem mais o campo "Data de Término"', () => {
    expect(managerSrc).not.toContain('Data de Término');
    expect(managerSrc).not.toContain('setEndDate');
    expect(managerSrc).toContain('Data de Início *');
  });

  it('ao salvar, o término é o próprio dia de início (compatível com as regras Firestore)', () => {
    expect(managerSrc).toContain('endDate: startDate,');
    expect(managerSrc).toContain('endDate: evt.startDate,');
    // Regras continuam exigindo endDate como texto de data — por isso ele é preenchido automaticamente
    const rules = read('firestore.rules');
    expect(rules).toContain('data.endDate is string && data.endDate.size() >= 10');
  });

  it('evento de um único dia é válido', () => {
    const res = validateEventInput({
      eventId: 'chacara-folia-2027',
      tenantId: 'chacara-das-nascentes',
      title: 'Chácara Folia',
      description: 'Bloco de carnaval da comunidade com marchinhas e fantasias.',
      category: 'Celebração Comunitária',
      location: DEFAULT_EVENT_LOCATION,
      startDate: '2027-02-19',
      endDate: '2027-02-19',
      timeRange: '17h00 às 22h30',
      coverImage: '',
      estimatedAudience: 300,
      audienceClassification: 'Livre',
      regulationSummary: '',
      attractions: [],
      foodPartnersIds: [],
      sponsorIds: [],
      visibility: 'residents_only',
      status: 'published',
    } as unknown as Parameters<typeof validateEventInput>[0]);
    expect(res.errors.filter((e) => /data/i.test(e))).toEqual([]);
  });

  it('lista de eventos mostra apenas a data de início (sem intervalo "a ...")', () => {
    expect(managerSrc).not.toContain('` a ${evt.endDate}`');
  });

  it('QR do Chácara Pass continua válido até 23h59 do dia do evento', () => {
    expect(read('src/components/admin/EventQrCodeModal.tsx')).toContain('`${event.endDate}T23:59:00.000Z`');
  });
});

describe('Eventos — local padrão', () => {
  it('local padrão é "Rua da Mata"', () => {
    expect(DEFAULT_EVENT_LOCATION).toBe('Rua da Mata');
  });

  it('novo evento e programação começam com o local padrão', () => {
    expect(managerSrc).toContain('useState(DEFAULT_EVENT_LOCATION)');
    expect(managerSrc).toContain('setLocation(DEFAULT_EVENT_LOCATION);');
    expect(managerSrc).toContain('const [scheduleLocation, setScheduleLocation] = useState(DEFAULT_EVENT_LOCATION);');
    expect(managerSrc).not.toContain("'Praça do Coreto — Chácara das Nascentes'");
  });
});
