/**
 * CHÁCARA CONECTA — GESTÃO DE PATROCÍNIOS (FASE 2): CONTRATOS E FINANCEIRO
 *
 * Tipos, modelo contratual padrão (editável pelo administrador), preenchimento dos campos
 * dinâmicos, cronograma de recebimentos e situação das parcelas. Usado pelo servidor e pelo painel.
 *
 * Dados do contratado (nome, CPF, endereço) NUNCA ficam no código: vêm das configurações privadas
 * (`sponsorshipSettings/contractor`, coleção fechada ao app).
 */

import {
  formatCentsBrl,
  isValidCpf,
  isValidEmail,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
  type SponsorPrivateRecord,
} from './sponsorship';

// ============================================================================
// CONTRATADO E CONFIGURAÇÕES PRIVADAS
// ============================================================================

export interface ContractorSettings {
  name: string;
  /** CPF do contratado (pessoa física). Só no servidor e no contrato gerado. */
  cpf: string;
  address: string;
  email: string;
  phone: string;
  /** Ex.: chave PIX ou dados bancários para o contrato e o recibo. */
  paymentInstructions: string;
  /** Foro do contrato (ex.: "Porto Alegre/RS"). */
  forum: string;
  signatureCity: string;
  /** Prefixo da numeração (ex.: "CC" → CC-2027-001). */
  numberPrefix: string;
  /** Alertas de contratos perto do fim (dias antes). */
  renewalAlertDays: number[];
  /** Alerta de parcelas a vencer (dias antes). */
  dueAlertDays: number;
  updatedAt?: string;
}

export function emptyContractorSettings(): ContractorSettings {
  return {
    name: '',
    cpf: '',
    address: '',
    email: '',
    phone: '',
    paymentInstructions: '',
    forum: '',
    signatureCity: '',
    numberPrefix: 'CC',
    renewalAlertDays: [60, 30, 15],
    dueAlertDays: 5,
  };
}

const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

export function normalizeContractorSettings(raw: unknown): ContractorSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const days = Array.isArray(r.renewalAlertDays) ? r.renewalAlertDays : [];
  const renewalAlertDays = [...new Set(days.map((d) => Math.trunc(Number(d))).filter((d) => d >= 1 && d <= 365))]
    .sort((a, b) => b - a)
    .slice(0, 5);
  const due = Math.trunc(Number(r.dueAlertDays));
  return {
    name: str(r.name, 120),
    cpf: str(r.cpf, 20).replace(/\D/g, ''),
    address: str(r.address, 300),
    email: str(r.email, 160).toLowerCase(),
    phone: str(r.phone, 40),
    paymentInstructions: str(r.paymentInstructions, 600),
    forum: str(r.forum, 120),
    signatureCity: str(r.signatureCity, 120),
    numberPrefix: (str(r.numberPrefix, 8).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'CC'),
    renewalAlertDays: renewalAlertDays.length ? renewalAlertDays : [60, 30, 15],
    dueAlertDays: due >= 0 && due <= 60 ? due : 5,
  };
}

export function validateContractorSettings(c: ContractorSettings): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (c.cpf && !isValidCpf(c.cpf)) errors.push('CPF do contratado inválido.');
  if (c.email && !isValidEmail(c.email)) errors.push('E-mail do contratado inválido.');
  return { valid: errors.length === 0, errors };
}

/** O que falta no contratado para formalizar um contrato. */
export function missingContractorFields(c: ContractorSettings): string[] {
  const missing: string[] = [];
  if (c.name.length < 3) missing.push('nome do contratado');
  if (!isValidCpf(c.cpf)) missing.push('CPF do contratado');
  if (c.address.length < 8) missing.push('endereço do contratado');
  if (c.forum.length < 3) missing.push('foro');
  return missing;
}

export function maskCpf(cpf: string): string {
  const d = (cpf || '').replace(/\D/g, '');
  return d.length === 11 ? `***.${d.slice(3, 6)}.***-${d.slice(9)}` : '';
}

export function formatCpf(cpf: string): string {
  const d = (cpf || '').replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf;
}

