'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const C = require('./core.js');
const { vary, checkIn, achievements } = require('./training.js');

const plan = {
  day: 'Sample split',
  notes: 'Keep the opening lifts consistent.',
  ex: [
    { name: 'Back Squat', target: '3x5 @2RIR 100lb' },
    { name: 'Leg Press', target: '3x8 @2RIR' },
    { name: 'Lateral Raise', target: '3x10-12 @2RIR 15lb rest 90', cue: 'Use dumbbells.' },
    { name: 'Machine Lateral Raise', target: '3x10-12 @2RIR' },
    { name: 'Bulgarian Split Squat', target: '3x8-10 @2RIR' },
    { name: 'Box Jump', target: '3x4 rest 60' },
    { name: 'Plank', target: '3x30s' },
    { name: 'Cable Crunch', target: '3x30s' },
    { name: 'Hip Abduction', target: '3x10-12 @3RIR rest 1:15', cue: 'Control each rep.' }
  ]
};
const untouched = JSON.stringify(plan);
const varied = vary({}, plan);
assert.notStrictEqual(varied, plan);
assert.notStrictEqual(varied.ex[0], plan.ex[0]);
assert.equal(JSON.stringify(plan), untouched);
assert.equal(varied.notes, plan.notes);
assert.deepEqual(varied.ex.slice(0, 2), plan.ex.slice(0, 2));
assert.deepEqual(varied.ex.slice(4, 8), plan.ex.slice(4, 8));
assert.equal(varied.ex[2].name, 'Cable Lateral Raise');
assert.equal(varied.ex[2].from, 'Lateral Raise');
assert.equal(varied.ex[2].changed, true);
assert.equal(varied.ex[2].cue, undefined);
assert.notEqual(varied.ex[2].rest, 90);
assert.doesNotMatch(varied.ex[2].target, /15lb/);
assert.equal(new Set(varied.ex.map(e => C.canon(e.name))).size, varied.ex.length);
assert.equal(varied.ex[8].name, 'Hip Abduction');
assert.equal(varied.ex[8].changed, true);
assert.equal(C.parseTarget(varied.ex[8].target).rir, 3);
assert.equal(varied.ex[8].rest, 75);
assert.equal(varied.ex[8].cue, 'Control each rep.');
const alternateScheme = vary({}, plan, 1);
assert.notEqual(C.parseTarget(varied.ex[8].target).sets, C.parseTarget(alternateScheme.ex[8].target).sets);
assert.notEqual(C.parseTarget(varied.ex[8].target).lo, C.parseTarget(alternateScheme.ex[8].target).lo);
assert.deepEqual(vary({}, plan, 1), alternateScheme);
assert.deepEqual(vary({}, { ...plan, quick: true }), { ...plan, quick: true });
assert.deepEqual(vary({}, { ...plan, checkIn: true }), { ...plan, checkIn: true });
assert.equal(vary({}, null), null);

const set = (w, r = 5, t = 'n') => ({ w, r, t });
const ex = (name, ...sets) => ({ name, sets });
const s = (day, entries, flags = {}) => ({ date: '2024-01-' + String(day).padStart(2, '0'), ex: entries, ...flags });
const recent = { sessions: [s(10, [ex('Cable Lateral Raise', set(15))], { day: plan.day })] };
assert.equal(vary(recent, plan).ex[2].name, 'Lateral Raise');
const rowPlan = { ex: [plan.ex[0], plan.ex[1], { name: 'Machine Row', target: '3x8-10 @2RIR' }] };
const rowNames = new Set(Array.from({ length: 10 }, (_, seed) => vary({}, rowPlan, seed).ex[2].name));
assert.deepEqual(rowNames, new Set(['Chest-Supported Row', 'Seated Cable Row']));

assert.deepEqual(checkIn({}), { due: false, remaining: 8, since: 0, interval: 8, history: [], plan: null });
const squat = ex('Back Squat', set(100));
const press = ex('Machine Chest Press', set(75));
const row = ex('Machine Row', set(90));
const warmups = ex('Back Squat', set(150, 5, 'w'));
const jump = ex('Box Jump', set(0, 4));
const slam = ex('Medicine Ball Slam', set(15));
const partialPlan = checkIn({ sessions: [s(1, [squat])] }, 1);
assert.equal(partialPlan.plan, null);
assert.equal(partialPlan.due, true);
assert.equal(partialPlan.remaining, 0);
const firstPlan = checkIn({ sessions: [s(1, [row, squat, press])] }).plan;
assert.deepEqual(firstPlan.ex.map(e => e.name), ['Back Squat', 'Machine Chest Press', 'Machine Row']);
assert.ok(firstPlan.checkIn);
assert.ok(firstPlan.ex.every(e => e.target === '1x5 @2RIR' && C.seedWeight(e.target) === null));

