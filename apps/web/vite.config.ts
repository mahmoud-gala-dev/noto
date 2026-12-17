import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * Writes a service worker that precaches every emitted asset, so the installed
 * app opens with no network at all. The cache name carries a hash of the file
 * list, which is what retires the previous cache on the next deploy.
 */
function offlineWorker(): { name: string; generateBundle: (options: unknown, bundle: Record<string, { type: string; fileName: string }>) => void } {
  return {
    name: 'noto-offline-worker',
    generateBundle(_options, bundle) {
      const files = Object.values(bundle)
        .filter((item) => item.type === 'asset' || item.type === 'chunk')
        .map((item) => item.fileName)
        // The PDF reader and the recogniser are large and only needed when a
        // file is indexed, so they are fetched on demand, not at install.
        .filter((name) => !name.endsWith('.map') && name !== 'sw.js')
        .filter((name) => !/tesseract|pdfjs|worker\.min/.test(name));
      const precache = ['./index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png', ...files.map((file) => `./${file}`)];
      const version = createHash('sha256').update(precache.join('|')).digest('hex').slice(0, 12);
      const worker = `const CACHE = 'noto-${version}';
const PRECACHE = ${JSON.stringify(precache, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const base = new URL('./', self.location.href).href;
    await cache.addAll(PRECACHE.map((path) => new URL(path, base).href));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request, { cache: 'no-store' });
        const cache = await caches.open(CACHE);
        cache.put(request, fresh.clone());
        return fresh;
      } catch (error) {
        const cache = await caches.open(CACHE);
        const shell = await cache.match(new URL('./index.html', self.location.href).href);
        if (shell) return shell;
        throw error;
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  })());
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker });
    },
  };
}

export default defineConfig(({ mode }) => {
  const desktop = mode === 'desktop';
  return {
    base: desktop ? './' : (process.env.NOTO_BASE ?? '/noto/'),
    plugins: [react(), ...(desktop ? [] : [offlineWorker()])],
    resolve: {
      alias: {
        '@noto/shared-types': r('../../packages/shared-types/src/index.ts'),
        '@noto/core': r('../../packages/core/src/index.ts'),
        '@noto/i18n': r('../../packages/i18n/src/index.ts'),
        '@noto/storage/sqlite': r('../../packages/storage/src/sqlite.ts'),
        '@noto/storage/dexie': r('../../packages/storage/src/dexie.ts'),
        '@noto/storage': r('../../packages/storage/src/index.ts'),
        '@noto/editor': r('../../packages/editor/src/index.ts'),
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
