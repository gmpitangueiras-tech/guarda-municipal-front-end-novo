import { supabase, supabaseAnonKey, supabaseUrl } from "./supabase";

export type AdminUserListItem = {
  id: string;
  nome_completo: string | null;
  apelido: string | null;
  matricula: string | null;
  perfil: string | null;
  status: string | null;
  primeiro_acesso: boolean | null;
  ultimo_login: string | null;
  atualizado_em: string | null;
};

export type AdminUserDetail = AdminUserListItem & {
  email: string | null;
  telefone: string | null;
  criado_em: string | null;
};

export type AdminUserUpdateInput = {
  id: string;
  expected_atualizado_em?: string | null;
  nome_completo?: string;
  apelido?: string;
  matricula?: string;
  telefone?: string;
};

export type AdminUserUpdateResult = { success: true; data: AdminUserListItem; replayed?: boolean };

export type AdminUserListFilters = {
  search?: string;
  perfil?: string;
  status?: string;
  limit?: number;
  offset?: number;
};

export type AdminUserListResult = {
  success: true;
  data: AdminUserListItem[];
  count: number;
  limit: number;
  offset: number;
  has_more: boolean;
};

export type AdminUserDetailResult = { success: true; data: AdminUserDetail };

type AdminUsersErrorKind = "auth" | "forbidden" | "unavailable" | "network" | "validation" | "not_found" | "unknown";

export class AdminUsersError extends Error {
  code: string;
  status: number;
  kind: AdminUsersErrorKind;
  retryable: boolean;

  constructor(message: string, code = "admin_users_failed", status = 0, kind: AdminUsersErrorKind = "unknown", retryable = false) {
    super(message);
    this.name = "AdminUsersError";
    this.code = code;
    this.status = status;
    this.kind = kind;
    this.retryable = retryable;
  }
}

type ApiSuccess = AdminUserListResult | AdminUserDetailResult | AdminUserUpdateResult;
type ApiFailure = { success?: false; code?: string; error?: string };
const REQUEST_TIMEOUT_MS = 15_000;

function makeAbortSignal(signal?: AbortSignal) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

async function readPayload(response: Response): Promise<ApiSuccess | ApiFailure | null> {
  try {
    return (await response.json()) as ApiSuccess | ApiFailure;
  } catch {
    return null;
  }
}

function classifyError(status: number, code: string, action: string): { kind: AdminUsersErrorKind; retryable: boolean; message: string } {
  if (status === 401 || code === "missing_jwt" || code === "invalid_jwt") {
    return { kind: "auth", retryable: false, message: "Sua sessão expirou. Entre novamente para continuar." };
  }
  if (status === 403 || code === "admin_required") {
    return { kind: "forbidden", retryable: false, message: "Seu perfil não tem permissão para acessar a Gestão de Usuários." };
  }
  if (status === 404 && action === "list_users") {
    return { kind: "unavailable", retryable: true, message: "O serviço de Gestão de Usuários ainda não está disponível no ambiente remoto." };
  }
  if (status === 404) {
    return { kind: "not_found", retryable: false, message: "Usuário não encontrado ou removido." };
  }
  if (status === 400 || status === 409) {
    return { kind: "validation", retryable: false, message: "A consulta não pôde ser concluída com os filtros informados." };
  }
  if (status === 408 || status === 429 || status >= 500) {
    return { kind: "unavailable", retryable: true, message: "O serviço de usuários está temporariamente indisponível. Tente novamente." };
  }
  return { kind: "unknown", retryable: true, message: "Não foi possível concluir a consulta de usuários." };
}

async function callAdminUsers<T extends ApiSuccess>(action: string, payload: Record<string, unknown>, signal?: AbortSignal, idempotencyKey?: string): Promise<T> {
  if (!supabase || !supabaseUrl || !supabaseAnonKey) {
    throw new AdminUsersError("O serviço administrativo não está configurado.", "service_unavailable", 0, "unavailable", false);
  }

  let { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  let token = sessionData.session?.access_token;
  if (sessionError || !token) {
    throw new AdminUsersError("Sua sessão expirou. Entre novamente para continuar.", "missing_jwt", 401, "auth", false);
  }

  let refreshedAfterAuthFailure = false;
  while (true) {
    if (signal?.aborted) throw new DOMException("Consulta cancelada", "AbortError");
    const request = makeAbortSignal(signal);
    let response: Response;
    try {
      response = await fetch(`${supabaseUrl}/functions/v1/admin-users`, {
        method: "POST",
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
        },
        body: JSON.stringify({ action, ...payload }),
        signal: request.signal,
      });
    } catch (error) {
      request.cleanup();
      if (error instanceof DOMException && error.name === "AbortError") {
        if (signal?.aborted) throw error;
        throw new AdminUsersError("A consulta demorou mais que o esperado. Verifique a conexão e tente novamente.", "request_timeout", 408, "network", true);
      }
      throw new AdminUsersError("Não foi possível conectar ao serviço de usuários. Tente novamente.", "network_error", 0, "network", true);
    }
    request.cleanup();

    const body = await readPayload(response);
    if (response.ok && body && body.success === true) return body as T;

    const failure = body as ApiFailure | null;
    const code = failure?.code ?? "admin_users_failed";
    if (response.status === 401 && !refreshedAfterAuthFailure) {
      refreshedAfterAuthFailure = true;
      const refreshed = await supabase.auth.refreshSession();
      token = refreshed.data.session?.access_token;
      sessionError = refreshed.error;
      if (!sessionError && token) continue;
    }

    const classified = classifyError(response.status, code, action);
    throw new AdminUsersError(failure?.error && classified.kind !== "unavailable" ? failure.error : classified.message, code, response.status, classified.kind, classified.retryable);
  }
}

export function listAdminUsers(filters: AdminUserListFilters = {}, signal?: AbortSignal) {
  return callAdminUsers<AdminUserListResult>("list_users", {
    search: filters.search?.trim() || undefined,
    perfil: filters.perfil || undefined,
    status: filters.status || undefined,
    limit: filters.limit ?? 10,
    offset: filters.offset ?? 0,
  }, signal);
}

export function getAdminUser(id: string, signal?: AbortSignal) {
  return callAdminUsers<AdminUserDetailResult>("get_user", { id }, signal);
}

export function updateAdminUser(input: AdminUserUpdateInput, signal?: AbortSignal) {
  const { id, expected_atualizado_em, ...fields } = input;
  const idempotencyKey = crypto.randomUUID();
  return callAdminUsers<AdminUserUpdateResult>("update_user", { id, expected_atualizado_em, ...fields }, signal, idempotencyKey);
}
