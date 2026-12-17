import type { Plugin } from "@opencode/plugin"
import type { WAMessage } from "@whiskeysockets/baileys"
import type { WhatsAppConfig } from "../config"
import { messages } from "../i18n"
import { chunkText } from "../util/chunk"
import { debugLog } from "../util/debug"
import { isAuthorizedSender, type OwnIdentity } from "../util/jid"
import {
  extractMedia,
  extractText,
  hasUnsupportedContent,
  toWhatsAppMarkdown,
  type MediaInfo,
} from "../util/text"
import { handleCommand, parseCommand, resolveActiveSession, type CommandDeps } from "./commands"
import {
  MAX_ATTACHMENT_BYTES,
  attachmentName,
  defaultInstruction,
  supportsMedia,
  toDataUrl,
  unsupportedMessage,
} from "./media"
import { createPermissionRelay } from "./permissions"
import { collectAssistantText, sliceTurn } from "./responder"
import { createSessionStore } from "./session-store"

export interface ConnectionLike {
  readonly sendText: (jid: string, text: string) => Promise<string | undefined>
  readonly downloadMedia: (message: WAMessage) => Promise<Buffer | undefined>
  readonly ownIdentity: () => OwnIdentity
  readonly status: () => string
}

export interface BridgeDeps {
  readonly ctx: Plugin.Context
  readonly config: WhatsAppConfig
  readonly connection: ConnectionLike
  readonly signal: AbortSignal
}

export interface Bridge {
  readonly handleMessage: (message: WAMessage) => void
  readonly start: () => void
  readonly stop: () => Promise<void>
}

interface PromptFile {
  readonly uri: string
  readonly source?: { readonly type: "inline" } | { readonly type: "uri"; readonly uri: string }
  readonly name?: string
  readonly description?: string
}

