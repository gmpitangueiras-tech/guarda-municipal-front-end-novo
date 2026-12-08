# Plano de ação executável — redesenho da Nova abordagem

## 1. Objetivo

Redesenhar a entrada de **Nova abordagem** para que o guarda comece diretamente pela identificação da pessoa ou do veículo. O sistema deve consultar automaticamente o histórico a partir dos três primeiros caracteres digitados, confirmar visualmente a identidade encontrada, apresentar exatamente quais informações existem e conduzir o preenchimento por perguntas contextuais.

O fluxo deve parecer uma conversa operacional curta, e não um formulário genérico com várias telas. A interface deve usar frases específicas para pessoa e veículo, preservar o histórico existente, salvar rascunhos automaticamente e manter as regras de autorização e privacidade já aplicadas no projeto.

O escopo inclui front-end, contratos server-side, consultas Supabase, rascunho, histórico consolidado, finalização, comprovante em PDF e testes. Não inclui integração com bases externas de segurança pública, decisão jurídica automática, classificação de risco da pessoa ou alteração do aplicativo BO Mobile legado.

## 2. Contexto técnico existente

Repositório: `gmpitangueiras-tech/guarda-municipal-front-end-novo`.

Stack atual: React, TypeScript, Vite, `@supabase/supabase-js`, jsPDF e Supabase com RLS.

Projeto Supabase ativo: `wswezvcxfljzcttpqkch`.

Entidades já existentes e que devem ser reaproveitadas:

- `public.abordagens_pessoas`;
- `public.abordagens_veiculos`;
- `public.ocorrencias`;
- `public.envolvidos`;
- `public.usuarios`;
- `public.abordagem_anexos` e o bucket privado de anexos;
- `public.logs_auditoria`;
- RPCs de consulta, conversão e detalhe já existentes;
- mecanismos de rascunho offline já presentes no front-end.

Arquivos atuais relevantes:

- `client/src/pages/Approaches.tsx`;
- `client/src/lib/abordagens.ts`;
- `client/src/lib/consulta.ts`;
- `client/src/lib/dashboard.ts`;
- `client/src/lib/approachConversion.ts`;
- `client/src/components/DashboardBottomNav.tsx`;
- `client/src/index.css`;
- `supabase/migrations/`;
- `docs/approach-to-occurrence-mapping.md`.

Antes de alterar arquivos, o agente executor deve ler a implementação atual desses módulos, verificar as migrations já aplicadas e confirmar os nomes reais das colunas e RPCs no banco ativo. Não deve criar uma segunda tabela paralela para pessoas, veículos, ocorrências ou rascunhos.

## 3. Princípios de produto

1. **A entrada é única.** Ao tocar em “Nova abordagem”, o primeiro campo já é a identificação: nome, CPF, RG ou placa.
2. **A busca é contextual.** O sistema identifica se está tratando de pessoa ou veículo e muda textos, campos e resultados.
3. **Três caracteres iniciam a busca.** A consulta deve usar debounce, cancelar buscas antigas e paginar resultados quando necessário.
4. **A identidade precisa ser confirmada.** Antes de usar um registro existente, mostrar nome, CPF e data de nascimento da pessoa, quando disponíveis. Para veículo, mostrar placa, marca/modelo, cor e condutor, quando disponíveis.
5. **O sistema informa o que encontrou.** Nunca usar “há informações relacionadas” sem especificar se existem abordagens, boletins ou ambos.
6. **O guarda decide.** O sistema organiza o histórico e sugere caminhos, mas não afirma que alguém é suspeito, culpado ou perigoso.
7. **O rascunho nasce cedo.** Ao escolher “iniciar nova abordagem”, criar ou reservar o rascunho imediatamente e salvar cada avanço.
8. **A interface pergunta.** Labels genéricos devem ser substituídos por perguntas curtas: “Qual é o motivo da abordagem?”, “Onde ela está acontecendo?” e assim por diante.
9. **Dados pessoais não aparecem em listas operacionais.** Eles só aparecem em telas autorizadas e depois da confirmação da identidade.
10. **O servidor decide acesso e vínculo.** O navegador não escolhe perfil, escopo, usuário responsável ou permissão.

