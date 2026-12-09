import assert from "node:assert/strict";
import test from "node:test";
import { getOccurrenceJourneyCopy } from "./occurrenceJourneyCopy.ts";
import {
  evaluateOccurrenceJourney,
  getNextOccurrenceJourneyStep,
  getOccurrenceJourneySteps,
  isOccurrenceJourneyStepAllowed,
  planQuickToCompleteMigration,
  resolveOfficerOccurrenceDecision,
  startOccurrenceJourney,
  switchNewOccurrenceJourneyMode,
} from "./occurrenceJourneyRules.ts";

const RESPONSIBLE = "11111111-1111-4111-8111-111111111111";
const SUPPORT = "22222222-2222-4222-8222-222222222222";
const PERSON_ID = "33333333-3333-4333-8333-333333333333";

function minimumAnswers(overrides = {}) {
  return {
    forma_solicitacao: "Via CCO",
    tipo_ocorrencia: "outro",
    gravidade: "baixa",
    local: "Rua de teste",
    inicio: "2026-12-09T10:00",
    relato: "x",
    responsavel_id: RESPONSIBLE,
    apoio_id: SUPPORT,
    ...overrides,
  };
}

const stepIds = (mode, answers) => getOccurrenceJourneySteps(mode, answers).map(({ id }) => id);

 test("copy is mode-specific and distinguishes suggestions from the GM's final decision", () => {
  const quick = getOccurrenceJourneyCopy("rapido");
  const complete = getOccurrenceJourneyCopy("completo");
  assert.equal(quick.title, "BO Rápido");
  assert.equal(complete.title, "BO Completo");
  assert.notEqual(quick.steps.relato_curto.question, complete.steps.relato_curto.question);
  assert.equal(quick.steps.detalhar_envolvidos, undefined);
  assert.match(quick.decision.explanation, /GM deve confirmar/);
  assert.match(complete.decision.explanation, /decisão final pertence ao GM/);
  assert.match(complete.steps.detalhar_envolvidos.title, /pessoa envolvida/);
  assert.doesNotMatch(complete.steps.detalhar_envolvidos.title, /^Identificação$/);
});

test("step sequence is deterministic and hides conditional details after an explicit no", () => {
  const unresolved = stepIds("completo", {});
  const resolvedNo = stepIds("completo", {
    tem_envolvidos: false,
    tem_veiculo: false,
    tem_objetos_ou_danos: false,
    tem_encaminhamento: false,
  });
  assert.deepEqual(stepIds("completo", {}), unresolved);
  assert.ok(unresolved.includes("detalhar_envolvidos" ) === false);
  assert.ok(resolvedNo.includes("detalhar_envolvidos") === false);
  assert.ok(resolvedNo.includes("veiculos") === false);
  assert.ok(resolvedNo.includes("objetos_danos") === false);
  assert.ok(resolvedNo.includes("encaminhamento") === false);
  assert.ok(unresolved.includes("natureza"));
  assert.ok(unresolved.includes("revisao"));
  assert.ok(stepIds("rapido", {}).indexOf("relato_curto") < stepIds("rapido", {}).indexOf("quando"));
  assert.ok(unresolved.indexOf("quando") < unresolved.indexOf("relato_curto"));
});

test("yes answers reveal only the relevant detail steps and preserve list data even if the flag is false", () => {
  const conditional = stepIds("completo", {
    tem_envolvidos: true,
    envolvidos: [{ id: PERSON_ID, tipo: "testemunha", nome_completo: "Pessoa de teste" }],
    tem_veiculo: true,
    tem_objetos_ou_danos: true,
    tem_encaminhamento: true,
  });
  assert.ok(conditional.includes("detalhar_envolvidos"));
  assert.ok(conditional.includes("veiculos"));
  assert.ok(conditional.includes("objetos_danos"));
  assert.ok(conditional.includes("encaminhamento"));

  const retained = stepIds("completo", {
    tem_veiculo: false,
    veiculos: [{ placa: "TESTE" }],
  });
  assert.ok(retained.includes("veiculos"));
});

