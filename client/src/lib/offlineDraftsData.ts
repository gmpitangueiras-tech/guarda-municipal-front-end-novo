import type { DadosNovoRegistro, EnvolvidoNovo, GravidadeSlug } from "./ocorrencias.ts";
import {
  offlineVault,
  type DraftFileInput,
  type DraftSummary,
  type StoredDraft,
  type StoredDraftFile,
} from "./offlineVault.ts";

export const QUICK_DRAFT_SCHEMA_VERSION = 1;
export const COMPLETE_DRAFT_SCHEMA_VERSION = 1;

export type QuickDraftFormState = {
  forma_solicitacao: string;
  tipo_ocorrencia: string;
  gravidade: GravidadeSlug | "";
  inicio: string;
  fim: string;
  local: string;
  bairro: string;
  referencia: string;
  rodovia: string;
  coordenadas: string;
  codigoOperacional: string;
  relato: string;
  nome: string;
  telefone: string;
  cpf: string;
  rg: string;
  enderecoSolicitante: string;
  bairroSolicitante: string;
  codigoMunicipal: string;
  complemento: string;
  identificacaoAdicional: string;
  numeroBo: string;
  responsavelId: string;
  apoioId: string;
};

export type QuickDraftPayload = {
  schemaVersion: 1;
  mode: "rapido";
  step: number;
  form: QuickDraftFormState;
  envolvidos: [];
  serverData: DadosNovoRegistro | null;
  idempotencyKey: string;
};

export type CompleteDraftPayload = {
  schemaVersion: 1;
  mode: "completo";
  step: number;
  form: QuickDraftFormState;
  envolvidos: EnvolvidoNovo[];
  serverData: DadosNovoRegistro | null;
  idempotencyKey: string;
};

export type QuickDraftRecord = { summary: DraftSummary; payload: QuickDraftPayload; files: StoredDraftFile[] };
export type CompleteDraftRecord = { summary: DraftSummary; payload: CompleteDraftPayload; files: StoredDraftFile[] };

export type OfflineDraftDataErrorCode = "feature_disabled" | "invalid_payload" | "unsupported_version" | "not_found" | "locked";

export class OfflineDraftDataError extends Error {
  readonly code: OfflineDraftDataErrorCode;
  constructor(code: OfflineDraftDataErrorCode) { super(code); this.name = "OfflineDraftDataError"; this.code = code; }
}

export type OfflineDraftVaultPort = Pick<typeof offlineVault, "isUnlocked" | "saveDraft" | "getDraft" | "listDrafts" | "enqueueDraft" | "deleteDraft">;

const FORM_FIELDS: readonly (keyof QuickDraftFormState)[] = [
  "forma_solicitacao", "tipo_ocorrencia", "gravidade", "inicio", "fim", "local", "bairro", "referencia", "rodovia", "coordenadas",
  "codigoOperacional", "relato", "nome", "telefone", "cpf", "rg", "enderecoSolicitante", "bairroSolicitante", "codigoMunicipal",
  "complemento", "identificacaoAdicional", "numeroBo", "responsavelId", "apoioId",
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(code: OfflineDraftDataErrorCode): never { throw new OfflineDraftDataError(code); }
function isRecord(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value); }
function isGravidade(value: unknown): value is GravidadeSlug | "" { return value === "" || value === "baixa" || value === "media" || value === "alta" || value === "critica"; }
function isFormState(value: unknown): value is QuickDraftFormState { return isRecord(value) && FORM_FIELDS.every((field) => typeof value[field] === "string") && isGravidade(value.gravidade); }
function isServerData(value: unknown): value is DadosNovoRegistro {
  return isRecord(value) && (value.modo_criacao === "rapido" || value.modo_criacao === "completo") && typeof value.tipo_ocorrencia === "string" && typeof value.forma_solicitacao === "string" && typeof value.gravidade === "string" && typeof value.local_ocorrencia === "string" && typeof value.data_hora_inicio === "string" && typeof value.apoio_id === "string";
}
function isEnvolvido(value: unknown): value is EnvolvidoNovo {
  return isRecord(value) && typeof value.id === "string" && ["autor", "vitima", "testemunha", "solicitante", "outro"].includes(String(value.tipo)) && typeof value.nome_completo === "string" && (value.cpf === null || typeof value.cpf === "string") && (value.telefone === null || typeof value.telefone === "string") && (value.observacoes === null || typeof value.observacoes === "string") && (value.assinatura_data_url === undefined || value.assinatura_data_url === null || typeof value.assinatura_data_url === "string");
}
function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "00000000-0000-4000-8000-000000000000";
}
function validateStep(step: unknown): step is number { return Number.isInteger(step) && Number(step) >= 0 && Number(step) <= 6; }

