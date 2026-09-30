#!/usr/bin/env node
// Local CI (no GitHub Actions): every gate in order, stopping at the first
// failure and naming it, then fail if pnpm-lock.yaml differs from HEAD.
//
//   pnpm ci:local          (reads FACTORY_SLOT, default 0)
//
// The e2e gate (`pnpm e2e:baseline` -> factory.mjs e2e) takes the machine-wide e2e
// lock itself, through the same scripts/factory/lock.mjs any other e2e run uses
// (see AGENTS.md), so ci:local and any other agent e2e never overlap. No need to
// wrap ci:local in a manual lock.
import { spawnSync } from 'node:child_process'

export const GATES = [
  // First, so a lockfile that does not match package.json fails before anything runs.
  ['install', ['pnpm', 'install', '--frozen-lockfile']],
  ['lint', ['pnpm', 'lint']],
  ['typecheck', ['pnpm', 'typecheck']],
  ['test:unit', ['pnpm', 'test:unit']],
  ['api:check', ['pnpm', 'api:check']],
  ['db:check', ['pnpm', 'db:check']],
  ['env:reset', ['pnpm', 'env:reset']],
  ['test:db', ['pnpm', 'test:db']],
  ['build', ['pnpm', 'build']],
  ['e2e:baseline', ['pnpm', 'e2e:baseline']],
  ['design:check', ['pnpm', 'design:check']],
]

const IS_WINDOWS = process.platform === 'win32'
const started = Date.now()

function exec(cmd, args) {
  // pnpm is pnpm.cmd on Windows, which needs a shell to resolve.
  return spawnSync(cmd, args, { stdio: 'inherit', shell: IS_WINDOWS })
}

for (const [name, [cmd, ...args]] of GATES) {
  console.log(`\nci:local: >>> ${name}`)
  const t = Date.now()
  const res = exec(cmd, args)
  if (res.status !== 0) {
    console.error(`\nci:local: FAILED at gate "${name}" (exit ${res.status ?? 'signal'})`)
    process.exit(res.status || 1)
  }
  console.log(`ci:local: ok ${name} (${Math.round((Date.now() - t) / 1000)}s)`)
}

// A gate that touched the lock file means the committed one is stale.
const lock = spawnSync('git', ['diff', '--quiet', 'HEAD', '--', 'pnpm-lock.yaml'])
if (lock.status !== 0) {
  console.error('\nci:local: FAILED at gate "lockfile": pnpm-lock.yaml differs from HEAD')
  process.exit(1)
}
console.log(`\nci:local: all gates passed in ${Math.round((Date.now() - started) / 1000)}s`)
