import { NextResponse } from 'next/server'
import { ZodError } from 'zod'

/** Consistent error shape for every app/api/v1 response. */
export type ApiErrorBody = {
  error: {
    code: string
    message: string
    field?: string
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public field?: string
  ) {
    super(message)
  }

  toResponse() {
    const body: ApiErrorBody = {
      error: {
        code: this.code,
        message: this.message,
        ...(this.field ? { field: this.field } : {}),
      },
    }
    return NextResponse.json(body, { status: this.status })
  }
}

export const ApiErrors = {
  unauthorized: () => new ApiError(401, 'unauthorized', 'Authentication required.'),
  forbidden: () => new ApiError(403, 'forbidden', 'You do not have access to this resource.'),
  notFound: (resource: string) => new ApiError(404, 'not_found', `${resource} not found.`),
  validation: (message: string, field?: string) =>
    new ApiError(422, 'validation_error', message, field),
  conflict: (message: string) => new ApiError(409, 'conflict', message),
  internal: (message: string) => new ApiError(500, 'internal_error', message),
}

type DbLikeError = { code?: string | null; message: string; cause?: unknown }

/** Maps a Postgres error to the API's error envelope instead of ever
 * forwarding the raw message: a constraint violation and a network blip look
 * different to a caller (409/422 vs 500), and raw Postgres text can leak
 * schema details. Drizzle wraps the driver error in `cause`; look through it. */
export function mapDbError(error: DbLikeError): ApiError {
  const inner =
    error.cause && typeof error.cause === 'object' ? (error.cause as DbLikeError) : undefined
  const code = inner?.code ?? error.code ?? ''
  if (code === '23505') return new ApiError(409, 'conflict', 'This record already exists.')
  if (code.startsWith('22') || code.startsWith('23')) {
    return new ApiError(422, 'validation_error', 'The request violates a database constraint.')
  }
  console.error('unmapped database error', error)
  return new ApiError(500, 'internal_error', 'Something went wrong.')
}

export function handleApiError(error: unknown) {
  if (error instanceof ApiError) return error.toResponse()
  if (error instanceof ZodError) {
    let issue: (typeof error.issues)[number] | undefined = error.issues[0]
    // A union hides each branch's message behind "Invalid input"; report the first branch's.
    while (issue?.code === 'invalid_union' && issue.errors[0]?.[0]) {
      const inner: (typeof error.issues)[number] = issue.errors[0][0]
      issue = { ...inner, path: [...issue.path, ...inner.path] }
    }
    return new ApiError(
      422,
      'validation_error',
      issue?.message ?? 'Invalid input.',
      issue?.path.join('.')
    ).toResponse()
  }
  console.error(error)
  return new ApiError(500, 'internal_error', 'Something went wrong.').toResponse()
}
