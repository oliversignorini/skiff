/** Pure auth configuration helpers (no database), so they unit-test cleanly. */

type Env = Record<string, string | undefined>

export function parseAllowedEmails(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

/** null = sign-up is open. Production fails closed: no list, nobody signs up. */
export function resolveAllowedEmails(env: Env): string[] | null {
  const list = parseAllowedEmails(env.AUTH_ALLOWED_EMAILS)
  if (list.length > 0) return list
  return env.NODE_ENV === 'production' ? [] : null
}

export function isEmailAllowed(email: string, allowed: string[] | null): boolean {
  if (allowed === null) return true
  return allowed.includes(email.trim().toLowerCase())
}

function hostOf(url: string | undefined): string | undefined {
  if (!url) return undefined
  try {
    return new URL(url).host
  } catch {
    return undefined
  }
}

/** Dynamic base URL: exact hosts only (prod host, this deployment, this
 * branch's alias). No `*.vercel.app` wildcard, which would trust other
 * people's Vercel apps. Protocol "auto" takes it from the request URL (http for
 * loopback hosts, https otherwise), so local http and prod https both work. */
export function buildBaseURL(env: Env) {
  const fallback = env.BETTER_AUTH_URL ?? env.NEXT_PUBLIC_APP_URL
  const allowedHosts = [hostOf(fallback), env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter(
    (h): h is string => Boolean(h)
  )
  return {
    allowedHosts: [...new Set(allowedHosts)],
    protocol: 'auto' as const,
    fallback,
  }
}

export function assertAuthSecret(secret: string | undefined, nodeEnv: string | undefined) {
  if (nodeEnv !== 'production') return
  if (!secret || secret.length < 32) {
    throw new Error(
      'BETTER_AUTH_SECRET must be set to at least 32 characters in production (openssl rand -base64 32).'
    )
  }
}
