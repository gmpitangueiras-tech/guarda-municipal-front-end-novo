# Dicionário de métricas e critérios de produto — Relatórios Gerenciais

**Status:** proposta de contrato da Fase 1, baseada no plano e no inventário da Fase 0. Define o MVP recomendado para orientar a implementação; não significa que a camada de leitura ou a autorização já estejam implementadas/validadas. Nenhuma consulta, dado operacional, policy, migration ou tela foi alterada nesta fase.

## 1. Princípios do contrato

1. Todo número deve indicar **o que conta**, **qual é a sua data-base**, **quais estados entram** e **qual é o denominador**. “Registro criado” e “evento ocorrido” são métricas diferentes; não devem aparecer com um mesmo rótulo.
2. A unidade de contagem é um registro único (`id`) após autorização e filtros, não o número de linhas devolvidas por uma junção.
3. O estado exibido é o estado atual do registro no momento da geração, salvo quando o indicador for explicitamente um evento datado. O histórico de criação não permite reconstruir automaticamente o status que o registro tinha em uma data passada.
4. Agregações e filtros de autorização acontecem no servidor. A interface não recebe linhas operacionais para calcular os relatórios.
5. Valores ausentes são tratados com uma categoria explícita ou um denominador informado; não desaparecem silenciosamente da base.
6. Um erro de consulta não é zero. Zero só representa uma consulta concluída sem registros elegíveis. Quando não há amostra para calcular uma taxa ou duração, mostrar “Sem dados suficientes” ou “—”, com o denominador/amostra quando útil.
7. Relatórios descrevem volume registrado. Não medem produtividade, qualidade do atendimento, causalidade, eficiência ou resultado individual.

## 2. Escopo do MVP

### Incluído

- Resumo do período: ocorrências registradas, distribuição pelos estados disponíveis, proporção com sincronização concluída e média diária de cadastros. A comparação com período anterior é opcional, mas, se exibida, segue a regra desta especificação.
- Evolução mensal observada de ocorrências por data de criação. A análise por dia da semana/faixa horária fica fora do MVP até revisão de utilidade, volume e risco de pequenas contagens.
- Ocorrências por tipo e localidade aproximada, com cobertura de dados e grupos pequenos agregados.
- Duração média e mediana de ocorrências elegíveis, com quantidade de durações válidas e cobertura da amostra. Não listar ocorrências individuais nem “maiores durações”.
- Cancelamentos e retificações como indicadores agregados por evento/data e estado, sem justificativas ou narrativas.
- Abordagens de pessoas e de veículos como totais e séries separados. Só dimensões operacionais controladas e agregadas podem ser consideradas; motivo e providência em texto livre ficam fora.

### Fora do MVP

Mapa ou coordenadas precisas; lista detalhada; exportação PDF/CSV; identificadores individuais, nomes e ranking por Guarda; desempenho/produtividade individual; motivos/justificativas livres; previsão; comparação de ocorrências e abordagens como “conversão” ou “eficiência”. A conversão só poderá ser definida após validação de vínculos reais e denominador em homologação.

## 3. Contrato de acesso pretendido

O escopo abaixo é uma **regra de produto proposta**, a implementar e testar no servidor; não descreve o resultado seguro de uma consulta direta às tabelas. O achado de Fase 0 sobre policies amplas e o privilégio de leitura em `usuarios` continua bloqueando o uso das RPCs atuais até teste autenticado em homologação.

- **Guarda:** registros cujo `criado_por` corresponda à sessão autenticada, como no contrato legado. Não incluir por inferência registros em que a pessoa apenas participou ou consta como apoio. Isso evita ampliar escopo sem decisão explícita; participação é uma possibilidade futura, não uma autorização implícita.
- **Supervisor e Administrador:** agregado do escopo operacional amplo já definido para a Central de Ocorrências, aplicado no servidor; sem filtro manual por outro Guarda no MVP.
- **Sem sessão, perfil inativo ou perfil desconhecido:** nenhum dado. Nunca aceitar `user_id`, perfil, relação de equipe ou escopo enviado pelo cliente como autoridade.
- A autorização deve ser calculada separadamente para ocorrências, abordagens de pessoas e abordagens de veículos. Não reutilizar policy de leitura direta como se ela garantisse filtragem por linha.

