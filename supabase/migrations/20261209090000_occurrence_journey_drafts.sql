-- Fase 2 — contrato server-side dos drafts da jornada guiada de boletins.
-- Aditiva: não altera a tabela de ocorrências, não cria placeholders e não substitui as RPCs legadas.

begin;

create schema if not exists gm_occurrence_private;

create table if not exists gm_occurrence_private.journey_drafts (
  id uuid primary key default gen_random_uuid(),
  actor_profile_id uuid not null references public.usuarios(id),
  mode text not null check (mode in ('rapido', 'completo')),
  current_step text not null check (length(btrim(current_step)) between 1 and 64),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  version integer not null default 0 check (version >= 0),
  request_hash text not null,
  idempotency_key uuid not null,
  status text not null default 'rascunho' check (status in ('rascunho', 'pronto_para_revisao', 'finalizado', 'cancelado', 'retificado')),
  occurrence_id uuid null references public.ocorrencias(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz null,
  unique (actor_profile_id, idempotency_key)
);

create index if not exists journey_drafts_actor_updated_idx
  on gm_occurrence_private.journey_drafts (actor_profile_id, updated_at desc);

create index if not exists journey_drafts_occurrence_idx
  on gm_occurrence_private.journey_drafts (occurrence_id)
  where occurrence_id is not null;

alter table gm_occurrence_private.journey_drafts enable row level security;
revoke all on schema gm_occurrence_private from public, anon, authenticated;
revoke all on table gm_occurrence_private.journey_drafts from public, anon, authenticated, service_role;

create or replace function public.gm_start_occurrence_journey_draft(
  p_mode text,
  p_idempotency_key uuid,
  p_initial_answers jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.gm_current_profile_id();
  v_mode text := lower(btrim(coalesce(p_mode, '')));
  v_hash text := md5(coalesce(p_mode, '') || '|' || coalesce(p_initial_answers, '{}'::jsonb)::text);
  v_existing gm_occurrence_private.journey_drafts%rowtype;
  v_draft gm_occurrence_private.journey_drafts%rowtype;
begin
  if v_actor is null or not public.gm_is_active_profile() then
    raise exception 'profile_inactive' using errcode = '42501';
  end if;
  if v_mode not in ('rapido', 'completo') or p_idempotency_key is null then
    raise exception 'invalid_draft_payload' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_initial_answers, '{}'::jsonb)) <> 'object' then
    raise exception 'invalid_draft_payload' using errcode = '22023';
  end if;
  if pg_column_size(coalesce(p_initial_answers, '{}'::jsonb)) > 262144 then
    raise exception 'draft_payload_too_large' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_object_keys(coalesce(p_initial_answers, '{}'::jsonb)) as item(key)
    where item.key not in (
      'tipo_atendimento', 'tipo_ocorrencia', 'gravidade', 'relato', 'inicio', 'fim',
      'local', 'bairro', 'referencia', 'tem_envolvidos', 'envolvidos', 'tem_veiculo',
      'veiculos', 'tem_objetos_ou_danos', 'objetos_ou_danos', 'providencia',
      'tem_encaminhamento', 'encaminhamento', 'orgao_encaminhado', 'responsavel_id',
      'apoio_id', 'anexos'
    )
  ) then
    raise exception 'journey_answer_not_allowed' using errcode = '22023';
  end if;

  select * into v_existing
  from gm_occurrence_private.journey_drafts d
  where d.actor_profile_id = v_actor and d.idempotency_key = p_idempotency_key
  for update;

  if found then
    if v_existing.request_hash <> v_hash or v_existing.mode <> v_mode then
      raise exception 'idempotency_key_reused' using errcode = '22023';
    end if;
    return jsonb_build_object(
      'draft_id', v_existing.id,
      'occurrence_id', v_existing.occurrence_id,
      'mode', v_existing.mode,
      'current_step', v_existing.current_step,
      'version', v_existing.version,
      'status', v_existing.status,
      'answers', v_existing.answers,
      'updated_at', v_existing.updated_at,
      'replayed', true
    );
  end if;

  insert into gm_occurrence_private.journey_drafts (
    actor_profile_id, mode, current_step, answers, version, request_hash, idempotency_key
  ) values (
    v_actor, v_mode, 'triagem', coalesce(p_initial_answers, '{}'::jsonb), 0, v_hash, p_idempotency_key
  ) returning * into v_draft;

  return jsonb_build_object(
    'draft_id', v_draft.id,
    'occurrence_id', null,
    'mode', v_draft.mode,
    'current_step', v_draft.current_step,
    'version', v_draft.version,
    'status', v_draft.status,
    'answers', v_draft.answers,
    'updated_at', v_draft.updated_at,
    'replayed', false
  );
end;
$$;

