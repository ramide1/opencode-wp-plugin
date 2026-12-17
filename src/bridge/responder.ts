interface AssistantContentLike {
  readonly type: string
  readonly text?: string
  readonly name?: string
}

interface MessageLike {
  readonly type: string
  readonly content?: readonly AssistantContentLike[]
  readonly error?: { readonly message?: string }
}

/** Joins the assistant text produced in a turn and summarizes tools when there is no text. */
export function collectAssistantText(messages: readonly MessageLike[]): string {
  const parts: string[] = []
  const tools = new Set<string>()

  for (const message of messages) {
    if (message.error?.message) parts.push(`⚠️ Error: ${message.error.message}`)
    if (message.type !== "assistant") continue
    for (const content of message.content ?? []) {
      if (content.type === "text" && content.text?.trim()) parts.push(content.text.trim())
      if (content.type === "tool" && content.name) tools.add(content.name)
    }
  }

  if (parts.length === 0 && tools.size > 0) {
    return `(sin texto) Herramientas usadas: ${[...tools].join(", ")}`
  }

  return parts.join("\n\n").trim()
}
