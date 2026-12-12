/**
 * CHÁCARA CONECTA — GESTÃO DE PATROCÍNIOS (FASE 1) — código compartilhado
 * Usado pelo servidor e pelo navegador. Não importar nada de src/ aqui.
 *
 * Coleções (todas em /tenants/{tenantId}/…):
 *   sponsors/{sponsorId}            vitrine pública (lida por moradores aprovados)
 *   sponsorsPrivate/{sponsorId}     dados privados (só servidor; super admin via API)
 *   sponsorHistory/{entryId}        histórico (só servidor)
 *   sponsorCategories/{categoryId}  categorias e cotas (só servidor)
 *   sponsorInvites/{inviteId}       convites e cadastros externos (só servidor)
 *   sponsorshipSettings/main        configurações (só servidor)
 */

// ============================================================================
// CATEGORIAS E COTAS
// ============================================================================

export type SponsorDisplayTier = 'master' | 'official';
export type CounterpartFrequency = 'once' | 'monthly' | 'per_event' | 'per_contract';

export const COUNTERPART_FREQUENCY_LABELS: Record<CounterpartFrequency, string> = {
  once: 'Uma vez',
  monthly: 'Mensal',
  per_event: 'Por evento participante',
  per_contract: 'Durante a vigência',
};

export interface SponsorCounterpart {
  id: string;
  label: string;
  frequency: CounterpartFrequency;
  /** Quantidade por período (ex.: 1 divulgação por mês). */
  quantity: number;
  /** Espaços comuns ou canais de terceiros: nunca considerados autorizados automaticamente. */
  requiresAuthorization: boolean;
}

export interface SponsorCategory {
  categoryId: string;
  tenantId: string;
  name: string;
  description: string;
  slots: number;
  referencePriceCents: number;
  displayPriority: number;
  color: string;
  displayTier: SponsorDisplayTier;
  counterparts: SponsorCounterpart[];
  advertisingFrequency: string;
  referenceYear: number;
  validFrom: string;
  validUntil: string;
  status: 'active' | 'inactive';
  createdAt?: string;
  updatedAt?: string;
}

export interface SponsorCategoryWithUsage extends SponsorCategory {
  usedSlots: number;
  availableSlots: number;
}

function cp(id: string, label: string, frequency: CounterpartFrequency, requiresAuthorization = false, quantity = 1): SponsorCounterpart {
  return { id, label, frequency, quantity, requiresAuthorization };
}

const OFFICIAL_COUNTERPARTS: SponsorCounterpart[] = [
  cp('app-brand', 'Exposição da marca no Chácara Conecta', 'per_contract'),
  cp('app-page', 'Página institucional dentro do aplicativo', 'per_contract'),
  cp('gym-tv', 'Divulgação na TV da academia', 'per_contract', true),
  cp('whatsapp-monthly', 'Divulgação mensal no grupo de WhatsApp autorizado', 'monthly', true),
  cp('events', 'Divulgação nos eventos participantes', 'per_event', true),
  cp('promo-actions', 'Participação em ações promocionais', 'per_contract'),
  cp('event-shirts', 'Exposição em camisetas de eventos, quando prevista', 'per_event'),
  cp('benefit-club', 'Participação no Clube de Benefícios', 'per_contract'),
];

const MASTER_EXTRA_COUNTERPARTS: SponsorCounterpart[] = [
  cp('app-priority', 'Destaque prioritário no aplicativo', 'per_contract'),
  cp('ads-highlight', 'Destaque nos materiais publicitários', 'per_contract'),
  cp('stage-banner', 'Banner de 150 × 150 cm no palco dos eventos previstos', 'per_event', true),
  cp('gate-brand', 'Identificação da marca na cancela, quando autorizada', 'per_contract', true),
  cp('activation-priority', 'Prioridade nas ativações promocionais', 'per_contract'),
  cp('institutional-highlight', 'Maior destaque na exposição institucional', 'per_contract'),
];

