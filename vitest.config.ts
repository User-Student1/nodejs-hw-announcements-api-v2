import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    // Test mode: server does not start, logger is silent, rate limit is off
    env: { NODE_ENV: 'test' },
  },
})