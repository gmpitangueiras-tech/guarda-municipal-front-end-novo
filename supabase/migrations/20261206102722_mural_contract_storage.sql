-- Contrato aditivo e policies específicas do Mural.
-- Não altera policies gerais nem dados existentes.

ALTER TABLE public.mural_avisos
  ADD COLUMN IF NOT EXISTS localizacao text,
  ADD COLUMN IF NOT EXISTS tag text,
  ADD COLUMN IF NOT EXISTS atualizado_em timestamptz NOT NULL DEFAULT now();

-- Preserva categorias já aceitas no banco e acrescenta as duas do formulário legado.
ALTER TABLE public.mural_avisos
  DROP CONSTRAINT IF EXISTS mural_avisos_tipo_check;
ALTER TABLE public.mural_avisos
  ADD CONSTRAINT mural_avisos_tipo_check
  CHECK (tipo IN ('noticia', 'procurado', 'desaparecido', 'ordem_servico', 'alerta', 'informativo'));

CREATE OR REPLACE FUNCTION public.gm_mural_touch_atualizado_em()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.atualizado_em := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS gm_mural_touch_atualizado_em ON public.mural_avisos;
CREATE TRIGGER gm_mural_touch_atualizado_em
BEFORE UPDATE ON public.mural_avisos
FOR EACH ROW
EXECUTE FUNCTION public.gm_mural_touch_atualizado_em();

-- A regra do legado é uma reação por perfil/aviso; agora também é garantida no banco.
CREATE UNIQUE INDEX IF NOT EXISTS mural_reacoes_aviso_usuario_uidx
  ON public."mural_reações" (aviso_id, usuario_id);

-- Upload exclusivo para manager ativo e prefixo do próprio perfil:
-- <profile_uuid>/mural/<aviso_uuid>/<arquivo_uuid>.<extensão>
-- A leitura continua coberta pela policy privada já existente anexos_active_read.
CREATE POLICY mural_anexos_manager_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'anexos'
    AND public.gm_is_active_profile()
    AND public.gm_is_manager()
    AND split_part(name, '/', 1) = public.gm_current_profile_id()::text
    AND split_part(name, '/', 2) = 'mural'
    AND split_part(name, '/', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND split_part(name, '/', 4) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    AND array_length(string_to_array(name, '/'), 1) = 4
    AND name !~ '(^|/)\.\.(/|$)'
    AND lower(coalesce(metadata ->> 'mimetype', '')) IN ('image/jpeg', 'image/png', 'image/webp')
    AND coalesce((metadata ->> 'size')::bigint, 0) BETWEEN 1 AND 1048576
  );

CREATE POLICY mural_anexos_manager_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'anexos'
    AND public.gm_is_active_profile()
    AND public.gm_is_manager()
    AND split_part(name, '/', 1) = public.gm_current_profile_id()::text
    AND split_part(name, '/', 2) = 'mural'
    AND split_part(name, '/', 3) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND split_part(name, '/', 4) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    AND array_length(string_to_array(name, '/'), 1) = 4
    AND name !~ '(^|/)\.\.(/|$)'
  );
