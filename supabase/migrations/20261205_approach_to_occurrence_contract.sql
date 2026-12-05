-- Contrato server-side para conversão transacional de abordagem em ocorrência.
-- A interface React ainda será implementada em etapa posterior.

BEGIN;

ALTER TABLE public.abordagens_pessoas
  ADD COLUMN IF NOT EXISTS ocorrencia_id uuid REFERENCES public.ocorrencias(id);
ALTER TABLE public.abordagens_veiculos
  ADD COLUMN IF NOT EXISTS ocorrencia_id uuid REFERENCES public.ocorrencias(id);

CREATE UNIQUE INDEX IF NOT EXISTS abordagens_pessoas_ocorrencia_id_uq
  ON public.abordagens_pessoas (ocorrencia_id)
  WHERE ocorrencia_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS abordagens_veiculos_ocorrencia_id_uq
  ON public.abordagens_veiculos (ocorrencia_id)
  WHERE ocorrencia_id IS NOT NULL;

COMMENT ON COLUMN public.abordagens_pessoas.ocorrencia_id IS 'Ocorrência criada pela conversão operacional desta abordagem.';
COMMENT ON COLUMN public.abordagens_veiculos.ocorrencia_id IS 'Ocorrência criada pela conversão operacional desta abordagem.';

CREATE OR REPLACE FUNCTION public.gm_convert_approach_to_occurrence(
  p_tipo text,
  p_abordagem_id uuid,
  p_dados jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := public.gm_current_profile_id();
  v_role text := public.gm_current_role();
  v_tipo text := lower(btrim(coalesce(p_tipo, '')));
  v_approach jsonb;
  v_creator uuid;
  v_support uuid;
  v_existing_occurrence uuid;
  v_status text;
  v_inicio timestamp without time zone;
  v_encerramento timestamp without time zone;
  v_occurrence_id uuid;
  v_type text;
  v_gravidade text;
  v_relato text;
  v_local text;
  v_apoio uuid;
  v_identificacao jsonb;
BEGIN
  IF v_actor IS NULL OR NOT public.gm_is_active_profile() THEN
    RAISE EXCEPTION 'Sessão não identificada ou perfil inativo.';
  END IF;
  IF v_tipo NOT IN ('pessoas', 'veiculos') OR p_abordagem_id IS NULL THEN
    RAISE EXCEPTION 'Tipo ou identificação da abordagem inválidos.';
  END IF;
  IF p_dados IS NULL OR jsonb_typeof(p_dados) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Dados de conversão inválidos.';
  END IF;

  IF v_tipo = 'pessoas' THEN
    SELECT to_jsonb(a), a.criado_por, a.guarda_apoio_id, a.ocorrencia_id, a.status_abordagem
      INTO v_approach, v_creator, v_support, v_existing_occurrence, v_status
    FROM public.abordagens_pessoas a
    WHERE a.id = p_abordagem_id
    FOR UPDATE;
  ELSE
    SELECT to_jsonb(a), a.criado_por, a.guarda_apoio_id, a.ocorrencia_id, a.status_abordagem
      INTO v_approach, v_creator, v_support, v_existing_occurrence, v_status
    FROM public.abordagens_veiculos a
    WHERE a.id = p_abordagem_id
    FOR UPDATE;
  END IF;

  IF v_approach IS NULL THEN
    RAISE EXCEPTION 'Abordagem não encontrada ou indisponível.';
  END IF;
  IF v_role NOT IN ('supervisor', 'administrador') AND v_creator IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Você não tem permissão para converter esta abordagem.';
  END IF;
  IF v_existing_occurrence IS NOT NULL THEN
    RAISE EXCEPTION 'Esta abordagem já foi convertida em ocorrência.';
  END IF;
  IF v_status NOT IN ('finalizada', 'encerrada') THEN
    RAISE EXCEPTION 'Somente abordagens encerradas ou finalizadas podem ser convertidas.';
  END IF;
  IF v_creator IS NULL OR v_support IS NULL OR v_creator = v_support THEN
    RAISE EXCEPTION 'A abordagem precisa ter responsável e GM de apoio distintos.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.usuarios u
    WHERE u.id = v_creator AND u.status = 'ativo' AND u.deleted_at IS NULL AND u.perfil IN ('guarda','supervisor')
  ) OR NOT EXISTS (
    SELECT 1 FROM public.usuarios u
    WHERE u.id = v_support AND u.status = 'ativo' AND u.deleted_at IS NULL AND u.perfil IN ('guarda','supervisor')
  ) THEN
    RAISE EXCEPTION 'A equipe da abordagem precisa estar ativa para a conversão.';
  END IF;

  v_type := lower(btrim(coalesce(p_dados->>'tipo_ocorrencia', '')));
  v_gravidade := lower(btrim(coalesce(p_dados->>'gravidade', '')));
  v_relato := btrim(coalesce(p_dados->>'relato', ''));
  v_local := btrim(coalesce(p_dados->>'local_ocorrencia', v_approach->>'local_abordagem', ''));
  IF v_type = '' THEN RAISE EXCEPTION 'Informe o tipo da ocorrência.'; END IF;
  IF v_gravidade NOT IN ('baixa','media','alta','critica') THEN RAISE EXCEPTION 'Informe uma gravidade válida.'; END IF;
  IF length(v_relato) < 10 THEN RAISE EXCEPTION 'O relato da ocorrência precisa ter pelo menos 10 caracteres.'; END IF;
  IF v_local = '' THEN RAISE EXCEPTION 'Informe o local da ocorrência.'; END IF;

  v_inicio := coalesce(nullif(p_dados->>'data_hora_inicio', '')::timestamp, nullif(v_approach->>'data_hora_inicio', '')::timestamp, now()::timestamp);
  v_encerramento := coalesce(nullif(p_dados->>'data_hora_encerramento', '')::timestamp, nullif(v_approach->>'data_hora_encerramento', '')::timestamp);
  IF v_encerramento IS NOT NULL AND v_encerramento < v_inicio THEN
    RAISE EXCEPTION 'O encerramento não pode ser anterior ao início.';
  END IF;
  v_apoio := coalesce(nullif(p_dados->>'apoio_id', '')::uuid, v_support);
  IF v_apoio = v_creator THEN RAISE EXCEPTION 'O GM de apoio deve ser diferente do responsável.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.usuarios u WHERE u.id = v_apoio AND u.status='ativo' AND u.deleted_at IS NULL AND u.perfil IN ('guarda','supervisor')) THEN
    RAISE EXCEPTION 'O GM de apoio informado não está ativo.';
  END IF;

  v_identificacao := jsonb_build_object(
    'origem', 'abordagem',
    'abordagem_id', p_abordagem_id,
    'tipo_abordagem', v_tipo,
    'dados', CASE WHEN v_tipo = 'pessoas' THEN jsonb_build_object('nome', v_approach->>'nome', 'alcunha', v_approach->>'alcunha', 'cpf', v_approach->>'cpf', 'rg', v_approach->>'rg', 'caracteristicas_fisicas', v_approach->>'caracteristicas_fisicas', 'vestimentas', v_approach->>'vestimentas') ELSE jsonb_build_object('placa', v_approach->>'placa', 'marca_modelo', v_approach->>'marca_modelo', 'cor', v_approach->>'cor', 'condutor_nome', v_approach->>'condutor_nome', 'condutor_cpf', v_approach->>'condutor_cpf') END
  );

  INSERT INTO public.ocorrencias (
    forma_solicitacao, tipo_ocorrencia, sub_tipo_ocorrencia, gravidade,
    local_ocorrencia, data_hora_inicio, data_hora_encerramento, observacoes,
    identificacao_adicional, modo_criacao, origem_criacao, esta_ativa,
    numero_versao, status, criado_por, criado_em, atualizado_por, atualizado_em,
    assinaturas
  ) VALUES (
    coalesce(nullif(btrim(p_dados->>'forma_solicitacao'), ''), 'Diretamente com a Guarda Municipal'),
    v_type, nullif(btrim(p_dados->>'sub_tipo_ocorrencia'), ''), v_gravidade,
    v_local, v_inicio, v_encerramento, v_relato,
    v_identificacao, 'rapido', 'app', true, 1, 'pending_sync', v_actor, now(), v_actor, now(), '[]'::jsonb
  ) RETURNING id INTO v_occurrence_id;

  INSERT INTO public.ocorrencia_guardas (ocorrencia_id, guarda_id, papel, ordem, esta_ativo, selecionado_por)
  VALUES (v_occurrence_id, v_creator, 'responsavel', 1, true, v_actor),
         (v_occurrence_id, v_apoio, 'acompanhante', 2, true, v_actor);

  IF v_tipo = 'pessoas' THEN
    UPDATE public.abordagens_pessoas SET ocorrencia_id = v_occurrence_id, atualizado_em = now() WHERE id = p_abordagem_id;
  ELSE
    UPDATE public.abordagens_veiculos SET ocorrencia_id = v_occurrence_id, atualizado_em = now() WHERE id = p_abordagem_id;
  END IF;

  RETURN jsonb_build_object('abordagem_id', p_abordagem_id, 'tipo', v_tipo, 'ocorrencia_id', v_occurrence_id, 'status', 'pending_sync', 'proximo_passo', 'revisar_e_completar');
END;
$function$;

GRANT EXECUTE ON FUNCTION public.gm_convert_approach_to_occurrence(text, uuid, jsonb) TO authenticated;

COMMIT;
