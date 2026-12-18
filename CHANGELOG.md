# Changelog — Chácara Conecta (MODTRAX)

Todos os marcos evolutivos do projeto **Chácara Conecta** são documentados neste arquivo seguindo o desenvolvimento por ciclos autorizados (sem escopo financeiro ou administrativo).

---

## [1.22.0] — Auditoria dos votos no painel admin

### Adicionado
- **Auditoria dos votos** em cada enquete e concurso do painel (Sorteios & Enquetes): quem votou, lote, data/hora e as notas/escolhas de cada pessoa. Para os moradores o voto continua secreto.
- **Alertas para conferir**: conta não aprovada, conta criada menos de 7 dias antes do voto, mais de um voto do mesmo lote, "nota 1 para todos menos um", cédulas idênticas e 4+ votos seguidos (10 min) no mesmo participante. Filtro por alerta.
- **Conferência da contagem**: refaz a soma a partir das cédulas e avisa se não bater com o total gravado.
- **Simulação** do resultado desconsiderando votos escolhidos (nada é apagado) e **planilha** (CSV) com todos os votos.

## [1.21.1] — Banner do concurso no Início e fim do "Algo deu errado" após atualização

### Alterado
- **Início mostra só um banner** por enquete/concurso (programado ou aberto), com "Votar agora" levando à votação na aba Comunidade. Ao votar, o banner mostra "Você já votou".

### Corrigido
- Celular com o app aberto durante uma atualização mostrava "Algo deu errado": a tela pedia um arquivo da versão antiga, que o servidor respondia com a página HTML. Agora arquivo inexistente em `/assets/` dá 404, o app recarrega sozinho uma vez na versão nova, e o botão da tela de erro recarrega o app.

## [1.21.0] — Estrelas no concurso, enquetes no topo, push que abre a tela certa e patrocinadores em todas as páginas

### Alterado
- **Concurso com 1 a 5 estrelas por quesito**: o morador avalia todos os participantes em todos os quesitos (contador "Notas dadas X de Y"); a classificação é pela média das estrelas (geral e por quesito). Concurso que já tinha votos no formato antigo (um participante por quesito) continua nele até o fim; concurso novo ou ainda sem votos já usa estrelas.
- **Enquetes e concursos no topo do Início**, antes dos eventos: os programados aparecem como "Vem aí · votação abre em ..." e os abertos já com o voto. **Encerrou, some** da tela do morador (a gestão segue vendo a apuração no painel).
- **Patrocinadores no topo de todas as páginas** do app do morador (antes só no Início).

### Push e notificações
- **Tocar no Push abre a tela do conteúdo**: o app aberto troca de tela na hora (com plano B se não responder); sem página escolhida, abre a própria mensagem na Central de Notificações; o aviso conta como lido.
- No envio de aviso, "Ao tocar no Push, abrir": novas opções **Enquetes & Concursos**, **Comunicados & Sorteios**, **um evento específico** ou **uma enquete/concurso específico**; a categoria já sugere a página.
- **Cartão "Ative as notificações"** no Início: um toque só (pede a permissão e já registra o aparelho); no iPhone, passo a passo de "Adicionar à Tela de Início"; se bloqueou, como liberar. "Agora não" esconde por 3 dias.
- Quem já tinha permitido mas nunca salvou (ou trocou de celular / token expirou) é **registrado automaticamente** ao abrir o app.

### Segurança
- Sem mudança nas regras do Firestore (o voto em estrelas usa os campos já permitidos).

## [1.20.0] — Início e fim automáticos das votações

### Adicionado
- **Data e hora de início e de fim** em enquetes e concursos. Antes do início a votação fica **Agendada**: só a gestão vê, dá para ir cadastrando participantes, fotos e vídeos com calma. No horário marcado ela abre sozinha para os moradores e no fim fecha sozinha (o resultado do concurso aparece automaticamente).
- Selo no painel: "Agendada · abre 20/12 às 08:00", "Em votação · até ...", "Encerrada".
- A tela do morador abre/fecha na hora certa mesmo se já estiver aberta.
- "Encerrar agora" continua disponível para fechar antes do horário.
- **Descrição da enquete/concurso** em campo de várias linhas (até 2000 caracteres, antes 600 numa linha só): regras, prêmio, como votar. Aparece para o morador abaixo do título, respeitando as quebras de linha, e no card do painel.

### Segurança (firestore.rules)
- Voto só é aceito dentro do período (`votingStartsAt` ≤ agora < `votingEndsAt`), conferido no banco, não só na tela.

## [1.19.0] — Enquete em formato de concurso (fotos, vídeos e quesitos)

### Adicionado
- **Novo Concurso** em Sorteios e Enquetes (ex.: "Casa mais decorada"): até 30 participantes, cada um com nome, descrição, até 10 fotos (enviadas pelo painel) e até 3 vídeos por link do YouTube.
- **Votação por quesitos** (1 a 6, ex.: Criatividade, Iluminação, Tema): o morador vê fotos e vídeos de cada participante, escolhe um participante por quesito e confirma tudo de uma vez. Voto único e anônimo.
- **Resultado**: classificação geral (soma dos quesitos) e pódio de cada quesito. A gestão acompanha ao vivo; o morador só vê quando a votação é encerrada.
- **Editar concurso** depois de publicado (incluir fotos e vídeos, renomear, reordenar); os votos já registrados são preservados.

### Segurança
- Tipo da foto conferido pelo conteúdo; só os papéis que gerenciam enquetes enviam fotos. Vídeo só como link do YouTube (o servidor não recebe arquivo de vídeo).
- Regras: enquete aceita `kind`/`criteria` (concurso até 30 opções; simples continua até 8); voto aceita `choices` (até 6 quesitos).

## [1.18.0] — Gestão de Patrocínios (Fase 2): contratos e financeiro