test("BO Rápido never exposes steps rejected by its backend contract", () => {
  for (const forbidden of ["detalhar_envolvidos", "objetos_danos", "encaminhamento"]) {
    assert.equal(isOccurrenceJourneyStepAllowed("rapido", forbidden), false);
  }
  assert.equal(isOccurrenceJourneyStepAllowed("completo", "detalhar_envolvidos"), true);
});

test("explicitly switching the mode for a new BO resets all old-mode answers", () => {
  const previous = {
    mode: "rapido",
    currentStep: "onde",
    answers: minimumAnswers({ relato: "texto que não deve ser herdado" }),
  };
  const switched = switchNewOccurrenceJourneyMode(previous, "completo");
  assert.deepEqual(switched, { mode: "completo", currentStep: "triagem", answers: {} });
  assert.deepEqual(startOccurrenceJourney("rapido"), { mode: "rapido", currentStep: "triagem", answers: {} });
});

test("migration plan from Quick to Complete preserves all answers and signals server persistence is still required", () => {
  const source = {
    mode: "rapido",
    currentStep: "revisao",
    answers: minimumAnswers({
      relato: "x",
      tem_envolvidos: true,
      envolvidos: [{ id: PERSON_ID, tipo: "vitima", nome_completo: "Pessoa de teste" }],
    }),
  };
  const result = planQuickToCompleteMigration(source);
  assert.equal(result.accepted, true);
  if (!result.accepted) return;
  assert.equal(result.state.mode, "completo");
  assert.deepEqual(result.state.answers, source.answers);
  assert.notEqual(result.state.answers, source.answers);
  assert.equal(result.state.currentStep, "relato_curto");
  assert.equal(result.requiresServerModeUpdate, true);
  assert.ok(result.evaluation.missing.some((issue) => issue.code === "relato_minimo"));
  assert.deepEqual(source.answers.relato, "x");
});

test("migration plan rejects attempts to convert a draft that is not Quick", () => {
  const result = planQuickToCompleteMigration({ mode: "completo", currentStep: "natureza", answers: {} });
  assert.deepEqual(result, { accepted: false, reason: "source_mode_must_be_rapido" });
});

test("a suggestion cannot become the saved type unless the GM explicitly confirms a decision", () => {
  const unconfirmed = resolveOfficerOccurrenceDecision({ suggestion: "sugestão", confirmedByOfficer: false });
  assert.equal(unconfirmed.suggestion, "sugestão");
  assert.equal(unconfirmed.confirmedValue, null);
  const accepted = resolveOfficerOccurrenceDecision({
    suggestion: "sugestão automática",
    officerDecision: "tipo escolhido pelo GM",
    confirmedByOfficer: true,
  });
  assert.equal(accepted.confirmedValue, "tipo escolhido pelo GM");
  const changed = resolveOfficerOccurrenceDecision({
    suggestion: "sugestão automática",
    officerDecision: "outra decisão",
    confirmedByOfficer: true,
  });
  assert.equal(changed.confirmedValue, "outra decisão");
  assert.equal(resolveOfficerOccurrenceDecision({ officerDecision: " ", confirmedByOfficer: true }).confirmedValue, null);
});

test("unknown fields or wrong JSON types are rejected by the local contract preflight", () => {
  const extraField = evaluateOccurrenceJourney("rapido", { ...minimumAnswers(), classification: "inventada" });
  assert.equal(extraField.canFinalize, false);
  assert.ok(extraField.missing.some((issue) => issue.code === "payload_invalido"));
  const wrongType = evaluateOccurrenceJourney("rapido", { ...minimumAnswers(), tem_veiculo: "sim" });
  assert.equal(wrongType.canFinalize, false);
  assert.ok(wrongType.missing.some((issue) => issue.code === "payload_invalido"));
});

test("quick minimum can pass locally without an end time, but still requests authoritative server validation", () => {
  const result = evaluateOccurrenceJourney("rapido", minimumAnswers());
  assert.equal(result.canFinalize, true);
  assert.equal(result.requiresComplementation, false);
  assert.equal(result.serverRevalidationRequired, true);
});