revoke all on function public.gm_start_occurrence_journey_draft(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.gm_start_occurrence_journey_draft(text, uuid, jsonb) to authenticated;

create or replace function public.gm_save_occurrence_journey_step(
  p_draft_id uuid,
  p_step_id text,
  p_answers_patch jsonb,
  p_expected_version integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.gm_current_profile_id();
  v_draft gm_occurrence_private.journey_drafts%rowtype;
  v_step text := lower(btrim(coalesce(p_step_id, '')));
  v_next_version integer;
begin
  if v_actor is null or not public.gm_is_active_profile() then
    raise exception 'profile_inactive' using errcode = '42501';
  end if;
  if p_draft_id is null or p_expected_version is null or p_expected_version < 0 then
    raise exception 'invalid_draft_payload' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_answers_patch, '{}'::jsonb)) <> 'object' then
    raise exception 'invalid_draft_payload' using errcode = '22023';
  end if;
  if pg_column_size(coalesce(p_answers_patch, '{}'::jsonb)) > 262144 then
    raise exception 'draft_payload_too_large' using errcode = '22023';
  end if;

  select * into v_draft
  from gm_occurrence_private.journey_drafts d
  where d.id = p_draft_id and d.actor_profile_id = v_actor
  for update;
  if not found then
    raise exception 'draft_not_found' using errcode = 'P0002';
  end if;
  if v_draft.status not in ('rascunho', 'pronto_para_revisao') then
    raise exception 'draft_not_editable' using errcode = '42501';
  end if;
  if v_draft.version <> p_expected_version then
    raise exception 'draft_version_conflict' using errcode = '40001';
  end if;

  if v_step not in ('triagem', 'natureza', 'relato_curto', 'quando', 'onde', 'envolvidos', 'detalhar_envolvidos', 'veiculos', 'objetos_danos', 'providencias', 'encaminhamento', 'equipe', 'anexos', 'revisao') then
    raise exception 'journey_step_not_allowed' using errcode = '22023';
  end if;
  if v_draft.mode = 'rapido' and v_step in ('detalhar_envolvidos', 'objetos_danos', 'encaminhamento') then
    raise exception 'journey_step_not_allowed' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_object_keys(coalesce(p_answers_patch, '{}'::jsonb)) as item(key)
    where item.key not in (
      'tipo_atendimento', 'tipo_ocorrencia', 'gravidade', 'relato', 'inicio', 'fim',
      'local', 'bairro', 'referencia', 'tem_envolvidos', 'envolvidos', 'tem_veiculo',
      'veiculos', 'tem_objetos_ou_danos', 'objetos_ou_danos', 'providencia',
      'tem_encaminhamento', 'encaminhamento', 'orgao_encaminhado', 'responsavel_id',
      'apoio_id', 'anexos'
    )
  ) then
    raise exception 'journey_answer_not_allowed' using errcode = '22023';
  end if;

  v_next_version := v_draft.version + 1;
  update gm_occurrence_private.journey_drafts
  set answers = v_draft.answers || coalesce(p_answers_patch, '{}'::jsonb),
      current_step = v_step,
      version = v_next_version,
      status = case when v_step = 'revisao' then 'pronto_para_revisao' else 'rascunho' end,
      updated_at = now()
  where id = v_draft.id;

  return jsonb_build_object(
    'draft_id', v_draft.id,
    'occurrence_id', v_draft.occurrence_id,
    'mode', v_draft.mode,
    'current_step', v_step,
    'version', v_next_version,
    'status', case when v_step = 'revisao' then 'pronto_para_revisao' else 'rascunho' end,
    'updated_at', now()
  );
end;
$$;

revoke all on function public.gm_save_occurrence_journey_step(uuid, text, jsonb, integer) from public, anon, authenticated;
grant execute on function public.gm_save_occurrence_journey_step(uuid, text, jsonb, integer) to authenticated;

create or replace function public.gm_get_occurrence_journey_draft(p_draft_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.gm_current_profile_id();
  v_draft gm_occurrence_private.journey_drafts%rowtype;
begin
  if v_actor is null or not public.gm_is_active_profile() then
    raise exception 'profile_inactive' using errcode = '42501';
  end if;
  select * into v_draft
  from gm_occurrence_private.journey_drafts d
  where d.id = p_draft_id and d.actor_profile_id = v_actor;
  if not found then
    raise exception 'draft_not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'draft_id', v_draft.id,
    'occurrence_id', v_draft.occurrence_id,
    'mode', v_draft.mode,
    'current_step', v_draft.current_step,
    'version', v_draft.version,
    'status', v_draft.status,
    'answers', v_draft.answers,
    'created_at', v_draft.created_at,
    'updated_at', v_draft.updated_at,
    'finished_at', v_draft.finished_at
  );
end;
$$;

revoke all on function public.gm_get_occurrence_journey_draft(uuid) from public, anon, authenticated;
grant execute on function public.gm_get_occurrence_journey_draft(uuid) to authenticated;

