import { supabase, supabaseAnonKey, supabaseUrl } from "./supabase";

export const ADMIN_USERS_FUNCTION = "admin-users" as const;
export const ADMIN_GOVERNANCE_FUNCTION = "admin-governance" as const;

export const ADMIN_PAGE_LIMIT_DEFAULT = 25;
export const ADMIN_PAGE_LIMIT_MAX = 100;
export const ADMIN_OFFSET_MAX = 10_000;
export const ADMIN_REQUEST_TIMEOUT_MS = 15_000;
export const ADMIN_MAX_EXPORT_ROWS = 5_000;
export const ADMIN_MAX_DATE_RANGE_DAYS = 31;

export type AdminEndpoint = typeof ADMIN_USERS_FUNCTION | typeof ADMIN_GOVERNANCE_FUNCTION;
export type AdminAction =
  | "summary"
  | "health"
  | "security_metrics"
  | "list_access_logs"
  | "list_audit_logs"
  | "list_incidents"
  | "list_pending_governance"
  | "get_pending_governance"
  | "sync_metrics"
  | "lifecycle_overview"
  | "list_permission_reviews"
  | "create_user"
  | "update_user"
  | "set_user_status"
  | "send_access_invite"
  | "request_password_reset"
  | "approve_governance"
  | "reject_governance"
  | "preview_lifecycle_purge"
  | "request_lifecycle_export"
  | "register_permission_review";

export type AdminUserSummary = {
  total: number | null;
  ativos: number | null;
  perfis: Readonly<Record<string, number>>;
};

export type AdminSummary = {
  versao: string | null;
  usuarios: AdminUserSummary;
  acessos_registrados: number | null;
  erros_abertos: number | null;
  pendencias: number | null;
  ultimo_login: string | null;
  atualizado_em: string | null;
};

export type AdminHealthService = {
  id: string;
  nome: string;
  estado: "operacional" | "degradado" | "indisponivel" | "desconhecido";
  latencia_ms: number | null;
  atualizado_em: string | null;
  detalhe: string | null;
};

export type AdminHealth = {
  estado: AdminHealthService["estado"];
  versao: string | null;
  atualizado_em: string | null;
  servicos: ReadonlyArray<AdminHealthService>;
};

export type AdminSecurityTotals = {
  accesses: number | null;
  successful_logins: number | null;
  failed_logins: number | null;
  blocked_logins: number | null;
  exports: number | null;
};

export type AdminSecuritySeriesPoint = {
  data: string;
  accesses: number | null;
  successful_logins: number | null;
  failed_logins: number | null;
  blocked_logins: number | null;
  exports: number | null;
};

export type AdminSecurityMetrics = {
  desde: string | null;
  ate: string | null;
  totais: AdminSecurityTotals;
  serie: ReadonlyArray<AdminSecuritySeriesPoint>;
  alertas: ReadonlyArray<AdminSecurityAlert>;
};

export type AdminSecurityAlert = {
  id: string;
  tipo: string;
  severidade: "info" | "baixa" | "media" | "alta" | "critica" | "desconhecida";
  ocorrencias: number | null;
  criado_em: string | null;
  resolvido: boolean | null;
};

export type AdminActorReference = {
  id: string | null;
  nome: string | null;
  matricula: string | null;
  perfil: string | null;
};

export type AdminAuditLog = {
  id: string;
  criado_em: string | null;
  acao: string;
  entidade: string | null;
  entidade_id: string | null;
  resultado: string | null;
  ator: AdminActorReference;
  dados_anteriores: Readonly<Record<string, string | number | boolean | null>> | null;
  dados_novos: Readonly<Record<string, string | number | boolean | null>> | null;
};

export type AdminAccessLog = {
  id: string;
  criado_em: string | null;
  acao: string;
  resultado: "sucesso" | "falha" | "bloqueado" | "desconhecido";
  ator: AdminActorReference;
  origem: string | null;
  entidade: string | null;
  entidade_id: string | null;
};

export type AdminIncident = {
  id: string;
  criado_em: string | null;
  atualizado_em: string | null;
  categoria: string;
  severidade: "info" | "baixa" | "media" | "alta" | "critica" | "desconhecida";
  status: "aberto" | "em_analise" | "resolvido" | "desconhecido";
  modulo: string | null;
  mensagem_sanitizada: string | null;
  ocorrencias: number | null;
  correlacao: string | null;
};