## 4. Fluxo funcional alvo

### 4.1 Entrada

A ação existente “Nova abordagem” deve abrir a rota protegida de início do fluxo, por exemplo:

`#/abordagens/nova`

A tela deve mostrar:

- título: **Nova abordagem**;
- pergunta principal: **“Quem ou o que você está abordando?”**;
- campo de busca com placeholder: **“Digite nome, CPF, RG ou placa”**;
- estado inicial sem resultados;
- indicação discreta: **“Digite pelo menos 3 caracteres para começar.”**

Não pedir inicialmente “pessoa ou veículo”. O conteúdo digitado e os resultados determinam o contexto.

### 4.2 Busca incremental

A busca começa quando houver pelo menos três caracteres úteis após normalização. Regras:

- aplicar debounce entre 250 ms e 400 ms;
- cancelar ou ignorar respostas de consultas antigas;
- normalizar espaços, acentos, CPF, RG e placa;
- evitar enviar o valor completo em logs de navegador ou telemetria;
- limitar a quantidade de sugestões exibidas;
- informar carregamento sem bloquear o campo;
- permitir limpar e pesquisar novamente;
- tratar offline, sessão expirada, timeout e erro de RLS com mensagens amigáveis.

O adaptador deve aceitar uma consulta única e devolver resultados tipados por contexto:

```ts
type SearchContext = "pessoa" | "veiculo";

type IdentitySuggestion =
  | {
      context: "pessoa";
      id: string;
      nome: string;
      cpf: string | null;
      dataNascimento: string | null;
      rg: string | null;
      totalAbordagens: number;
      totalOcorrencias: number;
    }
  | {
      context: "veiculo";
      id: string;
      placa: string;
      marcaModelo: string | null;
      cor: string | null;
      condutorNome: string | null;
      totalAbordagens: number;
      totalOcorrencias: number;
    };
```

O agente deve confirmar se o banco possui uma identidade persistente para pessoa e veículo. Se não possuir, a primeira versão deve usar a abordagem como origem da sugestão, sem inventar uma entidade mestre. A busca deve respeitar RLS e trazer apenas os campos necessários para confirmação.

### 4.3 Confirmação da identidade

Ao selecionar uma sugestão, abrir uma confirmação antes do histórico ou da criação:

Para pessoa:

> **É esta pessoa que você está abordando?**
>
> Maria da Silva
> CPF: 123.456.789-00
> Nascimento: 14/05/1987

Para veículo:

> **É este veículo que você está abordando?**
>
> Placa: ABC1D23
> Marca/modelo: Fiat Uno
> Cor: Prata
> Condutor: João da Silva

Regras:

- CPF pode ser parcialmente ocultado conforme a política de privacidade já adotada;
- não exibir campos ausentes como “não informado” em excesso;
- permitir **Confirmar** e **Pesquisar novamente**;
- não criar abordagem antes da confirmação;
- registrar auditoria de acesso somente pelo mecanismo server-side existente, sem persistir a busca livre como log de conteúdo.

### 4.4 Resultado sem histórico

Para pessoa:

> **Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para esta pessoa.**

Ação principal:

> **Você deseja iniciar uma nova abordagem desta pessoa?**

Para veículo:

> **Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para este veículo.**

Ação principal:

> **Você deseja iniciar uma nova abordagem deste veículo?**

Usar ações **Iniciar nova abordagem** e **Pesquisar novamente**. Não usar “identificação”, “registro relacionado” ou outras expressões genéricas quando o contexto já for conhecido.

### 4.5 Resultado com histórico

A resposta deve declarar exatamente o que existe.

Pessoa:

> **Encontramos informações anteriores para esta pessoa.**
> Há 2 abordagens e 1 boletim de ocorrência relacionado.

Veículo:

> **Encontramos informações anteriores para este veículo.**
> Há 3 abordagens e nenhum boletim de ocorrência relacionado.