export function formatCnpj(v: string): string {
  const d = (v || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : v;
}

// ============================================================================
// MODELO CONTRATUAL
// ============================================================================

export interface ContractClause {
  title: string;
  body: string;
}

export type ContractTemplateStatus = 'draft' | 'approved';

export interface ContractTemplate {
  templateId: string;
  tenantId: string;
  name: string;
  /** Sobe a cada alteração salva. Contratos guardam a versão usada. */
  version: number;
  status: ContractTemplateStatus;
  clauses: ContractClause[];
  updatedAt: string;
  updatedBy: string;
  approvedAt: string;
  approvedBy: string;
  /** Registro das alterações (sem conteúdo jurídico completo). */
  changeLog: Array<{ version: number; at: string; by: string; summary: string }>;
}

/** Campos dinâmicos disponíveis no modelo, com explicação para o editor. */
export const CONTRACT_PLACEHOLDERS: Array<{ key: string; label: string }> = [
  { key: 'numero_contrato', label: 'Número do contrato' },
  { key: 'contratado.nome', label: 'Nome do contratado' },
  { key: 'contratado.cpf', label: 'CPF do contratado' },
  { key: 'contratado.endereco', label: 'Endereço do contratado' },
  { key: 'contratado.email', label: 'E-mail do contratado' },
  { key: 'patrocinador.razao_social', label: 'Razão social' },
  { key: 'patrocinador.nome_fantasia', label: 'Nome fantasia' },
  { key: 'patrocinador.documento', label: 'CNPJ ou CPF do patrocinador (com o tipo)' },
  { key: 'patrocinador.endereco', label: 'Endereço comercial' },
  { key: 'patrocinador.email', label: 'E-mail comercial' },
  { key: 'representante.nome', label: 'Nome do representante legal' },
  { key: 'representante.cpf', label: 'CPF do representante legal' },
  { key: 'representante.cargo', label: 'Cargo do representante' },
  { key: 'categoria', label: 'Categoria de patrocínio' },
  { key: 'ano', label: 'Ano de referência' },
  { key: 'valor', label: 'Valor total' },
  { key: 'forma_pagamento', label: 'Forma de pagamento' },
  { key: 'parcelamento', label: 'Parcelamento e vencimentos' },
  { key: 'dados_pagamento', label: 'Dados para pagamento (PIX/conta)' },
  { key: 'vigencia_inicio', label: 'Início da vigência' },
  { key: 'vigencia_fim', label: 'Fim da vigência' },
  { key: 'contrapartidas', label: 'Lista de contrapartidas' },
  { key: 'exclusividade', label: 'Cláusula de exclusividade de segmento' },
  { key: 'condicoes_adicionais', label: 'Condições adicionais' },
  { key: 'cidade_assinatura', label: 'Cidade da assinatura' },
  { key: 'data_assinatura', label: 'Data da assinatura' },
  { key: 'foro', label: 'Foro' },
];

const c = (title: string, body: string): ContractClause => ({ title, body });

/**
 * Minuta inicial com as 16 seções pedidas. É ponto de partida: precisa de revisão jurídica e
 * da aprovação do administrador antes de ser usada em um contrato.
 */
export function buildDefaultContractClauses(): ContractClause[] {
  return [
    c('Identificação das partes',
      'CONTRATADO: {{contratado.nome}}, pessoa física, inscrito no CPF sob o nº {{contratado.cpf}}, residente e domiciliado em {{contratado.endereco}}, responsável pela plataforma Chácara Conecta.\n\nPATROCINADOR: {{patrocinador.razao_social}} ({{patrocinador.nome_fantasia}}), inscrito no {{patrocinador.documento}}, com endereço em {{patrocinador.endereco}}, neste ato representado por {{representante.nome}}, {{representante.cargo}}, CPF {{representante.cpf}}.'),
    c('Objeto do contrato',
      'O presente contrato tem por objeto o patrocínio da plataforma comunitária Chácara Conecta e de suas ações de divulgação no ano de {{ano}}, mediante as contrapartidas descritas neste instrumento.'),
    c('Categoria de patrocínio',
      'O PATROCINADOR adere à categoria {{categoria}}, nas condições vigentes para o exercício de {{ano}}. {{exclusividade}}'),
    c('Contrapartidas',
      'O CONTRATADO oferecerá ao PATROCINADOR as seguintes contrapartidas:\n{{contrapartidas}}\n\nAs contrapartidas que dependem de espaços comuns, canais ou autorizações de terceiros somente serão executadas mediante a respectiva autorização, nos termos da cláusula 14.'),
    c('Valor e condições de pagamento',
      'Pelo patrocínio, o PATROCINADOR pagará ao CONTRATADO o valor total de {{valor}}, por meio de {{forma_pagamento}}, em {{parcelamento}}.\n\nDados para pagamento: {{dados_pagamento}}'),
    c('Vigência',
      'Este contrato vigora de {{vigencia_inicio}} a {{vigencia_fim}}, podendo ser renovado por novo instrumento, com nova vigência, novo valor e novo cronograma de pagamento.'),
    c('Obrigações das partes',
      'Cabe ao CONTRATADO executar as contrapartidas contratadas e prestar contas das entregas realizadas. Cabe ao PATROCINADOR efetuar os pagamentos nas datas acordadas e fornecer, em tempo hábil, os materiais necessários à divulgação.'),
    c('Utilização de marcas e materiais',
      'O PATROCINADOR autoriza o uso de sua marca, logotipo e materiais fornecidos exclusivamente para as finalidades deste contrato, durante a vigência. O PATROCINADOR declara ser titular ou estar autorizado a usar os materiais enviados.'),
    c('Cancelamento ou alteração de eventos',
      'Eventos cancelados, adiados ou alterados por motivo alheio à vontade do CONTRATADO poderão ter as contrapartidas correspondentes remanejadas para outra ação equivalente, mediante acordo entre as partes.'),
    c('Inadimplência',
      'O atraso no pagamento poderá suspender a execução das contrapartidas até a regularização, sem prejuízo da cobrança dos valores devidos, acrescidos dos encargos acordados entre as partes.'),
    c('Rescisão',
      'Este contrato poderá ser rescindido por qualquer das partes em caso de descumprimento de suas cláusulas, mediante comunicação por escrito, com apuração dos valores e contrapartidas proporcionais até a data da rescisão.'),
    c('Proteção de dados',
      'As partes tratarão os dados pessoais envolvidos neste contrato apenas para sua execução, em conformidade com a Lei nº 13.709/2018 (LGPD), adotando medidas de segurança adequadas.'),
    c('Independência em relação à AMBCN',
      'O presente contrato é firmado exclusivamente entre as partes aqui identificadas. A Associação de Moradores (AMBCN) não é parte deste contrato e não assume qualquer obrigação decorrente dele.'),
    c('Autorizações para utilização de espaços comuns',
      'A utilização de espaços comuns, equipamentos ou canais de comunicação de terceiros depende de autorização prévia de seus responsáveis. A ausência dessa autorização não caracteriza descumprimento por parte do CONTRATADO.'),
    c('Condições adicionais', '{{condicoes_adicionais}}'),
    c('Foro',
      'Fica eleito o foro de {{foro}} para dirimir quaisquer questões oriundas deste contrato.'),
    c('Assinaturas',
      '{{cidade_assinatura}}, {{data_assinatura}}.\n\n\n_______________________________________\n{{contratado.nome}} — CONTRATADO\n\n\n_______________________________________\n{{patrocinador.razao_social}} — PATROCINADOR\np/ {{representante.nome}}'),
  ];
}

export function normalizeClauses(raw: unknown): ContractClause[] {
  const list = Array.isArray(raw) ? raw : [];
  return list
    .slice(0, 40)
    .map((x) => {
      const r = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
      return { title: str(r.title, 160), body: String(r.body ?? '').replace(/\r\n/g, '\n').slice(0, 8000) };
    })
    .filter((cl) => cl.title || cl.body.trim());
}

export function validateClauses(clauses: ContractClause[]): string[] {
  const errors: string[] = [];
  if (clauses.length < 1) errors.push('O modelo precisa de pelo menos uma cláusula.');
  clauses.forEach((cl, i) => {
    if (cl.title.length < 2) errors.push(`Cláusula ${i + 1}: informe o título.`);
  });
  const known = new Set(CONTRACT_PLACEHOLDERS.map((p) => p.key));
  for (const cl of clauses) {
    for (const m of cl.body.matchAll(/\{\{\s*([a-z_.]+)\s*\}\}/g)) {
      if (!known.has(m[1])) errors.push(`Campo dinâmico desconhecido: {{${m[1]}}}.`);
    }
  }
  return [...new Set(errors)];
}

// ============================================================================
// CONTRATOS
// ============================================================================

export type ContractStatus =
  | 'draft'
  | 'awaiting_approval'
  | 'awaiting_signature'
  | 'signed'
  | 'active'
  | 'ended'
  | 'cancelled'
  | 'terminated';

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  draft: 'Rascunho',
  awaiting_approval: 'Aguardando aprovação',
  awaiting_signature: 'Aguardando assinatura',
  signed: 'Assinado',
  active: 'Vigente',
  ended: 'Encerrado',
  cancelled: 'Cancelado',
  terminated: 'Rescindido',
};

