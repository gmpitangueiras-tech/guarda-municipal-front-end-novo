export type JourneyContext = "pessoa" | "veiculo";
export type ApproachRpcKind = "pessoas" | "veiculos";

export type IdentitySuggestion =
  | {
      context: "pessoa";
      id: string;
      nome: string;
      cpf: string | null;
      rg: string | null;
      dataNascimento: string | null;
      totalAbordagens: number;
      totalOcorrencias: number;
    }
  | {
      context: "veiculo";
      id: string;
      placa: string;
      marcaModelo: string | null;
      cor: string | null;
      condutorNome: string | null;
      totalAbordagens: number;
      totalOcorrencias: number;
    };

export type HistoryItem = {
  kind: "abordagem" | "boletim";
  id: string;
  occurredAt: string | null;
  location: string | null;
  title: string | null;
  situation: string | null;
  linkedOccurrenceId: string | null;
};

export type ApproachHistorySummary = {
  context: JourneyContext;
  totals: { abordagens: number; ocorrencias: number };
  items: HistoryItem[];
  limit: number;
  offset: number;
  hasMore: boolean;
};

export type DraftStartResult = {
  approachId: string;
  kind: ApproachRpcKind;
  status: "created" | "replayed";
};

export type RpcCaller = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;

export function normalizeJourneyQuery(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function canSearchJourney(value: string): boolean {
  return normalizeJourneyQuery(value).length >= 3;
}

function integer(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : 0;
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function mapIdentitySuggestions(payload: unknown): IdentitySuggestion[] {
  if (!Array.isArray(payload)) return [];
  return payload.flatMap((row): IdentitySuggestion[] => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const id = optionalText(item.id);
    const context = item.context === "pessoa" || item.context === "veiculo" ? item.context : null;
    if (!id || !context) return [];
    const common = { id, totalAbordagens: integer(item.total_abordagens), totalOcorrencias: integer(item.total_ocorrencias) };
    if (context === "pessoa") {
      const nome = optionalText(item.nome);
      if (!nome) return [];
      return [{ ...common, context, nome, cpf: optionalText(item.cpf), rg: optionalText(item.rg), dataNascimento: optionalText(item.data_nascimento) }];
    }
    const placa = optionalText(item.placa);
    if (!placa) return [];
    return [{ ...common, context, placa: placa.toUpperCase(), marcaModelo: optionalText(item.marca_modelo), cor: optionalText(item.cor), condutorNome: optionalText(item.condutor_nome) }];
  });
}

export function mapHistorySummary(payload: unknown): ApproachHistorySummary {
  if (!payload || typeof payload !== "object") throw new Error("Resposta de histórico inválida.");
  const value = payload as Record<string, unknown>;
  const context = value.context === "pessoa" || value.context === "veiculo" ? value.context : null;
  const totals = value.totals && typeof value.totals === "object" ? value.totals as Record<string, unknown> : {};
  if (!context) throw new Error("Contexto de histórico inválido.");
  const items: HistoryItem[] = Array.isArray(value.items) ? value.items.flatMap((row): HistoryItem[] => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const kind = item.kind === "abordagem" || item.kind === "boletim" ? item.kind : null;
    if (!kind || !optionalText(item.id)) return [];
    return [{ kind, id: String(item.id), occurredAt: optionalText(item.occurred_at), location: optionalText(item.location), title: optionalText(item.title), situation: optionalText(item.situation), linkedOccurrenceId: optionalText(item.linked_occurrence_id) }];
  }) : [];
  return { context, totals: { abordagens: integer(totals.abordagens), ocorrencias: integer(totals.ocorrencias) }, items, limit: integer(value.limit), offset: integer(value.offset), hasMore: value.has_more === true };
}

export async function searchApproachIdentity(call: RpcCaller, query: string, limit = 8): Promise<IdentitySuggestion[]> {
  const normalized = normalizeJourneyQuery(query);
  if (normalized.length < 3) return [];
  const result = await call("gm_approach_identity_search", { p_query: normalized, p_limit: limit });
  if (result.error) throw new Error(result.error.message || "Não foi possível pesquisar agora.");
  return mapIdentitySuggestions(result.data);
}

export async function loadApproachHistory(call: RpcCaller, context: JourneyContext, identityId: string, limit = 20, offset = 0): Promise<ApproachHistorySummary> {
  const result = await call("gm_approach_history_summary", { p_tipo: context, p_identidade_id: identityId, p_limit: limit, p_offset: offset });
  if (result.error) throw new Error(result.error.message || "Não foi possível puxar a capivara agora.");
  return mapHistorySummary(result.data);
}

export async function startApproachDraft(call: RpcCaller, context: JourneyContext, identity: Record<string, unknown>, idempotencyKey: string): Promise<DraftStartResult> {
  if (!idempotencyKey.trim()) throw new Error("A chave de idempotência é obrigatória.");
  const result = await call("gm_start_approach_draft", { p_tipo: context, p_identidade: identity, p_idempotency_key: idempotencyKey });
  if (result.error) throw new Error(result.error.message || "Não foi possível iniciar o rascunho.");
  const value = result.data && typeof result.data === "object" ? result.data as Record<string, unknown> : {};
  const approachId = optionalText(value.approach_id);
  const kind = value.tipo === "pessoas" || value.tipo === "veiculos" ? value.tipo : null;
  const status = value.status === "created" || value.status === "replayed" ? value.status : null;
  if (!approachId || !kind || !status) throw new Error("O servidor retornou um rascunho inválido.");
  return { approachId, kind, status };
}

export function noHistoryMessage(context: JourneyContext): string {
  return context === "pessoa" ? "Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para esta pessoa." : "Não encontramos nenhuma abordagem ou boletim de ocorrência anterior para este veículo.";
}

export function continueMessage(context: JourneyContext): string {
  return context === "pessoa" ? "Você deseja iniciar uma nova abordagem desta pessoa?" : "Você deseja iniciar uma nova abordagem deste veículo?";
}

function plural(count: number, singular: string, pluralWord: string): string {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

export function historyMessage(context: JourneyContext, totals: { abordagens: number; ocorrencias: number }): string {
  const subject = context === "pessoa" ? "esta pessoa" : "este veículo";
  const parts: string[] = [];
  if (totals.abordagens > 0) parts.push(plural(totals.abordagens, "abordagem", "abordagens"));
  if (totals.ocorrencias > 0) parts.push(plural(totals.ocorrencias, "boletim de ocorrência", "boletins de ocorrência"));
  if (!parts.length) return noHistoryMessage(context);
  if (parts.length === 1) return `Encontramos ${parts[0]} anterior${parts[0].startsWith("1 ") ? "" : "es"} para ${subject}.`;
  return `Encontramos informações anteriores para ${subject}. Há ${parts[0]} e ${parts[1]} relacionados.`;
}
