import { homedir } from "node:os"
import { join } from "node:path"
import type { PluginOptions } from "@opencode/plugin"
import type { Language } from "./i18n"

export type WhatsAppMode = "self" | "allowlist" | "public"

export interface ModelRefConfig {
  readonly providerID: string
  readonly id: string
}

export interface WhatsAppConfig {
  readonly mode: WhatsAppMode
  readonly language: Language
  readonly allowedNumbers: readonly string[]
  readonly authDir: string
  readonly defaultAgent?: string
  readonly defaultModel?: ModelRefConfig
  readonly ack: boolean
  readonly maxMessageLength: number
}

export function dataDir(): string {
  const fromEnv = process.env.OPENCODE_WHATSAPP_DIR?.trim()
  return fromEnv ? fromEnv : join(homedir(), ".local", "share", "opencode-whatsapp")
}

function asMode(value: unknown): WhatsAppMode {
  return value === "allowlist" || value === "public" || value === "self" ? value : "self"
}

function asLanguage(value: unknown): Language {
  return value === "es" ? "es" : "en"
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
}

function asModel(value: unknown): ModelRefConfig | undefined {
  if (!value || typeof value !== "object") return undefined
  const record = value as Record<string, unknown>
  if (typeof record.providerID !== "string" || typeof record.id !== "string") return undefined
  return { providerID: record.providerID, id: record.id }
}

export function parseConfig(options: PluginOptions): WhatsAppConfig {
  const maxMessageLength = options.maxMessageLength
  const authDir =
    typeof options.authDir === "string" && options.authDir.trim().length > 0
      ? options.authDir.trim()
      : join(dataDir(), "auth")
  return {
    mode: asMode(options.mode),
    language: asLanguage(options.language),
    allowedNumbers: asStringArray(options.allowedNumbers),
    authDir,
    defaultAgent: typeof options.defaultAgent === "string" ? options.defaultAgent : undefined,
    defaultModel: asModel(options.defaultModel),
    ack: options.ack !== false,
    maxMessageLength:
      typeof maxMessageLength === "number" && Number.isFinite(maxMessageLength) && maxMessageLength > 0
        ? Math.floor(maxMessageLength)
        : 4000,
  }
}
