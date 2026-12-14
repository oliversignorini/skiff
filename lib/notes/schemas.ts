import { z } from 'zod'
import { NOTE_STATUSES } from '@/lib/db/schema'
import { registry } from '@/lib/openapi/registry'
import { richTextDocSchema } from '@/lib/rich-text/schemas'

// A union, not .nullable(): zod-to-openapi renders a nullable $ref as an
// allOf that null can never satisfy.
const nullableRichText = z.union([richTextDocSchema, z.null()])

export const noteStatusSchema = registry.register('NoteStatus', z.enum(NOTE_STATUSES))

export const noteSchema = registry.register(
  'Note',
  z.object({
    id: z.uuid(),
    user_id: z.string(),
    title: z.string().min(1).max(200),
    body: z.string(),
    content: nullableRichText,
    status: noteStatusSchema,
    created_at: z.iso.datetime(),
    updated_at: z.iso.datetime(),
  })
)

export const notesPageSchema = registry.register(
  'NotesPage',
  z.object({
    data: z.array(noteSchema),
    next_cursor: z.string().nullable(),
  })
)

export const createNoteSchema = registry.register(
  'CreateNoteInput',
  z.object({
    title: z.string().min(1).max(200),
    body: z.string().max(10_000).default(''),
    content: nullableRichText.optional(),
    status: noteStatusSchema.default('draft'),
  })
)

export const updateNoteSchema = registry.register(
  'UpdateNoteInput',
  z
    .object({
      title: z.string().min(1).max(200),
      body: z.string().max(10_000),
      content: nullableRichText,
      status: noteStatusSchema,
    })
    .partial()
    .refine((v) => Object.keys(v).length > 0, { message: 'Provide at least one field to update.' })
)

export const listNotesQuerySchema = z.object({
  status: noteStatusSchema.optional(),
})

export type CreateNoteInput = z.infer<typeof createNoteSchema>
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>
export type Note = z.infer<typeof noteSchema>
export type NoteStatus = z.infer<typeof noteStatusSchema>
