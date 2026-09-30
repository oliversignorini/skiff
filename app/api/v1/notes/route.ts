import { type NextRequest, NextResponse } from 'next/server'
import { getAuthedUser } from '@/lib/auth/session'
import { handleApiError, ApiErrors } from '@/lib/api/errors'
import { paginationQuerySchema } from '@/lib/api/pagination'
import { getDb } from '@/lib/db'
import { idempotencyKeySchema } from '@/lib/openapi/common'
import { createNoteSchema, listNotesQuerySchema } from '@/lib/notes/schemas'
import { createNote, listNotes } from '@/lib/notes/service'
import './openapi'

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthedUser(request)
    const params = Object.fromEntries(request.nextUrl.searchParams)
    const query = { ...paginationQuerySchema.parse(params), ...listNotesQuerySchema.parse(params) }
    return NextResponse.json(await listNotes(getDb(), user.id, query))
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthedUser(request)
    const rawKey = request.headers.get('idempotency-key')
    const idempotencyKey = rawKey ? idempotencyKeySchema.parse(rawKey) : undefined
    const json = await request.json().catch(() => {
      throw ApiErrors.validation('Body must be valid JSON.')
    })
    const input = createNoteSchema.parse(json)
    const note = await createNote(getDb(), user.id, input, { idempotencyKey })
    return NextResponse.json(note, { status: 201 })
  } catch (error) {
    return handleApiError(error)
  }
}
