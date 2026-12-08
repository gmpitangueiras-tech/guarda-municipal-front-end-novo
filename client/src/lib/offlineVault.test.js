import assert from "node:assert/strict";
import { test } from "node:test";
import "fake-indexeddb/auto";
import {
  createOfflineVault,
  OfflineVaultError,
} from "./offlineVault.ts";

const PROFILE_A = "10000000-0000-4000-8000-000000000001";
const PROFILE_B = "20000000-0000-4000-8000-000000000002";
const SECRET_A = "Frase local teste segura 01";
const SECRET_B = "Frase local teste segura 02";
let sequence = 0;

function databaseName() {
  sequence += 1;
  return `gm-offline-vault-test-${process.pid}-${sequence}`;
}

function createVault(name, options = {}) {
  return createOfflineVault({ databaseName: name, ...options });
}

function openDatabase(name, version) {
  return new Promise((resolve, reject) => {
    const request = version === undefined ? indexedDB.open(name) : indexedDB.open(name, version);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB open blocked in test"));
  });
}

function deleteDatabase(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("IndexedDB delete blocked in test"));
  });
}

async function withVault(run, options = {}) {
  const name = databaseName();
  const vault = createVault(name, options);
  try {
    await run(vault, name);
  } finally {
    await vault.closeForTests();
    await deleteDatabase(name);
  }
}

function hasCode(code) {
  return (error) => error instanceof OfflineVaultError && error.code === code;
}

test("persiste e reabre draft com arquivo cifrado, sem nome de arquivo em claro", async () => {
  await withVault(async (vault, name) => {
    await vault.createVault({ id: PROFILE_A, displayName: "GM Teste" }, SECRET_A);
    const draftId = await vault.saveDraft({
      ownerProfileId: PROFILE_A,
      mode: "bo_completo",
      payload: { relato: "Relato sensível sintético", cpf: "00000000000" },
      files: [{ name: "anexo-cpf-sintetico.pdf", type: "application/pdf", blob: new Blob(["conteudo de teste"]) }],
    });

    const db = await openDatabase(name);
    const tx = db.transaction(["drafts", "outbox_payloads"], "readonly");
    const draftRequest = tx.objectStore("drafts").get(draftId);
    const payloadRequest = tx.objectStore("outbox_payloads").getAll();
    const [draftRow, payloadRows] = await Promise.all([
      new Promise((resolve, reject) => { draftRequest.onsuccess = () => resolve(draftRequest.result); draftRequest.onerror = () => reject(draftRequest.error); }),
      new Promise((resolve, reject) => { payloadRequest.onsuccess = () => resolve(payloadRequest.result); payloadRequest.onerror = () => reject(payloadRequest.error); }),
    ]);
    db.close();

    assert.equal(JSON.stringify(draftRow).includes("Relato sensível sintético"), false);
    assert.equal(JSON.stringify(payloadRows).includes("anexo-cpf-sintetico.pdf"), false);
    assert.ok(payloadRows[0].envelope.ciphertext instanceof ArrayBuffer);

    await vault.closeForTests();
    const reopened = createVault(name);
    try {
      const profile = await reopened.unlockVault(PROFILE_A, SECRET_A);
      assert.equal(profile.id, PROFILE_A);
      const restored = await reopened.getDraft(PROFILE_A, draftId);
      assert.deepEqual(restored.payload, { relato: "Relato sensível sintético", cpf: "00000000000" });
      assert.equal(restored.files[0].name, "anexo-cpf-sintetico.pdf");
      assert.equal(await restored.files[0].blob.text(), "conteudo de teste");
    } finally {
      await reopened.closeForTests();
    }
  });
});