/** Categorias iniciais (configuração real, não dados fictícios). O preço fica em branco (0). */
export function buildDefaultSponsorCategories(tenantId: string, year: number): SponsorCategory[] {
  const base = {
    tenantId,
    referencePriceCents: 0,
    referenceYear: year,
    validFrom: `${year}-01-01`,
    validUntil: `${year}-12-31`,
    status: 'active' as const,
  };
  return [
    {
      ...base,
      categoryId: `master-${year}`,
      name: 'Patrocinador Master',
      description: 'Cota de maior destaque: todos os benefícios do Patrocinador Oficial e exposição prioritária.',
      slots: 1,
      displayPriority: 0,
      color: '#C9A227',
      displayTier: 'master',
      counterparts: [...OFFICIAL_COUNTERPARTS, ...MASTER_EXTRA_COUNTERPARTS],
      advertisingFrequency: '1 divulgação mensal no WhatsApp autorizado + destaque contínuo no aplicativo',
    },
    {
      ...base,
      categoryId: `oficial-${year}`,
      name: 'Patrocinador Oficial',
      description: 'Cota oficial com destaque equivalente entre os patrocinadores da categoria.',
      slots: 6,
      displayPriority: 10,
      color: '#2F7D24',
      displayTier: 'official',
      counterparts: OFFICIAL_COUNTERPARTS,
      advertisingFrequency: '1 divulgação mensal no WhatsApp autorizado',
    },
  ];
}

// ============================================================================
// CADASTRO DO PATROCINADOR (abas / etapas)
// ============================================================================

export interface SponsorCompanyData {
  legalName: string;
  tradeName: string;
  documentType: 'cnpj' | 'cpf';
  document: string;
  segment: string;
  stateRegistration: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  zip: string;
  description: string;
  productsServices: string;
}

export interface SponsorContacts {
  phone: string;
  whatsapp: string;
  email: string;
  instagram: string;
  facebook: string;
  website: string;
  businessHours: string;
}

export interface SponsorRepresentative {
  fullName: string;
  cpf: string;
  role: string;
  phone: string;
  email: string;
}

/**
 * Referências de materiais. No cadastro externo são nomes de arquivos privados
 * (`sps-<hex>.<ext>`); no patrocinador aprovado são URLs públicas (`/uploads/sponsors/...`).
 */
export interface SponsorVisual {
  logo: string;
  logoTransparent: string;
  banner: string;
  promoImages: string[];
  photos: string[];
  otherFiles: string[];
  videoUrls: string[];
}

export type BenefitDiscountType = 'percent' | 'amount' | 'other';

export interface SponsorBenefitProposal {
  participates: boolean;
  title: string;
  description: string;
  discountType: BenefitDiscountType;
  discountValue: string;
  promoCode: string;
  rules: string;
  startDate: string;
  endDate: string;
  usageLimit: string;
  status: 'proposed' | 'active' | 'inactive';
  image: string;
}

export type PaymentMethod = '' | 'pix' | 'transfer' | 'boleto' | 'card' | 'cash' | 'other';

export const PAYMENT_METHOD_LABELS: Record<Exclude<PaymentMethod, ''>, string> = {
  pix: 'PIX',
  transfer: 'Transferência bancária',
  boleto: 'Boleto',
  card: 'Cartão',
  cash: 'Dinheiro',
  other: 'Outros',
};

export interface SponsorContracting {
  categoryId: string;
  referenceYear: number;
  startDate: string;
  endDate: string;
  totalValueCents: number;
  paymentMethod: PaymentMethod;
  installments: number;
  dueDay: number;
  segmentExclusivity: boolean;
  counterpartsNotes: string;
  specialConditions: string;
  internalNotes: string;
}

/** O que o patrocinador preenche no link de convite (etapas 1 a 5). */
export interface SponsorSignupData {
  company: SponsorCompanyData;
  contacts: SponsorContacts;
  representative: SponsorRepresentative;
  visual: SponsorVisual;
  benefit: SponsorBenefitProposal;
}

/** Registro privado completo (sponsorsPrivate). */
export interface SponsorPrivateRecord extends SponsorSignupData {
  sponsorId: string;
  tenantId: string;
  contracting: SponsorContracting;
  inviteId: string;
  privacyAcceptedAt: string;
  createdAt: string;
  updatedAt: string;
}

