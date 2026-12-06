-- PROPOSTA LOCAL — Meu Perfil (Fase 2)
-- Não foi aplicada ao projeto Supabase ativo.
-- Aplicar somente após revisão/autorização específica e teste em homologação.
-- ATENÇÃO: o BO Mobile ainda atualiza public.usuarios diretamente e envia
-- nome_completo/apelido/email/telefone em um único UPDATE. Revogar grants de
-- qualquer dessas colunas quebra o salvamento legado. Esta proposta cria a RPC
-- segura para o Novo App, mas, mantendo compatibilidade, NÃO revoga esses grants;
-- portanto, a RPC ainda não é o único caminho de escrita do banco.
-- A revogação só pode ser proposta novamente após decisão de compatibilidade e
-- remoção/substituição autorizada do fluxo legado. Não é uma migração geral de RLS.

BEGIN;

-- Grants diretos de UPDATE permanecem inalterados por compatibilidade com o
-- BO Mobile. A RPC valida estritamente apelido/telefone para o Novo App, mas a
-- fronteira global/exclusiva do banco depende de resolver a compatibilidade.

CREATE OR REPLACE FUNCTION public.gm_update_my_profile(
  p_apelido text,
  p_telefone text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_profile_id uuid;
  v_apelido text;
  v_telefone text;
  v_profile record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;

  v_apelido := NULLIF(regexp_replace(coalesce(p_apelido, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');
  v_telefone := NULLIF(regexp_replace(coalesce(p_telefone, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g'), '');

  IF v_apelido IS NOT NULL AND char_length(v_apelido) < 2 THEN
    RAISE EXCEPTION 'Nome de guerra inválido.' USING ERRCODE = '22023';
  END IF;
  IF v_apelido IS NOT NULL AND char_length(v_apelido) > 80 THEN
    RAISE EXCEPTION 'Nome de guerra inválido.' USING ERRCODE = '22023';
  END IF;
  IF v_telefone IS NOT NULL AND char_length(v_telefone) > 30 THEN
    RAISE EXCEPTION 'Telefone inválido.' USING ERRCODE = '22023';
  END IF;

  -- auth_user_id é protegido por índice único parcial no banco ativo.
  -- O lock serializa a validação com mudanças concorrentes de status/exclusão.
  SELECT u.id
    INTO v_profile_id
    FROM public.usuarios AS u
   WHERE u.auth_user_id = auth.uid()
     AND u.status = 'ativo'
     AND u.deleted_at IS NULL
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil ativo não encontrado.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.usuarios AS u
     SET apelido = v_apelido,
         telefone = v_telefone
   WHERE u.id = v_profile_id
     AND u.auth_user_id = auth.uid()
     AND u.status = 'ativo'
     AND u.deleted_at IS NULL
  RETURNING u.id,
            u.nome_completo,
            u.matricula,
            u.apelido,
            u.email,
            u.telefone,
            u.perfil,
            u.status,
            u.primeiro_acesso,
            u.senha_personalizada,
            u.foto_url
       INTO v_profile;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil ativo não encontrado.' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'id', v_profile.id,
    'nome_completo', v_profile.nome_completo,
    'matricula', v_profile.matricula,
    'apelido', v_profile.apelido,
    'email', v_profile.email,
    'telefone', v_profile.telefone,
    'perfil', v_profile.perfil,
    'status', v_profile.status,
    'primeiro_acesso', v_profile.primeiro_acesso,
    'senha_personalizada', coalesce(v_profile.senha_personalizada, false),
    'foto_url', v_profile.foto_url
  );
END;
$function$;

ALTER FUNCTION public.gm_update_my_profile(text, text) OWNER TO postgres;
REVOKE ALL PRIVILEGES
  ON FUNCTION public.gm_update_my_profile(text, text)
  FROM PUBLIC, anon, service_role, authenticated;
GRANT EXECUTE
  ON FUNCTION public.gm_update_my_profile(text, text)
  TO authenticated;

COMMENT ON FUNCTION public.gm_update_my_profile(text, text) IS
  'Atualiza somente apelido e telefone do perfil ativo ligado a auth.uid(); sem profileId de cliente; retorna allowlist para Meu Perfil.';

NOTIFY pgrst, 'reload schema';

COMMIT;


-- Atualização de estado (2026-12-06): o status inicial de proposta/não aplicada
-- registrado no cabeçalho é histórico e foi supersedido. Aplicada ao projeto ativo
-- via Supabase MCP como migration gm_update_my_profile, versão 20261206143425.
-- A cópia canônica versionada está em
-- supabase/migrations/20261206143425_gm_update_my_profile.sql.
-- A execução incluiu NOTIFY pgrst, 'reload schema'. Nenhum grant de tabela,
-- policy/RLS geral ou fluxo do BO Mobile foi modificado.
