import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

// `pnpm test:db`: integration tests against the local Postgres in
// docker-compose.yml. A scratch database is created and migrated from zero in
// globalSetup, so the dev database is never touched.
export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['test/db/**/*.test.ts'],
    globalSetup: ['./test/db/global-setup.ts'],
    // One scratch DB shared by all files; run them one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('.', import.meta.url)),
      'server-only': fileURLToPath(new URL('./test/mocks/server-only.ts', import.meta.url)),
    },
  },
})
