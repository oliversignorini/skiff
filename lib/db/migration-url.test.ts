import { describe, expect, it } from 'vitest'
import { resolveMigrationUrl } from '@/lib/db/migration-url'

const LOCAL = 'postgres://postgres:postgres@127.0.0.1:5832/app'
const DIRECT = 'postgres://u:p@ep-cool-1234.eu-central-1.aws.neon.tech/app?sslmode=require'
const POOLED = 'postgres://u:p@ep-cool-1234-pooler.eu-central-1.aws.neon.tech/app?sslmode=require'

describe('resolveMigrationUrl', () => {
  it('uses DATABASE_URL for local Postgres', () => {
    expect(resolveMigrationUrl({ DATABASE_URL: LOCAL })).toBe(LOCAL)
  })

  it('prefers DATABASE_URL_UNPOOLED over DATABASE_URL', () => {
    expect(resolveMigrationUrl({ DATABASE_URL: POOLED, DATABASE_URL_UNPOOLED: DIRECT })).toBe(
      DIRECT
    )
  })

  it('refuses a pooled host, naming the fix', () => {
    expect(() => resolveMigrationUrl({ DATABASE_URL: POOLED })).toThrow(
      /-pooler[\s\S]*DATABASE_URL_UNPOOLED/
    )
    expect(() => resolveMigrationUrl({ DATABASE_URL_UNPOOLED: POOLED })).toThrow(/-pooler/)
  })

  it('refuses a missing URL', () => {
    expect(() => resolveMigrationUrl({})).toThrow(/DATABASE_URL/)
    expect(() => resolveMigrationUrl({ DATABASE_URL: '  ' })).toThrow(/DATABASE_URL/)
  })

  it('refuses a URL it cannot parse instead of guessing', () => {
    expect(() => resolveMigrationUrl({ DATABASE_URL: 'not a url' })).toThrow(/not a valid/)
  })
})
