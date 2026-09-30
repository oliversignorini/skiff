import 'server-only'
import { and, desc, eq, isNull, or, lt, sql } from 'drizzle-orm'
import { ApiErrors, mapDbError } from '@/lib/api/errors'
import type { Db } from '@/lib/db'
import { accessTokens, user } from '@/lib/db/schema'
import { generateToken, hashToken } from '@/lib/tokens/token'
import type { AccessToken, CreateAccessTokenInput, CreatedAccessToken } from '@/lib/tokens/schemas'

/** Personal access tokens. Every query is scoped by user_id: a user can list
 * and revoke only their own tokens. */

type Row = typeof accessTokens.$inferSelect

function toApi(row: Row): AccessToken {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    created_at: row.createdAt.toISOString(),
    last_used_at: row.lastUsedAt?.toISOString() ?? null,
    revoked_at: row.revokedAt?.toISOString() ?? null,
  }
}

export async function createAccessToken(
  db: Db,
  userId: string,
  input: CreateAccessTokenInput
): Promise<CreatedAccessToken> {
  const { secret, hash, prefix } = generateToken()
  try {
    const [row] = await db
      .insert(accessTokens)
      .values({ userId, name: input.name, tokenHash: hash, prefix })
      .returning()
    return { ...toApi(row), token: secret }
  } catch (error) {
    throw mapDbError(error as Error)
  }
}

export async function listAccessTokens(db: Db, userId: string): Promise<AccessToken[]> {
  const rows = await db
    .select()
    .from(accessTokens)
    .where(eq(accessTokens.userId, userId))
    .orderBy(desc(accessTokens.createdAt), desc(accessTokens.id))
  return rows.map(toApi)
}

/** Revokes one of the caller's tokens. Someone else's token id looks exactly
 * like a missing one (404), so ids can't be probed. */
export async function revokeAccessToken(db: Db, userId: string, id: string): Promise<AccessToken> {
  const [row] = await db
    .update(accessTokens)
    .set({ revokedAt: sql`coalesce(${accessTokens.revokedAt}, now())` })
    .where(and(eq(accessTokens.id, id), eq(accessTokens.userId, userId)))
    .returning()
  if (!row) throw ApiErrors.notFound('Token')
  return toApi(row)
}

/** Revokes every live token of one user (already-revoked ones keep their
 * original revocation time). Used when the password is reset: a token is a
 * credential that outlives the password, so a reset that only killed sessions
 * would leave a compromised account reachable. */
export async function revokeAllAccessTokens(db: Db, userId: string): Promise<void> {
  await db
    .update(accessTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(accessTokens.userId, userId), isNull(accessTokens.revokedAt)))
}

/** Resolves a Bearer secret to its owner, or null if unknown/revoked. */
export async function authenticateAccessToken(
  db: Db,
  secret: string
): Promise<{ id: string; email: string; name: string } | null> {
  const [row] = await db
    .select({ tokenId: accessTokens.id, id: user.id, email: user.email, name: user.name })
    .from(accessTokens)
    .innerJoin(user, eq(user.id, accessTokens.userId))
    .where(and(eq(accessTokens.tokenHash, hashToken(secret)), isNull(accessTokens.revokedAt)))
    .limit(1)
  if (!row) return null

  // Touch last_used_at at most once a minute so reads don't become writes.
  await db
    .update(accessTokens)
    .set({ lastUsedAt: sql`now()` })
    .where(
      and(
        eq(accessTokens.id, row.tokenId),
        or(
          isNull(accessTokens.lastUsedAt),
          lt(accessTokens.lastUsedAt, sql`now() - interval '1 minute'`)
        )
      )
    )
  return { id: row.id, email: row.email, name: row.name }
}