Se houver apenas um tipo:

> **Encontramos 2 abordagens anteriores para esta pessoa.**

ou:

> **Encontramos 1 boletim de ocorrência anterior para este veículo.**

A tela deve separar os resultados em seções:

- **Abordagens anteriores**;
- **Boletins de ocorrência**;
- **Informações de regularização**, somente se houver conteúdo autorizado e relevante.

Cada item deve apresentar uma prévia curta:

- data e hora;
- local;
- motivo ou natureza;
- situação atual;
- indicação de abordagem ou boletim;
- ação **Ver detalhes**.

Ações do estado com histórico:

- **Ver histórico**;
- **Continuar com nova abordagem**;
- **Pesquisar novamente**.

### 4.6 Puxar a capivara

A ação “Ver histórico” deve ser apresentada ao usuário como:

> **Puxar a capivara completa**

O nome pode aparecer como uma ação amigável, mas a tela precisa manter uma descrição clara, por exemplo: **“Consultar o histórico autorizado desta pessoa”**.

A capivara deve ser uma visão cronológica consolidada. Ela deve:

- identificar claramente se o alvo é pessoa ou veículo;
- separar abordagens de boletins;
- mostrar data, local, natureza/motivo e situação;
- permitir abrir detalhes autorizados;
- destacar registros ativos, finalizados, cancelados ou retificados;
- mostrar quando um boletim nasceu de uma abordagem, usando o vínculo existente;
- evitar duplicar o mesmo fato nas duas seções sem explicar a relação;
- não mostrar anexos privados diretamente na lista;
- não vazar CPF, RG, nomes de envolvidos ou relato completo fora do detalhe autorizado.

A consulta deve ter paginação server-side e limites definidos. Nunca carregar todo o histórico indefinidamente no navegador.

### 4.7 Criação do rascunho

Quando o guarda escolher iniciar a abordagem:

1. confirmar o contexto: pessoa ou veículo;
2. criar o rascunho usando a tabela existente correspondente;
3. preencher automaticamente a identificação confirmada;
4. registrar data/hora inicial;
5. preencher localização por GPS quando autorizado e disponível;
6. manter o guarda responsável conforme a sessão autenticada;
7. preservar a exigência de GM de apoio ativo quando a regra atual exigir;
8. retornar o UUID e o estado do rascunho;
9. navegar para a jornada de perguntas.

A operação deve ser idempotente. Se a resposta da rede se perder depois de o servidor criar o rascunho, a tentativa seguinte não pode criar duplicata. Reaproveitar a estratégia de idempotência existente ou criar uma RPC específica com chave de intenção, sem inserir diretamente do navegador caso o contrato atual exija RPC.

### 4.8 Jornada guiada por perguntas

O formulário atual deve ser reorganizado em blocos pequenos, com uma pergunta principal por vez ou duas perguntas diretamente relacionadas.

Para pessoa:

1. **Qual é o motivo da abordagem?**
2. **Onde esta abordagem está acontecendo?**
3. **Como foi o atendimento?**
4. **Qual providência foi tomada?**
5. **Há alguma observação importante?**
6. **Quem é o GM de apoio?**
7. **Você quer anexar alguma foto, áudio, vídeo ou documento?**
8. **Está tudo certo para finalizar esta abordagem?**

Para veículo:

1. **Qual é a placa do veículo?**
2. **Qual é a marca, o modelo e a cor?**
3. **Quem está conduzindo o veículo?**
4. **Qual é o motivo da abordagem?**
5. **Onde esta abordagem está acontecendo?**
6. **Como foi o atendimento?**
7. **Qual providência foi tomada?**
8. **Há alguma observação importante?**
9. **Quem é o GM de apoio?**
10. **Você quer anexar alguma foto, áudio, vídeo ou documento?**
11. **Está tudo certo para finalizar esta abordagem?**

O sistema deve:

