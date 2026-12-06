# Plano executável — migração e redesenho dos Relatórios Gerenciais

## Objetivo e limites

Migrar para o Novo App GM uma área de relatórios gerenciais baseada no módulo de referência `/home/ubuntu/work/bomobile/js/modules/relatorios.js`, preservando os relatórios úteis e redesenhando sua apresentação para celular e desktop. O BO Mobile é somente referência: não alterar seus arquivos.

O trabalho não deve iniciar uma migração geral de RLS. Deve reutilizar o escopo de autorização já oferecido pelos recursos/RPCs do Novo App e, se necessário, propor apenas objetos de banco estritamente necessários aos relatórios. Não gravar nem corrigir dados operacionais, não usar `service_role` no navegador, não aplicar migrations ao Supabase ativo, nem fazer commit, push ou publicação sem autorização específica.

A homologação do Mural (Fases 5–6 de `docs/plano-migracao-mural.md`) segue pendente. Ela pode ocorrer antes ou em paralelo ao desenvolvimento dos relatórios, mas deve ser concluída antes de uma entrega coordenada em produção.

## Escopo recomendado

O módulo legado permite acesso a todos os perfis autenticados, mas aplica escopo de dados diferente: Guarda consulta seus registros; Supervisor e Administrador consultam o escopo operacional mais amplo. No Novo App, a autorização efetiva deve ser confirmada nas policies e RPCs existentes. A implementação preservará ou restringirá esse escopo — nunca o ampliará por decisão apenas do cliente.

### MVP

Entregar primeiro uma visão gerencial agregada com:

- Resumo do período: totais de ocorrências e abordagens, com estados claramente definidos e contagens separadas quando os registros tiverem ciclos ou status distintos.
- Tendências temporais: distribuição mensal e, se a qualidade e o volume dos dados permitirem, por dia da semana e faixa horária.
- Ocorrências por tipo e localidade, com rótulos consistentes e opção de exibir os grupos mais frequentes.
- Tempos de atendimento apenas quando os horários de início e encerramento forem válidos; exibir mediana e média somente com definição explícita da amostra e excluir casos incompletos ou inválidos.
- Cancelamentos e retificações por estado/categoria. Não exibir justificativas em texto livre no MVP.
- Abordagens de pessoas e veículos em séries e totais separados, com dimensões operacionais que não revelem nomes, CPF, RG, placa, fotos ou narrativa individual.

A página terá filtro de período, atualização manual, indicação do horário de geração, estado de carregamento, estado vazio e mensagem de erro recuperável. O MVP não depende de mapa nem de exportação de dados individuais.

### Itens posteriores, sujeitos à validação de segurança e utilidade

- Mapa de ocorrências: avaliar minimização/precisão das coordenadas e risco de exposição antes de incluir.
- Lista detalhada e exportação: tratar como dados operacionais individualizados, com escopo de acesso e filtros iguais aos do servidor; não incluir por padrão.
- Relatórios por responsável pelo cadastro: se mantidos, apresentá-los como volume de registros atribuídos ao autor do cadastro, nunca como participação, produtividade, qualidade ou desempenho individual. Evitar ranking nominal no MVP.
- Exportação PDF/CSV: fase posterior; começar por exportação de agregados. A dependência `jspdf` já existe, mas sua presença não substitui revisão de conteúdo e autorização.

Não chamar de “taxa de conversão” ou “eficiência” a comparação entre ocorrências e abordagens. Só criar métrica de vínculo/conversão se a relação entre uma abordagem específica e a ocorrência correspondente estiver validada no schema e na lógica de negócio do Novo App; contar registros no mesmo período não é evidência de conversão.

## Fases de implementação

### Fase 0 — confirmar contrato, acesso e qualidade dos dados (somente leitura)

1. Inspecionar no Supabase ativo, sem gravar, as colunas, tipos, chaves, exclusão lógica, índices, RLS, grants e funções relevantes para `ocorrencias`, `abordagens_pessoas`, `abordagens_veiculos`, vínculos com equipe e dados de retificação/cancelamento.
2. Revisar `gm_ocorrencias_itens`, `gm_ocorrencias_totais` e as consultas de `client/src/lib/abordagens.ts` e `client/src/lib/dashboard.ts`. Registrar o que cada chamada permite ver para Guarda, Supervisor, Administrador e perfil inativo, e se os agregados podem ser calculados sem baixar registros completos.
3. Mapear os campos e estados do módulo legado para os campos atuais. Determinar a data correta de cada relatório: data/hora do evento ou data de criação. Não combinar as duas sem rótulo explícito.
4. Verificar exclusões, retificações, registros cancelados, abordagens inativas, horários ausentes e possíveis duplicidades. Identificar se contagens históricas podem ser comparadas às telas atuais.
5. Entregar uma matriz de relatório → fonte → campo de data → estados incluídos → dimensão → escopo de acesso. Se houver lacuna de permissão ou de dados, interromper a escrita e documentar uma proposta mínima, sem aplicá-la.

