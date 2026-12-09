-- Fase 2 — contratos de backend da jornada de BO.
-- A migration 20261209103000 já existe no Supabase ativo. Esta continuação é
-- aditiva e não altera a RPC legada gm_registrar_ocorrencia nem gm_completar_bo.
BEGIN;

-- O log da jornada guarda somente metadados de transição. Respostas, relato,
-- identificação de envolvidos, anexos e demais payloads nunca são copiados para
-- a tabela de auditoria.
CREATE TABLE gm_occurrence_private.journey_draft_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  draft_id uuid NOT NULL REFERENCES gm_occurrence_private.journey_drafts(id) ON DELETE RESTRICT,
  actor_profile_id uuid NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  occurrence_id uuid REFERENCES public.ocorrencias(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'draft_created', 'step_saved', 'ready_for_review', 'finalized', 'cancelled', 'rectified'
  )),
  mode text NOT NULL CHECK (mode IN ('rapido', 'completo')),
  current_step text NOT NULL,
  version integer NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE gm_occurrence_private.journey_draft_audit OWNER TO postgres;
ALTER TABLE gm_occurrence_private.journey_draft_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE gm_occurrence_private.journey_draft_audit
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL PRIVILEGES ON SEQUENCE gm_occurrence_private.journey_draft_audit_id_seq
  FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON TABLE gm_occurrence_private.journey_draft_audit IS
  'Trilha de eventos da jornada de BO; contém apenas metadados, sem respostas ou conteúdo sensível.';
CREATE INDEX journey_draft_audit_draft_created_idx
  ON gm_occurrence_private.journey_draft_audit (draft_id, created_at);
CREATE INDEX journey_draft_audit_actor_created_idx
  ON gm_occurrence_private.journey_draft_audit (actor_profile_id, created_at DESC);

CREATE OR REPLACE FUNCTION gm_occurrence_private.audit_journey_draft_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_event text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_event := 'draft_created';
  ELSIF OLD.occurrence_id IS DISTINCT FROM NEW.occurrence_id
     OR (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'finalizado') THEN
    v_event := 'finalized';
  ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'pronto_para_revisao' THEN
    v_event := 'ready_for_review';
  ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelado' THEN
    v_event := 'cancelled';
  ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'retificado' THEN
    v_event := 'rectified';
  ELSIF OLD.version IS DISTINCT FROM NEW.version OR OLD.current_step IS DISTINCT FROM NEW.current_step THEN
    v_event := 'step_saved';
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO gm_occurrence_private.journey_draft_audit (
    draft_id, actor_profile_id, occurrence_id, event_type,
    mode, current_step, version, status
  ) VALUES (
    NEW.id, NEW.actor_profile_id, NEW.occurrence_id, v_event,
    NEW.mode, NEW.current_step, NEW.version, NEW.status
  );
  RETURN NEW;
END;
$function$;
ALTER FUNCTION gm_occurrence_private.audit_journey_draft_change() OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION gm_occurrence_private.audit_journey_draft_change()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER journey_drafts_audit_after_change
  AFTER INSERT OR UPDATE ON gm_occurrence_private.journey_drafts
  FOR EACH ROW EXECUTE FUNCTION gm_occurrence_private.audit_journey_draft_change();

