import { defineConfig } from 'vitest/config';

// Game-logic suites live in tests/; src/core/*.test.ts use node:test and run under tsx (see package.json "test").
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
});
