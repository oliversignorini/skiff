# AGENTS.md

Next.js 16 + Postgres (local Docker, Neon in production) + self-hosted Better
Auth + Drizzle SaaS starter. This file is the short version an agent needs
before writing a line here; `CLAUDE.md` points here.

## API-first (non-negotiable)

Every capability lives in a service function under `lib/<domain>/service.ts`.
Route handlers (`app/api/v1/**`) and the UI's Server Components/Server Actions
both call the **same** service functions -- never a different code path, so
the versioned HTTP API always has parity with the UI.

- **API/UI parity rule:** if the UI can do it, the API can, and the reverse.
  A new capability ships as service function + API route + UI (or an explicit
  note in the PR why one side does not apply) + an e2e case.
- No business logic in Postgres (no RPC, triggers or functions holding rules).
  The database stores data and enforces constraints (CHECK, FK, UNIQUE) only.
- No database access outside the service layer. `eslint` blocks importing
  `drizzle-orm`, `pg`, `@neondatabase/*` or `@/lib/db/schema` outside
  `lib/**`, `scripts/**` and `test/**`. A page or handler may call `getDb()`
  only to hand the handle to a service function.
- `openapi.json` is generated from the zod schemas in each domain's
  `schemas.ts` (`pnpm api:generate`). `pnpm api:check` fails on drift and on
  any `route.ts` HTTP method with no `openapi.ts` registration. Regenerate and
  commit; never hand-edit `openapi.json`.
- Error shape is always `{ "error": { "code", "message", "field?" } }`
  (`lib/api/errors.ts`; `mapDbError()` maps Postgres errors and never forwards
  a raw DB message). List endpoints use cursor pagination
  (`lib/api/pagination.ts`): the cursor is an opaque base64url token, never
  parse it. Creates accept an `Idempotency-Key`, scoped per user with a
  request-body hash: same key + same body replays the original result, same
  key + different body is `409`.
- **Idempotency** (`lib/notes/service.ts`): the claim, the insert and the
  stored response are one transaction. A concurrent request with the same key
  blocks on the key's unique index until the first commits (then replays it)
  or rolls back (then proceeds). There is no stale-claim window, so there is
  no expiry env var and nothing to compensate. `idempotency_keys` has no
  TTL/cleanup yet (a documented follow-up, not a correctness bug).

### Adding a new API resource

1. `lib/db/schema.ts`: the table (with `user_id` FK, CHECK/UNIQUE constraints),
   then `pnpm db:generate` and commit the new `drizzle/NNNN_*.sql` + meta.
2. `lib/<domain>/schemas.ts`: zod shapes, `registry.register(...)` each one.
3. `lib/<domain>/service.ts`: the logic. Signature `(db: Db, userId: string,
...)`. **Every query filters by `user_id`.**
4. `app/api/v1/<resource>/openapi.ts`: `registry.registerPath(...)` for every
   method. Required: `pnpm api:check` fails if one is missing.
5. `app/api/v1/<resource>/route.ts`: thin handler, `import './openapi'`,
   authenticate with `getAuthedUser(request)`, call the service.
