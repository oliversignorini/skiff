'use client'

import { createAuthClient } from 'better-auth/react'

/** The browser's way into auth. Every call is an HTTP request to /api/auth/*,
 * which is the only path Better Auth's rate limiter sees. Do not replace this
 * with server actions calling auth.api.*: those skip the limiter. */
export const authClient = createAuthClient()

type AuthError = { status?: number; message?: string } | null | undefined

/** A message for the form, with a clear one for a rate-limit refusal. */
export function authErrorMessage(error: AuthError): string | undefined {
  if (!error) return undefined
  if (error.status === 429) return 'Too many attempts. Wait a minute and try again.'
  return error.message || 'Something went wrong. Try again.'
}
