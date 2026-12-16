# Enquete em formato de concurso (fotos, vídeos e quesitos) — design curto

## Intenção
O gestor quer rodar votações como "Casa mais decorada": cada participante (casa) tem fotos e
vídeos enviados pelos moradores ao gestor, e os moradores votam por quesitos
(ex.: Criatividade, Iluminação, Tema natalino).

## Objetivos
- Novo tipo de enquete **Concurso**, ao lado da enquete simples (que continua igual).
- Cada participante: nome, descrição curta, até 10 fotos e até 3 vídeos (arquivo enviado ou link YouTube/Vimeo).
- Quesitos (1 a 6). O morador escolhe **um participante por quesito** e envia tudo de uma vez (voto único, anônimo).
- Resultado por quesito e classificação geral (soma dos quesitos).
- Até 30 participantes por concurso.

## Não-objetivos
- Notas de 1 a 10 por casa (cansativo com muitas casas); conversão/compactação de vídeo no servidor.
- Apagar do disco arquivos que deixaram de ser usados (igual às outras imagens do sistema).

## Decisões (chamadas minhas)
- **Parcial escondida no concurso:** o morador só vê o resultado quando o gestor encerra (evita efeito manada).
  O gestor vê a apuração ao vivo. Enquete simples segue mostrando percentuais.
- **Fotos:** mesmo fluxo das imagens de eventos (reduz no celular, até 3 MB, volume do VPS) — rota `poll-media`.
- **Vídeos:** envio em partes de 8 MB (`/api/v1/uploads/poll-video/chunk`), até 500 MB por vídeo,
  com barra de progresso. Partes evitam o tempo-limite do proxy em uploads longos. Assinatura do arquivo
  conferida (MP4/MOV/WebM). Servido com suporte a avanço (Range).
- **Voto:** mesmo modelo atual (lote atômico no app + regras). O voto guarda `choices` {quesito → participante};
  cada participante guarda `criteriaVotes` {quesito → n} e `votes` = soma; `totalVotes` = nº de votantes.
- Permissões de envio: os mesmos papéis que gerenciam enquetes.

## Abordagens consideradas
1. **Estender a enquete atual (escolhida):** menor mudança, reaproveita voto único, regras e telas.
2. Módulo novo "Concursos" com coleção própria: duplicaria regras, telas e apuração sem ganho real.
3. Voto pelo servidor (Admin SDK): mais rígido, mas o resto das enquetes já vota pelo app; fica para depois se necessário.
