# Plano executável — Governança Administrativa completa

**Projeto:** `gmpitangueiras-tech/guarda-municipal-front-end-novo`  
**Referência funcional somente leitura:** `/tmp/bomobile-readonly`  
**Módulo legado principal:** `js/modules/admin-governanca.js`  
**APIs legadas relacionadas:** `js/admin-api.js`  
**Idioma da interface:** português brasileiro  
**Escopo:** preparar outro agente de IA para implementar a maior parte da tela de Governança Administrativa no novo frontend React/TypeScript.

> Este documento é um plano de execução. Ele não autoriza aplicação de migration, alteração de RLS, criação de dados em produção, publicação ou push para o GitHub. Essas ações exigem autorização explícita e devem ocorrer somente depois dos gates de homologação descritos aqui.

---

## 1. Objetivo

Entregar uma área administrativa nativa do novo frontend que reúna, em uma experiência responsiva e auditável:

- visão geral da saúde administrativa;
- pessoas, perfis e acessos;
- criação, edição, ativação e desativação de usuários;
- reset controlado de senha temporária;
- logs de acesso e auditoria de alterações;
- incidentes técnicos do frontend;
- pendências e decisões de governança;
- métricas de sincronização;
- ciclo de vida, privacidade e solicitações de exportação;
- revisão formal de permissões;
- estados seguros de carregamento, erro, indisponibilidade e autorização.

A implementação deve preservar o comportamento seguro já adotado no novo frontend: acesso server-side, mensagens sem vazamento de detalhes internos, concorrência controlada, idempotência em mutações, paginação e ausência de dados administrativos sensíveis na URL ou em logs do navegador.

---

## 2. Baseline confirmado

### 2.1. O que já existe no novo frontend

- Rota de gestão de usuários integrada ao roteamento hash em `client/src/App.tsx`.
- Tela `client/src/pages/AdminUsers.tsx`.
- Adaptador `client/src/lib/adminUsers.ts`.
- Endpoint atual consumido pelo frontend: Edge Function `admin-users`.
- Ações atuais do adaptador:
  - `list_users`;
  - `get_user`;
  - `update_user`.
- Tratamento de sessão expirada, refresh de JWT, timeout, erro de rede, erro de autorização e retry de consulta.
- Atualização otimista não deve ser presumida: o retorno confirmado pelo servidor é a fonte de verdade.
- Perfil funcional em `client/src/lib/auth.ts`, com papel, status, matrícula, e-mail, telefone e foto.
- Padrões visuais, acessibilidade e navegação já usados nas páginas nativas.

### 2.2. O que existe no legado e deve ser coberto

O módulo `admin-governanca.js` carrega, entre outros, os seguintes blocos:

1. **Resumo e saúde:** versão, total de usuários, ativos, perfis, acessos, erros abertos e estado operacional.
2. **Pessoas e acessos:** busca, paginação, criação, edição, status e senha temporária.
3. **Auditoria:** eventos administrativos, filtros e paginação.
4. **Logs de acesso:** eventos recentes, paginação e estatísticas.
5. **Incidentes:** erros técnicos do frontend, contexto e paginação.
6. **Decisões pendentes:** filtros, detalhe, aprovação, rejeição e justificativas.
7. **Sincronização:** estado, itens pendentes, última sincronização, conflitos e taxa.
8. **Privacidade/ciclo de vida:** políticas, prévia de expurgo, fila de exportação e revisão de permissões.
9. **Analytics de segurança:** métricas agregadas de autenticação e acesso.

A referência legada nunca deve ser editada. Se houver divergência entre o legado e contratos atuais do banco, registrar a divergência e seguir o contrato atual validado, não copiar cegamente o comportamento antigo.

---

## 3. Fora do escopo desta etapa

Não implementar como parte automática deste plano:

- alteração geral de RLS do sistema;
- migração de dados de produção;
- exclusão física automática de registros;
- alteração de senha por sequência de chamadas no cliente;
- upload público de avatar;
- edição administrativa de dados sem contrato server-side;
- exposição de CPF, senha, token, hash, URL privada ou payload integral de auditoria na interface;
- alterações no BO Mobile legado;
- publicação, push ou aplicação de migration sem autorização explícita.

