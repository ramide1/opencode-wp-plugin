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

const DARWIN_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
]

const WINDOWS_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
]

/**
 * Finds an installed Chrome-compatible browser. `OPENCODE_WHATSAPP_BROWSER`
 * overrides the search with an explicit executable path. Returns undefined
 * when there is none, in which case Puppeteer falls back to its own browser.
 */
export function findSystemBrowser(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  exists: (path: string) => boolean = existsSync,
): string | undefined {
  const override = env.OPENCODE_WHATSAPP_BROWSER
  if (override) return exists(override) ? override : undefined

  const extension = platform === "win32" ? ".exe" : ""
  const dirs = (env.PATH ?? "").split(delimiter).filter(Boolean)
  for (const name of BROWSER_NAMES) {
    for (const dir of dirs) {
      const candidate = join(dir, `${name}${extension}`)
      if (exists(candidate)) return candidate
    }
  }

  const absolute = platform === "darwin" ? DARWIN_CANDIDATES : platform === "win32" ? WINDOWS_CANDIDATES : []
  return absolute.find((candidate) => exists(candidate))
}
