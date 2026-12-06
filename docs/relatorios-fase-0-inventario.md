# Fase 0 — inventário do contrato, acesso e qualidade dos dados

**Conclusão:** o inventário em modo somente leitura foi concluído, mas há bloqueios que precisam ser resolvidos antes de implementar consultas para relatórios. A regra de escopo da RPC de ocorrências pode ser descrita pelo SQL implantado; as policies de leitura direta das tabelas operacionais, porém, autorizam qualquer perfil ativo a ler todas as linhas. Além disso, os agregados de cancelamentos, retificações e vínculos abordagem→ocorrência não podem ser validados com os dados atuais, pois não há exemplos desses estados/vínculos no conjunto ativo.

Nenhuma tabela, policy, função, dado operacional, migration ou arquivo de aplicação foi alterado. As consultas ao Supabase retornaram metadados e contagens agregadas; não foram lidos nomes, CPFs, placas, narrativas, endereços ou registros individuais.

## Ambiente e fontes conferidas

A inspeção ocorreu em 6 de dezembro de 2026, no projeto Supabase ativo `wswezvcxfljzcttpqkch` (`gmpitangueiras-tech's Project`), PostgreSQL 17.6.1. O projeto `homologacao` também está cadastrado, mas aparece inativo. A lista de migrations implantadas termina em `mural_contract_storage`; não há migration/RPC de Relatórios Gerenciais.

Foram consultados os metadados das tabelas `ocorrencias`, `abordagens_pessoas`, `abordagens_veiculos`, `ocorrencia_guardas`, `usuarios` e `historico_status`; policies, grants, índices e definições das RPCs relacionadas; e agregados de completude/status nas três tabelas operacionais. As funções `gm_ocorrencias_itens`, `gm_ocorrencias_totais` e `gm_ocorrencias_selecionadas` foram lidas no catálogo do projeto, sem executá-las como usuário de aplicação.

O cruzamento local usou `bomobile/js/modules/relatorios.js` e `bomobile/js/auth.js` como referência, além de `client/src/lib/ocorrencias.ts`, `client/src/lib/abordagens.ts`, `client/src/lib/dashboard.ts`, `client/src/pages/Occurrences.tsx` e as migrations locais do Novo App. O BO Mobile não foi alterado.

## Contrato confirmado no BO Mobile

- A área legada permite acesso a qualquer sessão autenticada. O Guarda recebe registros em que `criado_por` é seu ID; Supervisor e Administrador consultam escopo mais amplo. Essa é a lógica do módulo cliente, não prova da autorização efetiva do banco.
- O recorte padrão dos relatórios é por `criado_em`, do primeiro dia do mês até hoje. Os limites de data são inclusivos e interpretados em `America/Sao_Paulo`. Os indicadores refletem o estado atual do registro, não necessariamente o estado que tinha quando foi criado.
- Ocorrências por tipo usam `tipo_ocorrencia`; localidade usa `bairro_ocorrencia`, com fallback para `local_ocorrencia`. Tendências históricas são calculadas por mês, dia da semana e hora a partir de `criado_em`.
- O relatório legado de duração usa `data_hora_inicio` e `data_hora_encerramento`, com fallback para `data_hora_finalizacao`; descarta durações inválidas ou não positivas. A janela principal, contudo, continua selecionando registros por `criado_em`.
- Cancelamentos são reconhecidos pelo status `cancelled`; retificações usam `pending_rectification`, `rectified` e `rectification_rejected`, com datas de solicitação/decisão. Há uma inconsistência no legado: a consulta filtra `esta_ativa !== false`, embora o fluxo legado de cancelamento grave `esta_ativa = false`. O relatório pode, portanto, excluir registros cancelados. Não há amostra atual para confirmar o efeito.
- Os relatórios de abordagens consultam pessoas e veículos separadamente, também recortando por `criado_em`. As tabelas imprimem campos individualizados; a consulta usa `select("*")`. O relatório por autor conta cadastros por `criado_por` e explicitamente não mede participação ou desempenho.

Evidências de código: `bomobile/js/modules/relatorios.js:402-527, 766-795, 1327-1444, 1452-1523, 1584-1662, 1668-1707, 1911-1971`; `bomobile/js/auth.js:784-788`.

## Schema e contratos ativos do Novo App

### Ocorrências

`public.ocorrencias` contém `status`, `esta_ativa`, `deleted_at`, `criado_em`, `data_hora_inicio`, `data_hora_encerramento`, `data_hora_finalizacao`, `completado_em`, `cancelado_em` e as datas de solicitação/aprovação/rejeição/retificação. Os timestamps operacionais principais são `timestamp without time zone`; `completado_em` é `timestamp with time zone`. Há campos de tipo, subtipo, gravidade, bairro/localidade, latitude e longitude. O status permite rascunho, sincronização pendente/concluída, cancelamento e estados de retificação.

