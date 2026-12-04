-- Anexos privados de abordagens e suporte de áudio MP3 nos BOs.
-- Aplicada também no projeto Supabase ativo.

create or replace function public.gm_initial_anexo_allowed(p_occurrence_id uuid, p_mimetype text, p_size text)
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.gm_can_attach_initial_occurrence(p_occurrence_id)
    and case when coalesce(p_size, '') ~ '^[0-9]{1,10}$' then p_size::bigint between 1 and 1048576 else false end
    and exists (
      select 1 from public.ocorrencias o where o.id = p_occurrence_id and lower(coalesce(p_mimetype, '')) in (
        'image/jpeg','image/jpg','image/png','image/webp','image/gif','image/heic','image/heif','image/avif','image/bmp','image/tiff',
        'video/mp4','video/quicktime','video/webm','video/x-msvideo','video/x-m4v','video/3gpp','video/3gpp2','video/ogg','video/x-matroska',
        'audio/mpeg','application/pdf'
      ) and (o.modo_criacao in ('rapido','completo'))
    );
$function$;

-- A política de metadados passa a aceitar o novo tipo audio.
drop policy if exists anexos_managed_insert on public.anexos;
create policy anexos_managed_insert on public.anexos for insert to authenticated with check (
  (gm_can_edit_occurrence_payload(ocorrencia_id) or (
    gm_can_attach_initial_occurrence(ocorrencia_id) and url_thumb is null and gm_private_anexo_path_exists(ocorrencia_id, url)
    and mime_type is not null and (
      (tipo_arquivo = 'image' and lower(mime_type) like 'image/%') or
      (tipo_arquivo = 'video' and lower(mime_type) = 'video/mp4') or
      (tipo_arquivo = 'audio' and lower(mime_type) = 'audio/mpeg') or
      (tipo_arquivo = 'document' and lower(mime_type) = 'application/pdf')
    ) and exists (select 1 from storage.objects so where so.bucket_id = 'anexos' and so.name = url and lower(so.metadata->>'mimetype') = lower(mime_type))
  )) and coalesce(criado_por, gm_current_profile_id()) = gm_current_profile_id()
);
