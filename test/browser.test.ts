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
    expect(findSystemBrowser({ PATH: `/nonexistent:${dir}` }, "linux")).toBe(brave)
  })

  test("returns undefined when nothing is installed", () => {
    expect(findSystemBrowser({ PATH: "/nonexistent" }, "linux")).toBeUndefined()
  })

  test("uses the platform's absolute locations", () => {
    const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    const exists = (path: string) => path === chrome
    const env = { PATH: "/nonexistent" }
    expect(findSystemBrowser(env, "darwin", exists)).toBe(chrome)
    expect(findSystemBrowser(env, "linux", exists)).toBeUndefined()
  })
})
