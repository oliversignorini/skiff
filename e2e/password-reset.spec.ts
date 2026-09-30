import { expect, test } from '@playwright/test'
import { apiSession, firstLink, latestMessageTo, uiSignIn, uniqueEmail } from './helpers'

const NEW_PASSWORD = 'brand-new-password-456'

// @baseline: request a reset, read the real link out of Mailpit, follow it,
// set a new password, and sign in with it.
test('@baseline password reset by email lands in Mailpit and works', async ({ page, request }) => {
  const email = uniqueEmail('reset')
  await (await apiSession(email)).ctx.dispose()

  await page.goto('/forgot-password')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByText('a reset link is on its way')).toBeVisible()

  const message = await latestMessageTo(request, email)
  expect(message.Subject).toBe('Reset your password')

  await page.goto(firstLink(message.Text || message.HTML))
  await expect(page).toHaveURL(/\/reset-password\?token=/)
  await page.getByLabel('New password').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Update password' }).click()
  await expect(page).toHaveURL(/\/sign-in\?reset=1/)

  await uiSignIn(page, email, NEW_PASSWORD)
  await expect(page).toHaveURL(/\/notes/)
})

test('@baseline the reset request does not reveal whether an account exists', async ({ page }) => {
  await page.goto('/forgot-password')
  await page.getByLabel('Email').fill(uniqueEmail('nobody'))
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByText('a reset link is on its way')).toBeVisible()
})

test('@baseline a bad reset token is refused', async ({ page }) => {
  await page.goto('/reset-password?token=not-a-real-token')
  await page.getByLabel('New password').fill(NEW_PASSWORD)
  await page.getByRole('button', { name: 'Update password' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/\/reset-password/)
})
