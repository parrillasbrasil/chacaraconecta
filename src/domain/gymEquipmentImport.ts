/**
 * CHÁCARA CONECTA — IMPORTAÇÃO DE EQUIPAMENTOS DA ACADEMIA A PARTIR DE FICHA TÉCNICA EM TEXTO
 * Desenvolvido por MODTRAX
 *
 * Formato aceito (um bloco por equipamento, colado do Word/Google Docs ou de um .txt):
 *
 *   01. Gráviton
 *   Categoria: Musculação
 *   Quantidade: 1 unidade
 *   Descrição: ...
 *   Grupos musculares: Costas, bíceps, tríceps, peito, ombros e abdômen.
 *   Instruções de utilização: ...
 *   Instruções de regulagem: ...
 *   Segurança: ...
 *   Fonte: ACE Fitness – Exercise Library.
 *
 * Títulos de seção sem "Categoria:" (ex.: "1. Equipamentos de musculação") são ignorados.
 * Módulo puro: não acessa o Firebase.
 */

import {
  DEFAULT_GYM_CATEGORIES,
  DEFAULT_GYM_MUSCLE_GROUPS,
  GymEquipment,
  GymMuscleGroup,
} from './models';

/** Grupos musculares que a ficha técnica usa e que não estão no catálogo padrão. */
export const EXTRA_GYM_MUSCLE_GROUPS: Array<{ muscleGroupId: string; name: string; displayOrder: number }> = [
  { muscleGroupId: 'mg-adutores', name: 'Adutores', displayOrder: 12 },
  { muscleGroupId: 'mg-abdutores', name: 'Abdutores', displayOrder: 13 },
  { muscleGroupId: 'mg-antebracos', name: 'Antebraços', displayOrder: 14 },
  { muscleGroupId: 'mg-lombar', name: 'Lombar', displayOrder: 15 },
  { muscleGroupId: 'mg-obliquos', name: 'Oblíquos', displayOrder: 16 },
  { muscleGroupId: 'mg-flexores-quadril', name: 'Flexores do quadril', displayOrder: 17 },
];

const ALL_KNOWN_GROUPS = [...DEFAULT_GYM_MUSCLE_GROUPS, ...EXTRA_GYM_MUSCLE_GROUPS];
const groupById = (id: string) => ALL_KNOWN_GROUPS.find((g) => g.muscleGroupId === id)!;

/** Remove acentos, caixa e espaços extras. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Termos do texto → grupos do catálogo (um termo pode valer por mais de um grupo). */
const MUSCLE_SYNONYMS: Record<string, string[]> = {
  peito: ['mg-peitoral'],
  peitoral: ['mg-peitoral'],
  peitorais: ['mg-peitoral'],
  costas: ['mg-costas'],
  dorsal: ['mg-costas'],
  dorsais: ['mg-costas'],
  ombro: ['mg-ombros'],
  ombros: ['mg-ombros'],
  deltoides: ['mg-ombros'],
  biceps: ['mg-biceps'],
  triceps: ['mg-triceps'],
  braco: ['mg-biceps', 'mg-triceps'],
  bracos: ['mg-biceps', 'mg-triceps'],
  abdomen: ['mg-abdomen'],
  abdominal: ['mg-abdomen'],
  abdominais: ['mg-abdomen'],
  quadriceps: ['mg-quadriceps'],
  'posteriores de coxa': ['mg-posteriores'],
  posteriores: ['mg-posteriores'],
  isquiotibiais: ['mg-posteriores'],
  gluteo: ['mg-gluteos'],
  gluteos: ['mg-gluteos'],
  panturrilha: ['mg-panturrilhas'],
  panturrilhas: ['mg-panturrilhas'],
  perna: ['mg-quadriceps', 'mg-posteriores'],
  pernas: ['mg-quadriceps', 'mg-posteriores'],
  'membros inferiores': ['mg-quadriceps', 'mg-posteriores', 'mg-gluteos'],
  'corpo inteiro': ['mg-corpo-inteiro'],
  adutor: ['mg-adutores'],
  adutores: ['mg-adutores'],
  abdutor: ['mg-abdutores'],
  abdutores: ['mg-abdutores'],
  antebraco: ['mg-antebracos'],
  antebracos: ['mg-antebracos'],
  lombar: ['mg-lombar'],
  obliquo: ['mg-obliquos'],
  obliquos: ['mg-obliquos'],
  'flexores do quadril': ['mg-flexores-quadril'],
};

/** Trechos explicativos que aparecem no meio da lista de grupos e não são grupos. */
const MUSCLE_FILLERS = [
  'dependendo do exercicio',
  'conforme o exercicio realizado',
  'conforme o exercicio',
  'na modalidade inversa',
];

