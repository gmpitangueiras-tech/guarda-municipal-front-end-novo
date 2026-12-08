import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createOfflineDraftsData,
  createCompleteDraftPayload,
  createQuickDraftPayload,
  OfflineDraftDataError,
  parseCompleteDraftPayload,
  parseQuickDraftPayload,
} from "./offlineDraftsData.ts";

const OWNER = "10000000-0000-4000-8000-000000000001";
const OTHER_OWNER = "20000000-0000-4000-8000-000000000002";
const DRAFT_ID = "30000000-0000-4000-8000-000000000003";
const FORM = {
  forma_solicitacao: "Diretamente com a ocorrência",
  tipo_ocorrencia: "perturbacao_sossego",
  gravidade: "media",
  inicio: "2026-12-08T10:00",
  fim: "",
  local: "Rua de teste",
  bairro: "Centro",
  referencia: "",
  rodovia: "",
  coordenadas: "",
  codigoOperacional: "",
  relato: "Relato sintético de teste",
  nome: "Pessoa sintética",
  telefone: "",
  cpf: "",
  rg: "",
  enderecoSolicitante: "",
  bairroSolicitante: "",
  codigoMunicipal: "",
  complemento: "",
  identificacaoAdicional: "",
  numeroBo: "",
  responsavelId: OWNER,
  apoioId: OTHER_OWNER,
};

function createFakeVault() {
  const drafts = new Map();
  const queued = new Set();
  const calls = [];
  return {
    calls,
    isUnlocked: (owner) => owner === OWNER,
    async saveDraft(input) {
      calls.push({ method: "saveDraft", input });
      if (queued.has(input.id)) throw Object.assign(new Error("already_queued"), { code: "already_queued" });
      const id = input.id ?? DRAFT_ID;
      const previous = drafts.get(id);
      drafts.set(id, {
        id,
        mode: input.mode,
        state: input.state ?? "editing",
        createdAt: previous?.createdAt ?? "2026-12-08T10:00:00.000Z",
        updatedAt: "2026-12-08T10:01:00.000Z",
        attachmentCount: input.files?.length ?? 0,
        payload: structuredClone(input.payload),
        files: input.files ?? [],
      });
      return id;
    },
    async getDraft(owner, id) {
      calls.push({ method: "getDraft", owner, id });
      if (owner !== OWNER || !drafts.has(id)) throw new OfflineDraftDataError("not_found");
      return drafts.get(id);
    },
    async listDrafts(owner) {
      calls.push({ method: "listDrafts", owner });
      if (owner !== OWNER) throw new OfflineDraftDataError("locked");
      return [...drafts.values()].map(({ id, mode, state, createdAt, updatedAt, attachmentCount }) => ({ id, mode, state, createdAt, updatedAt, attachmentCount }));
    },
    async enqueueDraft(owner, id) {
      calls.push({ method: "enqueueDraft", owner, id });
      queued.add(id);
      const draft = drafts.get(id);
      drafts.set(id, { ...draft, state: "ready", updatedAt: "2026-12-08T10:02:00.000Z" });
      return "40000000-0000-4000-8000-000000000004";
    },
    async deleteDraft(owner, id, confirmed) {
      calls.push({ method: "deleteDraft", owner, id, confirmed });
      if (owner !== OWNER) throw new OfflineDraftDataError("locked");
      if (!confirmed) throw new OfflineDraftDataError("invalid_payload");
      drafts.delete(id);
      queued.delete(id);
    },
  };
}

function hasDraftCode(code) {
  return (error) => error instanceof OfflineDraftDataError && error.code === code;
}

const SERVER_DATA = {
  tipo_ocorrencia: "perturbacao_sossego",
  gravidade: "media",
  forma_solicitacao: "Diretamente com a ocorrência",
  local_ocorrencia: "Rua de teste",
  data_hora_inicio: "2026-12-08T13:00:00.000Z",
  modo_criacao: "rapido",
  responsavel_id: OWNER,
  apoio_id: OTHER_OWNER,
};

test("schema versionado aceita snapshot parcial cifrável com etapa e rejeita versão ou estrutura desconhecida", () => {
  const payload = createQuickDraftPayload(FORM, 4);
  assert.equal(payload.schemaVersion, 1);
  assert.equal(payload.mode, "rapido");
  assert.equal(payload.step, 4);
  assert.deepEqual(payload.form, FORM);
  assert.deepEqual(payload.envolvidos, []);
  assert.equal(payload.serverData, null);
  assert.deepEqual(parseQuickDraftPayload(payload), payload);

  assert.throws(() => parseQuickDraftPayload({ ...payload, schemaVersion: 2 }), hasDraftCode("unsupported_version"));
  assert.throws(() => parseQuickDraftPayload({ ...payload, form: { ...FORM, relato: 42 } }), hasDraftCode("invalid_payload"));
  assert.throws(() => parseQuickDraftPayload({ ...payload, step: 99 }), hasDraftCode("invalid_payload"));
});

