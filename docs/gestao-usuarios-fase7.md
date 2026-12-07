# Gestão de Usuários — Fase 7

## Evolução da edição funcional

A edição de nome completo, apelido, matrícula e telefone já estava disponível desde a Fase 6. A Fase 7 torna esse fluxo seguro também contra concorrência: o salvamento leva a versão `atualizado_em` que o Administrador visualizou, e o servidor só aplica a alteração se essa versão continuar atual.

Se outro Administrador alterar o mesmo usuário antes do salvamento, a operação é recusada com `stale_user`. O frontend informa que os dados precisam ser recarregados, evitando sobrescrever uma atualização mais recente.

## Proteções mantidas

A ação continua exigindo JWT, Administrador ativo, `Idempotency-Key`, hash do payload, auditoria e allowlist de campos. O controle de versão também entra no hash da operação, de modo que a mesma chave não possa ser reaproveitada com outro detalhe de usuário ou outra versão.

Perfil, situação, e-mail, CPF, credenciais e identificadores de autenticação continuam fora do fluxo. Criação, alteração de status, convites e redefinição de senha continuam bloqueados.

## Experiência no frontend

O painel de edição envia automaticamente a versão exibida no detalhe. Em caso de conflito, o estado atual não é substituído localmente e o Administrador recebe uma mensagem orientando a recarregar o detalhe antes de salvar.

## Validação e publicação

A validação local deve passar por `npx tsc --noEmit`, `npm run build`, compilação da Edge Function e `git diff --check`. A publicação mantém `verify_jwt=true`, sem criação de usuários ou registros de teste, e sem alterações no BO Mobile legado.
