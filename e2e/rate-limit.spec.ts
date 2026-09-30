import { request as playwrightRequest } from '@playwright/test'
import {
  BASE_URL,
  MAILPIT_URL,
  PASSWORD,
  apiSession,
  clientIpHeader,
  expect,
  test,
  uiSignUp,
  uniqueEmail,
} from './helpers'

// @baseline @rate-limit: sign-in and password reset are throttled per client
// IP through the Better Auth endpoints the forms use, so brute force and mail
// flooding are refused. The limits live in lib/auth/auth.ts (RATE_LIMITS).
const SIGN_IN_MAX = 5
const RESET_MAX = 3

async function client(ip: Record<string, string>) {
  return playwrightRequest.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { Origin: BASE_URL, ...ip },
  })
}

test.describe('@baseline @rate-limit', () => {
  test('API: the sign-in after the limit is refused, even with the right password', async () => {
    const { email, ctx } = await apiSession()
    await ctx.dispose()
    const attacker = await client(clientIpHeader())
    const signIn = (password: string) =>
      attacker.post('/api/auth/sign-in/email', { data: { email, password } })

    for (let i = 0; i < SIGN_IN_MAX; i++) {
      expect((await signIn('wrong-password-999')).status(), `attempt ${i + 1}`).toBe(401)
    }
    const refused = await signIn('wrong-password-999')
    expect(refused.status()).toBe(429)
    expect(refused.headers()['x-retry-after']).toBeTruthy()
    expect((await signIn(PASSWORD)).status()).toBe(429)

    // Another client is unaffected: the limit is per IP, not a lockout of the account.
    const owner = await client(clientIpHeader())
    expect(
      (
        await owner.post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } })
      ).status()
    ).toBe(200)
  })

  test('API: password-reset requests stop after the limit and send no more mail', async ({
    request,
  }) => {
    const { email, ctx } = await apiSession()
    await ctx.dispose()
    const flooder = await client(clientIpHeader())
    const ask = () =>
      flooder.post('/api/auth/request-password-reset', {
        data: { email, redirectTo: `${BASE_URL}/reset-password` },
      })

    for (let i = 0; i < RESET_MAX; i++) expect((await ask()).status(), `request ${i + 1}`).toBe(200)
    expect((await ask()).status()).toBe(429)

    await new Promise((r) => setTimeout(r, 1500))
    const res = await request.get(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`
    )
    const { messages } = (await res.json()) as { messages: unknown[] }
    expect(messages).toHaveLength(RESET_MAX)
  })

  test.describe('UI', () => {
    // One fixed client IP for the whole browser context.
    const ip = clientIpHeader()
    test.use({ extraHTTPHeaders: ip })

    test('the sign-in form shows a clear message once the limit is hit', async ({ page }) => {
      const email = uniqueEmail('brute')
      await uiSignUp(page, email)
      await page.getByRole('button', { name: 'Sign out' }).click()
      await expect(page).toHaveURL(/\/sign-in/)

      const attempt = async (password: string) => {
        await page.getByLabel('Email').fill(email)
        await page.getByLabel('Password', { exact: true }).fill(password)
        await page.getByRole('button', { name: 'Sign in' }).click()
      }

      // The sign-up above spent none of the sign-in budget (separate endpoint).
      for (let i = 0; i < SIGN_IN_MAX; i++) {
        await attempt('wrong-password-999')
        await expect(page.locator('form').getByRole('alert')).toContainText(/invalid/i)
      }
      await attempt('wrong-password-999')
      await expect(page.locator('form').getByRole('alert')).toContainText('Too many attempts')

      // The correct password does not get in while the limit holds.
      await attempt(PASSWORD)
      await expect(page.locator('form').getByRole('alert')).toContainText('Too many attempts')
      await expect(page).toHaveURL(/\/sign-in/)
    })
  })
})
