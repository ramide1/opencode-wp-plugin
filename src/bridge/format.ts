export function shortId(id: string): string {
  return id.length <= 16 ? id : `${id.slice(0, 16)}…`
}

export function formatAge(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.round(hours / 24)}d`
}

export function formatModelPath(model: {
  readonly providerID: string
  readonly modelID?: string
  readonly id?: string
}): string {
  return `${model.providerID}/${model.modelID ?? model.id ?? "?"}`
}
