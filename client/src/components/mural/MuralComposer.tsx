import { useState } from "react";
import { AlertTriangle, LoaderCircle, Megaphone, X } from "lucide-react";
import {
  createMuralNotice,
  updateMuralNotice,
  uploadMuralImages,
  type MuralAttachment,
  type MuralCategory,
  type MuralImageUploadResult,
  type MuralNotice,
} from "@/lib/mural";
import type { MuralImageDraft } from "@/lib/muralMedia";
import { MURAL_CATEGORIES } from "@/lib/mural";
import MuralImageAttachments from "@/components/mural/MuralImageAttachments";
import MuralMediaGallery from "@/components/mural/MuralMediaGallery";

type MuralComposerProps = {
  notice?: MuralNotice;
  onCancel: () => void;
  onPersisted: (noticeId: string) => void;
  onComplete: (message: string) => void;
};

const CATEGORY_LABEL: Record<MuralCategory, string> = {
  noticia: "Notícia",
  alerta: "Alerta",
  ordem_servico: "Ordem de serviço",
  informativo: "Informativo",
  procurado: "Procurado",
  desaparecido: "Desaparecido",
};

export default function MuralComposer({ notice, onCancel, onPersisted, onComplete }: MuralComposerProps) {
  const [title, setTitle] = useState(notice?.titulo ?? "");
  const [content, setContent] = useState(notice?.conteudo ?? "");
  const [category, setCategory] = useState<MuralCategory>(notice?.tipo ?? "noticia");
  const [priority, setPriority] = useState(notice?.prioridade ?? false);
  const [location, setLocation] = useState(notice?.localizacao ?? "");
  const [tag, setTag] = useState(notice?.tag ?? "");
  const [drafts, setDrafts] = useState<MuralImageDraft[]>([]);
  const [uploadedIds, setUploadedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [uploadedAttachments, setUploadedAttachments] = useState<MuralAttachment[]>([]);
  const [errorsById, setErrorsById] = useState<Record<string, string>>({});
  const [orphanedPaths, setOrphanedPaths] = useState<string[]>([]);
  const [createdNoticeId, setCreatedNoticeId] = useState<string | null>(null);
  const [notificationWarning, setNotificationWarning] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const pending = drafts.filter(({ id }) => !uploadedIds.has(id));
  const cannotCancel = Boolean(createdNoticeId && (pending.length > 0 || orphanedPaths.length > 0));

  function addDrafts(next: MuralImageDraft[]) {
    setDrafts((current) => [...current, ...next]);
  }

  async function sendImages(noticeId: string, selected: MuralImageDraft[]): Promise<boolean> {
    if (selected.length === 0) return true;
    setUploading(true);
    setUploadError(null);
    setFormError(null);
    setErrorsById((current) => {
      const next = { ...current };
      selected.forEach(({ id }) => { delete next[id]; });
      return next;
    });
    try {
      const result: MuralImageUploadResult = await uploadMuralImages(noticeId, selected);
      setUploadedIds((current) => new Set([...current, ...result.uploadedIds]));
      setUploadedAttachments((current) => [...current, ...result.attachments]);
      setErrorsById((current) => ({ ...current, ...Object.fromEntries(result.failures.map(({ id, message }) => [id, message])) }));
      setOrphanedPaths((current) => [...new Set([...current, ...result.orphanedPaths])]);
      if (result.failures.length || result.orphanedPaths.length) {
        setUploadError(result.failures.length
          ? result.failures.map(({ message }) => message).join(" ")
          : "Não foi possível confirmar o vínculo de todos os arquivos. Verifique os paths informados antes de tentar novamente.");
        return false;
      }
      setUploadError(null);
      onPersisted(noticeId);
      return true;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Não foi possível enviar as imagens pendentes.";
      setUploadError(`${message} O aviso e os arquivos selecionados continuam neste rascunho; tente novamente sem publicar outro aviso.`);
      return false;
    } finally {
      setUploading(false);
    }
  }

  async function submitNotice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || createdNoticeId) return;
    setSubmitting(true);
    setFormError(null);
    setUploadError(null);
    try {
      if (notice) {
        await updateMuralNotice(notice.id, {
          titulo: title,
          conteudo: content,
          tipo: category,
          prioridade: priority,
          localizacao: location,
          tag,
        });
        onPersisted(notice.id);
        onComplete("Aviso atualizado com sucesso. Os anexos existentes foram mantidos sem alteração.");
        return;
      }
      const result = await createMuralNotice({
        titulo: title,
        conteudo: content,
        tipo: category,
        prioridade: priority,
        localizacao: location,
        tag,
      });
      setCreatedNoticeId(result.notice.id);
      setNotificationWarning(result.notificationError);
      onPersisted(result.notice.id);
      if (drafts.length) {
        const allUploaded = await sendImages(result.notice.id, drafts);
        if (!allUploaded) return;
      }
      onComplete(result.notificationError
        ? `Aviso publicado. ${result.notificationError}`
        : "Aviso publicado com sucesso.");
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : notice ? "Não foi possível atualizar o aviso. As alterações permanecem no formulário." : "Não foi possível publicar o aviso. O rascunho foi mantido.");
    } finally {
      setSubmitting(false);
    }
  }

  async function retryPending(selected: MuralImageDraft[]) {
    if (!createdNoticeId || uploading || orphanedPaths.length) return;
    const complete = await sendImages(createdNoticeId, selected);
    if (complete) {
      onComplete(notificationWarning
        ? `Aviso publicado e imagens vinculadas. ${notificationWarning}`
        : "Aviso e imagens publicados com sucesso.");
    }
  }

  return (
    <section className="mural-composer" aria-labelledby="mural-composer-title">
      <header className="mural-composer-header">
        <span className="mural-composer-icon" aria-hidden="true"><Megaphone size={19} /></span>
        <div><p>PUBLICAÇÃO INTERNA</p><h2 id="mural-composer-title">{notice ? "Editar aviso" : createdNoticeId ? "Aviso publicado" : "Novo aviso"}</h2></div>
        <button className="mural-composer-close" type="button" onClick={onCancel} disabled={submitting || uploading || cannotCancel} aria-label="Fechar composer"><X size={19} aria-hidden="true" /></button>
      </header>

      {createdNoticeId ? <div className="mural-composer-published" role="status"><strong>O aviso foi gravado uma única vez.</strong><span>Se o envio de imagens falhou, mantenha esta tela aberta e reenvie apenas os arquivos pendentes.</span></div> : null}
      {notificationWarning ? <p className="mural-inline-warning" role="status"><AlertTriangle size={15} aria-hidden="true" />{notificationWarning}</p> : null}
      {formError ? <p className="mural-inline-error" role="alert">{formError}</p> : null}

      <form className="mural-composer-form" onSubmit={(event) => void submitNotice(event)}>
        <label className="mural-composer-field">Título <span aria-hidden="true">*</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required disabled={Boolean(createdNoticeId) || submitting} autoFocus={!createdNoticeId} />
          <small>{title.length}/180</small>
        </label>
        <label className="mural-composer-field">Conteúdo <span aria-hidden="true">*</span>
          <textarea value={content} onChange={(event) => setContent(event.target.value)} maxLength={20000} rows={6} required disabled={Boolean(createdNoticeId) || submitting} />
          <small>{content.length}/20000</small>
        </label>
        <div className="mural-composer-grid">
          <label className="mural-composer-field">Categoria
            <select value={category} onChange={(event) => setCategory(event.target.value as MuralCategory)} disabled={Boolean(createdNoticeId) || submitting}>
              {MURAL_CATEGORIES.map((item) => <option key={item} value={item}>{CATEGORY_LABEL[item]}</option>)}
            </select>
          </label>
          <label className="mural-composer-field">Localização (opcional)
            <input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={160} disabled={Boolean(createdNoticeId) || submitting} />
          </label>
          <label className="mural-composer-field">Tag (opcional)
            <input value={tag} onChange={(event) => setTag(event.target.value)} maxLength={80} disabled={Boolean(createdNoticeId) || submitting} />
          </label>
        </div>
        <label className="mural-composer-priority"><input type="checkbox" checked={priority} onChange={(event) => setPriority(event.target.checked)} disabled={Boolean(createdNoticeId) || submitting} /><span>Marcar como prioritário</span></label>
        {notice ? (
          <div className="mural-edit-attachments">
            {notice.anexos.length ? <MuralMediaGallery attachments={notice.anexos} title={`Imagens atuais do aviso: ${notice.titulo}`} /> : <p className="mural-image-pending-note">Este aviso não possui imagens vinculadas.</p>}
            <p className="mural-image-privacy-note">Na edição, as imagens existentes são preservadas. Adição ou remoção de arquivos fica indisponível para evitar desvincular objetos privados sem confirmação.</p>
          </div>
        ) : <MuralImageAttachments
          drafts={drafts}
          attachments={uploadedAttachments}
          existingCount={0}
          uploadedIds={uploadedIds}
          errorsById={errorsById}
          orphanedPaths={orphanedPaths}
          uploading={uploading}
          disabled={uploading || (submitting && !createdNoticeId)}
          onAdd={addDrafts}
          onRemove={(id) => setDrafts((current) => current.filter((draft) => draft.id !== id))}
          onUploadPending={createdNoticeId ? retryPending : undefined}
        />}
        {uploadError ? <p className="mural-inline-error" role="alert">{uploadError}</p> : null}
        {cannotCancel ? <p className="mural-composer-retain-note" role="status">Este rascunho contém arquivos pendentes ou inconclusivos. Resolva/verifique os anexos antes de fechar, para não perder o reenvio.</p> : null}
        {!createdNoticeId ? <footer className="mural-composer-footer">
          <button className="mural-composer-cancel" type="button" onClick={onCancel} disabled={submitting || uploading}>Cancelar</button>
          <button className="mural-composer-submit" type="submit" disabled={submitting || uploading}>
            {submitting ? <><LoaderCircle className="spin" size={16} aria-hidden="true" /> {notice ? "Salvando…" : "Publicando…"}</> : <><Megaphone size={16} aria-hidden="true" /> {notice ? "Salvar alterações" : "Publicar aviso"}</>}
          </button>
        </footer> : null}
      </form>
    </section>
  );
}
