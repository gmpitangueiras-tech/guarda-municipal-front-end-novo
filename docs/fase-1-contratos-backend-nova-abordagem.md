# Fase 1 — contratos e backend da Nova abordagem

## Estado da execução

A Fase 1 foi executada na branch local `feat/redesenho-nova-abordagem`, sobre o projeto Supabase `wswezvcxfljzcttpqkch`.

Nenhum dado operacional fictício ou de teste foi inserido. As validações de leitura foram limitadas a consultas de contrato, schema e uma busca abaixo do limiar, sem criação de abordagem, ocorrência ou usuário.

## Contratos aplicados

Foram aplicadas migrations aditivas no Supabase ativo:

- schema privado `gm_approach_private`;
- tabela privada `draft_idempotency_receipts`, com RLS habilitada e sem acesso direto para `public`, `anon` ou `authenticated`;
- `gm_approach_identity_search(text, integer)`;
- `gm_approach_history_summary(text, uuid, integer, integer)`;
- `gm_start_approach_draft(text, jsonb, uuid)`.

As funções novas têm `search_path = ''`. Busca e histórico são `SECURITY INVOKER`; início de rascunho é `SECURITY DEFINER`, com grants explícitos somente para `authenticated` além dos grants administrativos normais do banco. Não houve alteração de policies legadas nem das funções de conversão, anexos, finalização ou BO Mobile.

A busca server-side agora rejeita silenciosamente consultas com menos de três caracteres úteis. O adaptador frontend também aplica essa regra, normaliza espaços e acentos e não chama a RPC abaixo do limiar.

## Contrato frontend criado

Foi criado `client/src/lib/approachJourneyContracts.ts` com:

- `IdentitySuggestion` discriminada por `pessoa` e `veiculo`;
- `ApproachHistorySummary` e `HistoryItem` minimizados;
- `DraftStartResult` com status `created` ou `replayed`;
- normalização e limiar da consulta;
- mapeamento defensivo das respostas RPC;
- adaptadores injetáveis para busca, histórico e início idempotente;
- mensagens explícitas para pessoa e veículo;
- frases que distinguem contagens de abordagens e boletins.

Os testes estão em `client/src/lib/approachJourneyContracts.test.js`.

## Validações realizadas

- `npm test`: 90 testes aprovados;
- `npx tsc --noEmit`: aprovado;
- `npm run build`: aprovado;
- `git diff --check`: aprovado;
- inspeção no Supabase confirmou as três funções, o `search_path` vazio e a postura `SECURITY INVOKER`/`SECURITY DEFINER` esperada;
- grants de execução das RPCs confirmados para `authenticated`;
- colunas usadas pelos inserts do rascunho confirmadas no schema ativo;
- chamada direta da busca com dois caracteres não retorna resultados após a guarda server-side.

O build continua emitindo somente avisos preexistentes sobre imports dinâmicos/estáticos e chunks grandes.

## Limitações e decisões registradas

1. O schema atual não possui `data_nascimento` em `abordagens_pessoas`. O campo permanece no contrato de resposta para compatibilidade futura, mas a RPC retorna `null` até existir uma fonte autorizada para nascimento. Nenhuma coluna ou tabela mestre foi criada nesta fase.
2. Não existe uma entidade mestre persistente de pessoa ou veículo suficiente para esta entrada. A primeira versão compõe candidatos a partir das abordagens ativas e usa o UUID da abordagem como origem da sugestão, preservando rastreabilidade e evitando duplicação de cadastro.
3. A RPC de histórico usa paginação por `limit`/`offset`, conforme o contrato efetivamente aplicado. A tela deve consumir isso por meio do adaptador e não carregar o histórico indefinidamente.
4. O início do rascunho valida o responsável pela sessão autenticada e usa a chave UUID de idempotência. A validação de conteúdo e o preenchimento completo da jornada continuam sendo responsabilidade das próximas etapas de autosave e formulário guiado.
5. O teste de criação real do rascunho não foi executado no projeto ativo para não inserir dado operacional. A idempotência foi coberta por teste unitário do adaptador e a definição server-side foi inspecionada diretamente.

## Próxima etapa autorizada

A Fase 2 deve implementar cópia contextual e integração frontend sobre estes contratos, começando pelo adaptador Supabase real e pelo módulo de debounce/cancelamento. A substituição completa de `ApproachNew.tsx` continua adiada até essa integração ser coberta por testes e até preservar finalização, PDF, anexos, retificação e conversão.