6. `pnpm api:generate`, commit `openapi.json`.
7. A Server Component/Action calling the same service function.
8. Tests: a `test/db/` case for the constraints and the **negative access
   test** (B cannot touch A's row), and an `e2e/` case (API + UI).

## Per-domain file shape

```
lib/<domain>/
├── schemas.ts        # zod request/response shapes, registered into the OpenAPI registry
├── service.ts        # all logic; takes `db`, never creates one; scoped by userId
└── *.test.ts         # DB-free unit tests (pure helpers, schemas)
```

`lib/notes/` is the reference domain (the demo resource) -- copy its shape,
not its content. `lib/tokens/` is the second example.

## Data & access control

- **Access control is the service layer, and only the service layer. There is
  no RLS.** Every query is scoped by `user_id`; another user's row is
  indistinguishable from a missing one (`404`, never `403`), so ids cannot be
  probed. `test/db/access.test.ts` and `e2e/access.spec.ts` are the negative
  tests (user B cannot read or write user A's rows through the service, the
  API and the UI). A new resource is not done until it has both.
- **Auth is Better Auth**, self-hosted, tables in our database
  (`user`, `session`, `account`, `verification`; `lib/db/schema.ts`). Email +
  password, 90-day sessions (refreshed daily), password reset by email.
  Better Auth's own routes live at `/api/auth/*` (outside `/api/v1`).
- **Two ways in, one identity:** the browser uses the Better Auth session
  cookie; an agent uses `Authorization: Bearer nnt_...`, a **personal access
  token** the user creates and revokes in Settings (`/settings`, or
  `POST/GET/DELETE /api/v1/tokens`). `getAuthedUser(request)` accepts either.
  A Bearer header that does not resolve is `401` and never falls back to a
  cookie. Only the sha256 of a token is stored. Token management routes are
  **cookie-only** (`getSessionUser`): a leaked token cannot mint or revoke
  tokens.
- **Rate limits** (`RATE_LIMITS` in `lib/auth/auth.ts`, counters in the
  `rate_limit` table so every serverless instance shares them): per client IP
  and endpoint, sign-in 5/min, sign-up 5/min, password-reset request 3 per
  10 min, reset-password 5/min, everything else 100/min. Refused calls are
  `429` with `x-retry-after`. The limiter only sees requests that go through
  `/api/auth/*`, so **forms use the Better Auth client** (`lib/auth/client.ts`)
  and app code must never call `auth.api.*` from a server action (ESLint blocks
  importing `@/lib/auth/auth` under `app/` outside `app/api/auth`). The IP is
  `x-forwarded-for` (Vercel sets it); a request with no valid IP shares one
  bucket, so tests and e2e give every client its own address (`randomIp()`).
  It is a per-IP limit: a botnet spread across many IPs is not stopped by it.
- **Sign-up is an allowlist:** `AUTH_ALLOWED_EMAILS` (required in production,
  unset/empty there refuses every sign-up; open outside production). Enforced
  by `databaseHooks.user.create.before` in `lib/auth/auth.ts`.
- Password reset revokes the user's sessions **and** all their personal access
  tokens (a token outlives the password, so it must not survive a reset).
- `proxy.ts` is an optimistic redirect only (cookie present?). The real check
  is `getAuthedServerUser()` in `app/(app)/layout.tsx` and the `userId` every
  service call requires.
- `lib/db/schema.ts` + `drizzle/` hold every schema change. Migrations are
  forward-only SQL committed to git; get `up` right the first time.
  Treat any change under `drizzle/` like a production schema change: no
  destructive change without a plan for existing data. Never hand-edit an
  applied migration.
- Timestamps are `timestamptz(3)` (milliseconds) on purpose: keyset cursors
  round-trip `created_at` through a JS `Date`.
- **Driver:** `lib/db/index.ts` uses `@neondatabase/serverless` (WebSocket
  Pool, real transactions) when `DATABASE_URL` is a `*.neon.tech` URL or
  `DB_DRIVER=neon`, and `pg` otherwise. Same Drizzle code either way.
- **Email:** `lib/mail` sends through Resend when `RESEND_API_KEY` is set,
  otherwise SMTP (Mailpit in `docker-compose.yml`). Leave `RESEND_API_KEY`
  unset locally so development never emails for real.

## Rich text

- **Stored** as Tiptap/ProseMirror JSON in a nullable `jsonb` column, never
  as HTML (`notes.content`; `null` = no rich text). A CHECK only insists it is
  a JSON object; the rules live in zod. `notes.body` stays the plain-text
  field, so older API clients keep working.
- **Validated** by `richTextDocSchema` (`lib/rich-text/schemas.ts`) on every
  create and update: root `{ type: 'doc' }`, unknown keys rejected, at most
  100 000 characters of JSON and 32 levels deep (checked iteratively before
  zod recurses, so a hostile document is a 422, not a stack overflow), and
  every top-level `href`/`src` in a node or mark `attrs` is `http(s)://`, `mailto:`,
  `tel:`, `#anchor`, `?query` or a same-origin path (`safeNext()`; no `javascript:`, `data:` or
  `//host`). Node and mark _types_ are not restricted; that is
  the editor's job. Reuse the schema for any other rich text field.
- **Edited** with `components/ui/rich-text-editor.tsx` and **rendered** (on
  the server, no editor JS) with `components/ui/rich-text.tsx`, both from the
  `@ollie` registry (`npx shadcn add @ollie/<name>`, needs `OLLIE_UI_TOKEN`
  in the env; fix their bugs upstream in ui-oliversignorini, not here). The
  note form posts the editor's JSON as a hidden `content` field to
  `createNoteAction`, which validates it with `createNoteSchema` exactly as
  the API does. The UI writes no `body`; `body` stays for API clients.
- **Images** are the app's job. The note form passes no `onUploadImage`, so
  the editor shows no image button. `onUploadImage(file) => Promise<string>`
  must return a URL the app serves (the schema refuses `blob:`, which the
  editor would accept). The template ships no file storage, so an app
  that wants images supplies an upload endpoint and storage (Vercel Blob, S3)
  and should tighten `richTextDocSchema` to accept only its own image URLs.

## Commands

| Command                    | What it does                                                                |
| -------------------------- | --------------------------------------------------------------------------- |
| `pnpm install`             | Install dependencies (pnpm, frozen lockfile in CI)                          |
| `pnpm env:up` / `env:down` | Start / stop-and-delete-volumes the local Postgres + Mailpit                |
| `pnpm env:reset`           | Recreate the local services, run Drizzle migrations, seed demo user + notes |
| `pnpm dev`                 | `next dev`                                                                  |
| `pnpm lint`                | ESLint (incl. `@shadcn/lint`) + Prettier check                              |
| `pnpm typecheck`           | `tsc --noEmit`                                                              |
| `pnpm test:unit`           | Vitest, DB-free                                                             |
| `pnpm test:db`             | Vitest against local Postgres: migrations from zero, constraints, access    |
| `pnpm test:e2e`            | Playwright (start `pnpm dev` yourself first)                                |
| `pnpm design:check`        | impeccable design detector over `app` and `components`                      |
| `pnpm api:check`           | Regenerate `openapi.json` and fail on drift / unregistered routes           |
| `pnpm db:check`            | Fail if `lib/db/schema.ts` has no committed migration                       |
| `pnpm db:generate`         | `drizzle-kit generate`: new SQL migration from `lib/db/schema.ts`           |
| `pnpm db:migrate`          | Apply `drizzle/` to `DATABASE_URL` (local or Neon)                          |

**CI.** `.github/workflows/ci.yml` runs lint, typecheck and unit tests on
pushes to `main` and on every pull request. Nothing that needs a database or a
browser runs there: run `pnpm test:db`, `pnpm test:e2e`, `pnpm api:check`,
`pnpm db:check` and `pnpm build` locally before opening a PR, and commit
`pnpm-lock.yaml` with any dependency change.

**Local services.** `docker-compose.yml` runs Postgres 17 and Mailpit on the
default ports (web 3000, Postgres 5432, Mailpit SMTP 1025, Mailpit UI 8025).
Copy `.env.example` to `.env.local` before the first run. Never kill processes
by image name (`taskkill /IM node.exe` and friends hit every other agent's
servers); kill by PID only.

**Demo data.** `pnpm env:reset` seeds `demo@demo.test` / `demo-password-123`
with four notes (draft, published, archived, long body). It refuses to run
against a Neon URL. e2e tests never rely on it: each test signs up its own
users.

**Auth redirects.** `lib/safe-redirect.ts`'s `safeNext()` is the only way a
`next`/`redirect` query or form value may reach `redirect()`: same-origin
relative paths only (`/foo`, never `//foo` or an absolute URL). Reuse it.

**Design system.** App code composes `components/ui` and the tokens in
`app/globals.css` (ocean palette, copied from `ui-oliversignorini`).
`@shadcn/lint` blocks restyling components through `className`, raw palette
colours, arbitrary values, inline styles and unknown classes. Put layout
classes on a wrapper `div`, not on `Card*`/`Table*` parts. If a design needs
something no variant provides, add the variant in `components/ui`
(`npx shadcn add <name>`), don't work around the lint rule. Mobile first: the
nav is a bottom tab bar under `md`, header links from `md` up.

**Motion.** `components/ui/motion-patterns.tsx` is `@ollie/motion-patterns`
(`ConfirmButton`, `IconSwap`, `MaskReveal`, `RubberBand`,
`StagedDialogContent`, `OptimisticToggle`); the note form's Add button is a
`ConfirmButton`. Before adding motion or a menu, read the ten rules at
`ui.oliversignorini.com/docs/patterns` (pulse to confirm, expand in place,
crossfade icons, stretch past the edge, mask reveal, stage the focus,
frequency of use, Fitts, Hick, Doherty's 400ms). Every animation keeps still
under `prefers-reduced-motion` (`useReducedMotion()` or `motion-reduce:`), and
the more often a control is used, the less it moves.

**PWA.** `app/manifest.ts` serves `/manifest.webmanifest`; icons are
generated by `pnpm icons:generate` into `public/icons/`. Installable, with no
service worker and no offline caching (add one per app if it needs it).

**Never**: commit to `main` directly, skip a hook, add business logic to a
route handler/Server Action/SQL instead of a `service.ts`, write a query that
is not scoped by `user_id`, add RLS or pgTAP, or kill processes by image name.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