## 4. Filtros e interpretação de datas

### Filtros visíveis

- **Período:** obrigatório, informado como datas civis locais (`AAAA-MM-DD`). Padrão: primeiro dia do mês corrente até a data de hoje, ambas em `America/Sao_Paulo`.
- **Tipo de ocorrência:** opcional, lista fechada de tipos reconhecidos. Só afeta indicadores de ocorrências; não afeta totais de abordagens. Ocultar ou desabilitar o filtro em painéis exclusivos de abordagens para não sugerir que ele se aplica.
- O MVP não oferece filtro por status, bairro, autor, Guarda, equipe ou localização. Estados aparecem como dimensões de resultado, não como forma de ocultar partes do denominador.

### Validação e limites

- Data inicial e final devem ser datas reais no formato aceito; início não pode ser posterior ao fim; data final não pode ser posterior ao dia atual em `America/Sao_Paulo`.
- Intervalo máximo recomendado: **366 dias corridos, contando as duas datas**. Rejeitar, não truncar, períodos maiores. Aplicar o mesmo limite no servidor.
- Converter no servidor a data inicial para início local do dia e a data final para o início local do dia seguinte como limite exclusivo (`[início, fim)`), com interpretação/fuso explícitos para os timestamps do schema. A interface pode mostrar “De ... até ...” como datas inclusivas.
- Faixas adjacentes não podem se sobrepor: o registro exatamente no início está incluído; o instante do dia seguinte à data final está excluído. Timestamps sem fuso não devem depender do fuso do navegador ou de configuração incidental da sessão PostgreSQL.

### Data-base por indicador

| Indicador | Data-base | Rótulo de interpretação |
|---|---|---|
| Ocorrências totais, estados, tipo, localidade e evolução mensal | `ocorrencias.criado_em` | “Ocorrências cadastradas no período” |
| Média diária e comparação de volume | `ocorrencias.criado_em` | “Média de cadastros por dia” / “comparação de cadastros” |
| Duração | `ocorrencias.data_hora_inicio` | “Atendimentos iniciados no período” |
| Cancelamentos | `ocorrencias.cancelado_em` | “Cancelamentos registrados no período” |
| Retificações pendentes | `solicitada_em` | “Solicitações de retificação feitas no período” |
| Retificações aplicadas | `retificado_em`, com `aprovada_em` como fallback quando a data específica não existir | “Retificações aplicadas no período” |
| Retificações rejeitadas | `rejeitada_em` | “Retificações rejeitadas no período” |
| Abordagens de pessoas e veículos | tabela respectiva, `criado_em` | “Abordagens cadastradas no período” |

O rótulo de data-base deve ficar visível em cada seção cujo conceito não seja cadastro. O recorte legado de cancelamentos pela criação não será reutilizado como se fosse data do cancelamento. Eventos de cancelamento/retificação sem a data específica não são atribuídos silenciosamente a `criado_em`; entram em um contador de qualidade “evento sem data”, fora do total temporal daquele evento.

## 5. Dicionário de métricas

### 5.1 Ocorrências cadastradas no período