export function emptyCompany(): SponsorCompanyData {
  return {
    legalName: '', tradeName: '', documentType: 'cnpj', document: '', segment: '', stateRegistration: '',
    street: '', number: '', complement: '', district: '', city: '', state: '', zip: '',
    description: '', productsServices: '',
  };
}
export function emptyContacts(): SponsorContacts {
  return { phone: '', whatsapp: '', email: '', instagram: '', facebook: '', website: '', businessHours: '' };
}
export function emptyRepresentative(): SponsorRepresentative {
  return { fullName: '', cpf: '', role: '', phone: '', email: '' };
}
export function emptyVisual(): SponsorVisual {
  return { logo: '', logoTransparent: '', banner: '', promoImages: [], photos: [], otherFiles: [], videoUrls: [] };
}
export function emptyBenefit(): SponsorBenefitProposal {
  return {
    participates: false, title: '', description: '', discountType: 'percent', discountValue: '', promoCode: '',
    rules: '', startDate: '', endDate: '', usageLimit: '', status: 'proposed', image: '',
  };
}
export function emptyContracting(year = new Date().getFullYear()): SponsorContracting {
  return {
    categoryId: '', referenceYear: year, startDate: '', endDate: '', totalValueCents: 0, paymentMethod: '',
    installments: 1, dueDay: 10, segmentExclusivity: false, counterpartsNotes: '', specialConditions: '', internalNotes: '',
  };
}
export function emptySignupData(): SponsorSignupData {
  return {
    company: emptyCompany(),
    contacts: emptyContacts(),
    representative: emptyRepresentative(),
    visual: emptyVisual(),
    benefit: emptyBenefit(),
  };
}

// ============================================================================
// NORMALIZAÇÃO (aceita objetos parciais/maliciosos e devolve só os campos conhecidos)
// ============================================================================

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
function strList(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => typeof x === 'string').map((x) => x.trim().slice(0, maxLen)).filter(Boolean).slice(0, maxItems);
}
function int(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.trunc(n))) : fallback;
}
function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export const MAX_GALLERY_ITEMS = 8;
export const MAX_VIDEO_LINKS = 4;
export const MAX_OTHER_FILES = 6;

export function normalizeSignupData(raw: unknown): SponsorSignupData {
  const r = obj(raw);
  const c = obj(r.company);
  const ct = obj(r.contacts);
  const rp = obj(r.representative);
  const v = obj(r.visual);
  const b = obj(r.benefit);
  return {
    company: {
      legalName: str(c.legalName, 160),
      tradeName: str(c.tradeName, 120),
      documentType: c.documentType === 'cpf' ? 'cpf' : 'cnpj',
      document: str(c.document, 24),
      segment: str(c.segment, 80),
      stateRegistration: str(c.stateRegistration, 30),
      street: str(c.street, 160),
      number: str(c.number, 20),
      complement: str(c.complement, 80),
      district: str(c.district, 80),
      city: str(c.city, 80),
      state: str(c.state, 2).toUpperCase(),
      zip: str(c.zip, 10),
      description: str(c.description, 800),
      productsServices: str(c.productsServices, 800),
    },
    contacts: {
      phone: str(ct.phone, 30),
      whatsapp: str(ct.whatsapp, 30),
      email: str(ct.email, 160).toLowerCase(),
      instagram: str(ct.instagram, 80),
      facebook: str(ct.facebook, 200),
      website: str(ct.website, 300),
      businessHours: str(ct.businessHours, 160),
    },
    representative: {
      fullName: str(rp.fullName, 120),
      cpf: str(rp.cpf, 14),
      role: str(rp.role, 80),
      phone: str(rp.phone, 30),
      email: str(rp.email, 160).toLowerCase(),
    },
    visual: {
      logo: str(v.logo, 200),
      logoTransparent: str(v.logoTransparent, 200),
      banner: str(v.banner, 200),
      promoImages: strList(v.promoImages, MAX_GALLERY_ITEMS, 200),
      photos: strList(v.photos, MAX_GALLERY_ITEMS, 200),
      otherFiles: strList(v.otherFiles, MAX_OTHER_FILES, 200),
      videoUrls: strList(v.videoUrls, MAX_VIDEO_LINKS, 300),
    },
    benefit: {
      participates: b.participates === true,
      title: str(b.title, 120),
      description: str(b.description, 600),
      discountType: b.discountType === 'amount' || b.discountType === 'other' ? b.discountType : 'percent',
      discountValue: str(b.discountValue, 40),
      promoCode: str(b.promoCode, 40),
      rules: str(b.rules, 600),
      startDate: str(b.startDate, 10),
      endDate: str(b.endDate, 10),
      usageLimit: str(b.usageLimit, 60),
      status: b.status === 'active' || b.status === 'inactive' ? b.status : 'proposed',
      image: str(b.image, 200),
    },
  };
}

