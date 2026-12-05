-- Corrige a constraint usada por gm_notify_new_approach() ao notificar o GM de apoio.
-- O trigger já emite `nova_abordagem_apoio`; o CHECK não aceitava esse valor e
-- fazia o INSERT da própria abordagem falhar.

BEGIN;

ALTER TABLE public.notificacoes
  DROP CONSTRAINT IF EXISTS notificacoes_tipo_check;

ALTER TABLE public.notificacoes
  ADD CONSTRAINT notificacoes_tipo_check
  CHECK (tipo IN (
    'nova_ocorrencia',
    'nova_abordagem_apoio',
    'retificacao_pendente',
    'retificacao_aprovada',
    'retificacao_rejeitada',
    'sistema'
  ));

COMMENT ON CONSTRAINT notificacoes_tipo_check ON public.notificacoes IS
  'Tipos válidos de notificação operacional e de sistema, incluindo apoio em nova abordagem.';

COMMIT;