export type GovernancePendingType = "ocorrencia" | "abordagem" | "usuario" | "outro";
export type GovernancePendingStatus = "pending" | "approved" | "rejected" | "all";

export type GovernancePendingItem = {
  id: string;
  tipo: GovernancePendingType;
  status: Exclude<GovernancePendingStatus, "all">;
  criado_em: string | null;
  atualizado_em: string | null;
  solicitante: AdminActorReference;
  idade_dias: number | null;
  resumo: string | null;
  pode_decidir: boolean | null;
};

export type GovernancePendingDetail = GovernancePendingItem & {
  justificativa: string | null;
  dados_sanitizados: Readonly<Record<string, string | number | boolean | null>> | null;
  historico: ReadonlyArray<AdminAuditLog>;
};

export type SyncMetrics = {
  estado: "operacional" | "degradado" | "indisponivel" | "desconhecido";
  pendentes: number | null;
  conflitos: number | null;
  taxa: number | null;
  idade_p95_dias: number | null;
  ultima_sincronizacao: string | null;
};

export type LifecyclePolicy = {
  categoria: string;
  prazo_dias: number | null;
  status: string;
  base_legal_revisada: boolean | null;
  ultima_revisao_em: string | null;
};

export type LifecycleExportRequest = {
  id: string;
  status: "solicitada" | "em_analise" | "aprovada" | "concluida" | "rejeitada" | "desconhecida";
  criado_em: string | null;
  atualizado_em: string | null;
  finalidade: string | null;
  escopo: string | null;
};

export type PermissionReview = {
  id: string;
  usuario_id: string;
  usuario_nome: string | null;
  resultado: "mantido" | "alterado" | "suspenso" | "pendente";
  justificativa: string | null;
  revisado_em: string | null;
  revisado_por: AdminActorReference;
};

export type LifecycleOverview = {
  indicadores: {
    politicas_pendentes: number | null;
    base_legal_pendente: number | null;
    exportacoes_ativas: number | null;
    acessos_anexos_ultimos_50: number | null;
  };
  politicas: ReadonlyArray<LifecyclePolicy>;
  exportacoes: ReadonlyArray<LifecycleExportRequest>;
  revisoes: ReadonlyArray<PermissionReview>;
  expurgo: {
    habilitado: boolean;
    mensagem: string | null;
  };
};

export type AdminPage<T> = {
  success: true;
  data: T[];
  count: number | null;
  limit: number;
  offset: number;
  next_cursor?: string | null;
  has_more: boolean;
};

export type AdminSingle<T> = {
  success: true;
  data: T;
};

export type AdminMutationResult<T = Record<string, unknown>> = {
  success: true;
  data?: T;
  replayed?: boolean;
  request_id?: string;
};

export type AdminDateFilters = {
  desde?: string;
  ate?: string;
};

export type AdminPageInput = {
  limit?: number;
  offset?: number;
  cursor?: string | null;
};

export type AdminAccessLogFilters = AdminDateFilters & AdminPageInput & {
  usuario_id?: string;
  acao?: string;
  entidade?: string;
  resultado?: string;
};

export type AdminAuditLogFilters = AdminDateFilters & AdminPageInput & {
  usuario_id?: string;
  acao?: string;
  entidade?: string;
};

export type AdminIncidentFilters = AdminDateFilters & AdminPageInput & {
  status?: string;
  severidade?: string;
  modulo?: string;
};

export type GovernancePendingFilters = AdminPageInput & {
  tipo?: GovernancePendingType | "";
  status?: GovernancePendingStatus;
  idade_min?: number;
  solicitante?: string;
};

export type AdminErrorKind =
  | "auth"
  | "forbidden"
  | "conflict"
  | "validation"
  | "not_found"
  | "unavailable"
  | "network"
  | "unknown";

export class AdminGovernanceError extends Error {
  code: string;
  status: number;
  kind: AdminErrorKind;
  retryable: boolean;
  action: string;
  endpoint: AdminEndpoint;

  constructor(
    message: string,
    code = "admin_governance_failed",
    status = 0,
    kind: AdminErrorKind = "unknown",
    retryable = false,
    action = "unknown",
    endpoint: AdminEndpoint = ADMIN_GOVERNANCE_FUNCTION,
  ) {
    super(message);
    this.name = "AdminGovernanceError";
    this.code = code;
    this.status = status;
    this.kind = kind;
    this.retryable = retryable;
    this.action = action;
    this.endpoint = endpoint;
  }
}

