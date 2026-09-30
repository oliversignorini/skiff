import { toNextJsHandler } from 'better-auth/next-js'
import { getAuth } from '@/lib/auth/auth'

// Better Auth's own endpoints (sign-up, sign-in, sign-out, reset password...).
// Deliberately outside /api/v1: they belong to the library, not our contract.
export const GET = (request: Request) => toNextJsHandler(getAuth()).GET(request)
export const POST = (request: Request) => toNextJsHandler(getAuth()).POST(request)
