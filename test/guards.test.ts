import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()

describe('profile guards', () => {
  it('has no GitHub Actions workflows: CI is local (pnpm ci:local)', () => {
    expect(existsSync(join(ROOT, '.github', 'workflows'))).toBe(false)
  })

  it('has no Supabase left behind', () => {
    expect(existsSync(join(ROOT, 'supabase'))).toBe(false)
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    expect(deps.filter((d) => d.includes('supabase'))).toEqual([])
  })

  it('ships the PWA icons the manifest points at', async () => {
    const { default: manifest } = await import('@/app/manifest')
    const icons = manifest().icons ?? []
    expect(icons.length).toBeGreaterThanOrEqual(3)
    for (const icon of icons) expect(existsSync(join(ROOT, 'public', icon.src))).toBe(true)
  })

  it('commits a Drizzle SQL migration (drizzle/ is not empty)', () => {
    expect(readdirSync(join(ROOT, 'drizzle')).some((f) => f.endsWith('.sql'))).toBe(true)
  })
})
