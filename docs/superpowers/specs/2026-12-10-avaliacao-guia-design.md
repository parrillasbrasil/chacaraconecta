# Avaliação por estrelas no Guia Comercial — Design

Data: 2026-12-10 · Status: aprovado ("faz exatamente como você faria")

## Intenção
Moradores avaliam empresas e prestadores **de fora** do Chácara (aba "De Fora") com 1 a 5 estrelas,
para indicar quem é bom. Sem comentários. Negócios de moradores ("Do Chácara") **não** são avaliados
(evita atrito entre vizinhos).

## Decisões
- Só moradores aprovados avaliam; uma nota por morador por item; tocar de novo troca a nota.
- Cartão mostra `★★★★☆ 4,3 (12)`; nota de cada morador é anônima para os outros.
- Itens sem `section` (antigos) contam como "De Fora" (mesma regra de `mapCommercialGuideDoc`).
- Itens de demonstração não são avaliáveis.

## Abordagens
1. **Subcoleção `commercialGuide/{id}/ratings/{uid}` + agregação `average()/count()` no cliente (escolhida).**
   Sem servidor, regras simples, nota única por morador garantida pelo id do documento.
2. Média gravada no próprio item: exigiria servidor ou regras complexas — descartada.

## Regras
`ratings/{userId}`: ler = morador aprovado; criar/alterar = o próprio morador aprovado, `stars` inteiro 1–5,
item pai existe e é "De Fora"; apagar = gestor (isTenantAdmin). Campos: userId, tenantId, businessId, stars, createdAt, updatedAt.
