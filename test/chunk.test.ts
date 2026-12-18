import { describe, expect, test } from "bun:test"
import { chunkText } from "../src/util/chunk"

describe("chunkText", () => {
  test("returns the text as-is when it fits", () => {
    expect(chunkText("hola", 100)).toEqual(["hola"])
  })

  test("splits on line breaks when possible", () => {
    const text = `${"a".repeat(60)}\n${"b".repeat(60)}`
    const chunks = chunkText(text, 80)
    expect(chunks.length).toBe(2)
    expect(chunks[0]?.endsWith("a".repeat(60))).toBe(true)
    expect(chunks[1]).toBe("b".repeat(60))
  })

  test("keeps all the content", () => {
    const text = Array.from({ length: 50 }, (_, index) => `linea ${index} ${"x".repeat(20)}`).join("\n")
    const chunks = chunkText(text, 200)
    expect(chunks.join("\n")).toBe(text)
  })

  test("balances code fences", () => {
    const text = "```ts\n" + Array.from({ length: 40 }, (_, i) => `const x${i} = ${i}`).join("\n") + "\n```"
    const chunks = chunkText(text, 120)
    expect(chunks.length).toBeGreaterThan(1)
    for (const chunk of chunks) {
      const fences = chunk.split("\n").filter((line) => line.trimStart().startsWith("```")).length
      expect(fences % 2).toBe(0)
    }
  })

  test("rejects a non-positive limit", () => {
    expect(() => chunkText("hola", 0)).toThrow()
  })

  test("rejects non-finite limits", () => {
    expect(() => chunkText("hola", Number.NaN)).toThrow()
    expect(() => chunkText("hola", Number.POSITIVE_INFINITY)).toThrow()
  })

  test("terminates with tiny limits", () => {
    const text = "```\n" + "a\n".repeat(100) + "```"
    const chunks = chunkText(text, 4)
    expect(chunks.length).toBeGreaterThan(0)
  })

  test("never yields empty chunks with tiny limits", () => {
    const chunks = chunkText("\n\nhola", 1)
    expect(chunks.every((chunk) => chunk.length > 0)).toBe(true)
    expect(chunks.join("")).toContain("hola")
  })
})
