import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createAuth, type CreateAuthOptions } from '@/lib/auth/auth'
import { user } from '@/lib/db/schema'
import { closeTestDb, randomIp, testDb } from './helpers'

afterAll(closeTestDb)

const ORIGIN = 'http://localhost:3999'

function signUp(email: string, options: CreateAuthOptions) {
  const auth = createAuth(testDb(), {
    baseURL: ORIGIN,
    secret: 'test-secret-test-secret-test-secret-1234',
    ...options,
  })
  return auth.handler(
    new Request(`${ORIGIN}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: ORIGIN,
        'x-forwarded-for': randomIp(),
      },
      body: JSON.stringify({ name: 'T', email, password: 'a-long-password-123' }),
    })
  )
}

const rows = (email: string) =>
  testDb().select().from(user).where(eq(user.email, email.toLowerCase()))
const unique = (label: string) => `${label}-${crypto.randomUUID()}@example.test`

describe('sign-up allowlist', () => {
  it('lets an allowed email sign up', async () => {
    const email = unique('ok')
    const res = await signUp(email, { allowedEmails: [email] })
    expect(res.status).toBe(200)
    expect(await rows(email)).toHaveLength(1)
  })

  it('refuses a non-allowed email and creates no user row', async () => {
    const email = unique('nope')
    const res = await signUp(email, { allowedEmails: ['someone-else@example.test'] })
    expect(res.status).toBe(403)
    expect(((await res.json()) as { message: string }).message).toBe('Sign-up is closed')
    expect(await rows(email)).toHaveLength(0)
  })

  it('refuses everyone on an empty list (production with no allowlist)', async () => {
    const email = unique('empty')
    const res = await signUp(email, { allowedEmails: [] })
    expect(res.status).toBe(403)
    expect(await rows(email)).toHaveLength(0)
  })

  it('matches case-insensitively', async () => {
    const email = unique('case')
    const res = await signUp(email, { allowedEmails: [email.toUpperCase()] })
    expect(res.status).toBe(200)
    expect(await rows(email)).toHaveLength(1)
  })

  it('is open when allowedEmails is null (non-production default)', async () => {
    const email = unique('open')
    const res = await signUp(email, { allowedEmails: null })
    expect(res.status).toBe(200)
  })
})
