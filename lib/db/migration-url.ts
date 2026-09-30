/** The connection string `pnpm db:migrate` uses. Migrations need a direct
 * (session) connection: Neon's pooled endpoint is PgBouncer in transaction
 * mode, which can break DDL, advisory locks and session state, and never in a
 * way that names pooling. So prefer DATABASE_URL_UNPOOLED and refuse any host
 * that looks pooled rather than trusting that the right string was pasted. */
export function resolveMigrationUrl(env: Record<string, string | undefined>): string {
  const raw = (env.DATABASE_URL_UNPOOLED?.trim() || env.DATABASE_URL?.trim()) ?? ''
  if (!raw) {
    throw new Error('Set DATABASE_URL_UNPOOLED (or DATABASE_URL for local Postgres) to migrate.')
  }

  let host: string
  try {
    host = new URL(raw).hostname
  } catch {
    throw new Error('The database URL for migrations is not a valid URL.')
  }

  if (host.includes('-pooler')) {
    throw new Error(
      `Refusing to migrate through a pooled connection (host "${host}" contains "-pooler"). ` +
        'Set DATABASE_URL_UNPOOLED to the direct connection string from the Neon console.'
    )
  }
  return raw
}
