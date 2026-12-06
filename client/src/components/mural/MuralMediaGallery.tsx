import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { MuralAttachment } from "@/lib/mural";
import { privateMuralImageReference } from "@/lib/muralMedia";
import PrivateMuralImage from "@/components/mural/PrivateMuralImage";

type MuralMediaGalleryProps = {
  attachments: MuralAttachment[];
  title?: string;
};

export default function MuralMediaGallery({ attachments, title = "Imagens do aviso" }: MuralMediaGalleryProps) {
  const images = attachments.flatMap((attachment) => {
    const reference = privateMuralImageReference(attachment.url);
    if (!reference) return [];
    return [{ attachment, reference }];
  }).map((image, index) => ({ ...image, index }));
  const inaccessibleCount = attachments.length - images.length;
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const active = activeIndex === null ? null : images[activeIndex] ?? null;

  useEffect(() => {
    if (activeIndex === null) return;
    closeButton.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveIndex(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [activeIndex]);

  if (attachments.length === 0) return null;

  return (
    <section className="mural-media-gallery" aria-label={title}>
      {images.length ? (
        <div className="mural-media-grid">
          {images.map(({ attachment, index }) => (
            <button
              className="mural-media-thumb-button"
              key={`${attachment.url}-${index}`}
              type="button"
              onClick={() => setActiveIndex(index)}
              aria-label={`Abrir imagem ${index + 1} de ${images.length}`}
            >
              <PrivateMuralImage path={attachment.url} alt={attachment.nome || `Imagem ${index + 1} do aviso`} />
            </button>
          ))}
        </div>
      ) : null}
      {inaccessibleCount ? (
        <p className="mural-media-warning" role="status">
          {inaccessibleCount} anexo(s) não corresponde(m) ao caminho privado esperado do Mural e não será(ão) exibido(s) nem removido(s).
        </p>
      ) : null}

      {active ? (
        <div
          className="mural-media-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setActiveIndex(null);
          }}
        >
          <section className="mural-media-dialog" role="dialog" aria-modal="true" aria-label={title}>
            <header className="mural-media-dialog-header">
              <p>{active.attachment.nome || `Imagem ${active.index + 1} de ${images.length}`}</p>
              <button ref={closeButton} type="button" onClick={() => setActiveIndex(null)} aria-label="Fechar visualizador da imagem">
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div className="mural-media-dialog-image">
              <PrivateMuralImage path={active.attachment.url} alt={active.attachment.nome || `Imagem ${active.index + 1} do aviso`} size="detail" />
            </div>
            {images.length > 1 ? (
              <footer className="mural-media-dialog-footer">
                <button type="button" onClick={() => setActiveIndex((index) => (index === null ? 0 : (index - 1 + images.length) % images.length))}>Anterior</button>
                <span>{active.index + 1} / {images.length}</span>
                <button type="button" onClick={() => setActiveIndex((index) => (index === null ? 0 : (index + 1) % images.length))}>Próxima</button>
              </footer>
            ) : null}
          </section>
        </div>
      ) : null}
    </section>
  );
}
