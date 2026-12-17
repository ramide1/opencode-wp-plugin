import type { Plugin } from "@opencode/plugin"
import { messages, type Language, type Messages } from "../i18n"
import { debugLog } from "../util/debug"

export interface PendingPermission {
  readonly sessionID: string
  readonly requestID: string
  readonly action: string
  readonly resources: readonly string[]
  readonly message?: string
  readonly askedAt: number
}

export interface PermissionRelayDeps {
  readonly ctx: Plugin.Context
  readonly signal: AbortSignal
  readonly language: Language
  readonly send: (text: string) => Promise<unknown>
}

export interface PermissionRelay {
  readonly start: () => void
  readonly stop: () => Promise<void>
  readonly pending: () => readonly PendingPermission[]
  readonly reply: (decision: "once" | "always" | "reject") => Promise<void>
}

function decisionLabel(text: Messages, decision: "once" | "always" | "reject"): string {
  return decision === "once" ? text.decisionOnce : decision === "always" ? text.decisionAlways : text.decisionReject
}

function describe(permission: PendingPermission, text: Messages): string {
  const lines = [
    text.permissionRequested,
    text.permissionAction(permission.action),
    text.permissionResource(permission.resources.join(", ") || text.noResource),
    text.permissionSession(permission.sessionID),
  ]
  if (permission.message) lines.push(text.permissionDetail(permission.message))
  lines.push(
    "",
    text.permissionRespondWith,
    `1 = ${text.decisionOnce}`,
    `2 = ${text.decisionAlways}`,
    `3 = ${text.decisionReject}`,
  )
  return lines.join("\n")
}

export function createPermissionRelay(deps: PermissionRelayDeps): PermissionRelay {
  const pending: PendingPermission[] = []
  const text = messages(deps.language)
  let loop: Promise<void> | undefined

  const remove = (requestID: string): PendingPermission | undefined => {
    const index = pending.findIndex((permission) => permission.requestID === requestID)
    if (index < 0) return undefined
    return pending.splice(index, 1)[0]
  }

  const run = async (): Promise<void> => {
    try {
      for await (const event of deps.ctx.event.subscribe({
        types: ["permission.asked", "permission.replied"],
        signal: deps.signal,
      })) {
        if (event.type === "permission.asked") {
          const data = event.data
          if (pending.some((permission) => permission.requestID === data.id)) continue
          const permission: PendingPermission = {
            sessionID: data.sessionID,
            requestID: data.id,
            action: data.action,
            resources: data.resources,
            message: data.message,
            askedAt: Date.now(),
          }
          pending.push(permission)
          debugLog("perm.ask", {
            requestID: data.id,
            sessionID: data.sessionID,
            action: data.action,
            resources: data.resources,
          })
          await deps.send(describe(permission, text))
        } else if (event.type === "permission.replied") {
          remove(event.data.requestID)
        }
      }
    } catch (error) {
      if (!deps.signal.aborted) console.error("[whatsapp] error listening for permissions", error)
    }
  }

  return {
    start: () => {
      if (!loop) loop = run()
    },
    stop: async () => {
      await loop
      loop = undefined
    },
    pending: () => pending,
    reply: async (decision) => {
      // Take the request out of the list before awaiting: two quick replies
      // must not answer the same permission twice.
      const next = pending.shift()
      if (!next) {
        await deps.send(text.noPendingPermissions)
        return
      }
      try {
        await deps.ctx.permission.reply({
          sessionID: next.sessionID,
          requestID: next.requestID,
          decision,
        })
        debugLog("perm.reply", { requestID: next.requestID, decision })
        await deps.send(text.permissionAnswered(decisionLabel(text, decision)))
      } catch (error) {
        pending.unshift(next)
        await deps.send(text.permissionReplyFailed(error instanceof Error ? error.message : String(error)))
      }
    },
  }
}
