import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: { __APP_BUILD__: JSON.stringify('test') },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['fake-indexeddb/auto'],
  },
})
