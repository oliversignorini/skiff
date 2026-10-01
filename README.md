# next-neon-template

Template for the software factory's `next-neon-vercel` stack profile
(ADR-0010): Next.js 16 (App Router), React 19, Tailwind 4 + shadcn/ui,
Postgres (local Docker per slot, **Neon in production**), self-hosted
[Better Auth](https://www.better-auth.com), Drizzle ORM, and a versioned HTTP
JSON API with a generated OpenAPI spec. Mobile-first, installable as a PWA.

See [`AGENTS.md`](./AGENTS.md) for the conventions, the service-layer rules and
the factory commands. This file is the quick start and the deploy guide.

## What is in the box

- **Auth:** sign up, sign in, sign out, password reset by email. Sessions last
  90 days. Agents use a **personal access token** (Bearer) created in Settings.
- **Demo resource:** `notes` (title, body, status) end to end: service, API
  (cursor pagination, `Idempotency-Key`, get/patch/delete) and UI.
- **Access control:** service layer only, every query scoped by `user_id`,
  covered by negative tests (user B cannot touch user A's rows).
- **Local services per slot:** Postgres 17 + Mailpit in Docker.
- **PWA baseline:** `manifest.webmanifest` + icons; no offline caching.

## Prerequisites

- Node.js 22+, pnpm 9+
- Docker (Postgres + Mailpit run in compose)

## Getting started

```bash
export FACTORY_SLOT=0   # 0-9; ports are default + slot*100 (skip for slot 0)
pnpm bootstrap          # install, start Postgres + Mailpit, migrate, seed
pnpm dev:slot           # http://localhost:3000 (3000 + slot*100)
```

`env:reset` prints the demo login: `demo@demo.test` / `demo-password-123`.
Mailpit (where password-reset mail lands) is on `http://127.0.0.1:8025`
(`8025 + slot*100`).

## Commands

| Command                                  | What it does                                                   |
| ---------------------------------------- | -------------------------------------------------------------- |
| `pnpm bootstrap`                         | Install deps, `env:reset`                                      |
| `pnpm env:up` / `env:down` / `env:reset` | Start / remove / rebuild this slot's Postgres + Mailpit        |
| `pnpm dev:slot`                          | `next dev` on this slot's port                                 |
| `pnpm health`                            | 200 from `GET /api/v1/health` with a DB round trip             |
| `pnpm lint` / `typecheck`                | ESLint + `@shadcn/lint` + Prettier / `tsc --noEmit`            |
| `pnpm test:unit`                         | Vitest, DB-free                                                |
| `pnpm test:db`                           | Vitest against the slot's Postgres (migrations, access, etc.)  |
| `pnpm e2e:baseline`                      | Playwright: browser flows, API-only flows, negative tests      |
| `pnpm api:generate` / `api:check`        | Write `openapi.json` / fail on drift or unregistered routes    |
| `pnpm design:check`                      | impeccable design detector                                     |
| `pnpm ci:local`                          | Every gate in order + lockfile check (there is no GitHub CI)   |
| `pnpm db:generate` / `db:migrate`        | New Drizzle SQL migration / apply migrations (direct URL only) |

Every command reads `FACTORY_SLOT` (default 0) and exits non-zero on failure.

## Deploy: Vercel + Neon

Neon is the production database only; dev, tests and e2e never touch it.

### 1. Neon

1. Create a Neon project and database.
2. Copy **both** connection strings from the Neon console:
   - **Pooled** (host has `-pooler`): the app's `DATABASE_URL`.
   - **Direct** (no `-pooler`): used only to run migrations.

### 2. Migrate BEFORE you promote a deploy

Migrations are the committed SQL in `drizzle/`, the same ones local Postgres
runs. Order matters: **run them against Neon first, then promote the new
deploy**, never the other way round. New code that queries a column that does
not exist yet fails on every request until the migration lands, and the
previous deploy keeps serving while you migrate. It follows that every
migration must stay compatible with the code that is still live (add columns
and tables first; remove or rename in a later release, once no live code uses
them).

`pnpm db:migrate` reads `DATABASE_URL_UNPOOLED` first and falls back to
`DATABASE_URL`. It **refuses a host containing `-pooler`**: pooled
(PgBouncer, transaction mode) connections can break migrations without ever
saying why. Use the direct string:

```bash
DATABASE_URL_UNPOOLED="postgres://USER:PASSWORD@ep-xxxx.REGION.aws.neon.tech/DB?sslmode=require"   pnpm db:migrate
```

Sequence for each release: merge, run `pnpm db:migrate` against Neon, then let
Vercel promote (or promote the built deployment by hand). It is idempotent:
applied migrations are skipped. Do not run `pnpm db:seed` against Neon (it
refuses to).

### 3. Vercel

Import the repo, framework preset **Next.js**, then set these environment
variables (Production, and Preview if you use it):

| Variable              | Value                                                                      |
| --------------------- | -------------------------------------------------------------------------- |
| `DATABASE_URL`        | Neon **pooled** connection string                                          |
| `BETTER_AUTH_SECRET`  | `openssl rand -base64 32` (required in production, at least 32 chars)      |
| `AUTH_ALLOWED_EMAILS` | Comma-separated emails allowed to sign up (**required in production**)     |
| `BETTER_AUTH_URL`     | Your production origin, e.g. `https://app.example.com`                     |
| `NEXT_PUBLIC_APP_URL` | Same origin (used in password-reset links)                                 |
| `RESEND_API_KEY`      | Resend API key. With it set, mail goes through Resend instead of SMTP      |
| `MAIL_FROM`           | Sender on a domain verified in Resend, e.g. `Notes <no-reply@example.com>` |

**Sign-up is closed by default in production.** Only emails in
`AUTH_ALLOWED_EMAILS` (comma-separated, trimmed, case-insensitive) can create
an account; unset or empty refuses every sign-up. Outside production, with it
unset, sign-up stays open so dev, test and e2e work. Existing users can still
sign in.

**Secret rule.** In production the app refuses to start auth if
`BETTER_AUTH_SECRET` is missing or shorter than 32 characters.

**Preview deployments.** Better Auth trusts the exact hosts of
`BETTER_AUTH_URL`, `VERCEL_URL` (this deployment) and `VERCEL_BRANCH_URL`
(this branch's alias), so Vercel previews sign in on their own URL. There is
no `*.vercel.app` wildcard (it would trust other people's apps). Protocol is
taken from the request (http for localhost, https otherwise). Previews need
`AUTH_ALLOWED_EMAILS` and `BETTER_AUTH_SECRET` set for the Preview environment
too, and share the database they are pointed at.

The Neon serverless driver is picked automatically for `*.neon.tech` URLs
(`DB_DRIVER=neon` forces it; `DB_DRIVER=pg` forces `pg`). Leave `SMTP_*`
unset in production. No other configuration is needed; the build command is
the default `next build`.

Sign up on the deployed app, then create a personal access token in
**Settings** for agents (`Authorization: Bearer nnt_...`). The API contract is
`openapi.json`.

### Notes

- Vercel and Neon are a manual step after the factory run; the factory loop
  itself is local and offline-capable.
- The PWA is installable over HTTPS (Vercel provides it). There is no service
  worker by design.

## Environment variables

See [`.env.example`](./.env.example). In a factory worktree do not hand-write
`.env.local`; `pnpm env:up` generates it for the slot. No secrets are
committed.
