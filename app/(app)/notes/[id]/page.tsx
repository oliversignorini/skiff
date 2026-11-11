import Link from 'next/link'
import { notFound } from 'next/navigation'
import { z } from 'zod'
import { setNoteStatusAction } from '@/app/(app)/notes/actions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ApiError } from '@/lib/api/errors'
import { getAuthedServerUser } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { noteStatusSchema } from '@/lib/notes/schemas'
import { getNote } from '@/lib/notes/service'

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = z.uuid().safeParse((await params).id)
  if (!parsed.success) notFound()

  const user = await getAuthedServerUser()
  let note
  try {
    note = await getNote(getDb(), user.id, parsed.data)
  } catch (error) {
    // Someone else's note is indistinguishable from a missing one.
    if (error instanceof ApiError && error.status === 404) notFound()
    throw error
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <Link href="/notes" className="text-sm text-primary">
        Back to notes
      </Link>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle data-testid="note-title">{note.title}</CardTitle>
            <Badge variant="secondary">{note.status}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4">
            <p className="text-sm whitespace-pre-wrap">{note.body}</p>
            {/* shortcut: placeholder until the @ollie rich-text renderer lands (ui-oliversignorini#94) */}
            {note.content && (
              <p className="text-sm text-muted-foreground" data-testid="note-rich-text">
                This note has a rich text body. It shows here once the rich text renderer is
                installed.
              </p>
            )}
            <form action={setNoteStatusAction} className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={note.id} />
              {noteStatusSchema.options
                .filter((status) => status !== note.status)
                .map((status) => (
                  <Button
                    key={status}
                    type="submit"
                    name="status"
                    value={status}
                    variant="outline"
                    size="sm"
                  >
                    Mark {status}
                  </Button>
                ))}
            </form>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
