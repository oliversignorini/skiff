import { defineConfig } from 'drizzle-kit'

// `drizzle-kit generate` only reads the schema; it never connects. Migrations
// are applied by scripts/db/migrate.ts (pnpm db:migrate), local and Neon alike.
export default defineConfig({
  dialect: 'postgresql',
  schema: './lib/db/schema.ts',
  out: './drizzle',
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
})
