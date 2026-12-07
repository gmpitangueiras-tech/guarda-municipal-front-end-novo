-- Etapa 3 — RPCs de leitura protegidas e retry idempotente para retificações.
-- Aplicada ao projeto Supabase wswezvcxfljzcttpqkch em 2026-12-07.
-- Mantém a assinatura legada gm_request_occurrence_retification(uuid,text,jsonb)
-- para compatibilidade. O front-end novo deve usar a sobrecarga de 4 argumentos.
BEGIN;

CREATE SCHEMA IF NOT EXISTS gm_retifications_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA gm_retifications_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS gm_retifications_private.request_idempotency (
  actor_profile_id uuid NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  idempotency_key uuid NOT NULL,
  payload_version smallint NOT NULL DEFAULT 1 CHECK (payload_version = 1),
  payload_hash bytea NOT NULL CHECK (octet_length(payload_hash) = 32),
  original_occurrence_id uuid NOT NULL REFERENCES public.ocorrencias(id) ON DELETE RESTRICT,
  proposal_id uuid REFERENCES public.ocorrencias(id) ON DELETE RESTRICT,
  requested_at timestamp without time zone,
  version_number integer CHECK (version_number IS NULL OR version_number >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT request_idempotency_receipt_complete CHECK (
    (proposal_id IS NULL AND requested_at IS NULL AND version_number IS NULL)
    OR (proposal_id IS NOT NULL AND requested_at IS NOT NULL AND version_number IS NOT NULL)
  ),
  CONSTRAINT request_idempotency_pkey PRIMARY KEY (actor_profile_id, idempotency_key)
);
ALTER TABLE gm_retifications_private.request_idempotency OWNER TO postgres;
REVOKE ALL ON TABLE gm_retifications_private.request_idempotency FROM PUBLIC, anon, authenticated, service_role;

-- Centraliza a whitelist e nunca serializa o snapshot completo versao_original.
CREATE OR REPLACE FUNCTION gm_retifications_private.occurrence_retification_diff(
  p_before jsonb,
  p_after jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO ''
AS $function$
DECLARE
  v_diff jsonb;
BEGIN
  IF jsonb_typeof(p_before) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_after) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM (VALUES
      ('nome_solicitante'), ('cpf_solicitante'), ('rg_solicitante'), ('telefone_solicitante'),
      ('endereco_solicitante'), ('bairro_solicitante'), ('complemento'), ('identificacao_adicional'),
      ('codigo_municipal'), ('local_ocorrencia'), ('rodovia'), ('bairro_ocorrencia'), ('referencia'),
      ('observacoes'), ('codigo_operacional'), ('tipo_ocorrencia'), ('sub_tipo_ocorrencia'),
      ('gravidade'), ('numero_bo'), ('orgao_bo'), ('data_bo')
    ) AS keys(field_key)
    WHERE ((p_before -> keys.field_key) IS NOT NULL
           AND jsonb_typeof(p_before -> keys.field_key) NOT IN ('string','null'))
       OR ((p_after -> keys.field_key) IS NOT NULL
           AND jsonb_typeof(p_after -> keys.field_key) NOT IN ('string','null'))
  ) THEN
    RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
  END IF;

  SELECT coalesce(
    jsonb_agg(jsonb_build_object(
      'campo', f.field_key,
      'label', f.label,
      'antes', p_before -> f.field_key,
      'depois', p_after -> f.field_key
    ) ORDER BY f.ordinal),
    '[]'::jsonb
  ) INTO v_diff
  FROM (VALUES
    ('nome_solicitante', 'Nome do solicitante', 1),
    ('cpf_solicitante', 'CPF do solicitante', 2),
    ('rg_solicitante', 'RG do solicitante', 3),
    ('telefone_solicitante', 'Telefone do solicitante', 4),
    ('endereco_solicitante', 'Endereço do solicitante', 5),
    ('bairro_solicitante', 'Bairro do solicitante', 6),
    ('complemento', 'Complemento', 7),
    ('identificacao_adicional', 'Identificação adicional', 8),
    ('codigo_municipal', 'Código municipal', 9),
    ('local_ocorrencia', 'Local da ocorrência', 10),
    ('rodovia', 'Rodovia', 11),
    ('bairro_ocorrencia', 'Bairro da ocorrência', 12),
    ('referencia', 'Referência', 13),
    ('observacoes', 'Observações', 14),
    ('codigo_operacional', 'Código operacional', 15),
    ('tipo_ocorrencia', 'Tipo da ocorrência', 16),
    ('sub_tipo_ocorrencia', 'Subtipo da ocorrência', 17),
    ('gravidade', 'Gravidade', 18),
    ('numero_bo', 'Número do BO', 19),
    ('orgao_bo', 'Órgão do BO', 20),
    ('data_bo', 'Data do BO', 21)
  ) AS f(field_key, label, ordinal)
  WHERE (p_before -> f.field_key) IS DISTINCT FROM (p_after -> f.field_key);
  RETURN v_diff;
