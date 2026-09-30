// Applies the committed Drizzle SQL migrations in drizzle/ to the database.
// The same command runs against the slot's local Postgres and against Neon:
//   pnpm db:migrate
// It uses DATABASE_URL_UNPOOLED when set, else DATABASE_URL, and refuses a
// pooled ("-pooler") host: migrations need the DIRECT connection; see README.
import { existsSync } from 'node:fs'
import { migrate as migrateNeon } from 'drizzle-orm/neon-serverless/migrator'
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator'
import { createDb, pickDriver } from '../../lib/db'
import { resolveMigrationUrl } from '../../lib/db/migration-url'

if (!process.env.DATABASE_URL && !process.env.DATABASE_URL_UNPOOLED && existsSync('.env.local')) {
  process.loadEnvFile('.env.local')
}

async function main() {
  const url = resolveMigrationUrl(process.env)
  const { db, close } = createDb(url)
  try {
    const migrationsFolder = 'drizzle'
    if (pickDriver(url) === 'neon') {
      await migrateNeon(db as unknown as Parameters<typeof migrateNeon>[0], { migrationsFolder })
    } else {
      await migratePg(db, { migrationsFolder })
    }
    console.log(`db:migrate: applied migrations (${pickDriver(url)} driver)`)
  } finally {
    await close()
  }
}

main().catch((error) => {
  console.error('db:migrate failed:', error instanceof Error ? error.message : error)
  process.exit(1)
})