export function normalizeContracting(raw: unknown): SponsorContracting {
  const r = obj(raw);
  const method = String(r.paymentMethod || '');
  return {
    categoryId: str(r.categoryId, 128),
    referenceYear: int(r.referenceYear, 2024, 2100, new Date().getFullYear()),
    startDate: str(r.startDate, 10),
    endDate: str(r.endDate, 10),
    totalValueCents: int(r.totalValueCents, 0, 100_000_000_00, 0),
    paymentMethod: (method in PAYMENT_METHOD_LABELS ? method : '') as PaymentMethod,
    installments: int(r.installments, 1, 60, 1),
    dueDay: int(r.dueDay, 1, 28, 10),
    segmentExclusivity: r.segmentExclusivity === true,
    counterpartsNotes: str(r.counterpartsNotes, 2000),
    specialConditions: str(r.specialConditions, 2000),
    internalNotes: str(r.internalNotes, 2000),
  };
}

export function normalizeCategoryInput(raw: unknown, tenantId: string): SponsorCategory {
  const r = obj(raw);
  const counterparts = Array.isArray(r.counterparts) ? r.counterparts : [];
  return {
    categoryId: str(r.categoryId, 128),
    tenantId,
    name: str(r.name, 80),
    description: str(r.description, 600),
    slots: int(r.slots, 0, 500, 0),
    referencePriceCents: int(r.referencePriceCents, 0, 100_000_000_00, 0),
    displayPriority: int(r.displayPriority, 0, 999, 10),
    color: /^#[0-9a-fA-F]{6}$/.test(String(r.color || '')) ? String(r.color) : '#2F7D24',
    displayTier: r.displayTier === 'master' ? 'master' : 'official',
    counterparts: counterparts.slice(0, 40).map((item, i) => {
      const o = obj(item);
      const freq = String(o.frequency || '');
      return {
        id: /^[a-z0-9-]{1,40}$/.test(String(o.id || '')) ? String(o.id) : `cp-${i + 1}`,
        label: str(o.label, 160),
        frequency: (freq in COUNTERPART_FREQUENCY_LABELS ? freq : 'per_contract') as CounterpartFrequency,
        quantity: int(o.quantity, 1, 99, 1),
        requiresAuthorization: o.requiresAuthorization === true,
      };
    }).filter((x) => x.label.length >= 3),
    advertisingFrequency: str(r.advertisingFrequency, 200),
    referenceYear: int(r.referenceYear, 2024, 2100, new Date().getFullYear()),
    validFrom: str(r.validFrom, 10),
    validUntil: str(r.validUntil, 10),
    status: r.status === 'inactive' ? 'inactive' : 'active',
  };
}

// ============================================================================
// VALIDAÇÃO
// ============================================================================

export const onlyDigits = (v: string) => (v || '').replace(/\D/g, '');

export function isValidCpf(value: string): boolean {
  const d = onlyDigits(value);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(d[9]) && calc(10) === Number(d[10]);
}

/** CNPJ numérico ou alfanumérico (IN RFB 2.229/2024): 12 caracteres [0-9A-Z] + 2 dígitos. */
export function isValidCnpj(value: string): boolean {
  const v = (value || '').toUpperCase().replace(/[.\-/\s]/g, '');
  if (!/^[0-9A-Z]{12}\d{2}$/.test(v) || /^(\d)\1{13}$/.test(v)) return false;
  const val = (ch: string) => ch.charCodeAt(0) - 48;
  const dv = (len: number) => {
    const weights = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < len; i++) sum += val(v[i]) * weights[i];
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(v[12]) && dv(13) === Number(v[13]);
}

export const BRAZIL_UFS = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidEmail(v: string): boolean {
  return EMAIL_RE.test(v);
}