Avatar e troca autenticada de senha podem ser planejados em uma etapa posterior. O reset administrativo de senha temporária só deve ser implementado se existir operação server-side segura e auditada, nunca com geração ou alteração de hash no navegador.

---

## 4. Matriz de paridade funcional

| Área | Legado | Novo frontend | Resultado esperado |
|---|---|---|---|
| Lista de usuários | Completa | Parcial | Manter e ampliar com ações administrativas autorizadas |
| Detalhe de usuário | Sim | Sim, limitado | Incluir campos e estado permitidos pelo contrato |
| Criar usuário | Sim | Não localizado | Migrar com formulário e operação server-side |
| Editar usuário | Sim | Parcial | Completar campos autorizados e controle de concorrência |
| Ativar/desativar | Sim | Não localizado como fluxo completo | Migrar com confirmação e auditoria |
| Reset de senha | Sim | Não localizado | Migrar somente com backend seguro |
| Saúde técnica | Sim | Não localizada | Criar painel read-only |
| Métricas de perfis | Sim | Parcial | Criar cards e filtros consistentes |
| Logs de acesso | Sim | Não localizada | Criar seção dedicada com paginação e exportação controlada |
| Auditoria | Sim | Não localizada | Criar seção com filtros e detalhe seguro |
| Incidentes técnicos | Sim | Não localizada | Criar listagem e detalhe sanitizado |
| Pendências | Sim | Não localizada | Criar fila, detalhe e decisão auditada |
| Sincronização | Sim | Parcial em outras áreas | Criar resumo read-only administrativo |
| Ciclo de vida/LGPD | Sim | Não localizada | Criar visão, prévia e solicitação auditada |
| Revisão de permissões | Sim | Não localizada | Criar formulário com justificativa obrigatória |
| Avatar | Sim | Fora do MVP atual | Não incluir nesta etapa |
| Troca autenticada de senha | Sim | Fora do MVP atual | Não copiar o fluxo legado nesta etapa |

---

## 5. Estratégia técnica recomendada

### 5.1. Separar UI, adaptadores e backend

Não chamar Supabase diretamente de cada componente. Organizar em camadas:

- `AdminGovernance.tsx`: composição da página e navegação entre seções;
- componentes menores em `client/src/components/admin/`;
- `client/src/lib/adminGovernance.ts`: tipos, adaptadores, erros, paginação e chamadas;
- `client/src/lib/adminUsers.ts`: manter compatibilidade e extrair funções comuns se necessário;
- Edge Functions/RPCs apenas quando o contrato server-side estiver confirmado;
- testes dos adaptadores sem backend real;
- testes de componentes com respostas de sucesso, erro, vazio e indisponibilidade.

A tela deve ser capaz de carregar seções independentes. A falha de logs, por exemplo, não deve transformar a visão de usuários em uma tela vazia. Cada seção deve exibir seu próprio estado e ação de nova tentativa.

### 5.2. Função de backend

Antes de criar uma nova Edge Function, verificar se `admin-users` pode ser estendido com ações versionadas sem quebrar consumidores existentes. Se a superfície ficar excessivamente ampla, propor uma função separada, por exemplo `admin-governance`, com autenticação JWT e autorização server-side.

O agente deve registrar no plano técnico qual alternativa escolheu:

- **Alternativa A:** estender `admin-users` com ações administrativas adicionais;
- **Alternativa B:** criar `admin-governance` para resumo, logs, auditoria, incidentes, pendências, sincronização e ciclo de vida, mantendo `admin-users` para pessoas e acessos.

Preferir a alternativa que minimize acoplamento e preserve o endpoint já consumido. Não duplicar regras de autorização em dois lugares.

### 5.3. Autorização

A interface pode esconder ações, mas isso não é segurança. Toda operação deve validar no servidor:

- JWT válido;
- usuário autenticado ativo;
- perfil `administrador` quando exigido;
- escopo da ação;
- alvo existente;
- conflito de interesse quando aplicável;
- versão esperada para edição concorrente;
- justificativa mínima para rejeições, exportações e decisões sensíveis.

