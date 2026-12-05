-- Item 4 — vínculo UUID bidirecional entre abordagem e ocorrência.
-- A abordagem já guarda ocorrencia_id. Esta migration acrescenta a referência
-- estruturada inversa na ocorrência, preservando também a identificação textual
-- legível existente. A RPC grava ambos os lados na mesma transação.

BEGIN;

ALTER TABLE public.ocorrencias
  ADD COLUMN IF NOT EXISTS abordagem_pessoa_origem_id uuid,
  ADD COLUMN IF NOT EXISTS abordagem_veiculo_origem_id uuid;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ocorrencias'::regclass
      AND conname = 'ocorrencias_abordagem_pessoa_origem_fk'
  ) THEN
    ALTER TABLE public.ocorrencias
      ADD CONSTRAINT ocorrencias_abordagem_pessoa_origem_fk
      FOREIGN KEY (abordagem_pessoa_origem_id)
      REFERENCES public.abordagens_pessoas(id)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ocorrencias'::regclass
      AND conname = 'ocorrencias_abordagem_veiculo_origem_fk'
  ) THEN
    ALTER TABLE public.ocorrencias
      ADD CONSTRAINT ocorrencias_abordagem_veiculo_origem_fk
      FOREIGN KEY (abordagem_veiculo_origem_id)
      REFERENCES public.abordagens_veiculos(id)
      ON DELETE RESTRICT;
  END IF;
END;
$migration$;

-- Backfill seguro para conversões anteriores que já tinham o vínculo no registro
-- de abordagem. A migration aborta se encontrar uma inconsistência incompatível.
UPDATE public.ocorrencias o
SET abordagem_pessoa_origem_id = a.id
FROM public.abordagens_pessoas a
WHERE a.ocorrencia_id = o.id
  AND o.abordagem_pessoa_origem_id IS NULL;

UPDATE public.ocorrencias o
SET abordagem_veiculo_origem_id = a.id
FROM public.abordagens_veiculos a
WHERE a.ocorrencia_id = o.id
  AND o.abordagem_veiculo_origem_id IS NULL;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ocorrencias'::regclass
      AND conname = 'ocorrencias_uma_abordagem_origem_check'
  ) THEN
    ALTER TABLE public.ocorrencias
      ADD CONSTRAINT ocorrencias_uma_abordagem_origem_check
      CHECK (
        abordagem_pessoa_origem_id IS NULL
        OR abordagem_veiculo_origem_id IS NULL
      );
  END IF;
END;
$migration$;

CREATE UNIQUE INDEX IF NOT EXISTS ocorrencias_abordagem_pessoa_origem_uq
  ON public.ocorrencias (abordagem_pessoa_origem_id)
  WHERE abordagem_pessoa_origem_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ocorrencias_abordagem_veiculo_origem_uq
  ON public.ocorrencias (abordagem_veiculo_origem_id)
  WHERE abordagem_veiculo_origem_id IS NOT NULL;

COMMENT ON COLUMN public.ocorrencias.abordagem_pessoa_origem_id IS
  'UUID da abordagem de pessoa que originou esta ocorrência, quando aplicável.';
COMMENT ON COLUMN public.ocorrencias.abordagem_veiculo_origem_id IS
  'UUID da abordagem de veículo que originou esta ocorrência, quando aplicável.';