const historical = { sessions: [
  s(25, [squat, press], { quick: true }),
  s(1, [jump]),
  s(4, [squat, press]),
  s(5, [warmups]),
  s(7, [ex('RDL', set(100)), press, slam], { checkIn: true }),
  s(9, [jump]),
  s(19, [ex('Romanian Deadlift', set(110)), ex('RDL', set(105)),
    ex('Machine Chest Press', set(100, 5, 'w'), set(80)), row], { checkIn: true }),
  s(20, [warmups, squat]),
  s(21, [ex('Machine Chest Press', set(85))], { checkIn: true }),
  s(22, [warmups, jump], { checkIn: true }),
  s(23, [row]),
  { date: '9999-12-31', ex: [squat, press], checkIn: true },
  null
] };
const historyBefore = JSON.stringify(historical);
const check = checkIn(historical, 2);
assert.equal(JSON.stringify(historical), historyBefore);
assert.equal(check.since, 2);
assert.equal(check.remaining, 0);
assert.equal(check.due, true);
assert.deepEqual(check.plan.ex.map(e => e.name), ['Romanian Deadlift', 'Machine Chest Press', 'Machine Row']);
assert.deepEqual(check.history, [
  { date: '2024-01-21', complete: false, scores: [{ name: 'Machine Chest Press', e1: 99.2, previous: 93.3, pct: 6.3 }] },
  { date: '2024-01-19', complete: true, scores: [
    { name: 'Romanian Deadlift', e1: 128.3, previous: 116.7, pct: 9.9 },
    { name: 'Machine Chest Press', e1: 93.3, previous: 87.5, pct: 6.6 },
    { name: 'Machine Row', e1: 105, previous: null, pct: null }
  ] },
  { date: '2024-01-07', complete: true, scores: [
    { name: 'Romanian Deadlift', e1: 116.7, previous: null, pct: null },
    { name: 'Machine Chest Press', e1: 87.5, previous: null, pct: null }
  ] }
]);
assert.equal(checkIn(historical, 3).remaining, 1);
assert.equal(checkIn(historical, 3).due, false);
assert.equal(checkIn(historical, 0).since, 2);
assert.equal(checkIn(historical, 0).due, false);
assert.equal(checkIn(historical, 0).remaining, null);
assert.equal(checkIn(historical, -1).interval, 8);

assert.deepEqual(achievements({}), []);
assert.deepEqual(achievements({ sessions: [s(1, [slam]), s(12, [warmups])] }), []);
assert.deepEqual(achievements(historical).map(badge => badge.title), [
  'Jump practice', 'Strength check-in', 'Back at it', 'Strength follow-up', '10 workouts'
]);
assert.match(achievements(historical).find(badge => badge.title === 'Back at it').detail, /10 days/);

const withPrimer = { ...plan, ex:[plan.ex[5], ...plan.ex.slice(0,4)] };
assert.deepEqual(vary({},withPrimer).ex.slice(0,3),withPrimer.ex.slice(0,3));
const lower = require('./data/program.json').days.find(d => d.day === 'Lower B');
const initial = JSON.stringify(lower);
assert.deepEqual(vary({},lower).ex.slice(0,2).map(e => e.name), ['Romanian Deadlift','Leg Press']);
const lastLower = { sessions:[s(2,[jump,ex('Romanian Deadlift',set(50))],{ day:'Lower B' })] };
const nextLower = vary(lastLower,lower,2);
assert.deepEqual(nextLower.ex.slice(0,2).map(e => e.name), ['Bulgarian Split Squat','Back Extension']);
assert.match(nextLower.ex[0].cue,/ramp-up/);
assert.equal(vary({...lastLower,coachNotes:'knee'},lower).ex[0].name, 'Romanian Deadlift');
assert.equal(JSON.stringify(lower),initial);
const sameDay = [s(1,[squat,press],{id:'first',checkIn:true}),s(1,[row,press],{id:'second',checkIn:true})];
assert.deepEqual(checkIn({ sessions:sameDay }).history.map(h=>h.sid), ['second','first']);
const year = { sessions:[s(1,[squat]), { date:'2025-01-01',ex:[row] }] };
assert.ok(achievements(year).some(m => m.title === 'One year in'));
year.sessions[1].date = '2024-12-31';
assert.ok(!achievements(year).some(m => m.title === 'One year in'));

const browser = vm.createContext({ window: { LiftCore: C } });
vm.runInContext(readFileSync(require.resolve('./training.js'), 'utf8'), browser);
assert.equal(browser.window.LiftTraining.checkIn({}, 8).remaining, 8);
assert.equal(browser.window.LiftTraining.vary({}, plan).ex[2].from, 'Lateral Raise');
console.log('LiftLog training tests passed');
