import { describe, expect, test } from "bun:test"
import { extractMedia, extractText, hasUnsupportedContent, toWhatsAppMarkdown, unwrapMessage } from "../src/util/text"

describe("extractText", () => {
  test("reads extended text", () => {
    expect(extractText({ message: { extendedTextMessage: { text: " hola " } } } as never)).toBe("hola")
  })

  test("reads conversation and media captions", () => {
    expect(extractText({ message: { conversation: "hola" } } as never)).toBe("hola")
    expect(extractText({ message: { imageMessage: { caption: "foto" } } } as never)).toBe("foto")
    expect(extractText({ message: { documentMessage: { caption: "doc" } } } as never)).toBe("doc")
  })

  test("unwraps ephemeral and view-once containers", () => {
    expect(
      extractText({ message: { ephemeralMessage: { message: { conversation: "efimero" } } } } as never),
    ).toBe("efimero")
    expect(
      extractText({ message: { viewOnceMessageV2: { message: { imageMessage: { caption: "una vez" } } } } } as never),
    ).toBe("una vez")
  })

  test("ignores empty content", () => {
    expect(extractText({} as never)).toBeUndefined()
    expect(extractText({ message: { conversation: "   " } } as never)).toBeUndefined()
    expect(extractText({ message: { stickerMessage: {} } } as never)).toBeUndefined()
  })
})

describe("unwrapMessage", () => {
  test("returns the inner message", () => {
    const inner = { conversation: "x" }
    expect(unwrapMessage({ ephemeralMessage: { message: inner } } as never)).toBe(inner as never)
  })
})

describe("extractMedia", () => {
  test("detects each media kind", () => {
    const image = extractMedia({ message: { imageMessage: { mimetype: "image/png", caption: "foto" } } } as never)
    expect(image?.kind).toBe("image")
    expect(image?.mime).toBe("image/png")
    expect(image?.caption).toBe("foto")

    const audio = extractMedia({ message: { audioMessage: {} } } as never)
    expect(audio?.kind).toBe("audio")
    expect(audio?.mime).toBe("audio/ogg")

    const video = extractMedia({ message: { videoMessage: { mimetype: "video/mp4" } } } as never)
    expect(video?.kind).toBe("video")
    expect(video?.mime).toBe("video/mp4")

    const document = extractMedia({
      message: { documentMessage: { mimetype: "application/pdf", fileName: "cv.pdf" } },
    } as never)
    expect(document?.kind).toBe("document")
    expect(document?.fileName).toBe("cv.pdf")

    expect(extractMedia({ message: { stickerMessage: {} } } as never)?.kind).toBe("sticker")

    const videoNote = extractMedia({ message: { ptvMessage: { mimetype: "video/mp4" } } } as never)
    expect(videoNote?.kind).toBe("video")

    const sized = extractMedia({ message: { documentMessage: { fileLength: { toString: () => "2048" } } } } as never)
    expect(sized?.size).toBe(2048)
  })

  test("unwraps containers", () => {
    const media = extractMedia({
      message: { documentWithCaptionMessage: { message: { documentMessage: { mimetype: "text/plain" } } } },
    } as never)
    expect(media?.kind).toBe("document")
  })

  test("returns undefined for text-only messages", () => {
    expect(extractMedia({ message: { conversation: "hola" } } as never)).toBeUndefined()
    expect(extractMedia({} as never)).toBeUndefined()
  })
})

describe("hasUnsupportedContent", () => {
  test("flags real content the bridge cannot handle", () => {
    expect(hasUnsupportedContent({ message: { locationMessage: {} } } as never)).toBe(true)
    expect(hasUnsupportedContent({ message: { contactMessage: {} } } as never)).toBe(true)
    expect(hasUnsupportedContent({ message: { pollCreationMessage: {} } } as never)).toBe(true)
    expect(hasUnsupportedContent({ message: { pollCreationMessageV3: {} } } as never)).toBe(true)
  })

  test("ignores control traffic", () => {
    expect(hasUnsupportedContent({ message: { reactionMessage: {} } } as never)).toBe(false)
    expect(hasUnsupportedContent({ message: { protocolMessage: {} } } as never)).toBe(false)
    expect(hasUnsupportedContent({ message: { pollUpdateMessage: {} } } as never)).toBe(false)
    expect(hasUnsupportedContent({ message: { senderKeyDistributionMessage: {} } } as never)).toBe(false)
    expect(hasUnsupportedContent({} as never)).toBe(false)
    expect(hasUnsupportedContent({ message: { conversation: "hola" } } as never)).toBe(false)
  })

  test("unwraps containers", () => {
    expect(
      hasUnsupportedContent({ message: { ephemeralMessage: { message: { locationMessage: {} } } } } as never),
    ).toBe(true)
  })
})

describe("toWhatsAppMarkdown", () => {
  test("converts headings and bold", () => {
    expect(toWhatsAppMarkdown("# Título\n**negrita**")).toBe("*Título*\n*negrita*")
  })

  test("leaves code blocks untouched", () => {
    const text = "```md\n# no tocar\n**tampoco**\n```"
    expect(toWhatsAppMarkdown(text)).toBe(text)
  })
})
