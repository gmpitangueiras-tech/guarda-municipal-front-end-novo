import { createClient } from "@supabase/supabase-js";

export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
export const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY ?? "";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

function removeLegacySupabaseSession(): void {
  if (!supabaseUrl || typeof window === "undefined") return;
  try {
    const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
    if (!projectRef) return;
    const storage = window.localStorage;
    const projectSessionKey = `sb-${projectRef}-auth-token`;
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (key === projectSessionKey || key?.startsWith(`${projectSessionKey}.`) || key === "supabase.auth.token") {
        storage.removeItem(key);
      }
    }
  } catch {
    // Não impedir o boot se o navegador bloquear o storage ou a URL for customizada.
  }
}

removeLegacySupabaseSession();

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        // Tokens permanecem somente em memória; não gravar sessão em localStorage.
        persistSession: false,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
