-- Testes puros de validação da jornada.
-- Não consultam nem escrevem dados operacionais. Exigem somente as migrations.
BEGIN;

DO $test$
DECLARE
  v_answers jsonb;
  v_missing text[];
BEGIN
  -- BO Rápido aceita relato curto e não exige horário de encerramento.
  v_answers := jsonb_build_object(
    'forma_solicitacao', 'Via CCO',
    'tipo_ocorrencia', 'outro',
    'gravidade', 'baixa',
    'local', 'Rua de teste',
    'inicio', '2026-12-09 10:00:00',
    'relato', 'x',
    'responsavel_id', '11111111-1111-4111-8111-111111111111',
    'apoio_id', '22222222-2222-4222-8222-222222222222'
  );
  v_missing := gm_occurrence_private.journey_validation_errors('rapido', v_answers);
  IF cardinality(v_missing) <> 0 THEN
    RAISE EXCEPTION 'quick_minimum_contract_failed: %', v_missing;
  END IF;

  v_missing := gm_occurrence_private.journey_validation_errors('rapido', v_answers - 'gravidade');
  IF NOT ('gravidade' = ANY(v_missing)) THEN
    RAISE EXCEPTION 'missing_severity_was_not_rejected: %', v_missing;
  END IF;

  -- BO Completo exige dez caracteres e horário de encerramento.
  v_missing := gm_occurrence_private.journey_validation_errors(
    'completo', v_answers || jsonb_build_object('relato', '123456789')
  );
  IF NOT ('relato_minimo' = ANY(v_missing)) OR NOT ('fim' = ANY(v_missing)) THEN
    RAISE EXCEPTION 'complete_minimum_contract_failed: %', v_missing;
  END IF;

  v_missing := gm_occurrence_private.journey_validation_errors(
    'completo', v_answers || jsonb_build_object('relato', '1234567890', 'fim', '2026-12-09 10:01:00')
  );
  IF cardinality(v_missing) <> 0 THEN
    RAISE EXCEPTION 'complete_valid_contract_failed: %', v_missing;
  END IF;

  -- JSON não-array deve ser rejeitado sem avaliar jsonb_array_length sobre objeto.
  v_missing := gm_occurrence_private.journey_validation_errors(
    'completo', v_answers || jsonb_build_object(
      'relato', '1234567890', 'fim', '2026-12-09 10:01:00',
      'tem_envolvidos', true, 'envolvidos', jsonb_build_object('id', 'invalid')
    )
  );
  IF NOT ('envolvidos_formato_invalido' = ANY(v_missing)) THEN
    RAISE EXCEPTION 'non_array_involved_payload_not_rejected: %', v_missing;
  END IF;

  -- Horários inconsistentes e apoio igual ao responsável impedem readiness.
  v_missing := gm_occurrence_private.journey_validation_errors(
    'rapido', v_answers || jsonb_build_object(
      'fim', '2026-12-09 09:59:00',
      'apoio_id', '11111111-1111-4111-8111-111111111111'
    )
  );
  IF NOT ('fim_anterior_ao_inicio' = ANY(v_missing)) OR NOT ('apoio_diferente' = ANY(v_missing)) THEN
    RAISE EXCEPTION 'team_or_time_validation_failed: %', v_missing;
  END IF;

  -- Campos sem destino operacional permanecem no draft e bloqueiam finalização.
  v_missing := gm_occurrence_private.journey_validation_errors(
    'completo', v_answers || jsonb_build_object(
      'relato', '1234567890', 'fim', '2026-12-09 10:01:00',
      'veiculos', jsonb_build_array(jsonb_build_object('placa', 'TESTE'))
    )
  );
  IF NOT ('veiculos_sem_destino_normalizado' = ANY(v_missing)) THEN
    RAISE EXCEPTION 'unsupported_vehicle_data_was_not_preserved: %', v_missing;
  END IF;
END;
$test$;

ROLLBACK;
