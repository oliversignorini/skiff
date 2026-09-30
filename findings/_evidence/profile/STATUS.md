# next-neon-vercel profile: build status

Built on slot 4, Windows 11, Node 25, pnpm 9.5, Docker 29. Date: 2026-09-30.

## Contract commands (`profile.yaml`), all through `package.json` scripts

| Command           | Script                     | Evidence                                                                                                     |
| ----------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `setup`           | `pnpm bootstrap`           | `env-reset.txt` (the reset half; install is pnpm's)                                                          |
| `env:up` / `down` | `pnpm env:up` / `env:down` | `env-reset.txt` (down then reset from zero)                                                                  |
| `env:reset`       | `pnpm env:reset`           | `env-reset.txt`, `env-reset-slot5.txt`, `ci-local.txt`                                                       |
| `dev`             | `pnpm dev:slot`            | `isolation-proof.txt`                                                                                        |
| `health`          | `pnpm health`              | `isolation-proof.txt`, `commands-negative.txt`                                                               |
| `lint`            | `pnpm lint`                | `ci-local.txt`                                                                                               |
| `typecheck`       | `pnpm typecheck`           | `ci-local.txt`                                                                                               |
| `test`            | `pnpm test:unit`           | `ci-local.txt` (53 tests)                                                                                    |
| `test:db`         | `pnpm test:db`             | `ci-local.txt` (28 tests)                                                                                    |
| `e2e`             | `pnpm e2e:baseline`        | `ci-local.txt` (25 tests)                                                                                    |
| `design:check`    | `pnpm design:check`        | `ci-local.txt` (`[]`, no findings)                                                                           |
| `api:check`       | `pnpm api:check`           | `ci-local.txt`                                                                                               |
| `ci`              | `pnpm ci:local`            | `ci-local.txt` (all gates, 76s), `ci-local-first-run-lint-fail.txt` (stops at the failing gate and names it) |
| `teardown`        | `pnpm env:down`            | `env-reset.txt`                                                                                              |

`ci:local` order: install --frozen-lockfile, lint, typecheck, test:unit,
api:check, db:check, env:reset, test:db, build, e2e:baseline, design:check, then
the `pnpm-lock.yaml` vs `HEAD` check. The e2e gate takes the machine e2e lock
itself. Round 1 evidence (before the review fixes) is in `round1/`.

## Isolation proof

`isolation-proof.txt`: slots 4 and 5 ran `dev` at once from one worktree with
separate compose projects, Postgres ports (5832 / 5932), web ports
(3400 / 3500), databases and `.next-s<N>` output. `health` was green on both,
and a user signed up through slot 4 does not exist in slot 5's database.
Reproduce: `node scripts/factory/isolation-proof.mjs 4 5` (both slots up).

## Measured cost

Per slot (idle after `env:reset`; `docker-stats.txt`, `disk.txt`):

- Containers: Postgres ~45 MiB + Mailpit ~7 MiB = ~52 MiB.
- `next dev` process tree, warmed: 0.8 to 1.2 GB (807 MB and 1172 MB measured).
- Playwright's Chromium adds roughly 0.3 to 0.5 GB while `e2e` runs.
- RAM per slot: ~1.3 GB working, ~1.7 GB with an e2e run. (Placeholder was 2.)

Per worktree on disk:

- Worktree: ~1.2 GB (`node_modules` 672 MB, `.next-s4` 365 MB, sources tiny).
- Slot Postgres volume: ~49 MB after seed and a full e2e run.
- Shared across all worktrees, pulled once: `postgres:17` 646 MB,
  `axllent/mailpit` 52 MB, Playwright Chromium ~110 MB.
- Disk per worktree: ~1.3 GB (placeholder was 2).

## Known gaps

See `findings/` (`0001`, `0002`) and `.factory/result.json` `open_issues`.

## Review fix round 1 (Opus review of 6d987fb)

Evidence: `ci-local.txt` (re-run after the fixes, 76s, all gates),
`db-check-negative.txt` (a schema change with no migration fails `db:check`),
`e2e-lock-real-run.txt` (a stale lock is reclaimed and released after a real
e2e run). Tests added: `test/lock.test.ts` (10), `lib/db/migration-url.test.ts`
(5), `test/db/auth.test.ts` (2), `test/db/rate-limit.test.ts` (4),
`e2e/rate-limit.spec.ts` (3). The isolation proof and cost numbers above are
from round 1; ports, compose and dev-server setup did not change.
