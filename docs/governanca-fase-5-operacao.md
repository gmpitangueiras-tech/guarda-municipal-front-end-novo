# Governança Administrativa — Fase 5

## Escopo entregue

A Governança Administrativa passou a conter três seções independentes para operação e observabilidade: **Incidentes técnicos**, **Pendências e decisões** e **Sincronização**. Cada seção possui carregamento, erro, estado vazio e retry próprios; a indisponibilidade de uma não oculta as demais.

## Incidentes técnicos

A seção `AdminIncidentsSection` consulta `listAdminIncidents` e oferece filtros por período, status, severidade e módulo, paginação limitada, tabela responsiva e detalhe sanitizado. Não exibe stack trace, payload integral, URL privada ou identificador sensível. A interface diferencia corretamente lista vazia de indisponibilidade do observador.

## Pendências e decisões

A seção `AdminPendingGovernanceSection` consulta a fila com filtros por tipo e status, paginação, detalhe sanitizado e histórico resumido conforme o contrato. Pendências elegíveis exibem Aprovar e Rejeitar. Ambas as ações exigem confirmação explícita, bloqueiam repetição durante a chamada, usam os adaptadores idempotentes e atualizam a fila após o retorno. Rejeição exige motivo mínimo no cliente, sem substituir a validação server-side.

Como o endpoint `admin-governance` ainda não está disponível/confirmado no ambiente atual, as decisões permanecem bloqueadas pelo backend e não são simuladas com fixtures.

## Sincronização

A seção `AdminSyncSection` é somente leitura e exibe estado, última sincronização, itens pendentes, conflitos, taxa e idade P95. Ausência de métricas aparece como `—`, nunca como zero. Não há botão para limpar fila local, apagar cofre ou executar ação destrutiva.

## Backend e segurança

As três seções usam exclusivamente `client/src/lib/adminGovernance.ts`. Não foram criadas chamadas Supabase diretamente nos componentes. O endpoint `admin-governance` e as ações de pendência ainda aguardam backend/homologação; a UI mostra indisponibilidade real e mantém as mutações sob autorização server-side.

Não foram alteradas migrations, RLS, Edge Functions, whitelist, dados remotos, commit ou push.

## Validação

Executados com sucesso:

```text
npx tsc --noEmit
git diff --check
npm run build
```

O build manteve apenas os avisos já existentes do projeto sobre imports dinâmicos e chunks grandes.
