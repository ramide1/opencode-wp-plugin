import { existsSync } from "node:fs"
import { delimiter, join } from "node:path"

/**
 * Chrome/Chromium-family executables that Puppeteer can drive, in order of
 * preference. A system browser avoids downloading one through Puppeteer.
 */
const BROWSER_NAMES = [
  "google-chrome-stable",
  "google-chrome",
  "chromium",
  "chromium-browser",
  "microsoft-edge",
  "brave-browser",
  "brave",
]

const ABSOLUTE_CANDIDATES = [
  // macOS
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  // Windows
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
]

/**
 * Finds an installed Chrome-compatible browser. `OPENCODE_WHATSAPP_BROWSER`
 * overrides the search with an explicit executable path. Returns undefined
 * when there is none, in which case Puppeteer falls back to its own browser.
 */
export function findSystemBrowser(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const override = env.OPENCODE_WHATSAPP_BROWSER
  if (override) return existsSync(override) ? override : undefined

  const dirs = (env.PATH ?? "").split(delimiter).filter(Boolean)
  for (const name of BROWSER_NAMES) {
    for (const dir of dirs) {
      const candidate = join(dir, name)
      if (existsSync(candidate)) return candidate
    }
  }
  return ABSOLUTE_CANDIDATES.find((candidate) => existsSync(candidate))
}
