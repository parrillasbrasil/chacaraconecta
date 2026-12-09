# Guia de Homologação Final e Publicação Assistida — Coolify / VPS MODTRAX (Ciclo C21 · v1.0.0)

**Produto:** Chácara Conecta (`v1.0.0` · Ciclo `C21` — Produção)  
**Desenvolvedor:** MODTRAX  
**Repositório Oficial:** `https://github.com/parrillasbrasil/Chacaraconecta`  
**Escopo Definitivo:** Eventos, Chácara Pass Digital (regra única de coleção completa), Carimbos Colecionáveis 2027, Nossos Patrocinadores (1 Master + 6 Oficiais), Guia Comercial Externo, Mural de Memórias moderado, Calendário de Food Trucks, Cardápios Digitais, Pet do Chácara, Clube de Benefícios Independente, Sorteios, Enquetes e Sugestões (**zero escopo financeiro, administrativo, IA ou Chácara TV**).

---

## 1. Arquitetura de Produção

- **Container Único (Multi-stage Docker)**: Build estático Vite (`dist/`) com code splitting por rota e bundles de fornecedores servidos por Express (`server.ts`) na porta `3000` sob usuário não-root `node`.
- **Probes de Saúde (Coolify)**:
  - Liveness: `GET /api/health` → retorna `200 OK` com versão (`1.0.0`), ciclo (`C21`) e timestamp.
  - Readiness: `GET /api/ready` → valida `firebase-applet-config.json`, `dist/index.html`, ícones PWA (`pwaReady: true`) e status VAPID Web Push.
  - Metadados públicos (zero PII): `GET /api/v1/system/meta`.
- **Guardião Backend Chácara Pass**: `POST /api/v1/chacara-pass/guard` verifica ID Token Firebase via certificados públicos Google, aplica proteção anti-concorrência (`HTTP 409`) + rate limiting e fornece o relógio oficial do servidor.
- **Disparo Real Web Push**: `GET /api/v1/notifications/status` e `POST /api/v1/notifications/dispatch` (`web-push` + VAPID) com remoção automática de assinaturas expiradas (`404`/`410`).
- **Cache-Control e Segurança HTTP**:
  - `Cache-Control: public, max-age=31536000, immutable` para `/assets/*` com hash.
  - `Cache-Control: no-cache, no-store, must-revalidate` para `index.html`, `sw.js`, `sw-push.js`, `registerSW.js` e `manifest.webmanifest`.
  - Cabeçalhos `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()` e `Strict-Transport-Security` em produção.

---

## 2. Variáveis de Ambiente no Coolify

Configure no serviço Docker do Coolify (nunca versionar chaves privadas no repositório):

```env
NODE_ENV=production
PORT=3000
APP_URL=https://chacaraconecta.com.br
VITE_APP_ENV=production
VITE_APP_VERSION=1.0.0
VITE_APP_CYCLE=C21
VITE_DEFAULT_TENANT_ID=chacara-das-nascentes
VITE_ENABLE_DEMO_DATA=false

# Gerar via: npx web-push generate-vapid-keys
VAPID_PUBLIC_KEY=<sua-chave-publica-vapid>
VAPID_PRIVATE_KEY=<sua-chave-privada-vapid>
VAPID_SUBJECT=mailto:contato@modtrax.com.br
```

---

## 3. Roteiro de Publicação Assistida (Passo a Passo)

1. **Firebase Authentication**:
   - Adicionar o domínio final HTTPS de produção em *Authentication → Settings → Authorized domains*.
2. **Cloud Firestore (Rules & Índices)**:
   - `firestore.rules` já foi auditado via `npx eslint firestore.rules` (0 erros, 0 avisos) e implantado ao vivo no banco `ai-studio-e5d1df89-4156-408a-b9c0-d93b98d06ccf`.
   - Caso utilize um segundo projeto Firebase dedicado, publicar `firestore.rules` e `firestore.indexes.json` via Firebase CLI.
3. **Deploy no Coolify (VPS MODTRAX)**:
   - Conectar o repositório `https://github.com/parrillasbrasil/Chacaraconecta` (branch `main`), método **Dockerfile**.
   - Configurar as variáveis da Seção 2 e ativar HTTPS automático (Traefik / Let's Encrypt).
   - Validar `GET https://<dominio>/api/ready` retornando `"ready": true`, `"version": "1.0.0"`, `"cycle": "C21"`, `"pwaReady": true` e `"vapidPushConfigured": true`.
4. **Provisionamento Inicial da Comunidade**:
   - Acessar `/super-admin` com a conta Master (`parrillasbrasil@gmail.com`) e confirmar o tenant `chacara-das-nascentes`.
   - Em `/admin → Chácara Pass`, inicializar os **6 Eventos Oficiais da Edição 2027** (Carnaval, Saint Patrick's Day, Festa Junina, Piquete do Chácara, Halloween e Natal Encantado).
   - Em `/admin → Patrocinadores`, cadastrar o **1 Patrocinador Master** e os **6 Patrocinadores Oficiais** de 2027.
   - Em `/admin → Guia Comercial`, cadastrar os comércios e prestadores úteis do entorno.
   - Em `/admin → Mural de Memórias`, publicar os primeiros álbuns oficiais e habilitar a fila de moderação.
5. **Validação Ponta a Ponta em Dispositivos Físicos (Android & iOS)**:
   - Cadastro de morador (Nome, Lote, Celular, E-mail) → aprovação pelo Gestor Geral → acesso liberado.
   - Leitura de QR Code pela câmera nativa (`/checkin`) e pelo leitor interno → carimbo revelado e progresso atualizado (0/6 até 6/6).
   - Instalação PWA no iPhone Safari (*Adicionar à Tela de Início*) e Android Chrome, teste de App Shortcuts e teste de notificação Web Push em primeiro e segundo plano.
   - Para geração de pacote nativo Android (`.apk`/`.aab`), seguir `docs/MOBILE_PWA_CAPACITOR.md`.
