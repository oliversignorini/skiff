import { z } from 'zod'
import { registry } from '@/lib/openapi/registry'
import { safeNext } from '@/lib/safe-redirect'

/**
 * Rich text is stored as ProseMirror/Tiptap JSON (the shape the @ollie
 * `rich-text-editor` emits and `rich-text` renders), never as HTML. This
 * schema checks the structure and every URL in it; which node and mark types
 * exist is the editor's business.
 */

export const RICH_TEXT_MAX_CHARS = 100_000
export const RICH_TEXT_MAX_DEPTH = 32

const URL_ATTRS = ['href', 'src']

/** Web, mail, phone and same-origin targets only (the links the @ollie editor
 * lets you enter): never `javascript:`, `data:` or a host-replacing `//x`,
 * `/\x` or `/.//x` (safeNext already rejects those). */
export function isSafeUrl(url: unknown): boolean {
  if (typeof url !== 'string' || /[\u0000-\u001f]/.test(url)) return false
  if (/^(https?:\/\/|mailto:|tel:|[#?])/i.test(url)) return true
  return safeNext(url, '') !== ''
}

const attrsSchema = z.record(z.string(), z.unknown())

export const richTextMarkSchema = registry.register(
  'RichTextMark',
  z.strictObject({ type: z.string().min(1), attrs: attrsSchema.optional() })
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
    attrs: attrsSchema.optional(),
    get content() {
      return z.array(richTextNodeSchema).optional()
    },
    marks: z.array(richTextMarkSchema).optional(),
    text: z.string().optional(),
  })
)

const docShape = z.strictObject({
  type: z.literal('doc'),
  get content() {
    return z.array(richTextNodeSchema).optional()
  },
})

/** Walks the raw input with an explicit stack (no recursion), so a hostile
 * deep or wide document is refused here before zod's recursive parse runs. */
function guard(
  input: unknown,
  ctx: { addIssue: (issue: { code: 'custom'; message: string }) => void }
) {
  let size = Infinity
  try {
    size = JSON.stringify(input)?.length ?? 0
  } catch {
    // RangeError from absurd nesting (e.g. inside attrs): too big by definition.
  }
  if (size > RICH_TEXT_MAX_CHARS) {
    ctx.addIssue({
      code: 'custom',
      message: `Rich text is limited to ${RICH_TEXT_MAX_CHARS} characters of JSON.`,
    })
    return
  }
  const stack: [unknown, number][] = [[input, 1]]
  while (stack.length) {
    const [node, depth] = stack.pop()!
    if (!node || typeof node !== 'object') continue
    if (depth > RICH_TEXT_MAX_DEPTH) {
      ctx.addIssue({
        code: 'custom',
        message: `Rich text is nested more than ${RICH_TEXT_MAX_DEPTH} levels deep.`,
      })
      return
    }
    const { attrs, content, marks } = node as {
      attrs?: unknown
      content?: unknown
      marks?: unknown
    }
    const markAttrs = Array.isArray(marks)
      ? marks.map((m) => (m as { attrs?: unknown } | null)?.attrs)
      : []
    for (const a of [attrs, ...markAttrs]) {
      if (!a || typeof a !== 'object') continue
      for (const key of URL_ATTRS) {
        const url = (a as Record<string, unknown>)[key]
        if (url != null && !isSafeUrl(url)) {
          ctx.addIssue({
            code: 'custom',
            message: `Unsafe ${key}: use http(s), mailto, tel, #anchor, ?query or a same-origin path.`,
          })
          return
        }
      }
    }
    if (Array.isArray(content)) for (const child of content) stack.push([child, depth + 1])
  }
}

export const richTextDocSchema = registry.register(
  'RichTextDoc',
  // preprocess, not unknown().pipe(): zod-to-openapi documents a preprocess by
  // its output schema, so the spec shows the doc shape.
  z.preprocess((input, ctx) => {
    guard(input, ctx)
    return input
  }, docShape)
)

export type RichTextDoc = z.infer<typeof docShape>
