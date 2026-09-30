'use server'

import { APIError } from 'better-auth/api'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { getAuth } from '@/lib/auth/auth'
import { safeNext } from '@/lib/safe-redirect'

export type AuthState = { error?: string; sent?: boolean } | undefined

const emailSchema = z.email('Enter a valid email.')
const passwordSchema = z.string().min(8, 'Password must be at least 8 characters.')

function message(error: unknown): string {
  return error instanceof APIError ? error.message : 'Something went wrong. Try again.'
}

export async function signUp(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = z
    .object({
      name: z.string().trim().min(1, 'Enter your name.').max(100),
      email: emailSchema,
      password: passwordSchema,
    })
    .safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0]?.message }

  try {
    await getAuth().api.signUpEmail({ body: parsed.data })
  } catch (error) {
    return { error: message(error) }
  }
  redirect('/notes')
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = z
    .object({ email: emailSchema, password: z.string().min(1, 'Enter your password.') })
    .safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0]?.message }

  try {
    await getAuth().api.signInEmail({ body: parsed.data })
  } catch (error) {
    return { error: message(error) }
  }
  redirect(safeNext(formData.get('next')?.toString(), '/notes'))
}

export async function signOut() {
  await getAuth().api.signOut({ headers: await headers() })
  redirect('/sign-in')
}

export async function requestPasswordReset(
  _prev: AuthState,
  formData: FormData
): Promise<AuthState> {
  const parsed = emailSchema.safeParse(formData.get('email'))
  if (!parsed.success) return { error: parsed.error.issues[0]?.message }

  try {
    await getAuth().api.requestPasswordReset({
      body: {
        email: parsed.data,
        redirectTo: `${process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'}/reset-password`,
      },
    })
  } catch (error) {
    // Never reveal whether the address has an account; only surface a failure to send.
    console.error('password reset request failed', error)
  }
  return { sent: true }
}

export async function resetPassword(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = z
    .object({ token: z.string().min(1, 'This reset link is invalid.'), password: passwordSchema })
    .safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { error: parsed.error.issues[0]?.message }

  try {
    await getAuth().api.resetPassword({
      body: { newPassword: parsed.data.password, token: parsed.data.token },
    })
  } catch (error) {
    return { error: message(error) }
  }
  redirect('/sign-in?reset=1')
}