/** Aceita apenas links públicos do YouTube ou do Vimeo. */
export function parseVideoUrl(url: string): { provider: 'youtube' | 'vimeo'; id: string } | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') {
    const id = u.pathname.slice(1).split('/')[0];
    return /^[\w-]{11}$/.test(id) ? { provider: 'youtube', id } : null;
  }
  if (host === 'youtube.com') {
    const v = u.searchParams.get('v');
    if (u.pathname === '/watch' && v && /^[\w-]{11}$/.test(v)) return { provider: 'youtube', id: v };
    const m = u.pathname.match(/^\/(shorts|embed|live)\/([\w-]{11})/);
    return m ? { provider: 'youtube', id: m[2] } : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = u.pathname.match(/^\/(?:video\/)?(\d{6,12})(?:\/|$)/);
    return m ? { provider: 'vimeo', id: m[1] } : null;
  }
  return null;
}

export function videoEmbedUrl(url: string): string | null {
  const p = parseVideoUrl(url);
  if (!p) return null;
  return p.provider === 'youtube'
    ? `https://www.youtube-nocookie.com/embed/${p.id}`
    : `https://player.vimeo.com/video/${p.id}`;
}

function isHttpsUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Valida o cadastro. `draft`: só formato do que foi preenchido. `submit`: exige os obrigatórios.
 */
export function validateSignupData(data: SponsorSignupData, mode: 'draft' | 'submit'): ValidationResult {
  const errors: string[] = [];
  const req = mode === 'submit';
  const { company: c, contacts: ct, representative: rp, visual: v, benefit: b } = data;

  if (req && c.tradeName.length < 2) errors.push('Informe o nome fantasia.');
  if (req && c.legalName.length < 2) errors.push('Informe a razão social (ou o nome completo, se pessoa física).');
  if (c.document || req) {
    const ok = c.documentType === 'cpf' ? isValidCpf(c.document) : isValidCnpj(c.document);
    if (!ok) errors.push(c.documentType === 'cpf' ? 'CPF da empresa inválido.' : 'CNPJ inválido.');
  }
  if (req && c.segment.length < 2) errors.push('Informe o segmento de atuação.');
  if (req && (c.street.length < 2 || c.number.length < 1 || c.district.length < 2 || c.city.length < 2)) {
    errors.push('Preencha o endereço comercial completo (rua, número, bairro e cidade).');
  }
  if ((c.state || req) && !BRAZIL_UFS.includes(c.state)) errors.push('Estado (UF) inválido.');
  if ((c.zip || req) && onlyDigits(c.zip).length !== 8) errors.push('CEP deve ter 8 dígitos.');
  if (req && c.description.length < 20) errors.push('A descrição institucional precisa de pelo menos 20 caracteres.');

  if (req && onlyDigits(ct.whatsapp).length < 10 && onlyDigits(ct.phone).length < 10) {
    errors.push('Informe ao menos um telefone comercial ou WhatsApp com DDD.');
  }
  for (const [label, val] of [['Telefone comercial', ct.phone], ['WhatsApp comercial', ct.whatsapp]] as const) {
    const n = onlyDigits(val).length;
    if (val && (n < 10 || n > 13)) errors.push(`${label} inválido (inclua o DDD).`);
  }
  if ((ct.email || req) && !isValidEmail(ct.email)) errors.push('E-mail comercial inválido.');
  if (ct.website && !isHttpsUrl(ct.website)) errors.push('Website deve começar com https://');
  if (ct.facebook && !isHttpsUrl(ct.facebook)) errors.push('Facebook deve ser um link (https://…).');

  if (req && rp.fullName.length < 5) errors.push('Informe o nome completo do representante legal.');
  if ((rp.cpf || req) && !isValidCpf(rp.cpf)) errors.push('CPF do representante inválido.');
  if (req && rp.role.length < 2) errors.push('Informe o cargo do representante.');
  if ((rp.email || req) && !isValidEmail(rp.email)) errors.push('E-mail do representante inválido.');
  if (rp.phone && (onlyDigits(rp.phone).length < 10 || onlyDigits(rp.phone).length > 13)) {
    errors.push('Telefone do representante inválido (inclua o DDD).');
  }

  if (req && !v.logo) errors.push('Envie o logotipo principal.');
  for (const url of v.videoUrls) {
    if (!parseVideoUrl(url)) {
      errors.push('Vídeos: use apenas links do YouTube ou do Vimeo (https://…).');
      break;
    }
  }

  if (b.participates) {
    if (req && b.title.length < 3) errors.push('Informe o título do benefício.');
    if (req && b.description.length < 10) errors.push('Descreva o benefício (pelo menos 10 caracteres).');
    for (const d of [b.startDate, b.endDate]) {
      if (d && !DATE_RE.test(d)) errors.push('Datas do benefício devem estar no formato AAAA-MM-DD.');
    }
    if (b.startDate && b.endDate && b.endDate < b.startDate) errors.push('A data final do benefício é anterior à inicial.');
  }
  return { valid: errors.length === 0, errors: Array.from(new Set(errors)) };
}

