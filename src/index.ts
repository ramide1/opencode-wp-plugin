import { join } from "node:path"
import { Plugin } from "@opencode/plugin"
import type { Bridge } from "./bridge/bridge"
import { createBridge } from "./bridge/bridge"
import { dataDir, parseConfig } from "./config"
import type { IncomingMessage } from "./util/text"
import { connectWhatsApp } from "./whatsapp/connection"
import { acquireConnection, releaseConnection } from "./whatsapp/singleton"

export default Plugin.define({
  id: "whatsapp",
  async setup(ctx) {
    const config = parseConfig(ctx.options)
    const controller = new AbortController()

    const pending: IncomingMessage[] = []
    let bridge: Bridge | undefined

    const connection = await acquireConnection(config.authDir, () =>
      connectWhatsApp({
        authDir: config.authDir,
        qrPath: join(dataDir(), "qr.png"),
        language: config.language,
        onMessage: (message) => {
          if (bridge) bridge.handleMessage(message)
          else pending.push(message)
        },
        onStatus: (status) => console.log(`[whatsapp] ${status}`),
      }),
    )

    bridge = createBridge({
      ctx,
      config,
      connection,
      signal: controller.signal,
    })
    try {
      bridge.start()
    } catch (error) {
      // Do not leak the acquired WhatsApp connection if setup fails.
      bridge = undefined
      await releaseConnection(config.authDir)
      throw error
    }

    for (const message of pending.splice(0)) bridge.handleMessage(message)

    console.log("[whatsapp] plugin loaded")

    return async () => {
      controller.abort()
      try {
        await bridge?.stop()
      } finally {
        await releaseConnection(config.authDir)
      }
    }
  },
})
