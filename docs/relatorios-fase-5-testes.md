# Fase 5 — validação local de métricas, autorização e experiência

## Escopo executado

A instância de homologação cadastrada está inativa. Por isso, a fase foi conduzida sem chamadas ao Supabase e sem gravações. A migration continua apenas no repositório; a migração geral de RLS e o BO Mobile permaneceram intocados.

Foi feita uma revisão estática da migration, do contrato de métricas, da fronteira RPC e da proteção de rota por dois revisores independentes. Essa leitura ajuda a localizar riscos, mas não comprova grants efetivos, identidade dos helpers implantados, comportamento sob JWT, contagens reais ou experiência visual em sessão autenticada.

## Testes locais executados

`npm run test:reports` passou com **12/12 testes**. A suíte cobre:

- resposta vazia e amostra inexistente sem substituir `null` por zero;
- período padrão em `America/Sao_Paulo`, datas inválidas, futuras, invertidas, limite de 366 dias e tipo fora da allowlist;
- versão/campos ausentes, payload inválido, somas inconsistentes e invariantes de média/mediana;
- resposta sintética não vazia, coerente entre dimensões e denominadores;
- chamada exclusivamente a `gm_relatorios_agregados`, com exatamente `p_data_inicio`, `p_data_fim` e `p_tipo_ocorrencia`;
- filtro inválido sem chamada à RPC;
- erros de autorização (`42501`), RPC não publicada (`PGRST202`), falha genérica e resposta inválida tratados como erros, nunca como totais zerados.

Também passaram `npx tsc --noEmit`, `npm run build` e `git diff --check`. A build mantém o aviso já conhecido de chunk acima de 500 kB. `pglast` analisou as seis instruções SQL externas e a definição PL/pgSQL local sem erro; nenhum SQL foi executado. Parsing não equivale a compilar/executar a função no servidor PostgreSQL.

## Correções decorrentes da revisão

- O filtro de tipo normalizava a entrada com `btrim`, mas não removia espaços dos valores armazenados. Agora todos os predicados da coorte, duração, eventos e comparação com o período anterior usam a mesma normalização `lower(btrim(...))`, evitando diferenças entre métricas para tipo armazenado com espaços.
- Os eixos `situacao`, `documento` e `sincronia` do helper eram agregados sem allowlist na RPC, apesar de o contrato do frontend só aceitar códigos conhecidos. A migration agora os mapeia a listas fechadas e transforma valores inesperados em `nao_classificado`.
- O adaptador `carregarRelatoriosViaRpc` foi isolado para testar o nome da função, os três argumentos e o mapeamento de erros sem instanciar/callar o backend real.

Essas alterações são locais. Não se conclui que a migration corrigida esteja aplicada ou implantada.

## Pendências que exigem homologação

1. **Autorização efetiva:** executar com sessões/JWT de Guarda, Supervisor, Administrador, perfil ativo não autorizado e perfil inativo/sem sessão. Confirmar `gm_is_manager()` e demais helpers no banco, os papéis que recebem escopo amplo, os grants efetivos e que não é possível ampliar escopo por hash, filtros ou chamada direta à RPC.
2. **Rota sem sessão:** a leitura estática de `App.tsx` mostra retorno ao login sem sessão e renderização autenticada condicionada a perfil; não foi feito teste interativo de navegador sem sessão nem teste de transição de perfis.
3. **Reconciliação de métricas:** comparar agregados com um conjunto controlado de homologação, incluindo limites civis/fuso, virada de mês/ano, cardinalidade de `gm_ocorrencia_estado`, estados, exclusão lógica, autoria, eventos de cancelamento/retificação, timestamps, durações incompletas/invertidas e abordagens inativas. A CTE usa `CROSS JOIN LATERAL` e conta linhas; confirmar que o helper devolve exatamente uma linha por ocorrência ou ajustar para contar IDs distintos.
4. **UX/acessibilidade real:** validar em celular e desktop autenticados o carregamento, vazio, erro recuperável, atualização, troca rápida de filtros, logout, navegação por teclado, leitores de tela, contraste e ausência de overflow. A análise do JSX/CSS não substitui teste visual.
5. **Privacidade de pequenas células:** a RPC agrupa tipos abaixo de cinco, mas outras dimensões ainda podem expor contagens pequenas. A política de limiar/supressão precisa de decisão do responsável antes de habilitar em produção.
6. **RLS preexistente:** a revisão estática da documentação registra permissões de leitura amplas nas tabelas-base. A RPC não elimina acesso direto às tabelas. Essa lacuna deve ser resolvida por proposta de segurança separada, autorizada e planejada; a migração geral de RLS continua fora desta fase.
7. **Implantação:** aplicar a migration somente em homologação após autorização própria, validar criação/grants com PostgreSQL e repetir a bateria integrada antes de avaliar produção. Não usar o banco operacional para criar dados de teste.

## Resultado da fase

**Validação offline concluída; homologação integrada e validação visual permanecem pendentes.** A implementação está preparada para homologação, não declarada pronta para produção. Não houve aplicação da migration, commit, push ou publicação.
