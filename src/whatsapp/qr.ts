import { mkdir } from "node:fs/promises"
import { dirname } from "node:path"
import qrcode from "qrcode"
import qrcodeTerminal from "qrcode-terminal"

export interface QrRenderOptions {
  readonly pngPath: string
}

/**
 * Prints the QR in the terminal and saves it as a PNG so it can be opened from
 * another device when OpenCode runs headless.
 */
export async function renderQr(qr: string, options: QrRenderOptions): Promise<void> {
  try {
    qrcodeTerminal.generate(qr, { small: true })
  } catch (error) {
    console.error("[whatsapp] no se pudo dibujar el QR en la terminal", error)
  }
  try {
    await mkdir(dirname(options.pngPath), { recursive: true })
    await qrcode.toFile(options.pngPath, qr, { margin: 1, scale: 8 })
    console.log(`[whatsapp] QR guardado en ${options.pngPath}`)
  } catch (error) {
    console.error("[whatsapp] no se pudo guardar el QR como PNG", error)
  }
}
