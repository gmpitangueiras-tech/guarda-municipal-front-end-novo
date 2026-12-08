import type { OutboxClaim } from "./offlineVault.ts";
import { emitOfflineTelemetry, isOfflineVaultPilotEnabled } from "./offlineRollout.ts";

const MAX_ITEMS_PER_RUN = 5;
const RETRY_BASE_MS = 30_000;
const RETRY_MAX_MS = 6 * 60 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SupabaseLike = {
  auth: { getUser: () => Promise<{ data: { user: unknown | null }; error: unknown | null }> };
  rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; status?: number } | null }>;
};
type OfflineSyncVault = {
  isUnlocked: (ownerProfileId: string) => boolean;
  reactivateNeedsAuth: (ownerProfileId: string) => Promise<void>;
  claimNextOutbox: (ownerProfileId: string) => Promise<OutboxClaim | null>;
  getClaimPayload: (claim: OutboxClaim) => Promise<unknown>;
  settleClaim: (claim: OutboxClaim, input: { state: "queued" | "ambiguous" | "needs_auth" | "needs_input" | "conflict" | "permanent_error"; errorCode: string; nextAttemptAt?: string }) => Promise<void>;
  persistReceipt: (claim: OutboxClaim, receipt: unknown) => Promise<unknown>;
};
type SyncResult = { state: "idle" | "synced" | "needs_auth" | "retry_scheduled" | "stopped"; processed: number };

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function classifyRpcError(error: { code?: string; status?: number } | null): { state: "ambiguous" | "queued" | "needs_auth" | "needs_input" | "conflict" | "permanent_error"; code: string; transient: boolean } {
  const code = String(error?.code ?? "");
  const status = Number(error?.status ?? 0);
  if (status === 401 || code === "401" || code === "PGRST301" || code === "invalid_jwt") return { state: "needs_auth", code: "auth_required", transient: false };
  if (status === 429 || code === "429") return { state: "queued", code: "rate_limited", transient: true };
  if (status >= 500 || ["500", "502", "503", "504"].includes(code)) return { state: "queued", code: "server_unavailable", transient: true };
  if (code === "42501") return { state: "conflict", code: "permission_denied", transient: false };
  if (code === "22023") return { state: "conflict", code: "idempotency_conflict", transient: false };
  if (code === "PGRST202" || code === "42883") return { state: "permanent_error", code: "unsupported_contract", transient: false };
  if (code === "23505") return { state: "conflict", code: "idempotency_conflict", transient: false };
  if (code === "22P02" || code === "22001" || code === "23514") return { state: "needs_input", code: "invalid_payload", transient: false };
  if (!code && !status) return { state: "ambiguous", code: "network", transient: true };
  return { state: "permanent_error", code: "unknown_server_error", transient: false };
}

function retryAt(attemptCount: number, now: number, random: () => number): string {
  const exponent = Math.min(Math.max(attemptCount - 1, 0), 10);
  const backoff = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** exponent);
  const jitter = 0.75 + Math.max(0, Math.min(1, random())) * 0.5;
  return new Date(now + Math.min(RETRY_MAX_MS, Math.round(backoff * jitter))).toISOString();
}

async function verifyOwner(client: SupabaseLike, ownerProfileId: string): Promise<boolean> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return false;
  const { getAuthenticatedProfile } = await import("./auth.ts");
  const profile = await getAuthenticatedProfile();
  return Boolean(profile && profile.status === "ativo" && profile.id === ownerProfileId);
}

export function createOfflineSync(options: {
  vault?: OfflineSyncVault;
  client?: SupabaseLike | null;
  enabled?: boolean;
  random?: () => number;
  now?: () => number;
  verifyOwner?: (ownerProfileId: string) => Promise<boolean>;
  pilotGate?: (ownerProfileId: string) => boolean;
} = {}) {
  let vault = options.vault;
  let client = options.client;
  const buildGate = typeof import.meta.env !== "undefined" && import.meta.env.VITE_OFFLINE_VAULT_ENABLED === "true";
  const enabled = options.enabled ?? buildGate;
  const random = options.random ?? Math.random;
  const now = options.now ?? Date.now;
  const verifyCurrentOwner = options.verifyOwner ?? (async (owner: string) => {
    const resolved = await getClient();
    return resolved ? verifyOwner(resolved, owner) : false;
  });
  const pilotGate = options.pilotGate ?? ((owner: string) => buildGate ? isOfflineVaultPilotEnabled(owner) : true);
  const running = new Map<string, Promise<SyncResult>>();

  async function getClient(): Promise<SupabaseLike | null> {
    if (client !== undefined) return client;
    const module = await import("./supabase.ts");
    client = module.supabase as SupabaseLike | null;
    return client;
  }

  async function getVault(): Promise<OfflineSyncVault> {
    if (vault) return vault;
    const module = await import("./offlineVault.ts");
    vault = module.offlineVault;
    return vault;
  }

  async function syncOwner(ownerProfileId: string): Promise<SyncResult> {
    if (!enabled) return { state: "stopped", processed: 0 };
    if (!pilotGate(ownerProfileId)) return { state: "stopped", processed: 0 };
    const existing = running.get(ownerProfileId);
    if (existing) return existing;
    const work = (async (): Promise<SyncResult> => {
      const resolvedClient = await getClient();
      const resolvedVault = await getVault();
      if (!resolvedClient || !resolvedVault.isUnlocked(ownerProfileId)) return { state: "stopped", processed: 0 };
      if (!await verifyCurrentOwner(ownerProfileId)) return { state: "needs_auth", processed: 0 };
      await resolvedVault.reactivateNeedsAuth(ownerProfileId);
      let processed = 0;
      let state: SyncResult["state"] = "idle";
      for (let index = 0; index < MAX_ITEMS_PER_RUN; index += 1) {
        const claim = await resolvedVault.claimNextOutbox(ownerProfileId);
        if (!claim) break;
        processed += 1;
        const startedAt = now();
        emitOfflineTelemetry({ name: "sync_attempt", attempt: claim.attemptCount });
        const result = await processClaim(resolvedClient, resolvedVault, claim, now, random, verifyCurrentOwner);
        emitOfflineTelemetry({ name: "sync_result", outcome: result, durationMs: now() - startedAt, attempt: claim.attemptCount });
        state = result;
        if (result === "needs_auth" || result === "retry_scheduled" || result === "stopped") break;
      }
      return { state, processed };
    })().finally(() => running.delete(ownerProfileId));
    running.set(ownerProfileId, work);
    return work;
  }

  return { syncOwner };
}

