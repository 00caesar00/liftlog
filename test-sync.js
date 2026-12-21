'use strict';
const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const C = require('./core.js');

const blobSha = text => createHash('sha1').update('blob ' + Buffer.byteLength(text) + '\0').update(text).digest('hex');
const session = (id, date = '2026-01-01') => ({ id, date, day: 'Upper A', ex: [] });
const settings = { owner: 'o', repo: 'r', branch: 'main', token: 'test-token', apiKey: 'test-key', unit: 'kg' };
const database = (sessions, extra = {}) => C.migrate({ v: 2, sessions, settings, ...extra });
const response = (status, body) => ({
  ok: status < 300, status, json: async () => body, text: async () => typeof body === 'string' ? body : JSON.stringify(body)
});

function remote(initialFiles) {
  const commits = new Map(), trees = new Map(), blobs = new Map();
  const g = { head: '', beforePatch: null, onRead: null, patches: 0, reads: [] };
  let id = 0;
  function putBlob(text) {
    const sha = blobSha(text);
    blobs.set(sha, text);
    return sha;
  }
  function putCommit(files, parent) {
    const tree = 't' + ++id, sha = 'c' + id;
    trees.set(tree, files);
    commits.set(sha, { parent, tree: { sha: tree } });
    return sha;
  }
  g.file = (path, head = g.head) => blobs.get(trees.get(commits.get(head).tree.sha)[path]);
  g.edit = changes => {
    const files = g.head ? { ...trees.get(commits.get(g.head).tree.sha) } : {};
    for (const [path, text] of Object.entries(changes)) {
      if (text === null) delete files[path]; else files[path] = putBlob(text);
    }
    g.head = putCommit(files, g.head);
  };
  g.edit(initialFiles);
  g.fetch = async (url, options) => {
    const req = new URL(url);
    const path = req.pathname.replace('/repos/o/r', '');
    const method = options.method;
    const body = options.body && JSON.parse(options.body);
    if (method === 'GET') {
      if (path === '/git/ref/heads/main') return response(200, { object: { sha: g.head } });
      if (path.startsWith('/git/commits/')) return response(200, commits.get(path.split('/').pop()));
      if (path.startsWith('/git/trees/')) return response(200, {
        tree: Object.entries(trees.get(path.split('/').pop())).map(([path, sha]) => ({ path, sha }))
      });
      if (path.startsWith('/contents/')) {
        const name = path.slice('/contents/'.length), ref = req.searchParams.get('ref');
        g.reads.push({ name, ref });
        if (g.onRead) g.onRead(name);
        const text = g.file(name, ref === 'main' ? g.head : ref);
        return text === undefined ? response(404, {}) : response(200, text);
      }
    }
    if (method === 'POST' && path === '/git/trees') {
      const files = { ...trees.get(body.base_tree) };
      for (const e of body.tree) {
        if (e.sha === null) delete files[e.path]; else files[e.path] = e.sha || putBlob(e.content);
      }
      const sha = 't' + ++id;
      trees.set(sha, files);
      return response(201, { sha });
    }
    if (method === 'POST' && path === '/git/commits') {
      return response(201, { sha: putCommit(trees.get(body.tree), body.parents[0]) });
    }
    if (method === 'PATCH' && path === '/git/refs/heads/main') {
      g.patches++;
      assert.equal(body.force, false);
      if (g.beforePatch) {
        const change = g.beforePatch;
        g.beforePatch = null;
        change();
      }
      if (commits.get(body.sha).parent !== g.head) return response(422, 'not a fast-forward');
      g.head = body.sha;
      return response(200, {});
    }
    assert.fail('Unimplemented mock request ' + method + ' ' + path);
  };
  return g;
}

