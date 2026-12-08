import { supabase } from "@/lib/supabase";
import { privateImageReference, type PrivateImageReference } from "@/lib/dashboard";
import { classificarAnexo, mimetypeAnexo, MAX_ANEXO_BYTES, type TipoAnexoOcorrencia } from "@/lib/attachmentPolicy";
import { ensurePrivateObject, safePathSegment, sha256File } from "@/lib/privateAttachmentUpload";

export type ApproachKind = "pessoas" | "veiculos";
export type ApproachMedia = { nome: string; tipo: string; url: string; mime_type: string | null; tamanho?: number | null };

export type ApproachItem = {
  id: string;
  kind: ApproachKind;
  criado_em: string | null;
  data_hora_inicio: string | null;
  data_hora_encerramento: string | null;
  data_hora_finalizacao: string | null;
  status_abordagem: string | null;
  status_regularizacao: string | null;
  status_retificacao: string | null;
  local_abordagem: string | null;
  tipo_abordagem: string | null;
  tipo_atendimento: string | null;
  fase: string | null;
  motivo: string | null;
  observacoes: string | null;
  providencia: string | null;
  identificacao_status: string | null;
  descricao_identificacao: string | null;
  tem_prazo: boolean | null;
  prazo_data: string | null;
  prazo_vencido: boolean | null;
  reincidencia_count: number | null;
  criado_por: string | null;
  guarda_apoio_id: string | null;
  numero_versao: number | null;
  esta_ativa: boolean | null;
  ocorrencia_id: string | null;
  solicitada_em: string | null;
  aprovada_em: string | null;
  rejeitada_em: string | null;
  motivo_rejeicao: string | null;
  photo: PrivateImageReference | null;
  attachments: ApproachMedia[];
  creatorName: string | null;
  supportName: string | null;
  pessoa: {
    nome: string | null;
    alcunha: string | null;
    cpf: string | null;
    rg: string | null;
    caracteristicas_fisicas: string | null;
    vestimentas: string | null;
  } | null;
  veiculo: {
    placa: string | null;
    marca_modelo: string | null;
    cor: string | null;
    condutor_nome: string | null;
    condutor_cpf: string | null;
  } | null;
};

export type ApproachFilters = {
  busca: string;
  status: string;
  regularizacao: string;
  de: string;
  ate: string;
  somenteAtivas: boolean;
};

export type NewApproachInput = {
  kind: ApproachKind;
  profileId: string;
  supportId: string;
  dataHoraInicio: string;
  local: string;
  tipoAbordagem: string;
  tipoAtendimento: string;
  fase: string;
  motivo: string;
  providencia: string;
  temPrazo: boolean;
  prazoData: string;
  pessoa?: { nome: string; alcunha: string; cpf: string; rg: string; caracteristicasFisicas: string; vestimentas: string };
  veiculo?: { placa: string; marcaModelo: string; cor: string; condutorNome: string; condutorCpf: string; identificacaoStatus: string; descricaoIdentificacao: string };
};

export type ApproachAttachmentDraft = { id: string; file: File; tipo: TipoAnexoOcorrencia };
export type ApproachAttachmentUploadResult = { enviados: string[]; falhas: { id: string; mensagem: string }[] };

export type ApproachRectificationFields = {
  nome?: string; alcunha?: string; cpf?: string; rg?: string; caracteristicas_fisicas?: string; vestimentas?: string;
  placa?: string; marca_modelo?: string; cor?: string; condutor_nome?: string; condutor_cpf?: string;
  local_abordagem?: string; motivo?: string; observacoes?: string; data_hora_inicio?: string; data_hora_encerramento?: string;
};

export type ApproachConversionInput = {
  tipo_ocorrencia: string;
  gravidade: string;
  forma_solicitacao: string;
  relato: string;
  apoio_id?: string;
  local_ocorrencia?: string;
  sub_tipo_ocorrencia?: string;
  data_hora_inicio?: string;
  data_hora_encerramento?: string;
};