async function processClaim(
  client: SupabaseLike,
  vault: OfflineSyncVault,
  claim: OutboxClaim,
  now: () => number,
  random: () => number,
  verifyCurrentOwner: (ownerProfileId: string) => Promise<boolean>,
): Promise<SyncResult["state"]> {
  if (!await verifyCurrentOwner(claim.ownerProfileId)) {
    await vault.settleClaim(claim, { state: "needs_auth", errorCode: "auth_required" });
    emitOfflineTelemetry({ name: "sync_error", errorCode: "auth_required", attempt: claim.attemptCount });
    return "needs_auth";
  }
  let snapshot: unknown;
  try {
    snapshot = await vault.getClaimPayload(claim);
  } catch {
    await vault.settleClaim(claim, { state: "needs_input", errorCode: "invalid_payload" });
    emitOfflineTelemetry({ name: "sync_error", errorCode: "invalid_payload", attempt: claim.attemptCount });
    return "stopped";
  }
  const envelope = object(snapshot);
  const occurrence = object(envelope?.payload);
  const data = object(occurrence?.serverData);
  const envolvidos = Array.isArray(occurrence?.envolvidos) ? occurrence.envolvidos : [];
  const dados = data && envelope?.mode === "bo_completo" ? {
    ...data,
    envolvidos: envolvidos.map((envolvido) => {
      const item = object(envolvido);
      if (!item) return envolvido;
      const { assinatura_data_url: _assinatura, ...semAssinatura } = item;
      return semAssinatura;
    }),
    assinaturas: envolvidos.flatMap((envolvido) => {
      const item = object(envolvido);
      return item?.assinatura_data_url ? [{ envolvido_id: item.id, assinatura_data_url: item.assinatura_data_url }] : [];
    }),
  } : data;
  if (!envelope || !["bo_rapido", "bo_completo"].includes(String(envelope.mode)) || !data || !UUID.test(claim.idempotencyKey)) {
    await vault.settleClaim(claim, { state: "needs_input", errorCode: "invalid_payload" });
    emitOfflineTelemetry({ name: "sync_error", errorCode: "invalid_payload", attempt: claim.attemptCount });
    return "stopped";
  }
  let response: Awaited<ReturnType<SupabaseLike["rpc"]>>;
  try {
    response = await client.rpc("gm_registrar_ocorrencia_idempotente", {
      p_dados: dados,
      p_equipe: [],
      p_idempotency_key: claim.idempotencyKey,
    });
  } catch {
    const nextAttemptAt = retryAt(claim.attemptCount, now(), random);
    await vault.settleClaim(claim, { state: "ambiguous", errorCode: "timeout", nextAttemptAt });
    emitOfflineTelemetry({ name: "sync_error", errorCode: "timeout", attempt: claim.attemptCount });
    return "retry_scheduled";
  }
  if (response.error) {
    const classified = classifyRpcError(response.error);
    const nextAttemptAt = classified.transient ? retryAt(claim.attemptCount, now(), random) : new Date(now()).toISOString();
    await vault.settleClaim(claim, { state: classified.state, errorCode: classified.code, nextAttemptAt });
    emitOfflineTelemetry({ name: "sync_error", errorCode: classified.code, attempt: claim.attemptCount });
    return classified.state === "needs_auth" ? "needs_auth" : classified.transient ? "retry_scheduled" : "stopped";
  }
  const receipt = object(response.data);
  try {
    if (!receipt || !UUID.test(String(receipt.id ?? "")) || receipt.status !== "synced"
      || (receipt.numero_ocorrencia !== null && (typeof receipt.numero_ocorrencia !== "string" || receipt.numero_ocorrencia.length > 64 || !/^[A-Za-z0-9./_-]+$/.test(receipt.numero_ocorrencia)))
      || !["rapido", "completo"].includes(String(receipt.modo_criacao))
      || !["baixa", "media", "alta", "critica", "nao_informado"].includes(String(receipt.gravidade))) {
      throw new Error("invalid_receipt");
    }
    await vault.persistReceipt(claim, {
      id: receipt.id,
      numero_ocorrencia: receipt.numero_ocorrencia,
      modo_criacao: receipt.modo_criacao,
      gravidade: receipt.gravidade,
      status: "synced",
    });
    return "synced";
  } catch {
    try {
      await vault.settleClaim(claim, { state: "ambiguous", errorCode: "invalid_receipt", nextAttemptAt: retryAt(claim.attemptCount, now(), random) });
    } catch {
      // A lost lease means another tab has already taken responsibility for the same idempotent intent.
    }
    emitOfflineTelemetry({ name: "sync_error", errorCode: "invalid_receipt", attempt: claim.attemptCount });
    return "retry_scheduled";
  }
}

export const offlineSync = createOfflineSync();
export { classifyRpcError, retryAt };
