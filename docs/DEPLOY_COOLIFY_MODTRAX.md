# Guia Oficial de Produção e Migração Firebase — Coolify / VPS MODTRAX (v1.3.0 · Ciclo C24)

**Produto:** Chácara Conecta (`v1.3.0` · Ciclo `C24` — Produção)  
**Desenvolvedor:** MODTRAX  
**Repositório Oficial:** `https://github.com/parrillasbrasil/Chacaraconecta`  
**Projeto Firebase Exclusivo:** `chacaraconecta` · Banco `(default)` · Região `southamerica-east1` (São Paulo) · Plano Spark  
**Domínios Oficiais:** `https://chacaraconecta.com.br` e `https://www.chacaraconecta.com.br`

---

## 1. Arquitetura de Produção (Zero Dependência do AI Studio)

- **Container Único Multi-stage (`node:22-alpine`)**:
  - Estágio `builder`: recebe exclusivamente as variáveis públicas `VITE_*` via `ARG` e compila `dist/`.
  - Estágio `runner`: executa como usuário não-root `node`, escuta em `0.0.0.0:3000`, expõe apenas a porta interna `3000` (sem publicação de porta no host; Traefik faz o proxy HTTPS) e **não inclui** `firebase-applet-config.json` nem credenciais privadas na imagem.
- **Política Fail-Closed em Produção**:
  - Frontend (`src/services/firebaseConfig.ts`): exige `VITE_FIREBASE_*` completas em produção, bloqueia o projeto legado compartilhado (`gen-lang-client-0444441608`) e nunca recorre silenciosamente ao ambiente anterior.
  - Backend (`server.ts`): exige `FIREBASE_PROJECT_ID` via variável de runtime em produção; caso ausente, `GET /api/ready` retorna `HTTP 503` com diagnóstico explícito.
  - Dados demonstrativos: **estritamente desativados** em produção (`VITE_ENABLE_DEMO_DATA=false` e trava automática em `NODE_ENV=production` / `import.meta.env.PROD`).
- **Probes Coolify**:
  - Liveness: `GET /api/health`
  - Readiness (Healthcheck Coolify): `GET /api/ready` → retorna `200 OK` somente com `ready: true`, `firebaseConfigured: true` (`chacaraconecta`), `distReady: true`, `pwaReady: true`.
- **Autorização Backend**:
  - Validação criptográfica RS256 de Firebase ID Tokens via certificados públicos do Google (compatível com Plano Spark, sem necessidade de Service Account em runtime).
  - `POST /api/v1/chacara-pass/guard`: validação de token, `email_verified`, rate limit e trava anti-concorrência (`HTTP 409`).
  - `POST /api/v1/notifications/dispatch`: validação de token, `email_verified` e checagem autoritativa de papel administrativo (`super_admin_modtrax`, `community_admin`, `communication_manager` ou Master) no Firestore antes do disparo Web Push (VAPID).
  - `POST /api/v1/gym/personal/verify-session`: validação autoritativa de membership aprovado + CREF verificado + aprovação Master no Firestore.

---

## 2. Publicação das Regras e Índices no Projeto `chacaraconecta`

Execute localmente em sua estação autenticada no Firebase CLI (o projeto antigo `gen-lang-client-0444441608` **não** é alterado):

```bash
firebase login
firebase use chacaraconecta
firebase deploy --only firestore:rules,firestore:indexes --project chacaraconecta
```

---

## 3. Variáveis de Ambiente no Coolify

Configure em **Environment Variables** do recurso no Coolify:

### A. Buildtime (marcar **Build Variable** — públicas)
```env
VITE_APP_ENV=production
VITE_APP_VERSION=1.3.0
VITE_APP_CYCLE=C24
VITE_DEFAULT_TENANT_ID=chacara-das-nascentes
VITE_ENABLE_DEMO_DATA=false
VITE_FIREBASE_API_KEY=<SUA_API_KEY_PUBLICA_DO_CHACARACONECTA>
VITE_FIREBASE_AUTH_DOMAIN=chacaraconecta.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=chacaraconecta
VITE_FIREBASE_STORAGE_BUCKET=chacaraconecta.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=787577647272
VITE_FIREBASE_APP_ID=1:787577647272:web:13e3d6d0195fd5e279129d
VITE_FIREBASE_MEASUREMENT_ID=G-82BQY5MX7Y
VITE_FIREBASE_DATABASE_ID=(default)
```

