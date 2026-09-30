import { expect, test } from '@playwright/test'
import { uiSignIn, uiSignOut, uiSignUp, uniqueEmail } from './helpers'

// @baseline @skeleton: proves every layer. Sign up -> protected layout ->
// service -> UI, then sign out, sign back in, create a note, sign out.
test('@baseline sign up, sign in, create a note, sign out', async ({ page }) => {
  const email = uniqueEmail('skeleton')

  await uiSignUp(page, email)
  await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible()
  await expect(page.getByTestId('user-email')).toHaveText(email)
  await uiSignOut(page)

  await uiSignIn(page, email)
  await expect(page).toHaveURL(/\/notes/)

  const title = `e2e note ${Date.now()}`
  await page.getByLabel('Title').fill(title)
  await page.getByRole('button', { name: 'Add note' }).click()
  await expect(page.getByText(title)).toBeVisible()

  // The note has a detail page, and its status can change from the UI.
  await page.getByText(title).click()
  await expect(page.getByTestId('note-title')).toHaveText(title)
  await page.getByRole('button', { name: 'Mark published' }).click()
  await expect(page.getByRole('button', { name: 'Mark draft' })).toBeVisible()

  await uiSignOut(page)
})

test('@baseline the protected pages send a signed-out visitor to sign in', async ({ page }) => {
  await page.goto('/notes')
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fnotes/)
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings/)
})

test('@baseline a wrong password is rejected without signing in', async ({ page }) => {
  const email = uniqueEmail('wrongpw')
  await uiSignUp(page, email)
  await uiSignOut(page)

  await uiSignIn(page, email, 'not-the-password')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/sign-in/)
})

test('@baseline mobile: the bottom nav reaches settings and back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await uiSignUp(page, uniqueEmail('mobile'))

  const nav = page.getByRole('navigation', { name: 'Primary' })
  await nav.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await nav.getByRole('link', { name: 'Notes' }).click()
  await expect(page.getByRole('heading', { name: 'Notes' })).toBeVisible()
})
