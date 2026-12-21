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
  png: 'image/png', webmanifest: 'application/manifest+json' };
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
  return {
    url: bad === 'redirect' ? url + '?redirect' : url,
    status: bad === 'partial' ? 206 : bad === 'error' ? 404 : 200,
    type: 'basic', redirected: bad === 'redirect',
    headers: new Map([['content-type', bad === 'html' ? 'text/html' : type]])
  };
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
  assert.equal(stores.get(cacheName).size, 9);
  assert(!calls.some(url => url.includes('/data/')));
  await caches.open('other-app');
  await caches.open('liftlog-v3');
  await (await caches.open('liftlog-v3')).put(scope + 'app.js', {});
  await (await caches.open('liftlog-v2')).put('https://example.test/other/app.js', {});
  await caches.open(cacheName.replace(/v4$/, 'v3'));
  await lifecycle('activate');
  assert(claimed);
  assert(stores.has('other-app') && stores.has('liftlog-v2'));
  assert(!stores.has('liftlog-v3') && !stores.has(cacheName.replace(/v4$/, 'v3')));
  offline = true;
  assert.equal((await request('./?launch=1', { mode: 'navigate' })).url, scope + 'index.html');
  assert.equal((await request('index.html?launch=1', { mode: 'navigate' })).url, scope + 'index.html');
  for (const file of ['core.js', 'app.js', 'insights.js', 'quick.js', 'momentum.css', 'momentum.js', 'icon.png', 'manifest.webmanifest']) {
    assert.equal((await request(file)).url, scope + file);
  }
  for (const path of ['data/program.json', 'data/sessions/2026.json', 'COACH.md', 'missing.js',
    'app.js?token=secret', 'https://api.github.com/user', 'https://example.test/other/app.js']) {
    assert.equal(request(path), undefined, 'must leave non-shell requests alone: ' + path);
  }
  assert.equal(request('app.js', { method: 'POST' }), undefined);
  assert.equal(request('app.js', { headers: new Map([['range', 'bytes=0-5']]) }), undefined);
  assert.equal(request('missing.json', { mode: 'navigate' }), undefined);
  console.log('Service worker tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
