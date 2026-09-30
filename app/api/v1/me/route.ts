import { NextResponse, type NextRequest } from 'next/server'
import { getAuthedUser } from '@/lib/auth/session'
import { handleApiError } from '@/lib/api/errors'
import { getDb } from '@/lib/db'
import { getProfile } from '@/lib/users/service'
import './openapi'

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthedUser(request)
    return NextResponse.json(await getProfile(getDb(), user.id))
  } catch (error) {
    return handleApiError(error)
  }
}
