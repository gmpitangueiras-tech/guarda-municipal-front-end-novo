import type {
  OccurrenceAnswerKey,
  OccurrenceAnswers,
  OccurrenceDraftStartResult,
  OccurrenceJourneyStatus,
  OccurrenceMode,
  OccurrenceStepId,
} from "./occurrenceJourneyContracts.ts";

export type OccurrenceJourneyRpcCaller = (
  name: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;

export type OccurrenceJourneyDraft = {
  draftId: string;
  occurrenceId: string | null;
  mode: OccurrenceMode;
  currentStep: OccurrenceStepId;
  version: number;
  status: OccurrenceJourneyStatus;
  answers: OccurrenceAnswers;
  createdAt: string | null;
  updatedAt: string | null;
  finishedAt: string | null;
  replayed?: boolean;
};

export type OccurrenceJourneySaveResult = Pick<OccurrenceJourneyDraft, "draftId" | "occurrenceId" | "mode" | "currentStep" | "version" | "status"> & { updatedAt: string | null };

export type OccurrenceJourneyReadyResult = {
  draftId: string;
  status: OccurrenceJourneyStatus;
  ready: boolean;
  missing: string[];
  version: number;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function requiredText(value: unknown, field: string): string {
  const parsed = text(value);
  if (!parsed) throw new Error(`O servidor retornou um draft sem ${field}.`);
  return parsed;
}

function nonNegativeInteger(value: unknown, field: string): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`O servidor retornou ${field} inválido.`);
  return parsed;
}

function mode(value: unknown): OccurrenceMode {
  if (value === "rapido" || value === "completo") return value;
  throw new Error("O servidor retornou um modo de boletim inválido.");
}

function step(value: unknown): OccurrenceStepId {
  const allowed: OccurrenceStepId[] = ["triagem", "natureza", "relato_curto", "quando", "onde", "envolvidos", "detalhar_envolvidos", "veiculos", "objetos_danos", "providencias", "encaminhamento", "equipe", "anexos", "revisao"];
  if (typeof value === "string" && allowed.includes(value as OccurrenceStepId)) return value as OccurrenceStepId;
  throw new Error("O servidor retornou uma etapa de jornada inválida.");
}

function status(value: unknown): OccurrenceJourneyStatus {
  if (value === "rascunho" || value === "pronto_para_revisao" || value === "finalizado" || value === "cancelado" || value === "retificado") return value;
  throw new Error("O servidor retornou um status de jornada inválido.");
}

function answers(value: unknown): OccurrenceAnswers {
  return record(value) as OccurrenceAnswers;
}

function errorMessage(error: { message?: string; code?: string } | null, fallback: string): Error {
  const errorWithCode = new Error(error?.message || fallback);
  if (error?.code) errorWithCode.name = error.code;
  return errorWithCode;
}

function parseDraft(payload: unknown): OccurrenceJourneyDraft {
  const value = record(payload);
  return {
    draftId: requiredText(value.draft_id, "draft_id"),
    occurrenceId: text(value.occurrence_id),
    mode: mode(value.mode),
    currentStep: step(value.current_step),
    version: nonNegativeInteger(value.version, "version"),
    status: status(value.status),
    answers: answers(value.answers),
    createdAt: text(value.created_at),
    updatedAt: text(value.updated_at),
    finishedAt: text(value.finished_at),
    replayed: value.replayed === true ? true : undefined,
  };
}

export async function startOccurrenceJourneyDraft(
  call: OccurrenceJourneyRpcCaller,
  input: { mode: OccurrenceMode; idempotencyKey: string; initialAnswers?: OccurrenceAnswers },
): Promise<OccurrenceJourneyDraft> {
  if (!input.idempotencyKey.trim()) throw new Error("A chave de idempotência é obrigatória.");
  const result = await call("gm_start_occurrence_journey_draft", {
    p_mode: input.mode,
    p_idempotency_key: input.idempotencyKey,
    p_initial_answers: input.initialAnswers ?? {},
  });
  if (result.error) throw errorMessage(result.error, "Não foi possível iniciar o rascunho do boletim.");
  return parseDraft(result.data);
}

export async function saveOccurrenceJourneyStep(
  call: OccurrenceJourneyRpcCaller,
  input: { draftId: string; stepId: OccurrenceStepId; answersPatch: OccurrenceAnswers; expectedVersion: number },
): Promise<OccurrenceJourneySaveResult> {
  if (!input.draftId.trim() || !Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) throw new Error("O draft e a versão esperada são obrigatórios.");
  const result = await call("gm_save_occurrence_journey_step", {
    p_draft_id: input.draftId,
    p_step_id: input.stepId,
    p_answers_patch: input.answersPatch,
    p_expected_version: input.expectedVersion,
  });
  if (result.error) throw errorMessage(result.error, "Não foi possível salvar esta etapa do boletim.");
  const draft = parseDraft({ ...record(result.data), answers: {} });
  return { draftId: draft.draftId, occurrenceId: draft.occurrenceId, mode: draft.mode, currentStep: draft.currentStep, version: draft.version, status: draft.status, updatedAt: draft.updatedAt };
}

export async function loadOccurrenceJourneyDraft(call: OccurrenceJourneyRpcCaller, draftId: string): Promise<OccurrenceJourneyDraft> {
  if (!draftId.trim()) throw new Error("O identificador do draft é obrigatório.");
  const result = await call("gm_get_occurrence_journey_draft", { p_draft_id: draftId });
  if (result.error) throw errorMessage(result.error, "Não foi possível retomar o rascunho do boletim.");
  return parseDraft(result.data);
}

export async function validateOccurrenceJourneyReady(
  call: OccurrenceJourneyRpcCaller,
  input: { draftId: string; expectedVersion: number },
): Promise<OccurrenceJourneyReadyResult> {
  if (!input.draftId.trim() || !Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) throw new Error("O draft e a versão esperada são obrigatórios.");
  const result = await call("gm_validate_occurrence_journey_ready", {
    p_draft_id: input.draftId,
    p_expected_version: input.expectedVersion,
  });
  if (result.error) throw errorMessage(result.error, "Não foi possível validar o boletim.");
  const value = record(result.data);
  return {
    draftId: requiredText(value.draft_id, "draft_id"),
    status: status(value.status),
    ready: value.ready === true,
    missing: Array.isArray(value.missing) ? value.missing.filter((item): item is string => typeof item === "string") : [],
    version: nonNegativeInteger(value.version, "version"),
  };
}

export type { OccurrenceAnswerKey };
