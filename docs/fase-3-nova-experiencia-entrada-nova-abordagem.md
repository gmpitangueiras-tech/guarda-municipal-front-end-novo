# Fase 3 — nova experiência de entrada

A rota `/abordagens/nova` agora abre uma entrada guiada. O guarda informa nome, CPF, RG ou placa sem escolher antes entre pessoa e veículo. A busca começa a partir de três caracteres e usa o debounce, cancelamento e descarte de respostas antigas implementados na Fase 2.

## Fluxo entregue

A tela apresenta a pergunta “Quem ou o que você está abordando?” e mostra sugestões separadas por contexto. Cards de pessoa exibem nome, CPF, RG, nascimento quando disponível e os totais encontrados. Cards de veículo exibem placa, marca/modelo, cor, condutor quando disponível e os totais encontrados.

Depois da seleção, o sistema pede confirmação da identidade. Só após a confirmação ele consulta o resumo autorizado. O resumo distingue pessoa e veículo e informa quantidades de abordagens e boletins de ocorrência. A prévia separa os itens por categoria e oferece a ação “Puxar a capivara completa”, além de links para os detalhes já protegidos da Central de Abordagens.

Quando não há registros, a mensagem usa a frase específica do contexto. O botão de continuidade cria o rascunho por `gm_start_approach_draft`, usando uma chave de idempotência. A tela mostra o UUID retornado e informa que o próximo passo da jornada ainda será conectado na Fase 4. O formulário legado não é acionado depois da criação, evitando um segundo insert.

## Estados visuais

A implementação usa os estados de busca, confirmação, histórico e rascunho iniciado. A busca também exibe o limiar de três caracteres, carregamento, ausência de sugestões e erro. O histórico exibe os totais, a lista paginada recebida pelo adaptador e os estados sem histórico ou com histórico. O erro de consulta permanece explícito e não transforma falha técnica em ausência de dados.

Os controles usam labels reais, foco visível, `role="status"`, `role="alert"`, `aria-live` e navegação por teclado. O CSS da jornada é isolado por prefixo `journey-`, é responsivo e mantém a paleta institucional azul da área autenticada.

## Decisões e limites

A integração da jornada de perguntas campo a campo, autosave durante o preenchimento e retomada do UUID ainda não foi feita. Ela permanece para a Fase 4. Até essa integração, o estado de rascunho iniciado é deliberadamente informativo e não navega para `ApproachNew`, pois o formulário legado ainda cria um registro próprio.

A ação de capivara abre a prévia autorizada carregada na etapa. A paginação adicional e a apresentação de detalhes completos dependem da próxima integração de retomada e da interface de detalhe existente.

`ApproachNew.tsx` continua no repositório como fallback técnico e não é removido nesta fase. A rota principal, porém, renderiza `ApproachJourney`.

## Arquivos principais

- `client/src/pages/ApproachJourney.tsx`: máquina de estados e composição da entrada.
- `client/src/lib/approachJourneyApi.ts`: busca, histórico e criação idempotente do rascunho.
- `client/src/lib/approachJourneyCopy.ts`: frases contextuais para pessoa e veículo.
- `client/src/lib/approachJourneySearch.ts`: debounce, cancelamento e descarte de respostas antigas.
- `client/src/index.css`: estilos responsivos da jornada.
- `client/src/App.tsx`: ligação da rota `/abordagens/nova` à nova entrada.
- `client/src/pages/Approaches.tsx`: botão de nova abordagem sem escolha prévia de tipo.

## Validações

A validação executada no repositório foi concluída com os seguintes resultados:

- `npm test`: 95 testes aprovados.
- `npx tsc --noEmit`: aprovado.
- `npm run build`: aprovado.
- `git diff --check`: aprovado.

O build emitiu apenas os avisos já conhecidos de chunks grandes e de imports dinâmicos e estáticos do cliente Supabase, sem erro de compilação. Nenhum teste criou dados operacionais no Supabase ativo.

## Próxima fase

A Fase 4 deve adaptar a jornada de perguntas para aceitar o UUID retornado pela criação idempotente. O formulário precisa salvar respostas na whitelist por autosave coalescido, apresentar perguntas específicas por contexto e retomar um rascunho existente sem inserir uma nova abordagem.
