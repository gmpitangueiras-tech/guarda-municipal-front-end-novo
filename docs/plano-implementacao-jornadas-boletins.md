# Plano executável: jornadas guiadas para Boletins Rápido e Completo

## 1. Objetivo

Transformar os Boletins de Ocorrência Rápido e Completo em jornadas guiadas, contextuais e progressivas, seguindo o padrão validado na nova abordagem.

O guarda deve começar descrevendo o atendimento. O sistema deve criar o rascunho imediatamente, salvar cada resposta, decidir quais perguntas são necessárias e apresentar uma pergunta por vez.

O fluxo legado de BO Mobile deve continuar disponível durante toda a implantação.

## 2. Resultado esperado

Ao final da implementação, o sistema deverá permitir:

- iniciar um BO Rápido ou Completo sem preencher uma tela extensa;
- criar o rascunho no primeiro passo;
- salvar respostas automaticamente no servidor;
- adaptar as perguntas ao tipo de ocorrência e às respostas anteriores;
- solicitar GM responsável e GM de apoio antes da finalização;
- manter anexos privados;
- revisar, finalizar, imprimir e gerar PDF;
- retificar o boletim depois da finalização;
- converter um BO Rápido em Completo sem perder o histórico;
- preservar RLS, auditoria, idempotência e o fluxo legado de BO Mobile.

## 3. Regras que não podem ser quebradas

1. Nenhum rascunho pode ser criado sem usuário autenticado e perfil ativo.
2. O GM de apoio é obrigatório, deve estar ativo, ter perfil permitido e ser diferente do responsável.
3. O backend deve repetir todas as validações críticas feitas pela interface.
4. Cada criação deve ser idempotente.
5. Anexos continuam privados e sujeitos às políticas atuais de Storage e RLS.
6. O usuário só pode consultar e alterar registros permitidos pelas políticas existentes.
7. Toda mudança relevante deve continuar auditável.
8. O fluxo legado de BO Mobile não deve ser removido, renomeado ou alterado sem teste de regressão.
9. Dados de teste criados no Supabase ativo devem ser removidos ao final da validação.
10. O sistema não deve inventar classificação jurídica automática sem confirmação do guarda.

## 4. Arquitetura recomendada

Reutilizar o padrão da jornada de abordagem em vez de criar dois formulários independentes.

### 4.1 Componentes principais

Criar ou adaptar os seguintes módulos:

- `OccurrenceJourneyEntry`: entrada contextual do BO.
- `OccurrenceJourneyEngine`: motor de etapas, regras e transições.
- `OccurrenceGuidedForm`: renderizador da pergunta atual.
- `occurrenceJourneyContracts`: tipos de contexto, etapas, respostas e estado.
- `occurrenceJourneyCopy`: textos amigáveis e específicos por tipo.
- `occurrenceJourneyApi`: fronteira única com Supabase.
- `occurrenceJourneyRules`: regras puras para decidir próximas etapas.
- `OccurrenceReview`: resumo final antes da conclusão.
- `OccurrenceCompletion`: confirmação, links de consulta, PDF e impressão.

O motor deve ser orientado por dados. Cada etapa deve possuir identificador estável, pergunta, tipo de resposta, validação, dependências e próxima transição.

### 4.2 Estado mínimo do rascunho

O estado do rascunho deve conter pelo menos:

- `occurrence_id`;
- `mode`: `rapido` ou `completo`;
- `current_step`;
- `answers` ou campos normalizados equivalentes;
- `context_snapshot`;
- `responsavel_id`;
- `guarda_apoio_id`;
- `status`: rascunho, pronto para revisão, finalizado, cancelado ou retificado;
- `version` ou controle de concorrência;
- `idempotency_key`;
- timestamps de criação, atualização e finalização.

Não substituir campos normalizados existentes por um JSON genérico sem avaliar consultas, relatórios, PDF, RLS e compatibilidade legada.

## 5. Fase 0 — entendimento e inventário

### Tarefas

1. Mapear as tabelas atuais de ocorrências, envolvidos, veículos, anexos, fases, notificações, auditoria e retificações.
2. Mapear as RPCs existentes e seus contratos.
3. Mapear os formulários de BO Rápido, Completo e BO Mobile.
4. Identificar quais campos já são obrigatórios no backend.
5. Identificar triggers, constraints, policies e funções de notificação.
6. Registrar quais telas e relatórios consomem cada campo.
7. Criar uma matriz de compatibilidade entre campos legados e respostas guiadas.
8. Não alterar código nesta fase.

### Critério de aceite

Existe um documento de inventário com tabela, campo, finalidade, origem, obrigatoriedade, política RLS, consumidor e risco de alteração.

## 6. Fase 1 — desenho da jornada

Criar uma máquina de estados para cada modo.

### 6.1 Entrada comum

Perguntas iniciais:

1. “O que aconteceu?”
2. “Onde aconteceu?”
3. “Quando aconteceu?”
4. “Como você quer registrar esta situação?” — Rápido ou Completo.
5. “Quem será o GM responsável?”
6. “Quem vai estar com você?”

O sistema deve criar o rascunho assim que houver contexto mínimo suficiente, sem aguardar o preenchimento de todos os campos.

