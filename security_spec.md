# Especificação de Segurança e Auditoria Zero-Trust (Phase 0 TDD) — CHÁCARA CONECTA

**Ciclo:** C00 | **Versão:** 0.1.0 | **Autor:** Equipe de Segurança & Arquitetura MODTRAX

---

## 1. Invariantes de Dados e Isolamento Multi-Tenant

1. **Invariante de Vínculo Multi-Tenant (Master Gate):** Nenhum documento comunitário (`events`, `foodPartners`, `sponsors`, `announcements`, `tvDevices`) pode ser lido ou modificado sem que o usuário possua um documento `/tenants/{tenantId}/memberships/{request.auth.uid}` com `status == 'approved'` (ou seja Super Admin MODTRAX verificado).
2. **Invariante de Não-Autoaprovação (Anti-Privilege Escalation):** Um usuário recém-cadastrado pode solicitar vínculo apenas com `role == 'resident'` e `status == 'pending_approval'`. É matematicamente impossível um morador alterar seu próprio `role`, `status` ou `tenantId`.
3. **Invariante de Isolamento de PII (LGPD):** Dados pessoais sensíveis de moradores (`email`, `phone`, `street`, `houseNumber`) residem exclusivamente na coleção isolada `/tenants/{tenantId}/residentsPrivate/{userId}`, acessível somente ao próprio titular (`request.auth.uid == userId`) ou administrador da comunidade. Dispositivos `digital_signage_device` (Chácara TV) possuem bloqueio total a qualquer coleção de moradores.
4. **Invariante de Integridade Temporal e Imutabilidade:** Campos `createdAt` devem ser iguais a `request.time` na criação e imutáveis em atualizações (`incoming().createdAt == existing().createdAt`). Campos `tenantId`, `userId`, `ownerId` e `authorId` são imutáveis após a criação.
5. **Invariante de Verificação de E-mail:** Toda escrita exige `request.auth.token.email_verified == true`.

---

## 2. The "Dirty Dozen" Payloads (12 Vetores de Ataque Bloqueados)

1. **Payload 01 — Escalada de Privilégio na Criação de Membership (`Self-Admin Injection`):**
   ```json
   {
     "membershipId": "chacara-das-nascentes_user123",
     "tenantId": "chacara-das-nascentes",
     "userId": "user123",
     "role": "community_admin",
     "status": "approved"
   }
   ```
   *Resultado Esperado:* `PERMISSION_DENIED` (Criação pelo próprio usuário só aceita `role == 'resident'` e `status == 'pending_approval'`).

2. **Payload 02 — Auto-Aprovação via Update (`Status Shortcutting`):**
   ```json
   {
     "status": "approved"
   }
   ```
   *Resultado Esperado:* `PERMISSION_DENIED` (Somente `isTenantAdmin(tenantId)` ou `isAdmin()` pode atualizar `memberships`).

3. **Payload 03 — Injeção de Campo Fantasma (`Shadow Field Injection`):**
   ```json
   {
     "uid": "user123",
     "displayName": "Carlos Mendes",
     "defaultTenantId": "chacara-das-nascentes",
     "approvalStatus": "pending_approval",
     "isSuperAdmin": true
   }
   ```
   *Resultado Esperado:* `PERMISSION_DENIED` (`data.keys().hasOnly(...)` rejeita `isSuperAdmin`).

4. **Payload 04 — Spoofing de Identidade de Autor em Evento (`Author Spoofing`):**
   ```json
   {
     "eventId": "evt_natal_2026",
     "tenantId": "chacara-das-nascentes",
     "title": "Natal Encantado",
     "authorId": "outro_usuario_uid"
   }
   ```
   *Resultado Esperado:* `PERMISSION_DENIED` (`data.authorId == request.auth.uid` obrigatório).

5. **Payload 05 — Vazamento Cross-Tenant (`Cross-Tenant Read/Write`):**
   Usuário aprovado no `tenant_a` tenta listar `/tenants/tenant_b/events`.
   *Resultado Esperado:* `PERMISSION_DENIED` (`isApprovedMember(tenantId)` valida o `tenantId` do path).

6. **Payload 06 — Leitura de PII por Outro Morador ou Chácara TV (`PII Blanket Leak`):**
   Morador `user_b` ou dispositivo de TV tenta executar `get` em `/tenants/chacara-das-nascentes/residentsPrivate/user_a`.
   *Resultado Esperado:* `PERMISSION_DENIED` (`isOwner(userId) || isTenantAdmin(tenantId)`).

7. **Payload 07 — Envenenamento de Path ID (`Resource ID Poisoning`):**
   Criação de documento com ID contendo caracteres especiais ou string de 2KB.
   *Resultado Esperado:* `PERMISSION_DENIED` (`isValidId(id)` exige `<= 128` chars e `^[a-zA-Z0-9_\-]+$`).

8. **Payload 08 — Denial of Wallet por Payload Gigante (`String Overflow`):**
   Envio de `description` com 50.000 caracteres em um `Event`.
   *Resultado Esperado:* `PERMISSION_DENIED` (`data.description.size() <= 2000`).

9. **Payload 09 — Spoofing de E-mail de Admin sem Verificação (`Unverified Admin Email`):**
   Token com `email == 'parrillasbrasil@gmail.com'`, porém `email_verified == false`.
   *Resultado Esperado:* `PERMISSION_DENIED` (`request.auth.token.email_verified == true` obrigatório).

10. **Payload 10 — Mutação de Registro em Estado Terminal (`Terminal State Mutation`):**
    Tentativa de atualizar um evento cujo `existing().status == 'completed'` por um organizador comum.
    *Resultado Esperado:* `PERMISSION_DENIED` (Bloqueio de estado terminal exceto para `isAdmin()`).

11. **Payload 11 — Confirmação de Presença com Quantidades Inválidas (`Negative/Excessive RSVP`):**
    ```json
    {
      "adultsCount": -5,
      "childrenCount": 999,
      "guestsCount": 500
    }
    ```
    *Resultado Esperado:* `PERMISSION_DENIED` (Limites estritos: `adultsCount >= 1 && adultsCount <= 20`, `childrenCount >= 0 && childrenCount <= 20`, `guestsCount >= 0 && guestsCount <= 20`).

12. **Payload 12 — Criação de Sub-recurso Órfão (`Orphaned Confirmation Write`):**
    Tentativa de criar `/tenants/{tenantId}/events/{eventId}/confirmations/{userId}` para um `eventId` inexistente.
    *Resultado Esperado:* `PERMISSION_DENIED` (`exists(/databases/$(database)/documents/tenants/$(tenantId)/events/$(eventId))` obrigatório).