A função implantada `gm_ocorrencia_estado` separa situação, documento e sincronia. Ela considera `status = 'cancelled'` como `cancelada`; classifica como encerrada quando `data_hora_encerramento` existe; e calcula `duracao_min` somente com início e encerramento. Não usa `data_hora_finalizacao` como fallback. A seleção das ocorrências em `gm_ocorrencias_selecionadas` exclui registros com `deleted_at` preenchido e exige `esta_ativa = true`.

`gm_ocorrencias_totais` já retorna totais operacionais, facetas de tipo, origem, gravidade, bairro e autor, indicadores de qualidade, duração média e taxa de encerramento. Os totais são calculados sobre `gm_ocorrencias_selecionadas`; a função não fornece a série temporal mensal/semana/hora do legado. A faceta `gms` inclui IDs e rótulos de autores e não deve ser exposta automaticamente em um novo relatório. Não foi encontrada RPC específica `gm_relatorio*`/`gm_reports*`.

### Abordagens e vínculos

`abordagens_pessoas` e `abordagens_veiculos` contêm `criado_em`, `data_hora_inicio`, `data_hora_encerramento`, `data_hora_finalizacao`, `status_abordagem`, `status_retificacao`, `esta_ativa`, `criado_por`, `guarda_apoio_id`, fase, tipo de atendimento, local e coordenadas. As tabelas de pessoas e veículos contêm campos identificadores próprios, incluindo CPF/RG ou placa/CPF do condutor.

Há relação nos dois sentidos: `abordagens_pessoas.ocorrencia_id` e `abordagens_veiculos.ocorrencia_id` apontam para ocorrências; `ocorrencias.abordagem_pessoa_origem_id` e `ocorrencias.abordagem_veiculo_origem_id` apontam para abordagens. Existem chaves estrangeiras e índices únicos parciais para impedir duplicidade do vínculo de origem. Isso confirma que o schema comporta o vínculo, mas ainda não confirma uma métrica operacional de conversão.

Na seleção normal da Central, o cliente de abordagens filtra por `data_hora_inicio`, marca `esta_ativa = true` por padrão e carrega linhas paginadas. Não foi encontrada função agregada de abordagens para relatórios.

### Equipe e autoria

A função implantada `gm_is_manager()` considera Supervisor e Administrador como gestão. `gm_can_manage_occurrence()` concede acesso ao gestor, ao criador da ocorrência e ao Guarda com vínculo ativo em `ocorrencia_guardas`. `gm_ocorrencias_selecionadas` aplica escopo explícito: gestão vê ocorrências ativas/não excluídas quando não usa a aba `minhas`; os demais veem registros próprios ou com participação ativa. Isso difere do legado, que recortava Guardas apenas por autoria do cadastro.

A tabela de abordagens separa criador de `guarda_apoio_id`; o vínculo com a equipe de uma ocorrência usa `ocorrencia_guardas`. O autor do cadastro, quem converteu uma abordagem e quem participou do atendimento podem ser pessoas diferentes. Nenhum relatório deve tratar essas dimensões como equivalentes.

## Matriz de relatório → fonte e contrato

- **Resumo, série temporal, tipo/subtipo, gravidade e localidade:** `ocorrencias`; campos de dimensão `tipo_ocorrencia`, `subtipo_ocorrencia`, `gravidade`, `bairro_ocorrencia` e `local_ocorrencia`. Para compatibilidade, o legado conta por `criado_em`; a série por início do atendimento deve ser uma métrica separada e rotulada.
- **Duração e encerramento:** `ocorrencias`; `data_hora_inicio` com `data_hora_encerramento`, usando `data_hora_finalizacao` apenas se essa regra de fallback for aprovada. O relatório legado descarta durações não positivas; a RPC `gm_ocorrencia_estado` atual não aplica o mesmo fallback.
- **Cancelamentos e retificações:** `ocorrencias`; status `cancelled` e estados de retificação, junto das datas `cancelado_em`, solicitação, decisão e retificação. Não há amostras atuais; o filtro `esta_ativa = true` excluiria cancelamentos inativos.
- **Abordagens de pessoas:** `abordagens_pessoas`; dimensões/status incluem fase, tipo de atendimento, motivo, status de abordagem e retificação. **Abordagens de veículos:** `abordagens_veiculos`, com dimensões equivalentes. O período legado é `criado_em`; a Central usa `data_hora_inicio`. Não misturar as populações sem documentar a regra.
- **Autoria/equipe:** `criado_por` nas três fontes; `guarda_apoio_id` nas abordagens; `ocorrencia_guardas` para participação em ocorrência. São dimensões diferentes e devem respeitar a decisão de escopo por perfil ainda pendente.
- **Mapa:** latitude/longitude em ocorrências e abordagens; não inclui pessoa ou placa nos agregados. A ausência de coordenadas não deve excluir totais dos demais relatórios.
- **Conversão abordagem→ocorrência:** pares entre `ocorrencias.abordagem_pessoa_origem_id`/`abordagem_veiculo_origem_id` e os respectivos `ocorrencia_id`; contagem observada zero. Não exibir taxa até haver definição do denominador e uma amostra de homologação.

