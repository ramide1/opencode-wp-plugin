const FENCE = /^\s*```/

function countFences(text: string): number {
  let count = 0
  for (const line of text.split("\n")) if (FENCE.test(line)) count += 1
  return count
}

/**
 * Splits a long message into WhatsApp-sized chunks, preferring line breaks and
 * keeping code fences balanced between chunks.
 */
export function chunkText(text: string, limit = 4000): string[] {
  if (!Number.isFinite(limit) || limit <= 0) throw new Error("limit must be a positive finite number")
  if (text.length <= limit) return [text]

  const chunks: string[] = []
  let rest = text

  while (rest.length > limit) {
    const before = rest.length
    let cut = rest.lastIndexOf("\n", limit)
    if (cut < Math.max(1, Math.floor(limit / 2))) cut = limit

    let chunk = rest.slice(0, cut)
    rest = rest.slice(cut)
    if (rest.startsWith("\n")) rest = rest.slice(1)

    if (countFences(chunk) % 2 === 1) {
      chunk += "\n```"
      // Reopen the fence only if that still makes progress; otherwise the
      // chunk boundary is left unbalanced (pathological tiny limits).
      if (rest.length + 4 < before) rest = "```\n" + rest
    }

    chunks.push(chunk)
  }

  if (rest.length > 0) chunks.push(rest)
  return chunks
}
