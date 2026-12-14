import { Fragment, type ReactNode } from 'react'
import { cn } from 'cn'

/**
 * The document @ollie/rich-text-editor saves: Tiptap's JSON, safe to keep in a `jsonb` column.
 *
 *   { type: "doc", content: Block[] }
 *   Block  = { type: "paragraph", content?: Inline[] }
 *          | { type: "heading", attrs: { level: 2 | 3 }, content?: Inline[] }
 *          | { type: "bulletList", content: ListItem[] }
 *          | { type: "orderedList", attrs: { start: number, type: null }, content: ListItem[] }
 *          | { type: "image", attrs: { src, alt, title, width, height } }   // all string | null except src
 *   ListItem = { type: "listItem", content: Block[] }
 *   Inline = { type: "text", text: string, marks?: Mark[] } | { type: "hardBreak" }
 *   Mark   = { type: "bold" } | { type: "italic" }
 *          | { type: "link", attrs: { href, target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null } }
 */
export type RichTextDoc = {
  type?: string
  attrs?: Record<string, unknown>
  content?: RichTextDoc[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  text?: string
}

export interface RichTextProps {
  value: RichTextDoc | null | undefined
  className?: string
}

/** The look both the renderer and the editor's writing area share, so saved content reads the same as it was written. */
export const richTextClass =
  'text-sm leading-relaxed break-words [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:font-heading [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h3]:mt-5 [&_h3]:mb-1.5 [&_h3]:font-heading [&_h3]:text-base [&_h3]:font-semibold [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li_p]:my-0.5 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_img]:my-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-md [&>:first-child]:mt-0 [&>:last-child]:mb-0'

// Stored content is data from users: only plain web, mail and same-site addresses become links or images.
// "//host" and "/\host" are another site, so a same-site path must be one slash. @ollie/rich-text-editor keeps the same list.
const safeHref = (u: unknown) =>
  typeof u === 'string' && /^(https?:|mailto:|tel:|[#?]|\/(?![/\\]))/i.test(u.trim())
    ? u
    : undefined
const safeSrc = (u: unknown) =>
  typeof u === 'string' && /^(https?:|blob:|\/(?![/\\]))/i.test(u.trim()) ? u : undefined
const str = (v: unknown) => (typeof v === 'string' ? v : undefined)

function mark(m: NonNullable<RichTextDoc['marks']>[number], child: ReactNode): ReactNode {
  switch (m.type) {
    case 'bold':
      return <strong>{child}</strong>
    case 'italic':
      return <em>{child}</em>
    case 'link': {
      const href = safeHref(m.attrs?.href)
      return href ? (
        <a
          href={href}
          target={str(m.attrs?.target)}
          rel={str(m.attrs?.rel) || 'noopener noreferrer nofollow'}
        >
          {child}
        </a>
      ) : (
        child
      )
    }
    default:
      return child
  }
}

function node(n: RichTextDoc, key: number): ReactNode {
  const kids = n.content?.map(node)
  switch (n.type) {
    case 'paragraph':
      return <p key={key}>{kids}</p>
    case 'heading':
      return n.attrs?.level === 3 ? <h3 key={key}>{kids}</h3> : <h2 key={key}>{kids}</h2>
    case 'bulletList':
      return <ul key={key}>{kids}</ul>
    case 'orderedList': {
      const start = Number(n.attrs?.start)
      return (
        <ol key={key} start={Number.isInteger(start) && start !== 1 ? start : undefined}>
          {kids}
        </ol>
      )
    }
    case 'listItem':
      return <li key={key}>{kids}</li>
    case 'hardBreak':
      return <br key={key} />
    case 'image': {
      const src = safeSrc(n.attrs?.src)
      return src ? (
        // eslint-disable-next-line @next/next/no-img-element -- the app's own upload URL, any host
        <img key={key} src={src} alt={str(n.attrs?.alt) ?? ''} title={str(n.attrs?.title)} />
      ) : null
    }
    case 'text':
      return (
        <Fragment key={key}>
          {(n.marks ?? []).reduceRight<ReactNode>((child, m) => mark(m, child), n.text)}
        </Fragment>
      )
    default:
      // A node this renderer doesn't know (a newer editor's): keep its text.
      return <Fragment key={key}>{kids ?? n.text}</Fragment>
  }
}

/** Shows a saved @ollie/rich-text-editor document without loading the editor. Renders on the server. */
export function RichText({ value, className }: RichTextProps) {
  if (!value?.content?.length) return null
  return <div className={cn(richTextClass, className)}>{value.content.map(node)}</div>
}
