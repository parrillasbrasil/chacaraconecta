/**
 * v1.7.0 — Instalação no Android, tela inicial (eventos à esquerda, faixa de logos de
 * patrocinadores no topo) e logo dos food trucks (sem fotos pré-selecionadas).
 */
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FOOD_LOGO_KIND, registerFoodLogoRoutes } from '../../server/imageUploads';
import { IMAGE_PROFILES } from '../services/imageUpload';
import { nameInitials, resolveFoodTruckLogo } from '../domain/models';

const root = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('Instalação do app', () => {
  it('instruções do Android não falam de APK, Capacitor nem do identificador do pacote', () => {
    const ds = read('src/components/ui/DesignSystem.tsx');
    expect(ds).not.toContain('br.com.modtrax.chacaraconecta');
    expect(ds).not.toMatch(/Capacitor\/Web|Empacotamento Capacitor|geração de APK/);
    expect(ds).toContain('No Android (pelo Chrome)');
    expect(ds).toContain('Instalar app');
    expect(ds).toContain('Adicionar à tela inicial');
  });
});

describe('Tela inicial', () => {
  const app = read('src/environments/ResidentApp.tsx');

  it('patrocinadores no topo de todas as páginas (antes das abas), com título "Patrocinadores"', () => {
    const strip = app.indexOf('PATROCINADORES NO TOPO DE TODAS AS PÁGINAS');
    const hero = app.indexOf('EVENTO EM DESTAQUE (Hero Card Impactante)');
    const main = app.indexOf('<main ');
    expect(strip).toBeGreaterThan(main);
    expect(strip).toBeLessThan(hero);
    // Fica fora da aba Início: aparece em qualquer aba (e antes do bloqueio de cadastro)
    expect(strip).toBeLessThan(app.indexOf("activeTab === 'home' && ("));
    expect(strip).toBeLessThan(app.indexOf('BLOQUEIO DE SEGURANÇA PARA CADASTROS'));
    const block = app.slice(strip, hero);
    expect(block).toContain('id="home-sponsors-title"');
    expect(block).toMatch(/>\s*Patrocinadores\s*</);
  });

  it('Master fixo à esquerda e os demais em carrossel contínuo', () => {
    const block = app.slice(app.indexOf('PATROCINADORES NO TOPO DE TODAS AS PÁGINAS'), app.indexOf('EVENTO EM DESTAQUE'));
    expect(block).toContain('const [fixedMaster, ...otherMasters] = masterSponsors;');
    expect(block).toContain('const carouselSponsors = [...otherMasters, ...officialSponsors];');
    expect(block).toContain("renderLogo(fixedMaster, 'master')");
    expect(block).toContain('Patrocinador Master');
    // Master vem antes do carrossel no layout
    expect(block.indexOf("renderLogo(fixedMaster, 'master')")).toBeLessThan(block.indexOf('sponsor-marquee-track'));
    // Loop contínuo: lista duplicada, cópia escondida de leitores de tela e fora do Tab
    expect(block).toContain('sponsor-marquee-clone');
    expect(block).toContain("renderLogo(sp, 'regular', true)");
    // Poucos patrocinadores: sem animação
    expect(block).toContain('const animate = carouselSponsors.length >= 4;');
  });

  it('carrossel pausa ao passar o mouse/tocar e respeita "reduzir movimento"', () => {
    const css = read('src/index.css');
    expect(css).toContain('@keyframes sponsor-marquee');
    expect(css).toContain('translateX(-50%)');
    expect(css).toMatch(/\.sponsor-marquee:hover \.sponsor-marquee-track,[\s\S]*animation-play-state: paused;/);
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.sponsor-marquee-track \{\s*animation: none !important;/);
    expect(reduced).toContain('.sponsor-marquee-clone {');
  });

  it('próximos eventos à esquerda (coluna larga) e food trucks à direita', () => {
    const events = app.indexOf('Próximos Eventos — coluna esquerda, em destaque (7 colunas)');
    const trucks = app.indexOf('Próximos Food Trucks — coluna direita (5 colunas)');
    expect(events).toBeGreaterThan(0);
    expect(trucks).toBeGreaterThan(events);
  });
});

