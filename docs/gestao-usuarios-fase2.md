# Gestão de Usuários — Fase 2

## Status de implementação

A fronteira server-side foi implementada localmente em `supabase/functions/admin-users/index.ts`.

A função ainda não foi publicada no Supabase. Nenhuma migration foi aplicada, nenhuma conta foi criada e nenhuma chamada foi feita contra usuários reais.

O deploy deverá ocorrer somente depois da revisão do contrato, da migration de idempotência/auditoria e dos testes de autorização em ambiente seguro.

## Fronteira de autorização

O navegador chama somente a Edge Function `admin-users` com:

```http
POST /functions/v1/admin-users
Authorization: Bearer <JWT Supabase>
apikey: <chave pública>
Content-Type: application/json
```

A função:

1. exige um JWT Supabase válido;
2. resolve `auth.uid()` por `auth.getUser(token)`;
3. usa o cliente de serviço exclusivamente dentro da Edge Function;
4. localiza `public.usuarios.auth_user_id = auth.uid()`;
5. exige perfil `administrador`, status `ativo` e `deleted_at IS NULL`;
6. valida novamente o alvo, a operação e os campos no servidor;
7. grava auditoria server-side;
8. nunca aceita `x-admin-token` nem o contrato administrativo customizado do BO Mobile.

A função não deve ser chamada com service-role pelo navegador. A chave de serviço não aparece em código frontend, resposta, log ou armazenamento do cliente.

O deploy deve ativar a verificação JWT da plataforma (`verify_jwt=true`). A validação explícita dentro da função permanece como defesa adicional e como confirmação do vínculo Auth ↔ perfil.

## Operações tipadas

### `list_users`

Request:

```json
{
  "action": "list_users",
  "search": "opcional, nome/apelido/matrícula",
  "perfil": "guarda | supervisor | administrador",
  "status": "ativo | inativo | bloqueado | primeiro_acesso",
  "limit": 25,
  "offset": 0
}
```

Resposta contém somente `id`, nome, apelido, matrícula, perfil, status, primeiro acesso, último login e atualização. A paginação ocorre no banco. CPF, hashes, tokens, `auth_user_id` e metadados sensíveis não são retornados.

A busca não aceita CPF.

### `get_user`

Request:

```json
{
  "action": "get_user",
  "id": "uuid"
}
```

A resposta retorna os campos mínimos da lista, datas operacionais e contatos mascarados. A versão inicial não revela e-mail ou telefone completos.

### `create_user`

Request mínimo:

```json
{
  "action": "create_user",
  "nome_completo": "Nome do Guarda",
  "matricula": "opcional",
  "email": "destinatario@example.com",
  "telefone": "opcional",
  "cpf": "somente no servidor; nunca retorna"
}
```

Regras:

- cria somente perfil `guarda`;
- exige e-mail válido para o convite;
- valida CPF e unicidade de CPF, e-mail e matrícula;
- cria a conta Auth com segredo aleatório exclusivamente server-side;
- cria o perfil funcional vinculado ao Auth;
- envia o link oficial de recuperação/primeiro acesso somente depois da consistência do cadastro;
- retorna apenas os campos operacionais permitidos e o estado de entrega;
- nunca retorna senha temporária, token, CPF ou link de recuperação.

O fluxo de compensação remove a conta Auth quando a criação do perfil falha. Se o envio do convite falhar depois da criação consistente, o cadastro permanece existente e a resposta orienta o reenvio pelo endpoint específico, sem repetir a criação.

Antes do deploy, a operação ainda precisa receber uma chave de idempotência persistida no banco. A função local contém validação de unicidade, mas a tabela de operações idempotentes ainda não foi aplicada.

### `update_user`

Request:

```json
{
  "action": "update_user",
  "id": "uuid",
  "nome_completo": "opcional",
  "apelido": "opcional",
  "matricula": "opcional",
  "telefone": "opcional"
}
```

A allowlist é validada no servidor. E-mail, CPF, perfil, status, `auth_user_id`, hashes e campos de auditoria são rejeitados. O próprio Administrador não pode usar essa operação para alterar seu papel ou status.

