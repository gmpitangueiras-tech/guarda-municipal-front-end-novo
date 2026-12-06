import { getAuthenticatedProfile } from "@/lib/auth";
import { isMuralImageMime, prepareMuralImageFile, type MuralImageDraft } from "@/lib/muralMedia";
import { supabase } from "@/lib/supabase";

export const MURAL_CATEGORIES = [
  "noticia",
  "procurado",
  "desaparecido",
  "ordem_servico",
  "alerta",
  "informativo",
] as const;

export type MuralCategory = (typeof MURAL_CATEGORIES)[number];
export type MuralReactionType = "like" | "olhos" | "alerta" | "ok" | "duvida";

export type MuralAttachment = {
  nome?: string;
  url: string;
  url_thumb?: string | null;
  tipo?: string;
  tipo_arquivo?: string;
  mime_type?: string | null;
  tamanho?: number | null;
  [key: string]: unknown;
};

export type MuralAuthor = {
  id: string;
  nome_completo: string | null;
  apelido: string | null;
  perfil: string | null;
};

export type MuralComment = {
  id: string;
  aviso_id: string;
  usuario_id: string;
  comentario: string;
  criado_em: string | null;
  autor: MuralAuthor | null;
};

export type MuralReactionCounts = Record<MuralReactionType, number>;

export type MuralNotice = {
  id: string;
  titulo: string;
  conteudo: string;
  tipo: MuralCategory;
  imagem_url: string | null;
  prioridade: boolean;
  criado_por: string;
  criado_em: string | null;
  atualizado_em: string | null;
  localizacao: string | null;
  tag: string | null;
  anexos: MuralAttachment[];
  autor: MuralAuthor | null;
  comentariosPreview: MuralComment[];
  reacoes: MuralReactionCounts;
  minhaReacao: MuralReactionType | null;
};

export type MuralNoticeFilters = {
  busca?: string;
  categoria?: MuralCategory | "todos" | null;
  de?: string;
  ate?: string;
};

export type MuralNoticeInput = {
  titulo: string;
  conteudo: string;
  tipo: MuralCategory;
  prioridade?: boolean;
  localizacao?: string | null;
  tag?: string | null;
};

export type MuralPage<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

export type CreateMuralNoticeResult = {
  notice: MuralNotice;
  notificationError: string | null;
};

export type MuralImageUploadResult = {
  uploadedIds: string[];
  attachments: MuralAttachment[];
  failures: Array<{ id: string; message: string }>;
  orphanedPaths: string[];
};

export type MuralInteractionSummary = {
  counts: MuralReactionCounts;
  myReaction: MuralReactionType | null;
};

const NOTICE_TABLE = "mural_avisos";
const COMMENT_TABLE = "mural_comentarios";
const REACTION_TABLE = "mural_reações";
const READ_TABLE = "mural_leituras";
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 20;
const MAX_COMMENT_LENGTH = 1000;
export const MAX_MURAL_IMAGES = 6;
export const MAX_MURAL_IMAGE_BYTES = 1_048_576;
const MAX_TITLE_LENGTH = 180;
const MAX_CONTENT_LENGTH = 20_000;
const MAX_LOCATION_LENGTH = 160;
const MAX_TAG_LENGTH = 80;
const TIME_ZONE = "America/Sao_Paulo";

const NOTICE_FIELDS =
  "id,titulo,conteudo,tipo,imagem_url,prioridade,criado_por,criado_em,atualizado_em,localizacao,tag,anexos";
const NOTICE_AUTHOR_RELATION =
  "autor:usuarios!mural_avisos_criado_por_fkey(id,nome_completo,apelido,perfil)";
const COMMENT_AUTHOR_RELATION =
  "autor:usuarios!mural_comentarios_usuario_id_fkey(id,nome_completo,apelido,perfil)";
const COMMENT_PREVIEW_RELATION =
  `mural_comentarios!mural_comentarios_aviso_id_fkey(id,aviso_id,usuario_id,comentario,criado_em,${COMMENT_AUTHOR_RELATION})`;
const REACTION_TYPES: readonly MuralReactionType[] = ["like", "olhos", "alerta", "ok", "duvida"];

