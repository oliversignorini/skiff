// @vitest-environment node
import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { acquireLock, defaultLockPath, withLock } from '../scripts/factory/lock.mjs'

let dir: string
let lock: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'e2e-lock-test-'))
  lock = join(dir, '.e2e-lock')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const fast = { pollMs: 20, log: () => {} }
const owner = () => JSON.parse(readFileSync(join(lock, 'owner.json'), 'utf8'))

describe('e2e lock', () => {
  it('defaults to the shared absolute path and is overridable by env', () => {
    expect(defaultLockPath({})).toMatch(/orca[\\/]workspaces[\\/]\.e2e-lock$/)
    expect(defaultLockPath({})).toBe(
      join(process.env.USERPROFILE ?? process.env.HOME ?? '', 'orca', 'workspaces', '.e2e-lock')
    )
    expect(defaultLockPath({ FACTORY_E2E_LOCK: '/x/y/lock' })).toBe('/x/y/lock')
  })

  it('takes the lock, records its owner, and releases it', async () => {
    const release = await acquireLock({ path: lock, ...fast })
    expect(existsSync(lock)).toBe(true)
    expect(owner().pid).toBe(process.pid)
    release()
    expect(existsSync(lock)).toBe(false)
    release() // idempotent
  })

  it('waits for a live holder and never steals its lock', async () => {
    mkdirSync(lock)
    // A fresh lock owned by a live process (this one, standing in for another agent).
    writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, at: Date.now() }))
    await expect(acquireLock({ path: lock, timeoutMs: 150, ...fast })).rejects.toThrow(/timed out/)
    expect(owner().pid).toBe(process.pid)
  })

  it('reclaims a lock whose owner process is gone', async () => {
    mkdirSync(lock)
    writeFileSync(
      join(lock, 'owner.json'),
      JSON.stringify({ pid: 2 ** 22 + 12345, at: Date.now() })
    )
    const release = await acquireLock({ path: lock, timeoutMs: 1000, ...fast })
    expect(owner().pid).toBe(process.pid)
    release()
  })

  it('reclaims a lock that is older than the stale limit (e.g. a bare mkdir lock)', async () => {
    mkdirSync(lock) // no owner file, like a lock taken by hand with `mkdir`
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000)
    utimesSync(lock, old, old)
    const release = await acquireLock({
      path: lock,
      staleMs: 60 * 60 * 1000,
      timeoutMs: 1000,
      ...fast,
    })
    expect(owner().pid).toBe(process.pid)
    release()
  })

  it('does not reclaim a young lock that has no owner file', async () => {
    mkdirSync(lock)
    await expect(
      acquireLock({ path: lock, staleMs: 60 * 60 * 1000, timeoutMs: 150, ...fast })
    ).rejects.toThrow(/timed out/)
  })

  it('release leaves a lock that someone else now owns', async () => {
    const release = await acquireLock({ path: lock, ...fast })
    writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: 4242424, at: Date.now() }))
    release()
    expect(existsSync(lock)).toBe(true)
  })

  it('withLock releases when the body throws', async () => {
    await expect(
      withLock({ path: lock, ...fast }, async () => {
        expect(existsSync(lock)).toBe(true)
        throw new Error('boom')
      })
    ).rejects.toThrow('boom')
    expect(existsSync(lock)).toBe(false)
  })

  it('withLock runs the body without taking a lock when one is already held (ci:local)', async () => {
    const outer = await acquireLock({ path: lock, ...fast })
    const result = await withLock({ path: lock, heldBy: process.pid, ...fast }, async () => 'ran')
    expect(result).toBe('ran')
    expect(existsSync(lock)).toBe(true) // the outer holder still has it
    outer()
  })

  it('a killed holder leaves a lock that the next agent reclaims', async () => {
    const script = `import { acquireLock } from ${JSON.stringify(new URL('../scripts/factory/lock.mjs', import.meta.url).href)}
      await acquireLock({ path: ${JSON.stringify(lock)}, pollMs: 20, log: () => {} })
      console.log('held'); setInterval(() => {}, 1000)`
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    await new Promise<void>((resolve) => child.stdout.on('data', () => resolve()))
    expect(owner().pid).toBe(child.pid)
    child.kill('SIGKILL')
    await new Promise((resolve) => child.on('exit', resolve))

    const release = await acquireLock({ path: lock, timeoutMs: 2000, ...fast })
    expect(owner().pid).toBe(process.pid)
    release()
  })
})
