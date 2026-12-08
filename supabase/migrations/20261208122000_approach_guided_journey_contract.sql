-- Fase 1 — contratos server-side da jornada guiada de Nova abordagem.
-- Migration aditiva: não remove colunas, policies ou funções legadas.

create schema if not exists gm_approach_private;

create table if not exists gm_approach_private.draft_idempotency_receipts (
  actor_profile_id uuid not null,
  idempotency_key uuid not null,
  payload_hash text not null,
  approach_kind text not null check (approach_kind in ('pessoas', 'veiculos')),
  approach_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (actor_profile_id, idempotency_key)
);

alter table gm_approach_private.draft_idempotency_receipts enable row level security;

revoke all on schema gm_approach_private from public, anon, authenticated;
revoke all on table gm_approach_private.draft_idempotency_receipts from public, anon, authenticated;

drop function if exists public.gm_approach_identity_search(text, integer);
create or replace function public.gm_approach_identity_search(
  p_query text,
  p_limit integer default 8
)
returns table (
  context text,
  id uuid,
  nome text,
  cpf text,
  rg text,
  data_nascimento date,
  placa text,
  marca_modelo text,
  cor text,
  condutor_nome text,
  total_abordagens bigint,
  total_ocorrencias bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with input as (
    select
      nullif(btrim(coalesce(p_query, '')), '') as raw_query,
      lower(nullif(btrim(coalesce(p_query, '')), '')) as text_query,
      regexp_replace(coalesce(p_query, ''), '[^0-9]', '', 'g') as digits_query,
      least(greatest(coalesce(p_limit, 8), 1), 12) as result_limit
    where length(nullif(btrim(coalesce(p_query, '')), '')) >= 3
  ),
  people_ranked as (
    select
      p.*,
      row_number() over (
        partition by coalesce(nullif(regexp_replace(coalesce(p.cpf, ''), '[^0-9]', '', 'g'), ''), lower(btrim(coalesce(p.nome, ''))))
        order by coalesce(p.data_hora_inicio, p.criado_em) desc nulls last, p.id
      ) as person_rank
    from public.abordagens_pessoas p
    cross join input i
    where coalesce(p.esta_ativa, true)
      and (
        lower(coalesce(p.nome, '')) like '%' || i.text_query || '%'
        or lower(coalesce(p.alcunha, '')) like '%' || i.text_query || '%'
        or (i.digits_query <> '' and regexp_replace(coalesce(p.cpf, ''), '[^0-9]', '', 'g') like '%' || i.digits_query || '%')
        or (i.digits_query <> '' and regexp_replace(coalesce(p.rg, ''), '[^0-9]', '', 'g') like '%' || i.digits_query || '%')
      )
  ),
  people as (
    select p.*
    from people_ranked p
    cross join input i
    where p.person_rank = 1
    order by coalesce(p.data_hora_inicio, p.criado_em) desc nulls last, p.id
    limit (select result_limit from input)
  ),
  vehicles_ranked as (
    select
      v.*,
      row_number() over (
        partition by upper(nullif(btrim(v.placa), ''))
        order by coalesce(v.data_hora_inicio, v.criado_em) desc nulls last, v.id
      ) as vehicle_rank
    from public.abordagens_veiculos v
    cross join input i
    where coalesce(v.esta_ativa, true)
      and (
        upper(coalesce(v.placa, '')) like '%' || upper(i.raw_query) || '%'
        or lower(coalesce(v.marca_modelo, '')) like '%' || i.text_query || '%'
        or lower(coalesce(v.condutor_nome, '')) like '%' || i.text_query || '%'
      )
  ),
  vehicles as (
    select v.*
    from vehicles_ranked v
    cross join input i
    where v.vehicle_rank = 1
    order by coalesce(v.data_hora_inicio, v.criado_em) desc nulls last, v.id
    limit (select result_limit from input)
  )
  select
    'pessoa'::text,
    p.id,
    nullif(btrim(p.nome), ''),
    nullif(btrim(p.cpf), ''),
    nullif(btrim(p.rg), ''),
    null::date,
    null::text,
    null::text,
    null::text,
    null::text,
    (
      select count(*)
      from public.abordagens_pessoas all_p
      where coalesce(all_p.esta_ativa, true)
        and (
          (nullif(regexp_replace(coalesce(p.cpf, ''), '[^0-9]', '', 'g'), '') is not null
            and regexp_replace(coalesce(all_p.cpf, ''), '[^0-9]', '', 'g') = regexp_replace(p.cpf, '[^0-9]', '', 'g'))
          or (nullif(regexp_replace(coalesce(p.cpf, ''), '[^0-9]', '', 'g'), '') is null
            and lower(btrim(coalesce(all_p.nome, ''))) = lower(btrim(coalesce(p.nome, ''))))
        )
    ),
    (
      select count(distinct o.id)
      from public.ocorrencias o
      where o.abordagem_pessoa_origem_id = p.id
         or exists (
           select 1
           from public.envolvidos e
           where e.ocorrencia_id = o.id
             and (
               (nullif(regexp_replace(coalesce(p.cpf, ''), '[^0-9]', '', 'g'), '') is not null
                 and regexp_replace(coalesce(e.cpf, ''), '[^0-9]', '', 'g') = regexp_replace(p.cpf, '[^0-9]', '', 'g'))
               or (nullif(regexp_replace(coalesce(p.cpf, ''), '[^0-9]', '', 'g'), '') is null
                 and lower(btrim(coalesce(e.nome_completo, ''))) = lower(btrim(coalesce(p.nome, ''))))
             )
         )
    )
  from people p
  union all
  select
    'veiculo'::text,
    v.id,
    null::text,
    null::text,
    null::text,
    null::date,
    nullif(upper(btrim(v.placa)), ''),
    nullif(btrim(v.marca_modelo), ''),
    nullif(btrim(v.cor), ''),
    nullif(btrim(v.condutor_nome), ''),
    (
      select count(*)
      from public.abordagens_veiculos all_v
      where coalesce(all_v.esta_ativa, true)
        and upper(btrim(coalesce(all_v.placa, ''))) = upper(btrim(coalesce(v.placa, '')))
    ),
    (
      select count(distinct o.id)
      from public.ocorrencias o
      where o.abordagem_veiculo_origem_id = v.id
    )
  from vehicles v;
$$;

revoke all on function public.gm_approach_identity_search(text, integer) from public, anon;
grant execute on function public.gm_approach_identity_search(text, integer) to authenticated;
comment on function public.gm_approach_identity_search(text, integer) is
  'Sugestões mínimas de pessoa ou veículo para iniciar a jornada guiada; exige perfil ativo e respeita RLS.';

-- O resumo recebe o UUID de uma sugestão retornada pela busca e monta uma prévia
-- pequena. O detalhe completo continua nas RPCs protegidas já existentes.
drop function if exists public.gm_approach_history_summary(text, uuid, integer, integer);
create or replace function public.gm_approach_history_summary(
  p_tipo text,
  p_identidade_id uuid,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tipo text := lower(btrim(coalesce(p_tipo, '')));
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_nome text;
  v_cpf text;
  v_placa text;
  v_total_abordagens bigint := 0;
  v_total_ocorrencias bigint := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if not public.gm_is_active_profile() then
    raise exception 'profile_inactive' using errcode = '42501';
  end if;
  if v_tipo not in ('pessoa', 'veiculo', 'pessoas', 'veiculos') or p_identidade_id is null then
    raise exception 'invalid_history_target' using errcode = '22023';
  end if;

  if v_tipo in ('pessoa', 'pessoas') then
    select p.nome, p.cpf into v_nome, v_cpf
    from public.abordagens_pessoas p
    where p.id = p_identidade_id and coalesce(p.esta_ativa, true);
    if v_nome is null and v_cpf is null then
      raise exception 'history_target_not_found' using errcode = 'P0002';
    end if;

    select count(*) into v_total_abordagens
    from public.abordagens_pessoas p
    where coalesce(p.esta_ativa, true)
      and ((nullif(regexp_replace(coalesce(v_cpf, ''), '[^0-9]', '', 'g'), '') is not null and regexp_replace(coalesce(p.cpf, ''), '[^0-9]', '', 'g') = regexp_replace(v_cpf, '[^0-9]', '', 'g'))
        or (nullif(regexp_replace(coalesce(v_cpf, ''), '[^0-9]', '', 'g'), '') is null and lower(btrim(coalesce(p.nome, ''))) = lower(btrim(coalesce(v_nome, '')))));

    select count(distinct o.id) into v_total_ocorrencias
    from public.ocorrencias o
    left join public.envolvidos e on e.ocorrencia_id = o.id
    where o.abordagem_pessoa_origem_id = p_identidade_id
       or ((nullif(regexp_replace(coalesce(v_cpf, ''), '[^0-9]', '', 'g'), '') is not null and regexp_replace(coalesce(e.cpf, ''), '[^0-9]', '', 'g') = regexp_replace(v_cpf, '[^0-9]', '', 'g'))
        or (nullif(regexp_replace(coalesce(v_cpf, ''), '[^0-9]', '', 'g'), '') is null and lower(btrim(coalesce(e.nome_completo, ''))) = lower(btrim(coalesce(v_nome, '')))));

    with rows as (
      select p.id, 'abordagem'::text as kind, coalesce(p.data_hora_inicio, p.criado_em) as occurred_at,
             p.local_abordagem as location, p.motivo as title, p.status_abordagem as situation,
             p.ocorrencia_id as linked_occurrence_id
      from public.abordagens_pessoas p
      where coalesce(p.esta_ativa, true)
        and ((nullif(regexp_replace(coalesce(v_cpf, ''), '[^0-9]', '', 'g'), '') is not null and regexp_replace(coalesce(p.cpf, ''), '[^0-9]', '', 'g') = regexp_replace(v_cpf, '[^0-9]', '', 'g'))
          or (nullif(regexp_replace(coalesce(v_cpf, ''), '[^0-9]', '', 'g'), '') is null and lower(btrim(coalesce(p.nome, ''))) = lower(btrim(coalesce(v_nome, '')))))
      union all
      select o.id, 'boletim'::text, coalesce(o.data_hora_inicio, o.criado_em), o.local_ocorrencia,
             coalesce(o.tipo_ocorrencia, 'Boletim de ocorrência'), o.status, null::uuid
      from public.ocorrencias o
      left join public.envolvidos e on e.ocorrencia_id = o.id
      where o.abordagem_pessoa_origem_id = p_identidade_id
         or ((nullif(regexp_replace(coalesce(v_cpf, ''), '[^0-9]', '', 'g'), '') is not null and regexp_replace(coalesce(e.cpf, ''), '[^0-9]', '', 'g') = regexp_replace(v_cpf, '[^0-9]', '', 'g'))
          or (nullif(regexp_replace(coalesce(v_cpf, ''), '[^0-9]', '', 'g'), '') is null and lower(btrim(coalesce(e.nome_completo, ''))) = lower(btrim(coalesce(v_nome, '')))))
      order by occurred_at desc nulls last, id
      limit v_limit offset v_offset
    )
    select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'occurred_at', occurred_at, 'location', location, 'title', title, 'situation', situation, 'linked_occurrence_id', linked_occurrence_id) order by occurred_at desc nulls last, id), '[]'::jsonb)
      into v_items from rows;
  else
    select v.placa into v_placa
    from public.abordagens_veiculos v
    where v.id = p_identidade_id and coalesce(v.esta_ativa, true);
    if v_placa is null then
      raise exception 'history_target_not_found' using errcode = 'P0002';
    end if;

    select count(*) into v_total_abordagens
    from public.abordagens_veiculos v
    where coalesce(v.esta_ativa, true) and upper(btrim(coalesce(v.placa, ''))) = upper(btrim(v_placa));
    select count(distinct o.id) into v_total_ocorrencias
    from public.ocorrencias o
    join public.abordagens_veiculos v on v.ocorrencia_id = o.id
    where upper(btrim(coalesce(v.placa, ''))) = upper(btrim(v_placa));

    with rows as (
      select v.id, 'abordagem'::text as kind, coalesce(v.data_hora_inicio, v.criado_em) as occurred_at,
             v.local_abordagem as location, v.motivo as title, v.status_abordagem as situation,
             v.ocorrencia_id as linked_occurrence_id
      from public.abordagens_veiculos v
      where coalesce(v.esta_ativa, true) and upper(btrim(coalesce(v.placa, ''))) = upper(btrim(v_placa))
      union all
      select o.id, 'boletim'::text, coalesce(o.data_hora_inicio, o.criado_em), o.local_ocorrencia,
             coalesce(o.tipo_ocorrencia, 'Boletim de ocorrência'), o.status, null::uuid
      from public.ocorrencias o
      join public.abordagens_veiculos v on v.ocorrencia_id = o.id
      where upper(btrim(coalesce(v.placa, ''))) = upper(btrim(v_placa))
      order by occurred_at desc nulls last, id
      limit v_limit offset v_offset
    )
    select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'id', id, 'occurred_at', occurred_at, 'location', location, 'title', title, 'situation', situation, 'linked_occurrence_id', linked_occurrence_id) order by occurred_at desc nulls last, id), '[]'::jsonb)
      into v_items from rows;
  end if;

  return jsonb_build_object('context', case when v_tipo in ('pessoa', 'pessoas') then 'pessoa' else 'veiculo' end, 'totals', jsonb_build_object('abordagens', v_total_abordagens, 'ocorrencias', v_total_ocorrencias), 'items', v_items, 'limit', v_limit, 'offset', v_offset, 'has_more', jsonb_array_length(v_items) = v_limit);
