-- Etapa 8 — correção aditiva da RPC pública idempotente.
-- Não altera a RPC legada nem cria dados operacionais.
BEGIN;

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