type ApiFailure = {
  success?: false;
  code?: string;
  error?: string;
};

type AdminApiSuccess = { success: true; [key: string]: unknown };

function integerWithin(value: number | undefined, fallback: number, max: number): number {
  if (!Number.isInteger(value) || (value ?? 0) < 0) return fallback;
  return Math.min(value as number, max);
}

export function normalizeAdminPage(input: AdminPageInput = {}): Required<Pick<AdminPageInput, "limit" | "offset">> & { cursor?: string } {
  const result: Required<Pick<AdminPageInput, "limit" | "offset">> & { cursor?: string } = {
    limit: integerWithin(input.limit, ADMIN_PAGE_LIMIT_DEFAULT, ADMIN_PAGE_LIMIT_MAX),
    offset: integerWithin(input.offset, 0, ADMIN_OFFSET_MAX),
  };
  const cursor = normalizeText(input.cursor, 256);
  if (cursor) result.cursor = cursor;
  return result;
}

export function normalizeAdminDateFilters(filters: AdminDateFilters = {}): AdminDateFilters {
  return {
    desde: normalizeDate(filters.desde),
    ate: normalizeDate(filters.ate),
  };
}

function normalizeDate(value: string | undefined): string | undefined {
  const normalized = normalizeText(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : undefined;
}

function normalizeText(value: unknown, maxLength: number): string {
  return typeof value === "string"
    ? value.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength)
    : "";
}

function compactPayload(payload: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined && value !== null && value !== ""));
}

function safeAction(action: string): string {
  return normalizeText(action, 80) || "unknown";
}

function classifyError(status: number, code: string, action: string, endpoint: AdminEndpoint): { kind: AdminErrorKind; retryable: boolean; message: string } {
  if (status === 401 || code === "missing_jwt" || code === "invalid_jwt") {
    return { kind: "auth", retryable: false, message: "Sua sessão expirou. Entre novamente para continuar." };
  }
  if (status === 403 || code === "admin_required" || code === "forbidden") {
    return { kind: "forbidden", retryable: false, message: "Seu perfil não tem permissão para acessar a Governança Administrativa." };
  }
  if (status === 404) {
    return { kind: "unavailable", retryable: true, message: "Esta operação ainda não está disponível no ambiente remoto." };
  }
  if (status === 409 || code === "version_conflict" || code === "stale_user" || code === "operation_in_progress") {
    return { kind: "conflict", retryable: false, message: "O registro mudou ou outra operação está em andamento. Atualize os dados e tente novamente." };
  }
  if (status === 400 || status === 422) {
    return { kind: "validation", retryable: false, message: "Os dados informados não atendem às regras desta operação." };
  }
  if (status === 408 || status === 429 || status >= 500) {
    return { kind: "unavailable", retryable: true, message: `O serviço administrativo está temporariamente indisponível para ${safeAction(action)}.` };
  }
  if (status === 0) {
    return { kind: "network", retryable: true, message: "Não foi possível conectar ao serviço administrativo." };
  }
  return { kind: "unknown", retryable: true, message: `Não foi possível concluir ${safeAction(action)}.` };
}

function makeRequestSignal(signal?: AbortSignal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ADMIN_REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

async function parseResponse(response: Response): Promise<AdminApiSuccess | ApiFailure | null> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object") return body as AdminApiSuccess | ApiFailure;
    return null;
  } catch {
    return null;
  }
}

function endpointUrl(endpoint: AdminEndpoint): string {
  return `${supabaseUrl}/functions/v1/${endpoint}`;
}

function idempotencyKey(): string {
  return crypto.randomUUID();
}

