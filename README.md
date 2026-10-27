# skiff

Stack template: Next.js 16 (App Router), React 19, Tailwind 4 + shadcn/ui,
Postgres (local Docker, **Neon in production**), self-hosted
[Better Auth](https://www.better-auth.com), Drizzle ORM, and a versioned HTTP
JSON API with a generated OpenAPI spec. Mobile-first, installable as a PWA.

See [`AGENTS.md`](./AGENTS.md) for the conventions, the service-layer rules and
the full command list. This file is the quick start and the deploy guide.

## What is in the box

- **Auth:** sign up, sign in, sign out, password reset by email. Sessions last
  90 days. Agents use a **personal access token** (Bearer) created in Settings.
- **Demo resource:** `notes` (title, body, status) end to end: service, API
  (cursor pagination, `Idempotency-Key`, get/patch/delete) and UI.
- **Access control:** service layer only, every query scoped by `user_id`,
  covered by negative tests (user B cannot touch user A's rows).
- **Local services:** Postgres 17 + Mailpit in Docker.
- **PWA baseline:** `manifest.webmanifest` + icons; no offline caching.

## Prerequisites

- Node.js 22+, pnpm 9+
- Docker (Postgres + Mailpit run in compose)

## Getting started

```bash
cp .env.example .env.local
pnpm install
pnpm env:reset   # start Postgres + Mailpit, migrate, seed
pnpm dev         # http://localhost:3000
```

The seed creates `demo@demo.test` / `demo-password-123`. Mailpit (where
password-reset mail lands) is on `http://127.0.0.1:8025`.

## Commands

| Command                                  | What it does                                                   |
| ---------------------------------------- | -------------------------------------------------------------- |
| `pnpm env:up` / `env:down` / `env:reset` | Start / remove / rebuild the local Postgres + Mailpit          |
| `pnpm dev`                               | `next dev`                                                     |
| `pnpm lint` / `typecheck`                | ESLint + `@shadcn/lint` + Prettier / `tsc --noEmit`            |
| `pnpm test:unit`                         | Vitest, DB-free (this is what CI runs)                         |
| `pnpm test:db`                           | Vitest against local Postgres (migrations, access, etc.)       |
| `pnpm test:e2e`                          | Playwright: browser flows, API-only flows, negative tests      |
| `pnpm api:generate` / `api:check`        | Write `openapi.json` / fail on drift or unregistered routes    |
| `pnpm db:check`                          | Fail if the schema has no committed migration                  |
| `pnpm design:check`                      | impeccable design detector                                     |
| `pnpm db:generate` / `db:migrate`        | New Drizzle SQL migration / apply migrations (direct URL only) |

`.github/workflows/ci.yml` runs lint, typecheck and unit tests on `main` and
on every pull request; everything that needs a database or a browser runs
locally.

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

- Vercel and Neon are a manual step; development and tests are local and
  offline-capable.
- The PWA is installable over HTTPS (Vercel provides it). There is no service
  worker by design.

## Environment variables

See [`.env.example`](./.env.example): copy it to `.env.local` and fill in what
you need. No secrets are committed.
