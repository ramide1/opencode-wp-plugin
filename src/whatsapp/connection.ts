import WAWebJS from "whatsapp-web.js"
import type { Client as WWebClient, Message as WWebMessage } from "whatsapp-web.js"
import { messages, type Language } from "../i18n"
import { debugLog } from "../util/debug"
import { jidServer, normalizeJid, ownIdentity, type OwnIdentity } from "../util/jid"
import { messageTimeMs } from "../util/message"
import type { DownloadedMedia, IncomingMessage } from "../util/text"
import { findSystemBrowser } from "./browser"
import { toIncomingMessage } from "./message"
import { renderQr } from "./qr"

const { Client, LocalAuth } = WAWebJS

/**
 * Messages older than this when a connection opens are WhatsApp's offline
 * backlog, not live input. The grace absorbs small clock skew.
 */
const OFFLINE_GRACE_MS = 30_000

export interface WhatsAppConnection {
  /** Sends a text message. Returns the WhatsApp message id on success. */
  readonly sendText: (jid: string, text: string) => Promise<string | undefined>
  readonly status: () => string
  readonly ownIdentity: () => OwnIdentity
  readonly close: () => Promise<void>
}

export interface ConnectionOptions {
  readonly authDir: string
  readonly qrPath: string
  readonly language: Language
  readonly onMessage: (message: IncomingMessage) => void
  readonly onStatus?: (status: string) => void
}

