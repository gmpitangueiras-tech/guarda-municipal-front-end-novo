const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_VAULT_BYTES = 50 * 1024 * 1024;
const MIN_MAX_VAULT_BYTES = 5 * 1024 * 1024;
const MAX_MAX_VAULT_BYTES = DEFAULT_MAX_VAULT_BYTES;

function env(name: string): string {
  if (typeof import.meta === "undefined" || !import.meta.env) return "";
  const environment = import.meta.env as Record<string, unknown>;
  return String(environment[name] ?? "").trim();
}

function parsePilotProfileIds(raw: string): readonly string[] {
  return Object.freeze([...new Set(raw.split(/[\s,;]+/).map((value) => value.trim().toLowerCase()).filter((value) => UUID_PATTERN.test(value)))].sort());
}

function parseMaxVaultBytes(raw: string): number {
  if (!raw.trim()) return DEFAULT_MAX_VAULT_BYTES;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return DEFAULT_MAX_VAULT_BYTES;
  return Math.max(MIN_MAX_VAULT_BYTES, Math.min(MAX_MAX_VAULT_BYTES, Math.floor(parsed)));
}

export type OfflineRolloutConfig = {
  buildEnabled: boolean;
  pilotProfileIds: readonly string[];
  maxVaultBytes: number;
};

export const offlineRolloutConfig: OfflineRolloutConfig = Object.freeze({
  buildEnabled: env("VITE_OFFLINE_VAULT_ENABLED").toLowerCase() === "true",
  pilotProfileIds: parsePilotProfileIds(env("VITE_OFFLINE_PILOT_PROFILE_IDS")),
  maxVaultBytes: parseMaxVaultBytes(env("VITE_OFFLINE_VAULT_MAX_BYTES")),
});

/**
 * Controle de rollout, nunca autorização: a RPC e o perfil ativo continuam sendo
 * a autoridade para qualquer escrita no servidor. Lista vazia preserva o gate
 * anterior (útil para homologação controlada); em piloto, sempre configure a lista.
 */
export function isOfflineVaultPilotEnabled(profileId: string | null | undefined): boolean {
  if (!offlineRolloutConfig.buildEnabled) return false;
  if (!profileId || !UUID_PATTERN.test(profileId)) return false;
  if (offlineRolloutConfig.pilotProfileIds.length === 0) return true;
  return offlineRolloutConfig.pilotProfileIds.includes(profileId.toLowerCase());
}

export const OFFLINE_ROLLOUT_EVENT = "gm:offline-rollout-telemetry";

export type OfflineTelemetryEvent = {
  name: "sync_attempt" | "sync_result" | "sync_error";
  mode?: "bo_rapido" | "bo_completo";
  outcome?: "synced" | "retry_scheduled" | "needs_auth" | "stopped" | "idle";
  errorCode?: string;
  durationMs?: number;
  attempt?: number;
};

const SAFE_EVENT_NAMES = new Set<OfflineTelemetryEvent["name"]>(["sync_attempt", "sync_result", "sync_error"]);
const SAFE_OUTCOMES = new Set<NonNullable<OfflineTelemetryEvent["outcome"]>>(["synced", "retry_scheduled", "needs_auth", "stopped", "idle"]);
const SAFE_ERROR_CODE = /^[a-z][a-z0-9_]{0,63}$/;

function sanitizeTelemetry(event: OfflineTelemetryEvent): OfflineTelemetryEvent | null {
  if (!SAFE_EVENT_NAMES.has(event.name)) return null;
  const sanitized: OfflineTelemetryEvent = { name: event.name };
  if (event.mode) {
    if (event.mode !== "bo_rapido" && event.mode !== "bo_completo") return null;
    sanitized.mode = event.mode;
  }
  if (event.outcome) {
    if (!SAFE_OUTCOMES.has(event.outcome)) return null;
    sanitized.outcome = event.outcome;
  }
  if (event.errorCode) {
    if (!SAFE_ERROR_CODE.test(event.errorCode)) return null;
    sanitized.errorCode = event.errorCode;
  }
  if (event.durationMs !== undefined) sanitized.durationMs = Math.max(0, Math.min(86_400_000, Math.round(event.durationMs)));
  if (event.attempt !== undefined) sanitized.attempt = Math.max(1, Math.min(100, Math.floor(event.attempt)));
  return sanitized;
}

/**
 * Publica somente métricas técnicas sanitizadas para um host de homologação.
 * Não usa rede, localStorage, URL, console ou identificadores de ocorrência.
 */
export function emitOfflineTelemetry(event: OfflineTelemetryEvent): void {
  const sanitized = sanitizeTelemetry(event);
  if (!sanitized || typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  window.dispatchEvent(new CustomEvent(OFFLINE_ROLLOUT_EVENT, { detail: sanitized }));
}

export { DEFAULT_MAX_VAULT_BYTES, MAX_MAX_VAULT_BYTES, MIN_MAX_VAULT_BYTES, parsePilotProfileIds, parseMaxVaultBytes, sanitizeTelemetry };
