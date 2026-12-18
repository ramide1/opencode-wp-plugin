import type { MediaKind } from "./util/text"

export type Language = "en" | "es"

/** Every string the plugin sends to a WhatsApp user, in one catalog per language. */
export interface Messages {
  // bridge
  readonly ack: string
  readonly turnWithoutText: string
  readonly fileTooLarge: (sizeMb: string) => string
  readonly downloadFailed: string
  readonly unsupportedMessageType: string
  readonly unknownCommand: (name: string) => string
  readonly attachmentDescription: (kind: MediaKind, mime: string) => string

  // responder
  readonly toolsSummary: (tools: string) => string

  // media
  readonly mediaInstruction: (kind: MediaKind) => string
  readonly unsupportedMedia: (inputType: string, supported: string) => string
  readonly unknownInputs: string

  // permissions
  readonly permissionRequested: string
  readonly permissionAction: (action: string) => string
  readonly permissionResource: (resources: string) => string
  readonly noResource: string
  readonly permissionSession: (id: string) => string
  readonly permissionDetail: (message: string) => string
  readonly permissionRespondWith: string
  readonly decisionOnce: string
  readonly decisionAlways: string
  readonly decisionReject: string
  readonly noPendingPermissions: string
  readonly permissionAnswered: (label: string) => string
  readonly permissionReplyFailed: (error: string) => string

  // commands
  readonly help: string
  readonly untitled: string
  readonly defaultLabel: string
  readonly activeMarker: string
  readonly agentNotFound: (id: string) => string
  readonly agentActive: (name: string, id: string) => string
  readonly noSessions: string
  readonly sessionsHeader: string
  readonly sessionsHint: string
  readonly moreSessions: string
  readonly sessionNotFound: (argument: string) => string
  readonly sessionActive: (title: string, id: string) => string
  readonly sessionCreated: (title: string, id: string) => string
  readonly newSessionTitle: (date: string) => string
  readonly noActiveSessionPrompt: string
  readonly noActiveSession: string
  readonly currentSession: (title: string, id: string, model: string, agent: string) => string
  readonly modelsHeader: string
  readonly currentDefault: (path: string) => string
  readonly moreModels: (count: number) => string
  readonly modelHint: string
  readonly multipleMatches: string
  readonly noModelFound: (query: string) => string
  readonly modelChanged: (path: string) => string
  readonly agentsHeader: string
  readonly agentHint: string
  readonly noUniqueAgent: (query: string) => string
  readonly useUsage: string
  readonly sessionUnavailable: string
  readonly none: string
  readonly statusLine: (status: string, mode: string, session: string) => string
  readonly turnInterrupted: string
  readonly nothingRunning: string
  readonly compactionRequested: string

  // connection status
  readonly statusStarting: string
  readonly statusConnecting: string
  readonly statusWaitingForQr: string
  readonly statusWaitingForProfile: string
  readonly statusConnected: string
  readonly statusReconnecting: (seconds: number) => string
  readonly statusLoggedOut: string
  readonly statusReplaced: string
  readonly statusClosed: string
}

