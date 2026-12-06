# Fase 2 — RPC agregada de Relatórios Gerenciais

## Entrega local

A migration `supabase/migrations/20261206123000_gm_reports_aggregates.sql` cria `public.gm_relatorios_agregados(date, date, text) RETURNS jsonb`. A função retorna resumo, distribuições, tendência mensal, duração, eventos de cancelamento/retificação e abordagens separadas, sem linhas individuais, nomes, IDs de usuários, identificadores pessoais, textos livres ou coordenadas.

A assinatura recebe somente data inicial, data final e, opcionalmente, um tipo de ocorrência de uma lista fechada. Uma chamada cliente usará `supabase.rpc("gm_relatorios_agregados", { p_data_inicio: "AAAA-MM-DD", p_data_fim: "AAAA-MM-DD", p_tipo_ocorrencia: null })`. Não recebe ID de usuário, perfil nem escopo de equipe; período/tipo são filtros de relatório, nunca autoridade de acesso. O perfil interno é derivado de `auth.uid()` pelos helpers existentes; o perfil precisa estar ativo. Guarda vê somente registros próprios (`criado_por`); Supervisor e Administrador usam escopo operacional amplo. Outros perfis são negados.

## Controles implementados

- `SECURITY INVOKER`, `search_path` vazio e referências a objetos qualificadas com `public.`/`auth.`. A função não usa `service_role` nem consulta diretamente `usuarios`.
- Revoga execução de `PUBLIC`, `anon`, `service_role` e `authenticated`, concedendo execução apenas a `authenticated`.
- Valida datas presentes, válidas, não invertidas, não futuras e intervalo de até 366 dias. Valida o filtro de tipo contra os valores conhecidos do legado.
- Usa limites inclusivos para datas civis na interface e limite final exclusivo no servidor. As colunas temporais operacionais são `timestamp without time zone`; a função converte as fronteiras locais de `America/Sao_Paulo` para a representação UTC sem fuso usada pelo contrato legado.
- Restringe explicitamente, em cada fonte, a autoria de Guarda ou o escopo de gestão. Inclui estados cancelados na população de ocorrências por `criado_em`, sem exigir `esta_ativa = true`; filtra abordagens operacionais por `esta_ativa = true` e conta em separado as linhas do mesmo período/escopo com `esta_ativa = false` ou `NULL`.
- Limita as categorias de tipo retornadas a um vocabulário conhecido e agrupa categorias com menos de cinco registros. Normaliza `situacao`, `documento`, `sincronia`, `status_abordagem` e `fase` por listas fechadas; valores inesperados ficam em `nao_classificado`, nunca são devolvidos como texto livre. Os filtros de tipo aplicam `lower(btrim(...))` tanto à entrada quanto ao valor armazenado.
- Usa o eixo `sincronia` real do helper `gm_ocorrencia_estado`: `reconhecido` conta como sincronização concluída; `aguardando_reconhecimento` e `falha_sincronia` são métricas separadas. O campo `status` continua sendo outra dimensão; `synced` não é usado como substituto da semântica do helper.
- Para retificação/cancelamento, usa status atual e data específica do evento; registros sem timestamp são sinalizados à parte quando pertencem à coorte criada selecionada.
- A duração usa início no período e encerramento, com `data_hora_finalizacao` como fallback; só calcula média/mediana para diferenças positivas e informa cobertura e tamanho da amostra.

## Contrato de resposta

O JSON contém `versao`, `gerado_em`, `periodo`, `escopo`, `ocorrencias`, `comparacao_periodo_anterior`, `duracao_atendimento`, `cancelamentos`, `retificacoes` e `abordagens`. Dentro de `ocorrencias`, os principais campos são `total_cadastradas`, `media_cadastros_por_dia`, `sincronizacao_concluida`, `aguardando_reconhecimento`, `falhas_sincronizacao`, `taxa_sincronizacao_pct`, `status_atual`, `situacao`, `documento`, `sincronia`, `por_tipo`, `evolucao_mensal` e `localidade`. Cada tipo de abordagem (`pessoas`/`veiculos`) contém `total`, `excluidas_do_total_por_esta_ativa`, `por_status`, `por_fase` e `evolucao_mensal`.

Os eixos de `gm_ocorrencia_estado` (`situacao`, `documento`, `sincronia`) permanecem separados de `status_atual`; sincronização não é tratada como encerramento do atendimento. A definição implantada do helper foi consultada em modo somente leitura: os códigos de sincronia são `falha_sincronia`, `reconhecido` e `aguardando_reconhecimento`.

O campo `ocorrencias.localidade` não contém rótulos de localidades. Retorna apenas cobertura com/sem bairro e sinaliza `disponivel=false`, pois o schema não comprova um vocabulário controlado para `bairro_ocorrencia`/`local_ocorrencia`. Não retornar texto livre ou endereços evita exposição de localização detalhada até a whitelist ser aprovada. A dimensão por localidade, portanto, continua pendente para a próxima revisão do contrato.

## Limites atuais e pendências

A migration foi criada somente no repositório local; **não foi aplicada ao Supabase ativo**, e nenhum registro foi gravado. A instância cadastrada como `homologacao` está inativa. Não houve execução com JWT de Guarda, Supervisor ou Administrador, nem compilação/execução da função pelo servidor PostgreSQL. `pglast` analisou localmente as instruções SQL externas, a definição PL/pgSQL e o corpo agregado extraído; isso não substitui validação semântica e execução no PostgreSQL de homologação.

As policies de `SELECT` das tabelas-base continuam permitindo leitura ampla a qualquer perfil ativo. Esta RPC aplica o seu próprio escopo, mas não corrige a exposição por consultas diretas às tabelas. A migração geral de RLS permanece intocada, conforme instrução do projeto. Antes de produção, é necessário tratar esse achado em uma proposta de segurança separada e autorizada.

Também permanecem pendentes: testar a chamada sob JWT real; reconciliar os limites de data com timestamps salvos pelo aplicativo; exercitar status, cancelamentos, retificações e durações em dados controlados de homologação; e aprovar o vocabulário de localidade. Não usar o projeto ativo para testes de escrita.

## Validação local realizada

- Comparação com metadados, opções explícitas do frontend e definição atual do helper implantado no projeto ativo em modo somente leitura, sem consulta de linhas operacionais individuais.
- `pglast` local: parsing das seis instruções SQL da migration e da definição PL/pgSQL concluído sem erro.
- Fase 5: testes offline de esquema/fronteira RPC, `npx tsc --noEmit`, `npm run build` e `git diff --check` concluídos; não houve chamada de rede à RPC real.
- Ainda não executados: `CREATE FUNCTION` no PostgreSQL, testes de autorização com contas de homologação, reconciliação com dados controlados e aplicação da migration.