-- Valida o envelope e impede que uma chamada de autosave grave campos de outra
-- etapa. Os valores de veículos, danos, encaminhamentos e anexos podem continuar
-- no rascunho, mas não serão descartados no momento da finalização.
CREATE OR REPLACE FUNCTION gm_occurrence_private.validate_journey_payload(
  p_mode text,
  p_step text,
  p_payload jsonb,
  p_enforce_step boolean
)
RETURNS void
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_step text := lower(btrim(coalesce(p_step, '')));
  v_allowed_keys text[] := ARRAY[
    'tipo_atendimento', 'forma_solicitacao', 'tipo_ocorrencia', 'gravidade', 'relato',
    'inicio', 'fim', 'local', 'bairro', 'referencia', 'tem_envolvidos', 'envolvidos',
    'tem_veiculo', 'veiculos', 'tem_objetos_ou_danos', 'objetos_ou_danos', 'providencia',
    'tem_encaminhamento', 'encaminhamento', 'orgao_encaminhado', 'responsavel_id',
    'apoio_id', 'anexos'
  ];
  v_step_keys text[];
  v_item record;
  v_element jsonb;
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('rapido', 'completo') OR p_payload IS NULL
     OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
  END IF;
  IF pg_column_size(p_payload) > 262144 THEN
    RAISE EXCEPTION 'draft_payload_too_large' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_payload) AS item(key)
    WHERE NOT (item.key = ANY(v_allowed_keys))
  ) THEN
    RAISE EXCEPTION 'journey_answer_not_allowed' USING ERRCODE = '22023';
  END IF;

  IF p_enforce_step THEN
    v_step_keys := CASE v_step
      WHEN 'triagem' THEN ARRAY['tipo_atendimento', 'forma_solicitacao']
      WHEN 'natureza' THEN ARRAY['tipo_ocorrencia', 'gravidade']
      WHEN 'relato_curto' THEN ARRAY['relato']
      WHEN 'quando' THEN ARRAY['inicio', 'fim']
      WHEN 'onde' THEN ARRAY['local', 'bairro', 'referencia']
      WHEN 'envolvidos' THEN ARRAY['tem_envolvidos', 'envolvidos']
      WHEN 'detalhar_envolvidos' THEN ARRAY['envolvidos']
      WHEN 'veiculos' THEN ARRAY['tem_veiculo', 'veiculos']
      WHEN 'objetos_danos' THEN ARRAY['tem_objetos_ou_danos', 'objetos_ou_danos']
      WHEN 'providencias' THEN ARRAY['providencia']
      WHEN 'encaminhamento' THEN ARRAY['tem_encaminhamento', 'encaminhamento', 'orgao_encaminhado']
      WHEN 'equipe' THEN ARRAY['responsavel_id', 'apoio_id']
      WHEN 'anexos' THEN ARRAY['anexos']
      WHEN 'revisao' THEN ARRAY[]::text[]
      ELSE NULL
    END;
    IF v_step_keys IS NULL OR (p_mode = 'rapido' AND v_step IN ('detalhar_envolvidos', 'objetos_danos', 'encaminhamento')) THEN
      RAISE EXCEPTION 'journey_step_not_allowed' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(p_payload) AS item(key)
      WHERE NOT (item.key = ANY(v_step_keys))
    ) THEN
      RAISE EXCEPTION 'journey_answer_wrong_step' USING ERRCODE = '22023';
    END IF;
  END IF;

  FOR v_item IN SELECT key, value FROM jsonb_each(p_payload) LOOP
    IF v_item.key = ANY(ARRAY[
      'tipo_atendimento', 'forma_solicitacao', 'tipo_ocorrencia', 'gravidade', 'relato',
      'inicio', 'fim', 'local', 'bairro', 'referencia', 'providencia',
      'encaminhamento', 'orgao_encaminhado', 'responsavel_id', 'apoio_id'
    ]::text[]) AND jsonb_typeof(v_item.value) NOT IN ('string', 'null') THEN
      RAISE EXCEPTION 'journey_answer_invalid_type' USING ERRCODE = '22023';
    END IF;
    IF v_item.key = ANY(ARRAY[
      'tem_envolvidos', 'tem_veiculo', 'tem_objetos_ou_danos', 'tem_encaminhamento'
    ]::text[]) AND jsonb_typeof(v_item.value) NOT IN ('boolean', 'null') THEN
      RAISE EXCEPTION 'journey_answer_invalid_type' USING ERRCODE = '22023';
    END IF;
    IF v_item.key = ANY(ARRAY['envolvidos', 'veiculos', 'objetos_ou_danos', 'anexos']::text[])
       AND jsonb_typeof(v_item.value) NOT IN ('array', 'null') THEN
      RAISE EXCEPTION 'journey_answer_invalid_type' USING ERRCODE = '22023';
    END IF;
    IF v_item.key = ANY(ARRAY['envolvidos', 'veiculos', 'objetos_ou_danos', 'anexos']::text[])
       AND jsonb_typeof(v_item.value) = 'array' THEN
      IF jsonb_array_length(v_item.value) > 100 THEN
        RAISE EXCEPTION 'journey_answer_list_too_large' USING ERRCODE = '22023';
      END IF;
      FOR v_element IN SELECT value FROM jsonb_array_elements(v_item.value) AS elements(value) LOOP
        IF jsonb_typeof(v_element) IS DISTINCT FROM 'object' THEN
          RAISE EXCEPTION 'journey_answer_invalid_item' USING ERRCODE = '22023';
        END IF;
      END LOOP;
    END IF;
  END LOOP;