- mostrar o progresso sem transformar a jornada em um wizard rígido;
- salvar após cada resposta válida;
- permitir voltar e editar;
- destacar o que já foi respondido;
- abrir campos adicionais somente quando a resposta exigir;
- manter uma área de resumo sempre acessível;
- informar “Salvo agora” ou “Salvo no dispositivo” com honestidade;
- não declarar sincronização concluída sem confirmação do Supabase.

### 4.9 Finalização e próximo passo

Antes de finalizar, apresentar um resumo por contexto.

Pessoa:

> **Vamos finalizar a abordagem desta pessoa?**

Veículo:

> **Vamos finalizar a abordagem deste veículo?**

Ações:

- **Finalizar abordagem**;
- **Voltar e revisar**;
- **Salvar e sair**.

Após a finalização, exibir:

- identificação resumida;
- data e hora;
- local;
- motivo;
- situação;
- número/UUID operacional conforme o contrato existente;
- quantidade de anexos;
- status de sincronização.

Ações posteriores:

- **Gerar PDF**;
- **Compartilhar comprovante**, usando o mecanismo existente do navegador;
- **Transformar em boletim de ocorrência**, apenas quando a RPC de conversão indicar que o caso está disponível;
- **Voltar ao início**.

O texto deve deixar claro que gerar PDF não altera o registro e que compartilhar o arquivo depende da capacidade do dispositivo.

## 5. Contratos de back-end

### 5.1 RPC de busca contextual

Criar ou adaptar uma função server-side, preferencialmente com nome explícito, por exemplo:

`gm_approach_identity_search(p_query text, p_limit integer default 8)`

A função deve:

- aceitar texto normalizado;
- exigir no mínimo três caracteres úteis;
- identificar busca por nome, CPF, RG ou placa sem confiar apenas na interface;
- consultar `abordagens_pessoas`, `abordagens_veiculos` e vínculos autorizados com `ocorrencias`;
- retornar apenas sugestões necessárias para confirmação;
- excluir registros inativos ou respeitar a regra definida para histórico;
- aplicar RLS ou `SECURITY INVOKER` conforme o padrão já usado no projeto;
- validar perfil ativo e escopo do usuário;
- limitar resultados e evitar consultas sem índice;
- não retornar relato, anexos, assinaturas, nomes completos de envolvidos ou campos de auditoria;
- não aceitar perfil, usuário ou papel enviados pelo navegador como autoridade.

Se uma consulta de nome puder coincidir com muitos registros, retornar apenas candidatos e exigir confirmação visual antes de qualquer detalhe.

### 5.2 RPC de resumo do histórico

Criar ou adaptar:

`gm_approach_history_summary(p_tipo text, p_identidade_id uuid, p_cursor jsonb default null, p_limit integer default 20)`

A resposta deve conter:

```ts
type ApproachHistorySummary = {
  context: "pessoa" | "veiculo";
  identity: IdentitySuggestion;
  totals: {
    abordagens: number;
    ocorrencias: number;
  };
  items: Array<{
    kind: "abordagem_pessoa" | "abordagem_veiculo" | "ocorrencia";
    id: string;
    criadoEm: string | null;
    dataInicio: string | null;
    local: string | null;
    titulo: string;
    subtitulo: string | null;
    situacao: string | null;
    origemAbordagemId: string | null;
  }>;
  nextCursor: string | null;
};
```

A lista deve ser minimizada. O detalhe completo continua usando as RPCs protegidas já existentes.

### 5.3 RPC de criação/rascunho

Avaliar a função atual de criação de abordagem. Se ela já suportar todos os campos e idempotência, adaptá-la. Caso contrário, criar uma RPC aditiva, por exemplo:

`gm_start_approach_draft(p_tipo text, p_identidade jsonb, p_idempotency_key text)`

Regras:

- `p_tipo` só aceita pessoa ou veículo;
- a identificação enviada deve ser validada no servidor;
- o responsável vem da sessão, não do payload;
- a abordagem é criada no estado de rascunho/ativa previsto pelo modelo atual;
- a operação é transacional;
- a mesma chave de idempotência retorna o mesmo rascunho;
- a criação gera auditoria sem armazenar a consulta livre completa;
- o retorno contém somente UUID, tipo, status e campos mínimos para a interface.

