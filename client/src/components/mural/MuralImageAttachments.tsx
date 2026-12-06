import { useEffect, useMemo, useState } from "react";
import { Image as ImageIcon, LoaderCircle, Paperclip, Trash2, Upload } from "lucide-react";
import { MAX_ANEXO_BYTES } from "@/lib/attachmentPolicy";
import { MAX_MURAL_IMAGES, type MuralAttachment } from "@/lib/mural";
import { prepareMuralImageFile, type MuralImageDraft } from "@/lib/muralMedia";
import MuralMediaGallery from "@/components/mural/MuralMediaGallery";

type MuralImageAttachmentsProps = {
  drafts: MuralImageDraft[];
  attachments: MuralAttachment[];
  onAdd: (drafts: MuralImageDraft[]) => void;
  onRemove: (id: string) => void;
  onUploadPending?: (drafts: MuralImageDraft[]) => void | Promise<void>;
  existingCount?: number;
  uploadedIds?: ReadonlySet<string>;
  errorsById?: Readonly<Record<string, string>>;
  orphanedPaths?: string[];
  uploading?: boolean;
  disabled?: boolean;
};

function newDraftId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 0 })} KB`;
}

function LocalPreview({ draft }: { draft: MuralImageDraft }) {
  const url = useMemo(() => URL.createObjectURL(draft.file), [draft.file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img className="mural-image-draft-preview" src={url} alt={`Prévia de ${draft.file.name}`} />;
}

export default function MuralImageAttachments({
  drafts,
  attachments,
  onAdd,
  onRemove,
  onUploadPending,
  existingCount,
  uploadedIds,
  errorsById,
  orphanedPaths = [],
  uploading = false,
  disabled = false,
}: MuralImageAttachmentsProps) {
  const [processing, setProcessing] = useState(false);
  const [localErrors, setLocalErrors] = useState<string[]>([]);
  const totalExisting = existingCount ?? attachments.length;
  const slots = Math.max(0, MAX_MURAL_IMAGES - totalExisting - drafts.length);
  const pending = drafts.filter(({ id }) => !uploadedIds?.has(id));

  async function selectFiles(fileList: FileList | null) {
    if (!fileList?.length || disabled || processing) return;
    setProcessing(true);
    setLocalErrors([]);
    let remaining = Math.max(0, MAX_MURAL_IMAGES - totalExisting - drafts.length);
    const accepted: MuralImageDraft[] = [];
    const rejected: string[] = [];

    for (const original of Array.from(fileList)) {
      if (remaining <= 0) {
        rejected.push(`${original.name}: o limite é de ${MAX_MURAL_IMAGES} imagens por aviso.`);
        continue;
      }
      try {
        if (!original.type.toLowerCase().startsWith("image/") && !/\.(?:jpe?g|png|webp|gif|heic|heif|avif|bmp|tiff?)$/i.test(original.name)) {
          throw new Error("selecione um arquivo de imagem.");
        }
        const file = await prepareMuralImageFile(original);
        if (file.size > MAX_ANEXO_BYTES) throw new Error("excede o limite de 1 MiB após a redução.");
        accepted.push({ id: newDraftId(), file });
        remaining -= 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "não foi possível preparar a imagem.";
        rejected.push(`${original.name}: ${message}`);
      }
    }

    if (accepted.length) onAdd(accepted);
    setLocalErrors(rejected);
    setProcessing(false);
  }

  async function uploadPending() {
    if (!onUploadPending || pending.length === 0 || uploading || disabled) return;
    try {
      await onUploadPending(pending);
    } catch {
      setLocalErrors(["Não foi possível enviar as imagens pendentes. Os arquivos continuam disponíveis para nova tentativa."]);
    }
  }

  return (
    <section className="mural-image-attachments" aria-label="Imagens opcionais do aviso">
      <div className="mural-image-attachments-heading">
        <span className="mural-image-attachments-icon"><Paperclip size={18} aria-hidden="true" /></span>
        <div>
          <h3>Imagens <span>Opcional</span></h3>
          <p>Até {MAX_MURAL_IMAGES} imagens por aviso · JPEG, PNG ou WebP · até 1 MiB cada.</p>
        </div>
      </div>

      <label className={`mural-image-picker${disabled || processing || slots === 0 ? " is-disabled" : ""}`}>
        <input
          type="file"
          accept="image/*"
          multiple
          disabled={disabled || processing || slots === 0}
          onChange={(event) => {
            void selectFiles(event.currentTarget.files);
            event.currentTarget.value = "";
          }}
        />
        {processing ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : <ImageIcon size={18} aria-hidden="true" />}
        <span>{processing ? "Preparando imagens…" : "Selecionar imagens"}</span>
        <small>{totalExisting + drafts.length}/{MAX_MURAL_IMAGES}</small>
      </label>
      <p className="mural-image-privacy-note">Os arquivos são enviados ao bucket privado e exibidos somente após download autenticado. Imagens maiores são reduzidas quando o navegador consegue processá-las.</p>
      {localErrors.length ? <ul className="mural-image-errors" role="alert">{localErrors.map((message, index) => <li key={`${message}-${index}`}>{message}</li>)}</ul> : null}

      {drafts.length ? (
        <ul className="mural-image-draft-list">
          {drafts.map((draft) => {
            const uploaded = uploadedIds?.has(draft.id) ?? false;
            const error = errorsById?.[draft.id];
            return (
              <li className="mural-image-draft" key={draft.id}>
                <span className="mural-image-draft-art"><LocalPreview draft={draft} /></span>
                <span className="mural-image-draft-copy">
                  <strong title={draft.file.name}>{draft.file.name}</strong>
                  <small>{formatSize(draft.file.size)} · {uploaded ? "Enviada" : "Pendente"}</small>
                  {error ? <em role="alert">{error}</em> : null}
                </span>
                <button
                  className="mural-image-remove"
                  type="button"
                  disabled={disabled || uploading || uploaded}
                  onClick={() => onRemove(draft.id)}
                  aria-label={`Remover ${draft.file.name}`}
                ><Trash2 size={16} aria-hidden="true" /></button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {pending.length && onUploadPending ? (
        <button className="mural-image-upload-button" type="button" disabled={disabled || uploading || orphanedPaths.length > 0} onClick={() => void uploadPending()}>
          {uploading ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : <Upload size={17} aria-hidden="true" />}
          {uploading ? "Enviando…" : orphanedPaths.length ? "Verifique os arquivos antes de reenviar" : `Enviar ${pending.length} imagem(ns) pendente(s)`}
        </button>
      ) : pending.length ? <p className="mural-image-pending-note">Salve o aviso para liberar o envio das imagens. Falhas de upload não apagam o aviso nem o rascunho.</p> : null}

      {attachments.length ? <MuralMediaGallery attachments={attachments} /> : null}
      {orphanedPaths.length ? (
        <div className="mural-image-orphans" role="alert">
          <strong>Há objeto(s) recém-enviado(s) cujo vínculo ou limpeza não pôde ser confirmado.</strong>
          <ul>{orphanedPaths.map((path) => <li key={path}><code>{path}</code></li>)}</ul>
          <span>Não foi possível confirmar o estado final desses objetos. Solicite verificação antes de reenviar ou remover qualquer arquivo.</span>
        </div>
      ) : null}
    </section>
  );
}
