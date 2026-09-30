'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getAuthedServerUser } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { createNoteSchema, noteStatusSchema } from '@/lib/notes/schemas'
import { createNote, updateNote } from '@/lib/notes/service'

export type CreateNoteState = { error?: string } | undefined

export async function createNoteAction(
  _prev: CreateNoteState,
  formData: FormData
): Promise<CreateNoteState> {
  const parsed = createNoteSchema.safeParse({
    title: formData.get('title'),
    body: formData.get('body') ?? '',
  })
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Invalid note.' }

  const user = await getAuthedServerUser()
  await createNote(getDb(), user.id, parsed.data)
  revalidatePath('/notes')
  return undefined
}

export async function setNoteStatusAction(formData: FormData): Promise<void> {
  const input = z
    .object({ id: z.uuid(), status: noteStatusSchema })
    .parse(Object.fromEntries(formData))
  const user = await getAuthedServerUser()
  await updateNote(getDb(), user.id, input.id, { status: input.status })
  revalidatePath('/notes')
  revalidatePath(`/notes/${input.id}`)
}