O novo contrato deve retornar contagens e agregados no servidor, sem campos identificadores, narrativas livres ou linhas individuais. Dimensões temporais, localização e identificação de equipe permanecem sujeitas à política de acesso e à decisão de produto.

## Autorização: achado bloqueador

RLS está habilitada e forçada nas seis tabelas centrais inspecionadas. Os grants dão `SELECT` a `authenticated` para `ocorrencias`, `abordagens_pessoas`, `abordagens_veiculos` e `ocorrencia_guardas`. Porém, as policies de leitura encontradas nessas quatro tabelas têm predicado apenas `gm_is_active_profile()`. Elas não restringem as linhas por criador, participação, atividade ou equipe. Assim, **um perfil ativo pode consultar diretamente todas as linhas dessas tabelas pela API autenticada**, apesar de a RPC `gm_ocorrencias_selecionadas` aplicar uma condição de escopo própria. RLS forçada não corrige uma policy cujo predicado já autoriza qualquer linha para o perfil ativo.

As telas e relatórios não devem supor que um filtro React, uma aba selecionada ou o padrão do Guarda substituem autorização no servidor. Para relatórios, usar uma função agregada que derive o perfil de `auth.uid()` e aplique escopo explicitamente; não reutilizar `select` direto para abordar fontes nem usar `service_role` no cliente. A política geral de RLS permanece fora desta Fase 0 e não foi alterada, conforme orientação do Renato.

Há uma segunda inconsistência a verificar antes de usar a RPC de ocorrências: `gm_ocorrencias_selecionadas`, chamada por `gm_ocorrencias_itens`/`gm_ocorrencias_totais`, é `SECURITY INVOKER`, mas faz subconsultas em `public.usuarios`; `authenticated` não possui privilégio de `SELECT` nessa tabela segundo `has_table_privilege`. O uso autenticado da RPC pode, portanto, falhar quando executar essas subconsultas. Não foi possível confirmar o comportamento em sessão real autenticada; é necessário um teste de leitura com conta de homologação antes de reutilizar essa função.

Os principais RPCs de listagem/totais são `SECURITY INVOKER`; a configuração observada de execução inclui `anon`/`PUBLIC` e `authenticated`. `anon` não tem privilégio de leitura nas tabelas operacionais, e nenhum teste anônimo foi feito. Para novas RPCs, restringir `EXECUTE` a `authenticated`, validar sessão ativa internamente, selecionar apenas os campos de agregação e aplicar limites aos filtros.

**Decisão necessária antes da implementação:** escolher se os relatórios do Guarda seguirão o legado (`criado_por` próprio) ou o escopo do Novo App para ocorrências (criado por si **ou** participação ativa). Para abordagens, definir explicitamente autor/apoio autorizados; a policy atual não os delimita.

## Qualidade dos dados: snapshot agregado

As contagens abaixo são um retrato agregado do projeto ativo no momento da inspeção; não substituem uma validação em homologação.

- **Ocorrências:** 142 registros; todos com `esta_ativa = true`, sem `deleted_at`, tipo, início e algum valor de bairro/local. Status atuais: 126 `synced` e 16 `pending_sync`; não há cancelamentos nem retificações no conjunto. 105 têm coordenadas completas e 37 não têm coordenadas. 103 têm duração positiva pelo par início/encerramento; 5 têm encerramento igual/anterior ao início; 34 não têm nenhum dos dois campos finais. Nenhum registro depende de `data_hora_finalizacao` como fallback no snapshot. Não foram encontrados pares de coordenadas incompletos ou fora dos limites globais testados.
- **Abordagens de pessoas:** 44 registros, todos ativos e com `status_retificacao = normal`; 34 têm status `ativa` e 10 `finalizada`. 11 têm duração positiva e 33 não têm encerramento/finalização; 28 têm coordenadas completas e 16 não. Seis não têm local, uma não tem motivo e nenhuma tem GM de apoio vinculado. Nenhuma está ligada a ocorrência.
- **Abordagens de veículos:** 17 registros, todos ativos e com `status_retificacao = normal`; 8 têm status `ativa` e 9 `finalizada`. 11 têm duração positiva e 6 não têm encerramento/finalização; 16 têm coordenadas completas e 1 não. Uma não tem local; todas têm motivo. Nenhuma tem GM de apoio ou vínculo com ocorrência.
- Não foram encontrados registros cancelados/retificados nem vínculos de abordagem→ocorrência para reconciliar em produção. A taxa de conversão abordagem→ocorrência não pode ser calculada ou testada com esse conjunto.

