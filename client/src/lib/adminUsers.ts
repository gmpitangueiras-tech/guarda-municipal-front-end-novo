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

export class AdminUsersError extends Error {
  code: string;
  status: number;

  constructor(message: string, code = "admin_users_failed", status = 0) {
    super(message);
    this.name = "AdminUsersError";
    this.code = code;
    this.status = status;
  }
}

type ApiSuccess = AdminUserListResult | AdminUserDetailResult;
type ApiFailure = { success?: false; code?: string; error?: string };

async function callAdminUsers<T extends ApiSuccess>(action: string, payload: Record<string, unknown>): Promise<T> {
  if (!supabase || !supabaseUrl || !supabaseAnonKey) {
    throw new AdminUsersError("O serviço administrativo não está configurado.", "service_unavailable");
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (sessionError || !token) {
    throw new AdminUsersError("Sua sessão expirou. Entre novamente para continuar.", "missing_jwt", 401);
  }

  let response: Response;
  try {
    response = await fetch(`${supabaseUrl}/functions/v1/admin-users`, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new AdminUsersError("Não foi possível conectar ao serviço de usuários. Tente novamente.", "network_error");
  }

  let body: ApiSuccess | ApiFailure | null = null;
  try {
    body = (await response.json()) as ApiSuccess | ApiFailure;
  } catch {
    body = null;
  }

  if (!response.ok || !body || body.success !== true) {
    const failure = body as ApiFailure | null;
    const message = response.status === 403
      ? "Seu perfil não tem permissão para acessar a Gestão de Usuários."
      : failure?.error ?? "Não foi possível concluir a consulta de usuários.";
    throw new AdminUsersError(message, failure?.code ?? "admin_users_failed", response.status);
  }

  return body as T;
}

export function listAdminUsers(filters: AdminUserListFilters = {}) {
  return callAdminUsers<AdminUserListResult>("list_users", {
    search: filters.search?.trim() || undefined,
    perfil: filters.perfil || undefined,
    status: filters.status || undefined,
    limit: filters.limit ?? 10,
    offset: filters.offset ?? 0,
  });
}

export function getAdminUser(id: string) {
  return callAdminUsers<AdminUserDetailResult>("get_user", { id });
}
