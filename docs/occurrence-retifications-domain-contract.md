# Contrato de domínio e plano de testes — retificação de BO

**Status:** contrato aprovado na Etapa 0; tipos/validadores locais iniciados na Etapa 1.
**Autoridade:** decisões da responsável + schema/functions do Supabase ativo consultados em modo read-only em 2026-12-07.
**Limite:** os helpers TypeScript deste documento são pré-checagem de experiência e testes locais; não substituem RLS, triggers ou validação server-side.

## 1. Decisões de domínio

- Solicitante permitido: Guarda ativo que seja autor do BO ou Guarda ativo atualmente atribuído à equipe do BO.
- Supervisor/Administrador ativo: podem revisar a fila global, mas não solicitar a retificação neste fluxo.
- Autorrevisão: o mesmo perfil que solicitou não pode aprovar nem rejeitar o pedido.
- BO elegível: registro raiz, ativo, `status = 'synced'`; sem proposta pendente.
- Justificativa do solicitante: obrigatória, com mínimo de 10 caracteres após `trim`.
- Rejeição: motivo obrigatório, mínimo de 10 caracteres após `trim`.
- Campos de retificação: whitelist `CAMPOS_RETIFICAVEIS` do BO Mobile, codificada em `occurrenceRetificationsDomain.ts`.
- Envolvidos fazem parte da versão; devem ser copiados de forma transacional e não podem deixar proposta parcial.
- Anexos de evidência permanecem ligados ao BO original; não duplicar objetos privados nem copiar metadados para outro UUID.
- Assinaturas não são copiadas/modificadas.
- Após rejeição, uma nova tentativa é permitida; apenas uma tentativa pendente por original em cada momento. Tentativa aprovada é terminal dentro do escopo aprovado.
- A revisão geral de RLS (ocorrências, envolvidos, anexos e equipe) é gate de publicação.
- Preservar compatibilidade de navegação no BO Mobile e adicionar destino React; não trocar trigger/link de notificação ativo no banco sem rollout coordenado.

## 2. Máquina de estados

| Entidade | Estado de origem | Ação | Estado resultante | Efeito sobre original |
|---|---|---|---|---|
| Ocorrência raiz | `synced`, ativa | Solicitar | Original continua `synced`, ativo; cria versão `pending_rectification` | Nenhuma edição imediata |
| Versão proposta | `pending_rectification` | Aprovar por outro Supervisor/Admin | Proposta `rectified`, ativa; marca ator/data | Original passa para `rectified`, inativo, na mesma transação |
| Versão proposta | `pending_rectification` | Rejeitar por outro Supervisor/Admin | Proposta `rectification_rejected`, inativa; motivo/ator/data persistidos | Original permanece `synced`, ativo e sem mudança de conteúdo |
| Versão proposta | Estado terminal | Aprovar/rejeitar novamente | Proibido; erro `not_pending` | Sem alteração |
| Ocorrência raiz após pedido rejeitado | `synced`, ativa | Solicitar novamente (Guarda elegível) | Nova proposta pendente/versionada | Histórico anterior permanece |

**Concorrência:** duas submissões não podem produzir dois pendentes (índice único parcial ativo). Se aprovação e rejeição concorrerem, somente uma decisão condicional ao estado pendente pode vencer; a outra devolve `not_pending`/`version_conflict`, e o cliente atualiza a tela. Toda aplicação/decisão é atômica.

## 3. Tipos e validações locais implementados

Arquivo: `client/src/lib/occurrenceRetificationsDomain.ts`.

- `RetificationStatus`, `OccurrenceRetificationRequest` e `OccurrenceRetificationDiffEntry` tipam estado, solicitação e comparações.
- `CreateOccurrenceRetificationInput` contém somente ID do original, justificativa, campos da whitelist e snapshots de envolvidos; não inclui estado/autor/decisão/anexos/assinaturas.
- `RetificationErrorCode` padroniza: `not_authorized`, `not_found`, `not_eligible`, `not_pending`, `already_pending`, `version_conflict`, `invalid_payload`.
- `evaluateRequestEligibility` e `evaluateDecisionEligibility` são pré-checagens puras para UI/testes. Servidor deve repetir e reforçar todas as regras.
- `validateRetificationInput`, `validateRetificationReason` e `isAllowedRetificationDecisionTransition` cobrem regras determinísticas sem conexão de rede.
- `MIN_RETIFICATION_JUSTIFICATION_LENGTH` e `MIN_REJECTION_REASON_LENGTH` estão em 10.

## 4. Matriz de autorização a automatizar no backend

Executar em Supabase local/homologação com perfis/fixtures descartáveis. Não fazer DML de teste em projeto ativo. Para cada cenário, verificar também que uma negativa não modifica ocorrências, envolvidos, Storage, histórico ou notificações.

