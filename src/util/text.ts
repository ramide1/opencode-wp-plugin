import type { WAMessage } from "@whiskeysockets/baileys"
import { toNumber } from "./message"

type MessageContent = NonNullable<WAMessage["message"]>

/** Unwraps containers such as ephemeral, view-once, edited or document-with-caption messages. */
export function unwrapMessage(content: MessageContent | null | undefined): MessageContent | undefined {
  let current = content ?? undefined
  for (let depth = 0; depth < 5 && current; depth += 1) {
    const next =
      current.ephemeralMessage?.message ??
      current.viewOnceMessage?.message ??
      current.viewOnceMessageV2?.message ??
      current.viewOnceMessageV2Extension?.message ??
      current.documentWithCaptionMessage?.message ??
      current.editedMessage?.message
    if (!next) return current
    current = next
  }
  return current
}

/** Extracts plain text from a WhatsApp message (text or media caption). */
export function extractText(message: WAMessage): string | undefined {
  const content = unwrapMessage(message.message)
  if (!content) return undefined
  const text =
    content.conversation ??
    content.extendedTextMessage?.text ??
    content.imageMessage?.caption ??
    content.videoMessage?.caption ??
    content.documentMessage?.caption
  const trimmed = text?.trim()
  return trimmed ? trimmed : undefined
}

export type MediaKind = "image" | "audio" | "video" | "document" | "sticker"

export interface MediaInfo {
  readonly kind: MediaKind
  readonly mime: string
  readonly fileName?: string
  readonly caption?: string
  /** Declared size in bytes, when WhatsApp provides it. */
  readonly size?: number
}

/** Detects an attached media message and its metadata. */
export function extractMedia(message: WAMessage): MediaInfo | undefined {
  const content = unwrapMessage(message.message)
  if (!content) return undefined

  if (content.imageMessage) {
    return {
      kind: "image",
      mime: content.imageMessage.mimetype ?? "image/jpeg",
      caption: content.imageMessage.caption ?? undefined,
      size: toNumber(content.imageMessage.fileLength),
    }
  }
  if (content.stickerMessage) {
    return {
      kind: "sticker",
      mime: content.stickerMessage.mimetype ?? "image/webp",
      size: toNumber(content.stickerMessage.fileLength),
    }
  }
  if (content.audioMessage) {
    return {
      kind: "audio",
      mime: content.audioMessage.mimetype ?? "audio/ogg",
      size: toNumber(content.audioMessage.fileLength),
    }
  }
  const video = content.videoMessage ?? content.ptvMessage
  if (video) {
    return {
      kind: "video",
      mime: video.mimetype ?? "video/mp4",
      caption: video.caption ?? undefined,
      size: toNumber(video.fileLength),
    }
  }
  if (content.documentMessage) {
    return {
      kind: "document",
      mime: content.documentMessage.mimetype ?? "application/octet-stream",
      fileName: content.documentMessage.fileName ?? undefined,
      caption: content.documentMessage.caption ?? undefined,
      size: toNumber(content.documentMessage.fileLength),
    }
  }
  return undefined
}

const FENCE = /^\s*```/

/** Converts the Markdown subset OpenCode emits into WhatsApp formatting. */
export function toWhatsAppMarkdown(text: string): string {
  let inCode = false
  return text
    .split("\n")
    .map((line) => {
      if (FENCE.test(line)) {
        inCode = !inCode
        return line
      }
      if (inCode) return line
      return line.replace(/^(#{1,6})\s+(.+?)\s*$/, "*$2*").replace(/\*\*(.+?)\*\*/g, "*$1*")
    })
    .join("\n")
}
