import assert from "node:assert/strict";
import test from "node:test";
import {
  createOccurrenceRetificationsData,
  mapRetificationError,
  OccurrenceRetificationDataError,
} from "./occurrenceRetificationsData.ts";

const IDEMPOTENCY_KEY = "c12a1196-e460-4c93-b5df-144db5ce1d42";
const validInput = (overrides = {}) => ({
  originalOccurrenceId: " occurrence-1 ",
  justification: " Corrigir endereço informado no registro. ",
  fields: { local_ocorrencia: "Praça Central, 10" },
  ...overrides,
});

function fakeClient(handler) {
  const calls = [];
  return {
    calls,
    client: {
      rpc(name, args) {
        calls.push({ name, args });
        return Promise.resolve(handler(name, args));
      },
    },
  };
}

const created = {
  id: "request-1",
  original_occurrence_id: "occurrence-1",
  status: "pending_rectification",
  requested_at: "2026-12-07T10:00:00-03:00",
  version_number: 2,
};

test("solicitação chama a RPC idempotente e projeta somente recibo tipado", async () => {
  const fake = fakeClient(() => ({ data: created, error: null }));
  const data = createOccurrenceRetificationsData(fake.client);
  const result = await data.requestOccurrenceRetification(validInput(), IDEMPOTENCY_KEY);

  assert.deepEqual(fake.calls, [{
    name: "gm_request_occurrence_retification",
    args: {
      p_original_occurrence_id: "occurrence-1",
      p_justification: "Corrigir endereço informado no registro.",
      p_fields: { local_ocorrencia: "Praça Central, 10" },
      p_idempotency_key: IDEMPOTENCY_KEY,
    },
  }]);
  assert.deepEqual(result, {
    id: "request-1",
    originalOccurrenceId: "occurrence-1",
    status: "pending_rectification",
    requestedAt: "2026-12-07T10:00:00-03:00",
    versionNumber: 2,
  });
  assert.equal("involved" in fake.calls[0].args, false);
});

test("payload inválido não chama o RPC", async () => {
  const fake = fakeClient(() => ({ data: created, error: null }));
  const data = createOccurrenceRetificationsData(fake.client);
  await assert.rejects(
    data.requestOccurrenceRetification(validInput({ fields: { estado: "fora da whitelist" } }), IDEMPOTENCY_KEY),
    { name: "OccurrenceRetificationDataError", code: "invalid_payload" },
  );
  assert.equal(fake.calls.length, 0);
});

test("chave idempotente inválida é recusada sem chamada RPC", async () => {
  const fake = fakeClient(() => ({ data: created, error: null }));
  const data = createOccurrenceRetificationsData(fake.client);
  await assert.rejects(data.requestOccurrenceRetification(validInput(), "not-a-uuid"), {
    name: "OccurrenceRetificationDataError", code: "invalid_payload",
  });
  assert.equal(fake.calls.length, 0);
});

test("aprovação e rejeição enviam somente argumentos esperados e projetam recibos mínimos", async () => {
  const fake = fakeClient((name) => ({
    data: name === "gm_approve_occurrence_retification"
      ? { id: "request-1", status: "rectified", cpf_solicitante: "não deve sair" }
      : { id: "request-1", status: "rectification_rejected", motivo_rejeicao: "privado" },
    error: null,
  }));
  const data = createOccurrenceRetificationsData(fake.client);

  assert.deepEqual(await data.approveOccurrenceRetification(" request-1 "), { id: "request-1", status: "rectified" });
  assert.deepEqual(await data.rejectOccurrenceRetification("request-1", "  Dados insuficientes para validar.  "), {
    id: "request-1", status: "rectification_rejected",
  });
  assert.deepEqual(fake.calls, [
    { name: "gm_approve_occurrence_retification", args: { p_retification_id: "request-1" } },
    { name: "gm_reject_occurrence_retification", args: {
      p_retification_id: "request-1", p_reason: "Dados insuficientes para validar.",
    } },
  ]);
});

test("motivo de rejeição curto não chega ao servidor", async () => {
  const fake = fakeClient(() => ({ data: {}, error: null }));
  const data = createOccurrenceRetificationsData(fake.client);
  await assert.rejects(data.rejectOccurrenceRetification("request-1", "curto"), {
    name: "OccurrenceRetificationDataError", code: "invalid_payload",
  });
  assert.equal(fake.calls.length, 0);
});

test("resposta inesperada é recusada sem vazar payload", async () => {
  const fake = fakeClient(() => ({ data: { id: "request-1", status: "pending_rectification", cpf: "sensível" }, error: null }));
  const data = createOccurrenceRetificationsData(fake.client);
  await assert.rejects(data.approveOccurrenceRetification("request-1"), (error) => {
    assert.ok(error instanceof OccurrenceRetificationDataError);
    assert.equal(error.code, "service_unavailable");
    assert.equal(error.message.includes("sensível"), false);
    return true;
  });
});

