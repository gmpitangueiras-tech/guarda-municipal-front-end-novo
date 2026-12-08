# Governança Administrativa — Fase 0: inventário seguro

**Data do inventário:** 2026-12-08  
**Repositório:** `gmpitangueiras-tech/guarda-municipal-front-end-novo`  
**Branch:** `main`  
**HEAD:** `b1c6e78 feat: prepara homologacao e piloto do vault offline`  
**Relação com remoto:** `main` está 1 commit à frente de `origin/main` (`e83bf10`).  
**Referência legada:** `/tmp/bomobile-readonly`, commit `5711997`  
**Escopo:** somente leitura e documentação. Nenhuma alteração foi feita no BO Mobile legado, no banco ou em dados operacionais.

---

## 1. Resultado executivo

A Fase 0 foi concluída como inventário local seguro. O novo frontend possui uma implementação nativa de gestão básica de usuários, protegida por uma Edge Function chamada `admin-users`. O fluxo atualmente disponível e explicitamente habilitado é:

- listar usuários;
- consultar o detalhe mínimo de um usuário;
- editar um conjunto restrito de dados funcionais com controle de concorrência e idempotência.

A tela atual é `client/src/pages/AdminUsers.tsx`, servida pela rota hash `#/usuarios`. O adaptador está em `client/src/lib/adminUsers.ts` e chama `supabase/functions/admin-users/index.ts`.

A governança administrativa completa do legado ainda não está migrada. Não foram encontrados no novo frontend equivalentes nativos para o painel de saúde, analytics de segurança, logs de acesso, auditoria detalhada, incidentes técnicos, pendências, métricas de sincronização, ciclo de vida/privacidade ou revisão formal de permissões.

Foi encontrada uma divergência relevante entre o código local da Edge Function e o contrato habilitado: o `switch` contém caminhos para `create_user`, `set_user_status`, `send_access_invite` e `request_password_reset`, porém `ENABLED_ACTIONS` contém somente `list_users`, `get_user` e `update_user`. Portanto, essas operações não devem ser tratadas como disponíveis. O código existente não é autorização para expô-las na UI ou habilitá-las em produção.

---

## 2. Integridade do working tree

No início da Fase 0, o estado era:

```text
## main...origin/main [ahead 1]
?? docs/plano-implementacao-governanca-administrativa.md
```

O plano criado anteriormente permanece como arquivo não rastreado. Este inventário também é novo. Não foram detectadas alterações em código de aplicação, Edge Functions, migrations ou no repositório legado.

O commit atual é:

```text
b1c6e780270aa020127a47aadeae7b1eab6bc4f6
feat: prepara homologacao e piloto do vault offline
```

Não foi realizado commit, push, deploy, aplicação de migration ou alteração de branch durante a Fase 0.

---

## 3. Fontes examinadas

Foram examinados localmente:

- `client/src/App.tsx`;
- `client/src/pages/AdminUsers.tsx`;
- `client/src/lib/adminUsers.ts`;
- `client/src/lib/auth.ts`;
- `supabase/functions/admin-users/index.ts`;
- `supabase/migrations/20261206_admin_users_operations_draft.sql`;
- `js/modules/admin-governanca.js` do clone somente leitura;
- `js/admin-api.js` do clone somente leitura;
- lista de migrations e funções Supabase versionadas no repositório novo.

A pasta `/tmp/bomobile-readonly` não foi modificada.

Não foi executada consulta SQL, não foi feita chamada autenticada a ambiente Supabase e não foi feita inspeção remota do catálogo. Consequentemente, a efetividade das policies, grants, RPCs e versões implantadas permanece **não verificada remotamente**. A leitura dos arquivos versionados não substitui homologação nem prova o estado do projeto ativo.

---

## 4. Roteamento e proteção atuais

O novo frontend reconhece `#/usuarios` em `readRoute()` de `client/src/App.tsx` e renderiza `AdminUsers` dentro do shell autenticado.

A proteção no cliente verifica se o perfil é `administrador` ou `admin`. O componente apresenta uma tela de “Acesso não autorizado” para os demais perfis. A proteção efetiva está na Edge Function: `requireAdmin()` exige JWT válido, localiza o ator por `auth_user_id`, verifica `perfil === "administrador"`, `status === "ativo"` e `deleted_at IS NULL`.

