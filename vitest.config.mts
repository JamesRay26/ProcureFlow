import { defineConfig } from 'vitest/config';
// ESM extension also supports Vite's native config loader.
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: { include: ['src/tests/**/*.test.ts'], fileParallelism: false, testTimeout: 15000, hookTimeout: 30000 },
});
