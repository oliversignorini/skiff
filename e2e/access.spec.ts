import { expect, test } from '@playwright/test'
import { agentContext, apiSession, createToken, uiSignIn, uiSignUp, uniqueEmail } from './helpers'

// @access-negative: user B can never read or write user A's rows, through the
// API and through the UI. The service layer scopes every query by user_id.
test.describe('@baseline @access-negative', () => {
  test('API: B cannot read, modify, delete or list the note of A', async () => {
    const { ctx: sessionA } = await apiSession()
    const agentA = await agentContext((await createToken(sessionA)).token)
    const { ctx: sessionB } = await apiSession()
    const agentB = await agentContext((await createToken(sessionB)).token)

    const created = await agentA.post('/api/v1/notes', {
      data: { title: 'A secret', body: 'for A only' },
    })
    const note = await created.json()

    // Same answer as a missing id, so ids cannot be probed.
    expect((await agentB.get(`/api/v1/notes/${note.id}`)).status()).toBe(404)
    expect(
      (await agentB.patch(`/api/v1/notes/${note.id}`, { data: { title: 'hijacked' } })).status()
    ).toBe(404)
    expect((await agentB.delete(`/api/v1/notes/${note.id}`)).status()).toBe(404)

    const listB = await (await agentB.get('/api/v1/notes?limit=100')).json()
    expect(listB.data).toEqual([])

    // B cookie session sees nothing of A either.
    expect((await sessionB.get(`/api/v1/notes/${note.id}`)).status()).toBe(404)

    // A note is exactly as it was.
    const after = await (await agentA.get(`/api/v1/notes/${note.id}`)).json()
    expect(after).toMatchObject({ title: 'A secret', body: 'for A only', status: 'draft' })
  })

  test('API: B cannot revoke the token of A, and it keeps working', async () => {
    const { ctx: sessionA } = await apiSession()
    const tokenA = await createToken(sessionA)
    const { ctx: sessionB } = await apiSession()

    expect((await sessionB.delete(`/api/v1/tokens/${tokenA.id}`)).status()).toBe(404)
    expect((await (await sessionB.get('/api/v1/tokens')).json()).data).toEqual([])

    const agentA = await agentContext(tokenA.token)
    expect((await agentA.get('/api/v1/me')).ok()).toBeTruthy()
  })

  test('API: the same Idempotency-Key from two users creates two separate notes', async () => {
    const { ctx: sessionA } = await apiSession()
    const { ctx: sessionB } = await apiSession()
    const headers = { 'Idempotency-Key': `shared-${Date.now()}` }

    const a = await (await sessionA.post('/api/v1/notes', { headers, data: { title: 'x' } })).json()
    const b = await (await sessionB.post('/api/v1/notes', { headers, data: { title: 'x' } })).json()
    expect(b.id).not.toBe(a.id)
    expect(b.user_id).not.toBe(a.user_id)
  })

  test('UI: B cannot see the note of A in the list or open it by id', async ({ page }) => {
    const { ctx: sessionA } = await apiSession()
    const title = `A private ${Date.now()}`
    const note = await (await sessionA.post('/api/v1/notes', { data: { title } })).json()

    const emailB = uniqueEmail('uib')
    await uiSignUp(page, emailB)
    // Assert the list rendered before asserting absence, or "not visible"
    // passes vacuously while the page is still loading.
    await expect(page.getByTestId('notes-list')).toBeVisible()
    await expect(page.getByText(title)).not.toBeVisible()

    const response = await page.goto(`/notes/${note.id}`)
    expect(response?.status()).toBe(404)
    await expect(page.getByText(title)).not.toBeVisible()
  })

  test('UI: A sees their own note and B, signing in on the same browser, does not', async ({
    page,
  }) => {
    const emailA = uniqueEmail('uia')
    await uiSignUp(page, emailA)
    const title = `mine ${Date.now()}`
    await page.getByLabel('Title').fill(title)
    await page.getByRole('button', { name: 'Add note' }).click()
    await expect(page.getByText(title)).toBeVisible()
    await page.getByRole('button', { name: 'Sign out' }).click()

    const { email: emailB } = await apiSession()
    await uiSignIn(page, emailB)
    await expect(page).toHaveURL(/\/notes/)
    await expect(page.getByTestId('notes-list')).toBeVisible()
    await expect(page.getByText(title)).not.toBeVisible()
  })

  test('UI: B cannot see the tokens of A in settings', async ({ page }) => {
    const { ctx: sessionA } = await apiSession()
    const tokenA = await createToken(sessionA, 'A only token')

    await uiSignUp(page, uniqueEmail('uis'))
    await page.goto('/settings')
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    await expect(page.getByText('A only token')).not.toBeVisible()
    await expect(page.getByText(tokenA.prefix)).not.toBeVisible()
  })
})
