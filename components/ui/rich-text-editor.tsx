'use client'

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
  type JSONContent,
} from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { Bold, Heading2, Heading3, ImagePlus, Italic, Link2, List, ListOrdered } from 'lucide-react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export interface RichTextEditorProps {
  /** The document to edit, in the shape documented in @ollie/rich-text. Null or missing starts empty. */
  value?: RichTextDoc | null
  /** Called with the whole document after every change. Store it as-is (a `jsonb` column fits). */
  onChange?: (value: RichTextDoc) => void
  /**
   * Uploads an image wherever the app keeps files and resolves to its URL. Without it there's no image button.
   * The URL must be `https:`, `http:`, `blob:` or a same-site path (`/files/x.png`); anything else (`//host`, `data:`) is refused.
   */
  onUploadImage?: (file: File) => Promise<string>
  /** Names the writing area and its toolbar for screen readers. */
  label: string
  className?: string
}

/** The saved document: Tiptap JSON, shape documented in @ollie/rich-text. */
export type RichTextDoc = {
  type?: string
  attrs?: Record<string, unknown>
  content?: RichTextDoc[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  text?: string
}

// The writing area wears @ollie/rich-text's look, so saved content reads as it was written. A test keeps the two equal.
const richTextClass =
  'text-sm leading-relaxed break-words [&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:font-heading [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h3]:mt-5 [&_h3]:mb-1.5 [&_h3]:font-heading [&_h3]:text-base [&_h3]:font-semibold [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li_p]:my-0.5 [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_img]:my-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-md [&>:first-child]:mt-0 [&>:last-child]:mb-0'

// The links @ollie/rich-text draws (web, mail, phone, same-site), so no link shows here and vanishes there.
const isAllowedUri = (url: string) => /^(https?:|mailto:|tel:|[#?]|\/(?![/\\]))/i.test(url.trim())
// Likewise the image addresses it draws.
const isAllowedSrc = (src: string | null) =>
  !!src && /^(https?:|blob:|\/(?![/\\]))/i.test(src.trim())

// Only what the toolbar offers, so pasted content can't bring in nodes the renderer doesn't draw.
const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    blockquote: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    strike: false,
    underline: false,
    link: { openOnClick: false, isAllowedUri },
  }),
  // Pasted images keep only addresses the renderer draws.
  Image.extend({
    parseHTML: () => [
      { tag: 'img[src]', getAttrs: (el) => (isAllowedSrc(el.getAttribute('src')) ? null : false) },
    ],
  }),
]

/** A writing box with bold, italics, two heading levels, lists, links and images. Value in and out is Tiptap JSON. */
export function RichTextEditor({
  value,
  onChange,
  onUploadImage,
  label,
  className,
}: RichTextEditorProps) {
  // The last document the editor itself handed out, so its echo back through `value` isn't loaded again.
  const emitted = useRef(value)
  const editor = useEditor({
    extensions,
    content: value as JSONContent | undefined,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        'aria-label': label,
        'aria-multiline': 'true',
        role: 'textbox',
        class: cn(richTextClass, 'min-h-40 px-3 py-2 outline-none'),
      },
    },
    onUpdate: ({ editor }) => onChange?.((emitted.current = editor.getJSON())),
  })

  // A new value from outside (another record, or null to clear) replaces the content; our own echo, even copied, is a no-op.
  useEffect(() => {
    if (!editor || value === emitted.current) return
    emitted.current = value
    if (value && sameDoc(editor, value)) return
    editor.commands.setContent((value ?? '') as JSONContent, { emitUpdate: false })
  }, [editor, value])

  return (
    <div
      className={cn(
        'rounded-md border border-input bg-background focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50',
        className
      )}
    >
      {editor && <Toolbar editor={editor} label={label} onUploadImage={onUploadImage} />}
      <EditorContent editor={editor} />
    </div>
  )
}

// ProseMirror's eq ignores key order, so the same doc read back from jsonb (keys sorted) isn't reloaded.
function sameDoc(editor: Editor, value: RichTextDoc) {
  try {
    return editor.state.doc.eq(editor.schema.nodeFromJSON(value))
  } catch {
    return false // not a doc this schema reads: let setContent deal with it
  }
}

const toolButtons = (bar: HTMLElement) => [
  ...bar.querySelectorAll<HTMLButtonElement>(':scope > button, :scope > * > button'),
]

// The toolbar is one tab stop (the last button used); arrow keys move along it, as role="toolbar" promises.
function rove(bar: HTMLElement, to?: HTMLButtonElement) {
  const buttons = toolButtons(bar)
  const stop = to ?? buttons.find((b) => b.dataset.stop) ?? buttons[0]
  for (const b of buttons) {
    b.tabIndex = b === stop ? 0 : -1
    b.dataset.stop = b === stop ? '1' : ''
  }
}

// Focus from a click or an arrow key makes that button the tab stop. Popovers portal out, so check it's a toolbar button.
function trackStop(e: FocusEvent<HTMLDivElement>) {
  const b = e.target as Element as HTMLButtonElement
  if (toolButtons(e.currentTarget).includes(b)) rove(e.currentTarget, b)
}

function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
  const buttons = toolButtons(e.currentTarget)
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: buttons.length - 1 }[e.key]
  if (at < 0 || to === undefined) return
  e.preventDefault()
  buttons[(to + buttons.length) % buttons.length].focus()
}

