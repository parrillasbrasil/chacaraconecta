# Gestor de Comunicados Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Master convida o secretário por e-mail; ele cria a senha e entra num painel que só tem o Mural de Comunicados.

**Architecture:** Rotas Express (só Master) usam o Firebase Admin (Auth + Firestore) para criar/reativar a conta, gravar o vínculo `communication_manager` aprovado e um registro servidor-only `tenants/{t}/communicationManagers/{uid}`; o link de senha sai pelo Resend. No app, um helper de domínio decide quais seções do painel cada perfil vê e para onde o app manda o gestor de comunicados.

**Tech Stack:** Express + firebase-admin 13 (`firebase-admin/auth`), React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-gestor-comunicados-design.md`

## Global Constraints
- Código do servidor não importa valores de `src/` (imagem Docker sem `src/`); compartilhado vai em `shared/`.
- Arquivos CRLF: preservar finais de linha.
- Rótulo do perfil: **"Gestor de comunicados"**. Papel: `communication_manager`.
- Remetente padrão: `Chácara Conecta <noreply@chacaraconecta.com.br>`; sem `RESEND_API_KEY` → 503 `email_not_configured`; sem Service Account → 503 `store_unavailable`.
- Só o Master (`isMaster`) chama as rotas.
- Versão do release: **1.15.0** (padrão de bump do projeto, incluindo listas nos testes c14–c25 e regex do c20).

## Review Focus
1. Convite para e-mail de um Gestor geral/super admin → 409 `is_admin`, vínculo intocado.
2. Convite para e-mail que já é morador aprovado → reaproveita a conta; remover devolve `role: resident`, `status: approved`, sem desativar a conta.
3. Remover acesso de conta criada pelo convite → vínculo `rejected` + conta desativada; convidar de novo reativa.
4. Falha do Resend no convite → 502 `send_failed`, mas o acesso fica criado (o Master pode reenviar convidando de novo).
5. Gestor de comunicados abrindo `/` → vai para `/admin`; no `/admin` vê só "Mural de Comunicados".

---

### Task 1: Rotas de convite/listagem/remoção (servidor)

**Files:**
- Create: `shared/communicationManagerInvite.ts`, `server/communicationManagers/routes.ts`
- Test: `src/tests/v1CommunicationManagers.test.ts`

**Interfaces:**
- Produces:
  - `buildCommunicationManagerInviteEmail(p: { name: string; tenantName: string; passwordLink: string; appUrl: string }): { subject; html; text }` — assunto `"Seu acesso aos Comunicados do Chácara Conecta"`.
  - `interface CommManagerStore { findUserByEmail(email): Promise<{ uid: string; disabled: boolean } | null>; createUser(email, name): Promise<string>; setUserDisabled(uid, disabled): Promise<void>; passwordLink(email): Promise<string>; getMembership(t, uid): Promise<{ role: string; status: string } | null>; setMembership(t, uid, m: { role: string; status: string; displayName: string }): Promise<void>; getRecord(t, uid): Promise<CommManagerRecord | null>; saveRecord(t, r: CommManagerRecord): Promise<void>; deleteRecord(t, uid): Promise<void>; listRecords(t): Promise<CommManagerRecord[]> }`
  - `interface CommManagerRecord { uid; name; email; createdByInvite: boolean; previousRole: string | null; previousStatus: string | null; invitedAt: string }`
  - `FirestoreCommManagerStore(db: Firestore, auth: Auth)`; `registerCommunicationManagerRoutes(app, deps: TenantAuthDeps & { getStore; getSender; appUrl; tenantName })`
  - Rotas: `POST /api/v1/communication-managers/invite?tenantId=` body `{name,email}` → `{ ok, uid, emailSent: boolean }`; `GET /api/v1/communication-managers?tenantId=` → `{ ok, managers: [{uid,name,email,invitedAt}] }`; `POST /api/v1/communication-managers/:uid/revoke?tenantId=` → `{ ok }`.
- Regras: nome 2–120, e-mail válido (lowercase/trim); 10 convites/hora por Master (429 `rate_limited`); papel atual em `['community_admin','super_admin_modtrax']` → 409 `is_admin`. `previousRole/Status` guardam o vínculo anterior só quando existia e não era `communication_manager`. Revoke: com `previousRole` → restaura; sem → `status: 'rejected'` e, se `createdByInvite`, desativa a conta. Convite reativa conta desativada.

- [ ] Step 1: testes com store/sender em memória (padrão de `v1ApprovalNotice.test.ts`): 401 sem token; 403 não-Master; convite novo cria conta, vínculo `communication_manager/approved`, e-mail com o link e assunto acima; e-mail de admin → 409 e vínculo igual; morador aprovado → reaproveita conta e revoke devolve `resident/approved` sem desativar; conta do convite → revoke `rejected` + desativada, novo convite reativa; sender null → 503; sender falha → 502 com vínculo criado; listagem mostra só os convidados; e-mail do convite não contém HTML injetado do nome.
- [ ] Step 2: rodar `npx vitest run src/tests/v1CommunicationManagers.test.ts` → FAIL (módulo inexistente).
- [ ] Step 3: implementar.
- [ ] Step 4: rodar → PASS.
- [ ] Step 5: commit.

### Task 2: Ligação no servidor + regras

**Files:** Modify `server/firebaseAdmin.ts` (export `getAdminAuth(): Auth | null`, usando o mesmo app), `server.ts` (seção 4G, reaproveita `approvalSender`), `firestore.rules` (`match /communicationManagers/{uid} { allow read, write: if false; }` dentro de tenants), `src/tests/v1CommunicationManagers.test.ts` (teste de texto das regras).
- [ ] Teste de regras (bloco existe com `if false`) → FAIL → implementar → PASS; `v1ServerImports` continua verde. Commit.

### Task 3: Acesso no app

**Files:** Create `src/domain/adminAccess.ts`; Modify `src/domain/models.ts` (rótulo), `src/App.tsx` (`/admin` aceita o papel), `src/environments/AdminDashboard.tsx` (menu filtrado, seção inicial), `src/environments/ResidentApp.tsx` (link Painel Admin + redirect); Test no mesmo arquivo v1.

**Interfaces:** `visibleAdminSectionIds(role: UserRole): string[] | 'all'` (`communication_manager` → `['communication']`); `defaultAdminSection(role): string` (`'communication'` | `'dashboard'`); `shouldRedirectToAdmin(role): boolean`.
- [ ] Testes dos helpers + `ROLE_LABELS[COMMUNICATION_MANAGER] === 'Gestor de comunicados'` → FAIL → implementar → PASS. Commit.

### Task 4: Cartão do Master + serviço do app

**Files:** Create `src/services/communicationManagerService.ts` (`inviteCommunicationManager(tenantId, name, email)`, `listCommunicationManagers(tenantId)`, `revokeCommunicationManager(tenantId, uid)`, mesmo padrão de token de `approvalNoticeService.ts`, devolvendo `{ ok, message }`), `src/components/admin/CommunicationManagersCard.tsx` (nome, e-mail, Convidar, lista com "Remover acesso"); Modify `AdminDashboard.tsx` (topo da aba Configurações › contas, só quando `canManageResidents`).
- [ ] `npx tsc --noEmit` limpo, suíte verde. Commit.

### Task 5: Versão 1.15.0
- [ ] Bump nos arquivos do padrão + CHANGELOG; suíte verde; `npm run build`. Commit.
