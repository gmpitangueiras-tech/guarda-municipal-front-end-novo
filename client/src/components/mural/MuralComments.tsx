import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, MessageCircle, Send } from "lucide-react";
import { addMuralComment, listMuralComments, type MuralComment } from "@/lib/mural";

type MuralCommentsProps = {
  noticeId: string;
  initialPreview: MuralComment[];
};

function authorName(comment: MuralComment): string {
  return comment.autor?.apelido?.trim() || comment.autor?.nome_completo?.trim() || "Guarda Municipal";
}

function commentDate(value: string | null): string {
  if (!value) return "Data não informada";
  const parsed = new Date(value.includes("T") ? value : value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return "Data não informada";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(parsed);
}

export default function MuralComments({ noticeId, initialPreview }: MuralCommentsProps) {
  const [comments, setComments] = useState<MuralComment[]>(initialPreview);
  const [total, setTotal] = useState(initialPreview.length);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errorSource, setErrorSource] = useState<"load" | "more" | "submit" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const requestRef = useRef(0);

  const loadFirstPage = useCallback(async () => {
    const request = ++requestRef.current;
    setLoading(true);
    setError(null);
    setErrorSource(null);
    try {
      const result = await listMuralComments(noticeId, 0, 20);
      if (request !== requestRef.current) return;
      setComments(result.items);
      setTotal(result.total);
      setPage(result.page);
      setHasMore(result.hasMore);
    } catch (cause) {
      if (request === requestRef.current) {
        setErrorSource("load");
        setError(cause instanceof Error ? cause.message : "Não foi possível carregar os comentários.");
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [noticeId]);

  useEffect(() => {
    void loadFirstPage();
    return () => { requestRef.current += 1; };
  }, [loadFirstPage]);

  async function loadMore() {
    if (!hasMore || loadingMore) return;
    const nextPage = page + 1;
    const request = ++requestRef.current;
    setLoadingMore(true);
    setError(null);
    setErrorSource(null);
    try {
      const result = await listMuralComments(noticeId, nextPage, 20);
      if (request !== requestRef.current) return;
      setComments((current) => [...current, ...result.items.filter((item) => !current.some(({ id }) => id === item.id))]);
      setTotal(result.total);
      setPage(result.page);
      setHasMore(result.hasMore);
    } catch (cause) {
      if (request === requestRef.current) {
        setErrorSource("more");
        setError(cause instanceof Error ? cause.message : "Não foi possível carregar mais comentários.");
      }
    } finally {
      if (request === requestRef.current) setLoadingMore(false);
    }
  }

  async function submitComment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setErrorSource(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const created = await addMuralComment(noticeId, text);
      setComments((current) => [...current, created]);
      setTotal((current) => current + 1);
      setText("");
      setNotice("Comentário publicado.");
    } catch (cause) {
      setErrorSource("submit");
      setError(cause instanceof Error ? cause.message : "Não foi possível publicar o comentário.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mural-comments" aria-label="Comentários do aviso">
      <header className="mural-comments-heading"><span><MessageCircle size={16} aria-hidden="true" /> Comentários</span><small>{total}</small></header>
      {loading ? <p className="mural-comments-state"><LoaderCircle className="spin" size={16} aria-hidden="true" /> Carregando comentários…</p> : comments.length ? (
        <ol className="mural-comment-list">
          {comments.map((comment) => <li key={comment.id} className="mural-comment-item">
            <div className="mural-comment-meta"><strong>{authorName(comment)}</strong><time>{commentDate(comment.criado_em)}</time></div>
            <p>{comment.comentario}</p>
          </li>)}
        </ol>
      ) : <p className="mural-comments-state">Ainda não há comentários. Seja o primeiro a contribuir.</p>}
      {error && !loading && errorSource !== "submit" ? <button className="mural-comments-more" type="button" onClick={() => void (errorSource === "more" ? loadMore() : loadFirstPage())} disabled={loadingMore || loading}>{errorSource === "more" ? "Tentar carregar mais comentários" : "Tentar carregar novamente"}</button> : null}
      {hasMore && errorSource !== "more" ? <button className="mural-comments-more" type="button" onClick={() => void loadMore()} disabled={loading || loadingMore}>{loadingMore ? "Carregando…" : "Carregar mais comentários"}</button> : null}
      <form className="mural-comment-form" onSubmit={(event) => void submitComment(event)}>
        <label htmlFor={`mural-comment-${noticeId}`}>Adicionar comentário</label>
        <textarea id={`mural-comment-${noticeId}`} value={text} onChange={(event) => setText(event.target.value)} maxLength={1000} rows={3} placeholder="Escreva uma contribuição para a equipe…" disabled={submitting} />
        <div><small>{text.length}/1000 caracteres</small><button type="submit" disabled={submitting || !text.trim()}>{submitting ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />} Publicar comentário</button></div>
      </form>
      {error ? <p className="mural-inline-error" role="alert">{error}</p> : null}
      {notice ? <p className="mural-inline-success" role="status">{notice}</p> : null}
    </section>
  );
}
