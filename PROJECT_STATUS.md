# Status do Projeto — CHÁCARA CONECTA (MODTRAX)

**Versão Atual:** `1.8.0` | **Ciclo Atual:** `C25` (**Academia Conecta — Minha Evolução, Histórico & Exportação LGPD, Notificações Discretas, Indicadores Agregados k-Anônimos, Auditoria e Testes de Segurança**)

---

## 1. Diretriz Permanente de Escopo

O **Chácara Conecta** é uma iniciativa particular e independente de moradores da Chácara das Nascentes voltada a **eventos, gastronomia, entretenimento, divulgação comercial, relacionamento comunitário e bem-estar (Academia Conecta)** — sem vínculo administrativo ou institucional com a Administração do bairro.

- **Gestão de Patrocínios (revisão de escopo em 2026-12-12, v1.16.0):** por decisão do mantenedor, a gestão comercial dos patrocínios (categorias e cotas, convites, contratos, receitas de patrocínio, publicidade, TV da academia e contrapartidas) passa a fazer parte do escopo, em 4 fases. Dados sensíveis ficam restritos ao super admin. Ver `docs/superpowers/specs/2026-12-12-gestao-patrocinios-fase1-design.md`.
- **Exclusões que continuam valendo:** não implementar prestação de contas da associação, cobranças associativas, inteligência artificial (inclusive proibida para prescrever exercícios/treinos), classificados, achados e perdidos, grupos sociais/esportivos, confrarias, feiras/exposições, reservas de espaços/equipamentos, portaria, controle de acesso físico, câmeras, manutenção, multas, denúncias administrativas.
- **Perfis de cadastro mantidos em 3 tipos oficiais:** `Morador`, `Gestor geral` e `Gestor agenda trucks`.

---

## 2. Roadmap Original Concluído (C00–C13)

| Ciclo | Escopo Entregue | Status |
| :--- | :--- | :--- |
| **C00** | Fundação, arquitetura multi-tenant e identidade visual | **CONCLUÍDO** |
| **C01** | Autenticação, cadastros (3 tipos), multi-tenancy e permissões | **CONCLUÍDO** |
| **C02** | Gestão de eventos e calendário | **CONCLUÍDO** |
| **C04** | Aplicativo dos moradores (integração real com Cloud Firestore) | **CONCLUÍDO** |
| **C05** | Comunicação oficial e notificações | **CONCLUÍDO** |
| **C06** | Food Trucks e cardápios | **CONCLUÍDO** |
| **C07** | Patrocinadores e parceiros | **CONCLUÍDO** |
| **C08** | Participação comunitária, Calendário de Food Trucks & Pet do Chácara | **CONCLUÍDO** |
| **C09** | Chácara Pass Digital, QR Code por evento, Edição 2027 e Clube de Benefícios | **CONCLUÍDO** |
| **C10** | Sorteios comunitários auditáveis (`crypto.getRandomValues`) e Enquetes com voto único anônimo | **CONCLUÍDO** |
| **C11** | Indicadores operacionais (zero financeiro), Auditoria imutável e Governança de segurança | **CONCLUÍDO** |
| **C12** | Empacotamento Android (Capacitor `br.com.modtrax.chacaraconecta`) e validação iOS/PWA | **CONCLUÍDO** |
| **C13** | Homologação e implantação Coolify / VPS MODTRAX (`Dockerfile` não-root, `/api/ready`, headers HTTP) | **CONCLUÍDO** |

---

## 3. Roadmap de Expansão Revisado (C14–C21)

| Ciclo | Escopo | Status |
| :--- | :--- | :--- |
| **C14** | Segurança, Chácara Pass Digital (regra única de coleção completa), Carimbos, Auditoria Real de Notificações Web Push e Homologação | **CONCLUÍDO** |
| **C15** | Divulgação simplificada dos Patrocinadores (6 Oficiais + 1 Master, sem contratos/contrapartidas/valores) | **CONCLUÍDO** |
| **C16** | Guia Comercial Externo (catálogo curado de comércios e serviços externos próximos ao bairro, sem classificados) | **CONCLUÍDO** |
| **C17** | Mural de Memórias e Melhorias de Engajamento Comunitário | **CONCLUÍDO** |
| **C18** | *Cancelado definitivamente (fora de escopo do produto)* | **CANCELADO** |
| **C19** | *Cancelado definitivamente (fora de escopo do produto)* | **CANCELADO** |
| **C20** | Evolução de Experiência, Performance e Distribuição Mobile/PWA | **CONCLUÍDO** |
| **C21** | Homologação Final da Expansão e Publicação Assistida | **CONCLUÍDO** |

