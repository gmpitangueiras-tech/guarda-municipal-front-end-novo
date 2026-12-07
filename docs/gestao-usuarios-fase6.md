# Gestão de Usuários — Fase 6

## Escopo

A Fase 6 libera somente uma ação administrativa de baixo risco: edição controlada de dados funcionais não sensíveis de um usuário existente.

Campos permitidos:

- nome completo;
- apelido;
- matrícula;
- telefone.

Continuam bloqueados server-side com `operation_not_ready`:

- criação de usuário;
- alteração de status;
- envio de convite;
- redefinição de senha.

Perfil, situação, e-mail e CPF permanecem fora do formulário de edição.

## Proteções server-side

- JWT obrigatório com `verify_jwt=true`.
- Validação do vínculo `auth.uid()` → `public.usuarios.auth_user_id`.
- Exigência de Administrador ativo e não excluído.
- Allowlist de campos; campos desconhecidos retornam `field_not_allowed`.
- O próprio Administrador não pode ser alterado por este fluxo.
- A chave `Idempotency-Key` é obrigatória para `update_user`.
- O hash SHA-256 do payload normalizado impede reutilização da mesma chave com conteúdo diferente.
- Repetição de uma operação concluída retorna a resposta armazenada com `replayed: true`.
- Operação simultânea retorna `operation_in_progress`.
- Antes/depois são registrados em `logs_auditoria`, sem CPF, senha, token ou `auth_user_id`.
- O resultado sanitizado é armazenado em `gm_admin_user_operations`.

## Frontend

A tela `#/usuarios` ganhou um painel mobile-first de “Editar dados funcionais”, com:

- campos grandes e fáceis de tocar;
- estado de salvamento;
- erro classificado;
- confirmação visual após sucesso;
- atualização otimista apenas depois da confirmação server-side;
- preservação dos estados de carregamento e respostas fora de ordem.

O frontend gera uma chave de idempotência nova por intenção de salvamento e a reutiliza automaticamente no retry de sessão feito pelo serviço.

## Publicação

- Edge Function `admin-users`: versão 3, status `ACTIVE`.
- `verify_jwt`: `true`.
- Migration de idempotência já aplicada anteriormente: `20261207053711_admin_users_operations`.
- Nenhum usuário, status, convite ou registro de teste foi criado ou alterado.
- BO Mobile legado permaneceu sem alterações.

## Testes remotos não destrutivos

| Cenário | Resultado |
|---|---:|
| `update_user` sem JWT | HTTP 401 no gateway |
| `OPTIONS` da origem oficial com `idempotency-key` | HTTP 200 |
| `OPTIONS` de origem não autorizada | HTTP 403 |
| Consulta de dados operacionais | não executada sem sessão administrativa de homologação |

## Gates locais

- `npx tsc --noEmit`: aprovado.
- `npm run build`: aprovado.
- `npx esbuild supabase/functions/admin-users/index.ts`: aprovado.
- `git diff --check`: aprovado.

O build mantém apenas o aviso preexistente sobre chunks maiores que 500 kB; não há erro de compilação.

## Próxima etapa

Homologar com uma sessão administrativa existente, sem criar dados de teste, e somente depois avaliar ações de maior impacto: alteração de status, convites e redefinição de senha. A criação de usuários deve permanecer para uma fase posterior, com idempotência e compensação transacional específicas para Auth e perfil funcional.
