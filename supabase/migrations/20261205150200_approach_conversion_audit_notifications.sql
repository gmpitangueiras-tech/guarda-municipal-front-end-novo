-- Item 8 — auditoria e notificação da conversão abordagem → ocorrência.
-- O trigger existente trigger_audit_ocorrencias já registra o INSERT em
-- logs_auditoria. A própria linha auditada carrega criado_por e a FK UUID da
-- abordagem de origem, associando usuário, abordagem e ocorrência sem duplicar
-- o evento de auditoria.
--
-- A notificação reutiliza gm_emit_notification('new_occurrence', ...), que
-- valida o ator, usa o tipo existente nova_ocorrencia e aplica deduplicação.

BEGIN;

CREATE OR REPLACE FUNCTION public.gm_notify_approach_conversion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.gm_emit_notification('new_occurrence', NEW.id);
  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.gm_notify_approach_conversion() IS
  'Emite a notificação existente de nova ocorrência somente para ocorrências originadas de abordagem.';

DROP TRIGGER IF EXISTS trigger_notify_approach_conversion ON public.ocorrencias;

CREATE TRIGGER trigger_notify_approach_conversion
AFTER INSERT ON public.ocorrencias
FOR EACH ROW
WHEN (
  NEW.ocorrencia_original_id IS NULL
  AND (
    NEW.abordagem_pessoa_origem_id IS NOT NULL
    OR NEW.abordagem_veiculo_origem_id IS NOT NULL
  )
)
EXECUTE FUNCTION public.gm_notify_approach_conversion();

COMMENT ON TRIGGER trigger_notify_approach_conversion ON public.ocorrencias IS
  'Notifica supervisores/administradores ativos de ocorrência criada a partir de abordagem; usa a deduplicação de gm_emit_notification.';

COMMIT;