**Saída obrigatória:** contrato de dados e lista das dúvidas que possam alterar uma métrica. Nenhuma migration, alteração de policy ou gravação nesta fase.

### Fase 1 — definir métricas, filtros e critérios de produto

1. Criar um dicionário curto de métricas em `docs/dicionario-relatorios.md`, incluindo fórmula, unidade, fonte, campo temporal, estados incluídos/excluídos, tratamento de nulos e exemplo de validação.
2. Usar o fuso `America/Sao_Paulo` na interpretação dos dias. Definir limites de período sem sobreposição: início inclusivo e início do dia seguinte como limite final exclusivo no servidor.
3. Definir os filtros do MVP, o período padrão e o limite máximo permitido. Validar datas inválidas, período invertido e intervalo excessivamente grande.
4. Definir se o número representa evento ocorrido no período ou cadastro criado no período. Os dois conceitos devem ter rótulos diferentes.
5. Definir estados vazios e denominadores para médias/percentuais. Não apresentar zero quando a métrica não puder ser calculada; usar texto claro como “sem dados suficientes”.
6. Revisar com o responsável pelo produto as dimensões operacionais que podem aparecer e quais devem ser adiadas por risco de identificação.

**Critério de saída:** cada cartão e gráfico do MVP tem definição testável antes de começar a interface.

### Fase 2 — implementar a camada agregada e autorizada

1. Preferir RPCs estreitas de leitura agregada para o conjunto de relatórios, seguindo o padrão do Novo App. O nome e a divisão das funções devem ser escolhidos após a Fase 0, não presumidos neste plano.
2. Fazer agregações no banco; retornar apenas totais, séries, rótulos e pequenas listas limitadas. Não trazer `SELECT *`, anexos, narrativa, dados pessoais ou todas as linhas para calcular no navegador.
3. Derivar o usuário e o perfil da sessão/autorização do servidor. Nunca confiar em `user_id`, perfil, lista de equipe ou permissão enviados como parâmetros pelo cliente. Validar filtros e dimensões permitidas com lista fechada.
4. Usar `SECURITY INVOKER` quando compatível com as policies vigentes. Se for indispensável usar `SECURITY DEFINER`, restringir a função ao necessário, definir `search_path` seguro, conferir `auth.uid()` e o perfil ativo dentro da função, limitar o escopo por função e revisar grants explicitamente.
5. Não alterar policies gerais nem contornar RLS para “facilitar” os relatórios. Se a leitura agregada segura depender de mudança, propor uma migration limitada às funções/índices dos relatórios e aguardar autorização para aplicá-la.
6. Avaliar plano de consulta e volume com `EXPLAIN` em homologação. Criar índices somente se a consulta e os dados reais justificarem; não adicionar índices especulativos.
7. Padronizar erros e impedir que uma dimensão ou filtro arbitrário transforme a RPC em uma forma de extração de dados individuais.

**Saída esperada:** SQL de migration, se necessário, acompanhado da justificativa e dos testes; respostas RPC agregadas documentadas e sem identificadores pessoais.

### Fase 3 — criar contrato tipado de dados no frontend

1. Criar `client/src/lib/reports.ts` com tipos para filtros, métricas, séries e resultados, além de funções que chamem exclusivamente as RPCs aprovadas.
2. Validar e normalizar respostas desconhecidas antes de renderizar; tratar RPC indisponível como erro visível, não como total zero.
3. Evitar guardar resultados fora da sessão ou persistir filtros que contenham dados sensíveis. Ao trocar de usuário ou sair, limpar o estado da página.
4. Escrever testes unitários para cálculos/normalização no cliente. O cliente deve somente formatar ou combinar dados pequenos que já foram agregados com segurança no servidor.

### Fase 4 — construir a página responsiva e integrar navegação

1. Criar `client/src/pages/Reports.tsx` e estilos próprios seguindo o shell visual existente.
2. Incluir a nova tela no tipo `Screen`, no leitor de hash, na restauração de sessão e no fluxo de logout de `client/src/App.tsx`. Usar `#/relatorios` e garantir que a rota não abra dados sem sessão.
3. Incluir “Relatórios gerenciais” no menu “Mais” de `DashboardBottomNav.tsx` e atualizar `ActivePage` em `AuthenticatedAppShell.tsx`; não ocupar mais um espaço fixo da barra inferior no MVP.
4. Implementar filtros e estados de tela com atualização explícita e proteção contra respostas antigas quando o usuário troca o período rapidamente.
5. Exibir cartões de resumo, gráficos simples e uma alternativa textual acessível com os mesmos valores. Reutilizar componentes e dependências já existentes; se uma biblioteca adicional de gráficos for necessária, justificar custo, tamanho e benefício antes de adicioná-la.
6. Manter hierarquia visual e legibilidade em telas estreitas; gráficos devem ter rótulos, unidades, cores não exclusivas para comunicar estado e tabela/lista acessível como alternativa.
7. Não mostrar ranking, detalhes por indivíduo ou valores sensíveis no MVP.

