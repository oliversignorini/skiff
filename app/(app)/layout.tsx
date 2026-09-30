import { redirect } from 'next/navigation'
import { signOut } from '@/app/(auth)/actions'
import { AppNav } from '@/app/(app)/nav'
import { Button } from '@/components/ui/button'
import { getAuthedServerUser, type AuthedUser } from '@/lib/auth/session'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let user: AuthedUser
  try {
    user = await getAuthedServerUser()
  } catch {
    redirect('/sign-in')
  }

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
        <div className="flex items-center gap-6">
          <span className="font-semibold">Notes</span>
          <AppNav variant="top" />
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm text-muted-foreground md:inline" data-testid="user-email">
            {user.email}
          </span>
          <form action={signOut}>
            <Button type="submit" variant="outline" size="sm">
              Sign out
            </Button>
          </form>
        </div>
      </header>
      <main className="flex-1 p-4 pb-24 md:pb-6">{children}</main>
      <AppNav variant="bottom" />
    </div>
  )
}
