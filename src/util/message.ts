export interface TimestampedMessage {
  readonly messageTimestamp?: unknown
}

/**
 * WhatsApp timestamps are in seconds (usually a protobuf Long). Returns
 * milliseconds, or undefined when the value is missing or invalid.
 */
export function messageTimeMs(message: TimestampedMessage): number | undefined {
  const raw = message.messageTimestamp
  if (raw === null || raw === undefined) return undefined

  let seconds: number
  if (typeof raw === "number") seconds = raw
  else if (typeof raw === "string") seconds = Number(raw)
  else if (typeof raw === "object" && typeof (raw as { toString?: unknown }).toString === "function") {
    seconds = Number(String(raw))
  } else return undefined

  return Number.isFinite(seconds) ? seconds * 1000 : undefined
}