export function validateContracting(c: SponsorContracting): ValidationResult {
  const errors: string[] = [];
  for (const d of [c.startDate, c.endDate]) if (d && !DATE_RE.test(d)) errors.push('Datas devem estar no formato AAAA-MM-DD.');
  if (c.startDate && c.endDate && c.endDate < c.startDate) errors.push('A data de encerramento é anterior à de início.');
  return { valid: errors.length === 0, errors };
}

export function validateCategory(c: SponsorCategory): ValidationResult {
  const errors: string[] = [];
  if (!/^[a-z0-9-]{3,64}$/.test(c.categoryId)) errors.push('Identificador da categoria inválido.');
  if (c.name.length < 3) errors.push('Informe o nome da categoria.');
  for (const d of [c.validFrom, c.validUntil]) if (d && !DATE_RE.test(d)) errors.push('Vigência deve estar no formato AAAA-MM-DD.');
  if (c.validFrom && c.validUntil && c.validUntil < c.validFrom) errors.push('Fim da vigência anterior ao início.');
  return { valid: errors.length === 0, errors };
}

// ============================================================================
// CONVITES
// ============================================================================

export type SponsorInviteStatus =
  | 'active'
  | 'submitted'
  | 'correction_requested'
  | 'approved'
  | 'rejected'
  | 'revoked';

export const SPONSOR_INVITE_STATUS_LABELS: Record<SponsorInviteStatus | 'expired', string> = {
  active: 'Aguardando preenchimento',
  submitted: 'Aguardando análise',
  correction_requested: 'Correção solicitada',
  approved: 'Aprovado',
  rejected: 'Recusado',
  revoked: 'Revogado',
  expired: 'Expirado',
};

/** Convite como o administrador vê (nunca inclui o hash do token). */
export interface SponsorInviteSummary {
  inviteId: string;
  companyName: string;
  categoryId: string;
  categoryName: string;
  status: SponsorInviteStatus;
  expired: boolean;
  createdAt: string;
  expiresAt: string;
  submittedAt: string;
  correctionMessage: string;
  sponsorId: string;
}

/** Estados em que o patrocinador ainda pode editar pelo link. */
export function inviteAcceptsEdits(status: SponsorInviteStatus): boolean {
  return status === 'active' || status === 'correction_requested';
}

export const INVITE_TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;
export const SPONSOR_SIGNUP_FILE_REGEX = /^sps-[a-f0-9]{24}\.(png|jpg|webp|pdf)$/;
export const PRIVACY_NOTICE_VERSION = 'patrocinio-v1-2026-12';

export const SPONSOR_PRIVACY_NOTICE =
  'Os dados informados neste formulário serão usados exclusivamente para analisar, formalizar e gerir a parceria de patrocínio com o Chácara Conecta, plataforma independente mantida por um morador do bairro (não é um canal oficial da AMBCN). Dados da empresa, contatos comerciais, materiais e benefícios aprovados poderão ser exibidos aos moradores no aplicativo. Os dados pessoais do representante legal (nome, CPF, cargo, telefone e e-mail) são privados, não são publicados e só são acessados pelo administrador responsável. Você pode pedir a correção ou a exclusão dos seus dados, respeitadas as obrigações legais de guarda de documentos contratuais.';

export function buildSponsorInviteLink(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, '')}/patrocinadores/cadastro#c=${token}`;
}

