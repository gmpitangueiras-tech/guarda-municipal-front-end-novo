# Governança Administrativa — Fase 1: contratos, tipos e adaptadores

**Status:** concluída localmente  
**Data:** 2026-12-08  
**Escopo:** camada de contratos e adaptadores; nenhuma tela nova foi conectada e nenhum backend foi alterado.

## Entrega

Foi criado `client/src/lib/adminGovernance.ts`, que centraliza os contratos tipados para a futura Governança Administrativa. O módulo define tipos somente leitura para resumo, saúde técnica, analytics de segurança, logs de acesso, auditoria, incidentes, pendências, sincronização, ciclo de vida e revisão de permissões.

O adaptador também contém funções para as operações administrativas futuras, mas elas não habilitam qualquer ação no backend por si só. As chamadas de governança apontam para o endpoint proposto `admin-governance`; como esse endpoint ainda não está confirmado no repositório local, chamadas reais a essas operações devem ser tratadas como indisponíveis até a Fase 8/homologação.

As mutações de usuários apontam para a função existente `admin-users`, mas continuam sujeitas à whitelist server-side atual. O módulo não modifica `ENABLED_ACTIONS` nem torna acessíveis `create_user`, `set_user_status`, `send_access_invite` ou `request_password_reset`.

## Contratos cobertos

As leituras tipadas incluem:

- `summary`;
- `health`;
- `security_metrics`;
- `list_access_logs`;
- `list_audit_logs`;
- `list_incidents`;
- `list_pending_governance`;
- `get_pending_governance`;
- `sync_metrics`;
- `lifecycle_overview`;
- `list_permission_reviews`.

As mutações tipadas incluem criação/alteração de usuário, status, convite, reset, aprovação/rejeição de pendência, prévia de expurgo, solicitação de exportação e revisão de permissão. Elas existem como fronteira de contrato para a próxima fase, não como autorização funcional.

## Proteções implementadas no adaptador

O módulo centraliza:

- obtenção de sessão Supabase;
- refresh único após resposta 401;
- timeout abortável de 15 segundos;
- cancelamento por `AbortSignal`;
- classificação de autenticação, proibição, conflito, validação, indisponibilidade, rede e erro desconhecido;
- mensagens genéricas sem exposição de stack trace, SQL, payload bruto ou segredo;
- chave de idempotência para mutações;
- limites de página: padrão 25, máximo 100;
- offset máximo 10.000;
- normalização de datas no formato `YYYY-MM-DD`;
- compactação de payload para não enviar campos vazios;
- limite documental de 5.000 linhas para futuras exportações;
- limite documental de 31 dias para futuras consultas por período.

As respostas de leitura e os objetos de fixture usam coleções somente leitura para evitar que componentes alterem acidentalmente dados de contrato.

## Fixtures sanitizadas

Foi criado `client/src/lib/adminGovernanceFixtures.ts` com dados sintéticos e explicitamente identificados como `fixture-local`. Não há CPF, senha, token, e-mail real, URL privada ou identificação operacional real.

As fixtures cobrem:

- resumo;
- saúde e serviços;
- métricas de segurança;
- log de acesso;
- evento de auditoria;
- incidente técnico;
- pendência e detalhe de pendência;
- sincronização;
- visão de ciclo de vida;
- revisão de permissão.

Essas fixtures podem ser usadas em testes e desenvolvimento controlado, mas não devem ser usadas como fallback silencioso em produção.

## Validação executada

```text
npx tsc --noEmit  ✅
```

Ainda não foram executados testes de integração, consulta autenticada, migration, SQL, deploy, commit ou push. Também não foram alterados o BO Mobile legado, a Edge Function `admin-users`, a whitelist `ENABLED_ACTIONS` ou qualquer migration.

## Bloqueios para a próxima fase

Antes de conectar a UI às funções de governança, é necessário confirmar:

1. se será criada a Edge Function `admin-governance` ou se o contrato será incorporado de forma controlada a `admin-users`;
2. o schema real das respostas de logs, auditoria, incidentes, pendências, sincronização e ciclo de vida;
3. os códigos de autorização e concorrência do backend;
4. os grants, RLS e RPCs efetivos no ambiente de homologação;
5. a política de exportação e seus limites;
6. o fluxo aprovado de convite/reset sem geração de senha no navegador.

**Resultado:** a camada de contratos e adaptadores está pronta para a Fase 2, sem afirmar que os serviços remotos ainda inexistentes estão disponíveis.