/** Transições manuais permitidas. `signed` só acontece pelo envio do contrato assinado. */
export const CONTRACT_TRANSITIONS: Record<ContractStatus, ContractStatus[]> = {
  draft: ['awaiting_approval', 'cancelled'],
  awaiting_approval: ['draft', 'awaiting_signature', 'cancelled'],
  awaiting_signature: ['cancelled'],
  signed: ['active', 'terminated'],
  active: ['ended', 'terminated'],
  ended: [],
  cancelled: [],
  terminated: [],
};

/** A partir de "aguardando assinatura" o texto fica congelado (imutável). */
export const FROZEN_CONTRACT_STATUSES: ContractStatus[] = ['awaiting_signature', 'signed', 'active', 'ended', 'terminated'];
export const EDITABLE_CONTRACT_STATUSES: ContractStatus[] = ['draft', 'awaiting_approval'];
/** Contratos que contam como receita contratada. */
export const COMMITTED_CONTRACT_STATUSES: ContractStatus[] = ['awaiting_signature', 'signed', 'active', 'ended'];

export function isContractFrozen(status: ContractStatus): boolean {
  return FROZEN_CONTRACT_STATUSES.includes(status);
}

export type ContractKind = 'contract' | 'version' | 'amendment' | 'renewal';

export const CONTRACT_KIND_LABELS: Record<ContractKind, string> = {
  contract: 'Contrato',
  version: 'Nova versão',
  amendment: 'Aditivo',
  renewal: 'Renovação',
};

