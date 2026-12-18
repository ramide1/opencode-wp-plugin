import { describe, expect, test } from "bun:test"
import { parseConfig } from "../src/config"

describe("parseConfig", () => {
  test("defaults to self mode and sane values", () => {
    const config = parseConfig({})
    expect(config.mode).toBe("self")
    expect(config.ack).toBe(true)
    expect(config.maxMessageLength).toBe(4000)
    expect(config.allowedNumbers).toEqual([])
    expect(config.authDir.endsWith("/auth")).toBe(true)
    expect(config.language).toBe("en")
  })

  test("validates the language", () => {
    expect(parseConfig({ language: "es" }).language).toBe("es")
    expect(parseConfig({ language: "en" }).language).toBe("en")
    expect(parseConfig({ language: "fr" }).language).toBe("en")
  })

  test("validates the mode", () => {
    expect(parseConfig({ mode: "public" }).mode).toBe("public")
    expect(parseConfig({ mode: "allowlist" }).mode).toBe("allowlist")
    expect(parseConfig({ mode: "otro" }).mode).toBe("self")
  })

  test("ignores an empty authDir", () => {
    expect(parseConfig({ authDir: "   " }).authDir.endsWith("/auth")).toBe(true)
    expect(parseConfig({ authDir: "/tmp/x" }).authDir).toBe("/tmp/x")
  })

  test("validates maxMessageLength", () => {
    expect(parseConfig({ maxMessageLength: Number.NaN }).maxMessageLength).toBe(4000)
    expect(parseConfig({ maxMessageLength: -5 }).maxMessageLength).toBe(4000)
    expect(parseConfig({ maxMessageLength: 1000 }).maxMessageLength).toBe(1000)
    // A fraction below 1 must not become 0 (chunking would fail).
    expect(parseConfig({ maxMessageLength: 0.5 }).maxMessageLength).toBe(1)
    // WhatsApp rejects very long messages.
    expect(parseConfig({ maxMessageLength: 1_000_000 }).maxMessageLength).toBe(65_536)
  })

  test("parses model and allowed numbers", () => {
    const config = parseConfig({
      allowedNumbers: ["+54 9 11 5555-5555", 42],
      defaultModel: { providerID: "anthropic", id: "claude" },
    })
    expect(config.allowedNumbers).toEqual(["+54 9 11 5555-5555"])
    expect(config.defaultModel).toEqual({ providerID: "anthropic", id: "claude" })
  })

  test("rejects an incomplete model or agent", () => {
    // An empty provider/model would make session creation fail later.
    expect(parseConfig({ defaultModel: { providerID: "", id: "claude" } }).defaultModel).toBeUndefined()
    expect(parseConfig({ defaultModel: { providerID: "anthropic", id: "  " } }).defaultModel).toBeUndefined()
    expect(parseConfig({ defaultModel: "anthropic/claude" }).defaultModel).toBeUndefined()
    expect(parseConfig({ defaultAgent: "   " }).defaultAgent).toBeUndefined()
    expect(parseConfig({ defaultAgent: " build " }).defaultAgent).toBe("build")
  })
})