test("gate desativado não consulta nem grava no vault", async () => {
  const vault = createFakeVault();
  const drafts = createOfflineDraftsData(vault, false);
  await assert.rejects(drafts.saveQuickDraft({ ownerProfileId: OWNER, form: FORM, files: [] }), hasDraftCode("feature_disabled"));
  assert.deepEqual(vault.calls, []);
});

test("salvar, listar e retomar usam somente owner desbloqueado e retornam metadados mínimos", async () => {
  const vault = createFakeVault();
  const drafts = createOfflineDraftsData(vault, true);
  const id = await drafts.saveQuickDraft({ ownerProfileId: OWNER, form: FORM, files: [] });
  assert.equal(id, DRAFT_ID);
  assert.deepEqual(await drafts.listQuickDrafts(OWNER), [{
    id: DRAFT_ID,
    mode: "bo_rapido",
    state: "editing",
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:01:00.000Z",
    attachmentCount: 0,
  }]);
  const reopened = await drafts.getQuickDraft(OWNER, id);
  assert.deepEqual(reopened.payload.form, FORM);
  assert.equal(Object.hasOwn(reopened.summary, "payload"), false);
  await assert.rejects(drafts.getQuickDraft(OTHER_OWNER, id), hasDraftCode("locked"));
});

test("retomada recusa modos que não são BO Rápido", async () => {
  const vault = createFakeVault();
  vault.getDraft = async () => ({
    id: DRAFT_ID,
    mode: "bo_completo",
    state: "editing",
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:01:00.000Z",
    attachmentCount: 0,
    payload: {},
    files: [],
  });
  const drafts = createOfflineDraftsData(vault, true);
  await assert.rejects(drafts.getQuickDraft(OWNER, DRAFT_ID), hasDraftCode("not_found"));
});

test("fila exige payload válido, grava projeção server-side e só enfileira por ação explícita", async () => {
  const vault = createFakeVault();
  const drafts = createOfflineDraftsData(vault, true);
  const id = await drafts.saveQuickDraft({ ownerProfileId: OWNER, form: FORM, files: [] });
  const outboxId = await drafts.enqueueQuickDraft(OWNER, id, SERVER_DATA);
  assert.equal(outboxId, "40000000-0000-4000-8000-000000000004");
  const stored = await drafts.getQuickDraft(OWNER, id);
  assert.deepEqual(stored.payload.serverData, SERVER_DATA);
  assert.equal(stored.summary.state, "ready");
  assert.equal(vault.calls.some((call) => call.method === "enqueueDraft"), true);
  await assert.rejects(drafts.enqueueQuickDraft(OWNER, id, { ...SERVER_DATA, gravidade: "" }), hasDraftCode("invalid_payload"));
});

test("listagem filtra BO Rápido e exclusão exige confirmação explícita", async () => {
  const vault = createFakeVault();
  const drafts = createOfflineDraftsData(vault, true);
  await drafts.saveQuickDraft({ ownerProfileId: OWNER, form: FORM, files: [] });
  const all = await vault.listDrafts(OWNER);
  all.push({ id: "50000000-0000-4000-8000-000000000005", mode: "bo_completo", state: "editing", createdAt: "", updatedAt: "", attachmentCount: 2 });
  vault.listDrafts = async () => all;
  assert.equal((await drafts.listQuickDrafts(OWNER)).length, 1);
  await assert.rejects(drafts.deleteQuickDraft(OWNER, DRAFT_ID, false));
  await drafts.deleteQuickDraft(OWNER, DRAFT_ID, true);
  assert.equal(vault.calls.at(-1).confirmed, true);
});

test("BO Completo preserva envolvidos, assinaturas e a mesma chave de replay na retomada", () => {
  const envolvidos = [{ id: "60000000-0000-4000-8000-000000000006", tipo: "vitima", nome_completo: "Pessoa sintética", cpf: null, telefone: null, observacoes: null, assinatura_data_url: "data:image/png;base64,AA==" }];
  const payload = createCompleteDraftPayload(FORM, envolvidos, 6, "70000000-0000-4000-8000-000000000007");
  assert.equal(payload.mode, "completo");
  assert.equal(payload.idempotencyKey, "70000000-0000-4000-8000-000000000007");
  assert.deepEqual(parseCompleteDraftPayload(payload).envolvidos, envolvidos);
  assert.throws(() => parseCompleteDraftPayload({ ...payload, idempotencyKey: "outra-chave" }), hasDraftCode("invalid_payload"));
});
