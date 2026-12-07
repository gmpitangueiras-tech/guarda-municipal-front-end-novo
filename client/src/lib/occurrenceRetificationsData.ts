import {
  normalizeRetificationReason,
  RETIFICATION_ERROR_MESSAGES,
  RETIFICATION_STATUSES,
  validateRetificationRpcInput,
  MIN_REJECTION_REASON_LENGTH,
  type CreateOccurrenceRetificationRpcInput,
  type EditableRetificationField,
  type OccurrenceRetificationDiffEntry,
  type RetificationErrorCode,
  type RetificationStatus,
} from "./occurrenceRetificationsDomain.ts";

export type RetificationRpcResult = { data?: unknown; error?: unknown };
export type RetificationRpcClient = {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<RetificationRpcResult>;
};
export type RetificationDataErrorCode = RetificationErrorCode | "service_unavailable";

const SERVICE_ERROR_MESSAGE = "O serviço de retificações não está disponível no momento. Tente novamente mais tarde.";
const NETWORK_ERROR_MESSAGE = "Não foi possível conectar ao serviço de retificações. Verifique sua conexão e tente novamente.";

const SAFE_SERVICE_MESSAGES: Readonly<Record<RetificationDataErrorCode, string>> = {
  not_authorized: RETIFICATION_ERROR_MESSAGES.not_authorized,
  not_found: RETIFICATION_ERROR_MESSAGES.not_found,
  not_eligible: RETIFICATION_ERROR_MESSAGES.not_eligible,
  not_pending: RETIFICATION_ERROR_MESSAGES.not_pending,
  already_pending: RETIFICATION_ERROR_MESSAGES.already_pending,
  version_conflict: RETIFICATION_ERROR_MESSAGES.version_conflict,
  idempotency_key_reused: RETIFICATION_ERROR_MESSAGES.idempotency_key_reused,
  invalid_payload: RETIFICATION_ERROR_MESSAGES.invalid_payload,
  service_unavailable: SERVICE_ERROR_MESSAGE,
};

const KNOWN_ERROR_CODES: readonly RetificationDataErrorCode[] = [
  "not_authorized",
  "not_found",
  "not_eligible",
  "not_pending",
  "already_pending",
  "version_conflict",
  "idempotency_key_reused",
  "invalid_payload",
  "service_unavailable",
];

export class OccurrenceRetificationDataError extends Error {
  readonly code: RetificationDataErrorCode;

  constructor(code: RetificationDataErrorCode, message = SAFE_SERVICE_MESSAGES[code]) {
    super(message);
    this.name = "OccurrenceRetificationDataError";
    this.code = code;
  }
}

export type CreateRetificationReceipt = {
  id: string;
  originalOccurrenceId: string;
  status: "pending_rectification";
  requestedAt: string;
  versionNumber: number;
};

export type RetificationDecisionReceipt = {
  id: string;
  status: "rectified" | "rectification_rejected";
};

export type RetificationMineSummary = {
  id: string;
  status: RetificationStatus;
  requestedAt: string;
  versionNumber: number;
  justification: string;
  rejectionReason: string | null;
};

export type RetificationReadiness = {
  originalOccurrenceId: string;
  canRequest: boolean;
  reasonCode: "not_eligible" | "already_pending" | null;
  pendingExists: boolean;
  myLatestRequest: RetificationMineSummary | null;
};