As ações devem retornar códigos enumeráveis e mensagens próprias para o usuário. Nunca retornar stack trace, SQL, token, hash, senha temporária em logs ou detalhes internos do provedor.

---

## 6. Contrato funcional sugerido

O agente deve confirmar cada ação com o schema real antes de implementá-la. Os nomes abaixo são uma proposta de contrato, não autorização para criar funções automaticamente.

### 6.1. Leitura

- `summary`: resumo geral, versão, totais, ativos, perfis e erros abertos;
- `health`: estado dos serviços e última atualização;
- `security_metrics`: métricas agregadas de acesso, falhas e bloqueios;
- `list_users`: usuários paginados com filtros;
- `get_user`: detalhe mínimo de um usuário;
- `list_access_logs`: logs de acesso paginados;
- `list_audit_logs`: auditoria filtrável por usuário, ação, entidade e período;
- `list_incidents`: incidentes técnicos sanitizados;
- `list_pending_governance`: pendências filtráveis;
- `get_pending_governance`: detalhe de pendência sem dados excessivos;
- `sync_metrics`: estado agregado de sincronização;
- `lifecycle_overview`: políticas, fila de exportações e revisões.

### 6.2. Mutações

- `create_user`;
- `update_user`;
- `set_user_status` ou `update_user` com estado explicitamente validado;
- `reset_user_password`;
- `approve_governance`;
- `reject_governance`;
- `preview_lifecycle_purge`;
- `request_lifecycle_export`;
- `register_permission_review`.

Toda mutação deve aceitar, quando aplicável:

- `idempotency_key`;
- `expected_updated_at` ou versão;
- justificativa;
- identificador técnico do alvo;
- payload mínimo, sem campos não permitidos.

### 6.3. Paginação

Usar paginação estável. Se o backend oferecer cursor, preferi-lo a `offset`; caso o contrato atual seja offset, manter `limit` máximo definido e nunca permitir que um valor arbitrário vindo do cliente gere consultas ilimitadas.

Cada resposta paginada deve informar, quando possível:

```ts
{
  data: T[],
  count: number,
  limit: number,
  offset?: number,
  next_cursor?: string | null,
  has_more: boolean
}
```

---

## 7. Plano de execução por fases

## Fase 0 — Preflight e inventário seguro

**Objetivo:** confirmar o que existe antes de alterar código.

### Tarefas

1. Confirmar branch, working tree e commit atual. Não resetar alterações locais.
2. Ler, sem editar:
   - `client/src/App.tsx`;
   - `client/src/pages/AdminUsers.tsx`;
   - `client/src/lib/adminUsers.ts`;
   - `client/src/lib/auth.ts`;
   - `js/modules/admin-governanca.js` legado;
   - `js/admin-api.js` legado;
   - migrations e Edge Functions existentes relacionadas a usuários e auditoria.
3. Mapear cada chamada legada para:
   - equivalente já existente;
   - contrato ainda não encontrado;
   - contrato suspeito ou incompatível;
   - funcionalidade que exige nova API.
4. Verificar as colunas, grants, policies e funções atuais somente por leitura autorizada.
5. Produzir `docs/governanca-fase-0-inventario.md` com a matriz de evidências.

### Gate de saída

Não iniciar a implementação de mutações se não houver clareza sobre:

- qual serviço valida o perfil de administrador;
- quais campos de `usuarios` podem ser alterados;
- como reset de senha é feito sem expor segredo no cliente;
- quais fontes alimentam logs, auditoria e incidentes;
- quais dados podem ser exibidos e exportados.

Se o backend não estiver disponível, continuar somente com contratos tipados, mocks e UI desacoplada, registrando o bloqueio.

---

## Fase 1 — Contratos, tipos e adaptadores

**Objetivo:** criar uma fronteira única e testável para os dados administrativos.

### Tarefas

