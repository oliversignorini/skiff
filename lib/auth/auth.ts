import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { getDb } from '@/lib/db'
import * as schema from '@/lib/db/schema'
import { sendMail } from '@/lib/mail'

const DAY = 60 * 60 * 24

function build() {
  return betterAuth({
    baseURL: process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), { provider: 'pg', schema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendMail({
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

type Auth = ReturnType<typeof build>

// Lazy: importing this module (build, api:check) must not need a database.
const globalForAuth = globalThis as unknown as { __auth?: Auth }

export function getAuth(): Auth {
  return (globalForAuth.__auth ??= build())
}
