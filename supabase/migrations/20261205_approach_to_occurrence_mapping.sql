-- Etapa 2 — Mapeamento de dados abordagem → ocorrência.
--
-- Fonte única da verdade para o que é reaproveitado da abordagem, o que recebe
-- valor padrão (e precisa de confirmação na tela) e o que não tem correspondência.
-- A prévia é somente leitura; a gravação continua transacional na RPC
-- gm_convert_approach_to_occurrence, que aplica exatamente as mesmas regras.
--
-- Regras gerais:
--   * A abordagem original nunca é alterada, exceto o vínculo ocorrencia_id.
--   * Anexos permanecem no bucket privado e não são copiados nem expostos por URL.
--   * Nenhum campo de identificação pessoal sai da abordagem para colunas públicas.

BEGIN;

-- Referência legível e estável do registro de origem (8 primeiros caracteres do UUID).
CREATE OR REPLACE FUNCTION public.gm_approach_conversion_referencia(p_id uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $function$
  SELECT CASE WHEN p_id IS NULL THEN NULL ELSE 'AB-' || left(replace(p_id::text, '-', ''), 8) END;
$function$;

-- Relato: motivo + providência + observações, exatamente como o guarda registrou.
CREATE OR REPLACE FUNCTION public.gm_approach_conversion_relato(p_approach jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $function$
  SELECT nullif(concat_ws(E'\n\n',
    nullif(btrim(coalesce(p_approach->>'motivo', '')), ''),
    CASE WHEN btrim(coalesce(p_approach->>'providencia', '')) <> ''
      THEN 'Providência: ' || btrim(p_approach->>'providencia') END,
    CASE WHEN btrim(coalesce(p_approach->>'observacoes', '')) <> ''
      THEN 'Observações: ' || btrim(p_approach->>'observacoes') END
  ), '');
$function$;

-- Dados complementares: pessoa/veículo abordado em texto legível para o BO,
-- o PDF e a tela de detalhe (a coluna ocorrencias.identificacao_adicional é text).
CREATE OR REPLACE FUNCTION public.gm_approach_conversion_identificacao(p_tipo text, p_approach jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO ''
AS $function$
  SELECT concat_ws(E'\n',
    CASE WHEN lower(coalesce(p_tipo, '')) = 'pessoas'
      THEN 'Abordagem de pessoa vinculada: ' || coalesce(public.gm_approach_conversion_referencia((p_approach->>'id')::uuid), '')
      ELSE 'Abordagem de veículo vinculada: ' || coalesce(public.gm_approach_conversion_referencia((p_approach->>'id')::uuid), '')
    END,
    CASE WHEN lower(coalesce(p_tipo, '')) = 'pessoas' THEN nullif(concat_ws(' · ',
        nullif(btrim(coalesce(p_approach->>'nome', '')), ''),
        CASE WHEN btrim(coalesce(p_approach->>'alcunha', '')) <> '' THEN 'Alcunha: ' || btrim(p_approach->>'alcunha') END,
        CASE WHEN btrim(coalesce(p_approach->>'cpf', '')) <> '' THEN 'CPF ' || btrim(p_approach->>'cpf') END,
        CASE WHEN btrim(coalesce(p_approach->>'rg', '')) <> '' THEN 'RG ' || btrim(p_approach->>'rg') END
      ), '')
      ELSE nullif(concat_ws(' · ',
        nullif(btrim(coalesce(p_approach->>'placa', '')), ''),
        nullif(btrim(coalesce(p_approach->>'marca_modelo', '')), ''),
        nullif(btrim(coalesce(p_approach->>'cor', '')), '')
      ), '') END,
    CASE WHEN lower(coalesce(p_tipo, '')) = 'pessoas'
          AND btrim(coalesce(p_approach->>'caracteristicas_fisicas', '')) <> ''
      THEN 'Características físicas: ' || btrim(p_approach->>'caracteristicas_fisicas') END,
    CASE WHEN lower(coalesce(p_tipo, '')) = 'pessoas'
          AND btrim(coalesce(p_approach->>'vestimentas', '')) <> ''
      THEN 'Vestimentas: ' || btrim(p_approach->>'vestimentas') END,
    CASE WHEN lower(coalesce(p_tipo, '')) <> 'pessoas'
          AND btrim(coalesce(p_approach->>'condutor_nome', '')) <> ''
      THEN 'Condutor: ' || btrim(p_approach->>'condutor_nome')
           || CASE WHEN btrim(coalesce(p_approach->>'condutor_cpf', '')) <> ''
                   THEN ' — CPF ' || btrim(p_approach->>'condutor_cpf') ELSE '' END END,
    CASE WHEN btrim(coalesce(p_approach->>'identificacao_status', '')) NOT IN ('', 'identificado')
      THEN 'Situação da identificação: ' || btrim(p_approach->>'identificacao_status') END,
    CASE WHEN btrim(coalesce(p_approach->>'descricao_identificacao', '')) <> ''
      THEN 'Identificação complementar: ' || btrim(p_approach->>'descricao_identificacao') END
  );
$function$;

-- Prévia do mapeamento. Somente leitura: não cria ocorrência nem altera vínculo.
CREATE OR REPLACE FUNCTION public.gm_approach_conversion_draft(
  p_tipo text,
  p_abordagem_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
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
  v_ref text;
  v_local text;
  v_relato text;
  v_relato_origem text;
  v_inicio timestamp without time zone;
  v_fim timestamp without time zone;
  v_identificacao text;
  v_equipe jsonb;
  v_anexos jsonb;
  v_anexos_qtd integer;
  v_status_conv text := 'disponivel';
  v_motivo text;
  v_titulo text;
  v_subtitulo text;
BEGIN
  IF v_actor IS NULL OR NOT public.gm_is_active_profile() THEN
    RETURN jsonb_build_object(
      'status', 'indisponivel',
      'pode_converter', false,
      'motivo', 'Sessão não identificada ou perfil inativo.'
    );
  END IF;

  IF v_tipo NOT IN ('pessoas', 'veiculos') OR p_abordagem_id IS NULL THEN
    RETURN jsonb_build_object(
      'status', 'indisponivel',
      'pode_converter', false,
      'motivo', 'Tipo ou identificação da abordagem inválidos.'
    );
  END IF;

  IF v_tipo = 'pessoas' THEN
    SELECT to_jsonb(a), a.criado_por, a.guarda_apoio_id, a.ocorrencia_id,
           a.status_abordagem, a.status_retificacao, a.esta_ativa
      INTO v_approach, v_creator, v_support, v_existing, v_status, v_retif, v_ativa
    FROM public.abordagens_pessoas a
    WHERE a.id = p_abordagem_id;
  ELSE
    SELECT to_jsonb(a), a.criado_por, a.guarda_apoio_id, a.ocorrencia_id,
           a.status_abordagem, a.status_retificacao, a.esta_ativa
      INTO v_approach, v_creator, v_support, v_existing, v_status, v_retif, v_ativa
    FROM public.abordagens_veiculos a
    WHERE a.id = p_abordagem_id;
  END IF;

  IF v_approach IS NULL THEN
    RETURN jsonb_build_object(
      'status', 'indisponivel',
      'pode_converter', false,
      'motivo', 'Abordagem não encontrada ou indisponível para o seu perfil.'
    );
  END IF;

  v_ref := public.gm_approach_conversion_referencia(p_abordagem_id);
  v_titulo := CASE WHEN v_tipo = 'pessoas'
    THEN coalesce(nullif(btrim(coalesce(v_approach->>'nome', '')), ''), 'Pessoa não identificada')
    ELSE coalesce(nullif(btrim(coalesce(v_approach->>'placa', '')), ''), 'Veículo sem placa') END;
  v_subtitulo := CASE WHEN v_tipo = 'pessoas'
    THEN coalesce(nullif(btrim(coalesce(v_approach->>'alcunha', '')), ''), nullif(btrim(coalesce(v_approach->>'rg', '')), ''), 'Abordagem de pessoa')
    ELSE coalesce(nullif(concat_ws(' · ',
           nullif(btrim(coalesce(v_approach->>'marca_modelo', '')), ''),
           nullif(btrim(coalesce(v_approach->>'cor', '')), '')), ''), 'Abordagem de veículo') END;

  IF v_existing IS NOT NULL THEN
    v_status_conv := 'realizada';
    v_motivo := 'Esta abordagem já possui uma ocorrência vinculada.';
  ELSIF v_role NOT IN ('supervisor', 'administrador') AND v_creator IS DISTINCT FROM v_actor THEN
    v_status_conv := 'indisponivel';
    v_motivo := 'Você não tem permissão para converter esta abordagem.';
  ELSIF v_retif = 'pending_rectification' THEN
    v_status_conv := 'indisponivel';
    v_motivo := 'A abordagem possui retificação pendente de análise.';
  ELSIF v_status = 'cancelada' OR v_ativa IS FALSE THEN
    v_status_conv := 'indisponivel';
    v_motivo := 'Abordagem cancelada ou inativa não pode ser convertida.';
  ELSIF v_status NOT IN ('finalizada', 'encerrada') THEN
    v_status_conv := 'indisponivel';
    v_motivo := 'Conclua o atendimento (finalizar a abordagem) antes de converter em ocorrência.';
  ELSIF v_creator IS NULL OR v_support IS NULL OR v_creator = v_support THEN
    v_status_conv := 'indisponivel';
    v_motivo := 'A abordagem precisa de GM responsável e GM de apoio distintos.';
  ELSIF NOT EXISTS (
    SELECT 1 FROM public.usuarios u
    WHERE u.id = v_creator AND u.status = 'ativo' AND u.deleted_at IS NULL AND u.perfil IN ('guarda', 'supervisor')
  ) OR NOT EXISTS (
    SELECT 1 FROM public.usuarios u
    WHERE u.id = v_support AND u.status = 'ativo' AND u.deleted_at IS NULL AND u.perfil IN ('guarda', 'supervisor')
  ) THEN
    v_status_conv := 'indisponivel';
    v_motivo := 'A equipe da abordagem precisa estar ativa para a conversão.';
  END IF;

  v_inicio := coalesce((v_approach->>'data_hora_inicio')::timestamp, (v_approach->>'criado_em')::timestamp);
  v_fim := coalesce((v_approach->>'data_hora_encerramento')::timestamp, (v_approach->>'data_hora_finalizacao')::timestamp);
  v_local := nullif(btrim(coalesce(v_approach->>'local_abordagem', '')), '');
  v_relato := public.gm_approach_conversion_relato(v_approach);
  v_relato_origem := 'abordagem';
  IF v_relato IS NULL THEN
    v_relato := 'Atendimento originado de abordagem operacional registrada em '
      || to_char(coalesce(v_inicio, now()), 'DD/MM/YYYY HH24:MI') || '.';
    v_relato_origem := 'padrao';
  END IF;
  v_identificacao := public.gm_approach_conversion_identificacao(v_tipo, v_approach);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', u.id,
           'papel', x.papel,
           'nome', coalesce(nullif(btrim(coalesce(u.apelido, '')), ''), u.nome_completo),
           'matricula', u.matricula,
           'perfil', u.perfil
         ) ORDER BY x.ordem), '[]'::jsonb)
    INTO v_equipe
  FROM (VALUES (v_creator, 'responsavel', 1), (v_support, 'acompanhante', 2)) AS x(id, papel, ordem)
  JOIN public.usuarios u ON u.id = x.id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'nome', a.nome_arquivo,
           'tipo', a.tipo_arquivo,
           'mime_type', a.mime_type,
           'tamanho', a.tamanho
         ) ORDER BY a.criado_em), '[]'::jsonb), count(*)
    INTO v_anexos, v_anexos_qtd
  FROM public.abordagem_anexos a
  WHERE a.abordagem_id = p_abordagem_id AND a.abordagem_tipo = v_tipo;

  IF v_anexos_qtd = 0 AND jsonb_typeof(v_approach->'anexos') = 'array' THEN
    v_anexos := v_approach->'anexos';
    v_anexos_qtd := jsonb_array_length(v_approach->'anexos');
  END IF;

  RETURN jsonb_build_object(
    'status', v_status_conv,
    'pode_converter', v_status_conv = 'disponivel',
    'motivo', v_motivo,
    'papel', v_role,
    'referencia', v_ref,
    'ocorrencia_id', v_existing,
    'abordagem', jsonb_build_object(
      'id', p_abordagem_id,
      'tipo', v_tipo,
      'titulo', v_titulo,
      'subtitulo', v_subtitulo,
      'local', v_local,
      'inicio', v_inicio,
      'encerramento', v_fim,
      'status_abordagem', v_status,
      'status_retificacao', v_retif,
      'tipo_abordagem', v_approach->>'tipo_abordagem',
      'tipo_atendimento', v_approach->>'tipo_atendimento',
      'fase', v_approach->>'fase',
      'responsavel', v_equipe->0->>'nome',
      'apoio', v_equipe->1->>'nome',
      'latitude', (v_approach->>'latitude')::numeric,
      'longitude', (v_approach->>'longitude')::numeric,
      'anexos_quantidade', v_anexos_qtd
    ),
    'campos', jsonb_build_array(
      jsonb_build_object('chave', 'tipo_ocorrencia', 'rotulo', 'Tipo da ocorrência', 'valor', 'outro', 'origem', 'padrao', 'obrigatorio', true, 'pendente', true),
      jsonb_build_object('chave', 'sub_tipo_ocorrencia', 'rotulo', 'Subtipo', 'valor', '', 'origem', 'manual', 'obrigatorio', false, 'pendente', false),
      jsonb_build_object('chave', 'gravidade', 'rotulo', 'Gravidade', 'valor', 'media', 'origem', 'padrao', 'obrigatorio', true, 'pendente', true),
      jsonb_build_object('chave', 'forma_solicitacao', 'rotulo', 'Forma de solicitação', 'valor', 'Diretamente com a Guarda Municipal', 'origem', 'padrao', 'obrigatorio', true, 'pendente', true),
      jsonb_build_object('chave', 'local_ocorrencia', 'rotulo', 'Local da ocorrência', 'valor', coalesce(v_local, ''), 'origem', CASE WHEN v_local IS NULL THEN 'manual' ELSE 'abordagem' END, 'obrigatorio', true, 'pendente', v_local IS NULL),
      jsonb_build_object('chave', 'relato', 'rotulo', 'Relato da ocorrência', 'valor', v_relato, 'origem', v_relato_origem, 'obrigatorio', true, 'pendente', length(v_relato) < 10),
      jsonb_build_object('chave', 'data_hora_inicio', 'rotulo', 'Início', 'valor', coalesce(to_char(v_inicio, 'YYYY-MM-DD"T"HH24:MI'), ''), 'origem', CASE WHEN v_inicio IS NULL THEN 'manual' ELSE 'abordagem' END, 'obrigatorio', true, 'pendente', v_inicio IS NULL),
      jsonb_build_object('chave', 'data_hora_encerramento', 'rotulo', 'Encerramento', 'valor', coalesce(to_char(v_fim, 'YYYY-MM-DD"T"HH24:MI'), ''), 'origem', CASE WHEN v_fim IS NULL THEN 'manual' ELSE 'abordagem' END, 'obrigatorio', false, 'pendente', false),
      jsonb_build_object('chave', 'apoio_id', 'rotulo', 'GM de apoio', 'valor', coalesce(v_support::text, ''), 'origem', CASE WHEN v_support IS NULL THEN 'manual' ELSE 'abordagem' END, 'obrigatorio', true, 'pendente', v_support IS NULL)
    ),
    'pendentes', to_jsonb(array_remove(ARRAY[
      'tipo_ocorrencia'::text,
      'gravidade'::text,
      'forma_solicitacao'::text,
      CASE WHEN v_local IS NULL THEN 'local_ocorrencia'::text END,
      CASE WHEN length(v_relato) < 10 THEN 'relato'::text END
    ], NULL)),
    'identificacao', v_identificacao,
    'equipe', v_equipe,
    'anexos', v_anexos,
    'anexos_quantidade', v_anexos_qtd
  );
