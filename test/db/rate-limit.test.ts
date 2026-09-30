import { sql } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createAuth, RATE_LIMITS } from '@/lib/auth/auth'
import type { Mail } from '@/lib/mail'
import { closeTestDb, randomIp, testDb } from './helpers'

afterAll(closeTestDb)

const ORIGIN = 'http://localhost:3999'

function harness() {
  const mails: Mail[] = []
  const auth = createAuth(testDb(), {
    baseURL: ORIGIN,
    secret: 'test-secret-test-secret-test-secret-1234',
    sendMail: async (mail) => {
      mails.push(mail)
    },
  })
  const ip = randomIp()
  const post = (path: string, body: unknown, clientIp = ip) =>
    auth.handler(
      new Request(`${ORIGIN}/api/auth${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          'x-forwarded-for': clientIp,
        },
        body: JSON.stringify(body),
      })
    )
  return { mails, post, ip }
}

async function signUpOnce(post: ReturnType<typeof harness>['post'], email: string) {
  // A separate IP so this setup step never spends the limit under test.
  const res = await post(
    '/sign-up/email',
    { name: 'rl', email, password: 'right-password-123' },
    randomIp()
  )
  expect(res.status).toBe(200)
}

describe('rate limits on the auth endpoints', () => {
  it('refuses the sign-in attempt after the limit, per IP', async () => {
    const { post, ip } = harness()
    const email = `rl-${crypto.randomUUID()}@example.test`
    await signUpOnce(post, email)

    const attempt = (clientIp = ip) =>
      post('/sign-in/email', { email, password: 'wrong-password-999' }, clientIp)

    for (let i = 0; i < RATE_LIMITS.signIn.max; i++) {
      expect((await attempt()).status, `attempt ${i + 1} is inside the window`).toBe(401)
    }
    const refused = await attempt()
    expect(refused.status).toBe(429)
    expect(refused.headers.get('x-retry-after')).toBeTruthy()

    // The right password from the same IP is refused too: brute force gets no oracle.
    const correct = await post('/sign-in/email', { email, password: 'right-password-123' }, ip)
    expect(correct.status).toBe(429)

    // Another client is unaffected.
    const other = await attempt(randomIp())
    expect(other.status).toBe(401)
  })

  it('stops password-reset mail flooding after the limit', async () => {
    const { post, ip, mails } = harness()
    const email = `flood-${crypto.randomUUID()}@example.test`
    await signUpOnce(post, email)
    const request = () =>
      post('/request-password-reset', { email, redirectTo: `${ORIGIN}/reset-password` }, ip)

    for (let i = 0; i < RATE_LIMITS.passwordReset.max; i++) {
      expect((await request()).status, `request ${i + 1}`).toBe(200)
    }
    const refused = await request()
    expect(refused.status).toBe(429)
    // Better Auth sends the mail without awaiting it; give any straggler time to land.
    await new Promise((r) => setTimeout(r, 300))
    expect(mails.filter((m) => m.to === email)).toHaveLength(RATE_LIMITS.passwordReset.max)
  })

  it('limits sign-up and reset-password too', async () => {
    const { post, ip } = harness()
    for (let i = 0; i < RATE_LIMITS.signUp.max; i++) {
      const res = await post(
        '/sign-up/email',
        {
          name: 'x',
          email: `su-${crypto.randomUUID()}@example.test`,
          password: 'right-password-123',
        },
        ip
      )
      expect(res.status).toBe(200)
    }
    const refused = await post(
      '/sign-up/email',
      {
        name: 'x',
        email: `su-${crypto.randomUUID()}@example.test`,
        password: 'right-password-123',
      },
      ip
    )
    expect(refused.status).toBe(429)

    const { post: post2, ip: ip2 } = harness()
    for (let i = 0; i < RATE_LIMITS.resetPassword.max; i++) {
      expect(
        (await post2('/reset-password', { newPassword: 'whatever-123', token: 'bad' }, ip2)).status
      ).toBe(400)
    }
    expect(
      (await post2('/reset-password', { newPassword: 'whatever-123', token: 'bad' }, ip2)).status
    ).toBe(429)
  })

  it('keeps the counters in the database, so every serverless instance shares them', async () => {
    const { post, ip } = harness()
    const count = async () =>
      (await testDb().execute(sql`select count(*)::int as n from rate_limit`)).rows[0].n as number

    const before = await count()
    await post(
      '/sign-in/email',
      { email: 'nobody@example.test', password: 'wrong-password-999' },
      ip
    )
    expect(await count()).toBe(before + 1)

    // A second auth instance (another serverless function) sees the same counter.
    const other = createAuth(testDb(), {
      baseURL: ORIGIN,
      secret: 'test-secret-test-secret-test-secret-1234',
    })
    for (let i = 1; i < RATE_LIMITS.signIn.max; i++) {
      await post(
        '/sign-in/email',
        { email: 'nobody@example.test', password: 'wrong-password-999' },
        ip
      )
    }
    const res = await other.handler(
      new Request(`${ORIGIN}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': ip },
        body: JSON.stringify({ email: 'nobody@example.test', password: 'wrong-password-999' }),
      })
    )
    expect(res.status).toBe(429)
  })
})
