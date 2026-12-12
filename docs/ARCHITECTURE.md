# Arquitetura Multi-Tenant, RBAC e Segurança LGPD — CHÁCARA CONECTA

**Desenvolvido por:** MODTRAX | **Versão:** 1.3.0 | **Ciclo Atual:** C24 (Academia Conecta & Portal do Personal Trainer)

---

## 1. Visão Arquitetural e Estratégia Multi-Tenant

O **Chácara Conecta** foi projetado desde sua fundação (Ciclo C00) como uma plataforma SaaS multi-tenant — iniciativa particular e independente de moradores — voltada a eventos, gastronomia, entretenimento, divulgação comercial, relacionamento comunitário e bem-estar (**Academia Conecta**), tendo a **Chácara das Nascentes** como tenant inaugural (`tenantId: "chacara-das-nascentes"`).

### Estratégia de Isolamento Multi-Tenant ("Silo Lógico Hierárquico")

1. **Hierarquia por Subcoleções de Tenant:**
   Todos os recursos comunitários residem sob `/tenants/{tenantId}/...` (eventos, programações, confirmações, comunicados, assinaturas push, sugestões, preferências, food trucks e cardápios, patrocinadores C15, guia comercial externo C16, mural de memórias C17, Chácara Pass C14, sorteios/enquetes C10, auditoria operacional C11 e Academia Conecta C22+).
2. **Proibição de Confiança no `tenantId` ou Permissões do Cliente:**
   Nenhuma operação de leitura ou escrita confia apenas em dados enviados pelo frontend. O acesso depende de verificação nas **Cloud Firestore Security Rules** e em rotas backend protegidas por **Firebase ID Token** validando `/tenants/{tenantId}/memberships/{request.auth.uid}` com `status == "approved"` e papel/capacidade compatível.
3. **Customização por Tenant:**
   Cada registro em `/tenants/{tenantId}` define nome próprio, slug, slogan, paleta cromática (`primaryColor`, `secondaryColor`, `accentColor`), módulos ativos e configurações independentes.

---

## 2. Governança de Perfis (3 Perfis Oficiais de Cadastro)

Mantendo a decisão permanente da plataforma (Ciclo C08 em diante), existem exatamente **3 tipos oficiais de cadastro**, sem escopo financeiro, administrativo ou Chácara TV:

| Perfil Oficial | Papel Interno (`UserRole`) | Escopo de Atuação | Acesso a PII (LGPD) |
| :--- | :--- | :--- | :--- |
| **Morador** | `resident` | Acesso ao App dos Moradores, Chácara Pass, Guia Comercial, Mural de Memórias e Academia Conecta (após aprovação cadastral) | Apenas próprios dados |
| **Gestor geral** | `community_admin` (e `super_admin_modtrax`) | Aprovação de moradores, eventos, comunicação, patrocinadores, guia comercial, moderação do mural, Academia Conecta Master e auditoria operacional | Validação cadastral e auditoria (sem acesso indiscriminado a fichas/mensagens privadas da academia) |
| **Gestor agenda trucks** | `food_schedule_manager` | Gestão operacional do calendário de Food Trucks e agenda gastronômica | Não |

---

## 3. Segurança e Conformidade LGPD (Lei nº 13.709/2018)

1. **Minimização de Dados:** Cadastro simplificado de morador (Nome, Lote, Celular e E-mail), sem solicitação de CPF, RG ou documentos pessoais.
2. **Split Collection (Isolamento de PII):**
   - `/users/{userId}` armazena apenas metadados não sensíveis.
   - `/tenants/{tenantId}/residentsPrivate/{userId}` armazena dados residenciais privados com acesso restrito a `isOwner(userId) || isTenantAdmin(tenantId)`.
   - Dados privados da Academia Conecta (`gymEquipmentFavorites`, `gymResidentProfiles`, `gymWorkoutPlans`, `gymWorkoutTemplates`, `gymWorkoutSessions`, `gymProfessionalAgenda` e `gymWorkoutMessages`) possuem controle estrito por titularidade e vínculo bilateral autorizado.
