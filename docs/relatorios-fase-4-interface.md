# Fase 4 — página responsiva e navegação dos Relatórios Gerenciais

## Implementação local

A página foi criada em `client/src/pages/Reports.tsx`, com estilos específicos em `client/src/pages/Reports.css`. Ela consome `carregarRelatorios` da Fase 3 e oferece período inclusivo, tipo de ocorrência opcional e aplicação explícita dos filtros. O filtro de tipo é identificado como aplicável somente a ocorrências; abordagens continuam em séries próprias e separadas.

O conteúdo organiza os agregados em resumo, evolução mensal, distribuições, disponibilidade de localidade, duração/cancelamentos/retificações e abordagens de pessoas/veículos. As contagens aparecem junto aos gráficos de barras em listas textuais, para que a informação não dependa da cor ou da geometria. Rótulos distinguem cadastro, estado atual, sincronização e data específica de evento. Não há mapa, detalhes individuais, ranking, exportação ou métrica de conversão.

A página exibe estados de carregamento, erro recuperável, filtros inválidos e período sem ocorrências. Um contador de requisição impede que uma resposta atrasada de filtros anteriores substitua a consulta mais recente. Os dados ficam apenas em memória no componente; são descartados no logout/unmount e quando o perfil muda.

A rota `#/relatorios` foi incluída no leitor de hash e nos caminhos protegidos por sessão do `App.tsx`; a navegação direta sem sessão volta ao fluxo de login. “Relatórios gerenciais” entrou no menu “Mais”, sem ocupar um espaço da barra inferior, e é marcado como página atual. Não houve alteração na navegação ou no código do BO Mobile.

## Verificações locais

- `npx tsc --noEmit` — aprovado.
- `npm run build` — aprovado; o Vite mantém o aviso de chunk acima de 500 kB.
- `git diff --check` — aprovado.
- `npm run test:reports` mantém os 7 testes da camada de dados aprovados; não foi adicionado um runner ou dependência de testes de componentes.

## Limitações de homologação

A migration `gm_relatorios_agregados` não foi aplicada ao Supabase ativo e a homologação segue inativa. Assim, a página está integrada ao contrato local, mas não há evidência de consulta bem-sucedida com JWT nem teste visual autenticado contra dados de homologação. Se a RPC ainda não estiver publicada, a interface mostra o erro de indisponibilidade mapeado na Fase 3 em vez de apresentar zeros.

A Fase 5 ainda deve validar a experiência visual em celulares/desktop e testar perfis autorizados e não autorizados em ambiente apropriado; não usar o banco operacional para simular dados. As policies gerais de RLS permanecem inalteradas.
