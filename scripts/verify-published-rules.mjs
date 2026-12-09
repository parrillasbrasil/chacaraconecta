#!/usr/bin/env node
/**
 * CHÁCARA CONECTA — VERIFICAÇÃO DAS REGRAS FIRESTORE PUBLICADAS (SEM EMULADOR)
 * Desenvolvido por MODTRAX
 *
 * Baixa o ruleset ATUALMENTE PUBLICADO no projeto `chacaraconecta`, compara com o
 * `firestore.rules` local e executa cenários de cadastro de moradores pela
 * Firebase Rules API (`projects.test`). Nada é gravado no banco: os testes rodam
 * apenas contra o avaliador de regras, com documentos simulados.
 *
 * Uso: node scripts/verify-published-rules.mjs            (testa o ruleset publicado)
 *      node scripts/verify-published-rules.mjs --local    (testa o firestore.rules local antes de publicar)
 * Credencial: token da Firebase CLI (`firebase login`) ou GOOGLE_OAUTH_ACCESS_TOKEN.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';

const PROJECT = 'chacaraconecta';
const T = 'chacara-das-nascentes';
const D = '/databases/(default)/documents';
const NOW = '2026-12-09T12:00:00Z';
const MASTER_EMAIL = 'parrillasbrasil@gmail.com';

function accessToken() {
  if (process.env.GOOGLE_OAUTH_ACCESS_TOKEN) return process.env.GOOGLE_OAUTH_ACCESS_TOKEN;
  const store = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
  const tok = JSON.parse(fs.readFileSync(store, 'utf8')).tokens;
  if (!tok?.access_token || Date.now() > tok.expires_at) {
    throw new Error('Token da Firebase CLI expirado. Rode "firebase projects:list" e tente de novo.');
  }
  return tok.access_token;
}

const H = { Authorization: `Bearer ${accessToken()}`, 'Content-Type': 'application/json' };
const api = async (url, init) => {
  const res = await fetch(url, { headers: H, ...init });
  const body = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body).slice(0, 500)}`);
  return body;
};

// ---------------------------------------------------------------------------
// 1. Ruleset publicado x local
// ---------------------------------------------------------------------------
const release = await api(`https://firebaserules.googleapis.com/v1/projects/${PROJECT}/releases/cloud.firestore`);
const ruleset = await api(`https://firebaserules.googleapis.com/v1/${release.rulesetName}`);
const published = ruleset.source.files[0].content;
const local = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const norm = (s) => s.replace(/\r\n/g, '\n').trim();
console.log(`Ruleset publicado: ${release.rulesetName.split('/').pop()} (${release.updateTime})`);
console.log(`Publicado == local: ${norm(published) === norm(local) ? 'SIM' : 'NÃO (rode firebase deploy --only firestore:rules)'}\n`);

// ---------------------------------------------------------------------------
// 2. Cenários
// ---------------------------------------------------------------------------
const auth = (uid, { verified = true, email = `${uid}@example.com` } = {}) => ({
  uid,
  token: { email, email_verified: verified },
});
const MASTER = auth('masterUid', { email: MASTER_EMAIL });

const userDoc = (uid, status = 'pending_approval') => ({
  uid, displayName: 'Maria da Silva', defaultTenantId: T, approvalStatus: status, createdAt: NOW, updatedAt: NOW,
});
const memDoc = (uid, role = 'resident', status = 'pending_approval', tenant = T) => ({
  membershipId: `${tenant}_${uid}`, tenantId: tenant, userId: uid, displayName: 'Maria da Silva',
  role, status, createdAt: NOW, updatedAt: NOW,
});
// Mesmo nome, mesmo telefone e mesmo lote para todos os moradores
const privDoc = (uid, lot = 'Lote G7', tenant = T) => ({
  userId: uid, tenantId: tenant, fullName: 'Maria da Silva', email: `${uid}@example.com`,
  phone: '(51) 99999-0000', street: 'Chácara das Nascentes', houseNumber: lot, photoUrl: '',
  commPush: true, commEmail: true, commWhatsapp: true, lgpdConsent: true, createdAt: NOW, updatedAt: NOW,
});
const OLD = '2026-12-01T12:00:00Z';
const existing = (d) => ({ ...d, createdAt: OLD, updatedAt: OLD });

const memPath = (uid) => `${D}/tenants/${T}/memberships/${uid}`;
const mocks = (memberships = {}) => [
  { function: 'exists', args: [{ exactValue: `${D}/tenants/${T}` }], result: { value: true } },
  ...Object.entries(memberships).map(([uid, data]) => ({
    function: 'get', args: [{ exactValue: memPath(uid) }], result: { value: { data } },
  })),
  { function: 'exists', args: [{ anyValue: {} }], result: { value: false } },
  { function: 'get', args: [{ anyValue: {} }], result: { undefined: {} } },
];

const cases = [];
const add = (group, name, expectation, method, p, a, { data, current, memberships } = {}) =>
  cases.push({
    group, name, expectation,
    tc: {
      expectation,
      request: { auth: a, method, path: `${D}/${p}`, time: NOW, ...(data ? { resource: { data } } : {}) },
      ...(current ? { resource: { data: current } } : {}),
      functionMocks: mocks(memberships),
    },
  });

// Causa raiz do BUG-002
add('Causa raiz', 'Token sem email_verified (antes da renovação) — leitura do tenant', 'DENY', 'get', `tenants/${T}`, auth('m1', { verified: false }));
add('Causa raiz', 'Token sem email_verified — criação do perfil', 'DENY', 'create', `users/m1`, auth('m1', { verified: false }), { data: userDoc('m1') });
add('Causa raiz', 'Token renovado — leitura do tenant', 'ALLOW', 'get', `tenants/${T}`, auth('m1'));

// Cinco moradores no mesmo lote, mesmo nome e mesmo telefone
for (let i = 1; i <= 5; i++) {
  const uid = `morador0${i}`;
  add('Mesmo lote/nome/telefone', `Morador ${i}: users`, 'ALLOW', 'create', `users/${uid}`, auth(uid), { data: userDoc(uid) });
  add('Mesmo lote/nome/telefone', `Morador ${i}: membership resident/pending`, 'ALLOW', 'create', `tenants/${T}/memberships/${uid}`, auth(uid), { data: memDoc(uid) });
  add('Mesmo lote/nome/telefone', `Morador ${i}: residentsPrivate "Lote G7"`, 'ALLOW', 'create', `tenants/${T}/residentsPrivate/${uid}`, auth(uid), { data: privDoc(uid) });
}
add('Lote', 'Regras não interpretam o lote (G7, 12, Q3-L15 aceitos)', 'ALLOW', 'create', `tenants/${T}/residentsPrivate/morador06`, auth('morador06'), { data: privDoc('morador06', 'Lote Q3-L15') });

// Trava do lote: depois do cadastro, só a administração altera
add('Trava do lote', 'Morador tenta alterar o próprio lote (12 → G7)', 'DENY', 'update', `tenants/${T}/residentsPrivate/morador01`, auth('morador01'), {
  current: existing(privDoc('morador01', 'Lote 12')), data: { ...existing(privDoc('morador01', 'Lote G7')), updatedAt: NOW },
});
add('Trava do lote', 'Morador atualiza telefone mantendo o lote', 'ALLOW', 'update', `tenants/${T}/residentsPrivate/morador01`, auth('morador01'), {
  current: existing(privDoc('morador01', 'Lote 12')), data: { ...existing(privDoc('morador01', 'Lote 12')), phone: '(51) 98888-1111', updatedAt: NOW },
});
add('Trava do lote', 'Master corrige o lote do morador (12 → G7)', 'ALLOW', 'update', `tenants/${T}/residentsPrivate/morador01`, MASTER, {
  current: existing(privDoc('morador01', 'Lote 12')), data: { ...existing(privDoc('morador01', 'Lote G7')), updatedAt: NOW },
});
add('Trava do lote', 'Gestor (community_admin) corrige o lote do morador', 'ALLOW', 'update', `tenants/${T}/residentsPrivate/morador01`, auth('gestor01'), {
  current: existing(privDoc('morador01', 'Lote 12')), data: { ...existing(privDoc('morador01', 'Lote G7')), updatedAt: NOW },
  memberships: { gestor01: memDoc('gestor01', 'community_admin', 'approved') },
});
add('Trava do lote', 'Gestor não altera outros dados pessoais do morador', 'DENY', 'update', `tenants/${T}/residentsPrivate/morador01`, auth('gestor01'), {
  current: existing(privDoc('morador01', 'Lote 12')), data: { ...existing(privDoc('morador01', 'Lote 12')), phone: '(51) 90000-0000', updatedAt: NOW },
  memberships: { gestor01: memDoc('gestor01', 'community_admin', 'approved') },
});
add('Trava do lote', 'Morador comum não corrige lote de outro morador', 'DENY', 'update', `tenants/${T}/residentsPrivate/morador02`, auth('morador03'), {
  current: existing(privDoc('morador02', 'Lote 12')), data: { ...existing(privDoc('morador02', 'Lote G7')), updatedAt: NOW },
  memberships: { morador03: memDoc('morador03', 'resident', 'approved') },
});

// Cadastro interrompido
add('Perfil', 'Morador lê o próprio cadastro', 'ALLOW', 'get', `tenants/${T}/residentsPrivate/morador01`, auth('morador01'));
add('Perfil', 'Retomada: morador atualiza nome na membership pendente', 'ALLOW', 'update', `tenants/${T}/memberships/morador01`, auth('morador01'), {
  current: existing(memDoc('morador01')), data: { ...existing(memDoc('morador01')), displayName: 'Maria S.', updatedAt: NOW },
});

// Aprovação individual / suspensão
add('Aprovação', 'Master aprova o morador 3', 'ALLOW', 'update', `tenants/${T}/memberships/morador03`, MASTER, {
  current: existing(memDoc('morador03')), data: { ...existing(memDoc('morador03', 'resident', 'approved')), updatedAt: NOW },
});
add('Aprovação', 'Master suspende o morador 4 (documento próprio, os demais não mudam)', 'ALLOW', 'update', `tenants/${T}/memberships/morador04`, MASTER, {
  current: existing(memDoc('morador04', 'resident', 'approved')), data: { ...existing(memDoc('morador04', 'resident', 'suspended')), updatedAt: NOW },
});
add('Aprovação', 'Gestor (community_admin aprovado) aprova o morador 5', 'ALLOW', 'update', `tenants/${T}/memberships/morador05`, auth('gestor01'), {
  current: existing(memDoc('morador05')), data: { ...existing(memDoc('morador05', 'resident', 'approved')), updatedAt: NOW },
  memberships: { gestor01: memDoc('gestor01', 'community_admin', 'approved') },
});
add('Aprovação', 'Morador aprovado acessa eventos', 'ALLOW', 'get', `tenants/${T}/events/evento01`, auth('morador03'), {
  memberships: { morador03: memDoc('morador03', 'resident', 'approved') },
});
add('Aprovação', 'Morador pendente é bloqueado (eventos)', 'DENY', 'get', `tenants/${T}/events/evento01`, auth('morador02'), {
  memberships: { morador02: memDoc('morador02') },
});
add('Aprovação', 'Morador suspenso é bloqueado (eventos)', 'DENY', 'get', `tenants/${T}/events/evento01`, auth('morador04'), {
  memberships: { morador04: memDoc('morador04', 'resident', 'suspended') },
});

// Elevação de privilégios
add('Privilégios', 'Criar users já aprovado', 'DENY', 'create', `users/morador07`, auth('morador07'), { data: userDoc('morador07', 'approved') });
add('Privilégios', 'Criar membership como community_admin', 'DENY', 'create', `tenants/${T}/memberships/morador07`, auth('morador07'), { data: memDoc('morador07', 'community_admin') });
add('Privilégios', 'Criar membership resident/approved', 'DENY', 'create', `tenants/${T}/memberships/morador07`, auth('morador07'), { data: memDoc('morador07', 'resident', 'approved') });
add('Privilégios', 'Morador pendente se autoaprova (status)', 'DENY', 'update', `tenants/${T}/memberships/morador01`, auth('morador01'), {
  current: existing(memDoc('morador01')), data: { ...existing(memDoc('morador01', 'resident', 'approved')), updatedAt: NOW },
});
add('Privilégios', 'Morador altera o próprio role', 'DENY', 'update', `tenants/${T}/memberships/morador01`, auth('morador01'), {
  current: existing(memDoc('morador01')), data: { ...existing(memDoc('morador01', 'super_admin_modtrax')), updatedAt: NOW },
});
add('Privilégios', 'Morador altera approvalStatus em users', 'DENY', 'update', `users/morador01`, auth('morador01'), {
  current: existing(userDoc('morador01')), data: { ...existing(userDoc('morador01', 'approved')), updatedAt: NOW },
});
add('Privilégios', 'Morador altera o tenant do próprio cadastro', 'DENY', 'update', `tenants/${T}/residentsPrivate/morador01`, auth('morador01'), {
  current: existing(privDoc('morador01')), data: { ...existing(privDoc('morador01', 'Lote G7', 'outro-condominio')), updatedAt: NOW },
});

// Cadastro de outro morador
add('Outro morador', 'Ler residentsPrivate de outro morador', 'DENY', 'get', `tenants/${T}/residentsPrivate/morador02`, auth('morador01'));
add('Outro morador', 'Alterar lote de outro morador', 'DENY', 'update', `tenants/${T}/residentsPrivate/morador02`, auth('morador01'), {
  current: existing(privDoc('morador02')), data: { ...existing(privDoc('morador02', 'Lote X1')), updatedAt: NOW },
});
add('Outro morador', 'Criar cadastro em nome de outro UID', 'DENY', 'create', `tenants/${T}/residentsPrivate/morador09`, auth('morador01'), { data: privDoc('morador09') });

// Multi-tenant
add('Multi-tenant', 'Membership em tenant inexistente', 'DENY', 'create', `tenants/outro-condominio/memberships/morador01`, auth('morador01'), { data: memDoc('morador01', 'resident', 'pending_approval', 'outro-condominio') });
add('Multi-tenant', 'tenantId do documento diferente do caminho', 'DENY', 'create', `tenants/${T}/memberships/morador08`, auth('morador08'), { data: memDoc('morador08', 'resident', 'pending_approval', 'outro-condominio') });
add('Multi-tenant', 'Gestor de outro tenant não aprova aqui', 'DENY', 'update', `tenants/${T}/memberships/morador05`, auth('gestorExterno'), {
  current: existing(memDoc('morador05')), data: { ...existing(memDoc('morador05', 'resident', 'approved')), updatedAt: NOW },
});

// Master
add('Master', 'Master (Google) lê o tenant', 'ALLOW', 'get', `tenants/${T}`, MASTER);
add('Master', 'Master lê cadastro privado de morador', 'ALLOW', 'get', `tenants/${T}/residentsPrivate/morador01`, MASTER);
add('Master', 'Visitante sem login', 'DENY', 'get', `tenants/${T}`, null);

const USE_LOCAL = process.argv.includes('--local');
console.log(`Ruleset testado: ${USE_LOCAL ? 'LOCAL (firestore.rules)' : 'PUBLICADO'}`);
const result = await api(`https://firebaserules.googleapis.com/v1/projects/${PROJECT}:test`, {
  method: 'POST',
  body: JSON.stringify({
    source: { files: [{ name: 'firestore.rules', content: USE_LOCAL ? local : published }] },
    testSuite: { testCases: cases.map((c) => c.tc) },
  }),
});

let failures = 0;
let group = '';
result.testResults.forEach((r, i) => {
  const c = cases[i];
  if (c.group !== group) {
    group = c.group;
    console.log(`\n# ${group}`);
  }
  const ok = r.state === 'SUCCESS';
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${c.expectation}] ${c.name}${ok ? '' : `  -> ${JSON.stringify(r.debugMessages || r.errorPosition || r)}`}`);
});
console.log(`\n${cases.length - failures}/${cases.length} cenários conforme esperado (ruleset ${USE_LOCAL ? 'local' : 'publicado'}).`);
process.exit(failures ? 1 : 0);
