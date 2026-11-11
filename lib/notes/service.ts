import 'server-only'
import { createHash } from 'node:crypto'
import { and, desc, eq, lt, or, type SQL } from 'drizzle-orm'
import { ApiError, ApiErrors, mapDbError } from '@/lib/api/errors'
import { decodeCursor, encodeCursor, type Page, type PaginationQuery } from '@/lib/api/pagination'
import type { Db } from '@/lib/db'
import { idempotencyKeys, notes } from '@/lib/db/schema'
import type { CreateNoteInput, Note, NoteStatus, UpdateNoteInput } from '@/lib/notes/schemas'

/**
 * Every capability the app has lives here. Route handlers (app/api/v1/notes)
 * and the UI's Server Components / Server Actions call these same functions,
 * so the HTTP API always has parity with the UI.
 *
 * Access control is this layer, and only this layer (no RLS): every function
 * takes the acting `userId` and every query is scoped by it. A note that
 * belongs to someone else is indistinguishable from a note that doesn't
 * exist (404), so ids can't be probed. Callers authenticate; this layer
 * authorizes.
 */

type Row = typeof notes.$inferSelect

function toApi(row: Row): Note {
  return {
    id: row.id,
    user_id: row.userId,
    title: row.title,
    body: row.body,
    content: row.content,
    status: row.status as NoteStatus,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  }
}

export async function listNotes(
  db: Db,
  userId: string,
  query: PaginationQuery & { status?: NoteStatus }
): Promise<Page<Note>> {
  const conditions: (SQL | undefined)[] = [eq(notes.userId, userId)]
  if (query.status) conditions.push(eq(notes.status, query.status))
  if (query.cursor) {
    const { created_at, id } = decodeCursor(query.cursor)
    const at = new Date(created_at)
    // Keyset pagination needs a total order: created_at alone ties on rows
    // inserted in the same statement, and `<` would skip them. id breaks ties.
    conditions.push(or(lt(notes.createdAt, at), and(eq(notes.createdAt, at), lt(notes.id, id))))
  }

  const rows = await db
    .select()
    .from(notes)
    .where(and(...conditions))
    .orderBy(desc(notes.createdAt), desc(notes.id))
    .limit(query.limit + 1)

  const hasMore = rows.length > query.limit
  const page = (hasMore ? rows.slice(0, query.limit) : rows).map(toApi)
  const last = page[page.length - 1]
  return { data: page, next_cursor: hasMore && last ? encodeCursor(last) : null }
}

export async function getNote(db: Db, userId: string, id: string): Promise<Note> {
  const [row] = await db
    .select()
    .from(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, userId)))
    .limit(1)
  if (!row) throw ApiErrors.notFound('Note')
  return toApi(row)
}

function hashRequest(input: CreateNoteInput): string {
  return createHash('sha256').update(JSON.stringify(input)).digest('hex')
}

/** With an Idempotency-Key the claim, the insert and the stored response are
 * one transaction. A concurrent request with the same key blocks on the
 * key's unique index until this one commits (then replays its response) or
 * rolls back (then proceeds itself), so there is no half-claimed state to
 * reclaim, expire or compensate for. Keys are scoped per user. */
export async function createNote(
  db: Db,
  userId: string,
  input: CreateNoteInput,
  opts: { idempotencyKey?: string } = {}
): Promise<Note> {
  const key = opts.idempotencyKey
  try {
    if (!key) {
      const [row] = await db
        .insert(notes)
        .values({
          userId,
          title: input.title,
          body: input.body,
          content: input.content ?? null,
          status: input.status,
        })
        .returning()
      return toApi(row)
    }

    const requestHash = hashRequest(input)
    return await db.transaction(async (tx) => {
      const claimed = await tx
        .insert(idempotencyKeys)
        .values({ userId, key, requestHash, response: '' })
        .onConflictDoNothing()
        .returning({ key: idempotencyKeys.key })

      if (claimed.length === 0) {
        const [existing] = await tx
          .select()
          .from(idempotencyKeys)
          .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)))
          .limit(1)
        if (!existing)
          throw ApiErrors.conflict('A request with this Idempotency-Key just failed; retry.')
        if (existing.requestHash !== requestHash) {
          throw ApiErrors.conflict(
            'This Idempotency-Key was already used with a different request body.'
          )
        }
        return JSON.parse(existing.response) as Note
      }

      const [row] = await tx
        .insert(notes)
        .values({
          userId,
          title: input.title,
          body: input.body,
          content: input.content ?? null,
          status: input.status,
        })
        .returning()
      const note = toApi(row)
      await tx
        .update(idempotencyKeys)
        .set({ response: JSON.stringify(note) })
        .where(and(eq(idempotencyKeys.userId, userId), eq(idempotencyKeys.key, key)))
      return note
    })
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw mapDbError(error as Error)
  }
}

export async function updateNote(
  db: Db,
  userId: string,
  id: string,
  patch: UpdateNoteInput
): Promise<Note> {
  try {
    const [row] = await db
      .update(notes)
      .set({ ...patch, updatedAt: new Date() })
      .where(and(eq(notes.id, id), eq(notes.userId, userId)))
      .returning()
    if (!row) throw ApiErrors.notFound('Note')
    return toApi(row)
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw mapDbError(error as Error)
  }
}

export async function deleteNote(db: Db, userId: string, id: string): Promise<void> {
  const rows = await db
    .delete(notes)
    .where(and(eq(notes.id, id), eq(notes.userId, userId)))
    .returning({ id: notes.id })
  if (rows.length === 0) throw ApiErrors.notFound('Note')
}
