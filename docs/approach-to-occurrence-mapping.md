# Mapeamento de dados: abordagem → ocorrência

Etapa 2 do plano de conversão. A etapa 1 definiu o contrato da RPC
`gm_convert_approach_to_occurrence`; esta etapa define, no próprio banco, **o
que é transportado, como é transformado, o que recebe valor padrão e o que não
tem correspondência**.

A regra de mapeamento está em
`supabase/migrations/20261205_approach_to_occurrence_mapping.sql`; o vínculo UUID
bidirecional é adicionado por
`supabase/migrations/20261205143200_approach_to_occurrence_bidirectional_link.sql`.
A tela de revisão não decide o mapeamento: consulta a prévia server-side e
confirma ou completa os campos.

## Regras gerais

1. A abordagem original é preservada, exceto pelo vínculo `ocorrencia_id`; a ocorrência guarda também uma FK UUID para a abordagem de origem.
2. A gravação é transacional e feita exclusivamente pela RPC.
3. O que o guarda confirmar na revisão (`p_dados`) tem prioridade sobre o valor
   reaproveitado; o que não vier é preenchido pelo mapeamento.
4. Campos sem correspondência recebem valor padrão **sinalizado como pendente**
   e precisam de confirmação na tela.
5. Anexos permanecem no bucket privado `anexos`; nada é copiado e nenhuma URL
   pública é criada.
6. Permissões, duplicidade e estado da abordagem são verificados no servidor,
   não apenas na interface.

## Modelo de equipe considerado

O modelo operacional informado para o município é de **uma única equipe**, com
**dois supervisores gerais**. Como não há divisão em equipes distintas, o escopo
dos supervisores corresponde à equipe inteira. A conversão não adiciona esses
supervisores automaticamente à equipe da ocorrência: `ocorrencia_guardas`
recebe o responsável e o GM de apoio que realmente constam na abordagem, com
seus snapshots; os supervisores mantêm o papel de supervisão geral.

Esse modelo não exige uma coluna `equipe_id` para distinguir unidades neste
momento. Se forem criadas equipes adicionais, o escopo de supervisão e as
policies/RPCs deverão ser revistos antes de habilitar a separação.

## Tabela de mapeamento

Legenda de origem: **A** = reaproveitado da abordagem, **P** = valor padrão
(exige confirmação), **M** = preenchimento manual (sem correspondência).

| Origem | Destino | Origem do dado | Regra |
| --- | --- | --- | --- |
| `id` | `identificacao_adicional` | A | Referência legível `AB-xxxxxxxx` (8 primeiros caracteres do UUID), na primeira linha do texto. |
| `id` | `ocorrencias.abordagem_pessoa_origem_id` / `ocorrencias.abordagem_veiculo_origem_id` | A | FK UUID tipada para a abordagem que originou o BO; somente uma das duas colunas pode ser preenchida e cada abordagem pode originar no máximo uma ocorrência. |
| `id` | `abordagens_pessoas.ocorrencia_id` / `abordagens_veiculos.ocorrencia_id` | A | Vínculo UUID de volta após a criação da ocorrência; FK e índice único preservam o histórico e impedem reutilização. |
| `local_abordagem` | `local_ocorrencia` | A | `btrim`; obrigatório. Vazio → M. |
| `latitude`, `longitude` | `latitude`, `longitude` | A | Copiados quando existirem. |
| `data_hora_inicio` | `data_hora_inicio` | A | Fallback: `criado_em`, depois `now()`. |
| `data_hora_encerramento`, `data_hora_finalizacao` | `data_hora_encerramento` | A | Usa o encerramento e, se vazio, a finalização. Não pode ser anterior ao início. |
| `motivo`, `providencia`, `observacoes` | `observacoes` (relato) | A | Composto na ordem motivo → `Providência:` → `Observações:`, separados por linha em branco. Se todos vazios → P (texto padrão com data) e M se ficar abaixo de 10 caracteres. |
| `nome`, `alcunha`, `cpf`, `rg` | `identificacao_adicional` | A | Texto legível: `NOME · Alcunha: … · CPF … · RG …`. |
| `caracteristicas_fisicas`, `vestimentas` | `identificacao_adicional` | A | Linhas próprias, quando preenchidas. |
| `placa`, `marca_modelo`, `cor` | `identificacao_adicional` | A | Texto legível do veículo. |
| `condutor_nome`, `condutor_cpf` | `identificacao_adicional` | A | Linha `Condutor: NOME — CPF …`. |
| `identificacao_status`, `descricao_identificacao` | `identificacao_adicional` | A | Situação e descrição complementar, quando diferentes de “identificado”. |
| `criado_por` | `ocorrencias.criado_por` e `ocorrencia_guardas` (papel `responsavel`, ordem 1) | A | Precisa estar ativo; snapshot `nome_snapshot`, `matricula_snapshot`, `perfil_snapshot`. |
| `guarda_apoio_id` | `ocorrencia_guardas` (papel `acompanhante`, ordem 2) | A | Precisa estar ativo e ser diferente do responsável. Pode ser trocado em `p_dados.apoio_id`. |
| — | `tipo_ocorrencia` | P | Padrão `outro` (“Outro — não classificado”); o formulário oferece a lista `TIPOS_REGISTRO` para classificar. |
| — | `gravidade` | P | Padrão `media`; obrigatório escolher entre baixa, média, alta e crítica. |
| — | `forma_solicitacao` | P | Padrão `Diretamente com a Guarda Municipal`. |
| — | `sub_tipo_ocorrencia` | M | Opcional. |
| `tipo_abordagem`, `tipo_atendimento`, `fase` | — | — | Não transportados: pertencem ao histórico da abordagem e não têm equivalente na ocorrência. |
| `tem_prazo`, `prazo_data`, `prazo_vencido`, `status_regularizacao`, `reincidencia_count` | — | — | Permanecem exclusivamente na abordagem (regularização é um fluxo próprio). |
| `anexos`, `abordagem_anexos` | — | — | Não copiados. A prévia informa a quantidade; a visualização continua exigindo sessão autenticada e URL assinada temporária. |

