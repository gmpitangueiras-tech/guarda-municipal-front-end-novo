# Fase 6 — entrega da nova experiência de abordagem

A implementação está pronta para revisão e homologação no branch `feat/redesenho-nova-abordagem`. Nenhum commit, push ou publicação foi executado nesta entrega.

## Escopo entregue

A rota `/abordagens/nova` usa a entrada guiada com busca por nome, CPF, RG ou placa, confirmação de pessoa ou veículo, histórico contextual, ação “Puxar a capivara completa” e criação idempotente de rascunho.

A jornada continua no UUID criado pelo servidor. Ela apresenta perguntas específicas por contexto, autosave com whitelist, progresso, retorno para edição, salvamento e saída, anexos privados e finalização protegida. A abordagem legada permanece no repositório como fallback técnico e não é chamada depois que o novo rascunho é criado.

## Artefatos principais

- `client/src/pages/ApproachJourney.tsx`: controlador da entrada e handoff para a jornada.
- `client/src/components/approaches/ApproachGuidedForm.tsx`: perguntas, autosave, anexos e finalização.
- `client/src/lib/approachJourneyContracts.ts`: tipos e contratos das RPCs.
- `client/src/lib/approachJourneyApi.ts`: fronteira server-side e whitelist do autosave.
- `client/src/lib/approachJourneySearch.ts`: debounce e cancelamento de respostas antigas.
- `client/src/lib/approachJourneyCopy.ts`: mensagens e perguntas por contexto.
- `client/src/lib/approachDraft.ts`: autosave coalescido.
- `client/src/index.css`: estilos responsivos e acessíveis.
- `supabase/migrations/20261208122000_approach_guided_journey_contract.sql`: RPCs, schema privado e idempotência.

## Documentação

As decisões e limitações estão registradas em:

- `docs/fase-0-entendimento-e-seguranca-nova-abordagem.md`
- `docs/fase-1-contratos-backend-nova-abordagem.md`
- `docs/fase-2-copia-adaptadores-front-end-nova-abordagem.md`
- `docs/fase-3-nova-experiencia-entrada-nova-abordagem.md`
- `docs/fase-4-jornada-guiada-nova-abordagem.md`
- `docs/fase-5-validacao-e-refinamento-nova-abordagem.md`

## Validações finais

- `npm test`: 96 testes aprovados.
- `npx tsc --noEmit`: aprovado.
- `npm run build`: aprovado.
- `git diff --check`: aprovado.
- Auditoria estática: nenhum service role ou insert direto na nova jornada.
- Auditoria estática: anexos permanecem em referências privadas, sem `getPublicUrl`.

O `npm audit --omit=dev` encontrou uma vulnerabilidade alta em `dompurify@3.4.18`, dependência transitiva de `jspdf@4.2.1`. A atualização não foi aplicada automaticamente. Ela deve ser avaliada em uma alteração separada, com testes do PDF.

## Pendências antes da publicação

A validação manual com dados operacionais reais não foi executada no Supabase ativo. Antes da publicação, homologar em ambiente autorizado os fluxos de pessoa, veículo, sem histórico, histórico misto, capivara, sessão expirada, permissões, anexos, finalização, retomada após recarregar e ações posteriores da Central.

A retomada por URL segura após recarregar a página e a paginação adicional da capivara permanecem como próximos incrementos. O PDF, retificação e conversão continuam disponíveis pela Central existente.

A decisão de commit, push e publicação permanece separada desta entrega técnica.