### 6.2 Jornada Rápida

Etapas sugeridas:

1. tipo ou natureza sugerida do atendimento;
2. descrição curta do fato;
3. data e hora;
4. local;
5. pessoas envolvidas, se houver;
6. veículo envolvido, se houver;
7. providência tomada;
8. GM responsável;
9. GM de apoio;
10. anexos privados;
11. revisão;
12. finalização.

O Rápido deve permitir finalizar com o mínimo operacional definido pelo backend. Campos complementares devem ficar marcados como pendentes, nunca ser preenchidos com valores fictícios.

### 6.3 Jornada Completa

Etapas sugeridas:

1. triagem do fato;
2. natureza do atendimento;
3. data, hora e local;
4. descrição cronológica;
5. envolvidos e papéis;
6. identificação detalhada de cada pessoa;
7. veículos relacionados;
8. vítimas, autores, comunicantes e testemunhas;
9. objetos, danos ou apreensões;
10. providências e encaminhamentos;
11. órgãos acionados;
12. declarações ou observações;
13. GM responsável;
14. GM de apoio;
15. anexos privados;
16. revisão;
17. finalização.

O sistema deve ocultar etapas sem relevância. Exemplo: se não houver veículo, não mostrar perguntas de placa, marca ou condutor.

### Critério de aceite

Cada etapa possui identificador, pergunta em linguagem natural, campo persistido, validação, condição de exibição e transição seguinte.

## 7. Fase 2 — contratos de backend

### Tarefas

1. Criar migration versionada para o estado da jornada.
2. Criar ou adaptar RPC idempotente para iniciar rascunho.
3. Validar servidor responsável, apoio, modo, contexto e chave de idempotência.
4. Criar RPC de autosave por etapa ou um contrato seguro para atualização parcial.
5. Impedir alteração de campos protegidos por cliente não autorizado.
6. Criar RPC de finalização que valide campos mínimos conforme o modo.
7. Preservar funções de PDF, consulta, retificação e conversão.
8. Atualizar notificações e constraints em conjunto com os triggers reais.
9. Garantir que falhas de notificação não deixem o rascunho em estado inconsistente.
10. Registrar auditoria de criação, atualização, finalização e conversão.

### Contratos sugeridos

`gm_start_occurrence_draft(p_mode, p_context, p_idempotency_key)` deve retornar `occurrence_id`, `mode` e `status`.

`gm_save_occurrence_journey_step(p_occurrence_id, p_step_id, p_payload, p_version)` deve retornar a nova versão e o status do autosave.

`gm_finalize_occurrence(p_occurrence_id, p_confirmation)` deve validar o contrato completo no servidor e retornar status, número do BO e timestamps.

Não assumir nomes de colunas antes de consultar o schema real. Reutilizar funções existentes quando a compatibilidade estiver comprovada.

### Critério de aceite

Testes SQL cobrem usuário inativo, apoio nulo, apoio igual ao responsável, apoio inativo, modo inválido, payload inválido, repetição idempotente, concorrência e finalização incompleta.

## 8. Fase 3 — cópia e regras de decisão

### Tarefas

1. Criar textos específicos para Rápido e Completo.
2. Evitar mensagens genéricas como “identificação” quando o contexto for pessoa, veículo ou ocorrência.
3. Separar sugestão automática de decisão final do guarda.
4. Criar regras puras e testáveis para:
   - exibir ou ocultar etapas;
   - migrar Rápido para Completo;
   - exigir complementação;
   - marcar pendências;
   - impedir finalização.
5. Garantir que uma troca de modo não mantenha estado de outro modo.

### Critério de aceite

A mesma situação produz a mesma sequência de etapas em testes determinísticos, sem depender de chamadas ao Supabase ou do DOM.

## 9. Fase 4 — implementação do BO Rápido

### Tarefas

1. Criar a entrada contextual.
2. Exibir claramente “Boletim rápido”.
3. Criar o rascunho no primeiro avanço válido.
4. Implementar uma pergunta por vez.
5. Implementar autosave com indicador de estado:
   - aguardando resposta;
   - salvando;
   - salvo no servidor;
   - alteração pendente;
   - erro recuperável.
6. Implementar responsáveis e apoio antes da revisão.
7. Implementar anexos privados.
8. Implementar revisão e finalização.
9. Manter opção “Salvar e sair”.
10. Permitir retomar rascunho sem perder a etapa atual.

### Critério de aceite

Um guarda consegue criar, sair, retomar, concluir e consultar um BO Rápido sem acessar um formulário tradicional.

## 10. Fase 5 — implementação do BO Completo

### Tarefas

1. Reutilizar o motor do Rápido.
2. Adicionar etapas condicionais para pessoas, veículos, testemunhas, objetos, danos e encaminhamentos.
3. Permitir múltiplos envolvidos com papel explícito.
4. Permitir voltar a uma etapa sem apagar respostas posteriores sem aviso.
5. Ao alterar uma resposta que muda a árvore, mostrar quais etapas serão reavaliadas.
6. Manter campos já preenchidos e marcar dados incompatíveis para revisão.
7. Criar revisão agrupada por fato, envolvidos, providências e equipe.
8. Implementar finalização com validação completa.

