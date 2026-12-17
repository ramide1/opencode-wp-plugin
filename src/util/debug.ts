import { appendFileSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { dataDir } from "../config"

/**
 * Appends a JSON-lines debug entry under the plugin data directory. Disabled
 * with OPENCODE_WHATSAPP_DEBUG=0. Never throws: logging must not break the bot.
 */
export function debugLog(event: string, data?: Record<string, unknown>): void {
  if (process.env.OPENCODE_WHATSAPP_DEBUG === "0") return
  try {
    const dir = dataDir()
    mkdirSync(dir, { recursive: true })
    appendFileSync(join(dir, "debug.log"), `${new Date().toISOString()} ${event}${data ? ` ${JSON.stringify(data)}` : ""}\n`)
  } catch {
    // ignore logging failures
  }
}
