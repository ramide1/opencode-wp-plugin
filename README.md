# opencode-whatsapp

An [OpenCode](https://opencode.ai) plugin that lets you control OpenCode from WhatsApp, powered by
[whatsapp-web.js](https://wwebjs.dev).

By default the bot only answers in your own WhatsApp "message yourself" chat: it ignores groups and
messages from other people. It talks to the existing OpenCode sessions on the machine where the
OpenCode server runs, so you can prompt, list and manage sessions, switch models or agents, and
answer permission requests from your phone.

## Requirements

- OpenCode V2 with plugin support (server part).
- Node.js 20+ or Bun to install dependencies.
- A Chrome/Chromium-compatible browser. An installed Chrome, Chromium, Edge or Brave is used
  automatically; if none is found, Puppeteer's own browser is downloaded on install.
- A dedicated WhatsApp number. whatsapp-web.js is an unofficial WhatsApp client: using it may
  violate WhatsApp's Terms of Service and carries a ban risk.

## Install

```sh
npm install
```

Add the plugin to your `opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "/absolute/path/to/opencode-wp-plugin",
      "options": {
        "mode": "self"
      }
    }
  ]
}
```

On load, a QR code is printed to the OpenCode server log and saved as a PNG at
`~/.local/share/opencode-whatsapp/qr.png` (or `$OPENCODE_WHATSAPP_DIR/qr.png`). Scan it from
WhatsApp → Linked devices → Link a device. The QR rotates every ~20 seconds, so open the PNG right
before scanning (the file is rewritten with each new code).

The WhatsApp session is persisted in `~/.local/share/opencode-whatsapp/auth` (configurable), as a
browser profile under `auth/session`. That folder is equivalent to your WhatsApp account session:
never share it or commit it. After upgrading from an older Baileys-based version you have to scan
the QR code once, since the stored credentials are not compatible.

## Options

| Option | Default | Description |
|---|---|---|
| `mode` | `"self"` | `"self"` (only your own chat), `"allowlist"` (listed numbers) or `"public"` (anyone). Groups are always ignored in V1. |
| `language` | `"en"` | Language of the bot's own replies and command output: `"en"` or `"es"`. The assistant's answers follow the model and the user's prompt. |
| `allowedNumbers` | `[]` | Numbers allowed in `allowlist` mode, with or without `+` and spaces. |
| `authDir` | `~/.local/share/opencode-whatsapp/auth` | whatsapp-web.js browser profile directory. |
| `defaultAgent` | host agent | Initial agent for sessions created from WhatsApp. |
| `defaultModel` | host model | `{ "providerID": "...", "id": "..." }` for sessions created from WhatsApp. |
| `ack` | `true` | Send a short acknowledgment before each turn. |
| `maxMessageLength` | `4000` | Maximum size of each outgoing message. |

## Commands

Send any of these in the chat:

- `/sessions [search]` — list sessions
- `/use <n|id>` — select a session
- `/new [title]` — create a session
- `/current` — show the active session
- `/model [provider/model]` — list or switch models
- `/agent [name]` — list or switch agents
- `/plan`, `/build` — switch to plan/build mode
- `/stop` — interrupt the current turn
- `/compact` — compact the context
- `/status` — WhatsApp and session status
- `/help` — command help

Any other text is sent as a prompt to the active session.

## Media

You can send images, stickers, videos, audio and documents. The plugin downloads the media with
whatsapp-web.js and attaches it to the prompt (OpenCode accepts `file:`, `data:` and `media:` URIs, up to
20 MB). The caption becomes the prompt text; without a caption a per-type default instruction is
used.

Attachments are only forwarded when the selected model declares support for that input type
(`model.capabilities.input`). Otherwise the bot replies with the supported types and you can switch
models with `/model`. Audio support depends entirely on the model: the plugin does not transcribe
voice notes itself.

## Permissions

When the agent asks for permission, the bot forwards the request to WhatsApp. Reply:

- `1` — allow once
- `2` — always allow
- `3` — reject

## How it works

The plugin runs inside the OpenCode server and keeps a single whatsapp-web.js connection (a headless
browser) per auth directory and process. Incoming WhatsApp messages are filtered (self chat by
default), mapped to an OpenCode session pointer stored in plugin storage, and sent through the
session API. When a turn finishes, the assistant text is chunked and sent back to WhatsApp.

## Development

```sh
npm run typecheck   # tsc --noEmit
npm test            # bun test
bun test test/jid.test.ts
bun test -t "test name"
```

Project layout:

```
src/
  index.ts              # Plugin.define + setup/cleanup
  config.ts             # plugin options and defaults
  whatsapp/             # whatsapp-web.js connection, message adapter, QR, singleton
  bridge/               # commands, sessions, media, permissions, responses
  util/                 # JID, text, chunking, debug log
test/                   # unit tests with bun:test
```

## Troubleshooting

The plugin appends metadata-only diagnostics (JIDs, message ids, send results) to
`~/.local/share/opencode-whatsapp/debug.log`. Set `OPENCODE_WHATSAPP_DEBUG=0` to disable it.

If you were logged out from your phone, delete the auth directory and scan a new QR code.

Set `OPENCODE_WHATSAPP_BROWSER` to force a specific Chrome-compatible executable path.

## V1 limitations

- Media is only attached when the model declares support for that input type; there is no built-in
  audio transcription.
- Session forms (`ctx.session.form`) are not forwarded, only permission requests.
- No streaming: the reply arrives once the turn finishes.
- Groups are ignored, even in `public` mode.

## Security

- The bot exposes an agent that can run tools on your machine: keep `mode` at `self` or use a strict
  allowlist.
- Use a secondary number; whatsapp-web.js is not an official WhatsApp API.
- Never commit the credentials directory or the generated QR code.