export type ApproachConversionResult = {
  abordagem_id: string;
  ocorrencia_id: string;
  tipo: ApproachKind;
  status: string;
  proximo_passo: string;
};

function safeExtension(name: string): string { return name.toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1] ?? "bin"; }

export async function uploadApproachAttachments(params: { approachId: string; kind: ApproachKind; profileId: string; attachments: ApproachAttachmentDraft[] }): Promise<ApproachAttachmentUploadResult> {
  const result: ApproachAttachmentUploadResult = { enviados: [], falhas: [] };
  if (!supabase) return { enviados: [], falhas: params.attachments.map(({ id }) => ({ id, mensagem: "Serviço de armazenamento indisponível." })) };
  const table = params.kind === "pessoas" ? "abordagens_pessoas" : "abordagens_veiculos";
  const { data: current } = await supabase.from(table).select("anexos").eq("id", params.approachId).maybeSingle();
  let references: ApproachMedia[] = Array.isArray((current as { anexos?: unknown } | null)?.anexos) ? ((current as { anexos: unknown }).anexos as ApproachMedia[]) : [];
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif", "image/bmp", "image/tiff", "video/mp4", "audio/mpeg", "application/pdf"]);
  for (const attachment of params.attachments) {
    const mime = mimetypeAnexo(attachment.file); const tipo = classificarAnexo(attachment.file);
    if (!mime || !tipo || attachment.file.size > MAX_ANEXO_BYTES || !allowed.has(mime)) { result.falhas.push({ id: attachment.id, mensagem: "Use foto, vídeo MP4, áudio MP3 ou PDF com até 1 MiB." }); continue; }
    const hashArquivo = await sha256File(attachment.file);
    const path = `${safePathSegment(params.profileId)}/${params.kind}/${safePathSegment(params.approachId)}/${hashArquivo}.${safeExtension(attachment.file.name)}`;
    const { data: existing } = await supabase.from("abordagem_anexos").select("id,url,metadata").eq("abordagem_id", params.approachId).eq("abordagem_tipo", params.kind).eq("hash_arquivo", hashArquivo).maybeSingle();
    if (existing) {
      result.enviados.push(attachment.id);
      continue;
    }
    let object: { uploadedNow: boolean };
    try {
      object = await ensurePrivateObject(supabase, "anexos", path, attachment.file, hashArquivo, mime);
    } catch {
      result.falhas.push({ id: attachment.id, mensagem: "O Storage recusou o arquivo. Tente novamente." });
      continue;
    }
    const { error: metadataError } = await supabase.from("abordagem_anexos").insert({ abordagem_id: params.approachId, abordagem_tipo: params.kind, nome_arquivo: attachment.file.name.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 255) || "anexo", tipo_arquivo: tipo, tamanho: attachment.file.size, url: path, mime_type: mime, hash_arquivo: hashArquivo, metadata: { armazenamento: "bucket_privado", idempotency_v7: true }, criado_por: params.profileId } as never);
    if (metadataError) {
      const { data: confirmed } = await supabase.from("abordagem_anexos").select("id,url").eq("abordagem_id", params.approachId).eq("abordagem_tipo", params.kind).eq("hash_arquivo", hashArquivo).maybeSingle();
      if (object.uploadedNow && confirmed?.url !== path) await supabase.storage.from("anexos").remove([path]);
      if (confirmed) result.enviados.push(attachment.id);
      else result.falhas.push({ id: attachment.id, mensagem: "Não foi possível registrar o anexo privado." });
      continue;
    }
    result.enviados.push(attachment.id);
    references = [...references, { nome: attachment.file.name, tipo, url: path, mime_type: mime, tamanho: attachment.file.size }];
    await supabase.from(table).update({ anexos: references } as never).eq("id", params.approachId);
  }
  return result;
}

export const APPROACH_FILTERS_EMPTY: ApproachFilters = {
  busca: "",
  status: "",
  regularizacao: "",
  de: "",
  ate: "",
  somenteAtivas: true,
};

