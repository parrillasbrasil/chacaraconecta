# Cadastro Público de Food Trucks — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Página pública `/cadastro-foodtruck` (sem login) onde o food truck envia nome, tipo de comida, logo e cardápio; o envio cai numa fila que só o Master aprova ou recusa.

**Architecture:** O navegador envia arquivos e dados para rotas públicas do Express, que gravam arquivos no volume do VPS (`UPLOADS_DIR/signups/...`) e o cadastro em `tenants/{tenantId}/foodTruckSubmissions/{id}` via Admin SDK (Service Account). O Master lê a fila pelo Firestore (somente leitura) e aprova/recusa por rotas autenticadas; aprovar copia os arquivos para `food/` e `menus/` e cria o `foodPartners/{partnerId}`.

**Tech Stack:** Express 4, firebase-admin 13, React 19 + react-router-dom 7, Tailwind 4, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-10-cadastro-foodtruck-design.md`

## Global Constraints

- Repo de trabalho: `C:\Users\Usuario\Desktop\projetos\chacara-github`. Criar branch `feat/cadastro-foodtruck` antes do primeiro commit (não commitar em `main`). Não fazer deploy.
- Tenant fixo da página pública: `process.env.PUBLIC_SIGNUP_TENANT_ID || 'chacara-das-nascentes'`.
- Logo: PNG/JPEG/WebP ≤ 2 MB. Cardápio: PDF ≤ 10 MB **ou** PNG/JPEG/WebP ≤ 2 MB. Tipo detectado pela assinatura binária (`looksLikePdf`, `detectImageType` de `server/menuUploads.ts`), nunca pelo Content-Type.
- Campos: `name` 2–80 chars; `category` ∈ chaves de `FOOD_PARTNER_CATEGORY_LABELS`; `categoryOther` 2–60 chars obrigatório só quando `category === 'other'`; `whatsapp` opcional, só dígitos após limpeza, 10–13 dígitos.
- O food truck **não** edita nada após enviar. Nenhuma rota pública altera um cadastro existente.
- Firestore: `foodTruckSubmissions` — `get/list` só `isTenantAdmin(tenantId)`, `write: if false` (padrão de `notices`, `firestore.rules:3196`).
- Sem Service Account (`getAdminFirestore` retorna `null`) → rotas respondem 503 `signup_unavailable` com mensagem "Cadastro temporariamente indisponível."
- Textos visíveis em português.

## Review Focus

1. **Mesmo link enviado várias vezes / robô** — rate limit por IP (5 cadastros e 20 arquivos por hora) e honeypot `website` preenchido → resposta 201 falsa sem gravar nada. Testes na Task 2.
2. **Aprovar duas vezes (duplo clique / duas abas)** — o segundo `approve` responde 409 `already_reviewed` e não cria um segundo `foodPartners`. Teste na Task 3.
3. **Cadastro referenciando arquivo que não existe ou de outro caminho** (`logoFile: "../../x"`) — rejeitado 400 `invalid_file`. Teste na Task 2.
4. **Cardápio em foto em vez de PDF** — aprovado vira `/uploads/menus/{tenant}/{partnerId}-{hash}.jpg`, servido com Content-Type de imagem, e `isValidMenuPdfPath` aceita. Testes nas Tasks 1 e 3.
5. **Celular com conexão ruim: envio do formulário falha no meio** — a página mantém os campos preenchidos e mostra o erro do servidor; arquivos órfãos não aparecem para o Master. Verificação manual na Task 5.

---

## File Structure

- Modify `server/menuUploads.ts` — leitura pública de cardápio aceita também `.png|.jpg|.webp`.
- Modify `src/domain/models.ts` — `isValidMenuPdfPath` aceita imagens; tipo `FoodTruckSubmission`; `validateFoodTruckSubmissionInput`.
- Create `server/foodTruckSignup/store.ts` — interface `SignupStore` + `FirestoreSignupStore`.
- Create `server/foodTruckSignup/routes.ts` — rotas públicas e do Master.
- Modify `server.ts` (~linha 1050) — registrar rotas.
- Modify `firestore.rules` (perto de `notices`, ~linha 3196) — bloco `foodTruckSubmissions`.
- Create `src/pages/FoodTruckSignupPage.tsx` + rota em `src/App.tsx`.
- Create `src/services/foodTruckSignupService.ts` — chamadas do navegador.
- Create `src/components/admin/FoodTruckSubmissionsPanel.tsx` + uso em `AdminGastronomyManager.tsx`.
- Tests: `src/tests/v1FoodTruckSignup.test.ts`.

---

### Task 1: Cardápio também em imagem

**Files:**
- Modify: `src/domain/models.ts:1217-1220`, `server/menuUploads.ts` (`FILE_REGEX` e GET `/uploads/menus/...`)
- Test: `src/tests/v1FoodTruckSignup.test.ts`

**Interfaces:**
- Produces: `isValidMenuPdfPath(value?: string): boolean` aceita `/uploads/menus/<id>/<nome>.(pdf|png|jpg|webp)`; GET serve imagem com `Content-Type` correto (`image/png|image/jpeg|image/webp`), PDF continua como antes.

- [ ] **Step 1: Teste falhando**

```ts
it('aceita cardápio em imagem no caminho de menus', () => {
  expect(isValidMenuPdfPath('/uploads/menus/chacara-das-nascentes/fp-x-abc.jpg')).toBe(true);
  expect(isValidMenuPdfPath('/uploads/menus/chacara-das-nascentes/fp-x-abc.exe')).toBe(false);
});
it('serve cardápio em imagem com content-type de imagem', async () => {
  // grava PNG mínimo em <tmp>/menus/chacara-das-nascentes/fp-x-0123456789abcdef.png
  const r = await fetch(`${baseUrl}/uploads/menus/chacara-das-nascentes/fp-x-0123456789abcdef.png`);
  expect(r.status).toBe(200);
  expect(r.headers.get('content-type')).toContain('image/png');
});
```
Montar o app de teste como em `src/tests/v1MenuPdfUpload.test.ts` (UPLOADS_DIR temporário, `fakeVerify`).

- [ ] **Step 2:** `npx vitest run src/tests/v1FoodTruckSignup.test.ts` → FAIL.
- [ ] **Step 3:** Ajustar regex dos dois arquivos e escolher Content-Type pela extensão; manter `Content-Disposition: inline` e o CSP `sandbox`.
- [ ] **Step 4:** Rodar o teste e `npx vitest run src/tests/v1MenuPdfUpload.test.ts` → PASS.
- [ ] **Step 5:** `git checkout -b feat/cadastro-foodtruck` e commit `feat(gastronomia): cardápio também em imagem`.

---

### Task 2: Rotas públicas de envio

**Files:**
- Create: `server/foodTruckSignup/store.ts`, `server/foodTruckSignup/routes.ts`
- Modify: `src/domain/models.ts` (tipo + validação), `server.ts` (registro, junto aos uploads ~linha 1050)
- Test: `src/tests/v1FoodTruckSignup.test.ts`

**Interfaces:**
- Produces (models.ts):
  ```ts
  export interface FoodTruckSubmissionInput {
    name: string; category: FoodPartnerCategory; categoryOther?: string;
    whatsapp?: string; logoFile: string; menuFile: string; website?: string; // honeypot
  }
  export interface FoodTruckSubmission extends Omit<FoodTruckSubmissionInput,'website'> {
    submissionId: string; tenantId: string;
    status: 'pending' | 'approved' | 'rejected';
    logoUrl: string; menuUrl: string;      // /uploads/signups/<tenant>/<file>
    createdAt: string; reviewedAt?: string; reviewedBy?: string; partnerId?: string;
  }
  export function validateFoodTruckSubmissionInput(i: FoodTruckSubmissionInput): { valid: boolean; errors: string[] };
  ```
- Produces (store.ts):
  ```ts
  export interface SignupStore {
    create(tenantId: string, s: FoodTruckSubmission): Promise<void>;
    get(tenantId: string, id: string): Promise<FoodTruckSubmission | null>;
    /** Transação: só muda se status atual === 'pending'; senão lança HttpError(409,'already_reviewed'). */
    review(tenantId: string, id: string, patch: Partial<FoodTruckSubmission>, partner?: Record<string, unknown>): Promise<void>;
  }
  export class FirestoreSignupStore implements SignupStore { constructor(db: Firestore) }
  ```
  `review` com `partner` grava `foodPartners/{partner.partnerId}` na mesma transação.
- Produces (routes.ts): `registerFoodTruckSignupRoutes(app, deps: TenantAuthDeps & { getStore: () => SignupStore | null; tenantId: string })`
  - `POST /api/v1/public/foodtruck-signup/file?kind=logo|menu` — corpo raw (pdf/png/jpeg/webp). Grava `UPLOADS_DIR/signups/<tenant>/signup-<sha256 20 hex>.<ext>` → `201 { ok, file }` (só o nome).
  - `POST /api/v1/public/foodtruck-signup` — JSON `FoodTruckSubmissionInput` → `201 { ok: true }`.
  - `GET /uploads/signups/:tenantId/:file` — mesmo padrão seguro de `/uploads/menus`.
  - `submissionId` = `fts-<Date.now base36>-<4 bytes hex>`.

- [ ] **Step 1: Testes falhando** (store em memória no teste, como `MemoryStore` de `v1NoticeEngine.test.ts`):
  - `envia logo e cardápio e cria cadastro pendente` → store contém 1 item `status:'pending'`, `logoUrl` começa com `/uploads/signups/chacara-das-nascentes/`.
  - `kind=logo com PDF` → 415; `menu` PDF de 10 MB+1 → 413; imagem 2 MB+1 → 413.
  - `logoFile: '../../x.png'` ou arquivo inexistente → 400 `invalid_file`.
  - `category:'other'` sem `categoryOther` → 400; `whatsapp:'abc'` → 400.
  - honeypot `website:'x'` → 201 e store vazio.
  - 6º cadastro do mesmo IP na hora → 429; 21º arquivo → 429.
  - `getStore` retornando `null` → 503 `signup_unavailable`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar models, store e routes; registrar em `server.ts` com `getStore: () => noticeDb ? new FirestoreSignupStore(noticeDb) : null` e `tenantId` do env. O 413 usa o mesmo `ErrorRequestHandler` de `menuUploads.ts`. Rotas públicas não chamam `authorizeTenantRole`.
- [ ] **Step 4:** Rodar → PASS; `npm run lint` sem erros.
- [ ] **Step 5:** Commit `feat(gastronomia): rotas públicas de cadastro de food truck`.

---

### Task 3: Aprovar / recusar (somente Master)

**Files:**
- Modify: `server/foodTruckSignup/routes.ts`, `firestore.rules`
- Test: `src/tests/v1FoodTruckSignup.test.ts`

**Interfaces:**
- Consumes: `SignupStore`, `authorizeTenantRole` (exigir `user.isMaster`, como `registerNoticeImageRoutes`).
- Produces:
  - `POST /api/v1/foodtruck-submissions/:id/approve?tenantId=` → `200 { ok, partnerId }`. Copia logo para `food/<tenant>/food-<hash>.<ext>` (formato aceito por `registerFoodLogoRoutes`) e cardápio para `menus/<tenant>/<partnerId>-<hash16>.<ext>`; cria `foodPartners/<partnerId>` com `partnerId = fp-<slug(name, 40)>-<4 hex>`, `category`, `description` = `categoryOther` ou `"<label> no Chácara Conecta."` (≥ 5 chars), `coverImage`, `menuPdfUrl`, `whatsapp`, `allergenDisclaimer` = o `DEFAULT_DISCLAIMER` de `AdminGastronomyManager.tsx:85` (mover para `models.ts` e exportar), `status:'active'`, `servingToday:false`, `eventIds:[]`, `ownerId` = uid do Master, `createdAt/updatedAt` = `FieldValue.serverTimestamp()`.
  - `POST /api/v1/foodtruck-submissions/:id/reject?tenantId=` → `200 { ok }`; status `rejected` e apaga os arquivos de `signups/`.
  - Regras: `match /foodTruckSubmissions/{id} { allow get, list: if isValidId(tenantId) && isTenantAdmin(tenantId); allow write: if false; }`.

- [ ] **Step 1: Testes falhando:**
  - sem token → 401; token de não-Master → 403.
  - aprovar cria partner com `coverImage` começando com `/uploads/food/` e `menuPdfUrl` válido por `isValidMenuPdfPath`; status vira `approved`.
  - aprovar de novo → 409 `already_reviewed` e só 1 partner existe.
  - recusar → `rejected` e `GET` do arquivo em `/uploads/signups/...` → 404.
  - partner gerado passa em `validateFoodPartnerInput`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar; adicionar bloco nas regras.
- [ ] **Step 4:** Rodar → PASS; `npm test` inteiro → PASS.
- [ ] **Step 5:** Commit `feat(gastronomia): aprovação de cadastros de food truck pelo Master`.

---

### Task 4: Página pública `/cadastro-foodtruck`

**Files:**
- Create: `src/pages/FoodTruckSignupPage.tsx`, `src/services/foodTruckSignupService.ts`
- Modify: `src/App.tsx` (rota antes de `path="*"`, **fora** de `AccessGate`)

**Interfaces:**
- Produces: `uploadSignupFile(kind: 'logo'|'menu', file: File): Promise<string>` e `submitFoodTruckSignup(input: FoodTruckSubmissionInput): Promise<void>`. Erros lançam `Error` com a mensagem `error` do servidor.

- [ ] **Step 1:** Implementar a página no visual do app (cores `#0B3B5A`/`#2F7D24`, `font-editorial`): logo do Chácara Conecta, título "Cadastre seu Food Truck", campos Nome do negócio, Tipo de comida (select de `FOOD_PARTNER_CATEGORY_LABELS`; "Outro" mostra campo "Qual?"), Logo, Cardápio (PDF ou foto), WhatsApp (opcional), campo `website` escondido (honeypot, `tabIndex={-1}`, `autoComplete="off"`). Validar tamanho/tipo no navegador antes de enviar. Botão desabilitado enquanto envia. Sucesso: "Recebido! Seu cadastro será analisado pela administração do Chácara Conecta." Falha: mantém os campos e mostra o erro.
- [ ] **Step 2:** `npm run lint` e `npm run build` → sem erros.
- [ ] **Step 3:** Commit `feat(gastronomia): página pública de cadastro de food truck`.

