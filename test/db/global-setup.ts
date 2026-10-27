import { existsSync } from 'node:fs'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import { createDb } from '../../lib/db'

const NAME = 'app_test'

function withDatabase(url: string, name: string): string {
  const u = new URL(url)
  u.pathname = `/${name}`
  return u.toString()
}

/** The maintenance database on the same server as DATABASE_URL: the scratch
 * database is created from there. TEST_ADMIN_DATABASE_URL overrides it. */
function adminUrl(): string {
  if (process.env.TEST_ADMIN_DATABASE_URL) return process.env.TEST_ADMIN_DATABASE_URL
  if (!process.env.DATABASE_URL && existsSync('.env.local')) process.loadEnvFile('.env.local')
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error('neither TEST_ADMIN_DATABASE_URL nor DATABASE_URL is set (see .env.example)')
  }
  if (url.includes('.neon.tech')) {
    throw new Error('refusing to run test:db against Neon; point DATABASE_URL at local Postgres')
  }
  return withDatabase(url, 'postgres')
}

/** Creates a scratch database on the local Postgres and applies every
 * committed migration to it from zero. That is itself the "migrations from
 * zero" check: if any migration is broken, no test in this suite starts. */
export default async function setup() {
  const admin = adminUrl()

  const client = new pg.Client({ connectionString: admin })
  await client.connect()
  await client.query(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`)
  await client.query(`CREATE DATABASE ${NAME}`)

  const url = withDatabase(admin, NAME)
  process.env.TEST_DATABASE_URL = url
  const { db, close } = createDb(url)
  await migrate(db, { migrationsFolder: 'drizzle' })
  await close()

  return async () => {
    await client.query(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`)
    await client.end()
  }
}