export async function createApproach(input: NewApproachInput): Promise<{ id: string }> {
  if (!supabase) throw new Error("Serviço de dados indisponível.");
  if (!input.supportId) throw new Error("Selecione um GM de apoio.");
  if (input.supportId === input.profileId) throw new Error("O GM de apoio deve ser diferente do responsável.");
  const table = input.kind === "pessoas" ? "abordagens_pessoas" : "abordagens_veiculos";
  const common = {
    criado_por: input.profileId,
    guarda_apoio_id: input.supportId,
    data_hora_inicio: input.dataHoraInicio,
    local_abordagem: input.local.trim(),
    tipo_abordagem: input.tipoAbordagem,
    tipo_atendimento: input.tipoAtendimento,
    fase: input.fase,
    motivo: input.motivo.trim(),
    providencia: input.providencia.trim() || null,
    tem_prazo: input.temPrazo,
    prazo_data: input.temPrazo && input.prazoData ? input.prazoData : null,
    status_abordagem: "ativa",
    status_regularizacao: "pendente",
    status_retificacao: "normal",
    esta_ativa: true,
    anexos: [],
  };
  const record = input.kind === "pessoas"
    ? { ...common, nome: input.pessoa?.nome.trim(), alcunha: input.pessoa?.alcunha.trim() || null, cpf: input.pessoa?.cpf.trim() || null, rg: input.pessoa?.rg.trim() || null, caracteristicas_fisicas: input.pessoa?.caracteristicasFisicas.trim() || null, vestimentas: input.pessoa?.vestimentas.trim() || null }
    : { ...common, placa: input.veiculo?.placa.trim().toUpperCase() || null, marca_modelo: input.veiculo?.marcaModelo.trim() || null, cor: input.veiculo?.cor.trim() || null, condutor_nome: input.veiculo?.condutorNome.trim() || null, condutor_cpf: input.veiculo?.condutorCpf.trim() || null, identificacao_status: input.veiculo?.identificacaoStatus, descricao_identificacao: input.veiculo?.descricaoIdentificacao.trim() || null };
  const { data, error } = await supabase.from(table).insert(record as never).select("id").single();
  if (error || !data?.id) {
    const message = error?.message ?? "Não foi possível registrar a abordagem.";
    if (/GM de apoio|apoio/i.test(message)) throw new Error("Selecione um GM de apoio cadastrado e ativo, diferente do responsável.");
    throw new Error(message);
  }
  return { id: data.id as string };
}

function approachTable(kind: ApproachKind): "abordagens_pessoas" | "abordagens_veiculos" {
  return kind === "pessoas" ? "abordagens_pessoas" : "abordagens_veiculos";
}

function nowIso(): string { return new Date().toISOString(); }

export async function finalizarAbordagem(params: { id: string; kind: ApproachKind }): Promise<void> {
  if (!supabase) throw new Error("Serviço de dados indisponível.");
  const { data, error } = await supabase.from(approachTable(params.kind))
    .update({ status_abordagem: "finalizada", data_hora_finalizacao: nowIso(), atualizado_em: nowIso() } as never)
    .eq("id", params.id).eq("status_abordagem", "ativa").select("id").maybeSingle();
  if (error) throw new Error(/permission|not allowed|policy|rls/i.test(error.message) ? "Você não tem permissão para finalizar esta abordagem." : "Não foi possível finalizar a abordagem.");
  if (!data) throw new Error("A abordagem já foi finalizada, cancelada ou não está disponível para você.");
}

