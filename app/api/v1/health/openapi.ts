import { registry } from '@/lib/openapi/registry'
import { errorResponse } from '@/lib/openapi/common'
import { healthSchema } from '@/lib/users/schemas'

registry.registerPath({
  method: 'get',
  path: '/api/v1/health',
  summary: 'Liveness plus a database round trip. No authentication.',
  responses: {
    200: {
      description: 'Serving; the database answered',
      content: { 'application/json': { schema: healthSchema } },
    },
    503: errorResponse('The database did not answer'),
  },
})
