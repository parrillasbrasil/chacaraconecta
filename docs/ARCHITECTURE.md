# Arquitetura Multi-Tenant, RBAC e Segurança LGPD — CHÁCARA CONECTA

**Desenvolvido por:** MODTRAX | **Versão:** 0.1.0 | **Ciclo:** C07

---

## 1. Visão Arquitetural e Estratégia Multi-Tenant

O **Chácara Conecta** foi projetado desde sua fundação (Ciclo C00) como uma plataforma SaaS multi-tenant para comunidades e bairros planejados, tendo o **Chácara das Nascentes** como tenant inaugural (`tenantId: "chacara-das-nascentes"`).

### Estratégia de Isolamento Multi-Tenant ("Silo Lógico Hierárquico")

1. **Hierarquia por Subcoleções de Tenant:**
   Todos os recursos comunitários residem sob `/tenants/{tenantId}/...` (ex.: `/events/{eventId}`, `/events/{eventId}/schedules/{scheduleId}`, `/events/{eventId}/confirmations/{userId}`, `/announcements/{announcementId}`, `/notificationSubscriptions/{userId}`, `/suggestions/{suggestionId}`, `/residentPreferences/{userId}`, `/foodPartners/{partnerId}`, `/foodPartners/{partnerId}/menuItems/{itemId}`, `/sponsors/{sponsorId}`, `/sponsors/{sponsorId}/campaigns/{campaignId}`).
2. **Proibição de Confiança no `tenantId` do Cliente:**
   Nenhuma operação de leitura ou escrita confia apenas no `tenantId` enviado pelo frontend. O acesso depende da existência verificada no servidor/regras de um documento `/tenants/{tenantId}/memberships/{request.auth.uid}` com `status == "approved"` e `role` compatível.
3. **Customização por Tenant:**
   Cada registro em `/tenants/{tenantId}` define nome próprio, slug, slogan, paleta cromática (`primaryColor`, `secondaryColor`, `accentColor`), módulos ativos e configurações independentes.

---

## 2. Matriz RBAC (11 Perfis e Separação de Responsabilidades)

Conforme a Seção 20 do Master Prompt P00, a administração oficial do bairro e a comissão organizadora de eventos possuem papéis distintos:

| Perfil (`UserRole`) | Escopo de Atuação | Acesso a PII (LGPD) | Acesso Financeiro |
| :--- | :--- | :--- | :--- |
| `super_admin_modtrax` | Governança multi-tenant, provisionamento de comunidades e auditoria técnica | Sim (Auditoria) | Sim |
| `community_admin` | Aprovação cadastral de moradores, comunicados oficiais e governança do tenant | Sim (Validação residencial) | Sim |
| `event_committee_manager` | Gestão estratégica de eventos, orçamentos por evento e patrocinadores | Não (Apenas agregados) | Sim (Eventos) |
| `event_organizer` | Operação de eventos, programação, atrações e estimativa de público | Não | Não |
| `communication_manager` | Publicação centralizada de comunicados (App, TV, Push, WhatsApp) | Não | Não |
| `digital_media_manager` | Gestão de dispositivos Chácara TV, pareamento e playlists 16:9 | Não | Não |
| `financial_manager` | Contas a pagar/receber, fluxo de caixa e relatórios de prestação de contas | Não | Sim |
| `food_partner` | Atualização de cardápio próprio, horários e declaração de alergênicos | Não | Não |
| `sponsor` | Visualização de campanhas contratadas e métricas de exposição | Não | Não |
| `resident` | Acesso ao App dos Moradores (após aprovação cadastral) | Apenas próprios dados | Apenas relatórios públicos aprovados |
| `digital_signage_device` | Reprodução restrita a playlists públicas 16:9 da Chácara TV | **Bloqueio Total (Zero PII)** | **Bloqueio Total** |

---

## 3. Segurança e Conformidade LGPD (Lei nº 13.709/2018)

1. **Minimização de Dados:** Não são solicitados CPF, RG ou documentos pessoais sem necessidade comprovada.
2. **Split Collection (Isolamento de PII):**
   - `/users/{userId}` armazena apenas metadados não sensíveis.
   - `/tenants/{tenantId}/residentsPrivate/{userId}` armazena nome completo, telefone, rua e número da residência com acesso restrito a `isOwner(userId) || isTenantAdmin(tenantId)`.
3. **Proteção da Chácara TV:** O player 16:9 (`digital_signage_device`) consome exclusivamente slides institucionais, eventos, gastronomia e patrocinadores. Nenhum dado de morador trafega para os televisores.
4. **Prevenção de Autoaprovação:** Ao se cadastrar, o morador só pode criar seu vínculo com `role == 'resident'` e `status == 'pending_approval'`.

---

## 4. Arquitetura Mobile (PWA iOS + Android Capacitor)

- **iPhone / iOS (PWA Standalone):** Web App Manifest completo (`display: standalone`), ícones PNG (`180x180`, `192x192`, `512x512` e `maskable`), Service Worker Workbox e fluxo orientado para "Adicionar à Tela de Início" no Safari.
- **Android (Capacitor):** Preparado em `capacitor.config.json` sob o identificador `br.com.modtrax.chacaraconecta`, respeitando áreas seguras (`safe-area-inset`) para futura geração de APK/AAB no Ciclo C13.
