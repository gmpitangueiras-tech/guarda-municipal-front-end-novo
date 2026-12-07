import assert from "node:assert/strict";
import test from "node:test";
import {
  canCreateAnotherRequestAfter,
  EDITABLE_RETIFICATION_FIELDS,
  evaluateDecisionEligibility,
  evaluateRequestEligibility,
  isAllowedRetificationDecisionTransition,
  MIN_REJECTION_REASON_LENGTH,
  RETIFICATION_ERROR_MESSAGES,
  validateRetificationInput,
  validateRetificationRpcInput,
} from "./occurrenceRetificationsDomain.ts";

const occurrence = (overrides = {}) => ({
  id: "occurrence-1",
  originalOccurrenceId: null,
  status: "synced",
  active: true,
  creatorProfileId: "guard-author",
  activeAssignedGuardProfileIds: ["guard-team"],
  ...overrides,
});
const actor = (overrides = {}) => ({ profileId: "guard-author", role: "guarda", active: true, ...overrides });
const request = (overrides = {}) => ({
  id: "request-1",
  originalOccurrenceId: "occurrence-1",
  status: "pending_rectification",
  requestedBy: "guard-author",
  requestedAt: "2026-12-07T10:00:00-03:00",
  justification: "Corrigir endereço informado no registro.",
  versionNumber: 2,
  ...overrides,
});
const validInput = (overrides = {}) => ({
  originalOccurrenceId: "occurrence-1",
  justification: "Corrigir endereço informado no registro.",
  fields: { local_ocorrencia: "Praça Central, 10" },
  involved: [],
  ...overrides,
});

test("whitelist do domínio é a mesma lista contratual aprovada", () => {
  assert.deepEqual(EDITABLE_RETIFICATION_FIELDS, [
    "nome_solicitante", "cpf_solicitante", "rg_solicitante", "telefone_solicitante",
    "endereco_solicitante", "bairro_solicitante", "complemento", "identificacao_adicional",
    "codigo_municipal", "local_ocorrencia", "rodovia", "bairro_ocorrencia", "referencia",
    "observacoes", "codigo_operacional", "tipo_ocorrencia", "sub_tipo_ocorrencia",
    "gravidade", "numero_bo", "orgao_bo", "data_bo",
  ]);
});

test("autor ativo pode pedir retificação de BO sincronizado e ativo", () => {
  assert.equal(evaluateRequestEligibility(actor(), occurrence(), false), null);
});

test("Guarda da equipe ativa pode pedir; Guarda sem vínculo não pode", () => {
  assert.equal(evaluateRequestEligibility(actor({ profileId: "guard-team" }), occurrence(), false), null);
  assert.equal(evaluateRequestEligibility(actor({ profileId: "guard-other" }), occurrence(), false), "not_eligible");
});

test("solicitação é negada a perfis inativos, Supervisor e Administrador", () => {
  assert.equal(evaluateRequestEligibility(actor({ active: false }), occurrence(), false), "not_authorized");
  assert.equal(evaluateRequestEligibility(actor({ role: "supervisor" }), occurrence(), false), "not_authorized");
  assert.equal(evaluateRequestEligibility(actor({ role: "administrador" }), occurrence(), false), "not_authorized");
});

test("BO que não é raiz, não está sincronizado ou está inativo não é elegível", () => {
  assert.equal(evaluateRequestEligibility(actor(), occurrence({ originalOccurrenceId: "root-id" }), false), "not_eligible");
  assert.equal(evaluateRequestEligibility(actor(), occurrence({ status: "draft" }), false), "not_eligible");
  assert.equal(evaluateRequestEligibility(actor(), occurrence({ active: false }), false), "not_eligible");
});

test("não encontra registro e bloqueia um segundo pedido pendente", () => {
  assert.equal(evaluateRequestEligibility(actor(), null, false), "not_found");
  assert.equal(evaluateRequestEligibility(actor(), occurrence(), true), "already_pending");
});

