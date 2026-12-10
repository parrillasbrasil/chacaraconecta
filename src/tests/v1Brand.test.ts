/**
 * v1.6.0 — Identidade visual oficial do Chácara Conecta (logo + paleta + tipografia)
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

function appSourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name !== 'tests') walk(rel);
      } else if (/\.(ts|tsx|css)$/.test(e.name)) out.push(rel);
    }
  };
  walk('src');
  return [...out, 'index.html', 'vite.config.ts'];
}

describe('Identidade visual', () => {
  it('arquivos do logo e ícones do app existem', () => {
    for (const f of [
      'public/brand/logo-chacara-conecta.webp',
      'public/brand/logo-simbolo.webp',
      'public/brand/logo-simbolo.png',
      'public/pwa-192x192.png',
      'public/pwa-512x512.png',
      'public/pwa-maskable-512x512.png',
      'public/apple-touch-icon.png',
      'public/favicon.ico',
      'public/favicon-48.png',
    ]) {
      expect(fs.existsSync(path.join(root, f)), f).toBe(true);
    }
  });

  it('logo aparece no login, carregamento, cabeçalhos e rodapé', () => {
    expect(read('src/components/auth/AccessGate.tsx')).toContain('<BrandLogo');
    const ds = read('src/components/ui/DesignSystem.tsx');
    expect(ds).toContain('export const BrandLogo');
    expect(ds).toContain('export const BrandSymbol');
    expect(ds).toContain('<BrandSymbol size={dark ? 22 : 20} onDark={dark} />'); // rodapé
    for (const f of [
      'src/environments/ResidentApp.tsx',
      'src/environments/AdminDashboard.tsx',
      'src/environments/SuperAdminModtrax.tsx',
      'src/environments/CheckinLandingPage.tsx',
      'src/environments/GymEquipmentQrPage.tsx',
      'src/environments/PersonalTrainerLoginPage.tsx',
      'src/environments/PersonalTrainerPortalPage.tsx',
    ]) {
      expect(read(f), f).toContain('<BrandSymbol');
    }
  });

  it('paleta antiga (verde-escuro, dourado, creme) não aparece mais', () => {
    const old = /#(143D30|C8AD77|F5F2E9|39775B|0D2920|242424|FAF8F2|ECE7DA)\b/i;
    const offenders = appSourceFiles().filter((f) => old.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it('cores do logo definidas no tema e no PWA', () => {
    const css = read('src/index.css');
    expect(css).toContain('--color-forest: #0B3B5A;');
    expect(css).toContain('--color-gold: #8BC34A;');
    expect(css).toContain('--color-turquoise: #1B9AAA;');
    const vite = read('vite.config.ts');
    expect(vite).toContain("theme_color: '#0B3B5A'");
    expect(read('index.html')).toContain('content="#0B3B5A"');
  });

  it('tipografia Nunito (arredondada, como o nome no logo)', () => {
    expect(read('index.html')).toContain('family=Nunito');
    expect(read('index.html')).not.toContain('Fraunces');
    expect(read('src/index.css')).toContain("--font-display: 'Nunito'");
  });

  it('tela de login não exibe o e-mail da conta Master', () => {
    expect(read('src/components/auth/AccessGate.tsx')).not.toContain('parrillasbrasil@gmail.com');
  });
});