---

## 4. Roadmap do Módulo Academia Conecta & Portal do Personal Trainer (C22–C25)

| Ciclo | Escopo Oficial Integrado | Status |
| :--- | :--- | :--- |
| **C22** | **Academia Conecta — Equipamentos, Taxonomia, Vídeos Demonstrativos e QR Codes:** cadastro completo de equipamentos no Painel Master, categorias, grupos musculares, player seguro de vídeos demonstrativos (YouTube/Vimeo/HTTPS), etiquetas QR Code individuais e em lote (PNG/SVG/impressão), catálogo mobile no App dos Moradores, favoritos privados e rota dedicada `/academia/equipamento/:equipmentId`. | **CONCLUÍDO (`v1.1.0`)** |
| **C23** | **Personal Trainers Moradores, Portal Profissional (Login & Permissões), Verificação CREF e Gerenciamento de Alunos:** reutilização da autenticação Firebase existente (login individual por e-mail/senha, verificação de e-mail, recuperação de senha e logout), rotas exclusivas `/academia/personal/login` e `/academia/personal`, alternância na mesma conta entre *Área do Morador* e *Portal do Personal Trainer*, validação autoritativa de capacidade profissional e CREF no backend (`POST /api/v1/gym/personal/verify-session`) e em `firestore.rules` (proibido autoaprovação pelo frontend), controle pelo Master (cadastrar, aprovar, verificar CREF manualmente com dossiê interno restrito, ativar, suspender imediatamente, revogar e solicitar atualização cadastral), Guia de Personais gratuito, Modalidades A/B/C com termo versionado e gestão completa de vínculos bilaterais de alunos (solicitações, convites Zero-PII, aceite/recusa, busca, observações profissionais e encerramento imediato preservando histórico). | **CONCLUÍDO (`v1.2.0`)** |
| **C24** | **Fichas de Treino, Execução, Dashboard & Ferramentas do Portal Profissional, Agenda, Comunicação e Termos:** fichas individualizadas (equipamentos do catálogo com vídeo automático + exercícios sem equipamento, sem IA), origem/autoria imutável com identificação completa (nome, CREF, conselho regional, publicação, atualização, versão e revisão prevista) e cópia pessoal adaptada mediante termo, modo de execução de treino (séries, repetições, cargas, cronômetro do usuário/profissional e recuperação de sessão interrompida), **Dashboard do Personal Trainer**, **Biblioteca Privada de Modelos de Treino**, **Atualização/Troca/Agendamento/Arquivamento/Restauração e Versionamento Imutável de Fichas** preservando histórico por versão, **Agenda Privada do Profissional** (atendimentos, revisões e lembretes — sem reserva da academia), **Comunicação Privada vinculada às fichas** (sem caráter médico/emergencial) e termos versionados de ciência/responsabilidade. | **CONCLUÍDO (`v1.3.0`)** |
| **C25** | **Histórico, Acompanhamento de Evolução, Privacidade LGPD Reforçada, Notificações, Auditoria e Testes de Segurança do Portal Profissional (+ Guias Padronizados de Medidas de Imagens):** painel **Minha Evolução** baseado exclusivamente em execuções reais (filtros 7d/30d/90d/personalizado, frequência semanal/mensal, calendário 28 dias, progressão de carga/séries/repetições — zero IA, zero diagnóstico clínico, zero ranking físico e zero pontos Chácara Pass), histórico completo individual com exportação LGPD (JSON + CSV) e exclusão exclusiva pelo titular, central de notificações privadas (8 eventos) com prévia neutra obrigatória na tela bloqueada, reforço LGPD (confirmação 18+, bloqueio de dados clínicos/biométricos/fotos corporais e isolamento do Master frente a dados privados), indicadores agregados no Painel Master com supressão por k-anonimato (`< 5`), auditoria imutável (`module: 'gym'`), suíte integral de 15 cenários de segurança (§7) e exibição padronizada de medidas recomendadas ao lado de todos os envios de imagens do sistema. | **CONCLUÍDO (`v1.4.0`)** |

