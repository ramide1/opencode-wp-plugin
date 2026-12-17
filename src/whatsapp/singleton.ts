import type { WhatsAppConnection } from "./connection"

interface Entry {
  readonly promise: Promise<WhatsAppConnection>
  refs: number
  /** Set while the last release is closing the connection. */
  closing?: Promise<void>
}

const entries = new Map<string, Entry>()

/**
 * One WhatsApp connection per auth directory and process: the plugin can be
 * loaded once per location, and two sockets sharing credentials conflict.
 */
export function acquireConnection(key: string, factory: () => Promise<WhatsAppConnection>): Promise<WhatsAppConnection> {
  const existing = entries.get(key)
  if (existing) {
    // Wait for a closing connection so a reload never opens a second socket
    // with the same credentials.
    if (existing.closing) return existing.closing.then(() => acquireConnection(key, factory))
    existing.refs += 1
    return existing.promise
  }

  const entry: Entry = { promise: factory(), refs: 1 }
  entries.set(key, entry)
  entry.promise.catch(() => {
    if (entries.get(key) === entry) entries.delete(key)
  })
  return entry.promise
}

export async function releaseConnection(key: string): Promise<void> {
  const entry = entries.get(key)
  if (!entry || entry.closing) return
  entry.refs -= 1
  if (entry.refs > 0) return

  entry.closing = (async () => {
    try {
      const connection = await entry.promise
      await connection.close()
    } catch {
      // the connection failed to start; nothing to close
    } finally {
      if (entries.get(key) === entry) entries.delete(key)
    }
  })()
  await entry.closing
}
