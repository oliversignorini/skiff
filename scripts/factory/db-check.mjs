#!/usr/bin/env node
// db:check gate: the committed Drizzle migrations must match lib/db/schema.ts.
//
// 1. `drizzle-kit generate` writes a migration if the schema changed since the
//    last one (a no-op otherwise);
// 2. `drizzle-kit check` validates the migration history is consistent;
// 3. if `git status --porcelain drizzle/` is then non-empty, the schema was
//    changed without committing its migration (or the history was edited).
//
// Run it from a clean drizzle/ (commit migrations before running the gate).
import { spawnSync } from 'node:child_process'

const IS_WINDOWS = process.platform === 'win32'

function run(cmd, args, capture = false) {
  return spawnSync(cmd, args, {
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    shell: IS_WINDOWS,
    encoding: 'utf8',
  })
}

function fail(message) {
  console.error(`db:check: ${message}`)
  process.exit(1)
}

const before = run('git', ['status', '--porcelain', 'drizzle/'], true).stdout.trim()
if (before) {
  fail(`drizzle/ has uncommitted changes before the check; commit them first:\n${before}`)
}

for (const args of [['generate'], ['check']]) {
  const res = run('pnpm', ['exec', 'drizzle-kit', ...args])
  if (res.status !== 0) fail(`drizzle-kit ${args[0]} failed`)
}

const after = run('git', ['status', '--porcelain', 'drizzle/'], true).stdout.trim()
if (after) {
  fail(
    `lib/db/schema.ts has changes with no committed migration. \`drizzle-kit generate\` produced:\n${after}\n` +
      'Review it, commit it, and re-run.'
  )
}
console.log('db:check: schema and committed migrations agree')
