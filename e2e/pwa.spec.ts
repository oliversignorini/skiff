import { expect, test } from '@playwright/test'
import { uiSignUp, uniqueEmail } from './helpers'

// @baseline PWA: installable manifest and icons. No service worker, no offline cache.
test('@baseline the manifest is installable and its icons resolve', async ({ page, request }) => {
  await page.goto('/sign-in')
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest'
  )

  const res = await request.get('/manifest.webmanifest')
  expect(res.status()).toBe(200)
  const manifest = await res.json()
  expect(manifest).toMatchObject({ display: 'standalone', start_url: '/notes' })
  expect(manifest.name).toBeTruthy()

  const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes)
  expect(sizes).toContain('192x192')
  expect(sizes).toContain('512x512')
  expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true)
  for (const icon of manifest.icons as { src: string; type: string }[]) {
    const iconRes = await request.get(icon.src)
    expect(iconRes.status(), icon.src).toBe(200)
    expect(iconRes.headers()['content-type']).toContain(icon.type)
  }
})

test('@baseline pages are mobile friendly: viewport, theme colour, no horizontal scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await uiSignUp(page, uniqueEmail('pwa'))
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    'content',
    /width=device-width/
  )
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1a6b8a')
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
