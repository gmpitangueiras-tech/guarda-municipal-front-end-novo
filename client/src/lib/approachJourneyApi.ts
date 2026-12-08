import {
  loadApproachHistory,
  searchApproachIdentity,
  startApproachDraft,
  type ApproachHistorySummary,
  type DraftStartResult,
  type IdentitySuggestion,
  type JourneyContext,
  type RpcCaller,
} from "./approachJourneyContracts.ts";

const rpcCaller: RpcCaller = async (name, args) => {
  const { supabase } = await import("./supabase.ts");
  if (!supabase) return { data: null, error: { message: "Serviço de dados indisponível.", code: "client_unconfigured" } };
  const { data, error } = await supabase.rpc(name as never, args as never);
  return { data, error: error ? { message: error.message, code: error.code } : null };
};

export function searchIdentity(query: string, limit = 8): Promise<IdentitySuggestion[]> {
  return searchApproachIdentity(rpcCaller, query, limit);
}

export function loadHistory(context: JourneyContext, identityId: string, limit = 20, offset = 0): Promise<ApproachHistorySummary> {
  return loadApproachHistory(rpcCaller, context, identityId, limit, offset);
}

export function createDraft(context: JourneyContext, identity: Record<string, unknown>, idempotencyKey: string): Promise<DraftStartResult> {
  return startApproachDraft(rpcCaller, context, identity, idempotencyKey);
}

export type ApproachDraftFields = Partial<{
  local_abordagem: string | null;
  tipo_abordagem: string | null;
  tipo_atendimento: string | null;
  fase: string | null;
  motivo: string | null;
  providencia: string | null;
  observacoes: string | null;
  guarda_apoio_id: string | null;
  tem_prazo: boolean | null;
  prazo_data: string | null;
  identificacao_status: string | null;
  descricao_identificacao: string | null;
  nome: string | null;
  alcunha: string | null;
  cpf: string | null;
  rg: string | null;
  caracteristicas_fisicas: string | null;
  vestimentas: string | null;
  placa: string | null;
  marca_modelo: string | null;
  cor: string | null;
  condutor_nome: string | null;
  condutor_cpf: string | null;
}>;

const DRAFT_FIELDS = new Set<keyof ApproachDraftFields>([
  "local_abordagem", "tipo_abordagem", "tipo_atendimento", "fase", "motivo", "providencia", "observacoes", "guarda_apoio_id", "tem_prazo", "prazo_data", "identificacao_status", "descricao_identificacao", "nome", "alcunha", "cpf", "rg", "caracteristicas_fisicas", "vestimentas", "placa", "marca_modelo", "cor", "condutor_nome", "condutor_cpf",
]);

function allowedDraftFields(fields: ApproachDraftFields): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([key, value]) => DRAFT_FIELDS.has(key as keyof ApproachDraftFields) && value !== undefined));
}

export async function saveDraftFields(params: { context: JourneyContext; approachId: string; fields: ApproachDraftFields }): Promise<{ id: string; atualizadoEm: string | null }> {
  const { supabase } = await import("./supabase.ts");
  if (!supabase) throw new Error("Serviço de dados indisponível.");
  const table = params.context === "pessoa" ? "abordagens_pessoas" : "abordagens_veiculos";
  const fields = allowedDraftFields(params.fields);
  if (!Object.keys(fields).length) throw new Error("Nenhuma resposta válida para salvar.");
  const { data, error } = await supabase.from(table).update({ ...fields, atualizado_em: new Date().toISOString() } as never).eq("id", params.approachId).eq("status_abordagem", "ativa").select("id,atualizado_em").maybeSingle();
  if (error) throw new Error(/permission|policy|rls/i.test(error.message) ? "Você não tem permissão para salvar este rascunho." : "Não foi possível salvar este rascunho.");
  if (!data?.id) throw new Error("Este rascunho não está mais disponível para edição.");
  return { id: String(data.id), atualizadoEm: typeof data.atualizado_em === "string" ? data.atualizado_em : null };
}

export { allowedDraftFields };