export type RetificationListBucket = "pending" | "history" | "mine";
export type RetificationCursor = { requestedAt: string; id: string };
export type RetificationListItem = {
  id: string;
  originalOccurrenceId: string;
  status: RetificationStatus;
  versionNumber: number;
  requestedAt: string;
  requesterName: string | null;
  occurrenceNumber: string | null;
  temporaryNumber: string | null;
  justificationPreview: string;
  decisionAt: string | null;
  decisionReason: string | null;
};
export type RetificationPage = {
  items: RetificationListItem[];
  hasMore: boolean;
  nextCursor: RetificationCursor | null;
};
export type RetificationInvolvedSummary = {
  tipo: "autor" | "vitima" | "testemunha" | "solicitante" | "outro";
  nomeCompleto: string;
};
export type RetificationDetail = {
  id: string;
  originalOccurrenceId: string;
  status: RetificationStatus;
  versionNumber: number;
  requestedAt: string;
  requesterName: string | null;
  justification: string;
  decisionAt: string | null;
  deciderName: string | null;
  decisionReason: string | null;
  occurrenceNumber: string | null;
  temporaryNumber: string | null;
  diff: OccurrenceRetificationDiffEntry[];
  originalInvolved: RetificationInvolvedSummary[];
  proposalInvolved: RetificationInvolvedSummary[];
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getErrorInfo(value: unknown): { code: string; messages: string[] } {
  if (!isRecord(value)) return { code: "", messages: [typeof value === "string" ? value.toLowerCase() : ""] };
  const code = typeof value.code === "string" ? value.code : "";
  const messages = [value.message, value.details, value.hint]
    .filter((part): part is string => typeof part === "string")
    .map((part) => part.toLowerCase());
  return { code, messages };
}

/** Decodifica tokens estáveis/SQLSTATE conhecidos e nunca expõe SQL cru à interface. */
export function mapRetificationError(error: unknown): OccurrenceRetificationDataError {
  if (error instanceof OccurrenceRetificationDataError) return error;
  const { code, messages } = getErrorInfo(error);
  const token = KNOWN_ERROR_CODES.find((candidate) => messages.some((message) => message === candidate));
  if (token) return new OccurrenceRetificationDataError(token);

  switch (code) {
    case "42501": return new OccurrenceRetificationDataError("not_authorized");
    case "P0002": return new OccurrenceRetificationDataError("not_found");
    case "55000": return new OccurrenceRetificationDataError("not_pending");
    case "22023": return new OccurrenceRetificationDataError("invalid_payload");
    // P0001, 23505 e 40001 são códigos PostgreSQL genéricos; sem token exato,
    // não inferir inelegibilidade, duplicidade ou conflito de versão.
    default: {
      const text = messages.join(" ");
      if (code.startsWith("PGRST") || text.includes("fetch") || text.includes("network")) {
        return new OccurrenceRetificationDataError("service_unavailable", NETWORK_ERROR_MESSAGE);
      }
      return new OccurrenceRetificationDataError("service_unavailable");
    }
  }
}

function requireClient(client: RetificationRpcClient | null): RetificationRpcClient {
  if (!client) throw new OccurrenceRetificationDataError("service_unavailable");
  return client;
}

async function callRpc(
  client: RetificationRpcClient,
  name: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  try {
    const result = await client.rpc(name, args);
    if (result.error) throw mapRetificationError(result.error);
    return result.data;
  } catch (error) {
    throw mapRetificationError(error);
  }
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function finiteNumber(value: unknown, fallback = 0): number {
  const candidate = typeof value === "number" ? value : Number(value);
  return Number.isFinite(candidate) ? candidate : fallback;
}

function mapChangedFields(value: unknown): OccurrenceRetificationDiffEntry[] {
  if (!Array.isArray(value)) throw new OccurrenceRetificationDataError("service_unavailable");
  const allowed = new Set<string>([
    "nome_solicitante", "cpf_solicitante", "rg_solicitante", "telefone_solicitante",
    "endereco_solicitante", "bairro_solicitante", "complemento", "identificacao_adicional",
    "codigo_municipal", "local_ocorrencia", "rodovia", "bairro_ocorrencia", "referencia",
    "observacoes", "codigo_operacional", "tipo_ocorrencia", "sub_tipo_ocorrencia",
    "gravidade", "numero_bo", "orgao_bo", "data_bo",
  ]);
  const result: OccurrenceRetificationDiffEntry[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || typeof entry.campo !== "string" || !allowed.has(entry.campo)) {
      throw new OccurrenceRetificationDataError("service_unavailable");
    }
    const field = entry.campo as EditableRetificationField;
    if (
      (entry.antes !== null && typeof entry.antes !== "string") ||
      (entry.depois !== null && typeof entry.depois !== "string")
    ) throw new OccurrenceRetificationDataError("service_unavailable");
    const before = entry.antes;
    const after = entry.depois;
    result.push({ field, before, after });
  }
  return result;
}

function mapCreateReceipt(value: unknown): CreateRetificationReceipt {
  if (!isRecord(value)) throw new OccurrenceRetificationDataError("service_unavailable");
  const id = nonEmptyString(value.id);
  const originalOccurrenceId = nonEmptyString(value.original_occurrence_id);
  const requestedAt = nonEmptyString(value.requested_at);
  if (!id || !originalOccurrenceId || !requestedAt || value.status !== "pending_rectification") {
    throw new OccurrenceRetificationDataError("service_unavailable");
  }
  return {
    id,
    originalOccurrenceId,
    status: "pending_rectification",
    requestedAt,
    versionNumber: Math.max(1, finiteNumber(value.version_number, 1)),
  };
}

function mapDecisionReceipt(
  value: unknown,
  expectedStatus: RetificationDecisionReceipt["status"],
): RetificationDecisionReceipt {
  if (!isRecord(value)) throw new OccurrenceRetificationDataError("service_unavailable");
  const id = nonEmptyString(value.id);
  if (!id || value.status !== expectedStatus) throw new OccurrenceRetificationDataError("service_unavailable");
  // Approval/rejection RPCs return the full occurrence row; project it down to a receipt.
  return { id, status: expectedStatus };
}

function nullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new OccurrenceRetificationDataError("service_unavailable");
  return value;
}

