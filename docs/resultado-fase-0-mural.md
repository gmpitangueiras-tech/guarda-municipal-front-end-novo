# Resultado da Fase 0 — confirmação do estado e contrato de dados do Mural

**Data:** 6 de dezembro de 2026. **Escopo:** inspeção somente leitura de repositórios e do Supabase ativo usado pelo Novo App GM. Nenhum dado, schema, policy, Storage ou código de aplicação foi alterado nesta fase.

## Estado dos repositórios

- Novo App GM: branch `main`, commit `a0da135410ace29b7824762b6b1e55e568b3b71b`. A única entrada não rastreada observada é o plano desta migração, `docs/plano-migracao-mural.md`; não há alteração de código.
- BO Mobile: branch `main`, commit `5711997fb96a106d99541536a9ed137a57f9a039`; árvore de trabalho limpa. O legado foi apenas lido.
- Supabase selecionado pelo nome/referência já usados no projeto: `wswezvcxfljzcttpqkch`, status `ACTIVE_HEALTHY`.

## Schema ativo confirmado

As quatro tabelas do Mural existem no schema `public`. RLS está habilitada e forçada em todas elas. Os grants observados para as tabelas do Mural são para `authenticated` e `service_role`; não apareceu grant para `anon`.

`mural_avisos` contém `id uuid` com `gen_random_uuid()`, `titulo varchar NOT NULL`, `conteudo text NOT NULL`, `tipo varchar NOT NULL`, `imagem_url text`, `prioridade boolean DEFAULT false`, `criado_por uuid NOT NULL`, `criado_em timestamp without time zone DEFAULT now()` e `anexos jsonb DEFAULT []`. Não existem no schema ativo as colunas `localizacao`, `tag` ou `atualizado_em` que o módulo legado tenta gravar. O FK de `criado_por` aponta para `usuarios(id)`.

`mural_comentarios` contém `id`, `aviso_id`, `usuario_id`, `comentario`, `criado_em` e `atualizado_em`; os horários são `timestamp without time zone`. O FK de `aviso_id` apaga comentários em cascata quando o aviso é excluído.

`mural_leituras` contém `id`, `usuario_id`, `ultimo_aviso_lido_id` e `lido_em`; `lido_em` é `timestamp with time zone`. `usuario_id` tem constraint `UNIQUE`, adequada a uma linha por usuário. A referência ao último aviso é apagada em cascata.

A tabela de reações se chama literalmente `mural_reações` (com acento) e contém `id`, `aviso_id`, `usuario_id`, `tipo` e `criado_em`. A constraint de tipo aceita `like`, `olhos`, `alerta`, `ok` e `duvida`. Não existe constraint/índice único observado para `(aviso_id, usuario_id)`, então a regra de uma reação por usuário/aviso não é garantida contra gravações concorrentes apenas pelo banco.

## Divergências que bloqueiam a implementação sem decisão de contrato

1. A constraint ativa `mural_avisos_tipo_check` aceita `noticia`, `procurado`, `desaparecido` e `ordem_servico`. O formulário do módulo legado apresenta `noticia`, `alerta`, `ordem_servico` e `informativo`. Assim, `alerta` e `informativo` seriam rejeitados pelo banco, enquanto `procurado` e `desaparecido` não estão no seletor legado examinado. Não codificar um formulário assumindo que as opções do legado são compatíveis com o banco. Definir a enumeração efetiva antes de avançar; qualquer alteração deve ser uma migration restrita ao Mural e precisa de aprovação própria.
2. `localizacao`, `tag` e `atualizado_em` não existem em `mural_avisos`, embora o módulo legado os inclua no INSERT/UPDATE. Não incluir esses campos em mutations sem decidir se devem ser omitidos ou adicionados por migration específica.
3. A ausência de constraint única nas reações torna não atômica a estratégia legada de apagar reação anterior e inserir outra. Uma futura implementação precisa decidir entre aceitar a regra apenas na UI ou criar uma operação/constraint transacional estritamente para o Mural. Não foi feita mudança nesta fase.
4. O schema usa horário sem fuso em avisos/comentários/reações e com fuso em leituras. Preservar esses tipos existentes e testar apresentação em `America/Sao_Paulo`; não reinterpretar nem converter dados nesta etapa.

