import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import { createDb } from '../../lib/db'

const NAME = 'app_test'

function withDatabase(url: string, name: string): string {
  const u = new URL(url)
  u.pathname = `/${name}`
  return u.toString()
}

/** Creates a scratch database on the slot's Postgres and applies every
 * committed migration to it from zero. That is itself the "migrations from
 * zero" check: if any migration is broken, no test in this suite starts. */
export default async function setup() {
  const admin = process.env.TEST_ADMIN_DATABASE_URL
  if (!admin) throw new Error('TEST_ADMIN_DATABASE_URL is not set; run through `pnpm test:db`')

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
