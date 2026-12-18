import { basename } from "node:path"
import type { Plugin } from "@opencode/plugin"
import type { WhatsAppConfig } from "../config"
import { messages } from "../i18n"
import { formatAge, formatModelPath, shortId } from "./format"
import type { SessionStore } from "./session-store"

export interface ParsedCommand {
  readonly name: string
  readonly args: readonly string[]
  readonly raw: string
}

export function parseCommand(text: string): ParsedCommand | undefined {
  const trimmed = text.trim()
  if (!trimmed.startsWith("/")) return undefined
  const match = /^\/([a-zA-Z0-9_-]+)(?:\s+([\s\S]*))?$/.exec(trimmed)
  if (!match) return undefined
  const name = (match[1] ?? "").toLowerCase()
  const raw = (match[2] ?? "").trim()
  return { name, args: raw ? raw.split(/\s+/) : [], raw }
}

export interface CommandDeps {
  readonly ctx: Plugin.Context
  readonly store: SessionStore
  readonly config: WhatsAppConfig
  readonly status: () => string
  readonly reply: (text: string) => Promise<unknown>
}

export async function resolveActiveSession(deps: CommandDeps): Promise<string> {
  const stored = await deps.store.getActiveSessionID()
  if (stored) {
    try {
      await deps.ctx.session.get({ sessionID: stored })
      return stored
    } catch {
      await deps.store.setActiveSessionID(undefined)
    }
  }

  const page = await deps.ctx.session.list({
    directory: deps.ctx.location.directory,
    limit: 20,
    order: "desc",
  })
  const latest = [...page.data].sort((a, b) => b.time.updated - a.time.updated)[0]
  if (latest) {
    await deps.store.setActiveSessionID(latest.id)
    return latest.id
  }

  const created = await deps.ctx.session.create({
    title: "WhatsApp",
    agent: deps.config.defaultAgent,
    model: deps.config.defaultModel,
  })
  await deps.store.setActiveSessionID(created.id)
  return created.id
}

async function requireActiveSession(deps: CommandDeps): Promise<string | undefined> {
  const stored = await deps.store.getActiveSessionID()
  if (!stored) return undefined
  try {
    await deps.ctx.session.get({ sessionID: stored })
    return stored
  } catch {
    await deps.store.setActiveSessionID(undefined)
    return undefined
  }
}

async function switchAgent(deps: CommandDeps, agentID: string): Promise<void> {
  const text = messages(deps.config.language)
  const agents = (await deps.ctx.agent.list()).data
  const agent = agents.find((candidate) => candidate.id === agentID)
  if (!agent) {
    // Resolve (and possibly create) a session only when the switch can happen.
    await deps.reply(text.agentNotFound(agentID))
    return
  }
  const sessionID = await resolveActiveSession(deps)
  await deps.ctx.session.switchAgent({ sessionID, agent: agent.id })
  await deps.store.setPreferredAgent(agent.id)
  await deps.reply(text.agentActive(agent.name, agent.id))
}

async function listSessions(deps: CommandDeps, search?: string): Promise<void> {
  const text = messages(deps.config.language)
  // No directory filter: sessions from every project are listed, since from
  // WhatsApp the user may want to continue any of them.
  const page = await deps.ctx.session.list({ limit: 15, order: "desc", search })
  const sessions = [...page.data].sort((a, b) => b.time.updated - a.time.updated)
  await deps.store.setLastSessionList(sessions.map((session) => session.id))

  if (sessions.length === 0) {
    await deps.reply(text.noSessions)
    return
  }

  const active = await deps.store.getActiveSessionID()
  const current = deps.ctx.location.directory
  const lines = sessions.map((session, index) => {
    const title = session.title ?? text.untitled
    const marker = session.id === active ? text.activeMarker : ""
    const where = session.location.directory === current ? "" : ` · ${basename(session.location.directory)}`
    return `${index + 1}. ${title} [${shortId(session.id)}] (${formatAge(session.time.updated)}${where}${marker})`
  })
  const more = page.cursor.next ? `\n${text.moreSessions}` : ""

  await deps.reply(`${text.sessionsHeader}\n${lines.join("\n")}${more}\n\n${text.sessionsHint}`)
}

async function useSession(deps: CommandDeps, argument: string): Promise<void> {
  const text = messages(deps.config.language)
  const ids = await deps.store.getLastSessionList()
  let sessionID = /^\d+$/.test(argument) ? ids[Number(argument) - 1] : undefined
  if (!sessionID) sessionID = ids.find((id) => id.startsWith(argument))

  if (!sessionID) {
    const page = await deps.ctx.session.list({ search: argument, limit: 10 })
    sessionID = page.data[0]?.id
  }

  if (!sessionID) {
    await deps.reply(text.sessionNotFound(argument))
    return
  }

  let info
  try {
    info = await deps.ctx.session.get({ sessionID })
  } catch {
    // The session may have been deleted since the list was stored.
    await deps.reply(text.sessionNotFound(argument))
    return
  }
  await deps.store.setActiveSessionID(sessionID)
  await deps.reply(text.sessionActive(info.title ?? text.untitled, shortId(sessionID)))
}

async function newSession(deps: CommandDeps, title: string): Promise<void> {
  const text = messages(deps.config.language)
  const agent = (await deps.store.getPreferredAgent()) ?? deps.config.defaultAgent
  const model = (await deps.store.getPreferredModel()) ?? deps.config.defaultModel
  const created = await deps.ctx.session.create({
    title: title || text.newSessionTitle(new Date().toLocaleString(deps.config.language)),
    agent,
    model,
  })
  await deps.store.setActiveSessionID(created.id)
  await deps.reply(text.sessionCreated(created.title ?? text.untitled, shortId(created.id)))
}