### Observação de segurança

A verificação visual do componente não exige explicitamente `status === "ativo"`; ela apenas verifica o papel. Isso não substitui a validação server-side, que está presente na função. Antes da ampliação da área de governança, o novo shell deve decidir se a proteção de UX também deve refletir o status ativo, sem remover a validação da Edge Function.

Não existe ainda uma rota separada para um painel de Governança Administrativa. Atualmente a rota administrativa é exclusivamente `#/usuarios`.

---

## 5. Contrato atual do novo frontend

### 5.1. Tipos e leituras disponíveis

`client/src/lib/adminUsers.ts` define:

- `AdminUserListItem`;
- `AdminUserDetail`;
- `AdminUserUpdateInput`;
- `AdminUserUpdateResult`;
- `AdminUserListFilters`;
- `AdminUserListResult`;
- `AdminUserDetailResult`;
- `AdminUsersError` com classificação de erro.

A listagem aceita busca, perfil, status, limite e offset. O detalhe aceita um UUID. A resposta de detalhe mascara e-mail e telefone na Edge Function.

### 5.2. Ações chamadas pelo navegador

O adaptador atual envia para `functions/v1/admin-users`:

| Ação | Uso atual | Estado |
|---|---|---|
| `list_users` | listagem paginada | Habilitada no contrato local |
| `get_user` | detalhe mínimo | Habilitada no contrato local |
| `update_user` | edição controlada | Habilitada no contrato local |

A chamada usa `Authorization: Bearer`, `apikey`, timeout de 15 segundos, refresh de sessão uma vez após 401 e `Idempotency-Key` para atualização.

### 5.3. Campos editáveis atuais

A Edge Function define `EDITABLE_FIELDS` como:

- `nome_completo`;
- `apelido`;
- `matricula`;
- `telefone`.

O cliente não pode alterar, por esta operação:

- CPF;
- e-mail;
- perfil;
- status;
- credenciais;
- `auth_user_id`;
- hash de senha.

A mutação usa `expected_atualizado_em` e rejeita o salvamento obsoleto com conflito. A operação é registrada na tabela `logs_auditoria` pela fronteira server-side.

### Observação funcional

O `DetailPanel` inicializa o telefone do formulário como string vazia em vez de usar o telefone mascarado retornado pelo detalhe. Como o payload omite telefone quando vazio, o administrador não consegue editar o telefone a partir do estado atual sem uma decisão adicional sobre o contrato de exibição/edição. Isso deve ser resolvido na fase de contrato, não por inferência do valor mascarado.

### 5.4. Tratamento de erros

O cliente já possui categorias para autenticação, proibição, indisponibilidade, rede, validação, não encontrado e desconhecido. O status 409 ainda é classificado junto com validação, em vez de uma categoria explícita de conflito. Isso não bloqueia o inventário, mas deve ser considerado ao implementar decisões concorrentes e ações administrativas adicionais.

---

## 6. Contrato local da Edge Function

O arquivo `supabase/functions/admin-users/index.ts` documenta que criação, status, convites e reset permanecem bloqueados. A lista atual é:

```ts
const ENABLED_ACTIONS = new Set(["list_users", "get_user", "update_user"]);
```

A função implementa `requireAdmin()` com cliente de sessão para validar o JWT e cliente de serviço somente no servidor. O `SERVICE_ROLE_KEY` não é enviado ao navegador.

A auditoria de mutações de usuário usa `logs_auditoria` e remove campos sensíveis, incluindo CPF, senha, hash, token e `auth_user_id`, antes de persistir os dados de contexto.

A migration `supabase/migrations/20261206_admin_users_operations_draft.sql` cria `gm_admin_user_operations` para idempotência e resultados sanitizados das operações administrativas de usuários. O próprio arquivo registra que a função ainda não usa essa tabela para todas as mutações e que as mutações permanecem bloqueadas. A tabela não deve ser interpretada como prova de que as ações administrativas estão prontas.

### Ações encontradas no `switch`, mas não habilitadas

O `switch` contém referências a:

- `create_user`;
- `set_user_status`;
- `send_access_invite`;
- `request_password_reset`.

