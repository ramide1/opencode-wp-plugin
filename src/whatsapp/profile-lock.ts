import { readlinkSync } from "node:fs"
import { hostname } from "node:os"

export interface ProfileLockDeps {
  readonly readLink?: (path: string) => string
  readonly isAlive?: (pid: number) => boolean
  readonly host?: string
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * PID holding a Chrome user-data directory, read from its `SingletonLock`
 * symlink (target `hostname-pid`). Returns undefined when there is no lock, it
 * is stale, belongs to another host or to this process: in those cases Chrome
 * itself can take the profile.
 */
export function profileLockHolder(lockPath: string, deps: ProfileLockDeps = {}): number | undefined {
  const readLink = deps.readLink ?? ((path: string) => readlinkSync(path))
  const isAlive = deps.isAlive ?? alive
  const host = deps.host ?? hostname()

  let target: string
  try {
    target = readLink(lockPath)
  } catch {
    return undefined
  }

  // The target is `${hostname}-${pid}`; the pid is the last dash segment.
  const dash = target.lastIndexOf("-")
  if (dash <= 0 || target.slice(0, dash) !== host) return undefined
  const pid = Number(target.slice(dash + 1))
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return undefined
  return isAlive(pid) ? pid : undefined
}
