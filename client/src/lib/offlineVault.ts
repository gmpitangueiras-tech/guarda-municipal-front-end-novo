import { offlineRolloutConfig } from "./offlineRollout.ts";

const DATABASE_NAME = "gm-offline-vault";
export const OFFLINE_VAULT_SCHEMA_VERSION = 3;
const KDF_VERSION = 1;
const ENVELOPE_VERSION = 1;
const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const AES_GCM_IV_BYTES = 12;
const MAX_ACCOUNTS = 8;
const MAX_SECRET_CHARS = 128;
const MIN_SECRET_CHARS = 12;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_FILES_PER_DRAFT = 10;
const MAX_DRAFT_BYTES = 10 * 1024 * 1024;
const MAX_VAULT_BYTES = 50 * 1024 * 1024;
const RECEIPT_RESERVE_BYTES = 4096;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
export const OFFLINE_VAULT_LOCK_EVENT = "gm:offline-vault-locked";
export const OFFLINE_VAULT_OUTBOX_EVENT = "gm:offline-vault-outbox-changed";

export type OfflineVaultErrorCode =
  | "crypto_unavailable"
  | "storage_unavailable"
  | "unsupported_version"
  | "blocked"
  | "locked"
  | "wrong_secret_or_corrupt"
  | "integrity_failure"
  | "invalid_input"
  | "not_found"
  | "already_exists"
  | "already_queued"
  | "snapshot_changed"
  | "lease_lost"
  | "ambiguous_state"
  | "receipt_conflict"
  | "limit_exceeded"
  | "quota_exceeded"
  | "transaction_failed";

export class OfflineVaultError extends Error {
  readonly code: OfflineVaultErrorCode;

  constructor(code: OfflineVaultErrorCode) {
    super(code);
    this.name = "OfflineVaultError";
    this.code = code;
  }
}

export type DraftMode = "bo_rapido" | "bo_completo";
export type DraftState = "editing" | "ready" | "syncing" | "needs_auth" | "needs_input" | "conflict" | "permanent_error" | "record_confirmed" | "attachments_pending" | "synced";
export type OutboxState = "queued" | "syncing" | "ambiguous" | "needs_auth" | "needs_input" | "conflict" | "permanent_error" | "record_confirmed" | "attachments_pending" | "synced" | "blocked";

export type OccurrenceSyncReceipt = {
  id: string;
  numero_ocorrencia: string | null;
  modo_criacao: string;
  gravidade: string;
  status: "synced";
};

export type VaultProfile = {
  id: string;
  displayName: string;
};

export type DraftFileInput = {
  id?: string;
  name: string;
  type: string;
  blob: Blob;
};

export type StoredDraftFile = {
  id: string;
  name: string;
  type: string;
  blob: Blob;
};

export type DraftSummary = {
  id: string;
  mode: DraftMode;
  state: DraftState;
  createdAt: string;
  updatedAt: string;
  attachmentCount: number;
};

export type StoredDraft = DraftSummary & {
  payload: unknown;
  files: StoredDraftFile[];
};

export type OutboxSummary = {
  id: string;
  draftId: string;
  state: OutboxState;
  createdAt: string;
  idempotencyKey: string;
  attemptCount: number;
  nextAttemptAt: string;
  lastErrorCode: string | null;
  lastAttemptAt: string | null;
  receipt?: OccurrenceSyncReceipt | null;
};

export type OutboxClaim = {
  id: string;
  draftId: string;
  ownerProfileId: string;
  idempotencyKey: string;
  leaseToken: string;
  attemptCount: number;
  payloadHash: string;
};

export type VaultUsage = {
  storedBytes: number;
  limitBytes: number;
  accountCount: number;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
  persistentStorageGranted: boolean | null;
};

type Envelope = {
  version: number;
  ownerProfileId: string;
  recordType: "account" | "draft" | "outbox" | "outbox_payload" | "outbox_receipt";
  recordId: string;
  iv: ArrayBuffer;
  ciphertext: ArrayBuffer;
  payloadBytes: number;
};

type AccountRow = {
  ownerProfileId: string;
  kdfVersion: number;
  salt: ArrayBuffer;
  iterations: number;
  encryptedMetadata: Envelope;
  usageBytes: number;
  createdAt: string;
};

type DraftRow = {
  id: string;
  ownerProfileId: string;
  mode: DraftMode;
  state: DraftState;
  createdAt: string;
  updatedAt: string;
  attachmentCount: number;
  payloadEnvelope: Envelope;
  payloadBytes: number;
};

type OutboxRow = {
  id: string;
  ownerProfileId: string;
  draftId: string;
  state: OutboxState;
  createdAt: string;
  idempotencyKey: string;
  payloadEnvelope: Envelope;
  payloadBytes: number;
  attemptCount?: number;
  nextAttemptAt?: string;
  lastErrorCode?: string | null;
  lastAttemptAt?: string | null;
  leaseToken?: string | null;
  leaseExpiresAt?: string | null;
  payloadHash?: string | null;
  receiptReserveBytes?: number;
  receiptEnvelope?: Envelope | null;
  receiptBytes?: number;
};

const SAFE_ERROR_CODES = new Set([
  "network", "timeout", "rate_limited", "server_unavailable", "auth_required",
  "profile_inactive", "permission_denied", "invalid_payload", "idempotency_conflict",
  "unsupported_contract", "invalid_receipt", "snapshot_hash_missing", "unknown_server_error",
]);

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function validateReceipt(value: unknown): OccurrenceSyncReceipt {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("integrity_failure");
  const row = value as Record<string, unknown>;
  if (!isUuid(row.id) || row.status !== "synced"
    || (row.numero_ocorrencia !== null && (typeof row.numero_ocorrencia !== "string" || row.numero_ocorrencia.length > 64 || !/^[A-Za-z0-9./_-]+$/.test(row.numero_ocorrencia)))
    || !["rapido", "completo"].includes(String(row.modo_criacao))
    || !["baixa", "media", "alta", "critica", "nao_informado"].includes(String(row.gravidade))) {
    fail("integrity_failure");
  }
  return {
    id: row.id,
    numero_ocorrencia: row.numero_ocorrencia as string | null,
    modo_criacao: row.modo_criacao as string,
    gravidade: row.gravidade as string,
    status: "synced",
  };
}

type PayloadRow = {
  id: string;
  ownerProfileId: string;
  draftId: string;
  createdAt: string;
  envelope: Envelope;
  payloadBytes: number;
};

type StorageEstimate = { usage?: number; quota?: number };
type StorageProvider = {
  estimate?: () => Promise<StorageEstimate>;
  persist?: () => Promise<boolean>;
  persisted?: () => Promise<boolean>;
};

type OfflineVaultOptions = {
  databaseName?: string;
  storageProvider?: StorageProvider | null;
  /** Test-only limit reduction; it can never raise the production limit. */
  maxVaultBytes?: number;
};

function fail(code: OfflineVaultErrorCode): never {
  throw new OfflineVaultError(code);
}

function getCrypto(): Crypto {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle || !cryptoApi.getRandomValues) fail("crypto_unavailable");
  return cryptoApi;
}

