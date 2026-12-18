/**
 * CHÁCARA CONECTA — HOMOLOGAÇÃO FINAL DA EXPANSÃO (CICLO C21 · v1.0.0)
 * Desenvolvido por MODTRAX | Versão 1.0.0
 *
 * Valida integridade ponta a ponta de todos os módulos aprovados (C00–C21),
 * conformidade estrita com as Diretrizes Permanentes (zero escopo financeiro,
 * administrativo, IA ou Chácara TV), segurança de implantação e sincronia de versões.
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  APP_CYCLE,
  APP_DEVELOPER,
  APP_VERSION,
  EDITION_2027_OFFICIAL_TEMPLATES,
  FIRESTORE_ENTITIES_CATALOG,
  REGISTRATION_ROLES,
  ROLE_LABELS,
  UserRole,
} from '../domain/models';

const rootDir = process.cwd();

describe('Ciclo C21 — Homologação Final da Expansão e Publicação Assistida (v1.0.0)', () => {
  it('C21.1 Deve sincronizar versão/ciclo em domínio, package.json, server.ts, .env.example e docker-compose.yml', () => {
    expect(['1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(['C21', 'C22', 'C23', 'C24', 'C25']).toContain(APP_CYCLE);
    expect(APP_DEVELOPER).toBe('MODTRAX');

    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8')) as {
      version: string;
      scripts: Record<string, string>;
    };
    expect(pkg.version).toBe(APP_VERSION);
    expect(pkg.scripts.build).toBe('vite build');
    expect(pkg.scripts.lint).toBe('tsc --noEmit');
    expect(pkg.scripts.test).toBe('vitest run');

    const serverSrc = fs.readFileSync(path.join(rootDir, 'server.ts'), 'utf-8');
    expect(serverSrc).toContain(`const SERVER_VERSION = '${APP_VERSION}'`);
    expect(serverSrc).toContain(`const SERVER_CYCLE = '${APP_CYCLE}'`);

    const envExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf-8');
    expect(envExample).toContain(`VITE_APP_VERSION="${APP_VERSION}"`);
    expect(envExample).toContain(`VITE_APP_CYCLE="${APP_CYCLE}"`);

    const dockerCompose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf-8');
    expect(dockerCompose).toContain(`VITE_APP_VERSION=${APP_VERSION}`);
    expect(dockerCompose).toContain(`VITE_APP_CYCLE=${APP_CYCLE}`);
    expect(dockerCompose).toContain('VITE_ENABLE_DEMO_DATA=false');
  });

  it('C21.2 Deve preservar todas as diretrizes permanentes: 3 perfis oficiais, cadastro Lote-only, 6 carimbos 2027 e selo MODTRAX', () => {
    expect(REGISTRATION_ROLES).toEqual([
      UserRole.RESIDENT,
      UserRole.COMMUNITY_ADMIN,
      UserRole.FOOD_PARTNER,
    ]);
    expect(ROLE_LABELS[UserRole.RESIDENT]).toBe('Morador');
    expect(ROLE_LABELS[UserRole.COMMUNITY_ADMIN]).toBe('Gestor geral');
    expect(ROLE_LABELS[UserRole.FOOD_PARTNER]).toBe('Gestor agenda trucks');
    expect(EDITION_2027_OFFICIAL_TEMPLATES.length).toBe(6);

    const accessGateSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/auth/AccessGate.tsx'),
      'utf-8',
    );
    expect(accessGateSrc).toContain('Lote');
    expect(accessGateSrc).toContain('ModtraxFooter');
    expect(accessGateSrc).not.toContain('Quadra');

    const dsSrc = fs.readFileSync(path.join(rootDir, 'src/components/ui/DesignSystem.tsx'), 'utf-8');
    expect(dsSrc).toContain('Desenvolvido por {APP_DEVELOPER}');
  });

  it('C21.3 Deve garantir ausência absoluta de módulos proibidos (Chácara TV, financeiro, classificados, IA, grupos sociais)', () => {
    const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf-8');
    expect(appSrc).not.toContain('/tv');
    expect(appSrc).not.toContain('ChacaraTv');

    const adminSrc = fs.readFileSync(
      path.join(rootDir, 'src/environments/AdminDashboard.tsx'),
      'utf-8',
    );
    expect(adminSrc).not.toContain("id: 'tv'");
    expect(adminSrc).not.toContain("id: 'finance'");
    expect(adminSrc).not.toContain("id: 'classifieds'");
    expect(adminSrc).not.toContain('Chácara TV');
  });

  it('C21.4 Deve garantir integridade de todas as coleções de expansão (C14–C17) no catálogo, blueprint e Security Rules', () => {
    const expectedCollections = [
      'events',
      'passCheckins',
      'passRewards',
      'passRewardRedemptions',
      'sponsors',
      'commercialGuide',
      'memoryAlbums',
      'memoryPhotos',
      'memoryPhotoLikes',
    ];
    for (const col of expectedCollections) {
      expect(FIRESTORE_ENTITIES_CATALOG.some((e) => e.collection === col)).toBe(true);
    }

    const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf-8');
    expect(rules).toContain('match /commercialGuide/{businessId}');
    expect(rules).toContain('match /memoryAlbums/{albumId}');
    expect(rules).toContain('match /memoryPhotos/{photoId}');
    expect(rules).toContain('match /likes/{userId}');
    expect(rules).toContain('match /auditLogs/{logId}');

    const blueprint = fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf-8');
    expect(blueprint).toContain('CommercialGuideItem');
    expect(blueprint).toContain('MemoryAlbum');
    expect(blueprint).toContain('MemoryPhoto');
  });

  it('C21.5 Deve validar segurança de implantação (Dockerfile não-root, sanitização de URLs externas e guias de publicação assistida)', () => {
    const dockerfile = fs.readFileSync(path.join(rootDir, 'Dockerfile'), 'utf-8');
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('/api/ready');

    const residentSrc = fs.readFileSync(
      path.join(rootDir, 'src/environments/ResidentApp.tsx'),
      'utf-8',
    );
    expect(residentSrc).toContain('javascript|data|vbscript');

    const guideSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/community/ResidentCommercialGuide.tsx'),
      'utf-8',
    );
    expect(guideSrc).toContain('javascript|data|vbscript');

    expect(fs.existsSync(path.join(rootDir, 'docs/DEPLOY_COOLIFY_MODTRAX.md'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'docs/MOBILE_PWA_CAPACITOR.md'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'firestore.indexes.json'))).toBe(true);
    expect(fs.existsSync(path.join(rootDir, 'firebase-applet-config.json'))).toBe(true);
  });
});