function Toolbar({
  editor,
  label,
  onUploadImage,
}: {
  editor: Editor
  label: string
  onUploadImage?: (file: File) => Promise<string>
}) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      bullet: e.isActive('bulletList'),
      ordered: e.isActive('orderedList'),
      link: e.isActive('link'),
    }),
  })
  const bar = useRef<HTMLDivElement>(null)
  // After every render, so a button that appears later (Image) joins the roving order.
  useEffect(() => void (bar.current && rove(bar.current)))
  const run = () => editor.chain().focus()
  return (
    <div
      ref={bar}
      role="toolbar"
      aria-label={`${label} formatting`}
      onKeyDown={moveFocus}
      onFocus={trackStop}
      className="flex flex-wrap items-center gap-0.5 border-b border-input p-1"
    >
      <Tool
        name="Bold"
        pressed={on.bold}
        onClick={() => run().toggleBold().run()}
        icon={<Bold />}
      />
      <Tool
        name="Italic"
        pressed={on.italic}
        onClick={() => run().toggleItalic().run()}
        icon={<Italic />}
      />
      <Tool
        name="Heading 2"
        pressed={on.h2}
        onClick={() => run().toggleHeading({ level: 2 }).run()}
        icon={<Heading2 />}
      />
      <Tool
        name="Heading 3"
        pressed={on.h3}
        onClick={() => run().toggleHeading({ level: 3 }).run()}
        icon={<Heading3 />}
      />
      <Tool
        name="Bulleted list"
        pressed={on.bullet}
        onClick={() => run().toggleBulletList().run()}
        icon={<List />}
      />
      <Tool
        name="Numbered list"
        pressed={on.ordered}
        onClick={() => run().toggleOrderedList().run()}
        icon={<ListOrdered />}
      />
      <LinkTool editor={editor} pressed={on.link} />
      {onUploadImage && <ImageTool editor={editor} upload={onUploadImage} />}
    </div>
  )
}

function Tool({
  name,
  pressed,
  onClick,
  icon,
}: {
  name: string
  pressed?: boolean
  onClick?: () => void
  icon: ReactNode
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={name}
      title={name}
      aria-pressed={pressed}
      onClick={onClick}
      className="aria-pressed:bg-accent aria-pressed:text-accent-foreground"
    >
      {icon}
    </Button>
  )
}

function LinkTool({ editor, pressed }: { editor: Editor; pressed: boolean }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [href, setHref] = useState('')
  const [error, setError] = useState('')

  const apply = () => {
    const url = href.trim()
    const chain = editor.chain().focus().extendMarkRange('link')
    if (!url) {
      chain.unsetLink().run()
      return setOpen(false)
    }
    // Nothing selected: the address becomes the link's text.
    const ok =
      editor.state.selection.empty && !pressed
        ? editor.can().setLink({ href: url }) &&
          chain
            .insertContent({
              type: 'text',
              text: url,
              marks: [{ type: 'link', attrs: { href: url } }],
            })
            .run()
        : chain.setLink({ href: url }).run()
    if (ok) setOpen(false)
    else setError("That isn't a web address. Try one starting https://")
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        setError('')
        if (next) setHref(String(editor.getAttributes('link').href ?? ''))
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Link"
          title="Link"
          aria-pressed={pressed}
          className="aria-pressed:bg-accent aria-pressed:text-accent-foreground"
        >
          <Link2 />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            apply()
          }}
        >
          <Label htmlFor={`${id}-href`}>Link address</Label>
          <Input
            id={`${id}-href`}
            type="url"
            inputMode="url"
            placeholder="https://"
            value={href}
            onChange={(e) => setHref(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-err` : undefined}
          />
          {error && (
            <p id={`${id}-err`} role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            {pressed && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  editor.chain().focus().extendMarkRange('link').unsetLink().run() && setOpen(false)
                }
              >
                Remove
              </Button>
            )}
            <Button type="submit" size="sm">
              Apply
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  )
}

function ImageTool({
  editor,
  upload,
}: {
  editor: Editor
  upload: (file: File) => Promise<string>
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [alt, setAlt] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const choose = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const src = await upload(file)
      if (!isAllowedSrc(src)) throw new Error(`@ollie/rich-text won't show ${src}`)
      editor
        .chain()
        .focus()
        .setImage({ src, alt: alt.trim() || undefined })
        .run()
      setOpen(false)
      setAlt('')
    } catch {
      setError("Couldn't upload that image. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={(next) => !busy && (setOpen(next), setError(''))}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Image" title="Image">
          <ImagePlus />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="grid w-72 gap-2">
        <Label htmlFor={`${id}-alt`}>Describe the image</Label>
        <Input
          id={`${id}-alt`}
          value={alt}
          onChange={(e) => setAlt(e.target.value)}
          placeholder="For people who can't see it"
          disabled={busy}
        />
        <Label htmlFor={`${id}-file`}>Image file</Label>
        <Input
          id={`${id}-file`}
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={(e) => {
            choose(e.target.files?.[0])
            e.target.value = '' // so picking the same file again retries
          }}
        />
        <p
          aria-live="polite"
          className={cn('text-xs', error ? 'text-destructive' : 'text-muted-foreground')}
          role={error ? 'alert' : undefined}
        >
          {error || (busy ? 'Uploading...' : '')}
        </p>
      </PopoverContent>
    </Popover>
  )
}
