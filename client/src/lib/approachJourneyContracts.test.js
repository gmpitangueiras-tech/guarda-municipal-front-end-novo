import assert from "node:assert/strict";
import test from "node:test";
import {
  canSearchJourney,
  continueMessage,
  historyMessage,
  loadApproachHistory,
  mapHistorySummary,
  mapIdentitySuggestions,
  noHistoryMessage,
  normalizeJourneyQuery,
  searchApproachIdentity,
  startApproachDraft,
} from "./approachJourneyContracts.ts";

test("normaliza consulta e só libera busca a partir de três caracteres úteis", () => {
  assert.equal(normalizeJourneyQuery("  João   da Silva  "), "Joao da Silva");
  assert.equal(canSearchJourney("  ab "), false);
  assert.equal(canSearchJourney(" ábc "), true);
});

test("mapeia sugestões de pessoa e veículo sem misturar os contextos", () => {
  const result = mapIdentitySuggestions([
    { context: "pessoa", id: "p1", nome: "Maria", cpf: "123", data_nascimento: "1987-05-14", total_abordagens: "2", total_ocorrencias: 1 },
    { context: "veiculo", id: "v1", placa: "abc1d23", marca_modelo: "Fiat Uno", cor: "Prata", condutor_nome: "João", total_abordagens: 3, total_ocorrencias: 0 },
    { context: "invalido", id: "x" },
  ]);
  assert.deepEqual(result, [
    { context: "pessoa", id: "p1", nome: "Maria", cpf: "123", rg: null, dataNascimento: "1987-05-14", totalAbordagens: 2, totalOcorrencias: 1 },
    { context: "veiculo", id: "v1", placa: "ABC1D23", marcaModelo: "Fiat Uno", cor: "Prata", condutorNome: "João", totalAbordagens: 3, totalOcorrencias: 0 },
  ]);
});

test("frases sem histórico distinguem pessoa e veículo", () => {
  assert.equal(noHistoryMessage("pessoa"), "Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para esta pessoa.");
  assert.equal(noHistoryMessage("veiculo"), "Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para este veículo.");
  assert.equal(continueMessage("pessoa"), "Você deseja iniciar uma nova abordagem desta pessoa?");
});

test("frases de histórico informam categorias e quantidades", () => {
  assert.equal(historyMessage("pessoa", { abordagens: 1, ocorrencias: 0 }), "Encontramos 1 abordagem anterior para esta pessoa.");
  assert.equal(historyMessage("veiculo", { abordagens: 2, ocorrencias: 1 }), "Encontramos informações anteriores para este veículo. Há 2 abordagens e 1 boletim de ocorrência relacionados.");
  assert.equal(historyMessage("veiculo", { abordagens: 0, ocorrencias: 0 }), noHistoryMessage("veiculo"));
});

test("normaliza o resumo da capivara e preserva paginação", () => {
  const result = mapHistorySummary({ context: "pessoa", totals: { abordagens: "2", ocorrencias: 1 }, limit: 20, offset: 0, has_more: true, items: [{ kind: "abordagem", id: "a1", occurred_at: "2026-12-08T10:00:00Z", location: "Praça", title: "Averiguação", situation: "ativa", linked_occurrence_id: null }] });
  assert.equal(result.context, "pessoa");
  assert.deepEqual(result.totals, { abordagens: 2, ocorrencias: 1 });
  assert.equal(result.items[0].linkedOccurrenceId, null);
  assert.equal(result.hasMore, true);
});

test("não chama a RPC de busca abaixo do limiar", async () => {
  let calls = 0;
  const result = await searchApproachIdentity(async () => { calls += 1; return { data: [], error: null }; }, "ab");
  assert.deepEqual(result, []);
  assert.equal(calls, 0);
});

test("adaptadores enviam somente os contratos aprovados e tratam idempotência", async () => {
  const calls = [];
  const call = async (name, args) => {
    calls.push({ name, args });
    if (name === "gm_approach_identity_search") return { data: [{ context: "pessoa", id: "p1", nome: "Ana", total_abordagens: 0, total_ocorrencias: 0 }], error: null };
    if (name === "gm_approach_history_summary") return { data: { context: "pessoa", totals: { abordagens: 0, ocorrencias: 0 }, items: [], limit: 20, offset: 0, has_more: false }, error: null };
    return { data: { approach_id: "a1", tipo: "pessoas", status: "replayed" }, error: null };
  };
  await searchApproachIdentity(call, " Ana ");
  await loadApproachHistory(call, "pessoa", "p1");
  const draft = await startApproachDraft(call, "pessoa", { nome: "Ana" }, "key-1");
  assert.equal(draft.status, "replayed");
  assert.deepEqual(calls.map((item) => item.name), ["gm_approach_identity_search", "gm_approach_history_summary", "gm_start_approach_draft"]);
  assert.equal(calls[2].args.p_idempotency_key, "key-1");
});