END;
$function$;

COMMENT ON FUNCTION public.gm_approach_conversion_draft(text, uuid) IS
  'Prévia somente leitura do mapeamento abordagem → ocorrência. Informa status da conversão, campos reaproveitados, campos com valor padrão e campos sem correspondência que exigem confirmação.';

-- Gravação transacional. Mesmas regras de mapeamento da prévia.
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

  -- Mapeamento: o que vier confirmado na revisão tem prioridade; o restante
  -- é reaproveitado da abordagem ou recebe o mesmo padrão mostrado na prévia.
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
    identificacao_adicional, modo_criacao, origem_criacao, esta_ativa,
    numero_versao, status, criado_por, criado_em, atualizado_por, atualizado_em,
    assinaturas
  ) VALUES (
    v_forma, v_type, nullif(btrim(p_dados->>'sub_tipo_ocorrencia'), ''), v_gravidade,
    v_local, v_lat, v_lng,
    v_inicio, v_encerramento, v_relato,
    v_identificacao, 'rapido', 'app', true, 1, 'pending_sync', v_actor, now(), v_actor, now(),
    '[]'::jsonb
  ) RETURNING id INTO v_occurrence_id;

  -- Equipe: responsável e apoio com snapshot obrigatório (nome, matrícula, perfil).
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
  'Converte abordagem encerrada em ocorrência dentro de uma transação, aplicando o mapeamento definido em gm_approach_conversion_draft, preservando a abordagem e vinculando as duas por UUID.';

GRANT EXECUTE ON FUNCTION public.gm_approach_conversion_referencia(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gm_approach_conversion_relato(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gm_approach_conversion_identificacao(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gm_approach_conversion_draft(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.gm_convert_approach_to_occurrence(text, uuid, jsonb) TO authenticated;

COMMIT;
