# Gestão de Patrocínios — Fase 2 (contratos e financeiro) — Design

Data: 2026-12-12 · Status: implementado (v1.18.0), aguardando homologação. Decisões por recomendação, a pedido do usuário ("ir sempre no recomendado").

## Intenção
Formalizar os patrocínios em contrato (gerado a partir de um modelo editável, com PDF e numeração) e
controlar as receitas (cronograma, pagamentos manuais, atraso, renegociação, recibo). Seções 8, 9 e
parte da 17 (renovação/alertas) da especificação do usuário.

## Mantido da Fase 1
Somente super admin; toda escrita pelo servidor (Admin SDK); coleções fechadas ao app; nada de dado
pessoal em logs; vitrine `sponsors` intocada.

## Objetivos
1. **Contratado** (`sponsorshipSettings/contractor`): nome, CPF, endereço, e-mail, telefone, dados
   para pagamento, foro, cidade da assinatura, prefixo da numeração, alertas (60/30/15 dias e dias
   antes do vencimento de parcela). Nada disso no código. O CPF nunca volta inteiro para a tela.
2. **Modelo contratual** (`sponsorContractTemplates/padrao`): minuta inicial com as 16 seções pedidas
   (+ "Condições adicionais"), campos dinâmicos `{{…}}`, editor de cláusulas, versão a cada
   alteração, registro de mudanças. Toda alteração volta para rascunho; aprovar exige confirmar
   revisão jurídica. Contrato só é formalizado com modelo aprovado.
3. **Contratos** (`sponsorContracts`): número automático `CC-AAAA-NNN` (contador transacional por
   ano), situações da spec (rascunho, aguardando aprovação, aguardando assinatura, assinado, vigente,
   encerrado, cancelado, rescindido) com transições fixas. Em "aguardando assinatura" o texto e os
   dados das partes são **congelados** e o PDF é gerado (SHA-256 guardado); depois disso o contrato é
   imutável — mudanças geram **nova versão** (`-v2`, cancela a anterior) ou **aditivo** (`-ADT1`).
   "Assinado" só com o **upload do PDF assinado** (confirmar na tela não é assinatura). Campo
   `signature.provider` prepara a integração futura com assinatura eletrônica. **Renovação** cria
   contrato novo no ano seguinte (nova numeração, vigência e cronograma), sem sobrescrever o anterior.
   Rascunho: PDF com marca "MINUTA". **Link temporário** (7 dias, token de 256 bits guardado só como
   hash, revogável) para o patrocinador baixar.
4. **Financeiro** (`sponsorReceivables`): cronograma único, mensal ou personalizado (soma = valor do
   contrato), gerado uma vez por contrato (transação impede duplicidade). Pagamentos manuais e
   parciais, estorno com motivo, comprovante (PDF/imagem, privado), recibo em PDF com aviso de que
   não é documento fiscal, desconto/acréscimo, cancelamento (sem pagamentos), renegociação (parcelas
   originais ficam "renegociadas" e ligadas às novas). Situação calculada: a vencer, vencendo hoje,
   recebido, parcialmente recebido, em atraso, cancelado, renegociado (fuso de São Paulo).
5. **Painéis**: aba Financeiro (indicadores do ano, previsto × recebido por mês, saldo por
   patrocinador, filtros), Documentos (contratos, assinados, recibos, comprovantes), Dashboard com
   contratos e receitas, alertas de vencimento/atraso e contratos perto do fim; quadro de pendências
   da entrada do painel mostra contratos aguardando aprovação e parcelas em atraso.

## Não-objetivos
Gateway de pagamento, nota fiscal, assinatura eletrônica integrada, e-mail automático de cobrança
(os alertas ficam no painel), publicidade/TV/agenda/contrapartidas executadas (Fase 3), portal do
patrocinador (Fase 4).

## Abordagens consideradas
- **PDF no servidor com pdf-lib (escolhida):** sem dependência nativa, funciona no container; o PDF
  congelado é guardado e tem hash — base da imutabilidade.
- PDF no navegador (impressão do HTML): não dá para garantir que o arquivo guardado é o mesmo
  aprovado; descartada.
- Serviço externo de documentos/assinatura: exige contratação; a spec pede só preparar a arquitetura.

## Segurança
Arquivos em `UPLOADS_DIR/sponsor-contracts/…` e `UPLOADS_DIR/sponsor-finance/…`, pastas sem rota
pública; o painel baixa com o token do admin e abre um blob temporário. Upload valida tipo pelo
conteúdo (PDF/PNG/JPG/WebP) e tamanho (10 MB PDF, 5 MB imagem). Regras do Firestore fechadas para as
três coleções novas. Limite por IP no link público. Erros registram só a mensagem técnica.

## Decisões do implementador
Numeração e sufixos de versão/aditivo; 17ª cláusula "Condições adicionais"; validade do link (7 dias);
padrão de alertas (60/30/15 e 5 dias); cores do gráfico validadas (azul #3E7CB1, verde #2F7D24).
