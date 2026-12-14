import { describe, expect, it } from 'vitest'
import { richTextDocSchema } from '@/lib/rich-text/schemas'

const doc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Plan' }] },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }],
        },
      ],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'docs',
          marks: [{ type: 'link', attrs: { href: 'https://example.com' } }],
        },
      ],
    },
  ],
}

const withHref = (href: string) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] }],
    },
  ],
})

describe('richTextDocSchema', () => {
  it('accepts a doc with a heading, a list and a link, unchanged', () => {
    expect(richTextDocSchema.parse(doc)).toEqual(doc)
  })

  it('rejects a root that is not a doc', () => {
    expect(richTextDocSchema.safeParse({ type: 'paragraph', content: [] }).success).toBe(false)
    expect(richTextDocSchema.safeParse('<p>html</p>').success).toBe(false)
  })

  it('rejects a node without a type', () => {
    expect(richTextDocSchema.safeParse({ type: 'doc', content: [{ text: 'x' }] }).success).toBe(
      false
    )
  })

  it('accepts http(s), mailto and relative links', () => {
    for (const href of ['https://a.test', 'http://a.test', 'mailto:a@a.test', '/notes', '#top'])
      expect(richTextDocSchema.safeParse(withHref(href)).success, href).toBe(true)
  })

  it('accepts every link the @ollie editor lets you enter, with its default attrs', () => {
    for (const href of ['tel:+441234567', '?tab=2', 'https://a.test']) {
      const mark = {
        type: 'link',
        attrs: { href, target: '_blank', rel: 'noopener noreferrer nofollow', class: null },
      }
      const editorDoc = {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [mark] }] }],
      }
      expect(richTextDocSchema.safeParse(editorDoc).success, href).toBe(true)
    }
  })

  it('rejects script and protocol-relative links', () => {
    for (const href of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html,x',
      '//evil.test',
      '/\\evil.test',
      '/.//evil.test',
      '/\tx',
    ])
      expect(richTextDocSchema.safeParse(withHref(href)).success, href).toBe(false)
  })

  it('rejects a doc larger than the size cap', () => {
    const big = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x'.repeat(200_000) }] }],
    }
    expect(richTextDocSchema.safeParse(big).success).toBe(false)
  })

  it('rejects nesting deeper than the depth cap', () => {
    let node: Record<string, unknown> = { type: 'text', text: 'x' }
    for (let i = 0; i < 40; i++) node = { type: 'blockquote', content: [node] }
    expect(richTextDocSchema.safeParse({ type: 'doc', content: [node] }).success).toBe(false)
  })

  it('rejects unsafe URLs in any node or mark attrs, not only link marks', () => {
    const image = { type: 'image', attrs: { src: 'javascript:alert(1)' } }
    expect(richTextDocSchema.safeParse({ type: 'doc', content: [image] }).success).toBe(false)
    const custom = {
      type: 'text',
      text: 'x',
      marks: [{ type: 'customLink', attrs: { href: 'data:text/html,x' } }],
    }
    expect(richTextDocSchema.safeParse({ type: 'doc', content: [custom] }).success).toBe(false)
  })

  it('refuses hostile deep or wide documents without throwing', () => {
    let node: Record<string, unknown> = { type: 'text', text: 'x' }
    for (let i = 0; i < 5000; i++) node = { type: 'b', content: [node] }
    expect(richTextDocSchema.safeParse({ type: 'doc', content: [node] }).success).toBe(false)
    const wide = { type: 'doc', content: Array.from({ length: 200_000 }, () => ({ type: 'p' })) }
    expect(richTextDocSchema.safeParse(wide).success).toBe(false)
  })
})
