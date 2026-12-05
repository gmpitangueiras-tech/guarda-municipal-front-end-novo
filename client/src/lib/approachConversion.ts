import type { ApproachConversionInput, ApproachKind } from "@/lib/abordagens";
import { supabase } from "@/lib/supabase";

/**
 * Prévia do mapeamento abordagem → ocorrência.
 *
 * A fonte da verdade é a RPC `gm_approach_conversion_draft` (migration
 * 20261205_approach_to_occurrence_mapping.sql). Ela informa o que será
 * reaproveitado da abordagem, o que recebe valor padrão e precisa de
 * confirmação, e o que não tem correspondência e exige preenchimento manual.
 * Nenhuma decisão de permissão ou de mapeamento é tomada só no navegador.
 */

export type ConversionStatus = "disponivel" | "realizada" | "indisponivel";
export type ConversionOrigin = "abordagem" | "padrao" | "manual";

export type ConversionFieldKey =
  | "tipo_ocorrencia"
  | "sub_tipo_ocorrencia"
  | "gravidade"
  | "forma_solicitacao"
  | "local_ocorrencia"
  | "relato"
  | "data_hora_inicio"
  | "data_hora_encerramento"
  | "apoio_id";

export type ConversionField = {
  chave: ConversionFieldKey;
  rotulo: string;
  valor: string;
  origem: ConversionOrigin;
  obrigatorio: boolean;
  pendente: boolean;
};

export type ConversionTeamMember = {
  id: string;
  papel: string;
  nome: string | null;
  matricula: string | null;
  perfil: string | null;
};

export type ConversionAttachment = {
  nome: string | null;
  tipo?: string | null;
  mime_type?: string | null;
  tamanho?: number | null;
};

export type ApproachConversionDraft = {
  status: ConversionStatus;
  pode_converter: boolean;
  motivo: string | null;
  papel: string | null;
  referencia: string;
  ocorrencia_id: string | null;
  abordagem: {
    id: string;
    tipo: ApproachKind;
    titulo: string;
    subtitulo: string;
    local: string | null;
    inicio: string | null;
    encerramento: string | null;
    status_abordagem: string | null;
    status_retificacao: string | null;
    tipo_abordagem: string | null;
    tipo_atendimento: string | null;
    fase: string | null;
    responsavel: string | null;
    apoio: string | null;
    latitude: number | null;
    longitude: number | null;
    anexos_quantidade: number;
  };
  campos: ConversionField[];
  pendentes: ConversionFieldKey[];
  identificacao: string | null;
  equipe: ConversionTeamMember[];
  anexos: ConversionAttachment[];
  anexos_quantidade: number;
};

export const CONVERSION_STATUS_LABEL: Record<ConversionStatus, string> = {
  disponivel: "Conversão disponível",
  realizada: "Conversão realizada",
  indisponivel: "Conversão indisponível",
};

export const ORIGEM_LABEL: Record<ConversionOrigin, string> = {
  abordagem: "Reaproveitado da abordagem",
  padrao: "Valor padrão — confirmar",
  manual: "Preencher manualmente",
};

const FIELD_KEYS: ConversionFieldKey[] = [
  "tipo_ocorrencia",
  "sub_tipo_ocorrencia",
  "gravidade",
  "forma_solicitacao",
  "local_ocorrencia",
  "relato",
  "data_hora_inicio",
  "data_hora_encerramento",
  "apoio_id",
];

function text(value: unknown): string {
  return typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
}

function nullableText(value: unknown): string | null {
  const parsed = text(value).trim();
  return parsed ? parsed : null;
}

function number(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function status(value: unknown): ConversionStatus {
  return value === "realizada" || value === "indisponivel" ? value : "disponivel";
}

function origin(value: unknown): ConversionOrigin {
  return value === "abordagem" || value === "manual" ? value : "padrao";
}

function parseField(raw: unknown): ConversionField | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const chave = text(row.chave) as ConversionFieldKey;
  if (!FIELD_KEYS.includes(chave)) return null;
  return {
    chave,
    rotulo: nullableText(row.rotulo) ?? chave,
    valor: text(row.valor),
    origem: origin(row.origem),
    obrigatorio: row.obrigatorio === true,
    pendente: row.pendente === true,
  };
}

function parseTeam(raw: unknown): ConversionTeamMember[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry) => ({
      id: text(entry.id),
      papel: text(entry.papel),
      nome: nullableText(entry.nome),
      matricula: nullableText(entry.matricula),
      perfil: nullableText(entry.perfil),
    }))
    .filter((entry) => Boolean(entry.id));
}

