#!/usr/bin/env node
// Software-factory profile commands for next-neon-template (next-neon-vercel).
//
// Every command is slot-aware: FACTORY_SLOT (0-9, default 0) picks a port
// block (default port + slot*100) and a compose project `<repo>-s<slot>`, so
// parallel worktrees (or two slots run from one worktree) never share a
// container, volume or port. The DB is local Postgres 17 in Docker; Neon is
// production only. Mail is Mailpit in the same compose project.
//
//   node scripts/factory/factory.mjs <command> [args]
//
//   env         write .env.local for this slot (does not touch containers)
//   env:up      start this slot's Postgres + Mailpit (idempotent), write .env.local
//   env:down    stop this slot's containers and delete its volumes
//   env:reset   env:up, drop + recreate the slot DB, migrate, seed demo data
//   dev         run `next dev` on this slot's port
//   health      exit 0 when GET /api/v1/health returns 200 with {db:true}
//   test:db     Vitest integration tests against this slot's Postgres
//   e2e [args]  run Playwright against this slot (starts dev if not up), holding the
//               machine-wide e2e lock (FACTORY_E2E_LOCK, see AGENTS.md)
//   ports       print this slot's port map as JSON
//   destroy     env:down + remove this slot's local build output
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { withLock } from './lock.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const MARKER = '# managed-by: scripts/factory/factory.mjs'
const IS_WINDOWS = process.platform === 'win32'
const REPO = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).name

const BASE_PORTS = { WEB_PORT: 3000, PG_PORT: 5432, SMTP_PORT: 1025, MAIL_UI_PORT: 8025 }

function fail(message) {
  console.error(`factory: ${message}`)
  process.exit(1)
}

function slot() {
  const raw = process.env.FACTORY_SLOT ?? '0'
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0 || value > 9) {
    fail(`FACTORY_SLOT must be an integer 0-9, got "${raw}"`)
  }
  return value
}

function ports(s = slot()) {
  return Object.fromEntries(Object.entries(BASE_PORTS).map(([k, v]) => [k, v + s * 100]))
}

const project = (s = slot()) => `${REPO}-s${s}`
const dbUrl = (s, name = 'app') =>
  `postgres://postgres:postgres@127.0.0.1:${ports(s).PG_PORT}/${name}`

// --------------------------------------------------------------- env vars

/** A stable per-worktree secret for Better Auth, so sessions survive a restart. */
function authSecret() {
  const path = join(ROOT, '.factory', 'auth-secret')
  if (existsSync(path)) return readFileSync(path, 'utf8').trim()
  mkdirSync(dirname(path), { recursive: true })
  const secret = randomBytes(32).toString('base64url')
  writeFileSync(path, secret)
  return secret
}

function envVars(s) {
  const p = ports(s)
  const app = `http://localhost:${p.WEB_PORT}`
  return {
    FACTORY_SLOT: String(s),
    PORT: String(p.WEB_PORT),
    NEXT_PUBLIC_APP_URL: app,
    BETTER_AUTH_URL: app,
    BETTER_AUTH_SECRET: authSecret(),
    DATABASE_URL: dbUrl(s),
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String(p.SMTP_PORT),
    MAIL_FROM: 'App <no-reply@localhost>',
    E2E_BASE_URL: app,
    E2E_MAILPIT_URL: `http://127.0.0.1:${p.MAIL_UI_PORT}`,
  }
}

/** The process env every child gets: this slot's vars win over anything in
 * the shell or a stale .env.local, which is what lets two slots run from one
 * worktree. RESEND_API_KEY is dropped so a slot never emails for real. */
function slotEnv(extra = {}) {
  const env = { ...process.env, ...envVars(slot()), ...extra }
  delete env.RESEND_API_KEY
  return env
}

function writeEnvLocal(s) {
  const body = Object.entries(envVars(s))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')
  writeFileSync(
    join(ROOT, '.env.local'),
    `${MARKER} (slot ${s}); regenerate with \`pnpm env:up\`.\n${body}\n`
  )
}

// -------------------------------------------------------------- processes

