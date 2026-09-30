import { z } from 'zod'
import { registry } from '@/lib/openapi/registry'

export const accessTokenSchema = registry.register(
  'AccessToken',
  z.object({
    id: z.uuid(),
    name: z.string().min(1).max(100),
    prefix: z.string(),
    created_at: z.iso.datetime(),
    last_used_at: z.iso.datetime().nullable(),
    revoked_at: z.iso.datetime().nullable(),
  })
)

export const createdAccessTokenSchema = registry.register(
  'CreatedAccessToken',
  accessTokenSchema.extend({
    token: z.string().describe('The secret. Shown once; only its hash is stored.'),
  })
)

export const accessTokensListSchema = registry.register(
  'AccessTokensList',
  z.object({ data: z.array(accessTokenSchema) })
)

export const createAccessTokenSchema = registry.register(
  'CreateAccessTokenInput',
  z.object({ name: z.string().trim().min(1).max(100) })
)

export type AccessToken = z.infer<typeof accessTokenSchema>
export type CreatedAccessToken = z.infer<typeof createdAccessTokenSchema>
export type CreateAccessTokenInput = z.infer<typeof createAccessTokenSchema>