test("pedido válido requer justificativa, campo permitido e envolvidos válidos", () => {
  assert.equal(validateRetificationInput(validInput()), null);
  assert.equal(validateRetificationRpcInput({
    originalOccurrenceId: "occurrence-1",
    justification: "Corrigir endereço informado no registro.",
    fields: { local_ocorrencia: "Praça Central, 10" },
  }), null);
  assert.equal(validateRetificationInput(validInput({ fields: {} })), "invalid_payload");
  assert.equal(validateRetificationInput(validInput({ fields: { status: "rectified" } })), "invalid_payload");
  assert.equal(validateRetificationInput(validInput({ fields: { gravidade: 3 } })), "invalid_payload");
  assert.equal(validateRetificationInput(validInput({ justification: "   curta   " })), "invalid_payload");
  assert.equal(validateRetificationInput(validInput({ originalOccurrenceId: " " })), "invalid_payload");
  assert.equal(validateRetificationInput(validInput({ involved: [{ tipo: "vitima", nome_completo: "  " }] })), "invalid_payload");
  assert.equal(validateRetificationInput(validInput({ fields: null })), "invalid_payload");
  assert.equal(validateRetificationInput(validInput({ involved: [null] })), "invalid_payload");
});

test("decisão requer Supervisor/Admin ativo, pedido pendente e decisor diferente do solicitante", () => {
  assert.equal(evaluateDecisionEligibility({ actor: actor({ profileId: "supervisor-1", role: "supervisor" }), request: request(), decision: "approve" }), null);
  assert.equal(evaluateDecisionEligibility({ actor: actor({ profileId: "admin-1", role: "administrador" }), request: request(), decision: "approve" }), null);
  assert.equal(evaluateDecisionEligibility({ actor: actor(), request: request(), decision: "approve" }), "not_authorized");
  assert.equal(evaluateDecisionEligibility({ actor: actor({ profileId: "supervisor-1", role: "supervisor", active: false }), request: request(), decision: "approve" }), "not_authorized");
  assert.equal(evaluateDecisionEligibility({ actor: actor({ profileId: "guard-author", role: "supervisor" }), request: request(), decision: "approve" }), "not_authorized");
  assert.equal(evaluateDecisionEligibility({ actor: actor({ profileId: "supervisor-1", role: "supervisor" }), request: request({ status: "rectified" }), decision: "approve" }), "not_pending");
  assert.equal(evaluateDecisionEligibility({ actor: actor({ profileId: "supervisor-1", role: "supervisor" }), request: null, decision: "approve" }), "not_found");
});

test("rejeição exige motivo de pelo menos 10 caracteres após trim", () => {
  const reviewer = actor({ profileId: "supervisor-1", role: "supervisor" });
  assert.equal(MIN_REJECTION_REASON_LENGTH, 10);
  assert.equal(evaluateDecisionEligibility({ actor: reviewer, request: request(), decision: "reject", reason: "Motivo suficiente" }), null);
  assert.equal(evaluateDecisionEligibility({ actor: reviewer, request: request(), decision: "reject", reason: "  curto  " }), "invalid_payload");
  assert.equal(evaluateDecisionEligibility({ actor: reviewer, request: request(), decision: "reject", reason: "           " }), "invalid_payload");
});

test("a solicitação só pode transitar de pendente para aprovada ou rejeitada", () => {
  assert.equal(isAllowedRetificationDecisionTransition("pending_rectification", "rectified"), true);
  assert.equal(isAllowedRetificationDecisionTransition("pending_rectification", "rectification_rejected"), true);
  assert.equal(isAllowedRetificationDecisionTransition("rectified", "pending_rectification"), false);
  assert.equal(isAllowedRetificationDecisionTransition("rectification_rejected", "rectified"), false);
  assert.equal(canCreateAnotherRequestAfter("rectification_rejected"), true);
  assert.equal(canCreateAnotherRequestAfter("rectified"), false);
});

test("códigos operacionais têm mensagem segura para a interface", () => {
  for (const code of ["not_authorized", "not_found", "not_eligible", "not_pending", "already_pending", "version_conflict", "idempotency_key_reused", "invalid_payload"]) {
    assert.equal(typeof RETIFICATION_ERROR_MESSAGES[code], "string");
    assert.ok(RETIFICATION_ERROR_MESSAGES[code].length > 0);
  }
});
