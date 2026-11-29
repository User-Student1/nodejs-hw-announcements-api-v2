import 'dotenv/config'
import { defineConfig } from 'vitest/config'

// Tests always run against a separate database, never the main one
const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  'postgresql://user:password@localhost:5432/announcements_test?schema=public'

export default defineConfig({
  test: {
    globals: true,
    // Test mode: server does not start, logger is silent, rate limit is off
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
    },
  },
})