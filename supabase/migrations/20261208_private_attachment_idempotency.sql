-- Etapa 7 — upload idempotente de anexos privados.
-- Apenas adiciona identidade de conteúdo e unicidade para uploads novos;
-- registros históricos não são alterados nem removidos.

BEGIN;

ALTER TABLE public.abordagem_anexos
  ADD COLUMN IF NOT EXISTS hash_arquivo text;

CREATE UNIQUE INDEX IF NOT EXISTS anexos_ocorrencia_hash_v7_uidx
  ON public.anexos (ocorrencia_id, hash_arquivo)
  WHERE hash_arquivo IS NOT NULL
    AND deleted_at IS NULL
    AND metadata->>'idempotency_v7' = 'true';

CREATE UNIQUE INDEX IF NOT EXISTS abordagem_anexos_hash_v7_uidx
  ON public.abordagem_anexos (abordagem_id, abordagem_tipo, hash_arquivo)
  WHERE hash_arquivo IS NOT NULL
    AND metadata->>'idempotency_v7' = 'true';

COMMENT ON COLUMN public.anexos.hash_arquivo IS
  'SHA-256 do conteúdo enviado; usado para retries idempotentes no bucket privado anexos.';

COMMENT ON COLUMN public.abordagem_anexos.hash_arquivo IS
  'SHA-256 do conteúdo enviado; usado para retries idempotentes no bucket privado anexos.';

COMMIT;
