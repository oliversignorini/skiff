import Link from 'next/link'
import { Button } from '@/components/ui/button'

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-3xl font-semibold">next-neon-vercel</h1>
      <p className="max-w-md text-muted-foreground">
        Software-factory stack profile skeleton: Next.js, Neon Postgres, self-hosted Better Auth,
        Drizzle, a versioned JSON API, and one demo resource end to end.
      </p>
      <div className="flex gap-3">
        <Button asChild>
          <Link href="/sign-in">Sign in</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/sign-up">Create account</Link>
        </Button>
      </div>
    </main>
  )
}