const en: Messages = {
  ack: "⏳ Working…",
  turnWithoutText: "(the turn finished without a text reply)",
  fileTooLarge: (sizeMb) => `⚠️ The file is ${sizeMb} MB and the limit is 20 MB.`,
  downloadFailed: "⚠️ I couldn't download the file from WhatsApp. Try forwarding it again.",
  unsupportedMessageType: "For now I only handle text, images, stickers, videos, audio and documents.",
  unknownCommand: (name) => `Unknown command: /${name}. Use /help.`,
  attachmentDescription: (kind, mime) => `File received via WhatsApp (${kind}, ${mime})`,

  toolsSummary: (tools) => `(no text) Tools used: ${tools}`,

  mediaInstruction: (kind) => {
    switch (kind) {
      case "image":
        return "Describe the attached image."
      case "sticker":
        return "Describe the attached sticker."
      case "audio":
        return "This is a WhatsApp voice note. Transcribe or describe its content if you can."
      case "video":
        return "Describe the attached video."
      case "document":
        return "Analyze the attached document."
    }
  },
  unsupportedMedia: (inputType, supported) =>
    [
      `The current model does not accept ${inputType} as input.`,
      `Supported types: ${supported}.`,
      "You can switch models with /model.",
    ].join("\n"),
  unknownInputs: "unknown",

  permissionRequested: "🔐 *Permission requested*",
  permissionAction: (action) => `Action: ${action}`,
  permissionResource: (resources) => `Resource: ${resources}`,
  noResource: "(no resource)",
  permissionSession: (id) => `Session: ${id}`,
  permissionDetail: (message) => `Detail: ${message}`,
  permissionRespondWith: "Reply with:",
  decisionOnce: "allow once",
  decisionAlways: "always allow",
  decisionReject: "reject",
  noPendingPermissions: "There are no pending permissions.",
  permissionAnswered: (label) => `✅ Permission answered: ${label}.`,
  permissionReplyFailed: (error) => `⚠️ Could not answer the permission: ${error}`,

  help: [
    "*Available commands*",
    "/sessions [search] — list sessions",
    "/use <n|id> — select a session",
    "/new [title] — create a session",
    "/current — active session",
    "/model [provider/model] — show or change model",
    "/agent [name] — show or change agent",
    "/plan, /build — switch to plan/build mode",
    "/stop — interrupt the current turn",
    "/compact — compact the context",
    "/status — WhatsApp and session status",
    "/help — this help",
    "",
    "Any other text is sent as a prompt to the active session.",
  ].join("\n"),
  untitled: "(untitled)",
  defaultLabel: "default",
  activeMarker: " ← active",
  agentNotFound: (id) => `Agent "${id}" does not exist. Use /agent to see the available ones.`,
  agentActive: (name, id) => `🤖 Active agent: ${name} (${id})`,
  noSessions: "There are no sessions. Use /new to create one.",
  sessionsHeader: "*Sessions*",
  sessionsHint: "Use /use <n> to pick one.",
  moreSessions: "… and more: narrow the list with /sessions <search>.",
  sessionNotFound: (argument) => `I couldn't find session "${argument}". Use /sessions to list them.`,
  sessionActive: (title, id) => `✅ Active session: ${title} [${id}]`,
  sessionCreated: (title, id) => `🆕 Session created: ${title} [${id}]`,
  newSessionTitle: (date) => `WhatsApp ${date}`,
  noActiveSessionPrompt: "There is no active session. Send a message or use /new.",
  noActiveSession: "There is no active session.",
  currentSession: (title, id, model, agent) =>
    `📌 *${title}*\nID: ${id}\nModel: ${model}\nAgent: ${agent}`,
  modelsHeader: "*Available models*",
  currentDefault: (path) => `Current default: ${path}`,
  moreModels: (count) => `… and ${count} more`,
  modelHint: "Use /model <provider/model or name>.",
  multipleMatches: "Several matches:",
  noModelFound: (query) => `I couldn't find any model for "${query}".`,
  modelChanged: (path) => `🧠 Model changed to ${path}`,
  agentsHeader: "*Available agents*",
  agentHint: "Use /agent <id>.",
  noUniqueAgent: (query) => `I couldn't find a single agent for "${query}". Use /agent to see the list.`,
  useUsage: "Usage: /use <number or id>. First /sessions.",
  sessionUnavailable: "unavailable",
  none: "none",
  statusLine: (status, mode, session) => `📡 WhatsApp: ${status}\nMode: ${mode}\nSession: ${session}`,
  turnInterrupted: "⏹️ Turn interrupted.",
  nothingRunning: "Nothing was running.",
  compactionRequested: "🗜️ Compaction requested.",

  statusStarting: "starting",
  statusConnecting: "connecting",
  statusWaitingForQr: "waiting for QR scan",
  statusWaitingForProfile: "waiting for the WhatsApp session to be free",
  statusConnected: "connected",
  statusReconnecting: (seconds) => `reconnecting in ${seconds}s`,
  statusLoggedOut: "session closed (logout)",
  statusReplaced: "replaced by another client",
  statusClosed: "closed",
}