function requireSupabase() {
  if (!supabase) throw new Error("Serviço do Mural indisponível.");
  return supabase;
}

async function requireActiveProfile() {
  const profile = await getAuthenticatedProfile();
  if (!profile) throw new Error("Sessão não identificada ou perfil inativo. Entre novamente.");
  return profile;
}

function isCategory(value: unknown): value is MuralCategory {
  return typeof value === "string" && MURAL_CATEGORIES.includes(value as MuralCategory);
}

function isReactionType(value: unknown): value is MuralReactionType {
  return typeof value === "string" && REACTION_TYPES.includes(value as MuralReactionType);
}

function emptyReactionCounts(): MuralReactionCounts {
  return { like: 0, olhos: 0, alerta: 0, ok: 0, duvida: 0 };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function relationOne(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) return value.length ? asRecord(value[0]) : null;
  return value && typeof value === "object" ? asRecord(value) : null;
}

function normalizeAuthor(value: unknown): MuralAuthor | null {
  const row = relationOne(value);
  if (!row || typeof row.id !== "string") return null;
  return {
    id: row.id,
    nome_completo: asText(row.nome_completo),
    apelido: asText(row.apelido),
    perfil: asText(row.perfil),
  };
}

function normalizeAttachments(value: unknown): MuralAttachment[] {
  let parsed = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed) as unknown;
    } catch {
      return [{ url: "" }];
    }
  }
  if (parsed == null) return [];
  if (!Array.isArray(parsed)) return [{ url: "" }];
  return parsed.flatMap((entry) => {
    const row = asRecord(entry);
    const url = asText(row.url) ?? asText(row.path) ?? "";
    return [{
      ...row,
      url,
      nome: asText(row.nome) ?? undefined,
      url_thumb: asText(row.url_thumb),
      tipo: asText(row.tipo) ?? undefined,
      tipo_arquivo: asText(row.tipo_arquivo) ?? undefined,
      mime_type: asText(row.mime_type),
      tamanho: typeof row.tamanho === "number" && Number.isFinite(row.tamanho) ? row.tamanho : null,
    } as MuralAttachment];
  });
}

function rawAttachmentList(value: unknown): unknown[] | null {
  let parsed = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed) as unknown;
    } catch {
      return null;
    }
  }
  if (parsed == null) return [];
  return Array.isArray(parsed) ? parsed : null;
}

/** Remove exclusivamente um objeto cujo path foi gerado nesta operação. */
async function removeNewMuralObject(path: string): Promise<boolean> {
  try {
    const { error } = await requireSupabase().storage.from("anexos").remove([path]);
    return !error;
  } catch {
    return false;
  }
}

function createMuralUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  if (typeof crypto === "undefined" || typeof crypto.getRandomValues !== "function") {
    throw new Error("Este navegador não oferece geração segura de identificadores para anexos.");
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function safeMuralFilename(value: string): string {
  return value.normalize("NFC").replace(/[\\/\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) || "imagem";
}

function normalizeComment(value: unknown): MuralComment | null {
  const row = asRecord(value);
  if (typeof row.id !== "string" || typeof row.aviso_id !== "string" || typeof row.usuario_id !== "string") return null;
  return {
    id: row.id,
    aviso_id: row.aviso_id,
    usuario_id: row.usuario_id,
    comentario: typeof row.comentario === "string" ? row.comentario : "",
    criado_em: asText(row.criado_em),
    autor: normalizeAuthor(row.autor),
  };
}

function normalizeNotice(value: unknown, profileId: string, commentPreview: unknown[] = []): MuralNotice {
  const row = asRecord(value);
  if (typeof row.id !== "string" || !isCategory(row.tipo)) {
    throw new Error("O aviso retornado possui dados incompatíveis com o contrato atual do Mural.");
  }
  const comments = commentPreview.map(normalizeComment).filter((comment): comment is MuralComment => Boolean(comment));
  return {
    id: row.id,
    titulo: typeof row.titulo === "string" ? row.titulo : "",
    conteudo: typeof row.conteudo === "string" ? row.conteudo : "",
    tipo: row.tipo,
    imagem_url: asText(row.imagem_url),
    prioridade: row.prioridade === true,
    criado_por: typeof row.criado_por === "string" ? row.criado_por : "",
    criado_em: asText(row.criado_em),
    atualizado_em: asText(row.atualizado_em),
    localizacao: asText(row.localizacao),
    tag: asText(row.tag),
    anexos: normalizeAttachments(row.anexos),
    autor: normalizeAuthor(row.autor),
    comentariosPreview: comments,
    reacoes: emptyReactionCounts(),
    minhaReacao: null,
  };
}

function normalizeDateOnly(value: string | undefined, label: string): string | null {
  if (!value?.trim()) return null;
  const date = value.trim();
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error(`${label} deve estar no formato de data válido.`);
  const [, year, month, day] = match;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (parsed.getUTCFullYear() !== Number(year) || parsed.getUTCMonth() !== Number(month) - 1 || parsed.getUTCDate() !== Number(day)) {
    throw new Error(`${label} não é uma data válida.`);
  }
  return date;
}

function validatedFilters(filters: MuralNoticeFilters): {
  search: string;
  category: MuralCategory | null;
  from: string | null;
  to: string | null;
} {
  const search = (filters.busca ?? "")
    .normalize("NFC")
    // Apenas texto simples chega ao parser do PostgREST; operadores, curingas e
    // delimitadores de `.or()` são removidos, não interpolados sem tratamento.
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  const category = filters.categoria && filters.categoria !== "todos" ? filters.categoria : null;
  if (category && !isCategory(category)) throw new Error("A categoria selecionada não é válida.");
  const from = normalizeDateOnly(filters.de, "A data inicial");
  const to = normalizeDateOnly(filters.ate, "A data final");
  if (from && to && to < from) throw new Error("A data final deve ser igual ou posterior à data inicial.");
  return { search, category, from, to };
}

function validateNoticeInput(input: MuralNoticeInput): {
  titulo: string;
  conteudo: string;
  tipo: MuralCategory;
  prioridade: boolean;
  localizacao: string | null;
  tag: string | null;
} {
  const titulo = input.titulo.normalize("NFC").trim();
  const conteudo = input.conteudo.normalize("NFC").trim();
  if (!titulo) throw new Error("Informe o título do aviso.");
  if (titulo.length > MAX_TITLE_LENGTH) throw new Error(`O título deve ter no máximo ${MAX_TITLE_LENGTH} caracteres.`);
  if (!conteudo) throw new Error("Informe o conteúdo do aviso.");
  if (conteudo.length > MAX_CONTENT_LENGTH) throw new Error(`O conteúdo deve ter no máximo ${MAX_CONTENT_LENGTH} caracteres.`);
  if (!isCategory(input.tipo)) throw new Error("Selecione uma categoria válida.");
  const localizacao = input.localizacao?.normalize("NFC").trim() || null;
  const tag = input.tag?.normalize("NFC").trim() || null;
  if (localizacao && localizacao.length > MAX_LOCATION_LENGTH) throw new Error(`A localização deve ter no máximo ${MAX_LOCATION_LENGTH} caracteres.`);
  if (tag && tag.length > MAX_TAG_LENGTH) throw new Error(`A tag deve ter no máximo ${MAX_TAG_LENGTH} caracteres.`);
  return { titulo, conteudo, tipo: input.tipo, prioridade: input.prioridade === true, localizacao, tag };
}

function normalizePage(page: number, pageSize: number): { page: number; pageSize: number } {
  if (!Number.isInteger(page) || page < 0) throw new Error("A página solicitada não é válida.");
  if (!Number.isFinite(pageSize)) throw new Error("O tamanho da página não é válido.");
  return { page, pageSize: Math.min(MAX_PAGE_SIZE, Math.max(1, Math.trunc(pageSize))) };
}

function attachReactionSummary(
  notices: MuralNotice[],
  reactionRows: unknown[],
  profileId: string,
): MuralNotice[] {
  const byNotice = new Map<string, MuralReactionCounts>();
  const mine = new Map<string, MuralReactionType>();
  for (const value of reactionRows) {
    const row = asRecord(value);
    if (typeof row.aviso_id !== "string" || !isReactionType(row.tipo)) continue;
    const counts = byNotice.get(row.aviso_id) ?? emptyReactionCounts();
    counts[row.tipo] += 1;
    byNotice.set(row.aviso_id, counts);
    if (row.usuario_id === profileId) mine.set(row.aviso_id, row.tipo);
  }
  return notices.map((notice) => ({
    ...notice,
    reacoes: byNotice.get(notice.id) ?? emptyReactionCounts(),
    minhaReacao: mine.get(notice.id) ?? null,
  }));
}

async function loadReactionRows(noticeIds: string[]): Promise<unknown[]> {
  if (noticeIds.length === 0) return [];
  const client = requireSupabase();
  const batchSize = 1000;
  const rows: unknown[] = [];
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await client
      .from(REACTION_TABLE)
      .select("id,aviso_id,usuario_id,tipo")
      .in("aviso_id", noticeIds)
      .order("aviso_id", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + batchSize - 1);
    if (error) throw new Error("Não foi possível carregar as reações dos avisos.");
    const page = (data ?? []) as unknown[];
    rows.push(...page);
    if (page.length < batchSize) break;
  }
  return rows;
}

/**
 * Lista paginada e enriquecida em lote: avisos, autor/comentários por relações
 * PostgREST e reações em consultas paginadas compartilhadas por toda a página.
 */
export async function listMuralNotices(
  filters: MuralNoticeFilters = {},
  page = 0,
  pageSize = DEFAULT_PAGE_SIZE,
): Promise<MuralPage<MuralNotice>> {
  const client = requireSupabase();
  const profile = await requireActiveProfile();
  const normalized = validatedFilters(filters);
  const paging = normalizePage(page, pageSize);
  const offset = paging.page * paging.pageSize;
  const fields = `${NOTICE_FIELDS},${NOTICE_AUTHOR_RELATION},${COMMENT_PREVIEW_RELATION}`;

  let query = client
    .from(NOTICE_TABLE)
    .select(fields, { count: "exact" })
    .order("prioridade", { ascending: false })
    .order("criado_em", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .range(offset, offset + paging.pageSize - 1)
    .order("criado_em", { ascending: false, referencedTable: "mural_comentarios" })
    .limit(2, { referencedTable: "mural_comentarios" });

  if (normalized.category) query = query.eq("tipo", normalized.category);
  if (normalized.from) query = query.gte("criado_em", `${normalized.from}T00:00:00`);
  if (normalized.to) query = query.lte("criado_em", `${normalized.to}T23:59:59.999999`);
  if (normalized.search) {
    const pattern = `%${normalized.search}%`;
    query = query.or(`titulo.ilike.${pattern},conteudo.ilike.${pattern}`);
  }

  const { data, error, count } = await query;
  if (error) throw new Error("Não foi possível carregar os avisos do Mural.");
  const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
  const notices = rows.map((row) => {
    const related = Array.isArray(row.mural_comentarios) ? row.mural_comentarios : [];
    return normalizeNotice(row, profile.id, related);
  });
  const noticeIds = notices.map(({ id }) => id);
  if (noticeIds.length === 0) {
    const total = count ?? 0;
    return { items: [], total, page: paging.page, pageSize: paging.pageSize, hasMore: offset + 0 < total };
  }

  const reactions = await loadReactionRows(noticeIds);
  const items = attachReactionSummary(notices, reactions, profile.id);
  const total = count ?? 0;
  return { items, total, page: paging.page, pageSize: paging.pageSize, hasMore: offset + items.length < total };
}

export async function loadMuralNoticeDetail(noticeId: string): Promise<MuralNotice> {
  if (!noticeId.trim()) throw new Error("Informe o aviso que deseja abrir.");
  const client = requireSupabase();
  const profile = await requireActiveProfile();
  const { data, error } = await client
    .from(NOTICE_TABLE)
    .select(`${NOTICE_FIELDS},${NOTICE_AUTHOR_RELATION}`)
    .eq("id", noticeId)
    .maybeSingle();
  if (error || !data) throw new Error("Aviso não encontrado ou sem permissão de leitura.");
  const notice = normalizeNotice(data, profile.id);
  const summary = await fetchMuralInteractionSummary(noticeId, profile.id);
  return { ...notice, reacoes: summary.counts, minhaReacao: summary.myReaction };
}

async function fetchMuralInteractionSummary(
  noticeId: string,
  currentProfileId: string,
): Promise<MuralInteractionSummary> {
  const data = await loadReactionRows([noticeId]);
  const counts = emptyReactionCounts();
  let myReaction: MuralReactionType | null = null;
  for (const value of data) {
    const row = asRecord(value);
    if (!isReactionType(row.tipo)) continue;
    counts[row.tipo] += 1;
    if (row.usuario_id === currentProfileId) myReaction = row.tipo;
  }
  return { counts, myReaction };
}

export async function loadMuralInteractionSummary(noticeId: string): Promise<MuralInteractionSummary> {
  const profile = await requireActiveProfile();
  return fetchMuralInteractionSummary(noticeId, profile.id);
}

/**
 * Comentários sob demanda e paginados; autores são carregados por uma única
 * relação embutida, sem uma consulta por comentário.
 */
export async function listMuralComments(
  noticeId: string,
  page = 0,
  pageSize = 20,
): Promise<MuralPage<MuralComment>> {
  if (!noticeId.trim()) throw new Error("Informe o aviso para carregar os comentários.");
  const client = requireSupabase();
  await requireActiveProfile();
  const paging = normalizePage(page, Math.min(pageSize, 50));
  const start = paging.page * paging.pageSize;
  const { data, error, count } = await client
    .from(COMMENT_TABLE)
    .select(`id,aviso_id,usuario_id,comentario,criado_em,${COMMENT_AUTHOR_RELATION}`, { count: "exact" })
    .eq("aviso_id", noticeId)
    .order("criado_em", { ascending: true, nullsFirst: false })
    .order("id", { ascending: true })
    .range(start, start + paging.pageSize - 1);
  if (error) throw new Error("Não foi possível carregar os comentários.");
  const items = ((data ?? []) as unknown[]).map(normalizeComment).filter((comment): comment is MuralComment => Boolean(comment));
  const total = count ?? 0;
  return { items, total, page: paging.page, pageSize: paging.pageSize, hasMore: start + items.length < total };
}

export async function createMuralNotice(input: MuralNoticeInput): Promise<CreateMuralNoticeResult> {
  const client = requireSupabase();
  const profile = await requireActiveProfile();
  const values = validateNoticeInput(input);
  const { data, error } = await client
    .from(NOTICE_TABLE)
    .insert({
      ...values,
      criado_por: profile.id,
      anexos: [],
    })
    .select(`${NOTICE_FIELDS},${NOTICE_AUTHOR_RELATION}`)
    .single();
  if (error || !data) throw new Error("Não foi possível publicar o aviso. Confira sua permissão e tente novamente.");

  // A persistência principal já ocorreu: falha de notificação é devolvida à UI,
  // nunca como erro de publicação que incentive um INSERT duplicado.
  let notificationError: string | null = null;
  try {
    const { error: rpcError } = await client.rpc("gm_emit_notification", {
      p_event: "new_mural",
      p_record_id: data.id,
      p_entity: null,
    });
    if (rpcError) notificationError = "O aviso foi publicado, mas não foi possível emitir a notificação.";
  } catch {
    notificationError = "O aviso foi publicado, mas não foi possível emitir a notificação.";
  }

  return { notice: normalizeNotice(data, profile.id), notificationError };
}

export async function updateMuralNotice(noticeId: string, input: MuralNoticeInput): Promise<MuralNotice> {
  if (!noticeId.trim()) throw new Error("Informe o aviso que deseja editar.");
  const client = requireSupabase();
  const profile = await requireActiveProfile();
  const values = validateNoticeInput(input);
  const { data, error } = await client
    .from(NOTICE_TABLE)
    .update(values)
    .eq("id", noticeId)
    .select(`${NOTICE_FIELDS},${NOTICE_AUTHOR_RELATION}`)
    .maybeSingle();
  if (error || !data) throw new Error("Não foi possível atualizar o aviso. Verifique sua permissão ou se ele ainda existe.");
  return normalizeNotice(data, profile.id);
}

/**
 * Envia somente imagens para o prefixo exato autorizado pela policy do Mural.
 * Uploads bem-sucedidos são associados em um único UPDATE versionado do aviso;
 * em falha, só tenta remover os objetos recém-criados nesta chamada.
 */
export async function uploadMuralImages(
  noticeId: string,
  drafts: MuralImageDraft[],
): Promise<MuralImageUploadResult> {
  if (!noticeId.trim()) throw new Error("Publique o aviso antes de enviar imagens.");
  const client = requireSupabase();
  const profile = await requireActiveProfile();
  const result: MuralImageUploadResult = { uploadedIds: [], attachments: [], failures: [], orphanedPaths: [] };
  if (drafts.length === 0) return result;

  const { data: notice, error: readError } = await client
    .from(NOTICE_TABLE)
    .select("id,anexos,imagem_url,atualizado_em")
    .eq("id", noticeId)
    .maybeSingle();
  if (readError || !notice) throw new Error("O aviso não foi encontrado ou não está disponível para anexos.");
  if (typeof notice.atualizado_em !== "string") {
    throw new Error("O aviso não tem versão de atualização compatível; nenhum arquivo foi enviado.");
  }

  const originalMetadata = rawAttachmentList(notice.anexos);
  if (!originalMetadata) {
    throw new Error("Os metadados de anexos deste aviso não puderam ser lidos com segurança; nenhum arquivo foi enviado.");
  }
  const legacyImageCount = typeof notice.imagem_url === "string" && notice.imagem_url.trim() ? 1 : 0;
  const availableSlots = Math.max(0, MAX_MURAL_IMAGES - originalMetadata.length - legacyImageCount);
  const uploaded: Array<{ draftId: string; path: string; attachment: MuralAttachment }> = [];
  const candidates = drafts.slice(0, availableSlots);
  for (const draft of drafts.slice(availableSlots)) {
    result.failures.push({ id: draft.id, message: `O aviso aceita no máximo ${MAX_MURAL_IMAGES} imagens.` });
  }

  for (const draft of candidates) {
    let path: string | null = null;
    try {
      const file = await prepareMuralImageFile(draft.file);
      if (!isMuralImageMime(file.type) || file.size <= 0 || file.size > MAX_MURAL_IMAGE_BYTES) {
        throw new Error("Use uma imagem JPEG, PNG ou WebP com até 1 MiB após a redução.");
      }
      const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
      path = `${profile.id}/mural/${noticeId}/${createMuralUuid()}.${extension}`;
      const { error: uploadError } = await client.storage.from("anexos").upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });
      if (uploadError) {
        const cleanupFailed = !(await removeNewMuralObject(path));
        if (cleanupFailed) result.orphanedPaths.push(path);
        result.failures.push({
          id: draft.id,
          message: cleanupFailed
            ? "O Storage recusou a imagem e a limpeza não pôde ser confirmada; verifique o objeto antes de reenviar."
            : "O Storage recusou a imagem. Verifique seu perfil, o formato, o limite de 1 MiB e tente novamente.",
        });
        continue;
      }
      const attachment: MuralAttachment = {
        nome: safeMuralFilename(file.name),
        url: path,
        tipo: "image",
        tipo_arquivo: "image",
        mime_type: file.type,
        tamanho: file.size,
      };
      uploaded.push({ draftId: draft.id, path, attachment });
    } catch (error) {
      const cleanupFailed = path ? !(await removeNewMuralObject(path)) : false;
      if (path && cleanupFailed) result.orphanedPaths.push(path);
      result.failures.push({
        id: draft.id,
        message: cleanupFailed
          ? `${error instanceof Error ? error.message : "Não foi possível concluir o upload."} A limpeza do objeto não pôde ser confirmada; verifique-o antes de reenviar.`
          : error instanceof Error ? error.message : "Não foi possível preparar a imagem.",
      });
    }
  }

  if (uploaded.length === 0) return result;
  const nextMetadata = [...originalMetadata, ...uploaded.map(({ attachment }) => attachment)];
  let linked = false;
  let updateOutcomeUnknown = false;
  try {
    const { data: updated, error: updateError } = await client
      .from(NOTICE_TABLE)
      .update({ anexos: nextMetadata })
      .eq("id", noticeId)
      .eq("atualizado_em", notice.atualizado_em)
      .select("id")
      .maybeSingle();
    linked = !updateError && Boolean(updated);
  } catch {
    // A falha de rede pode ocorrer depois de o servidor confirmar o UPDATE.
    updateOutcomeUnknown = true;
  }

  if (updateOutcomeUnknown) {
    try {
      const { data: current, error: verifyError } = await client
        .from(NOTICE_TABLE)
        .select("anexos")
        .eq("id", noticeId)
        .maybeSingle();
      const currentMetadata = !verifyError && current ? rawAttachmentList(current.anexos) : null;
      linked = Boolean(currentMetadata && uploaded.every(({ path }) => currentMetadata.some((entry) => {
        const row = asRecord(entry);
        return row.url === path || row.path === path;
      })));
    } catch {
      // Se não for possível verificar, não apagar: o UPDATE pode ter sido aplicado.
    }

    if (!linked) {
      result.orphanedPaths.push(...uploaded.map(({ path }) => path));
      for (const item of uploaded) {
        result.failures.push({
          id: item.draftId,
          message: "A conexão caiu durante a confirmação. O vínculo e a limpeza não puderam ser verificados; não reenvie até confirmar o estado do aviso.",
        });
      }
      return result;
    }
  }

  if (!linked) {
    const failedCleanupIds = new Set<string>();
    for (const item of uploaded) {
      if (!(await removeNewMuralObject(item.path))) {
        failedCleanupIds.add(item.draftId);
        result.orphanedPaths.push(item.path);
      }
    }
    for (const item of uploaded) {
      const cleanupFailed = failedCleanupIds.has(item.draftId);
      result.failures.push({
        id: item.draftId,
        message: cleanupFailed
          ? "A imagem foi enviada, mas não vinculada ao aviso. A limpeza automática falhou; contate a administração antes de reenviar."
          : "O aviso mudou ou não pôde ser atualizado. A imagem temporária foi removida; tente enviar novamente.",
      });
    }
    return result;
  }

  result.uploadedIds = uploaded.map(({ draftId }) => draftId);
  result.attachments = uploaded.map(({ attachment }) => attachment);
  return result;
}