const CATEGORY_BY_NAME: Record<string, string> = Object.fromEntries(
  DEFAULT_GYM_CATEGORIES.map((c) => [normalizeText(c.name), c.categoryId]),
);
const CATEGORY_SYNONYMS: Record<string, string> = {
  ...CATEGORY_BY_NAME,
  cardiovascular: 'cat-cardio',
  'peso livre': 'cat-pesos-livres',
  acessorio: 'cat-acessorios',
};

export interface ParsedGymEquipment {
  order: number;
  name: string;
  categoryId: string;
  categoryName: string;
  quantity: number;
  description: string;
  muscleGroupIds: string[];
  muscleGroupNames: string[];
  usageInstructions: string;
  adjustmentInstructions: string;
  safetyGuidelines: string;
  contentSource: string;
  /** Avisos para o gestor revisar (não impedem a importação). */
  warnings: string[];
  /** Erros que impedem a importação deste item. */
  errors: string[];
}

const LABELS: Array<{ key: keyof FieldBag; re: RegExp }> = [
  { key: 'categoria', re: /^categoria\s*:/i },
  { key: 'quantidade', re: /^quantidade\s*:/i },
  { key: 'descricao', re: /^descri[cç][aã]o\s*:/i },
  { key: 'grupos', re: /^grupos? musculares?\s*:/i },
  { key: 'utilizacao', re: /^instru[cç][oõ]es de utiliza[cç][aã]o\s*:/i },
  { key: 'regulagem', re: /^instru[cç][oõ]es de regulagem\s*:/i },
  { key: 'seguranca', re: /^seguran[cç]a\s*:/i },
  { key: 'fonte', re: /^fontes?\s*:/i },
];

interface FieldBag {
  categoria: string[];
  quantidade: string[];
  descricao: string[];
  grupos: string[];
  utilizacao: string[];
  regulagem: string[];
  seguranca: string[];
  fonte: string[];
}

const HEADING_RE = /^\s*(\d{1,3})\s*[.)\-–]\s+(\S.{0,150})$/;

const joinLines = (lines: string[]) => lines.join(' ').replace(/\s+/g, ' ').trim();

export function parseMuscleGroups(value: string): {
  ids: string[];
  names: string[];
  unknown: string[];
} {
  let text = normalizeText(value).replace(/[.;]+$/g, '');
  for (const filler of MUSCLE_FILLERS) text = text.split(filler).join(',');
  const tokens = text
    .split(/,|\be\b|\/|;/)
    .map((t) => t.replace(/[().]/g, '').trim())
    .filter(Boolean);
  const ids: string[] = [];
  const unknown: string[] = [];
  for (const token of tokens) {
    let matched: string[] | undefined = MUSCLE_SYNONYMS[token];
    if (!matched) {
      // Busca por expressão contida no termo (ex.: "musculatura das costas")
      const key = Object.keys(MUSCLE_SYNONYMS)
        .sort((a, b) => b.length - a.length)
        .find((k) => new RegExp(`\\b${k}\\b`).test(token));
      matched = key ? MUSCLE_SYNONYMS[key] : undefined;
    }
    if (matched) {
      for (const id of matched) if (!ids.includes(id)) ids.push(id);
    } else {
      unknown.push(token);
    }
  }
  const limited = ids.slice(0, 12);
  return { ids: limited, names: limited.map((id) => groupById(id).name), unknown };
}

function parseQuantity(value: string): { quantity: number; note?: string } {
  const m = value.match(/\d+/);
  if (m) {
    const n = Math.max(1, Math.min(500, parseInt(m[0], 10)));
    return { quantity: n };
  }
  return { quantity: 1, note: value.replace(/[.\s]+$/, '').trim() };
}

function categoryFrom(value: string): { id: string; name: string } | null {
  const key = normalizeText(value).replace(/[.\s]+$/, '');
  const id = CATEGORY_SYNONYMS[key];
  if (!id) return null;
  const cat = DEFAULT_GYM_CATEGORIES.find((c) => c.categoryId === id)!;
  return { id, name: cat.name };
}

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

