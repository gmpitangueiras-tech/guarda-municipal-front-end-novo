import { getOccurrenceJourneyIssueText } from "./occurrenceJourneyCopy.ts";
import {
  OCCURRENCE_JOURNEY_MODES,
  OCCURRENCE_PERSON_ROLES,
  OCCURRENCE_REQUEST_SOURCES,
  OCCURRENCE_SEVERITIES,
  type OccurrenceJourneyAnswers,
  type OccurrenceJourneyEvaluation,
  type OccurrenceJourneyIssue,
  type OccurrenceJourneyIssueCode,
  type OccurrenceJourneyMode,
  type OccurrenceJourneyState,
  type OccurrenceJourneyStepId,
} from "./occurrenceJourneyContracts.ts";

export type OccurrenceJourneyStep = {
  id: OccurrenceJourneyStepId;
  answerKeys: readonly (keyof OccurrenceJourneyAnswers)[];
};

const RAPID_STEPS: readonly OccurrenceJourneyStep[] = [
  { id: "triagem", answerKeys: ["forma_solicitacao", "tipo_atendimento"] },
  { id: "natureza", answerKeys: ["tipo_ocorrencia", "gravidade"] },
  { id: "relato_curto", answerKeys: ["relato"] },
  { id: "quando", answerKeys: ["inicio", "fim"] },
  { id: "onde", answerKeys: ["local", "bairro", "referencia"] },
  { id: "envolvidos", answerKeys: ["tem_envolvidos", "envolvidos"] },
  { id: "veiculos", answerKeys: ["tem_veiculo", "veiculos"] },
  { id: "providencias", answerKeys: ["providencia"] },
  { id: "equipe", answerKeys: ["responsavel_id", "apoio_id"] },
  { id: "anexos", answerKeys: ["anexos"] },
  { id: "revisao", answerKeys: [] },
];

const COMPLETE_STEPS: readonly OccurrenceJourneyStep[] = [
  { id: "triagem", answerKeys: ["forma_solicitacao", "tipo_atendimento"] },
  { id: "natureza", answerKeys: ["tipo_ocorrencia", "gravidade"] },
  { id: "quando", answerKeys: ["inicio", "fim"] },
  { id: "onde", answerKeys: ["local", "bairro", "referencia"] },
  { id: "relato_curto", answerKeys: ["relato"] },
  { id: "envolvidos", answerKeys: ["tem_envolvidos", "envolvidos"] },
  { id: "detalhar_envolvidos", answerKeys: ["envolvidos"] },
  { id: "veiculos", answerKeys: ["tem_veiculo", "veiculos"] },
  { id: "objetos_danos", answerKeys: ["tem_objetos_ou_danos", "objetos_ou_danos"] },
  { id: "providencias", answerKeys: ["providencia"] },
  { id: "encaminhamento", answerKeys: ["tem_encaminhamento", "encaminhamento", "orgao_encaminhado"] },
  { id: "equipe", answerKeys: ["responsavel_id", "apoio_id"] },
  { id: "anexos", answerKeys: ["anexos"] },
  { id: "revisao", answerKeys: [] },
];