### 5.4 Salvamento parcial

Reaproveitar mutations existentes de `abordagens.ts`. Se a versão atual não distinguir rascunho de abordagem finalizada, criar um estado explícito sem quebrar valores já existentes.

Toda atualização deve:

- validar o autor e o estado atual no servidor;
- permitir somente campos da jornada atual;
- registrar `atualizado_em`;
- preservar versões e retificações;
- impedir que um rascunho finalizado seja sobrescrito como ativo;
- retornar um estado sanitizado para a UI.

### 5.5 Histórico completo

A capivara deve chamar uma RPC protegida. Nunca montar o histórico com várias consultas diretas no navegador se isso permitir que a UI contorne autorização ou revele campos extras.

A RPC deve:

- autorizar perfil ativo;
- aplicar o escopo atual de Guarda, Supervisor e Administrador;
- devolver itens resumidos e detalhes somente quando autorizados;
- respeitar registros cancelados, inativos e retificados;
- informar o vínculo abordagem → ocorrência;
- não devolver conteúdo de tabelas privadas de assinatura;
- não criar URL pública de Storage.

### 5.6 Conversão em ocorrência

Reutilizar `gm_approach_conversion_draft` e `gm_convert_approach_to_occurrence`.

A interface deve mostrar a ação somente quando a prévia server-side indicar disponibilidade. Se houver bloqueio, explicar em linguagem específica, por exemplo:

> **Esta abordagem ainda está em atendimento. Finalize a abordagem antes de criar um boletim.**

Não criar ocorrência diretamente no navegador, não copiar anexos e não alterar o BO Mobile.

## 6. Modelo de mensagens

Criar um módulo de textos contextualizados, por exemplo:

`client/src/lib/approachJourneyCopy.ts`

Não espalhar frases condicionais por dezenas de componentes. O módulo deve receber `context: "pessoa" | "veiculo"` e os totais encontrados.

Exemplos obrigatórios:

```ts
noHistory("pessoa")
// Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para esta pessoa.

noHistory("veiculo")
// Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para este veículo.

continuePrompt("pessoa")
// Você deseja iniciar uma nova abordagem desta pessoa?

continuePrompt("veiculo")
// Você deseja iniciar uma nova abordagem deste veículo?
```

Para os totais, gerar frases gramaticalmente corretas:

- “Encontramos 1 abordagem anterior para esta pessoa.”
- “Encontramos 2 abordagens e 1 boletim de ocorrência anterior para esta pessoa.”
- “Encontramos 1 boletim de ocorrência anterior para este veículo.”
- “Não encontramos nenhuma abordagem anterior para este veículo, mas encontramos 2 boletins de ocorrência.”

Não usar frases genéricas como:

- “há informações relacionadas”;
- “encontramos registros anteriores” sem dizer o tipo;
- “essa identificação” quando o contexto já for pessoa ou veículo;
- “sujeito”, “alvo”, “restrição” ou linguagem que sugira julgamento sem base no registro.

## 7. Front-end e componentes

Criar ou refatorar os seguintes módulos, preservando o shell autenticado:

- `client/src/pages/ApproachJourney.tsx`: controlador da jornada;
- `client/src/components/approaches/ApproachIdentitySearch.tsx`: campo de busca e sugestões;
- `client/src/components/approaches/ApproachIdentityConfirmation.tsx`: confirmação visual;
- `client/src/components/approaches/ApproachHistoryPreview.tsx`: contagem e prévias;
- `client/src/components/approaches/ApproachCapivara.tsx`: histórico consolidado;
- `client/src/components/approaches/ApproachQuestionStep.tsx`: pergunta e resposta atual;
- `client/src/components/approaches/ApproachDraftSummary.tsx`: resumo persistente;
- `client/src/components/approaches/ApproachFinish.tsx`: revisão e finalização;
- `client/src/lib/approachIdentitySearch.ts`: tipos e chamadas RPC;
- `client/src/lib/approachHistory.ts`: consulta paginada e normalização;
- `client/src/lib/approachJourneyCopy.ts`: textos contextuais;
- `client/src/lib/approachDraft.ts`: criação, autosave, idempotência e retomada.