function mapStatus(value: unknown): RetificationStatus {
  if (typeof value !== "string" || !(RETIFICATION_STATUSES as readonly string[]).includes(value)) {
    throw new OccurrenceRetificationDataError("service_unavailable");
  }
  return value as RetificationStatus;
}

function mapMineSummary(value: unknown): RetificationMineSummary | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) throw new OccurrenceRetificationDataError("service_unavailable");
  const id = nonEmptyString(value.id);
  const requestedAt = nonEmptyString(value.requested_at);
  if (!id || !requestedAt) throw new OccurrenceRetificationDataError("service_unavailable");
  return {
    id,
    status: mapStatus(value.status),
    requestedAt,
    versionNumber: Math.max(1, finiteNumber(value.version_number, 1)),
    justification: typeof value.justification === "string" ? value.justification : "",
    rejectionReason: nullableString(value.rejection_reason),
  };
}

function mapReadiness(value: unknown): RetificationReadiness {
  if (!isRecord(value)) throw new OccurrenceRetificationDataError("service_unavailable");
  const originalOccurrenceId = nonEmptyString(value.original_occurrence_id);
  if (!originalOccurrenceId || typeof value.can_request !== "boolean" || typeof value.pending_exists !== "boolean") {
    throw new OccurrenceRetificationDataError("service_unavailable");
  }
  const reasonCode = value.reason_code === null || value.reason_code === undefined ? null : value.reason_code;
  if (reasonCode !== null && reasonCode !== "not_eligible" && reasonCode !== "already_pending") {
    throw new OccurrenceRetificationDataError("service_unavailable");
  }
  return {
    originalOccurrenceId,
    canRequest: value.can_request,
    reasonCode,
    pendingExists: value.pending_exists,
    myLatestRequest: mapMineSummary(value.my_latest_request),
  };
}

