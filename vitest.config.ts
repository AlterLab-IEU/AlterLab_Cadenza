import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', setupFiles: ['tests/helpers/storage.ts'], include: ['tests/**/*.test.ts'] },
});
