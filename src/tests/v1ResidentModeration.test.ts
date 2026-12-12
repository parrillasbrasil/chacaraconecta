/**
 * v1.17 — Guia Comercial e Clube de Benefícios: o morador cadastra (com logo) e a gestão libera.
 * Pendências de aprovação aparecem na entrada do painel admin.
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  BenefitPartnerInput,
  CommercialGuideUpsertInput,
  isBenefitPartnerVisible,
  parseModerationStatus,
  validateBenefitPartnerInput,
  validateCommercialGuideInput,
} from '../domain/models';
import { mapBenefitPartnerDoc } from '../services/benefitClubService';
import { mapCommercialGuideDoc } from '../services/commercialGuideService';

const root = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

function block(src: string, start: string, end: string): string {
  const i = src.indexOf(start);
  expect(i).toBeGreaterThan(-1);
  const j = src.indexOf(end, i + start.length);
  return src.slice(i, j === -1 ? undefined : j);
}

const guideInput = (status: CommercialGuideUpsertInput['status']): CommercialGuideUpsertInput => ({
  businessId: 'guide-doces-abc123',
  tenantId: 'chacara-das-nascentes',
  section: 'chacara',
  listingType: 'empresa',
  name: 'Doces da Ana',
  category: 'Alimentação',
  description: 'Bolos e doces por encomenda',
  logoUrl: 'data:image/png;base64,AAAA',
  deliveryAvailable: true,
  featured: false,
  displayOrder: 10,
  status,
});

const benefitInput = (status: BenefitPartnerInput['status']): BenefitPartnerInput => ({
  benefitId: 'benefit-padaria-abc123',
  tenantId: 'chacara-das-nascentes',
  companyName: 'Padaria Boa',
  category: 'Alimentação',
  description: '',
  benefitHeadline: '10% de desconto',
  benefitDetails: '',
  howToRedeem: 'Mostre o app',
  logoUrl: 'data:image/png;base64,AAAA',
  displayOrder: 10,
  status,
});

describe('v1.17 — Moderação do Guia e do Clube', () => {
  it('aceita os status pending/rejected e mapeia documentos sem perder o status', () => {
    expect(parseModerationStatus('pending')).toBe('pending');
    expect(parseModerationStatus('rejected')).toBe('rejected');
    expect(parseModerationStatus(undefined)).toBe('active');
    expect(parseModerationStatus('qualquer')).toBe('active');
    expect(validateCommercialGuideInput(guideInput('pending')).valid).toBe(true);
    expect(validateBenefitPartnerInput(benefitInput('pending')).valid).toBe(true);
    expect(mapCommercialGuideDoc('g1', 't1', { status: 'pending' }).status).toBe('pending');
    expect(mapBenefitPartnerDoc('b1', 't1', { status: 'rejected' }).status).toBe('rejected');
  });

  it('benefício pendente ou recusado não aparece para os moradores', () => {
    const base = { ...benefitInput('active'), authorId: 'u1' };
    expect(isBenefitPartnerVisible(base, '2026-12-12')).toBe(true);
    expect(isBenefitPartnerVisible({ ...base, status: 'pending' }, '2026-12-12')).toBe(false);
    expect(isBenefitPartnerVisible({ ...base, status: 'rejected' }, '2026-12-12')).toBe(false);
  });

  it('regras: morador cria Guia só como pending e toda edição dele volta para pending', () => {
    const rules = read('firestore.rules');
    const guide = block(rules, 'match /commercialGuide/{businessId}', 'match /ratings/');
    expect(guide).toContain("incoming().status == 'pending'");
    expect(guide).not.toContain("incoming().status == 'active'");
    // ramo do autor exige pending e permite mexer em status (para reenviar)
    const author = block(guide, 'Autor (morador)', 'allow delete');
    expect(author).toContain("incoming().status == 'pending'");
    expect(author).toContain("'logoUrl'");
    expect(author).toContain("'status'");
    const validator = block(rules, 'function isValidCommercialGuideItem', 'function isValidBenefitPartner');
    expect(validator).toContain("data.status in ['active', 'inactive', 'pending', 'rejected']");
    expect(validator).toContain('data.logoUrl.size() <= 350000');
  });

  it('regras: morador sugere benefício só como pending, sem mudar a ordem; gestão continua livre', () => {
    const rules = read('firestore.rules');
    const benefits = block(rules, 'match /benefitPartners/{benefitId}', 'match /memoryAlbums/');
    const create = block(benefits, 'allow create', 'allow update');
    expect(create).toContain('isTenantAdmin(tenantId)');
    expect(create).toContain("incoming().status == 'pending'");
    expect(create).toContain('incoming().displayOrder == 10');
    expect(create).toContain('incoming().authorId == request.auth.uid');
    const update = block(benefits, 'allow update', 'allow delete');
    expect(update).toContain('existing().authorId == request.auth.uid');
    expect(update).toContain("incoming().status == 'pending'");
    expect(update).toContain('incoming().displayOrder == existing().displayOrder');
    expect(update).toContain("unchanged(['benefitId', 'tenantId', 'authorId', 'createdAt'])");
    const del = block(benefits, 'allow delete', '}\n      }');
    expect(del).toContain('existing().authorId == request.auth.uid');
    const validator = block(rules, 'function isValidBenefitPartner', 'function isValidMemoryAlbum');
    expect(validator).toContain("data.status in ['active', 'inactive', 'pending', 'rejected']");
  });

  it('formulários do morador têm envio de logo e mandam para aprovação', () => {
    const guide = read('src/components/community/ResidentCommercialGuide.tsx');
    expect(guide).toContain('compressCommercialGuideImageFile');
    expect(guide).toContain("status: isManager ? (item?.status ?? 'active') : 'pending'");
    expect(guide).toContain('Meus envios');
    const club = read('src/components/benefits/ResidentBenefitClub.tsx');
    expect(club).toContain('compressCommercialGuideImageFile');
    expect(club).toContain("status: 'pending' as const");
    expect(club).toContain('Cadastrar um benefício');
    const app = read('src/environments/ResidentApp.tsx');
    expect(app).toContain('onSubmit={benefitClub.save}');
  });

  it('painel admin mostra as pendências na entrada e tem Aprovar/Recusar nas filas', () => {
    const dash = read('src/environments/AdminDashboard.tsx');
    expect(dash).toContain('<AdminPendingApprovalsCard');
    expect(dash).toContain('useAdminPendingCounts');
    const card = read('src/components/admin/AdminPendingApprovals.tsx');
    for (const label of [
      'Cadastros de moradores',
      'Guia Comercial',
      'Clube de Benefícios',
      'Cadastros de food trucks',
      'Fotos do Mural de Memórias',
      'Profissionais da Academia',
      'Cadastros de patrocinadores',
    ]) {
      expect(card).toContain(label);
    }
    expect(card).toContain('Promise.allSettled');
    const guideAdmin = read('src/components/admin/AdminCommercialGuideManager.tsx');
    expect(guideAdmin).toContain("setItemStatus(item, 'active')");
    expect(guideAdmin).toContain("setItemStatus(item, 'rejected')");
    const clubAdmin = read('src/components/admin/AdminBenefitClubManager.tsx');
    expect(clubAdmin).toContain("setStatus(b, 'active')");
    expect(clubAdmin).toContain("setStatus(b, 'rejected')");
  });
});