const VALID_SOURCE = new Set<string>(OCCURRENCE_REQUEST_SOURCES);
const VALID_SEVERITY = new Set<string>(OCCURRENCE_SEVERITIES);
const VALID_PERSON_ROLE = new Set<string>(OCCURRENCE_PERSON_ROLES);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERSON_KEYS = new Set(["id", "tipo", "nome_completo", "cpf", "telefone", "observacoes"]);
const STRING_ANSWER_KEYS = new Set([
  "tipo_atendimento", "forma_solicitacao", "tipo_ocorrencia", "gravidade", "relato",
  "inicio", "fim", "local", "bairro", "referencia", "providencia", "encaminhamento",
  "orgao_encaminhado", "responsavel_id", "apoio_id",
]);
const BOOLEAN_ANSWER_KEYS = new Set(["tem_envolvidos", "tem_veiculo", "tem_objetos_ou_danos", "tem_encaminhamento"]);
const ARRAY_ANSWER_KEYS = new Set(["envolvidos", "veiculos", "objetos_ou_danos", "anexos"]);
const ALLOWED_ANSWER_KEYS = new Set([
  ...STRING_ANSWER_KEYS, ...BOOLEAN_ANSWER_KEYS, ...ARRAY_ANSWER_KEYS,
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function arrayOrEmpty(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

function isValidAnswersEnvelope(answers: Record<string, unknown>): boolean {
  for (const [key, value] of Object.entries(answers)) {
    if (!ALLOWED_ANSWER_KEYS.has(key)) return false;
    if (STRING_ANSWER_KEYS.has(key) && value != null && typeof value !== "string") return false;
    if (BOOLEAN_ANSWER_KEYS.has(key) && value != null && typeof value !== "boolean") return false;
    if (ARRAY_ANSWER_KEYS.has(key) && value != null && (!Array.isArray(value) || value.some((item) => !isRecord(item)))) return false;
  }
  return true;
}

function hasPeople(answers: OccurrenceJourneyAnswers): boolean {
  return answers.tem_envolvidos === true || arrayOrEmpty(answers.envolvidos).length > 0;
}

function isUnansweredOrYes(answer: boolean | null | undefined, hasStoredData: boolean): boolean {
  return answer !== false || hasStoredData;
}

/** Lista ordenada de forma determinística; não consulta DOM, rede ou Supabase. */
export function getOccurrenceJourneySteps(
  mode: OccurrenceJourneyMode,
  answers: OccurrenceJourneyAnswers,
): readonly OccurrenceJourneyStep[] {
  const definitions = mode === "rapido" ? RAPID_STEPS : COMPLETE_STEPS;
  return definitions.filter(({ id }) => {
    switch (id) {
      case "envolvidos":
        return isUnansweredOrYes(answers.tem_envolvidos, arrayOrEmpty(answers.envolvidos).length > 0);
      case "detalhar_envolvidos":
        return hasPeople(answers);
      case "veiculos":
        return isUnansweredOrYes(answers.tem_veiculo, arrayOrEmpty(answers.veiculos).length > 0);
      case "objetos_danos":
        return isUnansweredOrYes(answers.tem_objetos_ou_danos, arrayOrEmpty(answers.objetos_ou_danos).length > 0);
      case "encaminhamento":
        return isUnansweredOrYes(
          answers.tem_encaminhamento,
          nonEmpty(answers.encaminhamento) || nonEmpty(answers.orgao_encaminhado),
        );
      default:
        return true;
    }
  });
}

/** O quick nunca oferece steps recusados pela validação de step_id do backend. */
export function isOccurrenceJourneyStepAllowed(mode: OccurrenceJourneyMode, stepId: OccurrenceJourneyStepId): boolean {
  const definitions = mode === "rapido" ? RAPID_STEPS : COMPLETE_STEPS;
  return definitions.some((step) => step.id === stepId);
}

/** Iniciar/trocar o modo de um formulário novo sempre começa sem respostas herdadas. */
export function startOccurrenceJourney(mode: OccurrenceJourneyMode): OccurrenceJourneyState {
  return { mode, currentStep: "triagem", answers: {} };
}

export function switchNewOccurrenceJourneyMode(
  _previous: OccurrenceJourneyState,
  nextMode: OccurrenceJourneyMode,
): OccurrenceJourneyState {
  return startOccurrenceJourney(nextMode);
}

function addIssue(
  target: OccurrenceJourneyIssue[],
  mode: OccurrenceJourneyMode,
  code: OccurrenceJourneyIssueCode,
  stepId: OccurrenceJourneyStepId,
): void {
  if (target.some((issue) => issue.code === code)) return;
  target.push({ code, stepId, message: getOccurrenceJourneyIssueText(mode, code) });
}

function parseLocalTimestamp(value: unknown): number | null {
  if (!nonEmpty(value)) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?)?$/.exec(value.trim());
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText = "0", minuteText = "0", secondText = "0", fractionText = "0"] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const millisecond = Number(fractionText.padEnd(3, "0").slice(0, 3));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth || hour > 23 || minute > 59 || second > 59) return null;
  return Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
}

