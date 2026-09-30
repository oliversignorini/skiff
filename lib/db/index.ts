import { Pool as NeonPool } from '@neondatabase/serverless'
import { drizzle as drizzleNeon } from 'drizzle-orm/neon-serverless'
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from '@/lib/db/schema'

export type Db = NodePgDatabase<typeof schema>

/** `neon` when DATABASE_URL points at Neon (or DB_DRIVER=neon), `pg` otherwise.
 * Both speak the Postgres protocol and support real transactions. */
export function pickDriver(url: string, override = process.env.DB_DRIVER): 'neon' | 'pg' {
  if (override === 'neon' || override === 'pg') return override
  if (override) throw new Error(`DB_DRIVER must be "neon" or "pg", got "${override}"`)
  try {
    return new URL(url).hostname.endsWith('.neon.tech') ? 'neon' : 'pg'
  } catch {
    return 'pg'
  }
}

export function createDb(url: string): { db: Db; close: () => Promise<void> } {
  if (pickDriver(url) === 'neon') {
    const pool = new NeonPool({ connectionString: url })
    // The neon-serverless drizzle type is API-compatible for everything the
    // service layer uses (select/insert/update/delete/transaction).
    return { db: drizzleNeon(pool, { schema }) as unknown as Db, close: () => pool.end() }
  }
  const pool = new pg.Pool({ connectionString: url })
  return { db: drizzlePg(pool, { schema }), close: () => pool.end() }
}

// One pool per server instance, created on first use so importing this
// module (api:check, build) never needs a database.
const globalForDb = globalThis as unknown as { __db?: ReturnType<typeof createDb> }

/** For scripts and tests that must let the process exit. */
export async function closeDb(): Promise<void> {
  const current = globalForDb.__db
  globalForDb.__db = undefined
  await current?.close()
}

export function getDb(): Db {
  if (!globalForDb.__db) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    globalForDb.__db = createDb(url)
  }
  return globalForDb.__db.db
}
