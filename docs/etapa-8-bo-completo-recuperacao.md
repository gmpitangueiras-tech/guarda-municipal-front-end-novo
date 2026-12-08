# Etapa 8 — BO Completo, validação de servidor e recuperação

## Escopo

O BO Completo do frontend React agora usa o mesmo contrato de criação idempotente do BO Rápido. A intenção recebe uma chave UUID estável, o snapshot do formulário é salvo cifrado quando o cofre local está desbloqueado e o retry reutiliza a mesma chave. Assim, uma queda de rede depois da criação, mas antes do recibo, não cria um segundo BO.

O rascunho completo contém formulário, etapa atual, envolvidos, assinaturas, anexos locais e a projeção `serverData`. A restauração aceita BO Rápido e BO Completo, sempre vinculada ao perfil proprietário e ao cofre desbloqueado.

## Fronteira server-side

A migration `20261207213000_occurrence_creation_idempotency.sql` cria a tabela privada `gm_occurrence_private.creation_idempotency_receipts` com RLS habilitado e sem grants de leitura para clientes. A RPC `public.gm_registrar_ocorrencia_idempotente` permanece `SECURITY INVOKER`, chama a validação existente `gm_registrar_ocorrencia` sob o papel autenticado e grava somente um recibo mínimo com hash do payload. A mesma chave com payload diferente é rejeitada como conflito.

A validação de tipo, gravidade, horários, relato, equipe, envolvidos, assinaturas e permissões continua no banco. O frontend apenas antecipa mensagens para reduzir viagens; nunca substitui RLS ou a validação da RPC.

## Anexos e privacidade

Anexos continuam fora da transação principal, em bucket privado, com hash e caminho determinístico. O retry de metadata/upload é seguro e não publica URLs permanentes. Se o BO já foi confirmado, uma falha de anexo permite reenviar somente os pendentes sem registrar outra ocorrência.

## Estados de recuperação

A fila cifrada preserva `queued`, `ambiguous`, `needs_auth`, `needs_input`, `conflict`, `permanent_error` e confirmação por recibo. O sincronizador valida sessão e perfil proprietário antes de reivindicar e antes de enviar. Erros de rede permanecem ambíguos/retry; autenticação pede novo login; payload divergente exige intervenção e nunca é silenciosamente reenviado.

## Validação executada

Foram executados TypeScript (`npx tsc --noEmit`), build Vite (`npm run build`), testes de drafts, testes de sincronização e `git diff --check`. Não foram criados registros de teste no Supabase; a migration criou apenas o contrato privado e suas funções.
