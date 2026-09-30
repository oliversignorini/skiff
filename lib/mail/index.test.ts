import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMailAdapter } from '@/lib/mail'

afterEach(() => vi.unstubAllGlobals())

describe('mail adapter', () => {
  it('uses SMTP (Mailpit) when RESEND_API_KEY is unset', () => {
    expect(createMailAdapter({} as NodeJS.ProcessEnv).name).toBe('smtp')
    expect(createMailAdapter({ RESEND_API_KEY: '' } as NodeJS.ProcessEnv).name).toBe('smtp')
  })

  it('uses Resend when RESEND_API_KEY is set, and posts the message', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })
    vi.stubGlobal('fetch', fetchMock)
    const adapter = createMailAdapter({
      RESEND_API_KEY: 're_test',
      MAIL_FROM: 'App <a@example.com>',
    } as NodeJS.ProcessEnv)
    expect(adapter.name).toBe('resend')

    await adapter.send({ to: 'u@example.com', subject: 'Hi', text: 'body' })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.headers.Authorization).toBe('Bearer re_test')
    expect(JSON.parse(init.body)).toMatchObject({
      from: 'App <a@example.com>',
      to: ['u@example.com'],
      subject: 'Hi',
    })
  })

  it('fails loudly when Resend rejects the message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 422 }))
    const adapter = createMailAdapter({ RESEND_API_KEY: 're_test' } as NodeJS.ProcessEnv)
    await expect(adapter.send({ to: 'u@example.com', subject: 's', text: 't' })).rejects.toThrow(
      /422/
    )
  })
})