function mapRetificationListItem(value: unknown): RetificationListItem {
  if (!isRecord(value)) throw new OccurrenceRetificationDataError("service_unavailable");
  const id = nonEmptyString(value.id);
  const originalOccurrenceId = nonEmptyString(value.original_occurrence_id);
  const requestedAt = nonEmptyString(value.requested_at);
  if (!id || !originalOccurrenceId || !requestedAt) throw new OccurrenceRetificationDataError("service_unavailable");
  return {
    id,
    originalOccurrenceId,
    status: mapStatus(value.status),
    versionNumber: Math.max(1, finiteNumber(value.version_number, 1)),
    requestedAt,
    requesterName: nullableString(value.requester_name),
    occurrenceNumber: nullableString(value.occurrence_number),
    temporaryNumber: nullableString(value.temporary_number),
    justificationPreview: typeof value.justification_preview === "string" ? value.justification_preview : "",
    decisionAt: nullableString(value.decision_at),
    decisionReason: nullableString(value.decision_reason),
  };
}

function mapRetificationPage(value: unknown): RetificationPage {
  if (!isRecord(value) || !Array.isArray(value.items) || typeof value.has_more !== "boolean") {
    throw new OccurrenceRetificationDataError("service_unavailable");
  }
  let nextCursor: RetificationCursor | null = null;
  if (value.next_cursor !== null && value.next_cursor !== undefined) {
    if (!isRecord(value.next_cursor)) throw new OccurrenceRetificationDataError("service_unavailable");
    const requestedAt = nonEmptyString(value.next_cursor.requested_at);
    const id = nonEmptyString(value.next_cursor.id);
    if (!requestedAt || !id) throw new OccurrenceRetificationDataError("service_unavailable");
    nextCursor = { requestedAt, id };
  }
  if (value.has_more && !nextCursor) throw new OccurrenceRetificationDataError("service_unavailable");
  return { items: value.items.map(mapRetificationListItem), hasMore: value.has_more, nextCursor };
}

function mapInvolved(value: unknown): RetificationInvolvedSummary[] {
  if (!Array.isArray(value)) throw new OccurrenceRetificationDataError("service_unavailable");
  const allowedTypes = ["autor", "vitima", "testemunha", "solicitante", "outro"];
  return value.map((item) => {
    if (!isRecord(item) || typeof item.tipo !== "string" || !allowedTypes.includes(item.tipo)) {
      throw new OccurrenceRetificationDataError("service_unavailable");
    }
    const nomeCompleto = nonEmptyString(item.nome_completo);
    if (!nomeCompleto) throw new OccurrenceRetificationDataError("service_unavailable");
    return { tipo: item.tipo as RetificationInvolvedSummary["tipo"], nomeCompleto };
  });
}

function mapRetificationDetail(value: unknown): RetificationDetail {
  if (!isRecord(value)) throw new OccurrenceRetificationDataError("service_unavailable");
  const id = nonEmptyString(value.id);
  const originalOccurrenceId = nonEmptyString(value.original_occurrence_id);
  const requestedAt = nonEmptyString(value.requested_at);
  if (!id || !originalOccurrenceId || !requestedAt) throw new OccurrenceRetificationDataError("service_unavailable");
  return {
    id,
    originalOccurrenceId,
    status: mapStatus(value.status),
    versionNumber: Math.max(1, finiteNumber(value.version_number, 1)),
    requestedAt,
    requesterName: nullableString(value.requester_name),
    justification: typeof value.justification === "string" ? value.justification : "",
    decisionAt: nullableString(value.decision_at),
    deciderName: nullableString(value.decider_name),
    decisionReason: nullableString(value.decision_reason),
    occurrenceNumber: nullableString(value.occurrence_number),
    temporaryNumber: nullableString(value.temporary_number),
    diff: mapChangedFields(value.diff),
    originalInvolved: mapInvolved(value.original_involved),
    proposalInvolved: mapInvolved(value.proposal_involved),
  };
}

/**
 * Adaptadores RPC de leitura/escrita. A autorização server-side é obrigatória;
 * nenhuma consulta direta a tabelas ou filtro de papel no cliente substitui RLS.
 */
