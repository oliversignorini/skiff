'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  requestPasswordReset,
  resetPassword,
  signIn,
  signUp,
  type AuthState,
} from '@/app/(auth)/actions'

type Action = (prev: AuthState, formData: FormData) => Promise<AuthState>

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
  action,
  submit,
  pendingLabel,
  hidden,
  children,
  footer,
  notice,
}: {
  title: string
  description: string
  action: Action
  submit: string
  pendingLabel: string
  hidden?: Record<string, string>
  children: React.ReactNode
  footer?: React.ReactNode
  notice?: (state: AuthState) => React.ReactNode
}) {
  const [state, formAction, pending] = useActionState(action, undefined)
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          {Object.entries(hidden ?? {}).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          {children}
          {state?.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          {notice?.(state)}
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
  return (
    <Shell
      title="Sign in"
      description={reset ? 'Password updated. Sign in with the new one.' : 'Welcome back.'}
      action={signIn}
      submit="Sign in"
      pendingLabel="Signing in…"
      hidden={next ? { next } : undefined}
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
  return (
    <Shell
      title="Create account"
      description="Email and password. Sessions last 90 days."
      action={signUp}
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
  return (
    <Shell
      title="Reset your password"
      description="We will email you a reset link."
      action={requestPasswordReset}
      submit="Send reset link"
      pendingLabel="Sending…"
      notice={(state) =>
        state?.sent ? (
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
  return (
    <Shell
      title="Choose a new password"
      description="At least 8 characters."
      action={resetPassword}
      submit="Update password"
      pendingLabel="Updating…"
      hidden={{ token }}
    >
      <Field id="password" label="New password" type="password" autoComplete="new-password" />
    </Shell>
  )
}