export function buildSponsorInviteWhatsappText(companyName: string, link: string): string {
  return [
    `Olá! Segue o link para o cadastro de ${companyName || 'sua empresa'} como patrocinador do Chácara Conecta:`,
    link,
    'O link é individual. Você pode preencher aos poucos: o progresso fica salvo.',
  ].join('\n\n');
}

// ============================================================================
// HISTÓRICO
// ============================================================================

export type SponsorHistoryType =
  | 'created'
  | 'profile_updated'
  | 'contracting_updated'
  | 'published'
  | 'unpublished'
  | 'benefit_updated'
  | 'contract'
  | 'finance'
  | 'note';

export const SPONSOR_HISTORY_LABELS: Record<SponsorHistoryType, string> = {
  created: 'Cadastro aprovado',
  profile_updated: 'Alteração cadastral',
  contracting_updated: 'Contratação',
  published: 'Publicado na vitrine',
  unpublished: 'Retirado da vitrine',
  benefit_updated: 'Benefício',
  contract: 'Contrato',
  finance: 'Financeiro',
  note: 'Observação administrativa',
};

export interface SponsorHistoryEntry {
  entryId: string;
  sponsorId: string;
  type: SponsorHistoryType;
  /** Resumo sem dados pessoais (ex.: "Contatos, Identidade visual"). */
  summary: string;
  authorId: string;
  createdAt: string;
}

// ============================================================================
// VITRINE
// ============================================================================

export interface SponsorPublicFields {
  companyName: string;
  tier: SponsorDisplayTier;
  category: string;
  categoryId: string;
  categoryColor: string;
  segment: string;
  description: string;
  productsServices: string;
  contactPhone: string;
  whatsapp: string;
  instagram: string;
  facebook: string;
  websiteUrl: string;
  businessHours: string;
  logoUrl: string;
  logoTransparentUrl: string;
  promotionalImageUrl: string;
  galleryUrls: string[];
  videoUrls: string[];
  residentBenefit: string;
}

/** Texto curto do benefício exibido na vitrine (campo existente `residentBenefit`). */
export function benefitHeadline(b: SponsorBenefitProposal): string {
  if (!b.participates || b.status !== 'active' || !b.title) return '';
  const value = b.discountValue
    ? b.discountType === 'percent'
      ? ` — ${b.discountValue.replace(/%$/, '')}% de desconto`
      : b.discountType === 'amount'
        ? ` — R$ ${b.discountValue} de desconto`
        : ` — ${b.discountValue}`
    : '';
  const code = b.promoCode ? ` (código ${b.promoCode})` : '';
  return `${b.title}${value}${code}`.slice(0, 300);
}

export function buildSponsorPublicFields(
  data: SponsorSignupData,
  category: Pick<SponsorCategory, 'categoryId' | 'name' | 'color' | 'displayTier'> | null,
): SponsorPublicFields {
  const { company: c, contacts: ct, visual: v } = data;
  const description = c.description.length >= 5 ? c.description : `${c.tradeName} — patrocinador do Chácara Conecta.`;
  return {
    companyName: c.tradeName || c.legalName,
    tier: category?.displayTier ?? 'official',
    category: category?.name ?? 'Patrocinador Oficial',
    categoryId: category?.categoryId ?? '',
    categoryColor: category?.color ?? '',
    segment: c.segment,
    description: description.slice(0, 800),
    productsServices: c.productsServices,
    contactPhone: ct.phone,
    whatsapp: ct.whatsapp,
    instagram: ct.instagram,
    facebook: ct.facebook,
    websiteUrl: ct.website,
    businessHours: ct.businessHours,
    logoUrl: v.logo,
    logoTransparentUrl: v.logoTransparent,
    promotionalImageUrl: v.banner,
    galleryUrls: [...v.promoImages, ...v.photos].slice(0, MAX_GALLERY_ITEMS * 2),
    videoUrls: v.videoUrls.filter((u) => parseVideoUrl(u)),
    residentBenefit: benefitHeadline(data.benefit),
  };
}

/** "R$ 1.234,56" → 123456 centavos. */
export function parseBrlToCents(text: string): number {
  const clean = (text || '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
}

export function formatCentsBrl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