O agente deve manter os detalhes protegidos existentes de abordagem e os componentes de anexos, finalização, retificação e conversão. A refatoração deve remover duplicação de consulta, não duplicar regras de permissão.

### Estados obrigatórios da interface

- inicial;
- digitando menos de três caracteres;
- buscando;
- sugestões disponíveis;
- nenhum resultado;
- múltiplos resultados;
- confirmação de pessoa;
- confirmação de veículo;
- histórico encontrado;
- capivara carregando;
- capivara vazia;
- erro de rede;
- sessão expirada;
- rascunho sendo criado;
- rascunho salvo;
- salvamento pendente/offline;
- abordagem finalizada;
- anexo pendente;
- conversão disponível;
- conversão indisponível.

### Acessibilidade

- usar labels e `aria-describedby` reais;
- manter foco na lista de sugestões;
- permitir teclado para selecionar, voltar e confirmar;
- anunciar carregamento e erro com `role="status"`/`role="alert"`;
- não depender apenas de cor;
- manter alvos de toque confortáveis;
- garantir contraste do azul institucional e dos estados semânticos;
- não ocultar a pergunta principal em telas pequenas.

## 8. Rascunho, offline e retomada

O fluxo deve aproveitar o vault e os drafts existentes. Antes de integrar, o agente deve entender os contratos atuais em:

- `client/src/lib/offlineVault.ts`;
- `client/src/lib/offlineDraftsData.ts`;
- `client/src/lib/offlineSync.ts`;
- `client/src/pages/OfflineQuickDraftEditor.tsx`.

Regras:

- o rascunho deve ser retomável pelo mesmo guarda e dispositivo autorizado;
- armazenar somente o mínimo necessário;
- manter dados sensíveis cifrados quando o mecanismo atual exigir;
- não colocar CPF/RG em título, nome de arquivo ou telemetria;
- indicar se o dado foi salvo no servidor ou somente no dispositivo;
- sincronizar por intenção explícita ou pelo contrato já aprovado;
- manter idempotência para evitar abordagem duplicada;
- não apagar um rascunho quando uma tentativa de sincronização falhar;
- respeitar lock, expiração de sessão e owner ativo.

## 9. Privacidade, segurança e governança

O agente deve revisar e testar:

- RLS de `abordagens_pessoas` e `abordagens_veiculos`;
- RLS de `ocorrencias`;
- RLS de anexos e Storage;
- RPCs `SECURITY INVOKER`/`SECURITY DEFINER` existentes;
- autorização por perfil ativo;
- escopo de Guarda, Supervisor e Administrador;
- auditoria de leitura sensível e mutações;
- ausência de service-role no navegador;
- ausência de URLs públicas de anexos;
- sanitização de mensagens de erro;
- limites e paginação das consultas.

Não fazer:

- liberar `SELECT` global nas tabelas;
- aceitar `usuario_id`, `perfil` ou `guarda_apoio_id` como autoridade sem validação;
- criar uma tabela paralela de “pessoas consultadas” com CPF em claro;
- gravar o texto livre da pesquisa em logs;
- retornar dados de todos os envolvidos para a lista;
- expor assinatura manuscrita diretamente;
- copiar anexos na conversão;
- alterar políticas do BO Mobile sem migration e validação específica.

## 10. Migrations e execução no Supabase

Antes de aplicar qualquer DDL:

1. listar migrations existentes;
2. verificar se o contrato já foi aplicado no projeto ativo;
3. comparar o schema local com o banco;
4. separar migrations de estrutura, funções, índices, RLS e seeds;
5. evitar qualquer operação destrutiva;
6. testar em ambiente de homologação ou branch quando disponível;
7. solicitar confirmação antes de operações destrutivas ou criação de branch com custo.