function newId(): string {
  const cryptoApi = getCrypto();
  if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID();
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function validateOwner(ownerProfileId: string): void {
  if (!UUID_PATTERN.test(ownerProfileId)) fail("invalid_input");
}

function aadFor(envelope: Pick<Envelope, "version" | "ownerProfileId" | "recordType" | "recordId">): ArrayBuffer {
  const bytes = encoder.encode(JSON.stringify([
    "gm-offline-vault",
    envelope.version,
    envelope.ownerProfileId,
    envelope.recordType,
    envelope.recordId,
  ]));
  const result = new Uint8Array(bytes.byteLength);
  result.set(bytes);
  return result.buffer;
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(new OfflineVaultError("transaction_failed"));
    transaction.onerror = () => reject(new OfflineVaultError("transaction_failed"));
  });
}

function requestPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new OfflineVaultError("transaction_failed"));
  });
}

function isQuotaError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "QuotaExceededError";
}

function mapStorageError(error: unknown): OfflineVaultError {
  if (error instanceof OfflineVaultError) return error;
  if (isQuotaError(error)) return new OfflineVaultError("quota_exceeded");
  if (error instanceof DOMException && error.name === "VersionError") {
    return new OfflineVaultError("unsupported_version");
  }
  return new OfflineVaultError("transaction_failed");
}

function makeIndex(store: IDBObjectStore, name: string, keyPath: string | string[], options?: IDBIndexParameters): void {
  if (!store.indexNames.contains(name)) store.createIndex(name, keyPath, options);
}

function createSchema(request: IDBOpenDBRequest, oldVersion: number): void {
  const db = request.result;
  const tx = request.transaction;
  if (!tx) fail("transaction_failed");

  if (oldVersion < 1) {
    const accounts = db.createObjectStore("accounts", { keyPath: "ownerProfileId" });
    const drafts = db.createObjectStore("drafts", { keyPath: "id" });
    const outbox = db.createObjectStore("outbox", { keyPath: "id" });
    const payloads = db.createObjectStore("outbox_payloads", { keyPath: "id" });
    makeIndex(drafts, "ownerProfileId", "ownerProfileId");
    makeIndex(drafts, "ownerProfileIdUpdatedAt", ["ownerProfileId", "updatedAt"]);
    makeIndex(outbox, "ownerProfileId", "ownerProfileId");
    makeIndex(payloads, "ownerProfileId", "ownerProfileId");
  }

  if (oldVersion < 2) {
    makeIndex(tx.objectStore("drafts"), "ownerProfileIdDraftId", ["ownerProfileId", "id"]);
    makeIndex(tx.objectStore("outbox"), "ownerProfileIdDraftId", ["ownerProfileId", "draftId"]);
    makeIndex(tx.objectStore("outbox_payloads"), "ownerProfileIdDraftId", ["ownerProfileId", "draftId"]);
  }

  if (oldVersion < 3) {
    makeIndex(tx.objectStore("outbox"), "ownerProfileIdState", ["ownerProfileId", "state"]);
  }
}

function encodeJson(value: unknown): Uint8Array {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    return fail("invalid_input");
  }
  if (typeof serialized !== "string") fail("invalid_input");
  return encoder.encode(serialized);
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    const serialized = JSON.stringify(value);
    if (typeof serialized !== "string") fail("invalid_input");
    return serialized;
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right));
  return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
}

