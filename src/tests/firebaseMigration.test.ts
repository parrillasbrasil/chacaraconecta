/**
 * CHÁCARA CONECTA — TESTES DE MIGRAÇÃO DEFINITIVA FIREBASE & PRODUÇÃO COOLIFY
 * Desenvolvido por MODTRAX
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  FirebaseConfigurationError,
  getDefaultTenantId,
  isDemoDataEnabled,
  LEGACY_SHARED_FIREBASE_PROJECT_ID,
  resolveFirebaseClientConfig,
} from '../services/firebaseConfig';
import { resolveServerFirebaseConfig } from '../../server';

const rootDir = process.cwd();

const VALID_PROD_FIREBASE_ENV = {
  PROD: true,
  MODE: 'production',
  VITE_APP_ENV: 'production',
  VITE_ENABLE_DEMO_DATA: 'false',
  VITE_DEFAULT_TENANT_ID: 'chacara-das-nascentes',
  VITE_FIREBASE_API_KEY: 'AIzaSyTestPublicWebKeyForUnitTestsOnly',
  VITE_FIREBASE_AUTH_DOMAIN: 'chacaraconecta.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'chacaraconecta',
  VITE_FIREBASE_STORAGE_BUCKET: 'chacaraconecta.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '787577647272',
  VITE_FIREBASE_APP_ID: '1:787577647272:web:13e3d6d0195fd5e279129d',
  VITE_FIREBASE_MEASUREMENT_ID: 'G-82BQY5MX7Y',
  VITE_FIREBASE_DATABASE_ID: '(default)',
};

const LEGACY_FALLBACK_FIXTURE = {
  apiKey: 'AIzaSyLegacyFixture',
  authDomain: 'gen-lang-client-0444441608.firebaseapp.com',
  projectId: LEGACY_SHARED_FIREBASE_PROJECT_ID,
  storageBucket: 'gen-lang-client-0444441608.firebasestorage.app',
  messagingSenderId: '231102974829',
  appId: '1:231102974829:web:legacy',
  firestoreDatabaseId: 'ai-studio-e5d1df89-4156-408a-b9c0-d93b98d06ccf',
};

describe('Migração Firebase — Configuração Fail-Closed, Isolamento e Coolify', () => {
  it('M1. Deve resolver corretamente a configuração do novo projeto chacaraconecta em produção', () => {
    const resolved = resolveFirebaseClientConfig(VALID_PROD_FIREBASE_ENV, LEGACY_FALLBACK_FIXTURE);
    expect(resolved.projectId).toBe('chacaraconecta');
    expect(resolved.firestoreDatabaseId).toBe('(default)');
    expect(resolved.authDomain).toBe('chacaraconecta.firebaseapp.com');
    expect(resolved.messagingSenderId).toBe('787577647272');
    expect(resolved.appId).toBe('1:787577647272:web:13e3d6d0195fd5e279129d');
    expect(resolved.configSource).toBe('env');
  });

  it('M2. Em produção, deve falhar explicitamente se VITE_FIREBASE_API_KEY estiver ausente, sem recorrer ao projeto anterior', () => {
    const missingApiKeyEnv = {
      ...VALID_PROD_FIREBASE_ENV,
      VITE_FIREBASE_API_KEY: '',
    };
    expect(() =>
      resolveFirebaseClientConfig(missingApiKeyEnv, LEGACY_FALLBACK_FIXTURE),
    ).toThrow(FirebaseConfigurationError);

    try {
      resolveFirebaseClientConfig(missingApiKeyEnv, LEGACY_FALLBACK_FIXTURE);
    } catch (err) {
      expect(err).toBeInstanceOf(FirebaseConfigurationError);
      expect((err as FirebaseConfigurationError).missingKeys).toContain('VITE_FIREBASE_API_KEY');
    }
  });

  it('M3. Em produção, deve bloquear uso acidental do projeto compartilhado legado gen-lang-client-0444441608', () => {
    const legacyInProdEnv = {
      ...VALID_PROD_FIREBASE_ENV,
      VITE_FIREBASE_PROJECT_ID: LEGACY_SHARED_FIREBASE_PROJECT_ID,
    };
    expect(() => resolveFirebaseClientConfig(legacyInProdEnv, null)).toThrow(
      FirebaseConfigurationError,
    );
  });

  it('M4. Deve desativar estritamente dados demonstrativos em produção ou com VITE_ENABLE_DEMO_DATA=false', () => {
    expect(isDemoDataEnabled(VALID_PROD_FIREBASE_ENV)).toBe(false);
    expect(
      isDemoDataEnabled({
        PROD: true,
        VITE_ENABLE_DEMO_DATA: 'true',
      }),
    ).toBe(false);
    expect(
      isDemoDataEnabled({
        PROD: false,
        VITE_APP_ENV: 'production',
        VITE_ENABLE_DEMO_DATA: 'true',
      }),
    ).toBe(false);
    expect(
      isDemoDataEnabled({
        PROD: false,
        VITE_APP_ENV: 'development',
        VITE_ENABLE_DEMO_DATA: 'false',
      }),
    ).toBe(false);
    expect(
      isDemoDataEnabled({
        PROD: false,
        VITE_APP_ENV: 'development',
        VITE_ENABLE_DEMO_DATA: 'true',
      }),
    ).toBe(true);
    expect(getDefaultTenantId(VALID_PROD_FIREBASE_ENV)).toBe('chacara-das-nascentes');
  });

  it('M5. Backend deve priorizar FIREBASE_PROJECT_ID e nunca ler firebase-applet-config.json em produção', () => {
    const prodOk = resolveServerFirebaseConfig({
      NODE_ENV: 'production',
      FIREBASE_PROJECT_ID: 'chacaraconecta',
      FIREBASE_DATABASE_ID: '(default)',
    });
    expect(prodOk.projectId).toBe('chacaraconecta');
    expect(prodOk.firestoreDatabaseId).toBe('(default)');
    expect(prodOk.configSource).toBe('env');
    expect(prodOk.configError).toBeNull();

    const prodMissing = resolveServerFirebaseConfig({
      NODE_ENV: 'production',
    });
    expect(prodMissing.projectId).toBe('');
    expect(prodMissing.configSource).toBe('missing');
    expect(prodMissing.configError).toContain('FIREBASE_PROJECT_ID');

    const prodLegacy = resolveServerFirebaseConfig({
      NODE_ENV: 'production',
      FIREBASE_PROJECT_ID: LEGACY_SHARED_FIREBASE_PROJECT_ID,
    });
    expect(prodLegacy.projectId).toBe('');
    expect(prodLegacy.configSource).toBe('missing');
    expect(prodLegacy.configError).toContain(LEGACY_SHARED_FIREBASE_PROJECT_ID);
  });

  it('M6. Infraestrutura Coolify (Dockerfile, .dockerignore, docker-compose.yml, .env.example) deve separar Buildtime vs Runtime sem vazar segredos', () => {
    const dockerfile = fs.readFileSync(path.join(rootDir, 'Dockerfile'), 'utf-8');
    expect(dockerfile).toContain('FROM node:22-alpine AS builder');
    expect(dockerfile).toContain('ARG VITE_FIREBASE_API_KEY');
    expect(dockerfile).toContain('ARG VITE_FIREBASE_PROJECT_ID');
    expect(dockerfile).toContain('ARG VITE_FIREBASE_DATABASE_ID=(default)');
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).toContain('EXPOSE 3000');
    expect(dockerfile).toContain('/api/ready');
    expect(dockerfile).not.toContain('firebase-applet-config.json');
    expect(dockerfile).not.toContain('VAPID_PRIVATE_KEY');

    const dockerignore = fs.readFileSync(path.join(rootDir, '.dockerignore'), 'utf-8');
    expect(dockerignore).toContain('firebase-applet-config.json');
    expect(dockerignore).toContain('*service-account*.json');
    expect(dockerignore).toContain('.env');

    const compose = fs.readFileSync(path.join(rootDir, 'docker-compose.yml'), 'utf-8');
    expect(compose).toContain('expose:');
    expect(compose).toContain('"3000"');
    expect(compose).not.toMatch(/^\s*ports:/m);
    expect(compose).toContain('args:');
    expect(compose).toContain('FIREBASE_PROJECT_ID=');
    expect(compose).toContain('FIREBASE_DATABASE_ID=');

    const envExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf-8');
    expect(envExample).toContain('VITE_FIREBASE_PROJECT_ID="chacaraconecta"');
    expect(envExample).toContain('VITE_FIREBASE_DATABASE_ID="(default)"');
    expect(envExample).toContain('FIREBASE_PROJECT_ID="chacaraconecta"');
    expect(envExample).toContain('VITE_ENABLE_DEMO_DATA="false"');
    expect(envExample).not.toContain(LEGACY_SHARED_FIREBASE_PROJECT_ID);
  });

  it('M7. Frontend e arquivos de deploy Firebase não devem conter acoplamento ao projeto anterior', () => {
    const firebaseTs = fs.readFileSync(path.join(rootDir, 'src/services/firebase.ts'), 'utf-8');
    expect(firebaseTs).not.toContain('firebase-applet-config.json');

    const firebaseJson = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'firebase.json'), 'utf-8'),
    ) as { firestore: { database: string; rules: string; indexes: string } };
    expect(firebaseJson.firestore.database).toBe('(default)');
    expect(firebaseJson.firestore.rules).toBe('firestore.rules');
    expect(firebaseJson.firestore.indexes).toBe('firestore.indexes.json');

    const firebaserc = JSON.parse(
      fs.readFileSync(path.join(rootDir, '.firebaserc'), 'utf-8'),
    ) as { projects: { default: string } };
    expect(firebaserc.projects.default).toBe('chacaraconecta');

    const serverSrc = fs.readFileSync(path.join(rootDir, 'server.ts'), 'utf-8');
    expect(serverSrc).toContain('PUSH_DISPATCH_ALLOWED_ROLES');
    expect(serverSrc).toContain('resolveServerFirebaseConfig');

    const initScript = fs.readFileSync(
      path.join(rootDir, 'scripts/init-production-tenant.mjs'),
      'utf-8',
    );
    expect(initScript).toContain('currentDocument.exists=false');
    expect(initScript).toContain(LEGACY_SHARED_FIREBASE_PROJECT_ID);
  });
});
