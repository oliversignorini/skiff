'use client'

import { useActionState, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ConfirmButton } from '@/components/ui/motion-patterns'
import { RichTextEditor, type RichTextDoc } from '@/components/ui/rich-text-editor'
import { createNoteAction } from '@/app/(app)/notes/actions'

export function NoteForm() {
  const [state, action, pending] = useActionState(createNoteAction, undefined)
  const [content, setContent] = useState<RichTextDoc | null>(null)
  const [savedCount, setSavedCount] = useState(0)

  // A saved note clears the editor; the form resets its plain inputs itself.
  const [seenState, setSeenState] = useState(state)
  if (state !== seenState) {
    setSeenState(state)
    if (state && !state.error) {
      setContent(null)
      setSavedCount((n) => n + 1)
    }
  }

  return (
    <form action={action} className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="title">Title</Label>
        <Input
          key={state?.error ? JSON.stringify(state) : undefined}
          id="title"
          name="title"
          required
          maxLength={200}
          defaultValue={state?.title}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Body</Label>
        <RichTextEditor label="Body" value={content} onChange={setContent} />
        <input
          type="hidden"
          name="content"
          value={hasText(content) ? JSON.stringify(content) : ''}
        />
      </div>
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      {/* Pulses once per saved note; under reduced motion the note landing in the list is the confirmation. */}
      <ConfirmButton type="submit" disabled={pending} confirmedAt={savedCount}>
        {pending ? 'Adding…' : 'Add note'}
      </ConfirmButton>
    </form>
  )
}

// An editor typed in and emptied still holds an empty paragraph: post no content for it.
// shortcut: an image-only body counts as empty, revisit once the form uploads images.
const hasText = (doc: RichTextDoc | null) => !!doc && JSON.stringify(doc).includes('"text":')
