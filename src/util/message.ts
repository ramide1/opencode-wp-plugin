/**
 * Converts a protobuf Long / number / numeric string to a JS number.
 * Returns undefined for missing or non-numeric values.
 */
export function toNumber(value: unknown): number | undefined {
  if (value === null || value === undefined) return undefined

  let parsed: number
  if (typeof value === "number") parsed = value
  else if (typeof value === "string") parsed = Number(value)
  else if (typeof value === "object" && typeof (value as { toString?: unknown }).toString === "function") {
    parsed = Number(String(value))
  } else return undefined

  return Number.isFinite(parsed) ? parsed : undefined
}

export interface TimestampedMessage {
  readonly messageTimestamp?: unknown
}

/**
 * WhatsApp timestamps are in seconds (usually a protobuf Long). Returns
 * milliseconds, or undefined when the value is missing or invalid.
 */
export function messageTimeMs(message: TimestampedMessage): number | undefined {
  const seconds = toNumber(message.messageTimestamp)
  return seconds === undefined ? undefined : seconds * 1000
}
