import assert from "node:assert/strict";
import test from "node:test";
import { historyActionLabel, historySummaryText, questionForField } from "./approachJourneyCopy.ts";
import { createApproachIdentitySearch } from "./approachJourneySearch.ts";
import { allowedDraftFields } from "./approachJourneyApi.ts";
import { createApproachDraftAutosave } from "./approachDraft.ts";

test("cópia da Fase 2 mantém contexto explícito e perguntas por campo", () => {
  assert.equal(historyActionLabel(), "Puxar a capivara completa");
  assert.equal(questionForField("pessoa", "motivo"), "Qual é o motivo da abordagem?");
  assert.equal(questionForField("veiculo", "placa"), "Qual é a placa do veículo?");
  assert.equal(historySummaryText("veiculo", { totals: { abordagens: 2, ocorrencias: 0 } }), "Encontramos 2 abordagens anteriores para este veículo.");
});

test("busca incremental espera o debounce e não consulta abaixo de três caracteres", async () => {
  let calls = 0;
  const searcher = createApproachIdentitySearch({ delayMs: 0, execute: async (query) => { calls += 1; return [{ context: "pessoa", id: query, nome: "Ana", cpf: null, rg: null, dataNascimento: null, totalAbordagens: 0, totalOcorrencias: 0 }]; } });
  assert.deepEqual(await searcher.search("ab"), []);
  assert.equal(calls, 0);
  const result = await searcher.search("Ana");
  assert.equal(calls, 1);
  assert.equal(result[0].context, "pessoa");
});

test("resposta antiga é descartada quando uma consulta mais nova começa", async () => {
  let resolveFirst;
  const first = new Promise((resolve) => { resolveFirst = resolve; });
  const searcher = createApproachIdentitySearch({ delayMs: 0, execute: async (query) => query === "Ana" ? first : [{ context: "veiculo", id: "v1", placa: "ABC1D23", marcaModelo: null, cor: null, condutorNome: null, totalAbordagens: 0, totalOcorrencias: 0 }] });
  const oldResult = searcher.search("Ana");
  await new Promise((resolve) => setTimeout(resolve, 1));
  const newResult = searcher.search("ABC");
  resolveFirst([{ context: "pessoa", id: "p1", nome: "Ana", cpf: null, rg: null, dataNascimento: null, totalAbordagens: 0, totalOcorrencias: 0 }]);
  assert.deepEqual(await newResult, [{ context: "veiculo", id: "v1", placa: "ABC1D23", marcaModelo: null, cor: null, condutorNome: null, totalAbordagens: 0, totalOcorrencias: 0 }]);
  assert.deepEqual(await oldResult, []);
});

test("cancelar a busca abaixo de três caracteres invalida uma resposta em andamento", async () => {
  let resolveSearch;
  const searcher = createApproachIdentitySearch({ delayMs: 0, execute: async () => new Promise((resolve) => { resolveSearch = resolve; }) });
  const pending = searcher.search("Ana");
  await new Promise((resolve) => setTimeout(resolve, 1));
  const cleared = searcher.search("an");
  resolveSearch([{ context: "pessoa", id: "p1", nome: "Ana", cpf: null, rg: null, dataNascimento: null, totalAbordagens: 1, totalOcorrencias: 0 }]);
  assert.deepEqual(await cleared, []);
  assert.deepEqual(await pending, []);
});

test("autosave aceita somente campos da jornada e nunca autoridade ou estado", () => {
  assert.deepEqual(allowedDraftFields({ motivo: "Rotina", criado_por: "nao-permitido", status_abordagem: "finalizada", nome: "Ana", atualizado_em: "nao-permitido" }), { motivo: "Rotina", nome: "Ana" });
});

test("autosave junta respostas próximas em uma única gravação", async () => {
  const saved = [];
  const autosave = createApproachDraftAutosave({ delayMs: 0, save: async (fields) => { saved.push(fields); return { id: "a1", atualizadoEm: "agora" }; } });
  const first = autosave.schedule({ motivo: "Rotina" });
  const second = autosave.schedule({ local_abordagem: "Praça" });
  const [one, two] = await Promise.all([first, second]);
  assert.equal(one.id, "a1");
  assert.equal(two.atualizadoEm, "agora");
  assert.deepEqual(saved, [{ motivo: "Rotina", local_abordagem: "Praça" }]);
});
