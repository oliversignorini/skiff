import {
  expect,
  test as base,
  request as playwrightRequest,
  type APIRequestContext,
  type Page,
} from '@playwright/test'

/** A unique, valid client IP (its own IPv6 /64). The auth endpoints are rate
 * limited per client IP, and a request with no valid IP falls into one shared
 * bucket, so every test brings its own address the way a real client would
 * (Vercel sets x-forwarded-for in production). */
export function randomIp(): string {
  const group = () => Math.floor(Math.random() * 0xffff).toString(16)
  return `2001:db8:${group()}:${group()}::1`
}

export const clientIpHeader = () => ({ 'x-forwarded-for': randomIp() })

/** `test` whose browser and `request` contexts each get their own client IP. */
export const test = base.extend({
  extraHTTPHeaders: async ({}, provide) => {
    await provide(clientIpHeader())
  },
})
export { expect }

export const PASSWORD = 'e2e-password-123'
export const BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`
export const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://127.0.0.1:8025'

let counter = 0
export function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${counter++}@e2e.test`
}

export async function uiSignUp(page: Page, email: string, password = PASSWORD) {
  await page.goto('/sign-up')
  await page.getByLabel('Name').fill('E2E User')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/notes/)
}

export async function uiSignIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/sign-in')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

export async function uiSignOut(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/sign-in/)
}

/** A fresh API context that holds a Better Auth session cookie for a brand new
 * user. No browser involved: this is how an agent (or a test) signs up. */
export async function apiSession(email = uniqueEmail('api')) {
  const ctx = await playwrightRequest.newContext({
    baseURL: BASE_URL,
    // Better Auth checks the Origin of cookie-bearing writes.
    extraHTTPHeaders: { Origin: BASE_URL, ...clientIpHeader() },
  })
  const res = await ctx.post('/api/auth/sign-up/email', {
    data: { name: 'API User', email, password: PASSWORD },
  })
  expect(res.ok(), await res.text()).toBeTruthy()
  return { ctx, email }
}

/** Creates a personal access token with the session cookie. */
export async function createToken(session: APIRequestContext, name = 'e2e agent') {
  const res = await session.post('/api/v1/tokens', { data: { name } })
  expect(res.status(), await res.text()).toBe(201)
  return (await res.json()) as { id: string; token: string; name: string; prefix: string }
}

/** A cookie-less context that authenticates only with a Bearer token. */
export async function agentContext(token: string) {
  return playwrightRequest.newContext({
    baseURL: BASE_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${token}` },
  })
}

type MailpitMessage = { ID: string; Subject: string; To: { Address: string }[] }

export async function latestMessageTo(request: APIRequestContext, to: string) {
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    const res = await request.get(`${MAILPIT_URL}/api/v1/messages?limit=50`)
    const { messages } = (await res.json()) as { messages: MailpitMessage[] }
    const match = messages.find((m) => m.To?.some((t) => t.Address === to))
    if (match) {
      const full = await request.get(`${MAILPIT_URL}/api/v1/message/${match.ID}`)
      return (await full.json()) as { Subject: string; Text: string; HTML: string }
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`no Mailpit message to ${to} within 20s`)
}

export function firstLink(body: string): string {
  const match = body.match(/https?:\/\/[^\s"<)]+/)
  if (!match) throw new Error('no link found in email body')
  // An HTML body's href is &amp;-encoded between query params; Text never is.
  return match[0].replace(/&amp;/g, '&')
}
