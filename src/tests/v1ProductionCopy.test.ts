/**
 * v1.5.0 — Sistema pronto para produção: nenhum texto exibido ao usuário pode
 * conter siglas de ciclo de desenvolvimento (C00…C25), marcas de teste/homologação
 * ou jargão técnico interno (Cloud Firestore, RBAC, Zero-Trust, Zero PII, "Seção N").
 *
 * Varre apenas TEXTOS EXIBIDOS (JSX e strings com espaço), ignorando comentários,
 * nomes de coleção e identificadores internos.
 */
import fs from 'fs';
import path from 'path';
import { parse } from '@babel/parser';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');

/** Arquivos fora do escopo: dados de exemplo (desativados em produção) e mensagens de configuração do operador. */
const EXCLUDED = new Set([
  'src/data/demoData.ts',
  'src/services/firebaseConfig.ts',
]);

const FORBIDDEN: { name: string; re: RegExp }[] = [
  { name: 'sigla de ciclo', re: /\bC\d{2}(\.\d+)?\b/ },
  { name: 'palavra "Ciclo"', re: /\bCiclos?\b/ },
  { name: 'teste/homologação', re: /\b(teste|testes|homologação|homologacao)\b/i },
  { name: 'Cloud Firestore', re: /Cloud Firestore/i },
  { name: 'RBAC', re: /\bRBAC\b/ },
  { name: 'Zero-Trust', re: /Zero[- ]Trust/i },
  { name: 'Zero PII', re: /Zero[- ]PII/i },
  { name: 'referência a seção de especificação', re: /\bSeção \d+|§\s?\d+/ },
  { name: 'Multi-Tenant', re: /Multi-Tenant/i },
];

/** Textos exibidos ao usuário (JSX e strings com espaço) de um arquivo .ts/.tsx. */
function visibleTexts(file: string): { line: number; text: string }[] {
  const src = fs.readFileSync(file, 'utf8');
  const ast = parse(src, { sourceType: 'module', plugins: ['typescript', 'jsx'] });
  const out: { line: number; text: string }[] = [];
  const visit = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    const n = node as { type?: string; value?: unknown; loc?: { start: { line: number } } };
    if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration') return;
    let text: string | null = null;
    if (n.type === 'JSXText' && typeof n.value === 'string') text = n.value;
    else if (n.type === 'StringLiteral' && typeof n.value === 'string') text = n.value;
    else if (n.type === 'TemplateElement') text = (n.value as { cooked?: string })?.cooked ?? null;
    if (text && /\s/.test(text.trim()) && n.loc) out.push({ line: n.loc.start.line, text: text.trim() });
    for (const [key, child] of Object.entries(n)) {
      if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments' || key === 'innerComments') continue;
      visit(child);
    }
  };
  visit(ast.program);
  return out;
}

function appFiles(): string[] {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name !== 'tests') walk(rel);
      } else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith('.d.ts') && !EXCLUDED.has(rel)) {
        files.push(rel);
      }
    }
  };
  walk('src');
  return files;
}

describe('Textos de produção', () => {
  it('nenhum texto exibido contém siglas de ciclo, marcas de teste ou jargão técnico', () => {
    const violations: string[] = [];
    for (const rel of appFiles()) {
      for (const { line, text } of visibleTexts(path.join(root, rel))) {
        // Catálogo técnico interno de coleções (não exibido em nenhuma tela)
        if (rel === 'src/domain/models.ts' && /^Tenant\b|^Global Multi-Tenant$|^Nenhum \(Zero PII\)$/.test(text)) continue;
        // Mensagens do modo de dados de exemplo (desativado em produção)
        if (/sessão demonstrativa|demonstrativ[oa] removid|programação demonstrativa|cardápio demonstrativo|evento demonstrativo|modo demonstrativo|Participação demonstrativa/i.test(text)) continue;
        for (const { name, re } of FORBIDDEN) {
          if (re.test(text)) violations.push(`${rel}:${line} [${name}] ${text.slice(0, 120)}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('painel administrativo não tem mais o seletor de estados de teste nem siglas no menu', () => {
    const src = fs.readFileSync(path.join(root, 'src/environments/AdminDashboard.tsx'), 'utf8');
    expect(src).not.toContain('Populado (');
    expect(src).not.toContain('setDataState');
    expect(src).not.toMatch(/cycle: '/);
  });

  it('aviso de "dados demonstrativos" e tabela de ciclos foram removidos', () => {
    const ds = fs.readFileSync(path.join(root, 'src/components/ui/DesignSystem.tsx'), 'utf8');
    expect(ds).not.toContain('DemoDataNotice');
    expect(ds).not.toContain('APP_CYCLE');
    const sa = fs.readFileSync(path.join(root, 'src/environments/SuperAdminModtrax.tsx'), 'utf8');
    expect(sa).not.toContain('ROADMAP_CYCLES');
    expect(sa).not.toContain('FIRESTORE_ENTITIES_CATALOG');
  });

  it('tela de erro geral mostra mensagem amigável, nunca a mensagem técnica', () => {
    const ds = fs.readFileSync(path.join(root, 'src/components/ui/DesignSystem.tsx'), 'utf8');
    expect(ds).toContain('errorMessage: toFriendlyErrorMessage(error)');
    expect(ds).not.toContain('<pre');
  });
});