1. Criar `client/src/lib/adminGovernance.ts`.
2. Definir tipos para:
   - `AdminSummary`;
   - `AdminHealth`;
   - `SecurityMetrics`;
   - `AdminAuditLog`;
   - `AdminAccessLog`;
   - `AdminIncident`;
   - `GovernancePendingItem`;
   - `SyncMetrics`;
   - `LifecycleOverview`;
   - `PermissionReview`;
   - respostas paginadas e erros.
3. Reutilizar tipos de `adminUsers.ts` quando forem semanticamente iguais.
4. Implementar cliente HTTP com:
   - sessão atual e refresh uma única vez em caso de 401;
   - timeout abortável;
   - normalização de erros;
   - classificação `auth`, `forbidden`, `validation`, `conflict`, `unavailable`, `network` e `unknown`;
   - `Idempotency-Key` para mutações;
   - nenhum log de payload sensível.
5. Definir limites locais:
   - tamanho máximo de página;
   - período máximo para consulta de logs/exportação;
   - tamanho máximo de justificativa;
   - quantidade máxima de linhas exportáveis.
6. Criar fixtures sanitizadas para desenvolvimento e testes.

### Critério de aceite

Os componentes não devem conhecer URL de Edge Function, formato bruto de erro ou nomes internos de tabelas.

---

## Fase 2 — Shell da Governança e visão geral

**Objetivo:** criar a estrutura principal da tela.

### Arquivos sugeridos

- `client/src/pages/AdminGovernance.tsx`;
- `client/src/components/admin/AdminGovernanceHeader.tsx`;
- `client/src/components/admin/AdminSectionNav.tsx`;
- `client/src/components/admin/AdminMetricCard.tsx`;
- `client/src/components/admin/AdminSectionState.tsx`;
- estilos junto ao padrão visual já utilizado pelo projeto.

### Tarefas

1. Adicionar rota protegida para administrador, sem expor a tela a Guarda ou Supervisor.
2. Criar cabeçalho com:
   - título e descrição;
   - estado operacional textual;
   - versão quando fornecida pelo backend;
   - última atualização;
   - botão Atualizar.
3. Criar navegação por seções:
   - Visão geral;
   - Saúde operacional;
   - Pendências;
   - Sincronização;
   - Privacidade;
   - Pessoas e acessos;
   - Auditoria;
   - Incidentes.
4. Renderizar cards de resumo:
   - usuários totais e ativos;
   - administradores;
   - acessos registrados;
   - incidentes abertos;
   - pendências;
   - conflitos ou falhas de sincronização.
5. Implementar carregamento independente por seção.
6. Não mostrar `0` quando o backend estiver indisponível; usar estado “indisponível” ou “não carregado”.

### Critério de aceite

A falha de uma seção não bloqueia as demais. Atualizar conserva dados anteriores enquanto a nova consulta está em andamento e informa visualmente que os dados estão sendo atualizados.

---

## Fase 3 — Pessoas, acessos e ações administrativas

**Objetivo:** completar `AdminUsers.tsx` sem duplicar a regra de autorização.

### Tarefas

1. Decidir se a tela atual será ampliada ou se a listagem será incorporada à nova Governança.
2. Preservar:
   - busca;
   - filtros por perfil/status;
   - paginação;
   - detalhe;
   - controle de concorrência por `atualizado_em`.
3. Implementar, conforme contrato confirmado:
   - botão Novo usuário;
   - formulário com validação inline;
   - edição de campos permitidos;
   - ativação/desativação com confirmação clara;
   - reset de senha temporária com exibição única e aviso de sigilo.
4. Exibir ações conforme papel e status, mas revalidar tudo no backend.
5. Bloquear duplo clique e reenvio.
6. Após mutação confirmada, atualizar somente o registro ou recarregar a página sem perder filtros.
7. Tratar conflitos `409`/`version_conflict` com recarregamento do detalhe e mensagem explicativa.
8. Nunca permitir pela UI administrativa alterar silenciosamente:
   - hash de senha;
   - papel para administrador sem regra aprovada;
   - matrícula sem trilha de auditoria;
   - dados fora do payload do contrato.

### Critérios de aceite

