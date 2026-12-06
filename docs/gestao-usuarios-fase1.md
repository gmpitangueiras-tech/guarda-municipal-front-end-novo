# Gestão de Usuários — Fase 1

## Status do documento

Este documento formaliza o escopo de produto e a matriz de autorização para a futura Gestão de Usuários do Novo App GM.

A Fase 1 não cria rota, formulário ou serviço, não aplica migration, não cria contas e não publica o aplicativo. A implementação somente poderá começar após a aprovação explícita deste contrato e da fronteira server-side da Fase 2.

As decisões abaixo são a baseline recomendada para homologação do produto. Qualquer alteração que aumente privilégio, permita gestão de Administradores ou altere o fluxo de Auth deve ser tratada como uma nova decisão explícita.

## Escopo do MVP

O MVP terá uma tela administrativa nativa em React para:

- listar usuários com paginação real no servidor;
- buscar por nome, apelido ou matrícula;
- filtrar por perfil e status;
- consultar detalhes mínimos do cadastro;
- criar Guarda Municipal mediante fluxo server-side aprovado;
- editar somente os campos permitidos;
- ativar ou desativar outro perfil com salvaguardas;
- iniciar convite ou redefinição oficial de acesso, sem exibir senha ou token;
- registrar as mutações em auditoria server-side.

Ficam fora do MVP: Logs do Sistema, Governança do Administrador, gestão de equipes, upload/avatar, exclusão física, promoção ou criação de Administrador e alteração ampla de RLS.

## Matriz de permissões

| Operação | Administrador ativo | Supervisor ativo | Guarda ativo | Salvaguardas |
|---|---:|---:|---:|---|
| Abrir `#/usuarios` e listar | Permitido | Negado | Negado | A decisão deve ser repetida no servidor. |
| Buscar e filtrar | Permitido | Negado | Negado | Somente campos e filtros autorizados pela API. |
| Ver detalhes mínimos | Permitido | Negado | Negado | Sem CPF, hashes, tokens ou segredos. |
| Criar Guarda | Permitido, após contrato server-side | Negado | Negado | Criação Auth + perfil idempotente e auditada. |
| Criar Supervisor | Bloqueado no MVP | Negado | Negado | Exige decisão de produto e governança separada. |
| Criar ou promover Administrador | Fora do MVP | Negado | Negado | Nunca permitido por esta tela. |
| Editar dados cadastrais de outro perfil | Permitido pela allowlist | Negado | Negado | Não aceitar papel/status como autorização enviada pelo cliente. |
| Editar o próprio nome de guerra/telefone | Permitido pelo perfil próprio existente | Permitido pelo fluxo já existente | Permitido pelo fluxo já existente | Não faz parte da nova tela administrativa. |
| Alterar e-mail de outro perfil | Bloqueado no MVP | Negado | Negado | Só liberar com sincronismo Auth comprovado e fluxo de confirmação. |
| Alterar papel de outro perfil | Bloqueado no MVP | Negado | Negado | Nenhuma promoção/rebaixamento nesta entrega. |
| Ativar/desativar outro perfil | Permitido com salvaguardas | Negado | Negado | Impedir autoalteração e desativação do último Administrador. |
| Bloquear/desbloquear | Bloqueado no MVP | Negado | Negado | Status `bloqueado` será apenas exibido até contrato específico. |
| Enviar convite de primeiro acesso | Permitido se fluxo aprovado | Negado | Negado | Link oficial, validade limitada e sem segredo na resposta. |
| Solicitar reset de acesso | Permitido se fluxo aprovado | Negado | Negado | Destinatário recebe o link; operador vê apenas o resultado. |
| Consultar logs de Gestão de Usuários | Permitido, se escopo de auditoria aprovado | Negado | Negado | Logs não são o módulo de Logs do Sistema. |
| Alterar o próprio papel/status | Negado | Negado | Negado | Rejeitar no servidor mesmo em chamada direta. |
| Desativar o próprio perfil | Negado | Negado | Negado | Rejeitar no servidor. |

## Allowlist de dados

### Resposta de listagem

A API deverá retornar somente:

- `id`;
- `nome_completo`;
- `apelido`;
- `matricula`;
- `perfil`;
- `status`;
- `primeiro_acesso`;
- `ultimo_login`;
- `atualizado_em`.

A listagem não deverá retornar CPF, `cpf_hash`, `senha_hash`, token, segredo, `auth_user_id`, metadados de Auth ou dados de outros sistemas.

A busca aceitará somente nome completo, apelido e matrícula. A busca por CPF fica excluída do MVP para reduzir exposição de dado sensível e evitar que CPF vire identificador operacional na interface.

### Detalhe administrativo

O detalhe poderá retornar, mediante autorização server-side:

- os campos da listagem;
- telefone mascarado;
- e-mail mascarado;
- indicação de vínculo de Auth, apenas como estado técnico (`vinculado`, `pendente` ou `inconsistente`), sem expor o UUID de Auth;
- datas operacionais necessárias para o atendimento administrativo.

A revelação de e-mail ou telefone completo não faz parte do MVP. Se o produto demonstrar necessidade, será uma decisão separada com justificativa de finalidade e auditoria.

