import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { getDb, type Db } from '@/lib/db'
import * as schema from '@/lib/db/schema'
import { sendMail, type Mail } from '@/lib/mail'
import { revokeAllAccessTokens } from '@/lib/tokens/service'

const DAY = 60 * 60 * 24

export type CreateAuthOptions = {
  baseURL?: string
  secret?: string
  /** Tests inject a capturing sender; the app uses lib/mail (Resend or SMTP). */
  sendMail?: (mail: Mail) => Promise<void>
}

export function createAuth(db: Db, options: CreateAuthOptions = {}) {
  const send = options.sendMail ?? sendMail
  return betterAuth({
    baseURL: options.baseURL ?? process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL,
    secret: options.secret ?? process.env.BETTER_AUTH_SECRET,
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
