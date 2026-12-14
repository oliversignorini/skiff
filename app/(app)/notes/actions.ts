'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getAuthedServerUser } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { createNoteSchema, noteStatusSchema } from '@/lib/notes/schemas'
import { createNote, updateNote } from '@/lib/notes/service'

export type CreateNoteState = { error?: string; title?: string } | undefined

export async function createNoteAction(
  _prev: CreateNoteState,
  formData: FormData
): Promise<CreateNoteState> {
  const rawContent = formData.get('content')
  let content: unknown
  try {
    content = rawContent ? JSON.parse(String(rawContent)) : undefined
  } catch {
    return {
      error: 'The body could not be read. Try again.',
      title: String(formData.get('title') ?? ''),
    }
  }
  const parsed = createNoteSchema.safeParse({
    title: formData.get('title'),
    body: formData.get('body') ?? '',
    content,
  })
  if (!parsed.success)
    return {
      error: parsed.error.issues[0]?.message ?? 'Invalid note.',
      // React resets the form after the action; hand the title back so it survives an error.
      title: String(formData.get('title') ?? ''),
    }

  const user = await getAuthedServerUser()
  await createNote(getDb(), user.id, parsed.data)
  revalidatePath('/notes')
  // A fresh object each time, so the form can tell a save happened.
  return {}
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
