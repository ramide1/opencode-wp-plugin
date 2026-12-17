import type { MediaInfo } from "../util/text"

/** OpenCode's prompt attachment limit (20 MB). */
export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024

export function toDataUrl(mime: string, data: Uint8Array): string {
  return `data:${mime};base64,${Buffer.from(data).toString("base64")}`
}

/** The capability name OpenCode uses for this media type. */
export function mediaInputType(media: MediaInfo): string {
  switch (media.kind) {
    case "image":
    case "sticker":
      return "image"
    case "audio":
      return "audio"
    case "video":
      return "video"
    case "document":
      if (media.mime === "application/pdf") return "pdf"
      if (
        media.mime.startsWith("text/") ||
        media.mime === "application/json" ||
        media.mime === "application/xml"
      ) {
        return "text"
      }
      return "file"
  }
}

/**
 * Whether the selected model declares support for the media type. Without
 * capability data we let the server decide.
 */
export function supportsMedia(inputs: readonly string[] | undefined, media: MediaInfo): boolean {
  if (!inputs || inputs.length === 0) return true
  return inputs.includes(mediaInputType(media))
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "video/mp4": "mp4",
  "application/pdf": "pdf",
  "text/plain": "txt",
}

export function attachmentName(media: MediaInfo, id: string): string {
  if (media.kind === "document" && media.fileName) return media.fileName
  const extension = EXTENSIONS[media.mime] ?? "bin"
  return `${media.kind}-${id}.${extension}`
}

export function defaultInstruction(media: MediaInfo): string {
  switch (media.kind) {
    case "image":
      return "Describí la imagen adjunta."
    case "sticker":
      return "Describí el sticker adjunto."
    case "audio":
      return "Es un audio de WhatsApp. Transcribí o describí su contenido si podés."
    case "video":
      return "Describí el video adjunto."
    case "document":
      return "Analizá el documento adjunto."
  }
}

export function unsupportedMessage(media: MediaInfo, inputs: readonly string[] | undefined): string {
  const supported = inputs?.length ? inputs.join(", ") : "desconocidos"
  return [
    `El modelo actual no acepta ${mediaInputType(media)} como entrada.`,
    `Tipos soportados: ${supported}.`,
    "Podés cambiar de modelo con /model.",
  ].join("\n")
}