---

### Task 5: "Cadastros recebidos" no painel do Master

**Files:**
- Create: `src/components/admin/FoodTruckSubmissionsPanel.tsx`
- Modify: `src/components/admin/AdminGastronomyManager.tsx` (renderizar o painel acima da lista de estabelecimentos; após aprovar, recarregar a lista de partners), `src/services/foodTruckSignupService.ts`

**Interfaces:**
- Produces: `listPendingSubmissions(tenantId): Promise<FoodTruckSubmission[]>` (Firestore client, `where('status','==','pending')`, ordenado por `createdAt` no cliente), `approveSubmission(tenantId, id): Promise<string>`, `rejectSubmission(tenantId, id): Promise<void>` (Bearer token como `uploadMenuPdfToServer`).

- [ ] **Step 1:** Painel: título "Cadastros recebidos (N)", botão "Copiar link de cadastro" (copia `${location.origin}/cadastro-foodtruck`), cards com logo, nome, tipo, WhatsApp (link `wa.me`), link "Ver cardápio", botões **Aprovar** e **Recusar** (Recusar pede confirmação inline, sem `window.confirm`). Sem pendentes: "Nenhum cadastro aguardando aprovação." Só aparece para o Master.
- [ ] **Step 2:** `npm run lint`, `npm run build`, `npm test` → OK.
- [ ] **Step 3: Verificação manual** (`npm run dev` com Service Account local): enviar um cadastro pelo celular/aba anônima, ver no painel, aprovar, conferir o food truck no app do morador com logo e "Ver cardápio"; recusar outro e conferir que sumiu. Simular falha (servidor parado) no envio e conferir que os campos ficam preenchidos.
- [ ] **Step 4:** Atualizar `CHANGELOG.md` (nova versão 1.9.0) e commit `feat(gastronomia): fila de cadastros de food truck no painel do Master`.

---

## Depois do código (fora do plano, feito pelo usuário)
- Publicar `firestore.rules` e garantir `FIREBASE_SERVICE_ACCOUNT_JSON` no Coolify (sem ela o cadastro fica indisponível).