export async function deleteMuralNotice(noticeId: string): Promise<void> {
  if (!noticeId.trim()) throw new Error("Informe o aviso que deseja excluir.");
  const client = requireSupabase();
  await requireActiveProfile();
  const { data, error } = await client
    .from(NOTICE_TABLE)
    .delete()
    .eq("id", noticeId)
    .select("id")
    .maybeSingle();
  if (error?.code === "23503") {
    throw new Error("O banco bloqueou a exclusão por um vínculo relacionado, possivelmente uma reação ao aviso. Nenhum dado foi removido; preserve as relações e solicite revisão à gestão.");
  }
  if (error || !data) throw new Error("Não foi possível excluir o aviso. Verifique sua permissão ou se ele ainda existe. Comentários e marcadores de leitura são removidos em cascata; imagens privadas do Storage não são removidas automaticamente.");
}

export async function addMuralComment(noticeId: string, comment: string): Promise<MuralComment> {
  if (!noticeId.trim()) throw new Error("Informe o aviso para comentar.");
  const text = comment.normalize("NFC").trim();
  if (!text) throw new Error("O comentário não pode ficar vazio.");
  if (text.length > MAX_COMMENT_LENGTH) throw new Error(`O comentário deve ter no máximo ${MAX_COMMENT_LENGTH} caracteres.`);
  const client = requireSupabase();
  const profile = await requireActiveProfile();
  const { data, error } = await client
    .from(COMMENT_TABLE)
    .insert({ aviso_id: noticeId, usuario_id: profile.id, comentario: text })
    .select(`id,aviso_id,usuario_id,comentario,criado_em,${COMMENT_AUTHOR_RELATION}`)
    .single();
  if (error || !data) throw new Error("Não foi possível adicionar o comentário. Verifique sua conexão e tente novamente.");
  const result = normalizeComment(data);
  if (!result) throw new Error("A confirmação do comentário retornou dados inválidos.");
  return result;
}

