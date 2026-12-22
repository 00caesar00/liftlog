/* Headless checks for the pure logic in core.js, including a golden test against the real log.
   Run: node test.js                                                                            */
'use strict';
const path = require('path');
const fs = require('fs');
const C = require('./core.js');
let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + '\n       got  ' + g + '\n       want ' + w); }
};
const ok = (name, cond) => eq(name, !!cond, true);
const iso = d => { const x = new Date(); x.setDate(x.getDate() - d); return C.today(x); };

console.log('\ne1RM (Epley)');
eq('225x5', C.e1rm(225, 5), 262.5);
eq('reps capped at 15', C.e1rm(100, 20), C.e1rm(100, 15));
eq('zero weight', C.e1rm(0, 8), 0);
eq('best of a set list', C.bestE1rm([{ w: 100, r: 5 }, { w: 120, r: 3 }, { w: 90, r: 10 }]), 132);

console.log('\ntarget parsing');
eq('full target', C.parseTarget('4x6-8 @2RIR 75lb rest 180'), { sets: 4, lo: 6, hi: 8, rir: 2, load: 75, unit: 'lb', rest: 180 });
eq('single rep count', C.parseTarget('3x15 @0RIR').hi, 15);
eq('negative load (assistance)', C.parseTarget('4x6-8 @2RIR -50lb').load, -50);
eq('rest in minutes', C.parseTarget('3x5 rest 3m').rest, 180);
eq('rest m:ss', C.parseTarget('3x5 rest 2:30').rest, 150);
eq('no load', C.seedWeight('3x10 @2RIR'), null);

console.log('\nnames, aliases, catalog');
eq('builtin alias', C.canon('Overhead Cable Tricep Extension', {}), 'Overhead Cable Extension');
eq('user alias', C.canon('Crunch Machine', { aliases: { 'Crunch Machine': 'Cable Crunch' } }), 'Cable Crunch');
eq('user can undo a builtin alias', C.canon('RDL', { aliases: { RDL: 'RDL' } }), 'RDL');
eq('alias chain', C.canon('A', { aliases: { A: 'B', B: 'Leg Press' } }), 'Leg Press');
ok('no infinite loop on cycles', C.canon('A', { aliases: { A: 'B', B: 'A' } }));
eq('unknown exercise marked', C.exInfo('Zercher Carry', {}).known, false);
eq('user classification', C.exInfo('Zercher Carry', { exercises: { 'Zercher Carry': { m: { abs: 1 }, kind: 'core' } } }).m, { abs: 1 });
eq('cable step 2.5 lb', C.exInfo('Cable Curl', { settings: { unit: 'lb' } }).step, 2.5);
eq('barbell step 5 lb', C.exInfo('Back Squat', { settings: { unit: 'lb' } }).step, 5);

console.log('\nwarm-ups');
const info = C.exInfo('Romanian Deadlift', {});
eq('leading light set guessed', C.warmupFlags([{ w: 135, r: 8, rir: 2 }, { w: 205, r: 8, rir: 2 }, { w: 205, r: 8, rir: 2 }], info), [true, false, false]);
eq('very easy leading set guessed', C.warmupFlags([{ w: 180, r: 13, rir: 4 }, { w: 220, r: 12, rir: 2 }], info), [true, false]);
eq('same-weight sets never guessed', C.warmupFlags([{ w: 120, r: 10, rir: 4 }, { w: 120, r: 12, rir: 4 }], info), [false, false]);
eq('back-off sets are not warm-ups', C.warmupFlags([{ w: 200, r: 5 }, { w: 140, r: 10 }], info), [false, false]);
eq('explicit flags win', C.warmupFlags([{ w: 135, r: 8, t: 'n' }, { w: 205, r: 8, t: 'w' }], info), [false, true]);
eq('bodyweight lifts not guessed', C.warmupFlags([{ w: 0, r: 5 }, { w: 25, r: 5 }], C.exInfo('Pull-Up', {})), [false, false]);

