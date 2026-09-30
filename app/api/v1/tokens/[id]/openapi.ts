import { registry } from '@/lib/openapi/registry'
import { commonErrorResponses, errorResponse } from '@/lib/openapi/common'
import { accessTokenSchema } from '@/lib/tokens/schemas'
import { tokenParamsSchema } from '../openapi'

registry.registerPath({
  method: 'delete',
  path: '/api/v1/tokens/{id}',
  summary: "Revoke one of the caller's personal access tokens (session cookie only)",
  request: { params: tokenParamsSchema },
  security: [{ cookieAuth: [] }],
  responses: {
    200: {
      description: 'The revoked token',
      content: { 'application/json': { schema: accessTokenSchema } },
    },
    404: errorResponse('No such token for the caller'),
    ...commonErrorResponses,
  },
})
