import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import { plugin as shadcn } from '@shadcn/lint'

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    '.next*/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
    'openapi.json',
    '.factory/**',
  ]),
  // Design-system guard (software-factory profile): app code composes
  // components/ui + the theme tokens in app/globals.css instead of
  // restyling them or reaching for raw colours / arbitrary values.
  // components/ui itself defines the primitives, so it is exempt.
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    ignores: ['components/ui/**'],
    plugins: { shadcn },
    settings: {
      shadcn: {
        ui: '@/components/ui',
        note: 'Use components/ui + app/globals.css tokens; see AGENTS.md > Design system.',
      },
    },
    rules: {
      'shadcn/no-restyle': 'error',
      'shadcn/no-raw-colors': 'error',
      'shadcn/no-arbitrary-values': 'error',
      'shadcn/no-inline-styles': 'error',
      'shadcn/no-unknown-classes': 'error',
      'shadcn/require-static-classes': 'error',
    },
  },
  // API-first guard: no data access outside the service layer. Queries live in
  // lib/<domain>/service.ts (every one scoped by user_id) and are called from
  // a Server Component/Action (cookie session) or app/api/v1 (cookie or
  // Bearer token). Pages and handlers may call getDb() to pass a handle to a
  // service, but never import the ORM, the driver or the schema -- see AGENTS.md.
  {
    files: ['**/*.{js,jsx,ts,tsx}'],
    ignores: ['lib/**', 'scripts/**', 'test/**', 'drizzle.config.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['drizzle-orm', 'drizzle-orm/*', 'pg', '@neondatabase/*', '@/lib/db/schema'],
              message:
                'No direct database access here. Add/extend a lib/<domain>/service.ts instead.',
            },
          ],
        },
      ],
    },
  },
  // Rate-limit guard: the app talks to auth through the Better Auth client (HTTP
  // to /api/auth/*), where the limiter runs. Importing the server auth object in
  // app code invites auth.api.* calls from server actions, which skip the
  // limiter. Only the /api/auth route handler may import it. (Restated here in
  // full because a later flat-config block replaces an earlier one's options.)
  {
    files: ['app/**/*.{ts,tsx}'],
    ignores: ['app/api/auth/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/lib/auth/auth',
              message:
                'Use the Better Auth client (@/lib/auth/client) so requests hit /api/auth/* and the rate limiter. See AGENTS.md.',
            },
          ],
          patterns: [
            {
              group: ['drizzle-orm', 'drizzle-orm/*', 'pg', '@neondatabase/*', '@/lib/db/schema'],
              message:
                'No direct database access here. Add/extend a lib/<domain>/service.ts instead.',
            },
          ],
        },
      ],
    },
  },
])

export default eslintConfig