As 61 abordagens sem GM de apoio podem ser registros anteriores à regra atual, mas os campos inspecionados não permitem classificá-las como legadas com certeza. Tratar isso como lacuna de histórico, não como prova de falha atual de cadastro.

## Filtros, datas e desempenho

O recorte legado usa `criado_em`. A RPC nova de ocorrências filtra por data de início por padrão, usando `coalesce(data_hora_inicio, criado_em)`; para janela de encerramento usa `coalesce(data_hora_encerramento, data_hora_inicio, criado_em)`, com limite final exclusivo equivalente ao dia seguinte. Portanto, períodos iguais podem produzir amostras diferentes entre o legado e o Novo App. Cada métrica deve indicar se conta cadastros criados no período ou eventos ocorridos/encerrados no período.

O esquema usa timestamps sem fuso para a maior parte das datas operacionais e formatos com fuso em certos vínculos/completude. A definição do fuso e a conversão de datas devem ficar explícitas no servidor, em vez de depender do aparelho ou da sessão.

Há índices em `criado_em` nas três tabelas de origem e em `data_hora_inicio`/encerramento nas ocorrências. Não foram encontrados índices de `data_hora_inicio` nas tabelas de abordagens. O volume atual é pequeno; não há razão para criar índices nesta fase. Consultas futuras devem escolher a data conforme a métrica e só depois medir o plano de execução em homologação.

## Resultado e critérios para sair da Fase 0

A matriz de fontes e estados foi produzida por este inventário. O contrato do schema e os agregados de qualidade estão confirmados por leitura do projeto ativo. **A validação não autoriza iniciar a Fase 2 nem aplicar correção de RLS:** a autorização por usuário deve ser definida para cada fonte, e a chamada autenticada atual da RPC de ocorrências deve ser testada em homologação devido ao privilégio ausente de leitura de `usuarios`.

Antes de implementar, registrar as decisões de produto abaixo no dicionário de métricas:

1. `criado_em` (compatibilidade com o legado) versus início/fim do atendimento como base temporal de cada relatório.
2. Guarda por autoria própria (legado) versus autoria ou participação ativa (Central de Ocorrências); para abordagens, definir explicitamente autoria e GM de apoio.
3. Cancelamento por data de cadastro versus `cancelado_em`; evitar o filtro `esta_ativa = true` ao calcular cancelamentos sem antes definir a regra da série.
4. Se mapa e duração individualizada ficam adiados; ambos expõem localização ou horários operacionais precisos.
5. Como criar conjunto de teste em homologação para cancelamento, retificação, versões e vínculo abordagem→ocorrência sem usar dados operacionais.

Com essas decisões e um teste de RPC autenticada em homologação, a Fase 0 pode ser considerada encerrada para a camada de relatórios. Até lá, nenhuma gravação ou alteração de policy deve ser feita como parte desta etapa.

## Evidências internas

- BO Mobile: `bomobile/js/modules/relatorios.js`, `bomobile/js/auth.js`, `bomobile/js/ocorrencia.js`.
- Novo App: `client/src/lib/ocorrencias.ts`, `client/src/lib/abordagens.ts`, `client/src/lib/dashboard.ts`, `client/src/pages/Occurrences.tsx`.
- Migrations locais relevantes: `supabase/migrations/20261118_bo_rapido_completo.sql`, `supabase/migrations/20261118_dashboard_ocorrencia_detalhe.sql`, `supabase/migrations/20261205_approach_to_occurrence_mapping.sql`, `supabase/migrations/20261205143200_approach_to_occurrence_bidirectional_link.sql`.
- O catálogo de migrations implantadas, `pg_policies`, `information_schema.role_table_grants`, `pg_proc`, `pg_indexes`, `pg_class` e agregados sem dados identificáveis foram consultados somente para leitura no projeto ativo indicado no início deste documento.