- **Fórmula:** contagem distinta de `ocorrencias.id` em que `criado_em` pertence ao período, após escopo de acesso, filtro opcional de tipo e exclusão lógica (`deleted_at IS NULL`, quando aplicável).
- **Estados:** incluir registros operacionais persistidos de todos os estados atuais, incluindo cancelados e retificações, para não retirar do histórico o que foi cadastrado. A situação atual será mostrada em distribuição separada. Não excluir `esta_ativa = false` de forma global: isso descartaria cancelamentos.
- **Unidade:** ocorrências (unidades de registro), não atendimentos concluídos.
- **Tratamento:** tipo ausente entra como “Não informado”; estado ausente/desconhecido entra em “Não classificado”. Nunca descartar uma ocorrência por falta de tipo, coordenada ou encerramento.
- **Validação:** total deve igualar a soma das categorias mutuamente exclusivas de estado atual mais “Não classificado”. O filtro de tipo, se escolhido, deve restringir tanto o numerador quanto a base dos gráficos de ocorrência.

### 5.2 Distribuição por estado e sincronização

- **Fórmula:** contagem distinta de ocorrências por estado/situação atual devolvida pela semântica aprovada do domínio; percentuais = contagem da categoria ÷ total elegível de ocorrências cadastradas × 100.
- **Estados de referência do legado:** rascunho (`draft`), pendente de sincronização (`pending_sync`), sincronizada (`synced`), cancelada (`cancelled`), retificação pendente (`pending_rectification`), retificada (`rectified`) e retificação rejeitada (`rectification_rejected`), mais “Outro/não classificado” se encontrado.
- **Rótulos:** usar “Sincronização concluída” para `synced`; não chamar `synced` de “atendida”, “encerrada” ou “finalizada”. Sincronização é uma condição técnica, não o desfecho do atendimento.
- **Taxa de sincronização:** `sincronização concluída ÷ total de ocorrências elegíveis × 100`, com a mesma coorte por `criado_em` e escopo do total. O helper implantado `gm_ocorrencia_estado` fornece o eixo separado `sincronia`: `reconhecido` conta como sincronização concluída; `aguardando_reconhecimento` e `falha_sincronia` são contadores distintos. Não derivar essa métrica do campo geral `status` (`synced`/`pending_sync`). Exibir numerador e denominador; se não houver registros, mostrar “Sem dados suficientes”, não 0%.
- **Validação:** soma das contagens por estado deve fechar com o total. A taxa não pode exceder 100%; diferenças entre status do legado e a RPC do Novo App devem ser identificadas e documentadas antes da aprovação da Fase 2.

### 5.3 Média diária e comparação com período anterior

- **Média diária:** ocorrências cadastradas no período ÷ quantidade de dias civis locais selecionados, com as duas datas incluídas. Exibir uma casa decimal e “por dia”. Dias sem registro continuam no denominador.
- **Período anterior:** intervalo imediatamente anterior com o mesmo número de dias civis do intervalo selecionado, sem sobreposição. Exibir contagem atual, contagem anterior, diferença absoluta e variação percentual quando houver base.
- **Variação percentual:** `(atual − anterior) ÷ anterior × 100`. Se anterior for zero, mostrar a diferença absoluta e “Sem base percentual”; não exibir infinito, 100% ou zero por conveniência. Se a consulta do período anterior falhar, estado “Comparação indisponível”, separado de período sem dados.
- **Interpretação:** comparação baseada em cadastros e estado atual observado; não afirma aumento de ocorrências reais nem melhora/piora operacional.
- **Validação:** testar períodos que atravessem mês e ano, período anterior do mesmo tamanho e período anterior com zero registros.

### 5.4 Evolução mensal observada

- **Fórmula:** contagem por mês local de `criado_em`, usando a mesma população de “Ocorrências cadastradas no período”.
- **Exibição:** incluir meses do intervalo selecionado com zero como zero; o gráfico deve ser rotulado “Cadastros por mês”. Não converter meses incompletos em projeções ou comparações não equivalentes.
- **Fora do MVP:** dia da semana e faixa horária. Reavaliar somente com volume e qualidade suficientes e regra explícita contra interpretação como previsão.
- **Validação:** soma dos pontos mensais igual ao total filtrado; mês e dia devem ser calculados em `America/Sao_Paulo`.