export async function hashOfflineSnapshot(value: unknown): Promise<string> {
  const digest = await getCrypto().subtle.digest("SHA-256", encoder.encode(canonicalJson(value)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function decodeJson(bytes: ArrayBuffer): unknown {
  try {
    return JSON.parse(decoder.decode(bytes));
  } catch {
    return fail("integrity_failure");
  }
}

function copyBytes(buffer: ArrayBuffer): Uint8Array {
  return new Uint8Array(buffer.slice(0));
}

export function createOfflineVault(options: OfflineVaultOptions = {}) {
  const databaseName = options.databaseName ?? DATABASE_NAME;
  const configuredMaxVaultBytes = options.maxVaultBytes ?? offlineRolloutConfig.maxVaultBytes;
  const maxVaultBytes = Math.max(1024, Math.min(configuredMaxVaultBytes, MAX_VAULT_BYTES));
  const keys = new Map<string, CryptoKey>();
  const storageProvider = options.storageProvider === undefined
    ? ((globalThis.navigator as Navigator | undefined)?.storage as StorageProvider | undefined) ?? null
    : options.storageProvider;
  let dbPromise: Promise<IDBDatabase> | null = null;
  let channel: BroadcastChannel | null = null;

  function clearKeys(broadcast: boolean): void {
    keys.clear();
    if (broadcast) {
      ensureChannel();
      channel?.postMessage({ type: "lock-all" });
    }
  }

  function ensureChannel(): void {
    if (channel || typeof BroadcastChannel === "undefined") return;
    try {
      channel = new BroadcastChannel(`${databaseName}:lock`);
      channel.onmessage = (event: MessageEvent) => {
        if (event.data?.type === "lock-all") {
          keys.clear();
          if (typeof globalThis.dispatchEvent === "function" && typeof Event !== "undefined") {
            globalThis.dispatchEvent(new Event(OFFLINE_VAULT_LOCK_EVENT));
          }
        } else if (event.data?.type === "outbox-changed") {
          if (typeof globalThis.dispatchEvent === "function" && typeof Event !== "undefined") {
            globalThis.dispatchEvent(new Event(OFFLINE_VAULT_OUTBOX_EVENT));
          }
        }
      };
    } catch {
      channel = null;
    }
  }

  function assertUnlocked(ownerProfileId: string): CryptoKey {
    validateOwner(ownerProfileId);
    const key = keys.get(ownerProfileId);
    if (!key) fail("locked");
    return key;
  }

  function announceOutboxChanged(ownerProfileId: string, outboxId: string): void {
    ensureChannel();
    channel?.postMessage({ type: "outbox-changed", ownerProfileId, outboxId });
    dispatchOutboxChanged();
  }

  function dispatchOutboxChanged(): void {
    if (typeof globalThis.dispatchEvent === "function" && typeof Event !== "undefined") {
      globalThis.dispatchEvent(new Event(OFFLINE_VAULT_OUTBOX_EVENT));
    }
  }

  function openDatabase(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise;
    if (!globalThis.indexedDB) return Promise.reject(new OfflineVaultError("storage_unavailable"));
    const pending = new Promise<IDBDatabase>((resolve, reject) => {
      let settled = false;
      let request: IDBOpenDBRequest;
      try {
        request = indexedDB.open(databaseName, OFFLINE_VAULT_SCHEMA_VERSION);
      } catch {
        reject(new OfflineVaultError("storage_unavailable"));
        return;
      }
      request.onupgradeneeded = (event) => {
        try {
          createSchema(request, event.oldVersion);
        } catch {
          try { request.transaction?.abort(); } catch { /* preserve the original schema */ }
        }
      };
      request.onblocked = () => {
        settled = true;
        reject(new OfflineVaultError("blocked"));
      };
      request.onerror = () => {
        if (settled) return;
        settled = true;
        reject(mapStorageError(request.error));
      };
      request.onsuccess = () => {
        if (settled) {
          request.result.close();
          return;
        }
        settled = true;
        const db = request.result;
        db.onversionchange = () => {
          clearKeys(true);
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
    });
    const wrapped = pending.catch((error: unknown) => {
      dbPromise = null;
      throw mapStorageError(error);
    });
    dbPromise = wrapped;
    return wrapped;
  }

  async function deriveKey(secret: string, salt: ArrayBuffer, iterations: number): Promise<CryptoKey> {
    if (secret.length < MIN_SECRET_CHARS || secret.length > MAX_SECRET_CHARS) fail("invalid_input");
    if (!Number.isSafeInteger(iterations) || iterations < 100_000 || iterations > 1_200_000) {
      fail("unsupported_version");
    }
    const cryptoApi = getCrypto();
    const material = await cryptoApi.subtle.importKey("raw", encoder.encode(secret), "PBKDF2", false, ["deriveKey"]);
    return cryptoApi.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  }

  async function encryptEnvelope(
    key: CryptoKey,
    ownerProfileId: string,
    recordType: Envelope["recordType"],
    recordId: string,
    plaintext: Uint8Array,
  ): Promise<Envelope> {
    const cryptoApi = getCrypto();
    const envelopeBase = { version: ENVELOPE_VERSION, ownerProfileId, recordType, recordId };
    const iv = cryptoApi.getRandomValues(new Uint8Array(AES_GCM_IV_BYTES));
    const plaintextBuffer = new Uint8Array(plaintext.byteLength);
    plaintextBuffer.set(plaintext);
    const ciphertext = await cryptoApi.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aadFor(envelopeBase), tagLength: 128 },
      key,
      plaintextBuffer,
    );
    return { ...envelopeBase, iv: iv.buffer.slice(0), ciphertext, payloadBytes: plaintextBuffer.byteLength };
  }

  async function decryptEnvelope(key: CryptoKey, envelope: Envelope, owner: string, type: Envelope["recordType"], id: string): Promise<ArrayBuffer> {
    if (envelope.version !== ENVELOPE_VERSION) fail("unsupported_version");
    if (envelope.ownerProfileId !== owner || envelope.recordType !== type || envelope.recordId !== id) {
      fail("integrity_failure");
    }
    try {
      return await getCrypto().subtle.decrypt(
        {
          name: "AES-GCM",
          iv: envelope.iv,
          additionalData: aadFor(envelope),
          tagLength: 128,
        },
        key,
        envelope.ciphertext,
      );
    } catch {
      return fail("integrity_failure");
    }
  }

  async function encodeFile(file: DraftFileInput): Promise<Uint8Array> {
    if (!file || !(file.blob instanceof Blob) || !file.name || file.name.length > 255 || file.type.length > 160) {
      fail("invalid_input");
    }
    if (file.blob.size > MAX_FILE_BYTES) fail("limit_exceeded");
    const header = encodeJson({ name: file.name, type: file.type });
    const body = new Uint8Array(await file.blob.arrayBuffer());
    const combined = new Uint8Array(4 + header.length + body.length);
    new DataView(combined.buffer).setUint32(0, header.length, false);
    combined.set(header, 4);
    combined.set(body, 4 + header.length);
    return combined;
  }

  function decodeFile(id: string, bytes: ArrayBuffer): StoredDraftFile {
    const data = new Uint8Array(bytes);
    if (data.byteLength < 4) fail("integrity_failure");
    const headerLength = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0, false);
    if (headerLength === 0 || headerLength > data.byteLength - 4) fail("integrity_failure");
    const header = decodeJson(data.slice(4, 4 + headerLength).buffer) as { name?: unknown; type?: unknown };
    if (typeof header?.name !== "string" || typeof header?.type !== "string") fail("integrity_failure");
    const body = data.slice(4 + headerLength);
    return { id, name: header.name, type: header.type, blob: new Blob([body], { type: header.type }) };
  }

  async function getStorageEstimate(): Promise<StorageEstimate | null> {
    try {
      if (!storageProvider?.estimate) return null;
      return await storageProvider.estimate();
    } catch {
      return null;
    }
  }

  async function checkBrowserQuota(additionalBytes: number): Promise<void> {
    const estimate = await getStorageEstimate();
    if (typeof estimate?.usage === "number" && typeof estimate.quota === "number") {
      if (estimate.quota - estimate.usage < additionalBytes) fail("quota_exceeded");
    }
  }

  async function requestPersistentStorageBestEffort(): Promise<boolean | null> {
    try {
      if (!storageProvider?.persist) return null;
      return await storageProvider.persist();
    } catch {
      return false;
    }
  }

  function deleteFromIndex(
    index: IDBIndex,
    key: IDBValidKey,
    onComplete: () => void,
  ): void {
    const request = index.openCursor(IDBKeyRange.only(key));
    request.onsuccess = () => {
      const cursor = request.result;
      if (cursor) {
        cursor.delete();
        cursor.continue();
      } else {
        onComplete();
      }
    };
  }

  function makePayloadRow(owner: string, draftId: string, id: string, envelope: Envelope): PayloadRow {
    return { id, ownerProfileId: owner, draftId, createdAt: new Date().toISOString(), envelope, payloadBytes: envelope.ciphertext.byteLength };
  }

  async function totalUsage(accounts: AccountRow[]): Promise<number> {
    return accounts.reduce((total, account) => total + Math.max(0, account.usageBytes || 0), 0);
  }

  const api = {
    async createVault(profile: VaultProfile, secret: string): Promise<void> {
      validateOwner(profile.id);
      const displayName = profile.displayName.trim();
      if (!displayName || displayName.length > 120 || secret.length < MIN_SECRET_CHARS || secret.length > MAX_SECRET_CHARS) {
        fail("invalid_input");
      }
      const db = await openDatabase();
      const salt = getCrypto().getRandomValues(new Uint8Array(SALT_BYTES));
      const key = await deriveKey(secret, salt.buffer, PBKDF2_ITERATIONS);
      const metadata = await encryptEnvelope(key, profile.id, "account", profile.id, encodeJson({ profileId: profile.id, displayName }));
      const account: AccountRow = {
        ownerProfileId: profile.id,
        kdfVersion: KDF_VERSION,
        salt: salt.buffer.slice(0),
        iterations: PBKDF2_ITERATIONS,
        encryptedMetadata: metadata,
        usageBytes: metadata.ciphertext.byteLength,
        createdAt: new Date().toISOString(),
      };
      await checkBrowserQuota(account.usageBytes);
      await requestPersistentStorageBestEffort();
      const tx = db.transaction("accounts", "readwrite");
      const done = transactionDone(tx);
      const store = tx.objectStore("accounts");
      const accountsRequest = store.getAll();
      let failure: OfflineVaultError | null = null;
      accountsRequest.onsuccess = () => {
        if (accountsRequest.result.length >= MAX_ACCOUNTS) {
          failure = new OfflineVaultError("limit_exceeded");
          try { tx.abort(); } catch { /* transaction already completed */ }
          return;
        }
        if (accountsRequest.result.some((row: AccountRow) => row.ownerProfileId === profile.id)) {
          failure = new OfflineVaultError("already_exists");
          try { tx.abort(); } catch { /* transaction already completed */ }
          return;
        }
        if (accountsRequest.result.reduce((sum: number, row: AccountRow) => sum + (row.usageBytes || 0), 0) + account.usageBytes > maxVaultBytes) {
          failure = new OfflineVaultError("quota_exceeded");
          try { tx.abort(); } catch { /* transaction already completed */ }
          return;
        }
        store.add(account);
      };
      try {
        await done;
      } catch (error) {
        throw failure ?? mapStorageError(error);
      }
      clearKeys(true);
      keys.set(profile.id, key);
      ensureChannel();
    },

    async unlockVault(ownerProfileId: string, secret: string): Promise<VaultProfile> {
      validateOwner(ownerProfileId);
      const db = await openDatabase();
      const row = await requestPromise<AccountRow | undefined>(db.transaction("accounts", "readonly").objectStore("accounts").get(ownerProfileId));
      if (!row) fail("wrong_secret_or_corrupt");
      if (row.kdfVersion !== KDF_VERSION) fail("unsupported_version");
      let key: CryptoKey;
      try {
        key = await deriveKey(secret, row.salt, row.iterations);
        const metadata = decodeJson(await decryptEnvelope(key, row.encryptedMetadata, ownerProfileId, "account", ownerProfileId)) as { profileId?: unknown; displayName?: unknown };
        if (metadata.profileId !== ownerProfileId || typeof metadata.displayName !== "string") fail("wrong_secret_or_corrupt");
        clearKeys(true);
        keys.set(ownerProfileId, key);
        ensureChannel();
        dispatchOutboxChanged();
        return { id: ownerProfileId, displayName: metadata.displayName };
      } catch (error) {
        if (error instanceof OfflineVaultError && error.code === "unsupported_version") throw error;
        fail("wrong_secret_or_corrupt");
      }
    },

    async unlockAny(secret: string): Promise<VaultProfile[]> {
      if (secret.length < MIN_SECRET_CHARS || secret.length > MAX_SECRET_CHARS) fail("invalid_input");
      clearKeys(true);
      const db = await openDatabase();
      const rows = await requestPromise<AccountRow[]>(db.transaction("accounts", "readonly").objectStore("accounts").getAll());
      if (!rows.length) fail("wrong_secret_or_corrupt");
      const unlocked: VaultProfile[] = [];
      for (const row of rows.slice(0, MAX_ACCOUNTS)) {
        if (row.kdfVersion !== KDF_VERSION) continue;
        try {
          const key = await deriveKey(secret, row.salt, row.iterations);
          const metadata = decodeJson(await decryptEnvelope(key, row.encryptedMetadata, row.ownerProfileId, "account", row.ownerProfileId)) as { profileId?: unknown; displayName?: unknown };
          if (metadata.profileId === row.ownerProfileId && typeof metadata.displayName === "string") {
            keys.set(row.ownerProfileId, key);
            unlocked.push({ id: row.ownerProfileId, displayName: metadata.displayName });
          }
        } catch {
          // Generic failure: do not disclose which account exists or whether its ciphertext was damaged.
        }
      }
      if (!unlocked.length) fail("wrong_secret_or_corrupt");
      ensureChannel();
      dispatchOutboxChanged();
      return unlocked;
    },

    activateOwner(ownerProfileId: string): void {
      const key = keys.get(ownerProfileId);
      if (!key) fail("locked");
      clearKeys(true);
      keys.set(ownerProfileId, key);
      dispatchOutboxChanged();
    },

    lock(ownerProfileId?: string): void {
      if (ownerProfileId) {
        validateOwner(ownerProfileId);
        keys.delete(ownerProfileId);
        if (keys.size === 0) {
          ensureChannel();
          channel?.postMessage({ type: "lock-all" });
        }
        return;
      }
      clearKeys(true);
    },

    isUnlocked(ownerProfileId: string): boolean {
      return keys.has(ownerProfileId);
    },

    async saveDraft(input: {
      ownerProfileId: string;
      id?: string;
      mode: DraftMode;
      state?: DraftState;
      payload: unknown;
      files?: DraftFileInput[];
    }): Promise<string> {
      const owner = input.ownerProfileId;
      const key = assertUnlocked(owner);
      if (input.mode !== "bo_rapido" && input.mode !== "bo_completo") fail("invalid_input");
      const files = input.files ?? [];
      if (files.length > MAX_FILES_PER_DRAFT) fail("limit_exceeded");
      const payloadBytes = encodeJson(input.payload);
      const id = input.id ?? newId();
      if (!UUID_PATTERN.test(id)) fail("invalid_input");
      const fileRows: PayloadRow[] = [];
      let draftSize = payloadBytes.byteLength;
      for (const file of files) {
        const fileId = file.id ?? newId();
        if (!UUID_PATTERN.test(fileId)) fail("invalid_input");
        const plaintextFile = await encodeFile(file);
        draftSize += plaintextFile.byteLength;
        const envelope = await encryptEnvelope(key, owner, "outbox_payload", fileId, plaintextFile);
        fileRows.push(makePayloadRow(owner, id, fileId, envelope));
      }
      if (draftSize > MAX_DRAFT_BYTES) fail("limit_exceeded");
      const now = new Date().toISOString();
      const draftEnvelope = await encryptEnvelope(key, owner, "draft", id, payloadBytes);
      const draft: DraftRow = {
        id,
        ownerProfileId: owner,
        mode: input.mode,
        state: input.state ?? "editing",
        createdAt: now,
        updatedAt: now,
        attachmentCount: fileRows.length,
        payloadEnvelope: draftEnvelope,
        payloadBytes: draftEnvelope.ciphertext.byteLength,
      };
      const addedBytes = draft.payloadBytes + fileRows.reduce((sum, file) => sum + file.payloadBytes, 0);
      await checkBrowserQuota(addedBytes);
      const db = await openDatabase();
      const tx = db.transaction(["accounts", "drafts", "outbox", "outbox_payloads"], "readwrite");
      const done = transactionDone(tx);
      const accounts = tx.objectStore("accounts");
      const drafts = tx.objectStore("drafts");
      const payloads = tx.objectStore("outbox_payloads");
      const outbox = tx.objectStore("outbox");
      let failure: OfflineVaultError | null = null;
      const requests = [
        accounts.get(owner),
        accounts.getAll(),
        drafts.get(id),
        outbox.index("ownerProfileIdDraftId").getAllKeys([owner, id]),
        payloads.index("ownerProfileIdDraftId").getAll([owner, id]),
      ];
      const values: unknown[] = new Array(requests.length);
      let completed = 0;
      const onAllReady = () => {
        if (completed !== requests.length) return;
        const account = values[0] as AccountRow | undefined;
        const accountRows = values[1] as AccountRow[];
        const existingDraft = values[2] as DraftRow | undefined;
        const queuedKeys = values[3] as IDBValidKey[];
        const existingFiles = values[4] as PayloadRow[];
        if (!account) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
        if (existingDraft && existingDraft.ownerProfileId !== owner) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
        if (queuedKeys.length) { failure = new OfflineVaultError("already_queued"); tx.abort(); return; }
        const oldBytes = (existingDraft?.payloadBytes ?? 0) + existingFiles.reduce((sum, item) => sum + item.payloadBytes, 0);
        const newOwnerUsage = Math.max(0, account.usageBytes - oldBytes) + addedBytes;
        const projectedTotal = accountRows.reduce((sum, item) => sum + (item.usageBytes || 0), 0) - account.usageBytes + newOwnerUsage;
        if (projectedTotal > maxVaultBytes) { failure = new OfflineVaultError("quota_exceeded"); tx.abort(); return; }
        const saveAfterDelete = () => {
          try {
            if (existingDraft) drafts.put(draft); else drafts.add(draft);
            for (const fileRow of fileRows) payloads.add(fileRow);
            accounts.put({ ...account, usageBytes: newOwnerUsage });
          } catch {
            failure = new OfflineVaultError("transaction_failed");
            try { tx.abort(); } catch { /* transaction already completed */ }
          }
        };
        if (existingFiles.length) {
          deleteFromIndex(payloads.index("ownerProfileIdDraftId"), [owner, id], saveAfterDelete);
        } else {
          saveAfterDelete();
        }
      };
      requests.forEach((request, index) => {
        request.onsuccess = () => { values[index] = request.result; completed += 1; onAllReady(); };
      });
      try {
        await done;
      } catch (error) {
        throw failure ?? mapStorageError(error);
      }
      return id;
    },

    async getDraft(ownerProfileId: string, id: string): Promise<StoredDraft> {
      const key = assertUnlocked(ownerProfileId);
      if (!UUID_PATTERN.test(id)) fail("invalid_input");
      const db = await openDatabase();
      const tx = db.transaction(["drafts", "outbox_payloads"], "readonly");
      const draftRequest = requestPromise<DraftRow | undefined>(tx.objectStore("drafts").get(id));
      const payloadRequest = requestPromise<PayloadRow[]>(tx.objectStore("outbox_payloads").index("ownerProfileIdDraftId").getAll([ownerProfileId, id]));
      const [draft, payloadRows] = await Promise.all([draftRequest, payloadRequest]);
      if (!draft || draft.ownerProfileId !== ownerProfileId) fail("not_found");
      const payloadBuffer = await decryptEnvelope(key, draft.payloadEnvelope, ownerProfileId, "draft", id);
      const files = await Promise.all(payloadRows.map(async (row) => {
        if (row.ownerProfileId !== ownerProfileId || row.draftId !== id) fail("integrity_failure");
        return decodeFile(row.id, await decryptEnvelope(key, row.envelope, ownerProfileId, "outbox_payload", row.id));
      }));
      if (files.length !== draft.attachmentCount) fail("integrity_failure");
      return {
        id: draft.id,
        mode: draft.mode,
        state: draft.state,
        createdAt: draft.createdAt,
        updatedAt: draft.updatedAt,
        attachmentCount: draft.attachmentCount,
        payload: decodeJson(payloadBuffer),
        files,
      };
    },

    async listDrafts(ownerProfileId: string): Promise<DraftSummary[]> {
      assertUnlocked(ownerProfileId);
      const db = await openDatabase();
      const rows = await requestPromise<DraftRow[]>(db.transaction("drafts", "readonly").objectStore("drafts").index("ownerProfileId").getAll(IDBKeyRange.only(ownerProfileId)));
      return rows.filter((row) => row.ownerProfileId === ownerProfileId).map(({ id, mode, state, createdAt, updatedAt, attachmentCount }) => ({
        id, mode, state, createdAt, updatedAt, attachmentCount,
      }));
    },

    async enqueueDraft(ownerProfileId: string, draftId: string): Promise<string> {
      const draft = await api.getDraft(ownerProfileId, draftId);
      const key = assertUnlocked(ownerProfileId);
      const id = newId();
      const payloadRecord = draft.payload && typeof draft.payload === "object" && !Array.isArray(draft.payload)
        ? draft.payload as Record<string, unknown>
        : null;
      const snapshotKey = payloadRecord?.idempotencyKey;
      const idempotencyKey = typeof snapshotKey === "string" && UUID_PATTERN.test(snapshotKey) ? snapshotKey : newId();
      const immutablePayload = {
        draftId,
        mode: draft.mode,
        payload: draft.payload,
        fileIds: draft.files.map((file) => file.id),
      };
      const payloadHash = await hashOfflineSnapshot(immutablePayload);
      const envelope = await encryptEnvelope(key, ownerProfileId, "outbox", id, encodeJson({
        ...immutablePayload,
      }));
      const now = new Date().toISOString();
      const row: OutboxRow = {
        id,
        ownerProfileId,
        draftId,
        state: "queued",
        createdAt: now,
        idempotencyKey,
        payloadEnvelope: envelope,
        payloadBytes: envelope.ciphertext.byteLength,
        attemptCount: 0,
        nextAttemptAt: now,
        lastErrorCode: null,
        lastAttemptAt: null,
        leaseToken: null,
        leaseExpiresAt: null,
        payloadHash,
        receiptReserveBytes: RECEIPT_RESERVE_BYTES,
        receiptEnvelope: null,
        receiptBytes: 0,
      };
      await checkBrowserQuota(row.payloadBytes + RECEIPT_RESERVE_BYTES);
      const db = await openDatabase();
      const tx = db.transaction(["accounts", "drafts", "outbox", "outbox_payloads"], "readwrite");
      const done = transactionDone(tx);
      const accounts = tx.objectStore("accounts");
      const drafts = tx.objectStore("drafts");
      const outbox = tx.objectStore("outbox");
      const payloads = tx.objectStore("outbox_payloads");
      let failure: OfflineVaultError | null = null;
      const requests = [
        accounts.get(ownerProfileId),
        accounts.getAll(),
        drafts.get(draftId),
        outbox.index("ownerProfileIdDraftId").getAllKeys([ownerProfileId, draftId]),
        payloads.index("ownerProfileIdDraftId").getAllKeys([ownerProfileId, draftId]),
      ];
      const values: unknown[] = new Array(requests.length);
      let completed = 0;
      const onAllReady = () => {
        if (completed !== requests.length) return;
        const account = values[0] as AccountRow | undefined;
        const accountRows = values[1] as AccountRow[];
        const storedDraft = values[2] as DraftRow | undefined;
        const queueKeys = values[3] as IDBValidKey[];
        const fileKeys = values[4] as IDBValidKey[];
        if (!account || !storedDraft || storedDraft.ownerProfileId !== ownerProfileId) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
        if (storedDraft.updatedAt !== draft.updatedAt) { failure = new OfflineVaultError("snapshot_changed"); tx.abort(); return; }
        if (queueKeys.length) { failure = new OfflineVaultError("already_queued"); tx.abort(); return; }
        if (fileKeys.length !== draft.files.length) { failure = new OfflineVaultError("integrity_failure"); tx.abort(); return; }
        const projected = accountRows.reduce((sum, item) => sum + (item.usageBytes || 0), 0) + row.payloadBytes + RECEIPT_RESERVE_BYTES;
        if (projected > maxVaultBytes) { failure = new OfflineVaultError("quota_exceeded"); tx.abort(); return; }
        outbox.add(row);
        drafts.put({ ...storedDraft, state: "ready", updatedAt: row.createdAt });
        accounts.put({ ...account, usageBytes: account.usageBytes + row.payloadBytes + RECEIPT_RESERVE_BYTES });
      };
      requests.forEach((request, index) => {
        request.onsuccess = () => { values[index] = request.result; completed += 1; onAllReady(); };
      });
      try {
        await done;
      } catch (error) {
        throw failure ?? mapStorageError(error);
      }
      announceOutboxChanged(ownerProfileId, id);
      return id;
    },

    async listOutbox(ownerProfileId: string): Promise<OutboxSummary[]> {
      assertUnlocked(ownerProfileId);
      const db = await openDatabase();
      const rows = await requestPromise<OutboxRow[]>(db.transaction("outbox", "readonly").objectStore("outbox").index("ownerProfileId").getAll(IDBKeyRange.only(ownerProfileId)));
      return rows.filter((row) => row.ownerProfileId === ownerProfileId).map((row) => ({
        id: row.id,
        draftId: row.draftId,
        state: row.state,
        createdAt: row.createdAt,
        idempotencyKey: row.idempotencyKey,
        attemptCount: row.attemptCount ?? 0,
        nextAttemptAt: row.nextAttemptAt ?? row.createdAt,
        lastErrorCode: row.lastErrorCode && SAFE_ERROR_CODES.has(row.lastErrorCode) ? row.lastErrorCode : null,
        lastAttemptAt: row.lastAttemptAt ?? null,
      }));
    },

    async reactivateNeedsAuth(ownerProfileId: string): Promise<void> {
      assertUnlocked(ownerProfileId);
      const now = new Date().toISOString();
      const db = await openDatabase();
      const tx = db.transaction(["outbox", "drafts"], "readwrite");
      const done = transactionDone(tx);
      const outbox = tx.objectStore("outbox");
      const drafts = tx.objectStore("drafts");
      const rowsRequest = outbox.index("ownerProfileIdState").getAll([ownerProfileId, "needs_auth"]);
      let changed: string[] = [];
      rowsRequest.onsuccess = () => {
        const rows = rowsRequest.result as OutboxRow[];
        changed = rows.filter((row) => row.ownerProfileId === ownerProfileId).map((row) => row.id);
        for (const row of rows) {
          if (row.ownerProfileId !== ownerProfileId) continue;
          const draftRequest = drafts.get(row.draftId);
          draftRequest.onsuccess = () => {
            const draft = draftRequest.result as DraftRow | undefined;
            outbox.put({ ...row, state: "queued", nextAttemptAt: now, lastErrorCode: null });
            if (draft?.ownerProfileId === ownerProfileId) drafts.put({ ...draft, state: "ready", updatedAt: now });
          };
        }
      };
      await done;
      changed.forEach((id) => announceOutboxChanged(ownerProfileId, id));
    },

    async getOutboxPayload(ownerProfileId: string, id: string): Promise<unknown> {
      const key = assertUnlocked(ownerProfileId);
      const db = await openDatabase();
      const row = await requestPromise<OutboxRow | undefined>(db.transaction("outbox", "readonly").objectStore("outbox").get(id));
      if (!row || row.ownerProfileId !== ownerProfileId) fail("not_found");
      return decodeJson(await decryptEnvelope(key, row.payloadEnvelope, ownerProfileId, "outbox", id));
    },

    async claimNextOutbox(ownerProfileId: string, options: { now?: string; leaseMs?: number } = {}): Promise<OutboxClaim | null> {
      assertUnlocked(ownerProfileId);
      const now = options.now ?? new Date().toISOString();
      const nowMs = Date.parse(now);
      const leaseMs = Math.max(15_000, Math.min(options.leaseMs ?? 60_000, 5 * 60_000));
      if (!Number.isFinite(nowMs)) fail("invalid_input");
      const db = await openDatabase();
      const tx = db.transaction(["outbox", "drafts"], "readwrite");
      const done = transactionDone(tx);
      const outbox = tx.objectStore("outbox");
      const drafts = tx.objectStore("drafts");
      const states: OutboxState[] = ["queued", "ambiguous", "syncing"];
      const requests = states.map((state) => outbox.index("ownerProfileIdState").getAll([ownerProfileId, state]));
      let claim: OutboxClaim | null = null;
      let changedId: string | null = null;
      let failure: OfflineVaultError | null = null;
      const values: OutboxRow[][] = new Array(requests.length);
      let completed = 0;
      const onReady = () => {
        if (++completed !== requests.length) return;
        const rows = values.flat().filter((row) => row.ownerProfileId === ownerProfileId);
        rows.sort((left, right) => (left.nextAttemptAt ?? left.createdAt).localeCompare(right.nextAttemptAt ?? right.createdAt));
        const eligible = rows.find((row) => {
          if (row.state === "syncing") return !row.leaseExpiresAt || Date.parse(row.leaseExpiresAt) <= nowMs;
          return Date.parse(row.nextAttemptAt ?? row.createdAt) <= nowMs;
        });
        if (!eligible) return;
        const payloadHash = eligible.payloadHash;
        if (!payloadHash || !/^[a-f0-9]{64}$/.test(payloadHash)) {
          const draftRequest = drafts.get(eligible.draftId);
          draftRequest.onsuccess = () => {
            const draft = draftRequest.result as DraftRow | undefined;
            outbox.put({ ...eligible, state: "needs_input", lastErrorCode: "snapshot_hash_missing", leaseToken: null, leaseExpiresAt: null });
            if (draft?.ownerProfileId === ownerProfileId) drafts.put({ ...draft, state: "needs_input", updatedAt: now });
            changedId = eligible.id;
          };
          return;
        }
        const draftRequest = drafts.get(eligible.draftId);
        draftRequest.onsuccess = () => {
          const draft = draftRequest.result as DraftRow | undefined;
          if (!draft || draft.ownerProfileId !== ownerProfileId) {
            failure = new OfflineVaultError("not_found");
            try { tx.abort(); } catch { /* transaction may already be inactive */ }
            return;
          }
          const leaseToken = newId();
          const leaseExpiresAt = new Date(nowMs + leaseMs).toISOString();
          const attemptCount = (eligible.attemptCount ?? 0) + 1;
          outbox.put({ ...eligible, state: "syncing", attemptCount, lastAttemptAt: now, lastErrorCode: null, leaseToken, leaseExpiresAt });
          drafts.put({ ...draft, state: "syncing", updatedAt: now });
          claim = { id: eligible.id, draftId: eligible.draftId, ownerProfileId, idempotencyKey: eligible.idempotencyKey, leaseToken, attemptCount, payloadHash };
          changedId = eligible.id;
        };
      };
      requests.forEach((request, index) => {
        request.onsuccess = () => { values[index] = request.result as OutboxRow[]; onReady(); };
      });
      try { await done; } catch (error) { throw failure ?? mapStorageError(error); }
      if (changedId) announceOutboxChanged(ownerProfileId, changedId);
      return claim;
    },

    async getClaimPayload(claim: OutboxClaim): Promise<unknown> {
      const key = assertUnlocked(claim.ownerProfileId);
      const db = await openDatabase();
      const row = await requestPromise<OutboxRow | undefined>(db.transaction("outbox", "readonly").objectStore("outbox").get(claim.id));
      if (!row || row.ownerProfileId !== claim.ownerProfileId) fail("not_found");
      if (row.state !== "syncing" || row.leaseToken !== claim.leaseToken || row.payloadHash !== claim.payloadHash) fail("lease_lost");
      const payload = decodeJson(await decryptEnvelope(key, row.payloadEnvelope, claim.ownerProfileId, "outbox", claim.id));
      if (await hashOfflineSnapshot(payload) !== claim.payloadHash) fail("integrity_failure");
      return payload;
    },

    async settleClaim(claim: OutboxClaim, input: { state: "queued" | "ambiguous" | "needs_auth" | "needs_input" | "conflict" | "permanent_error"; errorCode: string; nextAttemptAt?: string }): Promise<void> {
      assertUnlocked(claim.ownerProfileId);
      const errorCode = SAFE_ERROR_CODES.has(input.errorCode) ? input.errorCode : "unknown_server_error";
      const nextAttemptAt = input.nextAttemptAt ?? new Date().toISOString();
      if (!Number.isFinite(Date.parse(nextAttemptAt))) fail("invalid_input");
      const db = await openDatabase();
      const tx = db.transaction(["outbox", "drafts"], "readwrite");
      const done = transactionDone(tx);
      const outbox = tx.objectStore("outbox");
      const drafts = tx.objectStore("drafts");
      let failure: OfflineVaultError | null = null;
      const request = outbox.get(claim.id);
      request.onsuccess = () => {
        const row = request.result as OutboxRow | undefined;
        if (!row || row.ownerProfileId !== claim.ownerProfileId) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
        if (row.state !== "syncing" || row.leaseToken !== claim.leaseToken) { failure = new OfflineVaultError("lease_lost"); tx.abort(); return; }
        const draftRequest = drafts.get(claim.draftId);
        draftRequest.onsuccess = () => {
          const draft = draftRequest.result as DraftRow | undefined;
          if (!draft || draft.ownerProfileId !== claim.ownerProfileId) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
          const now = new Date().toISOString();
          outbox.put({ ...row, state: input.state, lastErrorCode: errorCode, nextAttemptAt, leaseToken: null, leaseExpiresAt: null });
          const draftState: DraftState = input.state === "queued" || input.state === "ambiguous" ? "ready" : input.state;
          drafts.put({ ...draft, state: draftState, updatedAt: now });
        };
      };
      try { await done; } catch (error) { throw failure ?? mapStorageError(error); }
      announceOutboxChanged(claim.ownerProfileId, claim.id);
    },

    async persistReceipt(claim: OutboxClaim, rawReceipt: unknown): Promise<OccurrenceSyncReceipt> {
      const key = assertUnlocked(claim.ownerProfileId);
      const receipt = validateReceipt(rawReceipt);
      const currentDb = await openDatabase();
      const currentRow = await requestPromise<OutboxRow | undefined>(currentDb.transaction("outbox", "readonly").objectStore("outbox").get(claim.id));
      if (!currentRow || currentRow.ownerProfileId !== claim.ownerProfileId) fail("not_found");
      if (currentRow.state === "record_confirmed" && currentRow.receiptEnvelope) {
        const existing = validateReceipt(decodeJson(await decryptEnvelope(key, currentRow.receiptEnvelope, claim.ownerProfileId, "outbox_receipt", claim.id)));
        if (JSON.stringify(existing) === JSON.stringify(receipt)) return existing;
        fail("receipt_conflict");
      }
      const receiptEnvelope = await encryptEnvelope(key, claim.ownerProfileId, "outbox_receipt", claim.id, encodeJson(receipt));
      const db = await openDatabase();
      const tx = db.transaction(["accounts", "outbox", "drafts"], "readwrite");
      const done = transactionDone(tx);
      const accounts = tx.objectStore("accounts");
      const outbox = tx.objectStore("outbox");
      const drafts = tx.objectStore("drafts");
      let failure: OfflineVaultError | null = null;
      const request = outbox.get(claim.id);
      request.onsuccess = () => {
        const row = request.result as OutboxRow | undefined;
        if (!row || row.ownerProfileId !== claim.ownerProfileId) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
        if (row.state === "record_confirmed" && row.receiptEnvelope) {
          failure = new OfflineVaultError("receipt_conflict"); tx.abort(); return;
        }
        if (row.state !== "syncing" || row.leaseToken !== claim.leaseToken || row.payloadHash !== claim.payloadHash) {
          failure = new OfflineVaultError("lease_lost"); tx.abort(); return;
        }
        const requests = [accounts.get(claim.ownerProfileId), drafts.get(claim.draftId)];
        const values: unknown[] = [];
        let completed = 0;
        const finish = () => {
          if (++completed !== requests.length) return;
          const account = values[0] as AccountRow | undefined;
          const draft = values[1] as DraftRow | undefined;
          if (!account || !draft || draft.ownerProfileId !== claim.ownerProfileId) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
          const oldReserve = row.receiptReserveBytes ?? 0;
          const actualBytes = receiptEnvelope.ciphertext.byteLength;
          const delta = actualBytes - oldReserve;
          const newTotal = Math.max(0, account.usageBytes + delta);
          if (newTotal > maxVaultBytes) { failure = new OfflineVaultError("quota_exceeded"); tx.abort(); return; }
          const now = new Date().toISOString();
          outbox.put({ ...row, state: "record_confirmed", receiptEnvelope, receiptBytes: actualBytes, receiptReserveBytes: 0, leaseToken: null, leaseExpiresAt: null, lastErrorCode: null, nextAttemptAt: now });
          drafts.put({ ...draft, state: "record_confirmed", updatedAt: now });
          accounts.put({ ...account, usageBytes: newTotal });
        };
        requests.forEach((item, index) => { item.onsuccess = () => { values[index] = item.result; finish(); }; });
      };
      try { await done; } catch (error) { throw failure ?? mapStorageError(error); }
      announceOutboxChanged(claim.ownerProfileId, claim.id);
      return receipt;
    },

    async getOutboxReceipt(ownerProfileId: string, id: string): Promise<OccurrenceSyncReceipt | null> {
      const key = assertUnlocked(ownerProfileId);
      const db = await openDatabase();
      const row = await requestPromise<OutboxRow | undefined>(db.transaction("outbox", "readonly").objectStore("outbox").get(id));
      if (!row || row.ownerProfileId !== ownerProfileId) fail("not_found");
      if (!row.receiptEnvelope) return null;
      return validateReceipt(decodeJson(await decryptEnvelope(key, row.receiptEnvelope, ownerProfileId, "outbox_receipt", id)));
    },

    async removeOutboxItem(ownerProfileId: string, id: string, confirmed = false): Promise<void> {
      assertUnlocked(ownerProfileId);
      if (!confirmed) fail("invalid_input");
      const db = await openDatabase();
      const tx = db.transaction(["accounts", "outbox"], "readwrite");
      const done = transactionDone(tx);
      const accounts = tx.objectStore("accounts");
      const outbox = tx.objectStore("outbox");
      let failure: OfflineVaultError | null = null;
      const rowRequest = outbox.get(id);
      rowRequest.onsuccess = () => {
        const row = rowRequest.result as OutboxRow | undefined;
        if (!row || row.ownerProfileId !== ownerProfileId) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
        if (["syncing", "ambiguous", "record_confirmed", "attachments_pending"].includes(row.state)) { failure = new OfflineVaultError("ambiguous_state"); tx.abort(); return; }
        const accountRequest = accounts.get(ownerProfileId);
        accountRequest.onsuccess = () => {
          const account = accountRequest.result as AccountRow | undefined;
          if (!account) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
          outbox.delete(id);
          accounts.put({ ...account, usageBytes: Math.max(0, account.usageBytes - row.payloadBytes - (row.receiptReserveBytes ?? 0) - (row.receiptBytes ?? 0)) });
        };
      };
      try { await done; } catch (error) { throw failure ?? mapStorageError(error); }
      announceOutboxChanged(ownerProfileId, id);
    },

    async deleteDraft(ownerProfileId: string, id: string, confirmed: boolean): Promise<void> {
      assertUnlocked(ownerProfileId);
      if (confirmed !== true || !UUID_PATTERN.test(id)) fail("invalid_input");
      const db = await openDatabase();
      const tx = db.transaction(["accounts", "drafts", "outbox", "outbox_payloads"], "readwrite");
      const done = transactionDone(tx);
      const accounts = tx.objectStore("accounts");
      const drafts = tx.objectStore("drafts");
      const outbox = tx.objectStore("outbox");
      const payloads = tx.objectStore("outbox_payloads");
      let failure: OfflineVaultError | null = null;
      const draftRequest = drafts.get(id);
      draftRequest.onsuccess = () => {
        const draft = draftRequest.result as DraftRow | undefined;
        if (!draft || draft.ownerProfileId !== ownerProfileId) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
        const requests = [accounts.get(ownerProfileId), payloads.index("ownerProfileIdDraftId").getAll([ownerProfileId, id]), outbox.index("ownerProfileIdDraftId").getAll([ownerProfileId, id])];
        const values: unknown[] = new Array(requests.length);
        let completed = 0;
        const onReady = () => {
          if (completed !== requests.length) return;
          const account = values[0] as AccountRow | undefined;
          const files = values[1] as PayloadRow[];
          const queued = values[2] as OutboxRow[];
          if (!account) { failure = new OfflineVaultError("not_found"); tx.abort(); return; }
          if (queued.some((item) => ["syncing", "ambiguous"].includes(item.state))) { failure = new OfflineVaultError("ambiguous_state"); tx.abort(); return; }
          const removedBytes = draft.payloadBytes + files.reduce((sum, file) => sum + file.payloadBytes, 0)
            + queued.reduce((sum, item) => sum + item.payloadBytes + (item.receiptReserveBytes ?? 0) + (item.receiptBytes ?? 0), 0);
          let remaining = 2;
          const finish = () => {
            remaining -= 1;
            if (remaining === 0) {
              drafts.delete(id);
              accounts.put({ ...account, usageBytes: Math.max(0, account.usageBytes - removedBytes) });
            }
          };
          deleteFromIndex(payloads.index("ownerProfileIdDraftId"), [ownerProfileId, id], finish);
          deleteFromIndex(outbox.index("ownerProfileIdDraftId"), [ownerProfileId, id], finish);
        };
        requests.forEach((request, index) => {
          request.onsuccess = () => { values[index] = request.result; completed += 1; onReady(); };
        });
      };
      try { await done; } catch (error) { throw failure ?? mapStorageError(error); }
    },

    async getUsage(): Promise<VaultUsage> {
      const db = await openDatabase();
      const rows = await requestPromise<AccountRow[]>(db.transaction("accounts", "readonly").objectStore("accounts").getAll());
      const estimate = await getStorageEstimate();
      let persisted: boolean | null = null;
      try {
        if (storageProvider?.persisted) persisted = await (storageProvider as StorageProvider & { persisted: () => Promise<boolean> }).persisted();
      } catch {
        persisted = null;
      }
      return {
        storedBytes: await totalUsage(rows),
        limitBytes: maxVaultBytes,
        accountCount: rows.length,
        browserUsageBytes: typeof estimate?.usage === "number" ? estimate.usage : null,
        browserQuotaBytes: typeof estimate?.quota === "number" ? estimate.quota : null,
        persistentStorageGranted: persisted,
      };
    },

    async deleteVault(ownerProfileId: string, confirmed: boolean): Promise<void> {
      assertUnlocked(ownerProfileId);
      if (confirmed !== true) fail("invalid_input");
      const db = await openDatabase();
      const tx = db.transaction(["accounts", "drafts", "outbox", "outbox_payloads"], "readwrite");
      const done = transactionDone(tx);
      const accounts = tx.objectStore("accounts");
      const stores = [tx.objectStore("drafts"), tx.objectStore("outbox"), tx.objectStore("outbox_payloads")];
      let remaining = stores.length;
      stores.forEach((store) => {
        deleteFromIndex(store.index("ownerProfileId"), ownerProfileId, () => {
          remaining -= 1;
          if (remaining === 0) accounts.delete(ownerProfileId);
        });
      });
      try { await done; } catch (error) { throw mapStorageError(error); }
      clearKeys(true);
    },

    async accountCount(): Promise<number> {
      const db = await openDatabase();
      return requestPromise<number>(db.transaction("accounts", "readonly").objectStore("accounts").count());
    },

    async closeForTests(): Promise<void> {
      clearKeys(false);
      if (channel) {
        channel.close();
        channel = null;
      }
      if (dbPromise) {
        try { (await dbPromise).close(); } catch { /* database may not have opened */ }
        dbPromise = null;
      }
    },
  };

  return api;
}

export const offlineVault = createOfflineVault();
export const OFFLINE_VAULT_LIMITS = Object.freeze({
  minSecretChars: MIN_SECRET_CHARS,
  maxSecretChars: MAX_SECRET_CHARS,
  maxAccounts: MAX_ACCOUNTS,
  maxFileBytes: MAX_FILE_BYTES,
  maxFilesPerDraft: MAX_FILES_PER_DRAFT,
  maxDraftBytes: MAX_DRAFT_BYTES,
  maxVaultBytes: MAX_VAULT_BYTES,
});