function parseAttachments(raw: unknown): ConversionAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry) => ({
      nome: nullableText(entry.nome),
      tipo: nullableText(entry.tipo),
      mime_type: nullableText(entry.mime_type),
      tamanho: number(entry.tamanho),
    }))
    .filter((entry) => Boolean(entry.nome));
}

function parseDraft(raw: unknown, kind: ApproachKind, id: string): ApproachConversionDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const approach = (row.abordagem && typeof row.abordagem === "object" ? row.abordagem : {}) as Record<string, unknown>;
  const campos = Array.isArray(row.campos)
    ? row.campos.map(parseField).filter((field): field is ConversionField => Boolean(field))
    : [];
  const pendentes = Array.isArray(row.pendentes)
    ? row.pendentes.filter((entry): entry is ConversionFieldKey => FIELD_KEYS.includes(entry as ConversionFieldKey))
    : campos.filter((field) => field.pendente).map((field) => field.chave);

  return {
    status: status(row.status),
    pode_converter: row.pode_converter === true && status(row.status) === "disponivel",
    motivo: nullableText(row.motivo),
    papel: nullableText(row.papel),
    referencia: nullableText(row.referencia) ?? "AB",
    ocorrencia_id: nullableText(row.ocorrencia_id),
    abordagem: {
      id: nullableText(approach.id) ?? id,
      tipo: kind,
      titulo: nullableText(approach.titulo) ?? "",
      subtitulo: nullableText(approach.subtitulo) ?? "",
      local: nullableText(approach.local),
      inicio: nullableText(approach.inicio),
      encerramento: nullableText(approach.encerramento),
      status_abordagem: nullableText(approach.status_abordagem),
      status_retificacao: nullableText(approach.status_retificacao),
      tipo_abordagem: nullableText(approach.tipo_abordagem),
      tipo_atendimento: nullableText(approach.tipo_atendimento),
      fase: nullableText(approach.fase),
      responsavel: nullableText(approach.responsavel),
      apoio: nullableText(approach.apoio),
      latitude: number(approach.latitude),
      longitude: number(approach.longitude),
      anexos_quantidade: number(approach.anexos_quantidade) ?? 0,
    },
    campos,
    pendentes,
    identificacao: nullableText(row.identificacao),
    equipe: parseTeam(row.equipe),
    anexos: parseAttachments(row.anexos),
    anexos_quantidade: number(row.anexos_quantidade) ?? 0,
  };
}

/**
 * Consulta a prévia server-side. Retorna `null` quando a RPC ainda não foi
 * publicada no projeto, para que a tela continue com os valores locais.
 */
export async function loadApproachConversionDraft(kind: ApproachKind, approachId: string): Promise<ApproachConversionDraft | null> {
  if (!supabase) throw new Error("Serviço de dados indisponível.");
  const { data, error } = await supabase.rpc("gm_approach_conversion_draft", { p_tipo: kind, p_abordagem_id: approachId });
  if (error) {
    if (/could not find the function|does not exist|schema cache|PGRST202/i.test(error.message)) return null;
    if (/permission|permiss|policy|rls/i.test(error.message)) throw new Error("Você não tem permissão para consultar a conversão desta abordagem.");
    throw new Error(error.message || "Não foi possível consultar o mapeamento da conversão.");
  }
  return parseDraft(data, kind, approachId);
}

/** Converte a prévia no payload aceito por gm_convert_approach_to_occurrence. */
export function conversionInputFromDraft(draft: ApproachConversionDraft): Partial<ApproachConversionInput> {
  const value = (key: ConversionFieldKey) => draft.campos.find((field) => field.chave === key)?.valor ?? "";
  return {
    tipo_ocorrencia: value("tipo_ocorrencia") || "outro",
    sub_tipo_ocorrencia: value("sub_tipo_ocorrencia"),
    gravidade: value("gravidade") || "media",
    forma_solicitacao: value("forma_solicitacao") || "Diretamente com a Guarda Municipal",
    apoio_id: value("apoio_id") || undefined,
    local_ocorrencia: value("local_ocorrencia"),
    relato: value("relato"),
    data_hora_inicio: value("data_hora_inicio"),
    data_hora_encerramento: value("data_hora_encerramento"),
  };
}

export function conversionFieldOrigin(draft: ApproachConversionDraft | null, key: ConversionFieldKey): ConversionOrigin | null {
  return draft?.campos.find((field) => field.chave === key)?.origem ?? null;
}
