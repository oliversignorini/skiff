import { type NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth/session'
import { ApiErrors, handleApiError } from '@/lib/api/errors'
import { getDb } from '@/lib/db'
import { createAccessTokenSchema } from '@/lib/tokens/schemas'
import { createAccessToken, listAccessTokens } from '@/lib/tokens/service'
import './openapi'

export async function GET(request: NextRequest) {
  try {
    const user = await getSessionUser(request)
    return NextResponse.json({ data: await listAccessTokens(getDb(), user.id) })
  } catch (error) {
    return handleApiError(error)
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getSessionUser(request)
    const json = await request.json().catch(() => {
      throw ApiErrors.validation('Body must be valid JSON.')
    })
    const input = createAccessTokenSchema.parse(json)
    return NextResponse.json(await createAccessToken(getDb(), user.id, input), { status: 201 })
  } catch (error) {
    return handleApiError(error)
  }
}