END;
$function$;
ALTER FUNCTION gm_occurrence_private.validate_journey_payload(text, text, jsonb, boolean) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION gm_occurrence_private.validate_journey_payload(text, text, jsonb, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

-- Regras que não dependem de consulta ao banco. A mesma função alimenta a
-- validação de revisão, a finalização e os testes de contrato.
CREATE OR REPLACE FUNCTION gm_occurrence_private.journey_validation_errors(
  p_mode text,
  p_answers jsonb
)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
  v_missing text[] := ARRAY[]::text[];
  v_value text;
  v_forma text;
  v_responsavel uuid;
  v_apoio uuid;
  v_inicio timestamp without time zone;
  v_fim timestamp without time zone;
  v_lista jsonb;
  v_item jsonb;
  v_ids uuid[] := ARRAY[]::uuid[];
  v_item_id uuid;
  v_item_tipo text;
  v_item_nome text;
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('rapido', 'completo')
     OR jsonb_typeof(p_answers) IS DISTINCT FROM 'object' THEN
    RETURN ARRAY['payload_invalido'];
  END IF;

  v_forma := nullif(btrim(coalesce(p_answers->>'forma_solicitacao', '')), '');
  IF v_forma IS NULL OR v_forma NOT IN (
    'Via CCO', 'Diretamente com a Guarda Municipal', 'Diretamente com a ocorrência'
  ) THEN v_missing := array_append(v_missing, 'forma_solicitacao'); END IF;
  IF nullif(btrim(coalesce(p_answers->>'tipo_ocorrencia', '')), '') IS NULL THEN
    v_missing := array_append(v_missing, 'tipo_ocorrencia');
  END IF;
  v_value := nullif(btrim(coalesce(p_answers->>'gravidade', '')), '');
  IF v_value IS NULL OR v_value NOT IN ('baixa', 'media', 'alta', 'critica') THEN
    v_missing := array_append(v_missing, 'gravidade');
  END IF;
  IF nullif(btrim(coalesce(p_answers->>'local', '')), '') IS NULL THEN
    v_missing := array_append(v_missing, 'local');
  END IF;

  v_value := nullif(btrim(coalesce(p_answers->>'relato', '')), '');
  IF v_value IS NULL THEN
    v_missing := array_append(v_missing, 'relato');
  ELSIF p_mode = 'completo' AND char_length(v_value) < 10 THEN
    v_missing := array_append(v_missing, 'relato_minimo');
  END IF;

  v_value := nullif(btrim(coalesce(p_answers->>'inicio', '')), '');
  IF v_value IS NULL THEN
    v_missing := array_append(v_missing, 'inicio');
  ELSE
    BEGIN v_inicio := v_value::timestamp without time zone;
    EXCEPTION WHEN others THEN
      v_inicio := NULL;
      v_missing := array_append(v_missing, 'inicio_formato');
    END;
  END IF;

  v_value := nullif(btrim(coalesce(p_answers->>'fim', '')), '');
  IF p_mode = 'completo' AND v_value IS NULL THEN
    v_missing := array_append(v_missing, 'fim');
  ELSIF v_value IS NOT NULL THEN
    BEGIN v_fim := v_value::timestamp without time zone;
    EXCEPTION WHEN others THEN
      v_fim := NULL;
      v_missing := array_append(v_missing, 'fim_formato');
    END;
  END IF;
  IF v_inicio IS NOT NULL AND v_fim IS NOT NULL AND v_fim < v_inicio THEN
    v_missing := array_append(v_missing, 'fim_anterior_ao_inicio');
  END IF;

  BEGIN v_responsavel := nullif(btrim(coalesce(p_answers->>'responsavel_id', '')), '')::uuid;
  EXCEPTION WHEN others THEN v_responsavel := NULL; END;
  BEGIN v_apoio := nullif(btrim(coalesce(p_answers->>'apoio_id', '')), '')::uuid;
  EXCEPTION WHEN others THEN v_apoio := NULL; END;
  IF v_responsavel IS NULL THEN v_missing := array_append(v_missing, 'responsavel_uuid'); END IF;
  IF v_apoio IS NULL THEN v_missing := array_append(v_missing, 'apoio_uuid'); END IF;
  IF v_responsavel IS NOT NULL AND v_apoio IS NOT NULL AND v_responsavel = v_apoio THEN
    v_missing := array_append(v_missing, 'apoio_diferente');
  END IF;

  IF p_answers->>'tipo_atendimento' IS NOT NULL
     AND nullif(btrim(p_answers->>'tipo_atendimento'), '') IS NOT NULL THEN
    v_missing := array_append(v_missing, 'tipo_atendimento_sem_destino_normalizado');
  END IF;

  IF coalesce(p_answers->>'tem_veiculo', 'false') = 'true'
     OR (CASE WHEN jsonb_typeof(p_answers->'veiculos') = 'array'
              THEN jsonb_array_length(p_answers->'veiculos') > 0 ELSE false END) THEN
    v_missing := array_append(v_missing, 'veiculos_sem_destino_normalizado');
  END IF;
  IF coalesce(p_answers->>'tem_objetos_ou_danos', 'false') = 'true'
     OR (CASE WHEN jsonb_typeof(p_answers->'objetos_ou_danos') = 'array'
              THEN jsonb_array_length(p_answers->'objetos_ou_danos') > 0 ELSE false END) THEN
    v_missing := array_append(v_missing, 'objetos_danos_sem_destino_normalizado');
  END IF;
  IF coalesce(p_answers->>'tem_encaminhamento', 'false') = 'true'
     OR nullif(btrim(coalesce(p_answers->>'encaminhamento', '')), '') IS NOT NULL
     OR nullif(btrim(coalesce(p_answers->>'orgao_encaminhado', '')), '') IS NOT NULL
     OR nullif(btrim(coalesce(p_answers->>'providencia', '')), '') IS NOT NULL THEN
    v_missing := array_append(v_missing, 'providencias_sem_destino_normalizado');
  END IF;
  IF (CASE WHEN jsonb_typeof(p_answers->'anexos') = 'array'
           THEN jsonb_array_length(p_answers->'anexos') > 0 ELSE false END) THEN
    v_missing := array_append(v_missing, 'anexos_pendentes_de_vinculo_privado');
  END IF;

  v_lista := p_answers->'envolvidos';
  IF p_mode = 'rapido' AND (
    coalesce(p_answers->>'tem_envolvidos', 'false') = 'true'
    OR (CASE WHEN jsonb_typeof(v_lista) = 'array' THEN jsonb_array_length(v_lista) > 0 ELSE false END)
  ) THEN
    v_missing := array_append(v_missing, 'envolvidos_nao_suportados_no_bo_rapido');
  ELSIF v_lista IS NOT NULL AND jsonb_typeof(v_lista) NOT IN ('array', 'null') THEN
    v_missing := array_append(v_missing, 'envolvidos_formato_invalido');
  ELSIF p_mode = 'completo' AND coalesce(p_answers->>'tem_envolvidos', 'false') = 'true' THEN
    IF v_lista IS NULL OR jsonb_typeof(v_lista) <> 'array' THEN
      v_missing := array_append(v_missing, 'envolvidos');
    ELSIF jsonb_array_length(v_lista) = 0 THEN
      v_missing := array_append(v_missing, 'envolvidos');
    END IF;
  ELSIF p_mode = 'completo' AND jsonb_typeof(v_lista) = 'array' THEN
    IF jsonb_array_length(v_lista) > 100 THEN
      v_missing := array_append(v_missing, 'envolvidos_limite');
    ELSE
      FOR v_item IN SELECT value FROM jsonb_array_elements(v_lista) AS elements(value) LOOP
        IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
          v_missing := array_append(v_missing, 'envolvido_formato');
          CONTINUE;
        END IF;
        IF EXISTS (
          SELECT 1 FROM jsonb_object_keys(v_item) AS field(key)
          WHERE field.key NOT IN ('id', 'tipo', 'nome_completo', 'cpf', 'telefone', 'observacoes')
        ) THEN v_missing := array_append(v_missing, 'envolvido_campos_sem_destino_normalizado'); END IF;
        BEGIN v_item_id := nullif(v_item->>'id', '')::uuid;
        EXCEPTION WHEN others THEN v_item_id := NULL; END;
        IF v_item_id IS NULL OR v_item_id = ANY(v_ids) THEN
          v_missing := array_append(v_missing, 'envolvido_id');
        ELSE
          v_ids := array_append(v_ids, v_item_id);
        END IF;
        v_item_tipo := lower(btrim(coalesce(v_item->>'tipo', '')));
        IF v_item_tipo NOT IN ('autor', 'vitima', 'testemunha', 'solicitante', 'outro') THEN
          v_missing := array_append(v_missing, 'envolvido_tipo');
        END IF;
        v_item_nome := btrim(regexp_replace(coalesce(v_item->>'nome_completo', ''), '[[:space:]]+', ' ', 'g'));
        IF v_item_nome = '' OR char_length(v_item_nome) > 255 THEN
          v_missing := array_append(v_missing, 'envolvido_nome');
        END IF;
        IF char_length(coalesce(v_item->>'cpf', '')) > 14 THEN
          v_missing := array_append(v_missing, 'envolvido_cpf');
        END IF;
        IF char_length(coalesce(v_item->>'telefone', '')) > 20 THEN
          v_missing := array_append(v_missing, 'envolvido_telefone');
        END IF;
      END LOOP;
    END IF;
  END IF;

  RETURN v_missing;
END;
$function$;
ALTER FUNCTION gm_occurrence_private.journey_validation_errors(text, jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION gm_occurrence_private.journey_validation_errors(text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- Start: hash SHA-256 sobre payload canônico e lock por ator/chave garantem replay
-- determinístico quando duas chamadas concorrentes chegam com a mesma chave.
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
  v_answers jsonb := coalesce(p_initial_answers, '{}'::jsonb);
  v_hash text;
  v_legacy_hash text := md5(coalesce(p_mode, '') || '|' || coalesce(p_initial_answers, '{}'::jsonb)::text);
  v_existing gm_occurrence_private.journey_drafts%ROWTYPE;
  v_draft gm_occurrence_private.journey_drafts%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL
     OR v_actor IS NULL OR public.gm_is_active_profile() IS NOT TRUE THEN
    RAISE EXCEPTION 'profile_inactive' USING ERRCODE = '42501';
  END IF;
  IF v_mode NOT IN ('rapido', 'completo') OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
  END IF;
  PERFORM gm_occurrence_private.validate_journey_payload(v_mode, NULL, v_answers, false);
  v_hash := pg_catalog.encode(
    extensions.digest(
      pg_catalog.convert_to(jsonb_build_object('payload_version', 2, 'mode', v_mode, 'answers', v_answers)::text, 'UTF8'),
      'sha256'
    ),
    'hex'
  );

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text || ':' || p_idempotency_key::text, 0)
  );
  SELECT * INTO v_existing
  FROM gm_occurrence_private.journey_drafts AS d
  WHERE d.actor_profile_id = v_actor AND d.idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.mode <> v_mode OR v_existing.request_hash NOT IN (v_hash, v_legacy_hash) THEN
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
  ) VALUES (v_actor, v_mode, 'triagem', v_answers, 0, v_hash, p_idempotency_key)
  RETURNING * INTO v_draft;

  RETURN jsonb_build_object(
    'draft_id', v_draft.id, 'occurrence_id', NULL, 'mode', v_draft.mode,
    'current_step', v_draft.current_step, 'version', v_draft.version,
    'status', v_draft.status, 'answers', v_draft.answers,
    'updated_at', v_draft.updated_at, 'replayed', false
  );
