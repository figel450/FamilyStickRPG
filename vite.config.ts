import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
    sourcemap: false,
    emptyOutDir: true
  },
  test: {
    environment: 'node',
    include: ['src/tests/**/*.test.ts'],
    globals: false,
    restoreMocks: true
  }
});
