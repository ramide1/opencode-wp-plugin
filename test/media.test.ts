import { describe, expect, test } from "bun:test"
import { attachmentName, mediaInputType, supportsMedia, toDataUrl } from "../src/bridge/media"

const image = { kind: "image" as const, mime: "image/jpeg" }
const audio = { kind: "audio" as const, mime: "audio/ogg" }
const pdf = { kind: "document" as const, mime: "application/pdf" }
const textDocument = { kind: "document" as const, mime: "text/plain" }

describe("mediaInputType", () => {
  test("maps media kinds to model capabilities", () => {
    expect(mediaInputType(image)).toBe("image")
    expect(mediaInputType(audio)).toBe("audio")
    expect(mediaInputType(pdf)).toBe("pdf")
    expect(mediaInputType(textDocument)).toBe("text")
  })
})

describe("supportsMedia", () => {
  test("accepts when there is no capability data", () => {
    expect(supportsMedia(undefined, image)).toBe(true)
    expect(supportsMedia([], audio)).toBe(true)
  })

  test("checks the declared capabilities", () => {
    expect(supportsMedia(["text", "image"], image)).toBe(true)
    expect(supportsMedia(["text"], image)).toBe(false)
    expect(supportsMedia(["text", "audio"], audio)).toBe(true)
    expect(supportsMedia(["text"], pdf)).toBe(false)
    expect(supportsMedia(["text", "pdf"], pdf)).toBe(true)
  })
})

describe("toDataUrl", () => {
  test("encodes the payload as base64", () => {
    expect(toDataUrl("text/plain", new TextEncoder().encode("hola"))).toBe("data:text/plain;base64,aG9sYQ==")
  })
})

describe("attachmentName", () => {
  test("keeps document names", () => {
    expect(attachmentName({ ...pdf, fileName: "cv.pdf" }, "1")).toBe("cv.pdf")
  })

  test("derives a name from kind, id and mime", () => {
    expect(attachmentName(image, "abc")).toBe("image-abc.jpg")
    expect(attachmentName(audio, "x")).toBe("audio-x.ogg")
    expect(attachmentName({ kind: "document", mime: "application/zip" }, "y")).toBe("document-y.bin")
  })
})