Campos fixos da ocorrência criada: `modo_criacao = 'rapido'`,
`origem_criacao = 'app'`, `status = 'pending_sync'`, `esta_ativa = true`,
`numero_versao = 1`, `assinaturas = '[]'`.

## Vínculo UUID e idempotência

A ocorrência armazena a origem em exatamente uma FK: `abordagem_pessoa_origem_id`
ou `abordagem_veiculo_origem_id`. A abordagem correspondente mantém
`ocorrencia_id`; as duas referências são gravadas dentro da mesma RPC/transação.
As FKs impedem referências a registros inexistentes, `ON DELETE RESTRICT`
preserva o histórico e índices únicos impedem reutilização de uma abordagem ou
ocorrência em outra conversão. A RPC bloqueia a linha da abordagem com `FOR
UPDATE` e recusa uma nova conversão se `ocorrencia_id` já estiver preenchido.

## Prévia server-side

`public.gm_approach_conversion_draft(p_tipo text, p_abordagem_id uuid) returns jsonb`

Somente leitura (`STABLE`, `SECURITY INVOKER`), respeitando RLS. Retorna:

| Chave | Conteúdo |
| --- | --- |
| `status` | `disponivel`, `realizada` ou `indisponivel`. |
| `pode_converter` | `true` somente quando `status = disponivel`. |
| `motivo` | Explicação em português quando a conversão está bloqueada. |
| `referencia` | `AB-xxxxxxxx`. |
| `ocorrencia_id` | Ocorrência já vinculada, quando existir. |
| `abordagem` | Título, local, horários, equipe, coordenadas e quantidade de anexos. |
| `campos` | Lista ordenada com `chave`, `rotulo`, `valor`, `origem` (`abordagem`/`padrao`/`manual`), `obrigatorio` e `pendente`. |
| `pendentes` | Chaves que exigem confirmação. |
| `identificacao` | Texto exato que irá para `identificacao_adicional`. |
| `equipe`, `anexos` | Metadados (sem caminho público). |

### Estados da conversão

| Situação | Status | Motivo |
| --- | --- | --- |
| Abordagem já vinculada | `realizada` | “Esta abordagem já possui uma ocorrência vinculada.” |
| Sem permissão (não é o autor nem supervisão) | `indisponivel` | “Você não tem permissão para converter esta abordagem.” |
| Retificação pendente | `indisponivel` | “A abordagem possui retificação pendente de análise.” |
| Cancelada/inativa | `indisponivel` | “Abordagem cancelada ou inativa não pode ser convertida.” |
| Ainda em atendimento | `indisponivel` | “Conclua o atendimento (finalizar a abordagem)…” |
| Sem apoio ou apoio igual ao responsável | `indisponivel` | “A abordagem precisa de GM responsável e GM de apoio distintos.” |
| Equipe inativa | `indisponivel` | “A equipe da abordagem precisa estar ativa…” |
| Demais casos | `disponivel` | `motivo = null` |

A RPC de gravação aplica as mesmas verificações antes de inserir qualquer linha.

