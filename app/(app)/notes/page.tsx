import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getAuthedServerUser } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { paginationQuerySchema } from '@/lib/api/pagination'
import { listNotes } from '@/lib/notes/service'
import { NoteForm } from '@/app/(app)/notes/note-form'

const PAGE_SIZE = 10

export default async function NotesPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string }>
}) {
  const { cursor } = await searchParams
  const user = await getAuthedServerUser()
  const { data: notes, next_cursor } = await listNotes(
    getDb(),
    user.id,
    paginationQuerySchema.parse({ cursor, limit: PAGE_SIZE })
  )

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">Notes</h1>
      <NoteForm />
      <div className="flex flex-col gap-3" data-testid="notes-list">
        {notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notes yet.</p>
        ) : (
          notes.map((note) => (
            <Link key={note.id} href={`/notes/${note.id}`} data-testid="note-item">
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{note.title}</CardTitle>
                    <Badge variant="secondary">{note.status}</Badge>
                  </div>
                </CardHeader>
                {note.body ? (
                  <CardContent>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{note.body}</p>
                  </CardContent>
                ) : null}
              </Card>
            </Link>
          ))
        )}
      </div>
      {next_cursor ? (
        <Link
          href={`/notes?cursor=${encodeURIComponent(next_cursor)}`}
          className="text-sm text-primary"
        >
          Older notes
        </Link>
      ) : null}
    </div>
  )
}
