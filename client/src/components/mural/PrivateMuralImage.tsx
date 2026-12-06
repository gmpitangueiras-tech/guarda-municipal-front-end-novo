import { useEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { privateMuralImageReference } from "@/lib/muralMedia";
import { supabase } from "@/lib/supabase";

type PrivateMuralImageProps = {
  path: string;
  alt: string;
  size?: "thumb" | "detail";
};

/** Não usa URL pública/assinada; baixa o objeto privado com a sessão Supabase. */
export default function PrivateMuralImage({ path, alt, size = "thumb" }: PrivateMuralImageProps) {
  const [source, setSource] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const activeUrl = useRef<string | null>(null);
  const reference = privateMuralImageReference(path);

  useEffect(() => {
    let cancelled = false;
    setSource(null);
    setFailed(false);
    activeUrl.current = null;
    if (!reference || !supabase) {
      setFailed(true);
      return () => { cancelled = true; };
    }

    void (async () => {
      const { data, error } = await supabase.storage.from(reference.bucket).download(reference.path);
      if (error || !data) throw error ?? new Error("Arquivo privado indisponível.");
      const objectUrl = URL.createObjectURL(data);
      if (cancelled) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      activeUrl.current = objectUrl;
      setSource(objectUrl);
    })().catch(() => {
      if (!cancelled) setFailed(true);
    });

    return () => {
      cancelled = true;
      if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
      activeUrl.current = null;
    };
  }, [reference?.bucket, reference?.path]);

  function handleError() {
    if (activeUrl.current) URL.revokeObjectURL(activeUrl.current);
    activeUrl.current = null;
    setSource(null);
    setFailed(true);
  }

  if (source) {
    return <img className={`mural-private-image is-${size}`} src={source} alt={alt} decoding="async" onError={handleError} />;
  }
  return (
    <span className={`mural-private-image-fallback is-${size}`} role="img" aria-label={failed ? `${alt} — indisponível` : `${alt} — carregando`}>
      <ImageOff size={size === "detail" ? 30 : 20} aria-hidden="true" />
      <span>{failed ? "Imagem privada indisponível" : "Carregando imagem privada…"}</span>
    </span>
  );
}
