# Governança Administrativa — Fase 4

## Escopo entregue

A Governança Administrativa passou a conter duas seções independentes para observabilidade administrativa:

- **Logs de acesso** em `client/src/components/admin/AdminAccessLogsSection.tsx`;
- **Auditoria de alterações** em `client/src/components/admin/AdminAuditSection.tsx`.

Ambas foram integradas à navegação interna de `AdminGovernance.tsx` e usam exclusivamente os adaptadores tipados de `client/src/lib/adminGovernance.ts`.

## Logs de acesso

Entregues:

- filtros por período, ação, entidade e resultado;
- limite local de 15 registros por página;
- paginação sem gravar filtros na URL;
- indicação de horário local;
- estatísticas da consulta carregada;
- estados distintos de carregamento, vazio, erro e indisponibilidade;
- retry da seção sem bloquear resumo, saúde ou segurança;
- detalhe sanitizado do evento;
- omissão de tokens, senhas, hashes, payloads e URLs privadas;
- exportação CSV explicitamente bloqueada até existir contrato server-side autorizado.

## Auditoria

Entregues:

- filtros por período, ator, ação e entidade;
- limite local de 15 registros por página;
- paginação estável preservando os filtros em memória;
- estatísticas da página carregada;
- tabela responsiva com data/hora, ator, ação, entidade e resultado;
- detalhe sanitizado com dados anteriores e novos somente quando fornecidos pelo contrato;
- filtragem adicional de chaves sensíveis no detalhe visual;
- estados independentes de carregamento, vazio, erro e indisponibilidade;
- retry isolado;
- exportação confidencial bloqueada até operação server-side auditada.

## Segurança e backend

As chamadas utilizam `listAdminAccessLogs` e `listAdminAuditLogs`, que apontam para `admin-governance`. O endpoint ainda não está confirmado/disponível no ambiente atual; portanto, a interface mostra indisponibilidade real e não usa fixtures como fallback.

Não foram criados downloads CSV no cliente, não foram expostos payloads integrais e não foram adicionadas ações à whitelist backend. Nenhuma migration, RLS, Edge Function, consulta remota, commit ou push foi executado.

## Validação

Executados com sucesso:

```text
npx tsc --noEmit
git diff --check
npm run build
```

O build manteve apenas os avisos já existentes do projeto sobre imports dinâmicos e chunks grandes.