function issueStepForCode(code: OccurrenceJourneyIssueCode): OccurrenceJourneyStepId {
  switch (code) {
    case "forma_solicitacao":
    case "tipo_atendimento_sem_destino_normalizado":
      return "triagem";
    case "tipo_ocorrencia":
    case "gravidade":
      return "natureza";
    case "relato":
    case "relato_minimo":
      return "relato_curto";
    case "inicio":
    case "inicio_formato":
    case "fim":
    case "fim_formato":
    case "fim_anterior_ao_inicio":
      return "quando";
    case "local":
      return "onde";
    case "envolvidos_nao_suportados_no_bo_rapido":
    case "envolvidos":
    case "envolvidos_formato_invalido":
    case "envolvidos_limite":
    case "envolvido_formato":
    case "envolvido_campos_sem_destino_normalizado":
    case "envolvido_id":
    case "envolvido_tipo":
    case "envolvido_nome":
    case "envolvido_cpf":
    case "envolvido_telefone":
      return "detalhar_envolvidos";
    case "veiculos_sem_destino_normalizado":
      return "veiculos";
    case "objetos_danos_sem_destino_normalizado":
      return "objetos_danos";
    case "providencias_sem_destino_normalizado":
      return "providencias";
    case "anexos_pendentes_de_vinculo_privado":
      return "anexos";
    case "responsavel_uuid":
    case "apoio_uuid":
    case "apoio_diferente":
      return "equipe";
    case "payload_invalido":
      return "triagem";
  }
}

function evaluatePersonAnswers(
  mode: OccurrenceJourneyMode,
  answers: OccurrenceJourneyAnswers,
  missing: OccurrenceJourneyIssue[],
  pending: OccurrenceJourneyIssue[],
): void {
  const rawList = answers.envolvidos as unknown;
  const list = Array.isArray(rawList) ? rawList : null;
  if (rawList != null && list === null) {
    addIssue(missing, mode, "envolvidos_formato_invalido", "envolvidos");
    return;
  }
  if (mode === "rapido" && (answers.tem_envolvidos === true || (list?.length ?? 0) > 0)) {
    addIssue(pending, mode, "envolvidos_nao_suportados_no_bo_rapido", "envolvidos");
    return;
  }
  if (mode !== "completo") return;
  if (answers.tem_envolvidos === true && (!list || list.length === 0)) {
    addIssue(missing, mode, "envolvidos", "detalhar_envolvidos");
  }
  if (!list) return;
  if (list.length > 100) addIssue(missing, mode, "envolvidos_limite", "detalhar_envolvidos");

  const seen = new Set<string>();
  for (const value of list) {
    if (!isRecord(value)) {
      addIssue(missing, mode, "envolvido_formato", "detalhar_envolvidos");
      continue;
    }
    if (Object.keys(value).some((key) => !PERSON_KEYS.has(key))) {
      addIssue(pending, mode, "envolvido_campos_sem_destino_normalizado", "detalhar_envolvidos");
    }
    const id = typeof value.id === "string" ? value.id.trim() : "";
    const normalizedId = id.toLowerCase();
    if (!UUID_PATTERN.test(id) || seen.has(normalizedId)) {
      addIssue(missing, mode, "envolvido_id", "detalhar_envolvidos");
    } else {
      seen.add(normalizedId);
    }
    if (typeof value.tipo !== "string" || !VALID_PERSON_ROLE.has(value.tipo.trim().toLowerCase())) {
      addIssue(missing, mode, "envolvido_tipo", "detalhar_envolvidos");
    }
    const name = typeof value.nome_completo === "string" ? value.nome_completo.trim().replace(/\s+/g, " ") : "";
    if (!name || name.length > 255) addIssue(missing, mode, "envolvido_nome", "detalhar_envolvidos");
    if (typeof value.cpf === "string" && value.cpf.length > 14) addIssue(missing, mode, "envolvido_cpf", "detalhar_envolvidos");
    if (typeof value.telefone === "string" && value.telefone.length > 20) addIssue(missing, mode, "envolvido_telefone", "detalhar_envolvidos");
  }
}