export function createQuickDraftPayload(form: QuickDraftFormState, step = 0, idempotencyKey = newIdempotencyKey()): QuickDraftPayload {
  if (!isFormState(form) || !validateStep(step) || !UUID.test(idempotencyKey)) fail("invalid_payload");
  return { schemaVersion: 1, mode: "rapido", step, form: { ...form }, envolvidos: [], serverData: null, idempotencyKey };
}
export function createCompleteDraftPayload(form: QuickDraftFormState, envolvidos: EnvolvidoNovo[] = [], step = 0, idempotencyKey = newIdempotencyKey()): CompleteDraftPayload {
  if (!isFormState(form) || !validateStep(step) || !UUID.test(idempotencyKey) || !envolvidos.every(isEnvolvido)) fail("invalid_payload");
  return { schemaVersion: 1, mode: "completo", step, form: { ...form }, envolvidos: [...envolvidos], serverData: null, idempotencyKey };
}
function parsePayload(value: unknown, mode: "rapido" | "completo"): QuickDraftPayload | CompleteDraftPayload {
  if (!isRecord(value)) fail("invalid_payload");
  if (value.schemaVersion !== 1) fail("unsupported_version");
  const key = typeof value.idempotencyKey === "string" && UUID.test(value.idempotencyKey) ? value.idempotencyKey : mode === "rapido" ? newIdempotencyKey() : null;
  if (value.mode !== mode || !validateStep(value.step) || !isFormState(value.form) || !key || !Array.isArray(value.envolvidos) || (mode === "rapido" ? value.envolvidos.length !== 0 : !value.envolvidos.every(isEnvolvido)) || (value.serverData !== null && !isServerData(value.serverData))) fail("invalid_payload");
  return { ...value, idempotencyKey: key } as unknown as QuickDraftPayload | CompleteDraftPayload;
}
export function parseQuickDraftPayload(value: unknown): QuickDraftPayload { return parsePayload(value, "rapido") as QuickDraftPayload; }
export function parseCompleteDraftPayload(value: unknown): CompleteDraftPayload { return parsePayload(value, "completo") as CompleteDraftPayload; }

function assertReadyServerData(value: unknown, mode: "rapido" | "completo" ): asserts value is DadosNovoRegistro {
  if (!isServerData(value) || value.modo_criacao !== mode || !value.tipo_ocorrencia.trim() || !value.forma_solicitacao.trim() || !value.local_ocorrencia.trim() || !value.data_hora_inicio.trim() || !value.apoio_id.trim() || !["baixa", "media", "alta", "critica"].includes(value.gravidade)) fail("invalid_payload");
}
function assertOwnerUnlocked(vault: OfflineDraftVaultPort, ownerProfileId: string): void { if (!vault.isUnlocked(ownerProfileId)) fail("locked"); }
function toFileInputs(files: StoredDraftFile[]): DraftFileInput[] { return files.map((file) => ({ id: file.id, name: file.name, type: file.type, blob: file.blob })); }
function summaryOf(draft: StoredDraft): DraftSummary { return { id: draft.id, mode: draft.mode, state: draft.state, createdAt: draft.createdAt, updatedAt: draft.updatedAt, attachmentCount: draft.attachmentCount }; }

