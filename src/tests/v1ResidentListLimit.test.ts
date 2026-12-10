/**
 * CHÁCARA CONECTA — lista de moradores do painel travada em 50.
 *
 * O painel buscava só 50 vínculos (memberships) e 50 perfis privados.
 * Com 54 moradores, 4 ficavam de fora da lista e da contagem — nada era apagado nem sobrescrito.
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('lista de moradores do painel', () => {
  const src = read('src/services/residentService.ts');
  const start = src.indexOf('export async function listTenantResidentsForAdmin');
  const end = src.indexOf('export async function', start + 10);
  const fn = src.slice(start, end);

  it('não limita a busca de moradores a 50', () => {
    expect(start).toBeGreaterThan(-1);
    expect(fn).not.toMatch(/limit\(\s*50\s*\)/);
  });

  it('cadastro usa o UID como chave do documento (um morador não sobrescreve outro)', () => {
    expect(src).toContain("doc(db, 'tenants', input.tenantId, 'memberships', input.userId)");
    expect(src).toContain("doc(db, 'tenants', input.tenantId, 'residentsPrivate', input.userId)");
  });
});