console.log('\nbodyweight loads');
const bwdb = { settings: { unit: 'lb' }, bodyweight: [{ date: '2026-08-01', w: 170 }], scans: [{ date: '2026-07-26', total_mass_lb: 174.2 }] };
eq('pull-up uses bodyweight + added', C.effLoad(bwdb, C.exInfo('Pull-Up', {}), 10, '2026-08-05'), 180);
eq('assisted subtracts assistance', C.effLoad(bwdb, C.exInfo('Assisted Pull-Up', {}), 50, '2026-08-05'), 120);
eq('falls back to scan mass before first weigh-in', C.bodyweightOn({ settings: {}, bodyweight: [], scans: bwdb.scans }, '2026-07-30'), 174.2);

console.log('\nvolume + weekly sets');
const sess = { date: iso(3), day: 'Upper A', ex: [
  { name: 'Flat Dumbbell Press', sets: [{ w: 40, r: 10, rir: 3 }, { w: 70, r: 8, rir: 2 }, { w: 70, r: 7, rir: 1 }, { w: 70, r: 6, rir: 1 }] },
  { name: 'Chest-Supported Row', sets: [{ w: 120, r: 10, rir: 2 }, { w: 120, r: 9, rir: 1 }, { w: 120, r: 8, rir: 1 }] },
  { name: 'Triceps Pushdown', sets: [{ w: 50, r: 14, rir: 1 }, { w: 50, r: 12, rir: 0 }, { w: 50, r: 0, rir: 0 }] },
  { name: 'Bulgarian Split Squat', sets: [{ w: 50, r: 10 }, { w: 50, r: 10 }] }
] };
eq('volume excludes warm-up and zero-rep sets', C.sessionVolume(sess, {}), 70 * 21 + 120 * 27 + 50 * 26 + 50 * 20);
const hs = C.hardSetsByMuscle([sess], {});
eq('chest: 3 working DB press sets', hs.chest, 3);
eq('triceps: 3*0.5 secondary + 2 direct', hs.tri, 3.5);
eq('per-side split squat counts as 1 set', hs.quad, 1);

console.log('\nplan parsing');
const p1 = C.parseTextPlan(`DAY: Upper A
FOCUS: horizontal push
NOTE: shoulder was cranky
Flat Dumbbell Press | 4x6-8 @2RIR 75lb rest 180 | pause at the bottom, rest 2 min if needed
Chest-Supported Row | 4x8-10 @2RIR 120lb`);
eq('day', p1.day, 'Upper A');
eq('exercise count', p1.ex.length, 2);
eq('rest from the target only, not the cue', p1.ex[0].rest, 180);
eq('no rest when absent', p1.ex[1].rest, undefined);
const p2 = C.parseTextPlan('**DAY:** Lower A\n1. Back Squat | 4x5-7 @2RIR 205lb\n- Romanian Deadlift | 3x8-10\n\n* Leg Press | 3x10-12 rest 150');
eq('markdown noise stripped', p2.ex.map(e => e.name), ['Back Squat', 'Romanian Deadlift', 'Leg Press']);
let threw = false; try { C.parseTextPlan('DAY: nothing here'); } catch (e) { threw = true; }
ok('empty plan rejected', threw);
const reply = 'Upper B today. OHP went 4x8 last time, so +5 lb.\n\n```\nDAY: Upper B\nOverhead Press | 4x6-8 @2RIR 80lb rest 180\nPull-Up | 4x6-8 @2RIR 0lb\n```\n';
const x = C.extractPlanBlock(reply);
eq('block extracted from a full reply', C.parseTextPlan(x.block).ex.length, 2);
ok('brief kept', x.brief.startsWith('Upper B today'));
eq('parseAnyPlan accepts the whole reply', C.parseAnyPlan(reply).day, 'Upper B');
eq('parseAnyPlan keeps the brief', !!C.parseAnyPlan(reply).brief, true);
const enc = C.b64urlEncode(p1);
eq('base64url round-trip', C.b64urlDecode(enc).ex[1].name, 'Chest-Supported Row');
eq('parseAnyPlan: #t= link', C.parseAnyPlan('https://x.github.io/liftlog/#t=' + encodeURIComponent('DAY: Upper B\nOverhead Press | 4x6-8')).ex[0].name, 'Overhead Press');
eq('utf-8 base64', Buffer.from(C.b64EncodeUtf8('café 100 kg'), 'base64').toString('utf8'), 'café 100 kg');