END;
$function$;
ALTER FUNCTION public.gm_start_occurrence_journey_draft(text, uuid, jsonb) OWNER TO postgres;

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
  v_patch jsonb := coalesce(p_answers_patch, '{}'::jsonb);
  v_next_version integer;
  v_next_status text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL
     OR v_actor IS NULL OR public.gm_is_active_profile() IS NOT TRUE THEN
    RAISE EXCEPTION 'profile_inactive' USING ERRCODE = '42501';
  END IF;
  IF p_draft_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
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
  PERFORM gm_occurrence_private.validate_journey_payload(v_draft.mode, v_step, v_patch, true);
  IF pg_column_size(v_draft.answers || v_patch) > 262144 THEN
    RAISE EXCEPTION 'draft_payload_too_large' USING ERRCODE = '22023';
  END IF;

  v_next_version := v_draft.version + 1;
  v_next_status := CASE WHEN v_step = 'revisao' THEN 'pronto_para_revisao' ELSE 'rascunho' END;
  UPDATE gm_occurrence_private.journey_drafts
  SET answers = v_draft.answers || v_patch,
      current_step = v_step,
      version = v_next_version,
      status = v_next_status,
      updated_at = clock_timestamp()
  WHERE id = v_draft.id;

  RETURN jsonb_build_object(
    'draft_id', v_draft.id, 'occurrence_id', v_draft.occurrence_id,
    'mode', v_draft.mode, 'current_step', v_step, 'version', v_next_version,
    'status', v_next_status, 'updated_at', clock_timestamp()
  );
