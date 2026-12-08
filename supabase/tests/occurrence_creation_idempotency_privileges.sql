-- Contrato de segurança da Etapa 2.
-- Executar somente em banco local/não produtivo depois de aplicar a migration.
-- Este teste lê catálogos; não cria ocorrências nem altera dados operacionais.
BEGIN;

DO $test$
DECLARE
  v_table regclass := to_regclass('gm_occurrence_private.creation_idempotency_receipts');
  v_rpc oid := to_regprocedure('public.gm_registrar_ocorrencia_idempotente(jsonb,jsonb,uuid)');
  v_begin oid := to_regprocedure('gm_occurrence_private.begin_creation_idempotency(jsonb,jsonb,uuid)');
  v_finish oid := to_regprocedure('gm_occurrence_private.finish_creation_idempotency(jsonb,jsonb,uuid,jsonb)');
  v_schema_acl aclitem[];
  v_schema_owner oid;
  v_table_acl aclitem[];
  v_table_owner oid;
  v_rpc_acl aclitem[];
  v_rpc_owner oid;
  v_rpc_is_definer boolean;
  v_begin_acl aclitem[];
  v_begin_owner oid;
  v_begin_is_definer boolean;
  v_finish_acl aclitem[];
  v_finish_owner oid;
  v_finish_is_definer boolean;
BEGIN
  IF v_table IS NULL OR v_rpc IS NULL OR v_begin IS NULL OR v_finish IS NULL THEN
    RAISE EXCEPTION 'missing_idempotency_object';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class AS c
    WHERE c.oid = v_table AND c.relrowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'private_receipt_rls_not_enabled';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_policies AS p
    WHERE p.schemaname = 'gm_occurrence_private'
      AND p.tablename = 'creation_idempotency_receipts'
  ) THEN
    RAISE EXCEPTION 'private_receipt_table_has_client_policy';
  END IF;

  SELECT n.nspacl, n.nspowner INTO v_schema_acl, v_schema_owner
    FROM pg_namespace AS n WHERE n.nspname = 'gm_occurrence_private';
  IF EXISTS (
    SELECT 1 FROM aclexplode(COALESCE(v_schema_acl, acldefault('n', v_schema_owner))) AS a
    WHERE a.grantee = 0 AND a.privilege_type IN ('USAGE', 'CREATE')
  ) OR has_schema_privilege('anon', 'gm_occurrence_private', 'USAGE')
    OR has_schema_privilege('anon', 'gm_occurrence_private', 'CREATE')
    OR has_schema_privilege('service_role', 'gm_occurrence_private', 'USAGE')
    OR has_schema_privilege('service_role', 'gm_occurrence_private', 'CREATE')
    OR has_schema_privilege('authenticated', 'gm_occurrence_private', 'CREATE')
    OR NOT has_schema_privilege('authenticated', 'gm_occurrence_private', 'USAGE') THEN
    RAISE EXCEPTION 'unexpected_private_schema_usage_grants';
  END IF;

  SELECT c.relacl, c.relowner INTO v_table_acl, v_table_owner
    FROM pg_class AS c WHERE c.oid = v_table;
  IF EXISTS (
    SELECT 1 FROM aclexplode(COALESCE(v_table_acl, acldefault('r', v_table_owner))) AS a
    WHERE a.grantee = 0
  ) OR has_table_privilege('anon', v_table, 'SELECT')
    OR has_table_privilege('anon', v_table, 'INSERT')
    OR has_table_privilege('anon', v_table, 'UPDATE')
    OR has_table_privilege('anon', v_table, 'DELETE')
    OR has_table_privilege('anon', v_table, 'TRUNCATE')
    OR has_table_privilege('anon', v_table, 'REFERENCES')
    OR has_table_privilege('anon', v_table, 'TRIGGER')
    OR has_table_privilege('authenticated', v_table, 'SELECT')
    OR has_table_privilege('authenticated', v_table, 'INSERT')
    OR has_table_privilege('authenticated', v_table, 'UPDATE')
    OR has_table_privilege('authenticated', v_table, 'DELETE')
    OR has_table_privilege('authenticated', v_table, 'TRUNCATE')
    OR has_table_privilege('authenticated', v_table, 'REFERENCES')
    OR has_table_privilege('authenticated', v_table, 'TRIGGER')
    OR has_table_privilege('service_role', v_table, 'SELECT')
    OR has_table_privilege('service_role', v_table, 'INSERT')
    OR has_table_privilege('service_role', v_table, 'UPDATE')
    OR has_table_privilege('service_role', v_table, 'DELETE')
    OR has_table_privilege('service_role', v_table, 'TRUNCATE')
    OR has_table_privilege('service_role', v_table, 'REFERENCES')
    OR has_table_privilege('service_role', v_table, 'TRIGGER') THEN
    RAISE EXCEPTION 'direct_receipt_table_privilege_granted';
  END IF;

  SELECT p.prosecdef, p.proowner, p.proacl
    INTO v_rpc_is_definer, v_rpc_owner, v_rpc_acl
    FROM pg_proc AS p WHERE p.oid = v_rpc;
  IF v_rpc_is_definer IS DISTINCT FROM FALSE
     OR NOT has_function_privilege('authenticated', v_rpc, 'EXECUTE')
     OR has_function_privilege('anon', v_rpc, 'EXECUTE')
     OR has_function_privilege('service_role', v_rpc, 'EXECUTE')
     OR EXISTS (
       SELECT 1 FROM aclexplode(COALESCE(v_rpc_acl, acldefault('f', v_rpc_owner))) AS a
       WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'unexpected_public_idempotent_rpc_security';
  END IF;

  SELECT p.prosecdef, p.proowner, p.proacl
    INTO v_begin_is_definer, v_begin_owner, v_begin_acl
    FROM pg_proc AS p WHERE p.oid = v_begin;
  IF v_begin_is_definer IS DISTINCT FROM TRUE
     OR pg_catalog.pg_get_userbyid(v_begin_owner) <> 'postgres'
     OR NOT has_function_privilege('authenticated', v_begin, 'EXECUTE')
     OR has_function_privilege('anon', v_begin, 'EXECUTE')
     OR has_function_privilege('service_role', v_begin, 'EXECUTE')
     OR EXISTS (
       SELECT 1 FROM aclexplode(COALESCE(v_begin_acl, acldefault('f', v_begin_owner))) AS a
       WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'unexpected_begin_helper_security';
  END IF;

  SELECT p.prosecdef, p.proowner, p.proacl
    INTO v_finish_is_definer, v_finish_owner, v_finish_acl
    FROM pg_proc AS p WHERE p.oid = v_finish;
  IF v_finish_is_definer IS DISTINCT FROM TRUE
     OR pg_catalog.pg_get_userbyid(v_finish_owner) <> 'postgres'
     OR NOT has_function_privilege('authenticated', v_finish, 'EXECUTE')
     OR has_function_privilege('anon', v_finish, 'EXECUTE')
     OR has_function_privilege('service_role', v_finish, 'EXECUTE')
     OR EXISTS (
       SELECT 1 FROM aclexplode(COALESCE(v_finish_acl, acldefault('f', v_finish_owner))) AS a
       WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'unexpected_finish_helper_security';
  END IF;

  IF to_regprocedure('public.gm_registrar_ocorrencia(jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'legacy_creation_rpc_missing';
  END IF;
END;
$test$;

ROLLBACK;