console.log('\nmigration: golden test against the real v1 log');
const log = JSON.parse(fs.readFileSync(fs.existsSync('data/log.json') ? 'data/log.json' : 'data/backup/log-v1.json', 'utf8'));
const m = C.migrate(log);
eq('schema is 2', m.v, 2);
eq('every session kept', m.sessions.length, log.sessions.length);
eq('sessions byte-identical', JSON.stringify(m.sessions), JSON.stringify(log.sessions));
eq('every set kept', m.sessions.reduce((n, s) => n + s.ex.reduce((k, e) => k + e.sets.length, 0), 0), log.sessions.reduce((n, s) => n + s.ex.reduce((k, e) => k + e.sets.length, 0), 0));
eq('profile untouched', JSON.stringify(m.profile), JSON.stringify(log.profile));
eq('coach notes kept', m.coachNotes, log.coachNotes);
eq('baseline DXA copied into scans', m.scans[0].body_fat_pct, 17.8);
ok('migrate is idempotent', JSON.stringify(C.migrate(m).sessions) === JSON.stringify(m.sessions) && C.migrate(m).scans.length === 1);
const localV1 = { v: 1, settings: { owner: 'o', repo: 'r', branch: 'main', token: 'tok', unit: 'lb', shas: { a: 1 } }, sessions: log.sessions, active: null, plan: null, bodyweight: [], coachNotes: 'x', dirty: true, profile: log.profile };
const lm = C.migrate(localV1);
eq('local settings kept', [lm.settings.owner, lm.settings.token, lm.settings.unit], ['o', 'tok', 'lb']);
eq('new settings defaulted', lm.settings.model, 'claude-sonnet-5');
eq('dirty flag kept', lm.dirty, true);
ok('input object not mutated', localV1.v === 1 && !localV1.scans);

console.log('\nrepo files round-trip');
const files = C.repoFiles(m);
ok('meta + one year file', files['data/meta.json'] && files['data/sessions/2026.json']);
const meta = JSON.parse(files['data/meta.json']);
eq('meta lists years', meta.years, ['2026']);
ok('token never written to the repo', !files['data/meta.json'].includes('tok') && !JSON.stringify(files).includes('"token"'));
const back = C.migrate(C.fromRepoFiles(meta, [JSON.parse(files['data/sessions/2026.json'])]));
eq('sessions survive the round trip', JSON.stringify(back.sessions), JSON.stringify(m.sessions.slice().sort(C.byDateAsc)));
const multi = C.repoFiles(Object.assign({}, m, { sessions: m.sessions.concat([{ id: 'y', date: '2027-01-03', day: 'Upper A', ex: [] }]) }));
ok('sessions split by year', multi['data/sessions/2027.json'] && JSON.parse(multi['data/meta.json']).years.length === 2);

console.log('\nreal-data sanity');
const series = C.liftSeries(m);
ok('tricep extension variants merged', series['Overhead Cable Extension'].length === 3 && !series['Overhead Cable Tricep Extension']);
ok('pull-ups have a real e1RM now', series['Assisted Pull-Up'][0].best > 150);
const rdl = series['Romanian Deadlift'];
eq('RDL 135 warm-up excluded from working sets', rdl[1].work, 4);
const d = C.buildDigest(m, '2026-08-27');
eq('digest schema', d.schema, 'liftlog/3');
eq('28-day session count', d.status.sessions_last_28d, 8);
const edge = C.buildDigest({ ...m, sessions: ['2026-08-01','2026-08-02','2026-08-29','2026-08-30'].map((date,i) =>
  ({ date, id: 'edge' + i, day: i === 2 ? 'Extra' : 'Upper A', quick: i === 2, ex: [] })) }, '2026-08-29');
