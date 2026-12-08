import type { DadosNovoRegistro, EnvolvidoNovo, GravidadeSlug } from "./ocorrencias.ts";
import {
  offlineVault,
  type DraftFileInput,
  type DraftSummary,
  type StoredDraft,
  type StoredDraftFile,
} from "./offlineVault.ts";

export const QUICK_DRAFT_SCHEMA_VERSION = 1;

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
  envolvidos: EnvolvidoNovo[];
  serverData: DadosNovoRegistro | null;
};

export type QuickDraftRecord = {
  summary: DraftSummary;
  payload: QuickDraftPayload;
  files: StoredDraftFile[];
};

export type OfflineDraftDataErrorCode = "feature_disabled" | "invalid_payload" | "unsupported_version" | "not_found" | "locked";

export class OfflineDraftDataError extends Error {
  readonly code: OfflineDraftDataErrorCode;

  constructor(code: OfflineDraftDataErrorCode) {
    super(code);
    this.name = "OfflineDraftDataError";
    this.code = code;
  }
}

export type OfflineDraftVaultPort = Pick<
  typeof offlineVault,
  "isUnlocked" | "saveDraft" | "getDraft" | "listDrafts" | "enqueueDraft" | "deleteDraft"
>;

const FORM_FIELDS: readonly (keyof QuickDraftFormState)[] = [
  "forma_solicitacao",
  "tipo_ocorrencia",
  "gravidade",
  "inicio",
  "fim",
  "local",
  "bairro",
  "referencia",
  "rodovia",
  "coordenadas",
  "codigoOperacional",
  "relato",
  "nome",
  "telefone",
  "cpf",
  "rg",
  "enderecoSolicitante",
  "bairroSolicitante",
  "codigoMunicipal",
  "complemento",
  "identificacaoAdicional",
  "numeroBo",
  "responsavelId",
  "apoioId",
];

