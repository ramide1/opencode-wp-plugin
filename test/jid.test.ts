import { describe, expect, test } from "bun:test"
import { isAuthorizedSender, isGroupJid, isSelfChat, normalizeJid, ownIdentity, phoneFromJid } from "../src/util/jid"

const own = ownIdentity({
  id: "5491100000000@s.whatsapp.net",
  lid: "123456789@lid",
  phoneNumber: "5491100000000",
})

const selfPolicy = { mode: "self" as const, allowedNumbers: [] }

describe("normalizeJid", () => {
  test("strips the device suffix", () => {
    expect(normalizeJid("5491100000000:12@s.whatsapp.net")).toBe("5491100000000@s.whatsapp.net")
  })

  test("keeps the server", () => {
    expect(normalizeJid("123@lid")).toBe("123@lid")
  })

  test("handles empty values", () => {
    expect(normalizeJid(undefined)).toBeUndefined()
    expect(normalizeJid("")).toBeUndefined()
  })
})

describe("phoneFromJid", () => {
  test("extracts the phone from a user jid", () => {
    expect(phoneFromJid("5491100000000:3@s.whatsapp.net")).toBe("5491100000000")
  })

  test("returns undefined for lid and groups", () => {
    expect(phoneFromJid("123@lid")).toBeUndefined()
    expect(phoneFromJid("123-456@g.us")).toBeUndefined()
  })
})

describe("isSelfChat", () => {
  test("accepts own chat by phone jid", () => {
    expect(isSelfChat({ remoteJid: "5491100000000@s.whatsapp.net", fromMe: true }, own)).toBe(true)
  })

  test("accepts own chat by lid", () => {
    expect(isSelfChat({ remoteJid: "123456789@lid", fromMe: true }, own)).toBe(true)
  })

  test("accepts alternate jid", () => {
    expect(
      isSelfChat({ remoteJid: "999@lid", remoteJidAlt: "5491100000000@s.whatsapp.net", fromMe: true }, own),
    ).toBe(true)
  })

  test("rejects messages not sent by me", () => {
    expect(isSelfChat({ remoteJid: "5491100000000@s.whatsapp.net", fromMe: false }, own)).toBe(false)
  })

  test("rejects other chats", () => {
    expect(isSelfChat({ remoteJid: "5491199999999@s.whatsapp.net", fromMe: true }, own)).toBe(false)
  })
})

describe("isAuthorizedSender", () => {
  test("self mode accepts only the self chat", () => {
    expect(isAuthorizedSender({ remoteJid: "5491100000000@s.whatsapp.net", fromMe: true }, own, selfPolicy)).toBe(true)
    expect(isAuthorizedSender({ remoteJid: "5491199999999@s.whatsapp.net", fromMe: false }, own, selfPolicy)).toBe(false)
  })

  test("groups are always rejected", () => {
    expect(isGroupJid("123-456@g.us")).toBe(true)
    expect(isAuthorizedSender({ remoteJid: "123-456@g.us", fromMe: true }, own, selfPolicy)).toBe(false)
    expect(
      isAuthorizedSender({ remoteJid: "123-456@g.us", fromMe: false }, own, { mode: "public", allowedNumbers: [] }),
    ).toBe(false)
  })

  test("allowlist mode accepts listed numbers", () => {
    const policy = { mode: "allowlist" as const, allowedNumbers: ["+54 9 11 5555-5555"] }
    expect(isAuthorizedSender({ remoteJid: "5491155555555@s.whatsapp.net", fromMe: false }, own, policy)).toBe(true)
    expect(isAuthorizedSender({ remoteJid: "5491166666666@s.whatsapp.net", fromMe: false }, own, policy)).toBe(false)
  })

  test("public mode accepts other senders but still ignores my outgoing messages elsewhere", () => {
    const policy = { mode: "public" as const, allowedNumbers: [] }
    expect(isAuthorizedSender({ remoteJid: "5491166666666@s.whatsapp.net", fromMe: false }, own, policy)).toBe(true)
    expect(isAuthorizedSender({ remoteJid: "5491166666666@s.whatsapp.net", fromMe: true }, own, policy)).toBe(false)
  })
})
