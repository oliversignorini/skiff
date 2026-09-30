// Applies the committed Drizzle SQL migrations in drizzle/ to DATABASE_URL.
// The same command runs against the slot's local Postgres and against Neon:
//   pnpm db:migrate
// For Neon use the DIRECT (non-pooled) connection string; see README.
import { existsSync } from 'node:fs'
import { migrate as migrateNeon } from 'drizzle-orm/neon-serverless/migrator'
import { migrate as migratePg } from 'drizzle-orm/node-postgres/migrator'
import { createDb, pickDriver } from '../../lib/db'

if (!process.env.DATABASE_URL && existsSync('.env.local')) process.loadEnvFile('.env.local')

const url = process.env.DATABASE_URL
if (!url) {
  console.error('db:migrate: DATABASE_URL is not set')
  process.exit(1)
}

async function main(databaseUrl: string) {
  const { db, close } = createDb(databaseUrl)
  try {
    const migrationsFolder = 'drizzle'
    if (pickDriver(databaseUrl) === 'neon') {
      await migrateNeon(db as unknown as Parameters<typeof migrateNeon>[0], { migrationsFolder })
    } else {
      await migratePg(db, { migrationsFolder })
    }
    console.log(`db:migrate: applied migrations (${pickDriver(databaseUrl)} driver)`)
  } finally {
    await close()
  }
}

main(url).catch((error) => {
  console.error('db:migrate failed', error)
  process.exit(1)
})