O código também contém funções `createUser`, `setUserStatus`, `resendInvite` e `resetUser`, mas a whitelist `ENABLED_ACTIONS` impede que essas ações sejam alcançadas pelo fluxo normal. O inventário classifica todas como **bloqueadas por contrato/backend**.

Além disso, a nomenclatura não coincide diretamente com o legado, que chama:

- `create_user`;
- `update_user`;
- `reset_password`.

Antes de qualquer implementação, deve ser decidido se o novo contrato manterá `request_password_reset`, adotará outro nome ou criará uma operação explícita de convite. Não copiar os nomes do legado sem validar o comportamento de Auth e entrega de e-mail.

---

## 7. Capacidades do legado identificadas

O módulo legado `js/modules/admin-governanca.js` faz uma carga inicial paralela de:

```text
summary
users
logs
audit_logs
security_metrics
errors
pending_governance
sync_metrics
lifecycle_overview
```

As ações do `js/admin-api.js` legado são:

| Capacidade/API legada | Estado no novo frontend | Classificação |
|---|---|---|
| `summary` | Não encontrada | Ausente |
| `users` | `list_users` em `admin-users` | Parcial/migrada em tela separada |
| `logs` | Não encontrada | Ausente |
| `audit_logs` | Apenas escrita de auditoria em mutação de usuário | Parcial: leitura ausente |
| `securityMetrics` / `gm_security_metrics` | Não encontrada | Ausente |
| `gm_security_alerts` | Não encontrada | Ausente |
| `listErrors` / `client-error-observability` | Não encontrada | Ausente |
| `pending_governance` | Não encontrada | Ausente |
| `pending_detail` | Não encontrada | Ausente |
| `approve_governance` | Não encontrada | Ausente |
| `reject_governance` | Não encontrada | Ausente |
| `sync_metrics` | Não encontrada na área administrativa | Ausente |
| `lifecycle_overview` | Não encontrada | Ausente |
| `lifecycle_preview_purge` | Não encontrada | Ausente |
| `lifecycle_request_export` | Não encontrada | Ausente |
| `lifecycle_register_attachment_access` | Não encontrada | Ausente |
| `lifecycle_review_permission` | Não encontrada | Ausente |
| `create_user` | Função local existe, ação não habilitada e UI ausente | Bloqueada |
| `update_user` | Parcialmente migrada | Parcial/migrada |
| `reset_password` | Não existe com esse contrato no novo cliente | Bloqueada/ausente |

O legado também possui navegação por seções: Visão geral, Saúde operacional, Decisões pendentes, Sincronização, Privacidade, Pessoas e acessos, Auditoria e Incidentes.

---

## 8. Matriz detalhada de gaps

### 8.1. Pessoas e acessos

**Migrado/parcial:** listagem, filtros por perfil/status, paginação, detalhe mínimo e edição controlada de dados funcionais.

**Ausente:** criação pela UI, ativação/desativação pela UI, reenvio de convite, reset de acesso, ações rápidas e indicadores de distribuição por perfil.

**Bloqueio:** as operações adicionais estão bloqueadas pela whitelist da Edge Function e não possuem contrato de frontend atual.

### 8.2. Logs e auditoria

**Migrado:** registro server-side de auditoria para alterações de usuário, sem leitura administrativa correspondente no novo frontend.

**Ausente:** tela filtrável, paginação, estatísticas, detalhe sanitizado e exportação CSV controlada.

**Bloqueio:** não há adaptador, endpoint novo ou contrato local para leitura de logs/auditoria.

### 8.3. Saúde e observabilidade

**Ausente:** resumo de saúde, serviços, incidentes técnicos, agrupamento de erros, severidade, atualização e retry por seção.

**Bloqueio:** não foram encontrados no diretório `supabase/functions` local uma função de governança, observabilidade de erros ou endpoint equivalente.

### 8.4. Segurança e analytics

**Ausente:** volume de acessos, logins válidos, falhas, bloqueios, exportações, alertas e séries agregadas dos últimos dias.

**Bloqueio:** o legado usa RPCs `gm_security_metrics` e `gm_security_alerts`, mas não há chamada correspondente no novo frontend nem migration local identificada pelo inventário de nomes.

### 8.5. Pendências e decisões

**Ausente:** fila, filtros, detalhe, aprovação, rejeição, justificativa e tratamento de concorrência.

