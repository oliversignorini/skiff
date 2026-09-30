import { revokeTokenAction } from '@/app/(app)/settings/actions'
import { TokenForm } from '@/app/(app)/settings/token-form'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { getAuthedServerUser } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { listAccessTokens } from '@/lib/tokens/service'

export default async function SettingsPage() {
  const user = await getAuthedServerUser()
  const tokens = await listAccessTokens(getDb(), user.id)

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <section className="flex flex-col gap-4" aria-labelledby="tokens-heading">
        <div className="flex flex-col gap-1">
          <h2 id="tokens-heading" className="text-lg font-semibold">
            Personal access tokens
          </h2>
          <p className="text-sm text-muted-foreground">
            Use a token as <code>Authorization: Bearer &lt;token&gt;</code> to call the API from an
            agent. Revoke it here at any time.
          </p>
        </div>
        <TokenForm />
        <Table data-testid="tokens-table">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Token</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {tokens.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4}>No tokens yet.</TableCell>
              </TableRow>
            ) : (
              tokens.map((token) => (
                <TableRow key={token.id} data-testid="token-row">
                  <TableCell>{token.name}</TableCell>
                  <TableCell>
                    <code>{token.prefix}…</code>
                  </TableCell>
                  <TableCell>
                    <Badge variant={token.revoked_at ? 'secondary' : 'default'}>
                      {token.revoked_at ? 'revoked' : 'active'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {token.revoked_at ? null : (
                      <form action={revokeTokenAction}>
                        <input type="hidden" name="id" value={token.id} />
                        <Button type="submit" variant="outline" size="sm">
                          Revoke
                        </Button>
                      </form>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </section>
    </div>
  )
}
