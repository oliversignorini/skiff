// Seeds one demo user plus demo rows of the `notes` resource (including
// lifecycle fixtures: one note per status). Runs after migrations in
// `pnpm env:reset`; the DB is freshly recreated, so this is not idempotent by
// design. Goes through the same auth + service layer the app uses.
import { existsSync } from 'node:fs'
import { getAuth } from '../../lib/auth/auth'
import { closeDb, getDb } from '../../lib/db'
import { createNote } from '../../lib/notes/service'

if (!process.env.DATABASE_URL && existsSync('.env.local')) process.loadEnvFile('.env.local')

const DEMO_EMAIL = 'demo@demo.test'
const DEMO_PASSWORD = 'demo-password-123'

if (!process.env.DATABASE_URL) {
  console.error('seed: DATABASE_URL is not set')
  process.exit(1)
}
if (process.env.DATABASE_URL.includes('.neon.tech')) {
  console.error('seed: refusing to seed a Neon database (the demo credentials are public)')
  process.exit(1)
}

async function main() {
  const { user } = await getAuth().api.signUpEmail({
    body: { name: 'Demo User', email: DEMO_EMAIL, password: DEMO_PASSWORD },
  })

  const fixtures = [
    { title: 'Welcome (draft)', body: 'A draft note.', status: 'draft' as const },
    { title: 'Shipped (published)', body: 'A published note.', status: 'published' as const },
    { title: 'Old news (archived)', body: 'An archived note.', status: 'archived' as const },
    {
      title: 'Long body',
      body: 'Lorem ipsum dolor sit amet. '.repeat(100),
      status: 'draft' as const,
    },
  ]
  for (const fixture of fixtures) await createNote(getDb(), user.id, { ...fixture, content: null })

  console.log('seed: demo user created')
  console.log(`seed:   email    ${DEMO_EMAIL}`)
  console.log(`seed:   password ${DEMO_PASSWORD}`)
  console.log(`seed:   notes    ${fixtures.length} (draft / published / archived / long body)`)
}

main()
  .catch((error) => {
    console.error('seed failed', error)
    process.exitCode = 1
  })
  .finally(() => closeDb())
