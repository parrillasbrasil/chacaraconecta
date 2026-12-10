/**
 * CHÁCARA CONECTA — CADASTRO PÚBLICO DE FOOD TRUCKS (código compartilhado)
 * Usado pelo servidor (Docker não leva a pasta src/) e reexportado por src/domain/models.ts.
 * Não importar nada de src/ aqui.
 */

export type FoodPartnerCategory =
  | 'food_truck'
  | 'restaurant'
  | 'burger'
  | 'pizzeria'
  | 'cafe'
  | 'confectionery'
  | 'other';

export const FOOD_PARTNER_CATEGORY_LABELS: Record<FoodPartnerCategory, string> = {
  food_truck: 'Food Truck',
  restaurant: 'Restaurante',
  burger: 'Hamburgueria',
  pizzeria: 'Pizzaria',
  cafe: 'Cafeteria & Padaria',
  confectionery: 'Confeitaria & Doces',
  other: 'Outro Estabelecimento',
};

/** Documento de foodPartners gerado ao aprovar (mesmo formato de FoodPartnerUpsertInput + ownerId). */
export interface FoodPartnerFromSubmission {
  partnerId: string;
  tenantId: string;
  name: string;
  category: FoodPartnerCategory;
  description: string;
  coverImage: string;
  servingToday: boolean;
  scheduleSummary: string;
  hours: string;
  whatsapp: string;
  instagram: string;
  hasVegetarian: boolean;
  hasVegan: boolean;
  glutenInfo: string;
  lactoseInfo: string;
  allergenDisclaimer: string;
  menuPdfUrl: string;
  eventIds: string[];
  ownerId: string;
  status: 'active' | 'inactive';
}

// ============================================================================
// CADASTRO PÚBLICO DE FOOD TRUCKS (link sem login → fila de aprovação do Master)
// ============================================================================

export const FOOD_PARTNER_DEFAULT_DISCLAIMER =
  'Informações declaradas pelo estabelecimento. A cozinha pode compartilhar utensílios; pessoas com alergias severas ou doença celíaca devem consultar o responsável antes do consumo.';

export const SIGNUP_FILE_REGEX = /^signup-[a-f0-9]{20}\.(pdf|png|jpg|webp)$/;
const SIGNUP_IMAGE_FILE_REGEX = /^signup-[a-f0-9]{20}\.(png|jpg|webp)$/;

export interface FoodTruckSubmissionInput {
  name: string;
  /** Tipo de comida digitado pelo food truck (ex.: "Hambúrguer artesanal"). */
  foodType: string;
  whatsapp?: string;
  logoFile: string;
  menuFile: string;
  /** Honeypot anti-robô: deve vir vazio. */
  website?: string;
}

/** Documento de foodPartners criado ao aprovar um cadastro público (timestamps ficam com o servidor). */
export function buildFoodPartnerFromSubmission(
  s: FoodTruckSubmission,
  ids: { partnerId: string; ownerId: string; coverImage: string; menuPdfUrl: string },
): FoodPartnerFromSubmission {
  const foodType = String(s.foodType || '').trim();
  // A descrição precisa de pelo menos 5 caracteres (regras do Firestore)
  const description = foodType.length >= 5 ? foodType : `${foodType || FOOD_PARTNER_CATEGORY_LABELS[s.category]} — food truck`;
  return {
    partnerId: ids.partnerId,
    tenantId: s.tenantId,
    name: s.name.trim(),
    category: s.category,
    description,
    coverImage: ids.coverImage,
    servingToday: false,
    scheduleSummary: 'Agenda comunitária',
    hours: 'Consultar horários',
    whatsapp: s.whatsapp || '',
    instagram: '',
    hasVegetarian: false,
    hasVegan: false,
    glutenInfo: '',
    lactoseInfo: '',
    allergenDisclaimer: FOOD_PARTNER_DEFAULT_DISCLAIMER,
    menuPdfUrl: ids.menuPdfUrl,
    eventIds: [],
    ownerId: ids.ownerId,
    status: 'active',
  };
}

export interface FoodTruckSubmission extends Omit<FoodTruckSubmissionInput, 'website'> {
  submissionId: string;
  /** Sempre 'food_truck' nos cadastros pelo link público. */
  category: FoodPartnerCategory;
  tenantId: string;
  status: 'pending' | 'approved' | 'rejected';
  logoUrl: string;
  menuUrl: string;
  createdAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  partnerId?: string;
}

/** Mantém só os dígitos do WhatsApp (vazio quando não informado). */
export function normalizeWhatsapp(value?: string): string {
  return String(value || '').replace(/\D/g, '');
}

export function validateFoodTruckSubmissionInput(
  input: FoodTruckSubmissionInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const name = String(input.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    errors.push('O nome do negócio deve ter entre 2 e 80 caracteres.');
  }
  const foodType = typeof input.foodType === 'string' ? input.foodType.trim() : '';
  if (foodType.length < 2 || foodType.length > 60) {
    errors.push('Informe o tipo de comida (2 a 60 caracteres).');
  }
  const phone = normalizeWhatsapp(input.whatsapp);
  if (String(input.whatsapp || '').trim() && (phone.length < 10 || phone.length > 13)) {
    errors.push('WhatsApp inválido. Informe DDD e número.');
  }
  if (!SIGNUP_IMAGE_FILE_REGEX.test(String(input.logoFile || ''))) {
    errors.push('Envie o logo novamente.');
  }
  if (!SIGNUP_FILE_REGEX.test(String(input.menuFile || ''))) {
    errors.push('Envie o cardápio novamente.');
  }
  return { valid: errors.length === 0, errors };
}

