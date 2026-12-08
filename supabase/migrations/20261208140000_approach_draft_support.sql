-- A jornada guiada escolhe o GM de apoio antes da criação do rascunho.
-- A validação permanece no servidor para não depender apenas da interface.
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
  v_support uuid := nullif(btrim(coalesce(p_identidade->>'guarda_apoio_id', '')), '')::uuid;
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
  if jsonb_typeof(coalesce(p_identidade, '{}'::jsonb)) <> 'object' or v_support is null then
    raise exception 'support_required' using errcode = '22023';
  end if;
  if v_support = v_actor then
    raise exception 'support_must_differ' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.usuarios u
    where u.id = v_support
      and u.status = 'ativo'
      and u.perfil in ('guarda', 'supervisor')
  ) then
    raise exception 'support_inactive' using errcode = '22023';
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
      criado_por, guarda_apoio_id, data_hora_inicio, status_abordagem, status_regularizacao,
      status_retificacao, esta_ativa, anexos, nome, alcunha, cpf, rg
    ) values (
      v_actor, v_support, now(), 'ativa', 'pendente',
      'normal', true, '[]'::jsonb,
      nullif(btrim(p_identidade->>'nome'), ''),
      nullif(btrim(p_identidade->>'alcunha'), ''),
      nullif(btrim(p_identidade->>'cpf'), ''),
      nullif(btrim(p_identidade->>'rg'), '')
    ) returning id into v_approach_id;
  else
    insert into public.abordagens_veiculos (
      criado_por, guarda_apoio_id, data_hora_inicio, status_abordagem, status_regularizacao,
      status_retificacao, esta_ativa, anexos, placa, marca_modelo, cor,
      condutor_nome, condutor_cpf
    ) values (
      v_actor, v_support, now(), 'ativa', 'pendente',
      'normal', true, '[]'::jsonb,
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
  'Cria o rascunho idempotente com GM de apoio ativo e diferente do responsável.';
