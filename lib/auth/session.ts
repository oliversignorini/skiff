import 'server-only'
import { headers } from 'next/headers'
import { ApiErrors } from '@/lib/api/errors'
import { getAuth } from '@/lib/auth/auth'
import { getDb } from '@/lib/db'
import { authenticateAccessToken } from '@/lib/tokens/service'
import { looksLikeToken } from '@/lib/tokens/token'

export type AuthedUser = { id: string; email: string; name: string }

async function sessionUser(requestHeaders: Headers): Promise<AuthedUser | null> {
  const session = await getAuth().api.getSession({ headers: requestHeaders })
  if (!session) return null
  return { id: session.user.id, email: session.user.email, name: session.user.name }
}

/** Cookie session only. Used for settings-style routes (minting and revoking
 * tokens) where a leaked personal access token must not be enough. */
export async function getSessionUser(request: Request): Promise<AuthedUser> {
  const user = await sessionUser(request.headers)
  if (!user) throw ApiErrors.unauthorized()
  return user
}

/** Every app/api/v1 route authenticates the two ways a browser and an agent
 * each need: the Better Auth session cookie, or `Authorization: Bearer
 * <personal access token>` with no cookies at all. A Bearer header that
 * doesn't resolve is a 401; it never falls back to a cookie. */
export async function getAuthedUser(request: Request): Promise<AuthedUser> {
  const bearer = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1]
  if (bearer) {
    if (!looksLikeToken(bearer)) throw ApiErrors.unauthorized()
    const user = await authenticateAccessToken(getDb(), bearer)
    if (!user) throw ApiErrors.unauthorized()
    return user
  }
  return getSessionUser(request)
}

/** Same contract, for Server Components / Server Actions (cookie only). */
export async function getAuthedServerUser(): Promise<AuthedUser> {
  const user = await sessionUser(await headers())
  if (!user) throw ApiErrors.unauthorized()
  return user
}
