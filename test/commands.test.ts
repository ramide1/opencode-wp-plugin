import { describe, expect, test } from "bun:test"
import { parseCommand } from "../src/bridge/commands"
import { collectAssistantText } from "../src/bridge/responder"

describe("parseCommand", () => {
  test("parses a bare command", () => {
    expect(parseCommand("/help")).toEqual({ name: "help", args: [], raw: "" })
  })

  test("parses arguments", () => {
    expect(parseCommand("/use  3")).toEqual({ name: "use", args: ["3"], raw: "3" })
    expect(parseCommand("/new mi sesión nueva")).toEqual({
      name: "new",
      args: ["mi", "sesión", "nueva"],
      raw: "mi sesión nueva",
    })
  })

  test("is case insensitive for the name", () => {
    expect(parseCommand("/MODEL gpt")?.name).toBe("model")
  })

  test("ignores plain text and malformed commands", () => {
    expect(parseCommand("hola")).toBeUndefined()
    expect(parseCommand("/")).toBeUndefined()
    expect(parseCommand(" /seco ndo")).toEqual({ name: "seco", args: ["ndo"], raw: "ndo" })
  })
})

describe("collectAssistantText", () => {
  test("joins assistant text in order", () => {
    const messages = [
      { type: "user" },
      { type: "assistant", content: [{ type: "text", text: "uno" }] },
      { type: "assistant", content: [{ type: "reasoning", text: "pensando" }, { type: "text", text: "dos" }] },
    ]
    expect(collectAssistantText(messages)).toBe("uno\n\ndos")
  })

  test("summarizes tools when there is no text", () => {
    const messages = [{ type: "assistant", content: [{ type: "tool", name: "bash" }, { type: "tool", name: "read" }] }]
    expect(collectAssistantText(messages)).toBe("(sin texto) Herramientas usadas: bash, read")
  })

  test("includes errors", () => {
    const messages = [{ type: "assistant", error: { message: "boom" }, content: [] }]
    expect(collectAssistantText(messages)).toBe("⚠️ Error: boom")
  })
})