test("mapa de erro aceita tokens estáveis e é conservador com SQLSTATE genérico", () => {
  assert.equal(mapRetificationError({ code: "P0001", message: "not_eligible" }).code, "not_eligible");
  assert.equal(mapRetificationError({ code: "P0001", message: "erro interno" }).code, "service_unavailable");
  assert.equal(mapRetificationError({ code: "40001", message: "serialization failure" }).code, "service_unavailable");
  assert.equal(mapRetificationError({ code: "23505", message: "already_pending" }).code, "already_pending");
  assert.equal(mapRetificationError({ code: "22023", message: "idempotency_key_reused" }).code, "idempotency_key_reused");
  assert.equal(mapRetificationError({ code: "42501", message: "permission denied" }).code, "not_authorized");
});

test("readiness chama apenas RPC e valida acompanhamento próprio", async () => {
  const fake = fakeClient(() => ({ data: {
    original_occurrence_id: "occurrence-1", can_request: false, reason_code: "already_pending", pending_exists: true,
    my_latest_request: {
      id: "request-1", status: "pending_rectification", requested_at: "2026-12-07T10:00:00",
      version_number: 2, justification: "Corrigir endereço informado no registro.", rejection_reason: null,
    },
  }, error: null }));
  const data = createOccurrenceRetificationsData(fake.client);
  const result = await data.getOccurrenceRetificationReadiness("occurrence-1");
  assert.equal(result.canRequest, false);
  assert.equal(result.reasonCode, "already_pending");
  assert.equal(result.myLatestRequest?.id, "request-1");
  assert.deepEqual(fake.calls[0], {
    name: "gm_occurrence_retification_readiness",
    args: { p_original_occurrence_id: "occurrence-1" },
  });
});

test("lista usa cursor composto e não projeta colunas extras", async () => {
  const fake = fakeClient(() => ({ data: {
    items: [{
      id: "request-1", original_occurrence_id: "occurrence-1", status: "pending_rectification",
      version_number: 2, requested_at: "2026-12-07T10:00:00", requester_name: "Guarda Sintético",
      occurrence_number: "BO-1", temporary_number: null, justification_preview: "Corrigir local",
      decision_at: null, decision_reason: null, cpf: "não deve ser mapeado",
    }],
    has_more: true, next_cursor: { requested_at: "2026-12-07T10:00:00", id: "request-1" },
  }, error: null }));
  const data = createOccurrenceRetificationsData(fake.client);
  const page = await data.listOccurrenceRetifications("pending", 10, {
    requestedAt: "2026-12-06T10:00:00", id: "request-0",
  });
  assert.equal(page.items[0].id, "request-1");
  assert.equal("cpf" in page.items[0], false);
  assert.deepEqual(fake.calls[0], {
    name: "gm_list_occurrence_retifications",
    args: {
      p_bucket: "pending", p_page_size: 10,
      p_cursor_requested_at: "2026-12-06T10:00:00", p_cursor_id: "request-0",
    },
  });
});

test("detalhe valida diff whitelisted e resumo minimizado de envolvidos", async () => {
  const fake = fakeClient(() => ({ data: {
    id: "request-1", original_occurrence_id: "occurrence-1", status: "pending_rectification",
    version_number: 2, requested_at: "2026-12-07T10:00:00", requester_name: "Guarda Sintético",
    justification: "Corrigir endereço informado no registro.", decision_at: null, decider_name: null,
    decision_reason: null, occurrence_number: "BO-1", temporary_number: null,
    diff: [{ campo: "local_ocorrencia", label: "Local da ocorrência", antes: "Rua A", depois: "Rua B" }],
    original_involved: [{ tipo: "vitima", nome_completo: "Pessoa Sintética", cpf: "ignorado" }],
    proposal_involved: [{ tipo: "vitima", nome_completo: "Pessoa Sintética" }],
    versao_original: { senha: "não deve retornar" },
  }, error: null }));
  const data = createOccurrenceRetificationsData(fake.client);
  const detail = await data.getOccurrenceRetificationDetail("request-1");
  assert.deepEqual(detail.diff, [{ field: "local_ocorrencia", before: "Rua A", after: "Rua B" }]);
  assert.deepEqual(detail.originalInvolved, [{ tipo: "vitima", nomeCompleto: "Pessoa Sintética" }]);
  assert.equal("versao_original" in detail, false);
  assert.equal(fake.calls[0].name, "gm_get_occurrence_retification_detail");
});

test("malformação da página falha fechada", async () => {
  const fake = fakeClient(() => ({ data: { items: [], has_more: true, next_cursor: null }, error: null }));
  const data = createOccurrenceRetificationsData(fake.client);
  await assert.rejects(data.listOccurrenceRetifications("history"), {
    name: "OccurrenceRetificationDataError", code: "service_unavailable",
  });
});

test("cliente Supabase ausente falha de forma segura", async () => {
  const data = createOccurrenceRetificationsData(null);
  await assert.rejects(data.approveOccurrenceRetification("request-1"), {
    name: "OccurrenceRetificationDataError", code: "service_unavailable",
  });
});
