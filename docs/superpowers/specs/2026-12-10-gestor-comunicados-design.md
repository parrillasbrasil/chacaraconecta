# Gestor de Comunicados (acesso só ao Mural de Comunicados) — design

**Data:** 2026-12-10 · **Pedido por:** Master (dono do sistema)

## Por quê
O secretário da administração do Chácara precisa publicar comunicados sem depender do Master,
mas não pode ver nem mexer em mais nada (moradores, eventos, trucks, configurações etc.).

## Objetivos
- Login pessoal do secretário, com acesso **somente** ao Mural de Comunicados.
- Criado por **convite**: o Master digita nome + e-mail no painel; o secretário recebe um e-mail
  para criar a própria senha. Sem quadra/lote, sem fila de aprovação.
- O Master pode **remover o acesso** a qualquer momento (e convidar de novo depois).

## Não-objetivos
- Não é um tipo de cadastro público; ninguém se cadastra sozinho como gestor de comunicados.
- Não muda o que os moradores veem nos comunicados.
- Não cria tela de login nova: ele usa a mesma entrada do app.

## Anti-objetivos (seria falha mesmo funcionando)
- O secretário enxergar telefone/endereço de moradores ou qualquer outro módulo do painel.
- O Master ter de saber ou digitar a senha do secretário.

## Abordagens consideradas
1. **Convite por e-mail (escolhida pelo Master).** Servidor cria a conta (Firebase Admin), grava o vínculo
   já aprovado com o perfil `communication_manager` e envia o link de criar senha pelo Resend.
2. Cadastro comum + troca de perfil. Mais barato, mas exige quadra/lote — o secretário pode não morar no Chácara.

## Como funciona
- **Perfil:** reaproveita o perfil `communication_manager`, que já existe e que as regras do Firestore
  já autorizam a criar/editar comunicados (e o servidor a disparar push). Rótulo novo: **"Gestor de comunicados"**.
- **Convite (servidor, só Master):** `POST /api/v1/communication-managers/invite?tenantId=` com `{ name, email }`.
  - Se o e-mail não tem conta: cria usuário com `emailVerified: true`.
  - Se já tem conta (ex.: é morador): reaproveita a conta.
  - Grava `tenants/{t}/memberships/{uid}` com `role: communication_manager`, `status: approved`.
    Se a pessoa já era Gestor geral, o convite é recusado (não rebaixa ninguém).
  - Gera o link de definir senha (Firebase) e envia e-mail "Seu acesso aos Comunicados do Chácara Conecta".
  - Sem `RESEND_API_KEY` → 503 `email_not_configured`; sem Service Account → 503.
- **Listar e remover (só Master):** `GET /api/v1/communication-managers?tenantId=` e
  `POST /api/v1/communication-managers/:uid/revoke?tenantId=` → vínculo volta a `rejected` e a conta
  é desativada no Firebase (se a conta não for de morador aprovado em outro papel — no caso de morador, só volta a `resident`).
- **Painel:** card "Gestor de comunicados" na Configurações do Master: nome, e-mail, botão Convidar, lista com "Remover acesso".
- **O que o secretário vê:**
  - `/admin` aceita o perfil; menu mostra **só "Mural de Comunicados"** e abre direto nele.
  - O botão "Painel Admin" aparece para ele; ao abrir o app (`/`) ele é levado ao `/admin`
    (minha decisão: assim não enxerga dados de moradores no app).
  - Pode publicar, editar e tirar do ar; apagar de vez continua só com o Master (regra já existente).

## Deixado para quem implementa
- Texto exato do e-mail de convite (pt-BR, mesmo estilo do "Cadastro aprovado!").
- Limite de convites por hora (proteção simples).
