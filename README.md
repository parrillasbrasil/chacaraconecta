# Chácara Conecta

> **Conectando pessoas. Fortalecendo nossa comunidade.**  
> Desenvolvido por **MODTRAX** | Versão `1.4.0` (Ciclo `C25` — Academia Conecta & Portal do Personal Trainer Concluídos)

Plataforma digital multi-tenant — iniciativa particular e independente de moradores — voltada a **eventos, gastronomia, entretenimento, divulgação comercial, relacionamento comunitário e bem-estar (Academia Conecta)**, concebida inicialmente para o bairro planejado **Chácara das Nascentes** com arquitetura **SaaS Multi-Tenant** desde sua fundação.

Repositório oficial de referência: `https://github.com/parrillasbrasil/Chacaraconecta`

---

## 1. Ambientes Integrados (Roadmap C00–C25)

A aplicação disponibiliza cinco ambientes integrados por rotas e permissões com code splitting por rota (`React.lazy`) e distribuição PWA/Capacitor *(Chácara TV e módulos administrativos/financeiros permanecem fora de escopo)*:

1. **Aplicativo dos Moradores (`/`)**: Interface mobile-first (Android & iPhone PWA com App Shortcuts, atualização ativa de Service Worker e ergonomia mobile — C20) e responsiva para desktop, com cadastro simplificado (Nome, Lote, Celular e E-mail) com aprovação obrigatória, **Calendário Anual & Programação**, **Chácara Pass Digital ilustrado com carimbos colecionáveis, leitor de QR Code e regra única de coleção completa (C14)**, **Academia Conecta com catálogo de equipamentos, busca, filtros por categoria e grupo muscular, vídeos demonstrativos verificados, favoritos privados, leitura direta via QR Code físico `/academia/equipamento/:equipmentId` (C22), Guia de Personal Trainers e Modalidades A/B/C (C23), Meus Treinos, Prescrições Profissionais Versionadas, Modo de Execução Guiada com recuperação automática de sessão interrompida, Comunicação Privada por ficha e Termos Versionados (C24), além de Minha Evolução baseada exclusivamente em dados reais, Histórico & Exportação LGPD JSON/CSV, exclusão pelo titular e Notificações Discretas com prévia neutra (C25)**, **Nossos Patrocinadores (1 Master + 6 Oficiais — C15)**, **Guia Comercial Externo curado (C16)**, **Mural de Memórias moderado (C17)**, **Clube de Benefícios Independente**, **Central Gastronômica e Calendário de Food Trucks**, **Pet do Chácara**, **Sorteios e Enquetes**, **Sugestões** e **Central de Notificações com opt-in real Web Push (`PushManager` + `/sw-push.js`)**.
2. **Painel Administrativo (`/admin`)**: Dashboard operacional (zero escopo financeiro), gestão dos **3 perfis oficiais** (`Morador`, `Gestor geral`, `Gestor agenda trucks`), **Eventos & QR Codes exclusivos (PNG/SVG/impressão)**, **Painel Chácara Pass**, **Academia Conecta Master (equipamentos, categorias, grupos musculares, validação de vídeos demonstrativos, etiquetas QR Code individuais/em lote — C22, verificação manual CREF — C23, gestão de minutas versionadas de termos — C24.5 e Indicadores Agregados k-Anônimos + Auditoria Imutável sem acesso a dados privados de treinos — C25.5)**, **Central de Comunicação com disparo real Web Push**, **Gastronomia & Agenda de Food Trucks**, **Patrocinadores (C15)**, **Guia Comercial Externo (C16)**, **Mural de Memórias (C17)**, **Sorteios/Enquetes** e **Indicadores Operacionais + Auditoria Imutável**.
3. **Portal dos Parceiros (`/parceiros`)**: Ambiente dedicado aos estabelecimentos gastronômicos e parceiros comerciais.
4. **Super Admin MODTRAX (`/super-admin`)**: Console de governança multi-tenant com provisionamento no Cloud Firestore (`/tenants/{tenantId}`), telemetria do backend (`/api/health` e `/api/ready`), catálogo de entidades (54 coleções) e roadmap evolutivo C00–C25.
5. **Portal Exclusivo do Personal Trainer (`/academia/personal/login` e `/academia/personal` — C23, C24 e C25 concluídos):** Ambiente profissional integrado à mesma autenticação Firebase do morador aprovado com validação autoritativa no backend (`POST /api/v1/gym/personal/verify-session`) e CREF verificado manualmente pelo Master, alternância *Área do Morador ↔ Portal Profissional*, gestão bilateral de alunos (C23), Dashboard Profissional completo, prescrições individualizadas versionadas (zero IA), Biblioteca Privada de Modelos, Agenda Privada (sem reserva física da academia), Comunicação Privada vinculada às fichas (C24) e Evolução de Alunos Autorizados + Central de Notificações (C25).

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

# Executar suíte de testes automatizados (Vitest — 100 testes)
npm test

# Gerar build de produção
npm run build
```

---

## 4. Documentação Adicional

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Estratégia Multi-Tenant, Modelagem Firestore, LGPD e Arquitetura Academia Conecta / Portal do Personal Trainer.
- [`docs/MOBILE_PWA_CAPACITOR.md`](docs/MOBILE_PWA_CAPACITOR.md) — Guia PWA, iOS Safari 16.4+ e Capacitor Android.
- [`docs/DEPLOY_COOLIFY_MODTRAX.md`](docs/DEPLOY_COOLIFY_MODTRAX.md) — Runbook de implantação Coolify / VPS MODTRAX.
- [`PROJECT_STATUS.md`](PROJECT_STATUS.md) — Status detalhado das entregas C00–C22 e roadmap oficial C22–C25.
- [`CHANGELOG.md`](CHANGELOG.md) — Histórico de versões.

---

*Desenvolvido por MODTRAX | Versão 1.4.0*
