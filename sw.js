/* The shell is versioned as a unit. Bump VERSION whenever shell files change. */
const VERSION = 'v6';
const SCOPE = self.registration.scope;
const PREFIX = 'liftlog-shell:' + encodeURIComponent(SCOPE) + ':';
const CACHE = PREFIX + VERSION;
const DEMOS = CACHE + ':demos';
const FILES = [
  'index.html', 'core.js', 'app.js', 'manifest.webmanifest', 'icon.png',
  'insights.js', 'quick.js', 'momentum.css', 'momentum.js',
  'form-cues.js', 'training.js', 'studio.js', 'builder.js', 'review.js'
];
const ASSETS = new Map(FILES.map(file => [new URL(file, SCOPE).href, file]));
const INDEX = new URL('index.html', SCOPE).href;

function validResponse(response, url, file) {
  if (!response || response.status !== 200 || response.type !== 'basic' ||
      response.redirected || response.url !== url) return false;
  const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (file.endsWith('.html')) return type === 'text/html';
  if (file.endsWith('.js')) return ['text/javascript', 'application/javascript', 'application/x-javascript'].includes(type);
  if (file.endsWith('.css')) return type === 'text/css';
  if (file.endsWith('.png')) return type === 'image/png';
  return ['application/manifest+json', 'application/json', 'text/plain'].includes(type);
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Fetch and validate the entire release before publishing any cached files.
    const responses = await Promise.all([...ASSETS].map(async ([url, file]) => {
      const response = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin', redirect: 'error' }));
      if (!validResponse(response, url, file)) throw new Error('Invalid shell response: ' + file);
      return [url, response];
    }));
    try {
      const cache = await caches.open(CACHE);
      for (const [url, response] of responses) await cache.put(url, response);
    } catch (error) {
      await caches.delete(CACHE);
      throw error;
    }
    // Leave the new worker waiting until existing clients close. This keeps
    // open sessions on one release throughout installation.
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE && key !== DEMOS) await caches.delete(key);
      // The previous worker used a global name. Remove it only when every
      // entry belongs to this app's scope.
      if (/^liftlog-v\d+$/.test(key)) {
        const entries = await (await caches.open(key)).keys();
        if (entries.length && entries.every(request => request.url.startsWith(SCOPE))) await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== new URL(SCOPE).origin) return;
  const demoBase = new URL('demos/', SCOPE).href;
  if (!url.search && !url.hash && url.href.startsWith(demoBase) &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*\.mp4$/.test(url.href.slice(demoBase.length))) {
    event.respondWith((async () => {
      let cache;
      try {
        cache = await caches.open(DEMOS);
        const cached = await cache.match(url.href);
        if (cached) return cached;
      } catch (_) {}
      const response = await fetch(request);
      const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (response.status === 200 && response.type === 'basic' && !response.redirected &&
          response.url === url.href && type === 'video/mp4' && !response.headers.has('content-range')) {
        // Storage failures should never prevent playback.
        try { if (cache) await cache.put(url.href, response.clone()); } catch (_) {}
      }
      return response;
    })());
    return;
  }
  // Only app entry navigations may ignore query strings. Other requests
  // must match a shell URL exactly, including the absence of a query.
  const isEntry = request.mode === 'navigate' &&
    (url.pathname === new URL(SCOPE).pathname || url.origin + url.pathname === INDEX);
  const key = isEntry ? INDEX : url.href;
  if (!ASSETS.has(key)) return;
  event.respondWith((async () => {
    const cached = await (await caches.open(CACHE)).match(key);
    if (cached) return cached;
    // A browser may evict storage. Fetch the exact shell asset without
    // populating a potentially incomplete or mixed-version cache.
    return fetch(request);
  })());
});