export function createOfflineDraftsData(vault: OfflineDraftVaultPort, enabled: boolean) {
  function assertEnabled(): void { if (!enabled) fail("feature_disabled"); }
  async function save(input: { ownerProfileId: string; id?: string; mode: "rapido" | "completo"; form: QuickDraftFormState; envolvidos?: EnvolvidoNovo[]; step?: number; files: DraftFileInput[]; idempotencyKey?: string }): Promise<string> {
    assertEnabled(); assertOwnerUnlocked(vault, input.ownerProfileId);
    const payload = input.mode === "rapido" ? createQuickDraftPayload(input.form, input.step ?? 0, input.idempotencyKey) : createCompleteDraftPayload(input.form, input.envolvidos ?? [], input.step ?? 0, input.idempotencyKey);
    return vault.saveDraft({ ownerProfileId: input.ownerProfileId, id: input.id, mode: input.mode === "rapido" ? "bo_rapido" : "bo_completo", state: "editing", payload, files: input.files });
  }
  async function get(ownerProfileId: string, id: string, mode: "rapido" | "completo"): Promise<QuickDraftRecord | CompleteDraftRecord> {
    assertEnabled(); assertOwnerUnlocked(vault, ownerProfileId); const draft = await vault.getDraft(ownerProfileId, id); const expected = mode === "rapido" ? "bo_rapido" : "bo_completo"; if (draft.mode !== expected) fail("not_found");
    return { summary: summaryOf(draft), payload: parsePayload(draft.payload, mode) as never, files: draft.files };
  }
  async function enqueue(ownerProfileId: string, id: string, serverData: DadosNovoRegistro, mode: "rapido" | "completo"): Promise<string> {
    assertEnabled(); assertOwnerUnlocked(vault, ownerProfileId); assertReadyServerData(serverData, mode); const draft = await vault.getDraft(ownerProfileId, id); const expected = mode === "rapido" ? "bo_rapido" : "bo_completo"; if (draft.mode !== expected) fail("not_found"); const payload = parsePayload(draft.payload, mode);
    await vault.saveDraft({ ownerProfileId, id, mode: expected, state: "editing", payload: { ...payload, serverData }, files: toFileInputs(draft.files) }); return vault.enqueueDraft(ownerProfileId, id);
  }
  async function list(ownerProfileId: string, mode: "rapido" | "completo"): Promise<DraftSummary[]> { assertEnabled(); assertOwnerUnlocked(vault, ownerProfileId); const expected = mode === "rapido" ? "bo_rapido" : "bo_completo"; return (await vault.listDrafts(ownerProfileId)).filter((draft) => draft.mode === expected).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
  async function deleteDraft(ownerProfileId: string, id: string, confirmed: boolean): Promise<void> { assertEnabled(); assertOwnerUnlocked(vault, ownerProfileId); await vault.deleteDraft(ownerProfileId, id, confirmed); }
  return {
    enabled,
    saveQuickDraft: (input: { ownerProfileId: string; id?: string; form: QuickDraftFormState; step?: number; files: DraftFileInput[]; idempotencyKey?: string }) => save({ ...input, mode: "rapido" }),
    getQuickDraft: (owner: string, id: string) => get(owner, id, "rapido") as Promise<QuickDraftRecord>,
    listQuickDrafts: (owner: string) => list(owner, "rapido"),
    enqueueQuickDraft: (owner: string, id: string, data: DadosNovoRegistro) => enqueue(owner, id, data, "rapido"),
    saveCompleteDraft: (input: { ownerProfileId: string; id?: string; form: QuickDraftFormState; envolvidos: EnvolvidoNovo[]; step?: number; files: DraftFileInput[]; idempotencyKey?: string }) => save({ ...input, mode: "completo" }),
    getCompleteDraft: (owner: string, id: string) => get(owner, id, "completo") as Promise<CompleteDraftRecord>,
    listCompleteDrafts: (owner: string) => list(owner, "completo"),
    enqueueCompleteDraft: (owner: string, id: string, data: DadosNovoRegistro) => enqueue(owner, id, data, "completo"),
    deleteQuickDraft: deleteDraft,
    deleteCompleteDraft: deleteDraft,
  };
}

const vaultFeatureEnabled = import.meta.env?.VITE_OFFLINE_VAULT_ENABLED === "true";
export const offlineDraftsData = createOfflineDraftsData(offlineVault, vaultFeatureEnabled);
