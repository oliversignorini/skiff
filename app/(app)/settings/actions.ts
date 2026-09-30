'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getAuthedServerUser } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { createAccessTokenSchema } from '@/lib/tokens/schemas'
import { createAccessToken, revokeAccessToken } from '@/lib/tokens/service'

export type CreateTokenState = { error?: string; token?: string } | undefined

export async function createTokenAction(
  _prev: CreateTokenState,
  formData: FormData
): Promise<CreateTokenState> {
  const parsed = createAccessTokenSchema.safeParse({ name: formData.get('name') })
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Enter a name.' }

  const user = await getAuthedServerUser()
  const created = await createAccessToken(getDb(), user.id, parsed.data)
  revalidatePath('/settings')
  // The secret is shown once, in this response only.
  return { token: created.token }
}

export async function revokeTokenAction(formData: FormData): Promise<void> {
  const { id } = z.object({ id: z.uuid() }).parse(Object.fromEntries(formData))
  const user = await getAuthedServerUser()
  await revokeAccessToken(getDb(), user.id, id)
  revalidatePath('/settings')
}