-- A RPC mantém o vínculo reverso acima e abordagem.ocorrencia_id na mesma
-- transação. FOR UPDATE serializa tentativas concorrentes; o teste de vínculo
-- existente e os índices únicos tornam a conversão idempotente.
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
  v_existing uuid;
  v_status text;
  v_retif text;
  v_ativa boolean;
  v_inicio timestamp without time zone;
  v_encerramento timestamp without time zone;
  v_occurrence_id uuid;
  v_type text;
  v_gravidade text;
  v_forma text;
  v_relato text;
  v_local text;
  v_lat numeric;
  v_lng numeric;
  v_apoio uuid;
  v_identificacao text;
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
    SELECT to_jsonb(a), a.criado_por, a.guarda_apoio_id, a.ocorrencia_id,
           a.status_abordagem, a.status_retificacao, a.esta_ativa
      INTO v_approach, v_creator, v_support, v_existing, v_status, v_retif, v_ativa
    FROM public.abordagens_pessoas a
    WHERE a.id = p_abordagem_id
    FOR UPDATE;
  ELSE
    SELECT to_jsonb(a), a.criado_por, a.guarda_apoio_id, a.ocorrencia_id,
           a.status_abordagem, a.status_retificacao, a.esta_ativa
      INTO v_approach, v_creator, v_support, v_existing, v_status, v_retif, v_ativa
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
  IF v_existing IS NOT NULL THEN
    RAISE EXCEPTION 'Esta abordagem já foi convertida em ocorrência.';
  END IF;
  IF v_retif = 'pending_rectification' THEN
    RAISE EXCEPTION 'A abordagem possui retificação pendente de análise.';
  END IF;
  IF v_status = 'cancelada' OR v_ativa IS FALSE THEN
    RAISE EXCEPTION 'Abordagem cancelada ou inativa não pode ser convertida.';
  END IF;
  IF v_status NOT IN ('finalizada', 'encerrada') THEN
    RAISE EXCEPTION 'Somente abordagens encerradas ou finalizadas podem ser convertidas.';
  END IF;
  IF v_creator IS NULL OR v_support IS NULL OR v_creator = v_support THEN
    RAISE EXCEPTION 'A abordagem precisa ter responsável e GM de apoio distintos.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.usuarios u
    WHERE u.id = v_creator AND u.status = 'ativo' AND u.deleted_at IS NULL AND u.perfil IN ('guarda', 'supervisor')
  ) OR NOT EXISTS (
    SELECT 1 FROM public.usuarios u
    WHERE u.id = v_support AND u.status = 'ativo' AND u.deleted_at IS NULL AND u.perfil IN ('guarda', 'supervisor')
  ) THEN
    RAISE EXCEPTION 'A equipe da abordagem precisa estar ativa para a conversão.';
  END IF;

  -- Aplicar valores confirmados na revisão, reaproveitando os dados da abordagem.
  v_type := coalesce(nullif(lower(btrim(coalesce(p_dados->>'tipo_ocorrencia', ''))), ''), 'outro');
  v_gravidade := coalesce(nullif(lower(btrim(coalesce(p_dados->>'gravidade', ''))), ''), 'media');
  v_forma := coalesce(nullif(btrim(coalesce(p_dados->>'forma_solicitacao', '')), ''), 'Diretamente com a Guarda Municipal');
  v_relato := coalesce(nullif(btrim(coalesce(p_dados->>'relato', '')), ''), public.gm_approach_conversion_relato(v_approach));
  v_local := coalesce(nullif(btrim(coalesce(p_dados->>'local_ocorrencia', '')), ''),
                       nullif(btrim(coalesce(v_approach->>'local_abordagem', '')), ''));
  IF v_relato IS NULL THEN
    v_relato := 'Atendimento originado de abordagem operacional registrada em '
      || to_char(coalesce((v_approach->>'data_hora_inicio')::timestamp, now()), 'DD/MM/YYYY HH24:MI') || '.';
  END IF;
  IF v_gravidade NOT IN ('baixa', 'media', 'alta', 'critica') THEN
    RAISE EXCEPTION 'Informe uma gravidade válida.';
  END IF;
  IF length(v_relato) < 10 THEN
    RAISE EXCEPTION 'O relato da ocorrência precisa ter pelo menos 10 caracteres.';
  END IF;
  IF v_local IS NULL OR v_local = '' THEN
    RAISE EXCEPTION 'Informe o local da ocorrência.';
  END IF;

  v_inicio := coalesce(nullif(p_dados->>'data_hora_inicio', '')::timestamp,
                       (v_approach->>'data_hora_inicio')::timestamp,
                       (v_approach->>'criado_em')::timestamp,
                       now()::timestamp);
  v_encerramento := coalesce(nullif(p_dados->>'data_hora_encerramento', '')::timestamp,
                             (v_approach->>'data_hora_encerramento')::timestamp,
                             (v_approach->>'data_hora_finalizacao')::timestamp);
  IF v_encerramento IS NOT NULL AND v_encerramento < v_inicio THEN
    RAISE EXCEPTION 'O encerramento não pode ser anterior ao início.';
  END IF;

  v_lat := coalesce(nullif(btrim(coalesce(p_dados->>'latitude', '')), '')::numeric, (v_approach->>'latitude')::numeric);
  v_lng := coalesce(nullif(btrim(coalesce(p_dados->>'longitude', '')), '')::numeric, (v_approach->>'longitude')::numeric);

  v_apoio := coalesce(nullif(p_dados->>'apoio_id', '')::uuid, v_support);
  IF v_apoio = v_creator THEN
    RAISE EXCEPTION 'O GM de apoio deve ser diferente do responsável.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.usuarios u
    WHERE u.id = v_apoio AND u.status = 'ativo' AND u.deleted_at IS NULL AND u.perfil IN ('guarda', 'supervisor')
  ) THEN
    RAISE EXCEPTION 'O GM de apoio informado não está ativo.';
  END IF;

  v_identificacao := public.gm_approach_conversion_identificacao(v_tipo, v_approach);

  INSERT INTO public.ocorrencias (
    forma_solicitacao, tipo_ocorrencia, sub_tipo_ocorrencia, gravidade,
    local_ocorrencia, latitude, longitude,
    data_hora_inicio, data_hora_encerramento, observacoes,
    identificacao_adicional, abordagem_pessoa_origem_id, abordagem_veiculo_origem_id,
    modo_criacao, origem_criacao, esta_ativa,
    numero_versao, status, criado_por, criado_em, atualizado_por, atualizado_em,
    assinaturas
  ) VALUES (
    v_forma, v_type, nullif(btrim(p_dados->>'sub_tipo_ocorrencia'), ''), v_gravidade,
    v_local, v_lat, v_lng,
    v_inicio, v_encerramento, v_relato,
    v_identificacao,
    CASE WHEN v_tipo = 'pessoas' THEN p_abordagem_id END,
    CASE WHEN v_tipo = 'veiculos' THEN p_abordagem_id END,
    'rapido', 'app', true, 1, 'pending_sync', v_actor, now(), v_actor, now(),
    '[]'::jsonb
  ) RETURNING id INTO v_occurrence_id;

  INSERT INTO public.ocorrencia_guardas (
    ocorrencia_id, guarda_id, papel, ordem, nome_snapshot, matricula_snapshot,
    perfil_snapshot, esta_ativo, selecionado_por
  )
  SELECT v_occurrence_id, u.id, x.papel, x.ordem,
         coalesce(nullif(btrim(coalesce(u.apelido, '')), ''),
                  nullif(btrim(coalesce(u.nome_completo, '')), ''), 'GM'),
         u.matricula, u.perfil, true, v_actor
  FROM (VALUES (v_creator, 'responsavel', 1::smallint), (v_apoio, 'acompanhante', 2::smallint)) AS x(id, papel, ordem)
  JOIN public.usuarios u ON u.id = x.id;

  IF v_tipo = 'pessoas' THEN
    UPDATE public.abordagens_pessoas
       SET ocorrencia_id = v_occurrence_id, atualizado_em = now()
     WHERE id = p_abordagem_id;
  ELSE
    UPDATE public.abordagens_veiculos
       SET ocorrencia_id = v_occurrence_id, atualizado_em = now()
     WHERE id = p_abordagem_id;
  END IF;

  RETURN jsonb_build_object(
    'abordagem_id', p_abordagem_id,
    'tipo', v_tipo,
    'referencia', public.gm_approach_conversion_referencia(p_abordagem_id),
    'ocorrencia_id', v_occurrence_id,
    'status', 'pending_sync',
    'proximo_passo', 'revisar_e_completar'
  );
END;
$function$;

COMMENT ON FUNCTION public.gm_convert_approach_to_occurrence(text, uuid, jsonb) IS
  'Converte abordagem encerrada em ocorrência dentro de uma transação, mantém referências UUID nos dois sentidos, preserva o histórico e impede conversão duplicada.';

GRANT EXECUTE ON FUNCTION public.gm_convert_approach_to_occurrence(text, uuid, jsonb) TO authenticated;

COMMIT;