test("frase incorreta falha fechada e a chave só fica ativa até lock/desbloqueio", async () => {
  await withVault(async (vault) => {
    await vault.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    await vault.saveDraft({ ownerProfileId: PROFILE_A, mode: "bo_rapido", payload: { relato: "sintético" } });
    await assert.rejects(vault.unlockVault(PROFILE_A, "Frase completamente incorreta"), hasCode("wrong_secret_or_corrupt"));
    vault.lock();
    await assert.rejects(vault.listDrafts(PROFILE_A), hasCode("locked"));
    const profile = await vault.unlockVault(PROFILE_A, SECRET_A);
    assert.equal(profile.id, PROFILE_A);
    assert.equal((await vault.listDrafts(PROFILE_A)).length, 1);
  });
});

test("um owner não lista nem decripta drafts de outro perfil", async () => {
  const name = databaseName();
  const vaultA = createVault(name);
  const vaultB = createVault(name);
  try {
    await vaultA.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    const draftA = await vaultA.saveDraft({ ownerProfileId: PROFILE_A, mode: "bo_rapido", payload: { private: "A" } });
    await vaultB.createVault({ id: PROFILE_B, displayName: "Perfil B" }, SECRET_B);
    const draftB = await vaultB.saveDraft({ ownerProfileId: PROFILE_B, mode: "bo_completo", payload: { private: "B" } });

    await vaultA.unlockVault(PROFILE_A, SECRET_A);
    await assert.rejects(vaultA.getDraft(PROFILE_B, draftB), hasCode("locked"));
    assert.equal((await vaultA.listDrafts(PROFILE_A)).some((draft) => draft.id === draftB), false);

    await vaultB.unlockVault(PROFILE_B, SECRET_B);
    await assert.rejects(vaultB.getDraft(PROFILE_A, draftA), hasCode("locked"));
    assert.equal((await vaultB.listDrafts(PROFILE_B)).some((draft) => draft.id === draftA), false);
  } finally {
    await vaultA.closeForTests();
    await vaultB.closeForTests();
    await deleteDatabase(name);
  }
});

test("lock é transmitido mesmo quando o canal do emissor ainda não existia", async () => {
  const name = databaseName();
  const owner = createVault(name);
  const receiver = createVault(name);
  try {
    await receiver.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    await receiver.saveDraft({ ownerProfileId: PROFILE_A, mode: "bo_rapido", payload: { relato: "sintético" } });
    owner.lock();
    await new Promise((resolve) => setTimeout(resolve, 25));
    await assert.rejects(receiver.listDrafts(PROFILE_A), hasCode("locked"));
  } finally {
    await owner.closeForTests();
    await receiver.closeForTests();
    await deleteDatabase(name);
  }
});

