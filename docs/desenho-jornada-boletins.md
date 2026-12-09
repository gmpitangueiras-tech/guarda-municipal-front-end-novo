# Desenho da jornada guiada de Boletins

## Escopo desta fase

Esta fase define a máquina de estados da experiência. Não cria migration, não altera RPCs e não substitui a tela atual de registro. O contrato está em `client/src/lib/occurrenceJourneyContracts.ts` e os textos em `client/src/lib/occurrenceJourneyCopy.ts`.

As regras puras da Fase 3 estão em `client/src/lib/occurrenceJourneyRules.ts`. Elas não consultam Supabase nem o DOM. A mesma combinação de modo e respostas produz a mesma sequência de etapas, as mesmas pendências e os mesmos bloqueios.

## Entrada comum

A jornada começa com duas escolhas simples: o modo de registro e a descrição inicial do atendimento. O rascunho deve ser criado quando existir contexto mínimo — tipo de atendimento ou natureza — e nunca deve esperar todos os campos.

A pergunta de abertura é **“O que aconteceu?”**. A natureza é confirmada depois pela pergunta **“Como você descreveria este atendimento?”** no Rápido ou **“Qual natureza melhor descreve o fato?”** no Completo.

A equipe é tratada em uma única etapa contextual: **“Quem foi o GM responsável e quem deu apoio?”**. O apoio é obrigatório, ativo e diferente do responsável. A validação definitiva permanece no servidor.

## BO Rápido

Sequência base:

1. O que aconteceu?
2. Como você descreveria este atendimento?
3. O que aconteceu, em poucas palavras?
4. Quando esse atendimento começou?
5. Onde isso aconteceu?
6. Havia alguma pessoa envolvida?
7. Havia algum veículo relacionado ao atendimento?
8. O que foi feito pela equipe?
9. Quem foi o GM responsável e quem deu apoio?
10. Você quer anexar alguma foto, áudio ou documento?
11. Está tudo certo para finalizar este boletim?

O Rápido registra o mínimo operacional e pode ser complementado posteriormente. Não preenche campos ausentes com valores fictícios.

## BO Completo

Sequência base:

1. O que aconteceu?
2. Qual natureza melhor descreve o fato?
3. Quando o atendimento começou e terminou?
4. Onde o fato aconteceu?
5. Conte, em ordem, o que foi informado, observado e realizado.
6. Quem estava envolvido no fato?
7. Qual é o papel e a identificação de cada pessoa? — somente quando houver pessoas.
8. Havia algum veículo relacionado ao fato?
9. Houve objeto, dano ou apreensão para registrar?
10. Quais providências foram tomadas?
11. Alguém foi encaminhado ou outro órgão foi acionado? — pergunta de triagem; os detalhes só aparecem quando a resposta for positiva.
12. Quem foi o GM responsável e quem deu apoio?
13. Você quer anexar alguma foto, áudio ou documento?
14. Confira o boletim antes de finalizar.

## Regras condicionais

- `tem_envolvidos = false`: não exibe detalhamento de pessoas.
- `tem_envolvidos = true` ou lista de envolvidos preenchida: exibe detalhamento de pessoas no Completo.
- `tem_veiculo = true` ou lista de veículos preenchida: mantém a etapa de veículos e habilita os dados de veículo na implementação da etapa.
- `tem_objetos_ou_danos = true` ou descrição preenchida: mantém os dados de objetos e danos no Completo.
- a pergunta de encaminhamento aparece sempre no Completo; `tem_encaminhamento = true` ou encaminhamento preenchido habilita os detalhes do encaminhamento.
- anexos são opcionais nos dois modos.
- perguntas ocultadas por mudança de resposta não devem apagar dados silenciosamente; a implementação da interface deve avisar quando uma resposta tornar uma etapa incompatível.

## Regras de decisão da Fase 3

