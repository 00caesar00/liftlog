'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const C = require('./core.js');
const { build, swap, canSwap } = require('./builder.js');

const equipments = {
  gym: ['barbell', 'cable', 'dumbbell', 'machine', 'plate', 'smith'],
  machine: ['cable', 'machine', 'plate', 'smith'],
  dumbbell: ['dumbbell']
};
for (const minutes of [20, 35, 50]) {
  for (const focus of ['full', 'upper', 'lower']) {
    for (const equipment of Object.keys(equipments)) {
      for (const effort of ['easy', 'regular']) {
        const options = { minutes, focus, equipment, effort, seed: -13 };
        const plan = build({}, options);
        assert.deepEqual(build({}, options), plan);
        assert.equal(plan.focusKey, focus);
        assert.equal(plan.minutes, minutes);
        assert.equal(plan.equipment, equipment);
        assert.equal(plan.effort, effort);
        assert.ok(plan.built);
        assert.ok(plan.estimatedMinutes <= minutes);
        assert.ok(plan.ex.length >= 3);
        assert.equal(new Set(plan.ex.map(e => e.name)).size, plan.ex.length);
        const first = plan.ex.slice(0, 3).map(e => e.slot);
        if (focus === 'full') assert.deepEqual(first, ['quad', 'push', 'pull']);
        if (focus === 'upper') assert.deepEqual(first, ['push', 'pull', 'overhead']);
        if (focus === 'lower') assert.deepEqual(first, ['quad', 'posterior', 'legs']);
        for (const entry of plan.ex) {
          assert.ok(Object.hasOwn(C.CATALOG, entry.name));
          assert.doesNotMatch(entry.name, /jump|split squat/i);
          assert.ok(equipments[equipment].includes(C.exInfo(entry.name).load));
          assert.ok(entry.changed && entry.rest > 0);
          const parsed = C.parseTarget(entry.target);
          assert.equal(parsed.load, null);
          assert.equal(parsed.rir, effort === 'easy' ? 4 : 2);
          assert.ok(parsed.sets >= 2 && parsed.sets <= 4);
        }
      }
    }
  }
}

const short = build({}, { minutes: 20 });
const medium = build({}, { minutes: 35 });
const long = build({}, { minutes: 50 });
const sets = plan => plan.ex.reduce((count, e) => count + C.parseTarget(e.target).sets, 0);
assert.ok(sets(short) < sets(medium) && sets(medium) < sets(long));
assert.ok(sets(build({}, { minutes: 50, effort: 'easy' })) < sets(long));
assert.deepEqual(build({}, { minutes: 2, focus: 'x', equipment: 'x', effort: 'x', seed: Infinity }), medium);
assert.deepEqual(build(null, null), medium);
assert.equal(build({
  program: { days: [{ day: medium.day }, null, { day: medium.day + ' 2' }] },
  plan: { day: medium.day + ' 3' }
}).day, medium.day + ' 4');

const historic = {
  aliases: { 'Old Incline Press': 'Incline Dumbbell Press' },
  sessions: [
    { date: '2024-04-13', ex: [{ name: 'Machine Chest Press', sets: [{ r: 10, w: 60, t: 'n' }] }] },
    ...[1, 2, 3, 4, 5].map(day => ({
      date: '2024-04-0' + day,
      ex: [{ name: 'Old Incline Press', sets: [{ r: 10, w: 15, t: 'n' }] }]
    })),
    ...[10, 11, 12].map(day => ({
      date: '2024-04-' + day,
      ex: [{ name: 'Leg Press', sets: [{ r: 10, w: 60, t: 'n' }] }]
    })),
    { date: '2024-04-14', ex: [null, { name: 'Old Incline Press', sets: [null, { r: 10, w: 40, t: 'w' }] }] },
    { date: '9999-12-31', ex: [{ name: 'Old Incline Press', sets: [{ r: 10, w: 15, t: 'n' }] }] },
    { date: '2024-04-15' },
    null
  ]
};
const historical = JSON.stringify(historic);
const planned = build(historic, { minutes: 20, focus: 'upper', seed: 0 });
assert.notEqual(planned.ex[0].name, 'Machine Chest Press');
assert.equal(planned.ex[0].name, 'Incline Dumbbell Press');
const shuffled = build(historic, { minutes: 20, focus: 'upper', seed: 1 });
assert.notEqual(shuffled.ex[0].name, planned.ex[0].name);
assert.equal(JSON.stringify(historic), historical);
const seeds = Array.from({ length: 8 }, (_, seed) => build({}, { minutes: 20, focus: 'upper', seed }).ex[0].name);
assert.ok(new Set(seeds).size > 2);

const from = build({}, { minutes: 20, focus: 'upper', equipment: 'machine', seed: 1 });
const frozen = JSON.stringify(from);
assert.equal(canSwap({}, from, 0), true);
assert.equal(canSwap({}, from, -1), false);
assert.equal(canSwap({}, null, 0), false);
const swapped = swap({}, from, 0);
assert.notEqual(swapped.ex[0].name, from.ex[0].name);
assert.equal(swapped.ex[0].from, from.ex[0].name);
assert.equal(swapped.ex[0].target, from.ex[0].target);
assert.equal(swapped.ex[0].rest, from.ex[0].rest);
assert.deepEqual(swapped.ex.slice(1), from.ex.slice(1));
assert.notStrictEqual(swapped.ex[1], from.ex[1]);
assert.equal(JSON.stringify(from), frozen);
assert.equal(swap({}, swapped, 0).ex[0].name, from.ex[0].name);
assert.deepEqual(swap({}, from, -1), from);

const db = { exercises: { 'Flat Dumbbell Press': { load: 'cable' } } };
const dumbbell = build(db, { minutes: 20, focus: 'upper', equipment: 'dumbbell' });
assert.equal(dumbbell.ex[0].name, 'Incline Dumbbell Press');
assert.equal(canSwap(db, dumbbell, 0), false);
assert.deepEqual(swap(db, dumbbell, 0), dumbbell);
assert.notStrictEqual(swap(db, dumbbell, 0), dumbbell);
const cuePlan = { ...from, ex: [{ ...from.ex[0], cue: 'Only applies to the old lift.' }, ...from.ex.slice(1)] };
assert.equal(swap({}, cuePlan, 0).ex[0].cue, undefined);
const changeEquipment = swap({}, from, 0, { equipment: 'dumbbell' });
assert.equal(C.exInfo(changeEquipment.ex[0].name).load, 'dumbbell');

const browser = vm.createContext({ window: { LiftCore: C } });
vm.runInContext(readFileSync(require.resolve('./builder.js'), 'utf8'), browser);
assert.equal(browser.window.LiftBuilder.build({}).day, medium.day);
console.log('LiftLog builder tests passed');