3. **Prevenção de Autoaprovação:** Ao se cadastrar, o usuário só pode criar seu vínculo com `role == 'resident'` e `status == 'pending_approval'`. Nenhuma permissão administrativa ou capacidade profissional (CREF) pode ser autoconcedida pelo frontend.

---

## 4. Arquitetura Mobile (PWA iOS + Android Capacitor)

- **iPhone / iOS (PWA Standalone):** Web App Manifest completo (`display: standalone`), App Shortcuts (C20), ícones PNG (`180x180`, `192x192`, `512x512` e `maskable`), Service Worker Workbox + Web Push (`/sw-push.js`) e fluxo orientado para "Adicionar à Tela de Início" no Safari.
- **Android (Capacitor):** Estruturado em `capacitor.config.json` sob o identificador `br.com.modtrax.chacaraconecta`, respeitando áreas seguras (`safe-area-inset`).

---

## 4B. Central de Avisos, Benefícios, Guia e Uploads (v1)

| Coleção (`/tenants/{tenantId}/…`) | Escrita | Leitura |
| :--- | :--- | :--- |
| `notices/{noticeId}` e `notices/{id}/deliveries/{userId}` | Somente backend (Admin SDK) | Master |
| `inboxNotifications/{noticeId_userId}` | Backend cria; destinatário só marca `read`/`readAt` | Destinatário |
| `noticeCategories/{categoryId}` | Master | Moradores aprovados |
| `noticePreferences/{userId}` | Titular | Titular |
| `benefitPartners/{benefitId}` | Master | Moradores aprovados |
| `commercialGuide/{businessId}` (+ `section`, `listingType`) | Morador aprovado (próprios) e gestores | Moradores aprovados |

- **Fluxo de envio:** o painel salva o rascunho pela API → estima destinatários → Master confirma → o aviso fica `scheduled` → o agendador do backend reivindica com lease, cria a notificação interna (ID determinístico) e envia o Push, registrando cada entrega antes do envio (no máximo uma vez) → `sent` com estatísticas. Falhas gerais são reprogramadas até 3 tentativas; leases vencidos são retomados após reinício.
- **Arquivos:** cardápios (`/uploads/menus/…`) e imagens de avisos (`/uploads/notices/…`) ficam no volume `/app/data`, validados pela assinatura binária e nomeados por hash.

## 4C. Gestão de Patrocínios (v1.16.0 — Fase 1)

Revisão de escopo de 2026-12-12: a gestão comercial dos patrocínios passou a fazer parte do projeto (o contratado é o mantenedor, pessoa física; não é a AMBCN). Acesso restrito ao **super admin** (`super_admin_modtrax`), verificado no backend em todas as rotas `/api/v1/sponsorship/*`.

| Coleção (`/tenants/{tenantId}/…`) | Conteúdo | App |
| :--- | :--- | :--- |
| `sponsors/{sponsorId}` | Vitrine pública (campos novos: `categoryId`, `categoryColor`, `segment`, `productsServices`, `facebook`, `businessHours`, `logoTransparentUrl`, `galleryUrls`, `videoUrls`) | Leitura por moradores aprovados (inalterado) |
| `sponsorsPrivate/{sponsorId}` | Razão social, documento, endereço, representante legal (CPF), contratação, benefício, observações | Fechado (`if false`) |
| `sponsorHistory/{entryId}` | Histórico por patrocinador, sem dados pessoais no resumo | Fechado |
| `sponsorCategories/{categoryId}` | Categorias e cotas (preço de referência privado) | Fechado |
| `sponsorInvites/{inviteId}` | Convite (hash SHA-256 do token), rascunho do cadastro externo, status, arquivos | Fechado |
| `sponsorshipSettings/main` | Validade padrão do convite, e-mail de aviso | Fechado |