**Bloqueio:** não existe adaptador ou contrato local para `pending_governance`, `pending_detail`, `approve_governance` ou `reject_governance`.

### 8.6. Sincronização

**Ausente:** estado agregado administrativo, itens pendentes, conflitos, taxa e idade p95.

**Bloqueio:** não foi encontrado contrato local correspondente a `sync_metrics`.

### 8.7. Privacidade e ciclo de vida

**Ausente:** políticas, prévia de expurgo, fila de exportações, indicadores de acesso a anexos e revisão formal de permissões.

**Bloqueio:** não há adaptador ou função local equivalente para os cinco fluxos de ciclo de vida do legado.

---

## 9. Decisões e não decisões da Fase 0

### Decisões registradas

1. O BO Mobile legado continuará somente como referência e não será alterado.
2. A tela atual de usuários será considerada uma base reutilizável, não a Governança completa.
3. A nova governança deve usar uma fronteira server-side única e contratos tipados, sem chamadas diretas espalhadas pelos componentes.
4. A whitelist da Edge Function é a fonte de verdade do que está habilitado localmente, não a presença de funções não alcançáveis no arquivo.
5. Ausência de dados e indisponibilidade devem continuar sendo estados diferentes na futura UI.
6. Nenhuma ação de criação, status, convite, reset, aprovação, rejeição ou exportação será exposta antes do contrato backend ser confirmado.

### Decisões pendentes para a Fase 1

- Estender `admin-users` ou criar `admin-governance` separado.
- Escolher paginação por cursor ou manter offset com limite seguro.
- Definir schema sanitizado de logs, auditoria e incidentes.
- Definir se reset administrativo envia link ou entrega senha temporária; o padrão seguro recomendado é fluxo server-side de convite/reset, sem senha gerada no cliente.
- Confirmar regras para criação de perfil Administrador e proteção do último administrador ativo.
- Confirmar quais RPCs legadas existem no projeto remoto e se são autorizadas para reutilização.
- Definir política e limite de exportação CSV.
- Confirmar grants, RLS e funções efetivamente implantadas em ambiente de homologação.

---

## 10. Gate de saída da Fase 0

A Fase 0 está concluída para o inventário local, mas a implementação deve parar antes de mutações backend até que os seguintes itens sejam resolvidos:

- [x] Estado local, branch e commit registrados.
- [x] Novo frontend e rota administrativa identificados.
- [x] Contrato atual de `admin-users` lido.
- [x] Edge Function local lida.
- [x] Migration local de idempotência lida.
- [x] Módulo legado e APIs legadas mapeados.
- [x] Gaps funcionais classificados.
- [x] BO Mobile preservado sem alterações.
- [x] Ausência de consulta SQL e de alteração remota registrada.
- [ ] Contrato remoto de logs/auditoria confirmado.
- [ ] Contrato remoto de incidentes confirmado.
- [ ] Contrato remoto de pendências confirmado.
- [ ] Contrato remoto de ciclo de vida confirmado.
- [ ] Grants/RLS efetivos confirmados em homologação.
- [ ] Contas sintéticas disponíveis para teste.

Os itens não marcados são gates das próximas fases, não falhas da coleta local. A Fase 1 pode começar com tipos, adaptadores e fixtures sanitizadas, mas não deve habilitar operações administrativas novas no ambiente remoto.

---

## 11. Próximo passo recomendado

A próxima execução deve ser a Fase 1 — contratos, tipos e adaptadores. O agente executor deve primeiro criar uma matriz de resposta para cada operação ausente e decidir, com base nos contratos reais, se o frontend consumirá uma nova Edge Function `admin-governance` ou uma extensão controlada de `admin-users`.

A primeira entrega de código recomendada é a camada tipada e testável de leitura, começando por `summary`, `logs`, `audit_logs`, `errors`, `pending_governance`, `sync_metrics` e `lifecycle_overview`, todos com estados de indisponibilidade independentes. A UI pode ser construída com fixtures sanitizadas enquanto os contratos remotos aguardam homologação, mas nenhuma fixture deve ser apresentada como dado real fora do modo de teste.

**Status final da Fase 0:** concluída localmente, sem alterações funcionais e sem operações remotas.