END;
$function$;
ALTER FUNCTION public.gm_save_occurrence_journey_step(uuid, text, jsonb, integer) OWNER TO postgres;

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
  IF auth.role() IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL
     OR v_actor IS NULL OR public.gm_is_active_profile() IS NOT TRUE THEN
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
  v_missing text[];
  v_responsavel uuid;
  v_apoio uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL
     OR v_actor IS NULL OR public.gm_is_active_profile() IS NOT TRUE THEN
    RAISE EXCEPTION 'profile_inactive' USING ERRCODE = '42501';
  END IF;
  IF p_draft_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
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

  PERFORM gm_occurrence_private.validate_journey_payload(
    v_draft.mode, NULL, v_draft.answers, false
  );
  v_missing := gm_occurrence_private.journey_validation_errors(v_draft.mode, v_draft.answers);
  BEGIN v_responsavel := nullif(btrim(coalesce(v_draft.answers->>'responsavel_id', '')), '')::uuid;
  EXCEPTION WHEN others THEN v_responsavel := NULL; END;
  BEGIN v_apoio := nullif(btrim(coalesce(v_draft.answers->>'apoio_id', '')), '')::uuid;
  EXCEPTION WHEN others THEN v_apoio := NULL; END;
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
  SET status = 'pronto_para_revisao', updated_at = clock_timestamp()
  WHERE id = v_draft.id;
  RETURN jsonb_build_object(
    'draft_id', v_draft.id, 'status', 'pronto_para_revisao',
    'ready', true, 'missing', '[]'::jsonb, 'version', v_draft.version
  );