### 5.5 Ocorrências por tipo e localidade

- **Por tipo:** contagem e participação de cada `tipo_ocorrencia`; denominador = todas as ocorrências elegíveis no período e sob o mesmo filtro de autorização. Não usar ranking como medida de desempenho. Tipo ausente/inesperado fica em grupo explícito “Não informado/não classificado”.
- **Por localidade:** preferir `bairro_ocorrencia` quando validado como bairro. Usar `local_ocorrencia` como fallback somente se pertencer a uma lista/localidade controlada aprovada. Não exibir endereço, ponto de referência ou texto livre. Sem ambos, contabilizar “Não informado”.
- **Grupos pequenos:** suprimir a exibição de rótulos de categorias com 1–4 registros, somando sua contagem em “Outras categorias”/“Outras localidades”; preservar o total geral. O limiar mínimo de 5 é proteção de produto contra exposição incidental, não garantia formal de anonimização.
- **Validação:** contagens de categorias, incluindo “Outros/Não informado”, devem somar ao total; percentuais devem usar essa mesma base e somar aproximadamente 100%, considerando arredondamento.

### 5.6 Duração de atendimento

- **Coorte:** ocorrências com `data_hora_inicio` dentro do intervalo escolhido, após autorização. Usar `data_hora_encerramento`; se nulo, usar `data_hora_finalizacao` como fallback, alinhado à regra do legado. Se ambos existirem, `data_hora_encerramento` tem precedência.
- **Duração:** `(fim efetivo − data_hora_inicio)` em minutos. Só incluir amostra se início e fim forem datas válidas e duração estritamente positiva. Não inferir duração de status, criação, sincronização ou outros timestamps.
- **Indicadores:** média aritmética e mediana sobre a mesma amostra válida; número de durações válidas; número sem duração válida; cobertura = durações válidas ÷ ocorrências iniciadas elegíveis × 100. A amostra válida `n` deve aparecer junto a média/mediana.
- **Nulos/inválidos:** sem início, sem fim ou duração igual/menor que zero não entra em média/mediana/faixas e conta como “Sem duração válida”. Se `n=0`, mostrar “Sem dados suficientes”, não 0 minutos.
- **Fora do MVP:** maior duração, lista dos atendimentos mais longos e detalhamento por registro; qualquer comparação entre tipos exige amostra/limiar próprio e fica para uma revisão posterior.
- **Validação:** verificar limites, fallback, diferença em minutos, nulos e duração invertida. Resultados devem reconciliar com o denominador de ocorrências iniciadas no período.

### 5.7 Cancelamentos

- **Fórmula:** contagem distinta de ocorrências em estado atual `cancelled` com `cancelado_em` no período selecionado. Não exigir `esta_ativa = true`; a inatividade é compatível com o evento de cancelamento.
- **Proporção cancelada:** não usar cancelamentos ocorridos no período ÷ ocorrências criadas no período, pois são coortes diferentes. O MVP pode exibir o número de cancelamentos no período; percentual fica adiado até aprovar uma definição de coorte comparável (por exemplo, canceladas entre as ocorrências criadas na mesma janela, com status atual claramente indicado).
- **Dados incompletos:** status `cancelled` sem `cancelado_em` não é atribuído ao período por aproximação. Contabilizar separadamente como “Cancelado sem data do evento” em qualidade.
- **Motivo:** não exibir `motivo_cancelamento` no MVP, pois pode ser texto livre. Não atribuir responsabilidade ou qualidade.
- **Validação:** um registro cancelado/inativo com `cancelado_em` no limite inferior entra; um no limite final exclusivo não entra; um registro fora da janela não entra mesmo que tenha sido criado no período.

### 5.8 Retificações