### Campos de criação

A criação de Guarda poderá aceitar, somente no servidor:

- nome completo;
- matrícula;
- e-mail de convite;
- telefone, se necessário ao cadastro;
- CPF como dado de onboarding somente se o fluxo de autenticação vigente exigir esse identificador.

O CPF não deverá aparecer na resposta, na lista, em mensagens de erro detalhadas, no DOM após o salvamento ou em logs de auditoria. A necessidade de CPF será revisada na Fase 2 para confirmar se o novo fluxo pode usar exclusivamente e-mail/Auth.

O perfil inicial será fixado pelo servidor como `guarda`. O cliente não poderá escolher `administrador` nem usar o campo `perfil` para elevar privilégio.

### Campos editáveis

No MVP, o Administrador poderá alterar:

- nome completo;
- nome de guerra/apelido;
- matrícula, somente se a regra de negócio aprovar a alteração e a unicidade for validada no servidor;
- telefone.

O e-mail fica bloqueado para edição nesta fase. O perfil não será editável. O status será alterado por operação própria, com confirmação e regras concorrentes separadas.

## Fluxo de criação e primeiro acesso

1. O Administrador inicia o cadastro de um Guarda.
2. O servidor valida sessão Supabase, perfil ativo do ator, allowlist, unicidade e formato dos dados.
3. O servidor cria ou vincula `auth.users` e `public.usuarios` de forma idempotente, sem deixar perfil órfão em caso de falha.
4. O servidor registra a criação sem armazenar senha, token, CPF completo ou resposta sensível do Auth.
5. Somente depois da consistência do cadastro o servidor dispara o convite oficial de Auth.
6. O destinatário recebe link com validade limitada e conclui o primeiro acesso no fluxo oficial.
7. O operador recebe somente confirmação de envio, falha de entrega ou necessidade de reenvio. Nenhuma senha temporária é exibida.

Se o e-mail não estiver disponível ou não puder ser confirmado, a criação ficará bloqueada no MVP. Não será criado um fluxo paralelo de entrega manual de senha.

## Fluxo de convite e reset

O MVP preferirá convite ou recuperação oficial do Supabase Auth. A API deverá:

- exigir Administrador ativo;
- validar o alvo elegível no servidor;
- não permitir reset do próprio acesso por esta tela;
- não retornar link, token, senha temporária ou segredo ao navegador;
- não gravar segredo em auditoria, erro, DOM ou armazenamento local;
- informar apenas que a solicitação foi aceita ou recusada;
- tratar rate limit, expiração e falha de entrega sem revelar se um dado sensível existe além do necessário ao Administrador autorizado.

A validade, o remetente e a mensagem do convite/reset devem ser confirmados na Fase 2 com o contrato efetivo de Auth do projeto.

## Status e salvaguardas

O banco já admite `ativo`, `inativo`, `bloqueado` e `primeiro_acesso`. Para o MVP:

- `ativo` e `inativo` poderão ser alternados pela operação administrativa aprovada;
- `bloqueado` será somente exibido até existir contrato específico de bloqueio/desbloqueio;
- `primeiro_acesso` será tratado como estado de onboarding, não como autorização;
- o servidor rejeitará autoalteração de papel/status;
- o servidor rejeitará desativação do último Administrador ativo;
- ações concorrentes serão serializadas no servidor;
- perfis com exclusão lógica ou vínculo Auth inconsistente não poderão ser operados sem regra específica.

## Auditoria obrigatória

Devem ser auditados server-side:

- criação de usuário;
- alteração de campo permitido;
- ativação ou desativação;
- convite de primeiro acesso;
- solicitação de reset;
- rejeições de autorização relevantes;
- conflitos de unicidade ou vínculo Auth quando representarem incidente operacional.

Cada evento deve registrar ator, alvo, ação, timestamp e nomes de campos alterados não sensíveis. Não registrar senha, token, CPF completo, `senha_hash`, `auth_user_id` ou payload bruto do Auth.

O navegador não deverá inserir diretamente em `logs_acesso`, `logs_auditoria` ou `notificacoes` para simular auditoria administrativa.

## Decisões que bloqueiam a Fase 2

A implementação server-side deverá parar até que estejam confirmados:

1. se o caminho autorizado do Novo App é `/home/ubuntu/guarda-municipal-front-end-novo-git`;
2. se a criação será restrita a Guarda e se a criação de Supervisor permanecerá fora do MVP;
3. se o e-mail será obrigatório para convite;
4. se o CPF continuará sendo necessário para o login legado ou poderá ser removido do onboarding novo;
5. quais campos de nome e matrícula poderão ser alterados depois da criação;
6. qual mecanismo oficial de convite/reset será utilizado;
7. prazo de validade e política de reenvio dos links;
8. formato e retenção dos eventos de auditoria;
9. Edge Function dedicada ou outro endpoint server-side com JWT Supabase válido;
10. plano de compensação caso a criação de Auth e perfil falhe em etapas diferentes;
11. conjunto de testes de autorização em ambiente seguro, sem contas reais do ambiente operacional.

Até essas decisões serem confirmadas, não haverá formulário de escrita, chamada de Admin API no browser, migration ou publicação da Gestão de Usuários.