- **Convite:** token aleatório de 256 bits no fragmento do link (`/patrocinadores/cadastro#c=…`), enviado só no cabeçalho `X-Invite-Token`; link inválido/expirado/revogado/recusado respondem igual; limite por IP.
- **Arquivos:** materiais do cadastro externo ficam em `UPLOADS_DIR/sponsor-signups/<tenant>/<inviteId>/` (servidos só ao dono do token ou ao super admin, `no-store`); na aprovação as imagens são copiadas para `/uploads/sponsors/<tenant>/` (público). PDFs de "outros materiais" continuam privados.
- **Publicação:** aprovar nunca publica; o super admin publica (status `active`) com período de exibição.
- Código: `shared/sponsorship.ts`, `server/sponsorship/{routes,store}.ts`, `src/components/admin/sponsorship/*`, `src/environments/SponsorSignupPage.tsx`.

## 4D. Gestão de Patrocínios (v1.18.0 — Fase 2: contratos e financeiro)

| Coleção (`/tenants/{t}/…`) | Conteúdo | App |
| :-- | :-- | :-- |
| `sponsorshipSettings/contractor` | Dados privados do contratado (CPF, endereço), foro, prefixo, alertas | Fechado |
| `sponsorshipSettings/counters` | Sequência de contratos por ano | Fechado |
| `sponsorContractTemplates/{id}` | Modelo (cláusulas com `{{campos}}`), versão, aprovação, registro | Fechado |
| `sponsorContracts/{id}` | Número, situação, termos, partes e texto congelados, PDF + SHA-256, assinado, link temporário (hash), eventos | Fechado |
| `sponsorReceivables/{id}` | Parcela, desconto/acréscimo, pagamentos (com estorno e comprovante), renegociação | Fechado |

- **Imutabilidade:** em "aguardando assinatura" o servidor renderiza o modelo aprovado com os dados atuais, grava o PDF em `UPLOADS_DIR/sponsor-contracts/<t>/<id>/` e congela texto/partes; `PUT` passa a responder 409. Mudanças: nova versão (`-vN`) ou aditivo (`-ADTn`).
- **Assinatura:** upload do PDF assinado → "Assinado" (`signature.provider = manual_upload`, pronto para um provedor eletrônico futuro).
- **Financeiro:** cronograma criado em transação (uma vez por contrato); situação da parcela calculada no fuso de São Paulo; recibo em PDF gerado na hora (não fiscal).
- **Arquivos privados:** sem rota estática; o painel baixa com Bearer token e abre blob temporário. Link público `/api/v1/public/sponsor-contract/:token` (7 dias, hash, revogável, limite por IP).
- Código: `shared/sponsorshipContracts.ts`, `server/sponsorship/{contractRoutes,contractsStore,pdf}.ts`, `src/components/admin/sponsorship/{SponsorshipContracts,SponsorshipFinance,SponsorshipDocuments}.tsx`.

## 5. Arquitetura do Módulo Academia Conecta & Portal Exclusivo do Personal Trainer (C22–C25)

Iniciativa particular e independente de moradores (sem vínculo com a Administração da Chácara das Nascentes, sem controle de acesso físico, sem reserva de academia/equipamentos, sem intermediação financeira e sem uso de IA para prescrição ou diagnóstico).

### 5.1 Entregue no Ciclo C22 (`v1.1.0`)
- `/tenants/{tenantId}/gymSettings/{settingId}` — Configurações, aviso de independência institucional e orientações gerais de segurança.
- `/tenants/{tenantId}/gymEquipmentCategories/{categoryId}` e `/tenants/{tenantId}/gymMuscleGroups/{muscleGroupId}` — Taxonomia configurável pelo Master.
- `/tenants/{tenantId}/gymEquipment/{equipmentId}` — Catálogo com fotos comprimidas, player seguro de vídeo demonstrativo (allowlist estrita YouTube/Vimeo/HTTPS), QR Code persistente zero-PII (`/academia/equipamento/:equipmentId?t={tenantId}`) e bloqueio de exclusão física (`allow delete: if false`).
- `/tenants/{tenantId}/gymEquipmentFavorites/{userId}` — Favoritos privados acessíveis exclusivamente ao próprio titular.

