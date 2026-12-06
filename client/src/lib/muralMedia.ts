import { mimetypeAnexo, MAX_ANEXO_BYTES } from "@/lib/attachmentPolicy";

export type MuralPrivateImageReference = {
  bucket: "anexos";
  path: string;
};

export type MuralImageDraft = {
  id: string;
  file: File;
};

const ALLOWED_MURAL_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_SOURCE_IMAGE_BYTES = 40 * 1024 * 1024;
const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PRIVATE_MURAL_PATH = new RegExp(`^${UUID_PATTERN}/mural/${UUID_PATTERN}/${UUID_PATTERN}\\.(?:jpg|jpeg|png|webp)$`, "i");

function extensionForMime(mime: string): "jpg" | "png" | "webp" {
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  return "webp";
}

function safeBaseName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "").normalize("NFC")
    .replace(/[\\/\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ").trim().slice(0, 120);
  return base || "imagem";
}

function normalizeDeclaredMime(file: File): string | null {
  const mime = file.type.trim().toLowerCase().split(";")[0];
  if (mime.startsWith("image/")) return mime;
  return mimetypeAnexo(file);
}

function canvasBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
}

async function reencodeImage(file: File): Promise<File> {
  if (file.size > MAX_SOURCE_IMAGE_BYTES) {
    throw new Error("A imagem original excede 40 MiB e não pode ser processada com segurança neste aparelho.");
  }
  if (typeof createImageBitmap !== "function") {
    throw new Error("Este navegador não consegue reduzir esta imagem. Use JPEG, PNG ou WebP com até 1 MiB.");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Não foi possível abrir a imagem. Escolha outro arquivo de imagem.");
  }

  try {
    const canvas = document.createElement("canvas");
    const initialScale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const scales = [initialScale, initialScale * 0.82, initialScale * 0.66, initialScale * 0.5];
    const qualities = [0.86, 0.76, 0.66, 0.56, 0.46];

    for (const scale of scales) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Não foi possível preparar a imagem neste navegador.");
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const mime of ["image/webp", "image/jpeg"] as const) {
        for (const quality of qualities) {
          if (mime === "image/jpeg") {
            context.globalCompositeOperation = "destination-over";
            context.fillStyle = "#ffffff";
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.globalCompositeOperation = "source-over";
          }
          const blob = await canvasBlob(canvas, mime, quality);
          if (!blob || blob.type !== mime || blob.size === 0 || blob.size > MAX_ANEXO_BYTES) continue;
          const extension = extensionForMime(mime);
          return new File([blob], `${safeBaseName(file.name)}.${extension}`, {
            type: mime,
            lastModified: file.lastModified,
          });
        }
      }
    }
    throw new Error("Não foi possível reduzir a imagem para até 1 MiB. Escolha uma imagem menor.");
  } finally {
    bitmap.close();
  }
}

/** Valida imagem e normaliza para um dos MIME/extensões aceitos pela policy do Storage. */
export async function prepareMuralImageFile(file: File): Promise<File> {
  const declaredMime = normalizeDeclaredMime(file);
  if (!declaredMime?.startsWith("image/")) {
    throw new Error("Formato não reconhecido. Selecione um arquivo de imagem.");
  }
  if (file.size <= 0) throw new Error("O arquivo de imagem está vazio.");

  if (ALLOWED_MURAL_MIME.has(declaredMime) && file.size <= MAX_ANEXO_BYTES) {
    const extension = extensionForMime(declaredMime);
    return new File([file], `${safeBaseName(file.name)}.${extension}`, {
      type: declaredMime,
      lastModified: file.lastModified,
    });
  }
  return reencodeImage(file);
}

/** Aceita exclusivamente o layout de chave escrito pela policy específica do Mural. */
export function privateMuralImageReference(value: unknown): MuralPrivateImageReference | null {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (!PRIVATE_MURAL_PATH.test(path)) return null;
  return { bucket: "anexos", path };
}

export function isMuralImageMime(value: unknown): value is "image/jpeg" | "image/png" | "image/webp" {
  return typeof value === "string" && ALLOWED_MURAL_MIME.has(value.toLowerCase());
}
