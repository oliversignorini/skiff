import { request as playwrightRequest } from '@playwright/test'
import { expect, test, agentContext, apiSession, BASE_URL, createToken } from './helpers'

// @baseline: API only, no browser. An agent runs exactly this sequence against
// a deployed instance: a user creates a token once, then the token does the rest.
test.describe('@baseline notes API (Bearer token, no browser)', () => {
  test('create a token, then CRUD notes over HTTP', async () => {
    const { ctx: session } = await apiSession()
    const { token } = await createToken(session)
    const agent = await agentContext(token)

    const me = await agent.get('/api/v1/me')
    expect(me.ok(), await me.text()).toBeTruthy()

    const create = await agent.post('/api/v1/notes', {
      data: { title: 'api note', body: 'created over HTTP' },
    })
    expect(create.status(), await create.text()).toBe(201)
    const note = await create.json()
    expect(note).toMatchObject({ title: 'api note', body: 'created over HTTP', status: 'draft' })

    const list = await (await agent.get('/api/v1/notes')).json()
    expect(list.data.map((n: { id: string }) => n.id)).toContain(note.id)

    const get = await agent.get(`/api/v1/notes/${note.id}`)
    expect(get.ok()).toBeTruthy()

    const patch = await agent.patch(`/api/v1/notes/${note.id}`, {
      data: { status: 'published', title: 'renamed' },
    })
    expect(patch.status(), await patch.text()).toBe(200)
    expect(await patch.json()).toMatchObject({ status: 'published', title: 'renamed' })

    const bad = await agent.patch(`/api/v1/notes/${note.id}`, { data: { status: 'bogus' } })
    expect(bad.status()).toBe(422)
    const empty = await agent.patch(`/api/v1/notes/${note.id}`, { data: {} })
    expect(empty.status()).toBe(422)

    const del = await agent.delete(`/api/v1/notes/${note.id}`)
    expect(del.status()).toBe(204)
    expect((await agent.get(`/api/v1/notes/${note.id}`)).status()).toBe(404)

    await Promise.all([agent.dispose(), session.dispose()])
  })

  test('a rich text body (heading, list, link) is saved and read back intact', async () => {
    const { ctx: session } = await apiSession()
    const agent = await agentContext((await createToken(session)).token)
    const content = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Plan' }] },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }],
            },
          ],
        },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'the docs',
              marks: [{ type: 'link', attrs: { href: 'https://example.com/docs' } }],
            },
          ],
        },
      ],
    }

    const create = await agent.post('/api/v1/notes', { data: { title: 'rich', content } })
    expect(create.status(), await create.text()).toBe(201)
    const note = await create.json()
    expect(note.content).toEqual(content)

    // Reloaded from the database, through both the item and the list endpoints.
    expect((await (await agent.get(`/api/v1/notes/${note.id}`)).json()).content).toEqual(content)
    const { data } = await (await agent.get('/api/v1/notes')).json()
    expect(data.find((n: { id: string }) => n.id === note.id).content).toEqual(content)

    const plain = await (await agent.post('/api/v1/notes', { data: { title: 'plain' } })).json()
    expect(plain.content).toBeNull()

    const edited = { type: 'doc', content: [{ type: 'paragraph' }] }
    const patch = await agent.patch(`/api/v1/notes/${note.id}`, { data: { content: edited } })
    expect(patch.status(), await patch.text()).toBe(200)
    expect((await patch.json()).content).toEqual(edited)
    const cleared = await agent.patch(`/api/v1/notes/${note.id}`, { data: { content: null } })
    expect((await cleared.json()).content).toBeNull()

    const bad = await agent.post('/api/v1/notes', {
      data: { title: 'bad', content: { type: 'paragraph' } },
    })
    expect(bad.status()).toBe(422)
    const script = await agent.post('/api/v1/notes', {
      data: {
        title: 'xss',
        content: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'x',
                  marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
                },
              ],
            },
          ],
        },
      },
    })
    expect(script.status()).toBe(422)
    expect((await script.json()).error.message).toMatch(/^Unsafe href/)

    await Promise.all([agent.dispose(), session.dispose()])
  })

  test('an Idempotency-Key returns the same note instead of a duplicate', async () => {
    const { ctx: session } = await apiSession()
    const agent = await agentContext((await createToken(session)).token)
    const headers = { 'Idempotency-Key': `idem-${Date.now()}` }

    const first = await agent.post('/api/v1/notes', { headers, data: { title: 'idem' } })
    expect(first.status(), await first.text()).toBe(201)
    const second = await agent.post('/api/v1/notes', { headers, data: { title: 'idem' } })
    expect(second.status()).toBe(201)
    expect((await second.json()).id).toBe((await first.json()).id)

    const conflict = await agent.post('/api/v1/notes', { headers, data: { title: 'different' } })
    expect(conflict.status()).toBe(409)
    expect((await conflict.json()).error.code).toBe('conflict')

    const { data } = await (await agent.get('/api/v1/notes?limit=100')).json()
    expect(data).toHaveLength(1)
  })

  test("the API's own next_cursor pages to the end without gaps or repeats", async () => {
    const { ctx: session } = await apiSession()
    const agent = await agentContext((await createToken(session)).token)

    const created: string[] = []
    for (const title of ['p1', 'p2', 'p3']) {
      const res = await agent.post('/api/v1/notes', { data: { title } })
      created.push((await res.json()).id)
    }

    const seen: string[] = []
    let cursor: string | undefined
    for (let i = 0; i < created.length + 1; i++) {
      const url = new URL('/api/v1/notes', BASE_URL)
      url.searchParams.set('limit', '1')
      if (cursor) url.searchParams.set('cursor', cursor)
      const res = await agent.get(url.toString())
      expect(res.status(), await res.text()).toBe(200)
      const body = await res.json()
      seen.push(...body.data.map((n: { id: string }) => n.id))
      if (!body.next_cursor) break
      cursor = body.next_cursor
    }
    expect(new Set(seen).size).toBe(seen.length)
    expect([...seen].sort()).toEqual([...created].sort())

    const garbage = await agent.get('/api/v1/notes?cursor=not-a-cursor')
    expect(garbage.status()).toBe(422)
  })

  test('a revoked token stops working; a token cannot mint or revoke tokens', async () => {
    const { ctx: session } = await apiSession()
    const { id, token } = await createToken(session)
    const agent = await agentContext(token)
    expect((await agent.get('/api/v1/notes')).ok()).toBeTruthy()

    // Tokens are managed with the session cookie only.
    expect((await agent.post('/api/v1/tokens', { data: { name: 'more' } })).status()).toBe(401)
    expect((await agent.get('/api/v1/tokens')).status()).toBe(401)
    expect((await agent.delete(`/api/v1/tokens/${id}`)).status()).toBe(401)

    const listed = await (await session.get('/api/v1/tokens')).json()
    expect(listed.data).toHaveLength(1)
    expect(JSON.stringify(listed)).not.toContain(token)

    const revoke = await session.delete(`/api/v1/tokens/${id}`)
    expect(revoke.status(), await revoke.text()).toBe(200)
    expect((await revoke.json()).revoked_at).toBeTruthy()
    expect((await agent.get('/api/v1/notes')).status()).toBe(401)
  })

  test('no credentials, or a bad token, is a 401 in the API error shape', async () => {
    const anon = await playwrightRequest.newContext({ baseURL: BASE_URL })
    const none = await anon.get('/api/v1/notes')
    expect(none.status()).toBe(401)
    expect((await none.json()).error.code).toBe('unauthorized')

    const bad = await agentContext('nnt_definitely-not-a-real-token')
    expect((await bad.get('/api/v1/notes')).status()).toBe(401)
    const jwtish = await agentContext('eyJhbGciOi.not.a-token')
    expect((await jwtish.get('/api/v1/notes')).status()).toBe(401)
  })

  test('the browser session cookie works on the API too', async () => {
    const { ctx: session } = await apiSession()
    const create = await session.post('/api/v1/notes', { data: { title: 'cookie note' } })
    expect(create.status(), await create.text()).toBe(201)
    expect((await session.get('/api/v1/notes')).ok()).toBeTruthy()
  })

  test('GET /api/v1/health is 200 with a database round trip and needs no auth', async () => {
    const anon = await playwrightRequest.newContext({ baseURL: BASE_URL })
    const res = await anon.get('/api/v1/health')
    expect(res.status()).toBe(200)
    expect(await res.json()).toEqual({ ok: true, db: true })
  })
})
