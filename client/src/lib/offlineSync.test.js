import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyRpcError, createOfflineSync, retryAt } from "./offlineSync.ts";

const OWNER = "10000000-0000-4000-8000-000000000001";
const CLAIM = {
  id: "20000000-0000-4000-8000-000000000002",
  draftId: "30000000-0000-4000-8000-000000000003",
  ownerProfileId: OWNER,
  idempotencyKey: "40000000-0000-4000-8000-000000000004",
  leaseToken: "50000000-0000-4000-8000-000000000005",
  attemptCount: 2,
  payloadHash: "a".repeat(64),
};
const SNAPSHOT = {
  draftId: CLAIM.draftId,
  mode: "bo_rapido",
  payload: { serverData: { tipo_ocorrencia: "ruido", relato: "somente sintético" } },
  fileIds: [],
};
const RECEIPT = {
  id: "60000000-0000-4000-8000-000000000006",
  numero_ocorrencia: "GM-2026-42",
  modo_criacao: "rapido",
  gravidade: "media",
  status: "synced",
};

function fixture({ rpcResponse = { data: RECEIPT, error: null }, verifyResults = [true, true] } = {}) {
  const events = { calls: [], settled: [], receipts: [] };
  let claimed = false;
  const vault = {
    isUnlocked: () => true,
    async reactivateNeedsAuth(owner) { events.reactivated = owner; },
    async claimNextOutbox(owner) {
      events.calls.push(["claim", owner]);
      if (claimed) return null;
      claimed = true;
      return CLAIM;
    },
    async getClaimPayload(claim) { events.claim = claim; return SNAPSHOT; },
    async settleClaim(claim, value) { events.settled.push(value); },
    async persistReceipt(claim, value) { events.receipts.push(value); },
  };
  let verifyIndex = 0;
  const client = {
    auth: { async getUser() { return { data: { user: { id: "auth-user" } }, error: null }; } },
    async rpc(name, args) { events.rpc = { name, args }; return rpcResponse; },
  };
  const sync = createOfflineSync({
    vault,
    client,
    enabled: true,
    now: () => 1_800_000_000_000,
    random: () => 0.5,
    verifyOwner: async (owner) => { events.verifiedOwner = owner; return verifyResults[verifyIndex++] ?? false; },
  });
  return { sync, events };
}

test("não reivindica nem envia quando a sessão/perfil não é owner ativo", async () => {
  const { sync, events } = fixture({ verifyResults: [false] });
  assert.deepEqual(await sync.syncOwner(OWNER), { state: "needs_auth", processed: 0 });
  assert.equal(events.calls.some(([op]) => op === "claim"), false);
  assert.equal(events.rpc, undefined);
});

test("envia somente RPC idempotente e persiste recibo mínimo após validação", async () => {
  const { sync, events } = fixture();
  assert.deepEqual(await sync.syncOwner(OWNER), { state: "synced", processed: 1 });
  assert.equal(events.rpc.name, "gm_registrar_ocorrencia_idempotente");
  assert.equal(events.rpc.args.p_idempotency_key, CLAIM.idempotencyKey);
  assert.deepEqual(events.rpc.args.p_dados, SNAPSHOT.payload.serverData);
  assert.deepEqual(events.rpc.args.p_equipe, []);
  assert.deepEqual(events.receipts, [RECEIPT]);
  assert.deepEqual(events.settled, []);
});

test("sessão expirada entre claim e RPC marca needs_auth e não envia", async () => {
  const { sync, events } = fixture({ verifyResults: [true, false] });
  assert.deepEqual(await sync.syncOwner(OWNER), { state: "needs_auth", processed: 1 });
  assert.equal(events.rpc, undefined);
  assert.equal(events.settled[0].state, "needs_auth");
  assert.equal(events.settled[0].errorCode, "auth_required");
});

test("falha temporária agenda retry exponencial com jitter sem persistir mensagem do servidor", async () => {
  const { sync, events } = fixture({ rpcResponse: { data: null, error: { code: "503", status: 503, message: "PII que nunca deve persistir" } } });
  assert.deepEqual(await sync.syncOwner(OWNER), { state: "retry_scheduled", processed: 1 });
  assert.equal(events.settled[0].state, "queued");
  assert.equal(events.settled[0].errorCode, "server_unavailable");
  assert.equal(events.settled[0].nextAttemptAt, new Date(1_800_000_060_000).toISOString());
});

test("contrato RPC ausente é permanente e erro SQL livre nunca é propagado", async () => {
  const { sync, events } = fixture({ rpcResponse: { data: null, error: { code: "PGRST202", message: "mensagem detalhada e sensível" } } });
  assert.deepEqual(await sync.syncOwner(OWNER), { state: "stopped", processed: 1 });
  assert.equal(events.settled[0].state, "permanent_error");
  assert.equal(events.settled[0].errorCode, "unsupported_contract");
  assert.equal(JSON.stringify(events.settled).includes("sensível"), false);
});

test("recibo inválido não avança para confirmação e intenção fica ambígua para replay idempotente", async () => {
  const { sync, events } = fixture({ rpcResponse: { data: { ...RECEIPT, id: "not-a-uuid" }, error: null } });
  assert.deepEqual(await sync.syncOwner(OWNER), { state: "retry_scheduled", processed: 1 });
  assert.equal(events.receipts.length, 0);
  assert.equal(events.settled[0].state, "ambiguous");
  assert.equal(events.settled[0].errorCode, "invalid_receipt");
});

test("classificação só considera códigos transitórios e retry usa teto com jitter", () => {
  assert.equal(classifyRpcError({ code: "42501" }).state, "conflict");
  assert.equal(classifyRpcError({ code: "22023" }).state, "conflict");
  assert.equal(classifyRpcError({ code: "429", status: 429 }).transient, true);
  assert.equal(classifyRpcError({ code: "P0001" }).transient, false);
  assert.equal(classifyRpcError({ code: "P0001", status: 503 }).transient, true);
  assert.equal(classifyRpcError({}).state, "ambiguous");
  assert.equal(retryAt(1, 0, () => 0.5), new Date(30_000).toISOString());
  assert.ok(Date.parse(retryAt(100, 0, () => 1)) <= 6 * 60 * 60_000);
});
