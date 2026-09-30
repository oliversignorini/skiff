import { z } from 'zod'
import { registry } from '@/lib/openapi/registry'

export const profileSchema = registry.register(
  'Profile',
  z.object({ id: z.string(), email: z.email(), name: z.string() })
)

export const healthSchema = registry.register(
  'Health',
  z.object({ ok: z.boolean(), db: z.boolean() })
)

export type Profile = z.infer<typeof profileSchema>
