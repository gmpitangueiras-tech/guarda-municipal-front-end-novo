-- Hotfix da Etapa 2: a RPC de solicitação usa search_path vazio por segurança.
-- O trigger legado deve qualificar a tabela para funcionar dentro da RPC.
BEGIN;

CREATE OR REPLACE FUNCTION public.gerar_numero_ocorrencia()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    ano_atual VARCHAR(4);
    proximo_numero INTEGER;
BEGIN
    IF NEW.numero_ocorrencia IS NULL AND NEW.status != 'draft' THEN
        ano_atual := TO_CHAR(NOW(), 'YYYY');

        SELECT COALESCE(MAX(SUBSTRING(numero_ocorrencia FROM 6)::INTEGER), 0) + 1
        INTO proximo_numero
        FROM public.ocorrencias
        WHERE numero_ocorrencia LIKE ano_atual || '-%'
          AND status != 'cancelled';

        NEW.numero_ocorrencia := ano_atual || '-' || LPAD(proximo_numero::TEXT, 6, '0');
    END IF;

    RETURN NEW;
END;
$function$;

NOTIFY pgrst, 'reload schema';
COMMIT;
