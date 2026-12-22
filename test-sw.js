/* Run with node test-sw.js. No browser or dependencies required. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname + '/sw.js', 'utf8');
const scope = 'https://example.test/liftlog/';
const stores = new Map();
const listeners = {};
let offline = false, bad = '', claimed = false, calls = [];
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css',
  png: 'image/png', webmanifest: 'application/manifest+json', mp4: 'video/mp4' };
class Request {
  constructor(url, options = {}) {
    this.url = url;
    this.options = options;
    this.method = 'GET';
    this.mode = 'cors';
    this.headers = new Map();
  }
}
const caches = {
  async keys() { return [...stores.keys()]; },
  async delete(name) { return stores.delete(name); },
  async open(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      async put(url, response) { store.set(url, response); },
      async match(url) { return store.get(url); },
      async keys() { return [...store.keys()].map(url => ({ url })); }
    };
  }
};
async function fetch(request) {
  const url = request.url;
  calls.push(url);
  if (offline) throw new Error('offline');
  const type = types[new URL(url).pathname.split('.').pop()];
  const response = {
    url: bad === 'redirect' ? url + '?redirect' : url,
    status: bad === 'partial' ? 206 : bad === 'error' ? 404 : 200,
    type: 'basic', redirected: bad === 'redirect',
    headers: new Map([['content-type', bad === 'html' ? 'text/html' : type]])
  };
  if (bad === 'range') response.headers.set('content-range', 'bytes 0-1/100');
  response.clone = () => ({ ...response });
  return response;
}
vm.runInNewContext(source, {
  URL, Request, fetch, caches,
  self: {
    registration: { scope },
    clients: { async claim() { claimed = true; } },
    addEventListener(name, fn) { listeners[name] = fn; }
  }
});
function lifecycle(name) {
  let result;
  listeners[name]({ waitUntil(promise) { result = promise; } });
  return result;
}
function request(path, options = {}) {
  let result;
  const req = Object.assign(new Request(new URL(path, scope).href), options);
  listeners.fetch({ request: req, respondWith(promise) { result = promise; } });
  return result;
}
(async () => {
  for (bad of ['partial', 'error', 'redirect', 'html']) {
    await assert.rejects(lifecycle('install'));
    assert.equal(stores.size, 0, 'failed installs must not publish a cache');
  }
  bad = '';
  await lifecycle('install');
  const cacheName = [...stores.keys()][0];
  assert.equal(stores.get(cacheName).size, 14);
  assert(!calls.some(url => url.includes('/data/')));
  assert(!calls.some(url => url.includes('/demos/')));
  await caches.open('other-app');
  await caches.open('liftlog-v3');
  await (await caches.open('liftlog-v3')).put(scope + 'app.js', {});
  await (await caches.open('liftlog-v2')).put('https://example.test/other/app.js', {});
  await caches.open(cacheName.replace(/v6$/, 'v5'));
  await caches.open(cacheName + ':demos');
  await caches.open(cacheName.replace(/v6$/, 'v5') + ':demos');
  await lifecycle('activate');
  assert(claimed);
  assert(stores.has('other-app') && stores.has('liftlog-v2'));
  assert(!stores.has('liftlog-v3') && !stores.has(cacheName.replace(/v6$/, 'v5')));
  assert(stores.has(cacheName + ':demos') && !stores.has(cacheName.replace(/v6$/, 'v5') + ':demos'));
  offline = true;
  assert.equal((await request('./?launch=1', { mode: 'navigate' })).url, scope + 'index.html');
  assert.equal((await request('index.html?launch=1', { mode: 'navigate' })).url, scope + 'index.html');
  for (const file of ['core.js', 'app.js', 'insights.js', 'quick.js', 'momentum.css', 'momentum.js', 'form-cues.js', 'training.js', 'studio.js', 'builder.js', 'review.js', 'icon.png', 'manifest.webmanifest']) {
    assert.equal((await request(file)).url, scope + file);
  }
  for (const path of ['data/program.json', 'data/sessions/2026.json', 'COACH.md', 'missing.js',
    'app.js?token=secret', 'https://api.github.com/user', 'https://example.test/other/app.js']) {
    assert.equal(request(path), undefined, 'must leave non-shell requests alone: ' + path);
  }
  assert.equal(request('app.js', { method: 'POST' }), undefined);
  assert.equal(request('app.js', { headers: new Map([['range', 'bytes=0-5']]) }), undefined);
  assert.equal(request('missing.json', { mode: 'navigate' }), undefined);
  offline = false;
  const demo = 'demos/box-jump.mp4';
  for (bad of ['partial', 'error', 'redirect', 'html', 'range']) {
    await request(demo);
    assert.equal(stores.get(cacheName + ':demos').size, 0, 'invalid clip must not be cached: ' + bad);
  }
  bad = '';
  await request(demo);
  assert.equal(stores.get(cacheName + ':demos').size, 1);
  offline = true;
  assert.equal((await request(demo)).url, scope + demo);
  await assert.rejects(request('demos/broad-jump.mp4'));
  for (const path of ['demos/box-jump.mp4?token=secret', 'demos/Box-Jump.mp4',
    'demos/user_data.mp4', 'demos/nested/clip.mp4', 'https://example.test/other/demos/box-jump.mp4',
    'https://other.test/liftlog/demos/box-jump.mp4']) {
    assert.equal(request(path), undefined);
  }
  assert.equal(request(demo, { headers: new Map([['range', 'bytes=0-5']]) }), undefined);
  console.log('Service worker tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