async function readMyReaction(noticeId: string, profileId: string): Promise<{ id: string; tipo: MuralReactionType } | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from(REACTION_TABLE)
    .select("id,tipo")
    .eq("aviso_id", noticeId)
    .eq("usuario_id", profileId)
    .maybeSingle();
  if (error) throw new Error("Não foi possível verificar sua reação atual.");
  if (!data || typeof data.id !== "string" || !isReactionType(data.tipo)) return null;
  return { id: data.id, tipo: data.tipo };
}

/**
 * Alterna/remove a reação ativa. A constraint UNIQUE no banco impede duas
 * reações simultâneas; em disputa de inserção, relê e tenta convergir sem
 * depender de UPDATE, que não está concedido pelas policies atuais.
 */
export async function toggleMuralReaction(
  noticeId: string,
  type: MuralReactionType,
): Promise<MuralInteractionSummary> {
  if (!noticeId.trim()) throw new Error("Informe o aviso para reagir.");
  if (!isReactionType(type)) throw new Error("A reação selecionada não é válida.");
  const client = requireSupabase();
  const profile = await requireActiveProfile();
  const current = await readMyReaction(noticeId, profile.id);

  if (current?.tipo === type) {
    const { error } = await client
      .from(REACTION_TABLE)
      .delete()
      .eq("id", current.id)
      .eq("usuario_id", profile.id);
    if (error) throw new Error("Não foi possível remover sua reação.");
    return fetchMuralInteractionSummary(noticeId, profile.id);
  }

  let previousId = current?.id ?? null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (previousId) {
      const { error } = await client
        .from(REACTION_TABLE)
        .delete()
        .eq("id", previousId)
        .eq("usuario_id", profile.id);
      if (error) throw new Error("Não foi possível substituir sua reação.");
      previousId = null;
    }

    const { error: insertError } = await client
      .from(REACTION_TABLE)
      .insert({ aviso_id: noticeId, usuario_id: profile.id, tipo: type });
    if (!insertError) return fetchMuralInteractionSummary(noticeId, profile.id);

    if (insertError.code !== "23505") throw new Error("Não foi possível registrar sua reação.");
    const winner = await readMyReaction(noticeId, profile.id);
    if (winner?.tipo === type) return fetchMuralInteractionSummary(noticeId, profile.id);
    previousId = winner?.id ?? null;
  }
  throw new Error("Sua reação mudou em outro dispositivo. Atualize o aviso e tente novamente.");
}

