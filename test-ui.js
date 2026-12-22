/* End-to-end test in a real DOM with a fake GitHub and a fake Claude API.
   Starts from a v1 phone database built from the real log, so the upgrade path is exercised.
   Run: npm i jsdom && node test-ui.js                                                        */
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM } = require('jsdom');

const read = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const logV1Text = fs.existsSync(path.join(__dirname, 'data/log.json')) ? read('data/log.json') : read('data/backup/log-v1.json');
const logV1 = JSON.parse(logV1Text);
const gitSha = t => nodeCrypto.createHash('sha1').update('blob ' + Buffer.byteLength(t) + '\0').update(t).digest('hex');

/* ---- fake GitHub: refs, commits, trees, blobs ---- */
const gh = { head: 'c0', commits: { c0: { tree: 't0', parent: null, message: 'init' } }, trees: {}, blobs: {}, n: 0 };
function putTree(entries) { const id = 't' + (++gh.n); gh.trees[id] = entries; return id; }
function blob(text) { const s = gitSha(text); gh.blobs[s] = text; return s; }
gh.trees.t0 = ['COACH.md', 'data/program.json', 'data/index.json'].map(p => ({ path: p, type: 'blob', mode: '100644', sha: blob(read(p)) }))
  .concat([{ path: 'data/log.json', type: 'blob', mode: '100644', sha: blob(logV1Text) }]);
const repoFile = (p, head = gh.head) => { const e = gh.trees[gh.commits[head].tree].find(x => x.path === p); return e ? gh.blobs[e.sha] : null; };
function webEdit(p, text) {            // simulate an edit in GitHub's web editor
  const entries = gh.trees[gh.commits[gh.head].tree].filter(x => x.path !== p).concat([{ path: p, type: 'blob', mode: '100644', sha: blob(text) }]);
  const c = 'c' + (++gh.n); gh.commits[c] = { tree: putTree(entries), parent: gh.head, message: 'web edit' }; gh.head = c;
}
const resp = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });
let claudeCalls = [];
async function fakeFetch(url, opts) {
  opts = opts || {};
  const u = new URL(url, 'https://x.github.io/liftlog/'); const m = (opts.method || 'GET').toUpperCase();
  const body = opts.body ? JSON.parse(opts.body) : null;
  if (u.hostname === 'api.anthropic.com') {
    claudeCalls.push({ headers: opts.headers, body });
    return resp(200, { content: [{ type: 'text', text: 'Lower B next. Leg press hit 4x12 so +10 lb.\n\n```\nDAY: Lower B\nFOCUS: hinge\nRomanian Deadlift | 4x6-8 @2RIR 215lb rest 180\nLeg Press | 4x10-12 @2RIR 340lb rest 150\n```' }] });
  }
  if (u.hostname !== 'api.github.com') {
    if (u.pathname.endsWith('program.json')) return resp(200, JSON.parse(read('data/program.json')));
    if (u.pathname.endsWith('COACH.md')) return resp(200, read('COACH.md'));
    return resp(404, 'nope');
  }
  const p = u.pathname.replace('/repos/o/liftlog', '');
  if (m === 'GET' && p === '/git/ref/heads/main') return resp(200, { object: { sha: gh.head } });
  if (m === 'GET' && p.startsWith('/git/commits/')) { const c = gh.commits[p.split('/').pop()]; return c ? resp(200, { tree: { sha: c.tree } }) : resp(404, {}); }
  if (m === 'GET' && p.startsWith('/git/trees/')) return resp(200, { tree: gh.trees[p.split('/').pop()] });
  if (m === 'POST' && p === '/git/trees') {
    let entries = gh.trees[body.base_tree].slice();
    body.tree.forEach(e => {
      entries = entries.filter(x => x.path !== e.path);
      if (e.sha === null) return;
      entries.push({ path: e.path, type: 'blob', mode: e.mode, sha: e.content !== undefined ? blob(e.content) : e.sha });
    });
    return resp(201, { sha: putTree(entries) });
  }
  if (m === 'POST' && p === '/git/commits') { const c = 'c' + (++gh.n); gh.commits[c] = { tree: body.tree, parent: body.parents[0], message: body.message }; return resp(201, { sha: c }); }
  if (m === 'PATCH' && p === '/git/refs/heads/main') {
    if (gh.commits[body.sha].parent !== gh.head) return resp(422, { message: 'not a fast forward' });
    gh.head = body.sha; return resp(200, {});
  }
  if (m === 'GET' && p.startsWith('/contents/')) { const ref = u.searchParams.get('ref'); const t = repoFile(decodeURIComponent(p.slice(10)), ref && ref !== 'main' ? ref : gh.head); return t === null ? resp(404, {}) : resp(200, t); }
  return resp(404, { message: 'unhandled ' + m + ' ' + p });
}

