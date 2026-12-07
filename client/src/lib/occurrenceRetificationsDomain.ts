export const RETIFICATION_STATUSES = [
  "pending_rectification",
  "rectified",
  "rectification_rejected",
] as const;

export type RetificationStatus = (typeof RETIFICATION_STATUSES)[number];
export type RetificationActorRole = "guarda" | "supervisor" | "administrador";
export type RetificationDecision = "approve" | "reject";

/**
 * Whitelist homologada como base do contrato: espelha CAMPOS_RETIFICAVEIS
 * no BO Mobile. Nunca inclua estado, autoria, identificadores ou datas do fato.
 */
export const EDITABLE_RETIFICATION_FIELDS = [
  "nome_solicitante",
  "cpf_solicitante",
  "rg_solicitante",
  "telefone_solicitante",
  "endereco_solicitante",
  "bairro_solicitante",
  "complemento",
  "identificacao_adicional",
  "codigo_municipal",
  "local_ocorrencia",
  "rodovia",
  "bairro_ocorrencia",
  "referencia",
  "observacoes",
  "codigo_operacional",
  "tipo_ocorrencia",
  "sub_tipo_ocorrencia",
  "gravidade",
  "numero_bo",
  "orgao_bo",
  "data_bo",
] as const;

export type EditableRetificationField = (typeof EDITABLE_RETIFICATION_FIELDS)[number];
export type RetificationFieldValues = Partial<Record<EditableRetificationField, string | null>>;

/** Campos do envolvido versionados com a proposta; assinaturas não fazem parte. */
export type RetificationInvolvedSnapshot = {
  tipo: "autor" | "vitima" | "testemunha" | "solicitante" | "outro";
  nome_completo: string;
  data_nascimento?: string | null;
  rg?: string | null;
  cpf?: string | null;
  telefone?: string | null;
  nome_pai?: string | null;
  nome_mae?: string | null;
  endereco?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  observacoes?: string | null;
};

/** Payload conceitual do domínio. IDs, estados, decisão e anexos são server-side. */
export type CreateOccurrenceRetificationInput = {
  originalOccurrenceId: string;
  justification: string;
  fields: RetificationFieldValues;
  involved: readonly RetificationInvolvedSnapshot[];
};

/** Payload efetivamente enviado à RPC; os envolvidos são copiados server-side. */
export type CreateOccurrenceRetificationRpcInput = Omit<CreateOccurrenceRetificationInput, "involved">;

export type RetificationActor = {
  profileId: string;
  role: RetificationActorRole | null;
  active: boolean;
};

export type RequestableOccurrence = {
  id: string;
  originalOccurrenceId: string | null;
  status: string;
  active: boolean;
  creatorProfileId: string;
  activeAssignedGuardProfileIds: readonly string[];
};

export type OccurrenceRetificationRequest = {
  id: string;
  originalOccurrenceId: string;
  status: RetificationStatus;
  requestedBy: string;
  requestedAt: string;
  justification: string;
  versionNumber: number;
};

export type OccurrenceRetificationDiffEntry = {
  field: EditableRetificationField;
  before: string | null;
  after: string | null;
};

export type RetificationErrorCode =
  | "not_authorized"
  | "not_found"
  | "not_eligible"
  | "not_pending"
  | "already_pending"
  | "version_conflict"
  | "idempotency_key_reused"
  | "invalid_payload";

export type RetificationDecisionInput = {
  actor: RetificationActor | null;
  request: OccurrenceRetificationRequest | null;
  decision: RetificationDecision;
  reason?: string;
};

export const RETIFICATION_ERROR_MESSAGES: Readonly<Record<RetificationErrorCode, string>> = {
  not_authorized: "Você não tem permissão para esta ação.",
  not_found: "A retificação não foi encontrada.",
  not_eligible: "Esta ocorrência não está elegível para retificação.",
  not_pending: "Esta retificação não está mais pendente de decisão.",
  already_pending: "Já existe uma solicitação pendente para esta ocorrência.",
  version_conflict: "O registro mudou enquanto você analisava. Atualize os dados antes de continuar.",
  idempotency_key_reused: "Esta chave de envio já foi usada com outros dados. Inicie uma nova solicitação.",
  invalid_payload: "Revise os campos informados e tente novamente.",
};

