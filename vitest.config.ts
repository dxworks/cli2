import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    conditions: ['@cli-new/source'],
  },
  test: {
    globals: true,
    environment: 'node',
    // Nx caches build outputs (including compiled tests) under .nx/cache, and
    // compiled tests also land in packages/*/dist. Only run the TS sources.
    exclude: [...configDefaults.exclude, '**/.nx/**', '**/dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        '**/*.spec.ts',
        '**/*.test.ts',
      ],
    },
  },
});