### B. Runtime (desmarcar **Build Variable** — exclusivas do servidor)
```env
NODE_ENV=production
PORT=3000
APP_URL=https://chacaraconecta.com.br
FIREBASE_PROJECT_ID=chacaraconecta
FIREBASE_DATABASE_ID=(default)
VAPID_PUBLIC_KEY=<CHAVE_PUBLICA_VAPID>
VAPID_PRIVATE_KEY=<CHAVE_PRIVADA_VAPID>
VAPID_SUBJECT=mailto:contato@modtrax.com.br
```

> Para gerar o par VAPID localmente: `npx web-push generate-vapid-keys`.

### C. Central de Avisos e arquivos enviados (v1)

```env
# Service Account do projeto chacaraconecta (JSON inteiro ou Base64) — Runtime, NUNCA Build Variable
FIREBASE_SERVICE_ACCOUNT_JSON=<JSON_DA_CONTA_DE_SERVICO>
UPLOADS_DIR=/app/data/uploads
```

1. Firebase Console → Configurações do projeto → **Contas de serviço** → **Gerar nova chave privada**.
2. Cole o conteúdo no Coolify como variável de runtime e marque como secreta. Não salve o arquivo no repositório.
3. Sem essa variável o app funciona normalmente, mas a Central de Avisos fica indisponível (o painel mostra o motivo e `/api/ready` informa `noticeCenterConfigured: false`).
4. `APP_URL` precisa ser HTTPS para as imagens dos avisos aparecerem nas notificações Push.

### D. Volume persistente (obrigatório)

Monte um volume em **`/app/data`** no Coolify (Storages → Volume). Ele guarda os cardápios em PDF e as imagens dos avisos. **Inclua esse volume na rotina de backup**; sem volume, os arquivos somem a cada redeploy.

### E. Índices novos

Antes de usar a Central de Avisos, publique os índices (inclui índices de *collection group* usados pelo agendador):

```bash
firebase deploy --only firestore:rules,firestore:indexes --project chacaraconecta
```

O agendador roda dentro do container (verificação a cada 30 s e imediatamente após cada reinício). Mantenha **uma única instância** do container; o controle por lease impede envios duplicados se duas instâncias coexistirem por alguns segundos durante o deploy.

---

## 4. Inicialização Segura do Tenant e do Primeiro Master

1. No Console do Firebase (`chacaraconecta → Authentication → Settings → Authorized domains`), confirmar `chacaraconecta.com.br` e `www.chacaraconecta.com.br`.
2. Realizar o deploy manual no Coolify (branch `main`, Build Pack `Dockerfile`, Healthcheck `/api/ready`).
3. Validar `GET https://chacaraconecta.com.br/api/ready`.
4. Acessar `https://chacaraconecta.com.br`, autenticar com a conta Master verificada (`parrillasbrasil@gmail.com`) via Google ou E-mail/Senha (com verificação de e-mail obrigatória) e concluir o cadastro inicial na comunidade **Chácara das Nascentes** (idempotente — nunca duplica registros, nunca cria senhas padrão e nunca insere dados demonstrativos).
5. Opcionalmente, usar o script local idempotente `scripts/init-production-tenant.mjs` para pré-inicializar tenant, edição 2027, configurações institucionais e documento `/admins/{MASTER_UID}` via CLI autenticado.

---

## 5. Procedimento de Rollback

O projeto anterior (`gen-lang-client-0444441608`) permanece intocado. Em caso de necessidade:
1. No Coolify, reverter o commit na branch `main` ou restaurar o conjunto anterior de variáveis.
2. Acionar redeploy manual e confirmar `GET /api/ready` retornando `200 OK`.
