# Gestão de Usuários — Fase 5

## Objetivo

Ativar com segurança a fronteira administrativa de consulta no Supabase e homologar a integração real com o frontend React/TypeScript, sem alterar o BO Mobile legado e sem criar registros operacionais de teste.

## Publicação confirmada

- Projeto Supabase: `wswezvcxfljzcttpqkch`.
- Edge Function: `admin-users`.
- Status remoto: `ACTIVE`, versão 1.
- `verify_jwt`: `true`.
- Migration registrada no histórico remoto: `20261207053711_admin_users_operations`.
- Migration local: `supabase/migrations/20261206_admin_users_operations_draft.sql`.
- Estrutura criada: `public.gm_admin_user_operations`, com RLS habilitada, acesso público revogado, estados `processing`, `succeeded` e `failed`, índices e chaves estrangeiras.

## Escopo liberado

A função aceita somente as operações de consulta:

- `list_users` — lista paginada com filtros allowlisted.
- `get_user` — detalhe mínimo com e-mail e telefone mascarados.

A autenticação e autorização ocorrem no servidor. O JWT precisa ser válido e o `auth.uid()` deve estar vinculado a um registro ativo, não excluído e com `perfil = administrador` e `status = ativo`.

A resposta não expõe CPF, hashes, tokens, `auth_user_id` ou URLs públicas permanentes de anexos. A chave `SUPABASE_SERVICE_ROLE_KEY` permanece somente no ambiente da função.

## Mutações deliberadamente bloqueadas

As operações abaixo continuam retornando `operation_not_ready` com HTTP 503 depois da autenticação administrativa:

- `create_user`;
- `update_user`;
- `set_user_status`;
- `send_access_invite`;
- `request_password_reset`.

A migration de idempotência foi aplicada, mas a integração transacional entre reserva da chave, execução, resposta armazenada e auditoria ainda não foi concluída. Portanto, nenhuma mutação foi habilitada nesta fase.

## Testes remotos não destrutivos

Executados contra `https://wswezvcxfljzcttpqkch.supabase.co/functions/v1/admin-users`:

| Cenário | Resultado | Evidência |
|---|---:|---|
| `POST` sem JWT | aprovado | HTTP 401, `UNAUTHORIZED_NO_AUTH_HEADER` no gateway |
| `OPTIONS` com origem do GitHub Pages | aprovado | HTTP 200 e `Access-Control-Allow-Origin: https://gmpitangueiras-tech.github.io` |
| origem não autorizada | protegido no código publicado | a função rejeita com HTTP 403 antes da autenticação |
| método diferente de `POST` | protegido no código publicado | a função rejeita com HTTP 405; `verify_jwt` pode interceptar antes sem credencial |
| JWT inválido | protegido pelo gateway/função | sem credencial válida não há acesso às consultas |
| dados operacionais | não tocados | nenhum usuário, convite, status ou registro de teste foi criado ou alterado |

A consulta autenticada (`list_users`/`get_user`) não foi executada porque não há uma sessão administrativa de homologação disponível neste ambiente. Nenhuma credencial sensível foi solicitada ou registrada no chat.

## Validação local

A Edge Function foi compilada com sucesso via esbuild. O frontend deve continuar aprovado por:

```bash
npx tsc --noEmit
npm run build
git diff --check
```

## Próxima etapa

Implementar idempotência ponta a ponta dentro da própria Edge Function, incluindo tratamento de concorrência, replay seguro, respostas persistidas, auditoria e falhas parciais. Somente após essa etapa deverão ser liberadas criação, edição, convites, redefinição de senha e alteração de status.
