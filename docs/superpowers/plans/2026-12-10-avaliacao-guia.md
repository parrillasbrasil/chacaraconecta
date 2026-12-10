# Avaliação do Guia "De Fora" — Implementation Plan

> Execução inline (superpowers:executing-plans). Spec: `docs/superpowers/specs/2026-12-10-avaliacao-guia-design.md`

**Goal:** estrelas 1–5 nos itens "De Fora" do Guia Comercial. **Tech:** Firestore client SDK (getAggregateFromServer), React, Vitest.

## Global Constraints
- Branch `feat/avaliacao-guia` (a partir de `feat/cadastro-foodtruck`). Versão 1.10.0.
- Nunca permitir avaliar item `section == 'chacara'` (regras + UI).

## Review Focus
1. Morador tenta avaliar item "Do Chácara" pela API → regra nega (teste de texto das regras).
2. Nota fora de 1–5 ou decimal → negada (regra + `isValidGuideRatingStars`).
3. Morador avalia em nome de outro (`userId` ≠ auth.uid) → negada.
4. Item sem avaliações → mostra "Sem avaliações" e não "NaN".
5. Toque rápido duplo → última nota vence, sem duplicar (doc por uid).

### Task 1: Domínio + regras
Files: `src/domain/models.ts`, `firestore.rules`, Test `src/tests/v1GuideRatings.test.ts`
Produces: `isValidGuideRatingStars(n: unknown): boolean`, `canRateGuideItem(item: CommercialGuideItem): boolean`,
`formatGuideRatingAverage(avg: number | null, count: number): string` ("4,3 (12)" / "Sem avaliações").
Tests: valores 1..5 ok, 0/6/3.5/'4' não; chacara/demo/inativo não avaliáveis, externo sim; formatação; regras contêm o bloco `match /ratings/{userId}` com `section`, `stars is int`, `request.auth.uid == userId`.

### Task 2: Serviço + UI
Files: `src/services/commercialGuideRatingService.ts`, `src/components/community/GuideStarRating.tsx`, `ResidentCommercialGuide.tsx`
Produces: `loadGuideRating(tenantId, businessId, uid)`: `{ average: number|null; count: number; mine: number|null }`; `saveMyGuideRating(tenantId, businessId, uid, stars)`.
UI: só em cartões com `canRateGuideItem`; 5 botões de estrela (aria-label "Dar N estrelas"), destaque da própria nota, média e contagem; erro discreto se falhar.
Verify: `npm run lint`, `npm run build`, `npm test`.
