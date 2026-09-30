import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createAuth } from '@/lib/auth/auth'
import { session, user } from '@/lib/db/schema'
import type { Mail } from '@/lib/mail'
import {
  authenticateAccessToken,
  createAccessToken,
  listAccessTokens,
  revokeAccessToken,
  revokeAllAccessTokens,
} from '@/lib/tokens/service'
import { closeTestDb, makeUser, randomIp, testDb } from './helpers'

afterAll(closeTestDb)

const ORIGIN = 'http://localhost:3999'
const PASSWORD = 'first-password-123'

function harness() {
  const mails: Mail[] = []
  const auth = createAuth(testDb(), {
    baseURL: ORIGIN,
    secret: 'test-secret-test-secret-test-secret-1234',
    sendMail: async (mail) => {
      mails.push(mail)
    },
  })
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    auth.handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          'x-forwarded-for': randomIp(),
          ...headers,
        },
        body: JSON.stringify(body),
      })
    )
  return { auth, mails, post }
}

async function signUp(post: ReturnType<typeof harness>['post'], label: string) {
  const email = `${label}-${crypto.randomUUID()}@example.test`
  const res = await post('/sign-up/email', { name: label, email, password: PASSWORD })
  expect(res.status).toBe(200)
  const [row] = await testDb().select().from(user).where(eq(user.email, email))
  return { email, id: row.id }
}

describe('revokeAllAccessTokens', () => {
  it('revokes every live token of that user and no one else', async () => {
    const db = testDb()
    const a = await makeUser(db, 'a')
    const b = await makeUser(db, 'b')
    const a1 = await createAccessToken(db, a.id, { name: 'one' })
    const a2 = await createAccessToken(db, a.id, { name: 'two' })
    const b1 = await createAccessToken(db, b.id, { name: 'other user' })
    const alreadyRevoked = await revokeAccessToken(db, a.id, a2.id)

    await revokeAllAccessTokens(db, a.id)

    expect(await authenticateAccessToken(db, a1.token)).toBeNull()
    expect(await authenticateAccessToken(db, a2.token)).toBeNull()
    expect((await authenticateAccessToken(db, b1.token))?.id).toBe(b.id)
    // A token that was already revoked keeps its original revocation time.
    const listed = await listAccessTokens(db, a.id)
    expect(listed.find((t) => t.id === a2.id)?.revoked_at).toBe(alreadyRevoked.revoked_at)
    expect(listed.every((t) => t.revoked_at)).toBe(true)
  })
})

describe('password reset', () => {
  it('revokes the sessions AND every personal access token of the user', async () => {
    const { post, mails } = harness()
    const db = testDb()
    const victim = await signUp(post, 'victim')
    const bystander = await signUp(post, 'bystander')
    const token = await createAccessToken(db, victim.id, { name: 'agent' })
    const bystanderToken = await createAccessToken(db, bystander.id, { name: 'agent' })
    expect((await authenticateAccessToken(db, token.token))?.id).toBe(victim.id)
    expect(await db.select().from(session).where(eq(session.userId, victim.id))).not.toHaveLength(0)

    // Someone who knows the token holds a working credential; the owner
    // resets the password because it may be compromised.
    const request = await post('/request-password-reset', {
      email: victim.email,
      redirectTo: `${ORIGIN}/reset-password`,
    })
    expect(request.status).toBe(200)
    const resetUrl = mails.find((m) => m.to === victim.email)?.text.match(/https?:\/\/\S+/)?.[0]
    const resetToken = resetUrl?.match(/reset-password\/([^?]+)/)?.[1]
    expect(resetToken).toBeTruthy()

    const reset = await post('/reset-password', {
      newPassword: 'second-password-456',
      token: resetToken,
    })
    expect(reset.status, await reset.clone().text()).toBe(200)

    expect(await authenticateAccessToken(db, token.token)).toBeNull()
    expect(await db.select().from(session).where(eq(session.userId, victim.id))).toHaveLength(0)
    // Nobody else is affected.
    expect((await authenticateAccessToken(db, bystanderToken.token))?.id).toBe(bystander.id)
  })
})
