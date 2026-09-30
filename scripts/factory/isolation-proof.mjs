#!/usr/bin/env node
// Proves two slots run side by side from one worktree: separate compose
// projects, Postgres databases, ports and dev servers, `health` green on both.
//
//   node scripts/factory/isolation-proof.mjs 4 5
//
// Both slots must already be up and migrated (`FACTORY_SLOT=<n> pnpm env:reset`).
// Starts one `dev` per slot, checks health and that a row written through
// slot A is invisible to slot B, then stops both dev servers by PID (never by
// image name). Leaves the containers running; tear slot B down afterwards.
import { spawn, spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const FACTORY = join(ROOT, 'scripts', 'factory', 'factory.mjs')
const IS_WINDOWS = process.platform === 'win32'
const slots = process.argv.slice(2).map(Number)
if (slots.length !== 2 || slots.some((s) => !Number.isInteger(s) || s < 0 || s > 9)) {
  console.error('usage: isolation-proof.mjs <slotA> <slotB>')
  process.exit(2)
}

const ports = (s) => ({ web: 3000 + s * 100, pg: 5432 + s * 100, mail: 8025 + s * 100 })
const factory = (slot, ...args) =>
  spawnSync(process.execPath, [FACTORY, ...args], {
    cwd: ROOT,
    env: { ...process.env, FACTORY_SLOT: String(slot) },
    encoding: 'utf8',
  })

const children = []
function stopAll() {
  for (const c of children) {
    if (!c.pid || c.exitCode !== null) continue
    if (IS_WINDOWS) spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' })
    else c.kill('SIGTERM')
  }
}

/** Working set (MB) of a process and all its descendants, Windows only. */
function treeMemoryMb(pid) {
  if (!IS_WINDOWS) return null
  const script = `
    $all = Get-CimInstance Win32_Process
    $seen = @{}; $queue = New-Object System.Collections.Queue; $queue.Enqueue([uint32]${pid})
    $sum = 0
    while ($queue.Count -gt 0) {
      $id = $queue.Dequeue(); if ($seen[$id]) { continue }; $seen[$id] = $true
      $p = $all | Where-Object { $_.ProcessId -eq $id }; if ($p) { $sum += $p.WorkingSetSize }
      $all | Where-Object { $_.ParentProcessId -eq $id } | ForEach-Object { $queue.Enqueue($_.ProcessId) }
    }
    [math]::Round($sum / 1MB)`
  const res = spawnSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' })
  return Number(res.stdout.trim()) || null
}

async function waitHealthy(slot) {
  const deadline = Date.now() + 180_000
  while (Date.now() < deadline) {
    if (factory(slot, 'health').status === 0) return
    await new Promise((r) => setTimeout(r, 2000))
  }
  throw new Error(`slot ${slot} not healthy within 180s`)
}

async function dbInfo(slot) {
  const client = new pg.Client({
    connectionString: `postgres://postgres:postgres@127.0.0.1:${ports(slot).pg}/app`,
  })
  await client.connect()
  try {
    const info = await client.query(
      'select current_database() as db, inet_server_port() as server_port, version() as version'
    )
    return { client, info: info.rows[0] }
  } catch (error) {
    await client.end()
    throw error
  }
}

try {
  console.log(`isolation proof: slots ${slots.join(' and ')}, ${new Date().toISOString()}`)
  for (const slot of slots) {
    const child = spawn(process.execPath, [FACTORY, 'dev'], {
      cwd: ROOT,
      env: { ...process.env, FACTORY_SLOT: String(slot) },
      stdio: 'ignore',
    })
    children.push(child)
  }
  for (const slot of slots) await waitHealthy(slot)
  // Warm the pages so the memory number is a working dev server, not a cold one.
  for (const slot of slots) {
    for (const path of ['/sign-in', '/sign-up', '/api/v1/health']) {
      await fetch(`http://localhost:${ports(slot).web}${path}`).catch(() => {})
    }
  }

  const [a, b] = slots
  for (const slot of slots) {
    const p = ports(slot)
    const health = factory(slot, 'health')
    const { client, info } = await dbInfo(slot)
    const users = await client.query('select count(*)::int as n from "user"')
    await client.end()
    console.log(`\nslot ${slot}`)
    console.log(`  compose project : next-neon-template-s${slot}`)
    console.log(`  web port        : ${p.web}   postgres port: ${p.pg}   mailpit ui: ${p.mail}`)
    console.log(`  health          : exit ${health.status} ${health.stdout.trim()}`)
    console.log(`  database        : ${info.db} (server port ${info.server_port})`)
    console.log(`  users in db     : ${users.rows[0].n}`)
    console.log(
      `  dev server RAM  : ${treeMemoryMb(children[slots.indexOf(slot)].pid)} MB (process tree)`
    )
  }

  // A row written through slot A's app must not exist in slot B's database.
  const email = `isolation-${Date.now()}@proof.test`
  const signUp = await fetch(`http://localhost:${ports(a).web}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: `http://localhost:${ports(a).web}` },
    body: JSON.stringify({ name: 'Isolation', email, password: 'isolation-pass-123' }),
  })
  console.log(`\nsign-up ${email} through slot ${a}: HTTP ${signUp.status}`)
  const counts = {}
  for (const slot of slots) {
    const { client } = await dbInfo(slot)
    const r = await client.query('select count(*)::int as n from "user" where email = $1', [email])
    await client.end()
    counts[slot] = r.rows[0].n
    console.log(`  slot ${slot} database has that user: ${counts[slot]}`)
  }
  const ok = signUp.status === 200 && counts[a] === 1 && counts[b] === 0
  console.log(`\nresult: ${ok ? 'ISOLATED' : 'NOT ISOLATED'}`)
  process.exitCode = ok ? 0 : 1
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  stopAll()
}
