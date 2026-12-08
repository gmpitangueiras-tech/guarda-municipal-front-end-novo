# Fase 0 — entendimento e segurança da Nova abordagem

## Estado da execução

A Fase 0 foi concluída na branch local `feat/redesenho-nova-abordagem`.

Repositório: `gmpitangueiras-tech/guarda-municipal-front-end-novo`.

Branch de origem: `main`.

Commit de origem: `4c6ee80 test: adiciona verificacoes da governanca`.

O plano de ação está em `docs/plano-acao-redesenho-nova-abordagem.md`.

O único arquivo não rastreado criado antes da branch foi o plano de ação. Não houve alteração em código funcional nem no banco durante esta fase.

## Validação técnica da base

Os comandos abaixo foram executados com sucesso:

```bash
npm test
npx tsc --noEmit
npm run build
git diff --check
```

Resultado: 83 testes aprovados, TypeScript sem erros, build de produção concluído e nenhum erro de whitespace detectado.

O build emite avisos já existentes sobre módulos que são importados de forma estática e dinâmica e sobre chunks grandes. Esses avisos não bloquearam a execução e devem ser tratados separadamente do redesenho da abordagem.

A instalação de dependências registrou uma vulnerabilidade alta no `npm audit`. Isso é uma dívida técnica pré-existente. Não foi executado `npm audit fix`, pois uma atualização automática poderia alterar o comportamento do aplicativo sem validação.

## Estado atual do front-end

A entrada atual está em `client/src/pages/ApproachNew.tsx`. Ela exige que o usuário escolha Pessoa ou Veículo antes de preencher o formulário. A URL também recebe `?tipo=pessoas` ou `?tipo=veiculos`.

A tela atual pede vários campos de uma vez: equipe, data/hora, local, tipo, atendimento, fase, identificação, motivo, providência, prazo e anexos. Os labels são convencionais, como “Nome completo”, “Local da abordagem” e “Motivo”. Ainda não existe a jornada de perguntas contextuais prevista no plano.

A criação atual é feita por `createApproach` em `client/src/lib/abordagens.ts`. A função escolhe diretamente `abordagens_pessoas` ou `abordagens_veiculos`, faz `insert`, recebe o UUID e só então envia anexos. O registro não é criado no início da jornada e não existe autosave campo a campo para essa nova entrada.

A criação atual valida apoio, responsável, local e motivo no cliente e depende também das políticas do Supabase. O servidor continua sendo a autoridade das policies, mas a operação de início ainda não possui o contrato idempotente dedicado previsto no plano.

A listagem atual está em `client/src/pages/Approaches.tsx`. Ela já oferece busca manual, filtros, detalhe protegido, finalização, retificação, anexos privados e conversão em ocorrência. Essas capacidades devem ser preservadas e reaproveitadas.

A consulta geral está em `client/src/pages/Consulta.tsx` e `client/src/lib/consulta.ts`. Ela mistura ocorrências e abordagens em uma consulta manual por filtros. Ela não substitui a nova busca contextual de início da abordagem.

## Estado atual do back-end

O Supabase ativo é o projeto `wswezvcxfljzcttpqkch`, com status `ACTIVE_HEALTHY`.

As tabelas principais do fluxo são:

- `public.abordagens_pessoas`;
- `public.abordagens_veiculos`;
- `public.ocorrencias`;
- `public.usuarios`;
- `public.abordagem_anexos`;
- `public.logs_auditoria`.

As tabelas de abordagem já possuem campos para identificação, local, motivo, providência, status, prazo, reincidência, retificação, responsável, apoio e vínculo com ocorrência.

As migrations relevantes já aplicadas incluem:

- suporte e campos operacionais de abordagens;
- anexos privados de abordagens;
- conversão abordagem → ocorrência;
- mapeamento server-side da conversão;
- vínculo bidirecional abordagem/ocorrência;
- auditoria e notificações da conversão;
- idempotência de anexos;
- idempotência de criação de ocorrência.

As RPCs de conversão existentes são:

- `gm_approach_conversion_draft`;
- `gm_convert_approach_to_occurrence`.

Elas não resolvem a busca inicial por nome, CPF, RG ou placa e não devem ser alteradas para assumir essa responsabilidade.

## Gaps confirmados para a Fase 1

1. Não existe uma busca contextual única que receba nome, CPF, RG ou placa e retorne sugestões tipadas de pessoa ou veículo.
2. Não existe confirmação visual de identidade antes de mostrar ou usar o histórico.
3. Não existe resumo explícito que diferencie quantidade de abordagens e boletins de ocorrência.
4. Não existe uma capivara consolidada, paginada e protegida para a entrada da nova abordagem.
5. A criação atual ocorre somente no envio final do formulário.
6. A criação atual usa insert direto e não possui uma intenção idempotente própria para início de rascunho.
7. O formulário atual não possui autosave da nova jornada.
8. A rota atual força o contexto por query string antes de o usuário pesquisar.
9. Os textos atuais são de formulário operacional e ainda não são gerados por um módulo contextual para pessoa/veículo.
10. O fluxo offline existente deve ser integrado com o novo rascunho sem duplicar o vault nem armazenar dados sensíveis em claro.

## Alertas existentes no Supabase

A inspeção do projeto ativo encontrou alertas prévios. Eles não foram alterados nesta fase.

O alerta mais grave é uma view `public.ocorrencias_estado` definida com `SECURITY DEFINER`. Antes de criar novas consultas de histórico, o agente deve confirmar que nenhuma RPC nova depende dessa view sem revisar seu escopo.

Também foram encontrados alertas sobre funções `SECURITY DEFINER` executáveis por `anon` ou `authenticated`, funções com `search_path` mutável, índices duplicados, extensão `citext` no schema `public`, policies permissivas duplicadas e chaves estrangeiras sem índice.

Esses alertas devem ser tratados como dívida de segurança/performance existente. A nova implementação não deve aumentar o escopo concedido às funções existentes. Toda RPC nova precisa definir explicitamente sua postura de segurança, grants e `search_path`.

Referências de remediação do Supabase:

- [Security Definer View](https://supabase.com/docs/guides/database/database-linter?lint=0010_security_definer_view)
- [Security Definer function executable by anon](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [Security Definer function executable by authenticated](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [Function search path mutable](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable)

## Decisões técnicas para a próxima fase

A Fase 1 deve começar pelo back-end e pelos testes de contrato, antes de substituir a tela atual.

A primeira RPC deve devolver apenas sugestões mínimas para confirmação: nome, CPF conforme política, RG ou nascimento quando autorizado para pessoa; placa, marca/modelo, cor e condutor quando autorizado para veículo; além de contagens resumidas.

A capivara deve ser uma RPC separada, paginada e protegida. A lista não deve devolver relato completo, anexos, assinaturas ou dados de envolvidos.

O agente não deve criar uma tabela mestre de pessoas ou veículos sem confirmar que o modelo de dados atual não permite a busca. A primeira alternativa deve ser compor a busca sobre as abordagens e ocorrências existentes, mantendo a rastreabilidade e evitando duplicação.

A criação do rascunho deve ganhar uma operação idempotente. Se a criação direta atual for mantida temporariamente por compatibilidade, ela deve ficar atrás de um adaptador único e de uma chave de intenção para impedir duplicidade quando a resposta da rede se perder.

Nenhuma migration deve ser destrutiva. Nenhum dado operacional real deve ser criado no projeto ativo para validar a nova jornada.

## Próximo passo autorizado

A Fase 1 pode iniciar com:

1. inspeção detalhada das policies e funções auxiliares das duas tabelas de abordagem;
2. desenho do contrato JSON da busca contextual;
3. criação de fixtures e testes unitários para normalização, contexto e mensagens;
4. proposta da RPC de busca e da RPC de histórico;
5. revisão do contrato de criação idempotente de rascunho;
6. implementação em migration aditiva somente após os contratos estarem definidos e testados localmente.
