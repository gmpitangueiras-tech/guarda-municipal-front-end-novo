-- Etapa 2 — criação de ocorrência idempotente para futuras sincronizações offline.
-- A RPC legada gm_registrar_ocorrencia(jsonb,jsonb) permanece inalterada.
-- A RPC nova é SECURITY INVOKER para que a lógica legada continue sob o papel
-- authenticated e preserve as policies/RLS operacionais. Helpers privados e
-- estreitos gerenciam recibos e validam somente a ocorrência recém-criada;
-- nenhum deles grava diretamente nas tabelas operacionais.
-- Migration aditiva; não aplicar em Supabase sem autorização específica.
BEGIN;

CREATE SCHEMA IF NOT EXISTS gm_occurrence_private AUTHORIZATION postgres;
ALTER SCHEMA gm_occurrence_private OWNER TO postgres;
REVOKE ALL PRIVILEGES ON SCHEMA gm_occurrence_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE gm_occurrence_private.creation_idempotency_receipts (
  actor_profile_id uuid NOT NULL REFERENCES public.usuarios(id) ON DELETE RESTRICT,
  idempotency_key uuid NOT NULL,
  payload_version smallint NOT NULL DEFAULT 1 CHECK (payload_version = 1),
  payload_hash bytea NOT NULL CHECK (octet_length(payload_hash) = 32),
  occurrence_id uuid NOT NULL REFERENCES public.ocorrencias(id) ON DELETE RESTRICT,
  receipt jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creation_idempotency_receipt_pkey PRIMARY KEY (actor_profile_id, idempotency_key),
  CONSTRAINT creation_idempotency_receipt_minimal_ck CHECK (
    jsonb_typeof(receipt) = 'object'
    AND receipt ?& ARRAY['id', 'numero_ocorrencia', 'modo_criacao', 'gravidade', 'status']
    AND receipt->>'id' = occurrence_id::text
    AND receipt->>'status' = 'synced'
  )
);
ALTER TABLE gm_occurrence_private.creation_idempotency_receipts OWNER TO postgres;
ALTER TABLE gm_occurrence_private.creation_idempotency_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE gm_occurrence_private.creation_idempotency_receipts FROM PUBLIC, anon, authenticated, service_role;
COMMENT ON TABLE gm_occurrence_private.creation_idempotency_receipts IS
  'Recibos mínimos e hash SHA-256 para retries de criação de BO; não armazena payload operacional.';

-- A role autenticada recebe somente USAGE no schema para chamar estes helpers.
-- A tabela continua sem grants nem policies; helpers validam JWT/perfil e
-- jamais retornam ou aceitam payload persistido.
GRANT USAGE ON SCHEMA gm_occurrence_private TO authenticated;

CREATE OR REPLACE FUNCTION gm_occurrence_private.begin_creation_idempotency(
  p_dados jsonb,
  p_equipe jsonb,
  p_idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_payload_hash bytea;
  v_canonical_payload jsonb;
  v_existing gm_occurrence_private.creation_idempotency_receipts%ROWTYPE;
  v_nonce uuid;
BEGIN
  -- Valores transaction-local vinculam o helper de finalização a esta chamada.
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_actor', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_key', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_hash', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_nonce', '', true);

  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR auth.uid() IS NULL
     OR v_actor IS NULL
     OR public.gm_is_active_profile() IS NOT TRUE THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_idempotency_key IS NULL
     OR p_dados IS NULL
     OR jsonb_typeof(p_dados) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;

  -- JSONB ordena as chaves e elimina diferenças de whitespace. O conteúdo não
  -- é persistido; somente seu hash SHA-256 é armazenado.
  v_canonical_payload := jsonb_build_object(
    'payload_version', 1,
    'p_dados', p_dados,
    'p_equipe', p_equipe
  );
  v_payload_hash := extensions.digest(
    pg_catalog.convert_to(v_canonical_payload::text, 'UTF8'),
    'sha256'
  );

  -- O lock transacional persiste até commit/rollback da RPC pública.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text || ':' || p_idempotency_key::text, 0)
  );

  SELECT *
    INTO v_existing
    FROM gm_occurrence_private.creation_idempotency_receipts AS r
   WHERE r.actor_profile_id = v_actor
     AND r.idempotency_key = p_idempotency_key
   FOR UPDATE;

  IF FOUND THEN
    IF v_existing.payload_version <> 1 OR v_existing.payload_hash <> v_payload_hash THEN
      RAISE EXCEPTION 'idempotency_key_reused' USING ERRCODE = '22023';
    END IF;
    IF v_existing.receipt IS NULL
       OR jsonb_typeof(v_existing.receipt) IS DISTINCT FROM 'object'
       OR v_existing.receipt->>'id' IS DISTINCT FROM v_existing.occurrence_id::text
       OR v_existing.receipt->>'status' IS DISTINCT FROM 'synced' THEN
      RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
    END IF;
    RETURN jsonb_build_object('action', 'replay', 'receipt', v_existing.receipt);
  END IF;

  v_nonce := pg_catalog.gen_random_uuid();
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_actor', v_actor::text, true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_key', p_idempotency_key::text, true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_hash', pg_catalog.encode(v_payload_hash, 'hex'), true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_nonce', v_nonce::text, true);

  RETURN jsonb_build_object('action', 'create');
