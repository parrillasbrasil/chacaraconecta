# Gestão de Patrocínios — Fase 1 (fundação, cadastro, convites, vitrine) — Design

Data: 2026-12-12 · Status: aprovado pelo usuário (decisões abaixo; demais itens por recomendação, a pedido dele)

## Intenção
O Chácara Conecta terá patrocinadores pagantes (inicialmente 1 Master + 6 Oficiais, quantidades
configuráveis). O contratado é o próprio mantenedor (pessoa física), não a AMBCN. O módulo completo
(4 fases) cobre cadastro, convites, contratos, financeiro, publicidade, contrapartidas e portal do
patrocinador. Esta fase entrega a fundação: categorias e cotas, cadastro completo em abas, convite
externo sem conta, análise/aprovação e a vitrine alimentada por patrocinadores aprovados e publicados.

A especificação do usuário **revoga** a antiga exclusão de contratos, financeiro, contrapartidas e TV
registrada no `PROJECT_STATUS.md` e no `docs/ARCHITECTURE.md` (os dois são atualizados).

## Decisões do usuário
- **Acesso:** dados sensíveis (representante legal, contratação, observações internas, convites,
  categorias com preço) só para o **super admin** (`super_admin_modtrax`). Gestores gerais continuam
  apenas com o editor atual da vitrine ("Patrocinadores").
- **Vídeos:** somente link YouTube/Vimeo (allowlist). Upload de vídeo fica para a Fase 3 (TV).
- **Arquitetura:** toda escrita nova passa pelo servidor Express (Admin SDK). Coleções novas fechadas
  ao cliente. `sponsors` continua sendo o documento público da vitrine.

## Objetivos (Fase 1)
1. **Categorias e cotas** (`sponsorCategories`): nome, descrição, vagas, preço de referência,
   prioridade, cor, estilo de exibição (`master`/`official`), contrapartidas configuráveis (texto +
   frequência + "exige autorização de terceiros"), frequência de publicidade, vigência, status.
   Botão "Criar categorias iniciais" (Master 1 vaga, Oficial 6 vagas, contrapartidas da spec).
2. **Cadastro administrativo em 7 abas** (Dados empresariais, Contatos, Representante legal,
   Identidade visual, Contratação, Clube de Benefícios, Histórico).
3. **Convites**: link individual com token aleatório (32 bytes) guardado só como hash SHA-256,
   validade configurável, empresa, categoria pretendida, status, revogação, botão WhatsApp.
4. **Cadastro externo** `/patrocinadores/cadastro#c=<token>` em 6 etapas, rascunho salvo no
   servidor, aviso de privacidade, revisão e envio.
5. **Análise**: aguardando análise → aprovar (cria patrocinador **não publicado**), recusar, ou
   pedir correção (mensagem; o mesmo link reabre). Aviso ao administrador por e-mail (Resend).
6. **Publicação**: só o super admin publica; a vitrine mostra apenas `status == 'active'` dentro do
   período (regra existente `isSponsorActiveInWindow`), com banner 16:9, produtos/serviços,
   Facebook, vídeos e benefício.
7. **Dashboard** com indicadores reais desta fase: ativos, cotas disponíveis/comercializadas por
   categoria, cadastros aguardando análise, convites ativos.
8. **Segurança/LGPD**: autorização no servidor, regras Firestore fechadas, limite por IP,
   respostas idênticas para token inválido/expirado/revogado (anti-enumeração), arquivos de cadastro
   privados até a aprovação, nada de dados pessoais em logs.

## Não-objetivos (fases seguintes)
Contratos/PDF (F2), financeiro (F2), agenda, TV, contrapartidas executadas, eventos, relatórios (F3),
portal do patrocinador e integração completa com `benefitPartners` (F4). O menu "Patrocínios"
mostra só o que já funciona — nada de telas vazias de demonstração.

## Anti-objetivos
- Nenhum dado privado no documento `sponsors` (lido por todo morador aprovado).
- Nenhuma publicação automática a partir do cadastro externo.
- Nenhum dado fictício gravado em produção.
- Nenhuma regressão no editor atual de patrocinadores, na faixa da tela inicial ou na vitrine.

## Abordagens consideradas
1. **Servidor grava tudo (escolhida).** Mesmo padrão do cadastro de food trucks e da Central de
   Avisos; prepara F2 (PDF, imutabilidade, cronograma), que exige servidor.
2. Cliente grava direto com regras validando: sem limite de requisições nem histórico automático;
   F2 levaria tudo ao servidor depois → duas formas de gravar. Descartada.
3. Coleções comerciais paralelas sincronizadas com `sponsors`: duplica dados (proibido na spec).

## Modelo de dados (`/tenants/{tenantId}/…`)
| Coleção | Conteúdo | Cliente |
| :-- | :-- | :-- |
| `sponsors/{sponsorId}` (existente, ampliada) | vitrine: `companyName` (nome fantasia), `tier`, `category`, `categoryId`, `categoryColor`, `description`, `productsServices`, `segment`, `contactPhone`, `whatsapp`, `instagram`, `facebook`, `websiteUrl`, `businessHours`, `logoUrl`, `logoTransparentUrl`, `promotionalImageUrl` (banner 16:9), `galleryUrls[]`, `videoUrls[]`, `residentBenefit`, `validFrom`, `validUntil`, `status`… | leitura por moradores aprovados (inalterado); novos campos aceitos nas regras |
| `sponsorsPrivate/{sponsorId}` | razão social, CNPJ/CPF, IE, endereço comercial, e-mail comercial, representante legal (nome, CPF, cargo, telefone, e-mail), contratação (aba 5), benefício (aba 6), observações internas, `inviteId` | fechado |
| `sponsorHistory/{entryId}` | `sponsorId`, tipo, resumo sem dados pessoais, autor, data | fechado |
| `sponsorCategories/{categoryId}` | categoria e cotas | fechado |
| `sponsorInvites/{inviteId}` | `tokenHash`, empresa, categoria, `expiresAt`, status (`active`, `submitted`, `correction_requested`, `approved`, `rejected`, `revoked`), rascunho/envio, arquivos, mensagem de correção, `sponsorId` | fechado |
| `sponsorshipSettings/main` | validade padrão do convite (dias), e-mail de aviso | fechado |

Cotas comercializadas = patrocinadores não encerrados vinculados à categoria (`sponsorsPrivate`
com `categoryId`), contados no servidor.

## Rotas
- Público (sem conta; token no corpo/cabeçalho `X-Invite-Token`, nunca na URL do servidor):
  `POST /api/v1/public/sponsor-invite/open`, `PUT …/draft`, `POST …/file?kind=`,
  `GET …/file/:name`, `POST …/submit`.
- Super admin (`/api/v1/sponsorship/…?tenantId=`): `overview`, `categories` (GET/PUT/seed),
  `invites` (GET/POST, `:id/revoke`, `:id` detalhe, `:id/file/:name`, `:id/approve`,
  `:id/reject`, `:id/request-correction`), `sponsors` (GET, `:id` GET/PUT, `:id/publish`,
  `:id/unpublish`, `:id/history`, `:id/notes`), `settings` (GET/PUT).
- Upload de imagens pelo admin reaproveita `POST /api/v1/uploads/sponsor-image`.

## Fica a critério do implementador
Layout seguindo o DesignSystem existente, nomes internos, mensagens, limites exatos de texto.
