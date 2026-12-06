BEGIN;

CREATE OR REPLACE FUNCTION public.gm_relatorios_agregados(
  p_data_inicio date,
  p_data_fim date,
  p_tipo_ocorrencia text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO ''
SET timezone TO 'UTC'
AS $function$
DECLARE
  v_profile_id uuid;
  v_role text;
  v_is_manager boolean;
  v_type text;
  v_period_days integer;
  v_start_utc timestamp without time zone;
  v_end_utc timestamp without time zone;
  v_previous_start_utc timestamp without time zone;
  v_previous_end_utc timestamp without time zone;
  v_previous_start_date date;
  v_previous_end_date date;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.gm_is_active_profile() IS NOT TRUE THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;

  v_profile_id := public.gm_current_profile_id();
  v_role := public.gm_current_role();
  v_is_manager := coalesce(public.gm_is_manager(), false);

  IF v_profile_id IS NULL OR (NOT v_is_manager AND v_role IS DISTINCT FROM 'guarda') THEN
    RAISE EXCEPTION 'Acesso negado.' USING ERRCODE = '42501';
  END IF;

  IF p_data_inicio IS NULL OR p_data_fim IS NULL THEN
    RAISE EXCEPTION 'Informe as datas inicial e final.' USING ERRCODE = '22007';
  END IF;

  IF p_data_inicio < DATE '1900-01-01'
     OR p_data_fim < DATE '1900-01-01'
     OR p_data_inicio > p_data_fim THEN
    RAISE EXCEPTION 'Período inválido.' USING ERRCODE = '22007';
  END IF;

  IF p_data_fim > (statement_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    RAISE EXCEPTION 'A data final não pode estar no futuro.' USING ERRCODE = '22007';
  END IF;

  v_period_days := p_data_fim - p_data_inicio + 1;
  IF v_period_days > 366 THEN
    RAISE EXCEPTION 'O período máximo permitido é de 366 dias.' USING ERRCODE = '22023';
  END IF;

  v_type := NULLIF(lower(btrim(coalesce(p_tipo_ocorrencia, ''))), '');
  IF v_type IS NOT NULL AND v_type <> ALL (ARRAY[
    'furto', 'roubo', 'vandalismo', 'dano_ao_patrimonio', 'ameaca',
    'lesao_corporal', 'perturbacao', 'acidente', 'incendio',
    'desaparecimento', 'atendimento_social', 'flagrante', 'outro'
  ]) THEN
    RAISE EXCEPTION 'Tipo de ocorrência não permitido.' USING ERRCODE = '22023';
  END IF;

  -- As colunas temporais operacionais são timestamp without time zone. O app
  -- grava a representação UTC sem sufixo; estas fronteiras traduzem dias civis
  -- de São Paulo para a mesma representação UTC, sem depender do TimeZone da sessão.
  v_start_utc := (p_data_inicio::timestamp without time zone AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'UTC';
  v_end_utc := ((p_data_fim + 1)::timestamp without time zone AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'UTC';

  v_previous_start_date := p_data_inicio - v_period_days;
  v_previous_end_date := p_data_fim - v_period_days;
  v_previous_start_utc := (v_previous_start_date::timestamp without time zone AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'UTC';
  v_previous_end_utc := ((v_previous_end_date + 1)::timestamp without time zone AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'UTC';

  WITH
  month_calendar AS (
    SELECT generate_series(
      date_trunc('month', p_data_inicio::timestamp without time zone),
      date_trunc('month', p_data_fim::timestamp without time zone),
      interval '1 month'
    )::date AS month_start
  ),
  occurrence_created AS MATERIALIZED (
    SELECT
      o.id,
      CASE lower(coalesce(NULLIF(btrim(o.status::text), ''), ''))
        WHEN 'draft' THEN 'draft'
        WHEN 'pending_sync' THEN 'pending_sync'
        WHEN 'synced' THEN 'synced'
        WHEN 'cancelled' THEN 'cancelled'
        WHEN 'pending_rectification' THEN 'pending_rectification'
        WHEN 'rectified' THEN 'rectified'
        WHEN 'rectification_rejected' THEN 'rectification_rejected'
        ELSE 'nao_classificado'
      END AS status,
      o.criado_em,
      o.data_hora_inicio,
      o.data_hora_encerramento,
      o.data_hora_finalizacao,
      o.cancelado_em,
      o.solicitada_em,
      o.retificado_em,
      o.aprovada_em,
      o.rejeitada_em,
      o.tipo_ocorrencia,
      o.bairro_ocorrencia,
      o.local_ocorrencia,
      CASE lower(coalesce(NULLIF(btrim(e.situacao), ''), ''))
        WHEN 'em_atendimento' THEN 'em_atendimento'
        WHEN 'encerrada' THEN 'encerrada'
        WHEN 'encerrada_sem_horario' THEN 'encerrada_sem_horario'
        WHEN 'cancelada' THEN 'cancelada'
        WHEN 'inconsistente' THEN 'inconsistente'
        ELSE 'nao_classificado'
      END AS situacao,
      CASE lower(coalesce(NULLIF(btrim(e.documento), ''), ''))
        WHEN 'em_redacao' THEN 'em_redacao'
        WHEN 'incompleto' THEN 'incompleto'
        WHEN 'concluido' THEN 'concluido'
        WHEN 'retificando' THEN 'retificando'
        WHEN 'retificado' THEN 'retificado'
        ELSE 'nao_classificado'
      END AS documento,
      CASE lower(coalesce(NULLIF(btrim(e.sincronia), ''), ''))
        WHEN 'falha_sincronia' THEN 'falha_sincronia'
        WHEN 'reconhecido' THEN 'reconhecido'
        WHEN 'aguardando_reconhecimento' THEN 'aguardando_reconhecimento'
        ELSE 'nao_classificado'
      END AS sincronia
    FROM public.ocorrencias AS o
    CROSS JOIN LATERAL public.gm_ocorrencia_estado(o) AS e
    WHERE o.deleted_at IS NULL
      AND o.criado_em >= v_start_utc
      AND o.criado_em < v_end_utc
      AND (v_type IS NULL OR lower(btrim(coalesce(o.tipo_ocorrencia, ''))) = v_type)
      AND (v_is_manager OR o.criado_por = v_profile_id)
  ),
  occurrence_status AS (
    SELECT coalesce(NULLIF(btrim(status), ''), 'nao_classificado') AS codigo, count(*)::bigint AS total
    FROM occurrence_created
    GROUP BY 1
  ),
  occurrence_situation AS (
    SELECT coalesce(NULLIF(btrim(situacao), ''), 'nao_classificado') AS codigo, count(*)::bigint AS total
    FROM occurrence_created
    GROUP BY 1
  ),
  occurrence_document AS (
    SELECT coalesce(NULLIF(btrim(documento), ''), 'nao_classificado') AS codigo, count(*)::bigint AS total
    FROM occurrence_created
    GROUP BY 1
  ),
  occurrence_sync AS (
    SELECT coalesce(NULLIF(btrim(sincronia), ''), 'nao_classificado') AS codigo, count(*)::bigint AS total
    FROM occurrence_created
    GROUP BY 1
  ),
  occurrence_month_counts AS (
    SELECT
      date_trunc('month', (criado_em AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::date AS month_start,
      count(*)::bigint AS total
    FROM occurrence_created
    GROUP BY 1
  ),
  occurrence_type_raw AS (
    SELECT
      CASE lower(coalesce(NULLIF(btrim(tipo_ocorrencia), ''), ''))
        WHEN 'furto' THEN 'furto'
        WHEN 'roubo' THEN 'roubo'
        WHEN 'vandalismo' THEN 'vandalismo'
        WHEN 'dano_ao_patrimonio' THEN 'dano_ao_patrimonio'
        WHEN 'ameaca' THEN 'ameaca'
        WHEN 'lesao_corporal' THEN 'lesao_corporal'
        WHEN 'perturbacao' THEN 'perturbacao'
        WHEN 'acidente' THEN 'acidente'
        WHEN 'incendio' THEN 'incendio'
        WHEN 'desaparecimento' THEN 'desaparecimento'
        WHEN 'atendimento_social' THEN 'atendimento_social'
        WHEN 'flagrante' THEN 'flagrante'
        WHEN 'outro' THEN 'outro'
        ELSE 'nao_classificado'
      END AS categoria,
      count(*)::bigint AS total
    FROM occurrence_created
    GROUP BY 1
  ),
  occurrence_type_grouped AS (
    SELECT
      CASE WHEN total < 5 THEN 'outras_categorias' ELSE categoria END AS categoria,
      sum(total)::bigint AS total
    FROM occurrence_type_raw
    GROUP BY 1
  ),
  occurrence_duration_rows AS (
    SELECT
      CASE
        WHEN o.data_hora_inicio IS NOT NULL
         AND coalesce(o.data_hora_encerramento, o.data_hora_finalizacao) IS NOT NULL
        THEN extract(epoch FROM (coalesce(o.data_hora_encerramento, o.data_hora_finalizacao) - o.data_hora_inicio)) / 60.0
      END AS duracao_min
    FROM public.ocorrencias AS o
    WHERE o.deleted_at IS NULL
      AND o.data_hora_inicio >= v_start_utc
      AND o.data_hora_inicio < v_end_utc
      AND (v_type IS NULL OR lower(btrim(coalesce(o.tipo_ocorrencia, ''))) = v_type)
      AND (v_is_manager OR o.criado_por = v_profile_id)
  ),
  occurrence_duration_valid AS (
    SELECT duracao_min FROM occurrence_duration_rows WHERE duracao_min > 0
  ),
  occurrence_events AS NOT MATERIALIZED (
    SELECT o.status::text AS status, o.criado_em, o.cancelado_em,
           o.solicitada_em, o.retificado_em, o.aprovada_em, o.rejeitada_em
    FROM public.ocorrencias AS o
    WHERE o.deleted_at IS NULL
      AND (v_type IS NULL OR lower(btrim(coalesce(o.tipo_ocorrencia, ''))) = v_type)
      AND (v_is_manager OR o.criado_por = v_profile_id)
  ),
  approach_people AS MATERIALIZED (
    SELECT a.id, a.criado_em,
           CASE lower(coalesce(NULLIF(btrim(a.status_abordagem::text), ''), ''))
             WHEN 'ativa' THEN 'ativa'
             WHEN 'encerrada' THEN 'encerrada'
             WHEN 'finalizada' THEN 'finalizada'
             WHEN 'cancelada' THEN 'cancelada'
             ELSE 'nao_classificado'
           END AS status_abordagem,
           CASE lower(coalesce(NULLIF(btrim(a.fase::text), ''), ''))
             WHEN 'abordagem' THEN 'abordagem'
             WHEN 'averiguacao' THEN 'averiguacao'
             WHEN 'encaminhamento' THEN 'encaminhamento'
             WHEN 'finalizacao' THEN 'finalizacao'
             ELSE 'nao_classificado'
           END AS fase
    FROM public.abordagens_pessoas AS a
    WHERE a.esta_ativa IS TRUE
      AND a.criado_em >= v_start_utc
      AND a.criado_em < v_end_utc
      AND (v_is_manager OR a.criado_por = v_profile_id)
  ),
  approach_vehicles AS MATERIALIZED (
    SELECT a.id, a.criado_em,
           CASE lower(coalesce(NULLIF(btrim(a.status_abordagem::text), ''), ''))
             WHEN 'ativa' THEN 'ativa'
             WHEN 'encerrada' THEN 'encerrada'
             WHEN 'finalizada' THEN 'finalizada'
             WHEN 'cancelada' THEN 'cancelada'
             ELSE 'nao_classificado'
           END AS status_abordagem,
           CASE lower(coalesce(NULLIF(btrim(a.fase::text), ''), ''))
             WHEN 'abordagem' THEN 'abordagem'
             WHEN 'averiguacao' THEN 'averiguacao'
             WHEN 'encaminhamento' THEN 'encaminhamento'
             WHEN 'finalizacao' THEN 'finalizacao'
             ELSE 'nao_classificado'
           END AS fase
    FROM public.abordagens_veiculos AS a
    WHERE a.esta_ativa IS TRUE
      AND a.criado_em >= v_start_utc
      AND a.criado_em < v_end_utc
      AND (v_is_manager OR a.criado_por = v_profile_id)
  ),
  approach_people_month_counts AS (
    SELECT date_trunc('month', (criado_em AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::date AS month_start,
           count(*)::bigint AS total
    FROM approach_people
    GROUP BY 1
  ),
  approach_vehicle_month_counts AS (
    SELECT date_trunc('month', (criado_em AT TIME ZONE 'UTC') AT TIME ZONE 'America/Sao_Paulo')::date AS month_start,
           count(*)::bigint AS total
    FROM approach_vehicles
    GROUP BY 1
  ),
  previous_occurrences AS (
    SELECT count(*)::bigint AS total
    FROM public.ocorrencias AS o
    WHERE o.deleted_at IS NULL
      AND o.criado_em >= v_previous_start_utc
      AND o.criado_em < v_previous_end_utc
      AND (v_type IS NULL OR lower(btrim(coalesce(o.tipo_ocorrencia, ''))) = v_type)
      AND (v_is_manager OR o.criado_por = v_profile_id)
  )
  SELECT jsonb_build_object(
    'versao', 'gm-relatorios-1',
    'gerado_em', statement_timestamp(),
    'periodo', jsonb_build_object(
      'data_inicio', p_data_inicio,
      'data_fim', p_data_fim,
      'fuso', 'America/Sao_Paulo',
      'dias', v_period_days,
      'tipo_ocorrencia', v_type
    ),
    'escopo', CASE WHEN v_is_manager THEN 'corporacao' ELSE 'autoria_propria' END,
    'ocorrencias', jsonb_build_object(
      'total_cadastradas', (SELECT count(*)::bigint FROM occurrence_created),
      'media_cadastros_por_dia', round((SELECT count(*)::numeric FROM occurrence_created) / v_period_days, 1),
      'sincronizacao_concluida', (SELECT count(*)::bigint FROM occurrence_created WHERE sincronia = 'reconhecido'),
      'aguardando_reconhecimento', (SELECT count(*)::bigint FROM occurrence_created WHERE sincronia = 'aguardando_reconhecimento'),
      'falhas_sincronizacao', (SELECT count(*)::bigint FROM occurrence_created WHERE sincronia = 'falha_sincronia'),
      'taxa_sincronizacao_pct', round(
        100.0 * (SELECT count(*)::numeric FROM occurrence_created WHERE sincronia = 'reconhecido')
        / nullif((SELECT count(*)::numeric FROM occurrence_created), 0), 1
      ),
      'status_atual', coalesce((
        SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'total', total) ORDER BY codigo)
        FROM occurrence_status
      ), '[]'::jsonb),
      'situacao', coalesce((
        SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'total', total) ORDER BY codigo)
        FROM occurrence_situation
      ), '[]'::jsonb),
      'documento', coalesce((
        SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'total', total) ORDER BY codigo)
        FROM occurrence_document
      ), '[]'::jsonb),
      'sincronia', coalesce((
        SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'total', total) ORDER BY codigo)
        FROM occurrence_sync
      ), '[]'::jsonb),
      'por_tipo', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'categoria', categoria,
          'rotulo', CASE categoria
            WHEN 'furto' THEN 'Furto'
            WHEN 'roubo' THEN 'Roubo'
            WHEN 'vandalismo' THEN 'Vandalismo'
            WHEN 'dano_ao_patrimonio' THEN 'Dano ao patrimônio'
            WHEN 'ameaca' THEN 'Ameaça'
            WHEN 'lesao_corporal' THEN 'Lesão corporal'
            WHEN 'perturbacao' THEN 'Perturbação'
            WHEN 'acidente' THEN 'Acidente'
            WHEN 'incendio' THEN 'Incêndio'
            WHEN 'desaparecimento' THEN 'Desaparecimento'
            WHEN 'atendimento_social' THEN 'Atendimento social'
            WHEN 'flagrante' THEN 'Flagrante'
            WHEN 'outro' THEN 'Outro'
            WHEN 'outras_categorias' THEN 'Outras categorias (menos de 5 cada)'
            ELSE 'Não classificado'
          END,
          'total', total,
          'percentual', round(100.0 * total / nullif((SELECT count(*) FROM occurrence_created), 0), 1)
        ) ORDER BY total DESC, categoria)
        FROM occurrence_type_grouped
      ), '[]'::jsonb),
      'evolucao_mensal', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'mes', to_char(m.month_start, 'YYYY-MM'),
          'total', coalesce(c.total, 0)
        ) ORDER BY m.month_start)
        FROM month_calendar AS m
        LEFT JOIN occurrence_month_counts AS c USING (month_start)
      ), '[]'::jsonb),
      'localidade', jsonb_build_object(
        'disponivel', false,
        'motivo', 'A lista de bairros/localidades permitidos ainda precisa ser validada; nenhum valor livre é retornado.',
        'com_bairro', (SELECT count(*)::bigint FROM occurrence_created WHERE nullif(btrim(coalesce(bairro_ocorrencia, '')), '') IS NOT NULL),
        'sem_bairro', (SELECT count(*)::bigint FROM occurrence_created WHERE nullif(btrim(coalesce(bairro_ocorrencia, '')), '') IS NULL)
      )
    ),
    'comparacao_periodo_anterior', jsonb_build_object(
      'data_inicio', v_previous_start_date,
      'data_fim', v_previous_end_date,
      'total_anterior', (SELECT total FROM previous_occurrences),
      'diferenca_absoluta', (SELECT count(*)::bigint FROM occurrence_created) - (SELECT total FROM previous_occurrences),
      'variacao_pct', CASE
        WHEN (SELECT total FROM previous_occurrences) = 0 THEN NULL
        ELSE round(100.0 * (
          (SELECT count(*)::numeric FROM occurrence_created) - (SELECT total::numeric FROM previous_occurrences)
        ) / (SELECT total::numeric FROM previous_occurrences), 1)
      END
    ),
    'duracao_atendimento', (
      SELECT jsonb_build_object(
        'data_base', 'data_hora_inicio',
        'total_iniciados', (SELECT count(*)::bigint FROM occurrence_duration_rows),
        'validas', count(*)::bigint,
        'sem_duracao_valida', (SELECT count(*)::bigint FROM occurrence_duration_rows) - count(*)::bigint,
        'cobertura_pct', round(100.0 * count(*)::numeric / nullif((SELECT count(*)::numeric FROM occurrence_duration_rows), 0), 1),
        'media_min', round(avg(duracao_min)::numeric, 1),
        'mediana_min', round(percentile_cont(0.5) WITHIN GROUP (ORDER BY duracao_min)::numeric, 1)
      )
      FROM occurrence_duration_valid
    ),
    'cancelamentos', jsonb_build_object(
      'data_base', 'cancelado_em',
      'no_periodo', (SELECT count(*)::bigint FROM occurrence_events WHERE status = 'cancelled' AND cancelado_em >= v_start_utc AND cancelado_em < v_end_utc),
      'sem_data_na_coorte_criada', (SELECT count(*)::bigint FROM occurrence_created WHERE status = 'cancelled' AND cancelado_em IS NULL)
    ),
    'retificacoes', jsonb_build_object(
      'pendentes_por_solicitacao', (SELECT count(*)::bigint FROM occurrence_events WHERE status = 'pending_rectification' AND solicitada_em >= v_start_utc AND solicitada_em < v_end_utc),
      'aplicadas_por_evento', (SELECT count(*)::bigint FROM occurrence_events WHERE status = 'rectified' AND coalesce(retificado_em, aprovada_em) >= v_start_utc AND coalesce(retificado_em, aprovada_em) < v_end_utc),
      'rejeitadas_por_decisao', (SELECT count(*)::bigint FROM occurrence_events WHERE status = 'rectification_rejected' AND rejeitada_em >= v_start_utc AND rejeitada_em < v_end_utc),
      'sem_data_na_coorte_criada', (SELECT count(*)::bigint FROM occurrence_created WHERE (status = 'pending_rectification' AND solicitada_em IS NULL) OR (status = 'rectified' AND retificado_em IS NULL AND aprovada_em IS NULL) OR (status = 'rectification_rejected' AND rejeitada_em IS NULL))
    ),
    'abordagens', jsonb_build_object(
      'pessoas', jsonb_build_object(
        'total', (SELECT count(*)::bigint FROM approach_people),
        'excluidas_do_total_por_esta_ativa', (SELECT count(*)::bigint FROM public.abordagens_pessoas AS a WHERE a.esta_ativa IS DISTINCT FROM TRUE AND a.criado_em >= v_start_utc AND a.criado_em < v_end_utc AND (v_is_manager OR a.criado_por = v_profile_id)),
        'por_status', coalesce((SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'total', total) ORDER BY codigo) FROM (SELECT coalesce(nullif(btrim(status_abordagem), ''), 'nao_classificado') AS codigo, count(*)::bigint AS total FROM approach_people GROUP BY 1) AS s), '[]'::jsonb),
        'por_fase', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'codigo', codigo,
            'rotulo', CASE codigo
              WHEN 'abordagem' THEN 'Abordagem'
              WHEN 'averiguacao' THEN 'Averiguação'
              WHEN 'encaminhamento' THEN 'Encaminhamento'
              WHEN 'finalizacao' THEN 'Finalização'
              ELSE 'Não classificado'
            END,
            'total', total
          ) ORDER BY codigo)
          FROM (
            SELECT fase AS codigo, count(*)::bigint AS total
            FROM approach_people
            GROUP BY fase
          ) AS f
        ), '[]'::jsonb),
        'evolucao_mensal', coalesce((SELECT jsonb_agg(jsonb_build_object('mes', to_char(m.month_start, 'YYYY-MM'), 'total', coalesce(c.total, 0)) ORDER BY m.month_start) FROM month_calendar AS m LEFT JOIN approach_people_month_counts AS c USING (month_start)), '[]'::jsonb)
      ),
      'veiculos', jsonb_build_object(
        'total', (SELECT count(*)::bigint FROM approach_vehicles),
        'excluidas_do_total_por_esta_ativa', (SELECT count(*)::bigint FROM public.abordagens_veiculos AS a WHERE a.esta_ativa IS DISTINCT FROM TRUE AND a.criado_em >= v_start_utc AND a.criado_em < v_end_utc AND (v_is_manager OR a.criado_por = v_profile_id)),
        'por_status', coalesce((SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'total', total) ORDER BY codigo) FROM (SELECT coalesce(nullif(btrim(status_abordagem), ''), 'nao_classificado') AS codigo, count(*)::bigint AS total FROM approach_vehicles GROUP BY 1) AS s), '[]'::jsonb),
        'por_fase', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'codigo', codigo,
            'rotulo', CASE codigo
              WHEN 'abordagem' THEN 'Abordagem'
              WHEN 'averiguacao' THEN 'Averiguação'
              WHEN 'encaminhamento' THEN 'Encaminhamento'
              WHEN 'finalizacao' THEN 'Finalização'
              ELSE 'Não classificado'
            END,
            'total', total
          ) ORDER BY codigo)
          FROM (
            SELECT fase AS codigo, count(*)::bigint AS total
            FROM approach_vehicles
            GROUP BY fase
          ) AS f
        ), '[]'::jsonb),
        'evolucao_mensal', coalesce((SELECT jsonb_agg(jsonb_build_object('mes', to_char(m.month_start, 'YYYY-MM'), 'total', coalesce(c.total, 0)) ORDER BY m.month_start) FROM month_calendar AS m LEFT JOIN approach_vehicle_month_counts AS c USING (month_start)), '[]'::jsonb)
      )
    )
  ) INTO v_result;

  RETURN v_result;
END;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION public.gm_relatorios_agregados(date, date, text) FROM PUBLIC, anon, service_role, authenticated;
GRANT EXECUTE ON FUNCTION public.gm_relatorios_agregados(date, date, text) TO authenticated;

COMMENT ON FUNCTION public.gm_relatorios_agregados(date, date, text) IS
  'Retorna agregados mínimos dos Relatórios Gerenciais para perfil autenticado ativo. Valida escopo no servidor; Guarda vê somente registros próprios e gestores veem o escopo operacional. Não retorna identificadores ou linhas individuais.';

COMMIT;