/** How long to wait for a queued prompt to be admitted before falling back. */
const ADMISSION_TIMEOUT_MS = 10 * 60 * 1000

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export function createBridge(deps: BridgeDeps): Bridge {
  const t = messages(deps.config.language)
  const store = createSessionStore(deps.ctx.storage)
  let lastChatJid: string | undefined
  let queue: Promise<void> = Promise.resolve()

  const reply = async (text: string): Promise<unknown> => {
    if (lastChatJid) {
      const id = await deps.connection.sendText(lastChatJid, text)
      if (id) return id
    }
    for (const jid of deps.connection.ownIdentity().jids) {
      const id = await deps.connection.sendText(jid, text)
      if (id) return id
    }
    return undefined
  }

  const relay = createPermissionRelay({
    ctx: deps.ctx,
    signal: deps.signal,
    language: deps.config.language,
    send: reply,
  })

  const commandDeps: CommandDeps = {
    ctx: deps.ctx,
    store,
    config: deps.config,
    status: () => deps.connection.status(),
    reply,
  }

  const safe = async (task: () => Promise<void>): Promise<void> => {
    try {
      await task()
    } catch (error) {
      console.error("[whatsapp] error running task", error)
      await reply(`⚠️ Error: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const enqueue = (task: () => Promise<void>): void => {
    queue = queue.then(() => safe(task), () => safe(task))
  }

  /** Input capabilities of the session's model (or the default one). */
  const modelInputs = async (sessionID: string): Promise<readonly string[] | undefined> => {
    const session = await deps.ctx.session.get({ sessionID })
    const target = session.model
    const fallback = target ? undefined : (await deps.ctx.model.default()).data
    const providerID = target?.providerID ?? fallback?.providerID
    const id = target?.id ?? fallback?.id
    if (!providerID || !id) return undefined
    const models = (await deps.ctx.model.list()).data
    const model = models.find(
      (candidate) => candidate.providerID === providerID && (candidate.id === id || candidate.modelID === id),
    )
    return model?.capabilities.input
  }

  /**
   * Waits until a queued prompt message exists in the session context, so
   * `session.wait` cannot return for a different turn: it "returns at once
   * when idle".
   */
  const waitForAdmission = async (sessionID: string, messageID: string): Promise<boolean> => {
    const deadline = Date.now() + ADMISSION_TIMEOUT_MS
    let delay = 1000
    while (Date.now() < deadline && !deps.signal.aborted) {
      const context = await deps.ctx.session.context({ sessionID }).catch(() => [])
      if (context.some((message) => message.id === messageID)) return true
      await sleep(delay)
      delay = Math.min(delay + 1000, 5000)
    }
    return false
  }

  const executeTurn = async (sessionID: string, text: string, files?: readonly PromptFile[]): Promise<void> => {
    if (deps.config.ack) await reply(t.ack)
    const startedAt = Date.now()
    const inbox = await deps.ctx.session.prompt({ sessionID, text, files, delivery: "queue" })
    debugLog("turn.prompted", { sessionID, messageID: inbox.id, files: files?.length ?? 0, chars: text.length })

    const admitted = await waitForAdmission(sessionID, inbox.id)
    if (deps.signal.aborted) return
    await deps.ctx.session.wait({ sessionID })
    debugLog("turn.waited", { sessionID, elapsedMs: Date.now() - startedAt, admitted })

    const after = await deps.ctx.session.context({ sessionID })
    const turn = admitted ? sliceTurn(after, inbox.id) : undefined
    const fresh =
      turn ??
      after.filter(
        (message) => ((message as { time?: { created?: number } }).time?.created ?? 0) >= startedAt,
      )
    const output = collectAssistantText(fresh, deps.config.language)
    debugLog("turn.ready", { sessionID, admitted, fresh: fresh.length, outputChars: output.length })

    if (!output) {
      await reply(t.turnWithoutText)
      return
    }

    for (const chunk of chunkText(toWhatsAppMarkdown(output), deps.config.maxMessageLength)) {
      await reply(chunk)
    }
  }

  const runPrompt = async (text: string): Promise<void> => {
    const sessionID = await resolveActiveSession(commandDeps)
    await executeTurn(sessionID, text)
  }

  const runMedia = async (media: MediaInfo, message: WAMessage, caption: string | undefined): Promise<void> => {
    const sessionID = await resolveActiveSession(commandDeps)

    const inputs = await modelInputs(sessionID)
    if (!supportsMedia(inputs, media)) {
      await reply(unsupportedMessage(media, inputs, deps.config.language))
      return
    }

    // Reject oversized media before downloading it into memory.
    if (media.size !== undefined && media.size > MAX_ATTACHMENT_BYTES) {
      await reply(t.fileTooLarge((media.size / 1024 / 1024).toFixed(1)))
      return
    }

    const data = await deps.connection.downloadMedia(message)
    if (!data) {
      await reply(t.downloadFailed)
      return
    }
    if (data.length > MAX_ATTACHMENT_BYTES) {
      await reply(t.fileTooLarge((data.length / 1024 / 1024).toFixed(1)))
      return
    }

    const id = message.key.id ?? Date.now().toString()
    const file: PromptFile = {
      uri: toDataUrl(media.mime, data),
      source: { type: "inline" },
      name: attachmentName(media, id),
      description: t.attachmentDescription(media.kind, media.mime),
    }
    await executeTurn(sessionID, caption?.trim() || defaultInstruction(media, deps.config.language), [file])
  }

  const handleMessage = (message: WAMessage): void => {
    const key = message.key
    if (!key) return
    const authorized = isAuthorizedSender(key, deps.connection.ownIdentity(), deps.config)
    debugLog("bridge.msg", {
      chat: key.remoteJid ?? null,
      alt: key.remoteJidAlt ?? null,
      fromMe: key.fromMe ?? null,
      authorized,
    })
    if (!authorized) return

    if (key.remoteJid) lastChatJid = key.remoteJid

    const text = extractText(message)
    const media = extractMedia(message)
    if (!text && !media) {
      // Reactions, deletes, votes and other control traffic have no content to
      // process: answering them would spam the chat with "unsupported".
      if (hasUnsupportedContent(message)) void reply(t.unsupportedMessageType)
      return
    }

    const permissionChoice = text ? /^\s*([123])\s*$/.exec(text) : null
    if (relay.pending().length > 0 && permissionChoice) {
      const decision = permissionChoice[1] === "1" ? "once" : permissionChoice[1] === "2" ? "always" : "reject"
      // Not queued: the running turn is blocked waiting for this permission.
      void safe(async () => {
        await relay.reply(decision)
      })
      return
    }

    const command = text ? parseCommand(text) : undefined
    if (command) {
      if (command.name === "stop") {
        // Not queued: it must interrupt the turn that may be blocking the queue.
        void safe(async () => {
          await handleCommand(commandDeps, command)
        })
        return
      }
      enqueue(async () => {
        const handled = await handleCommand(commandDeps, command)
        if (!handled) await reply(t.unknownCommand(command.name))
      })
      return
    }

    if (media) {
      enqueue(() => runMedia(media, message, media.caption ?? text))
      return
    }

    enqueue(() => runPrompt(text ?? ""))
  }

  return {
    handleMessage,
    start: () => relay.start(),
    stop: async () => {
      // The queue is intentionally not awaited: a turn blocked on a permission
      // would hang the plugin unload.
      await relay.stop()
    },
  }
}
