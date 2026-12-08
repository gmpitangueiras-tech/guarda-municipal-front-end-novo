# Fase 2 — cópia e adaptadores do front-end

## Estado da execução

A Fase 2 foi iniciada e concluída na camada de contratos e adaptadores, sem substituir `ApproachNew.tsx` e sem alterar a rota existente. O objetivo foi preparar uma fronteira testável para a nova jornada antes de mexer na interface.

## Módulos criados

- `client/src/lib/approachJourneyCopy.ts`
  - pergunta inicial;
  - placeholder e orientação de três caracteres;
  - confirmação específica de pessoa ou veículo;
  - ação “Puxar a capivara completa”;
  - mensagens explícitas de ausência e presença de histórico;
  - perguntas por campo para a jornada.

- `client/src/lib/approachJourneySearch.ts`
  - debounce configurável, padrão de 300 ms;
  - cancelamento da consulta anterior;
  - descarte de respostas antigas;
  - nenhum disparo abaixo de três caracteres;
  - executor injetável para testes.

- `client/src/lib/approachJourneyApi.ts`
  - chamadas reais das três RPCs da Fase 1;
  - carregamento lazy do cliente Supabase;
  - criação de rascunho via chave de idempotência;
  - autosave por `update` somente na tabela correspondente;
  - whitelist de campos permitidos, excluindo autoridade, estado e identificadores de auditoria.

- `client/src/lib/approachDraft.ts`
  - autosave debounced;
  - coalescência de respostas próximas;
  - propagação do resultado de salvamento aos chamadores;
  - cancelamento seguro ao abandonar a jornada.

## Decisões de segurança

O módulo não reutiliza o vault offline de BO, pois aquele contrato é específico para `bo_rapido` e `bo_completo`. Criar uma categoria paralela dentro dele aumentaria o risco de misturar payloads, owners e sincronizações. A retomada server-side ficará apoiada pelo UUID do rascunho e pelos detalhes protegidos existentes; a experiência visual de retomada será implementada na Fase 3/4.

O autosave não aceita `criado_por`, `status_abordagem`, `esta_ativa`, `atualizado_em`, `id`, `ocorrencia_id` ou outros campos de autoridade. O servidor continua sendo a autoridade por meio de RLS e do filtro `status_abordagem = 'ativa'`.

A criação do rascunho usa exclusivamente `gm_start_approach_draft`. A tela antiga continua usando `createApproach` até a migração da jornada, evitando alteração funcional parcial.

## Testes

Foram adicionados testes em `client/src/lib/approachJourneyPhase2.test.js` para:

- cópia contextual;
- perguntas específicas por contexto;
- debounce;
- limiar de três caracteres;
- descarte de resposta antiga;
- whitelist do autosave;
- coalescência de respostas em uma única gravação.

Resultado atual: 95 testes aprovados na suíte completa, TypeScript aprovado e build de produção aprovado. O build mantém apenas os avisos preexistentes sobre chunks grandes e imports estáticos/dinâmicos.

## Próximo passo

A Fase 3 deve consumir esses adaptadores na nova entrada visual: busca única por nome/CPF/RG/placa, cartões de confirmação, estados sem histórico, prévia explícita e acesso à capivara. A tela atual deve permanecer como fallback até que a nova entrada cubra estados de erro, sessão expirada, histórico e retomada do rascunho.
