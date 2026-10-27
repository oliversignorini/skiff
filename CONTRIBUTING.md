# Contributing

See [`AGENTS.md`](./AGENTS.md) for the service-layer and API-first conventions
this repo follows.

## Dev setup

```bash
git clone <repo-url>
cd skiff
cp .env.example .env.local
pnpm install
pnpm env:reset
pnpm dev
```

## Code standards

- No semicolons, single quotes, 2-space indentation, 100-char line width
  (enforced by `pnpm lint`, which runs ESLint + `@shadcn/lint` + Prettier).
- Path alias: `@/` (e.g. `import { cn } from 'cn'`).
- TypeScript strict mode.
- Business logic lives in `lib/<domain>/service.ts`, never in a route
  handler, Server Action, or the database. Every query is scoped by `user_id`.
- Conventional commits; branch first, never commit to `main`.

## PR checklist

CI runs the first three. The rest need a database or a browser, so run them
locally:

- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test:unit`
- [ ] `pnpm api:check` (regenerate with `pnpm api:generate` if it fails)
- [ ] `pnpm db:check`
- [ ] `pnpm test:db` (new table or query: constraints + a negative access test)
- [ ] `pnpm test:e2e`
- [ ] `pnpm design:check`
- [ ] `pnpm build`
- [ ] `pnpm-lock.yaml` committed with any dependency change
