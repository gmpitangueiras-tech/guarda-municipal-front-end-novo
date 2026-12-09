import assert from "node:assert/strict";
import test from "node:test";
import {
  canContinueFromStep,
  canFinalize,
  decisionSuggestions,
  finalizationBlockers,
  pendingFields,
  shouldOfferCompleteConversion,
  switchOccurrenceMode,
  visibleStepIds,
} from "./occurrenceJourneyRules.ts";

test("a mesma resposta produz sempre a mesma sequência de etapas", () => {
  const answers = { tem_envolvidos: true, tem_encaminhamento: true };
  assert.deepEqual(visibleStepIds("completo", answers), visibleStepIds("completo", answers));
  assert.deepEqual(visibleStepIds("completo", answers), [
    "triagem", "natureza", "quando", "onde", "relato_curto", "envolvidos", "detalhar_envolvidos", "veiculos", "objetos_danos", "providencias", "encaminhamento", "equipe", "anexos", "revisao",
  ]);
});

test("pendências distinguem bloqueios operacionais", () => {
  const pending = pendingFields("rapido", { tipo_ocorrencia: "furto", gravidade: "baixa", relato: "Relato suficiente para o registro.", inicio: "2026-12-09T10:00", local: "Praça Central", providencia: "Orientação no local", responsavel_id: "gm-1" });
  assert.equal(pending.some((field) => field.key === "apoio_id" && field.blocking), true);
  assert.equal(pending.some((field) => field.key === "tipo_ocorrencia"), false);
  assert.equal(canFinalize("rapido", { tipo_ocorrencia: "furto", gravidade: "baixa", relato: "Relato suficiente para o registro.", inicio: "2026-12-09T10:00", local: "Praça Central", providencia: "Orientação no local", responsavel_id: "gm-1", apoio_id: "gm-2" }), true);
});

test("o Completo exige encerramento e detalhes condicionais somente quando declarados", () => {
  const answers = { tipo_ocorrencia: "furto", gravidade: "media", relato: "Relato completo do atendimento realizado.", inicio: "2026-12-09T10:00", local: "Rua A", providencia: "Encaminhamento realizado", responsavel_id: "gm-1", apoio_id: "gm-2", tem_envolvidos: true };
  assert.equal(finalizationBlockers("completo", answers).some((field) => field.key === "fim"), true);
  assert.equal(finalizationBlockers("completo", { ...answers, fim: "2026-12-09T11:00", envolvidos: [{ nome_completo: "Pessoa", tipo: "vitima" }] }).length, 0);
});

test("as triagens de objetos e encaminhamento exigem confirmação sem apagar detalhes", () => {
  assert.equal(canContinueFromStep("completo", "objetos_danos", {}), false);
  assert.equal(canContinueFromStep("completo", "objetos_danos", { tem_objetos_ou_danos: false }), true);
  assert.equal(canContinueFromStep("completo", "encaminhamento", { tem_encaminhamento: false }), true);
  assert.deepEqual(visibleStepIds("completo", { tem_objetos_ou_danos: false, tem_encaminhamento: false }), visibleStepIds("completo", { tem_objetos_ou_danos: false, tem_encaminhamento: false }));
});

test("a etapa atual bloqueia avanço apenas quando a resposta daquela etapa é inválida", () => {
  assert.equal(canContinueFromStep("rapido", "relato_curto", { relato: "curto" }), false);
  assert.equal(canContinueFromStep("rapido", "relato_curto", { relato: "Relato com informação suficiente." }), true);
  assert.equal(canContinueFromStep("rapido", "anexos", {}), true);
});

test("sugestões de natureza são sugestões e nunca decisão automática", () => {
  const suggestions = decisionSuggestions({ tem_veiculo: true, tem_objetos_ou_danos: true });
  assert.equal(suggestions.length, 2);
  assert.equal(suggestions.every((item) => item.requiresConfirmation), true);
  assert.equal(suggestions[0].value, "acidente");
});

test("trocar para Completo reaproveita respostas sem misturar estado", () => {
  const result = switchOccurrenceMode("rapido", "completo", { tipo_ocorrencia: "furto", relato: "Registro inicial." }, true);
  assert.deepEqual(result.answers, { tipo_ocorrencia: "furto", relato: "Registro inicial." });
  assert.deepEqual(result.removedKeys, []);
  assert.equal(result.requiresConfirmation, true);
});

test("trocar para Rápido remove somente respostas exclusivas do Completo e avisa", () => {
  const result = switchOccurrenceMode("completo", "rapido", { tipo_ocorrencia: "furto", objetos_ou_danos: "Porta danificada", encaminhamento: "Delegacia" }, false);
  assert.deepEqual(result.answers, { tipo_ocorrencia: "furto" });
  assert.deepEqual(result.removedKeys, ["objetos_ou_danos", "encaminhamento"]);
  assert.equal(result.requiresConfirmation, true);
  assert.match(result.warning, /boletim rápido/i);
});

test("conversão é oferecida quando a situação tem detalhes além do Rápido", () => {
  assert.equal(shouldOfferCompleteConversion({}), false);
  assert.equal(shouldOfferCompleteConversion({ tem_veiculo: true }), true);
  assert.equal(shouldOfferCompleteConversion({ encaminhamento: "Hospital" }), true);
});