describe('Food trucks — logo e local padrão', () => {
  it('fotos pré-selecionadas foram removidas do cadastro', () => {
    const admin = read('src/components/admin/AdminGastronomyManager.tsx');
    expect(admin).not.toContain('COVER_PRESETS');
    expect(admin).not.toContain('VISUAL_ASSETS');
    expect(admin).toContain("uploadManagedImage('foodTruckLogo'");
    expect(admin).toContain('Logo do Food Truck / Estabelecimento');
    expect(read('src/services/gastronomyService.ts')).not.toContain('DEFAULT_FOOD_COVER');
  });

  it('fotos antigas do banco local são tratadas como "sem logo"; logos enviados são mantidos', () => {
    expect(resolveFoodTruckLogo('/src/assets/images/food_parrilla_truck_1796588530131.jpg')).toBe('');
    expect(resolveFoodTruckLogo('')).toBe('');
    expect(resolveFoodTruckLogo(undefined)).toBe('');
    expect(resolveFoodTruckLogo('/uploads/food/chacara-das-nascentes/food-0123456789abcdef0123.png')).toBe(
      '/uploads/food/chacara-das-nascentes/food-0123456789abcdef0123.png',
    );
    expect(nameInitials('johnny burguer')).toBe('JB');
    expect(nameInitials('Artezana Cervejas Especiais')).toBe('AC');
  });

  it('logo sai em PNG (transparência) e quem grava estabelecimentos pode enviar', () => {
    expect(IMAGE_PROFILES.foodTruckLogo.output).toBe('image/png');
    expect(IMAGE_PROFILES.foodTruckLogo.route).toBe('food-logo');
    expect([...FOOD_LOGO_KIND.roles].sort()).toEqual(
      ['community_admin', 'event_committee_manager', 'event_organizer', 'food_partner', 'super_admin_modtrax'].sort(),
    );
    expect(read('server.ts')).toContain('registerFoodLogoRoutes(app, {');
  });

  it('local padrão dos food trucks é a Entrada do Chácara', () => {
    const cal = read('src/components/community/FoodTruckCalendarView.tsx');
    expect(cal).toContain("location: 'Entrada do Chácara',");
    expect(cal).not.toContain("'Praça do Coreto'");
    expect(read('src/components/admin/AdminGastronomyManager.tsx')).toContain('Entrada do Chácara');
  });
});

describe('Servidor — POST /api/v1/uploads/food-logo', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-food-logos-'));
  let baseUrl = '';
  let server: ReturnType<express.Express['listen']>;
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 5)]);

  beforeAll(async () => {
    process.env.UPLOADS_DIR = tmpDir;
    const app = express();
    registerFoodLogoRoutes(app, {
      projectId: 'test-project',
      databaseId: '(default)',
      verifyIdToken: async (t: string) => {
        if (t === 'master') return { uid: 'm', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
        throw new Error('Token inválido');
      },
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => {
    server?.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const upload = (body: Buffer, token?: string) =>
    fetch(`${baseUrl}/api/v1/uploads/food-logo?tenantId=chacara-das-nascentes`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: new Uint8Array(body),
    });

  it('recusa sem login e arquivo falso; salva e serve o logo', async () => {
    expect((await upload(PNG)).status).toBe(401);
    expect((await upload(Buffer.from('<html>não é imagem</html>'), 'master')).status).toBe(415);
    const resp = await upload(PNG, 'master');
    expect(resp.status).toBe(201);
    const { url } = (await resp.json()) as { url: string };
    expect(url).toMatch(/^\/uploads\/food\/chacara-das-nascentes\/food-[a-f0-9]{20}\.png$/);
    expect(resolveFoodTruckLogo(url)).toBe(url);
    const get = await fetch(`${baseUrl}${url}`);
    expect(get.status).toBe(200);
    expect(get.headers.get('content-type')).toContain('image/png');
  });
});

describe('Instalação do app na tela de entrada', () => {
  it('tela de login mostra como instalar o app (e some quando já instalado)', () => {
    const gate = read('src/components/auth/AccessGate.tsx');
    const ds = read('src/components/ui/DesignSystem.tsx');
    const visitante = gate.slice(gate.indexOf('VISITANTE SEM LOGIN'), gate.indexOf('AUTENTICADO MAS E-MAIL'));
    expect(visitante).toContain('<PWAInstallCallout />');
    const callout = ds.slice(ds.indexOf('export const PWAInstallCallout'), ds.indexOf('2B. AVISO DE ATUALIZAÇÃO'));
    expect(callout).toContain('Instale o app no celular');
    expect(callout).toContain('if (isInstalled || isCapacitorNative) return null;');
    expect(callout).toContain('<PWAInstallButton compact />');
  });
});