export interface ContractTerms {
  categoryId: string;
  categoryName: string;
  referenceYear: number;
  startDate: string;
  endDate: string;
  totalValueCents: number;
  paymentMethod: PaymentMethod;
  installments: number;
  dueDay: number;
  segmentExclusivity: boolean;
  counterparts: string[];
  additionalConditions: string;
  signatureDate: string;
}

export function emptyContractTerms(year = new Date().getFullYear()): ContractTerms {
  return {
    categoryId: '', categoryName: '', referenceYear: year, startDate: '', endDate: '', totalValueCents: 0,
    paymentMethod: '', installments: 1, dueDay: 10, segmentExclusivity: false, counterparts: [],
    additionalConditions: '', signatureDate: '',
  };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PAYMENT_METHODS: PaymentMethod[] = ['', 'pix', 'transfer', 'boleto', 'card', 'cash', 'other'];

export function normalizeContractTerms(raw: unknown): ContractTerms {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const date = (v: unknown) => (ISO_DATE.test(String(v ?? '')) ? String(v) : '');
  const int = (v: unknown, min: number, max: number, def: number) => {
    const n = Math.trunc(Number(v));
    return Number.isFinite(n) && n >= min && n <= max ? n : def;
  };
  const pm = String(r.paymentMethod ?? '') as PaymentMethod;
  return {
    categoryId: str(r.categoryId, 128),
    categoryName: str(r.categoryName, 120),
    referenceYear: int(r.referenceYear, 2020, 2100, new Date().getFullYear()),
    startDate: date(r.startDate),
    endDate: date(r.endDate),
    totalValueCents: int(r.totalValueCents, 0, 100_000_000_00, 0),
    paymentMethod: PAYMENT_METHODS.includes(pm) ? pm : '',
    installments: int(r.installments, 1, 60, 1),
    dueDay: int(r.dueDay, 1, 31, 10),
    segmentExclusivity: Boolean(r.segmentExclusivity),
    counterparts: (Array.isArray(r.counterparts) ? r.counterparts : [])
      .map((x) => str(x, 300))
      .filter(Boolean)
      .slice(0, 40),
    additionalConditions: String(r.additionalConditions ?? '').trim().slice(0, 4000),
    signatureDate: date(r.signatureDate),
  };
}

export function validateContractTerms(t: ContractTerms, mode: 'draft' | 'formalize'): string[] {
  const errors: string[] = [];
  if (t.startDate && t.endDate && t.endDate < t.startDate) errors.push('O fim da vigência é anterior ao início.');
  if (mode === 'formalize') {
    if (!t.categoryName) errors.push('Informe a categoria.');
    if (!t.startDate || !t.endDate) errors.push('Informe o início e o fim da vigência.');
    if (t.totalValueCents <= 0) errors.push('Informe o valor do contrato.');
    if (!t.paymentMethod) errors.push('Informe a forma de pagamento.');
    if (!t.signatureDate) errors.push('Informe a data da assinatura.');
  }
  return errors;
}

/** Dados das partes congelados no momento da formalização. */
export interface ContractPartiesSnapshot {
  contractor: { name: string; cpf: string; address: string; email: string };
  sponsor: {
    legalName: string;
    tradeName: string;
    documentType: 'cnpj' | 'cpf';
    document: string;
    address: string;
    email: string;
  };
  representative: { fullName: string; cpf: string; role: string };
  paymentInstructions: string;
  forum: string;
  signatureCity: string;
}

export interface ContractEvent {
  at: string;
  by: string;
  action: string;
  note: string;
}

export interface SponsorContract {
  contractId: string;
  tenantId: string;
  number: string;
  sponsorId: string;
  /** Nome fantasia na criação (para listas; sem dado pessoal). */
  sponsorName: string;
  kind: ContractKind;
  version: number;
  parentContractId: string;
  status: ContractStatus;
  terms: ContractTerms;
  templateId: string;
  templateVersion: number;
  /** Preenchidos ao formalizar (aguardando assinatura). Depois disso nunca mudam. */
  parties: ContractPartiesSnapshot | null;
  renderedClauses: ContractClause[];
  frozenAt: string;
  pdfFile: string;
  pdfSha256: string;
  /** Contrato assinado (PDF enviado pelo administrador). */
  signedFile: string;
  signedSha256: string;
  signedAt: string;
  /** Preparação para assinatura eletrônica futura (sem serviço contratado nesta versão). */
  signature: { provider: 'manual_upload' | ''; externalId: string };
  share: { tokenHash: string; expiresAt: string } | null;
  events: ContractEvent[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
}

export function formatDateBr(iso: string): string {
  return ISO_DATE.test(iso || '') ? iso.split('-').reverse().join('/') : '';
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function formatDateLongBr(iso: string): string {
  if (!ISO_DATE.test(iso || '')) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
}

function joinAddress(p: SponsorPrivateRecord['company']): string {
  const line1 = [p.street, p.number].filter(Boolean).join(', ');
  const parts = [line1, p.complement, p.district, [p.city, p.state].filter(Boolean).join('/'), p.zip ? `CEP ${p.zip}` : '']
    .filter(Boolean);
  return parts.join(' — ');
}

export function buildPartiesSnapshot(record: SponsorPrivateRecord, contractor: ContractorSettings): ContractPartiesSnapshot {
  return {
    contractor: { name: contractor.name, cpf: contractor.cpf, address: contractor.address, email: contractor.email },
    sponsor: {
      legalName: record.company.legalName,
      tradeName: record.company.tradeName,
      documentType: record.company.documentType,
      document: record.company.document,
      address: joinAddress(record.company),
      email: record.contacts.email,
    },
    representative: {
      fullName: record.representative.fullName,
      cpf: record.representative.cpf,
      role: record.representative.role,
    },
    paymentInstructions: contractor.paymentInstructions,
    forum: contractor.forum,
    signatureCity: contractor.signatureCity,
  };
}

/** Explica o parcelamento por extenso (para o contrato). */
export function describeInstallments(t: ContractTerms): string {
  if (t.installments <= 1) return `parcela única${t.startDate ? `, com vencimento em ${formatDateBr(firstDueDate(t))}` : ''}`;
  const each = Math.floor(t.totalValueCents / t.installments);
  return `${t.installments} parcelas mensais de aproximadamente ${formatCentsBrl(each)}, com vencimento todo dia ${t.dueDay}`;
}

export const MISSING_MARK = '[A PREENCHER]';

export function contractValues(
  number: string,
  terms: ContractTerms,
  parties: ContractPartiesSnapshot,
): Record<string, string> {
  const v = (s: string) => (s && s.trim() ? s.trim() : MISSING_MARK);
  const sp = parties.sponsor;
  const doc = sp.document
    ? `${sp.documentType === 'cpf' ? 'CPF' : 'CNPJ'} ${sp.documentType === 'cpf' ? formatCpf(sp.document) : formatCnpj(sp.document)}`
    : '';
  return {
    numero_contrato: v(number),
    'contratado.nome': v(parties.contractor.name),
    'contratado.cpf': v(parties.contractor.cpf ? formatCpf(parties.contractor.cpf) : ''),
    'contratado.endereco': v(parties.contractor.address),
    'contratado.email': v(parties.contractor.email),
    'patrocinador.razao_social': v(sp.legalName),
    'patrocinador.nome_fantasia': v(sp.tradeName),
    'patrocinador.documento': v(doc),
    'patrocinador.endereco': v(sp.address),
    'patrocinador.email': v(sp.email),
    'representante.nome': v(parties.representative.fullName),
    'representante.cpf': v(parties.representative.cpf ? formatCpf(parties.representative.cpf) : ''),
    'representante.cargo': v(parties.representative.role),
    categoria: v(terms.categoryName),
    ano: String(terms.referenceYear),
    valor: terms.totalValueCents > 0 ? formatCentsBrl(terms.totalValueCents) : MISSING_MARK,
    forma_pagamento: terms.paymentMethod ? PAYMENT_METHOD_LABELS[terms.paymentMethod] : MISSING_MARK,
    parcelamento: describeInstallments(terms),
    dados_pagamento: parties.paymentInstructions.trim() || 'a serem informados pelo CONTRATADO.',
    vigencia_inicio: v(formatDateBr(terms.startDate)),
    vigencia_fim: v(formatDateBr(terms.endDate)),
    contrapartidas: terms.counterparts.length
      ? terms.counterparts.map((x, i) => `${i + 1}. ${x}`).join('\n')
      : MISSING_MARK,
    exclusividade: terms.segmentExclusivity
      ? 'Durante a vigência, o CONTRATADO não firmará patrocínio com empresa concorrente do mesmo segmento do PATROCINADOR.'
      : '',
    condicoes_adicionais: terms.additionalConditions.trim() || 'Não há condições adicionais.',
    cidade_assinatura: v(parties.signatureCity),
    data_assinatura: v(formatDateLongBr(terms.signatureDate)),
    foro: v(parties.forum),
  };
}

export function renderClauses(clauses: ContractClause[], values: Record<string, string>): ContractClause[] {
  return clauses.map((cl) => ({
    title: cl.title,
    body: cl.body.replace(/\{\{\s*([a-z_.]+)\s*\}\}/g, (_m, key: string) => values[key] ?? MISSING_MARK),
  }));
}

/** Campos que ainda aparecem como "[A PREENCHER]" no texto renderizado. */
export function missingInRendered(rendered: ContractClause[]): boolean {
  return rendered.some((cl) => cl.body.includes(MISSING_MARK));
}

// ============================================================================
// FINANCEIRO
// ============================================================================

export interface ReceivablePayment {
  paymentId: string;
  date: string;
  amountCents: number;
  method: PaymentMethod;
  note: string;
  proofFile: string;
  receiptNumber: string;
  voided: boolean;
  voidReason: string;
  createdAt: string;
  createdBy: string;
}

export type ReceivableStoredStatus = 'open' | 'cancelled' | 'renegotiated';

export interface SponsorReceivable {
  receivableId: string;
  tenantId: string;
  contractId: string;
  contractNumber: string;
  sponsorId: string;
  sponsorName: string;
  referenceYear: number;
  /** Ordem dentro do cronograma (1/10, 2/10…). */
  sequence: number;
  total: number;
  dueDate: string;
  amountCents: number;
  discountCents: number;
  surchargeCents: number;
  status: ReceivableStoredStatus;
  payments: ReceivablePayment[];
  renegotiatedFrom: string[];
  renegotiatedInto: string[];
  note: string;
  createdAt: string;
  updatedAt: string;
}

export type ReceivableDisplayStatus =
  | 'upcoming'
  | 'due_today'
  | 'received'
  | 'partial'
  | 'overdue'
  | 'cancelled'
  | 'renegotiated';

export const RECEIVABLE_STATUS_LABELS: Record<ReceivableDisplayStatus, string> = {
  upcoming: 'A vencer',
  due_today: 'Vencendo hoje',
  received: 'Recebido',
  partial: 'Parcialmente recebido',
  overdue: 'Em atraso',
  cancelled: 'Cancelado',
  renegotiated: 'Renegociado',
};

export function receivableNetCents(r: SponsorReceivable): number {
  return Math.max(0, r.amountCents - r.discountCents + r.surchargeCents);
}

export function receivablePaidCents(r: SponsorReceivable): number {
  return r.payments.filter((p) => !p.voided).reduce((n, p) => n + p.amountCents, 0);
}

export function receivableOpenCents(r: SponsorReceivable): number {
  if (r.status !== 'open') return 0;
  return Math.max(0, receivableNetCents(r) - receivablePaidCents(r));
}

export function receivableStatus(r: SponsorReceivable, todayIso: string): ReceivableDisplayStatus {
  if (r.status === 'cancelled') return 'cancelled';
  if (r.status === 'renegotiated') return 'renegotiated';
  const net = receivableNetCents(r);
  const paid = receivablePaidCents(r);
  if (paid >= net) return 'received';
  if (paid > 0) return 'partial';
  if (r.dueDate < todayIso) return 'overdue';
  if (r.dueDate === todayIso) return 'due_today';
  return 'upcoming';
}

/** Parcela com saldo e vencimento já passado (inclui parcialmente recebidas). */
export function isReceivableOverdue(r: SponsorReceivable, todayIso: string): boolean {
  return receivableOpenCents(r) > 0 && r.dueDate < todayIso;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addMonthsWithDay(startIso: string, monthsAhead: number, day: number): string {
  const [y, m] = startIso.split('-').map(Number);
  const total = m - 1 + monthsAhead;
  const yy = y + Math.floor(total / 12);
  const mm = (total % 12) + 1;
  const dd = Math.min(day, daysInMonth(yy, mm));
  return `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/** Primeiro vencimento: no dia escolhido do mês de início (ou do mês seguinte, se já passou). */
export function firstDueDate(t: ContractTerms): string {
  if (!t.startDate) return '';
  const [, , d] = t.startDate.split('-').map(Number);
  return addMonthsWithDay(t.startDate, d > t.dueDay ? 1 : 0, t.dueDay);
}

export interface InstallmentPlanItem {
  dueDate: string;
  amountCents: number;
}

/** Divide o total em parcelas iguais; os centavos que sobram vão para a primeira parcela. */
export function splitEvenly(totalCents: number, count: number): number[] {
  const n = Math.max(1, Math.trunc(count));
  const base = Math.floor(totalCents / n);
  const rest = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i === 0 ? rest : 0));
}

export function buildInstallmentPlan(
  t: ContractTerms,
  mode: 'single' | 'monthly' | 'custom',
  custom: InstallmentPlanItem[] = [],
  firstDue = '',
): { plan: InstallmentPlanItem[]; errors: string[] } {
  const errors: string[] = [];
  if (t.totalValueCents <= 0) errors.push('O contrato não tem valor.');
  const start = ISO_DATE.test(firstDue) ? firstDue : firstDueDate(t);
  if (mode !== 'custom' && !start) errors.push('Informe a data do primeiro vencimento ou o início da vigência.');
  if (errors.length) return { plan: [], errors };

  if (mode === 'single') return { plan: [{ dueDate: start, amountCents: t.totalValueCents }], errors };
  if (mode === 'monthly') {
    const [, , day] = start.split('-').map(Number);
    const amounts = splitEvenly(t.totalValueCents, t.installments);
    return {
      plan: amounts.map((amountCents, i) => ({ dueDate: addMonthsWithDay(start, i, day), amountCents })),
      errors,
    };
  }
  const plan = custom
    .map((x) => ({ dueDate: String(x?.dueDate || ''), amountCents: Math.trunc(Number(x?.amountCents)) }))
    .slice(0, 60);
  if (!plan.length) errors.push('Informe ao menos uma parcela.');
  plan.forEach((p, i) => {
    if (!ISO_DATE.test(p.dueDate)) errors.push(`Parcela ${i + 1}: data inválida.`);
    if (!(p.amountCents > 0)) errors.push(`Parcela ${i + 1}: valor inválido.`);
  });
  const sum = plan.reduce((n, p) => n + (p.amountCents > 0 ? p.amountCents : 0), 0);
  if (!errors.length && sum !== t.totalValueCents) {
    errors.push(`A soma das parcelas (${formatCentsBrl(sum)}) precisa ser igual ao valor do contrato (${formatCentsBrl(t.totalValueCents)}).`);
  }
  plan.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return { plan, errors };
}

export const RECEIPT_DISCLAIMER =
  'Este recibo comprova apenas o recebimento do valor indicado. Não é nota fiscal nem documento fiscal.';