eq('28 calendar days exclude day 29 and tomorrow', edge.status.sessions_last_28d, 2);
eq('extra training is counted separately', edge.status.quick_sessions_last_28d, 1);
ok('every muscle-credited set counts (no unknown names)', Object.keys(d.lifts).every(n => C.exInfo(n, m).known));
ok('lift series present', d.lifts['Leg Press'].series.length === 3);
ok('stall flag is boolean', typeof d.lifts['Chest-Supported Row'].stalled === 'boolean');
eq('logged_as recorded', d.lifts['Overhead Cable Extension'].logged_as, ['Overhead Cable Tricep Extension']);
ok('digest stays under the old 38 KB file', JSON.stringify(d).length < 38000);
const sum = C.liftSummary(series['Leg Press'], '2026-08-27');
eq('leg press best', sum.best, 462);
eq('leg press PR sessions', sum.prIdx, [0, 1, 2]);

console.log('\ndigest windows');
const old = { settings: { unit: 'lb' }, profile: {}, bodyweight: [], scans: [], sessions: [] };
for (let i = 0; i < 60; i++) old.sessions.push({ id: 'o' + i, date: C.addDays('2025-01-06', i * 7), day: 'Lower A', ex: [{ name: 'Leg Press', sets: [{ w: 200 + i, r: 10 }] }] });
const d2 = C.buildDigest(old, C.addDays('2025-01-06', 59 * 7));
ok('recent 26 weeks kept per session', d2.lifts['Leg Press'].series.length <= 27);
ok('older months summarised', d2.lifts['Leg Press'].monthly_best_older.length >= 6);

console.log('\nanalytics on the real 26-session log');
// Use the frozen v1 metadata and the sessions on record at this checkpoint.
const REF = '2026-11-11';
const year = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/sessions/2026.json'), 'utf8'));
const real = { ...m, sessions: year.sessions.filter(s => s.date <= REF) };
const liveMeta = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/meta.json'), 'utf8'));
const years = liveMeta.years.map(y => JSON.parse(fs.readFileSync(path.join(__dirname, 'data/sessions', y + '.json'), 'utf8')));
const rebuilt = C.repoFiles(C.migrate(C.fromRepoFiles(liveMeta, years)));
ok('every existing workout survives a full read and write', years.every(y => {
  const roundTrip = JSON.parse(rebuilt['data/sessions/' + y.year + '.json']);
  return JSON.stringify(roundTrip.sessions) === JSON.stringify(y.sessions.slice().sort(C.byDateAsc));
}));
eq('analytics checkpoint', real.sessions.length, 26);
eq('e1RM sees reps above 12 now', [C.e1rm(20, 12), C.e1rm(20, 15)], [28, 30]);
eq('week starts on Monday', [C.weekStart('2026-11-15'), C.weekStart('2026-11-09')], ['2026-11-09', '2026-11-09']);
eq('three breaks of 10+ days found', C.layoffs(real).map(x => x.days), [13, 25, 18]);
eq('current block starts after the last break', C.blockStart(real), '2026-11-02');
const wk = C.weeklyStats(real, 16, REF);
eq('16 weeks, oldest first', [wk.length, wk[15].start], [16, '2026-11-09']);
eq('weekly session counts add up', wk.reduce((n, x) => n + x.sessions, 0), real.sessions.filter(x => x.date >= wk[0].start).length);
eq('this week: 3 sessions', wk[15].sessions, 3);
const extended = { ...real, sessions: real.sessions.concat([{ date: '2026-11-15', ex: [] }, { date: '2026-11-16', ex: [] }]) };
eq('Sunday closes the week and Monday opens the next', C.weeklyStats(extended, 2, '2026-11-16').map(w => w.sessions), [4, 1]);
ok('weekly muscle sets match the 28-day figure', (() => { const four = C.weeklyStats(real, 4, REF), h = C.hardSetsByMuscle(real.sessions.filter(x => x.date >= four[0].start), real);
  return C.MUSCLES.every(m => Math.abs(four.reduce((n, x) => n + x.m[m], 0) - h[m]) < 0.2); })());