- sugestões de natureza são apenas sugestões. A natureza escolhida e a confirmação final continuam sob decisão do guarda;
- uma etapa só bloqueia o avanço quando a resposta exigida por aquela etapa está ausente ou inválida;
- a finalização do Rápido exige natureza, gravidade, relato suficiente, início, local, providência, GM responsável e GM de apoio;
- a finalização do Completo exige os mesmos dados, além do horário de encerramento;
- o apoio é sempre tratado como obrigatório e diferente do responsável. A validação de perfil ativo e permissão continua sendo responsabilidade do servidor;
- a conversão para Completo reaproveita as respostas do Rápido e pede confirmação quando já existem respostas ou um rascunho salvo;
- a troca para Rápido remove somente respostas exclusivas do Completo e avisa quais informações precisam ser revistas;
- a oferta de conversão aparece quando há pessoas, veículos, objetos ou danos, encaminhamento ou respostas equivalentes preenchidas.

## Matriz inicial de compatibilidade

| Etapa | Resposta guiada | Campo existente | Observação |
|---|---|---|---|
| Triagem | `tipo_atendimento` | `forma_solicitacao` | Mapear a origem sem inventar classificação jurídica. |
| Natureza | `tipo_ocorrencia`, `gravidade` | `tipo_ocorrencia`, `gravidade` | O guarda confirma a sugestão. |
| Relato | `relato` | `observacoes` | Preservar o texto original. |
| Quando | `inicio`, `fim` | `data_hora_inicio`, `data_hora_encerramento` | Fim obrigatório no Completo. |
| Onde | `local`, `bairro`, `referencia` | `local_ocorrencia`, `bairro_ocorrencia`, `referencia` | Coordenadas continuam opcionais. |
| Pessoas | `envolvidos` | tabela `envolvidos` | Usar papéis explícitos. |
| Veículos | `veiculos` | contrato de envolvidos/veículos existente | Confirmar schema antes da Fase 2. |
| Providências | `providencia` | campo/contrato existente de providência | Não substituir por texto genérico. |
| Encaminhamento | `encaminhamento`, `orgao_encaminhado` | campos existentes ou extensão aprovada | Não criar coluna antes do inventário. |
| Equipe | `responsavel_id`, `apoio_id` | equipe do registro | Apoio validado no servidor. |
| Anexos | `anexos` | tabela `anexos` + bucket privado | Nunca gerar URL pública. |

## Estados da jornada

- `rascunho`: respostas parciais, autosave permitido.
- `pronto_para_revisao`: respostas mínimas presentes e etapa de revisão aberta.
- `finalizado`: conclusão confirmada pelo servidor.
- `cancelado`: encerramento explícito sem finalização operacional.
- `retificado`: versão posterior auditada.

O estado local inclui `currentStep`, `version` e `idempotencyKey`. A versão será usada na Fase 2 para proteção contra concorrência e o servidor continuará sendo a autoridade.

## Implementação do BO Rápido

A Fase 4 usa a rota `#/ocorrencias/nova?modo=rapido` e o componente `client/src/pages/OccurrenceQuickJourney.tsx`. A tela apresenta uma pergunta por vez, cria o draft ao salvar a primeira resposta, aplica autosave com controle otimista de versão e permite salvar e sair.

O fluxo solicita natureza, gravidade, relato, início, local, presença de pessoas, presença de veículo, providência, GM responsável, GM de apoio, anexos privados e revisão. O apoio é filtrado para ser diferente do responsável. Antes da finalização, a interface chama a validação server-side do draft e somente então usa a RPC idempotente já existente para criar a ocorrência normalizada.

O seletor antigo de `/ocorrencias/nova` continua disponível sem o parâmetro `modo=rapido`. Assim, a jornada guiada pode ser testada sem remover o fluxo legado de BO Mobile.

## Decisões adiadas para a Fase 2

- nomes finais das RPCs;
- tabela ou JSON de persistência do estado da jornada;
- campos de veículos, objetos e encaminhamentos que ainda não estejam no schema;
- integração visual da conversão de Rápido em Completo;
- payload de autosave e controle de versão;
- permissões de retificação e finalização.
