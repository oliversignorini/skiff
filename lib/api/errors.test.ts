import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { ApiError, ApiErrors, handleApiError, mapDbError } from '@/lib/api/errors'
import { createNoteSchema } from '@/lib/notes/schemas'

async function bodyOf(response: Response) {
  return response.json() as Promise<{ error: { code: string; message: string; field?: string } }>
}

describe('handleApiError', () => {
  it('serializes an ApiError with its status and error shape', async () => {
    const response = handleApiError(ApiErrors.notFound('Note'))
    expect(response.status).toBe(404)
    expect(await bodyOf(response)).toEqual({
      error: { code: 'not_found', message: 'Note not found.' },
    })
  })

  it('turns a ZodError into a 422 validation_error with the failing field', async () => {
    const schema = z.object({ title: z.string().min(1) })
    const result = schema.safeParse({ title: '' })
    if (result.success) throw new Error('expected parse to fail')

    const response = handleApiError(result.error)
    expect(response.status).toBe(422)
    const body = await bodyOf(response)
    expect(body.error.code).toBe('validation_error')
    expect(body.error.field).toBe('title')
  })

  it('reports the rich text guard message, not the union "Invalid input"', async () => {
    const href = 'javascript:x'
    const result = createNoteSchema.safeParse({
      title: 't',
      content: { type: 'doc', content: [{ type: 'image', attrs: { src: href } }] },
    })
    if (result.success) throw new Error('expected parse to fail')

    const body = await bodyOf(handleApiError(result.error))
    expect(body.error.message).toMatch(/^Unsafe src/)
    expect(body.error.field).toBe('content')
  })

  it('never leaks internal error details for unknown errors', async () => {
    const response = handleApiError(new Error('database password is hunter2'))
    expect(response.status).toBe(500)
    expect(await bodyOf(response)).toEqual({
      error: { code: 'internal_error', message: 'Something went wrong.' },
    })
  })

  it('includes an optional field on ApiError only when given', () => {
    const withField = new ApiError(422, 'validation_error', 'bad', 'email')
    const withoutField = new ApiError(422, 'validation_error', 'bad')
    expect(withField.field).toBe('email')
    expect(withoutField.field).toBeUndefined()
  })
})

describe('mapDbError', () => {
  it('looks through a Drizzle wrapper to the driver error code', () => {
    const wrapped = Object.assign(new Error('Failed query'), { cause: { code: '23505' } })
    expect(mapDbError(wrapped).status).toBe(409)
  })

  it('maps other constraint and data errors to 422', () => {
    expect(mapDbError({ code: '23514', message: 'check' }).status).toBe(422)
    expect(mapDbError({ code: '22P02', message: 'bad uuid' }).status).toBe(422)
  })

  it('never forwards a raw database message', () => {
    const err = mapDbError({ code: 'XX000', message: 'relation "user" is corrupted' })
    expect(err.status).toBe(500)
    expect(err.message).toBe('Something went wrong.')
  })
})
