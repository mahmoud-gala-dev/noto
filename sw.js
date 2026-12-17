const CACHE = 'noto-19b23a669800';
const PRECACHE = [
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./assets/index-CTFBbYET.js",
  "./assets/__vite-browser-external-DUyTmF6M.js",
  "./assets/ocr-ItmyXYEC.js",
  "./assets/pdf-D73-1KFS.js",
  "./assets/src-sR1Hbek0.js",
  "./assets/amiri-400-arabic-D0NIBXga.woff2",
  "./assets/amiri-400-latin-Czk41Rjn.woff2",
  "./assets/amiri-700-arabic-D8FrblyB.woff2",
  "./assets/amiri-700-latin-DIjoEGk6.woff2",
  "./assets/aref-ruqaa-400-arabic-AKnCEuAE.woff2",
  "./assets/aref-ruqaa-400-latin-BaTgTcXa.woff2",
  "./assets/cairo-400-arabic-DN15VWMM.woff2",
  "./assets/cairo-400-latin-Dh7otpdh.woff2",
  "./assets/cairo-700-arabic-D3nDedWX.woff2",
  "./assets/cairo-700-latin-C3GYtKbV.woff2",
  "./assets/caveat-400-latin-D6LQsQ_v.woff2",
  "./assets/dancing-script-400-latin--YrtvvVF.woff2",
  "./assets/index-Dmfea_eh.css",
  "./assets/inter-400-latin-C38fXH4l.woff2",
  "./assets/inter-700-latin-Yt3aPRUw.woff2",
  "./assets/jetbrains-mono-400-latin-V6pRDFza.woff2",
  "./assets/lateef-400-arabic-DELczkyx.woff2",
  "./assets/lateef-400-latin-CuGQ-B8I.woff2",
  "./assets/lora-400-latin-DnxXpLNu.woff2",
  "./assets/lora-700-latin-BHK4Pzk4.woff2",
  "./assets/noto-naskh-arabic-400-arabic-U_i0HMfG.woff2",
  "./assets/noto-naskh-arabic-400-latin-Dajb6q3W.woff2",
  "./assets/noto-naskh-arabic-700-arabic-BdBAMxnO.woff2",
  "./assets/noto-naskh-arabic-700-latin-CG_vrPqD.woff2",
  "./assets/patrick-hand-400-latin-B7HHA2Vw.woff2",
  "./assets/reem-kufi-400-arabic-DtbpzZsC.woff2",
  "./assets/reem-kufi-400-latin-Za7ilK7N.woff2",
  "./assets/reem-kufi-700-arabic-D4RhYlR1.woff2",
  "./assets/reem-kufi-700-latin-D4MLSEVm.woff2",
  "./assets/tajawal-400-arabic-CyCXRvzh.woff2",
  "./assets/tajawal-400-latin-BVNSOH3d.woff2",
  "./assets/tajawal-700-arabic-D2-eand5.woff2",
  "./assets/tajawal-700-latin-BypgxfGb.woff2"
];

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