- **Fonte e unidade:** uma ocorrência por estado atual e por data de evento disponível; não interpretar a linha atual como log completo de todas as transições históricas.
- **Pendente:** `status = pending_rectification` e `solicitada_em` no período.
- **Aplicada:** `status = rectified` e `retificado_em` no período, com `aprovada_em` como fallback se a data específica estiver ausente.
- **Rejeitada:** `status = rectification_rejected` e `rejeitada_em` no período.
- **Indicadores:** contagens separadas por estado. Não somar estados fora da população elegível e chamar o resultado de “taxa de aprovação” sem definir coorte de solicitação e janela de acompanhamento.
- **Privacidade:** não exibir justificativa, motivo de rejeição, `campos_alterados` detalhados nem lista individual no MVP. As dimensões de campos alterados só podem ser agregadas após validação de vocabulário e risco de identificação.
- **Validação:** confirmar data escolhida por status e registros com data ausente em homologação; não inferir data do evento a partir de `criado_em` para a série temporal.

### 5.9 Abordagens de pessoas e veículos

- **Fórmula:** contagem distinta por tipo de fonte em sua própria tabela, por `criado_em` no período, após escopo. Apresentar pessoas e veículos em totais/gráficos separados; não deduplicar entre as duas fontes nem associar a ocorrência sem vínculo explícito.
- **Estados:** para o indicador de volume operacional, incluir registros com `esta_ativa = true`; apresentar a distribuição por `status_abordagem` separadamente, tratando nulos/desconhecidos como “Não informado”. Não fundir `esta_ativa` com status do atendimento. Se houver registros inativos, reportá-los como excluídos do volume atual, não como inexistentes.
- **Dimensões:** só mostrar dimensões de vocabulário finito e validado, como fase/tipo de atendimento/status, após conferir no schema os valores permitidos. Campos `motivo`, `providencia` e demais textos livres não entram no MVP. Campos ausentes são contados em indicador de qualidade, sem remoção do total.
- **Privacidade:** não incluir nome, apelido, RG, CPF, placa, marca/modelo associada a identificação, fotos, local preciso ou narrativa.
- **Validação:** totais de cada fonte devem reconciliar separadamente com a contagem elegível; o total combinado, se exibido, é a soma das duas fontes, claramente rotulada “registros de abordagem”, não pessoas/veículos únicos.

### 5.10 Conversão, autoria e desempenho

- **Conversão abordagem→ocorrência:** não é métrica do MVP. O número de abordagens e o número de ocorrências no mesmo período são contagens independentes; razão ou percentual entre eles não comprova conversão. Reavaliar quando existirem vínculos reais reconciliados em homologação e denominador aprovado.
- **Autoria:** relatório por responsável, se aprovado posteriormente, significa contagem de cadastros por `criado_por`. Não significa participação, atendimento, esforço, qualidade, produtividade ou desempenho. Nome/ranking individual está fora do MVP.
- **Participação/equipe:** não usar `ocorrencia_guardas` como autoria. Não inferir que criador, responsável pela conversão, Guarda de apoio e participante sejam a mesma pessoa.

## 6. Comportamento da interface ligado às métricas

- Aplicação manual dos filtros e ação explícita de atualizar; apresentar período selecionado, filtro de tipo aplicável e horário da última geração em `America/Sao_Paulo`.
- Estados distintos: carregando; consulta concluída sem registros (“Nenhum registro no período”); sem amostra para indicador (“Sem dados suficientes”); falha recuperável (“Não foi possível consultar; tente novamente”). Uma resposta RPC inválida não deve ser convertida em zeros.
- Após trocar de usuário ou encerrar sessão, limpar resultados em memória. Não persistir resultados individuais; o MVP só recebe dados agregados.
- Cada gráfico deve ter título, unidade, legenda/valores acessíveis e alternativa textual. O filtro por tipo não deve aparentar afetar indicadores de abordagem.
- Não oferecer exportação nem lista individual no MVP.

## 7. Casos de validação e critérios de aceite