### Fase 5 — testar métricas, autorização e experiência

Executar validações automatizadas e manuais em projeto/ambiente de homologação e com contas de teste. Não criar registros de teste no Supabase operacional. Se não houver homologação disponível, limitar-se a build/testes locais e registrar a homologação integrada como pendente.

Cobrir pelo menos:

- Guarda: só recebe agregados do escopo autorizado pelas regras vigentes para seus registros e participações; não consegue ampliar o escopo alterando hash, filtros, parâmetros ou chamando a RPC diretamente.
- Supervisor: vê o escopo operacional que lhe cabe. Considerar a equipe geral pequena, com dois supervisores, mas confirmar no servidor como a abrangência é expressa; não inferir permissão pelo número de supervisores.
- Administrador: vê apenas o escopo que as regras atuais autorizam. Perfil inativo ou sem sessão não consulta os dados.
- Limites de período: início/fim do dia, mudança de mês/ano, datas invertidas, valor máximo e fuso brasileiro.
- Reconciliação: totais agregados correspondem às fontes para um conjunto conhecido de dados de teste, respeitando o mesmo escopo e a mesma definição de status.
- Casos de qualidade: registro excluído logicamente, retificação, cancelamento, datas nulas, horários invertidos, abordagem inativa e dimensões vazias não são contados indevidamente.
- Privacidade: nenhuma resposta do MVP contém CPF, RG, placa, nome de pessoa abordada, foto, narrativa ou localização precisa.
- Robustez e UX: período sem resultados, falha de rede/RPC, repetição de consulta, troca rápida de filtro, carregamento em celular e logout.
- Desempenho: consultas limitadas por período, sem paginação de tabelas inteiras para agregação; tempos e planos aceitáveis no volume de homologação.

Na linha de base anterior às Fases 3–5, o repositório não declarava comando de testes para relatórios. A Fase 3 adicionou `npm run test:reports` sem dependência externa, cobrindo validação/normalização, e a Fase 5 ampliou a cobertura para a fronteira RPC injetável. Permanecem fora dessa suíte os testes integrados do banco e de componentes visuais; ver `docs/relatorios-fase-5-testes.md`.

### Fase 6 — revisão e entrega

1. Revisar o diff para confirmar que o BO Mobile, a RLS geral, dados operacionais, configurações de autenticação e secrets não foram alterados.
2. Entregar uma lista dos relatórios incluídos, dicionário de métricas, arquivos tocados, migrations propostas/aprovadas, testes executados, resultados e pendências de homologação.
3. Não aplicar migration ao banco ativo, criar commit, fazer push ou publicar GitHub Pages como consequência automática deste plano; essas ações exigem pedido/autorização próprios.
4. Manter a homologação do Mural no acompanhamento; a pendência não autoriza alteração retroativa de escopo dos relatórios.

## Critérios de aceite

A primeira versão está pronta para homologação quando:

- `#/relatorios` está protegido por sessão e acessível a partir de “Mais”.
- Os relatórios do MVP têm definições aprovadas e totais reconciliados em homologação.
- O servidor aplica o escopo do usuário autenticado e rejeita tentativas de ampliação feitas pelo cliente.
- A consulta retorna dados agregados mínimos, não linhas operacionais ou informações pessoais.
- O período e os estados são interpretados de forma consistente, com tratamento documentado de nulos, exclusões e registros alterados.
- Layout móvel/desktop, acessibilidade básica, estados de carregamento/erro/vazio e validações de build/tipos passam.
- A migração geral de RLS permanece intocada; alterações de banco, se necessárias, ficam limitadas aos relatórios e aguardam autorização para aplicação.

## Referências internas

- BO Mobile: `bomobile/js/modules/relatorios.js` e `bomobile/js/auth.js` (`podeAcessarRelatorios`).
- Novo App: `client/src/App.tsx`, `client/src/components/AuthenticatedAppShell.tsx`, `client/src/components/DashboardBottomNav.tsx`, `client/src/lib/ocorrencias.ts`, `client/src/lib/abordagens.ts` e `client/src/lib/dashboard.ts`.
- Mural: `docs/plano-migracao-mural.md`, especialmente Fases 5–6 e critérios de homologação segura.
- Backlog geral: `TODO.md`; a migração geral de RLS segue deliberadamente para o final.
