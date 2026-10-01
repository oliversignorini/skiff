import { betterAuth } from 'better-auth'
import { APIError } from 'better-auth/api'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import {
  assertAuthSecret,
  buildBaseURL,
  isEmailAllowed,
  resolveAllowedEmails,
} from '@/lib/auth/config'
import { getDb, type Db } from '@/lib/db'
import * as schema from '@/lib/db/schema'
import { sendMail, type Mail } from '@/lib/mail'
import { revokeAllAccessTokens } from '@/lib/tokens/service'

const DAY = 60 * 60 * 24

export const SIGN_UP_CLOSED = 'Sign-up is closed'

/** Per client IP, per endpoint, counted in the database. Tight on the paths
 * that can be brute-forced or used to send mail; the default covers the rest. */
export const RATE_LIMITS = {
  default: { window: 60, max: 100 },
  signIn: { window: 60, max: 5 },
  signUp: { window: 60, max: 5 },
  passwordReset: { window: 600, max: 3 },
  resetPassword: { window: 60, max: 5 },
} as const

export type CreateAuthOptions = {
  baseURL?: string
  secret?: string
  /** Sign-up allowlist. null = open. Default: AUTH_ALLOWED_EMAILS (open outside
   * production when unset; in production unset or empty refuses every sign-up). */
  allowedEmails?: string[] | null
  /** Tests inject a capturing sender; the app uses lib/mail (Resend or SMTP). */
  sendMail?: (mail: Mail) => Promise<void>
}

export function createAuth(db: Db, options: CreateAuthOptions = {}) {
  const send = options.sendMail ?? sendMail
  const secret = options.secret ?? process.env.BETTER_AUTH_SECRET
  assertAuthSecret(secret, process.env.NODE_ENV)
  const allowedEmails =
    options.allowedEmails !== undefined
      ? options.allowedEmails && options.allowedEmails.map((e) => e.trim().toLowerCase())
      : resolveAllowedEmails(process.env)
  return betterAuth({
    // Dynamic form so Vercel preview deployments work: exact hosts only.
    baseURL: options.baseURL ?? buildBaseURL(process.env),
    secret,
    databaseHooks: {
      user: {
        create: {
          before: async (newUser) => {
            if (!isEmailAllowed(newUser.email, allowedEmails)) {
              throw new APIError('FORBIDDEN', { message: SIGN_UP_CLOSED })
            }
            return { data: newUser }
          },
        },
      },
    },
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
      revokeSessionsOnPasswordReset: true,
      // Sessions are revoked by the option above; personal access tokens are
      // ours, so revoke them here too. A reset means the account may be compromised.
      onPasswordReset: async ({ user }) => {
        await revokeAllAccessTokens(db, user.id)
      },
      sendResetPassword: async ({ user, url }) => {
        await send({
          to: user.email,
          subject: 'Reset your password',
          text: `Reset your password: ${url}\n\nIf you did not ask for this, ignore this email.`,
          html: `<p>Reset your password: <a href="${url}">${url}</a></p><p>If you did not ask for this, ignore this email.</p>`,
        })
      },
    },
    // Explicitly on (Better Auth defaults to production only) and in the
    // database. This only holds for requests that go through /api/auth/*, which
    // is why the forms use the Better Auth client and never call auth.api.*
    // from a server action (that path skips the limiter). The client IP comes
    // from x-forwarded-for (Vercel sets it). A request with no valid client IP is NOT
    // exempt: Better Auth puts all of them in one shared bucket.
    rateLimit: {
      enabled: true,
      storage: 'database',
      ...RATE_LIMITS.default,
      customRules: {
        '/sign-in/email': RATE_LIMITS.signIn,
        '/sign-up/email': RATE_LIMITS.signUp,
        '/request-password-reset': RATE_LIMITS.passwordReset,
        '/reset-password': RATE_LIMITS.resetPassword,
      },
    },
    // Long sessions: 90 days, refreshed at most once a day while in use.
    session: { expiresIn: 90 * DAY, updateAge: DAY },
    // Must be the last plugin: lets server actions set the session cookie.
    plugins: [nextCookies()],
  })
}

type Auth = ReturnType<typeof createAuth>

// Lazy: importing this module (build, api:check) must not need a database.
const globalForAuth = globalThis as unknown as { __auth?: Auth }

export function getAuth(): Auth {
  return (globalForAuth.__auth ??= createAuth(getDb()))
}
