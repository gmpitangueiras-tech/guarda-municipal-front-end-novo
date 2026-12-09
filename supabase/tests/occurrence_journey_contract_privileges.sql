-- Teste de catálogo da Fase 2.
-- Executar somente após aplicar as migrations em banco de desenvolvimento.
-- Não cria usuários, rascunhos, ocorrências ou qualquer dado operacional.
BEGIN;

DO $test$
DECLARE
  v_drafts regclass := to_regclass('gm_occurrence_private.journey_drafts');
  v_audit regclass := to_regclass('gm_occurrence_private.journey_draft_audit');
  v_audit_sequence regclass;
  v_public_rpc oid;
  v_public_rpc_name text;
  v_public_rpc_count integer;
  v_public_definer boolean;
  v_public_acl aclitem[];
  v_public_owner oid;
  v_settings text[];
  v_table_acl aclitem[];
  v_table_owner oid;
BEGIN
  IF v_drafts IS NULL OR v_audit IS NULL THEN
    RAISE EXCEPTION 'missing_journey_private_table';
  END IF;
  SELECT pg_get_serial_sequence('gm_occurrence_private.journey_draft_audit', 'id')::regclass
  INTO v_audit_sequence;
  IF v_audit_sequence IS NULL THEN
    RAISE EXCEPTION 'journey_audit_identity_sequence_missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class AS c
    WHERE c.oid = v_drafts AND c.relrowsecurity IS TRUE
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_class AS c
    WHERE c.oid = v_audit AND c.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'journey_rls_not_enabled';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies AS p
    WHERE p.schemaname = 'gm_occurrence_private'
      AND p.tablename IN ('journey_drafts', 'journey_draft_audit')
  ) THEN
    RAISE EXCEPTION 'private_journey_table_has_client_policy';
  END IF;

  SELECT c.relacl, c.relowner INTO v_table_acl, v_table_owner
  FROM pg_class AS c WHERE c.oid = v_drafts;
  IF EXISTS (
    SELECT 1 FROM aclexplode(COALESCE(v_table_acl, acldefault('r', v_table_owner))) AS a
    WHERE a.grantee IN (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid, 'service_role'::regrole::oid)
  ) THEN
    RAISE EXCEPTION 'direct_draft_table_privilege_granted';
  END IF;

  SELECT c.relacl, c.relowner INTO v_table_acl, v_table_owner
  FROM pg_class AS c WHERE c.oid = v_audit;
  IF EXISTS (
    SELECT 1 FROM aclexplode(COALESCE(v_table_acl, acldefault('r', v_table_owner))) AS a
    WHERE a.grantee IN (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid, 'service_role'::regrole::oid)
  ) THEN
    RAISE EXCEPTION 'direct_journey_audit_privilege_granted';
  END IF;
  SELECT c.relacl, c.relowner INTO v_table_acl, v_table_owner
  FROM pg_class AS c WHERE c.oid = v_audit_sequence;
  IF EXISTS (
    SELECT 1 FROM aclexplode(COALESCE(v_table_acl, acldefault('S', v_table_owner))) AS a
    WHERE a.grantee IN (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid, 'service_role'::regrole::oid)
  ) THEN
    RAISE EXCEPTION 'direct_journey_audit_sequence_privilege_granted';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns AS c
    WHERE c.table_schema = 'gm_occurrence_private'
      AND c.table_name = 'journey_draft_audit'
      AND c.column_name IN ('answers', 'payload', 'relato', 'cpf', 'rg', 'telefone', 'endereco', 'anexos')
  ) THEN
    RAISE EXCEPTION 'sensitive_payload_column_in_journey_audit';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger AS t
    WHERE t.tgrelid = v_drafts AND t.tgname = 'journey_drafts_audit_after_change'
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'journey_audit_trigger_missing';
  END IF;

  IF to_regprocedure('public.gm_start_occurrence_journey_draft(text,uuid,jsonb)') IS NULL
     OR to_regprocedure('public.gm_save_occurrence_journey_step(uuid,text,jsonb,integer)') IS NULL
     OR to_regprocedure('public.gm_get_occurrence_journey_draft(uuid)') IS NULL
     OR to_regprocedure('public.gm_validate_occurrence_journey_ready(uuid,integer)') IS NULL
     OR to_regprocedure('public.gm_finalize_occurrence_journey_draft(uuid,integer,boolean)') IS NULL THEN
    RAISE EXCEPTION 'required_journey_rpc_missing';
  END IF;
  SELECT count(*) INTO v_public_rpc_count
  FROM pg_proc AS p JOIN pg_namespace AS n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN (
      'gm_start_occurrence_journey_draft', 'gm_save_occurrence_journey_step',
      'gm_get_occurrence_journey_draft', 'gm_validate_occurrence_journey_ready',
      'gm_finalize_occurrence_journey_draft'
    );
  IF v_public_rpc_count <> 5 THEN
    RAISE EXCEPTION 'unexpected_journey_rpc_overload_count: %', v_public_rpc_count;
  END IF;

  FOR v_public_rpc IN
    SELECT p.oid
    FROM pg_proc AS p JOIN pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'gm_start_occurrence_journey_draft', 'gm_save_occurrence_journey_step',
        'gm_get_occurrence_journey_draft', 'gm_validate_occurrence_journey_ready',
        'gm_finalize_occurrence_journey_draft'
      )
  LOOP
    SELECT p.prosecdef, p.proacl, p.proowner, p.proconfig, p.proname
    INTO v_public_definer, v_public_acl, v_public_owner, v_settings, v_public_rpc_name
    FROM pg_proc AS p WHERE p.oid = v_public_rpc;
    IF NOT has_function_privilege('authenticated', v_public_rpc, 'EXECUTE')
       OR has_function_privilege('anon', v_public_rpc, 'EXECUTE')
       OR has_function_privilege('service_role', v_public_rpc, 'EXECUTE')
       OR EXISTS (
         SELECT 1 FROM aclexplode(COALESCE(v_public_acl, acldefault('f', v_public_owner))) AS a
         WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
       ) THEN
      RAISE EXCEPTION 'unexpected_public_journey_rpc_grants';
    END IF;
    IF NOT (COALESCE(v_settings, ARRAY[]::text[]) @> ARRAY['search_path=""']::text[]) THEN
      RAISE EXCEPTION 'unsafe_journey_rpc_search_path';
    END IF;
    IF v_public_definer IS DISTINCT FROM (v_public_rpc_name <> 'gm_finalize_occurrence_journey_draft') THEN
      RAISE EXCEPTION 'unexpected_journey_rpc_security_mode: %', v_public_rpc_name;
    END IF;
  END LOOP;

  SELECT p.prosecdef INTO v_public_definer
  FROM pg_proc AS p
  WHERE p.oid = to_regprocedure('public.gm_finalize_occurrence_journey_draft(uuid,integer,boolean)');
  IF v_public_definer IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'journey_finalize_must_remain_invoker';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.gm_finalize_occurrence_journey_draft(uuid,integer,boolean)', 'EXECUTE') THEN
    RAISE EXCEPTION 'journey_finalize_not_granted_to_authenticated';
  END IF;

  IF to_regprocedure('public.gm_registrar_ocorrencia(jsonb,jsonb)') IS NULL
     OR to_regprocedure('public.gm_completar_bo(uuid,timestamp without time zone,text,text,uuid)') IS NULL
     OR to_regprocedure('public.gm_registrar_ocorrencia_idempotente(jsonb,jsonb,uuid)') IS NULL THEN
    RAISE EXCEPTION 'legacy_or_idempotent_occurrence_contract_missing';
  END IF;
  SELECT p.prosecdef INTO v_public_definer
  FROM pg_proc AS p
  WHERE p.oid = to_regprocedure('public.gm_registrar_ocorrencia_idempotente(jsonb,jsonb,uuid)');
  IF v_public_definer IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'idempotent_creation_rpc_must_remain_invoker';
  END IF;
END;
$test$;

ROLLBACK;
