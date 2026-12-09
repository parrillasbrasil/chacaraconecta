#!/usr/bin/env node
/**
 * CHÁCARA CONECTA — INICIALIZAÇÃO IDEMPOTENTE DO TENANT E MASTER (PRODUÇÃO)
 * Desenvolvido por MODTRAX
 *
 * Objetivo:
 * - Validar localização efetiva do banco Firestore no projeto exclusivo `chacaraconecta`.
 * - Criar de forma IDEMPOTENTE (somente se ausentes, nunca sobrescrevendo) a estrutura
 *   inicial mínima de produção do tenant `chacara-das-nascentes`.
 * - Registrar o primeiro usuário Master em `/admins/{MASTER_UID}`, `/users/{MASTER_UID}` e
 *   `/tenants/chacara-das-nascentes/memberships/{MASTER_UID}` a partir de um UID já criado
 *   e com e-mail verificado no Firebase Authentication.
 *
 * Regras de segurança garantidas:
 * - Bloqueia execução contra o projeto antigo (`gen-lang-client-0444441608`).
 * - NÃO insere dados demonstrativos.
 * - NÃO cria usuários nem senhas padrão.
 * - NÃO expõe endpoint público.
 * - 100% idempotente (usa precondition `currentDocument.exists=false`).
 *
 * Uso local pelo proprietário:
 *   ACCESS_TOKEN="$(gcloud auth print-access-token)" \
 *   FIREBASE_PROJECT_ID="chacaraconecta" \
 *   FIREBASE_DATABASE_ID="(default)" \
 *   MASTER_UID="<UID_VERIFICADO_DO_MASTER_NO_FIREBASE_AUTH>" \
 *   MASTER_DISPLAY_NAME="Gestor Master Chácara" \
 *   node scripts/init-production-tenant.mjs
 */

const LEGACY_SHARED_PROJECT_ID = 'gen-lang-client-0444441608';

const PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || 'chacaraconecta').trim();
const DATABASE_ID = (process.env.FIREBASE_DATABASE_ID || '(default)').trim();
const TENANT_ID = (process.env.TENANT_ID || 'chacara-das-nascentes').trim();
const MASTER_UID = (process.env.MASTER_UID || '').trim();
const MASTER_DISPLAY_NAME = (process.env.MASTER_DISPLAY_NAME || 'Gestor Master MODTRAX').trim();
const ACCESS_TOKEN = (process.env.ACCESS_TOKEN || process.env.GOOGLE_OAUTH_ACCESS_TOKEN || '').trim();

if (PROJECT_ID === LEGACY_SHARED_PROJECT_ID) {
  console.error(
    `[BLOQUEADO] Recusada execução contra o projeto legado compartilhado (${LEGACY_SHARED_PROJECT_ID}).`,
  );
  process.exit(1);
}

if (!ACCESS_TOKEN) {
  console.error(
    '[ERRO] Informe ACCESS_TOKEN (ex.: ACCESS_TOKEN="$(gcloud auth print-access-token)") com permissão no projeto chacaraconecta.',
  );
  process.exit(1);
}

if (!MASTER_UID || !/^[a-zA-Z0-9_-]{1,128}$/.test(MASTER_UID)) {
  console.error(
    '[ERRO] Informe MASTER_UID válido de um usuário já existente e verificado no Firebase Authentication de chacaraconecta.',
  );
  process.exit(1);
}

const DOC_BASE_URL = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
  PROJECT_ID,
)}/databases/${encodeURIComponent(DATABASE_ID)}/documents`;

const nowIso = new Date().toISOString();

function s(val) {
  return { stringValue: String(val) };
}
function b(val) {
  return { booleanValue: Boolean(val) };
}
function i(val) {
  return { integerValue: String(Math.trunc(Number(val))) };
}
function ts(iso) {
  return { timestampValue: iso };
}
function arr(values) {
  return { arrayValue: { values } };
}

async function verifyDatabaseRegion() {
  const adminUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    PROJECT_ID,
  )}/databases/${encodeURIComponent(DATABASE_ID)}`;
  const resp = await fetch(adminUrl, {
    headers: { Authorization: `Bearer ${ACCESS_TOKEN}` },
  });
  if (!resp.ok) {
    console.warn(
      `[AVISO] Não foi possível consultar metadados administrativos do banco (HTTP ${resp.status}). Prosseguindo com inicialização de documentos.`,
    );
    return;
  }
  const meta = await resp.json();
  console.log(
    `[OK] Banco Firestore verificado: ${meta.name || DATABASE_ID} | Região efetiva: ${meta.locationId || 'não informada'} | Tipo: ${meta.type || 'FIRESTORE_NATIVE'}`,
  );
  if (meta.locationId && meta.locationId !== 'southamerica-east1') {
    console.warn(
      `[ATENÇÃO] Região efetiva encontrada (${meta.locationId}) difere da preferencial (southamerica-east1).`,
    );
  }
}

