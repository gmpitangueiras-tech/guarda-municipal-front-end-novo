-- O trigger gm_notify_new_approach() emite nova_abordagem para os demais GMs.
-- A constraint anterior aceitava apenas o aviso específico ao GM de apoio.
begin;

alter table public.notificacoes
  drop constraint if exists notificacoes_tipo_check;

alter table public.notificacoes
  add constraint notificacoes_tipo_check
  check (tipo in (
    'nova_ocorrencia',
    'nova_abordagem',
    'nova_abordagem_apoio',
    'retificacao_pendente',
    'retificacao_aprovada',
    'retificacao_rejeitada',
    'sistema'
  ));

comment on constraint notificacoes_tipo_check on public.notificacoes is
  'Tipos válidos de notificação operacional e de sistema, incluindo nova abordagem e apoio.';

commit;
