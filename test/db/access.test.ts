import { afterAll, describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api/errors'
import { createNote, deleteNote, getNote, listNotes, updateNote } from '@/lib/notes/service'
import {
  authenticateAccessToken,
  createAccessToken,
  listAccessTokens,
  revokeAccessToken,
} from '@/lib/tokens/service'
import { closeTestDb, makeUser, testDb } from './helpers'

afterAll(closeTestDb)

const draft = (title: string) => ({ title, body: '', content: null, status: 'draft' as const })

async function expectStatus(promise: Promise<unknown>, status: number) {
  const error = await promise.then(
    () => undefined,
    (e) => e
  )
  expect(error).toBeInstanceOf(ApiError)
  expect((error as ApiError).status).toBe(status)
}

describe('user B can never touch user A notes (service layer)', () => {
  it('cannot read, update or delete them, and cannot see them in a list', async () => {
    const db = testDb()
    const a = await makeUser(db, 'a')
    const b = await makeUser(db, 'b')
    const note = await createNote(db, a.id, draft('A private'))

    await expectStatus(getNote(db, b.id, note.id), 404)
    await expectStatus(updateNote(db, b.id, note.id, { title: 'hijacked' }), 404)
    await expectStatus(deleteNote(db, b.id, note.id), 404)

    expect((await listNotes(db, b.id, { limit: 100 })).data).toEqual([])
    expect((await listNotes(db, b.id, { limit: 100, status: 'draft' })).data).toEqual([])

    // A note is untouched by all of the above.
    const still = await getNote(db, a.id, note.id)
    expect(still.title).toBe('A private')
    expect((await listNotes(db, a.id, { limit: 100 })).data.map((n) => n.id)).toContain(note.id)
  })

  it('cannot reach A rows with a cursor taken from A list', async () => {
    const db = testDb()
    const a = await makeUser(db, 'a')
    const b = await makeUser(db, 'b')
    for (let i = 0; i < 3; i++) await createNote(db, a.id, draft(`a${i}`))
    const first = await listNotes(db, a.id, { limit: 1 })
    expect(first.next_cursor).toBeTruthy()
    const asB = await listNotes(db, b.id, { limit: 10, cursor: first.next_cursor! })
    expect(asB.data).toEqual([])
  })

  it('scopes idempotency keys per user: B reusing the key of A creates a note of B', async () => {
    const db = testDb()
    const a = await makeUser(db, 'a')
    const b = await makeUser(db, 'b')
    const input = draft('same key')
    const noteA = await createNote(db, a.id, input, { idempotencyKey: 'shared-key' })
    const noteB = await createNote(db, b.id, input, { idempotencyKey: 'shared-key' })
    expect(noteB.id).not.toBe(noteA.id)
    expect(noteB.user_id).toBe(b.id)
  })
})

describe('idempotent create', () => {
  it('replays the original note for the same key and body', async () => {
    const db = testDb()
    const u = await makeUser(db)
    const first = await createNote(db, u.id, draft('once'), { idempotencyKey: 'k' })
    const second = await createNote(db, u.id, draft('once'), { idempotencyKey: 'k' })
    expect(second).toEqual(first)
    expect((await listNotes(db, u.id, { limit: 100 })).data).toHaveLength(1)
  })

  it('409s when the key is reused with a different body', async () => {
    const db = testDb()
    const u = await makeUser(db)
    await createNote(db, u.id, draft('one'), { idempotencyKey: 'k' })
    await expectStatus(createNote(db, u.id, draft('two'), { idempotencyKey: 'k' }), 409)
  })

  it('creates exactly one note when the same key races itself', async () => {
    const db = testDb()
    const u = await makeUser(db)
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        createNote(db, u.id, draft('race'), { idempotencyKey: 'race-key' })
      )
    )
    expect(new Set(results.map((n) => n.id)).size).toBe(1)
    expect((await listNotes(db, u.id, { limit: 100 })).data).toHaveLength(1)
  })

  it('leaves no claim behind when the create fails', async () => {
    const db = testDb()
    const u = await makeUser(db)
    const bad = { title: '', body: '', content: null, status: 'draft' as const }
    await expectStatus(createNote(db, u.id, bad, { idempotencyKey: 'k' }), 422)
    // The failed attempt rolled back its claim, so a corrected retry succeeds.
    const ok = await createNote(db, u.id, draft('fixed'), { idempotencyKey: 'k' })
    expect(ok.title).toBe('fixed')
  })
})

describe('cursor pagination', () => {
  it('visits every row exactly once, even when rows tie on created_at', async () => {
    const db = testDb()
    const u = await makeUser(db)
    const ids: string[] = []
    for (let i = 0; i < 7; i++) ids.push((await createNote(db, u.id, draft(`n${i}`))).id)

    const seen: string[] = []
    let cursor: string | undefined
    for (let guard = 0; guard < 10; guard++) {
      const page = await listNotes(db, u.id, { limit: 2, cursor })
      seen.push(...page.data.map((n) => n.id))
      if (!page.next_cursor) break
      cursor = page.next_cursor
    }
    expect(seen).toHaveLength(7)
    expect(new Set(seen).size).toBe(7)
    expect([...seen].sort()).toEqual([...ids].sort())
  })

  it('filters by status', async () => {
    const db = testDb()
    const u = await makeUser(db)
    await createNote(db, u.id, { title: 'd', body: '', content: null, status: 'draft' })
    await createNote(db, u.id, { title: 'p', body: '', content: null, status: 'published' })
    const page = await listNotes(db, u.id, { limit: 10, status: 'published' })
    expect(page.data.map((n) => n.title)).toEqual(['p'])
  })
})

describe('personal access tokens', () => {
  it('authenticates a live token to its owner and stops after revocation', async () => {
    const db = testDb()
    const u = await makeUser(db)
    const created = await createAccessToken(db, u.id, { name: 'agent' })

    expect((await authenticateAccessToken(db, created.token))?.id).toBe(u.id)
    expect(await authenticateAccessToken(db, `${created.token}x`)).toBeNull()

    await revokeAccessToken(db, u.id, created.id)
    expect(await authenticateAccessToken(db, created.token)).toBeNull()
  })

  it('never returns the secret from a list', async () => {
    const db = testDb()
    const u = await makeUser(db)
    const created = await createAccessToken(db, u.id, { name: 'agent' })
    const listed = await listAccessTokens(db, u.id)
    expect(JSON.stringify(listed)).not.toContain(created.token)
    expect(listed[0]).not.toHaveProperty('token')
  })

  it('B cannot list or revoke a token of A, and it keeps working', async () => {
    const db = testDb()
    const a = await makeUser(db, 'a')
    const b = await makeUser(db, 'b')
    const created = await createAccessToken(db, a.id, { name: 'agent' })

    expect(await listAccessTokens(db, b.id)).toEqual([])
    await expectStatus(revokeAccessToken(db, b.id, created.id), 404)
    expect((await authenticateAccessToken(db, created.token))?.id).toBe(a.id)
  })

  it('a token acts as its owner only: it cannot reach the notes of another user', async () => {
    const db = testDb()
    const a = await makeUser(db, 'a')
    const b = await makeUser(db, 'b')
    const noteA = await createNote(db, a.id, draft('A only'))
    const tokenB = await createAccessToken(db, b.id, { name: 'agent' })

    const actor = await authenticateAccessToken(db, tokenB.token)
    expect(actor?.id).toBe(b.id)
    await expectStatus(getNote(db, actor!.id, noteA.id), 404)
  })
})