O dicionário está implementável quando os seguintes testes passam com contas e registros controlados em homologação, sem criar dados de teste no projeto operacional:

1. **Limites e fuso:** um registro no início local do primeiro dia entra; outro exatamente no início do dia seguinte à data final não entra. Intervalos adjacentes não se sobrepõem. Dia/mês/ano são interpretados em `America/Sao_Paulo`.
2. **Filtro/limite:** período corrente inicia no primeiro dia do mês; período máximo de 366 dias é aceito; 367 dias, data inexistente, data futura ou intervalo invertido é rejeitado tanto na interface quanto na RPC.
3. **Contagem e estados:** IDs são contados uma única vez; soma de grupos de estado e totais por tipo/localidade reconcilia com o total. Sincronização nunca é chamada de encerramento.
4. **Comparação:** janela anterior tem igual número de dias e não se sobrepõe; zero anterior resulta em “Sem base percentual”; falha de RPC resulta em “Comparação indisponível”, não zero.
5. **Duração:** início/fim válidos e positivos entram; finalização é usada só quando encerramento não existe; valores nulos, inválidos, iguais ou invertidos são excluídos com contador de cobertura coerente.
6. **Cancelamento/retificação:** estados e datas de evento são exercitados, inclusive registro cancelado inativo, estado sem timestamp e fronteiras do período. As contagens por evento não usam a data de criação como substituta.
7. **Abordagens:** pessoas e veículos reconciliam independentemente; motivo/texto livre e identificadores pessoais não aparecem em nenhuma resposta ou componente do MVP.
8. **Escopo:** Guarda não consegue ampliar o conjunto alterando parâmetros, rota ou chamada RPC; Supervisor/Administrador recebem só o escopo aprovado; perfil inativo e usuário sem sessão não consultam. Testes abrangem a RPC diretamente, não apenas filtros da tela.
9. **Privacidade e agregação:** nenhuma resposta inclui nomes, CPF, RG, placa, fotos, narrativa ou coordenadas precisas. Categorias com menos de cinco registros são agrupadas nas dimensões aprovadas.
10. **Erro e vazio:** consulta bem-sucedida sem registros mostra zero para contagens e estado vazio; denominadores nulos mostram “Sem dados suficientes”; erro de rede/permissão é visível e recuperável, sem ser apresentado como ausência de eventos.

## 8. Bloqueios e dependências para a Fase 2

1. Validar com sessão autenticada em homologação se `gm_ocorrencias_selecionadas` falha pela falta de privilégio `SELECT` em `usuarios`. O projeto cadastrado como homologação estava inativo na inspeção da Fase 0; não usar o projeto operacional para teste de escrita.
2. A autorização proposta — Guarda por autoria, gestores pelo escopo operacional — precisa ser codificada na leitura agregada do servidor. As policies atuais permitem leitura direta ampla e não podem ser usadas como prova de escopo.
3. Conferir no catálogo do schema o vocabulário permitido para estado/sincronização, status de abordagem, fase e localidades controladas; reconciliar a semântica da RPC atual com os rótulos deste dicionário.
4. Exercitar cancelamentos, retificações, datas de evento e vínculos em homologação. O snapshot ativo da Fase 0 não tem amostras para esses casos.
5. A migração geral de RLS permanece para o final. Qualquer necessidade de segurança identificada deve ser apresentada como proposta restrita e não aplicada sem autorização específica.

## Evidência para reconciliação

O módulo legado deve ser usado apenas como referência de comportamento: `bomobile/js/modules/relatorios.js` (filtros e seleções em 402–527; resumo/tendências em 1327–1444 e 1668–1709; duração em 1452–1526; retificações/cancelamentos em 1584–1662; abordagens em 1911–1985) e `bomobile/js/auth.js:784–788`. Os contratos do Novo App e os bloqueios de acesso estão descritos em [`relatorios-fase-0-inventario.md`](./relatorios-fase-0-inventario.md).
