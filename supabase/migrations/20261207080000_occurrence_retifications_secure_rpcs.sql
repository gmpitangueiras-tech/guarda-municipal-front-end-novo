-- Etapa 2 — proposta local de backend seguro para retificações de BO.
-- Aplicada no Supabase ativo wswezvcxfljzcttpqkch em 2026-12-07.
-- Não fecha INSERT/UPDATE diretos nem a leitura ampla por RLS; não publicar
-- até compatibilizar o BO Mobile e revisar as policies de leitura.
BEGIN;

-- O contrato do app não permite que o solicitante decida o próprio pedido.
-- A assinatura/retorno permanecem compatíveis com a RPC já usada pelo BO Mobile.
CREATE OR REPLACE FUNCTION public.gm_approve_occurrence_retification(p_retification_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_request public.ocorrencias%ROWTYPE;
  v_original public.ocorrencias%ROWTYPE;
  v_now timestamp without time zone := timezone('America/Sao_Paulo', now());
  v_result jsonb;
BEGIN
  IF NOT public.gm_is_active_profile() OR NOT public.gm_is_manager() OR v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_request
  FROM public.ocorrencias
  WHERE id = p_retification_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_request.status <> 'pending_rectification'
     OR v_request.ocorrencia_original_id IS NULL
     OR v_request.solicitada_por IS NULL THEN
    RAISE EXCEPTION 'not_pending' USING ERRCODE = '55000';
  END IF;
  IF v_request.solicitada_por = v_actor THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_original
  FROM public.ocorrencias
  WHERE id = v_request.ocorrencia_original_id
  FOR UPDATE;
  IF NOT FOUND OR v_original.ocorrencia_original_id IS NOT NULL
     OR v_original.criado_por IS DISTINCT FROM v_request.criado_por THEN
    RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
  END IF;

  IF v_original.status = 'synced' AND v_original.esta_ativa = true THEN
    UPDATE public.ocorrencias
    SET esta_ativa = false,
        status = 'rectified',
        atualizado_em = v_now,
        atualizado_por = v_actor
    WHERE id = v_original.id
      AND status = 'synced'
      AND esta_ativa = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'version_conflict' USING ERRCODE = '40001';
    END IF;
  ELSIF v_original.status <> 'rectified' OR v_original.esta_ativa IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.ocorrencias AS r
  SET status = 'rectified',
      esta_ativa = true,
      numero_ocorrencia = v_original.numero_ocorrencia,
      justificativa_retificacao = r.solicitacao_retificacao_justificativa,
      retificado_em = v_now,
      retificado_por = v_actor,
      aprovada_em = v_now,
      aprovada_por = v_actor,
      atualizado_em = v_now,
      atualizado_por = v_actor,
      data_hora_finalizacao = v_now
  WHERE r.id = p_retification_id
    AND r.status = 'pending_rectification'
  RETURNING to_jsonb(r) INTO v_result;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'version_conflict' USING ERRCODE = '40001';
  END IF;

  RETURN v_result;
END;
$function$;

REVOKE ALL PRIVILEGES
  ON FUNCTION public.gm_approve_occurrence_retification(uuid)
  FROM PUBLIC, anon, service_role, authenticated;
GRANT EXECUTE
  ON FUNCTION public.gm_approve_occurrence_retification(uuid)
  TO authenticated;

COMMENT ON FUNCTION public.gm_approve_occurrence_retification(uuid) IS
  'Aprova atomicamente uma retificação pendente; Supervisor/Admin ativo diferente do solicitante. Compatível com assinatura legada.';
ALTER FUNCTION public.gm_approve_occurrence_retification(uuid) OWNER TO postgres;

-- Cria proposta nova a partir do original e copia os envolvidos dentro da mesma
-- transação. O cliente envia somente campos retificáveis; solicitante, status,
-- histórico, datas, identificadores, anexos e assinaturas são controlados aqui.
CREATE OR REPLACE FUNCTION public.gm_request_occurrence_retification(
  p_original_occurrence_id uuid,
  p_justification text,
  p_fields jsonb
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
  v_fields jsonb;
  v_row jsonb;
  v_before jsonb;
  v_value jsonb;
  v_key text;
  v_changed jsonb := '[]'::jsonb;
  v_justification text;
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
  IF NOT public.gm_is_active_profile()
     OR public.gm_current_role() IS DISTINCT FROM 'guarda'
     OR v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_original_occurrence_id IS NULL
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
  -- HTML date controls represent a cleared optional date as an empty string.
  IF v_fields ? 'data_bo' AND v_fields->>'data_bo' = '' THEN
    v_fields := jsonb_set(v_fields, '{data_bo}', 'null'::jsonb, true);
  END IF;

  SELECT * INTO v_original
  FROM public.ocorrencias
  WHERE id = p_original_occurrence_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_original.ocorrencia_original_id IS NOT NULL
     OR v_original.status <> 'synced'
     OR v_original.esta_ativa IS DISTINCT FROM true
     OR v_original.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
  END IF;
  IF v_original.criado_por IS DISTINCT FROM v_actor
     AND NOT EXISTS (
       SELECT 1
       FROM public.ocorrencia_guardas AS g
       WHERE g.ocorrencia_id = v_original.id
         AND g.guarda_id = v_actor
         AND g.esta_ativo IS TRUE
     ) THEN
    RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.ocorrencias AS r
    WHERE r.ocorrencia_original_id = v_original.id
      AND r.status = 'pending_rectification'
  ) THEN
    RAISE EXCEPTION 'already_pending' USING ERRCODE = '23505';
  END IF;

  v_before := to_jsonb(v_original);
  v_row := v_before || v_fields;
  v_proposal := jsonb_populate_record(v_original, v_row);

  -- Persistir apenas diferenças reais; o cliente não fornece JSON de diff.
  FOR v_key IN SELECT jsonb_object_keys(v_fields) LOOP
    IF (to_jsonb(v_proposal)->v_key) IS DISTINCT FROM (v_before->v_key) THEN
      v_changed := v_changed || jsonb_build_array(jsonb_build_object(
        'campo', v_key,
        'antes', v_before->v_key,
        'depois', to_jsonb(v_proposal)->v_key,
        'label', v_key
      ));
    END IF;
  END LOOP;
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

  INSERT INTO public.ocorrencias
  SELECT v_proposal.*
  RETURNING * INTO v_proposal;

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

  -- Não clona anexos nem objetos de Storage, e não copia assinaturas privadas.
  RETURN jsonb_build_object(
    'id', v_proposal.id,
    'original_occurrence_id', v_original.id,
    'status', v_proposal.status,
    'requested_at', v_proposal.solicitada_em,
    'justification', v_proposal.solicitacao_retificacao_justificativa,
    'version_number', v_proposal.numero_versao,
    'changed_fields', v_changed
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'already_pending' USING ERRCODE = '23505';
  WHEN invalid_text_representation OR datetime_field_overflow OR not_null_violation OR check_violation THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
END;
$function$;

REVOKE ALL PRIVILEGES
  ON FUNCTION public.gm_request_occurrence_retification(uuid, text, jsonb)
  FROM PUBLIC, anon, service_role, authenticated;
GRANT EXECUTE
  ON FUNCTION public.gm_request_occurrence_retification(uuid, text, jsonb)
  TO authenticated;

COMMENT ON FUNCTION public.gm_request_occurrence_retification(uuid, text, jsonb) IS
  'Cria pedido de retificação somente para Guarda ativo autor/membro ativo da equipe; valida allowlist e copia envolvidos atomicamente. Não copia anexos nem assinaturas.';
ALTER FUNCTION public.gm_request_occurrence_retification(uuid, text, jsonb) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.gm_reject_occurrence_retification(
  p_retification_id uuid,
  p_reason text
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
  v_now timestamp without time zone := timezone('America/Sao_Paulo', now());
  v_result jsonb;
  v_reason text := regexp_replace(coalesce(p_reason, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g');
BEGIN
  IF NOT public.gm_is_active_profile()
     OR NOT public.gm_is_manager()
     OR v_actor IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_retification_id IS NULL OR char_length(v_reason) < 10 THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_request
  FROM public.ocorrencias
  WHERE id = p_retification_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_request.status <> 'pending_rectification'
     OR v_request.ocorrencia_original_id IS NULL
     OR v_request.solicitada_por IS NULL THEN
    RAISE EXCEPTION 'not_pending' USING ERRCODE = '55000';
  END IF;
  IF v_request.solicitada_por = v_actor THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_original
  FROM public.ocorrencias
  WHERE id = v_request.ocorrencia_original_id
  FOR UPDATE;
  IF NOT FOUND
     OR v_original.ocorrencia_original_id IS NOT NULL
     OR v_original.criado_por IS DISTINCT FROM v_request.criado_por
     OR v_original.status <> 'synced'
     OR v_original.esta_ativa IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'version_conflict' USING ERRCODE = '40001';
  END IF;

  UPDATE public.ocorrencias AS r
  SET status = 'rectification_rejected',
      esta_ativa = false,
      rejeitada_em = v_now,
      rejeitada_por = v_actor,
      motivo_rejeicao = v_reason,
      atualizado_em = v_now,
      atualizado_por = v_actor
  WHERE r.id = p_retification_id
    AND r.status = 'pending_rectification'
  RETURNING to_jsonb(r) INTO v_result;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'version_conflict' USING ERRCODE = '40001';
  END IF;
  RETURN v_result;
END;
$function$;

REVOKE ALL PRIVILEGES
  ON FUNCTION public.gm_reject_occurrence_retification(uuid, text)
  FROM PUBLIC, anon, service_role, authenticated;
GRANT EXECUTE
  ON FUNCTION public.gm_reject_occurrence_retification(uuid, text)
  TO authenticated;

COMMENT ON FUNCTION public.gm_reject_occurrence_retification(uuid, text) IS
  'Rejeita atomicamente pedido pendente por Supervisor/Admin ativo diferente do solicitante; exige motivo >= 10 caracteres e preserva original.';
ALTER FUNCTION public.gm_reject_occurrence_retification(uuid, text) OWNER TO postgres;

NOTIFY pgrst, 'reload schema';
COMMIT;