const rs = C.liftSeries(real), si = C.strengthIndex(real, rs);
ok('strength index starts at 100 and has upper and lower', si[0].all === 100 && si[si.length - 1].upper > 100 && si[si.length - 1].lower > 100);
eq('one index point per training day', si.length, C.sessionDates(real).length);
const prs = C.prFeed(real, rs);
ok('PR feed newest first, first sessions excluded', prs[0].date >= prs[1].date && prs.every(p => p.prev > 0 && p.e1 > p.prev));
const st = n => C.liftSummary(rs[n], REF, { blockStart: C.blockStart(real) });
eq('row after a break is rebuilding, not stalled', [st('Chest-Supported Row').status, st('Chest-Supported Row').stalled], ['rebuilding', false]);
eq('lift at its best is flagged as a PR', st('Hip Abduction').status, 'pr');
eq('old lifts are idle', st('Smith Machine Squat').status, 'idle');
ok('percent of best reported', st('Leg Press').pct < 100 && st('Machine Chest Press').pct === 100);
const flat = []; for (let i = 0; i < 6; i++) flat.push({ id: 'f' + i, date: C.addDays('2026-03-02', i * 4), day: 'Upper A', ex: [{ name: 'Lat Pulldown', target: '3x10-12', sets: [{ w: i === 1 ? 125 : 120, r: 10 }, { w: 120, r: 10 }] }] });
const fdb = { sessions: flat, settings: { unit: 'lb' } };
eq('real stall still caught (no break, no progress)', C.liftSummary(C.liftSeries(fdb)['Lat Pulldown'], '2026-03-24', { blockStart: C.blockStart(fdb) }).status, 'stalled');
const rot = C.rotation(real, REF), legp = rot.find(r => r.name === 'Leg Press');
ok('rotation: leg press is an anchor with squat alternatives', legp.role === 'anchor' && legp.due && legp.alternatives.some(a => a.name === 'Back Squat'));
ok('rotation: accessories due after 4 exposures', rot.find(r => r.name === 'Incline Dumbbell Curl').role === 'accessory' && rot.find(r => r.name === 'Incline Dumbbell Curl').run >= 4);
ok('rotation: dropped lifts are not listed', !rot.some(r => r.name === 'Smith Machine Squat'));
ok('rotation: alternatives stay in the same movement', rot.every(r => r.alternatives.every(a => C.exInfo(a.name, real).pattern === r.pattern)));
const rd = C.buildDigest(real, REF);
ok('digest carries consistency, index, PRs and rotation', rd.consistency.layoffs_10d_plus.length === 3 && rd.strength_index.now > 100 && rd.recent_prs.length > 0 && rd.rotation.length > 10);
ok('digest lifts carry status and percent of best', Object.values(rd.lifts).every(l => typeof l.status === 'string' && typeof l.pct_of_best === 'number'));
ok('digest stays compact', JSON.stringify(rd).length < 38000);
console.log('\npower work and strength check-ins');
const powerEntries = [
  { name: 'Box Jump', sets: [{ w: 0, r: 4 }, { w: 24, r: 5, t: 'n' }, { w: 0, r: 3, t: 'w' }, { w: 0, r: 0 }] },
  { name: 'Broad Jump', sets: [{ w: 0, r: 5 }, { w: 0, r: -4 }, { w: 0, r: '3' }] },
  { name: 'Medicine Ball Slam', sets: [{ w: 10, r: 12 }] }
];
const power = { id: 'power', date: '2026-03-25', day: 'Power', ex: powerEntries };
const powerDb = {
  settings: { unit: 'lb' }, bodyweight: [{ date: '2026-03-25', w: 180 }],
  exercises: { 'Box Jump': { m: { quad: 1 } }, 'Broad Jump': { pattern: 'vertical pull' } },
  active: { ...power, day: 'Assessment', checkIn: true },
  program: { days: [{ day: 'Upper A' }, { day: 'Lower A' }, { day: 'Upper B' }] },
  sessions: flat.concat([
    ...Array.from({ length: 12 }, (_, i) => ({ ...power, id: 'p' + i, date: C.addDays(power.date, i) })),
    { ...power, id: 'before28', date: '2026-03-09' },
    { ...power, id: 'check', date: '2026-04-06', day: 'Lower A', checkIn: true, ex: [
      ...powerEntries, { name: 'Leg Press', sets: [{ w: 100, r: 6 }] }
    ] },
    { ...power, id: 'quick', date: '2026-04-06', start: '2026-04-06T16:00:00', day: 'Upper B', quick: true }
  ])
};
const powerEntry = C.readEntry(powerDb, power, powerEntries[0]);
eq('raw power sets keep their reps and warm-up flags with zero e1RM', powerEntry.sets.map(s => [s.r, s.warm, s.e1]),
  [[4, false, 0], [5, false, 0], [3, true, 0], [0, false, 0]]);