create or replace function public.gm_validate_occurrence_journey_ready(
  p_draft_id uuid,
  p_expected_version integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.gm_current_profile_id();
  v_draft gm_occurrence_private.journey_drafts%rowtype;
  v_answers jsonb;
  v_missing text[] := array[]::text[];
  v_responsavel uuid;
  v_apoio uuid;
begin
  if v_actor is null or not public.gm_is_active_profile() then
    raise exception 'profile_inactive' using errcode = '42501';
  end if;
  select * into v_draft
  from gm_occurrence_private.journey_drafts d
  where d.id = p_draft_id and d.actor_profile_id = v_actor
  for update;
  if not found then raise exception 'draft_not_found' using errcode = 'P0002'; end if;
  if v_draft.version <> p_expected_version then raise exception 'draft_version_conflict' using errcode = '40001'; end if;
  if v_draft.status not in ('rascunho', 'pronto_para_revisao') then raise exception 'draft_not_editable' using errcode = '42501'; end if;

  v_answers := v_draft.answers;
  if nullif(btrim(coalesce(v_answers->>'tipo_ocorrencia', '')), '') is null then v_missing := array_append(v_missing, 'tipo_ocorrencia'); end if;
  if nullif(btrim(coalesce(v_answers->>'gravidade', '')), '') not in ('baixa', 'media', 'alta', 'critica') then v_missing := array_append(v_missing, 'gravidade'); end if;
  if nullif(btrim(coalesce(v_answers->>'relato', '')), '') is null then v_missing := array_append(v_missing, 'relato'); end if;
  if length(btrim(coalesce(v_answers->>'relato', ''))) < 10 then v_missing := array_append(v_missing, 'relato_minimo'); end if;
  if nullif(btrim(coalesce(v_answers->>'inicio', '')), '') is null then v_missing := array_append(v_missing, 'inicio'); end if;
  if nullif(btrim(coalesce(v_answers->>'local', '')), '') is null then v_missing := array_append(v_missing, 'local'); end if;
  if nullif(btrim(coalesce(v_answers->>'responsavel_id', '')), '') is null then v_missing := array_append(v_missing, 'responsavel_id'); end if;
  if nullif(btrim(coalesce(v_answers->>'apoio_id', '')), '') is null then v_missing := array_append(v_missing, 'apoio_id'); end if;
  if v_draft.mode = 'completo' and nullif(btrim(coalesce(v_answers->>'fim', '')), '') is null then v_missing := array_append(v_missing, 'fim'); end if;

  begin v_responsavel := nullif(btrim(coalesce(v_answers->>'responsavel_id', '')), '')::uuid; exception when others then v_responsavel := null; end;
  begin v_apoio := nullif(btrim(coalesce(v_answers->>'apoio_id', '')), '')::uuid; exception when others then v_apoio := null; end;
  if v_responsavel is null then v_missing := array_append(v_missing, 'responsavel_uuid'); end if;
  if v_apoio is null then v_missing := array_append(v_missing, 'apoio_uuid'); end if;
  if v_responsavel is not null and v_apoio is not null and v_responsavel = v_apoio then v_missing := array_append(v_missing, 'apoio_diferente'); end if;
  if v_apoio is not null and not exists (select 1 from public.usuarios u where u.id = v_apoio and u.status = 'ativo' and u.deleted_at is null and u.perfil in ('guarda','supervisor')) then v_missing := array_append(v_missing, 'apoio_ativo'); end if;
  if v_responsavel is not null and not exists (select 1 from public.usuarios u where u.id = v_responsavel and u.status = 'ativo' and u.deleted_at is null and u.perfil in ('guarda','supervisor')) then v_missing := array_append(v_missing, 'responsavel_ativo'); end if;

  if cardinality(v_missing) > 0 then
    return jsonb_build_object('draft_id', v_draft.id, 'status', v_draft.status, 'ready', false, 'missing', to_jsonb(v_missing), 'version', v_draft.version);
  end if;

  update gm_occurrence_private.journey_drafts
  set status = 'pronto_para_revisao', updated_at = now()
  where id = v_draft.id;
  return jsonb_build_object('draft_id', v_draft.id, 'status', 'pronto_para_revisao', 'ready', true, 'missing', '[]'::jsonb, 'version', v_draft.version);
end;
$$;

revoke all on function public.gm_validate_occurrence_journey_ready(uuid, integer) from public, anon, authenticated;
grant execute on function public.gm_validate_occurrence_journey_ready(uuid, integer) to authenticated;

comment on table gm_occurrence_private.journey_drafts is
  'Rascunhos privados da jornada guiada de BO; não contém arquivos nem substitui os campos normalizados de ocorrencias.';
comment on function public.gm_start_occurrence_journey_draft(text, uuid, jsonb) is
  'Inicia ou reproduz um draft privado de BO por perfil e chave idempotente.';
comment on function public.gm_save_occurrence_journey_step(uuid, text, jsonb, integer) is
  'Aplica patch whitelisted de respostas com controle otimista de versão.';
comment on function public.gm_validate_occurrence_journey_ready(uuid, integer) is
  'Valida o mínimo operacional do draft sem criar ocorrência nem inventar campos.';

commit;
