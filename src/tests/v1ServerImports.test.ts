/**
 * O container de produção copia só server/, shared/, server.ts e dist/ (ver Dockerfile).
 * Código do servidor não pode importar valores de src/ — só `import type` (apagado em runtime).
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');

function listTs(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return listTs(full);
    return e.name.endsWith('.ts') ? [full] : [];
  });
}

describe('v1 — Servidor roda sem a pasta src/ (Docker)', () => {
  it('server/, shared/ e server.ts não importam valores de src/', () => {
    const files = [...listTs(path.join(root, 'server')), ...listTs(path.join(root, 'shared')), path.join(root, 'server.ts')];
    const offenders: string[] = [];
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf-8');
      const re = /import\s+(type\s+)?[^;]*?from\s+['"]([^'"]+)['"]/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const [, isType, spec] = m;
        if (isType || !spec.startsWith('.')) continue;
        const resolved = path.resolve(path.dirname(f), spec);
        if (resolved.startsWith(path.join(root, 'src') + path.sep)) {
          offenders.push(`${path.relative(root, f)} → ${spec}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
