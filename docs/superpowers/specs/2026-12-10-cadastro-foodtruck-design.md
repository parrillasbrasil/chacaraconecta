# Cadastro público de Food Trucks (link sem login) — Design

Data: 2026-12-10 · Status: aprovado pelo usuário

## Intenção
O Master não quer cadastrar food truck por food truck. Ele envia um link (WhatsApp) e o próprio
dono preenche nome, tipo de comida, logo e cardápio, sem criar conta. Nada vai ao ar sem aprovação.

## Objetivos
- Página pública `/cadastro-foodtruck`, sem login, com: nome do negócio, tipo de comida
  (lista `FOOD_PARTNER_CATEGORY_LABELS` + "Outro" livre), logo (imagem ≤ 2 MB), cardápio
  (PDF ≤ 10 MB ou foto), WhatsApp opcional.
- Envio vai para fila `foodTruckSubmissions` com status `pending`.
- Painel do Master → Gastronomia → "Cadastros recebidos": Aprovar / Recusar.
- Aprovar cria o documento em `foodPartners` (logo em `coverImage`, cardápio em `menuPdfUrl`);
  o Master completa horário/descrição depois pelo editor já existente.

## Não-objetivos / anti-objetivos
- O food truck **não** edita nada depois de enviar. Só o Master edita (decisão explícita do usuário).
- Nada publicado sem aprovação. Regras do Firestore **não** são abertas ao público.

## Restrições
- Arquivos no volume persistente do VPS (padrão de `server/menuUploads.ts`), sem Firebase Storage.
- Escrita no Firestore só pelo servidor (Service Account / Admin SDK).
- Anti-spam: rate limit por IP + campo honeypot; validação de assinatura binária dos arquivos.

## Abordagens consideradas
1. **Formulário → endpoint Express → fila pendente (escolhida).** Mantém regras fechadas e
   reaproveita upload em volume.
2. Formulário gravando direto no Firestore (regra pública de create): descartada — abre o banco
   ao público.
3. Publicação direta sem aprovação: descartada pelo usuário (risco de spam/erros).

## Fica a critério do implementador
- Formato exato dos endpoints, nomes de arquivos, layout visual seguindo o DesignSystem existente.
- Limpeza dos arquivos de cadastros recusados.