| Ator | Alvo/estado | Operação | Esperado |
|---|---|---|---|
| Sem JWT | BO sincronizado | Solicitar/listar/detalhe/decidir | Negado |
| Guarda inativo | BO sincronizado | Solicitar | `not_authorized` |
| Guarda ativo autor | BO raiz sincronizado/ativo | Solicitar válida | Aceita; uma versão pendente; original permanece intacto |
| Guarda ativo membro atual da equipe | BO raiz sincronizado/ativo | Solicitar válida | Aceita sob a regra aprovada |
| Guarda ativo sem vínculo | BO de terceiro | Solicitar/ver proposta | Negado (`not_eligible`/não visível) |
| Guarda ativo | BO em `draft`, `pending_sync`, cancelado, inativo, já versão/sem ser raiz | Solicitar | Negado; sem versão criada |
| Guarda ativo | BO com pendente existente | Submeter novamente | `already_pending` no contrato/API e unicidade do banco |
| Supervisor/Admin ativo | BO como solicitante | Solicitar | Negado pelo contrato novo, apesar de `gm_can_manage_occurrence` atual permitir manager; validar no endpoint/policy novo |
| Supervisor/Admin ativo, diferente do solicitante | Pedido pendente no escopo global aprovado | Ler fila/diff | Permitido, com DTO necessário e dados mínimos |
| Guarda | Pedido de terceiro/fila global | Ler | Negado no contrato novo; identificar e corrigir RLS ampla antes de liberar |
| Solicitante | Seu próprio pedido pendente | Aprovar/rejeitar | Negado por conflito de interesse |
| Supervisor/Admin inativo | Pedido pendente | Aprovar/rejeitar | Negado |
| Supervisor/Admin ativo diferente | Pedido pendente | Aprovar | Permitido uma única vez; nova versão ativa, original inativo; auditoria e notificação coerentes |
| Supervisor/Admin ativo diferente | Pedido pendente | Rejeitar com motivo válido | Permitido; original inalterado; motivo e decisão auditáveis; solicitante notificado |
| Supervisor/Admin ativo diferente | Pedido pendente | Rejeitar com motivo vazio/curto | `invalid_payload`; nenhum estado muda |
| Qualquer papel autorizado | Pedido já terminal | Decidir novamente | `not_pending`; sem efeito adicional |
| Guarda elegível | Original vigente com pedido anterior rejeitado | Submeter novo pedido | Permitido; histórico anterior preservado |
| Dois Guards elegíveis | Mesmo original, pedidos concorrentes | Solicitar simultaneamente | Exatamente um pendente; a outra chamada recebe conflito estável |
| Dois revisores | Mesmo pedido pendente, aprovar/rejeitar simultaneamente | Decidir simultaneamente | Exatamente uma transição vence; sem estado parcial ou dupla notificação |
| Falha provocada dentro da transação | Aprovação envolvendo original/proposta/filhos | Commit | Rollback integral: nem original, nem proposta, nem filhos ficam parcialmente aplicados |

### Pontos ativos que precisam ser tratados na Etapa 2

1. `gm_can_manage_occurrence(uuid)` permite Supervisor/Admin como solicitantes; o contrato aprovado agora permite somente Guarda autor/membro atual. RPC/policy de solicitação deve restringir explicitamente esse desvio.
2. A função ativa `gm_approve_occurrence_retification(uuid)` não verifica que o revisor difere de `solicitada_por`. Alterar/adicionar controle no servidor antes de expor botões de aprovação.
3. Leitura de `ocorrencias`, `envolvidos`, `anexos` e `ocorrencia_guardas` está permitida a qualquer perfil ativo em policies observadas. A matriz nova não é garantida pelo estado atual de leitura; RLS é gate de publicação.
4. A rejeição usa UPDATE autenticado protegido por policy/trigger, não RPC dedicada. Na Etapa 2, decidir e implementar ação atômica server-side com controle de ator/reason/estado, mantendo compatibilidade do BO Mobile.
5. A solicitação de ocorrência é feita pelo legado como INSERT direto, depois cópias de `envolvidos`/`anexos` em chamadas independentes. O cliente React novo não deve reproduzir possibilidade de pedido parcial; mover proposta e snapshot de envolvidos para transação server-side. Anexos não serão clonados.
6. Triggers ativos notificarão criação/decisão. Não chamar adicionalmente evento idêntico sem demonstrar que dedupe/links evitarão notificações concorrentes ou link legado.
7. Projeto `homologacao` está `INACTIVE`; testes de integração/RLS/E2E só após disponibilização/autorizações e usuários sintéticos.

## 5. Testes unitários locais adicionados

Arquivo: `client/src/lib/occurrenceRetificationsDomain.test.js`, execução por `npm run test:retifications`.

Os testes cobrem a whitelist aprovada, autor e membro ativo elegíveis, Guards sem vínculo, papel/status inativo, estado do BO, pendente existente, validação de payload e justificativa, decisores elegíveis, conflito de interesse, motivo mínimo, transições terminais e mapeamento de erros.

Esses testes não simulam JWT/RLS/Postgres nem provam autorização do servidor; a matriz da seção 4 continua obrigatória antes de E2E.
