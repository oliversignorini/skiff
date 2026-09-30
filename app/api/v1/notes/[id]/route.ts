import { type NextRequest, NextResponse } from 'next/server'
import { getAuthedUser } from '@/lib/auth/session'
import { ApiErrors, handleApiError } from '@/lib/api/errors'
import { getDb } from '@/lib/db'
import { updateNoteSchema } from '@/lib/notes/schemas'
import { deleteNote, getNote, updateNote } from '@/lib/notes/service'
import { paramsSchema } from './openapi'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Ctx) {
  try {
    const user = await getAuthedUser(request)
    const { id } = paramsSchema.parse(await params)
    return NextResponse.json(await getNote(getDb(), user.id, id))
  } catch (error) {
    return handleApiError(error)
  }
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  try {
    const user = await getAuthedUser(request)
    const { id } = paramsSchema.parse(await params)
    const json = await request.json().catch(() => {
      throw ApiErrors.validation('Body must be valid JSON.')
    })
    const patch = updateNoteSchema.parse(json)
    return NextResponse.json(await updateNote(getDb(), user.id, id, patch))
  } catch (error) {
    return handleApiError(error)
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  try {
    const user = await getAuthedUser(request)
    const { id } = paramsSchema.parse(await params)
    await deleteNote(getDb(), user.id, id)
    return new NextResponse(null, { status: 204 })
  } catch (error) {
    return handleApiError(error)
  }
}
