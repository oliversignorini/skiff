import { randomUUID } from 'node:crypto'
import { createDb, type Db } from '@/lib/db'
import { user } from '@/lib/db/schema'

let handle: ReturnType<typeof createDb> | undefined

/** A handle to the scratch database created by global-setup. */
export function testDb(): Db {
  const url = process.env.TEST_DATABASE_URL
  if (!url) throw new Error('TEST_DATABASE_URL is not set; run through `pnpm test:db`')
  handle ??= createDb(url)
  return handle.db
}

export async function closeTestDb() {
  await handle?.close()
  handle = undefined
}

export async function makeUser(db: Db, label = 'user') {
  const id = randomUUID()
  const [row] = await db
    .insert(user)
    .values({ id, name: label, email: `${label}-${id}@example.test` })
    .returning()
  return row
}

/** A unique, valid client IP (its own IPv6 /64). Better Auth rate-limits per IP
 * and puts a request with no valid IP into one shared bucket, so every test
 * that talks to the auth handler must bring its own. */
export function randomIp(): string {
  const group = () => Math.floor(Math.random() * 0xffff).toString(16)
  return `2001:db8:${group()}:${group()}::1`
}