async function callAdminEndpoint<T extends AdminApiSuccess>(
  endpoint: AdminEndpoint,
  action: AdminAction,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
  options: { idempotent?: boolean } = {},
): Promise<T> {
  if (!supabase || !supabaseUrl || !supabaseAnonKey) {
    throw new AdminGovernanceError("O serviço administrativo não está configurado.", "service_unavailable", 0, "unavailable", false, action, endpoint);
  }

  const session = await supabase.auth.getSession();
  let token = session.data.session?.access_token;
  if (session.error || !token) {
    throw new AdminGovernanceError("Sua sessão expirou. Entre novamente para continuar.", "missing_jwt", 401, "auth", false, action, endpoint);
  }

  let refreshedAfterAuthFailure = false;
  while (true) {
    if (signal?.aborted) throw new DOMException("Consulta cancelada", "AbortError");
    const request = makeRequestSignal(signal);
    let response: Response;
    try {
      response = await fetch(endpointUrl(endpoint), {
        method: "POST",
        headers: {
          apikey: supabaseAnonKey,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...(options.idempotent ? { "Idempotency-Key": idempotencyKey() } : {}),
        },
        body: JSON.stringify({ action, ...compactPayload(payload) }),
        signal: request.signal,
      });
    } catch (error) {
      request.cleanup();
      if (error instanceof DOMException && error.name === "AbortError") {
        if (signal?.aborted) throw error;
        throw new AdminGovernanceError("A consulta demorou mais que o esperado. Tente novamente.", "request_timeout", 408, "network", true, action, endpoint);
      }
      throw new AdminGovernanceError("Não foi possível conectar ao serviço administrativo.", "network_error", 0, "network", true, action, endpoint);
    }
    request.cleanup();

    const body = await parseResponse(response);
    if (response.ok && body && body.success === true) return body as T;

    const failure = body as ApiFailure | null;
    const code = normalizeText(failure?.code, 80) || "admin_governance_failed";
    if (response.status === 401 && !refreshedAfterAuthFailure) {
      refreshedAfterAuthFailure = true;
      const refreshed = await supabase.auth.refreshSession();
      token = refreshed.data.session?.access_token;
      if (!refreshed.error && token) continue;
    }

    const classified = classifyError(response.status, code, action, endpoint);
    throw new AdminGovernanceError(classified.message, code, response.status, classified.kind, classified.retryable, action, endpoint);
  }
}

function pagePayload(input: AdminPageInput = {}): Record<string, unknown> {
  return normalizeAdminPage(input);
}

export function getAdminSummary(signal?: AbortSignal) {
  return callAdminEndpoint<AdminSingle<AdminSummary>>(ADMIN_GOVERNANCE_FUNCTION, "summary", {}, signal);
}

export function getAdminHealth(signal?: AbortSignal) {
  return callAdminEndpoint<AdminSingle<AdminHealth>>(ADMIN_GOVERNANCE_FUNCTION, "health", {}, signal);
}

export function getAdminSecurityMetrics(filters: AdminDateFilters = {}, signal?: AbortSignal) {
  return callAdminEndpoint<AdminSingle<AdminSecurityMetrics>>(ADMIN_GOVERNANCE_FUNCTION, "security_metrics", normalizeAdminDateFilters(filters), signal);
}

export function listAdminAccessLogs(filters: AdminAccessLogFilters = {}, signal?: AbortSignal) {
  const { limit, offset, cursor, ...rest } = filters;
  return callAdminEndpoint<AdminPage<AdminAccessLog>>(ADMIN_GOVERNANCE_FUNCTION, "list_access_logs", { ...rest, ...pagePayload({ limit, offset, cursor }) }, signal);
}

export function listAdminAuditLogs(filters: AdminAuditLogFilters = {}, signal?: AbortSignal) {
  const { limit, offset, cursor, ...rest } = filters;
  return callAdminEndpoint<AdminPage<AdminAuditLog>>(ADMIN_GOVERNANCE_FUNCTION, "list_audit_logs", { ...rest, ...pagePayload({ limit, offset, cursor }) }, signal);
}

export function listAdminIncidents(filters: AdminIncidentFilters = {}, signal?: AbortSignal) {
  const { limit, offset, cursor, ...rest } = filters;
  return callAdminEndpoint<AdminPage<AdminIncident>>(ADMIN_GOVERNANCE_FUNCTION, "list_incidents", { ...rest, ...pagePayload({ limit, offset, cursor }) }, signal);
}

export function listGovernancePending(filters: GovernancePendingFilters = {}, signal?: AbortSignal) {
  const { limit, offset, cursor, ...rest } = filters;
  return callAdminEndpoint<AdminPage<GovernancePendingItem>>(ADMIN_GOVERNANCE_FUNCTION, "list_pending_governance", { ...rest, ...pagePayload({ limit, offset, cursor }) }, signal);
}

export function getGovernancePendingDetail(id: string, tipo: GovernancePendingType, signal?: AbortSignal) {
  return callAdminEndpoint<AdminSingle<GovernancePendingDetail>>(ADMIN_GOVERNANCE_FUNCTION, "get_pending_governance", { id: normalizeText(id, 80), tipo }, signal);
}

