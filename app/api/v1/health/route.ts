import { NextResponse } from 'next/server'
import { getDb } from '@/lib/db'
import { pingDb } from '@/lib/users/service'
import './openapi'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    if (await pingDb(getDb())) return NextResponse.json({ ok: true, db: true })
  } catch (error) {
    console.error('health check failed', error)
  }
  return NextResponse.json(
    { error: { code: 'unavailable', message: 'Database unavailable.' } },
    { status: 503 }
  )
}