function phone(g, db, legacy = false) {
  const key = legacy ? 'liftlog.db.v1' : 'liftlog.db';
  const storage = new Map([[key, JSON.stringify(db)]]);
  const warnings = [], prompts = [];
  const window = {};
  const realm = vm.createContext({
    window, document: { querySelector: () => null }, crypto: webcrypto, TextEncoder, fetch: g.fetch,
    clearTimeout, setTimeout, console: { error: error => warnings.push(error.message) },
    confirm: message => { prompts.push(message); return true; },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }
  });
  for (const file of ['core.js', 'quick.js', 'insights.js', 'app.js']) {
    vm.runInContext(readFileSync(new URL(file, 'file:' + __dirname + '/'), 'utf8'), realm, { filename: file });
  }
  vm.runInContext('render = () => {}', realm);
  return { storage, warnings, prompts, eval: script => vm.runInContext(script, realm) };
}

(async () => {
  const one = session('one'), two = session('two', '2026-01-02');
  const base = database([one]);
  const g = remote(C.repoFiles(base));
  // A second tab has already finished a workout. A stale tab must not save,
  // merge a backup into the stale log, restore over it or publish it remotely.
  const secondTab = phone(g,base);
  const newerText = JSON.stringify(database([one,two]));
  secondTab.storage.set('liftlog.db',newerText);
  assert.equal(secondTab.eval('db.coachNotes="stale"; save(true)'),false);
  assert.equal(secondTab.eval('paused'),true);
  assert.equal(await secondTab.eval('syncNow(true)'),false);
  assert.equal(await secondTab.eval('restoreFromGitHub()'),false);
  secondTab.eval('recoverSessions({sessions:[{id:"other",date:"2026-01-03",ex:[]}]})');
  assert.equal(secondTab.storage.get('liftlog.db'),newerText);
  assert.equal(g.patches,0);
  const outOfSpace = phone(g,base);
  assert.equal(outOfSpace.eval('localStorage.setItem=()=>{throw Error("quota")}; save(true)'),false);
  assert.equal(outOfSpace.eval('paused'),true);
  assert.equal(outOfSpace.storage.get('liftlog.db'),JSON.stringify(base));

  const current = phone(g, base);
  const stale = phone(g, base);
  assert.equal(await stale.eval('syncNow(true)'), true);

  current.eval('db.coachNotes = "Updated locally"; save(true)');
  // This v2 installation began from a matching copy, even though the first sync includes local edits.
  g.beforePatch = () => g.edit({ 'COACH.md': 'A concurrent documentation edit' });
  const patchesBeforeDocs = g.patches;
  assert.equal(await current.eval('syncNow(true)'), true);
  assert.equal(g.patches, patchesBeforeDocs + 2);
  assert.equal(g.file('COACH.md'), 'A concurrent documentation edit');
  assert.equal(JSON.parse(g.file('data/meta.json')).coachNotes, 'Updated locally');

  stale.eval('db.sessions[0].notes = "Offline edit"; save(true)');
  assert.equal(await stale.eval('syncNow(true)'), false);
  assert.equal(stale.eval('db.dirty'), true);
  assert.match(stale.warnings.at(-1), /different LiftLog data/);
  assert.equal(JSON.parse(g.file('data/meta.json')).coachNotes, 'Updated locally');

  current.eval('db.coachNotes = "Another edit"; save(true)');
  g.beforePatch = () => g.edit(C.repoFiles(database([one, two], { coachNotes: 'Remote addition' })));
  const patchesBeforeData = g.patches;
  assert.equal(await current.eval('syncNow(true)'), false);
  assert.equal(g.patches, patchesBeforeData + 1);
  assert.equal(current.eval('db.dirty'), true);
  assert.equal(JSON.parse(g.file('data/sessions/2026.json')).sessions.length, 2);

  const divergent = phone(g, database([session('local-only'), two]));
  assert.equal(await divergent.eval('syncNow(true)'), false);
  const pinnedHead = g.head;
  g.onRead = name => {
    if (name === 'data/meta.json') {
      g.onRead = null;
      g.edit(C.repoFiles(database([two], { coachNotes: 'Newer commit' })));
    }
  };
  g.reads.length = 0;
  assert.equal(await divergent.eval('restoreFromGitHub()'), true);
  assert.equal(divergent.prompts.length, 1); // The two copies had the same count and different session IDs.
  assert.ok(g.reads.length >= 2 && g.reads.every(read => read.ref === pinnedHead));
  assert.equal(divergent.eval('db.sessions.map(s => s.id).join(",")'), 'one,two');
  assert.equal(divergent.eval('db.settings.token'), settings.token);
  assert.equal(divergent.eval('db.settings.unit'), 'kg');
  const backup = JSON.parse(divergent.storage.get('liftlog.restoreBackup'));
  assert.equal(backup.sessions[0].id, 'local-only');
  assert.equal(backup.settings.token, '');
  assert.equal(backup.settings.apiKey, '');

  g.onRead = () => { g.onRead = null; divergent.eval('db.coachNotes = "Entered while restoring"; save(true)'); };
  assert.equal(await divergent.eval('restoreFromGitHub()'), false);
  assert.equal(divergent.eval('db.coachNotes'), 'Entered while restoring');
  assert.equal(divergent.eval('db.dirty'), true);
  assert.deepEqual(JSON.parse(divergent.storage.get('liftlog.restoreBackup')), backup);

  const active = phone(g, database([two], { active: session('active') }));
  assert.equal(await active.eval('restoreFromGitHub()'), true);
  assert.equal(active.eval('db.active.id'), 'active');
  assert.equal(active.eval('db.dirty'), true);

  const invalid = phone(g, { v: 2, sessions: [{ date: 'invalid' }] });
  const original = invalid.storage.get('liftlog.db');
  invalid.eval('save(true)');
  assert.equal(invalid.storage.get('liftlog.db'), original);
  assert.equal(invalid.eval('unreadable'), true);

  const corruptRepo = remote(C.repoFiles(base));
  const intact = phone(corruptRepo, base);
  const untouched = intact.storage.get('liftlog.db');
  corruptRepo.edit({ 'data/sessions/2026.json': '{"sessions":[{"date":"2026-01-01"}]}' });
  assert.equal(await intact.eval('restoreFromGitHub()'), false);
  assert.equal(intact.storage.get('liftlog.db'), untouched);
  const recovery = phone(g, database([one]));
  recovery.eval('recoverSessions({sessions: [{id:"one",date:"2026-01-01",notes:"conflict",ex:[]},{id:"fresh",date:"2026-03-01",ex:[]}]})');
  assert.equal(recovery.eval('db.sessions.length'), 2);
  assert.equal(recovery.eval('db.sessions[0].notes'), undefined);
  assert.equal(recovery.eval('db.dirty'), true);
  assert.equal(JSON.parse(recovery.storage.get('liftlog.db')).sessions[1].id, 'fresh');
  assert.throws(() => recovery.eval('recoverSessions({sessions:[{id:"x",date:"2026-03-03",ex:[]},{}]})'), /Invalid workout/);
  assert.throws(() => recovery.eval('recoverSessions({settings:{unit:"lb"},sessions:[]})'), /units differ/);
  assert.equal(recovery.eval('db.sessions.length'), 2);
  const legacy = { v: 1, sessions: [one], settings };
  const legacyFile = JSON.stringify({ v: 1, sessions: [one] });
  const legacyRemote = remote({ 'data/log.json': legacyFile });
  const migrating = phone(legacyRemote, legacy, true);
  migrating.eval('db.sessions.push({ id: "new", date: "2026-01-03", day: "Lower A", ex: [] }); save(true)');
  assert.equal(await migrating.eval('syncNow(true)'), true);
  assert.equal(legacyRemote.file('data/backup/log-v1.json'), legacyFile);
  assert.equal(legacyRemote.file('data/log.json'), undefined);

  console.log('Sync baseline, conflict retries, pinned restore, local backup, and v1 upgrade passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