eq('power does not have a best set or count as working sets', [powerEntry.top, powerEntry.best, powerEntry.work.length], [null, 0, 0]);
eq('weighted and unweighted power have zero lifting volume', C.sessionVolume(power, powerDb), 0);
ok('power does not count as hard sets even with muscle metadata', Object.values(C.hardSetsByMuscle([power], powerDb)).every(n => n === 0));
const powerWeek = C.weeklyStats({ ...powerDb, sessions: [power] }, 1, power.date)[0];
eq('power keeps weekly activity without adding lift sets', [powerWeek.sessions, powerWeek.sets], [1, 0]);
const onlyPower = { ...powerDb, sessions: [power] };
eq('power-only log has no lifting block, lift series, or strength index', [C.blockStart(onlyPower), C.liftSeries(onlyPower), C.strengthIndex(onlyPower)], [null, {}, []]);
const powerDigest = C.buildDigest(powerDb, '2026-04-06');
eq('power-only sessions do not add strength points or displace rotation entries', C.strengthIndex(powerDb).map(p => p.date),
  flat.map(s => s.date).concat('2026-04-06'));
eq('power days do not hold the lifting block open', C.blockStart(powerDb), '2026-04-06');
ok('power days and alternatives do not affect lift rotation', C.rotation(powerDb, '2026-04-06')
  .some(r => r.name === 'Lat Pulldown' && r.run === 6 && r.alternatives.every(a => a.name !== 'Broad Jump')));
eq('power does not enter the per-lift digest or PR feed', Object.keys(powerDigest.lifts), ['Lat Pulldown', 'Leg Press']);
ok('record PRs from lifts only', C.prFeed(powerDb).every(p => p.name === 'Lat Pulldown'));
eq('28-day jump tally includes positive working jumps only', powerDigest.status.jump_reps_last_28d, 196);
eq('check-in lift data and activity are retained', [powerDigest.status.sessions_last_28d, powerDigest.lifts['Leg Press'].sessions], [18, 1]);
eq('quick workouts and check-ins do not advance regular program status',
  [powerDigest.status.last_program_day, powerDigest.status.last_program_date], ['Upper A', flat.at(-1).date]);
ok('check-in flags and raw power sets remain in digest activity', powerDigest.in_progress.checkIn === true &&
  powerDigest.recent_sessions.some(s => s.checkIn === true && s.ex.find(e => e.name === 'Box Jump').sets.length === 4));
const persistedCheckIn = JSON.parse(C.repoFiles(powerDb)['data/sessions/2026.json']).sessions.find(s => s.id === 'check');
ok('power sets and check-in flag survive persistence', persistedCheckIn.checkIn && persistedCheckIn.ex[0].sets.length === 4);

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
