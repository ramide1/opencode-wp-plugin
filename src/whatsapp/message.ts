import { messageTimeMs, toNumber } from "../util/message"
import type { DownloadedMedia, IncomingMessage, MediaInfo, MediaKind } from "../util/text"

/**
 * Minimal structural view of a whatsapp-web.js `Message`. Keeping this local
 * (instead of importing the library) lets the adapter stay pure and testable
 * without loading the library and its Puppeteer dependency.
 */
export interface WWebMessageLike {
  readonly id?: {
    readonly id?: string
    readonly _serialized?: string
    readonly remote?: string
    readonly fromMe?: boolean
  }
  readonly from?: string
  readonly fromMe?: boolean
  readonly timestamp?: number
  readonly body?: string
  readonly type?: string
  readonly hasMedia?: boolean
  readonly isStatus?: boolean
  readonly rawData?: {
    readonly mimetype?: string
    readonly filename?: string
    readonly size?: unknown
  }
}

export interface IncomingOptions {
  /** Phone-number JID for a chat addressed with a LID. */
  readonly altJid?: string
  readonly downloadMedia?: () => Promise<DownloadedMedia | undefined>
}

const DEFAULT_MIME: Record<MediaKind, string> = {
  image: "image/jpeg",
  sticker: "image/webp",
  audio: "audio/ogg",
  video: "video/mp4",
  document: "application/octet-stream",
}

function mediaKind(type: string | undefined): MediaKind | undefined {
  switch (type) {
    case "image":
      return "image"
    case "sticker":
      return "sticker"
    case "audio":
    case "ptt":
      return "audio"
    case "video":
      return "video"
    case "document":
      return "document"
    default:
      return undefined
  }
}

/**
 * Message types that carry real content the bridge cannot process. Control
 * traffic (reactions, deletes, receipts…) is deliberately absent: it must be
 * ignored silently, not answered.
 */
const UNSUPPORTED_TYPES = new Set([
  "location",
  "vcard",
  "multi_vcard",
  "order",
  "product",
  "groups_v4_invite",
  "list",
  "list_response",
  "buttons_response",
  "payment",
  "interactive",
  "hsm",
  "template_button_reply",
  "poll_creation",
  "scheduled_event_creation",
  "album",
])

/** Maps a whatsapp-web.js message to the plugin's library-agnostic shape. */
export function toIncomingMessage(message: WWebMessageLike, options: IncomingOptions = {}): IncomingMessage {
  const chatJid = message.id?.remote ?? message.from
  const caption = message.hasMedia ? message.body?.trim() || undefined : undefined

  const kind = message.hasMedia ? mediaKind(message.type) : undefined
  const media: MediaInfo | undefined = kind
    ? {
        kind,
        mime: message.rawData?.mimetype || DEFAULT_MIME[kind],
        fileName: message.rawData?.filename || undefined,
        caption,
        size: toNumber(message.rawData?.size),
      }
    : undefined

  const text = message.type === "chat" ? message.body?.trim() || undefined : caption

  return {
    key: {
      remoteJid: chatJid,
      remoteJidAlt: options.altJid,
      fromMe: message.fromMe ?? message.id?.fromMe ?? false,
    },
    id: message.id?._serialized ?? message.id?.id,
    timestampMs: messageTimeMs(message),
    text,
    media,
    unsupported:
      !text && !media && (UNSUPPORTED_TYPES.has(message.type ?? "") || message.hasMedia === true),
    downloadMedia: options.downloadMedia,
  }
}
