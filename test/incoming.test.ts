import { describe, expect, test } from "bun:test"
import { toIncomingMessage, type WWebMessageLike } from "../src/whatsapp/message"

function message(overrides: WWebMessageLike = {}): WWebMessageLike {
  return {
    id: { id: "ABC", _serialized: "false_123@c.us_ABC", remote: "123@c.us", fromMe: false },
    from: "123@c.us",
    fromMe: false,
    timestamp: 1_700_000_000,
    body: "hola",
    type: "chat",
    hasMedia: false,
    ...overrides,
  }
}

describe("toIncomingMessage", () => {
  test("maps ids, chat and timestamp", () => {
    const incoming = toIncomingMessage(message({ body: " hola " }))
    expect(incoming.id).toBe("false_123@c.us_ABC")
    expect(incoming.key).toEqual({ remoteJid: "123@c.us", remoteJidAlt: undefined, fromMe: false })
    expect(incoming.text).toBe("hola")
    expect(incoming.timestampMs).toBe(1_700_000_000_000)
    expect(incoming.unsupported).toBe(false)
  })

  test("falls back to the from field and the id fromMe flag", () => {
    const incoming = toIncomingMessage({
      id: { id: "XYZ", fromMe: true },
      from: "5491100000000@c.us",
      body: "eco",
      type: "chat",
    })
    expect(incoming.id).toBe("XYZ")
    expect(incoming.key.remoteJid).toBe("5491100000000@c.us")
    expect(incoming.key.fromMe).toBe(true)
  })

  test("detects media with metadata and caption", () => {
    const image = toIncomingMessage(
      message({
        type: "image",
        hasMedia: true,
        body: "foto",
        rawData: { mimetype: "image/png", size: "2048" },
      }),
    )
    expect(image.media).toEqual({ kind: "image", mime: "image/png", caption: "foto", size: 2048, fileName: undefined })
    expect(image.text).toBe("foto")

    const document = toIncomingMessage(
      message({
        type: "document",
        hasMedia: true,
        body: "",
        rawData: { mimetype: "application/pdf", filename: "cv.pdf" },
      }),
    )
    expect(document.media?.kind).toBe("document")
    expect(document.media?.fileName).toBe("cv.pdf")
    expect(document.text).toBeUndefined()

    expect(toIncomingMessage(message({ type: "ptt", hasMedia: true })).media?.kind).toBe("audio")
    expect(toIncomingMessage(message({ type: "sticker", hasMedia: true })).media?.mime).toBe("image/webp")
    expect(toIncomingMessage(message({ type: "video", hasMedia: true })).media?.kind).toBe("video")
  })

  test("ignores control traffic silently", () => {
    for (const type of ["reaction", "protocol", "revoked", "ciphertext", "e2e_notification"]) {
      const incoming = toIncomingMessage(message({ type, body: "" }))
      expect(incoming.unsupported).toBe(false)
      expect(incoming.text).toBeUndefined()
      expect(incoming.media).toBeUndefined()
    }
  })

  test("flags real content the bridge cannot handle", () => {
    for (const type of ["location", "vcard", "poll_creation", "product", "groups_v4_invite"]) {
      expect(toIncomingMessage(message({ type, body: "" })).unsupported).toBe(true)
    }
    expect(toIncomingMessage(message({ type: "chat", body: "" })).unsupported).toBe(false)
  })

  test("flags media it cannot classify instead of ignoring it", () => {
    const album = toIncomingMessage(message({ type: "album", hasMedia: true, body: "" }))
    expect(album.media).toBeUndefined()
    expect(album.unsupported).toBe(true)
  })

  test("passes the alt JID and the media downloader through", async () => {
    const data = { data: new Uint8Array([1, 2, 3]), mime: "image/jpeg" }
    const incoming = toIncomingMessage(message({ type: "image", hasMedia: true }), {
      altJid: "123@s.whatsapp.net",
      downloadMedia: async () => data,
    })
    expect(incoming.key.remoteJidAlt).toBe("123@s.whatsapp.net")
    expect(await incoming.downloadMedia?.()).toBe(data)
  })
})
