import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileCheck2,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import { isManagementRole } from "@/lib/dashboard";
import {
  approveOccurrenceRetification,
  getOccurrenceRetificationDetail,
  listOccurrenceRetifications,
  OccurrenceRetificationDataError,
  rejectOccurrenceRetification,
  type RetificationCursor,
  type RetificationDetail,
  type RetificationListBucket,
  type RetificationListItem,
} from "@/lib/occurrenceRetifications";
import { EDITABLE_RETIFICATION_FIELDS, type EditableRetificationField } from "@/lib/occurrenceRetificationsDomain";
import "./OccurrenceRetifications.css";

type Bucket = Extract<RetificationListBucket, "pending" | "history">;

const FIELD_LABELS: Record<EditableRetificationField, string> = {
  nome_solicitante: "Nome do solicitante",
  cpf_solicitante: "CPF do solicitante",
  rg_solicitante: "RG do solicitante",
  telefone_solicitante: "Telefone do solicitante",
  endereco_solicitante: "Endereço do solicitante",
  bairro_solicitante: "Bairro do solicitante",
  complemento: "Complemento do endereço",
  identificacao_adicional: "Identificação adicional",
  codigo_municipal: "Código municipal",
  local_ocorrencia: "Local da ocorrência",
  rodovia: "Rodovia",
  bairro_ocorrencia: "Bairro da ocorrência",
  referencia: "Ponto de referência",
  observacoes: "Observações do registro",
  codigo_operacional: "Código operacional",
  tipo_ocorrencia: "Tipo de ocorrência",
  sub_tipo_ocorrencia: "Subtipo da ocorrência",
  gravidade: "Gravidade",
  numero_bo: "Número do BO externo",
  orgao_bo: "Órgão do BO externo",
  data_bo: "Data do BO externo",
};

function parseQueueLocation(): { bucket: Bucket; requestId: string | null } {
  const [path, query = ""] = window.location.hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  return {
    bucket: params.get("aba") === "historico" ? "history" : "pending",
    requestId: params.get("pedido")?.trim() || null,
  };
}

