import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig(({ mode }) => {
  const desktop = mode === 'desktop';
  return {
    base: desktop ? './' : (process.env.NOTO_BASE ?? '/noto/'),
    plugins: [react()],
    resolve: {
      alias: {
        '@noto/shared-types': r('../../packages/shared-types/src/index.ts'),
        '@noto/core': r('../../packages/core/src/index.ts'),
        '@noto/i18n': r('../../packages/i18n/src/index.ts'),
        '@noto/storage/sqlite': r('../../packages/storage/src/sqlite.ts'),
        '@noto/storage/dexie': r('../../packages/storage/src/dexie.ts'),
        '@noto/storage': r('../../packages/storage/src/index.ts'),
        '@noto/editor': r('../../packages/editor/src/index.tsx'),
        '@noto/ui/styles.css': r('../../packages/ui/src/styles.css'),
        '@noto/ui': r('../../packages/ui/src/index.tsx'),
      },
    },
    build: {
      outDir: desktop ? 'dist-desktop' : 'dist',
      emptyOutDir: true,
      target: 'es2022',
      sourcemap: false,
    },
  };
});