export const MIN_RETIFICATION_JUSTIFICATION_LENGTH = 10;
export const MIN_REJECTION_REASON_LENGTH = 10;

export function normalizeRetificationReason(value: string): string {
  return value.trim();
}

export function validateRetificationReason(value: string): RetificationErrorCode | null {
  return normalizeRetificationReason(value).length >= MIN_RETIFICATION_JUSTIFICATION_LENGTH
    ? null
    : "invalid_payload";
}

export function isEditableRetificationField(value: string): value is EditableRetificationField {
  return (EDITABLE_RETIFICATION_FIELDS as readonly string[]).includes(value);
}

/** Validação defensiva do payload da RPC; a mesma regra precisa existir no servidor. */
export function validateRetificationRpcInput(input: CreateOccurrenceRetificationRpcInput): RetificationErrorCode | null {
  if (
    !input ||
    typeof input.originalOccurrenceId !== "string" ||
    !input.originalOccurrenceId.trim() ||
    typeof input.justification !== "string" ||
    validateRetificationReason(input.justification)
  ) {
    return "invalid_payload";
  }

  if (!input.fields || typeof input.fields !== "object" || Array.isArray(input.fields)) {
    return "invalid_payload";
  }
  const fieldEntries = Object.entries(input.fields) as [string, unknown][];
  if (fieldEntries.some(([field, value]) => !isEditableRetificationField(field) || (value !== null && typeof value !== "string"))) {
    return "invalid_payload";
  }

  const hasChangedField = fieldEntries.some(([field, value]) => {
    const typedField = field as EditableRetificationField;
    return Object.hasOwn(input.fields, typedField) && value !== undefined;
  });
  if (!hasChangedField) return "invalid_payload";

  return null;
}

/** Validação do modelo de formulário completo, além do payload mínimo da RPC. */
export function validateRetificationInput(input: CreateOccurrenceRetificationInput): RetificationErrorCode | null {
  const payloadError = validateRetificationRpcInput(input);
  if (payloadError) return payloadError;
  if (
    !Array.isArray(input.involved) ||
    input.involved.some((person) =>
      !person || typeof person.nome_completo !== "string" || !person.nome_completo.trim()
    )
  ) return "invalid_payload";
  return null;
}

/**
 * Pré-checagem de UX apenas. A autorização definitiva é sempre do Supabase/RPC.
 * A regra de produto exclui Supervisor/Admin como solicitantes neste fluxo.
 */
export function evaluateRequestEligibility(
  actor: RetificationActor | null,
  occurrence: RequestableOccurrence | null,
  hasPendingRequest: boolean,
): RetificationErrorCode | null {
  if (!occurrence) return "not_found";
  if (!actor?.active || actor.role !== "guarda") return "not_authorized";
  if (
    occurrence.originalOccurrenceId !== null ||
    occurrence.status !== "synced" ||
    !occurrence.active
  ) return "not_eligible";
  if (hasPendingRequest) return "already_pending";

  const isCreator = occurrence.creatorProfileId === actor.profileId;
  const isActiveTeamMember = occurrence.activeAssignedGuardProfileIds.includes(actor.profileId);
  return isCreator || isActiveTeamMember ? null : "not_eligible";
}

/** Pré-checagem de UX; transição e verificação concorrente são responsabilidade server-side. */
export function evaluateDecisionEligibility(input: RetificationDecisionInput): RetificationErrorCode | null {
  const { actor, request, decision } = input;
  if (!request) return "not_found";
  if (!actor?.active || (actor.role !== "supervisor" && actor.role !== "administrador")) {
    return "not_authorized";
  }
  if (request.status !== "pending_rectification") return "not_pending";
  if (request.requestedBy === actor.profileId) return "not_authorized";
  if (decision === "reject" && normalizeRetificationReason(input.reason ?? "").length < MIN_REJECTION_REASON_LENGTH) {
    return "invalid_payload";
  }
  return null;
}

export function isAllowedRetificationDecisionTransition(
  from: RetificationStatus,
  to: RetificationStatus,
): boolean {
  return from === "pending_rectification" && (to === "rectified" || to === "rectification_rejected");
}

/** Lista de tentativas futuras pode conter pedidos terminais; somente um pode estar pendente. */
export function canCreateAnotherRequestAfter(status: RetificationStatus): boolean {
  return status === "rectification_rejected";
}