export async function solicitarRetificacao(params: { id: string; kind: ApproachKind; profileId: string; fields: ApproachRectificationFields; justificativa: string }): Promise<{ id: string }> {
  if (!supabase) throw new Error("Serviço de dados indisponível.");
  const justificativa = params.justificativa.trim();
  if (justificativa.length < 10) throw new Error("A justificativa deve ter pelo menos 10 caracteres.");
  const table = approachTable(params.kind);
  const { data: original, error: readError } = await supabase.from(table).select("*").eq("id", params.id).maybeSingle();
  if (readError || !original) throw new Error("A abordagem não foi encontrada ou não está disponível para você.");
  const row = original as Record<string, unknown>;
  if (row.status_abordagem !== "finalizada" && row.status_abordagem !== "encerrada") throw new Error("Somente abordagens encerradas podem ser retificadas.");
  if (row.status_retificacao === "pending_rectification") throw new Error("Esta abordagem já possui uma retificação pendente.");
  const changed = Object.fromEntries(Object.entries(params.fields).filter(([, value]) => value !== undefined));
  const changedFields = Object.keys(changed).filter((field) => String(row[field] ?? "").trim() !== String(changed[field] ?? "").trim());
  if (!changedFields.length) throw new Error("Altere pelo menos um campo antes de solicitar a retificação.");
  const newId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const copyFields = ["placa", "marca_modelo", "cor", "motivo", "condutor_nome", "condutor_cpf", "local_abordagem", "latitude", "longitude", "criado_por", "prazo_data", "status_regularizacao", "fase", "tem_prazo", "prazo_vencido", "tipo_abordagem", "reincidencia_count", "observacoes", "anexos", "status_abordagem", "tipo_atendimento", "providencia", "identificacao_status", "descricao_identificacao", "guarda_apoio_id", "nome", "alcunha", "cpf", "rg", "caracteristicas_fisicas", "vestimentas", "data_hora_inicio", "data_hora_encerramento", "data_hora_finalizacao"];
  const next: Record<string, unknown> = { id: newId, abordagem_original_id: params.id, numero_versao: (Number(row.numero_versao) || 1) + 1, status_retificacao: "pending_rectification", esta_ativa: false, solicitacao_retificacao_justificativa: justificativa, solicitada_em: nowIso(), solicitada_por: params.profileId, rejeitada_em: null, rejeitada_por: null, motivo_rejeicao: null, campos_alterados: changedFields, versao_original: row, criado_em: nowIso(), atualizado_em: nowIso() };
  for (const field of copyFields) if (field in row) next[field] = field in changed ? changed[field] : row[field];
  const { data, error } = await supabase.from(table).insert(next as never).select("id").single();
  if (error || !data?.id) throw new Error(/permission|not allowed|policy|rls/i.test(error?.message ?? "") ? "Você não tem permissão para solicitar esta retificação." : "Não foi possível registrar a solicitação de retificação.");
  void (async () => { try { await supabase.rpc("notificar_solicitacao_retificacao"); } catch { /* A gravação principal já foi concluída. */ } })();
  return { id: String(data.id) };
}

export async function converterAbordagemEmOcorrencia(params: { id: string; kind: ApproachKind; dados: ApproachConversionInput }): Promise<ApproachConversionResult> {
  if (!supabase) throw new Error("Serviço de dados indisponível.");
  const { data, error } = await supabase.rpc("gm_convert_approach_to_occurrence", { p_tipo: params.kind, p_abordagem_id: params.id, p_dados: params.dados });
  if (error) {
    const message = error.message ?? "";
    if (/já foi convertida|already/i.test(message)) throw new Error("Esta abordagem já possui uma ocorrência vinculada.");
    if (/permission|permiss|policy|rls/i.test(message)) throw new Error("Você não tem permissão para converter esta abordagem.");
    throw new Error(message || "Não foi possível converter a abordagem em ocorrência.");
  }
  const result = data as Partial<ApproachConversionResult> | null;
  if (!result?.ocorrencia_id) throw new Error("A conversão não retornou a ocorrência criada.");
  return { abordagem_id: String(result.abordagem_id ?? params.id), ocorrencia_id: String(result.ocorrencia_id), tipo: params.kind, status: String(result.status ?? "pending_sync"), proximo_passo: String(result.proximo_passo ?? "revisar_e_completar") };
}