### Critério de aceite

O Completo não mostra etapas irrelevantes, não perde respostas ao navegar e gera os mesmos dados necessários pelo fluxo tradicional.

## 11. Fase 6 — conversão Rápido para Completo

### Regras

1. O BO Rápido finalizado deve poder ser complementado, conforme regra de negócio aprovada.
2. A conversão deve criar uma nova versão ou registrar uma operação auditável, nunca sobrescrever silenciosamente o original.
3. O original deve continuar consultável.
4. Campos já preenchidos devem ser reaproveitados.
5. O sistema deve indicar o que ainda falta no Completo.
6. O PDF anterior deve permanecer associado à versão correta.

### Critério de aceite

A conversão preserva o original, cria trilha de auditoria e permite finalizar o Completo sem duplicar envolvidos ou anexos.

## 12. Fase 7 — PDFs, consulta e legado

### Tarefas

1. Atualizar o gerador de PDF para os campos preenchidos pela jornada.
2. Diferenciar documento Rápido, Completo e versões retificadas.
3. Testar impressão e download.
4. Testar consulta por número, data, pessoa, veículo e status.
5. Executar regressão no BO Mobile legado.
6. Testar conversão em ocorrência quando aplicável.
7. Testar retificação e aprovação da retificação.

### Critério de aceite

Nenhum relatório, consulta, PDF, retificação ou fluxo legado perde dados ou quebra por causa da jornada guiada.

## 13. Fase 8 — segurança e observabilidade

### Tarefas

1. Revisar RLS em cada tabela nova ou alterada.
2. Revisar `security definer`, `search_path` e grants das RPCs.
3. Testar acesso cruzado entre usuários.
4. Testar anexos privados com usuário sem permissão.
5. Registrar erros de autosave sem expor dados sensíveis no console.
6. Adicionar logs técnicos sem CPF, RG, endereço completo ou conteúdo de anexos.
7. Criar alertas ou consultas de diagnóstico para rascunhos presos, falhas de autosave e notificações rejeitadas.

### Critério de aceite

Os testes de autorização não permitem leitura, alteração, download ou finalização fora do escopo do usuário.

## 14. Fase 9 — testes automatizados

Criar testes para:

- contratos de cópia;
- regras de transição;
- ocultação de etapas;
- troca Rápido/Completo;
- autosave e debounce;
- retry sem duplicação;
- retomada de rascunho;
- finalização incompleta;
- responsável e apoio;
- anexos privados;
- PDF;
- retificação;
- conversão;
- BO Mobile legado.

Comandos mínimos antes de cada commit:

```bash
npm test
npx tsc --noEmit
npm run build
git diff --check
```

## 15. Fase 10 — teste manual no Supabase ativo

Usar somente identificadores explicitamente marcados como teste.

### Roteiro

1. Criar um BO Rápido de pessoa.
2. Retomar o rascunho.
3. Finalizar e conferir PDF.
4. Criar um BO Completo com veículo e pessoa.
5. Testar uma etapa condicional.
6. Testar anexo privado, se autorizado.
7. Capturar UUIDs exatos.
8. Confirmar usuário, equipe, status e campos persistidos.
9. Testar consulta e retificação, se o cenário permitir.
10. Remover somente os registros, anexos, notificações, recibos e dependências criados pelo teste.
11. Verificar que os UUIDs e dedupe keys não existem mais.

Não deixar nomes, placas, endereços, anexos ou notificações fictícios no banco ativo.

## 16. Fase 11 — entrega e publicação

1. Trabalhar em branch própria.
2. Fazer commits pequenos e objetivos.
3. Aplicar migrations no ambiente correto.
4. Rodar validações automatizadas.
5. Atualizar o Pull Request com riscos, migrations e resultado dos testes.
6. Publicar no Pages somente após build aprovado.
7. Limpar cache e service worker ao validar uma nova versão.
8. Confirmar que a URL publicada está servindo o bundle novo.
9. Não fazer merge automático sem autorização explícita.

## 17. Critérios de aceite final

A implementação só deve ser considerada concluída quando:

- BO Rápido e Completo usam jornadas guiadas;
- o rascunho é criado cedo e salvo automaticamente;
- o apoio é obrigatório e validado no servidor;
- perguntas irrelevantes são ocultadas;
- a conversão Rápido/Completo é auditável;
- PDFs, consulta, retificação, anexos e ocorrência continuam funcionando;
- BO Mobile legado passa na regressão;
- RLS e auditoria passam nos testes;
- build, TypeScript e testes passam;
- o teste manual no Supabase foi revertido integralmente;
- o PR contém a descrição das mudanças e evidências de validação.

## 18. Instrução final para o agente executor

Não implemente todas as fases de uma vez. Execute uma fase por vez, registre o resultado, rode os testes e pare para revisão quando uma migration alterar dados, RLS, triggers, notificações ou contratos públicos. Antes de criar novos campos, consulte o schema real. Antes de remover qualquer fluxo, prove que o fluxo legado possui substituto testado e autorização explícita para remoção.
