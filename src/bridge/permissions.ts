import type { Plugin } from "@opencode/plugin"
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
  readonly send: (text: string) => Promise<unknown>
}

export interface PermissionRelay {
  readonly start: () => void
  readonly stop: () => Promise<void>
  readonly pending: () => readonly PendingPermission[]
  readonly reply: (decision: "once" | "always" | "reject") => Promise<void>
}

const DECISION_LABEL = {
  once: "permitir una vez",
  always: "permitir siempre",
  reject: "rechazar",
} as const

function describe(permission: PendingPermission): string {
  const lines = [
    "🔐 *Permiso solicitado*",
    `Acción: ${permission.action}`,
    `Recurso: ${permission.resources.join(", ") || "(sin recurso)"}`,
    `Sesión: ${permission.sessionID}`,
  ]
  if (permission.message) lines.push(`Detalle: ${permission.message}`)
  lines.push("", "Respondé con:", "1 = permitir una vez", "2 = permitir siempre", "3 = rechazar")
  return lines.join("\n")
}

export function createPermissionRelay(deps: PermissionRelayDeps): PermissionRelay {
  const pending: PendingPermission[] = []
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
          await deps.send(describe(permission))
        } else if (event.type === "permission.replied") {
          remove(event.data.requestID)
        }
      }
    } catch (error) {
      if (!deps.signal.aborted) console.error("[whatsapp] error escuchando permisos", error)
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
        await deps.send("No hay permisos pendientes.")
        return
      }
      try {
        await deps.ctx.permission.reply({
          sessionID: next.sessionID,
          requestID: next.requestID,
          decision,
        })
        debugLog("perm.reply", { requestID: next.requestID, decision })
        await deps.send(`✅ Permiso respondido: ${DECISION_LABEL[decision]}.`)
      } catch (error) {
        pending.unshift(next)
        await deps.send(`⚠️ No se pudo responder el permiso: ${error instanceof Error ? error.message : String(error)}`)
      }
    },
  }
}
