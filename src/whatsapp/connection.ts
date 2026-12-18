import WAWebJS from "whatsapp-web.js"
import type { Client as WWebClient, Message as WWebMessage } from "whatsapp-web.js"
import { join } from "node:path"
import { messages, type Language } from "../i18n"
import { debugLog } from "../util/debug"
import { jidServer, normalizeJid, ownIdentity, type OwnIdentity } from "../util/jid"
import { messageTimeMs } from "../util/message"
import type { DownloadedMedia, IncomingMessage } from "../util/text"
import { findSystemBrowser } from "./browser"
import { toIncomingMessage } from "./message"
import { profileLockHolder } from "./profile-lock"
import { renderQr } from "./qr"

const { Client, LocalAuth } = WAWebJS

/**
 * Messages older than this when a connection opens are WhatsApp's offline
 * backlog, not live input. The grace absorbs small clock skew.
 */
const OFFLINE_GRACE_MS = 30_000

/** How often to check a browser profile held by another OpenCode location. */
const PROFILE_RETRY_MS = 10_000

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
  /** Sends that have not settled yet, so their echo can be recognized. */
  const inFlight = new Set<Promise<unknown>>()
  const lidCache = new Map<string, string>()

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
    // A second disconnect event must not open a second client over the same
    // browser profile.
    if (closed || reconnectTimer) return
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
    const cached = lidCache.get(normalized)
    if (cached) return cached
    let phone: string | undefined
    try {
      const pairs = await client?.getContactLidAndPhone([normalized])
      phone = pairs?.[0]?.pn
    } catch (error) {
      debugLog("conn.lid-lookup-failed", { jid: normalized, error: String(error) })
    }
    // Only remember successful lookups: a transient failure should retry.
    if (phone) {
      lidCache.set(normalized, phone)
      if (lidCache.size > 500) {
        const oldest = lidCache.keys().next().value
        if (oldest) lidCache.delete(oldest)
      }
    }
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
    // resolves and its id is remembered. Wait for the in-flight sends and
    // check again by id: matching by body could swallow a user message.
    if (fromMe && id && !sentIds.has(id) && inFlight.size > 0) {
      await Promise.allSettled([...inFlight])
      if (sentIds.has(id)) {
        debugLog("msg.in", { ...meta, result: "own" })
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
    // OpenCode loads the plugin once per location, so another instance may
    // already drive this browser profile. Chrome rejects a second launch, so
    // wait quietly for the lock instead of retrying it every few seconds.
    if (profileLockHolder(join(options.authDir, "session", "SingletonLock"))) {
      setStatus(text.statusWaitingForProfile)
      reconnectTimer = setTimeout(() => {
        reconnectTimer = undefined
        void open().catch((error) => {
          console.error("[whatsapp] reconnect failed", error)
          scheduleReconnect()
        })
      }, PROFILE_RETRY_MS)
      return
    }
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

    // Events from a client that has already been replaced must not touch the
    // shared state: a late "disconnected" from the old one would schedule a
    // reconnect over the healthy new client.
    const isCurrent = () => client === current

    current.on("qr", (qr: string) => {
      if (!isCurrent()) return
      setStatus(text.statusWaitingForQr)
      debugLog("conn.qr")
      void renderQr(qr, { pngPath: options.qrPath }).catch((error) =>
        console.error("[whatsapp] could not render the QR", error),
      )
    })

    current.on("ready", () => {
      if (!isCurrent()) return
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
        if (!isCurrent()) return
        identity = ownIdentity({ id: pair?.pn ?? wid, lid: pair?.lid, phoneNumber: pair?.pn })
        setStatus(text.statusConnected)
        debugLog("conn.open", { jids: [...identity.jids] })
        console.log(`[whatsapp] connected as ${[...identity.jids].join(", ") || "unknown"}`)
      })().catch((error) => console.error("[whatsapp] error preparing the connection", error))
    })

    current.on("auth_failure", (reason: string) => {
      if (!isCurrent()) return
      debugLog("conn.auth-failure", { reason })
      console.error(`[whatsapp] authentication failed: ${reason}`)
      closed = true
      setStatus(text.statusLoggedOut)
    })

    current.on("disconnected", (reason: string) => {
      if (!isCurrent()) return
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
      if (!isCurrent()) return
      void handleMessage(message).catch((error) => console.error("[whatsapp] error handling message", error))
    })

    await current.initialize()
  }

  try {
    await open()
  } catch (error) {
    // A transient page load or browser failure must not take down the whole
    // plugin: keep the connection object and retry in the background.
    console.error("[whatsapp] could not start the client", error)
    scheduleReconnect()
  }

  return {
    sendText: async (jid, text) => {
      const current = client
      if (!current) {
        debugLog("msg.out", { jid, ok: false, reason: "no-client" })
        return undefined
      }
      // The id is remembered before this promise settles, so a message event
      // waiting on it can always recognize the echo.
      const sending = (async (): Promise<string | undefined> => {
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
        }
      })()
      inFlight.add(sending)
      try {
        return await sending
      } finally {
        inFlight.delete(sending)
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