### `set_user_status`

Request:

```json
{
  "action": "set_user_status",
  "id": "uuid",
  "status": "ativo | inativo"
}
```

A função rejeita autoalteração. A salvaguarda existente para o último Administrador ativo continua sendo aplicada pelo banco. O status `bloqueado` não é criado nem alterado por esta operação até existir contrato específico.

### `send_access_invite`

Reenvia o convite apenas para perfil em `primeiro_acesso` com e-mail elegível. O destinatário recebe o link; o Administrador recebe somente o resultado da entrega.

### `request_password_reset`

Solicita redefinição para outro perfil elegível e ativo. A senha atual, a nova senha, o token e o link nunca retornam ao operador.

## Auditoria

As mutações tentam gravar em `public.logs_auditoria` com:

- ator e matrícula do Administrador autenticado;
- alvo;
- operação;
- campos não sensíveis antes/depois;
- timestamp gerado pelo banco.

CPF, hashes, senhas, tokens, `auth_user_id` e payload bruto do Auth são removidos da auditoria.

A função não insere diretamente em `logs_acesso` ou `notificacoes` para simular uma ação administrativa.

A atomicidade completa entre alteração, auditoria e idempotência ainda deve ser fechada com a migration aditiva da Fase 2. Uma falha de auditoria não deve ser ignorada no deploy.

## Códigos de erro

| Código | Situação |
|---|---|
| `missing_jwt` / `invalid_jwt` | JWT ausente, inválido ou expirado |
| `admin_required` | Ator sem perfil Administrador ativo |
| `field_not_allowed` | Campo fora da allowlist |
| `duplicate_user` | CPF, e-mail ou matrícula já utilizados |
| `last_admin_guard` | Tentativa de remover o último Administrador ativo |
| `invite_delivery_failed` | Cadastro consistente, mas envio não confirmado |
| `audit_failed` | Mutação não pode ser considerada concluída sem auditoria |
| `user_not_found` | Alvo inexistente ou excluído logicamente |
| `service_unavailable` | Falha operacional sem revelar detalhes internos |

As mensagens são genéricas e não revelam CPF, existência de conta Auth ou segredos.

## Migration ainda necessária antes do deploy

A implementação local precisa de uma tabela aditiva para idempotência das mutações administrativas, com pelo menos:

- `actor_id`;
- `idempotency_key`;
- `action`;
- hash da requisição não sensível;
- estado `processing`, `succeeded` ou `failed`;
- alvo criado/alterado;
- resposta operacional sanitizada;
- timestamps;
- chave única por ator, ação e chave de idempotência.

A migration deve restringir acesso a `service_role`, manter RLS habilitado e não alterar a RLS geral do BO Mobile. Ela será apresentada como migration aditiva separada e não será aplicada sem autorização específica.

## Testes obrigatórios antes da publicação

Sem usar contas reais do ambiente operacional:

- JWT ausente, expirado e inválido;
- Guarda e Supervisor em todas as operações;
- Administrador inativo ou excluído logicamente;
- campos proibidos e busca por CPF;
- paginação e limites;
- e-mail, matrícula e CPF duplicados;
- retry com a mesma chave de idempotência;
- falha de criação do perfil depois de criar Auth;
- falha de entrega de convite;
- autoalteração de papel/status;
- remoção do último Administrador;
- auditoria ausente ou indisponível;
- nenhum segredo no JSON, logs ou DOM.

## Gate para a próxima etapa

A Fase 2 local está preparada, mas não está aplicada remotamente. Antes de integrar o frontend ou publicar a Edge Function, é necessário:

1. revisar e aprovar a migration de idempotência;
2. decidir se o reset oficial existente será também o convite de primeiro acesso;
3. confirmar o `SITE_URL` e o redirect `#/redefinir-senha` no Auth;
4. testar a compensação Auth ↔ perfil em ambiente seguro;
5. confirmar auditoria atômica;
6. publicar a função com JWT obrigatório;
7. só então integrar `client/src/lib/adminUsers.ts` e a rota protegida `#/usuarios`.
