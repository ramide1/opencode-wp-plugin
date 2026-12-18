import { describe, expect, test } from "bun:test"
import { toWhatsAppMarkdown } from "../src/util/text"

describe("toWhatsAppMarkdown", () => {
  test("converts headings and bold", () => {
    expect(toWhatsAppMarkdown("# Título\n**negrita**")).toBe("*Título*\n*negrita*")
  })

  test("leaves code blocks untouched", () => {
    const text = "```md\n# no tocar\n**tampoco**\n```"
    expect(toWhatsAppMarkdown(text)).toBe(text)
  })
})
