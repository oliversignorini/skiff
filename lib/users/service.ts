import 'server-only'
import { eq, sql } from 'drizzle-orm'
import { ApiErrors } from '@/lib/api/errors'
import type { Db } from '@/lib/db'
import { user } from '@/lib/db/schema'
import type { Profile } from '@/lib/users/schemas'

export async function getProfile(db: Db, userId: string): Promise<Profile> {
  const [row] = await db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  if (!row) throw ApiErrors.notFound('User')
  return row
}

/** A real database round trip, for `GET /api/v1/health`. */
export async function pingDb(db: Db): Promise<boolean> {
  const result = await db.execute(sql`select 1 as ok`)
  return result.rows.length === 1
}