test("complete requires a longer factual narrative and an end time", () => {
  const short = evaluateOccurrenceJourney("completo", minimumAnswers({ relato: "123456789" }));
  assert.equal(short.canFinalize, false);
  assert.ok(short.missing.some((issue) => issue.code === "relato_minimo"));
  assert.ok(short.missing.some((issue) => issue.code === "fim"));

  const ready = evaluateOccurrenceJourney("completo", minimumAnswers({
    relato: "1234567890",
    fim: "2026-12-09T10:01",
  }));
  assert.equal(ready.canFinalize, true);
  assert.deepEqual(ready.missing, []);
  assert.deepEqual(ready.pending, []);
});

test("end before start, malformed time, and same responsible/support block finalization", () => {
  const result = evaluateOccurrenceJourney("rapido", minimumAnswers({
    inicio: "2026-12-09T10:00",
    fim: "2026-12-09T09:59",
    apoio_id: RESPONSIBLE,
  }));
  assert.equal(result.canFinalize, false);
  assert.ok(result.missing.some((issue) => issue.code === "fim_anterior_ao_inicio"));
  assert.ok(result.missing.some((issue) => issue.code === "apoio_diferente"));
  assert.equal(evaluateOccurrenceJourney("rapido", minimumAnswers({ inicio: "data inválida" })).missing[0].code, "inicio_formato");
});

test("responses without a normalized destination remain visible and block finalization without being discarded", () => {
  const answers = minimumAnswers({
    tipo_atendimento: "atendimento informado",
    tem_veiculo: true,
    veiculos: [{ placa: "TESTE" }],
    tem_objetos_ou_danos: true,
    objetos_ou_danos: [{ descricao: "objeto sintético" }],
    providencia: "providência registrada",
    anexos: [{ nome: "foto.jpg" }],
  });
  const result = evaluateOccurrenceJourney("rapido", answers);
  assert.equal(result.canFinalize, false);
  assert.equal(result.requiresComplementation, true);
  assert.deepEqual(answers.veiculos, [{ placa: "TESTE" }]);
  assert.deepEqual(answers.anexos, [{ nome: "foto.jpg" }]);
  assert.deepEqual(result.pending.map((issue) => issue.code).sort(), [
    "anexos_pendentes_de_vinculo_privado",
    "objetos_danos_sem_destino_normalizado",
    "providencias_sem_destino_normalizado",
    "tipo_atendimento_sem_destino_normalizado",
    "veiculos_sem_destino_normalizado",
  ]);
});

test("people in Quick are kept as pending and cannot be finalized", () => {
  const result = evaluateOccurrenceJourney("rapido", minimumAnswers({
    tem_envolvidos: true,
    envolvidos: [{ id: PERSON_ID, tipo: "vitima", nome_completo: "Pessoa de teste" }],
  }));
  assert.equal(result.canFinalize, false);
  assert.ok(result.pending.some((issue) => issue.code === "envolvidos_nao_suportados_no_bo_rapido"));
});

test("complete requires a person record when indicated and validates person role and unique identifier", () => {
  const missing = evaluateOccurrenceJourney("completo", minimumAnswers({
    relato: "Relato completo de teste",
    fim: "2026-12-09T10:05",
    tem_envolvidos: true,
  }));
  assert.ok(missing.missing.some((issue) => issue.code === "envolvidos"));

  const duplicate = evaluateOccurrenceJourney("completo", minimumAnswers({
    relato: "Relato completo de teste",
    fim: "2026-12-09T10:05",
    envolvidos: [
      { id: PERSON_ID, tipo: "testemunha", nome_completo: "Pessoa A" },
      { id: PERSON_ID, tipo: "papel inválido", nome_completo: "Pessoa B" },
    ],
  }));
  assert.ok(duplicate.missing.some((issue) => issue.code === "envolvido_id"));
  assert.ok(duplicate.missing.some((issue) => issue.code === "envolvido_tipo"));
});

test("next step uses the same stable visible order and skips steps answered no", () => {
  const answers = {
    tem_envolvidos: false,
    tem_veiculo: false,
    tem_objetos_ou_danos: false,
    tem_encaminhamento: false,
  };
  assert.equal(getNextOccurrenceJourneyStep("completo", "onde", answers), "relato_curto");
  assert.equal(getNextOccurrenceJourneyStep("completo", "revisao", answers), null);
});
