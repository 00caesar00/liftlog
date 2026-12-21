/* LiftLog training plans and milestones, calculated without changing the log. */
(function () {
'use strict';

const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : window.LiftCore;
const list = value => Array.isArray(value) ? value : [];
const isCompound = info => info.kind === 'lc' || info.kind === 'uc';
const isBodyweight = info => info.load === 'bw' || info.load === 'assisted';
const bilateral = info => !info.perSide && !/^single-/.test(info.pattern) && !/\b(single|one)[ -](arm|leg|hand)\b/i.test(info.name);
const cycle = (value, size) => ((value % size) + size) % size;
const bySession = (a, b) => a.date.localeCompare(b.date) || String(a.start || '').localeCompare(String(b.start || ''));

function workouts(db) {
  const today = C.today();
  return list(db.sessions).filter(s => {
    if (!s || typeof s.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.date) || s.date > today) return false;
    const date = new Date(s.date + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === s.date;
  }).sort(bySession).map(s => ({
      session: s,
      entries: list(s.ex).filter(e => e && typeof e.name === 'string' && e.name.trim())
        .map(e => C.readEntry(db, s, { ...e, sets: list(e.sets).filter(set => set && Number.isFinite(set.r) && set.r > 0) }))
        .filter(e => e.work.length || (e.info.kind === 'power' && e.sets.some(set => !set.warm)))
    })).filter(w => w.entries.length);
}

function variedTarget(original, info, step) {
  // A simple rep prescription leaves enough information to vary it safely.
  if (typeof original !== 'string' ||
      !/^\s*\d+\s*[x×]\s*\d+(?:\s*[-–]\s*\d+)?(?:\s*(?:@\s*\d+(?:\.\d+)?\s*RIR|-?\d+(?:\.\d+)?\s*(?:lbs?|kg)|rest\s*\d+(?::\d{2})?\s*(?:secs?|mins?|s|m)?))*\s*$/i.test(original)) return null;
  const t = C.parseTarget(original);
  if (t.sets < 1 || t.lo < 5 || t.hi > 15 || t.lo > t.hi) return null;
  const ranges = isCompound(info) ? [[6, 8], [8, 10], [10, 12]] : [[8, 12], [10, 15], [12, 15]];
  const alternatives = ranges.filter(([lo, hi]) => lo !== t.lo || hi !== t.hi);
  const [lo, hi] = alternatives[cycle(step, alternatives.length)];
  const sets = t.sets === 1 ? 1 : 2 + cycle(step, 2);
  const rir = Math.max(2, t.rir ?? 2);
  return { target: sets + 'x' + lo + '-' + hi + ' @' + rir + 'RIR', rest: t.rest };
}

// Only adjust the original Lower B pairing. A pasted or edited pairing keeps
// its own order. The lead follows the last session, so shuffling cannot change it.
function lowerLeads(db, plan, recent, used) {
  if (plan.day !== 'Lower B' || plan.ex[0]?.name !== 'Trap Bar Deadlift' ||
      plan.ex[1]?.name !== 'Bulgarian Split Squat') return;
  const last = recent.find(w => w.session.day === plan.day);
  const lead = last?.entries.find(e => e.info.kind !== 'power')?.name;
  const split = lead === 'Romanian Deadlift' && !/knee|pain/i.test(db.coachNotes || '');
  const pair = split ? [
    { name: 'Bulgarian Split Squat', target: '2x8-10 @3RIR', rest: 150, cue: 'Do two ramp-up sets first. Mark them as warm-ups.' },
    { name: 'Back Extension', target: '2x10-12 @3RIR', rest: 90 }
  ] : [
    { name: 'Romanian Deadlift', target: '3x6-8 @2RIR', rest: 150 },
    { name: 'Leg Press', target: '3x8-10 @2RIR', rest: 150 }
  ];
  const other = new Set(plan.ex.slice(2).map(e => C.canon(e.name, db)));
  if (pair.some(e => other.has(e.name) || C.canon(e.name, db) !== e.name)) return;
  plan.focus = split ? 'Split squats first, then a lighter hinge.' : 'Hinge first, then leg press.';
  plan.leadNote = split ? 'Split squats lead today. Do two ramp-up sets first.' : 'A hinge leads today. Leg press follows it.';
  pair.forEach((e, i) => {
    used.add(e.name);
    plan.ex[i] = { ...e, changed:true, from:plan.ex[i].name };
  });
}

function vary(db = {}, plan, seed = 0, past) {
  if (!plan) return plan;
  const result = C.clone(plan);
  if (plan.quick || plan.checkIn || list(plan.ex).length <= 2) return result;
  seed = Number.isFinite(seed) ? Math.trunc(seed) : 0;
  const recent = (past || workouts(db)).filter(w => !w.session.quick && !w.session.checkIn && strength(w.entries)).reverse();
  const exposures = recent.filter(w => w.session.day === plan.day).length;
  const pool = Object.keys(C.CATALOG).sort().filter(name => C.canon(name, db) === name)
    .map(name => C.exInfo(name, db));
  const used = new Set(plan.ex.filter(e => e && e.name).map(e => C.canon(e.name, db)));
  const penalty = new Map();
  recent.slice(0, 4).forEach((w, i) => {
    for (const name of new Set(w.entries.map(e => e.name))) {
      penalty.set(name, (penalty.get(name) || 0) + 4 - i);
    }
  });

  lowerLeads(db, result, recent, used);
  let slots = 0;
  result.ex = result.ex.map((exercise, index) => {
    if (!exercise?.name) return exercise;
    const info = C.exInfo(exercise.name, db);
    if (info.kind === 'power' || ++slots <= 2) return exercise;
    if (!info.known || (!isCompound(info) && info.kind !== 'iso') || !bilateral(info) || isBodyweight(info)) return exercise;
    const step = seed + exposures + index;
    const scheme = variedTarget(exercise.target, info, step);
    if (!scheme) return exercise;
    const alternatives = pool.filter(x => !used.has(x.name) && x.kind === info.kind && x.pattern === info.pattern &&
      bilateral(x) && ['cable', 'machine', 'dumbbell'].includes(x.load) &&
      Object.keys(info.m).some(muscle => info.m[muscle] >= 1 && x.m[muscle] >= 1));
    const originalPenalty = penalty.get(info.name) || 0;
    const lowest = Math.min(...alternatives.map(x => penalty.get(x.name) || 0));
    const choices = alternatives.filter(x => (penalty.get(x.name) || 0) === lowest);
    if (choices.length && lowest <= originalPenalty) {
      const replacement = choices[cycle(step, choices.length)];
      used.add(replacement.name);
      return { name: replacement.name, target: scheme.target, rest: replacement.rest, from: exercise.name, changed: true };
    }
    const rest = scheme.rest || exercise.rest;
    return { ...exercise, target: scheme.target, ...(rest ? { rest } : {}), changed: true };
  });
  return result;
}

const eligible = info => info.known && isCompound(info) && bilateral(info) && !isBodyweight(info);
const strength = entries => entries.some(e => !['power', 'core'].includes(e.info.kind));

function checkIn(db = {}, interval = 8, past = workouts(db)) {
  interval = Number.isInteger(interval) && interval >= 0 && interval <= 100 ? interval : 8;
  const history = [], familiar = new Map(), previousScores = new Map();
  let since = 0, lastPanel = [];
  for (const { session, entries } of past) {
    const candidates = new Set(entries.filter(e => eligible(e.info) && e.best > 0).map(e => e.name));
    for (const name of candidates) familiar.set(name, (familiar.get(name) || 0) + 1);
    if (session.checkIn !== true) {
      if (session.quick !== true && strength(entries)) since++;
      continue;
    }
    const scores = new Map();
    for (const e of entries) {
      const knownLoad = !isBodyweight(e.info) || C.bodyweightOn(db, session.date) > 0;
      if (e.info.kind !== 'power' && e.info.kind !== 'core' && knownLoad && Number.isFinite(e.best) && e.best > (scores.get(e.name) || 0)) {
        scores.set(e.name, e.best);
      }
    }
    if (!scores.size) continue;
    const results = [...scores].map(([name, e1]) => {
      const previous = previousScores.get(name) ?? null;
      previousScores.set(name, e1);
      return { name, e1, previous, pct: previous === null ? null : C.round1((e1 - previous) / previous * 100) };
    });
    const complete = scores.size >= 2;
    history.push({ date: session.date, ...(session.id ? { sid:session.id } : {}), scores: results, complete });
    const panel = [...candidates].slice(0, 3);
    if (complete) {
      since = 0;
      if (panel.length >= 2) lastPanel = panel;
    }
  }

  const ranked = [...familiar.keys()].sort((a, b) => familiar.get(b) - familiar.get(a) || a.localeCompare(b));
  if (!lastPanel.length) {
    const infos = ranked.map(name => C.exInfo(name, db));
    const candidates = [
      infos.find(info => info.kind === 'lc'),
      infos.find(info => info.kind === 'uc' && info.pattern.includes('push')),
      infos.find(info => info.kind === 'uc' && info.pattern.includes('pull')),
      ...infos
    ].filter(Boolean);
    lastPanel = [...new Set(candidates.map(info => info.name))].slice(0, 3);
  }
  const plan = lastPanel.length >= 2 ? {
    checkIn: true,
    day: 'Strength check-in',
    ex: lastPanel.map(name => ({
      name, target: '1x5 @2RIR', rest: C.exInfo(name, db).rest,
      cue: 'Warm up first. Use a familiar load that leaves about two reps in reserve.'
    }))
  } : null;
  return {
    due: interval > 0 && since >= interval,
    remaining: interval > 0 ? Math.max(0, interval - since) : null,
    since, interval, history: history.reverse(), plan
  };
}

function achievements(db = {}, history = workouts(db), records = checkIn(db, 8, history).history) {
  const earned = [];
  for (const count of [10, 25, 50, 100, 250, 500, 1000]) {
    if (history.length < count) break;
    const date = history[count-1].session.date;
    earned.push({ date, title:count + ' workouts', detail:'Session ' + count + ' logged on ' + date + '.' });
  }
  const first = history[0]?.session.date;
  if (first) {
    const anniversary = new Date(first + 'T00:00:00Z');
    anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
    const day = anniversary.toISOString().slice(0,10);
    const year = history.find(w => w.session.date >= day);
    if (year) earned.push({ date:year.session.date, title:'One year in', detail:'Still training a year after your first log.' });
  }
  const jump = history.find(w => w.entries.some(e => C.jumpReps(e) > 0));
  if (jump) earned.push({ date: jump.session.date, title: 'Jump practice', detail: 'Logged your first jump practice.' });
  const gap = C.layoffs({ sessions: history.map(w => w.session) })[0];
  if (gap) earned.push({ date: gap.to, title: 'Back at it', detail: 'Came back after ' + gap.days + ' days between workouts.' });
  const checks = records.filter(record => record.complete).reverse();
  if (checks.length) earned.push({ date: checks[0].date, title: 'Strength check-in', detail: 'Recorded results for at least two lifts in a check-in.' });
  const repeat = checks.find(record => record.scores.filter(score => score.previous !== null).length >= 2);
  if (repeat) earned.push({ date: repeat.date, title: 'Strength follow-up', detail: 'Checked in again on at least two of the same lifts.' });
  return earned.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map(({ title, detail }) => ({ title, detail }));
}

// Reuse a single history scan within a render. Never cache across log edits.
function snapshot(db) {
  const past = workouts(db);
  const check = checkIn(db, db.settings?.checkEvery ?? 8, past);
  return { check, mix: plan => vary(db,plan,0,past), badges: () => achievements(db,past,check.history) };
}

const LiftTraining = { vary, checkIn, achievements, snapshot };
if (typeof module !== 'undefined' && module.exports) module.exports = LiftTraining;
if (typeof window !== 'undefined') window.LiftTraining = LiftTraining;
})();
