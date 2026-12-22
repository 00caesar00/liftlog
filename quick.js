/* Quick sessions use a small pool of familiar, bilateral gym movements. */
(function () {
'use strict';

const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : window.LiftCore;

const WORKOUTS = {
  mix: [
    ['Break the Ice', 'Chest and hamstrings first.', ['Machine Chest Press', 'Seated Leg Curl', 'Chest-Supported Row', 'Leg Extension']],
    ['Back in Motion', 'A back and quads pairing.', ['Chest-Supported Row', 'Leg Extension', 'Pec Deck', 'Lying Leg Curl']],
    ['Find Your Groove', 'Start with back and hips.', ['Lat Pulldown', 'Hip Abduction', 'Machine Chest Press', 'Seated Calf Raise']]
  ],
  upper: [
    ['Push, Pull, Done', 'A simple press and row.', ['Machine Chest Press', 'Chest-Supported Row', 'Triceps Pushdown', 'Cable Curl']],
    ['Shoulders On', 'Shoulders and back first.', ['Machine Shoulder Press', 'Lat Pulldown', 'Rear Delt Fly', 'Dumbbell Curl']],
    ['Upper Reset', 'Chest and back first.', ['Pec Deck', 'Seated Cable Row', 'Machine Lateral Raise', 'Triceps Pushdown']]
  ],
  lower: [
    ['Legs Back Online', 'Start with quads and hamstrings.', ['Leg Extension', 'Seated Leg Curl', 'Standing Calf Raise', 'Hip Abduction']],
    ['Lower Gear', 'Start with hamstrings and hips.', ['Lying Leg Curl', 'Hip Abduction', 'Leg Extension', 'Seated Calf Raise']],
    ['Find Your Footing', 'Quads and calves first.', ['Leg Extension', 'Seated Calf Raise', 'Lying Leg Curl', 'Hip Abduction']]
  ]
};

const CUES = {
  'Machine Chest Press': 'Keep your back against the pad.',
  'Seated Leg Curl': 'Keep your hips on the seat.',
  'Chest-Supported Row': 'Keep your chest on the pad.',
  'Leg Extension': 'Lower the pad smoothly.',
  'Pec Deck': 'Keep a soft bend in your elbows.',
  'Lying Leg Curl': 'Keep your hips against the pad.',
  'Lat Pulldown': 'Pull without swinging.',
  'Hip Abduction': 'Keep your torso steady.',
  'Seated Calf Raise': 'Lift and lower your heels slowly.',
  'Triceps Pushdown': 'Keep your elbows at your sides.',
  'Cable Curl': 'Keep your upper arms still.',
  'Machine Shoulder Press': 'Keep your back against the pad.',
  'Rear Delt Fly': 'Move smoothly with soft elbows.',
  'Dumbbell Curl': 'Keep your torso still.',
  'Seated Cable Row': 'Keep your torso still.',
  'Machine Lateral Raise': 'Lift without shrugging.',
  'Standing Calf Raise': 'Lift and lower your heels slowly.'
};

const TIMES = {
  8: { count: 2, rir: 4, rest: 60 },
  15: { count: 3, rir: 4, rest: 75 },
  25: { count: 4, rir: 3, rest: 90 }
};

function pick(db = {}, { minutes = 15, focus = 'mix', seed = 0 } = {}) {
  minutes = Number(minutes);
  if (!Object.hasOwn(TIMES, minutes)) minutes = 15;
  const { count, rir, rest } = TIMES[minutes];
  const workouts = Object.hasOwn(WORKOUTS, focus) ? WORKOUTS[focus] : WORKOUTS.mix;
  const familiar = new Set(), recent = new Set(), recentQuick = new Set();
  (db.sessions || []).slice().sort(C.byDateDesc).forEach((session, index) => {
    if (session.quick && index < 3) recentQuick.add(session.day);
    (session.ex || []).forEach(e => {
      if (!(e.sets || []).length) return;
      const name = C.canon(e.name, db);
      familiar.add(name);
      if (index < 2) recent.add(name);
    });
  });
  const ranked = workouts.map(([day, focusText, names]) => {
    const moves = names.slice(0, count);
    // Favor previously logged lifts while rotating away from the last workouts.
    const score = moves.reduce((sum, n) => sum + (familiar.has(n) ? 2 : 0) - (recent.has(n) ? 1 : 0), 0)
      - (recentQuick.has(day) ? 3 : 0);
    return { day, focusText, moves, score };
  }).sort((a, b) => b.score - a.score);
  const offset = Number.isFinite(seed) ? Math.trunc(seed) % ranked.length : 0;
  const { day, focusText, moves } = ranked[(offset + ranked.length) % ranked.length];
  return {
    day, focus: focusText, quick: true, minutes,
    ex: moves.map(name => ({ name, target: '2x8-12 @' + rir + 'RIR', rest, cue: CUES[name] }))
  };
}

function nextProgram(db = {}) {
  const days = db.program && db.program.days;
  if (!Array.isArray(days) || !days.length) return null;
  const positions = new Map(days.map((d, index) => [d.day, index]));
  const last = (db.sessions || []).slice().sort(C.byDateDesc)
    .find(s => !s.quick && !s.built && s.checkIn !== true && positions.has(s.day));
  return days[last ? (positions.get(last.day) + 1) % days.length : 0];
}

const LiftQuick = { pick, nextProgram };
if (typeof module !== 'undefined' && module.exports) module.exports = LiftQuick;
if (typeof window !== 'undefined') window.LiftQuick = LiftQuick;
})();