Possíveis alterações aditivas:

- RPC de busca contextual;
- RPC de histórico resumido;
- RPC de capivara paginada;
- RPC de início idempotente do rascunho;
- índices em campos pesquisados, respeitando privacidade e desempenho;
- tabela privada de idempotência caso não exista mecanismo reutilizável;
- políticas estreitas para leitura da prévia;
- função de auditoria do novo fluxo.

Nunca inserir dados operacionais fictícios no projeto ativo para testar a jornada.

## 11. Dados de teste

Criar fixtures locais e mocks para:

- pessoa sem histórico;
- pessoa com uma abordagem;
- pessoa com múltiplas abordagens;
- pessoa com abordagem e ocorrência vinculada;
- pessoa com CPF e sem data de nascimento;
- veículo sem histórico;
- veículo com abordagens e sem boletim;
- veículo com abordagem e boletim;
- múltiplas pessoas com o mesmo prefixo de nome;
- placa em formato antigo e Mercosul;
- sessão Guarda, Supervisor e Administrador;
- usuário inativo;
- consulta sem autorização;
- offline durante a criação;
- resposta duplicada por retry;
- erro após o servidor criar o rascunho;
- registro retificado, cancelado ou inativo.

## 12. Testes automatizados

Adicionar testes unitários para:

- normalização de nome, CPF, RG e placa;
- disparo somente a partir de três caracteres;
- debounce e descarte de resposta antiga;
- identificação correta de pessoa e veículo;
- montagem de frases com singular/plural;
- mensagens sem histórico para pessoa e veículo;
- mensagens que distinguem abordagens de boletins;
- proteção de CPF e campos ausentes;
- mapeamento das sugestões para o cartão de confirmação;
- paginação e ordenação da capivara;
- idempotência de criação de rascunho;
- autosave e retomada;
- bloqueio de conversão quando a RPC indicar indisponibilidade.

Adicionar testes de integração para:

- RPC de busca com RLS;
- RPC de resumo do histórico;
- RPC de capivara;
- criação e atualização de rascunho;
- finalização;
- auditoria;
- permissões por perfil;
- tentativa de acessar outra pessoa/veículo fora do escopo.

Adicionar teste de build e verificação:

```bash
npm ci
npm test
npm run build
npx tsc --noEmit
git diff --check
```

Executar `npm audit --omit=dev` e registrar a vulnerabilidade existente separadamente da entrega funcional. Não atualizar dependências sem avaliar impacto no projeto.

## 13. Validação manual

Executar no navegador, de preferência primeiro com fixtures ou homologação:

1. abrir Nova abordagem;
2. digitar um e dois caracteres e confirmar que nenhuma busca é disparada;
3. digitar três caracteres e verificar sugestões;
4. selecionar uma pessoa e conferir nome, CPF e nascimento;
5. cancelar e pesquisar novamente;
6. testar pessoa sem histórico;
7. testar pessoa com abordagem;
8. testar pessoa com boletim;
9. testar pessoa com abordagem e boletim;
10. abrir “Puxar a capivara completa”;
11. abrir detalhes autorizados;
12. iniciar nova abordagem;
13. fechar a janela e retomar o rascunho;
14. responder cada pergunta e observar o autosave;
15. desligar a rede durante o preenchimento;
16. reconectar e sincronizar conforme o contrato;
17. finalizar e gerar PDF;
18. testar o fluxo de veículo;
19. testar Guarda, Supervisor e Administrador;
20. confirmar que dados fora do escopo não aparecem.

Nenhum teste manual deve criar ocorrência, abordagem ou usuário real no projeto ativo sem autorização expressa. Para testes de gravação, usar homologação, branch ou contas de teste.

## 14. Ordem de execução recomendada para o agente

### Fase 0 — entendimento e segurança

- ler este plano e os arquivos citados;
- verificar branch, status e histórico do Git;
- confirmar projeto Supabase e migrations;
- executar testes existentes;
- criar uma branch de trabalho;
- registrar riscos e contratos encontrados.

