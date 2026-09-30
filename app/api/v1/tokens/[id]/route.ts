import { type NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth/session'
import { handleApiError } from '@/lib/api/errors'
import { getDb } from '@/lib/db'
import { revokeAccessToken } from '@/lib/tokens/service'
import { tokenParamsSchema } from '../openapi'
import './openapi'

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getSessionUser(request)
    const { id } = tokenParamsSchema.parse(await params)
    return NextResponse.json(await revokeAccessToken(getDb(), user.id, id))
  } catch (error) {
    return handleApiError(error)
  }
}