export async function connectWhatsApp(options: ConnectionOptions): Promise<WhatsAppConnection> {
  const text = messages(options.language)

  let client: WWebClient | undefined
  let closed = false
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined
  let attempts = 0
  let identity: OwnIdentity = ownIdentity(undefined)
  let currentStatus = text.statusStarting
  let acceptFrom = Date.now() - OFFLINE_GRACE_MS
  const sentIds = new Set<string>()
  const seenIds = new Set<string>()
  /** Bodies of messages being sent right now, before their id is known. */
  const pendingOutgoing = new Map<string, number>()
  const lidCache = new Map<string, string | undefined>()

  const setStatus = (status: string) => {
    currentStatus = status
    options.onStatus?.(status)
  }

  const rememberSent = (id: string | null | undefined) => {
    if (!id) return
    sentIds.add(id)
    if (sentIds.size > 200) {
      const oldest = sentIds.values().next().value
      if (oldest) sentIds.delete(oldest)
    }
  }

  const rememberSeen = (key: string) => {
    seenIds.add(key)
    if (seenIds.size > 500) {
      const oldest = seenIds.values().next().value
      if (oldest) seenIds.delete(oldest)
    }
  }

  const destroyClient = async (): Promise<void> => {
    const current = client
    client = undefined
    if (!current) return
    try {
      await current.destroy()
    } catch (error) {
      console.error("[whatsapp] error closing the browser session", error)
    }
  }

  const scheduleReconnect = () => {
    if (closed) return
    const delay = Math.min(1000 * 2 ** attempts, 30_000)
    attempts += 1
    setStatus(text.statusReconnecting(Math.round(delay / 1000)))
    reconnectTimer = setTimeout(() => {
      reconnectTimer = undefined
      void (async () => {
        // The browser profile cannot be shared by two clients: close the old
        // one before opening the next.
        await destroyClient()
        await open()
      })().catch((error) => {
        console.error("[whatsapp] reconnect failed", error)
        scheduleReconnect()
      })
    }, delay)
  }

  /** Phone-number JID for a chat addressed with a LID, when known. */
  const resolveAlt = async (jid: string | undefined): Promise<string | undefined> => {
    const normalized = normalizeJid(jid)
    if (!normalized || jidServer(normalized) !== "lid") return undefined
    if (lidCache.has(normalized)) return lidCache.get(normalized)
    let phone: string | undefined
    try {
      const pairs = await client?.getContactLidAndPhone([normalized])
      phone = pairs?.[0]?.pn
    } catch (error) {
      debugLog("conn.lid-lookup-failed", { jid: normalized, error: String(error) })
    }
    lidCache.set(normalized, phone)
    return phone
  }

  const handleMessage = async (message: WWebMessage): Promise<void> => {
    if (message.isStatus) return

    const id = message.id?._serialized ?? message.id?.id
    const chat = message.id?.remote ?? message.from
    const fromMe = message.fromMe ?? message.id?.fromMe ?? false
    const meta = { id: id ?? null, remoteJid: chat ?? null, fromMe }

    if (id && sentIds.has(id)) {
      debugLog("msg.in", { ...meta, result: "own" })
      return
    }

    // Our own outgoing message can reach the event before sendMessage
    // resolves and its id is remembered. Match it by body while pending; only
    // for web-device messages, so a phone message is never swallowed.
    if (fromMe && message.body && message.deviceType === "web") {
      const pending = pendingOutgoing.get(message.body)
      if (pending) {
        if (pending > 1) pendingOutgoing.set(message.body, pending - 1)
        else pendingOutgoing.delete(message.body)
        debugLog("msg.in", { ...meta, result: "own-pending" })
        return
      }
    }

    // Drop WhatsApp's offline backlog: only messages sent around the moment
    // of this connection should trigger the bot.
    const timestamp = messageTimeMs(message)
    if (timestamp !== undefined && timestamp < acceptFrom) {
      debugLog("msg.in", { ...meta, result: "old", ageMs: Date.now() - timestamp })
      return
    }

    const dedupeKey = `${chat ?? ""}|${id ?? ""}`
    if (id) {
      if (seenIds.has(dedupeKey)) {
        debugLog("msg.in", { ...meta, result: "duplicate" })
        return
      }
      rememberSeen(dedupeKey)
    }

    const altJid = await resolveAlt(chat)
    const incoming = toIncomingMessage(message, {
      altJid,
      downloadMedia: async () => {
        const media = await message.downloadMedia()
        if (!media) return undefined
        const downloaded: DownloadedMedia = {
          data: Buffer.from(media.data, "base64"),
          mime: media.mimetype,
          fileName: media.filename ?? undefined,
        }
        return downloaded
      },
    })

    debugLog("msg.in", { ...meta, result: "deliver" })
    try {
      options.onMessage(incoming)
    } catch (error) {
      console.error("[whatsapp] error processing incoming message", error)
    }
  }

  const open = async (): Promise<void> => {
    if (closed) return
    setStatus(text.statusConnecting)

    const executablePath = findSystemBrowser()
    debugLog("conn.browser", { executablePath: executablePath ?? null })

    const current = new Client({
      authStrategy: new LocalAuth({ dataPath: options.authDir }),
      puppeteer: {
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
        ...(executablePath ? { executablePath } : {}),
      },
    })
    client = current

    current.on("qr", (qr: string) => {
      setStatus(text.statusWaitingForQr)
      debugLog("conn.qr")
      void renderQr(qr, { pngPath: options.qrPath }).catch((error) =>
        console.error("[whatsapp] could not render the QR", error),
      )
    })

    current.on("ready", () => {
      void (async () => {
        attempts = 0
        acceptFrom = Date.now() - OFFLINE_GRACE_MS
        const wid = current.info?.wid?._serialized
        let pair: { lid?: string; pn?: string } | undefined
        if (wid) {
          try {
            pair = (await current.getContactLidAndPhone([wid]))[0]
          } catch {
            // Without the lookup we still know the wid itself.
          }
        }
        identity = ownIdentity({ id: pair?.pn ?? wid, lid: pair?.lid, phoneNumber: pair?.pn })
        setStatus(text.statusConnected)
        debugLog("conn.open", { jids: [...identity.jids] })
        console.log(`[whatsapp] connected as ${[...identity.jids].join(", ") || "unknown"}`)
      })()
    })

    current.on("auth_failure", (reason: string) => {
      debugLog("conn.auth-failure", { reason })
      console.error(`[whatsapp] authentication failed: ${reason}`)
      closed = true
      setStatus(text.statusLoggedOut)
    })

    current.on("disconnected", (reason: string) => {
      debugLog("conn.close", { code: reason ?? null })
      console.log(`[whatsapp] connection closed (${reason ?? "no reason"})`)
      if (closed) return
      if (reason === "LOGOUT") {
        closed = true
        setStatus(text.statusLoggedOut)
        return
      }
      if (reason === "CONFLICT") {
        closed = true
        setStatus(text.statusReplaced)
        return
      }
      scheduleReconnect()
    })

    current.on("message_create", (message: WWebMessage) => {
      void handleMessage(message)
    })

    await current.initialize()
  }

  await open()

  return {
    sendText: async (jid, text) => {
      const current = client
      if (!current) {
        debugLog("msg.out", { jid, ok: false, reason: "no-client" })
        return undefined
      }
      pendingOutgoing.set(text, (pendingOutgoing.get(text) ?? 0) + 1)
      try {
        const sent = await current.sendMessage(jid, text)
        const id = sent?.id?._serialized
        rememberSent(id)
        debugLog("msg.out", { jid, ok: Boolean(id), id: id ?? null })
        return id
      } catch (error) {
        debugLog("msg.out", { jid, ok: false, error: error instanceof Error ? error.message : String(error) })
        console.error(`[whatsapp] could not send to ${jid}`, error)
        return undefined
      } finally {
        const count = pendingOutgoing.get(text) ?? 0
        if (count <= 1) pendingOutgoing.delete(text)
        else pendingOutgoing.set(text, count - 1)
      }
    },
    status: () => currentStatus,
    ownIdentity: () => identity,
    close: async () => {
      closed = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      await destroyClient()
      setStatus(text.statusClosed)
    },
  }
}
