#!/usr/bin/env node
/**
 * CHÁCARA CONECTA — AUDITORIA SOMENTE-LEITURA DO BANCO LEGADO
 * Desenvolvido por MODTRAX
 *
 * Objetivo:
 * - Inspecionar APENAS o banco do Chácara Conecta no projeto compartilhado anterior
 *   (gen-lang-client-0444441608 / ai-studio-e5d1df89-4156-408a-b9c0-d93b98d06ccf)
 *   sem NENHUMA operação de escrita, alteração ou exclusão.
 * - Identificar se existem registros reais ou apenas dados de teste/demonstração.
 * - Opcionalmente salvar backup local em ./backups/ (ignorado no Git) com --backup.
 *
 * Uso local (com token OAuth do proprietário):
 *   ACCESS_TOKEN="$(gcloud auth print-access-token)" node scripts/audit-legacy-firebase.mjs
 *   ACCESS_TOKEN="$(gcloud auth print-access-token)" node scripts/audit-legacy-firebase.mjs --backup
 */

import fs from 'fs';
import path from 'path';

const LEGACY_PROJECT_ID = 'gen-lang-client-0444441608';
const LEGACY_DATABASE_ID = 'ai-studio-e5d1df89-4156-408a-b9c0-d93b98d06ccf';
const DEFAULT_TENANT_ID = 'chacara-das-nascentes';

const ACCESS_TOKEN = (process.env.ACCESS_TOKEN || process.env.GOOGLE_OAUTH_ACCESS_TOKEN || '').trim();
const SHOULD_BACKUP = process.argv.includes('--backup');

if (!ACCESS_TOKEN) {
  console.error(
    '[ERRO] Informe ACCESS_TOKEN com permissão somente-leitura no Firestore (ex.: ACCESS_TOKEN="$(gcloud auth print-access-token)").',
  );
  process.exit(1);
}

const ROOT_COLLECTIONS = ['admins', 'users', 'tenants'];
const TENANT_SUBCOLLECTIONS = [
  'memberships',
  'residentsPrivate',
  'events',
  'foodPartners',
  'foodSchedules',
  'sponsors',
  'announcements',
  'suggestions',
  'residentPreferences',
  'notificationSubscriptions',
  'pets',
  'passEditions',
  'passCheckins',
  'passRewards',
  'passRewardRedemptions',
  'passAuditLogs',
  'polls',
  'raffles',
  'commercialGuide',
  'memoryAlbums',
  'memoryPhotos',
  'gymSettings',
  'gymEquipmentCategories',
  'gymMuscleGroups',
  'gymEquipment',
  'gymEquipmentFavorites',
  'gymProfessionals',
  'gymProfessionalVerifications',
  'gymResidentProfiles',
  'gymProfessionalLinks',
  'gymWorkoutPlans',
  'gymWorkoutTemplates',
  'gymWorkoutSessions',
  'gymProfessionalAgenda',
  'gymWorkoutMessages',
  'gymLiabilityAcceptances',
  'auditLogs',
];

const BASE_URL = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
  LEGACY_PROJECT_ID,
)}/databases/${encodeURIComponent(LEGACY_DATABASE_ID)}/documents`;

async function listCollectionDocs(collectionPath) {
  const docs = [];
  let pageToken = '';

  do {
    const url = new URL(`${BASE_URL}/${collectionPath}`);
    url.searchParams.set('pageSize', '200');
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}` },
    });

    if (resp.status === 404) {
      return [];
    }
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`HTTP ${resp.status} ao consultar ${collectionPath}: ${text.slice(0, 200)}`);
    }

    const json = await resp.json();
    if (Array.isArray(json.documents)) {
      docs.push(...json.documents);
    }
    pageToken = json.nextPageToken || '';
  } while (pageToken);

  return docs;
}

function classifyDocument(doc) {
  const id = (doc.name || '').split('/').pop() || '';
  const fields = doc.fields || {};
  const isFlaggedDemo = fields.isDemoData?.booleanValue === true;
  const isDemoId = /^(demo-|sug-demo-|camp-demo-|morador-demo-)/i.test(id);
  return isFlaggedDemo || isDemoId ? 'demo' : 'real_or_test';
}

async function runAudit() {
  console.log('========================================================================');
  console.log('CHÁCARA CONECTA — AUDITORIA SOMENTE-LEITURA DO FIRESTORE LEGADO');
  console.log(`Projeto: ${LEGACY_PROJECT_ID} | Banco: ${LEGACY_DATABASE_ID}`);
  console.log('Modo: SOMENTE LEITURA (nenhum dado será modificado ou excluído)');
  console.log('========================================================================\n');

  const report = {
    auditedAt: new Date().toISOString(),
    projectId: LEGACY_PROJECT_ID,
    databaseId: LEGACY_DATABASE_ID,
    collections: {},
    totals: { totalDocs: 0, demoDocs: 0, nonDemoDocs: 0 },
  };
  const backupData = {};

  const pathsToScan = [
    ...ROOT_COLLECTIONS,
    ...TENANT_SUBCOLLECTIONS.map((sub) => `tenants/${DEFAULT_TENANT_ID}/${sub}`),
  ];

  for (const colPath of pathsToScan) {
    const docs = await listCollectionDocs(colPath);
    let demoCount = 0;
    let nonDemoCount = 0;

    for (const d of docs) {
      if (classifyDocument(d) === 'demo') demoCount += 1;
      else nonDemoCount += 1;
    }

    report.collections[colPath] = {
      total: docs.length,
      demo: demoCount,
      nonDemo: nonDemoCount,
      ids: docs.map((d) => (d.name || '').split('/').pop()),
    };
    report.totals.totalDocs += docs.length;
    report.totals.demoDocs += demoCount;
    report.totals.nonDemoDocs += nonDemoCount;

    if (docs.length > 0) {
      console.log(
        `• ${colPath}: ${docs.length} doc(s) [não-demo: ${nonDemoCount} | demo: ${demoCount}]`,
      );
      if (SHOULD_BACKUP) {
        backupData[colPath] = docs;
      }
    }
  }

  console.log('\n------------------------------------------------------------------------');
  console.log(
    `RESUMO: ${report.totals.totalDocs} documento(s) encontrado(s) | não-demo: ${report.totals.nonDemoDocs} | demo: ${report.totals.demoDocs}`,
  );
  console.log('------------------------------------------------------------------------');

  if (SHOULD_BACKUP) {
    const backupDir = path.resolve(process.cwd(), 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outFile = path.join(backupDir, `legacy-chacara-backup-${stamp}.dump.json`);
    fs.writeFileSync(outFile, JSON.stringify({ report, documents: backupData }, null, 2), 'utf-8');
    console.log(`\nBackup local salvo em: ${outFile} (protegido pelo .gitignore)`);
  }
}

runAudit().catch((err) => {
  console.error('[ERRO NA AUDITORIA]', err instanceof Error ? err.message : err);
  process.exit(1);
});
