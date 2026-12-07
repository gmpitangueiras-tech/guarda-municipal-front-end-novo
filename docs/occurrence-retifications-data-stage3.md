# Etapa 3 — Camada de dados React (checkpoint atualizado)

**Estado:** camada local de leitura/escrita implementada; migrations de RPCs protegidas, idempotência e ativação de RLS aplicadas ao Supabase ativo em 07/12/2026. Os testes sintéticos foram rollback-only. A etapa segue **parcial**: interface não integrada, revisão ampla de segurança ainda aberta e nenhum teste concorrente simultâneo executado.

**Projeto:** `wswezvcxfljzcttpqkch` (`ACTIVE_HEALTHY`). Migrations no histórico: `20261207161140 / 20261207082000_occurrence_retifications_reads_idempotency` e `20261207161747 / enable_rls_retification_idempotency`.

**Branch:** `feat/occurrence-rectifications`. Não houve commit, push nem publicação do front-end.

## Camada React

- `client/src/lib/occurrenceRetificationsData.ts` contém wrappers para RPCs de solicitação, decisão, readiness, listagem paginada e detalhe; não consulta tabelas diretamente.
- `client/src/lib/occurrenceRetifications.ts` expõe os adaptadores pelo singleton Supabase nullable.
- O tipo de formulário/domínio preserva o snapshot conceitual dos envolvidos. O tipo específico `CreateOccurrenceRetificationRpcInput` não exige nem envia `involved`: a RPC copia os envolvidos do BO original dentro da transação.
- Os parsers projetam respostas `unknown` em tipos estreitos. A listagem minimiza dados; o detalhe limita envolvidos a tipo/nome e valida o diff contra a whitelist. Tipos JSON inesperados no diff fazem a função falhar fechada.
- O recibo de criação contém somente ID, BO original, estado, horário e versão; não duplica justificativa nem diff na tabela privada de idempotência.
- Erros são convertidos para códigos/mensagens seguras e SQLSTATEs genéricos não são classificados sem token inequívoco.

## Migration aplicada

Arquivo versionado localmente: `supabase/migrations/20261207082000_occurrence_retifications_reads_idempotency.sql`.

Adiciona o schema privado/tabela de recibos de idempotência, a função privada de diff e RPCs protegidas de readiness, lista paginada, detalhe/diff e uma sobrecarga idempotente de quatro argumentos para solicitação. A assinatura legada de três argumentos foi preservada. A chave UUID é vinculada ao perfil autenticado; payload normalizado é validado por SHA-256 e reutilização da chave com payload divergente é rejeitada.

Migration separada `supabase/migrations/20261207161700_enable_rls_retification_idempotency.sql`: habilita RLS em `gm_retifications_private.request_idempotency`, sem criar policies de cliente.

A revisão independente da versão atualizada não encontrou achados acionáveis nem bloqueador estático. A revisão não substitui testes concorrentes simultâneos nem validação de todos os cenários de runtime.

## Testes sintéticos rollback-only no Supabase

Uma transação única criou apenas contas Auth, perfis, uma ocorrência, equipe e uma proposta **sintéticos**. Ao final, `ROLLBACK` foi executado. Resultado **PASS** para:

- criação com chave idempotente e retry idêntico retornando o mesmo recibo mínimo;
- rejeição da mesma chave com payload diferente (`idempotency_key_reused`);
- rejeição de campo fora da whitelist (`invalid_payload`);
- readiness indicando pedido pendente para o solicitante;
- bloqueio de acesso da Guarda à fila gerencial (`not_authorized`);
- bloqueio de leitura direta da tabela privada pelo papel `authenticated`;
- bloqueio do replay e da readiness após remoção do vínculo ativo do solicitante com o BO (`not_eligible`);
- acesso do Supervisor sintético à fila e ao detalhe/diff da proposta sintética.

Depois do rollback, contagens por IDs exatos confirmaram **0** contas Auth, **0** perfis, **0** ocorrências raiz/propostas, **0** vínculos de equipe e **0** registros da chave idempotente de teste. Não foram usados BOs, usuários ou dados pessoais reais.

O teste foi sequencial, não cobriu duas chamadas simultâneas com a mesma chave nem corrida entre chave idempotente e unicidade pendente. Esses cenários e regressão de notificações continuam recomendados.

Nota de sequência: os cenários funcionais rollback-only acima foram executados antes da migration separada de RLS. Após ela, foi feita verificação de catálogo, policies e ACLs; o conjunto funcional de RPCs não foi repetido.

## Alertas de segurança que permanecem abertos

1. **RLS da tabela privada:** após autorização específica, a migration `enable_rls_retification_idempotency` foi aplicada. Consulta ao catálogo confirmou `relrowsecurity = true`, `policy_count = 0`, sem `USAGE` no schema nem `SELECT` direto para `anon` e `authenticated`. O teste anterior sob `authenticated` também confirmou negação de leitura direta. O linter agora reporta `rls_enabled_no_policy` com severidade `info`, coerente com a decisão de não criar policies; nenhuma policy de cliente foi criada.
2. **View `public.ocorrencias_estado`:** o verificador pós-DDL reporta um achado crítico de view `SECURITY DEFINER`, aparentemente independente destas migrations. Não foi modificada. Consulte a [documentação do Database Linter — security definer view](https://supabase.com/docs/guides/database/database-linter?lint=0010_security_definer_view) antes de planejar correção.
3. **Outros achados de segurança do projeto:** a varredura atual também reporta avisos para funções `SECURITY DEFINER` executáveis por `anon`/`authenticated`, `search_path` mutável em funções e proteção contra senhas comprometidas desabilitada, entre outros. São achados de escopo geral, não corrigidos nem revisados nesta etapa; devem ser triados separadamente.
4. **RLS geral:** as policies diretas de leitura/escrita em tabelas do BO continuam uma pendência da Etapa 2. As RPCs não substituem o hardening coordenado do BO Mobile e do novo front-end. Não conectar/publicar a UI como se essa pendência estivesse resolvida.

## Verificações locais

- `npm run test:retifications`: **23 testes passaram**.
- `npx tsc --noEmit`: **passou**.
- `npm run build`: **passou**; Vite manteve o aviso de chunk acima de 500 kB.
- `git diff --check`: **passou**.

## Próximos passos

1. Investigar a view `public.ocorrencias_estado` e triar os alertas abrangentes de RLS/SECURITY DEFINER e Auth.
2. Executar testes concorrentes em ambiente adequado, mantendo fixtures sintéticas e rollback-only.
3. Integrar os fluxos do solicitante e Supervisor/Admin à interface somente após os gates de segurança/compatibilidade; nenhum push ou publicação foi feito.
