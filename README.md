# Chácara Conecta

> **Conectando pessoas. Fortalecendo nossa comunidade.**  
> Desenvolvido por **MODTRAX** | Versão `1.0.0` (Ciclo `C21` — Produção)

Plataforma digital multi-tenant voltada a **eventos, gastronomia, entretenimento, divulgação comercial e relacionamento comunitário**, concebida inicialmente para o bairro planejado **Chácara das Nascentes** com arquitetura **SaaS Multi-Tenant** desde sua fundação.

Repositório oficial de referência: `https://github.com/parrillasbrasil/Chacaraconecta`

---

## 1. Ambientes Integrados (Roadmap Completo C00–C21)

A aplicação disponibiliza quatro ambientes integrados por rotas e permissões com code splitting por rota (`React.lazy`) e distribuição PWA/Capacitor *(Chácara TV e módulos administrativos/financeiros permanecem fora de escopo)*:

1. **Aplicativo dos Moradores (`/`)**: Interface mobile-first (Android & iPhone PWA com App Shortcuts, atualização ativa de Service Worker e ergonomia mobile — C20) e responsiva para desktop, com cadastro simplificado (Nome, Lote, Celular e E-mail) com aprovação obrigatória, **Calendário Anual & Programação**, **Chácara Pass Digital ilustrado com carimbos colecionáveis, leitor de QR Code e regra única de coleção completa (C14)**, **Nossos Patrocinadores (1 Master + 6 Oficiais com banners promocionais e links clicáveis — C15)**, **Guia Comercial Externo curado com busca, categorias, filtro de delivery e contatos diretos (C16)**, **Mural de Memórias moderado com álbuns por evento, curtidas atômicas, Lightbox, envio de fotos pelo morador e resumo pessoal de participação sem ranking (C17)**, **Clube de Benefícios Independente**, **Central Gastronômica e Calendário de Food Trucks**, **Pet do Chácara**, **Sorteios e Enquetes**, **Sugestões** e **Central de Notificações com opt-in real Web Push (`PushManager` + `/sw-push.js`)**.
2. **Painel Administrativo (`/admin`)**: Dashboard operacional (zero escopo financeiro), gestão dos **3 perfis oficiais** (`Morador`, `Gestor geral`, `Gestor agenda trucks`), **Eventos & QR Codes exclusivos (PNG/SVG/impressão)**, **Painel Chácara Pass (eventos oficiais auditados, elegíveis de coleção completa, entrega sem duplicidade e CSV)**, **Central de Comunicação com disparo real Web Push (`/api/v1/notifications/dispatch`) e auditoria de tokens**, **Gastronomia & Agenda de Food Trucks**, **Divulgação Simplificada dos Patrocinadores (C15)**, **Guia Comercial Externo (C16)**, **Mural de Memórias com Álbuns e Fila de Moderação (C17)**, **Sorteios/Enquetes** e **Indicadores Operacionais + Auditoria Imutável**.
3. **Portal dos Parceiros (`/parceiros`)**: Ambiente dedicado aos estabelecimentos gastronômicos e parceiros comerciais.
4. **Super Admin MODTRAX (`/super-admin`)**: Console de governança multi-tenant com provisionamento no Cloud Firestore (`/tenants/{tenantId}`), telemetria do backend (`/api/health` e `/api/ready`), catálogo de entidades e roadmap evolutivo C00–C21.

---

## 2. Stack Tecnológica

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Lucide Icons.
- **Backend & Segurança:** Node.js + Express (`server.ts`), `web-push` (VAPID), Firebase Authentication, Cloud Firestore com Security Rules Zero-Trust auditadas via `@firebase/eslint-plugin-security-rules`.
- **PWA & Mobile:** `vite-plugin-pwa` (Workbox Service Worker + `/sw-push.js` + Web App Manifest) e configuração estrutural para Capacitor Android (`br.com.modtrax.chacaraconecta`).
- **Infraestrutura:** Dockerfile multi-stage não-root e `docker-compose.yml` com healthcheck integrado para deploy em Coolify / VPS MODTRAX.

---

## 3. Execução Local e Testes

```bash
# Instalar dependências
npm install

# Executar servidor full-stack (Express + Vite na porta 3000)
npm run dev

# Verificar tipagem TypeScript
npm run lint

# Auditar regras de segurança do Cloud Firestore via ESLint
npx eslint firestore.rules

# Executar suíte de testes automatizados (Vitest — 53 testes)
npm test

# Gerar build de produção
npm run build
```

---

## 4. Documentação Adicional

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Estratégia Multi-Tenant, Modelagem Firestore e LGPD.
- [`docs/MOBILE_PWA_CAPACITOR.md`](docs/MOBILE_PWA_CAPACITOR.md) — Guia PWA, iOS Safari 16.4+ e Capacitor Android.
- [`docs/DEPLOY_COOLIFY_MODTRAX.md`](docs/DEPLOY_COOLIFY_MODTRAX.md) — Runbook de implantação Coolify / VPS MODTRAX.
- [`PROJECT_STATUS.md`](PROJECT_STATUS.md) — Status detalhado das entregas C00–C14 e roadmap de expansão C14–C21.
- [`CHANGELOG.md`](CHANGELOG.md) — Histórico de versões.

---

*Desenvolvido por MODTRAX | Versão 0.2.0*
