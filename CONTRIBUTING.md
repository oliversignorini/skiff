# Contributing

See [`AGENTS.md`](./AGENTS.md) for the service-layer, API-first and
software-factory conventions this repo follows.

## Dev setup

```bash
git clone <repo-url>
cd next-neon-template
pnpm bootstrap
pnpm dev:slot
```

## Code standards

- No semicolons, single quotes, 2-space indentation, 100-char line width
  (enforced by `pnpm lint`, which runs ESLint + `@shadcn/lint` + Prettier).
- Path alias: `@/` (e.g. `import { cn } from 'cn'`).
- TypeScript strict mode.
- Business logic lives in `lib/<domain>/service.ts`, never in a route
  handler, Server Action, or the database. Every query is scoped by `user_id`.

## PR checklist

`pnpm ci:local` runs all of these in order (there is no GitHub CI):

- [ ] `pnpm lint`
- [ ] `pnpm typecheck`
- [ ] `pnpm test:unit`
- [ ] `pnpm api:check` (regenerate with `pnpm api:generate` if it fails)
- [ ] `pnpm test:db` (new table or query: constraints + a negative access test)
- [ ] `pnpm e2e:baseline`
- [ ] `pnpm design:check`
- [ ] `pnpm-lock.yaml` committed with any dependency change