END;
$function$;
ALTER FUNCTION gm_occurrence_private.begin_creation_idempotency(jsonb, jsonb, uuid) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION gm_occurrence_private.begin_creation_idempotency(jsonb, jsonb, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gm_occurrence_private.begin_creation_idempotency(jsonb, jsonb, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION gm_occurrence_private.finish_creation_idempotency(
  p_dados jsonb,
  p_equipe jsonb,
  p_idempotency_key uuid,
  p_server_result jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_payload_hash bytea;
  v_canonical_payload jsonb;
  v_nonce text;
  v_occurrence_id uuid;
  v_numero_ocorrencia public.ocorrencias.numero_ocorrencia%TYPE;
  v_gravidade text;
  v_modo text;
  v_receipt jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR auth.uid() IS NULL
     OR v_actor IS NULL
     OR public.gm_is_active_profile() IS NOT TRUE THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF p_idempotency_key IS NULL
     OR p_dados IS NULL
     OR jsonb_typeof(p_dados) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_server_result) IS DISTINCT FROM 'object'
     OR nullif(p_server_result->>'id', '') IS NULL
     OR p_server_result->>'status' IS DISTINCT FROM 'synced' THEN
    RAISE EXCEPTION 'invalid_payload' USING ERRCODE = '22023';
  END IF;

  v_nonce := nullif(current_setting('gm_occurrence_private.create_nonce', true), '');
  IF v_nonce IS NULL
     OR current_setting('gm_occurrence_private.create_actor', true) IS DISTINCT FROM v_actor::text
     OR current_setting('gm_occurrence_private.create_key', true) IS DISTINCT FROM p_idempotency_key::text THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  v_canonical_payload := jsonb_build_object(
    'payload_version', 1,
    'p_dados', p_dados,
    'p_equipe', p_equipe
  );
  v_payload_hash := extensions.digest(
    pg_catalog.convert_to(v_canonical_payload::text, 'UTF8'),
    'sha256'
  );
  IF current_setting('gm_occurrence_private.create_hash', true)
     IS DISTINCT FROM pg_catalog.encode(v_payload_hash, 'hex') THEN
    RAISE EXCEPTION 'idempotency_key_reused' USING ERRCODE = '22023';
  END IF;

  BEGIN
    v_occurrence_id := (p_server_result->>'id')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
  END;

  -- O resultado precisa corresponder a ocorrência desta pessoa, criada e
  -- concluída na mesma transação; impede forjar recibos por chamada isolada.
  SELECT o.numero_ocorrencia, o.gravidade, o.modo_criacao
    INTO v_numero_ocorrencia, v_gravidade, v_modo
    FROM public.ocorrencias AS o
   WHERE o.id = v_occurrence_id
     AND o.criado_por = v_actor
     AND o.status = 'synced'
     AND o.origem_criacao = 'app'
     AND o.esta_ativa IS TRUE
     AND o.deleted_at IS NULL
     AND o.criado_em = now()::timestamp without time zone
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_eligible' USING ERRCODE = 'P0001';
  END IF;

  v_receipt := jsonb_build_object(
    'id', v_occurrence_id,
    'numero_ocorrencia', v_numero_ocorrencia,
    'modo_criacao', v_modo,
    'gravidade', v_gravidade,
    'status', 'synced'
  );

  INSERT INTO gm_occurrence_private.creation_idempotency_receipts (
    actor_profile_id, idempotency_key, payload_version, payload_hash, occurrence_id, receipt
  ) VALUES (
    v_actor, p_idempotency_key, 1, v_payload_hash, v_occurrence_id, v_receipt
  );

  PERFORM pg_catalog.set_config('gm_occurrence_private.create_actor', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_key', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_hash', '', true);
  PERFORM pg_catalog.set_config('gm_occurrence_private.create_nonce', '', true);
  RETURN v_receipt;
END;
$function$;
ALTER FUNCTION gm_occurrence_private.finish_creation_idempotency(jsonb, jsonb, uuid, jsonb) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION gm_occurrence_private.finish_creation_idempotency(jsonb, jsonb, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION gm_occurrence_private.finish_creation_idempotency(jsonb, jsonb, uuid, jsonb)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.gm_registrar_ocorrencia_idempotente(
  p_dados jsonb,
  p_equipe jsonb,
  p_idempotency_key uuid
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
  IF current_user IS DISTINCT FROM 'authenticated'
     OR auth.role() IS DISTINCT FROM 'authenticated' THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  v_start := gm_occurrence_private.begin_creation_idempotency(p_dados, p_equipe, p_idempotency_key);
  IF jsonb_typeof(v_start) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
  END IF;
  IF v_start->>'action' = 'replay' THEN
    IF jsonb_typeof(v_start->'receipt') IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
    END IF;
    RETURN v_start->'receipt';
  END IF;
  IF v_start->>'action' IS DISTINCT FROM 'create' THEN
    RAISE EXCEPTION 'service_unavailable' USING ERRCODE = 'P0001';
  END IF;

  -- Esta chamada mantém o contexto SECURITY INVOKER da sessão authenticated,
  -- preservando RLS e as validações já existentes da RPC legada.
  v_server_result := public.gm_registrar_ocorrencia(p_dados, p_equipe);

  RETURN gm_occurrence_private.finish_creation_idempotency(
    p_dados, p_equipe, p_idempotency_key, v_server_result
  );
END;
$function$;
ALTER FUNCTION public.gm_registrar_ocorrencia_idempotente(jsonb, jsonb, uuid) OWNER TO postgres;
REVOKE ALL PRIVILEGES ON FUNCTION public.gm_registrar_ocorrencia_idempotente(jsonb, jsonb, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gm_registrar_ocorrencia_idempotente(jsonb, jsonb, uuid)
  TO authenticated;
COMMENT ON FUNCTION public.gm_registrar_ocorrencia_idempotente(jsonb, jsonb, uuid) IS
  'Cria BO idempotente por perfil e chave UUID; retry igual retorna recibo mínimo; payload divergente é recusado.';

COMMIT;
