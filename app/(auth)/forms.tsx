'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { authClient, authErrorMessage } from '@/lib/auth/client'
import { safeNext } from '@/lib/safe-redirect'

// Every submit goes through the Better Auth client (HTTP to /api/auth/*), so
// the rate limiter applies. See lib/auth/client.ts.

type Outcome = { error?: string; sent?: boolean }
type Submit = (data: FormData) => Promise<Outcome | undefined>

const emailSchema = z.email('Enter a valid email.')
const passwordSchema = z.string().min(8, 'Password must be at least 8 characters.')
const text = (data: FormData, name: string) => String(data.get(name) ?? '')
const firstIssue = (error: z.ZodError) => error.issues[0]?.message

function Field({
  id,
  label,
  type = 'text',
  autoComplete,
}: {
  id: string
  label: string
  type?: string
  autoComplete?: string
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} name={id} type={type} autoComplete={autoComplete} required />
    </div>
  )
}

function Shell({
  title,
  description,
  onSubmit,
  submit,
  pendingLabel,
  children,
  footer,
  notice,
}: {
  title: string
  description: string
  onSubmit: Submit
  submit: string
  pendingLabel: string
  children: React.ReactNode
  footer?: React.ReactNode
  notice?: (result: Outcome) => React.ReactNode
}) {
  const [result, setResult] = useState<Outcome>({})
  const [pending, setPending] = useState(false)

  async function handle(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setPending(true)
    setResult({})
    try {
      setResult((await onSubmit(data)) ?? {})
    } catch {
      setResult({ error: 'Something went wrong. Try again.' })
    } finally {
      setPending(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handle} className="flex flex-col gap-4">
          {children}
          {result.error ? (
            <p role="alert" className="text-sm text-destructive">
              {result.error}
            </p>
          ) : null}
          {notice?.(result)}
          <Button type="submit" disabled={pending}>
            {pending ? pendingLabel : submit}
          </Button>
          {footer}
        </form>
      </CardContent>
    </Card>
  )
}

export function SignInForm({ next, reset }: { next?: string; reset?: boolean }) {
  const router = useRouter()
  const onSubmit: Submit = async (data) => {
    const parsed = z
      .object({ email: emailSchema, password: z.string().min(1, 'Enter your password.') })
      .safeParse({ email: text(data, 'email'), password: text(data, 'password') })
    if (!parsed.success) return { error: firstIssue(parsed.error) }

    const { error } = await authClient.signIn.email(parsed.data)
    if (error) return { error: authErrorMessage(error) }
    router.push(safeNext(next, '/notes'))
    router.refresh()
  }

  return (
    <Shell
      title="Sign in"
      description={reset ? 'Password updated. Sign in with the new one.' : 'Welcome back.'}
      onSubmit={onSubmit}
      submit="Sign in"
      pendingLabel="Signing in…"
      footer={
        <div className="flex justify-between text-sm">
          <Link href="/forgot-password" className="text-primary">
            Forgot password?
          </Link>
          <Link href="/sign-up" className="text-primary">
            Create account
          </Link>
        </div>
      }
    >
      <Field id="email" label="Email" type="email" autoComplete="email" />
      <Field id="password" label="Password" type="password" autoComplete="current-password" />
    </Shell>
  )
}

export function SignUpForm() {
  const router = useRouter()
  const onSubmit: Submit = async (data) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1, 'Enter your name.').max(100),
        email: emailSchema,
        password: passwordSchema,
      })
      .safeParse({
        name: text(data, 'name'),
        email: text(data, 'email'),
        password: text(data, 'password'),
      })
    if (!parsed.success) return { error: firstIssue(parsed.error) }

    const { error } = await authClient.signUp.email(parsed.data)
    if (error?.status === 403) return { error: 'Sign-up is closed. This app is invite-only.' }
    if (error) return { error: authErrorMessage(error) }
    router.push('/notes')
    router.refresh()
  }

  return (
    <Shell
      title="Create account"
      description="Email and password. Sessions last 90 days."
      onSubmit={onSubmit}
      submit="Create account"
      pendingLabel="Creating…"
      footer={
        <p className="text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link href="/sign-in" className="text-primary">
            Sign in
          </Link>
        </p>
      }
    >
      <Field id="name" label="Name" autoComplete="name" />
      <Field id="email" label="Email" type="email" autoComplete="email" />
      <Field id="password" label="Password" type="password" autoComplete="new-password" />
    </Shell>
  )
}

export function ForgotPasswordForm() {
  const onSubmit: Submit = async (data) => {
    const parsed = emailSchema.safeParse(text(data, 'email'))
    if (!parsed.success) return { error: firstIssue(parsed.error) }

    const { error } = await authClient.requestPasswordReset({
      email: parsed.data,
      redirectTo: `${window.location.origin}/reset-password`,
    })
    // A rate-limit refusal is worth showing. Anything else stays silent so the
    // form never reveals whether the address has an account.
    if (error?.status === 429) return { error: authErrorMessage(error) }
    return { sent: true }
  }

  return (
    <Shell
      title="Reset your password"
      description="We will email you a reset link."
      onSubmit={onSubmit}
      submit="Send reset link"
      pendingLabel="Sending…"
      notice={(result) =>
        result.sent ? (
          <p role="status" className="text-sm text-muted-foreground">
            If that address has an account, a reset link is on its way.
          </p>
        ) : null
      }
      footer={
        <Link href="/sign-in" className="text-sm text-primary">
          Back to sign in
        </Link>
      }
    >
      <Field id="email" label="Email" type="email" autoComplete="email" />
    </Shell>
  )
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter()
  const onSubmit: Submit = async (data) => {
    const parsed = passwordSchema.safeParse(text(data, 'password'))
    if (!parsed.success) return { error: firstIssue(parsed.error) }

    const { error } = await authClient.resetPassword({ newPassword: parsed.data, token })
    if (error) return { error: authErrorMessage(error) }
    router.push('/sign-in?reset=1')
  }

  return (
    <Shell
      title="Choose a new password"
      description="At least 8 characters."
      onSubmit={onSubmit}
      submit="Update password"
      pendingLabel="Updating…"
    >
      <Field id="password" label="New password" type="password" autoComplete="new-password" />
    </Shell>
  )
}