END;
$function$;
ALTER FUNCTION gm_retifications_private.occurrence_retification_diff(jsonb, jsonb) OWNER TO postgres;
REVOKE ALL ON FUNCTION gm_retifications_private.occurrence_retification_diff(jsonb, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- Chamada repetida pelo mesmo perfil/chave e mesmo payload reproduz o recibo
-- original, inclusive depois de a proposta receber uma decisão.
CREATE OR REPLACE FUNCTION public.gm_request_occurrence_retification(
  p_original_occurrence_id uuid,
  p_justification text,
  p_fields jsonb,
  p_idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_original public.ocorrencias%ROWTYPE;
  v_proposal public.ocorrencias%ROWTYPE;
  v_existing gm_retifications_private.request_idempotency%ROWTYPE;
  v_fields jsonb;
  v_row jsonb;
  v_before jsonb;
  v_value jsonb;
  v_key text;
  v_changed jsonb;
  v_justification text;
  v_payload_hash bytea;
  v_reserved boolean := false;
  v_now timestamp without time zone := timezone('America/Sao_Paulo', now());
  v_field_count integer := 0;
  v_allowed_fields constant text[] := ARRAY[
    'nome_solicitante','cpf_solicitante','rg_solicitante','telefone_solicitante',
    'endereco_solicitante','bairro_solicitante','complemento','identificacao_adicional',
    'codigo_municipal','local_ocorrencia','rodovia','bairro_ocorrencia','referencia',
    'observacoes','codigo_operacional','tipo_ocorrencia','sub_tipo_ocorrencia',
    'gravidade','numero_bo','orgao_bo','data_bo'
  ];
BEGIN
  IF auth.uid() IS NULL OR NOT public.gm_is_active_profile()
     OR public.gm_current_role() IS DISTINCT FROM 'guarda' OR v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_original_occurrence_id IS NULL OR p_idempotency_key IS NULL
     OR p_justification IS NULL
     OR char_length(regexp_replace(p_justification, '^[[:space:]]+|[[:space:]]+$', '', 'g')) < 10
     OR p_fields IS NULL
     OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object'
     OR p_fields = '{}'::jsonb THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;

  v_justification := regexp_replace(p_justification, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  v_fields := p_fields;
  FOR v_key, v_value IN SELECT key, value FROM jsonb_each(v_fields) LOOP
    IF NOT (v_key = ANY (v_allowed_fields))
       OR jsonb_typeof(v_value) NOT IN ('string','null') THEN
      RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
    END IF;
    v_field_count := v_field_count + 1;
  END LOOP;
  IF v_field_count = 0 THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;
  IF v_fields ? 'data_bo' AND v_fields->>'data_bo' = '' THEN
    v_fields := jsonb_set(v_fields, '{data_bo}', 'null'::jsonb, true);
  END IF;

  -- JSONB fornece representação canônica com chaves ordenadas. Nenhum valor
  -- do payload é armazenado na tabela privada; persiste somente SHA-256.
  v_payload_hash := extensions.digest(
    pg_catalog.convert_to(
      jsonb_build_object(
        'payload_version', 1,
        'original_occurrence_id', p_original_occurrence_id,
        'justification', v_justification,
        'fields', v_fields
      )::text,
      'UTF8'
    ),
    'sha256'
  );

  -- Fast path de replay: valida a chave antes da regra de unicidade pendente,
  -- para que uma nova decisão posterior não transforme retry em duplicata.
  SELECT * INTO v_existing
  FROM gm_retifications_private.request_idempotency
  WHERE actor_profile_id = v_actor AND idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.payload_version <> 1 OR v_existing.payload_hash <> v_payload_hash THEN
      RAISE EXCEPTION 'idempotency_key_reused' USING ERRCODE = '22023';
    END IF;
    IF v_existing.proposal_id IS NULL OR v_existing.requested_at IS NULL OR v_existing.version_number IS NULL THEN
      RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
    END IF;
    SELECT * INTO v_original
    FROM public.ocorrencias
    WHERE id = v_existing.original_occurrence_id;
    IF NOT FOUND OR v_original.ocorrencia_original_id IS NOT NULL OR v_original.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
    END IF;
    IF v_original.criado_por IS DISTINCT FROM v_actor AND NOT EXISTS (
      SELECT 1 FROM public.ocorrencia_guardas AS g
      WHERE g.ocorrencia_id = v_original.id AND g.guarda_id = v_actor AND g.esta_ativo IS TRUE
    ) THEN
      RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
    END IF;
    RETURN jsonb_build_object(
      'id', v_existing.proposal_id,
      'original_occurrence_id', v_existing.original_occurrence_id,
      'status', 'pending_rectification',
      'requested_at', v_existing.requested_at,
      'version_number', v_existing.version_number
    );
  END IF;

  SELECT * INTO v_original
  FROM public.ocorrencias
  WHERE id = p_original_occurrence_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_original.ocorrencia_original_id IS NOT NULL
     OR v_original.status IS DISTINCT FROM 'synced'
     OR v_original.esta_ativa IS DISTINCT FROM true
     OR v_original.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
  END IF;
  IF v_original.criado_por IS DISTINCT FROM v_actor
     AND NOT EXISTS (
       SELECT 1 FROM public.ocorrencia_guardas AS g
       WHERE g.ocorrencia_id = v_original.id
         AND g.guarda_id = v_actor
         AND g.esta_ativo IS TRUE
     ) THEN
    RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
  END IF;

  -- Outro retry concorrente pode ter gravado a chave enquanto esta transação
  -- aguardava o lock da ocorrência.
  SELECT * INTO v_existing
  FROM gm_retifications_private.request_idempotency
  WHERE actor_profile_id = v_actor AND idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.payload_version <> 1 OR v_existing.payload_hash <> v_payload_hash THEN
      RAISE EXCEPTION 'idempotency_key_reused' USING ERRCODE = '22023';
    END IF;
    IF v_existing.proposal_id IS NULL OR v_existing.requested_at IS NULL OR v_existing.version_number IS NULL THEN
      RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
    END IF;
    RETURN jsonb_build_object(
      'id', v_existing.proposal_id,
      'original_occurrence_id', v_existing.original_occurrence_id,
      'status', 'pending_rectification',
      'requested_at', v_existing.requested_at,
      'version_number', v_existing.version_number
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ocorrencias AS r
    WHERE r.ocorrencia_original_id = v_original.id
      AND r.status = 'pending_rectification'
      AND r.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'already_pending' USING ERRCODE = '23505';
  END IF;

  INSERT INTO gm_retifications_private.request_idempotency (
    actor_profile_id, idempotency_key, payload_version, payload_hash, original_occurrence_id
  ) VALUES (v_actor, p_idempotency_key, 1, v_payload_hash, v_original.id)
  ON CONFLICT (actor_profile_id, idempotency_key) DO NOTHING;
  GET DIAGNOSTICS v_field_count = ROW_COUNT;
  v_reserved := v_field_count = 1;
  IF NOT v_reserved THEN
    SELECT * INTO v_existing
    FROM gm_retifications_private.request_idempotency
    WHERE actor_profile_id = v_actor AND idempotency_key = p_idempotency_key
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
    END IF;
    IF v_existing.payload_version <> 1 OR v_existing.payload_hash <> v_payload_hash THEN
      RAISE EXCEPTION 'idempotency_key_reused' USING ERRCODE = '22023';
    END IF;
    IF v_existing.proposal_id IS NULL OR v_existing.requested_at IS NULL OR v_existing.version_number IS NULL THEN
      RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
    END IF;
    RETURN jsonb_build_object(
      'id', v_existing.proposal_id,
      'original_occurrence_id', v_existing.original_occurrence_id,
      'status', 'pending_rectification',
      'requested_at', v_existing.requested_at,
      'version_number', v_existing.version_number
    );
  END IF;

  v_before := to_jsonb(v_original);
  v_row := v_before || v_fields;
  v_proposal := jsonb_populate_record(v_original, v_row);
  v_changed := gm_retifications_private.occurrence_retification_diff(v_before, to_jsonb(v_proposal));
  IF jsonb_array_length(v_changed) = 0 THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;

  v_proposal.id := gen_random_uuid();
  v_proposal.numero_ocorrencia := NULL;
  v_proposal.numero_temporario := 'RET-' || replace(gen_random_uuid()::text, '-', '');
  v_proposal.ocorrencia_original_id := v_original.id;
  v_proposal.status := 'pending_rectification';
  v_proposal.esta_ativa := false;
  v_proposal.numero_versao := coalesce(v_original.numero_versao, 1) + 1;
  v_proposal.campos_alterados := v_changed;
  v_proposal.versao_original := v_before;
  v_proposal.solicitacao_retificacao_justificativa := v_justification;
  v_proposal.solicitada_em := v_now;
  v_proposal.solicitada_por := v_actor;
  v_proposal.justificativa_retificacao := NULL;
  v_proposal.retificado_em := NULL;
  v_proposal.retificado_por := NULL;
  v_proposal.aprovada_em := NULL;
  v_proposal.aprovada_por := NULL;
  v_proposal.rejeitada_em := NULL;
  v_proposal.rejeitada_por := NULL;
  v_proposal.motivo_rejeicao := NULL;
  v_proposal.cancelado_por := NULL;
  v_proposal.cancelado_em := NULL;
  v_proposal.motivo_cancelamento := NULL;
  v_proposal.data_hora_finalizacao := NULL;
  v_proposal.assinaturas := '[]'::jsonb;
  v_proposal.atualizado_por := v_actor;
  v_proposal.atualizado_em := v_now;

  INSERT INTO public.ocorrencias SELECT v_proposal.* RETURNING * INTO v_proposal;

  INSERT INTO public.envolvidos (
    ocorrencia_id, tipo, nome_completo, data_nascimento, rg, cpf, telefone,
    nome_pai, nome_mae, endereco, bairro, cidade, observacoes, criado_em,
    criado_por, atualizado_em
  )
  SELECT v_proposal.id, e.tipo, e.nome_completo, e.data_nascimento, e.rg, e.cpf,
         e.telefone, e.nome_pai, e.nome_mae, e.endereco, e.bairro, e.cidade,
         e.observacoes, v_now, v_actor, v_now
  FROM public.envolvidos AS e
  WHERE e.ocorrencia_id = v_original.id;

  UPDATE gm_retifications_private.request_idempotency
  SET proposal_id = v_proposal.id,
      requested_at = v_proposal.solicitada_em,
      version_number = v_proposal.numero_versao
  WHERE actor_profile_id = v_actor AND idempotency_key = p_idempotency_key;

  RETURN jsonb_build_object(
    'id', v_proposal.id,
    'original_occurrence_id', v_original.id,
    'status', 'pending_rectification',
    'requested_at', v_proposal.solicitada_em,
    'version_number', v_proposal.numero_versao
  );
EXCEPTION
  WHEN unique_violation THEN
    IF v_original.id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.ocorrencias AS r
      WHERE r.ocorrencia_original_id = v_original.id
        AND r.status = 'pending_rectification'
        AND r.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'already_pending' USING ERRCODE = '23505';
    END IF;
    RAISE;
  WHEN invalid_text_representation OR datetime_field_overflow OR not_null_violation OR check_violation THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
END;
$function$;
ALTER FUNCTION public.gm_request_occurrence_retification(uuid, text, jsonb, uuid) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_request_occurrence_retification(uuid, text, jsonb, uuid) FROM PUBLIC, anon, service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.gm_request_occurrence_retification(uuid, text, jsonb, uuid) TO authenticated;
COMMENT ON FUNCTION public.gm_request_occurrence_retification(uuid, text, jsonb, uuid) IS
  'Cria retificação idempotente por perfil/chave; payload divergente com a mesma chave é rejeitado. Não remove a assinatura legada de três argumentos.';

CREATE OR REPLACE FUNCTION public.gm_occurrence_retification_readiness(
  p_original_occurrence_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_original public.ocorrencias%ROWTYPE;
  v_pending_exists boolean := false;
  v_can_request boolean := false;
  v_reason text;
  v_latest jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.gm_is_active_profile()
     OR public.gm_current_role() IS DISTINCT FROM 'guarda' OR v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_original_occurrence_id IS NULL THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_original
  FROM public.ocorrencias
  WHERE id = p_original_occurrence_id;
  IF NOT FOUND OR v_original.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
  END IF;
  IF v_original.ocorrencia_original_id IS NOT NULL
     OR (v_original.criado_por IS DISTINCT FROM v_actor AND NOT EXISTS (
       SELECT 1 FROM public.ocorrencia_guardas AS g
       WHERE g.ocorrencia_id = v_original.id
         AND g.guarda_id = v_actor
         AND g.esta_ativo IS TRUE
     )) THEN
    RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.ocorrencias AS r
    WHERE r.ocorrencia_original_id = v_original.id
      AND r.status = 'pending_rectification'
      AND r.deleted_at IS NULL
  ) INTO v_pending_exists;

  SELECT jsonb_build_object(
    'id', r.id,
    'status', r.status,
    'requested_at', r.solicitada_em,
    'version_number', r.numero_versao,
    'justification', r.solicitacao_retificacao_justificativa,
    'rejection_reason', CASE WHEN r.status = 'rectification_rejected' THEN r.motivo_rejeicao ELSE NULL END
  ) INTO v_latest
  FROM public.ocorrencias AS r
  WHERE r.ocorrencia_original_id = v_original.id
    AND r.solicitada_por = v_actor
    AND r.deleted_at IS NULL
    AND r.status IN ('pending_rectification','rectified','rectification_rejected')
  ORDER BY r.solicitada_em DESC NULLS LAST, r.id DESC
  LIMIT 1;

  v_can_request := coalesce(v_original.status = 'synced'
    AND v_original.esta_ativa IS TRUE
    AND v_original.deleted_at IS NULL
    AND NOT v_pending_exists, false);
  IF v_original.status IS DISTINCT FROM 'synced' OR v_original.esta_ativa IS DISTINCT FROM true THEN
    v_reason := 'not_eligible';
  ELSIF v_pending_exists THEN
    v_reason := 'already_pending';
  END IF;

  RETURN jsonb_build_object(
    'original_occurrence_id', v_original.id,
    'can_request', v_can_request,
    'reason_code', v_reason,
    'pending_exists', v_pending_exists,
    'my_latest_request', v_latest
  );
END;
$function$;
ALTER FUNCTION public.gm_occurrence_retification_readiness(uuid) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_occurrence_retification_readiness(uuid) FROM PUBLIC, anon, service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.gm_occurrence_retification_readiness(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.gm_list_occurrence_retifications(
  p_bucket text,
  p_page_size integer DEFAULT 25,
  p_cursor_requested_at timestamp without time zone DEFAULT NULL,
  p_cursor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_items jsonb;
  v_has_more boolean := false;
  v_cursor jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.gm_is_active_profile() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_bucket IS NULL OR p_bucket NOT IN ('pending','history','mine')
     OR p_page_size IS NULL OR p_page_size < 1 OR p_page_size > 100
     OR ((p_cursor_requested_at IS NULL) <> (p_cursor_id IS NULL)) THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;
  IF p_bucket IN ('pending','history') AND NOT public.gm_is_manager() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_bucket = 'mine' AND public.gm_current_role() IS DISTINCT FROM 'guarda' THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  WITH fetched AS (
    SELECT
      r.id,
      r.ocorrencia_original_id AS original_occurrence_id,
      r.status,
      r.numero_versao AS version_number,
      r.solicitada_em AS requested_at,
      r.solicitacao_retificacao_justificativa AS justification,
      r.rejeitada_em,
      r.aprovada_em,
      r.motivo_rejeicao,
      o.numero_ocorrencia AS occurrence_number,
      o.numero_temporario AS temporary_number,
      CASE WHEN p_bucket = 'mine' THEN NULL::text ELSE u.nome_completo END AS requester_name
    FROM public.ocorrencias AS r
    LEFT JOIN public.ocorrencias AS o ON o.id = r.ocorrencia_original_id
    LEFT JOIN public.usuarios AS u ON u.id = r.solicitada_por
    WHERE r.ocorrencia_original_id IS NOT NULL
      AND r.solicitada_em IS NOT NULL
      AND r.deleted_at IS NULL
      AND (o.id IS NULL OR o.deleted_at IS NULL)
      AND (
        (p_bucket = 'pending' AND r.status = 'pending_rectification')
        OR (p_bucket = 'history' AND r.status IN ('rectified','rectification_rejected'))
        OR (p_bucket = 'mine' AND r.solicitada_por = v_actor
            AND r.status IN ('pending_rectification','rectified','rectification_rejected'))
      )
      AND (
        p_cursor_requested_at IS NULL
        OR (r.solicitada_em, r.id) < (p_cursor_requested_at, p_cursor_id)
      )
    ORDER BY r.solicitada_em DESC, r.id DESC
    LIMIT (p_page_size + 1)
  ), page AS (
    SELECT * FROM fetched
    ORDER BY requested_at DESC, id DESC
    LIMIT p_page_size
  )
  SELECT
    coalesce(jsonb_agg(jsonb_build_object(
      'id', page.id,
      'original_occurrence_id', page.original_occurrence_id,
      'status', page.status,
      'version_number', page.version_number,
      'requested_at', page.requested_at,
      'requester_name', page.requester_name,
      'occurrence_number', page.occurrence_number,
      'temporary_number', page.temporary_number,
      'justification_preview', left(coalesce(page.justification, ''), 180),
      'decision_at', coalesce(page.aprovada_em, page.rejeitada_em),
      'decision_reason', CASE WHEN page.status = 'rectification_rejected'
        THEN left(coalesce(page.motivo_rejeicao, ''), 1000) ELSE NULL END
    ) ORDER BY page.requested_at DESC, page.id DESC), '[]'::jsonb),
    (SELECT count(*) > p_page_size FROM fetched),
    (SELECT jsonb_build_object('requested_at', last_row.requested_at, 'id', last_row.id)
     FROM page AS last_row
     ORDER BY last_row.requested_at ASC, last_row.id ASC
     LIMIT 1)
  INTO v_items, v_has_more, v_cursor
  FROM page;

  IF NOT v_has_more THEN
    v_cursor := NULL;
  END IF;
  RETURN jsonb_build_object(
    'items', coalesce(v_items, '[]'::jsonb),
    'has_more', v_has_more,
    'next_cursor', v_cursor
  );
END;
$function$;
ALTER FUNCTION public.gm_list_occurrence_retifications(text, integer, timestamp without time zone, uuid) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_list_occurrence_retifications(text, integer, timestamp without time zone, uuid) FROM PUBLIC, anon, service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.gm_list_occurrence_retifications(text, integer, timestamp without time zone, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.gm_get_occurrence_retification_detail(
  p_retification_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_request public.ocorrencias%ROWTYPE;
  v_original public.ocorrencias%ROWTYPE;
  v_requester_name text;
  v_decider_name text;
  v_diff jsonb;
  v_original_involved jsonb;
  v_proposal_involved jsonb;
  v_is_consistent_original boolean := false;
BEGIN
  IF auth.uid() IS NULL OR NOT public.gm_is_active_profile()
     OR NOT public.gm_is_manager() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_retification_id IS NULL THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_request
  FROM public.ocorrencias AS r
  WHERE r.id = p_retification_id
    AND r.ocorrencia_original_id IS NOT NULL
    AND r.deleted_at IS NULL;
  IF NOT FOUND OR v_request.solicitada_por IS NULL
     OR v_request.solicitada_em IS NULL
     OR v_request.status IS NULL
     OR v_request.status NOT IN ('pending_rectification','rectified','rectification_rejected') THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_request.status = 'pending_rectification' AND v_request.solicitada_por = v_actor THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_original
  FROM public.ocorrencias AS o
  WHERE o.id = v_request.ocorrencia_original_id
    AND o.ocorrencia_original_id IS NULL
    AND o.deleted_at IS NULL;
  IF NOT FOUND OR v_original.criado_por IS DISTINCT FROM v_request.criado_por THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_request.status = 'pending_rectification'
     AND (v_original.status <> 'synced' OR v_original.esta_ativa IS DISTINCT FROM true) THEN
    RAISE EXCEPTION 'version_conflict' USING ERRCODE = '40001';
  END IF;
  IF v_original.status = 'synced' AND v_original.esta_ativa IS TRUE THEN
    v_is_consistent_original := true;
  ELSIF v_original.status = 'rectified' AND v_original.esta_ativa IS FALSE THEN
    v_is_consistent_original := true;
  END IF;
  IF NOT v_is_consistent_original THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_request.status = 'rectified'
     AND (v_request.esta_ativa IS DISTINCT FROM true
          OR v_original.status <> 'rectified' OR v_original.esta_ativa IS DISTINCT FROM false) THEN
    RAISE EXCEPTION 'version_conflict' USING ERRCODE = '40001';
  END IF;
  IF v_request.status = 'rectification_rejected' AND v_request.esta_ativa IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'version_conflict' USING ERRCODE = '40001';
  END IF;
  IF jsonb_typeof(v_request.versao_original) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
  END IF;

  SELECT u.nome_completo INTO v_requester_name
  FROM public.usuarios AS u WHERE u.id = v_request.solicitada_por;
  SELECT u.nome_completo INTO v_decider_name
  FROM public.usuarios AS u
  WHERE u.id = coalesce(v_request.aprovada_por, v_request.rejeitada_por);

  v_diff := gm_retifications_private.occurrence_retification_diff(
    v_request.versao_original, to_jsonb(v_request)
  );
  SELECT coalesce(jsonb_agg(jsonb_build_object('tipo', e.tipo, 'nome_completo', e.nome_completo)
                             ORDER BY e.tipo, e.nome_completo, e.id), '[]'::jsonb)
  INTO v_original_involved
  FROM public.envolvidos AS e
  WHERE e.ocorrencia_id = v_original.id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('tipo', e.tipo, 'nome_completo', e.nome_completo)
                             ORDER BY e.tipo, e.nome_completo, e.id), '[]'::jsonb)
  INTO v_proposal_involved
  FROM public.envolvidos AS e
  WHERE e.ocorrencia_id = v_request.id;

  RETURN jsonb_build_object(
    'id', v_request.id,
    'original_occurrence_id', v_original.id,
    'status', v_request.status,
    'version_number', v_request.numero_versao,
    'requested_at', v_request.solicitada_em,
    'requester_name', v_requester_name,
    'justification', v_request.solicitacao_retificacao_justificativa,
    'decision_at', coalesce(v_request.aprovada_em, v_request.rejeitada_em),
    'decider_name', v_decider_name,
    'decision_reason', CASE WHEN v_request.status = 'rectification_rejected' THEN v_request.motivo_rejeicao ELSE NULL END,
    'occurrence_number', v_original.numero_ocorrencia,
    'temporary_number', v_original.numero_temporario,
    'diff', v_diff,
    'original_involved', v_original_involved,
    'proposal_involved', v_proposal_involved
  );
END;
$function$;
ALTER FUNCTION public.gm_get_occurrence_retification_detail(uuid) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_get_occurrence_retification_detail(uuid) FROM PUBLIC, anon, service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.gm_get_occurrence_retification_detail(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
