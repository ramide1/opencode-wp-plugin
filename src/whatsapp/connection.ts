import { Boom } from "@hapi/boom"
import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState,
  type ConnectionState,
  type WAMessage,
  type WASocket,
} from "@whiskeysockets/baileys"
import pino from "pino"
import { messages, type Language } from "../i18n"
import { debugLog } from "../util/debug"
import { ownIdentity, type OwnIdentity } from "../util/jid"
import { messageTimeMs } from "../util/message"
import { renderQr } from "./qr"

/**
 * Messages older than this when a connection opens are WhatsApp's offline
 * backlog, not live input. The grace absorbs small clock skew.
 */
const OFFLINE_GRACE_MS = 30_000

export interface WhatsAppConnection {
  /** Sends a text message. Returns the WhatsApp message id on success. */
  readonly sendText: (jid: string, text: string) => Promise<string | undefined>
  /** Downloads the media attached to a message, if any. */
  readonly downloadMedia: (message: WAMessage) => Promise<Buffer | undefined>
  readonly status: () => string
  readonly ownIdentity: () => OwnIdentity
  readonly close: () => Promise<void>
}

export interface ConnectionOptions {
  readonly authDir: string
  readonly qrPath: string
  readonly language: Language
  readonly onMessage: (message: WAMessage) => void
  readonly onStatus?: (status: string) => void
}

export async function connectWhatsApp(options: ConnectionOptions): Promise<WhatsAppConnection> {
  const { state, saveCreds } = await useMultiFileAuthState(options.authDir)
  const text = messages(options.language)

  let sock: WASocket | undefined
  let closed = false
  let reconnectTimer: ReturnType<typeof setTimeout> | undefined
  let attempts = 0
  let identity: OwnIdentity = ownIdentity(undefined)
  let currentStatus = text.statusStarting
  let acceptFrom = Date.now() - OFFLINE_GRACE_MS
  const sentIds = new Set<string>()
  const seenIds = new Set<string>()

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

  const scheduleReconnect = () => {
    if (closed) return
    const delay = Math.min(1000 * 2 ** attempts, 30_000)
    attempts += 1
    setStatus(text.statusReconnecting(Math.round(delay / 1000)))
    reconnectTimer = setTimeout(() => {
      reconnectTimer = undefined
      void open().catch((error) => {
        console.error("[whatsapp] reconnect failed", error)
        scheduleReconnect()
      })
    }, delay)
  }

  const handleConnectionUpdate = (update: Partial<ConnectionState>) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      setStatus(text.statusWaitingForQr)
      debugLog("conn.qr")
      void renderQr(qr, { pngPath: options.qrPath })
    }

    if (connection === "open") {
      attempts = 0
      acceptFrom = Date.now() - OFFLINE_GRACE_MS
      identity = ownIdentity({
        id: sock?.user?.id,
        lid: sock?.user?.lid,
        phoneNumber: sock?.user?.phoneNumber,
      })
      setStatus(text.statusConnected)
      debugLog("conn.open", { jids: [...identity.jids] })
      console.log(`[whatsapp] connected as ${[...identity.jids].join(", ") || "unknown"}`)
    }

    if (connection === "close") {
      const code = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode
      debugLog("conn.close", { code: code ?? null })
      console.log(`[whatsapp] connection closed (${code ?? "no code"})`)
      if (closed) return
      if (code === DisconnectReason.loggedOut || code === DisconnectReason.connectionReplaced) {
        closed = true
        if (code === DisconnectReason.loggedOut) {
          console.error(`[whatsapp] session closed from the phone. Delete ${options.authDir} and scan the QR again.`)
        }
        setStatus(code === DisconnectReason.loggedOut ? text.statusLoggedOut : text.statusReplaced)
        return
      }
      scheduleReconnect()
    }
  }

  const open = async (): Promise<void> => {
    if (closed) return
    setStatus(text.statusConnecting)
    sock = makeWASocket({
      auth: state,
      logger: pino({ level: "silent" }),
      browser: Browsers.appropriate("OpenCode"),
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      markOnlineOnConnect: false,
      generateHighQualityLinkPreview: false,
    })

    sock.ev.on("creds.update", saveCreds)
    sock.ev.on("connection.update", handleConnectionUpdate)
    sock.ev.on("messages.upsert", ({ messages, type }) => {
      if (type !== "notify") return
      for (const message of messages) {
        const id = message.key.id
        const meta = {
          id: id ?? null,
          remoteJid: message.key.remoteJid ?? null,
          alt: message.key.remoteJidAlt ?? null,
          fromMe: message.key.fromMe ?? null,
        }
        if (id && sentIds.has(id)) {
          debugLog("msg.in", { ...meta, result: "own" })
          continue
        }

        // Drop WhatsApp's offline backlog: only messages sent around the
        // moment of this connection should trigger the bot.
        const timestamp = messageTimeMs(message)
        if (timestamp !== undefined && timestamp < acceptFrom) {
          debugLog("msg.in", { ...meta, result: "old", ageMs: Date.now() - timestamp })
          continue
        }

        const dedupeKey = `${message.key.remoteJid ?? ""}|${id ?? ""}`
        if (id) {
          if (seenIds.has(dedupeKey)) {
            debugLog("msg.in", { ...meta, result: "duplicate" })
            continue
          }
          rememberSeen(dedupeKey)
        }

        debugLog("msg.in", { ...meta, result: "deliver" })
        try {
          options.onMessage(message)
        } catch (error) {
          console.error("[whatsapp] error processing incoming message", error)
        }
      }
    })
  }

  await open()

  return {
    sendText: async (jid, text) => {
      const socket = sock
      if (!socket) {
        debugLog("msg.out", { jid, ok: false, reason: "no-socket" })
        return undefined
      }
      try {
        const sent = await socket.sendMessage(jid, { text })
        rememberSent(sent?.key?.id)
        debugLog("msg.out", { jid, ok: Boolean(sent?.key?.id), id: sent?.key?.id ?? null })
        return sent?.key?.id ?? undefined
      } catch (error) {
        debugLog("msg.out", { jid, ok: false, error: error instanceof Error ? error.message : String(error) })
        console.error(`[whatsapp] could not send to ${jid}`, error)
        return undefined
      }
    },
    status: () => currentStatus,
    ownIdentity: () => identity,
    downloadMedia: async (message) => {
      const socket = sock
      if (!socket) return undefined
      try {
        return await socket.downloadMediaMessage(message, "buffer", {}, {
          reuploadRequest: socket.updateMediaMessage,
          logger: socket.logger,
        })
      } catch (error) {
        console.error("[whatsapp] could not download the media", error)
        return undefined
      }
    },
    close: async () => {
      closed = true
      if (reconnectTimer) clearTimeout(reconnectTimer)
      try {
        await sock?.end(undefined)
      } catch (error) {
        console.error("[whatsapp] error closing the connection", error)
      }
      setStatus(text.statusClosed)
    },
  }
}
