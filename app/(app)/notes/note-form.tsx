'use client'

import { useActionState, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RichTextEditor, type RichTextDoc } from '@/components/ui/rich-text-editor'
import { createNoteAction } from '@/app/(app)/notes/actions'

export function NoteForm() {
  const [state, action, pending] = useActionState(createNoteAction, undefined)
  const [content, setContent] = useState<RichTextDoc | null>(null)

  // A saved note clears the editor; the form resets its plain inputs itself.
  const [seenState, setSeenState] = useState(state)
  if (state !== seenState) {
    setSeenState(state)
    if (state && !state.error) setContent(null)
  }

  return (
    <form action={action} className="flex flex-col gap-4 rounded-lg border p-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="title">Title</Label>
        <Input id="title" name="title" required maxLength={200} />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Body</Label>
        <RichTextEditor label="Body" value={content} onChange={setContent} />
        <input type="hidden" name="content" value={content ? JSON.stringify(content) : ''} />
      </div>
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? 'Adding…' : 'Add note'}
      </Button>
    </form>
  )
}
