import { z } from 'zod'
import { registry } from '@/lib/openapi/registry'

/**
 * Rich text is stored as ProseMirror/Tiptap JSON (the shape the @ollie
 * `rich-text-editor` emits and `rich-text` renders), never as HTML, so
 * nothing is parsed or sanitised at render time. This schema checks the
 * structure only; which node and mark types exist is the editor's business.
 */

export const RICH_TEXT_MAX_CHARS = 100_000
export const RICH_TEXT_MAX_DEPTH = 32

// Links render as <a href>: only web, mail and same-origin targets, so a
// stored `javascript:` or `data:` URL can never reach a renderer.
const SAFE_HREF = /^(https?:\/\/|mailto:|#|\/(?!\/))/i

export const richTextMarkSchema = registry.register(
  'RichTextMark',
  z
    .strictObject({
      type: z.string().min(1),
      attrs: z.record(z.string(), z.unknown()).optional(),
    })
    .refine(
      (m) =>
        m.type !== 'link' || (typeof m.attrs?.href === 'string' && SAFE_HREF.test(m.attrs.href)),
      {
        message: 'Link href must be http(s), mailto, #anchor or a /relative path.',
        path: ['attrs', 'href'],
      }
    )
)

type RichTextNode = {
  type: string
  attrs?: Record<string, unknown>
  content?: RichTextNode[]
  marks?: z.infer<typeof richTextMarkSchema>[]
  text?: string
}

export const richTextNodeSchema: z.ZodType<RichTextNode> = registry.register(
  'RichTextNode',
  z.strictObject({
    type: z.string().min(1),
    attrs: z.record(z.string(), z.unknown()).optional(),
    get content() {
      return z.array(richTextNodeSchema).optional()
    },
    marks: z.array(richTextMarkSchema).optional(),
    text: z.string().optional(),
  })
)

function depth(node: RichTextNode): number {
  return 1 + Math.max(0, ...(node.content ?? []).map(depth))
}

export const richTextDocSchema = registry.register(
  'RichTextDoc',
  z
    .strictObject({
      type: z.literal('doc'),
      get content() {
        return z.array(richTextNodeSchema).optional()
      },
    })
    .refine((doc) => JSON.stringify(doc).length <= RICH_TEXT_MAX_CHARS, {
      message: `Rich text is limited to ${RICH_TEXT_MAX_CHARS} characters of JSON.`,
    })
    .refine((doc) => depth(doc) <= RICH_TEXT_MAX_DEPTH, {
      message: `Rich text is nested more than ${RICH_TEXT_MAX_DEPTH} levels deep.`,
    })
)

export type RichTextDoc = z.infer<typeof richTextDocSchema>
