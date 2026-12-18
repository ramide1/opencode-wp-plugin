import { describe, expect, test } from "bun:test"
import { profileLockHolder } from "../src/whatsapp/profile-lock"

const host = "my-host"
const lock = "/auth/session/SingletonLock"

function holder(target: string | undefined, alive: (pid: number) => boolean = () => true): number | undefined {
  return profileLockHolder(lock, {
    host,
    readLink: () => {
      if (target === undefined) throw new Error("ENOENT")
      return target
    },
    isAlive: alive,
  })
}

describe("profileLockHolder", () => {
  test("returns the pid of a live holder", () => {
    expect(holder(`${host}-4242`)).toBe(4242)
  })

  test("ignores a missing or stale lock", () => {
    expect(holder(undefined)).toBeUndefined()
    expect(holder(`${host}-4242`, () => false)).toBeUndefined()
  })

  test("ignores malformed targets", () => {
    expect(holder("")).toBeUndefined()
    expect(holder("no-pid")).toBeUndefined()
    expect(holder(`${host}-abc`)).toBeUndefined()
    expect(holder(`${host}-0`)).toBeUndefined()
  })

  test("ignores locks from another host", () => {
    // Chrome resolves those itself; we cannot check a foreign pid.
    expect(holder(`other-host-4242`)).toBeUndefined()
  })

  test("ignores a lock owned by this process", () => {
    expect(holder(`${host}-${process.pid}`)).toBeUndefined()
  })
})