/* ---- boot the app on a phone that still has v1 data ---- */
const html = read('index.html');
// Keep the simulated phone on the fixture calendar while timers still advance.
const offset = new Date('2026-11-15T12:00:00').getTime() - Date.now();
function phone() {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://x.github.io/liftlog/', pretendToBeVisual: true });
  dom.window.Date = class extends Date {
    constructor(...args) { super(...(args.length ? args : [Date.now() + offset])); }
    static now() { return Date.now() + offset; }
  };
  return dom;
}
const dom = phone();
const w = dom.window;
w.fetch = fakeFetch;
Object.defineProperty(w, 'crypto', { value: nodeCrypto.webcrypto });
w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
let clip = '';
Object.defineProperty(w.navigator, 'clipboard', { value: { readText: async () => clip, writeText: async t => { clip = t; } } });
w.confirm = () => true;
w.scrollTo = () => {};
w.localStorage.setItem('liftlog.db.v1', JSON.stringify({
  v: 1, settings: { owner: 'o', repo: 'liftlog', branch: 'main', token: 'tok', unit: 'lb', shas: {} },
  profile: logV1.profile, program: logV1.program, sessions: logV1.sessions, active: null, plan: null,
  bodyweight: [], coachNotes: logV1.coachNotes, dirty: false, lastSync: '2026-08-27T21:52:18Z'
}));
for (const f of ['core.js', 'quick.js', 'insights.js', 'form-cues.js', 'training.js', 'studio.js', 'builder.js', 'review.js', 'momentum.js', 'app.js']) { const s = w.document.createElement('script'); s.textContent = read(f); w.document.body.appendChild(s); }
w.document.dispatchEvent(new w.Event('DOMContentLoaded'));

let pass = 0, fail = 0;
const ok = (n, c) => c ? (pass++, console.log('  ok   ' + n)) : (fail++, console.log('  FAIL ' + n));
const txt = () => w.document.querySelector('#main').textContent;
const click = elm => elm.dispatchEvent(new w.Event('click', { bubbles: true }));
const byText = (sel, t) => [...w.document.querySelectorAll(sel)].find(b => b.textContent.includes(t));
const tick = (ms) => new Promise(r => setTimeout(r, ms || 20));
const $$ = s => [...w.document.querySelectorAll(s)];