const COMMON_FIELDS = "id,criado_em,data_hora_inicio,data_hora_encerramento,data_hora_finalizacao,status_abordagem,status_regularizacao,status_retificacao,local_abordagem,tipo_abordagem,tipo_atendimento,fase,motivo,observacoes,providencia,identificacao_status,descricao_identificacao,tem_prazo,prazo_data,prazo_vencido,reincidencia_count,criado_por,guarda_apoio_id,numero_versao,esta_ativa,ocorrencia_id,solicitada_em,aprovada_em,rejeitada_em,motivo_rejeicao,anexos";
const PAGE_SIZE = 18;

type RawRow = Record<string, unknown>;

function cleanSearch(value: string): string {
  return value.replace(/[(),]/g, " ").replace(/[*]/g, "").trim().slice(0, 80);
}

function text(row: RawRow, key: string): string | null {
  const value = row[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function approachMedia(value: unknown): ApproachMedia[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry) => ({ nome: text(entry, "nome") ?? "Anexo", tipo: text(entry, "tipo") ?? "", url: text(entry, "url") ?? "", mime_type: text(entry, "mime_type"), tamanho: typeof entry.tamanho === "number" ? entry.tamanho : null }))
    .filter((entry) => Boolean(entry.url));
}

function privatePhoto(value: unknown): PrivateImageReference | null {
  if (!Array.isArray(value)) return null;
  for (const attachment of value) {
    if (!attachment || typeof attachment !== "object") continue;
    const item = attachment as RawRow;
    const name = text(item, "nome");
    const type = text(item, "tipo")?.toLowerCase() ?? "";
    if (type.startsWith("image") || /\.(?:jpe?g|png|webp|gif|avif)$/i.test(name ?? "")) {
      const reference = privateImageReference(item.url);
      if (reference) return reference;
    }
  }
  return null;
}

function toItem(row: RawRow, kind: ApproachKind, directory: Map<string, string>): ApproachItem {
  const createdBy = text(row, "criado_por");
  const supportId = text(row, "guarda_apoio_id");
  return {
    id: String(row.id), kind,
    criado_em: text(row, "criado_em"), data_hora_inicio: text(row, "data_hora_inicio"),
    data_hora_encerramento: text(row, "data_hora_encerramento"), data_hora_finalizacao: text(row, "data_hora_finalizacao"),
    status_abordagem: text(row, "status_abordagem"), status_regularizacao: text(row, "status_regularizacao"),
    status_retificacao: text(row, "status_retificacao"), local_abordagem: text(row, "local_abordagem"),
    tipo_abordagem: text(row, "tipo_abordagem"), tipo_atendimento: text(row, "tipo_atendimento"), fase: text(row, "fase"),
    motivo: text(row, "motivo"), observacoes: text(row, "observacoes"), providencia: text(row, "providencia"),
    identificacao_status: text(row, "identificacao_status"), descricao_identificacao: text(row, "descricao_identificacao"),
    tem_prazo: typeof row.tem_prazo === "boolean" ? row.tem_prazo : null, prazo_data: text(row, "prazo_data"),
    prazo_vencido: typeof row.prazo_vencido === "boolean" ? row.prazo_vencido : null,
    reincidencia_count: typeof row.reincidencia_count === "number" ? row.reincidencia_count : null,
    criado_por: createdBy, guarda_apoio_id: supportId, numero_versao: typeof row.numero_versao === "number" ? row.numero_versao : null,
    esta_ativa: typeof row.esta_ativa === "boolean" ? row.esta_ativa : null, ocorrencia_id: text(row, "ocorrencia_id"), solicitada_em: text(row, "solicitada_em"),
    aprovada_em: text(row, "aprovada_em"), rejeitada_em: text(row, "rejeitada_em"), motivo_rejeicao: text(row, "motivo_rejeicao"),
    photo: privatePhoto(row.anexos), attachments: approachMedia(row.anexos), creatorName: createdBy ? directory.get(createdBy) ?? null : null,
    supportName: supportId ? directory.get(supportId) ?? null : null,
    pessoa: kind === "pessoas" ? { nome: text(row, "nome"), alcunha: text(row, "alcunha"), cpf: text(row, "cpf"), rg: text(row, "rg"), caracteristicas_fisicas: text(row, "caracteristicas_fisicas"), vestimentas: text(row, "vestimentas") } : null,
    veiculo: kind === "veiculos" ? { placa: text(row, "placa"), marca_modelo: text(row, "marca_modelo"), cor: text(row, "cor"), condutor_nome: text(row, "condutor_nome"), condutor_cpf: text(row, "condutor_cpf") } : null,
  };
}

