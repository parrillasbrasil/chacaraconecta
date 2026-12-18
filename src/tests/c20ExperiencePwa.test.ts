/**
 * CHÁCARA CONECTA — TESTES AUTOMATIZADOS DO CICLO C20
 * EVOLUÇÃO DE EXPERIÊNCIA, PERFORMANCE E DISTRIBUIÇÃO MOBILE / PWA
 * Desenvolvido por MODTRAX | Versão 0.6.0
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { APP_CYCLE, APP_DEVELOPER, APP_VERSION } from '../domain/models';

const rootDir = process.cwd();

describe('Ciclo C20 — Experiência, Performance e Distribuição Mobile/PWA (v0.6.0)', () => {
  it('C20.1 Deve preservar progressão C20+ e assinatura MODTRAX', () => {
    expect(['0.6.0', '1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(['C20', 'C21', 'C22', 'C23', 'C24', 'C25']).toContain(APP_CYCLE);
    expect(APP_DEVELOPER).toBe('MODTRAX');
  });

  it('C20.2 Deve aplicar code splitting por rota (React.lazy + Suspense) e montar PWAUpdatePrompt no App shell', () => {
    const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('lazy(');
    expect(appSrc).toContain('<Suspense fallback={<AppShellSkeleton />}>');
    expect(appSrc).toContain('<PWAUpdatePrompt />');
    expect(appSrc).toContain('<OfflineBanner />');
    expect(appSrc).toContain("import('./environments/ResidentApp')");
    expect(appSrc).toContain("import('./environments/AdminDashboard')");
    expect(appSrc).not.toContain("import('./environments/PartnerPortal')");
    expect(appSrc).toContain("import('./environments/SuperAdminModtrax')");
    expect(appSrc).toContain("import('./environments/CheckinLandingPage')");
  });

  it('C20.3 Deve manter Web App Manifest completo, App Shortcuts, cache de imagens Workbox e chunking de fornecedores no Vite', () => {
    const viteCfg = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain("short_name: 'Chácara Conecta'");
    expect(viteCfg).toContain("display: 'standalone'");
    expect(viteCfg).toContain("start_url: '/'");
    expect(viteCfg).toContain("scope: '/'");
    expect(viteCfg).toContain("purpose: 'maskable'");
    expect(viteCfg).toContain('shortcuts:');
    expect(viteCfg).toContain('/?tab=pass');
    expect(viteCfg).toContain('/?tab=guide');
    expect(viteCfg).toContain('/?tab=memories');
    expect(viteCfg).toContain('/?tab=sponsors');
    expect(viteCfg).toContain('chacara-local-media-cache');
    expect(viteCfg).toContain('chacara-remote-images-cache');
    expect(viteCfg).toContain('manualChunks');
    expect(viteCfg).toContain('vendor-firebase');
    expect(viteCfg).toContain('vendor-react');
  });

  it('C20.4 Deve possuir todos os ícones PWA obrigatórios em /public, meta tags iOS Safari em index.html e Capacitor Android configurado', () => {
    const requiredPublicFiles = [
      'pwa-192x192.png',
      'pwa-512x512.png',
      'pwa-maskable-512x512.png',
      'apple-touch-icon.png',
      'icon.svg',
      'sw-push.js',
    ];
    for (const file of requiredPublicFiles) {
      expect(fs.existsSync(path.join(rootDir, 'public', file))).toBe(true);
    }

    const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf-8');
    expect(indexHtml).toContain('viewport-fit=cover');
    expect(indexHtml).toContain('apple-touch-icon.png');
    expect(indexHtml).toContain('apple-mobile-web-app-capable');
    expect(indexHtml).toContain('theme-color');

    const capConfig = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'capacitor.config.json'), 'utf-8'),
    ) as { appId: string; webDir: string; server?: { androidScheme?: string } };
    expect(capConfig.appId).toBe('br.com.modtrax.chacaraconecta');
    expect(capConfig.webDir).toBe('dist');
    expect(capConfig.server?.androidScheme).toBe('https');
  });

  it('C20.5 Deve aplicar lazy-loading de imagens (ResilientImage), ergonomia mobile (index.css) e Cache-Control de produção (server.ts)', () => {
    const dsSrc = fs.readFileSync(path.join(rootDir, 'src/components/ui/DesignSystem.tsx'), 'utf-8');
    expect(dsSrc).toContain("loading={priority ? 'eager' : 'lazy'}");
    expect(dsSrc).toContain('decoding="async"');
    expect(dsSrc).toContain('export const PWAUpdatePrompt');
    expect(dsSrc).toContain('export const MobileDistributionCard');

    const cssSrc = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf-8');
    expect(cssSrc).toContain('touch-action: manipulation');
    expect(cssSrc).toContain('overscroll-behavior-y: contain');
    expect(cssSrc).toContain('prefers-reduced-motion: reduce');

    const serverSrc = fs.readFileSync(path.join(rootDir, 'server.ts'), 'utf-8');
    expect(serverSrc).toMatch(/const SERVER_VERSION = '(0\.6\.0|1\.0\.0|1\.1\.0|1\.2\.0|1\.3\.0|1\.4\.0|1\.4\.1|1\.4\.2|1\.4\.3|1\.4\.4|1\.4\.5|1\.5\.0|1\.5\.1|1\.6\.0|1\.7\.0|1\.7\.1|1\.8\.0|1\.9\.0|1\.10\.0|1\.10\.1|1\.11\.0|1\.12\.0|1\.13\.0|1\.14\.0|1\.14\.1|1\.14\.2|1\.15\.0|1\.15\.1|1\.16\.0|1\.17\.0|1\.18\.0|1\.19\.0|1\.20\.0|1\.21\.0|1\.21\.1|1\.22\.0)'/);
    expect(serverSrc).toMatch(/const SERVER_CYCLE = '(C20|C21|C22|C23|C24|C25)'/);
    expect(serverSrc).toContain('public, max-age=31536000, immutable');
    expect(serverSrc).toContain('no-cache, no-store, must-revalidate');
    expect(serverSrc).toContain('pwaReady');

    const residentSrc = fs.readFileSync(
      path.join(rootDir, 'src/environments/ResidentApp.tsx'),
      'utf-8',
    );
    expect(residentSrc).toContain('<MobileDistributionCard />');
    expect(residentSrc).toContain("aria-current={isActive ? 'page' : undefined}");
  });
});
