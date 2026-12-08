import type { SupabaseClient } from "@supabase/supabase-js";

export type PrivateAttachmentObject = {
  path: string;
  uploadedNow: boolean;
};

/** Calcula a identidade do conteúdo, sem expor o arquivo ou criar URL pública. */
export async function sha256File(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Mantém somente identificadores seguros nos segmentos do caminho privado. */
export function safePathSegment(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120) || "anexo";
}

/**
 * Faz upload sem upsert e torna retry seguro: se o objeto já existir, baixa-o
 * autenticadamente e confirma que o conteúdo possui o mesmo hash.
 */
export async function ensurePrivateObject(
  client: SupabaseClient,
  bucket: string,
  path: string,
  file: File,
  expectedHash: string,
  mime: string,
): Promise<PrivateAttachmentObject> {
  const { error: uploadError } = await client.storage.from(bucket).upload(path, file, {
    cacheControl: "3600",
    upsert: false,
    contentType: mime,
  });
  if (!uploadError) return { path, uploadedNow: true };

  const { data: existing, error: downloadError } = await client.storage.from(bucket).download(path);
  if (downloadError || !existing || existing.size !== file.size) throw uploadError;
  const existingHash = await sha256File(existing);
  if (existingHash !== expectedHash) throw new Error("O objeto privado existente não corresponde ao conteúdo reenviado.");
  return { path, uploadedNow: false };
}
