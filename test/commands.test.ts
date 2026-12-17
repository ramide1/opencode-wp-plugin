import { describe, expect, test } from "bun:test"
import { parseCommand } from "../src/bridge/commands"
import { collectAssistantText, sliceTurn } from "../src/bridge/responder"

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

describe("sliceTurn", () => {
  const messages = [
    { id: "m1", type: "user" },
    { id: "m2", type: "assistant" },
    { id: "m3", type: "assistant" },
    { id: "m4", type: "user" },
    { id: "m5", type: "assistant" },
  ]

  test("returns only the turn started by the prompt", () => {
    expect(sliceTurn(messages, "m1")?.map((message) => message.id)).toEqual(["m2", "m3"])
    expect(sliceTurn(messages, "m4")?.map((message) => message.id)).toEqual(["m5"])
  })

  test("returns undefined when the prompt is not in the context", () => {
    expect(sliceTurn(messages, "nope")).toBeUndefined()
  })

  test("keeps everything when no later user message exists", () => {
    expect(sliceTurn(messages.slice(3), "m4")?.map((message) => message.id)).toEqual(["m5"])
  })
})

describe("collectAssistantText", () => {
  test("joins assistant text in order", () => {
    const messages = [
      { type: "user" },
      { type: "assistant", content: [{ type: "text", text: "uno" }] },
      { type: "assistant", content: [{ type: "reasoning", text: "pensando" }, { type: "text", text: "dos" }] },
    ]
    expect(collectAssistantText(messages, "es")).toBe("uno\n\ndos")
  })

  test("summarizes tools when there is no text", () => {
    const messages = [{ type: "assistant", content: [{ type: "tool", name: "bash" }, { type: "tool", name: "read" }] }]
    expect(collectAssistantText(messages, "es")).toBe("(sin texto) Herramientas usadas: bash, read")
    expect(collectAssistantText(messages, "en")).toBe("(no text) Tools used: bash, read")
  })

  test("includes errors", () => {
    const messages = [{ type: "assistant", error: { message: "boom" }, content: [] }]
    expect(collectAssistantText(messages, "en")).toBe("⚠️ Error: boom")
  })
})