A consulta agregada de `mural_avisos` retornou **zero avisos**; também retornou zero linhas com `imagem_url` preenchido e zero avisos com `anexos` diferentes de `[]`. Essa consulta não leu títulos, conteúdo, usuários ou caminhos de arquivos. O banco está sem registros de aviso para validar visualmente formatos de dados preexistentes.

## Permissões e policies observadas

A tabela `mural_avisos` permite leitura a perfis ativos e reserva INSERT/UPDATE/DELETE a `gm_is_manager()`. No hardening ativo, `gm_is_manager()` corresponde a Supervisor ou Administrador. INSERT também exige que `criado_por` seja o perfil atual.

`mural_comentarios` permite leitura a perfis ativos; INSERT exige que `usuario_id` seja o perfil atual; UPDATE/DELETE são permitidos ao autor ou a manager. `mural_reações` permite leitura a perfis ativos; INSERT/DELETE exigem o perfil atual. `mural_leituras` é restrita ao próprio perfil em leitura, inserção, atualização e exclusão.

O contrato de policies é consistente com a regra de negócio pretendida para leitura, publicação e interações. O cliente deve usar a sessão normal do Supabase; permissões de UI servem apenas como apresentação, e as policies continuam sendo a autoridade. A migração geral de RLS permanece fora desta etapa.

## Storage e notificações

O bucket `anexos` existe, é privado (`public = false`) e tem limite de `1.048.576` bytes por arquivo. `allowed_mime_types` está `NULL` no bucket. A policy `anexos_active_read` permite leitura autenticada de objetos do bucket por perfil ativo.

As policies ativas de INSERT no Storage são restritas a caminhos e verificações de payload de ocorrências/abordagens. Não foi encontrada policy de INSERT específica para Mural. O módulo legado envia arquivos em caminho semelhante a `<perfil>/mural/<arquivo>`, que não satisfaz os contratos atuais de upload por ocorrência/abordagem. Portanto, **upload de fotos do Mural não deve ser implementado usando o fluxo legado sem uma policy de Storage estritamente limitada ao Mural**. Não ampliar a policy global nem tentar contornar o bloqueio; uma mudança dessa natureza é uma migration separada, fora da execução somente leitura desta Fase 0.

A função `public.gm_emit_notification(p_event text, p_record_id uuid, p_entity text DEFAULT NULL)` existe, retorna `integer`, é `SECURITY DEFINER`, tem `search_path` vazio e pode ser executada por `authenticated`. Para `p_event = 'new_mural'`, confere perfil ativo, manager e autoria do aviso, notifica demais perfis ativos e deduplica por aviso/usuário. O `link` gravado é `#mural`; o Novo App precisará reconhecer esse formato e encaminhar para sua rota nativa `#/mural`. A função não foi executada; apenas inspecionada.

## Decisão de passagem

A Fase 0 está concluída como inspeção. **A implementação não deve avançar diretamente para upload e publicação até o responsável escolher o contrato de categorias e decidir sobre `localizacao`/`tag`/`atualizado_em`.** A leitura dos registros mostrou a tabela de avisos vazia, mas isso não elimina a incompatibilidade do CHECK existente.

Antes da etapa funcional, preparar uma proposta objetiva com: (a) conjunto final de categorias e necessidade de migration da constraint; (b) destino dos campos ausentes; (c) política de upload exclusivamente para objetos do Mural; (d) garantia desejada para uma reação por usuário/aviso. Fazer essas mudanças apenas como etapa explicitamente aprovada; não refatorar a RLS geral, não aplicar migrations nesta Fase 0, não testar por gravação no projeto operacional e não publicar ainda.

## Fontes examinadas

- [Módulo do Mural no BO Mobile](https://github.com/gmpitangueiras-tech/bomobile/blob/main/js/modules/mural.js) — contrato que o frontend legado tenta usar.
- [Migration v74 de hardening RLS/Storage](https://github.com/gmpitangueiras-tech/bomobile/blob/main/supabase/migrations/20261025162300_v74_rls_storage_hardening.sql) — policies históricas do Mural; o estado ativo foi consultado separadamente.
- [Roteador do Novo App](https://github.com/gmpitangueiras-tech/guarda-municipal-front-end-novo/blob/main/client/src/App.tsx) e [navegação “Mais”](https://github.com/gmpitangueiras-tech/guarda-municipal-front-end-novo/blob/main/client/src/components/DashboardBottomNav.tsx).