- Guarda e Supervisor não acessam nem por navegação direta.
- Administrador sem sessão ativa recebe erro de autorização, não uma tela parcialmente editável.
- Criação, edição, mudança de status e reset produzem evento de auditoria no backend.
- Senha temporária não aparece em URL, console, analytics ou histórico visual após a confirmação de saída.

---

## Fase 4 — Auditoria e logs de acesso

**Objetivo:** migrar a funcionalidade do legado `logs.js` e a seção de auditoria do `admin-governanca.js`.

### Tarefas

1. Criar `client/src/components/admin/AdminAuditSection.tsx`.
2. Criar `client/src/components/admin/AdminAccessLogsSection.tsx` se os contratos forem diferentes.
3. Implementar filtros:
   - período inicial/final;
   - usuário;
   - ação;
   - entidade/tipo;
   - resultado, quando disponível.
4. Validar datas e limitar período máximo.
5. Exibir tabela responsiva com:
   - data/hora local e indicação de timezone;
   - usuário mascarado quando necessário;
   - ação legível;
   - entidade;
   - resultado;
   - identificador técnico não sensível.
6. Permitir abrir detalhe sanitizado do evento.
7. Implementar estatísticas agregadas da consulta filtrada.
8. Implementar exportação CSV somente se o backend autorizar a consulta filtrada e registrar a solicitação.
9. Para exportações confidenciais, exigir finalidade/justificativa e registrar auditoria.
10. Impedir exportação de tokens, senhas, hashes, payloads integrais ou URLs privadas.

### Critérios de aceite

- Paginação funciona sem perder filtros.
- Consulta vazia é diferente de serviço indisponível.
- Exportação respeita o mesmo escopo de autorização da tela.
- Falha de exportação não apaga resultados já carregados.
- Evento de visualização/exportação sensível também é auditável quando o contrato exigir.

---

## Fase 5 — Saúde, incidentes, pendências e sincronização

**Objetivo:** migrar os blocos operacionais e de observabilidade.

### Tarefas de saúde e incidentes

1. Criar cards read-only para estado de serviços, versão, última atualização e latência quando disponível.
2. Criar lista de incidentes técnicos sanitizados:
   - categoria;
   - severidade;
   - data;
   - rota ou módulo lógico;
   - status;
   - contagem agregada;
   - identificador para correlação não sensível.
3. Não exibir stack trace por padrão. O detalhe deve ser sanitizado e restrito ao administrador.
4. Permitir filtrar por status/severidade/período.
5. Não confundir ausência de incidentes com indisponibilidade do observador.

### Tarefas de pendências

1. Criar fila paginada com filtros por:
   - tipo;
   - status;
   - idade mínima;
   - solicitante.
2. Criar detalhe em modal/painel.
3. Implementar Aprovar e Rejeitar somente conforme regra server-side.
4. Rejeição exige motivo mínimo definido pelo backend.
5. Aprovação/rejeição exige confirmação e bloqueio contra duplo clique.
6. Atualizar a fila depois da decisão e mostrar estado terminal.
7. Tratar disputa concorrente como estado já decidido, sem repetir operação.

### Tarefas de sincronização

1. Exibir estado agregado, itens pendentes, conflitos, taxa e última sincronização.
2. Identificar claramente que se trata de consulta administrativa read-only.
3. Não oferecer botão destrutivo para limpar fila local ou apagar vault.
4. Se métricas não estiverem disponíveis, mostrar indisponibilidade e não zero.

### Critérios de aceite

- Decisões são atômicas no backend.
- Toda aprovação/rejeição gera auditoria e, quando previsto, notificação.
- Um erro de observabilidade não impede consulta de usuários.

---

## Fase 6 — Privacidade, ciclo de vida e revisão de permissões

**Objetivo:** migrar o bloco de governança de dados sem habilitar expurgo automático.

### Tarefas

1. Criar seção de políticas com:
   - categoria;
   - prazo;
   - status;
   - base legal revisada;
   - última revisão.
2. Implementar prévia de expurgo somente leitura.
3. Deixar explícito que a prévia não exclui registros.
4. Implementar solicitação de exportação confidencial:
   - finalidade obrigatória;
   - justificativa mínima;
   - escopo explícito;
   - confirmação antes de enviar;
   - registro auditado.