/** Pré-validação determinística. A RPC valida novamente dados, perfil ativo e permissões. */
export function evaluateOccurrenceJourney(
  mode: OccurrenceJourneyMode,
  answers: OccurrenceJourneyAnswers,
): OccurrenceJourneyEvaluation {
  const missing: OccurrenceJourneyIssue[] = [];
  const pending: OccurrenceJourneyIssue[] = [];

  if (!OCCURRENCE_JOURNEY_MODES.includes(mode) || !isRecord(answers) || !isValidAnswersEnvelope(answers)) {
    addIssue(missing, "rapido", "payload_invalido", "triagem");
    return { missing, pending, requiresComplementation: true, canFinalize: false, serverRevalidationRequired: true };
  }

  if (!nonEmpty(answers.forma_solicitacao) || !VALID_SOURCE.has(answers.forma_solicitacao.trim())) {
    addIssue(missing, mode, "forma_solicitacao", "triagem");
  }
  if (!nonEmpty(answers.tipo_ocorrencia)) addIssue(missing, mode, "tipo_ocorrencia", "natureza");
  if (!nonEmpty(answers.gravidade) || !VALID_SEVERITY.has(answers.gravidade.trim())) {
    addIssue(missing, mode, "gravidade", "natureza");
  }
  if (!nonEmpty(answers.local)) addIssue(missing, mode, "local", "onde");
  if (!nonEmpty(answers.relato)) addIssue(missing, mode, "relato", "relato_curto");
  else if (mode === "completo" && answers.relato.trim().length < 10) {
    addIssue(missing, mode, "relato_minimo", "relato_curto");
  }

  const start = parseLocalTimestamp(answers.inicio);
  if (!nonEmpty(answers.inicio)) addIssue(missing, mode, "inicio", "quando");
  else if (start === null) addIssue(missing, mode, "inicio_formato", "quando");

  const finish = parseLocalTimestamp(answers.fim);
  if (mode === "completo" && !nonEmpty(answers.fim)) addIssue(missing, mode, "fim", "quando");
  else if (nonEmpty(answers.fim) && finish === null) addIssue(missing, mode, "fim_formato", "quando");
  if (start !== null && finish !== null && finish < start) {
    addIssue(missing, mode, "fim_anterior_ao_inicio", "quando");
  }

  if (!nonEmpty(answers.responsavel_id) || !UUID_PATTERN.test(answers.responsavel_id.trim())) {
    addIssue(missing, mode, "responsavel_uuid", "equipe");
  }
  if (!nonEmpty(answers.apoio_id) || !UUID_PATTERN.test(answers.apoio_id.trim())) {
    addIssue(missing, mode, "apoio_uuid", "equipe");
  } else if (nonEmpty(answers.responsavel_id) && answers.responsavel_id.trim().toLowerCase() === answers.apoio_id.trim().toLowerCase()) {
    addIssue(missing, mode, "apoio_diferente", "equipe");
  }

  if (nonEmpty(answers.tipo_atendimento)) {
    addIssue(pending, mode, "tipo_atendimento_sem_destino_normalizado", "triagem");
  }
  if (answers.tem_veiculo === true || arrayOrEmpty(answers.veiculos).length > 0) {
    addIssue(pending, mode, "veiculos_sem_destino_normalizado", "veiculos");
  }
  if (answers.tem_objetos_ou_danos === true || arrayOrEmpty(answers.objetos_ou_danos).length > 0) {
    addIssue(pending, mode, "objetos_danos_sem_destino_normalizado", "objetos_danos");
  }
  if (
    answers.tem_encaminhamento === true || nonEmpty(answers.encaminhamento) ||
    nonEmpty(answers.orgao_encaminhado) || nonEmpty(answers.providencia)
  ) {
    addIssue(pending, mode, "providencias_sem_destino_normalizado", "providencias");
  }
  if (arrayOrEmpty(answers.anexos).length > 0) {
    addIssue(pending, mode, "anexos_pendentes_de_vinculo_privado", "anexos");
  }
  evaluatePersonAnswers(mode, answers, missing, pending);

  const blocked = missing.length > 0 || pending.length > 0;
  return {
    missing,
    pending,
    requiresComplementation: blocked,
    canFinalize: !blocked,
    serverRevalidationRequired: true,
  };
}