function dateLabel(value: string): string {
  const date = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function statusLabel(status: RetificationListItem["status"]): string {
  if (status === "pending_rectification") return "Pendente";
  if (status === "rectified") return "Aprovada";
  return "Rejeitada";
}

function fieldDisplay(value: string | null): string {
  if (value === null) return "(sem valor)";
  return value === "" ? "(vazio)" : value;
}

function isActiveManager(profile: PerfilFuncional): boolean {
  return profile.status === "ativo" && isManagementRole(profile.perfil);
}

export default function OccurrenceRetificationQueue({ profile }: { profile: PerfilFuncional }) {
  const manager = isActiveManager(profile);
  const location = parseQueueLocation();
  const [bucket, setBucket] = useState<Bucket>(location.bucket);
  const [items, setItems] = useState<RetificationListItem[]>([]);
  const [cursor, setCursor] = useState<RetificationCursor | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [detail, setDetail] = useState<RetificationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const listRevision = useRef(0);
  const activeListRequest = useRef<number | null>(null);
  const detailRevision = useRef(0);
  const decisionLock = useRef(false);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (location.bucket !== bucket) setBucket(location.bucket);
  }, [bucket, location.bucket]);

  const loadPage = useCallback(async (append: boolean, targetBucket = bucket) => {
    if (!manager) return;
    if (append && (activeListRequest.current !== null || !hasMore || !cursor)) return;
    const revision = ++listRevision.current;
    activeListRequest.current = revision;
    setListError(null);
    if (append) setLoadingMore(true);
    else {
      setLoading(true);
      setLoadingMore(false);
    }
    try {
      const page = await listOccurrenceRetifications(targetBucket, 25, append && targetBucket === bucket ? cursor : null);
      if (listRevision.current !== revision) return;
      setItems((current) => append
        ? [...current, ...page.items.filter((item) => !current.some((existing) => existing.id === item.id))]
        : page.items);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (cause) {
      if (listRevision.current === revision) setListError(cause instanceof Error ? cause.message : "Não foi possível carregar a fila.");
    } finally {
      if (activeListRequest.current === revision) {
        activeListRequest.current = null;
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [bucket, cursor, hasMore, manager]);

  useEffect(() => {
    if (!manager) return;
    setItems([]);
    setCursor(null);
    setHasMore(false);
    void loadPage(false, bucket);
    // Mudança explícita de bucket inicia primeira página; paginação não deve reiniciar a lista.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, manager]);

  const loadDetail = useCallback(async (requestId: string) => {
    if (!manager) return;
    const revision = ++detailRevision.current;
    setDetailLoading(true);
    setDetailError(null);
    setDecisionError(null);
    try {
      const result = await getOccurrenceRetificationDetail(requestId);
      if (detailRevision.current === revision) setDetail(result);
    } catch (cause) {
      if (detailRevision.current === revision) {
        setDetail(null);
        setDetailError(cause instanceof Error ? cause.message : "Não foi possível abrir o detalhe autorizado.");
      }
    } finally {
      if (detailRevision.current === revision) setDetailLoading(false);
    }
  }, [manager]);

  useEffect(() => {
    if (location.requestId && manager) void loadDetail(location.requestId);
    else setDetail(null);
    return () => { detailRevision.current += 1; };
  }, [location.requestId, manager, loadDetail]);

  function openItem(item: RetificationListItem) {
    setNotice(null);
    setDecisionReason("");
    window.location.hash = `#/retificacoes/fila?aba=${bucket === "history" ? "historico" : "pendentes"}&pedido=${encodeURIComponent(item.id)}`;
  }

  function closeDetail() {
    detailRevision.current += 1;
    setDetail(null);
    setDetailError(null);
    setDecisionError(null);
    setDecisionReason("");
    window.location.hash = `#/retificacoes/fila?aba=${bucket === "history" ? "historico" : "pendentes"}`;
  }

  async function decide(action: "approve" | "reject") {
    if (!detail || detail.status !== "pending_rectification" || deciding || decisionLock.current || !online) return;
    const reason = decisionReason.trim();
    if (action === "reject" && reason.length < 10) {
      setDecisionError("Informe um motivo de rejeição com pelo menos 10 caracteres.");
      return;
    }
    const actionLabel = action === "approve" ? "aprovar" : "rejeitar";
    const recordLabel = detail.occurrenceNumber || detail.temporaryNumber || "este BO";
    if (!window.confirm(`Confirma ${actionLabel} a retificação de ${recordLabel}? Esta decisão será registrada no histórico e não poderá ser desfeita por esta tela.`)) return;
    decisionLock.current = true;
    setDeciding(true);
    setDecisionError(null);
    try {
      if (action === "approve") await approveOccurrenceRetification(detail.id);
      else await rejectOccurrenceRetification(detail.id, reason);
      setNotice(action === "approve" ? "Retificação aprovada. A versão aprovada passa a ser o registro ativo." : "Retificação rejeitada. O BO original permanece inalterado.");
      closeDetail();
      await loadPage(false, bucket);
    } catch (cause) {
      if (cause instanceof OccurrenceRetificationDataError && (cause.code === "not_pending" || cause.code === "version_conflict")) {
        setDecisionError(`${cause.message} Atualizando o detalhe para mostrar o estado mais recente.`);
        await loadDetail(detail.id);
        await loadPage(false, bucket);
      } else {
        setDecisionError(cause instanceof Error ? cause.message : "Não foi possível registrar a decisão.");
      }
    } finally {
      decisionLock.current = false;
      setDeciding(false);
    }
  }

  if (!manager) {
    return (
      <main className="retification-page"><div className="retification-content">
        <a className="retification-back-link" href="#/inicio"><ArrowLeft size={16} aria-hidden="true" /> Voltar ao início</a>
        <header className="retification-heading"><p className="dashboard-eyebrow">REVISÃO GERENCIAL</p><h1>Fila de retificações</h1></header>
        <section className="retification-state-card is-error" role="alert"><CircleAlert size={22} aria-hidden="true" /><div><strong>Acesso indisponível</strong><p>A fila é restrita a Supervisores e Administradores ativos; a autorização definitiva é conferida pelo servidor.</p></div></section>
      </div></main>
    );
  }

  const selectedId = location.requestId;
  const canDecide = Boolean(detail?.status === "pending_rectification" && bucket === "pending");

  return (
    <main className="retification-page">
      <div className="retification-content">
        <a className="retification-back-link" href="#/inicio"><ArrowLeft size={16} aria-hidden="true" /> Voltar ao início</a>
        <header className="retification-heading retification-list-heading">
          <p className="dashboard-eyebrow">REVISÃO GERENCIAL · BO</p>
          <h1>Fila de retificações</h1>
          <p>Compare a proposta com o registro original. Toda decisão é revalidada pelo servidor e registrada no histórico.</p>
        </header>
        {!online ? <p className="retification-offline-note" role="status">Sem conexão. Visualização disponível apenas se os dados já estiverem carregados; decisões ficam desabilitadas.</p> : null}
        {notice ? <p className="retification-review-notice" role="status"><CheckCircle2 size={17} aria-hidden="true" />{notice}</p> : null}

        <div className="retification-review-tabs" role="group" aria-label="Filtrar fila de retificações">
          <button type="button" aria-pressed={bucket === "pending"} className={bucket === "pending" ? "is-active" : ""} onClick={() => { if (bucket !== "pending") { closeDetail(); setBucket("pending"); setNotice(null); } }}>Pendentes</button>
          <button type="button" aria-pressed={bucket === "history"} className={bucket === "history" ? "is-active" : ""} onClick={() => { if (bucket !== "history") { closeDetail(); setBucket("history"); setNotice(null); } }}>Histórico</button>
          <button className="retification-review-refresh" type="button" onClick={() => void loadPage(false)} disabled={loading || loadingMore}><RefreshCw size={14} className={loading ? "spin" : ""} aria-hidden="true" /> Atualizar fila</button>
        </div>

        {listError ? <section className="retification-state-card is-error" role="alert"><CircleAlert size={20} aria-hidden="true" /><div><strong>Não foi possível carregar a fila</strong><p>{listError}</p><button type="button" onClick={() => void loadPage(false)} disabled={loading || loadingMore}><RefreshCw size={15} aria-hidden="true" /> Tentar novamente</button></div></section> : null}
        {loading && items.length === 0 ? <div className="retification-state-card" role="status"><LoaderCircle className="spin" size={20} aria-hidden="true" /><span>Carregando pedidos…</span></div> : null}
        {!loading && !listError && items.length === 0 ? <section className="retification-empty-card"><span><FileCheck2 size={24} aria-hidden="true" /></span><strong>{bucket === "pending" ? "Nenhum pedido pendente" : "Ainda não há decisões no histórico"}</strong><p>{bucket === "pending" ? "Novas solicitações elegíveis aparecerão nesta fila." : "As retificações aprovadas e rejeitadas aparecerão aqui."}</p></section> : null}

        {items.length > 0 ? <section className="retification-request-list" aria-label={bucket === "pending" ? "Fila pendente" : "Histórico de decisões"}>
          {items.map((item) => <button type="button" className={`retification-queue-card${selectedId === item.id ? " is-selected" : ""}`} key={item.id} onClick={() => openItem(item)}>
            <span className={`retification-status is-${item.status}`}>{statusLabel(item.status)}</span>
            <span className="retification-queue-card-main"><strong>{item.occurrenceNumber || item.temporaryNumber || "BO sem número"}</strong><small>Versão {item.versionNumber} · Solicitante: {item.requesterName || "Nome indisponível"}</small><small>{dateLabel(item.requestedAt)}</small><span className="retification-queue-preview">“{item.justificationPreview || "Sem justificativa"}{item.justificationPreview.length >= 180 ? "…" : ""}”</span></span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>)}
        </section> : null}
        {hasMore ? <div className="retification-load-more"><button type="button" onClick={() => void loadPage(true)} disabled={loading || loadingMore}>{loadingMore ? <><LoaderCircle className="spin" size={15} aria-hidden="true" /> Carregando…</> : <>Carregar mais <ArrowRight size={15} aria-hidden="true" /></>}</button></div> : null}

        {selectedId ? (
          <section className="retification-review-detail" aria-labelledby="retification-detail-title">
            <div className="retification-review-detail-heading"><div><p className="dashboard-eyebrow">ANÁLISE DO PEDIDO</p><h2 id="retification-detail-title">Detalhe e comparação</h2></div><button type="button" className="retification-icon-button" onClick={closeDetail} aria-label="Fechar detalhe"><X size={18} aria-hidden="true" /></button></div>
            {detailLoading ? <div className="retification-state-card" role="status"><LoaderCircle className="spin" size={19} aria-hidden="true" /><span>Carregando diff autorizado…</span></div> : null}
            {detailError ? <section className="retification-state-card is-error" role="alert"><CircleAlert size={19} aria-hidden="true" /><div><strong>Detalhe não disponível</strong><p>{detailError}</p><button type="button" onClick={() => void loadDetail(selectedId)} disabled={detailLoading}><RefreshCw size={14} aria-hidden="true" /> Tentar novamente</button></div></section> : null}
            {detail && !detailLoading ? <>
              <div className="retification-review-meta"><span className={`retification-status is-${detail.status}`}>{statusLabel(detail.status)}</span><span>{detail.occurrenceNumber || detail.temporaryNumber || "BO sem número"} · versão {detail.versionNumber}</span><span><UserRound size={14} aria-hidden="true" /> {detail.requesterName || "Solicitante sem nome"}</span><time dateTime={detail.requestedAt}>{dateLabel(detail.requestedAt)}</time></div>
              <section className="retification-detail-section"><h3>Justificativa</h3><p className="retification-detail-quote">{detail.justification}</p></section>
              <section className="retification-detail-section"><h3>Campos alterados ({detail.diff.length})</h3>{detail.diff.length ? <div className="retification-diff-list">{detail.diff.map((entry) => <article className="retification-diff-row" key={entry.field}><h4>{FIELD_LABELS[entry.field]}</h4><div><span><small>Original</small><strong>{fieldDisplay(entry.before)}</strong></span><ArrowRight size={16} aria-hidden="true" /><span><small>Proposto</small><strong>{fieldDisplay(entry.after)}</strong></span></div></article>)}</div> : <p className="retification-detail-muted">A RPC não retornou campos alterados para esta versão.</p>}</section>
              <section className="retification-detail-section"><h3>Envolvidos preservados</h3><div className="retification-involved-columns"><div><h4>Original ({detail.originalInvolved.length})</h4>{detail.originalInvolved.length ? <ul>{detail.originalInvolved.map((person, index) => <li key={`${person.tipo}-${person.nomeCompleto}-${index}`}><strong>{person.nomeCompleto}</strong><small>{person.tipo}</small></li>)}</ul> : <p>Nenhum envolvido.</p>}</div><div><h4>Proposta ({detail.proposalInvolved.length})</h4>{detail.proposalInvolved.length ? <ul>{detail.proposalInvolved.map((person, index) => <li key={`${person.tipo}-${person.nomeCompleto}-${index}`}><strong>{person.nomeCompleto}</strong><small>{person.tipo}</small></li>)}</ul> : <p>Nenhum envolvido.</p>}</div></div></section>
              {detail.status !== "pending_rectification" && detail.decisionAt ? <p className="retification-detail-muted">Decisão registrada em {dateLabel(detail.decisionAt)}{detail.deciderName ? ` por ${detail.deciderName}` : ""}{detail.decisionReason ? ` · Motivo: ${detail.decisionReason}` : ""}</p> : null}
              {canDecide ? <>
                <aside className="retification-process-note"><ShieldCheck size={18} aria-hidden="true" /><p>A aprovação aplica a versão proposta e inativa o original atomicamente. A rejeição mantém o BO original. A RPC verifica novamente papel ativo, estado pendente e conflito de interesse.</p></aside>
                {bucket === "pending" && detail.status === "pending_rectification" ? <>
                  <label className="retification-field"><span>Motivo da rejeição (obrigatório para rejeitar)</span><textarea rows={3} maxLength={2000} value={decisionReason} onChange={(event) => { setDecisionReason(event.target.value); setDecisionError(null); }} placeholder="Explique objetivamente o motivo da rejeição"/><small>{decisionReason.trim().length} / 10 caracteres mínimos</small></label>
                  {!online ? <p className="retification-offline-note" role="status">Reconecte antes de registrar uma decisão.</p> : null}
                  {decisionError ? <p className="retification-form-error" role="alert"><CircleAlert size={16} aria-hidden="true" />{decisionError}</p> : null}
                  <div className="retification-decision-actions"><button type="button" className="retification-reject-button" onClick={() => void decide("reject")} disabled={deciding || !online || decisionReason.trim().length < 10}>{deciding ? <LoaderCircle className="spin" size={16} aria-hidden="true"/> : <X size={16} aria-hidden="true"/>} Rejeitar</button><button type="button" className="retification-approve-button" onClick={() => void decide("approve")} disabled={deciding || !online}>{deciding ? <LoaderCircle className="spin" size={16} aria-hidden="true"/> : <Check size={16} aria-hidden="true"/>} Aprovar retificação</button></div>
                </> : null}
              </> : null}
            </> : null}
          </section>
        ) : null}

        <p className="retification-privacy-note"><ShieldCheck size={15} aria-hidden="true" />A fila e o diff são lidos pelas RPCs gerenciais. A interface não grava diretamente nas tabelas de ocorrência ou decisão.</p>
      </div>
    </main>
  );
}
