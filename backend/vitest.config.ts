import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Unit tests must not depend on backend/.env or a running database.
    env: { NODE_ENV: 'test' },
  },
});
