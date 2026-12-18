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
  const providerID = typeof record.providerID === "string" ? record.providerID.trim() : ""
  const id = typeof record.id === "string" ? record.id.trim() : ""
  if (!providerID || !id) return undefined
  return { providerID, id }
}

export function parseConfig(options: PluginOptions): WhatsAppConfig {
  const rawLength = options.maxMessageLength
  // WhatsApp rejects very long texts, and a length below 1 would make every
  // chunking call fail.
  const maxMessageLength =
    typeof rawLength === "number" && Number.isFinite(rawLength) && rawLength > 0
      ? Math.min(65_536, Math.max(1, Math.floor(rawLength)))
      : 4000
  const authDir =
    typeof options.authDir === "string" && options.authDir.trim().length > 0
      ? options.authDir.trim()
      : join(dataDir(), "auth")
  return {
    mode: asMode(options.mode),
    language: asLanguage(options.language),
    allowedNumbers: asStringArray(options.allowedNumbers),
    authDir,
    defaultAgent:
      typeof options.defaultAgent === "string" && options.defaultAgent.trim()
        ? options.defaultAgent.trim()
        : undefined,
    defaultModel: asModel(options.defaultModel),
    ack: options.ack !== false,
    maxMessageLength,
  }
}