## Interface

O detalhe da abordagem abre a revisão consultando `gm_approach_conversion_draft`.
Cada campo mostra a origem do valor (“Reaproveitado da abordagem”, “Valor padrão
— confirmar”, “Preencher manualmente”), o estado da conversão é exibido como
“Conversão disponível”, “Conversão realizada” ou “Conversão indisponível”, e os
campos pendentes aparecem destacados. Quando a prévia bloqueia a conversão, o
formulário não é renderizado e o motivo é exibido.

O detalhe também mantém o estado visível fora do formulário. Uma ocorrência
vinculada muda o estado para “Conversão realizada”, bloqueia a ação de criar
outra e oferece acesso ao registro existente. Para os demais casos, a interface
explica bloqueios conhecidos (permissão, cancelamento/inativação, atendimento
não finalizado ou retificação pendente); ao abrir a revisão, a prévia server-side
completa a decisão e informa outros impedimentos, como equipe inativa.

O GM responsável é mantido como o autor da abordagem. O GM de apoio é revisável
na tela: o seletor carrega perfis Guarda/Supervisor ativos, exclui o responsável
e pré-seleciona o apoio original. A escolha é enviada como `apoio_id` para a RPC,
que revalida a equipe antes de gravar; a interface não insere diretamente em
`ocorrencia_guardas`.

A revisão e a gravação são etapas distintas. “Continuar para confirmação” abre
uma tela somente leitura com os dados finais (classificação, gravidade, forma de
solicitação, equipe, local, relato, horários e identificação da abordagem, quando
disponível); é possível voltar e editar. A RPC de conversão só é chamada pelo
botão explícito “Confirmar e criar ocorrência”.

Após o sucesso, o link usa `#/ocorrencias/<uuid>` para abrir o detalhe da
ocorrência específica. A Central reconhece o UUID e reutiliza o RPC protegido
`gm_dashboard_ocorrencia_detalhe`; a tela mantém o estado de carregamento e a
mensagem de erro/repetição existentes, sem criar outro registro.

O módulo `client/src/lib/approachConversion.ts` faz a leitura defensiva da
prévia. Se a RPC ainda não estiver publicada no projeto, a tela volta ao
preenchimento local e a gravação continua protegida pelas validações da RPC.

## Auditoria e notificações

Cada conversão insere uma ocorrência com `criado_por` igual ao perfil autenticado
e com uma das FKs `abordagem_pessoa_origem_id` ou
`abordagem_veiculo_origem_id`. O trigger já existente
`trigger_audit_ocorrencias` chama `log_auditoria()` no `INSERT` e grava em
`logs_auditoria` o usuário, a entidade/UUID da ocorrência e a FK de origem em
`dados_novos`. Assim, o evento relaciona usuário, abordagem e ocorrência sem
duplicar o log genérico.

A migration `20261205150200_approach_conversion_audit_notifications.sql` adiciona
`trigger_notify_approach_conversion`, condicionado à FK de origem e a
`ocorrencia_original_id IS NULL`. Ele chama `gm_emit_notification('new_occurrence',
NEW.id)`, reaproveitando o tipo `nova_ocorrencia`, o link para o detalhe, a
validação do ator e a chave de deduplicação `occurrence:new:<ocorrência>:<usuário>`.
O emissor notifica supervisores/administradores ativos, exceto quem realizou a
operação; ocorrências sem abordagem de origem não passam por esse trigger. A
emissão ocorre dentro da mesma transação, sem liberar INSERT de notificações ao
cliente e sem alterar políticas RLS.

As validações de autorização, duplicidade, cancelamento/inativação, retificação
pendente e equipe ausente continuam na RPC antes das gravações. A função não
acessa Storage, não copia anexos e não cria URLs públicas. Falha de rede não
aciona gravação local; se o servidor confirmar a transação mas a resposta se
perder, o vínculo/índice único impede uma segunda ocorrência na tentativa
seguinte. O teste ponta a ponta com contas de Guarda, Supervisor e Administrador
permanece pendente de ambiente seguro com usuários de teste; nenhuma linha
operacional de teste foi criada no projeto ativo.

## Fora do escopo desta etapa

- Migration geral de RLS por equipe ainda pendente. A regra de negócio atual é
  uma única equipe com dois supervisores gerais; no estado atual, supervisores
  enxergam o escopo global, equivalente a essa equipe única. Não existe vínculo
  `equipe_id` em `public.usuarios`.
- Cópia ou reutilização automática de anexos.
- Tela de complementação da ocorrência criada.