### Fase 1 — contratos e backend

- definir tipos de busca, sugestão, histórico e rascunho;
- criar/adaptar RPC de busca;
- criar/adaptar RPC de resumo;
- criar/adaptar RPC de capivara;
- revisar idempotência de criação;
- criar índices somente quando comprovadamente necessários;
- aplicar migrations em ambiente seguro;
- testar RLS e autorização.

### Fase 2 — cópia e adaptadores do front-end

- criar módulo de textos contextuais;
- criar adaptador de busca com debounce e cancelamento;
- criar adaptador de histórico paginado;
- integrar criação idempotente de rascunho;
- integrar autosave e retomada;
- adicionar testes unitários antes da tela completa.

### Fase 3 — nova experiência de entrada

- criar tela de busca;
- criar confirmação de pessoa/veículo;
- criar estado sem histórico;
- criar prévia explícita de abordagens e boletins;
- criar acesso à capivara;
- conectar a rota existente e o shell.

### Fase 4 — jornada guiada

- refatorar formulário de pessoa;
- refatorar formulário de veículo;
- substituir labels por perguntas;
- manter resumo e progresso;
- salvar a cada resposta;
- preservar anexos, finalização, retificação e conversão existentes.

### Fase 5 — validação e refinamento

- executar testes automatizados;
- executar build e TypeScript;
- executar validação manual;
- revisar textos para remover termos genéricos;
- revisar acessibilidade e responsividade;
- revisar privacidade e payloads;
- fazer `git diff --check`;
- documentar decisões e limitações.

### Fase 6 — entrega

- apresentar diff e migrations;
- listar testes executados;
- não fazer commit/push/publicação sem a autorização definida para o repositório;
- se autorizado, criar commit com descrição objetiva;
- publicar somente depois de validar o build e o ambiente de destino;
- registrar qualquer teste de ponta a ponta que ficou pendente por falta de contas de teste.

## 15. Critérios de aceite

O redesenho será aceito quando:

- Nova abordagem abrir diretamente no campo de nome, CPF, RG ou placa;
- a busca começar somente a partir de três caracteres;
- pessoa e veículo usarem mensagens diferentes;
- a confirmação mostrar os dados necessários antes do histórico;
- a interface declarar explicitamente se encontrou abordagens, boletins ou ambos;
- a ação “Puxar a capivara completa” abrir histórico autorizado e paginado;
- o guarda puder escolher histórico ou nova abordagem;
- o rascunho for criado cedo e retomável;
- cada etapa aparecer como pergunta contextual;
- autosave e idempotência evitarem perda ou duplicação;
- finalização, PDF, anexos e conversão continuarem funcionando;
- nenhuma tela operacional expuser dados pessoais além do necessário;
- nenhuma regra de autorização ficar somente no front-end;
- migrations forem aditivas, revisadas e testadas;
- testes, TypeScript, build e diff passarem;
- o aplicativo continuar sem alterações no BO Mobile legado.

## 16. Decisões que exigem confirmação antes da implementação

O agente deve parar e registrar uma pergunta antes de escolher por conta própria nos seguintes casos:

1. o banco não possuir uma identidade persistente suficiente para associar uma busca a pessoa ou veículo;
2. a regra de histórico exigir integração externa não disponível;
3. for necessário criar uma tabela nova com CPF/RG;
4. a busca puder revelar dados fora do escopo de um Guarda;
5. a criação do rascunho exigir mudança incompatível com o fluxo offline atual;
6. uma migration precisar remover, renomear ou alterar dados existentes;
7. o PDF ou o compartilhamento exigir serviço externo não configurado;
8. houver conflito entre o comportamento atual do BO Mobile e a nova jornada.

Nesses casos, o agente deve descrever o conflito, mostrar a alternativa mínima e aguardar decisão. Não deve resolver o problema criando dados duplicados, liberando permissões amplas ou mudando silenciosamente o contrato do banco.