async function currentSession(deps: CommandDeps): Promise<void> {
  const text = messages(deps.config.language)
  const sessionID = await requireActiveSession(deps)
  if (!sessionID) {
    await deps.reply(text.noActiveSessionPrompt)
    return
  }
  const info = await deps.ctx.session.get({ sessionID })
  const model = info.model ? formatModelPath(info.model) : text.defaultLabel
  await deps.reply(
    text.currentSession(info.title ?? text.untitled, shortId(info.id), model, info.agent ?? text.defaultLabel),
  )
}

async function modelCommand(deps: CommandDeps, query: string): Promise<void> {
  const text = messages(deps.config.language)
  const models = (await deps.ctx.model.list()).data.filter((model) => model.enabled)

  if (!query) {
    const current = await deps.ctx.model.default().then((result) => result.data)
    const lines = models
      .slice(0, 40)
      .map((model) => `• ${formatModelPath(model)}${model.name !== model.modelID ? ` (${model.name})` : ""}`)
    const more = models.length > 40 ? `\n${text.moreModels(models.length - 40)}` : ""
    const header = current ? `${text.modelsHeader}\n${text.currentDefault(formatModelPath(current))}` : text.modelsHeader
    await deps.reply(`${header}\n${lines.join("\n")}${more}\n\n${text.modelHint}`)
    return
  }

  const needle = query.toLowerCase()
  const matches = models.filter((model) => {
    const path = formatModelPath(model).toLowerCase()
    return path === needle || path.includes(needle) || model.name.toLowerCase().includes(needle)
  })
  const exact =
    matches.find((model) => formatModelPath(model).toLowerCase() === needle) ??
    (matches.length === 1 ? matches[0] : undefined)

  if (!exact) {
    await deps.reply(
      matches.length > 0
        ? `${text.multipleMatches}\n${matches
            .slice(0, 15)
            .map((model) => `• ${formatModelPath(model)}`)
            .join("\n")}`
        : text.noModelFound(query),
    )
    return
  }

  const sessionID = await resolveActiveSession(deps)
  await deps.ctx.session.switchModel({ sessionID, model: { providerID: exact.providerID, id: exact.id } })
  await deps.store.setPreferredModel({ providerID: exact.providerID, id: exact.id })
  await deps.reply(text.modelChanged(formatModelPath(exact)))
}

async function agentCommand(deps: CommandDeps, query: string): Promise<void> {
  const text = messages(deps.config.language)
  const agents = (await deps.ctx.agent.list()).data.filter((agent) => agent.mode !== "subagent" && !agent.hidden)

  if (!query) {
    await deps.reply(
      `${text.agentsHeader}\n${agents.map((agent) => `• ${agent.id}${agent.name !== agent.id ? ` (${agent.name})` : ""}`).join("\n")}\n\n${text.agentHint}`,
    )
    return
  }

  const needle = query.toLowerCase()
  const exact =
    agents.find((agent) => agent.id.toLowerCase() === needle) ??
    agents.find((agent) => agent.name.toLowerCase() === needle) ??
    (agents.filter((agent) => agent.id.toLowerCase().includes(needle)).length === 1
      ? agents.find((agent) => agent.id.toLowerCase().includes(needle))
      : undefined)

  if (!exact) {
    await deps.reply(text.noUniqueAgent(query))
    return
  }

  await switchAgent(deps, exact.id)
}

export async function handleCommand(deps: CommandDeps, command: ParsedCommand): Promise<boolean> {
  const text = messages(deps.config.language)
  switch (command.name) {
    case "help":
      await deps.reply(text.help)
      return true
    case "status": {
      const sessionID = await requireActiveSession(deps)
      const session = sessionID
        ? await deps.ctx.session
            .get({ sessionID })
            .then((info) => `${info.title ?? text.untitled} [${shortId(info.id)}]`)
            .catch(() => text.sessionUnavailable)
        : text.none
      await deps.reply(text.statusLine(deps.status(), deps.config.mode, session))
      return true
    }
    case "sessions":
      await listSessions(deps, command.raw || undefined)
      return true
    case "use": {
      const argument = command.args[0]
      if (!argument) {
        await deps.reply(text.useUsage)
        return true
      }
      await useSession(deps, argument)
      return true
    }
    case "new":
      await newSession(deps, command.raw)
      return true
    case "current":
      await currentSession(deps)
      return true
    case "model":
      await modelCommand(deps, command.raw)
      return true
    case "agent":
      await agentCommand(deps, command.raw)
      return true
    case "plan":
      await switchAgent(deps, "plan")
      return true
    case "build":
      await switchAgent(deps, "build")
      return true
    case "stop": {
      const sessionID = await requireActiveSession(deps)
      if (!sessionID) {
        await deps.reply(text.noActiveSession)
        return true
      }
      const result = await deps.ctx.session.interrupt({ sessionID, resume: false })
      await deps.reply(result.interrupted ? text.turnInterrupted : text.nothingRunning)
      return true
    }
    case "compact": {
      const sessionID = await requireActiveSession(deps)
      if (!sessionID) {
        await deps.reply(text.noActiveSession)
        return true
      }
      await deps.ctx.session.compact({ sessionID })
      await deps.reply(text.compactionRequested)
      return true
    }
    default:
      return false
  }
}
