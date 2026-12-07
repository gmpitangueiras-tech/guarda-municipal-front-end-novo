# Etapa 2 — Backend, persistência e segurança (checkpoint)

**Estado:** migrations aplicadas no Supabase ativo; bateria sintética transacional passou; endurecimento das policies e revisão da RLS ainda pendentes.

**Projeto:** `wswezvcxfljzcttpqkch` (`ACTIVE_HEALTHY`). O projeto `homologacao` continua inativo.

**Branch:** `feat/occurrence-rectifications`, checkout local. Nenhum commit, push ou publicação do front-end foi feito.

## 1. Mudanças aplicadas no Supabase ativo

1. `20261207080000_occurrence_retifications_secure_rpcs`: atualiza `gm_approve_occurrence_retification(uuid)` para impedir autorrevisão; cria `gm_request_occurrence_retification(uuid, text, jsonb)` e `gm_reject_occurrence_retification(uuid, text)`. As três funções são `SECURITY DEFINER`, têm `search_path` vazio, owner `postgres` e `EXECUTE` concedido somente a `authenticated` (além do owner).
2. `20261207081000_qualify_occurrence_number_trigger`: corrige o trigger legado `gerar_numero_ocorrencia()` para também usar `search_path` vazio e referenciar `public.ocorrencias` explicitamente, preservando a lógica de numeração.

A primeira rodada de integração detectou que a RPC nova falhava na inserção da proposta porque o trigger de numeração dependia do `search_path` herdado. A rodada foi abortada e os marcadores sintéticos foram verificados com contagem zero. O hotfix acima foi aplicado com autorização específica; a definição instalada foi conferida antes de repetir os testes.

## 2. Testes de integração executados

Os testes foram feitos no projeto ativo somente com perfis de Auth/Guarda/Supervisor, ocorrências, equipes e envolvidos **sintéticos**, dentro de uma transação explícita que terminou em `ROLLBACK`. Nenhum BO real foi consultado ou alterado. Ao fim, consultas filtradas pelos marcadores de teste retornaram zero contas, perfis, ocorrências e envolvidos persistidos.

Resultado: **PASS** para os casos abaixo:

- ACL/execução como `authenticated`, simulação de `auth.uid()` e rejeição de solicitação feita por perfil Supervisor;
- rejeição de campo fora da whitelist;
- solicitação por Guarda ativo participante da equipe;
- cópia atômica dos envolvidos e preservação do original enquanto o pedido está pendente;
- bloqueio de segunda solicitação pendente para o mesmo original;
- aprovação por Supervisor diferente do solicitante, com versão original inativada e proposta ativa;
- rejeição de motivo curto, rejeição válida e preservação do original;
- bloqueio de autorrevisão em proposta legada sintética;
- conflito de operação sobre proposta terminal;
- rollback forçado depois de o RPC criar a proposta e copiar envolvidos: nem proposta nem cópia permaneceram na subtransação.

As tentativas anteriores foram integralmente revertidas: a primeira parou por limite de tamanho de CPF sintético; a segunda revelou a incompatibilidade de `search_path` descrita acima. Contagens posteriores confirmaram ausência dos marcadores em ambos os casos.

## 3. Limites dos testes

- Não foram executados testes concorrentes de duas solicitações ou aprovação versus rejeição.
- Os triggers de auditoria e notificação existentes escrevem em tabelas do próprio banco; as chamadas observadas ocorreram dentro de transações revertidas. O teste não validou entrega de notificações após commit nem duplicidade em produção.
- Os testes comprovam o caminho das novas RPCs, não a segurança de chamadas REST diretas nem o escopo geral de leitura.
- Não foram usados usuários reais, BOs reais, anexos ou assinaturas; nenhuma fixture permaneceu persistida.

## 4. Bloqueios de segurança e compatibilidade ainda abertos

- Esta migration **não substitui as policies existentes**. INSERT direto de proposta e UPDATE direto de decisão continuam sujeitos aos caminhos legados, portanto ainda podem contornar as validações novas. As RPCs só protegem clientes que as invocarem.
- As policies de leitura de `ocorrencias`, `envolvidos`, `anexos` e `ocorrencia_guardas` continuam amplas para perfis ativos. Essa pendência é bloqueio de publicação e não pode ser compensada apenas pela interface React.
- O BO Mobile ainda usa caminhos diretos em partes do fluxo. Antes de fechar esses caminhos, migrar e validar sua compatibilidade com as RPCs; manter a assinatura antiga de aprovação reduz ruptura, mas não substitui esse rollout coordenado.
- O hotfix corrige o trigger global de geração de número para funcionar com `search_path` vazio. A lógica de numeração foi preservada, mas este trigger compartilhado deve permanecer no escopo dos testes de regressão do BO Mobile.
- Não houve commit/push, publicação do novo front-end, alteração de policies/RLS ou reativação do projeto `homologacao`.

## 5. Próximos passos recomendados

1. Adaptar o BO Mobile para solicitar/rejeitar pelas novas RPCs e testar compatibilidade, preservando deep-links e notificações sem duplicação.
2. Planejar hardening aditivo das policies de INSERT/UPDATE direto depois que os dois clientes estiverem compatíveis.
3. Definir e validar a RLS de leitura para ocorrência, envolvidos, anexos e equipe; manter publicação bloqueada até haver prova de autorização por perfil.
4. Executar testes de concorrência, triggers/notificações e regressão de numeração em ambiente descartável/homologação quando disponível; `homologacao` está atualmente inativo.
5. Depois dessas etapas, revisar os fluxos React, integração, build e rollout.