5. Exibir fila de exportações e estados, sem baixar conteúdo diretamente nesta etapa se o contrato de segurança não estiver pronto.
6. Implementar formulário de revisão de permissão:
   - usuário selecionado;
   - resultado: mantido, alterado, suspenso ou pendente;
   - justificativa mínima;
   - confirmação e auditoria.
7. Não implementar execução de expurgo automática pela UI.

### Critérios de aceite

- Nenhuma ação de prévia altera dados.
- Exportação confidencial não é enviada sem finalidade e justificativa.
- Revisão de permissão é rastreável por usuário, data, resultado e justificativa.

---

## Fase 7 — Qualidade, testes e acessibilidade

**Objetivo:** validar a maior parte possível localmente antes de qualquer homologação.

### Testes unitários de adaptadores

Cobrir:

- sucesso de cada ação;
- sessão ausente;
- refresh após 401;
- 403 e perfil insuficiente;
- 404 de serviço;
- 409 de concorrência;
- 422/400 de validação;
- 429;
- 500;
- timeout;
- resposta JSON inválida;
- paginação e limites;
- ausência de vazamento de payload sensível em mensagens.

### Testes de componentes

Cobrir:

- carregamento inicial;
- carregamento parcial por seção;
- atualização sem apagar dados anteriores;
- estado vazio;
- indisponibilidade;
- retry;
- filtros e paginação;
- confirmação de ações destrutivas ou sensíveis;
- bloqueio de duplo clique;
- conflito de versão;
- logout durante consulta;
- troca rápida de filtros sem resposta antiga sobrescrever a nova;
- acessibilidade de modais e tabelas.

### Testes de segurança no cliente

Verificar que:

- rota direta por Guarda/Supervisor é negada;
- ações ocultas não são a única camada de proteção;
- senha temporária não é armazenada em `localStorage`, `sessionStorage`, URL ou logs;
- CPF, token, hash e payload sensível não aparecem no console;
- filtros não são gravados no hash da URL quando contiverem dados pessoais;
- CSV não contém campos proibidos;
- exportações respeitam limite e escopo.

### Validações obrigatórias

Executar, conforme scripts disponíveis:

```bash
npx tsc --noEmit
npm run build
git diff --check
npm test
```

Se algum script não existir, registrar isso em `docs/governanca-fase-7-testes.md` em vez de inventar um resultado.

---

## Fase 8 — Homologação autorizada

**Objetivo:** provar o comportamento com contas sintéticas e backend autorizado.

### Pré-condições

- ambiente de homologação ativo;
- contas sintéticas para Guarda, Supervisor e Administrador;
- dados sintéticos de usuários, logs, auditoria, incidentes e pendências;
- migrations/RPCs previamente revisadas e autorizadas;
- política de limpeza/rollback definida;
- nenhum dado operacional real usado nos testes.

### Matriz mínima

| Cenário | Guarda | Supervisor | Administrador |
|---|---:|---:|---:|
| Abrir rota de governança | Negar | Negar | Permitir |
| Listar usuários | Negar ou escopo definido | Negar ou escopo definido | Permitir |
| Criar usuário | Negar | Negar | Permitir conforme regra |
| Editar usuário | Negar | Negar | Permitir conforme regra |
| Ativar/desativar | Negar | Negar | Permitir conforme regra |
| Reset de senha | Negar | Negar | Permitir conforme regra |
| Consultar auditoria | Negar | Negar | Permitir |
| Aprovar pendência | Negar | Conforme escopo | Conforme escopo |
| Rejeitar pendência | Negar | Conforme escopo | Conforme escopo |
| Solicitar exportação | Negar | Conforme política | Conforme política |
| Registrar revisão | Negar | Conforme política | Permitir |

### Casos concorrentes

- dois administradores editando o mesmo usuário;
- duas decisões sobre a mesma pendência;
- duplo clique em reset, ativação ou rejeição;
- exportação repetida com a mesma chave de idempotência;
- sessão expirada no meio de uma mutação;
- incidente/serviço de logs indisponível enquanto usuários continuam disponíveis.

