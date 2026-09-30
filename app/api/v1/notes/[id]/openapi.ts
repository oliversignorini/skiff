import { z } from 'zod'
import { registry } from '@/lib/openapi/registry'
import { commonErrorResponses, errorResponse } from '@/lib/openapi/common'
import { noteSchema, updateNoteSchema } from '@/lib/notes/schemas'

export const paramsSchema = z.object({ id: z.uuid() })

const notFound = errorResponse('No such note for the caller')

registry.registerPath({
  method: 'get',
  path: '/api/v1/notes/{id}',
  summary: "Get one of the caller's notes",
  security: [{ bearerAuth: [] }],
  request: { params: paramsSchema },
  responses: {
    200: { description: 'The note', content: { 'application/json': { schema: noteSchema } } },
    404: notFound,
    ...commonErrorResponses,
  },
})

registry.registerPath({
  method: 'patch',
  path: '/api/v1/notes/{id}',
  summary: "Update one of the caller's notes (title, body, status)",
  security: [{ bearerAuth: [] }],
  request: {
    params: paramsSchema,
    body: { content: { 'application/json': { schema: updateNoteSchema } } },
  },
  responses: {
    200: {
      description: 'The updated note',
      content: { 'application/json': { schema: noteSchema } },
    },
    404: notFound,
    ...commonErrorResponses,
  },
})

registry.registerPath({
  method: 'delete',
  path: '/api/v1/notes/{id}',
  summary: "Delete one of the caller's notes",
  security: [{ bearerAuth: [] }],
  request: { params: paramsSchema },
  responses: {
    204: { description: 'Deleted' },
    404: notFound,
    ...commonErrorResponses,
  },
})
