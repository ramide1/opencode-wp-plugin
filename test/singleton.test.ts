import { describe, expect, test } from "bun:test"
import type { WhatsAppConnection } from "../src/whatsapp/connection"
import { acquireConnection, releaseConnection } from "../src/whatsapp/singleton"

function fakeConnection(close: () => Promise<void> = async () => {}): WhatsAppConnection {
  return {
    sendText: async () => undefined,
    downloadMedia: async () => undefined,
    status: () => "fake",
    ownIdentity: () => ({ jids: new Set<string>(), numbers: new Set<string>() }),
    close,
  }
}

describe("whatsapp singleton", () => {
  test("shares one connection and closes it on the last release", async () => {
    const key = `share-${Math.random()}`
    let closed = 0
    const connection = fakeConnection(async () => {
      closed += 1
    })

    const first = await acquireConnection(key, async () => connection)
    const second = await acquireConnection(key, async () => {
      throw new Error("no debería crear otra conexión")
    })
    expect(second).toBe(first)

    await releaseConnection(key)
    expect(closed).toBe(0)
    await releaseConnection(key)
    expect(closed).toBe(1)
  })

  test("waits for a closing connection before creating a new one", async () => {
    const key = `closing-${Math.random()}`
    let finishClose!: () => void
    const closeGate = new Promise<void>((resolve) => {
      finishClose = resolve
    })

    const first = fakeConnection(() => closeGate)
    await acquireConnection(key, async () => first)

    const releasing = releaseConnection(key)
    let factoryCalls = 0
    const replacement = fakeConnection()
    const acquired = acquireConnection(key, async () => {
      factoryCalls += 1
      return replacement
    })

    finishClose()
    await releasing
    expect(await acquired).toBe(replacement)
    expect(factoryCalls).toBe(1)
    await releaseConnection(key)
  })

  test("releases are idempotent when nothing is registered", async () => {
    await releaseConnection(`missing-${Math.random()}`)
  })
})
