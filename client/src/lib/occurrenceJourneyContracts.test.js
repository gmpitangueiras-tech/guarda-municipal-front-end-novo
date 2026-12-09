import assert from "node:assert/strict";
import test from "node:test";
import {
  canStartDraft,
  evaluateJourneyStep,
  nextVisibleStep,
  previousVisibleStep,
  shouldOfferCompleteConversion,
  visibleSteps,
} from "./occurrenceJourneyContracts.ts";
import { modeIntro, questionForStep } from "./occurrenceJourneyCopy.ts";

test("o Rápido começa cedo e mantém uma sequência curta", () => {
  const steps = visibleSteps("rapido", {});
  assert.deepEqual(steps.map((step) => step.id), [
    "triagem", "natureza", "relato_curto", "quando", "onde", "envolvidos", "veiculos", "providencias", "equipe", "anexos", "revisao",
  ]);
  assert.equal(canStartDraft("rapido", { tipo_atendimento: "ocorrencia" }), true);
});

test("o Completo só mostra detalhamento de pessoas quando necessário", () => {
  assert.equal(visibleSteps("completo", {}).some((step) => step.id === "detalhar_envolvidos"), false);
  assert.equal(visibleSteps("completo", { tem_envolvidos: true }).some((step) => step.id === "detalhar_envolvidos"), true);
  assert.equal(nextVisibleStep("completo", "envolvidos", { tem_envolvidos: false }), "veiculos");
  assert.equal(nextVisibleStep("completo", "envolvidos", { tem_envolvidos: true }), "detalhar_envolvidos");
});

test("encaminhamento começa com uma pergunta de triagem explícita", () => {
  assert.equal(visibleSteps("completo", { tem_encaminhamento: false }).some((step) => step.id === "encaminhamento"), true);
  assert.equal(visibleSteps("completo", { tem_encaminhamento: true }).some((step) => step.id === "encaminhamento"), true);
});

test("a validação impede avanço sem resposta essencial", () => {
  const vazio = evaluateJourneyStep("rapido", "relato_curto", {});
  assert.equal(vazio.canContinue, false);
  assert.equal(vazio.errors.relato, "Responda esta pergunta antes de continuar.");

  const curto = evaluateJourneyStep("rapido", "relato_curto", { relato: "ok" });
  assert.equal(curto.canContinue, false);
  assert.equal(curto.errors.relato, "Descreva o fato com pelo menos 10 caracteres.");

  const válido = evaluateJourneyStep("rapido", "relato_curto", { relato: "Atendimento realizado no local informado." });
  assert.equal(válido.canContinue, true);
  assert.equal(válido.nextStepId, "quando");
});

test("a etapa de equipe exige responsável, mas preserva a validação server-side do apoio", () => {
  const result = evaluateJourneyStep("completo", "equipe", { apoio_id: "apoio-1" });
  assert.equal(result.canContinue, false);
  assert.equal(result.errors.responsavel_id, "Escolha o GM responsável pelo atendimento.");

  const complete = evaluateJourneyStep("completo", "equipe", { responsavel_id: "gm-1", apoio_id: "gm-2" });
  assert.equal(complete.canContinue, true);
  assert.equal(complete.nextStepId, "anexos");
});

test("voltar respeita somente as etapas visíveis", () => {
  const answers = { tem_envolvidos: false, tem_encaminhamento: false };
  assert.equal(previousVisibleStep("completo", "veiculos", answers), "envolvidos");
  assert.equal(previousVisibleStep("completo", "equipe", answers), "encaminhamento");
});

test("situações com detalhes oferecem conversão do Rápido para o Completo", () => {
  assert.equal(shouldOfferCompleteConversion({}), false);
  assert.equal(shouldOfferCompleteConversion({ tem_envolvidos: true }), true);
  assert.equal(shouldOfferCompleteConversion({ tem_veiculo: true }), true);
  assert.equal(shouldOfferCompleteConversion({ tem_objetos_ou_danos: true }), true);
  assert.equal(shouldOfferCompleteConversion({ tem_encaminhamento: true }), true);
});

test("a cópia diferencia os modos e mantém perguntas amigáveis", () => {
  assert.notEqual(modeIntro("rapido"), modeIntro("completo"));
  assert.equal(questionForStep({ mode: "rapido", step: "relato_curto" }), "O que aconteceu, em poucas palavras?");
  assert.equal(questionForStep({ mode: "completo", step: "relato_curto" }), "Conte, em ordem, o que foi informado, observado e realizado.");
  assert.equal(questionForStep({ mode: "completo", step: "equipe" }), "Quem foi o GM responsável e quem deu apoio?");
});
