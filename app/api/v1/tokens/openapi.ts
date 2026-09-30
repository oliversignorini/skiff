import { z } from 'zod'
import { registry } from '@/lib/openapi/registry'
import { commonErrorResponses } from '@/lib/openapi/common'
import {
  accessTokensListSchema,
  createAccessTokenSchema,
  createdAccessTokenSchema,
} from '@/lib/tokens/schemas'

export const tokenParamsSchema = z.object({ id: z.uuid() })

// Token management needs the browser session cookie: a personal access token
// cannot mint or revoke tokens, so a leaked one can't entrench itself.
registry.registerPath({
  method: 'get',
  path: '/api/v1/tokens',
  summary: "List the caller's personal access tokens (session cookie only)",
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'Tokens, newest first',
      content: { 'application/json': { schema: accessTokensListSchema } },
    },
    ...commonErrorResponses,
  },
})

registry.registerPath({
  method: 'post',
  path: '/api/v1/tokens',
  summary: 'Create a personal access token (session cookie only). The secret is returned once.',
  request: { body: { content: { 'application/json': { schema: createAccessTokenSchema } } } },
  security: [{ cookieAuth: [] }],
  responses: {
    201: {
      description: 'The token, including its secret',
      content: { 'application/json': { schema: createdAccessTokenSchema } },
    },
    ...commonErrorResponses,
  },
})