function shellArgs(cmd, args) {
  if (!IS_WINDOWS) return [cmd, args, false]
  const quote = (a) => (/[\s"&|<>^]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)
  return [[cmd, ...args].map(quote).join(' '), [], true]
}

function run(cmd, args, opts = {}) {
  const [c, a, shell] = shellArgs(cmd, args)
  const res = spawnSync(c, a, {
    cwd: ROOT,
    env: opts.env ?? slotEnv(),
    stdio: opts.capture ? 'pipe' : 'inherit',
    shell,
    encoding: 'utf8',
  })
  if (res.status !== 0 && !opts.allowFail) {
    fail(`\`${cmd} ${args.join(' ')}\` exited ${res.status}\n${res.stderr ?? ''}`)
  }
  return res
}

function compose(args, opts = {}) {
  const env = {
    ...slotEnv(),
    ...Object.fromEntries(Object.entries(ports()).map(([k, v]) => [k, String(v)])),
  }
  return run('docker', ['compose', '-p', project(), '-f', 'docker-compose.yml', ...args], {
    ...opts,
    env,
  })
}

function killTree(child) {
  if (!child.pid || child.exitCode !== null) return
  if (IS_WINDOWS) {
    // By pid, with /T for the child tree -- never by image name.
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
  }
}

function devProcess(logPath) {
  const p = ports()
  const logFd = logPath ? openSync(logPath, 'a') : undefined
  const [c, a, shell] = shellArgs('pnpm', ['exec', 'next', 'dev', '-p', String(p.WEB_PORT)])
  return spawn(c, a, {
    cwd: ROOT,
    env: slotEnv(),
    shell,
    detached: !IS_WINDOWS,
    stdio: logFd === undefined ? 'inherit' : ['ignore', logFd, logFd],
  })
}

// --------------------------------------------------------------- commands

function cmdEnvUp() {
  const s = slot()
  compose(['up', '-d', '--wait'])
  writeEnvLocal(s)
  console.log(`factory: slot ${s} up -> ${JSON.stringify(ports(s))}`)
}

function cmdEnvDown() {
  compose(['down', '-v', '--remove-orphans'])
}

/** Drops and recreates the slot's database, so a reset never depends on the
 * state it starts from. Connects to the maintenance DB, not `app`. */
async function recreateDatabase(name = 'app') {
  const client = new pg.Client({ connectionString: dbUrl(slot(), 'postgres') })
  await client.connect()
  try {
    await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
    await client.query(`CREATE DATABASE ${name}`)
  } finally {
    await client.end()
  }
}

async function cmdEnvReset() {
  cmdEnvUp()
  await recreateDatabase()
  run('pnpm', ['exec', 'tsx', 'scripts/db/migrate.ts'])
  // `server-only` throws outside a React server build; this condition swaps in its no-op.
  const seedEnv = slotEnv({
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --conditions=react-server`.trim(),
  })
  run('pnpm', ['exec', 'tsx', 'scripts/db/seed.ts'], { env: seedEnv })
}

function cmdDev() {
  const p = ports()
  console.log(
    `factory: slot ${slot()} -> web http://localhost:${p.WEB_PORT}  mail http://127.0.0.1:${p.MAIL_UI_PORT}`
  )
  const child = devProcess()
  const stop = () => {
    killTree(child)
    process.exit(0)
  }
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
  child.on('exit', (code) => code && console.error(`factory: dev exited ${code}`))
}

/** Requires a real 200 with {db:true}: `res.ok` alone would pass for an
 * unrelated app that happens to be on this port. */
async function probe(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) return false
    const body = await res.json().catch(() => null)
    return body?.db === true
  } catch {
    return false
  }
}

async function healthy() {
  const ok = await probe(`http://localhost:${ports().WEB_PORT}/api/v1/health`)
  return { slot: slot(), web: ok, ok }
}

async function cmdHealth() {
  const result = await healthy()
  console.log(JSON.stringify(result))
  process.exit(result.ok ? 0 : 1)
}

function cmdTestDb() {
  cmdEnvUp()
  const status = run('pnpm', ['exec', 'vitest', 'run', '--config', 'vitest.db.config.ts'], {
    env: slotEnv({ TEST_ADMIN_DATABASE_URL: dbUrl(slot(), 'postgres') }),
    allowFail: true,
  })
  process.exit(status.status ?? 1)
}

/** Runs Playwright against this slot while holding the machine-wide e2e lock
 * (scripts/factory/lock.mjs): one e2e run at a time across every agent
 * worktree. The lock is released on every exit path, including Ctrl-C. */
async function cmdE2e(args) {
  const status = await withLock({ label: `slot ${slot()} e2e` }, () => runE2e(args))
  process.exit(status)
}

async function runE2e(args) {
  let started
  try {
    if (!(await healthy()).ok) {
      mkdirSync(join(ROOT, '.factory'), { recursive: true })
      const logPath = join(ROOT, '.factory', `dev-slot${slot()}.log`)
      console.log(`factory: slot not serving; starting dev (log: ${logPath})`)
      started = devProcess(logPath)
      const deadline = Date.now() + 120_000
      while (!(await healthy()).ok) {
        if (Date.now() > deadline) {
          throw new Error(
            'dev did not become healthy within 120s (is the slot up? run `pnpm env:reset`)'
          )
        }
        await new Promise((r) => setTimeout(r, 2000))
      }
    }
    const workers = args.some((a) => a.startsWith('--workers'))
      ? []
      : [`--workers=${process.env.E2E_WORKERS ?? '1'}`]
    const result = run('pnpm', ['exec', 'playwright', 'test', ...workers, ...args], {
      allowFail: true,
    })
    return result.status ?? 1
  } catch (error) {
    console.error(`factory: ${error.message}`)
    return 1
  } finally {
    if (started) killTree(started)
  }
}

// -------------------------------------------------------------- dispatch

const [command, ...rest] = process.argv.slice(2)
switch (command) {
  case 'env':
    writeEnvLocal(slot())
    console.log(`factory: wrote .env.local for slot ${slot()}`)
    break
  case 'env:up':
    cmdEnvUp()
    break
  case 'env:down':
    cmdEnvDown()
    break
  case 'env:reset':
    await cmdEnvReset()
    break
  case 'dev':
    cmdDev()
    break
  case 'health':
    await cmdHealth()
    break
  case 'test:db':
    cmdTestDb()
    break
  case 'e2e':
    await cmdE2e(rest)
    break
  case 'ports':
    console.log(JSON.stringify({ slot: slot(), ...ports() }))
    break
  case 'destroy':
    cmdEnvDown()
    rmSync(join(ROOT, `.next-s${slot()}`), { recursive: true, force: true })
    break
  default:
    fail(`unknown command "${command ?? ''}"; see the header of scripts/factory/factory.mjs`)
}
