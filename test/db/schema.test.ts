import { eq, sql } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { accessTokens, idempotencyKeys, notes, user } from '@/lib/db/schema'
import { closeTestDb, makeUser, testDb } from './helpers'

afterAll(closeTestDb)

/** The Postgres error code a statement is rejected with. */
async function rejectedWith(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause
    return cause?.code ?? (error as { code?: string }).code ?? 'unknown'
  }
  throw new Error('expected the statement to be rejected')
}

describe('migrations from zero', () => {
  it('created every table the app and Better Auth need', async () => {
    const { rows } = await testDb().execute(
      sql`select table_name from information_schema.tables where table_schema = 'public'`
    )
    const names = rows.map((r) => r.table_name)
    for (const table of [
      'user',
      'session',
      'account',
      'verification',
      'notes',
      'idempotency_keys',
      'access_tokens',
    ]) {
      expect(names).toContain(table)
    }
  })

  it('has no row-level security: access control is the service layer', async () => {
    const { rows } = await testDb().execute(
      sql`select tablename from pg_tables where schemaname = 'public' and rowsecurity`
    )
    expect(rows).toEqual([])
  })
})

describe('constraints', () => {
  it('rejects an unknown note status', async () => {
    const db = testDb()
    const u = await makeUser(db)
    const code = await rejectedWith(
      db.insert(notes).values({ userId: u.id, title: 't', status: 'bogus' })
    )
    expect(code).toBe('23514')
  })

  it('rejects an empty or oversized title', async () => {
    const db = testDb()
    const u = await makeUser(db)
    expect(await rejectedWith(db.insert(notes).values({ userId: u.id, title: '' }))).toBe('23514')
    expect(
      await rejectedWith(db.insert(notes).values({ userId: u.id, title: 'x'.repeat(201) }))
    ).toBe('23514')
  })

  it('stores rich text content as a jsonb object, and rejects a non-object', async () => {
    const db = testDb()
    const u = await makeUser(db)
    const content = { type: 'doc' as const, content: [{ type: 'paragraph' }] }
    const [row] = await db.insert(notes).values({ userId: u.id, title: 't', content }).returning()
    expect(row.content).toEqual(content)
    const code = await rejectedWith(
      db.execute(
        sql`insert into notes (user_id, title, content) values (${u.id}, 't', '"text"'::jsonb)`
      )
    )
    expect(code).toBe('23514')
  })

  it('rejects a note for a user that does not exist', async () => {
    const code = await rejectedWith(
      testDb().insert(notes).values({ userId: 'no-such-user', title: 't' })
    )
    expect(code).toBe('23503')
  })

  it('rejects a duplicate email', async () => {
    const db = testDb()
    const u = await makeUser(db)
    const code = await rejectedWith(
      db.insert(user).values({ id: 'other-id', name: 'x', email: u.email })
    )
    expect(code).toBe('23505')
  })

  it('keeps one idempotency key per user, but lets two users reuse a key', async () => {
    const db = testDb()
    const a = await makeUser(db, 'a')
    const b = await makeUser(db, 'b')
    const row = { key: 'k1', requestHash: 'h', response: '{}' }
    await db.insert(idempotencyKeys).values({ userId: a.id, ...row })
    await db.insert(idempotencyKeys).values({ userId: b.id, ...row })
    expect(await rejectedWith(db.insert(idempotencyKeys).values({ userId: a.id, ...row }))).toBe(
      '23505'
    )
  })

  it('keeps token hashes unique', async () => {
    const db = testDb()
    const u = await makeUser(db)
    await db
      .insert(accessTokens)
      .values({ userId: u.id, name: 'a', tokenHash: `dup-${u.id}`, prefix: 'p' })
    expect(
      await rejectedWith(
        db
          .insert(accessTokens)
          .values({ userId: u.id, name: 'b', tokenHash: `dup-${u.id}`, prefix: 'p' })
      )
    ).toBe('23505')
  })

  it('deleting a user deletes their notes and tokens (no orphans)', async () => {
    const db = testDb()
    const u = await makeUser(db)
    await db.insert(notes).values({ userId: u.id, title: 'gone' })
    await db
      .insert(accessTokens)
      .values({ userId: u.id, name: 'a', tokenHash: `h-${u.id}`, prefix: 'p' })
    await db.delete(user).where(eq(user.id, u.id))
    const { rows } = await db.execute(
      sql`select (select count(*) from notes where user_id = ${u.id}) as n,
                 (select count(*) from access_tokens where user_id = ${u.id}) as t`
    )
    expect(Number(rows[0].n)).toBe(0)
    expect(Number(rows[0].t)).toBe(0)
  })
})
