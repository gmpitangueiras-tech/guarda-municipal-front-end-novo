import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2";

/**
 * Gestão de Usuários — fronteira server-side da Fase 2.
 *
 * A Fase 6 publica consulta, detalhe e edição controlada de dados funcionais.
 * Criação, status, convites e reset permanecem bloqueados.
 * O deploy usa verify_jwt=true e nunca expõe SERVICE_ROLE_KEY ao browser.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SITE_URL = Deno.env.get("SITE_URL") ?? "https://gmpitangueiras-tech.github.io/guarda-municipal-front-end-novo/";
const RESET_PATH = "#/redefinir-senha";
const MAX_BODY_BYTES = 16_384;
const MAX_LIMIT = 100;
const MAX_OFFSET = 10_000;
const MAX_IDEMPOTENCY_AGE_MS = 5 * 60 * 1000;

const ALLOWED_ORIGINS = new Set([
  "http://localhost:3000",
  "http://localhost:8000",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:8000",
  "http://127.0.0.1:5500",
  "https://gmpitangueiras-tech.github.io",
]);

const CORS_BASE = {
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, idempotency-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
};

const LIST_FIELDS = "id,nome_completo,apelido,matricula,perfil,status,primeiro_acesso,ultimo_login,atualizado_em";
const DETAIL_FIELDS = `${LIST_FIELDS},email,telefone,criado_em`;
const VALID_PROFILES = new Set(["guarda", "supervisor", "administrador"]);
const VALID_STATUSES = new Set(["ativo", "inativo", "bloqueado", "primeiro_acesso"]);
const EDITABLE_FIELDS = new Set(["nome_completo", "apelido", "matricula", "telefone"]);
const ENABLED_ACTIONS = new Set(["list_users", "get_user", "update_user"]);

class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Actor = {
  id: string;
  auth_user_id: string;
  nome_completo: string | null;
  matricula: string | null;
  perfil: string;
  status: string;
  deleted_at: string | null;
};

type AdminContext = {
  actor: Actor;
  admin: SupabaseClient;
  user: User;
};

function json(req: Request, body: unknown, status = 200) {
  const origin = req.headers.get("origin");
  const headers = new Headers({ ...CORS_BASE, "Content-Type": "application/json; charset=utf-8" });
  if (origin && ALLOWED_ORIGINS.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
}

function normalizeText(value: unknown, maxLength: number): string {
  return typeof value === "string"
    ? value.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength)
    : "";
}

function normalizeEmail(value: unknown): string {
  return normalizeText(value, 160).toLowerCase();
}

function normalizeSearch(value: unknown): string {
  return normalizeText(value, 80).replace(/[(),.%]/g, " ").replace(/\s+/g, " ").trim();
}

function isEmail(value: string): boolean {
  return /^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(value) && value.length >= 5 && value.length <= 160;
}

function digits(value: unknown): string {
  return typeof value === "string" ? value.replace(/\D/g, "") : "";
}

function isCpf(value: string): boolean {
  return value.length === 11 && !/^([0-9])\1{10}$/.test(value);
}

function parsePositiveInt(value: unknown, fallback: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) return fallback;
  return Math.min(parsed, max);
}

function safeAuditValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return normalizeText(value, 160);
  if (typeof value === "number" || typeof value === "boolean") return value;
  return null;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function idempotencyKey(req: Request): string {
  const value = normalizeText(req.headers.get("idempotency-key"), 128);
  if (value.length < 16 || !/^[A-Za-z0-9._:-]+$/.test(value)) {
    throw new ApiError(400, "missing_idempotency_key", "Esta operação exige uma chave de idempotência válida.");
  }
  return value;
}

function updateRequestHash(id: string, patch: Record<string, string | null>): Promise<string> {
  const canonical = JSON.stringify({ action: "update_user", id, patch: Object.fromEntries(Object.entries(patch).sort(([a], [b]) => a.localeCompare(b))) });
  return sha256(canonical);
}

async function claimOperation(context: AdminContext, action: string, targetId: string, key: string, requestHash: string): Promise<{ replay: Record<string, unknown> | null; id: string }> {
  const { data: created, error: insertError } = await context.admin
    .from("gm_admin_user_operations")
    .insert({ actor_id: context.actor.id, idempotency_key: key, action, request_hash: requestHash, target_id: targetId })
    .select("id,status,request_hash,response,error_code,created_at")
    .maybeSingle();
  if (!insertError && created) return { replay: null, id: created.id };
  if (insertError?.code !== "23505") throw new ApiError(503, "operation_reservation_failed", "Não foi possível reservar a operação com segurança.");

  const { data: existing, error: lookupError } = await context.admin
    .from("gm_admin_user_operations")
    .select("id,status,request_hash,response,error_code,created_at")
    .eq("actor_id", context.actor.id)
    .eq("idempotency_key", key)
    .maybeSingle();
  if (lookupError || !existing) throw new ApiError(503, "operation_lookup_failed", "Não foi possível verificar a operação anterior.");
  if (existing.request_hash !== requestHash) throw new ApiError(409, "idempotency_key_reused", "A chave de idempotência já foi usada para outro conteúdo.");
  if (existing.status === "succeeded" && existing.response && typeof existing.response === "object") return { replay: { ...(existing.response as Record<string, unknown>), replayed: true }, id: existing.id };
  if (existing.status === "failed") throw new ApiError(409, existing.error_code ?? "operation_failed", "A operação anterior não foi concluída. Gere uma nova tentativa.");
  throw new ApiError(409, Date.now() - new Date(existing.created_at).getTime() > MAX_IDEMPOTENCY_AGE_MS ? "operation_stuck" : "operation_in_progress", "Esta operação já está sendo processada.");
}

async function finishOperation(context: AdminContext, operationId: string, status: "succeeded" | "failed", response: Record<string, unknown>, errorCode: string | null = null) {
  const { error } = await context.admin.from("gm_admin_user_operations").update({ status, response, error_code: errorCode, finished_at: new Date().toISOString() }).eq("id", operationId).eq("actor_id", context.actor.id).eq("status", "processing");
  if (error) throw new ApiError(503, "operation_finalize_failed", "A operação foi executada, mas não foi possível confirmar seu resultado.");
}

function publicError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  console.error("admin-users internal failure", error instanceof Error ? error.name : "unknown");
  return new ApiError(503, "service_unavailable", "Não foi possível concluir a operação agora.");
}

async function parseBody(req: Request): Promise<Record<string, unknown>> {
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) throw new ApiError(413, "body_too_large", "Requisição inválida.");
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) throw new ApiError(413, "body_too_large", "Requisição inválida.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw || "{}");
  } catch {
    throw new ApiError(400, "invalid_json", "Requisição inválida.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ApiError(400, "invalid_body", "Requisição inválida.");
  }
  return parsed as Record<string, unknown>;
}

function authToken(req: Request): string {
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match?.[1]) throw new ApiError(401, "missing_jwt", "Sessão inválida ou expirada.");
  return match[1].trim();
}

function createAdminClient(): SupabaseClient {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) throw new ApiError(503, "service_unavailable", "Serviço indisponível.");
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function requireAdmin(req: Request): Promise<AdminContext> {
  const token = authToken(req);
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new ApiError(503, "service_unavailable", "Serviço indisponível.");

  const sessionClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userError } = await sessionClient.auth.getUser(token);
  if (userError || !userData.user) throw new ApiError(401, "invalid_jwt", "Sessão inválida ou expirada.");

  const admin = createAdminClient();
  const { data: actor, error: actorError } = await admin
    .from("usuarios")
    .select("id,auth_user_id,nome_completo,matricula,perfil,status,deleted_at")
    .eq("auth_user_id", userData.user.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (actorError) throw new ApiError(503, "actor_lookup_failed", "Não foi possível validar o perfil ativo.");
  if (!actor || actor.auth_user_id !== userData.user.id || actor.perfil !== "administrador" || actor.status !== "ativo") {
    throw new ApiError(403, "admin_required", "Acesso administrativo não autorizado.");
  }

  return { actor: actor as Actor, admin, user: userData.user };
}

async function audit(context: AdminContext, action: string, targetId: string | null, before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
  const sanitize = (record: Record<string, unknown> | null) => {
    if (!record) return null;
    const output: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      if (["cpf", "cpf_hash", "senha", "senha_hash", "password", "token", "auth_user_id"].includes(key)) continue;
      output[key] = safeAuditValue(value);
    }
    return output;
  };

  const { error } = await context.admin.from("logs_auditoria").insert({
    usuario_id: context.actor.id,
    usuario_matricula: context.actor.matricula,
    usuario_nome: context.actor.nome_completo,
    acao: action,
    entidade: "usuario",
    entidade_id: targetId,
    dados_anteriores: sanitize(before),
    dados_novos: sanitize(after),
  });
  if (error) {
    console.error("admin-users audit write failed", error.message);
    throw new ApiError(503, "audit_failed", "A operação não foi concluída porque a auditoria não pôde ser registrada.");
  }
}

function allowedListValue(value: string, allowed: Set<string>, field: string): string | null {
  if (!value) return null;
  if (!allowed.has(value)) throw new ApiError(400, "invalid_filter", `Filtro ${field} inválido.`);
  return value;
}

async function listUsers(context: AdminContext, body: Record<string, unknown>) {
  const search = normalizeSearch(body.search);
  const perfil = allowedListValue(normalizeText(body.perfil, 30).toLowerCase(), VALID_PROFILES, "perfil");
  const status = allowedListValue(normalizeText(body.status, 30).toLowerCase(), VALID_STATUSES, "status");
  const limit = Math.max(1, parsePositiveInt(body.limit, 25, MAX_LIMIT));
  const offset = parsePositiveInt(body.offset, 0, MAX_OFFSET);

  let query = context.admin.from("usuarios").select(LIST_FIELDS, { count: "exact" }).is("deleted_at", null);
  if (search) query = query.or(`nome_completo.ilike.%${search}%,apelido.ilike.%${search}%,matricula.ilike.%${search}%`);
  if (perfil) query = query.eq("perfil", perfil);
  if (status) query = query.eq("status", status);

  const { data, error, count } = await query.order("nome_completo", { ascending: true }).range(offset, offset + limit - 1);
  if (error) throw new ApiError(503, "user_list_failed", "Não foi possível carregar os usuários.");

  return {
    success: true,
    data: data ?? [],
    count: count ?? 0,
    limit,
    offset,
    has_more: offset + (data?.length ?? 0) < (count ?? 0),
  };
}

async function getUser(context: AdminContext, body: Record<string, unknown>) {
  const id = normalizeText(body.id, 80);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new ApiError(400, "invalid_id", "Identificador inválido.");
  }
  const { data, error } = await context.admin.from("usuarios").select(DETAIL_FIELDS).eq("id", id).is("deleted_at", null).maybeSingle();
  if (error) throw new ApiError(503, "user_detail_failed", "Não foi possível carregar o usuário.");
  if (!data) throw new ApiError(404, "user_not_found", "Usuário não encontrado.");
  return { success: true, data: { ...data, email: maskEmail(data.email), telefone: maskPhone(data.telefone) } };
}

function maskEmail(value: unknown): string | null {
  const email = normalizeEmail(value);
  if (!isEmail(email)) return null;
  const [local, domain] = email.split("@");
  return `${local.slice(0, 2)}***@${domain}`;
}

function maskPhone(value: unknown): string | null {
  const phone = digits(value);
  return phone.length >= 4 ? `***${phone.slice(-4)}` : null;
}

async function createUser(context: AdminContext, body: Record<string, unknown>) {
  const nome = normalizeText(body.nome_completo, 160);
  const matricula = normalizeText(body.matricula, 40) || null;
  const email = normalizeEmail(body.email);
  const telefone = normalizeText(body.telefone, 30) || null;
  const cpf = digits(body.cpf);

  if (nome.length < 3) throw new ApiError(400, "invalid_name", "Informe o nome completo.");
  if (!isEmail(email)) throw new ApiError(400, "invalid_email", "Informe um e-mail válido para o convite.");
  if (!isCpf(cpf)) throw new ApiError(400, "invalid_cpf", "Informe um CPF válido.");

  const existing = await context.admin.from("usuarios").select("id").or(`cpf.eq.${cpf},email.eq.${email}${matricula ? `,matricula.eq.${matricula}` : ""}`).limit(2);
  if (existing.error) throw new ApiError(503, "duplicate_check_failed", "Não foi possível validar a unicidade do cadastro.");
  if ((existing.data?.length ?? 0) > 0) throw new ApiError(409, "duplicate_user", "Já existe um cadastro com um dos identificadores informados.");

  const temporaryPassword = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
  const { data: createdAuth, error: authError } = await context.admin.auth.admin.createUser({
    email,
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: { managed_by: "admin-users" },
  });
  if (authError || !createdAuth.user) {
    if (/already|exist|duplicate/i.test(authError?.message ?? "")) throw new ApiError(409, "auth_email_in_use", "O e-mail informado já está vinculado a uma conta.");
    throw new ApiError(503, "auth_create_failed", "Não foi possível criar a conta de acesso.");
  }

  const authUserId = createdAuth.user.id;
  const { data: profile, error: profileError } = await context.admin
    .from("usuarios")
    .insert({
      nome_completo: nome,
      cpf,
      matricula,
      email,
      telefone,
      perfil: "guarda",
      status: "primeiro_acesso",
      primeiro_acesso: true,
      auth_user_id: authUserId,
      criado_por: context.actor.id,
      atualizado_por: context.actor.id,
    })
    .select("id,nome_completo,matricula,perfil,status,primeiro_acesso")
    .single();

  if (profileError || !profile) {
    await context.admin.auth.admin.deleteUser(authUserId);
    if (/duplicate|unique/i.test(profileError?.message ?? "")) throw new ApiError(409, "duplicate_user", "Já existe um cadastro com um dos identificadores informados.");
    throw new ApiError(503, "profile_create_failed", "Não foi possível concluir o cadastro funcional.");
  }

  const delivery = await sendResetEmail(context, email);
  if (!delivery.success) {
    await audit(context, "criar_usuario_convite_pendente", profile.id, null, { perfil: "guarda", status: "primeiro_acesso" });
    throw new ApiError(503, "invite_delivery_failed", "Cadastro criado, mas o convite não pôde ser enviado. Solicite um novo envio pelo fluxo administrativo.");
  }

  await audit(context, "criar_usuario", profile.id, null, { perfil: "guarda", status: "primeiro_acesso", convite: "enviado" });
  return { success: true, data: profile, delivery: delivery.delivery };
}

async function updateUser(context: AdminContext, body: Record<string, unknown>) {
  const id = normalizeText(body.id, 80);
  if (!id || id === context.actor.id) throw new ApiError(400, "invalid_target", "O alvo da alteração é inválido.");

  const patch: Record<string, string | null> = {};
  for (const [key, value] of Object.entries(body)) {
    if (key === "id" || key === "action" || key === "expected_atualizado_em") continue;
    if (!EDITABLE_FIELDS.has(key)) throw new ApiError(400, "field_not_allowed", `O campo ${key} não pode ser alterado nesta operação.`);
    const normalized = normalizeText(value, key === "nome_completo" ? 160 : key === "matricula" ? 40 : key === "telefone" ? 30 : 80);
    if (key === "nome_completo" && normalized.length < 3) throw new ApiError(400, "invalid_name", "Informe o nome completo.");
    patch[key] = normalized || null;
  }
  if (Object.keys(patch).length === 0) throw new ApiError(400, "empty_update", "Nenhum campo permitido foi informado.");

  const { data: before, error: beforeError } = await context.admin.from("usuarios").select(DETAIL_FIELDS).eq("id", id).is("deleted_at", null).maybeSingle();
  if (beforeError) throw new ApiError(503, "user_lookup_failed", "Não foi possível consultar o usuário.");
  if (!before) throw new ApiError(404, "user_not_found", "Usuário não encontrado.");

  const { data: after, error } = await context.admin
    .from("usuarios")
    .update({ ...patch, atualizado_por: context.actor.id })
    .eq("id", id)
    .is("deleted_at", null)
    .eq("atualizado_em", normalizeText(body.expected_atualizado_em, 80))
    .select(LIST_FIELDS)
    .single();
  if (error || !after) {
    if (!error && !after) throw new ApiError(409, "stale_user", "Este usuário foi atualizado por outra pessoa. Recarregue os dados antes de salvar novamente.");
    if (/duplicate|unique/i.test(error?.message ?? "")) throw new ApiError(409, "duplicate_user", "Um dos identificadores já está em uso.");
    throw new ApiError(503, "user_update_failed", "Não foi possível atualizar o usuário.");
  }

  await audit(context, "alterar_usuario", id, before as Record<string, unknown>, patch);
  return { success: true, data: after };
}

async function updateUserIdempotent(context: AdminContext, req: Request, body: Record<string, unknown>) {
  const id = normalizeText(body.id, 80);
  const expectedAt = normalizeText(body.expected_atualizado_em, 80);
  const key = idempotencyKey(req);
  const patch: Record<string, string | null> = {};
  for (const key of Object.keys(body)) {
    if (key !== "id" && key !== "action" && key !== "expected_atualizado_em" && !EDITABLE_FIELDS.has(key)) throw new ApiError(400, "field_not_allowed", `O campo ${key} não pode ser alterado nesta operação.`);
  }
  for (const field of EDITABLE_FIELDS) {
    if (field in body) patch[field] = normalizeText(body[field], field === "nome_completo" ? 160 : field === "matricula" ? 40 : 30) || null;
  }
  if (!id || Object.keys(patch).length === 0) throw new ApiError(400, "empty_update", "Nenhum campo permitido foi informado.");
  if (!expectedAt) throw new ApiError(409, "stale_user", "O detalhe do usuário está desatualizado. Recarregue os dados antes de salvar novamente.");
  const requestHash = await updateRequestHash(id, { ...patch, expected_atualizado_em: expectedAt });
  const claim = await claimOperation(context, "update_user", id, key, requestHash);
  if (claim.replay) return claim.replay;

  try {
    const result = await updateUser(context, { action: "update_user", id, expected_atualizado_em: expectedAt, ...patch });
    await finishOperation(context, claim.id, "succeeded", result);
    return result;
  } catch (error) {
    const apiError = publicError(error);
    const failure = { success: false, code: apiError.code, error: apiError.message };
    await finishOperation(context, claim.id, "failed", failure, apiError.code);
    throw error;
  }
}

async function setUserStatus(context: AdminContext, body: Record<string, unknown>) {
  const id = normalizeText(body.id, 80);
  const status = normalizeText(body.status, 30).toLowerCase();
  if (!id || id === context.actor.id) throw new ApiError(400, "invalid_target", "Não é permitido alterar o próprio status.");
  if (!["ativo", "inativo"].includes(status)) throw new ApiError(400, "invalid_status", "Status inválido para esta operação.");

  const { data: before, error: beforeError } = await context.admin.from("usuarios").select("id,nome_completo,matricula,perfil,status,primeiro_acesso").eq("id", id).is("deleted_at", null).maybeSingle();
  if (beforeError) throw new ApiError(503, "user_lookup_failed", "Não foi possível consultar o usuário.");
  if (!before) throw new ApiError(404, "user_not_found", "Usuário não encontrado.");

  const { data: after, error } = await context.admin
    .from("usuarios")
    .update({ status, atualizado_por: context.actor.id })
    .eq("id", id)
    .is("deleted_at", null)
    .select(LIST_FIELDS)
    .single();
  if (error || !after) {
    if (/último administrador|last administrator/i.test(error?.message ?? "")) throw new ApiError(409, "last_admin_guard", "Não é permitido desativar o último Administrador ativo.");
    throw new ApiError(503, "status_update_failed", "Não foi possível alterar o status do usuário.");
  }

  await audit(context, status === "ativo" ? "ativar_usuario" : "desativar_usuario", id, before as Record<string, unknown>, { status });
  return { success: true, data: after };
}

async function sendResetEmail(context: AdminContext, email: string): Promise<{ success: boolean; delivery?: string }> {
  const mailClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await mailClient.auth.resetPasswordForEmail(email, {
    redirectTo: `${SITE_URL}${RESET_PATH}`,
  });
  if (error) {
    console.error("admin-users invite delivery failed", error.status ?? error.name);
    return { success: false };
  }
  return { success: true, delivery: "supabase" };
}

async function resendInvite(context: AdminContext, body: Record<string, unknown>) {
  const id = normalizeText(body.id, 80);
  if (!id || id === context.actor.id) throw new ApiError(400, "invalid_target", "Alvo inválido para convite.");
  const { data: user, error } = await context.admin.from("usuarios").select("id,email,status,perfil").eq("id", id).is("deleted_at", null).maybeSingle();
  if (error) throw new ApiError(503, "user_lookup_failed", "Não foi possível consultar o usuário.");
  if (!user || !isEmail(normalizeEmail(user.email))) throw new ApiError(404, "invite_target_invalid", "Usuário sem e-mail elegível para convite.");
  if (user.status !== "primeiro_acesso") throw new ApiError(409, "invite_not_allowed", "O convite inicial só pode ser reenviado para primeiro acesso.");
  const delivery = await sendResetEmail(context, normalizeEmail(user.email));
  if (!delivery.success) throw new ApiError(503, "invite_delivery_failed", "Não foi possível enviar o convite agora.");
  await audit(context, "reenviar_convite", id, null, { delivery: delivery.delivery });
  return { success: true, delivery: delivery.delivery };
}

async function resetUser(context: AdminContext, body: Record<string, unknown>) {
  const id = normalizeText(body.id, 80);
  if (!id || id === context.actor.id) throw new ApiError(400, "invalid_target", "Não é permitido resetar o próprio acesso por esta operação.");
  const { data: user, error } = await context.admin.from("usuarios").select("id,email,status").eq("id", id).is("deleted_at", null).maybeSingle();
  if (error) throw new ApiError(503, "user_lookup_failed", "Não foi possível consultar o usuário.");
  if (!user || !isEmail(normalizeEmail(user.email)) || user.status === "inativo") throw new ApiError(409, "reset_not_allowed", "O usuário não está elegível para redefinição.");
  const delivery = await sendResetEmail(context, normalizeEmail(user.email));
  if (!delivery.success) throw new ApiError(503, "reset_delivery_failed", "Não foi possível enviar a redefinição agora.");
  await audit(context, "solicitar_reset_usuario", id, null, { delivery: delivery.delivery });
  return { success: true, delivery: delivery.delivery };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response("", { status: 403, headers: CORS_BASE });
    const headers = new Headers(CORS_BASE);
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    return new Response("ok", { status: 200, headers });
  }
  if (req.method !== "POST") return json(req, { success: false, code: "method_not_allowed", error: "Método não permitido." }, 405);
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json(req, { success: false, code: "origin_not_allowed", error: "Origem não autorizada." }, 403);

  try {
    const body = await parseBody(req);
    const context = await requireAdmin(req);
    const action = normalizeText(body.action, 40).toLowerCase();

    if (!ENABLED_ACTIONS.has(action)) {
      throw new ApiError(503, "operation_not_ready", "Esta operação administrativa ainda não está habilitada para produção.");
    }

    switch (action) {
      case "list_users": return json(req, await listUsers(context, body));
      case "get_user": return json(req, await getUser(context, body));
      case "update_user": return json(req, await updateUserIdempotent(context, req, body));
      case "create_user": return json(req, await createUser(context, body), 201);
      case "set_user_status": return json(req, await setUserStatus(context, body));
      case "send_access_invite": return json(req, await resendInvite(context, body));
      case "request_password_reset": return json(req, await resetUser(context, body));
      default: throw new ApiError(400, "unknown_action", "Operação administrativa inválida.");
    }
  } catch (error) {
    const apiError = publicError(error);
    return json(req, { success: false, code: apiError.code, error: apiError.message }, apiError.status);
  }
});
