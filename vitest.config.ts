import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@noto/shared-types': r('./packages/shared-types/src/index.ts'),
      '@noto/core': r('./packages/core/src/index.ts'),
      '@noto/storage/sqlite': r('./packages/storage/src/sqlite.ts'),
      '@noto/storage/dexie': r('./packages/storage/src/dexie.ts'),
      '@noto/storage': r('./packages/storage/src/index.ts'),
      '@noto/i18n': r('./packages/i18n/src/index.ts'),
      '@noto/editor': r('./packages/editor/src/index.ts'),
      '@noto/sync': r('./packages/sync/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['packages/**/test/**/*.test.ts'],
    reporters: ['default'],
  },
});
