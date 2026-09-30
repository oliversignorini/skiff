'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createTokenAction } from '@/app/(app)/settings/actions'

export function TokenForm() {
  const [state, action, pending] = useActionState(createTokenAction, undefined)

  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4 rounded-lg border p-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="token-name">Token name</Label>
          <Input id="token-name" name="name" required maxLength={100} placeholder="my agent" />
        </div>
        {state?.error ? (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? 'Creating…' : 'Create token'}
        </Button>
      </form>
      {state?.token ? (
        <div role="status" className="flex flex-col gap-2 rounded-lg border p-4">
          <p className="text-sm font-medium">Copy this token now. It is not shown again.</p>
          <code data-testid="new-token" className="text-sm break-all">
            {state.token}
          </code>
        </div>
      ) : null}
    </div>
  )
}
