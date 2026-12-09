# Status do Projeto — CHÁCARA CONECTA (MODTRAX)

**Versão Atual:** `1.0.0` | **Ciclo Atual:** `C21` (**Expansão Completa Homologada — Pronto para Produção**)

---

## 1. Diretriz Permanente de Escopo

O **Chácara Conecta** é exclusivamente uma plataforma voltada a **eventos, gastronomia, entretenimento, divulgação comercial e relacionamento comunitário** (Chácara Pass Digital, calendário de food trucks, cardápios digitais, Clube de Benefícios, Pet do Chácara, sorteios gratuitos, enquetes e sugestões). Não é um sistema administrativo da Chácara das Nascentes.

- **Exclusão definitiva do escopo administrativo e financeiro:** não implementar prestação de contas, gestão financeira, gestão de contratos de patrocínio, controle de contrapartidas comerciais, inteligência artificial, classificados, achados e perdidos, grupos sociais/esportivos, confrarias, feiras/exposições, reservas de espaços comuns, portaria, câmeras, manutenção, multas, cobranças associativas, denúncias administrativas ou Chácara TV.
- **Perfis de cadastro mantidos em 3 tipos oficiais:** `Morador`, `Gestor geral` e `Gestor agenda trucks`.

---

## 2. Roadmap Original Concluído (C00–C13)

| Ciclo | Escopo Entregue | Status |
| :--- | :--- | :--- |
| **C00** | Fundação, arquitetura multi-tenant e identidade visual | **CONCLUÍDO** |
| **C01** | Autenticação, cadastros (3 tipos), multi-tenancy e permissões | **CONCLUÍDO** |
| **C02** | Gestão de eventos e calendário | **CONCLUÍDO** |
| **C04** | Aplicativo dos moradores (integração real com Cloud Firestore) | **CONCLUÍDO** |
| **C05** | Comunicação oficial e notificações | **CONCLUÍDO** |
| **C06** | Food Trucks e cardápios | **CONCLUÍDO** |
| **C07** | Patrocinadores e parceiros | **CONCLUÍDO** |
| **C08** | Participação comunitária, Calendário de Food Trucks & Pet do Chácara | **CONCLUÍDO** |
| **C09** | Chácara Pass Digital, QR Code por evento, Edição 2027 e Clube de Benefícios | **CONCLUÍDO** |
| **C10** | Sorteios comunitários auditáveis (`crypto.getRandomValues`) e Enquetes com voto único anônimo | **CONCLUÍDO** |
| **C11** | Indicadores operacionais (zero financeiro), Auditoria imutável e Governança de segurança | **CONCLUÍDO** |
| **C12** | Empacotamento Android (Capacitor `br.com.modtrax.chacaraconecta`) e validação iOS/PWA | **CONCLUÍDO** |
| **C13** | Homologação e implantação Coolify / VPS MODTRAX (`Dockerfile` não-root, `/api/ready`, headers HTTP) | **CONCLUÍDO** |

---

## 3. Roadmap de Expansão Revisado (C14–C21)

| Ciclo | Escopo | Status |
| :--- | :--- | :--- |
| **C14** | Segurança, Chácara Pass Digital (regra única de coleção completa), Carimbos, Auditoria Real de Notificações Web Push e Homologação | **CONCLUÍDO** |
| **C15** | Divulgação simplificada dos Patrocinadores (6 Oficiais + 1 Master, sem contratos/contrapartidas/valores) | **CONCLUÍDO** |
| **C16** | Guia Comercial Externo (catálogo curado de comércios e serviços externos próximos ao bairro, sem classificados) | **CONCLUÍDO** |
| **C17** | Mural de Memórias e Melhorias de Engajamento Comunitário | **CONCLUÍDO** |
| **C18** | *Cancelado definitivamente (fora de escopo do produto)* | **CANCELADO** |
| **C19** | *Cancelado definitivamente (fora de escopo do produto)* | **CANCELADO** |
| **C20** | Evolução de Experiência, Performance e Distribuição Mobile/PWA | **CONCLUÍDO** |
| **C21** | Homologação Final da Expansão e Publicação Assistida | **CONCLUÍDO (PRODUÇÃO)** |

---

## 4. Verificação Técnica Final (Release `v1.0.0` — Ciclo C21)

- **Cloud Firestore Rules (`firestore.rules`)**: Endurecidas de ponta a ponta (multi-tenant, Chácara Pass atômico com `request.time`, regra única de coleção completa, Patrocinadores C15, Guia Comercial Externo C16, Mural de Memórias moderado e curtidas atômicas C17), validadas via `@firebase/eslint-plugin-security-rules` (0 erros, 0 avisos) e implantadas ao vivo no Firebase.
- **Testes Automatizados (`npm test`)**: 80 testes Vitest em 7 suítes (`firestore.rules.test.ts` + `c14` + `c15` + `c16` + `c17` + `c20` + `c21`), cobrindo isolamento multi-tenant, RBAC, Chácara Pass, patrocinadores, guia comercial, mural de memórias, PWA/performance, sanitização de URLs externas, Dockerfile e ausência de módulos fora de escopo.
- **Performance & Distribuição Mobile/PWA**: Code splitting por rota (`React.lazy` + `Suspense`), vendor chunking, lazy loading de imagens com prioridade LCP, Web App Manifest com App Shortcuts, Workbox `runtimeCaching`, fluxo ativo de atualização de Service Worker (`PWAUpdatePrompt`), `Cache-Control` otimizado no servidor e empacotamento Android Capacitor pronto (`br.com.modtrax.chacaraconecta`).
- **Build, Tipagem & Publicação Assistida**: `tsc --noEmit` e `vite build` limpos; roteiro completo de publicação em produção disponível em `docs/DEPLOY_COOLIFY_MODTRAX.md` e `docs/MOBILE_PWA_CAPACITOR.md`.