export function getAdminSyncMetrics(filters: Record<string, string> = {}, signal?: AbortSignal) {
  return callAdminEndpoint<AdminSingle<SyncMetrics>>(ADMIN_GOVERNANCE_FUNCTION, "sync_metrics", { filters: compactPayload(filters) }, signal);
}

export function getLifecycleOverview(signal?: AbortSignal) {
  return callAdminEndpoint<AdminSingle<LifecycleOverview>>(ADMIN_GOVERNANCE_FUNCTION, "lifecycle_overview", {}, signal);
}

export function listPermissionReviews(input: AdminPageInput = {}, signal?: AbortSignal) {
  return callAdminEndpoint<AdminPage<PermissionReview>>(ADMIN_GOVERNANCE_FUNCTION, "list_permission_reviews", pagePayload(input), signal);
}

export type CreateAdminUserInput = {
  nome_completo: string;
  cpf: string;
  email: string;
  matricula?: string;
  telefone?: string;
  perfil?: "guarda" | "supervisor" | "administrador";
};

export function createAdminUser(input: CreateAdminUserInput, signal?: AbortSignal) {
  return callAdminEndpoint<AdminMutationResult>(ADMIN_USERS_FUNCTION, "create_user", input, signal, { idempotent: true });
}

export function setAdminUserStatus(id: string, status: "ativo" | "inativo", expectedAtualizadoEm?: string | null, signal?: AbortSignal) {
  return callAdminEndpoint<AdminMutationResult>(ADMIN_USERS_FUNCTION, "set_user_status", { id, status, expected_atualizado_em: expectedAtualizadoEm }, signal, { idempotent: true });
}

export function requestAdminAccessInvite(id: string, signal?: AbortSignal) {
  return callAdminEndpoint<AdminMutationResult>(ADMIN_USERS_FUNCTION, "send_access_invite", { id }, signal, { idempotent: true });
}

export function requestAdminPasswordReset(id: string, signal?: AbortSignal) {
  return callAdminEndpoint<AdminMutationResult>(ADMIN_USERS_FUNCTION, "request_password_reset", { id }, signal, { idempotent: true });
}

export function approveGovernance(id: string, tipo: GovernancePendingType, justificativa = "", signal?: AbortSignal) {
  return callAdminEndpoint<AdminMutationResult>(ADMIN_GOVERNANCE_FUNCTION, "approve_governance", { id, tipo, justificativa: normalizeText(justificativa, 2_000) }, signal, { idempotent: true });
}

export function rejectGovernance(id: string, tipo: GovernancePendingType, motivo: string, signal?: AbortSignal) {
  return callAdminEndpoint<AdminMutationResult>(ADMIN_GOVERNANCE_FUNCTION, "reject_governance", { id, tipo, motivo: normalizeText(motivo, 2_000) }, signal, { idempotent: true });
}

export function previewLifecyclePurge(signal?: AbortSignal) {
  return callAdminEndpoint<AdminSingle<{ politicas_elegiveis: LifecyclePolicy[] }>>(ADMIN_GOVERNANCE_FUNCTION, "preview_lifecycle_purge", {}, signal);
}

export type LifecycleExportInput = {
  finalidade: string;
  justificativa: string;
  classificacao?: "confidencial";
  tipo?: string;
};

export function requestLifecycleExport(input: LifecycleExportInput, signal?: AbortSignal) {
  return callAdminEndpoint<AdminMutationResult<LifecycleExportRequest>>(ADMIN_GOVERNANCE_FUNCTION, "request_lifecycle_export", {
    escopo: {
      tipo: normalizeText(input.tipo, 80) || "governanca",
      classificacao: input.classificacao ?? "confidencial",
      finalidade: normalizeText(input.finalidade, 500),
      justificativa: normalizeText(input.justificativa, 2_000),
    },
  }, signal, { idempotent: true });
}

export type PermissionReviewInput = {
  usuario_id: string;
  resultado: PermissionReview["resultado"];
  justificativa: string;
};

export function registerPermissionReview(input: PermissionReviewInput, signal?: AbortSignal) {
  return callAdminEndpoint<AdminMutationResult<PermissionReview>>(ADMIN_GOVERNANCE_FUNCTION, "register_permission_review", {
    usuario_id: normalizeText(input.usuario_id, 80),
    resultado: input.resultado,
    justificativa: normalizeText(input.justificativa, 2_000),
  }, signal, { idempotent: true });
}
