const assert = require('node:assert/strict');
const C = require('./core.js');
const Q = require('./quick.js');
const program = require('./data/program.json');

const lowerMuscles = ['quad', 'ham', 'glute', 'calf'];
const focusFor = name => lowerMuscles.some(m => C.exInfo(name).m[m]) ? 'lower' : 'upper';
for (const focus of ['mix', 'upper', 'lower']) {
  for (const [minutes, count] of [[8, 2], [15, 3], [25, 4]]) {
    const plans = [0, 1, 2].map(seed => Q.pick({}, { minutes, focus, seed }));
    assert.equal(new Set(plans.map(p => p.day)).size, plans.length);
    assert.equal(new Set(plans.map(p => p.ex.map(e => e.name).join('|'))).size, plans.length);
    assert.deepEqual(Q.pick({}, { minutes, focus, seed: 3 }), plans[0]);
    for (const plan of plans) {
      assert.equal(plan.minutes, minutes);
      assert.equal(plan.quick, true);
      assert.equal(plan.ex.length, count);
      assert.ok(plan.day && plan.focus);
      const areas = [...new Set(plan.ex.map(e => focusFor(e.name)))].sort();
      assert.deepEqual(areas, focus === 'mix' ? ['lower', 'upper'] : [focus]);
      for (const exercise of plan.ex) {
        assert.ok(Object.hasOwn(C.CATALOG, exercise.name));
        const info = C.exInfo(exercise.name);
        assert.ok(!info.perSide && ['machine', 'cable', 'dumbbell'].includes(info.load));
        const target = C.parseTarget(exercise.target);
        assert.equal(target.sets, 2);
        assert.ok(target.lo >= 8 && target.hi <= 12 && target.hi >= target.lo);
        assert.ok(target.rir >= 3 && target.rir <= 4);
        assert.equal(target.load, null);
        assert.ok(exercise.rest >= 60 && exercise.cue);
      }
    }
  }
}
assert.deepEqual(Q.pick(), Q.pick({}, { minutes: 15, focus: 'mix', seed: 0 }));
assert.deepEqual(Q.pick({}, { minutes: 99, focus: 'other' }), Q.pick());

const history = { sessions: [{
  date: '2025-12-01',
  ex: [{ name: 'Rear Delt Fly', sets: [{ w: 30, r: 10 }] }, { name: 'Old Pulldown', sets: [{ w: 50, r: 10 }] }]
}], aliases: { 'Old Pulldown': 'Lat Pulldown' } };
const before = JSON.stringify(history);
const familiar = Q.pick(history, { focus: 'upper', minutes: 15 });
assert.equal(familiar.day, 'Shoulders On');
assert.equal(JSON.stringify(history), before);
history.sessions.push({ ...familiar, date: '2025-12-02' });
assert.notEqual(Q.pick(history, { focus: 'upper', minutes: 15 }).day, familiar.day);

const [upperA, lowerA, upperB, lowerB] = program.days;
assert.equal(Q.nextProgram(), null);
assert.equal(Q.nextProgram({ program: { days: [] } }), null);
assert.equal(Q.nextProgram({ program, sessions: [{ date: '2025-12-02', day: 'An extra session' }] }), upperA);
const db = { program, sessions: [
  { date: '2025-12-02', day: lowerA.day },
  { date: '2025-12-06', day: lowerB.day, quick: true },
  { date: '2025-12-07', day: lowerB.day, checkIn: true },
  { date: '2025-12-05', day: 'An extra session' },
  { date: '2025-12-01', day: upperA.day }
] };
assert.equal(Q.nextProgram(db), upperB);
db.sessions.push({ date: '2025-12-04', start: '2025-12-04T08:00:00', day: upperB.day });
assert.equal(Q.nextProgram(db), lowerB);
db.sessions.push({ date: '2025-12-04', start: '2025-12-04T12:00:00', day: lowerB.day });
assert.equal(Q.nextProgram(db), upperA);

console.log('Quick session suggestions and program rotation passed.');
