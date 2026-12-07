# Etapa 4 — Jornada do solicitante (checkpoint)

**Estado:** fluxo do solicitante implementado localmente e validado por testes, TypeScript e build. Não houve alteração no Supabase nesta etapa. A jornada de decisão Supervisor/Admin permanece fora do escopo desta etapa.

**Projeto Supabase de etapas anteriores:** `wswezvcxfljzcttpqkch`. A implementação local usa as RPCs de readiness, criação idempotente e listagem `mine` já aplicadas e verificadas no checkpoint da Etapa 3.

**Repositório:** `/home/ubuntu/review-gm/frontend`, branch `feat/occurrence-rectifications`. Não houve commit, push nem publicação.

## Jornada implementada

- Rota hash `#/retificacoes` para “Minhas retificações” e `#/retificacoes/nova?ocorrencia=<UUID>&numero=<rótulo>` para iniciar a partir do detalhe de um BO.
- Acesso ao histórico pelo menu “Mais” e CTA no detalhe do BO somente para perfil Guarda ativo. Essa condição controla apresentação, não substitui a autorização server-side. A rota direta também apresenta bloqueio para perfis diferentes.
- Ao iniciar, a tela chama `gm_occurrence_retification_readiness`; elegibilidade, estado pendente e resumo próprio são definidos pela RPC. BO inelegível, Guarda sem autorização ou solicitação pendente não recebe formulário.
- Formulário limitado à whitelist `EDITABLE_RETIFICATION_FIELDS`, com justificativa mínima de 10 caracteres, campos repetidos bloqueados e opção explícita para solicitar remoção de um valor. Não envia envolvidos; a RPC os preserva/clona no servidor.
- Etapa de revisão antes do envio, feedback de indisponibilidade offline, recibo de protocolo/versão e apresentação segura de erro. A chave UUID de idempotência é reutilizada em retry sem mudança no formulário e regenerada quando os dados editáveis mudam.
- Histórico pessoal carregado pela RPC `mine`, com paginação por cursor e apresentação de situação, versão, trecho de justificativa e motivo de rejeição, sem consulta direta a tabelas.

## Decisão de prefill e privacidade

O DTO de `loadOccurrenceDetail` inclui dados pessoais e arrays sensíveis do BO. Ele não foi utilizado para preencher o formulário do solicitante: o adaptador dessa jornada não oferece uma projeção estreita de valores atuais de todos os campos, e usar o DTO amplo ampliaria o escopo de leitura desnecessariamente. Assim, o formulário solicita que o Guarda informe os valores corrigidos sem pré-preenchimento. Se o produto exigir exibição dos valores atuais, a próxima mudança deve ser uma RPC/projeção server-side mínima com autorização e campos explicitamente aprovados, não uma leitura direta ou a reutilização automática do DTO amplo.

## Arquivos principais

- `client/src/pages/OccurrenceRetifications.tsx` e `OccurrenceRetifications.css`: tela de criação, revisão, recibo e histórico.
- `client/src/lib/occurrenceRetificationsJourney.ts`: gate de apresentação e helpers de rota, cobertos por testes.
- `client/src/pages/Occurrences.tsx`, `client/src/App.tsx`, `client/src/components/AuthenticatedAppShell.tsx`, `client/src/components/DashboardBottomNav.tsx` e `client/src/index.css`: integração do CTA, rota autenticada e menu.
- `client/src/lib/occurrenceRetificationsJourney.test.js`: regressões do gate de perfil, rota e UUID inválido.

## Validações locais

- `npm run test:retifications`: **26 testes passaram**, sem falhas.
- `npx tsc --noEmit`: **passou**.
- `npm run build`: **passou**. Vite ainda reporta chunk principal acima de 500 kB; é um aviso de otimização, não falha de compilação.
- `git diff --check`: **passou**.
- Não foi realizado smoke test visual interativo nesta sessão; a validação foi automatizada por testes, typecheck e build.

Uma revisão estática independente apontou corrida entre paginação e atualização e risco de anexar páginas duplicadas após cliques rápidos. A lista agora mantém token de revisão e request ativo; refresh invalida respostas obsoletas, a paginação simultânea é bloqueada e a junção de itens elimina IDs repetidos. Testes, TypeScript e build foram repetidos depois dessa correção; a revisão não operou o Supabase nem executou smoke test de navegador.

## Pendências e alertas

1. O fluxo Supervisor/Admin de fila, diff, aprovação/rejeição e notificações ainda não está integrado nesta etapa.
2. A tela não faz prefill dos valores atuais. Avaliar a RPC/projeção estreita descrita acima somente se essa decisão de produto for necessária.
3. A Etapa 3 registrou alertas de segurança gerais ainda abertos: a view `public.ocorrencias_estado` reportada como `SECURITY DEFINER`, avisos de funções/search_path, proteção contra senhas comprometidas e hardening geral de RLS do BO. Esta UI não altera nem resolve esses alertas; consultar o checkpoint `occurrence-retifications-data-stage3.md`.
4. Continuam recomendados testes concorrentes da idempotência e validação manual com conta sintética em ambiente adequado antes de conectar/publicar a jornada.

**Próximo passo sugerido:** implementar a jornada de revisão do Supervisor/Admin e, em seguida, executar revisão de segurança/compatibilidade e smoke tests com fixtures sintéticas antes de qualquer publicação. Nenhuma publicação foi autorizada ou executada.
