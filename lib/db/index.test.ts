import { describe, expect, it } from 'vitest'
import { pickDriver } from '@/lib/db'

describe('pickDriver', () => {
  it('uses the Neon serverless driver for a Neon URL', () => {
    expect(
      pickDriver('postgres://u:p@ep-cool-1234-pooler.eu-central-1.aws.neon.tech/app', undefined)
    ).toBe('neon')
  })

  it('uses pg for local Postgres', () => {
    expect(pickDriver('postgres://postgres:postgres@127.0.0.1:5832/app', undefined)).toBe('pg')
  })

  it('lets DB_DRIVER override the URL', () => {
    expect(pickDriver('postgres://postgres:postgres@127.0.0.1:5832/app', 'neon')).toBe('neon')
    expect(pickDriver('postgres://u:p@x.neon.tech/app', 'pg')).toBe('pg')
  })

  it('rejects an unknown DB_DRIVER', () => {
    expect(() => pickDriver('postgres://x/app', 'mysql')).toThrow(/DB_DRIVER/)
  })
})