export function createOccurrenceRetificationsData(client: RetificationRpcClient | null) {
  async function requestOccurrenceRetification(
    input: CreateOccurrenceRetificationRpcInput,
    idempotencyKey: string,
  ): Promise<CreateRetificationReceipt> {
    const activeClient = requireClient(client);
    const validationError = validateRetificationRpcInput(input);
    if (validationError) throw new OccurrenceRetificationDataError(validationError);
    const key = typeof idempotencyKey === "string" ? idempotencyKey.trim() : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) {
      throw new OccurrenceRetificationDataError("invalid_payload");
    }
    const result = await callRpc(activeClient, "gm_request_occurrence_retification", {
      p_original_occurrence_id: input.originalOccurrenceId.trim(),
      p_justification: normalizeRetificationReason(input.justification),
      // Envolvidos são clonados pelo servidor dentro da transação e não são enviados pelo browser.
      p_fields: input.fields,
      p_idempotency_key: key,
    });
    return mapCreateReceipt(result);
  }

  async function approveOccurrenceRetification(requestId: string): Promise<RetificationDecisionReceipt> {
    const activeClient = requireClient(client);
    const id = requestId.trim();
    if (!id) throw new OccurrenceRetificationDataError("invalid_payload");
    const result = await callRpc(activeClient, "gm_approve_occurrence_retification", {
      p_retification_id: id,
    });
    return mapDecisionReceipt(result, "rectified");
  }

  async function rejectOccurrenceRetification(
    requestId: string,
    reason: string,
  ): Promise<RetificationDecisionReceipt> {
    const activeClient = requireClient(client);
    const id = requestId.trim();
    const normalizedReason = normalizeRetificationReason(reason);
    if (!id || normalizedReason.length < MIN_REJECTION_REASON_LENGTH) {
      throw new OccurrenceRetificationDataError("invalid_payload");
    }
    const result = await callRpc(activeClient, "gm_reject_occurrence_retification", {
      p_retification_id: id,
      p_reason: normalizedReason,
    });
    return mapDecisionReceipt(result, "rectification_rejected");
  }

  async function getOccurrenceRetificationReadiness(originalOccurrenceId: string): Promise<RetificationReadiness> {
    const activeClient = requireClient(client);
    const id = originalOccurrenceId.trim();
    if (!id) throw new OccurrenceRetificationDataError("invalid_payload");
    const result = await callRpc(activeClient, "gm_occurrence_retification_readiness", {
      p_original_occurrence_id: id,
    });
    return mapReadiness(result);
  }

  async function listOccurrenceRetifications(
    bucket: RetificationListBucket,
    pageSize = 25,
    cursor: RetificationCursor | null = null,
  ): Promise<RetificationPage> {
    const activeClient = requireClient(client);
    if (!["pending", "history", "mine"].includes(bucket) || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
      throw new OccurrenceRetificationDataError("invalid_payload");
    }
    const result = await callRpc(activeClient, "gm_list_occurrence_retifications", {
      p_bucket: bucket,
      p_page_size: pageSize,
      p_cursor_requested_at: cursor?.requestedAt ?? null,
      p_cursor_id: cursor?.id ?? null,
    });
    return mapRetificationPage(result);
  }

  async function getOccurrenceRetificationDetail(requestId: string): Promise<RetificationDetail> {
    const activeClient = requireClient(client);
    const id = requestId.trim();
    if (!id) throw new OccurrenceRetificationDataError("invalid_payload");
    const result = await callRpc(activeClient, "gm_get_occurrence_retification_detail", {
      p_retification_id: id,
    });
    return mapRetificationDetail(result);
  }

  return {
    requestOccurrenceRetification,
    approveOccurrenceRetification,
    rejectOccurrenceRetification,
    getOccurrenceRetificationReadiness,
    listOccurrenceRetifications,
    getOccurrenceRetificationDetail,
  };
}

export type { RetificationStatus };
export { RETIFICATION_STATUSES };
