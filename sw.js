// Movie Recap MM — service worker
// Lets the installed app open without a connection, and adds Cross-Origin-Isolation
// (COOP + COEP: credentialless) on supporting browsers so Nara Mini 1 ONNX WASM can run
// across 4–6 CPU threads via SharedArrayBuffer (~3x faster speech generation).
const CACHE = 'recap-mm-v5';
const SHELL = ['./', './index.html', './nara_web.js', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './qr-telegram.png'];
const CDN_HOSTS = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

function supportsCredentialless() {
  const ua = (self.navigator && self.navigator.userAgent) || '';
  if (/Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/.test(ua)) return false;
  return true;
}

function withIsolationHeaders(res) {
  if (!res || !res.ok || res.status === 204 || res.type === 'opaque' || !supportsCredentialless()) return res;
  const headers = new Headers(res.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // App page and files: network first, cache as fallback, with COOP/COEP headers for multi-threaded WASM
  if (url.origin === location.origin) {
    e.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
          return withIsolationHeaders(res);
        })
        .catch(() => caches.match(req, { ignoreSearch: true })
          .then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined))
          .then(r => withIsolationHeaders(r)))
    );
    return;
  }

  // CDN libraries, WASM binaries, and fonts: cache first, refresh in background
  if (CDN_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.match(req).then(cached => {
        const net = fetch(req).then(res => {
          if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
          return res;
        }).catch(() => cached);
        return cached || net;
      })
    );
  }
  // everything else (proxy, Gemini, Hugging Face models, subtitle sites): straight to the network
});