### Evidências

Registrar:

- data, ambiente e versão;
- conta sintética usada, sem senha;
- resultado esperado/obtido;
- código de erro quando aplicável;
- evidência de auditoria;
- limpeza dos dados de teste;
- pendências encontradas.

Não declarar homologação concluída apenas com `build` local ou inspeção estática.

---

## Fase 9 — Preparação de rollout

**Objetivo:** disponibilizar de forma controlada.

### Tarefas

1. Adicionar flag/controle de rollout se o padrão do projeto já possuir esse mecanismo.
2. Liberar inicialmente somente para administradores sintéticos.
3. Observar:
   - falhas de autorização;
   - latência;
   - erros por ação;
   - conflitos de concorrência;
   - falhas de exportação;
   - ausência de auditoria após mutações.
4. Definir rollback de frontend e desativação da flag.
5. Atualizar documentação com estado real das migrations e endpoints.
6. Só depois de aprovação explícita preparar commit, push e publicação.

---

## 8. Critérios de conclusão

A Governança Administrativa só deve ser considerada completa quando todos os itens abaixo forem verdadeiros:

- [ ] Rota protegida para Administrador implementada.
- [ ] Visão geral com saúde, métricas e estados de indisponibilidade.
- [ ] Pessoas e acessos com listagem, detalhe, filtros e paginação.
- [ ] Criar, editar, ativar/desativar e reset de senha implementados apenas com contratos server-side aprovados.
- [ ] Logs de acesso com filtros, paginação, estatísticas e exportação autorizada.
- [ ] Auditoria com filtros, detalhe sanitizado e rastreabilidade.
- [ ] Incidentes técnicos com dados sanitizados e retry.
- [ ] Pendências com detalhe, aprovação, rejeição e justificativa auditada.
- [ ] Métricas de sincronização read-only.
- [ ] Privacidade/ciclo de vida e revisão de permissões.
- [ ] Idempotência e concorrência testadas.
- [ ] RLS/autorização testadas com chamadas diretas, não apenas pela UI.
- [ ] `tsc`, build, testes e `git diff --check` aprovados.
- [ ] Homologação com contas sintéticas registrada.
- [ ] Nenhuma alteração feita no BO Mobile legado.
- [ ] Nenhuma migration aplicada ou push realizado sem autorização explícita.

---

## 9. Entregáveis esperados do agente executor

Ao terminar cada fase, o agente deve informar:

1. arquivos criados ou alterados;
2. contratos encontrados e contratos ainda ausentes;
3. decisões de arquitetura;
4. testes executados e resultados;
5. riscos ou bloqueios;
6. se houve ou não alteração de banco;
7. se houve ou não aplicação de migration;
8. se houve ou não push/publicação;
9. próxima fase recomendada.

O agente não deve responder apenas “implementado”. Deve entregar uma matriz de cobertura comparando cada capacidade do `admin-governanca.js` com o equivalente novo, o teste correspondente e o status: **migrado**, **parcial**, **bloqueado por backend**, **aguardando homologação** ou **fora do escopo**.

---

## 10. Ordem recomendada para execução prática

Para maximizar a entrega de frontend sem mascarar dependências de backend:

1. Fase 0 — inventário e contratos reais;
2. Fase 1 — adaptadores e tipos;
3. Fase 2 — shell e visão geral;
4. Fase 3 — pessoas e acessos;
5. Fase 4 — logs e auditoria;
6. Fase 5 — incidentes, pendências e sincronização;
7. Fase 6 — privacidade e revisão de permissões;
8. Fase 7 — testes locais e hardening;
9. Fase 8 — homologação autorizada;
10. Fase 9 — rollout controlado.

Se algum contrato de backend estiver ausente, o agente deve continuar a maior parte possível da UI com adaptador tipado e fixture sanitizada, mas marcar a seção como **bloqueada para integração**. Não deve substituir erro de backend por dados fictícios em produção nem afirmar que a funcionalidade está concluída.