/** Lê o texto colado e devolve um item por equipamento encontrado. */
export function parseGymEquipmentSheet(raw: string): ParsedGymEquipment[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/ /g, ' ').trim());

  // 1. Separa em blocos pelos títulos numerados
  const blocks: Array<{ order: number; name: string; body: string[] }> = [];
  for (const line of lines) {
    const h = line.match(HEADING_RE);
    if (h && !LABELS.some((l) => l.re.test(line))) {
      blocks.push({ order: parseInt(h[1], 10), name: h[2].trim(), body: [] });
    } else if (blocks.length && line) {
      blocks[blocks.length - 1].body.push(line);
    }
  }

  const items: ParsedGymEquipment[] = [];
  for (const block of blocks) {
    // 2. Só é equipamento o bloco que tem "Categoria:"
    if (!block.body.some((l) => /^categoria\s*:/i.test(l))) continue;

    const bag: FieldBag = {
      categoria: [], quantidade: [], descricao: [], grupos: [],
      utilizacao: [], regulagem: [], seguranca: [], fonte: [],
    };
    const notes: string[] = [];
    let current: keyof FieldBag | null = null;
    for (const line of block.body) {
      const label = LABELS.find((l) => l.re.test(line));
      if (label) {
        current = label.key;
        const rest = line.replace(label.re, '').trim();
        if (rest) bag[current].push(rest);
        continue;
      }
      if (current === 'fonte') {
        // Depois da fonte vêm só observações ou restos de links copiados
        if (/\s/.test(line) && /[.!?]$/.test(line)) notes.push(line);
        continue;
      }
      if (current) bag[current].push(line);
    }

    const warnings: string[] = [];
    const errors: string[] = [];
    const name = clip(block.name.replace(/\s+/g, ' '), 120);

    const cat = categoryFrom(joinLines(bag.categoria));
    if (!cat) {
      warnings.push(
        `Categoria "${joinLines(bag.categoria) || '—'}" não reconhecida; será importado como Musculação.`,
      );
    }
    const category = cat || { id: 'cat-musculacao', name: 'Musculação' };

    const qty = parseQuantity(joinLines(bag.quantidade));
    let description = joinLines(bag.descricao);
    if (qty.note) {
      warnings.push(`Quantidade "${qty.note}" não é um número: registrada como 1 e anotada na descrição.`);
      description = `${description} Quantidade: ${qty.note.charAt(0).toLowerCase()}${qty.note.slice(1)}.`.trim();
    }
    if (description.length < 5) errors.push('Descrição ausente ou muito curta.');
    description = clip(description, 1000);

    const muscles = parseMuscleGroups(joinLines(bag.grupos));
    if (muscles.ids.length === 0) errors.push('Nenhum grupo muscular reconhecido.');
    if (muscles.unknown.length) {
      warnings.push(`Grupos não reconhecidos (ignorados): ${muscles.unknown.join(', ')}.`);
    }
    for (const note of notes) warnings.push(`Observação não importada: "${clip(note, 140)}"`);

    items.push({
      order: Math.max(0, Math.min(999, block.order)),
      name,
      categoryId: category.id,
      categoryName: category.name,
      quantity: qty.quantity,
      description,
      muscleGroupIds: muscles.ids,
      muscleGroupNames: muscles.names,
      usageInstructions: clip(joinLines(bag.utilizacao), 2000),
      adjustmentInstructions: clip(joinLines(bag.regulagem), 1500),
      safetyGuidelines: clip(joinLines(bag.seguranca), 1500),
      contentSource: clip(joinLines(bag.fonte).replace(/\s*\.$/, ''), 240),
      warnings,
      errors,
    });
  }
  return items;
}

/** Identificador estável a partir do nome (reimportar não duplica). */
export function equipmentIdFromName(name: string): string {
  const slug = normalizeText(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `eq-${slug || 'equipamento'}`;
}

export interface GymImportPlanItem extends ParsedGymEquipment {
  equipmentId: string;
  duplicateOf?: string;
}

/** Marca como duplicado o que já existe (mesmo nome ou mesmo identificador). */
export function buildGymImportPlan(
  items: ParsedGymEquipment[],
  existing: Pick<GymEquipment, 'equipmentId' | 'name'>[],
): GymImportPlanItem[] {
  const byName = new Map(existing.map((e) => [normalizeText(e.name), e.name]));
  const byId = new Map(existing.map((e) => [e.equipmentId, e.name]));
  const seen = new Set<string>();
  return items.map((item) => {
    const equipmentId = equipmentIdFromName(item.name);
    const dupName = byName.get(normalizeText(item.name)) || byId.get(equipmentId);
    const repeatedInText = seen.has(equipmentId);
    seen.add(equipmentId);
    return {
      ...item,
      equipmentId,
      duplicateOf: dupName || (repeatedInText ? item.name : undefined),
    };
  });
}

/** Grupos musculares que precisam ser criados no catálogo antes da importação. */
export function missingMuscleGroups(
  plan: GymImportPlanItem[],
  existingGroups: Pick<GymMuscleGroup, 'muscleGroupId'>[],
): Array<{ muscleGroupId: string; name: string; displayOrder: number }> {
  const have = new Set(existingGroups.map((g) => g.muscleGroupId));
  const needed = new Set(plan.flatMap((p) => p.muscleGroupIds));
  return ALL_KNOWN_GROUPS.filter((g) => needed.has(g.muscleGroupId) && !have.has(g.muscleGroupId));
}