function fail(code: OfflineDraftDataErrorCode): never {
  throw new OfflineDraftDataError(code);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isGravidade(value: unknown): value is GravidadeSlug | "" {
  return value === "" || value === "baixa" || value === "media" || value === "alta" || value === "critica";
}

function isFormState(value: unknown): value is QuickDraftFormState {
  if (!isRecord(value)) return false;
  if (FORM_FIELDS.some((field) => typeof value[field] !== "string")) return false;
  return isGravidade(value.gravidade);
}

function isServerData(value: unknown): value is DadosNovoRegistro {
  return isRecord(value)
    && value.modo_criacao === "rapido"
    && typeof value.tipo_ocorrencia === "string"
    && typeof value.forma_solicitacao === "string"
    && typeof value.gravidade === "string"
    && typeof value.local_ocorrencia === "string"
    && typeof value.data_hora_inicio === "string"
    && typeof value.apoio_id === "string";
}

export function createQuickDraftPayload(form: QuickDraftFormState, step = 0): QuickDraftPayload {
  const snapshot = { ...form };
  if (!isFormState(snapshot) || !Number.isInteger(step) || step < 0 || step > 6) fail("invalid_payload");
  return {
    schemaVersion: QUICK_DRAFT_SCHEMA_VERSION,
    mode: "rapido",
    step,
    form: snapshot,
    envolvidos: [],
    serverData: null,
  };
}

export function parseQuickDraftPayload(value: unknown): QuickDraftPayload {
  if (!isRecord(value)) fail("invalid_payload");
  if (value.schemaVersion !== QUICK_DRAFT_SCHEMA_VERSION) fail("unsupported_version");
  if (value.mode !== "rapido" || !Number.isInteger(value.step) || Number(value.step) < 0 || Number(value.step) > 6 || !isFormState(value.form)) fail("invalid_payload");
  if (!Array.isArray(value.envolvidos) || value.envolvidos.length !== 0) fail("invalid_payload");
  if (value.serverData !== null && !isServerData(value.serverData)) fail("invalid_payload");
  return value as unknown as QuickDraftPayload;
}

function assertReadyServerData(value: unknown): asserts value is DadosNovoRegistro {
  if (!isServerData(value)
    || !value.tipo_ocorrencia.trim()
    || !value.forma_solicitacao.trim()
    || !value.local_ocorrencia.trim()
    || !value.data_hora_inicio.trim()
    || !value.apoio_id.trim()
    || !["baixa", "media", "alta", "critica"].includes(value.gravidade)) {
    fail("invalid_payload");
  }
}

function assertOwnerUnlocked(vault: OfflineDraftVaultPort, ownerProfileId: string): void {
  if (!vault.isUnlocked(ownerProfileId)) fail("locked");
}

function toFileInputs(files: StoredDraftFile[]): DraftFileInput[] {
  return files.map((file) => ({ id: file.id, name: file.name, type: file.type, blob: file.blob }));
}

export function createOfflineDraftsData(vault: OfflineDraftVaultPort, enabled: boolean) {
  function assertEnabled(): void {
    if (!enabled) fail("feature_disabled");
  }

  return {
    enabled,

    async saveQuickDraft(input: {
      ownerProfileId: string;
      id?: string;
      form: QuickDraftFormState;
      step?: number;
      files: DraftFileInput[];
    }): Promise<string> {
      assertEnabled();
      assertOwnerUnlocked(vault, input.ownerProfileId);
      const payload = createQuickDraftPayload(input.form, input.step ?? 0);
      return vault.saveDraft({
        ownerProfileId: input.ownerProfileId,
        id: input.id,
        mode: "bo_rapido",
        state: "editing",
        payload,
        files: input.files,
      });
    },

    async getQuickDraft(ownerProfileId: string, id: string): Promise<QuickDraftRecord> {
      assertEnabled();
      assertOwnerUnlocked(vault, ownerProfileId);
      const draft = await vault.getDraft(ownerProfileId, id);
      if (draft.mode !== "bo_rapido") fail("not_found");
      return {
        summary: {
          id: draft.id,
          mode: draft.mode,
          state: draft.state,
          createdAt: draft.createdAt,
          updatedAt: draft.updatedAt,
          attachmentCount: draft.attachmentCount,
        },
        payload: parseQuickDraftPayload(draft.payload),
        files: draft.files,
      };
    },

    async listQuickDrafts(ownerProfileId: string): Promise<DraftSummary[]> {
      assertEnabled();
      assertOwnerUnlocked(vault, ownerProfileId);
      const drafts = await vault.listDrafts(ownerProfileId);
      return drafts
        .filter((draft) => draft.mode === "bo_rapido")
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    },

    async enqueueQuickDraft(ownerProfileId: string, id: string, serverData: DadosNovoRegistro): Promise<string> {
      assertEnabled();
      assertOwnerUnlocked(vault, ownerProfileId);
      assertReadyServerData(serverData);
      const draft: StoredDraft = await vault.getDraft(ownerProfileId, id);
      if (draft.mode !== "bo_rapido") fail("not_found");
      const payload = parseQuickDraftPayload(draft.payload);
      const updatedPayload: QuickDraftPayload = { ...payload, serverData };
      await vault.saveDraft({
        ownerProfileId,
        id,
        mode: "bo_rapido",
        state: "editing",
        payload: updatedPayload,
        files: toFileInputs(draft.files),
      });
      return vault.enqueueDraft(ownerProfileId, id);
    },

    async deleteQuickDraft(ownerProfileId: string, id: string, confirmed: boolean): Promise<void> {
      assertEnabled();
      assertOwnerUnlocked(vault, ownerProfileId);
      await vault.deleteDraft(ownerProfileId, id, confirmed);
    },
  };
}

const vaultFeatureEnabled = import.meta.env?.VITE_OFFLINE_VAULT_ENABLED === "true";
export const offlineDraftsData = createOfflineDraftsData(offlineVault, vaultFeatureEnabled);