function firstIssueStep(evaluation: OccurrenceJourneyEvaluation): OccurrenceJourneyStepId | null {
  const issue = [...evaluation.missing, ...evaluation.pending][0];
  return issue?.stepId ?? null;
}

/**
 * Produz um plano de conversão local e explícito. A migration preserva respostas;
 * a persistência do modo depende de uma RPC de conversão que ainda não existe.
 */
export function planQuickToCompleteMigration(
  state: OccurrenceJourneyState,
):
  | { accepted: false; reason: "source_mode_must_be_rapido" }
  | {
      accepted: true;
      state: OccurrenceJourneyState;
      preservedAnswerKeys: readonly string[];
      evaluation: OccurrenceJourneyEvaluation;
      requiresServerModeUpdate: true;
    } {
  if (state.mode !== "rapido") return { accepted: false, reason: "source_mode_must_be_rapido" };
  const answers = structuredClone(state.answers);
  const evaluation = evaluateOccurrenceJourney("completo", answers);
  const firstStep = firstIssueStep(evaluation);
  const currentStep = firstStep && isOccurrenceJourneyStepAllowed("completo", firstStep) ? firstStep : "revisao";
  return {
    accepted: true,
    state: { mode: "completo", currentStep, answers },
    preservedAnswerKeys: Object.keys(answers),
    evaluation,
    requiresServerModeUpdate: true,
  };
}

export type OfficerDecisionInput = {
  suggestion?: string | null;
  officerDecision?: string | null;
  confirmedByOfficer: boolean;
};

export type OfficerDecisionResolution = {
  suggestion: string | null;
  confirmedByOfficer: boolean;
  /** Somente esta decisão pode alimentar `tipo_ocorrencia`; sugestão não é fallback. */
  confirmedValue: string | null;
};

export function resolveOfficerOccurrenceDecision(input: OfficerDecisionInput): OfficerDecisionResolution {
  const suggestion = nonEmpty(input.suggestion) ? input.suggestion.trim() : null;
  const officerDecision = nonEmpty(input.officerDecision) ? input.officerDecision.trim() : null;
  const confirmedByOfficer = input.confirmedByOfficer && officerDecision !== null;
  return {
    suggestion,
    confirmedByOfficer,
    confirmedValue: confirmedByOfficer ? officerDecision : null,
  };
}

/** Passo seguinte pela ordem estável, desconsiderando fases ocultadas pelas respostas. */
export function getNextOccurrenceJourneyStep(
  mode: OccurrenceJourneyMode,
  currentStep: OccurrenceJourneyStepId,
  answers: OccurrenceJourneyAnswers,
): OccurrenceJourneyStepId | null {
  const all = mode === "rapido" ? RAPID_STEPS : COMPLETE_STEPS;
  const currentIndex = all.findIndex((step) => step.id === currentStep);
  if (currentIndex < 0) return null;
  const visible = new Set(getOccurrenceJourneySteps(mode, answers).map((step) => step.id));
  return all.slice(currentIndex + 1).find((step) => visible.has(step.id))?.id ?? null;
}