async function loadKind(kind: ApproachKind, filters: ApproachFilters, page: number): Promise<{ items: ApproachItem[]; total: number }> {
  if (!supabase) throw new Error("Serviço de dados indisponível.");
  const table = kind === "pessoas" ? "abordagens_pessoas" : "abordagens_veiculos";
  const fields = kind === "pessoas"
    ? `${COMMON_FIELDS},nome,alcunha,cpf,rg,caracteristicas_fisicas,vestimentas`
    : `${COMMON_FIELDS},placa,marca_modelo,cor,condutor_nome,condutor_cpf`;
  let query = supabase.from(table).select(fields, { count: "exact" }).order("data_hora_inicio", { ascending: false, nullsFirst: false }).range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
  if (filters.somenteAtivas) query = query.eq("esta_ativa", true);
  if (filters.status) query = query.eq("status_abordagem", filters.status);
  if (filters.regularizacao) query = query.eq("status_regularizacao", filters.regularizacao);
  if (filters.de) query = query.gte("data_hora_inicio", `${filters.de}T00:00:00`);
  if (filters.ate) query = query.lte("data_hora_inicio", `${filters.ate}T23:59:59`);
  const search = cleanSearch(filters.busca);
  if (search) {
    const fieldsForSearch = kind === "pessoas" ? ["nome", "alcunha", "cpf", "rg", "local_abordagem", "motivo"] : ["placa", "marca_modelo", "condutor_nome", "local_abordagem", "motivo"];
    query = query.or(fieldsForSearch.map((field) => `${field}.ilike.%${search}%`).join(","));
  }
  const { data, error, count } = await query;
  if (error) throw error;
  return { items: ((data ?? []) as unknown as RawRow[]).map((row) => toItem(row, kind, new Map())), total: count ?? 0 };
}

export async function loadApproaches(filters: ApproachFilters, page: number): Promise<{ items: ApproachItem[]; total: number; hasMore: boolean }> {
  const [people, vehicles] = await Promise.all([loadKind("pessoas", filters, page), loadKind("veiculos", filters, page)]);
  const ids = [...new Set([...people.items, ...vehicles.items].flatMap((item) => [item.criado_por, item.guarda_apoio_id]).filter((id): id is string => Boolean(id)))];
  let directory = new Map<string, string>();
  if (supabase && ids.length) {
    const { data } = await supabase.from("usuarios").select("id,apelido").in("id", ids).limit(ids.length);
    directory = new Map((data ?? []).map((row) => [row.id, row.apelido?.trim() ? `GM ${row.apelido.trim().replace(/^GM\s+/i, "")}` : "GM sem apelido"]));
  }
  const items = [...people.items, ...vehicles.items].map((item) => ({ ...item, creatorName: item.criado_por ? directory.get(item.criado_por) ?? null : null, supportName: item.guarda_apoio_id ? directory.get(item.guarda_apoio_id) ?? null : null })).sort((a, b) => Date.parse(b.data_hora_inicio ?? b.criado_em ?? "") - Date.parse(a.data_hora_inicio ?? a.criado_em ?? ""));
  return { items, total: people.total + vehicles.total, hasMore: people.items.length === PAGE_SIZE || vehicles.items.length === PAGE_SIZE };
}
