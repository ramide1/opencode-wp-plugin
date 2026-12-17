import { describe, expect, test } from "bun:test"
import { messageTimeMs, toNumber } from "../src/util/message"

describe("messageTimeMs", () => {
  test("reads numeric seconds", () => {
    expect(messageTimeMs({ messageTimestamp: 1_700_000_000 })).toBe(1_700_000_000_000)
  })

  test("reads strings", () => {
    expect(messageTimeMs({ messageTimestamp: "1700000000" })).toBe(1_700_000_000_000)
  })

  test("reads Long-like objects", () => {
    expect(messageTimeMs({ messageTimestamp: { toString: () => "1700000000" } })).toBe(1_700_000_000_000)
  })

  test("ignores missing or invalid values", () => {
    expect(messageTimeMs({})).toBeUndefined()
    expect(messageTimeMs({ messageTimestamp: null })).toBeUndefined()
    expect(messageTimeMs({ messageTimestamp: {} })).toBeUndefined()
    expect(messageTimeMs({ messageTimestamp: "no-es-fecha" })).toBeUndefined()
  })
})

describe("toNumber", () => {
  test("converts numbers, strings and Long-like values", () => {
    expect(toNumber(10)).toBe(10)
    expect(toNumber("10")).toBe(10)
    expect(toNumber({ toString: () => "10" })).toBe(10)
  })

  test("returns undefined for missing or invalid values", () => {
    expect(toNumber(null)).toBeUndefined()
    expect(toNumber(undefined)).toBeUndefined()
    expect(toNumber({})).toBeUndefined()
    expect(toNumber("x")).toBeUndefined()
  })
})
