import { afterAll, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { findSystemBrowser } from "../src/whatsapp/browser"

const created: string[] = []

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "opencode-whatsapp-browser-"))
  created.push(dir)
  return dir
}

afterAll(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true })
})

describe("findSystemBrowser", () => {
  test("honors the explicit override", () => {
    const dir = tempDir()
    const browser = join(dir, "custom-chrome")
    writeFileSync(browser, "")
    expect(findSystemBrowser({ OPENCODE_WHATSAPP_BROWSER: browser, PATH: "" })).toBe(browser)
  })

  test("ignores a missing override instead of guessing", () => {
    expect(findSystemBrowser({ OPENCODE_WHATSAPP_BROWSER: "/does/not/exist", PATH: "" })).toBeUndefined()
  })

  test("looks for known browsers in PATH", () => {
    const dir = tempDir()
    const brave = join(dir, "brave")
    writeFileSync(brave, "")
    expect(findSystemBrowser({ PATH: `/nonexistent:${dir}` })).toBe(brave)
  })

  test("returns undefined when nothing is installed", () => {
    expect(findSystemBrowser({ PATH: "/nonexistent" })).toBeUndefined()
  })
})
