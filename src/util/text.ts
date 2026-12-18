import type { MessageKeyLike } from "./jid"

export type MediaKind = "image" | "audio" | "video" | "document" | "sticker"

export interface MediaInfo {
  readonly kind: MediaKind
  readonly mime: string
  readonly fileName?: string
  readonly caption?: string
  /** Declared size in bytes, when WhatsApp provides it. */
  readonly size?: number
}

export interface DownloadedMedia {
  readonly data: Uint8Array
  readonly mime: string
  readonly fileName?: string
}

/**
 * Library-agnostic view of an incoming WhatsApp message. The connection
 * adapts whatever WhatsApp library is in use to this shape, so the bridge
 * stays independent of it.
 */
export interface IncomingMessage {
  readonly key: MessageKeyLike
  readonly id?: string
  readonly timestampMs?: number
  readonly text?: string
  readonly media?: MediaInfo
  /** Real content the bridge cannot handle (location, contact, poll…). */
  readonly unsupported?: boolean
  /** Downloads the attached media, when the message carries any. */
  readonly downloadMedia?: () => Promise<DownloadedMedia | undefined>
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
