-- Snapshot fiel da migration 20261209103000 já aplicada no Supabase ativo.
-- Não reaplicar no projeto remoto: este arquivo reconcilia o histórico do repositório.
BEGIN;

CREATE TABLE gm_occurrence_private.journey_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_profile_id uuid NOT NULL REFERENCES public.usuarios(id),
  mode text NOT NULL CHECK (mode IN ('rapido', 'completo')),
  current_step text NOT NULL CHECK (length(btrim(current_step)) BETWEEN 1 AND 64),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(answers) = 'object'),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  request_hash text NOT NULL,
  idempotency_key uuid NOT NULL,
  status text NOT NULL DEFAULT 'rascunho'
    CHECK (status IN ('rascunho', 'pronto_para_revisao', 'finalizado', 'cancelado', 'retificado')),
  occurrence_id uuid REFERENCES public.ocorrencias(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT journey_drafts_actor_profile_id_idempotency_key_key
    UNIQUE (actor_profile_id, idempotency_key)
);
ALTER TABLE gm_occurrence_private.journey_drafts OWNER TO postgres;
ALTER TABLE gm_occurrence_private.journey_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE gm_occurrence_private.journey_drafts
  FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON TABLE gm_occurrence_private.journey_drafts IS
  'Respostas e estado privado de jornadas de BO; leitura e escrita exclusivamente por RPCs autorizadas.';

CREATE INDEX journey_drafts_actor_updated_idx
  ON gm_occurrence_private.journey_drafts (actor_profile_id, updated_at DESC);
