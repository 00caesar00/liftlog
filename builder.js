/* Local workout builder. Equipment and balance are defined by interchangeable slots. */
(function () {
'use strict';

const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : window.LiftCore;
const POOL = {
  quad: ['Goblet Squat', 'Leg Press', 'Hack Squat', 'Back Squat', 'Smith Machine Squat'],
  posterior: ['Dumbbell Romanian Deadlift', 'Romanian Deadlift', 'Machine Hip Thrust', 'Cable Pull-Through', 'Hip Thrust'],
  legs: ['Leg Extension', 'Reverse Lunge', 'Walking Lunge', 'Step-Up'],
  calves: ['Standing Calf Raise', 'Seated Calf Raise', 'Leg Press Calf Raise'],
  hamstrings: ['Seated Leg Curl', 'Lying Leg Curl'],
  hips: ['Hip Abduction', 'Hip Adduction'],
  push: ['Machine Chest Press', 'Flat Dumbbell Press', 'Barbell Bench Press', 'Incline Dumbbell Press', 'Smith Machine Bench Press'],
  pull: ['Chest-Supported Row', 'Seated Cable Row', 'Single-Arm Dumbbell Row', 'Machine Row', 'Barbell Row'],
  overhead: ['Machine Shoulder Press', 'Seated Dumbbell Press', 'Arnold Press', 'Overhead Press', 'Smith Machine Overhead Press'],
  back: ['Lat Pulldown', 'Neutral-Grip Lat Pulldown', 'Shrug'],
  delts: ['Lateral Raise', 'Cable Lateral Raise', 'Machine Lateral Raise', 'Rear Delt Fly', 'Cable Rear Delt Fly', 'Face Pull'],
  arms: ['Dumbbell Curl', 'Cable Curl', 'Hammer Curl', 'Triceps Pushdown', 'Overhead Cable Extension', 'Preacher Curl', 'Overhead Dumbbell Extension']
};
const ORDER = {
  full: ['quad', 'push', 'pull', 'posterior', 'delts', 'arms'],
  upper: ['push', 'pull', 'overhead', 'back', 'delts', 'arms'],
  lower: ['quad', 'posterior', 'legs', 'calves', 'hamstrings', 'hips']
};
const LOADS = {
  gym: ['barbell', 'cable', 'dumbbell', 'machine', 'plate', 'smith'],
  machine: ['cable', 'machine', 'plate', 'smith'],
  dumbbell: ['dumbbell']
};
const FOCUS = { full: 'Full body', upper: 'Upper body', lower: 'Lower body' };
const PRIMARY = new Set(['quad', 'posterior', 'push', 'pull', 'overhead']);
const list = value => Array.isArray(value) ? value : [];
const cycle = (value, size) => ((value % size) + size) % size;

function settings(options) {
  const { minutes, focus, equipment, effort, seed } = options || {};
  return {
    minutes: [20, 35, 50].includes(minutes) ? minutes : 35,
    focus: typeof focus === 'string' && Object.hasOwn(ORDER, focus) ? focus : 'full',
    equipment: typeof equipment === 'string' && Object.hasOwn(LOADS, equipment) ? equipment : 'gym',
    effort: effort === 'easy' ? 'easy' : 'regular',
    seed: Number.isSafeInteger(seed) ? seed : 0
  };
}

function historyScores(db) {
  const today = C.today(), familiar = new Map(), recent = new Map();
  const sessions = list(db.sessions)
    .filter(s => s && /^\d{4}-\d{2}-\d{2}$/.test(s.date) && s.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.start || '').localeCompare(String(a.start || '')));
  let rank = 0;
  for (const session of sessions) {
    const logged = new Set();
    for (const exercise of list(session.ex)) {
      if (!exercise || typeof exercise.name !== 'string') continue;
      const info = C.exInfo(exercise.name, db);
      if (!info.known || ['power', 'core'].includes(info.kind)) continue;
      const sets = list(exercise.sets).filter(set => set && Number.isFinite(set.r) && set.r > 0);
      if (C.warmupFlags(sets, info).some(warm => !warm)) logged.add(info.name);
    }
    if (!logged.size) continue;
    for (const name of logged) {
      familiar.set(name, Math.min(3, (familiar.get(name) || 0) + 1));
      if (rank < 4) recent.set(name, (recent.get(name) || 0) + 4 - rank);
    }
    rank++;
  }
  return name => (recent.get(name) || 0) - (familiar.get(name) || 0);
}

function candidates(db, slot, equipment, excluded) {
  return list(POOL[slot]).filter(name => {
    const info = C.exInfo(name, db);
    return info.name === name && !excluded.has(name) && !info.perSide &&
      ['uc', 'lc', 'iso'].includes(info.kind) && LOADS[equipment].includes(info.load);
  });
}

function prescription(slot, minutes, easy) {
  const primary = PRIMARY.has(slot);
  const sets = minutes === 20 ? 2 : minutes === 35 ? (primary && !easy ? 3 : 2) : primary ? (easy ? 3 : 4) : (easy ? 2 : 3);
  const reps = primary && !easy ? '8-10' : '10-12';
  const rest = primary ? (easy ? 75 : 105) : 60;
  return { target: sets + 'x' + reps + ' @' + (easy ? 4 : 2) + 'RIR', rest };
}

function estimate(ex) {
  // Starting warm-up, station setup, roughly 45 seconds per working set, and rest between sets.
  return Math.ceil(4 + ex.reduce((total, e) => {
    const sets = C.parseTarget(e.target).sets;
    return total + 1.25 + sets * 0.75 + (sets - 1) * e.rest / 60;
  }, 0));
}

function build(db = {}, options = {}) {
  db = db || {};
  const selected = settings(options), { minutes, focus, equipment, effort } = selected;
  const score = historyScores(db), used = new Set(), ex = [];
  const slots = ORDER[focus].slice(0, minutes === 20 ? 3 : minutes === 35 ? 5 : 6);
  if (focus === 'lower' && minutes === 35) slots.splice(slots.indexOf('calves'), 1);
  for (const slot of slots) {
    const names = candidates(db, slot, equipment, used).sort((a, b) => score(a) - score(b));
    if (!names.length) continue;
    const name = names[cycle(selected.seed, names.length)];
    const entry = { name, ...prescription(slot, minutes, effort === 'easy'), changed: true, slot };
    if (estimate([...ex, entry]) > minutes) continue;
    used.add(name);
    ex.push(entry);
  }
  const title = FOCUS[focus], base = 'Builder · ' + title;
  const reserved = new Set(list(db.program && db.program.days).filter(Boolean).map(d => d.day));
  if (db.plan && db.plan.day) reserved.add(db.plan.day);
  let day = base;
  for (let i = 2; reserved.has(day); i++) day = base + ' ' + i;
  return {
    day, built: true, focus: 'A ' + minutes + '-minute ' + (effort === 'easy' ? 'easy' : 'regular') +
      ' ' + title.toLowerCase().replace(' ', '-') + ' session.',
    ex, minutes, estimatedMinutes: estimate(ex), equipment, effort, focusKey: focus, seed: selected.seed
  };
}

function swapChoices(db, plan, index, options) {
  if (!plan || !plan.built || !Number.isInteger(index)) return [];
  const current = list(plan.ex)[index];
  if (!current || !current.slot) return [];
  const selected = settings({
    equipment: plan.equipment, ...options
  });
  const used = new Set(plan.ex.filter((e, i) => i !== index && e).map(e => C.canon(e.name, db)));
  return candidates(db, current.slot, selected.equipment, used);
}

function canSwap(db, plan, index, options) {
  return swapChoices(db || {}, plan, index, options).some(name => name !== plan.ex[index].name);
}

function swap(db = {}, plan, index, options = {}) {
  if (!plan) return plan;
  db = db || {};
  const result = C.clone(plan);
  const choices = swapChoices(db, result, index, options);
  if (!choices.length) return result;
  const current = result.ex[index];
  const score = historyScores(db);
  choices.sort((a, b) => score(a) - score(b));
  const at = choices.indexOf(current.name);
  if (choices.length === 1 && at === 0) return result;
  const next = choices[(at + 1) % choices.length];
  const { cue, ...entry } = current;
  result.ex[index] = { ...entry, name: next, changed: true, from: current.name };
  return result;
}

const LiftBuilder = { build, swap, canSwap };
if (typeof module !== 'undefined' && module.exports) module.exports = LiftBuilder;
if (typeof window !== 'undefined') window.LiftBuilder = LiftBuilder;
})();