(async () => {
  console.log('\nupgrade from v1');
  ok('migrated to v2', w.eval('db.v') === 2);
  ok('all 10 sessions kept', w.eval('db.sessions.length') === 10);
  ok('sessions identical to the v1 log', w.eval('JSON.stringify(db.sessions)') === JSON.stringify(logV1.sessions));
  ok('token kept', w.eval('db.settings.token') === 'tok');
  ok('v2 saved under the new key', JSON.parse(w.localStorage.getItem('liftlog.db')).v === 2);
  ok('v1 copy left in place', JSON.parse(w.localStorage.getItem('liftlog.db.v1')).v === 1);
  ok('four nav tabs', $$('.tab').length === 4);

  console.log('\npaste a full coach reply from the clipboard');
  clip = 'Upper B today. OHP 4x8 last time, +5 lb.\n\n```\nDAY: Upper B\nFOCUS: vertical push and pull\nOverhead Press | 4x6-8 @2RIR 80lb rest 180 | brace hard\nOverhead Cable Tricep Extension | 3x12-15 @1RIR 42.5lb rest 75\n```';
  click(byText('button', 'Paste plan')); await tick();
  ok('plan loaded', w.eval('db.plan && db.plan.day') === 'Upper B');
  ok('brief shown', txt().includes('OHP 4x8 last time'));
  ok('alias resolved in the plan view', txt().includes('Overhead Cable Extension'));
  ok('last performance shown', txt().includes('last '));

  console.log('\nrun the session');
  click(byText('button', 'Start session'));
  ok('session active', w.eval('!!db.active'));
  ok('exercise stored under canonical name', w.eval('db.active.ex[1].name') === 'Overhead Cable Extension');
  ok('cue rendered', txt().includes('brace hard'));
  ok('load convention shown', txt().includes('total incl. bar'));
  let vals = $$('.sval');
  ok('weight pre-filled from the plan', vals[0].value === '80');
  ok('reps pre-filled at top of range', vals[1].value === '8');
  ok('cable step is 2.5 lb', (() => { const v = $$('.sval')[3].value; click($$('.sbtn')[7]); const nv = $$('.sval')[3].value; return parseFloat(nv) - parseFloat(v) === 2.5; })());
  // warm-up set, then a working set typed on the keypad
  vals = $$('.sval'); vals[0].value = '45'; vals[0].dispatchEvent(new w.Event('change'));
  click($$('.warmbtn')[0]); click($$('.logbtn')[0]);
  ok('warm-up set recorded with flag', w.eval('db.active.ex[0].sets[0].t') === 'w');
  ok('set has a timestamp', !!w.eval('db.active.ex[0].sets[0].at'));
  ok('warm-up row labelled', $$('.setrow.warm').length === 1);
  vals = $$('.sval'); vals[0].value = '80'; vals[0].dispatchEvent(new w.Event('change'));
  click($$('.logbtn')[0]);
  ok('working set recorded', w.eval('db.active.ex[0].sets[1].w') === 80 && w.eval('db.active.ex[0].sets[1].t') === 'n');
  ok('rest timer uses the plan rest', w.eval('Math.round((uiState.rest.end - Date.now())/1000)') > 170);
  ok('next set seeded from the last one', $$('.sval')[0].value === '80');
  ok('rest bar says what is next', w.document.querySelector('#restSub').textContent === 'Overhead Press, set 2 of 4' && w.eval('uiState.rest.sub') === 'Next: Overhead Press, set 2 of 4');
  ok('rest bar visible with time', w.document.querySelector('#rest').classList.contains('show') && /^\d:\d\d$/.test(w.document.querySelector('#restTime').textContent));

  console.log('\nlock and unlock mid-entry');
  const fire = state => { Object.defineProperty(w.document, 'visibilityState', { value: state, configurable: true }); w.document.dispatchEvent(new w.Event('visibilitychange')); };
  vals = $$('.sval'); vals[0].value = '82.5'; vals[0].dispatchEvent(new w.Event('input'));          // typed, keypad still open
  click($$('.sbtn')[3]);                                                                              // reps 8 -> 9 with the stepper
  const mainBefore = w.document.querySelector('#main').firstChild;
  fire('hidden'); fire('visible');
  ok('screen is not rebuilt on unlock', w.document.querySelector('#main').firstChild === mainBefore);
  ok('typed weight still there after unlock', $$('.sval')[0].value === '82.5');
  w.eval('render()');                                                                                 // even a full redraw keeps it
  ok('weight survives a redraw', $$('.sval')[0].value === '82.5');
  ok('reps survive a redraw', $$('.sval')[1].value === '9');
  ok('draft stored on the phone', JSON.parse(w.localStorage.getItem('liftlog.ui')).drafts[w.eval('db.active.id') + '|Overhead Press'].w === 82.5);
  ok('draft is not synced', !JSON.stringify(w.eval('LiftCore.repoFiles(db)')).includes('drafts'));
  ok('rest timer stored as a timestamp', JSON.parse(w.localStorage.getItem('liftlog.ui')).rest.end > w.Date.now());
  ok('place remembered for a reload', JSON.parse(w.localStorage.getItem('liftlog.ui')).where.route === 'today');
  click(w.document.querySelector('#rest'));
  ok('tap opens the full-screen timer', w.document.querySelector('#restFull').classList.contains('show') && w.document.querySelector('#rfSub').textContent.includes('Overhead Press'));
  click(w.document.querySelector('#rfPlus'));
  ok('+30 s extends the rest', w.eval('Math.round((uiState.rest.end - Date.now())/1000)') > 200);
  w.eval('uiState.rest.end = Date.now() - 5000; paintRest()');
  ok('after zero it counts up', w.document.querySelector('#restTime').textContent === '+0:05' && w.document.querySelector('#rest').classList.contains('over'));
  await tick(150);                                                                                    // let the on-lock sync land
  ok('locking the phone synced the open session', /^wip: /.test(gh.commits[gh.head].message));
  click(w.document.querySelector('#rfSkip'));
  ok('skip clears the timer', w.eval('uiState.rest') === null && !w.document.querySelector('#rest').classList.contains('show') && !w.document.querySelector('#restFull').classList.contains('show'));
  vals = $$('.sval'); vals[0].value = '80'; vals[0].dispatchEvent(new w.Event('change'));
  click($$('.sbtn')[2]);                                                                              // reps back to 8
  ok('lock-screen track is a valid WAV of the right length', (() => { const b = w.eval('LockTimer.wav(3)'); const v = new DataView(b);
    return b.byteLength === 44 + 3 * 8000 * 2 && v.getUint32(0) === 0x52494646 && v.getUint32(24, true) === 8000 && v.getInt16(44, true) === 0 && new Int16Array(b.slice(44)).some(x => Math.abs(x) > 8000); })());
  ok('lock-screen timer is off unless switched on', w.eval('LockTimer.used') === false);
  click($$('.logbtn')[0]); click($$('.logbtn')[0]);
  ok('progress chip shows 3/4', txt().includes('3/4'));
  // edit a set through the sheet
  click($$('.setrow')[1]);
  ok('edit sheet opened', !!w.document.querySelector('.sheet'));
  const sv = w.document.querySelectorAll('.sheet .sval'); sv[1].value = '9'; sv[1].dispatchEvent(new w.Event('change'));
  click(byText('.sheet button', 'Save'));
  ok('edited reps saved', w.eval('db.active.ex[0].sets[1].r') === 9);
  ok('sheet closed', !w.document.querySelector('.sheet'));
  click($$('.logbtn')[0]);
  ok('exercise collapses when done', !txt().includes('brace hard'));

  console.log('\nfinish and sync (atomic commit)');
  const before = gh.head;
  click(byText('button', 'Finish & sync'));
  await tick(200);
  ok('session stored', w.eval('db.sessions.length') === 11);
  ok('session recap appears', !!byText('.sheet button', 'See progress'));
  click(byText('.sheet button','Done'));
  ok('sync clean', w.eval('db.dirty') === false);
  ok('one new commit', gh.commits[gh.head].parent === before);
  ok('commit message names the session', /^session: /.test(gh.commits[gh.head].message));
  const meta = JSON.parse(repoFile('data/meta.json'));
  ok('meta.json written', meta.v === 2 && meta.years[0] === '2026');
  ok('no secrets in the repo', !repoFile('data/meta.json').includes('tok'));
  ok('sessions/2026.json has 11 sessions', JSON.parse(repoFile('data/sessions/2026.json')).sessions.length === 11);
  const dig = JSON.parse(repoFile('data/index.json'));
  ok('digest v3 written', dig.schema === 'liftlog/3' && Array.isArray(dig.rotation) && !!dig.consistency);
  ok('digest excludes the warm-up', dig.recent_sessions[0].ex[0].sets[0][3] === 'w');
  ok('v1 log moved to backup unchanged', repoFile('data/backup/log-v1.json') === logV1Text);
  ok('v1 log.json removed', repoFile('data/log.json') === null);
  ok('COACH.md untouched', repoFile('COACH.md') === read('COACH.md'));

  console.log('\nsync after a web edit to COACH.md');
  webEdit('COACH.md', '# edited on github.com\n');
  w.eval('db.coachNotes = "No ab wheel access. Left knee dislikes lunges."; save(true);');
  await w.eval('syncNow(true)');
  ok('web edit preserved', repoFile('COACH.md') === '# edited on github.com\n');
  ok('new notes synced', JSON.parse(repoFile('data/meta.json')).coachNotes.includes('Left knee'));
  ok('backup not duplicated', repoFile('data/backup/log-v1.json') === logV1Text);

  console.log('\nrestore on a fresh phone');
  w.eval('db.sessions = []; db.dirty = false; save();');
  const headBefore = gh.head;
  const report = w.console.error;
  let refused;
  try {
    w.console.error = error => { refused = error; };
    ok('empty phone refuses to sync over history', (await w.eval('syncNow(true)')) === false && gh.head === headBefore);
  } finally { w.console.error = report; }
  ok('explains the restore safeguard', refused?.message.includes('no sessions'));
  await w.eval('restoreFromGitHub()');
  ok('11 sessions restored', w.eval('db.sessions.length') === 11);
  ok('notes restored', w.eval('db.coachNotes').includes('Left knee'));

  console.log('\nprogress screens');
  w.eval('go("stats")');
  ok('overview leads with consistency', txt().includes('Showing up') && txt().includes('planned sessions in the last 28 days'));
  ok('weekly bars drawn', $$('.chart svg rect').length >= 16);
  ok('strength index charted with upper and lower', txt().includes('Strength index') && $$('.chart svg polyline').length >= 3);
  ok('lift status split shown', !!w.document.querySelector('.split .part') && txt().includes('Where each lift stands'));
  ok('PR feed shown', txt().includes('Personal records'));
  click(byText('.seg button', 'Volume'));
  ok('muscle by week grid', $$('.heat .hc').length === 11 * 9 && txt().includes('Quads'));
  click(byText('.seg button', 'Body'));
  ok('goal progress against the scan', txt().includes('Body fat') && txt().includes('target 13%') && txt().includes('Lean mass'));
  ok('retest nudge', txt().includes('baseline scan'));
  click(byText('.seg button', 'Lifts'));
  ok('lift list rendered', txt().includes('Leg Press') && $$('.liftrow').length > 10);
  ok('sparklines drawn', $$('svg.spark').length > 5);
  ok('status chips shown', $$('.liftrow .chip').length > 5);

  console.log('\nper-lift pages');
  click($$('.liftrow').find(r => r.textContent.includes('Leg Press')));
  ok('lift page opened', w.eval('route') === 'lift:Leg Press');
  ok('chart drawn', !!w.document.querySelector('.chart svg polyline'));
  ok('best e1RM tile', txt().includes('462'));
  ok('status explained', !!w.document.querySelector('.statusline .chip'));
  w.eval('go("lift:Overhead Press")');
  ok('next step from the rep range', txt().includes('Next step') && $$('.dots i').length >= 3 && txt().includes('reps'));
  w.eval('go("lift:Leg Press")');
  click(byText('.seg.small button', 'Top set'));
  ok('metric switch redraws the chart', w.eval('liftMetric') === 'top' && !!w.document.querySelector('.chart svg polyline'));
  w.eval('liftMetric = "e1"');
  ok('rep PRs listed', txt().includes('Best reps at each weight'));
  w.eval('go("lift:Hip Abduction")');
  ok('library exercise has no classify form', !txt().includes('Classify'));
  w.eval('db.sessions[0].ex.push({name:"Crunch Machine", sets:[{w:100,r:15}]}); go("lift:Crunch Machine")');
  ok('unknown exercise offers classification', txt().includes('Classify'));
  w.eval('db.aliases["Crunch Machine"] = "Cable Crunch"; go("lift:Cable Crunch")');
  ok('merged alias shows on target lift', txt().includes('Also logged as: Crunch Machine'));

  console.log('\nhistory editing');
  w.eval('go("history")');
  click(w.document.querySelector('.card.tap'));
  ok('session page opened', w.eval('route').startsWith('session:'));
  ok('warm-ups visible in session', txt().includes('warm-up'));

  console.log('\ncoach via API');
  w.eval('db.plan = null; db.settings.apiKey = "sk-test"; go("today")');
  const ask = byText('button', 'Ask the coach');
  ok('ask button appears with a key', !!ask);
  w.document.querySelector('#main input').value = 'only 45 minutes';
  click(ask); await tick(100);
  ok('Claude API called once', claudeCalls.length === 1);
  ok('browser-access header sent', claudeCalls[0].headers['anthropic-dangerous-direct-browser-access'] === 'true');
  ok('digest and note sent', claudeCalls[0].body.messages[0].content.includes('liftlog/3') && claudeCalls[0].body.messages[0].content.includes('only 45 minutes'));
  ok('COACH.md in the system prompt', claudeCalls[0].body.system.includes('edited on github.com'));
  ok('plan loaded from reply', w.eval('db.plan.day') === 'Lower B' && w.eval('db.plan.ex[0].rest') === 180);
  ok('brief kept', txt().includes('Leg press hit 4x12'));

  console.log('\nauto-finish a forgotten session');
  w.eval(`db.active = { id:'s9', date:'2026-09-20', day:'Upper A', start:new Date(Date.now()-5*3600e3).toISOString(), notes:'',
    ex:[{ name:'Lat Pulldown', target:'3x10-12', sets:[{w:125,r:12,rir:1,t:'n',at:new Date(Date.now()-4*3600e3).toISOString()}] }] };
    autoFinishStale();`);
  ok('stale session closed', w.eval('db.active') === null && w.eval('db.sessions.some(s => s.id === "s9")'));
  ok('end time = last set, not now', w.eval('Date.now() - new Date(db.sessions.find(s=>s.id==="s9").end).getTime()') > 3.9 * 3600e3);

  console.log('\nsettings');
  w.eval('go("settings")');
  ok('sync fields', txt().includes('GitHub sync'));
  ok('coach key field', txt().includes('Claude API key'));
  ok('scan list shows baseline', txt().includes('17.8%'));
  ok('format version shown', txt().includes('Data format v2'));
  ok('timer options listed', txt().includes('Show the timer on the lock screen') && txt().includes('full-screen timer'));

  console.log('\nQuick play, program rotation and activity calendar');
  w.eval('db.settings.token = ""; db.active = null; go("today")');
  const coachPlan = w.eval('JSON.stringify(db.plan)');
  const nextDay = w.eval('fallbackPlan().day');
  click(byText('.play button', '15 min')); click(byText('.play button', 'Pick a workout'));
  ok('duration carries into quick play', $$('.sheet .move').length === 3);
  click(byText('.sheet button', 'Upper'));
  const firstPick = w.document.querySelector('.sheet h2').textContent;
  click(byText('.sheet button', 'Shuffle workout'));
  ok('shuffle changes the workout', firstPick !== w.document.querySelector('.sheet h2').textContent);
  click(byText('.sheet button', '8 min'));
  click(byText('.sheet button', 'Start ·'));
  ok('starts a two-exercise quick play', w.eval('db.active.quick && db.active.ex.length === 2'));
  ok('no prescribed weight, low reps, four in reserve', $$('.sval').slice(0,3).map(x => x.value).join('|') === '|8|4');
  click($$('.logbtn')[0]);
  ok('blank weight does not record a set', w.eval('db.active.ex[0].sets.length') === 0);
  const weight = $$('.sval')[0]; weight.value = '15'; weight.dispatchEvent(new w.Event('change'));
  click($$('.logbtn')[0]); click(byText('button','Finish session'));
  ok('finishing early counts', w.eval('db.sessions.at(-1).quick && db.sessions.at(-1).ex.length === 1'));
  ok('coach plan preserved', coachPlan === w.eval('JSON.stringify(db.plan)'));
  ok('regular rotation preserved', nextDay === w.eval('fallbackPlan().day'));
  ok('quick status survives repo round trip', w.eval(`JSON.parse(C.repoFiles(db)['data/sessions/2026.json']).sessions.some(s => s.quick)`));
  ok('digest flags the quick session', w.eval('C.buildDigest(db).recent_sessions.some(s => s.quick)'));
  click(byText('.sheet button','See progress'));
  ok('default comparison spans 28 days', $$('.daygrid button').length === 28);
  click(byText('.insights .choice button','84d'));
  ok('activity calendar expands', $$('.daygrid button').length === 84);
  click($$('.pager button')[0]);
  ok('previous period selectable', !!byText('.insights button','Back to today'));
  click(byText('.insights button','Back to today'));
  click($$('.daygrid button').at(-1));
  ok('multiple sessions on a day can be inspected', $$('.day-detail button').length >= 2);
  click($$('.day-detail button')[0]);
  ok('opens session from calendar', w.eval('route.startsWith("session:")'));

  console.log('\nForm guidance, power practice and repeatable check-ins');
  w.eval('db.settings.checkEvery = 4; go("today")');
  const beforeJumps = w.eval('Studio.check().since');
  ok('guidance loads only on demand', !$$('video').length);
  click(byText('.launches button','Form library'));
  const query = $$('.sheet input')[0];
  query.value = 'box jump'; query.dispatchEvent(new w.Event('input'));
  ok('filtered library matches one movement', $$('.library-row').length === 1);
  click($$('.library-row')[0]); await tick();
  ok('missing clip still provides the correct offline cues', $$('.cue-step').length === 3 &&
    !!byText('.cue-step','Step down') && !!byText('.film-tools','unavailable'));
  click(byText('.sheet button','Back'));
  ok('back retains the search', $$('.sheet input')[0].value === 'box jump');
  click(byText('.sheet button','Close'));
  click(byText('.launches button','Box jumps'));
  click(byText('.sheet button','Start jumps only'));
  ok('jump input has no weight or RIR', $$('.sval').length === 1 && $$('.sval')[0].value === '3');
  click($$('.guide-btn')[0]);
  ok('active exercise opens its own demo', !!byText('.sheet h2','Box Jump'));
  click(byText('.sheet button','Close'));
  click(byText('.power-entry button','Log jumps'));
  click(byText('button','Finish session'));
  ok('jump practice recap counts reps separately', !!byText('.sheet','3 jumps') && !byText('.sheet','lifted'));
  ok('power practice preserves plan, rotation and check-in countdown', coachPlan === w.eval('JSON.stringify(db.plan)') &&
    nextDay === w.eval('fallbackPlan().day') && beforeJumps === w.eval('Studio.check().since'));
  click(byText('.sheet button','Done'));
  w.eval('db.plan.ex.push({ name:"Lateral Raise", target:"3x10-12 @2RIR" }); render()');
  const extendedPlan = w.eval('JSON.stringify(db.plan)');
  click(byText('button','Mix it up'));
  const mixBefore = $$('.sheet .move').at(-1).textContent;
  click(byText('.sheet button','Shuffle again'));
  ok('a shuffle varies the accessory', mixBefore !== $$('.sheet .move').at(-1).textContent);
  click(byText('.sheet button','Show original'));
  ok('original preview is unchanged', !$$('.sheet .change-note').length && extendedPlan === w.eval('JSON.stringify(db.plan)'));
  click(byText('.sheet button','Close'));
  click($$('.check-card .action')[0]);
  click(byText('.sheet button','Start check-in'));
  ok('check-in starts with blank load, five reps and two in reserve', $$('.sval').slice(0,3).map(x => x.value).join('|') === '|5|2');
  function checkSet(value) {
    const input = $$('.sval')[0]; input.value = String(value); input.dispatchEvent(new w.Event('change'));
    click($$('.logbtn')[0]);
  }
  click($$('.warmbtn')[0]); checkSet(10);
  ok('warm-up does not finish a check-in lift or propose its load', $$('.sval')[0].value === '' && !$$('.card.done').length);
  checkSet(15); checkSet(25);
  click(byText('button','Finish session'));
  ok('check-in recap only scores working sets', $$('.sheet .result-line').length === 2 && !!byText('.result-line','17.5') && !!byText('.result-line','29.2'));
  ok('two results reset reminder without consuming program or coach plan', w.eval('Studio.check().since') === 0 &&
    !$$('.check-card').length && nextDay === w.eval('fallbackPlan().day') && extendedPlan === w.eval('JSON.stringify(db.plan)'));
  click(byText('.sheet button','See progress'));
  ok('badges and results appear in Progress', !!byText('.medal','Jump practice') && !!byText('.medal','Strength check-in') && $$('.check-card .result-line').length === 2);
  // The quick session above shares a date with a later check-in. Give this one its own date.
  w.eval('db.sessions.push({id:"extra-quick",quick:true,day:"Easy",date:"2026-11-14",ex:[{name:"Leg Press",sets:[{w:30,r:8,t:"n"}]}]});render()');
  const chartLine = () => $$('.strength-panel polyline').at(-1).getAttribute('points');
  const allPoints = chartLine();
  click(byText('.strength-panel button','Skip Quick Play'));
  ok('strength filter recalculates the chart and keeps the log', allPoints !== chartLine() && w.eval('db.sessions.some(s => s.quick)'));
  click(byText('.strength-panel button','All sessions'));
  ok('strength chart restores all sessions and explains its lifts', allPoints === chartLine() &&
    $$('.index-lifts button').length === w.eval('C.strengthIndex(db).at(-1).n'));
  const freq = $$('.frequency select')[0]; freq.value = '0'; freq.dispatchEvent(new w.Event('change'));
  ok('on-demand mode retains manual check-ins', !!byText('.check-card','On demand') && !!$$('.check-card .action')[0]);

  console.log('\non-device builder and feedback');
  w.eval('go("today")');
  click($$('.build-launch')[0]);
  click(byText('.builder button','Upper')); click(byText('.builder button','Dumbbells'));
  click(byText('.builder button','Easy')); click(byText('.builder button','20 min'));
  const preview = () => $$('.builder .move strong').map(x=>x.textContent);
  const beforeSwap = preview();
  click($$('.builder .tiny')[0]);
  ok('one preview swap leaves other exercises alone', beforeSwap.filter((name,i)=>name!==preview()[i]).length === 1);
  const afterSwap = preview().join(',');
  click($$('.builder .guide-btn')[0]); click(byText('.sheet button','Back'));
  ok('form guidance preserves the custom mix', preview().join(',') === afterSwap);
  click(byText('.builder button','Start workout'));
  ok('custom session uses requested equipment, effort and a blank load',
     w.eval('db.active.built && db.active.effort === "easy" && db.active.ex.every(e=>C.exInfo(e.name,db).load==="dumbbell")') && $$('.sval')[0].value === '');
  checkSet(15);
  w.eval('db.active.notes="omit-this-note"');
  click(byText('button','Finish session'));
  ok('builder retains existing coach plan and rotation', extendedPlan === w.eval('JSON.stringify(db.plan)') && nextDay === w.eval('fallbackPlan().day'));
  click(byText('.sheet button','Review workout'));
  const reviewInput = $$('.review-sheet textarea')[0];
  ok('review uses logged work and excludes notes and keys', reviewInput.value.includes('15×') && !/omit-this-note|sk-test/.test(reviewInput.value));
  ok('no server controls or external model calls by default', !byText('.review-sheet','Send preview') && claudeCalls.length===1);
  reviewInput.value='Edited by user'; click(byText('.sheet button','Copy review')); await tick();
  ok('copy uses the exact edited preview', clip === 'Edited by user');
  click(byText('.sheet button','Close'));
  w.eval('go("settings")');
  const addr=w.document.querySelector('input[aria-label="Private feedback endpoint"]');
  addr.value='https://example.test/review'; click(byText('button','Save address'));
  w.eval('go("session:"+db.sessions.at(-1).id)');
  click(byText('button','Review workout'));
  const apiCalls=[];
  w.fetch=async(url,args)=>{apiCalls.push({url,args});return resp(200,{feedback:'Sample reply'});};
  const access=$$('.review-sheet input')[0];
  access.value='sk-'+'a'.repeat(40);
  click(byText('.sheet button','Send preview')); await tick();
  ok('rejects an OpenAI key as the access code', apiCalls.length===0);
  access.value='a'.repeat(40);
  $$('.review-sheet textarea')[0].value='Selected sets only';
  click(byText('.sheet button','Send preview')); await tick();
  ok('private feedback uses one request, only the edited text and no cookies', apiCalls.length===1 &&
    apiCalls[0].url===addr.value && apiCalls[0].args.credentials==='omit' && apiCalls[0].args.redirect==='error' &&
    apiCalls[0].args.body===JSON.stringify({text:'Selected sets only'}));
  ok('feedback is transient and access code is cleared', !!byText('.review-answer','Sample reply') &&
     !access.value && !/Sample reply|a{40}/.test(w.localStorage.getItem('liftlog.db')));
  w.fetch=fakeFetch;
  click(byText('.sheet button','Close'));

  console.log('\nreload mid-session (iOS dropping the app)');
  w.eval(`db.active = { id:'s10', date: LiftCore.today(), day:'Upper A', start:new Date().toISOString(), notes:'', ex:[{ name:'Lat Pulldown', target:'3x10-12 @1RIR 120lb rest 120', sets:[] }] }; save(true); go('today');`);
  vals = $$('.sval'); vals[0].value = '115'; vals[0].dispatchEvent(new w.Event('input'));
  const store = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); store[k] = w.localStorage.getItem(k); }
  const dom2 = phone(), w2 = dom2.window;
  w2.fetch = fakeFetch; w2.scrollTo = () => {}; Object.defineProperty(w2, 'crypto', { value: nodeCrypto.webcrypto }); w2.TextEncoder = TextEncoder; w2.TextDecoder = TextDecoder;
  Object.keys(store).forEach(k => w2.localStorage.setItem(k, store[k]));
  w2.eval('var u = JSON.parse(localStorage.getItem("liftlog.ui")); u.rest = { end: Date.now() + 90000, total: 120, sub: "Next: Lat Pulldown, set 1 of 3" }; localStorage.setItem("liftlog.ui", JSON.stringify(u));');
  for (const f of ['core.js', 'quick.js', 'insights.js', 'form-cues.js', 'training.js', 'studio.js', 'builder.js', 'review.js', 'momentum.js', 'app.js']) { const sc = w2.document.createElement('script'); sc.textContent = read(f); w2.document.body.appendChild(sc); }
  w2.document.dispatchEvent(new w2.Event('DOMContentLoaded'));
  ok('half-entered weight is back after a reload', w2.document.querySelector('.sval').value === '115');
  ok('rest timer still running after a reload', w2.document.querySelector('#rest').classList.contains('show') && /^1:(2|3)\d$/.test(w2.document.querySelector('#restTime').textContent));
  w2.eval('stopRest()');

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
