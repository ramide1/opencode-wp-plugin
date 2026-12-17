import type { Plugin } from "@opencode/plugin"
import type { ModelRefConfig } from "../config"

type Storage = Plugin.Context["storage"]
type Json = Parameters<Storage["set"]>[1]

const ACTIVE_SESSION = "whatsapp/active-session"
const LAST_SESSION_LIST = "whatsapp/last-session-list"
const PREFERRED_MODEL = "whatsapp/preferred-model"
const PREFERRED_AGENT = "whatsapp/preferred-agent"

export interface SessionStore {
  readonly getActiveSessionID: () => Promise<string | undefined>
  readonly setActiveSessionID: (id: string | undefined) => Promise<void>
  readonly getLastSessionList: () => Promise<string[]>
  readonly setLastSessionList: (ids: readonly string[]) => Promise<void>
  readonly getPreferredModel: () => Promise<ModelRefConfig | undefined>
  readonly setPreferredModel: (model: ModelRefConfig | undefined) => Promise<void>
  readonly getPreferredAgent: () => Promise<string | undefined>
  readonly setPreferredAgent: (agent: string | undefined) => Promise<void>
}

export function createSessionStore(storage: Storage): SessionStore {
  const read = async <T>(key: string): Promise<T | undefined> => {
    const value = await storage.get(key)
    return value as T | undefined
  }

  const write = async (key: string, value: unknown): Promise<void> => {
    if (value === undefined) {
      await storage.remove(key)
      return
    }
    await storage.set(key, value as Json)
  }

  return {
    getActiveSessionID: () => read<string>(ACTIVE_SESSION),
    setActiveSessionID: (id) => write(ACTIVE_SESSION, id),
    getLastSessionList: async () => (await read<string[]>(LAST_SESSION_LIST)) ?? [],
    setLastSessionList: (ids) => write(LAST_SESSION_LIST, [...ids]),
    getPreferredModel: () => read<ModelRefConfig>(PREFERRED_MODEL),
    setPreferredModel: (model) => write(PREFERRED_MODEL, model),
    getPreferredAgent: () => read<string>(PREFERRED_AGENT),
    setPreferredAgent: (agent) => write(PREFERRED_AGENT, agent),
  }
}