CREATE INDEX journey_drafts_occurrence_idx
  ON gm_occurrence_private.journey_drafts (occurrence_id)
  WHERE occurrence_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.gm_start_occurrence_journey_draft(
  p_mode text,
  p_idempotency_key uuid,
  p_initial_answers jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_mode text := lower(btrim(coalesce(p_mode, '')));
  v_hash text := md5(coalesce(p_mode, '') || '|' || coalesce(p_initial_answers, '{}'::jsonb)::text);
  v_existing gm_occurrence_private.journey_drafts%ROWTYPE;
  v_draft gm_occurrence_private.journey_drafts%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT public.gm_is_active_profile() THEN
    RAISE EXCEPTION 'profile_inactive' USING ERRCODE = '42501';
  END IF;
  IF v_mode NOT IN ('rapido', 'completo') OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(coalesce(p_initial_answers, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
  END IF;
  IF pg_column_size(coalesce(p_initial_answers, '{}'::jsonb)) > 262144 THEN
    RAISE EXCEPTION 'draft_payload_too_large' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(coalesce(p_initial_answers, '{}'::jsonb)) AS item(key)
    WHERE item.key NOT IN (
      'tipo_atendimento', 'tipo_ocorrencia', 'gravidade', 'relato', 'inicio', 'fim',
      'local', 'bairro', 'referencia', 'tem_envolvidos', 'envolvidos', 'tem_veiculo',
      'veiculos', 'tem_objetos_ou_danos', 'objetos_ou_danos', 'providencia',
      'tem_encaminhamento', 'encaminhamento', 'orgao_encaminhado', 'responsavel_id',
      'apoio_id', 'anexos'
    )
  ) THEN
    RAISE EXCEPTION 'journey_answer_not_allowed' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_existing
  FROM gm_occurrence_private.journey_drafts AS d
  WHERE d.actor_profile_id = v_actor AND d.idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.request_hash <> v_hash OR v_existing.mode <> v_mode THEN
      RAISE EXCEPTION 'idempotency_key_reused' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object(
      'draft_id', v_existing.id, 'occurrence_id', v_existing.occurrence_id,
      'mode', v_existing.mode, 'current_step', v_existing.current_step,
      'version', v_existing.version, 'status', v_existing.status,
      'answers', v_existing.answers, 'updated_at', v_existing.updated_at, 'replayed', true
    );
  END IF;

  INSERT INTO gm_occurrence_private.journey_drafts (
    actor_profile_id, mode, current_step, answers, version, request_hash, idempotency_key
  ) VALUES (
    v_actor, v_mode, 'triagem', coalesce(p_initial_answers, '{}'::jsonb), 0, v_hash, p_idempotency_key
  ) RETURNING * INTO v_draft;

  RETURN jsonb_build_object(
    'draft_id', v_draft.id, 'occurrence_id', NULL, 'mode', v_draft.mode,
    'current_step', v_draft.current_step, 'version', v_draft.version,
    'status', v_draft.status, 'answers', v_draft.answers,
    'updated_at', v_draft.updated_at, 'replayed', false
  );
END;
$function$;
ALTER FUNCTION public.gm_start_occurrence_journey_draft(text, uuid, jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_start_occurrence_journey_draft(text, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_start_occurrence_journey_draft(text, uuid, jsonb)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gm_save_occurrence_journey_step(
  p_draft_id uuid,
  p_step_id text,
  p_answers_patch jsonb,
  p_expected_version integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_draft gm_occurrence_private.journey_drafts%ROWTYPE;
  v_step text := lower(btrim(coalesce(p_step_id, '')));
  v_next_version integer;
BEGIN
  IF v_actor IS NULL OR NOT public.gm_is_active_profile() THEN
    RAISE EXCEPTION 'profile_inactive' USING ERRCODE = '42501';
  END IF;
  IF p_draft_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(coalesce(p_answers_patch, '{}'::jsonb)) <> 'object' THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
  END IF;
  IF pg_column_size(coalesce(p_answers_patch, '{}'::jsonb)) > 262144 THEN
    RAISE EXCEPTION 'draft_payload_too_large' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_draft
  FROM gm_occurrence_private.journey_drafts AS d
  WHERE d.id = p_draft_id AND d.actor_profile_id = v_actor
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'draft_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_draft.status NOT IN ('rascunho', 'pronto_para_revisao') THEN
    RAISE EXCEPTION 'draft_not_editable' USING ERRCODE = '42501';
  END IF;
  IF v_draft.version <> p_expected_version THEN
    RAISE EXCEPTION 'draft_version_conflict' USING ERRCODE = '40001';
  END IF;
  IF v_step NOT IN (
    'triagem', 'natureza', 'relato_curto', 'quando', 'onde', 'envolvidos',
    'detalhar_envolvidos', 'veiculos', 'objetos_danos', 'providencias',
    'encaminhamento', 'equipe', 'anexos', 'revisao'
  ) THEN
    RAISE EXCEPTION 'journey_step_not_allowed' USING ERRCODE = '22023';
  END IF;
  IF v_draft.mode = 'rapido' AND v_step IN ('detalhar_envolvidos', 'objetos_danos', 'encaminhamento') THEN
    RAISE EXCEPTION 'journey_step_not_allowed' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(coalesce(p_answers_patch, '{}'::jsonb)) AS item(key)
    WHERE item.key NOT IN (
      'tipo_atendimento', 'tipo_ocorrencia', 'gravidade', 'relato', 'inicio', 'fim',
      'local', 'bairro', 'referencia', 'tem_envolvidos', 'envolvidos', 'tem_veiculo',
      'veiculos', 'tem_objetos_ou_danos', 'objetos_ou_danos', 'providencia',
      'tem_encaminhamento', 'encaminhamento', 'orgao_encaminhado', 'responsavel_id',
      'apoio_id', 'anexos'
    )
  ) THEN
    RAISE EXCEPTION 'journey_answer_not_allowed' USING ERRCODE = '22023';
  END IF;

  v_next_version := v_draft.version + 1;
  UPDATE gm_occurrence_private.journey_drafts
  SET answers = v_draft.answers || coalesce(p_answers_patch, '{}'::jsonb),
      current_step = v_step,
      version = v_next_version,
      status = CASE WHEN v_step = 'revisao' THEN 'pronto_para_revisao' ELSE 'rascunho' END,
      updated_at = now()
  WHERE id = v_draft.id;

  RETURN jsonb_build_object(
    'draft_id', v_draft.id, 'occurrence_id', v_draft.occurrence_id,
    'mode', v_draft.mode, 'current_step', v_step, 'version', v_next_version,
    'status', CASE WHEN v_step = 'revisao' THEN 'pronto_para_revisao' ELSE 'rascunho' END,
    'updated_at', now()
  );
END;
$function$;
ALTER FUNCTION public.gm_save_occurrence_journey_step(uuid, text, jsonb, integer) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_save_occurrence_journey_step(uuid, text, jsonb, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_save_occurrence_journey_step(uuid, text, jsonb, integer)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gm_get_occurrence_journey_draft(p_draft_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_draft gm_occurrence_private.journey_drafts%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT public.gm_is_active_profile() THEN
    RAISE EXCEPTION 'profile_inactive' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_draft
  FROM gm_occurrence_private.journey_drafts AS d
  WHERE d.id = p_draft_id AND d.actor_profile_id = v_actor;
  IF NOT FOUND THEN RAISE EXCEPTION 'draft_not_found' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object(
    'draft_id', v_draft.id, 'occurrence_id', v_draft.occurrence_id,
    'mode', v_draft.mode, 'current_step', v_draft.current_step,
    'version', v_draft.version, 'status', v_draft.status,
    'answers', v_draft.answers, 'created_at', v_draft.created_at,
    'updated_at', v_draft.updated_at, 'finished_at', v_draft.finished_at
  );
END;
$function$;
ALTER FUNCTION public.gm_get_occurrence_journey_draft(uuid) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_get_occurrence_journey_draft(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_get_occurrence_journey_draft(uuid)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gm_validate_occurrence_journey_ready(
  p_draft_id uuid,
  p_expected_version integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_draft gm_occurrence_private.journey_drafts%ROWTYPE;
  v_answers jsonb;
  v_missing text[] := ARRAY[]::text[];
  v_responsavel uuid;
  v_apoio uuid;
BEGIN
  IF v_actor IS NULL OR NOT public.gm_is_active_profile() THEN
    RAISE EXCEPTION 'profile_inactive' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_draft
  FROM gm_occurrence_private.journey_drafts AS d
  WHERE d.id = p_draft_id AND d.actor_profile_id = v_actor
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'draft_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_draft.version <> p_expected_version THEN
    RAISE EXCEPTION 'draft_version_conflict' USING ERRCODE = '40001';
  END IF;
  IF v_draft.status NOT IN ('rascunho', 'pronto_para_revisao') THEN
    RAISE EXCEPTION 'draft_not_editable' USING ERRCODE = '42501';
  END IF;

  v_answers := v_draft.answers;
  IF nullif(btrim(coalesce(v_answers->>'tipo_ocorrencia', '')), '') IS NULL THEN
    v_missing := array_append(v_missing, 'tipo_ocorrencia');
  END IF;
  IF nullif(btrim(coalesce(v_answers->>'gravidade', '')), '') NOT IN ('baixa', 'media', 'alta', 'critica') THEN
    v_missing := array_append(v_missing, 'gravidade');
  END IF;
  IF nullif(btrim(coalesce(v_answers->>'relato', '')), '') IS NULL THEN
    v_missing := array_append(v_missing, 'relato');
  END IF;
  IF length(btrim(coalesce(v_answers->>'relato', ''))) < 10 THEN
    v_missing := array_append(v_missing, 'relato_minimo');
  END IF;
  IF nullif(btrim(coalesce(v_answers->>'inicio', '')), '') IS NULL THEN
    v_missing := array_append(v_missing, 'inicio');
  END IF;
  IF nullif(btrim(coalesce(v_answers->>'local', '')), '') IS NULL THEN
    v_missing := array_append(v_missing, 'local');
  END IF;
  IF nullif(btrim(coalesce(v_answers->>'responsavel_id', '')), '') IS NULL THEN
    v_missing := array_append(v_missing, 'responsavel_id');
  END IF;
  IF nullif(btrim(coalesce(v_answers->>'apoio_id', '')), '') IS NULL THEN
    v_missing := array_append(v_missing, 'apoio_id');
  END IF;
  IF v_draft.mode = 'completo' AND nullif(btrim(coalesce(v_answers->>'fim', '')), '') IS NULL THEN
    v_missing := array_append(v_missing, 'fim');
  END IF;

  BEGIN v_responsavel := nullif(btrim(coalesce(v_answers->>'responsavel_id', '')), '')::uuid;
  EXCEPTION WHEN others THEN v_responsavel := NULL; END;
  BEGIN v_apoio := nullif(btrim(coalesce(v_answers->>'apoio_id', '')), '')::uuid;
  EXCEPTION WHEN others THEN v_apoio := NULL; END;
  IF v_responsavel IS NULL THEN v_missing := array_append(v_missing, 'responsavel_uuid'); END IF;
  IF v_apoio IS NULL THEN v_missing := array_append(v_missing, 'apoio_uuid'); END IF;
  IF v_responsavel IS NOT NULL AND v_apoio IS NOT NULL AND v_responsavel = v_apoio THEN
    v_missing := array_append(v_missing, 'apoio_diferente');
  END IF;
  IF v_apoio IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.usuarios AS u
    WHERE u.id = v_apoio AND u.status = 'ativo' AND u.deleted_at IS NULL
      AND u.perfil IN ('guarda', 'supervisor')
  ) THEN v_missing := array_append(v_missing, 'apoio_ativo'); END IF;
  IF v_responsavel IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.usuarios AS u
    WHERE u.id = v_responsavel AND u.status = 'ativo' AND u.deleted_at IS NULL
      AND u.perfil IN ('guarda', 'supervisor')
  ) THEN v_missing := array_append(v_missing, 'responsavel_ativo'); END IF;

  IF cardinality(v_missing) > 0 THEN
    RETURN jsonb_build_object(
      'draft_id', v_draft.id, 'status', v_draft.status, 'ready', false,
      'missing', to_jsonb(v_missing), 'version', v_draft.version
    );
  END IF;
  UPDATE gm_occurrence_private.journey_drafts
  SET status = 'pronto_para_revisao', updated_at = now()
  WHERE id = v_draft.id;
  RETURN jsonb_build_object(
    'draft_id', v_draft.id, 'status', 'pronto_para_revisao',
    'ready', true, 'missing', '[]'::jsonb, 'version', v_draft.version
  );
END;
$function$;
ALTER FUNCTION public.gm_validate_occurrence_journey_ready(uuid, integer) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_validate_occurrence_journey_ready(uuid, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_validate_occurrence_journey_ready(uuid, integer)
  TO authenticated, service_role;

COMMIT;