test("ciphertext alterado não é retornado como conteúdo legível", async () => {
  await withVault(async (vault, name) => {
    await vault.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    const draftId = await vault.saveDraft({ ownerProfileId: PROFILE_A, mode: "bo_completo", payload: { relato: "texto sintético" } });
    const db = await openDatabase(name);
    await new Promise((resolve, reject) => {
      const tx = db.transaction("drafts", "readwrite");
      const store = tx.objectStore("drafts");
      const request = store.get(draftId);
      request.onsuccess = () => {
        const row = request.result;
        const altered = new Uint8Array(row.payloadEnvelope.ciphertext.slice(0));
        altered[0] ^= 0xff;
        row.payloadEnvelope.ciphertext = altered.buffer;
        store.put(row);
      };
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();

    await assert.rejects(vault.getDraft(PROFILE_A, draftId), hasCode("integrity_failure"));
    assert.equal((await vault.listDrafts(PROFILE_A)).length, 1, "metadados e ciphertext devem permanecer para recuperação");
  });
});

test("falha de cota preserva o draft anterior e cota do browser impede gravação", async () => {
  await withVault(async (vault) => {
    await vault.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    const draftId = await vault.saveDraft({ ownerProfileId: PROFILE_A, mode: "bo_rapido", payload: { relato: "valor anterior" } });
    await assert.rejects(
      vault.saveDraft({ ownerProfileId: PROFILE_A, id: draftId, mode: "bo_rapido", payload: { relato: "x".repeat(2_000) } }),
      hasCode("quota_exceeded"),
    );
    assert.deepEqual((await vault.getDraft(PROFILE_A, draftId)).payload, { relato: "valor anterior" });
  }, { maxVaultBytes: 1_024, storageProvider: null });

  const name = databaseName();
  const quotaVault = createVault(name, {
    storageProvider: { estimate: async () => ({ usage: 100, quota: 100 }) },
  });
  try {
    await assert.rejects(quotaVault.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A), hasCode("quota_exceeded"));
    assert.equal(await quotaVault.accountCount(), 0);
  } finally {
    await quotaVault.closeForTests();
    await deleteDatabase(name);
  }
});

test("upgrade v1 para v3 mantém stores e adiciona índices sem ler payloads", async () => {
  await withVault(async (_vault, name) => {
    const legacy = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        db.createObjectStore("accounts", { keyPath: "ownerProfileId" });
        const drafts = db.createObjectStore("drafts", { keyPath: "id" });
        drafts.createIndex("ownerProfileId", "ownerProfileId");
        drafts.createIndex("ownerProfileIdUpdatedAt", ["ownerProfileId", "updatedAt"]);
        const outbox = db.createObjectStore("outbox", { keyPath: "id" });
        outbox.createIndex("ownerProfileId", "ownerProfileId");
        const payloads = db.createObjectStore("outbox_payloads", { keyPath: "id" });
        payloads.createIndex("ownerProfileId", "ownerProfileId");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    legacy.close();

    assert.equal(await _vault.accountCount(), 0);
    const upgraded = await openDatabase(name);
    assert.equal(upgraded.version, 3);
    assert.equal(upgraded.transaction("drafts").objectStore("drafts").indexNames.contains("ownerProfileIdDraftId"), true);
    assert.equal(upgraded.transaction("outbox").objectStore("outbox").indexNames.contains("ownerProfileIdDraftId"), true);
    assert.equal(upgraded.transaction("outbox_payloads").objectStore("outbox_payloads").indexNames.contains("ownerProfileIdDraftId"), true);
    assert.equal(upgraded.transaction("outbox").objectStore("outbox").indexNames.contains("ownerProfileIdState"), true);
    upgraded.close();
  });
});

test("exclusão exige confirmação explícita e remoção confirmada apaga somente o perfil escolhido", async () => {
  await withVault(async (vault) => {
    await vault.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    await vault.saveDraft({ ownerProfileId: PROFILE_A, mode: "bo_rapido", payload: { relato: "sintético" } });
    await assert.rejects(vault.deleteVault(PROFILE_A, false), hasCode("invalid_input"));
    assert.equal((await vault.listDrafts(PROFILE_A)).length, 1);
    await vault.deleteVault(PROFILE_A, true);
    assert.equal(await vault.accountCount(), 0);
  });
});

test("enfileirar marca o draft como ready atomicamente e congela o snapshot cifrado", async () => {
  await withVault(async (vault, name) => {
    await vault.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    const idempotencyKey = "40000000-0000-4000-8000-000000000004";
    const draftId = await vault.saveDraft({
      ownerProfileId: PROFILE_A,
      mode: "bo_rapido",
      payload: { schemaVersion: 1, relato: "conteúdo sintético", idempotencyKey },
    });

    const outboxId = await vault.enqueueDraft(PROFILE_A, draftId);
    const [summary] = await vault.listDrafts(PROFILE_A);
    assert.equal(summary.state, "ready");
    assert.ok(summary.updatedAt);
    const [outboxSummary] = await vault.listOutbox(PROFILE_A);
    assert.equal(outboxSummary.id, outboxId);
    assert.equal(outboxSummary.idempotencyKey, idempotencyKey);
    const db = await openDatabase(name);
    const outboxRow = await new Promise((resolve, reject) => {
      const request = db.transaction("outbox", "readonly").objectStore("outbox").get(outboxId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    assert.equal(JSON.stringify(outboxRow).includes("conteúdo sintético"), false);
    assert.ok(outboxRow.payloadEnvelope.ciphertext instanceof ArrayBuffer);
    assert.deepEqual(await vault.getOutboxPayload(PROFILE_A, outboxId), {
      draftId,
      mode: "bo_rapido",
      payload: { schemaVersion: 1, relato: "conteúdo sintético", idempotencyKey },
      fileIds: [],
    });
    await assert.rejects(
      vault.saveDraft({ ownerProfileId: PROFILE_A, id: draftId, mode: "bo_rapido", payload: { relato: "alterado" } }),
      hasCode("already_queued"),
    );
  });
});

test("claim IndexedDB é atômico e lease vencido pode ser recuperado sem mudar chave/hash", async () => {
  await withVault(async (vault) => {
    await vault.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    const draftId = await vault.saveDraft({ ownerProfileId: PROFILE_A, mode: "bo_rapido", payload: { serverData: { relato: "sintético" } } });
    const outboxId = await vault.enqueueDraft(PROFILE_A, draftId);
    const firstAt = new Date(Date.now() + 60_000).toISOString();
    const [first, second] = await Promise.all([
      vault.claimNextOutbox(PROFILE_A, { now: firstAt, leaseMs: 15_000 }),
      vault.claimNextOutbox(PROFILE_A, { now: firstAt, leaseMs: 15_000 }),
    ]);
    assert.equal([first, second].filter(Boolean).length, 1);
    const initial = first ?? second;
    const recovered = await vault.claimNextOutbox(PROFILE_A, { now: new Date(Date.parse(firstAt) + 16_000).toISOString(), leaseMs: 15_000 });
    assert.ok(recovered);
    assert.notEqual(recovered.leaseToken, initial.leaseToken);
    assert.equal(recovered.idempotencyKey, initial.idempotencyKey);
    assert.equal(recovered.payloadHash, initial.payloadHash);
    await assert.rejects(vault.settleClaim(initial, { state: "queued", errorCode: "network" }), hasCode("lease_lost"));
    assert.deepEqual(await vault.getClaimPayload(recovered), {
      draftId,
      mode: "bo_rapido",
      payload: { serverData: { relato: "sintético" } },
      fileIds: [],
    });
    assert.equal((await vault.listOutbox(PROFILE_A)).find((item) => item.id === outboxId).attemptCount, 2);
  });
});

test("recibo válido é cifrado e atualizado atomicamente, repetição idêntica é idempotente", async () => {
  await withVault(async (vault, name) => {
    await vault.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    const draftId = await vault.saveDraft({ ownerProfileId: PROFILE_A, mode: "bo_rapido", payload: { serverData: { relato: "sintético" } } });
    const outboxId = await vault.enqueueDraft(PROFILE_A, draftId);
    const claim = await vault.claimNextOutbox(PROFILE_A);
    const receipt = { id: "30000000-0000-4000-8000-000000000003", numero_ocorrencia: "GM-2026-01", modo_criacao: "rapido", gravidade: "media", status: "synced" };
    assert.deepEqual(await vault.persistReceipt(claim, receipt), receipt);
    assert.deepEqual(await vault.persistReceipt(claim, receipt), receipt);
    assert.equal((await vault.listDrafts(PROFILE_A))[0].state, "record_confirmed");
    assert.equal((await vault.listOutbox(PROFILE_A))[0].state, "record_confirmed");
    assert.deepEqual(await vault.getOutboxReceipt(PROFILE_A, outboxId), receipt);
    const db = await openDatabase(name);
    const row = await new Promise((resolve, reject) => {
      const request = db.transaction("outbox", "readonly").objectStore("outbox").get(outboxId);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    assert.equal(JSON.stringify(row).includes("GM-2026-01"), false);
    assert.ok(row.receiptEnvelope.ciphertext instanceof ArrayBuffer);
  });
});

test("estado ambíguo preserva a intenção e bloqueia exclusão", async () => {
  await withVault(async (vault) => {
    await vault.createVault({ id: PROFILE_A, displayName: "Perfil A" }, SECRET_A);
    const draftId = await vault.saveDraft({ ownerProfileId: PROFILE_A, mode: "bo_rapido", payload: { serverData: { relato: "sintético" } } });
    const outboxId = await vault.enqueueDraft(PROFILE_A, draftId);
    const claim = await vault.claimNextOutbox(PROFILE_A);
    await vault.settleClaim(claim, { state: "ambiguous", errorCode: "network", nextAttemptAt: new Date(Date.now() + 60_000).toISOString() });
    await assert.rejects(vault.removeOutboxItem(PROFILE_A, outboxId, true), hasCode("ambiguous_state"));
    await assert.rejects(vault.deleteDraft(PROFILE_A, draftId, true), hasCode("ambiguous_state"));
    assert.equal((await vault.listOutbox(PROFILE_A))[0].state, "ambiguous");
  });
});


test("upgrade v2→v3 preserva ciphertext e metadados antigos sem descriptografar", async () => {
  const name = databaseName();
  const vault = createVault(name);
  const legacyRow = {
    id: "70000000-0000-4000-8000-000000000007",
    ownerProfileId: PROFILE_A,
    draftId: "80000000-0000-4000-8000-000000000008",
    state: "queued",
    createdAt: "2026-01-01T00:00:00.000Z",
    idempotencyKey: "90000000-0000-4000-8000-000000000009",
    payloadEnvelope: {
      version: 1,
      ownerProfileId: PROFILE_A,
      recordType: "outbox",
      recordId: "70000000-0000-4000-8000-000000000007",
      iv: Uint8Array.from([1, 2, 3]).buffer,
      ciphertext: Uint8Array.from([9, 8, 7, 6]).buffer,
      payloadBytes: 4,
    },
    payloadBytes: 4,
  };
  try {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 2);
      request.onupgradeneeded = () => {
        const accounts = request.result.createObjectStore("accounts", { keyPath: "ownerProfileId" });
        void accounts;
        const drafts = request.result.createObjectStore("drafts", { keyPath: "id" });
        drafts.createIndex("ownerProfileId", "ownerProfileId");
        drafts.createIndex("ownerProfileIdUpdatedAt", ["ownerProfileId", "updatedAt"]);
        drafts.createIndex("ownerProfileIdDraftId", ["ownerProfileId", "id"]);
        const outbox = request.result.createObjectStore("outbox", { keyPath: "id" });
        outbox.createIndex("ownerProfileId", "ownerProfileId");
        outbox.createIndex("ownerProfileIdDraftId", ["ownerProfileId", "draftId"]);
        const payloads = request.result.createObjectStore("outbox_payloads", { keyPath: "id" });
        payloads.createIndex("ownerProfileId", "ownerProfileId");
        payloads.createIndex("ownerProfileIdDraftId", ["ownerProfileId", "draftId"]);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("outbox", "readwrite");
      tx.objectStore("outbox").put(legacyRow);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();

    assert.equal(await vault.accountCount(), 0);
    const upgraded = await openDatabase(name);
    const stored = await new Promise((resolve, reject) => {
      const request = upgraded.transaction("outbox", "readonly").objectStore("outbox").get(legacyRow.id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    assert.deepEqual([...new Uint8Array(stored.payloadEnvelope.ciphertext)], [9, 8, 7, 6]);
    assert.equal(stored.payloadHash, undefined);
    assert.equal(upgraded.version, 3);
    upgraded.close();
  } finally {
    await vault.closeForTests();
    await deleteDatabase(name);
  }
});
