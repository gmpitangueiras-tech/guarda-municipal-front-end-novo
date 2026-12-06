import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, LoaderCircle, Megaphone, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import type { PerfilFuncional } from "@/lib/auth";
import {
  countUnreadMuralNotices,
  deleteMuralNotice,
  listMuralNotices,
  markMuralReadAfterSuccessfulLoad,
  toggleMuralReaction,
  type MuralNotice,
  type MuralNoticeFilters,
  type MuralReactionType,
} from "@/lib/mural";
import MuralCard from "@/components/mural/MuralCard";
import MuralComposer from "@/components/mural/MuralComposer";
import MuralFilters from "@/components/mural/MuralFilters";

type MuralProps = {
  profile: PerfilFuncional;
  onUnreadCountChange: (count: number) => void;
};

type FeedAttempt = { filters: MuralNoticeFilters; page: number; append: boolean };
const EMPTY_FILTERS: MuralNoticeFilters = { busca: "", categoria: "todos", de: "", ate: "" };

function canManage(profile: PerfilFuncional): boolean {
  const role = (profile.perfil ?? "").trim().toLowerCase();
  return role === "supervisor" || role === "administrador" || role === "admin";
}

export default function Mural({ profile, onUnreadCountChange }: MuralProps) {
  const [notices, setNotices] = useState<MuralNotice[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [appliedFilters, setAppliedFilters] = useState<MuralNoticeFilters>(EMPTY_FILTERS);
  const [draftFilters, setDraftFilters] = useState<MuralNoticeFilters>(EMPTY_FILTERS);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [readWarning, setReadWarning] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [showComposer, setShowComposer] = useState(false);
  const [editingNotice, setEditingNotice] = useState<MuralNotice | null>(null);
  const [reactionBusyId, setReactionBusyId] = useState<string | null>(null);
  const [deleteBusyId, setDeleteBusyId] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const hasLoadedRef = useRef(false);
  const retryRef = useRef<FeedAttempt>({ filters: EMPTY_FILTERS, page: 0, append: false });
  const canPublish = canManage(profile);

  const loadFeed = useCallback(async (filters: MuralNoticeFilters, requestedPage = 0, append = false) => {
    const requestId = ++requestIdRef.current;
    retryRef.current = { filters, page: requestedPage, append };
    setFeedError(null);
    setActionFeedback(null);
    setReadWarning(null);
    if (append) setLoadingMore(true);
    else if (!hasLoadedRef.current && requestedPage === 0) setInitialLoading(true);
    else setRefreshing(true);

    try {
      const response = await listMuralNotices(filters, requestedPage, 10);
      if (requestId !== requestIdRef.current) return;
      if (append) {
        setNotices((current) => {
          const known = new Set(current.map(({ id }) => id));
          return [...current, ...response.items.filter(({ id }) => !known.has(id))];
        });
      } else {
        setNotices(response.items);
      }
      hasLoadedRef.current = true;
      setTotal(response.total);
      setPage(response.page);
      setHasMore(response.hasMore);
      setAppliedFilters(filters);

      // Só um feed confirmado pode avançar o marcador de leitura; consultas obsoletas
      // não chegam aqui, pois o token é validado antes desta etapa.
      if (!append && requestedPage === 0) {
        try {
          if (requestId !== requestIdRef.current) return;
          const marked = await markMuralReadAfterSuccessfulLoad(() => requestId === requestIdRef.current);
          if (!marked || requestId !== requestIdRef.current) return;
          const unread = await countUnreadMuralNotices();
          if (requestId !== requestIdRef.current) return;
          onUnreadCountChange(unread);
        } catch {
          if (requestId === requestIdRef.current) setReadWarning("Os avisos foram carregados, mas não foi possível atualizar o marcador de leitura ou o badge.");
        }
      }
    } catch (cause) {
      if (requestId === requestIdRef.current) {
        setFeedError(cause instanceof Error ? cause.message : "Não foi possível carregar os avisos do Mural.");
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setInitialLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    }
  }, [onUnreadCountChange]);

  useEffect(() => {
    void loadFeed(EMPTY_FILTERS, 0, false);
    return () => { requestIdRef.current += 1; };
  }, [loadFeed]);

  function applyFilters(nextFilters: MuralNoticeFilters = draftFilters) {
    void loadFeed(nextFilters, 0, false);
  }

  function resetFilters() {
    setDraftFilters(EMPTY_FILTERS);
    void loadFeed(EMPTY_FILTERS, 0, false);
  }

  function retryLastQuery() {
    const attempt = retryRef.current;
    void loadFeed(attempt.filters, attempt.page, attempt.append);
  }

  function refreshFeed() {
    void loadFeed(appliedFilters, 0, false);
  }

  function loadNextPage() {
    if (!hasMore || refreshing || loadingMore) return;
    void loadFeed(appliedFilters, page + 1, true);
  }

  async function handleReaction(noticeId: string, type: MuralReactionType) {
    if (reactionBusyId) return;
    setReactionBusyId(noticeId);
    setActionFeedback(null);
    try {
      const summary = await toggleMuralReaction(noticeId, type);
      setNotices((current) => current.map((notice) => notice.id === noticeId
        ? { ...notice, reacoes: summary.counts, minhaReacao: summary.myReaction }
        : notice));
    } catch (cause) {
      setActionFeedback({ kind: "error", text: cause instanceof Error ? cause.message : "Não foi possível registrar sua reação." });
    } finally {
      setReactionBusyId(null);
    }
  }

  async function handleDelete(notice: MuralNotice) {
    const confirmed = window.confirm(
      `Excluir “${notice.titulo}”? Esta ação não pode ser desfeita. Comentários e marcadores de leitura associados são apagados em cascata. Reações podem bloquear a exclusão conforme as FKs do banco. Imagens privadas no Storage não serão apagadas automaticamente e podem ficar sem vínculo.`,
    );
    if (!confirmed || deleteBusyId) return;
    setDeleteBusyId(notice.id);
    setActionFeedback(null);
    try {
      await deleteMuralNotice(notice.id);
      setNotices((current) => current.filter(({ id }) => id !== notice.id));
      setTotal((current) => Math.max(0, current - 1));
      setActionFeedback({ kind: "success", text: "Aviso excluído. Arquivos privados no Storage não foram removidos automaticamente." });
      if (notices.length === 1 && page > 0) {
        void loadFeed(appliedFilters, page - 1, false);
      }
    } catch (cause) {
      setActionFeedback({ kind: "error", text: cause instanceof Error ? cause.message : "Não foi possível excluir o aviso. Os dados foram mantidos." });
    } finally {
      setDeleteBusyId(null);
    }
  }

  function onNoticePersisted() {
    // O composer chama após o INSERT e novamente após o vínculo das imagens.
    // Sempre volta à primeira página sem descartar os filtros aplicados.
    void loadFeed(appliedFilters, 0, false);
  }

  return (
    <main className="mural-page">
      <header className="mural-hero">
        <div className="mural-hero-copy">
          <p className="mural-hero-eyebrow">COMUNICAÇÃO INTERNA · PITANGUEIRAS/PR</p>
          <h1><span className="mural-hero-mark" aria-hidden="true"><Megaphone size={22} /></span>Mural de avisos</h1>
          <p>Comunicados, alertas e informações da Guarda Municipal.</p>
        </div>
        <div className="mural-hero-actions">
          <span className="mural-secure-label"><ShieldCheck size={14} aria-hidden="true" /> Acesso protegido</span>
          <button className="mural-refresh-button" type="button" onClick={refreshFeed} disabled={refreshing || initialLoading}>
            {refreshing ? <LoaderCircle className="spin" size={16} aria-hidden="true" /> : <RefreshCw size={16} aria-hidden="true" />}
            Atualizar
          </button>
          {canPublish ? <button className="mural-publish-button" type="button" onClick={() => { setActionFeedback(null); setEditingNotice(null); setShowComposer(true); }}><Plus size={17} aria-hidden="true" /> Publicar aviso</button> : null}
        </div>
      </header>

      <MuralFilters value={draftFilters} onChange={setDraftFilters} onApply={applyFilters} onReset={resetFilters} busy={refreshing || loadingMore} />

      {actionFeedback ? <p className={`mural-feedback is-${actionFeedback.kind}`} role={actionFeedback.kind === "error" ? "alert" : "status"}>{actionFeedback.text}</p> : null}
      {readWarning ? <p className="mural-inline-warning" role="status"><AlertTriangle size={15} aria-hidden="true" />{readWarning}</p> : null}
      {feedError ? <div className="mural-feed-error" role="alert"><span>{feedError} A lista previamente carregada foi preservada.</span><button type="button" onClick={retryLastQuery} disabled={refreshing || loadingMore}>Tentar novamente</button></div> : null}

      {showComposer ? <MuralComposer key={editingNotice?.id ?? "novo-aviso"} notice={editingNotice ?? undefined} onCancel={() => { setShowComposer(false); setEditingNotice(null); }} onPersisted={onNoticePersisted} onComplete={(message) => { setShowComposer(false); setEditingNotice(null); setActionFeedback({ kind: "success", text: message }); }} /> : null}

      <section className="mural-feed" aria-labelledby="mural-feed-title" aria-busy={initialLoading || refreshing || loadingMore}>
        <div className="mural-feed-heading">
          <div><p className="mural-feed-eyebrow">ATUALIZAÇÕES DA EQUIPE</p><h2 id="mural-feed-title">Avisos recentes</h2></div>
          <span className="mural-feed-total">{total} {total === 1 ? "aviso" : "avisos"}</span>
        </div>
        {initialLoading ? <div className="mural-feed-state" role="status"><LoaderCircle className="spin" size={24} aria-hidden="true" /><strong>Carregando avisos…</strong><span>Buscando publicações disponíveis para seu perfil.</span></div> : notices.length ? (
          <>
            <ol className="mural-card-list">
              {notices.map((notice) => <li key={notice.id}><MuralCard
                notice={notice}
                canManage={canPublish}
                reactionBusy={reactionBusyId === notice.id}
                deleteBusy={deleteBusyId === notice.id}
                onReaction={(id, type) => void handleReaction(id, type)}
                onEdit={(item) => { setActionFeedback(null); setEditingNotice(item); setShowComposer(true); }}
                onDelete={(item) => void handleDelete(item)}
              /></li>)}
            </ol>
            {hasMore ? <button className="mural-load-more" type="button" onClick={loadNextPage} disabled={loadingMore || refreshing}>{loadingMore ? <><LoaderCircle className="spin" size={16} aria-hidden="true" /> Carregando…</> : "Carregar mais avisos"}</button> : null}
          </>
        ) : feedError ? <div className="mural-feed-state is-error"><strong>Não foi possível atualizar o Mural.</strong><span>Use “Tentar novamente” para manter a consulta atual.</span></div> : <div className="mural-feed-state is-empty"><span className="mural-empty-icon"><Megaphone size={22} aria-hidden="true" /></span><strong>Nenhum aviso encontrado</strong><span>{total === 0 ? "Ainda não há publicações para os filtros aplicados." : "Ajuste a busca, a categoria ou o período."}</span></div>}
      </section>
      <p className="mural-privacy-note"><ShieldCheck size={14} aria-hidden="true" /> Os anexos são privados; imagens são carregadas com sua sessão autenticada.</p>
    </main>
  );
}