---

## 5. Primeira Versão de Produção (v1) — Ajustes Incorporados

Incorporados aos ciclos existentes (sem novos ciclos):

| Item | Escopo | Status |
| :--- | :--- | :--- |
| Central de Avisos | Painel Master, notificações internas, Web Push, agendamento persistente no backend, histórico e indicadores (C05/C14) | **IMPLEMENTADO — aguardando homologação** |
| Clube de Benefícios | Empresas próprias cadastradas pelo Master, independente de patrocinadores | **IMPLEMENTADO** |
| Guia Comercial | Abas "Do Chácara" e "De Fora", cadastro pelos moradores, moderação pelo Master | **IMPLEMENTADO** |
| Cardápio em PDF | Upload pelo painel, armazenado em volume do VPS | **IMPLEMENTADO** |
| Portal Parceiros | Removido | **REMOVIDO** |
| Guia e Clube com cadastro do morador + aprovação; pendências na entrada do painel (v1.17.0) | Logo no cadastro do morador, status Aguardando/Não aprovado, filas Aprovar/Recusar, quadro de pendências no Dashboard | **IMPLEMENTADO — aguardando homologação** |
| Gestão de Patrocínios — Fase 1 (v1.16.0) | Categorias e cotas, convites por link, cadastro externo em 6 etapas, análise (aprovar/corrigir/recusar), cadastro em 7 abas, publicação na vitrine; só super admin | **IMPLEMENTADO — aguardando homologação** |
| Gestão de Patrocínios — Fase 2 (v1.18.0) | Contratado (dados privados), modelo contratual editável e aprovado, contratos com PDF, numeração, imutabilidade, assinatura por upload, link temporário, versões/aditivos/renovação; financeiro com cronograma, pagamentos parciais, recibo, renegociação; documentos | **IMPLEMENTADO — aguardando homologação** |
| Enquete em formato de concurso (v1.19.0) | Participantes com fotos (upload) e vídeos por link do YouTube, votação por quesitos, resultado geral e por quesito, parcial oculta ao morador até encerrar | **IMPLEMENTADO — aguardando homologação** |
| Agendamento das votações (v1.20.0) | Início e fim por data/hora; agendada fica oculta ao morador; abre e fecha sozinha; período conferido nas regras do Firestore | **IMPLEMENTADO** |
| Gestão de Patrocínios — Fases 2 a 4 | Contratos e financeiro; publicidade, TV da academia, contrapartidas, eventos e relatórios; portal do patrocinador e renovação anual | **PLANEJADO** |

**Roadmap futuro (após estabilização da v1):** integração WhatsApp Business API e e-mail na Central de Avisos (arquitetura já preparada, sem contratação) e reconhecimento visual de pets. A Academia Conecta (C22–C25) permanece como está, sem novas evoluções nesta etapa.

## 6. Verificação Técnica Atual (Release `v1.4.0` — Ciclo C25)

- **Cloud Firestore Rules (`firestore.rules`)**: Endurecidas para as 54 coleções multi-tenant (incluindo `gymNotifications`, `gymNotificationPreferences`, `gymAggregatedMetrics` e exclusão exclusiva pelo titular em `gymWorkoutSessions` e fichas próprias `resident_self`/`resident_external`, mantendo `professional_prescribed` e `auditLogs` protegidos e Master bloqueado de dados privados de treino), validadas via `@firebase/eslint-plugin-security-rules` (0 erros, 0 avisos) e prontas para publicação no projeto Firebase dedicado `chacaraconecta`.
- **Testes Automatizados (`npm test`)**: 11 suítes Vitest completas cobrindo regras de segurança, domínios C14–C25, todos os 15 cenários obrigatórios de segurança §7 e padronização de guias de medidas de imagens.
- **Build & Tipagem**: `tsc --noEmit` (0 erros) e `vite build` limpos.