/**
 * Marca como lido somente depois de a tela concluir com sucesso uma consulta do
 * feed. O marcador sempre aponta para o aviso publicado mais recentemente.
 */
export async function markMuralReadAfterSuccessfulLoad(isCurrent: () => boolean = () => true): Promise<boolean> {
  const client = requireSupabase();
  const profile = await requireActiveProfile();
  const { data: latest, error: latestError } = await client
    .from(NOTICE_TABLE)
    .select("id")
    .order("criado_em", { ascending: false, nullsFirst: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) throw new Error("Não foi possível confirmar o último aviso lido.");
  if (!isCurrent()) return false;

  const { error } = await client
    .from(READ_TABLE)
    .upsert({
      usuario_id: profile.id,
      ultimo_aviso_lido_id: latest?.id ?? null,
      lido_em: new Date().toISOString(),
    }, { onConflict: "usuario_id" });
  if (error) throw new Error("Não foi possível salvar a leitura do Mural.");
  return true;
}

function localNaiveTimestamp(instant: string): string | null {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return parts.replace(" ", "T");
}

/** Contagem exata sem ler a lista toda; a RLS limita o marcador ao próprio perfil. */
export async function countUnreadMuralNotices(): Promise<number> {
  const client = requireSupabase();
  const profile = await requireActiveProfile();
  const { data: marker, error: markerError } = await client
    .from(READ_TABLE)
    .select("lido_em")
    .eq("usuario_id", profile.id)
    .maybeSingle();
  if (markerError) throw new Error("Não foi possível consultar a leitura do Mural.");

  let query = client.from(NOTICE_TABLE).select("id", { count: "exact", head: true });
  if (marker?.lido_em) {
    const localCutoff = localNaiveTimestamp(String(marker.lido_em));
    if (localCutoff) query = query.gt("criado_em", localCutoff);
  }
  const { count, error } = await query;
  if (error) throw new Error("Não foi possível contar os avisos não lidos.");
  return count ?? 0;
}
