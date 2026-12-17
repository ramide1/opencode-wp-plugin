export interface OwnIdentity {
  readonly jids: ReadonlySet<string>
  readonly numbers: ReadonlySet<string>
}

export interface MessageKeyLike {
  readonly remoteJid?: string | null
  readonly remoteJidAlt?: string | null
  readonly fromMe?: boolean | null
}

export interface SenderPolicy {
  readonly mode: "self" | "allowlist" | "public"
  readonly allowedNumbers: readonly string[]
}

/**
 * Normalizes a WhatsApp JID: strips the device suffix (`123:4@s.whatsapp.net`)
 * and keeps the server part when present.
 */
export function normalizeJid(jid: string | null | undefined): string | undefined {
  if (!jid) return undefined
  const at = jid.indexOf("@")
  const user = (at >= 0 ? jid.slice(0, at) : jid).split(":")[0]
  if (!user) return undefined
  return at >= 0 ? `${user}@${jid.slice(at + 1)}` : user
}

export function jidServer(jid: string | null | undefined): string | undefined {
  const normalized = normalizeJid(jid)
  if (!normalized) return undefined
  const at = normalized.indexOf("@")
  return at >= 0 ? normalized.slice(at + 1) : undefined
}

export function normalizePhone(input: string): string {
  return input.replace(/\D/g, "")
}

export function phoneFromJid(jid: string | null | undefined): string | undefined {
  const normalized = normalizeJid(jid)
  if (!normalized) return undefined
  const server = jidServer(normalized)
  if (server !== "s.whatsapp.net" && server !== "c.us") return undefined
  const phone = normalizePhone(normalized.slice(0, normalized.indexOf("@")))
  return phone || undefined
}

export function isGroupJid(jid: string | null | undefined): boolean {
  const server = jidServer(jid)
  return server === "g.us" || server === "broadcast" || server === "newsletter"
}

export function ownIdentity(
  user: { id?: string | null; lid?: string | null; phoneNumber?: string | null } | undefined,
): OwnIdentity {
  const jids = new Set<string>()
  const numbers = new Set<string>()

  const add = (value: string | null | undefined, fallbackServer?: string) => {
    if (!value) return
    const withServer = value.includes("@") ? value : `${value}@${fallbackServer ?? "s.whatsapp.net"}`
    const normalized = normalizeJid(withServer)
    if (!normalized) return
    jids.add(normalized)
    const phone = phoneFromJid(normalized)
    if (phone) numbers.add(phone)
  }

  add(user?.id)
  add(user?.lid, "lid")
  add(user?.phoneNumber, "s.whatsapp.net")

  return { jids, numbers }
}

/** True when the message was written by us in our own "message yourself" chat. */
export function isSelfChat(key: MessageKeyLike, own: OwnIdentity): boolean {
  if (key.fromMe !== true) return false
  for (const candidate of [key.remoteJid, key.remoteJidAlt]) {
    const normalized = normalizeJid(candidate)
    if (normalized && own.jids.has(normalized)) return true
  }
  return false
}

export function isAuthorizedSender(key: MessageKeyLike, own: OwnIdentity, policy: SenderPolicy): boolean {
  if (isGroupJid(key.remoteJid)) return false

  // Messages sent from this account are only accepted in the self chat; otherwise
  // every reply the bot sends would feed back into it.
  if (key.fromMe === true) return isSelfChat(key, own)

  switch (policy.mode) {
    case "self":
      return false
    case "allowlist": {
      const phone = phoneFromJid(key.remoteJid) ?? phoneFromJid(key.remoteJidAlt)
      if (!phone) return false
      if (own.numbers.has(phone)) return true
      return policy.allowedNumbers.some((number) => normalizePhone(number) === phone)
    }
    case "public":
      return true
  }
}
