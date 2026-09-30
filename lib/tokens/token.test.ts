import { describe, expect, it } from 'vitest'
import { generateToken, hashToken, looksLikeToken, TOKEN_PREFIX } from '@/lib/tokens/token'

describe('personal access tokens', () => {
  it('generates a prefixed, high-entropy secret whose hash is what gets stored', () => {
    const { secret, hash, prefix } = generateToken()
    expect(secret.startsWith(TOKEN_PREFIX)).toBe(true)
    expect(secret.length).toBeGreaterThan(40)
    expect(hash).toBe(hashToken(secret))
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain(secret)
    expect(secret.startsWith(prefix)).toBe(true)
  })

  it('never repeats', () => {
    const seen = new Set(Array.from({ length: 50 }, () => generateToken().secret))
    expect(seen.size).toBe(50)
  })

  it('tells a token from a JWT-looking value', () => {
    expect(looksLikeToken(generateToken().secret)).toBe(true)
    expect(looksLikeToken('eyJhbGciOi.jwt.like')).toBe(false)
  })
})