end;
$$;

revoke all on function public.gm_approach_history_summary(text, uuid, integer, integer) from public, anon;
grant execute on function public.gm_approach_history_summary(text, uuid, integer, integer) to authenticated;
comment on function public.gm_approach_history_summary(text, uuid, integer, integer) is
  'Resumo paginado e autorizado do histórico de uma sugestão de pessoa ou veículo.';

create or replace function public.gm_start_approach_draft(
  p_tipo text,
  p_identidade jsonb,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.gm_current_profile_id();
  v_tipo text := lower(btrim(coalesce(p_tipo, '')));
  v_kind text;
  v_payload_hash text := md5(coalesce(p_identidade, '{}'::jsonb)::text);
  v_approach_id uuid;
  v_existing_id uuid;
  v_existing_hash text;
  v_existing_kind text;
begin
  if v_actor is null or not public.gm_is_active_profile() then
    raise exception 'profile_inactive' using errcode = '42501';
  end if;
  if v_tipo not in ('pessoa', 'pessoas', 'veiculo', 'veiculos') or p_idempotency_key is null then
    raise exception 'invalid_draft_payload' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_identidade, '{}'::jsonb)) <> 'object' then
    raise exception 'invalid_draft_payload' using errcode = '22023';
  end if;
  v_kind := case when v_tipo in ('pessoa', 'pessoas') then 'pessoas' else 'veiculos' end;
  select r.approach_id, r.payload_hash, r.approach_kind
    into v_existing_id, v_existing_hash, v_existing_kind
  from gm_approach_private.draft_idempotency_receipts r
  where r.actor_profile_id = v_actor and r.idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_existing_hash <> v_payload_hash or v_existing_kind <> v_kind then
      raise exception 'idempotency_key_reused' using errcode = '22023';
    end if;
    return jsonb_build_object('approach_id', v_existing_id, 'tipo', v_existing_kind, 'status', 'replayed');
  end if;

  if v_kind = 'pessoas' then
    insert into public.abordagens_pessoas (
      criado_por, data_hora_inicio, status_abordagem, status_regularizacao,
      status_retificacao, esta_ativa, anexos, nome, alcunha, cpf, rg
    ) values (
      v_actor, now(), 'ativa', 'pendente', 'normal', true, '[]'::jsonb,
      nullif(btrim(p_identidade->>'nome'), ''),
      nullif(btrim(p_identidade->>'alcunha'), ''),
      nullif(btrim(p_identidade->>'cpf'), ''),
      nullif(btrim(p_identidade->>'rg'), '')
    ) returning id into v_approach_id;
  else
    insert into public.abordagens_veiculos (
      criado_por, data_hora_inicio, status_abordagem, status_regularizacao,
      status_retificacao, esta_ativa, anexos, placa, marca_modelo, cor,
      condutor_nome, condutor_cpf
    ) values (
      v_actor, now(), 'ativa', 'pendente', 'normal', true, '[]'::jsonb,
      nullif(upper(btrim(p_identidade->>'placa')), ''),
      nullif(btrim(p_identidade->>'marca_modelo'), ''),
      nullif(btrim(p_identidade->>'cor'), ''),
      nullif(btrim(p_identidade->>'condutor_nome'), ''),
      nullif(btrim(p_identidade->>'condutor_cpf'), '')
    ) returning id into v_approach_id;
  end if;

  insert into gm_approach_private.draft_idempotency_receipts (actor_profile_id, idempotency_key, payload_hash, approach_kind, approach_id)
  values (v_actor, p_idempotency_key, v_payload_hash, v_kind, v_approach_id);

  return jsonb_build_object('approach_id', v_approach_id, 'tipo', v_kind, 'status', 'created');
end;
$$;

revoke all on function public.gm_start_approach_draft(text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.gm_start_approach_draft(text, jsonb, uuid) to authenticated;
comment on function public.gm_start_approach_draft(text, jsonb, uuid) is
  'Cria o rascunho inicial da abordagem de modo idempotente; o ator vem da sessão autenticada.';