async function createDocIdempotent(docPath, fields) {
  const url = `${DOC_BASE_URL}/${docPath}?currentDocument.exists=false`;
  const resp = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });

  if (resp.ok) {
    console.log(`[CRIADO] ${docPath}`);
    return 'created';
  }

  if (resp.status === 409 || resp.status === 412 || resp.status === 400) {
    const errText = await resp.text();
    if (errText.includes('ALREADY_EXISTS') || errText.includes('FAILED_PRECONDITION')) {
      console.log(`[PRESERVADO] ${docPath} (já existia — nenhuma alteração feita)`);
      return 'exists';
    }
    throw new Error(`Falha ao inicializar ${docPath} (HTTP ${resp.status}): ${errText}`);
  }

  const errText = await resp.text();
  throw new Error(`Falha ao inicializar ${docPath} (HTTP ${resp.status}): ${errText}`);
}

async function main() {
  console.log('========================================================================');
  console.log('CHÁCARA CONECTA — INICIALIZAÇÃO IDEMPOTENTE DE PRODUÇÃO');
  console.log(`Projeto: ${PROJECT_ID} | Banco: ${DATABASE_ID} | Tenant: ${TENANT_ID}`);
  console.log('========================================================================\n');

  await verifyDatabaseRegion();

  // 1. Documento /admins/{MASTER_UID} (bloqueado para escrita via cliente nas Rules)
  await createDocIdempotent(`admins/${MASTER_UID}`, {
    uid: s(MASTER_UID),
    role: s('super_admin_modtrax'),
    createdAt: ts(nowIso),
  });

  // 2. Documento /users/{MASTER_UID}
  await createDocIdempotent(`users/${MASTER_UID}`, {
    uid: s(MASTER_UID),
    displayName: s(MASTER_DISPLAY_NAME.slice(0, 120)),
    defaultTenantId: s(TENANT_ID),
    approvalStatus: s('approved'),
    createdAt: ts(nowIso),
    updatedAt: ts(nowIso),
  });

  // 3. Documento /tenants/chacara-das-nascentes
  await createDocIdempotent(`tenants/${TENANT_ID}`, {
    tenantId: s(TENANT_ID),
    name: s('Chácara das Nascentes'),
    slug: s(TENANT_ID),
    slogan: s('Conectando pessoas. Fortalecendo nossa comunidade.'),
    primaryColor: s('#143D30'),
    secondaryColor: s('#39775B'),
    accentColor: s('#C8AD77'),
    status: s('active'),
    ownerId: s(MASTER_UID),
    createdAt: ts(nowIso),
    updatedAt: ts(nowIso),
  });

  // 4. Membership Master aprovado no tenant principal
  await createDocIdempotent(`tenants/${TENANT_ID}/memberships/${MASTER_UID}`, {
    membershipId: s(`${TENANT_ID}_${MASTER_UID}`),
    tenantId: s(TENANT_ID),
    userId: s(MASTER_UID),
    displayName: s(MASTER_DISPLAY_NAME.slice(0, 120)),
    role: s('super_admin_modtrax'),
    status: s('approved'),
    createdAt: ts(nowIso),
    updatedAt: ts(nowIso),
  });

  // 5. Edição 2027 base do Chácara Pass (sem eventos fictícios e sem check-ins demo)
  await createDocIdempotent(`tenants/${TENANT_ID}/passEditions/edition-2027`, {
    editionId: s('edition-2027'),
    tenantId: s(TENANT_ID),
    editionYear: i(2027),
    title: s('Chácara Pass 2027'),
    coverSubtitle: s('Colecione os carimbos oficiais dos eventos da comunidade em 2027.'),
    regulationText: s(
      'Regulamento oficial do Chácara Pass 2027: participe dos eventos oficiais da edição anual e registre seu check-in presencial via QR Code para colecionar os carimbos digitais.',
    ),
    finalRewardHighlight: s('A definir pela Comissão de Eventos no painel administrativo.'),
    officialEventIds: arr([]),
    status: s('active'),
    updatedBy: s(MASTER_UID),
    createdAt: ts(nowIso),
    updatedAt: ts(nowIso),
  });

  // 6. Configuração institucional padrão do módulo Academia Conecta (sem dados demo)
  await createDocIdempotent(`tenants/${TENANT_ID}/gymSettings/config`, {
    settingId: s('config'),
    tenantId: s(TENANT_ID),
    enabled: b(true),
    institutionalNotice: s(
      'Aviso institucional: a Academia Conecta oferece orientações demonstrativas sobre o uso dos equipamentos. A prática de exercícios físicos é de responsabilidade individual do morador.',
    ),
    safetyGuidelines: s(
      'Verifique o ajuste e travamento dos equipamentos antes do uso, respeite seus limites físicos e procure um profissional de Educação Física com registro ativo no CREF para prescrição individualizada.',
    ),
    allowResidentFavorites: b(true),
    currentTermVersion: s('2026.1'),
    legalReviewPending: b(false),
    updatedBy: s(MASTER_UID),
    createdAt: ts(nowIso),
    updatedAt: ts(nowIso),
  });

  console.log('\n[CONCLUÍDO] Estrutura inicial de produção verificada com idempotência.');
}

main().catch((err) => {
  console.error('[ERRO NA INICIALIZAÇÃO]', err instanceof Error ? err.message : err);
  process.exit(1);
});
