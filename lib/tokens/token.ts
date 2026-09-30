import { createHash, randomBytes } from 'node:crypto'

export const TOKEN_PREFIX = 'nnt_'

/** A new personal access token secret. 256 bits of randomness, so a plain
 * sha256 (not a slow hash) is the right thing to store: there is nothing to
 * brute-force. */
export function generateToken(): { secret: string; hash: string; prefix: string } {
  const secret = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
  return { secret, hash: hashToken(secret), prefix: secret.slice(0, 12) }
}

export function hashToken(secret: string): string {
  return createHash('sha256').update(secret).digest('hex')
}

export function looksLikeToken(value: string): boolean {
  return value.startsWith(TOKEN_PREFIX)
}