### 5.2 Entregue no Ciclo C23 (`v1.2.0`) — Personal Trainers, CREF, Portal Profissional & Vínculos
- **Autenticação Unificada (Zero Duplicação):** As rotas exclusivas `/academia/personal/login` e `/academia/personal` reutilizam integralmente o **Firebase Authentication** existente (e-mail/senha individual, verificação de e-mail, recuperação de senha e encerramento de sessão) e permitem alternância fluida na mesma conta entre **Área do Morador** e **Portal do Personal Trainer**.
- **Validação Autoritativa no Backend & Firestore Rules:** O endpoint `POST /api/v1/gym/personal/verify-session` verifica criptograficamente o Firebase ID Token (`RS256` + `email_verified`) e valida diretamente no Firestore a associação aprovada do morador e os atributos de `/tenants/{tenantId}/gymProfessionals/{userId}` (`approvalStatus == 'approved'`, `verificationStatus == 'verified'`, `professionalPortalEnabled == true`). O dossiê interno de verificação manual CREF reside em `/tenants/{tenantId}/gymProfessionalVerifications/{userId}` (estritamente restrito ao Master).
- **Modalidades & Vínculos Bilaterais Consentidos:** `/tenants/{tenantId}/gymResidentProfiles/{userId}` (privado ao titular — Modalidades A com termo `v1.0-c23`, B declaratório externo e C com personal verificado) e `/tenants/{tenantId}/gymProfessionalLinks/{linkId}` (`professionalUserId_residentUserId`, exigindo aceite bilateral e bloqueando imediatamente o acesso em caso de encerramento, revogação ou suspensão pelo Master, com `allow delete: if false` preservando o histórico).

### 5.3 Entregue no Ciclo C24 (`v1.3.0`) — Prescrições Versionadas, Biblioteca Privada, Execução Guiada, Agenda, Comunicação e Termos
- `/tenants/{tenantId}/gymWorkoutPlans/{planId}` + subcoleção imutável `/versions/{versionId}` (`allow update, delete: if false`): fichas pessoais (`resident_self`), externas (`resident_external`) e prescritas (`professional_prescribed` vinculadas ao catálogo de equipamentos de C22 ou sem equipamento, zero IA), com identificação imutável de autoria/CREF/conselho/versão/revisão; cópias adaptadas pelo aluno exigem termo versionado e removem autoria profissional original.
- `/tenants/{tenantId}/gymWorkoutTemplates/{templateId}`: biblioteca estritamente privada de cada profissional (`professionalUserId == request.auth.uid`); a aplicação de um modelo cria ficha individualizada revisada antes da publicação.
- `/tenants/{tenantId}/gymWorkoutSessions/{sessionId}`: execução vinculada à versão exata da ficha utilizada na sessão, com recuperação automática de sessão interrompida (`localStorage` + confirmação no Firestore).
- `/tenants/{tenantId}/gymProfessionalAgenda/{agendaId}`: agenda privada de atendimentos, revisões, datas de atualização, acompanhamentos presenciais e lembretes (explicitamente sem reserva física de academia/equipamentos).
- `/tenants/{tenantId}/gymWorkoutMessages/{messageId}`: comunicação privada vinculada à ficha, acessível apenas ao aluno e profissional com vínculo ativo (`hasActiveBilateralGymLink`; não é canal médico/emergencial).
- `/tenants/{tenantId}/gymLiabilityAcceptances/{acceptanceId}`: aceite imutável e versionado de termos de ciência/responsabilidade com hash FNV-1a verificável.

### 5.4 Arquitetura Planejada — Ciclo C25 (Aguardando Aprovação)
- **Evolução Real, Notificações, Governança LGPD & Testes de Segurança (C25):** Indicadores e gráficos estritamente sobre dados reais de treino (zero diagnóstico clínico ou recomendação automática), notificações de novas fichas/revisões/agenda/mensagens, governança do Master restrita a agregados/auditoria (sem acesso indiscriminado a conversas ou fichas privadas) e suíte completa de testes de segurança do Portal Profissional.


