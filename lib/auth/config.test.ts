import { describe, expect, it } from 'vitest'
import {
  assertAuthSecret,
  buildBaseURL,
  isEmailAllowed,
  parseAllowedEmails,
  resolveAllowedEmails,
} from './config'

describe('parseAllowedEmails', () => {
  it('splits, trims, lowercases and drops blanks', () => {
    expect(parseAllowedEmails(' A@x.com, b@Y.com ,, ')).toEqual(['a@x.com', 'b@y.com'])
  })
  it('is empty for unset or blank', () => {
    expect(parseAllowedEmails(undefined)).toEqual([])
    expect(parseAllowedEmails('  ')).toEqual([])
  })
})

describe('resolveAllowedEmails', () => {
  it('is open (null) outside production when unset', () => {
    expect(resolveAllowedEmails({ NODE_ENV: 'development' })).toBeNull()
    expect(resolveAllowedEmails({ NODE_ENV: 'test', AUTH_ALLOWED_EMAILS: '' })).toBeNull()
  })
  it('fails closed (empty list) in production when unset or empty', () => {
    expect(resolveAllowedEmails({ NODE_ENV: 'production' })).toEqual([])
    expect(resolveAllowedEmails({ NODE_ENV: 'production', AUTH_ALLOWED_EMAILS: ' , ' })).toEqual([])
  })
  it('uses the list when set, in any environment', () => {
    expect(
      resolveAllowedEmails({ NODE_ENV: 'development', AUTH_ALLOWED_EMAILS: 'A@x.com' })
    ).toEqual(['a@x.com'])
  })
})

describe('isEmailAllowed', () => {
  it('null means open', () => expect(isEmailAllowed('a@x.com', null)).toBe(true))
  it('matches case-insensitively', () =>
    expect(isEmailAllowed(' A@X.com ', ['a@x.com'])).toBe(true))
  it('refuses others and everyone on an empty list', () => {
    expect(isEmailAllowed('b@x.com', ['a@x.com'])).toBe(false)
    expect(isEmailAllowed('a@x.com', [])).toBe(false)
  })
})

describe('buildBaseURL', () => {
  it('lists exact hosts: prod host, VERCEL_URL, VERCEL_BRANCH_URL', () => {
    const b = buildBaseURL({
      BETTER_AUTH_URL: 'https://app.example.com',
      VERCEL_URL: 'app-abc123.vercel.app',
      VERCEL_BRANCH_URL: 'app-git-feat.vercel.app',
    })
    expect(b.allowedHosts).toEqual([
      'app.example.com',
      'app-abc123.vercel.app',
      'app-git-feat.vercel.app',
    ])
    expect(b.fallback).toBe('https://app.example.com')
    expect(b.protocol).toBe('auto')
  })
  it('never uses a wildcard', () => {
    const b = buildBaseURL({
      BETTER_AUTH_URL: 'https://app.example.com',
      VERCEL_URL: 'x.vercel.app',
    })
    expect(b.allowedHosts.some((h) => h.includes('*'))).toBe(false)
  })
  it('locally (no VERCEL_*) is just the slot host, port included', () => {
    const b = buildBaseURL({ BETTER_AUTH_URL: 'http://localhost:3800' })
    expect(b.allowedHosts).toEqual(['localhost:3800'])
    expect(b.fallback).toBe('http://localhost:3800')
  })
  it('falls back to NEXT_PUBLIC_APP_URL and tolerates nothing set', () => {
    expect(buildBaseURL({ NEXT_PUBLIC_APP_URL: 'http://localhost:3000' }).allowedHosts).toEqual([
      'localhost:3000',
    ])
    expect(buildBaseURL({}).allowedHosts).toEqual([])
  })
})

describe('assertAuthSecret', () => {
  it('throws in production when missing or short', () => {
    expect(() => assertAuthSecret(undefined, 'production')).toThrow(/BETTER_AUTH_SECRET/)
    expect(() => assertAuthSecret('short', 'production')).toThrow(/32/)
  })
  it('accepts 32+ chars in production', () => {
    expect(() => assertAuthSecret('x'.repeat(32), 'production')).not.toThrow()
  })
  it('does not enforce outside production', () => {
    expect(() => assertAuthSecret(undefined, 'development')).not.toThrow()
    expect(() => assertAuthSecret('short', 'test')).not.toThrow()
  })
})
