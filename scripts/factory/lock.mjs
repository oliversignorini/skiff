// Machine-wide e2e lock: only one Playwright run at a time across every agent
// worktree on the host. It is a directory made with an atomic (non-recursive)
// mkdir, the same primitive as the manual `until mkdir ... ; do sleep 20; done`
// protocol, so an agent holding the lock by hand and this code exclude each other.
//
//   path     FACTORY_E2E_LOCK, default <home>/orca/workspaces/.e2e-lock
//   stale    a lock whose owner pid is dead, or (no live-owner evidence) older
//            than FACTORY_E2E_LOCK_STALE_MIN minutes (default 60), is reclaimed
//   release  synchronous, idempotent, and only if we still own it; runs in
//            `finally`, on SIGINT/SIGTERM, and on process exit
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const OWNER_FILE = 'owner.json'

/** @param {Record<string, string | undefined>} [env] */
export function defaultLockPath(env = process.env) {
  return env.FACTORY_E2E_LOCK || join(homedir(), 'orca', 'workspaces', '.e2e-lock')
}

function readOwner(path) {
  try {
    return JSON.parse(readFileSync(join(path, OWNER_FILE), 'utf8'))
  } catch {
    return undefined
  }
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    // EPERM: the process exists but is not ours.
    return error.code === 'EPERM'
  }
}

function lockAgeMs(path) {
  try {
    return Date.now() - statSync(path).mtimeMs
  } catch {
    return 0
  }
}

/** Why the lock can be taken over, or undefined if it is legitimately held. */
function staleReason(path, staleMs) {
  const owner = readOwner(path)
  if (owner?.pid !== undefined) {
    if (!pidAlive(owner.pid)) return `owner pid ${owner.pid} is gone`
    if (lockAgeMs(path) > staleMs)
      return `held by pid ${owner.pid} for over ${Math.round(staleMs / 60000)} min`
    return undefined
  }
  // No owner file: a hand-made `mkdir` lock (or one caught mid-creation).
  return lockAgeMs(path) > staleMs
    ? `no owner and older than ${Math.round(staleMs / 60000)} min`
    : undefined
}

function reclaim(path, judgedPid) {
  // Re-read right before removing so we never delete a lock that changed
  // hands since we judged it stale.
  if (readOwner(path)?.pid !== judgedPid) return
  rmSync(join(path, OWNER_FILE), { force: true })
  try {
    rmdirSync(path)
  } catch {
    // Someone else reclaimed and re-took it first; the retry loop sorts it out.
  }
}

/**
 * Waits for the lock, then returns a synchronous, idempotent `release()`.
 * @param {{path?: string, pollMs?: number, staleMs?: number, timeoutMs?: number, log?: (m: string) => void, label?: string}} [options]
 */
export async function acquireLock(options = {}) {
  const path = options.path ?? defaultLockPath()
  const pollMs = options.pollMs ?? 20_000
  const staleMs = options.staleMs ?? Number(process.env.FACTORY_E2E_LOCK_STALE_MIN ?? 60) * 60_000
  const timeoutMs = options.timeoutMs ?? Infinity
  const log = options.log ?? ((m) => console.log(`factory: ${m}`))
  const started = Date.now()
  let announced = false

  mkdirSync(dirname(path), { recursive: true })
  for (;;) {
    try {
      mkdirSync(path) // atomic: exactly one caller wins
      writeFileSync(
        join(path, OWNER_FILE),
        JSON.stringify({
          pid: process.pid,
          cwd: process.cwd(),
          label: options.label,
          at: Date.now(),
        })
      )
      break
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
    }

    const reason = staleReason(path, staleMs)
    if (reason) {
      log(`e2e lock ${path} is stale (${reason}); reclaiming`)
      reclaim(path, readOwner(path)?.pid)
      continue
    }
    if (Date.now() - started >= timeoutMs) {
      throw new Error(
        `timed out after ${Math.round(timeoutMs / 1000)}s waiting for the e2e lock ${path}`
      )
    }
    if (!announced) {
      const owner = readOwner(path)
      log(`waiting for the e2e lock ${path}${owner?.pid ? ` (held by pid ${owner.pid})` : ''}`)
      announced = true
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs))
  }

  let released = false
  return function release() {
    if (released) return
    released = true
    // Only if it is still ours: never remove a lock that has been reclaimed.
    if (readOwner(path)?.pid !== process.pid || !existsSync(path)) return
    rmSync(join(path, OWNER_FILE), { force: true })
    try {
      rmdirSync(path)
    } catch {
      // Not empty or already gone: nothing more we can safely do.
    }
  }
}

/**
 * Runs `fn` while holding the lock and releases it in every exit path:
 * normal return, throw, SIGINT/SIGTERM, and process exit. If the lock is
 * already held on our behalf (`heldBy`, or FACTORY_E2E_LOCK_HELD from a parent
 * such as ci:local) the body just runs.
 */
export async function withLock(options, fn) {
  const held = options.heldBy ?? process.env.FACTORY_E2E_LOCK_HELD
  if (held) return fn()

  const release = await acquireLock(options)
  const onSignal = (signal) => {
    release()
    process.exit(signal === 'SIGINT' ? 130 : 143)
  }
  process.on('SIGINT', onSignal)
  process.on('SIGTERM', onSignal)
  process.on('exit', release)
  try {
    return await fn()
  } finally {
    release()
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    process.off('exit', release)
  }
}
