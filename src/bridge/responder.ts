import { messages as catalog, type Language } from "../i18n"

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

interface IdMessage {
  readonly id: string
  readonly type: string
}

/**
 * Messages produced by the turn started by `promptID`: everything after that
 * user message, up to the next user/synthetic message. Returns undefined when
 * the prompt message is not in the context (yet).
 */
export function sliceTurn<T extends IdMessage>(messages: readonly T[], promptID: string): T[] | undefined {
  const index = messages.findIndex((message) => message.id === promptID)
  if (index < 0) return undefined
  const rest = messages.slice(index + 1)
  const nextUser = rest.findIndex((message) => message.type === "user" || message.type === "synthetic")
  return nextUser >= 0 ? rest.slice(0, nextUser) : rest
}

/** Joins the assistant text produced in a turn and summarizes tools when there is no text. */
export function collectAssistantText(messages: readonly MessageLike[], language: Language): string {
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
    return catalog(language).toolsSummary([...tools].join(", "))
  }

  return parts.join("\n\n").trim()
}