END;
$function$;
ALTER FUNCTION public.gm_validate_occurrence_journey_ready(uuid, integer) OWNER TO postgres;

-- A fase finaliza dentro da mesma transação. O wrapper permanece SECURITY INVOKER
-- para que gm_registrar_ocorrencia_idempotente enxergue current_user=authenticated
-- e continue usando a RPC legada com as policies e validações originais.
CREATE OR REPLACE FUNCTION gm_occurrence_private.begin_journey_finalization(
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
  v_readiness jsonb;
  v_receipt jsonb;
  v_dados jsonb;
  v_equipe jsonb := '[]'::jsonb;
  v_hash bytea;
  v_nonce uuid;
BEGIN
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_actor', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_draft', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_version', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_hash', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_nonce', '', true);

  IF auth.role() IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL
     OR v_actor IS NULL OR public.gm_is_active_profile() IS NOT TRUE THEN
    RAISE EXCEPTION 'profile_inactive' USING ERRCODE = '42501';
  END IF;
  IF p_draft_id IS NULL OR p_expected_version IS NULL OR p_expected_version < 0 THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_draft
  FROM gm_occurrence_private.journey_drafts AS d
  WHERE d.id = p_draft_id AND d.actor_profile_id = v_actor
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'draft_not_found' USING ERRCODE = 'P0002'; END IF;

  IF v_draft.status = 'finalizado' AND v_draft.occurrence_id IS NOT NULL THEN
    SELECT r.receipt INTO v_receipt
    FROM gm_occurrence_private.creation_idempotency_receipts AS r
    WHERE r.actor_profile_id = v_actor
      AND r.idempotency_key = v_draft.id
      AND r.occurrence_id = v_draft.occurrence_id;
    IF NOT FOUND OR v_receipt IS NULL THEN
      RAISE EXCEPTION 'finalization_receipt_missing' USING ERRCODE = 'P0001';
    END IF;
    RETURN jsonb_build_object(
      'action', 'replay',
      'result', jsonb_build_object(
        'draft_id', v_draft.id, 'occurrence_id', v_draft.occurrence_id,
        'numero_ocorrencia', v_receipt->'numero_ocorrencia', 'mode', v_draft.mode,
        'status', 'finalizado', 'occurrence_status', 'synced',
        'version', v_draft.version, 'finished_at', v_draft.finished_at, 'replayed', true
      )
    );
  END IF;
  IF v_draft.version <> p_expected_version THEN
    RAISE EXCEPTION 'draft_version_conflict' USING ERRCODE = '40001';
  END IF;
  IF v_draft.status <> 'pronto_para_revisao' THEN
    RAISE EXCEPTION 'draft_not_ready_for_finalization' USING ERRCODE = '22023';
  END IF;

  v_readiness := public.gm_validate_occurrence_journey_ready(p_draft_id, p_expected_version);
  IF v_readiness->>'ready' IS DISTINCT FROM 'true' THEN
    RETURN jsonb_build_object('action', 'not_ready', 'validation', v_readiness);
  END IF;
  SELECT * INTO v_draft
  FROM gm_occurrence_private.journey_drafts AS d
  WHERE d.id = p_draft_id AND d.actor_profile_id = v_actor
  FOR UPDATE;
  v_answers := v_draft.answers;

  v_dados := jsonb_build_object(
    'forma_solicitacao', v_answers->>'forma_solicitacao',
    'tipo_ocorrencia', v_answers->>'tipo_ocorrencia',
    'gravidade', v_answers->>'gravidade',
    'local_ocorrencia', v_answers->>'local',
    'bairro_ocorrencia', v_answers->>'bairro',
    'referencia', v_answers->>'referencia',
    'data_hora_inicio', v_answers->>'inicio',
    'data_hora_encerramento', v_answers->>'fim',
    'observacoes', v_answers->>'relato',
    'modo_criacao', v_draft.mode,
    'responsavel_id', v_answers->>'responsavel_id',
    'apoio_id', v_answers->>'apoio_id',
    'envolvidos', CASE
      WHEN v_draft.mode = 'completo' AND jsonb_typeof(v_answers->'envolvidos') = 'array'
        THEN v_answers->'envolvidos'
      ELSE '[]'::jsonb
    END,
    'assinaturas', '[]'::jsonb
  );

  v_hash := extensions.digest(
    pg_catalog.convert_to(jsonb_build_object(
      'payload_version', 1, 'p_dados', v_dados, 'p_equipe', v_equipe
    )::text, 'UTF8'),
    'sha256'
  );
  v_nonce := pg_catalog.gen_random_uuid();
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_actor', v_actor::text, true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_draft', v_draft.id::text, true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_version', p_expected_version::text, true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_hash', pg_catalog.encode(v_hash, 'hex'), true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_nonce', v_nonce::text, true);

  RETURN jsonb_build_object(
    'action', 'create', 'draft_id', v_draft.id,
    'idempotency_key', v_draft.id, 'expected_version', p_expected_version,
    'p_dados', v_dados, 'p_equipe', v_equipe
  );
END;
$function$;
ALTER FUNCTION gm_occurrence_private.begin_journey_finalization(uuid, integer) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION gm_occurrence_private.begin_journey_finalization(uuid, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gm_occurrence_private.begin_journey_finalization(uuid, integer)
  TO authenticated;

CREATE OR REPLACE FUNCTION gm_occurrence_private.finish_journey_finalization(
  p_draft_id uuid,
  p_expected_version integer,
  p_dados jsonb,
  p_equipe jsonb,
  p_server_result jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_draft gm_occurrence_private.journey_drafts%ROWTYPE;
  v_nonce text;
  v_hash bytea;
  v_expected_hash bytea;
  v_receipt jsonb;
  v_occurrence_id uuid;
  v_finished_at timestamptz := clock_timestamp();
  v_new_version integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated' OR auth.uid() IS NULL
     OR v_actor IS NULL OR public.gm_is_active_profile() IS NOT TRUE THEN
    RAISE EXCEPTION 'profile_inactive' USING ERRCODE = '42501';
  END IF;
  IF p_draft_id IS NULL OR p_expected_version IS NULL
     OR jsonb_typeof(p_dados) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_equipe) IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_server_result) IS DISTINCT FROM 'object'
     OR p_server_result->>'status' IS DISTINCT FROM 'synced' THEN
    RAISE EXCEPTION 'invalid_draft_payload' USING ERRCODE = '22023';
  END IF;

  v_nonce := nullif(current_setting('gm_occurrence_private.journey_nonce', true), '');
  IF v_nonce IS NULL
     OR current_setting('gm_occurrence_private.journey_actor', true) IS DISTINCT FROM v_actor::text
     OR current_setting('gm_occurrence_private.journey_draft', true) IS DISTINCT FROM p_draft_id::text
     OR current_setting('gm_occurrence_private.journey_version', true) IS DISTINCT FROM p_expected_version::text THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  v_hash := extensions.digest(
    pg_catalog.convert_to(jsonb_build_object(
      'payload_version', 1, 'p_dados', p_dados, 'p_equipe', p_equipe
    )::text, 'UTF8'),
    'sha256'
  );
  v_expected_hash := pg_catalog.decode(current_setting('gm_occurrence_private.journey_hash', true), 'hex');
  IF v_expected_hash IS NULL OR v_hash IS DISTINCT FROM v_expected_hash THEN
    RAISE EXCEPTION 'idempotency_key_reused' USING ERRCODE = '22023';
  END IF;
  BEGIN v_occurrence_id := nullif(p_server_result->>'id', '')::uuid;
  EXCEPTION WHEN others THEN v_occurrence_id := NULL; END;
  IF v_occurrence_id IS NULL THEN
    RAISE EXCEPTION 'invalid_server_receipt' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_draft
  FROM gm_occurrence_private.journey_drafts AS d
  WHERE d.id = p_draft_id AND d.actor_profile_id = v_actor
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'draft_not_found' USING ERRCODE = 'P0002'; END IF;
  IF v_draft.status <> 'pronto_para_revisao' OR v_draft.version <> p_expected_version THEN
    RAISE EXCEPTION 'draft_version_conflict' USING ERRCODE = '40001';
  END IF;

  SELECT r.receipt INTO v_receipt
  FROM gm_occurrence_private.creation_idempotency_receipts AS r
  WHERE r.actor_profile_id = v_actor
    AND r.idempotency_key = p_draft_id
    AND r.occurrence_id = v_occurrence_id;
  IF NOT FOUND OR v_receipt IS DISTINCT FROM p_server_result THEN
    RAISE EXCEPTION 'invalid_server_receipt' USING ERRCODE = 'P0001';
  END IF;

  v_new_version := v_draft.version + 1;
  UPDATE gm_occurrence_private.journey_drafts
  SET occurrence_id = v_occurrence_id,
      status = 'finalizado',
      version = v_new_version,
      finished_at = v_finished_at,
      updated_at = v_finished_at
  WHERE id = v_draft.id;

  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_actor', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_draft', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_version', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_hash', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.journey_nonce', '', true);

  RETURN jsonb_build_object(
    'draft_id', v_draft.id, 'occurrence_id', v_occurrence_id,
    'numero_ocorrencia', v_receipt->'numero_ocorrencia', 'mode', v_draft.mode,
    'status', 'finalizado', 'occurrence_status', 'synced',
    'version', v_new_version, 'finished_at', v_finished_at, 'replayed', false
  );
END;
$function$;
ALTER FUNCTION gm_occurrence_private.finish_journey_finalization(uuid, integer, jsonb, jsonb, jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION gm_occurrence_private.finish_journey_finalization(uuid, integer, jsonb, jsonb, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gm_occurrence_private.finish_journey_finalization(uuid, integer, jsonb, jsonb, jsonb)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.gm_finalize_occurrence_journey_draft(
  p_draft_id uuid,
  p_expected_version integer,
  p_confirmation boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  v_start jsonb;
  v_server_result jsonb;
BEGIN
  IF current_user IS DISTINCT FROM 'authenticated' OR auth.role() IS DISTINCT FROM 'authenticated'
     OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_confirmation IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'finalization_not_confirmed' USING ERRCODE = '22023';
  END IF;
  v_start := gm_occurrence_private.begin_journey_finalization(p_draft_id, p_expected_version);
  IF jsonb_typeof(v_start) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
  END IF;
  IF v_start->>'action' = 'replay' THEN RETURN v_start->'result'; END IF;
  IF v_start->>'action' = 'not_ready' THEN RETURN v_start->'validation'; END IF;
  IF v_start->>'action' IS DISTINCT FROM 'create' THEN
    RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
  END IF;

  -- Chamado como authenticated para preservar as policies da RPC operacional.
  v_server_result := public.gm_registrar_ocorrencia_idempotente(
    v_start->'p_dados', v_start->'p_equipe', (v_start->>'idempotency_key')::uuid
  );
  RETURN gm_occurrence_private.finish_journey_finalization(
    p_draft_id,
    p_expected_version,
    v_start->'p_dados',
    v_start->'p_equipe',
    v_server_result
  );
END;
$function$;
ALTER FUNCTION public.gm_finalize_occurrence_journey_draft(uuid, integer, boolean) OWNER TO postgres;

-- Mantém somente authenticated como executor dos contratos públicos da jornada.
-- service_role não pode criar ou consultar drafts contornando auth.uid().
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_start_occurrence_journey_draft(text, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_start_occurrence_journey_draft(text, uuid, jsonb) TO authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_save_occurrence_journey_step(uuid, text, jsonb, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_save_occurrence_journey_step(uuid, text, jsonb, integer) TO authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_get_occurrence_journey_draft(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_get_occurrence_journey_draft(uuid) TO authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_validate_occurrence_journey_ready(uuid, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_validate_occurrence_journey_ready(uuid, integer) TO authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_finalize_occurrence_journey_draft(uuid, integer, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_finalize_occurrence_journey_draft(uuid, integer, boolean) TO authenticated;

COMMENT ON FUNCTION public.gm_finalize_occurrence_journey_draft(uuid, integer, boolean) IS
  'Finaliza uma jornada de BO com validação server-side e criação operacional idempotente; campos sem destino normalizado mantêm o draft sem finalização.';

COMMIT;