### Adicionado
- **Contratos** (Patrocínios › Contratos, só super admin): rascunho criado a partir do cadastro do patrocinador, numeração automática (CC-AAAA-NNN), situações rascunho → aguardando aprovação → aguardando assinatura → assinado → vigente → encerrado (e cancelado/rescindido), pré-visualização do texto com campos faltando destacados, PDF (minuta com marca d'água; final congelado com impressão digital SHA-256), envio do PDF assinado, link de download temporário (7 dias, revogável) e botão de WhatsApp, nova versão, aditivo e renovação anual, registro de alterações.
- **Modelo de contrato editável** sem mexer no código: minuta inicial com as 16 seções da especificação + condições adicionais, campos dinâmicos `{{…}}`, versões e registro de mudanças. Só é usado depois de aprovado, com confirmação de revisão jurídica.
- **Financeiro**: cronograma único, mensal ou personalizado (sem duplicar), pagamentos manuais e parciais, estorno, comprovantes, recibo em PDF (não é documento fiscal), desconto/acréscimo, cancelamento, renegociação, saldo por patrocinador, receita prevista × recebida por mês e indicadores do ano.
- **Documentos**: contratos, contratos assinados, recibos e comprovantes, abertos só com o login do administrador.
- **Configurações › Contratado**: nome, CPF (nunca volta inteiro para a tela), endereço, dados para pagamento, foro, prefixo da numeração e alertas (contratos perto do fim e parcelas a vencer).
- **Dashboard e entrada do painel**: contratos aguardando aprovação/assinatura, vigentes, receita contratada, recebida, a receber, em atraso, próximos vencimentos e contratos perto do fim.

### Segurança
- Coleções `sponsorContractTemplates`, `sponsorContracts` e `sponsorReceivables` fechadas ao app (só o servidor).
- Contratos e comprovantes em pastas privadas do servidor, sem endereço público; tipo e tamanho dos arquivos validados pelo conteúdo.
- Contrato formalizado é imutável (alterações viram nova versão ou aditivo).

## [1.17.0] — Morador cadastra no Guia e no Clube; pendências na entrada do painel

### Adicionado
- **Logo no cadastro do Guia Comercial pelo morador** (o formulário do morador não tinha campo de imagem). PNG, JPG ou WebP, otimizado no próprio celular.
- **Clube de Benefícios aberto ao morador**: botão "Cadastrar um benefício", com logo, condições, validade e contatos.
- **Aprovação pela gestão**: no Guia e no Clube, o que o morador envia fica "Aguardando aprovação" e só aparece para os moradores depois que a gestão aprovar. Cada edição do morador também volta para a fila. A gestão tem Aprovar / Ver e editar / Recusar no topo de cada módulo, e o morador vê os próprios envios em "Meus envios" (pode editar e reenviar, ou excluir).
- **Pendências na entrada do painel admin**: quadro "Aguardando aprovação" no Dashboard com cadastros de moradores, Guia Comercial, Clube de Benefícios, food trucks, fotos do Mural de Memórias, profissionais da Academia e cadastros de patrocinadores (este, só super admin). Cada item leva direto à fila. Contador laranja em cada item do menu.

### Segurança (firestore.rules)
- Guia: o morador só cria com `status == 'pending'`, e a edição feita pelo autor precisa voltar para `pending`. Logo limitado a 350 KB.
- Clube: o morador aprovado cria e edita a própria sugestão só como `pending`, sem mudar a ordem de exibição, e pode excluí-la. A gestão continua com acesso total.

## [1.16.0] — Gestão de Patrocínios (Fase 1)

### Adicionado
- **Menu "Patrocínios" no painel** (somente o administrador responsável/super admin): Dashboard, Patrocinadores, Convites de cadastro, Categorias e cotas e Configurações.
- **Categorias e cotas configuráveis**: nome, descrição, vagas, preço de referência (privado), prioridade, cor, destaque na vitrine, contrapartidas (com frequência e marcação "exige autorização"), frequência de publicidade, vigência e situação. Botão "Criar categorias iniciais" (1 Master + 6 Oficiais, com as contrapartidas previstas).
- **Convite individual por link** para o patrocinador se cadastrar sem conta de morador (`/patrocinadores/cadastro`), com validade configurável, revogação, "Gerar novo link" e botão para enviar pelo WhatsApp. O token fica no fragmento do link (não é enviado ao servidor na URL) e o banco guarda só o hash.
- **Cadastro externo em 6 etapas** (dados empresariais, contatos, representante legal, identidade visual, Clube de Benefícios, revisão), progresso salvo no servidor, aviso de privacidade e pré-visualização dos materiais. Ao enviar: fica "aguardando análise" e o administrador recebe e-mail.
- **Análise**: aprovar (cria o patrocinador **sem publicar**), pedir correção (o mesmo link reabre com a mensagem) ou recusar. Cotas esgotadas bloqueiam a aprovação.
- **Cadastro do patrocinador em 7 abas** (inclui Contratação e Histórico), reaproveitando os patrocinadores que já existiam na vitrine. Publicar/retirar da vitrine com período de exibição.
- **Vitrine**: banner em 16:9, produtos e serviços, horário, Facebook, vídeos (somente YouTube/Vimeo) e galeria.

### Segurança
- Dados do representante legal, contratação e observações internas ficam em coleções fechadas ao app (só o servidor acessa) e nunca entram no documento público.
- Link inválido, expirado, revogado ou recusado responde exatamente igual (anti-enumeração); limite de requisições por IP; arquivos do cadastro privados até a aprovação; nada de dados pessoais nos logs.

### Escopo
- A antiga exclusão de contratos, financeiro, contrapartidas e TV foi revogada pelo mantenedor. Contratos, financeiro, publicidade, contrapartidas e portal do patrocinador chegam nas Fases 2 a 4.

---

## [1.15.1] — Instalar o app na entrada e reenviar e-mail de aprovação

### Adicionado
- **Como instalar o app na tela de entrada**: o login mostra o cartão "Instale o app no celular", com o passo a passo do iPhone (Safari) ou do Android (Chrome) e o botão de instalar. Some para quem já abre o app instalado.
- **Reenviar e-mail de aprovação**: na lista de moradores do painel, cada morador aprovado tem o botão "Reenviar e-mail de aprovação" (para quem não recebeu o aviso na hora da aprovação). Quem já recebeu não ganha e-mail repetido.

### Corrigido
- **Erro "Não foi possível enviar o aviso"**: quando o envio falha por um erro inesperado no servidor, a mensagem do painel do Master agora traz o motivo técnico, para diagnosticar sem abrir o log.

---

## [1.15.0] — Gestor de comunicados

### Adicionado
- **Gestor de comunicados**: em Configurações › Cadastros, o Master convida uma pessoa (nome + e-mail). Ela recebe o e-mail "Seu acesso aos Comunicados do Chácara Conecta", cria a própria senha e entra no painel vendo **só o Mural de Comunicados** — sem acesso a moradores ou outros módulos. Ao abrir o app, é levada direto ao painel.
- **Remover acesso** a qualquer momento: quem já era morador volta a ser morador; conta criada só pelo convite é desativada (convidar de novo reativa).
- Convidar um Gestor geral é recusado (ninguém é rebaixado). Limite de 10 convites por hora.

---

## [1.14.2] — Lista de moradores completa

### Corrigido
- **Lista de moradores do painel parava em 50**: o painel buscava só os 50 primeiros cadastros, então quem passava disso não aparecia na lista nem na contagem. Nenhum cadastro foi apagado ou sobrescrito — cada morador continua salvo no próprio registro (pelo identificador da conta). Agora a lista mostra todos.

---

## [1.14.1] — Pet do Chácara: cadastro livre

### Corrigido
- **Cartão "Pet do Chácara" no Dashboard do gestor**: não mostra mais "Cadastros Pendentes" (o número era de moradores aguardando aprovação, não de pets). Agora indica "Cadastro livre" e o total de pets cadastrados — o morador aprovado cadastra o pet e ele aparece na hora, sem aprovação.

---

## [1.14.0] — Comunicados na tela inicial

### Adicionado
- **Comunicados na tela inicial do morador** (parte de baixo): os 3 mais importantes — urgentes e de alta prioridade primeiro, depois os mais recentes — com "Ver todos" levando à aba Comunidade.

---

## [1.13.0] — Aviso de cadastro aprovado

### Adicionado
- **E-mail "Cadastro aprovado!"** enviado automaticamente ao morador quando o gestor aprova o cadastro (uma única vez por morador). Envio pelo Resend, remetente `noreply@chacaraconecta.com.br`; exige `RESEND_API_KEY` no servidor — sem ela, o painel avisa que o e-mail não foi enviado.
- **Botão "Avisar no WhatsApp"** logo após aprovar um morador (se houver telefone) ou um food truck do link público (se informou WhatsApp), com a mensagem pronta.

---

## [1.12.0] — Feira Orgânica na entrada do Chácara

### Adicionado
- **Feira Orgânica programada:** já vem cadastrada toda quinta-feira, das 16h às 20h, na entrada do Chácara. No dia da feira, os moradores veem um aviso no topo da tela inicial ("Hoje tem Feira Orgânica!"), que some sozinho no fim do horário.
- **Painel › Dashboard › Feira Orgânica:** o gestor liga/desliga a feira, muda o dia da semana e o horário, e cancela datas específicas tocando nelas.
  - Configuração em `tenants/{tenantId}/settings/organicFair` (moradores leem; só o gestor grava).

---

## [1.11.0] — Colar agenda de food trucks

### Adicionado
- **"Colar agenda"** no Calendário de Food Trucks (painel): cole o texto da agenda ("01/12 - Marios Pastel", uma linha por dia) e o sistema encontra os food trucks cadastrados e monta os agendamentos.
  - Aceita variações de data ("01/12", "02/12 -", "05/"); sem mês, usa o mês da linha anterior; o ano é inferido.
  - Encontra o truck mesmo com o nome escrito diferente ("Mario Pastel" → "Marios Pastel", "johnny burguer" → "Johnny Burger"); uma linha com dois trucks agenda os dois.
  - Prévia antes de salvar: trocar/adicionar/remover truck por linha, ignorar linhas (ex.: "Natal do Chácara"), horário e local para todos. Trucks já agendados no mesmo dia não são duplicados.

---

## [1.10.1] — Cadastro de food truck mais fácil

### Alterado
- **Tipo de comida digitado livremente** no cadastro público (ex.: "Hambúrguer artesanal", "Açaí"); vira a descrição do food truck ao aprovar e a categoria fica "Food Truck".
- **Botões de envio**: "Enviar logo" e, para o cardápio, "Enviar PDF" ou "Enviar foto" (abre galeria/câmera no celular). Cada arquivo sobe na hora, com prévia, ✓ e opção de trocar. Fotos em formatos como HEIC são convertidas para JPEG.

---

## [1.10.0] — Estrelas no Guia Comercial (De Fora)

### Adicionado
- **Avaliação por estrelas (1 a 5) nos itens "De Fora" do Guia Comercial.** Sem comentários: só a nota. Cada morador aprovado dá uma nota por item e pode trocá-la tocando de novo; o cartão mostra a média e quantas avaliações (ex.: ★★★★☆ 4,3 (12)). As notas individuais não aparecem para os outros moradores.
  - Negócios de moradores (aba "Do Chácara") não podem ser avaliados — bloqueado também nas regras do Firestore.
  - Notas em `tenants/{tenantId}/commercialGuide/{businessId}/ratings/{userId}`; o gestor pode apagar.

---

## [1.9.0] — Cadastro de food trucks por link (sem login)

### Adicionado
- **Link público de cadastro de food truck** (`/cadastro-foodtruck`): o dono do food truck envia nome, tipo de comida, logo e cardápio (PDF ou foto), com WhatsApp opcional, sem criar conta. O envio não aparece no app até o Master aprovar.
- **Cadastros recebidos** (Painel Master › Gastronomia): lista dos envios pendentes com logo, tipo, cardápio e WhatsApp; botões **Aprovar** (cria o food truck já com logo e cardápio) e **Recusar** (descarta o envio e apaga os arquivos). Botão "Copiar link de cadastro" para mandar pelo WhatsApp.
  - Depois de enviado, o food truck não edita nada: só o Master edita, pelo editor de sempre.
  - Proteções: limite de envios por IP, campo invisível anti-robô e conferência do tipo real dos arquivos (logo até 2 MB; cardápio PDF até 10 MB ou foto até 2 MB).
  - Fila em `tenants/{tenantId}/foodTruckSubmissions` — o app só lê (Master); toda escrita passa pelo servidor (Service Account).
- **Cardápio em foto:** além de PDF, o cardápio do food truck pode ser uma imagem (JPG, PNG ou WebP).

### Alterado
- E-mails do Firebase Auth (verificação e redefinição de senha) enviados em português (`auth.languageCode = 'pt-BR'`).

---

## [1.8.0] — Importação de equipamentos da academia e nome do app instalado

### Adicionado
- **Importar lista de equipamentos com ficha técnica** (Painel Master › Academia Conecta › "Importar lista"). Cole o texto (ou carregue um `.txt`) no formato "01. Nome / Categoria / Quantidade / Descrição / Grupos musculares / Instruções de utilização / Instruções de regulagem / Segurança / Fonte"; o sistema mostra a prévia de cada equipamento (categoria, quantidade, grupos, avisos), permite desmarcar itens e escolher entre publicar já ou salvar desativado.
  - Títulos de seção sem "Categoria:" são ignorados; restos de links copiados na fonte são descartados; observações internas (ex.: "Necessário confirmar o modelo instalado") viram aviso e não vão para a ficha.
  - Grupos musculares do texto convertidos para o catálogo ("pernas" → quadríceps + posteriores; "braços" → bíceps + tríceps). Novos grupos criados quando necessário: Adutores, Abdutores, Antebraços, Lombar, Oblíquos e Flexores do quadril. Categorias e grupos padrão são criados automaticamente se a academia ainda estiver vazia.
  - Quantidade não numérica ("Diversos pesos") é registrada como 1 e o texto original é anotado na descrição.
  - Reimportar não duplica: equipamentos com o mesmo nome são ignorados. Equipamentos existentes nunca são alterados.
  - Validado com a ficha real da academia (20 equipamentos, todos aprovados pela mesma validação do cadastro manual).

### Corrigido
- **Nome do app instalado:** "Chácara Conecta" (antes aparecia só "Chácara") no Android (`short_name`) e no iPhone (`apple-mobile-web-app-title`).
- **Ícone do app instalado:** endereços dos ícones versionados (`?v=2`) para que celulares e navegadores deixem de usar o ícone antigo em cache.

---

## [1.7.1] — Patrocinadores no topo: título, Master fixo e carrossel

### Alterado
- Faixa do topo da tela inicial agora tem o título **"Patrocinadores"**.
- **Patrocinador Master fixo à esquerda** (maior, moldura verde, legenda "Patrocinador Master"); os demais patrocinadores ficam ao lado em **carrossel contínuo** (loop sem emenda, velocidade proporcional à quantidade). Pausa ao passar o mouse ou tocar; com "reduzir movimento" ativado no aparelho, vira faixa parada com rolagem manual. Com menos de 4 patrocinadores no carrossel, a faixa fica parada.

---

## [1.7.0] — Tela inicial, patrocinadores em destaque e logo dos food trucks

### Alterado
- **Instruções de instalação:** o Android passa a ter passo a passo pelo Chrome (menu ⋮ → "Instalar app" / "Adicionar à tela inicial"). Removido o texto técnico sobre Capacitor e o identificador `br.com.modtrax.chacaraconecta` (não era link: o APK nunca foi gerado/publicado).
- **Tela inicial:** "Próximos Eventos" na coluna esquerda (larga) e "Próximos Food Trucks" na direita.
- **Faixa de logos dos patrocinadores no topo da tela inicial**, antes do evento em destaque: Master primeiro, maior e com moldura verde; oficiais em seguida. Cada logo abre a ficha do patrocinador; rola na horizontal no celular. A seção de patrocinadores mais abaixo continua.
- **Food trucks com logo próprio:** botão "Enviar logo" no cadastro (PNG/JPG/WebP/SVG até 15 MB, reduzido para 800 px em PNG com transparência), salvo no volume persistente (`/uploads/food/...`). Nova rota `POST /api/v1/uploads/food-logo`, com as mesmas permissões de quem grava estabelecimentos (gestores de eventos, gestores e parceiros de food truck).
- **Fotos pré-selecionadas dos trucks removidas** (cadastro e foto padrão automática). Logos aparecem inteiros sobre fundo branco; sem logo, aparecem as iniciais do truck. Trucks já gravados com foto pré-selecionada (2 em produção, arquivo inexistente) são exibidos com as iniciais até receberem o logo — dados não alterados.
- **Local padrão dos food trucks: "Entrada do Chácara".**

---

## [1.6.0] — Nova identidade visual (logo oficial)

### Adicionado
- **Logo oficial do Chácara Conecta** (`public/brand/`): versão completa e símbolo, com fundo transparente. Aparece no login (em destaque), nas telas de carregamento, no topo do app dos moradores, do painel administrativo, do Super Admin, do check-in do Chácara Pass, do QR da academia, do portal do personal e no rodapé. Sobre fundo azul-marinho, o símbolo fica num disco branco (como um selo).
- **Ícones do app gerados a partir do logo:** PWA 192/512, maskable (zona segura), Apple Touch, favicon `.ico`/PNG e `icon.svg`.

### Alterado
- **Paleta do app inteiro nas cores do logo** (6.290 ocorrências em 54 arquivos): azul-marinho `#0B3B5A` como cor principal (antes verde-escuro), verde-broto `#8BC34A` nos destaques sobre fundo escuro (antes dourado), verde-mata `#2F7D24` no texto de apoio, turquesa `#1B9AAA` no foco do teclado e detalhes, fundo névoa `#F1F6F6` (antes creme). Cor da barra do navegador e do PWA atualizadas.
- **Tipografia Nunito** (arredondada, como o nome no logo) em todo o app, títulos em peso 800 — substitui Fraunces e Plus Jakarta Sans.
- **Login redesenhado:** painel de boas-vindas claro com o logo completo em destaque.
- Rótulos em caixa alta dos cabeçalhos secundários passam a texto normal.

### Segurança
- A tela de login (pública) deixou de exibir o e-mail da conta Master.

---

## [1.5.1] — Chácara Pass mostrava "0 de 0 eventos"

### Corrigido
- **Contagem de eventos oficiais do Chácara Pass.** Causa: sem documento de edição em `passEditions` (situação atual de produção), a tela do morador montava uma edição de reserva copiada da demonstração, cuja lista `officialEventIds` contém apenas os IDs dos 6 modelos (`evt-2027-carnaval-chacara`…). Os eventos publicados pelo formulário têm outros IDs (`evt-festa-junina-2027-2027`…) e nunca eram contados. Agora, sem edição cadastrada, contam todos os eventos do ano não cancelados — a mesma regra do painel administrativo.
- **Rascunhos não contam** como eventos oficiais nem aparecem no passaporte do morador (antes o painel os contava).
- Edições configuradas no painel (lista explícita de oficiais) continuam valendo.

---

## [1.5.0] — Sistema pronto para produção (textos finais)

### Removido das telas
- **Siglas de ciclo de desenvolvimento** (C00…C25, "Ciclo Cxx", "(C24.5)" etc.) em títulos, menus, rótulos, rodapé (`v1.5.0`, sem ciclo) e mensagens.
- **Aviso "Ciclo C25 · Dados Demonstrativos Identificados"**, que aparecia no painel administrativo e no app dos moradores mesmo em produção (`DemoDataNotice`).
- **Seletor de estados de teste** do painel ("Populado / Carregando / Sem Registros / Estado de Erro") e os painéis simulados que ele exibia.
- **Tabelas internas de desenvolvimento** no Super Admin: "Governança de Ciclos MODTRAX (C00 — C25)" e "Modelagem Cloud Firestore — Entidades Multi-Tenant".
- **Instruções de configuração do Console Firebase** exibidas na tela de login/perfil.

### Alterado
- Jargão técnico substituído por português claro em ~170 textos e mensagens: "salvo no Cloud Firestore" → "salvo", "permissões RBAC" → "permissões", "Zero PII" → "sem dados pessoais", "tenant" → "comunidade", referências a "Seção N/§N" removidas; mensagens de conexão em inglês traduzidas.
- Tela de erro geral mostra mensagem amigável (a causa técnica vai só para o console).
- Botão "Testar Notificação" do morador passa a "Verificar se as notificações chegam" (mesma função).
- Mantidos com sentido legítimo: "vídeo demonstrativo" dos aparelhos da academia e o aviso de "caráter demonstrativo" dos treinos.

### Testes
- Novo `v1ProductionCopy.test.ts`: varre todos os textos exibidos (AST) e falha se reaparecerem siglas de ciclo, marcas de teste/homologação ou jargão técnico. `@babel/parser` declarado em devDependencies.

---

## [1.4.5] — Eventos com data única e local padrão

### Alterado
- **Eventos têm apenas data de início.** O campo "Data de Término" saiu do cadastro e a lista mostra só a data. Ao salvar, `endDate` recebe a própria data de início (as regras Firestore continuam exigindo o campo, e o QR do Chácara Pass segue válido até 23h59 do dia do evento). Sem alteração nas regras.
- **Local padrão "Rua da Mata"** (`DEFAULT_EVENT_LOCATION`) ao criar evento e itens de programação; continua editável.
- Os 2 eventos publicados em produção já tinham data única e local "Rua da Mata" (nada migrado).

---

## [1.4.4] — Envio de imagens no cadastro de patrocinadores

### Alterado
- **Logotipo e imagem promocional dos patrocinadores agora são enviados ao servidor** (volume persistente `UPLOADS_DIR`/`sponsors`), como as capas de eventos. Antes a imagem era gravada em base64 dentro do documento Firestore (limite de 350 mil caracteres, que logotipos PNG ultrapassavam, e documentos pesados para todos os moradores); agora o Firestore guarda apenas a URL curta (`/uploads/sponsors/...`).
- Logotipo: PNG/JPG/WebP/SVG até 15 MB, reduzido para no máximo 800 px e salvo em **PNG com transparência**. Imagem promocional: JPG/PNG/WebP até 15 MB, reduzida para 1600 px em JPEG. Mensagens de erro em português (inclusive HEIC do iPhone).
- Servidor: `server/eventCoverUploads.ts` generalizado em `server/imageUploads.ts` (eventos + patrocinadores, mesma validação de assinatura, limite de 3 MB e permissões `isEventManager`). Cliente: `src/services/eventCoverUpload.ts` → `src/services/imageUpload.ts` com perfis por tipo de imagem.

### Removido
- `compressSponsorImageFile` (compressão para base64), sem uso.

---

## [1.4.3] — Envio da imagem do card dos eventos

### Adicionado
- **Envio da imagem do card no cadastro/edição de eventos** (botão "Enviar imagem do card" com prévia 16:9). Aceita JPG, PNG ou WebP de até 15 MB; o navegador reduz para no máximo 1600 px e converte para JPEG antes do envio. Fotos HEIC do iPhone recebem orientação em português.
- **Rota `POST /api/v1/uploads/event-cover`** (`server/eventCoverUploads.ts`): salva no volume persistente (`UPLOADS_DIR`/`events`), confere a assinatura binária real, limite de 3 MB, nomes por hash e leitura em `/uploads/events/:tenantId/:arquivo` com `nosniff` e cache imutável. Podem enviar apenas os papéis que gerenciam eventos nas regras Firestore (Master, gestor, comissão de eventos e organizador), com cadastro aprovado e e-mail verificado.
- A galeria de imagens prontas e a URL personalizada continuam disponíveis. Sem alteração nas regras Firestore.

---

## [1.4.2] — Trava do lote após o cadastro

### Alterado
- **O morador não altera mais o lote depois de enviar o cadastro** (inclusive enquanto pendente). A trava vale em três camadas: regras Firestore (o ramo do próprio morador em `residentsPrivate` não inclui `houseNumber`), serviço (`LOT_LOCKED_MESSAGE`) e telas (campo somente leitura com orientação).
- **Correção do lote pela administração:** botão "Corrigir lote" na lista de moradores do Painel Master. Master e gestores (`community_admin` aprovados) alteram somente `houseNumber` + `updatedAt`; os demais dados pessoais continuam exclusivos do titular.

### Segurança
- Regras publicadas no projeto `chacaraconecta` e validadas com `scripts/verify-published-rules.mjs` (49 cenários; nova opção `--local` para validar antes de publicar).

---

## [1.4.1] — Correções da homologação em produção (cadastro de moradores)

### Corrigido
- **"Missing or insufficient permissions" ao enviar o cadastro (BUG-002).** Causa raiz: após a confirmação do e-mail, `user.reload()` (e a reidratação da sessão ao abrir o app) atualiza `user.emailVerified`, mas o ID Token em cache continua com `email_verified: false` por até 1 hora; as regras (`isSignedIn()`) negavam a primeira leitura (`tenants/chacara-das-nascentes`). Agora o token é renovado (`getIdToken(true)`) ao carregar o perfil e antes de gravar o cadastro (`src/services/authSession.ts`). Não era restrição por lote: trocar o lote "funcionou" porque o morador entrou novamente e recebeu um token novo. Cadastros interrompidos são retomados sem excluir a conta.
- **Lote "G7" exibido como "G&" (BUG-001).** Causa raiz: os formulários de cadastro/perfil mantinham nome, lote e celular da conta anterior ao trocar de usuário na mesma aba (o "Lote G&" vinha do cadastro do Master). Os campos agora são zerados ao trocar de conta e só são preenchidos com o perfil do próprio UID. O lote aceita letras e números (ex.: G7, 12, Q3-L15), sem substituições silenciosas; símbolos geram mensagem clara.
- "Lote Lote X" duplicado nos rótulos de lote.

### Alterado
- **Mensagens de erro em português (BUG-003):** `handleFirestoreError` e os fluxos de login/cadastro exibem mensagens claras em PT-BR (`src/services/errorMessages.ts`); a causa técnica (código, operação e caminho do Firestore) vai para o console sem e-mail, telefone ou tokens.

### Verificado (sem alteração de regras)
- Regras publicadas idênticas ao `firestore.rules`; nenhuma unicidade por lote, nome ou telefone. Vários moradores no mesmo lote, com nomes e telefones iguais, aprovação/suspensão individual e bloqueio de elevação de privilégios validados contra o ruleset publicado (`scripts/verify-published-rules.mjs`, 44 cenários). E-mail único garantido pelo Firebase Authentication.

---

## [Não lançado] — Primeira versão de produção (v1)

Incorporado aos ciclos existentes de notificações (C05/C14) e integração, sem criar ciclos novos.

### Adicionado
- **Central de Avisos (Painel Master):** rascunhos, prévia, categorias gerenciáveis, página interna vinculada, imagem opcional, destinatários (todos os aprovados, inscritos em evento, seleção individual), envio imediato ou programado no fuso `America/Sao_Paulo` com confirmação (título, mensagem e estimativa de destinatários), cancelamento, duplicação, histórico e indicadores mensuráveis.
- **Agendamento confiável no backend** (`server/notices/`): lease para concorrência, idempotência por destinatário, push "no máximo uma vez", reenvio controlado, registro de falhas e recuperação após reinício. Usa Service Account via `FIREBASE_SERVICE_ACCOUNT_JSON` (somente runtime).
- **Canais modulares:** notificação interna + Web Push (VAPID existente) ativos; WhatsApp Business e e-mail preparados e desativados.
- **Notificações internas do morador:** sino com contador, filtros, marcar lida/todas, abrir conteúdo e preferências por categoria. Funcionam sem permissão de Push.
- **Clube de Benefícios próprio** (`benefitPartners`), com empresas cadastradas pelo Master, independente dos patrocinadores.
- **Guia Comercial em abas** "Do Chácara" e "De Fora"; moradores cadastram empresas e prestadores; Master edita e exclui qualquer cadastro.
- **Cardápio em PDF dos food trucks** salvo em volume persistente do VPS (`/app/data`).

### Alterado
- Menu "Comunicação" renomeado para "Mural de Comunicados".
- `esbuild` atualizado para `^0.28` (exigência do Vite 8) e `package-lock.json` versionado.

### Removido
- Portal Parceiros (`/parceiros` redireciona para o início).

### Segurança
- Coleções `notices`/`deliveries` sem escrita pelo app (somente backend); `inboxNotifications` legível e marcável apenas pelo destinatário; auditoria `module: 'notices'`; limite de 10 disparos/hora por Master; bloqueio de duplicidade em 30 minutos.
- Uploads validados pela assinatura binária real, nomes por hash e CSP `sandbox` nos PDFs.

---

## [1.4.0] — Ciclo C25 (Academia Conecta — Minha Evolução, Histórico & Exportação LGPD, Notificações Discretas, Indicadores Agregados k-Anônimos, Auditoria, Testes §7 e Guias de Medidas de Imagens)

### Adicionado
- **Domínio, Schema, Índices e Segurança (`src/domain/models.ts`, `firebase-blueprint.json`, `firestore.indexes.json`, `firestore.rules`, `src/services/gymEvolutionService.ts`):**
  - 3 novas coleções multi-tenant sob `/tenants/{tenantId}/` (total: 54 coleções): `gymNotifications/{notificationId}` (privada por destinatário com prévia neutra obrigatória na tela bloqueada), `gymNotificationPreferences/{userId}` (estritamente privada do titular) e `gymAggregatedMetrics/{metricId}` (contadores agregados privacidade-preservados lidos pelo Master).
  - Regras de segurança validadas via `@firebase/eslint-plugin-security-rules` (0 erros, 0 avisos) com exclusão exclusiva pelo titular em `gymWorkoutSessions` e fichas próprias (`resident_self`/`resident_external`), preservando autoria profissional (`professional_prescribed`) e `auditLogs` imutáveis, e bloqueando leitura/escrita do Master sobre treinos, sessões, mensagens, notificações e preferências privadas.
- **Minha Evolução, Histórico LGPD e Notificações Privadas (`ResidentGymEvolution.tsx`, `ResidentGymHub.tsx`, `ResidentGymWorkouts.tsx`):**
  - **C25.1 (Minha Evolução):** métricas geradas exclusivamente a partir de execuções reais (filtros 7d, 30d, 90d e período personalizado, frequência semanal/mensal, calendário visual de 28 dias, duração total/média e progressão de carga/séries/repetições por exercício) — zero IA, zero diagnóstico clínico, zero ranking físico e zero pontos no Chácara Pass.
  - **C25.2 (Histórico & LGPD):** consulta completa ao histórico individual, exportação estruturada em JSON e CSV filtrada estritamente para o titular (com registro de auditoria) e exclusão individual de sessões e fichas próprias pelo titular.
  - **C25.3 (Notificações Discretas):** central de notificações cobrindo os 8 eventos do módulo com prévia neutra obrigatória na tela bloqueada e gestão granular de preferências.
  - **C25.4 (Privacidade LGPD Reforçada):** confirmação de maioridade (18+) desmarcada por padrão no Termo de Ciência e bloqueio estrutural de dados clínicos, biométricos ou fotos corporais.
- **Portal do Personal Trainer & Painel Master (`PersonalTrainerEvolutionTab.tsx`, `PersonalTrainerPortalPage.tsx`, `AdminGymAnalyticsAuditTab.tsx`, `AdminGymManager.tsx`):**
  - Nova aba **Evolução & Alertas** no Portal do Personal exibindo evolução estritamente de alunos com vínculo bilateral ativo e autorização de compartilhamento.
  - Nova aba **Indicadores & Auditoria (C25)** no Painel Master da Academia Conecta exibindo indicadores agregados com supressão por k-anonimato (`< 5`) e trilha imutável `auditLogs` (`module == 'gym'`), além de toggles de notificações, prévia neutra e maioridade 18+ em Configurações.
- **Guias Padronizados de Medidas de Imagens (`DesignSystem.tsx` — `IMAGE_UPLOAD_SPECS` & `ImageUploadSpecBadge`):**
  - Exibição padronizada de medidas recomendadas em pixels, proporção, formatos aceitos, tamanho máximo e dica de enquadramento diretamente ao lado de todos os 11 módulos com envio ou URL de imagem (Personal Trainer, Pet do Chácara, Equipamentos da Academia, Capas de Eventos, Carimbos e Recompensas do Chácara Pass, Logotipos e Banners de Patrocinadores, Guia Comercial Externo, Mural de Memórias e Gastronomia/Food Trucks).
- **Testes Automatizados (`src/tests/c25GymEvolutionPrivacySecurity.test.ts`):**
  - Nova suíte cobrindo C25.1–C25.5, todos os 15 cenários obrigatórios de segurança (§7) e a cobertura completa de guias de medidas de imagens.

---

## [1.3.0] — Ciclo C24 (Academia Conecta — Dashboard Profissional, Fichas Versionadas, Biblioteca de Modelos, Modo de Execução Guiada, Agenda Privada, Comunicação e Termos Versionados)

### Adicionado
- **Domínio, Schema, Índices e Segurança (`src/domain/models.ts`, `firebase-blueprint.json`, `firestore.indexes.json`, `firestore.rules`, `src/services/gymWorkoutService.ts`):**
  - 7 novas coleções multi-tenant sob `/tenants/{tenantId}/`: `gymWorkoutPlans/{planId}`, subcoleção imutável `gymWorkoutPlans/{planId}/versions/{versionId}` (`allow update, delete: if false`), `gymWorkoutTemplates/{templateId}` (estritamente privada por profissional), `gymWorkoutSessions/{sessionId}` (vinculada a `planId` e `planVersion`), `gymProfessionalAgenda/{agendaId}` (privada do profissional com leitura opcional para aluno notificado), `gymWorkoutMessages/{messageId}` (privada entre aluno e profissional vinculados) e `gymLiabilityAcceptances/{acceptanceId}` (imutável com hash FNV-1a verificável).
  - Regras de segurança compiladas e implantadas ao vivo no Cloud Firestore garantindo proteção contra falsificação de autoria profissional, exigência de vínculo bilateral ativo (`hasActiveBilateralGymLink`) e privacidade frente ao Master (Complemento §11).
- **Portal Exclusivo do Personal Trainer (`src/environments/PersonalTrainerPortalPage.tsx`, `PersonalTrainerWorkoutsTab.tsx`, `PersonalTrainerTemplatesTab.tsx`, `PersonalTrainerAgendaTab.tsx`, `PersonalTrainerMessagesTab.tsx`):**
  - **Dashboard Profissional (Complemento §2):** indicadores em tempo real de alunos ativos, solicitações pendentes, alunos com treinos ativos, treinos próximos da data de revisão, treinos aguardando atualização, últimas atividades dos alunos autorizados, agenda de acompanhamento, notificações/mensagens e atalhos rápidos.
  - **Criação, Troca e Versionamento Imutável de Fichas (Complemento §§4, 5, 10):** criação de fichas individualizadas selecionando equipamentos do catálogo (aproveitando vídeo demonstrativo automaticamente) ou exercícios sem equipamento (zero IA), atualização gerando nova versão (`v{N+1}`), programação de entrada em vigor (`scheduled`), arquivamento e restauração de versão anterior como nova versão.
  - **Biblioteca Privada de Modelos (Complemento §6):** salvar ficha como modelo, criar modelos personalizados por categoria, pesquisar, duplicar e aplicar modelo a aluno com personalização prévia (sem modificar fichas de outros alunos).
  - **Agenda Privada (Complemento §8) & Comunicação nas Fichas (Complemento §9):** organização de atendimentos, revisões, datas de atualização, acompanhamentos presenciais e lembretes (com aviso explícito de que não representa reserva física da academia) + comunicação técnica privada por ficha (com aviso explícito de não ser canal médico/emergencial).
- **Aplicativo dos Moradores & Painel Master (`ResidentGymWorkouts.tsx`, `ResidentGymExecution.tsx`, `ResidentGymHub.tsx`, `AdminGymManager.tsx`):**
  - **Meus Treinos & Cópia Pessoal Adaptada (C24.1, C24.2 & Complemento §10):** criação/edição/duplicação/reordenação/arquivamento de fichas próprias (`Treino A, B, C, D` ou personalizado), visualização de fichas prescritas com identificação completa de CREF/Conselho/versão/revisão e fluxo de **Cópia Pessoal Adaptada** mediante aceite de termo específico.
  - **Modo de Execução Guiada do Treino (C24.3):** player direto de vídeo demonstrativo do aparelho, registro de séries/repetições/carga, cronômetro de descanso baseado no intervalo da ficha, recuperação automática de sessão interrompida (`localStorage` + confirmação real no Firestore) e resumo ao finalizar.
  - **Termos de Ciência e Responsabilidade Versionados (C24.5):** aceite obrigatório com checkbox desmarcado por padrão, hash criptográfico verificável e gestão das minutas versionadas pelo Master (com aviso de *"Minuta sujeita a revisão jurídica antes da publicação definitiva"*).
- **Testes Automatizados (`src/tests/c24GymWorkoutsAndPortal.test.ts`):**
  - 6 novos testes dedicados elevando a suíte total para **100/100 testes aprovados**.

---

## [Roadmap Restante — Aguardando Aprovação] — Ciclo C25
- **Ciclo C25:** Acompanhamento de evolução baseado exclusivamente em dados reais (zero diagnóstico clínico/IA), notificações, privacidade LGPD reforçada, auditoria operacional e testes de segurança integrais do Portal Profissional.

---

## [1.2.0] — Ciclo C23 (Academia Conecta — Personal Trainers Moradores, Portal Profissional, Verificação Manual CREF e Vínculos Bilaterais)

### Adicionado
- **Domínio, Schema, Índices e Segurança (`src/domain/models.ts`, `firebase-blueprint.json`, `firestore.indexes.json`, `firestore.rules`):**
  - Novas subcoleções multi-tenant `/tenants/{tenantId}/gymProfessionals/{userId}`, `/gymProfessionalVerifications/{userId}` (restrito ao Master com observações internas isoladas), `/gymResidentProfiles/{userId}` (estritamente privado ao titular) e `/gymProfessionalLinks/{linkId}` (vínculo bilateral determinístico `professionalUserId_residentUserId`).
  - Regras endurecidas no Cloud Firestore impedindo autoaprovação, autoverificação de CREF e exclusão destrutiva (`allow delete: if false`), aplicando revogação imediata quando o profissional é suspenso pelo Master ou quando qualquer parte encerra o vínculo, validadas via `@firebase/eslint-plugin-security-rules` (0 erros) e implantadas ao vivo no Firebase.
  - Leitura Zero-PII em `/memberships` para profissionais ativos verificados pesquisarem moradores aprovados ao enviar convites sem qualquer acesso a `residentsPrivate`.
- **Autorização Autoritativa no Backend (`server.ts`, `src/services/gymProfessionalService.ts`):**
  - Novo endpoint `POST /api/v1/gym/personal/verify-session` com rate limiting, verificação criptográfica de Firebase ID Token (`RS256` + `email_verified`) e checagem direta no Firestore (`membership.status == 'approved'`, `approvalStatus == 'approved'`, `verificationStatus == 'verified'`, `professionalPortalEnabled == true`).
- **Portal Exclusivo do Personal Trainer (`src/environments/PersonalTrainerLoginPage.tsx`, `src/environments/PersonalTrainerPortalPage.tsx`, `src/App.tsx`):**
  - Rotas dedicadas `/academia/personal/login` e `/academia/personal` reutilizando integralmente o Firebase Authentication existente (e-mail/senha individual, recuperação de senha, verificação de e-mail e logout) com alternância na mesma conta entre **Área do Morador** e **Portal do Personal Trainer**.
  - Gestão completa de alunos ativos, busca, edição de observações profissionais relacionadas ao treino, recebimento/aceite/recusa de solicitações, envio de convites bilaterais (Zero PII), encerramento imediato com preservação de histórico e edição de perfil permitido (mantendo CREF bloqueado após aprovação).
- **Aplicativo dos Moradores & Painel Master (`ResidentGymProfessionals.tsx`, `ResidentGymAccompaniment.tsx`, `ResidentGymHub.tsx`, `AdminGymProfessionalsTab.tsx`, `AdminGymManager.tsx`):**
  - Guia gratuito de Personal Trainers moradores (busca por nome, filtro por especialidade, selo CREF verificado com aviso obrigatório, sem ranking) + formulário de solicitação gratuita de cadastro profissional.
  - Modalidades A (treino por conta própria com aceite obrigatório do termo versionado `v1.0-c23`), B (acompanhamento profissional externo declaratório, nunca verificado e sem acesso à plataforma) e C (vínculo bilateral com personal do Chácara, aceite de convites com autorização LGPD e revogação imediata).
  - Nova aba **Personal Trainers & CREF** no Painel Master da Academia Conecta para cadastro de profissionais moradores, verificação manual do CREF, ativação/suspensão imediata/revogação do Portal Profissional e solicitação de atualização cadastral.
- **Testes Automatizados (`src/tests/c23GymProfessionals.test.ts`):**
  - 6 novos testes dedicados elevando a suíte total para **94/94 testes aprovados**.

---

## [Roadmap Restante — Aguardando Aprovação] — Ciclos C24–C25
- **Ciclo C24:** Dashboard Profissional completo, criação e troca versionada de fichas de treino (reutilizando o catálogo de equipamentos/vídeos de C22 + exercícios sem equipamento, zero IA), Biblioteca Privada de Modelos, execução de treino, Agenda Privada do Profissional (sem reserva da academia), Comunicação Privada vinculada às fichas e termos versionados.
- **Ciclo C25:** Acompanhamento de evolução baseado exclusivamente em dados reais (zero diagnóstico clínico/IA), notificações, privacidade LGPD reforçada, auditoria operacional e testes de segurança integrais do Portal Profissional.

---

## [1.1.0] — Ciclo C22 (Academia Conecta — Equipamentos, Categorias, Grupos Musculares, Vídeos Demonstrativos e QR Codes)

### Adicionado
- **Domínio, Schema e Segurança (`src/domain/models.ts`, `firebase-blueprint.json`, `firestore.rules`, `firestore.indexes.json`):**
  - Modelagem multi-tenant completa das coleções `/tenants/{tenantId}/gymSettings`, `/gymEquipmentCategories`, `/gymMuscleGroups`, `/gymEquipment` e `/gymEquipmentFavorites` (estritamente privado por titular).
  - Regras endurecidas no Cloud Firestore com bloqueio de exclusão destrutiva em `gymEquipment` (`allow delete: if false` — desativação por status preserva histórico), isolamento multi-tenant e auditoria operacional imutável (`module: 'gym'`).
  - Validador estrito `validateAndResolveGymVideoUrl` aceitando exclusivamente links oficiais YouTube (`youtube-nocookie.com`), Vimeo (`player.vimeo.com`) ou URLs HTTPS de vídeo direto, bloqueando HTML/iframe arbitrário e scripts (`javascript:`, `data:`, `vbscript:`).
- **Painel Master (`src/components/admin/AdminGymManager.tsx`, `src/components/admin/GymEquipmentQrModal.tsx`, `AdminDashboard.tsx`):**
  - Cadastro completo de equipamentos (nome, categoria, fabricante, modelo, descrição, quantidade informativa, foto principal + até 4 fotos complementares comprimidas, múltiplos grupos musculares, vídeo demonstrativo seguro, instruções de uso, regulagens, orientações de segurança, fonte do conteúdo, ordem e publicar/desativar).
  - Gestão configurável de Categorias e Grupos Musculares + Configurações Institucionais (aviso de independência e orientações gerais de segurança).
  - Geração de QR Code individual persistente (zero PII) e folha de etiquetas em lote com identidade visual Chácara Conecta, frase *"Escaneie e conheça este equipamento"*, exportação PNG em alta resolução, exportação vetorial SVG e impressão direta.
- **Aplicativo dos Moradores & Rota QR (`src/components/gym/ResidentGymHub.tsx`, `src/components/gym/GymEquipmentDetailView.tsx`, `src/environments/GymEquipmentQrPage.tsx`, `ResidentApp.tsx`, `App.tsx`):**
  - Nova aba **Academia** no App dos Moradores com Home estruturada (Seção 4), busca, filtros por categoria, grupo muscular e favoritos privados, galeria de fotos, player responsivo seguro com aviso demonstrativo obrigatório e seção de orientações/segurança.
  - Rota dedicada `/academia/equipamento/:equipmentId` protegida por `AccessGate` para leitura direta via QR Code físico.

---

## [1.0.0] — Ciclo C21 (Homologação Final da Expansão e Publicação Assistida)

### Homologado e Finalizado
- **Auditoria Final de Segurança e Escopo (`ResidentApp.tsx`, `ResidentCommercialGuide.tsx`, `server.ts`, `docker-compose.yml`):**
  - Sanitização rigorosa de URLs externas (sites e perfis Instagram) bloqueando protocolos inválidos (`javascript:`, `data:`, `vbscript:`) via validação explícita com `URL`.
  - Ajuste do endpoint `/api/ready` para validar ativos PWA diretamente em `dist/` dentro de containers Docker de produção e atualização do `docker-compose.yml` para `v1.0.0 / C21` com pass-through opcional de chaves VAPID.
  - Verificação automatizada (`src/tests/c21FinalHomologation.test.ts`) cobrindo sincronia de versões (`1.0.0 / C21`), diretrizes permanentes (3 perfis oficiais, cadastro somente Lote, 6 carimbos 2027, selo MODTRAX), ausência de módulos fora de escopo (Chácara TV, financeiro, classificados, IA, grupos sociais), coleções/regras do Firestore e artefatos de deploy.
- **Publicação Assistida (`docs/DEPLOY_COOLIFY_MODTRAX.md`, `PROJECT_STATUS.md`, `README.md`):**
  - Roteiro completo de implantação assistida em produção no Coolify / VPS MODTRAX, Firebase Auth/Firestore, Web Push VAPID e validação em dispositivos Android/iOS atualizado para `v1.0.0`.

---

## [0.6.0] — Ciclo C20 (Evolução de Experiência, Performance e Distribuição Mobile/PWA)

### Adicionado e Otimizado
- **Performance & Code Splitting (`App.tsx`, `vite.config.ts`, `DesignSystem.tsx`, `server.ts`):**
  - Carregamento sob demanda (`React.lazy` + `Suspense` com `AppShellSkeleton`) separado para os 5 ambientes (`/`, `/admin`, `/parceiros`, `/super-admin` e `/checkin`), reduzindo o JavaScript inicial baixado pelo morador no celular.
  - Divisão estratégica de bundles (`vendor-react`, `vendor-firebase`, `vendor-ui`, `vendor-qr`) e políticas de `Cache-Control` no Express em produção (`public, max-age=31536000, immutable` para `/assets/*` com hash; `no-cache, no-store, must-revalidate` para `sw.js`, `sw-push.js`, `manifest.webmanifest` e `index.html`).
  - `ResilientImage` otimizado com `loading="lazy"`, `decoding="async"` e prop `priority` na imagem Hero (LCP) + regras Workbox `runtimeCaching` para imagens locais (`CacheFirst`) e remotas (`StaleWhileRevalidate`).
- **Distribuição Mobile / PWA & Ergonomia (`vite.config.ts`, `usePWAInstall.ts`, `DesignSystem.tsx`, `ResidentApp.tsx`, `index.css`):**
  - Inclusão de **App Shortcuts** no Web App Manifest (`Chácara Pass`, `Guia Comercial`, `Mural de Memórias` e `Patrocinadores`), `lang: "pt-BR"` e `categories`.
  - Fluxo ativo de atualização do Service Worker (`usePWAUpdate` + `PWAUpdatePrompt` com ação *"Atualizar agora"*) e novo card **Aplicativo Mobile & Experiência PWA** na aba *Perfil* do morador (modo de acesso, status online/offline, botão de instalação e verificação manual de atualizações).
  - Ergonomia mobile refinada (`touch-action: manipulation`, `overscroll-behavior-y: contain`, `prefers-reduced-motion`, `aria-current="page"` na navegação inferior e retorno suave ao topo na troca de abas) e endpoint `/api/ready` enriquecido com `pwaReady` e `mobileDistribution`.

---

## [0.5.0] — Ciclo C17 (Mural de Memórias e Melhorias de Engajamento Comunitário)

### Adicionado
- **Mural de Memórias Multi-Tenant com Moderação Obrigatória (`firebase-blueprint.json`, `firestore.rules`, `models.ts`, `memoryWallService.ts`, `TenantContext.tsx`):**
  - Novas subcoleções `/tenants/{tenantId}/memoryAlbums/{albumId}`, `/tenants/{tenantId}/memoryPhotos/{photoId}` e `/tenants/{tenantId}/memoryPhotos/{photoId}/likes/{userId}` com Security Rules Zero-Trust validadas via `@firebase/eslint-plugin-security-rules` (0 erros) e implantadas ao vivo no Firebase.
  - Segurança editorial garantida na base: envios de moradores entram obrigatoriamente com `moderationStatus == 'pending'`, `featured == false` e `likesCount == 0`, somente em álbuns publicados com envio habilitado (`allowResidentSubmissions == true`), e só aparecem no mural público após aprovação pelo Gestor Geral.
  - Curtidas/celebrações atômicas via transação (`runTransaction`) pareadas com `existsAfter`/`!existsAfter` no documento de curtida do usuário, impedindo manipulação do contador.
- **Gestão e Fila de Moderação (`AdminMemoriesManager.tsx`, `AdminDashboard.tsx`):**
  - Nova seção **Mural de Memórias (C17)** no Painel Administrativo com KPIs, gestão de álbuns (vinculáveis a eventos do calendário), fila de moderação dedicada (Aprovar, Aprovar com Destaque, Recusar) e publicação direta de fotos oficiais com compressão de imagem no cliente.
- **Experiência Comunitária e Engajamento sem Ranking (`ResidentMemoriesWall.tsx`, `ResidentApp.tsx`):**
  - Nova área **Mural de Memórias** na aba Comunidade (`?tab=memories`), filtros por ano e álbum, galeria editorial, Lightbox com navegação, curtir/celebrar, compartilhamento, envio de fotos pelo morador com painel *"Meus envios"* (rastreando status de moderação), prévia do mural e card pessoal *"Sua Participação na Comunidade"* na Tela Inicial (sem ranking, sem pontos) e atalho *"Ver Álbum de Fotos no Mural"* diretamente no modal dos eventos vinculados.

---

## [0.4.0] — Ciclo C16 (Guia Comercial Externo)

### Adicionado
- **Guia Comercial Externo Multi-Tenant (`firebase-blueprint.json`, `firestore.rules`, `models.ts`, `commercialGuideService.ts`, `TenantContext.tsx`):**
  - Nova subcoleção `/tenants/{tenantId}/commercialGuide/{businessId}` com validação completa nas Security Rules (`isValidCommercialGuideItem`, isolamento por `tenantId`, leitura restrita a moradores aprovados, criação/edição pelo Gestor Geral e exclusão por Admin do Tenant), validada via `@firebase/eslint-plugin-security-rules` (0 erros) e implantada ao vivo no Firebase.
  - Categorias padronizadas (`Alimentação & Mercados`, `Saúde & Farmácias`, `Serviços Residenciais`, `Pet & Veterinária`, `Beleza & Bem-Estar`, `Educação & Esporte`, `Automotivo & Conveniência`, `Outros Serviços`), ordenação editorial (`featured` > `displayOrder` > alfabética) e compressão otimizada de logotipos/imagens.
- **Gestão pelo Gestor Geral (`AdminCommercialGuideManager.tsx`, `AdminDashboard.tsx`):**
  - Nova seção **Guia Comercial (C16)** no Painel Administrativo com KPIs (ativos, atendimento/delivery no bairro, categorias cobertas, inativos), busca, filtros por categoria/status, ativação/inativação rápida, sincronização com Cloud Firestore e modal completo de cadastro/edição.
- **Experiência no Aplicativo dos Moradores (`ResidentCommercialGuide.tsx`, `ResidentApp.tsx`):**
  - Nova área dedicada **Guia Comercial** na aba Comunidade (com suporte a deep-link `?tab=guide`) e vitrine de acesso rápido na Tela Inicial, oferecendo busca instantânea, filtros por categoria, filtro *"Atende no bairro / Delivery"*, ações diretas (WhatsApp, Ligar, Instagram, Site) e modal de detalhes — mantendo separação clara em relação a **Nossos Patrocinadores (C15)** e **Clube de Benefícios**, sem classificados entre moradores e sem cobranças.

---

## [0.3.0] — Ciclo C15 (Divulgação Simplificada dos Patrocinadores — Programa Anual 2027)

### Adicionado e Simplificado
- **Programa Anual 2027 (1 Patrocinador Master + 6 Patrocinadores Oficiais):**
  - Categorias comerciais padronizadas em **Master** (`tier: 'master'`) e **Oficial** (`tier: 'official'`), preservando compatibilidade de leitura e Security Rules com registros históricos (`'gold'`, `'supporter'`, `'institutional'`).
  - Hierarquia visual explícita: o **Patrocinador Master** possui maior destaque visual (card/banner em largura total com selo dourado/floresta), enquanto os **6 Patrocinadores Oficiais** possuem destaque visual equivalente entre si em grade balanceada ordenada por `displayOrder`.
- **Cadastro Completo pelo Gestor Geral (`AdminSponsorsManager.tsx`, `sponsorService.ts`, `models.ts`, `firestore.rules`, `firebase-blueprint.json`):**
  - Suporte aos 12 campos oficiais do C15: Nome da empresa, Logotipo (URL ou upload comprimido em moldura neutra `object-contain`), Imagem promocional (URL ou upload comprimido), Descrição institucional, Segmento, Site, Instagram, WhatsApp, Categoria (`Master` | `Oficial`), Período de divulgação (`validFrom` e `validUntil`), Status (`Ativo` | `Inativo`) e Ordem de exibição (`displayOrder`).
  - Remoção de métricas de TV, controle de contrapartidas, contratos ou obrigações comerciais.
- **Área "Nossos Patrocinadores" e 4 Posicionamentos de Marca (`ResidentApp.tsx`):**
  - Exibição das marcas na **Tela Inicial (Home)**, na área dedicada **Nossos Patrocinadores**, nas **Páginas dos Eventos** (cards e modal de programação) e na **Vitrine de Banners Promocionais**, com links externos clicáveis para Site, Instagram e WhatsApp.
  - **Clube de Benefícios preservado como funcionalidade independente**, sem exigir que patrocinadores ofereçam descontos ou benefícios para serem divulgados.

---

## [0.2.0] — Ciclo C14 (Segurança, Chácara Pass Digital, Regra Única de Recompensa, Auditoria Real de Notificações e Homologação)

### Adicionado e Endurecido
- **C14.1 — Segurança & Check-in Atômico do Chácara Pass (`server.ts`, `chacaraPassService.ts`, `firestore.rules`):**
  - Verificação criptográfica fail-closed de Firebase ID Tokens (`verifyFirebaseIdToken`) e proteção anti-concorrência (`acquireCheckinBurstLock` retornando HTTP `409 concurrent_request`) no endpoint `/api/v1/chacara-pass/guard`.
  - Check-in convertido para transação atômica (`runTransaction`) no Cloud Firestore com bloqueio explícito de eventos em `draft` ou `cancelled`, prevenção de duplicidade e validação autoritativa por `request.time`.
  - Security Rules endurecidas com validação direta do documento do evento (`isValidResidentPassCheckinEvent`), bloqueando gravações diretas que forjem `countsForEdition`, `editionYear` ou check-in em evento cancelado/rascunho; lintadas com 0 erros/avisos e implantadas ao vivo no Firebase.
- **C14.2 — Carimbos Colecionáveis & Histórico Anual (`ResidentChacaraPass.tsx`, `StampConquestOverlay.tsx`):**
  - Preservação integral das 6 artes oficiais da Edição 2027 com aparência de tinta carimbada no passaporte (escala de cinza + badge `"Pendente"` antes do check-in; animação de carimbo aplicado + versão colorida + congratulação após check-in), upload de artes no cadastro de eventos e seletor de edições anuais preservando histórico.
- **C14.3 — Regra Única de Elegibilidade à Recompensa Final (`models.ts`, `AdminChacaraPassManager.tsx`, `ResidentChacaraPass.tsx`, `chacaraPassService.ts`, `demoData.ts`):**
  - Elegibilidade estritamente condicionada à participação em **TODOS os eventos oficiais** da edição anual (`0 de 6 eventos` até `6 de 6 eventos` em 2027), removendo premiações fictícias pré-cadastradas (`DEMO_PASS_REWARDS = []`) e qualquer meta parcial, pontuação ou ranking.
  - Mensagem oficial de conclusão: *“Parabéns! Você completou o Chácara Pass 2027 e participou de todos os nossos eventos oficiais!”*.
  - Gestão administrativa completa: configuração auditada dos eventos oficiais da edição (`edition_official_events_updated`) sem prejudicar check-ins já conquistados, cadastro opcional da recompensa final, listagem de moradores elegíveis, registro atômico de entrega à prova de duplicidade (`recordFinalRewardDeliveryByAdminInFirestore` + `existing().status != 'redeemed'` nas Rules + ação `reward_delivery_recorded`) e exportação CSV Zero-PII (`buildEligibleResidentsCsv`).
- **C14.4 — Auditoria Real de Notificações Web Push (`public/sw-push.js`, `vite.config.ts`, `server.ts`, `communicationService.ts`, `AdminCommunicationManager.tsx`, `ResidentApp.tsx`):**
  - Service Worker real de push em segundo plano (`/public/sw-push.js` integrado via `workbox.importScripts`), inscrição real via `PushManager.subscribe` com chave pública VAPID, teste real de notificação em primeiro plano, aviso explícito de requisito iOS 16.4+ PWA (Tela de Início), endpoints `/api/v1/notifications/status` e `/api/v1/notifications/dispatch` (via `web-push`) com detecção e marcação automática de tokens inválidos/expirados (`HTTP 404/410`).
- **C14.5 — Homologação Automatizada (`src/tests/c14Homologation.test.ts`):**
  - 11 novos cenários dedicados cobrindo QR inválido/expirado/revogado, evento cancelado/rascunho, morador não aprovado, isolamento multi-tenant, falha offline, concorrência, gravação direta não autorizada, coleção incompleta vs. completa, eventos extras, entrega duplicada, notificações e regressão (total: 53 testes Vitest passando).

---

## [0.1.0] — Ciclos C10, C11, C12 e C13 (Sorteios & Enquetes, Auditoria Operacional, PWA/Capacitor & Homologação Coolify)

### Adicionado
- **Ciclo C10 — Sorteios Comunitários Auditáveis & Enquetes Anônimas (`AdminGiveawaysPollsManager.tsx`, `ResidentRafflesPolls.tsx`, `communityEngageService.ts`):**
  - Persistência real no Cloud Firestore em `/polls/{pollId}` + `/votes/{userId}` (voto único anônimo e atômico via `writeBatch` + `existsAfter` nas Security Rules) e `/raffles/{raffleId}` + `/entries/{userId}` (inscrição única gratuita, opção de elegibilidade vinculada a check-in no Chácara Pass e sorteio justo com `crypto.getRandomValues` selado com trava de estado terminal e código de auditoria).
- **Ciclo C11 — Indicadores Operacionais, Auditoria Imutável & Governança de Segurança (`AdminReportsAuditManager.tsx`):**
  - Substituição definitiva do placeholder de relatórios por painel 100% operacional (zero métricas financeiras), exportação CSV, impressão, console unificado de auditoria append-only (`/auditLogs` + `/passAuditLogs`) e painel de postura de segurança RBAC (3 perfis) e LGPD.
- **Ciclo C12 — Validação PWA & Empacotamento Android (Capacitor):**
  - Sincronização `lang="pt-BR"` em `index.html` e `metadata.json`, aviso offline esclarecendo validação online obrigatória para Chácara Pass/votos/sorteios, e guia completo de build Android APK/AAB e validação iOS Safari em `docs/MOBILE_PWA_CAPACITOR.md`.
- **Ciclo C13 — Homologação e Implantação Coolify / VPS MODTRAX:**
  - Hardening de `server.ts` com cabeçalhos HTTP de segurança (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `HSTS` em produção), probe de prontidão `GET /api/ready`, `Dockerfile` com usuário não-root `node`, `docker-compose.yml` e `.env.example` atualizados para `C13`, runbook `docs/DEPLOY_COOLIFY_MODTRAX.md` e ampliação da suíte Vitest para 42 testes.

---

## [0.1.0] — Ciclo C09 (Chácara Pass Digital, QR Code por Evento & Exclusão Definitiva de Financeiro)

### Adicionado
- **Chácara Pass Digital (Passaporte Clássico Ilustrado):** Nova aba **Chácara Pass** no Aplicativo dos Moradores (`src/components/pass/ResidentChacaraPass.tsx`) com capa verde floresta e brasão dourado, edição anual, identificação do morador, carimbos ilustrados conquistados vs. pendentes, barra de progresso, conquistas, recompensas integradas ao Clube de Benefícios e regulamento oficial.
- **QR Code Exclusivo por Evento & Gestão Antifraude (`src/components/admin/EventQrCodeModal.tsx`):** Todo evento possui token imprevisível gerado automaticamente em `/tenants/{tenantId}/events/{eventId}/passConfig/qr` (ilegível por moradores, zero PII no QR), com exportação PNG de alta resolução (cartaz 1800×2400px), SVG para gráfica, impressão direta, compartilhamento, ativação/pausa do check-in, janela temporal, preparação opcional para QR dinâmico (`qrMode`), revogação/regeneração e correção manual de registros mediante justificativa auditada.
- **Carimbo Personalizado no Cadastro de Eventos (`AdminEventsManager.tsx`):** Upload de imagem do carimbo com compressão automática, 6 ilustrações exclusivas para a Edição 2027 e configuração por evento (`passCountsForEdition`) para distinguir eventos oficiais de eventos extras.
- **Scanner no App (`QrScannerModal.tsx`) & Check-in via Câmera Nativa (`/checkin` — `CheckinLandingPage.tsx`):** Leitura via `BarcodeDetector` + fallback `jsQR`, preservação automática do contexto do evento durante login, validação autoritativa online via `/api/v1/chacara-pass/guard` + Firestore `request.time`, prevenção de duplicidade por ID determinístico `${eventId}_${userId}`, bloqueio de confirmação offline e animação de conquista (`StampConquestOverlay.tsx`).
- **Painel Chácara Pass (`/admin` -> Chácara Pass — `AdminChacaraPassManager.tsx`):** 8 indicadores exclusivos de participação (check-ins por evento, participantes únicos, passaportes ativos, carimbos distribuídos, participação recorrente, presença em todos os eventos oficiais, recompensas desbloqueadas e resgatadas), inicialização não destrutiva dos 6 rascunhos oficiais da Edição 2027 (*Carnaval da Chácara*, *Saint Patrick’s Day*, *Festa Junina*, *Piquete do Chácara*, *Halloween* e *Natal Encantado*), CRUD de recompensas com destaque para o benefício do último evento, validação de códigos de resgate (`CP27-XXXXXX`) e trilha de auditoria imutável (`passAuditLogs`).
- **Persistência, Índices & Testes:** Atualização de `firebase-blueprint.json`, criação de `firestore.indexes.json`, atualização e implantação de `firestore.rules` (0 erros ESLint) e ampliação da suíte Vitest para 36 testes automatizados.

### Alterado / Removido
- **Exclusão Definitiva do Escopo Financeiro:** Remoção permanente de `canAccessFinancialModule` e de qualquer referência ou previsão de prestação de contas, receitas, despesas, orçamentos, saldos, demonstrativos financeiros, pagamentos ou gestão financeira de patrocinadores no domínio, painel administrativo e roadmap.

---

## [0.1.0] — Ciclo C08 (Participação Comunitária, Calendário de Food Trucks, Pet do Chácara & 3 Perfis)

### Adicionado
- **Calendário de Food Trucks (`/tenants/{tenantId}/foodSchedules/{scheduleId}`):** Novo componente interativo `FoodTruckCalendarView` disponível no Aplicativo dos Moradores (`Food Trucks`) e no Painel Administrativo (`Calendário Trucks`), com visualização mensal, destaque de datas com food trucks confirmados, horário, local, prato em destaque e gestão completa pelo **Gestor geral** e **Gestor agenda trucks** (`isFoodScheduleManager` em `firestore.rules`).
- **Pet do Chácara (`/tenants/{tenantId}/pets/{petId}`):** Novo módulo comunitário `PetChacaraBoard` substituindo a seção Moradores no Painel Admin e acessível no App dos Moradores, permitindo cadastrar pets com foto (upload com compressão automática no navegador), nome do pet, espécie/raça, nome do tutor, telefone/WhatsApp, endereço no bairro e alerta de pet perdido — com leitura estritamente protegida a membros aprovados no Cloud Firestore.
- **Gestão de Participação Comunitária & RSVP (Ciclo C08):** Novo `AdminParticipationManager` com resumo operacional de confirmações (adultos, crianças, convidados e taxa de ocupação), campo de observações operacionais no RSVP, exportação CSV Zero-PII (`buildAttendanceCsv`) e gestão completa da fila de sugestões com respostas oficiais.

### Alterado
- **Apenas 3 Tipos de Cadastro:** Perfis oficiais simplificados em toda a plataforma para exatamente 3 tipos: **Morador**, **Gestor geral** e **Gestor agenda trucks** (`REGISTRATION_ROLES`). A fila de aprovação e gestão de perfis foi organizada dentro de `Configurações -> Cadastros & Perfis (3 Tipos)`.

### Removido
- **Financeiro (C10) e Inteligência Artificial (C11):** Removidos integralmente do Painel Administrativo, Dashboard, Super Admin, catálogo de entidades e variáveis de ambiente.

---

## [0.1.0] — Ciclo C07 (Patrocinadores e Parceiros)

### Adicionado
- **Schema & Regras Zero-Trust de Patrocinadores (`Sponsor` expandido + subcoleção `SponsorCampaign`):** Expansão da entidade `Sponsor` (`category`, `residentBenefit`, `contactPhone`, `whatsapp`, `instagram`, `websiteUrl`, `logoUrl`, `validUntil`, `eventIds` limitado a `<= 20`, `tvImpressionsCount`, `appViewsCount`), regra de incremento atômico transparente de `appViewsCount` em `+1` para moradores aprovados (`existing().appViewsCount + 1`), bloqueio de edição para contratos expirados (restrito ao Super Admin MODTRAX) e criação da subcoleção `/tenants/{tenantId}/sponsors/{sponsorId}/campaigns/{campaignId}` em `firebase-blueprint.json`, `DRAFT_firestore.rules` e `firestore.rules`, auditadas via ESLint (0 erros) e implantadas no Firebase.
- **Serviço de Patrocinadores e Campanhas (`src/services/sponsorService.ts`):** CRUD real no Cloud Firestore para patrocinadores e campanhas, incremento atômico `increment(1)` para visualizações no app com deduplicação por sessão em `TenantContext.tsx`, validação sincronizada (`validateSponsorInput`, `validateSponsorCampaignInput`) e tratamento centralizado via `handleFirestoreError`.
- **Módulo Administrativo de Patrocinadores (`/admin` -> Patrocinadores):** Componente `AdminSponsorsManager` com KPIs em tempo real (Ativos, Cotas Master & Ouro, Visualizações no App, Campanhas), filtros por status e cota, preservação rigorosa de logotipos oficiais (`object-contain`, sem cortes ou filtros — Seção 14), vinculação com eventos comunitários, gestão da subcoleção `/campaigns` e respeito ao bloqueio de contratos expirados.
- **Transparência & Campanhas no Portal dos Parceiros (`/parceiros` -> Patrocinadores):** Seleção de marcas com logotipo preservado, painel de transparência de visualizações no app e impressões em campanhas, eventos apoiados e visualização/gestão da subcoleção `/campaigns` controlada por RBAC (`canManageSponsors`).
- **Clube de Benefícios & Campanhas no App dos Moradores (`/` -> Início):** Cards de patrocinadores com logotipo preservado e modal interativo **Ver Benefício & Campanhas** carregando campanhas ativas de `/campaigns`, exibindo canais oficiais e registrando visualizações únicas por sessão via `trackSponsorAppView`.
- **Testes Automatizados (`firestore.rules.test.ts`):** Ampliação para 25 testes Vitest cobrindo RBAC `canManageSponsors`, validadores de patrocinadores e campanhas e integridade das regras/blueprint de C07.

---

## [0.1.0] — Ciclo C06 (Gastronomia e Cardápios)

### Adicionado
- **Schema & Regras Zero-Trust de Gastronomia (`FoodPartner` expandido + subcoleção `MenuItem`):** Expansão da entidade `FoodPartner` (`coverImage`, `servingToday`, `scheduleSummary`, `hours`, `whatsapp`, `instagram`, `hasVegetarian`, `hasVegan`, `glutenInfo`, `lactoseInfo`, `eventIds` limitado a `<= 20`) e criação da subcoleção escalável `/tenants/{tenantId}/foodPartners/{partnerId}/menuItems/{itemId}` em `firebase-blueprint.json`, `DRAFT_firestore.rules` e `firestore.rules`, validadas via ESLint (0 erros) e implantadas no Firebase.
- **Serviço de Gastronomia e Cardápios (`src/services/gastronomyService.ts`):** CRUD completo no Cloud Firestore para estabelecimentos e itens de cardápio com validação sincronizada (`validateFoodPartnerInput`, `validateFoodMenuItemInput`), consultas com `limit` e tratamento centralizado via `handleFirestoreError`.
- **Módulo Administrativo de Gastronomia (`/admin` -> Gastronomia):** Componente `AdminGastronomyManager` com KPIs em tempo real (Ativos, Atendendo Hoje, Opções Veg/Veganas, Itens de Cardápio), filtros por status/categoria/atendimento hoje, vinculação com eventos comunitários, aviso declarativo obrigatório de alergênicos (Seção 10) e modal de gestão da subcoleção `/menuItems`.
- **Autoatendimento no Portal dos Parceiros (`/parceiros`):** Gestão operacional para estabelecimentos gastronômicos (alternar **Atendendo Hoje**, editar horários e declaração de alergênicos, publicar/pausar/remover itens do cardápio em `/menuItems`) com validação RBAC (`canManageGastronomy` / proprietário).
- **Cardápio Vivo no Aplicativo dos Moradores (`/` -> Gastronomia):** Modal gastronômico integrado à subcoleção `/menuItems` exibindo categoria, preço, disponibilidade em tempo real, indicadores Vegetariano/Vegano, nota individual de alergênicos por item, resumo Glúten/Lactose, aviso declarativo do estabelecimento e canais de contato (WhatsApp/Instagram).
- **Testes Automatizados (`firestore.rules.test.ts`):** Ampliação para 22 testes Vitest cobrindo RBAC `canManageGastronomy`, validadores de estabelecimentos/cardápios (exigindo `allergenDisclaimer` e limite `eventIds <= 20`) e regras/blueprint de C06.

---

## [0.1.0] — Ciclo C05 (Comunicação e Notificações — Web Push / FCM)

### Adicionado
- **Schema & Regras Zero-Trust de Comunicação (`Announcement` expandido + `NotificationSubscription`):** Expansão da entidade `Announcement` (`category`, `channels` limitado a `<= 4`, `expiresAt`) e criação da coleção `/tenants/{tenantId}/notificationSubscriptions/{userId}` (`platform`, `permissionStatus`, `enabled`, `topics` limitado a `<= 6`, `deviceLabel` — Zero PII) em `firebase-blueprint.json`, `DRAFT_firestore.rules` e `firestore.rules`, validadas via ESLint (0 erros) e implantadas no Firebase.
- **Serviço de Comunicação e Notificações (`src/services/communicationService.ts`):** CRUD real de comunicados oficiais no Cloud Firestore, detecção real de plataforma e permissão de notificações (`Notification.permission`), persistência de assinaturas Push/FCM e gerador de texto estruturado (Zero PII) pronto para grupos de WhatsApp (`buildWhatsAppAnnouncementText`).
- **Central Administrativa de Comunicação (`/admin` -> Comunicação):** Componente `AdminCommunicationManager` com KPIs em tempo real (Publicados, Rascunhos, Alta/Urgente, Assinantes Push/FCM), filtros por status e prioridade, modal de criação/edição, transições rápidas (`draft` -> `published` -> `expired`), bloqueio de edição de avisos expirados (espelhando `firestore.rules`), cópia 1-clique formatada para WhatsApp e painel de assinaturas Push/FCM (Zero PII).
- **Opt-In Real de Alertas Push/FCM & Destaque de Prioridade no App dos Moradores (`/`):** Solicitação real da permissão nativa do navegador (`Notification.requestPermission()`), seleção de tópicos (`events`, `urgent`, `gastronomy`, `general`) persistida em `/notificationSubscriptions/{userId}`, destaques visuais para comunicados `Urgente` e `Alta Prioridade` e transparência técnica sobre chaves VAPID/FCM de produção.
- **Testes Automatizados (`firestore.rules.test.ts`):** Ampliação para 19 testes Vitest cobrindo RBAC `canManageCommunications`, validadores C05 (`validateAnnouncementInput`, `validateNotificationSubscriptionInput`) e integridade das regras/blueprint de C05.

---

## [0.1.0] — Ciclo C04 (Aplicativo dos Moradores — Integração Real)

### Adicionado
- **Persistência Real de Confirmação de Presença (RSVP) & Cancelamento:** Integração com `/tenants/{tenantId}/events/{eventId}/confirmations/{userId}` em `src/services/residentAppService.ts`, permitindo criar, editar e cancelar presenças no Cloud Firestore com total estimado do grupo.
- **Preferências do Morador (Favoritos & Leitura de Comunicados):** Nova entidade `ResidentPreference` (`/tenants/{tenantId}/residentPreferences/{userId}`) com limites estritos de array (`<= 30` favoritos, `<= 50` comunicados lidos), filtros de **Minhas Presenças** e **Favoritos** em Eventos/Gastronomia e controle individual de comunicados lidos na Central de Notificações.
- **Canal de Sugestões Comunitárias no Cloud Firestore:** Nova entidade `Suggestion` (`/tenants/{tenantId}/suggestions/{suggestionId}`) com envio persistido, validação sincronizada (`validateSuggestionInput`), acompanhamento de status (`Enviada`, `Em análise`, `Respondida`) e exibição de retorno da comissão.
- **Leitura Real de Comunicados, Gastronomia e Patrocinadores & Contagem Regressiva Dinâmica:** Carregamento de `/announcements`, `/foodPartners` e `/sponsors` do tenant autenticado e cálculo dinâmico de data e contagem regressiva com base no próximo evento em destaque.
- **Regras Zero-Trust & Testes (16 testes):** Atualização de `firebase-blueprint.json`, `DRAFT_firestore.rules` e `firestore.rules` (implantadas no Firebase com 0 erros ESLint) e ampliação da suíte Vitest para 16 testes.

---

## [0.1.0] — Ciclo C02 (Gestão de Eventos e Calendário)

### Adicionado
- **Modelagem & Segurança Firestore de Eventos e Programação:** Expansão da entidade `Event` (`timeRange`, `coverImage`, `estimatedAudience`, `audienceClassification`, `regulationSummary`, `attractions`, `foodPartnersIds`, `sponsorIds`) e criação da subcoleção `EventSchedule` (`/tenants/{tenantId}/events/{eventId}/schedules/{scheduleId}`) em `firebase-blueprint.json`, `DRAFT_firestore.rules` e `firestore.rules`, com regras Zero-Trust validadas via ESLint e implantadas no Firebase.
- **Serviço Cloud Firestore de Eventos (`src/services/eventService.ts`):** CRUD real no Cloud Firestore com validações sincronizadas (`validateEventInput`, `validateEventScheduleInput`), controle RBAC (`canManageEvents`), bloqueio de edição para eventos finalizados/cancelados e consultas limitadas (`limit`).
- **Módulo Administrativo de Eventos e Calendário (`/admin` -> Eventos):** Componente `AdminEventsManager` com criação/edição completa de eventos, controle de status (`draft`, `published`, `rescheduled`, `cancelled`, `completed`), vinculação de estabelecimentos gastronômicos e patrocinadores, construtor de programação por horários (`EventSchedule`) e alternância entre visualização em Cards e Calendário Anual.
- **Calendário Anual e Programação no App dos Moradores (`/` -> Eventos):** Visão `Calendário Anual` agrupada por mês com ocultação de rascunhos (`draft`), timeline de programação por horários (`Programação por Horários`) e exibição de gastronomia e patrocinadores vinculados no modal de detalhes do evento.
- **Testes Automatizados (`firestore.rules.test.ts`):** Ampliação para 14 testes cobrindo validações de eventos, programação horária, matriz RBAC `canManageEvents` e integridade das regras/blueprint de C02.

### Removido
- **Chácara TV (`/tv`, Ciclo C03):** Removido do escopo a pedido do usuário (rota `/tv`, `ChacaraTVPlayer.tsx`, itens de menu e dados demonstrativos de TV). O próximo ciclo evolutivo passa a ser **Ciclo C04 — Aplicativo dos moradores (integração real)**.

---

## [0.1.0] — Ciclo C01 (Autenticação, Moradores, Multi-Tenancy e Permissões)

### Adicionado
- **Autenticação Completa Firebase (Seção 8):** Cadastro por e-mail e senha (`createUserWithEmailAndPassword` + `sendEmailVerification`), login por e-mail e senha (`signInWithEmailAndPassword`), redefinição de senha (`sendPasswordResetEmail`), verificação de e-mail, login com Google (`signInWithPopup`) e encerramento de sessão (`signOut`) em `src/services/residentService.ts` e `src/components/auth/ResidentAuthAndProfile.tsx`.
- **Cadastro de Moradores com Isolamento LGPD (Seções 8 e 22):** Formulário completo com Nome completo, E-mail, Telefone, Rua, Número da residência, Foto opcional, Preferências de comunicação (`commPush`, `commEmail`, `commWhatsapp`) e consentimento LGPD obrigatório (`lgpdConsent`), persistido em coleção isolada `/tenants/{tenantId}/residentsPrivate/{userId}` sem solicitar CPF ou documentos pessoais.
- **4 Estados de Aprovação & Bloqueio Anti-Autoaprovação:** Implementação dos estados `pending_approval` (Aguardando aprovação), `approved` (Aprovado), `rejected` (Rejeitado) e `suspended` (Suspenso), com bloqueio de conteúdo exclusivo comunitário para usuários não aprovados e prevenção de autoaprovação nas regras do Cloud Firestore (`firestore.rules`).
- **Fila de Aprovação Administrativa & Gestão RBAC (`/admin` -> Moradores):** Módulo completo no Painel Administrativo para filtrar moradores por status, aprovar, rejeitar, suspender, atribuir os 11 perfis RBAC e inspecionar dados LGPD restritos apenas à Administração Oficial (`community_admin` e `super_admin_modtrax`), mantendo a separação em relação à Comissão de Eventos (Seção 20).
- **Provisionamento e Personalização Multi-Tenant (`/super-admin` e `/admin` -> Configurações):** Formulários reais para provisionar novas comunidades/tenants no Cloud Firestore e personalizar nome, slogan e paleta de cores por tenant.

---

## [0.1.0] — Ciclo C00 (Fundação, Arquitetura e Identidade Visual)

### Adicionado
- **Arquitetura Modular & Multi-Tenant:** Estrutura de domínio (`src/domain/models.ts`) e contexto multi-tenant (`src/context/TenantContext.tsx`) com suporte a múltiplas comunidades (`chacara-das-nascentes` e `reserva-do-vale`).
- **Design System & Identidade Visual:** Paleta oficial (`#143D30`, `#39775B`, `#C8AD77`, `#F5F2E9`, `#242424`), tipografia editorial (`Fraunces`, `Plus Jakarta Sans`, `JetBrains Mono`) e assinatura institucional `Desenvolvido por MODTRAX | Versão 0.1.0`.
- **Cinco Ambientes Integrados:** Aplicativo dos Moradores (`/`), Painel Administrativo (`/admin`), Chácara TV (`/tv`), Portal dos Parceiros (`/parceiros`) e Super Admin MODTRAX (`/super-admin`).
- **Firebase & Segurança Zero-Trust:** Provisionamento do Cloud Firestore, blueprint (`firebase-blueprint.json`), especificação de segurança (`security_spec.md`) e regras (`firestore.rules`) validadas sem erros pelo `@firebase/eslint-plugin-security-rules`.
- **PWA & Preparação Android:** Manifest PWA, Service Worker via `vite-plugin-pwa`, ícones PNG/SVG, guia de instalação no iPhone (Safari) e `capacitor.config.json` (`br.com.modtrax.chacaraconecta`).
- **Backend & DevOps:** Servidor Express (`server.ts`) com endpoint `/api/health`, suíte de testes Vitest (`firestore.rules.test.ts`), `Dockerfile` e `docker-compose.yml` para Coolify / VPS MODTRAX.
