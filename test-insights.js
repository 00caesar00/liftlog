'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const C = require('./core.js');
const { summary } = require('./insights.js');

const ref = '2024-03-12';
const session = (date, ex = [], details = {}) => ({ date, ex, ...details });
const lift = (name, ...sets) => ({ name, sets });
const work = (w, r = 6) => ({ w, r, t: 'n' });
const empty = { sessions: 0, trainingDays: 0, sets: 0, volume: 0, prs: 0, quick: 0, minutes: 0, jumps: 0 };

const blank = summary({}, 7, ref);
assert.deepEqual(blank.current, empty);
assert.deepEqual(blank.previous, empty);
assert.deepEqual(blank.comeback, { count: 0, longestGap: 0, lastReturn: null });
assert.deepEqual(blank.movers, []);
assert.deepEqual(blank.calendar.map(day => day.date), [
  '2024-03-06', '2024-03-07', '2024-03-08', '2024-03-09', '2024-03-10', '2024-03-11', '2024-03-12'
]);
assert.ok(blank.calendar.every(day => day.sessions === 0 && day.sets === 0));
assert.equal(summary({}, undefined, ref).calendar[0].date, '2024-02-14');
const quarter = summary({}, 84, ref);
assert.equal(quarter.calendar.length, 84);
assert.equal(quarter.calendar[0].date, '2023-12-20');
assert.equal(summary({}, 7, new Date(2024, 2, 12)).calendar.at(-1).date, ref);

const db = {
  sessions: [
    session('2024-03-13', [lift('Romanian Deadlift', work(300))], { quick: true }),
    session('2024-02-24', [lift('Romanian Deadlift', work(105))]),
    session('2024-02-27', [lift('Romanian Deadlift', work(50))]),
    session('2024-02-28', [
      lift('Romanian Deadlift', work(90)),
      lift('Barbell Bench Press', work(50)),
      lift('Leg Press', work(100))
    ]),
    session('2024-03-05', [
      lift('Barbell Bench Press', work(60)),
      lift('Leg Press', work(100))
    ], { quick: 'true', start: '2024-03-05T10:00:00Z', end: '2024-03-05T10:10:31Z' }),
    session('2024-03-06', [
      lift('RDL', { w: 50, r: 8 }, { w: 90, r: 10, t: 'w' }, work(100)),
      lift('Barbell Bench Press', work(50)),
      lift('Leg Press', work(105)),
      lift('Cable Curl', work(10))
    ], { quick: true, start: '2024-03-06T15:00:00Z', end: '2024-03-06T15:15:22Z' }),
    session('2024-03-06', [
      lift('RDL', work(120)),
      lift('Bulgarian Split Squat', work(20), work(20), work(20))
    ], { start: '2024-03-06T17:00:00Z', end: '2024-03-06T17:21:22Z' }),
    session('2024-03-12', [], { start: '2024-03-12T10:00:00Z', end: '2024-03-12T09:59:00Z' }),
    session('2024-02-30'),
    session(undefined),
    null
  ]
};
const before = JSON.stringify(db);
const result = summary(db, 7, ref);
assert.equal(JSON.stringify(db), before);
assert.deepEqual(result.current, {
  sessions: 3, trainingDays: 2, sets: 6.5, volume: 2670, prs: 2, quick: 1, minutes: 37, jumps: 0
});
assert.deepEqual(result.previous, {
  sessions: 2, trainingDays: 2, sets: 5, volume: 2400, prs: 1, quick: 0, minutes: 11, jumps: 0
});
assert.deepEqual(result.calendar[0], { date: '2024-03-06', sessions: 2, sets: 6.5 });
assert.deepEqual(result.calendar.at(-1), { date: ref, sessions: 1, sets: 0 });
assert.deepEqual(result.movers, [
  { name: 'Romanian Deadlift', current: 144, previous: 108, pct: 33.3 },
  { name: 'Leg Press', current: 126, previous: 120, pct: 5 },
  { name: 'Barbell Bench Press', current: 60, previous: 72, pct: -16.7 }
]);

const bodyweight = summary({
  bodyweight: [{ date: '2024-02-28', w: 150 }, { date: '2024-03-13', w: 500 }],
  sessions: [
    session('2024-03-04', [lift('Pull-Up', work(0)), lift('Assisted Pull-Up', work(-50))]),
    session('2024-03-11', [lift('Pullup', work(10)), lift('Assisted Pull-Up', work(40))])
  ]
}, 7, ref);
assert.equal(bodyweight.current.volume, 1620);
assert.deepEqual(bodyweight.movers, [
  { name: 'Assisted Pull-Up', current: 132, previous: 120, pct: 10 },
  { name: 'Pull-Up', current: 192, previous: 180, pct: 6.7 }
]);

const partial = summary({
  profile: { baseline_dxa: { date: '2024-03-13', total_mass_lb: 500 } },
  scans: [{ date: '2024-03-13', total_mass_lb: 500 }],
  sessions: [
    session('2024-03-04', [lift('Pull-Up', work(10)), lift('Assisted Pull-Up', work(50))]),
    session('2024-03-11', [lift('Pull-Up', work(20), null, { w: 25 }), lift('Assisted Pull-Up', work(40)), null])
  ]
}, 7, ref);
assert.deepEqual(partial.current, { ...empty, sessions: 1, trainingDays: 1, sets: 2 });
assert.deepEqual(partial.movers, []);

const returns = summary({ sessions: [
  session('2024-01-01'), session('2024-01-21'), session('2024-01-21'),
  session('2024-01-30'), session('2024-02-09'), session('2024-03-13')
] }, 28, ref);
assert.deepEqual(returns.comeback, { count: 2, longestGap: 20, lastReturn: '2024-02-09' });

const power = summary({
  bodyweight: [{ date: '2024-03-05', w: 150 }],
  aliases: { 'Box Jumps': 'Box Jump' },
  sessions: [
    session('2024-03-05', [lift('Box Jump', work(0, 4)), lift('Medicine Ball Slam', work(10, 15))]),
    session('2024-03-06', [
      lift('Box Jumps', work(10, 8), { w: 0, r: 5, t: 'w' }, work(0, 0), work(0, -4)),
      lift('Broad Jump', work(0, 3)), lift('Medicine Ball Slam', work(15, 20))
    ]),
    session('2024-03-08', [lift('Leg Press', work(100))], { checkIn: true }),
    session('2024-03-13', [lift('Broad Jump', work(0, 50))])
  ]
}, 7, ref);
assert.deepEqual(power.current, { ...empty, sessions: 2, trainingDays: 2, jumps: 11, sets: 1, volume: 600 });
assert.deepEqual(power.previous, { ...empty, sessions: 1, trainingDays: 1, jumps: 4 });
assert.deepEqual(power.calendar[0], { date: '2024-03-06', sessions: 1, sets: 0 });
assert.deepEqual(power.movers, []);

const browser = vm.createContext({ window: { LiftCore: C } });
vm.runInContext(readFileSync(require.resolve('./insights.js'), 'utf8'), browser);
assert.equal(browser.window.LiftInsights.summary({}, 7, ref).calendar.length, 7);

console.log('LiftLog insights tests passed');