const es: Messages = {
  ack: "⏳ Trabajando…",
  turnWithoutText: "(el turno terminó sin respuesta de texto)",
  fileTooLarge: (sizeMb) => `⚠️ El archivo pesa ${sizeMb} MB y el límite es 20 MB.`,
  downloadFailed: "⚠️ No pude descargar el archivo desde WhatsApp. Probá reenviarlo.",
  unsupportedMessageType: "Por ahora solo proceso texto, imágenes, stickers, videos, audios y documentos.",
  unknownCommand: (name) => `Comando desconocido: /${name}. Usá /help.`,
  attachmentDescription: (kind, mime) => `Archivo recibido por WhatsApp (${kind}, ${mime})`,

  toolsSummary: (tools) => `(sin texto) Herramientas usadas: ${tools}`,

  mediaInstruction: (kind) => {
    switch (kind) {
      case "image":
        return "Describí la imagen adjunta."
      case "sticker":
        return "Describí el sticker adjunto."
      case "audio":
        return "Es un audio de WhatsApp. Transcribí o describí su contenido si podés."
      case "video":
        return "Describí el video adjunto."
      case "document":
        return "Analizá el documento adjunto."
    }
  },
  unsupportedMedia: (inputType, supported) =>
    [
      `El modelo actual no acepta ${inputType} como entrada.`,
      `Tipos soportados: ${supported}.`,
      "Podés cambiar de modelo con /model.",
    ].join("\n"),
  unknownInputs: "desconocidos",

  permissionRequested: "🔐 *Permiso solicitado*",
  permissionAction: (action) => `Acción: ${action}`,
  permissionResource: (resources) => `Recurso: ${resources}`,
  noResource: "(sin recurso)",
  permissionSession: (id) => `Sesión: ${id}`,
  permissionDetail: (message) => `Detalle: ${message}`,
  permissionRespondWith: "Respondé con:",
  decisionOnce: "permitir una vez",
  decisionAlways: "permitir siempre",
  decisionReject: "rechazar",
  noPendingPermissions: "No hay permisos pendientes.",
  permissionAnswered: (label) => `✅ Permiso respondido: ${label}.`,
  permissionReplyFailed: (error) => `⚠️ No se pudo responder el permiso: ${error}`,

  help: [
    "*Comandos disponibles*",
    "/sessions [búsqueda] — listar sesiones",
    "/use <n|id> — seleccionar sesión",
    "/new [título] — crear sesión",
    "/current — sesión activa",
    "/model [provider/model] — ver o cambiar modelo",
    "/agent [nombre] — ver o cambiar agente",
    "/plan, /build — cambiar a modo plan/build",
    "/stop — interrumpir el turno en curso",
    "/compact — compactar el contexto",
    "/status — estado de WhatsApp y de la sesión",
    "/help — esta ayuda",
    "",
    "Cualquier otro texto se envía como prompt a la sesión activa.",
  ].join("\n"),
  untitled: "(sin título)",
  defaultLabel: "por defecto",
  activeMarker: " ← activa",
  agentNotFound: (id) => `No existe el agente "${id}". Usá /agent para ver los disponibles.`,
  agentActive: (name, id) => `🤖 Agente activo: ${name} (${id})`,
  noSessions: "No hay sesiones. Usá /new para crear una.",
  sessionsHeader: "*Sesiones*",
  sessionsHint: "Usá /use <n> para elegir.",
  moreSessions: "… y más: acotá la lista con /sessions <búsqueda>.",
  sessionNotFound: (argument) => `No encontré la sesión "${argument}". Usá /sessions para listarlas.`,
  sessionActive: (title, id) => `✅ Sesión activa: ${title} [${id}]`,
  sessionCreated: (title, id) => `🆕 Sesión creada: ${title} [${id}]`,
  newSessionTitle: (date) => `WhatsApp ${date}`,
  noActiveSessionPrompt: "No hay sesión activa. Enviá un mensaje o usá /new.",
  noActiveSession: "No hay sesión activa.",
  currentSession: (title, id, model, agent) =>
    `📌 *${title}*\nID: ${id}\nModelo: ${model}\nAgente: ${agent}`,
  modelsHeader: "*Modelos disponibles*",
  currentDefault: (path) => `Actual por defecto: ${path}`,
  moreModels: (count) => `… y ${count} más`,
  modelHint: "Usá /model <provider/model o nombre>.",
  multipleMatches: "Hay varias coincidencias:",
  noModelFound: (query) => `No encontré ningún modelo para "${query}".`,
  modelChanged: (path) => `🧠 Modelo cambiado a ${path}`,
  agentsHeader: "*Agentes disponibles*",
  agentHint: "Usá /agent <id>.",
  noUniqueAgent: (query) => `No encontré un agente único para "${query}". Usá /agent para ver la lista.`,
  useUsage: "Uso: /use <número o id>. Primero /sessions.",
  sessionUnavailable: "no disponible",
  none: "ninguna",
  statusLine: (status, mode, session) => `📡 WhatsApp: ${status}\nModo: ${mode}\nSesión: ${session}`,
  turnInterrupted: "⏹️ Turno interrumpido.",
  nothingRunning: "No había nada ejecutándose.",
  compactionRequested: "🗜️ Compactación solicitada.",

  statusStarting: "iniciando",
  statusConnecting: "conectando",
  statusWaitingForQr: "esperando escaneo de QR",
  statusWaitingForProfile: "esperando que se libere la sesión de WhatsApp",
  statusConnected: "conectado",
  statusReconnecting: (seconds) => `reconectando en ${seconds}s`,
  statusLoggedOut: "sesión cerrada (logout)",
  statusReplaced: "reemplazado por otro cliente",
  statusClosed: "cerrado",
}

export function messages(language: Language): Messages {
  return language === "es" ? es : en
}
