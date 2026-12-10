/**
 * v1.8.0 — Importação da ficha técnica de equipamentos da academia
 *          + nome "Chácara Conecta" e ícone novo no app instalado.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  buildGymImportPlan,
  EXTRA_GYM_MUSCLE_GROUPS,
  missingMuscleGroups,
  parseGymEquipmentSheet,
  parseMuscleGroups,
} from '../domain/gymEquipmentImport';
import { isValidResourceId, validateGymEquipmentInput } from '../domain/models';

const root = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const SHEET = read('src/tests/fixtures/ficha-academia.txt');

describe('Importação da ficha técnica (texto real da academia)', () => {
  const items = parseGymEquipmentSheet(SHEET);
  const plan = buildGymImportPlan(items, []);

  it('encontra os 20 equipamentos e ignora os títulos de seção', () => {
    expect(items).toHaveLength(20);
    expect(items.map((i) => i.name)).not.toContain('Equipamentos de musculação');
    expect(items[0].name).toBe('Gráviton');
    expect(items[1].name).toBe('Voador (Peck Deck)');
    expect(items[19].name).toBe('Barras de Musculação');
    expect(items.map((i) => i.order)).toEqual(Array.from({ length: 20 }, (_, k) => k + 1));
  });

  it('categorias e quantidades', () => {
    const byName = Object.fromEntries(items.map((i) => [i.name, i]));
    expect(byName['Leg Press'].categoryId).toBe('cat-musculacao');
    expect(byName['Esteira Ergométrica'].categoryId).toBe('cat-cardio');
    expect(byName['Esteira Ergométrica'].quantity).toBe(3);
    expect(byName['Elíptico'].quantity).toBe(2);
    expect(byName['Caneleiras'].categoryId).toBe('cat-acessorios');
    expect(byName['Halteres'].categoryId).toBe('cat-pesos-livres');
    // "Diversos pesos": registrado como 1, informação preservada na descrição + aviso
    expect(byName['Caneleiras'].quantity).toBe(1);
    expect(byName['Caneleiras'].description).toMatch(/Quantidade: diversos pesos\.$/);
    expect(byName['Caneleiras'].warnings.join(' ')).toContain('Diversos pesos');
  });

  it('todos os grupos musculares do texto são reconhecidos', () => {
    for (const i of items) {
      expect(i.errors, i.name).toEqual([]);
      expect(i.warnings.filter((w) => w.startsWith('Grupos não reconhecidos')), i.name).toEqual([]);
    }
    const byName = Object.fromEntries(items.map((i) => [i.name, i]));
    expect(byName['Voador (Peck Deck)'].muscleGroupNames).toEqual(['Peitoral', 'Ombros', 'Costas']);
    expect(byName['Cadeira Abdutora e Adutora'].muscleGroupNames).toEqual(['Adutores', 'Abdutores', 'Glúteos']);
    expect(byName['Prancha Abdominal'].muscleGroupNames).toEqual(['Abdômen', 'Oblíquos', 'Flexores do quadril']);
    expect(byName['Gaiola de Agachamento (Power Rack)'].muscleGroupNames).toContain('Lombar');
  });

  it('fonte sem restos de link; observação interna vira aviso (não vai para a ficha)', () => {
    const byName = Object.fromEntries(items.map((i) => [i.name, i]));
    expect(byName['Bicicleta Ergométrica Horizontal (Sentada)'].contentSource).toBe('Life Fitness – Recumbent Bike');
    expect(byName['Dumbbells'].contentSource).toBe('ACE Fitness – Dumbbell Exercises');
    const sport = byName['Banco Sport'];
    expect(sport.contentSource).toBe('ACE Fitness – Exercise Library; Technogym – bancos de musculação');
    expect(sport.warnings.join(' ')).toContain('Necessário confirmar o modelo instalado');
    expect(sport.description).not.toContain('Necessário confirmar');
  });

  it('cada item gera um cadastro que passa na mesma validação do cadastro manual', () => {
    for (const p of plan) {
      expect(isValidResourceId(p.equipmentId), p.equipmentId).toBe(true);
      const v = validateGymEquipmentInput({
        equipmentId: p.equipmentId,
        tenantId: 'chacara-das-nascentes',
        name: p.name,
        categoryId: p.categoryId,
        categoryName: p.categoryName,
        description: p.description,
        quantity: p.quantity,
        additionalPhotoUrls: [],
        muscleGroupIds: p.muscleGroupIds,
        muscleGroupNames: p.muscleGroupNames,
        videoSourceType: 'none',
        usageInstructions: p.usageInstructions,
        adjustmentInstructions: p.adjustmentInstructions,
        safetyGuidelines: p.safetyGuidelines,
        contentSource: p.contentSource,
        displayOrder: p.order,
        status: 'published',
      });
      expect(v.errors, p.name).toEqual([]);
    }
  });

  it('reimportar não duplica: equipamentos com o mesmo nome são ignorados', () => {
    const again = buildGymImportPlan(items, [
      { equipmentId: 'eq-qualquer', name: 'leg press' },
      { equipmentId: 'eq-graviton', name: 'Outro nome' },
    ]);
    expect(again.find((p) => p.name === 'Leg Press')?.duplicateOf).toBe('leg press');
    expect(again.find((p) => p.name === 'Gráviton')?.duplicateOf).toBe('Outro nome');
    expect(again.filter((p) => !p.duplicateOf)).toHaveLength(18);
  });

  it('cria os grupos musculares que faltarem no catálogo (academia vazia em produção)', () => {
    const missing = missingMuscleGroups(plan, []).map((g) => g.name);
    for (const extra of EXTRA_GYM_MUSCLE_GROUPS) expect(missing).toContain(extra.name);
    const withDefaults = missingMuscleGroups(
      plan,
      ['mg-peitoral', 'mg-costas', 'mg-ombros', 'mg-biceps', 'mg-triceps', 'mg-abdomen', 'mg-quadriceps', 'mg-posteriores', 'mg-gluteos', 'mg-panturrilhas'].map((id) => ({ muscleGroupId: id })),
    );
    expect(withDefaults.map((g) => g.muscleGroupId).sort()).toEqual(EXTRA_GYM_MUSCLE_GROUPS.map((g) => g.muscleGroupId).sort());
  });

  it('termos compostos e de apoio', () => {
    expect(parseMuscleGroups('Peito, costas, ombros, braços, abdômen, pernas e glúteos, conforme o exercício realizado.').names).toEqual([
      'Peitoral', 'Costas', 'Ombros', 'Bíceps', 'Tríceps', 'Abdômen', 'Quadríceps', 'Posteriores de coxa', 'Glúteos',
    ]);
    expect(parseMuscleGroups('Trapézio e peito').unknown).toEqual(['trapezio']);
  });

  it('texto sem equipamentos não gera itens', () => {
    expect(parseGymEquipmentSheet('Lista da academia\n1. Equipamentos de musculação\nSem fichas ainda.')).toEqual([]);
  });

  it('botão "Importar lista" no painel da academia', () => {
    const admin = read('src/components/admin/AdminGymManager.tsx');
    expect(admin).toContain('Importar lista');
    expect(admin).toContain('<GymEquipmentImportModal');
    expect(read('src/services/gymService.ts')).toContain('export async function importGymEquipmentBatchInFirestore');
  });
});

describe('App instalado: nome e ícone', () => {
  it('nome completo "Chácara Conecta" no Android e no iPhone', () => {
    const vite = read('vite.config.ts');
    expect(vite).toContain("short_name: 'Chácara Conecta'");
    expect(vite).toContain("name: 'Chácara Conecta'");
    const html = read('index.html');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Chácara Conecta" />');
    expect(html).not.toContain('content="Chácara" />');
  });

  it('endereços dos ícones versionados para o celular buscar o ícone novo', () => {
    const vite = read('vite.config.ts');
    expect(vite).toContain("src: '/pwa-192x192.png?v=2'");
    expect(vite).toContain("src: '/pwa-512x512.png?v=2'");
    expect(vite).toContain("src: '/pwa-maskable-512x512.png?v=2'");
    expect(read('index.html')).toContain('href="/apple-touch-icon.png?v=2"');
  });
});
