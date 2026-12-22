import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    env: {
      NODE_ENV: 'test',
      LOGIN_RATE_LIMIT: '8',
      JWT_SECRET: 'test-secret',
    },
  },
});
