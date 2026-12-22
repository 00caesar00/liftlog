/* LiftLog insights, calculated from completed sessions without modifying the log. */
(function () {
'use strict';

const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : window.LiftCore;
const DAY = 86400000;
const list = value => Array.isArray(value) ? value : [];
const isoDay = day => new Date(day * DAY).toISOString().slice(0, 10);
const totals = () => ({ sessions: 0, trainingDays: 0, sets: 0, volume: 0, prs: 0, quick: 0, minutes: 0, jumps: 0 });

function dayNumber(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const day = Date.parse(date + 'T00:00:00Z') / DAY;
  return Number.isFinite(day) && isoDay(day) === date ? day : NaN;
}

function duration(session) {
  const elapsed = Date.parse(session.end) - Date.parse(session.start);
  return Number.isFinite(elapsed) && elapsed > 0 ? elapsed / 60000 : 0;
}

function summary(db, days = 28, ref = C.today()) {
  db = db || {};
  days = Number.isInteger(days) && days > 0 ? days : 28;
  const end = dayNumber(ref instanceof Date ? C.today(ref) : ref);
  const today = Number.isFinite(end) ? end : dayNumber(C.today());
  // Use UTC date ordinals for calendar arithmetic, once the local reference day is known.
  const first = today - days + 1;
  const previousFirst = first - days;
  const current = totals(), previous = totals();
  const calendar = Array.from({ length: days }, (_, i) => ({ date: isoDay(first + i), sessions: 0, sets: 0 }));
  const comeback = { count: 0, longestGap: 0, lastReturn: null };
  const records = list(db.sessions).filter(Boolean).map(session => ({ session, day: dayNumber(session.date) }))
    .filter(row => row.day <= today)
    .sort((a, b) => a.day - b.day || String(a.session.start || '').localeCompare(String(b.session.start || '')));
  const baseline = db.profile && db.profile.baseline_dxa;
  const data = Object.assign({}, db, {
    profile: baseline && dayNumber(baseline.date) > today ? null : db.profile,
    bodyweight: list(db.bodyweight).filter(x => x && dayNumber(x.date) <= today && Number.isFinite(x.w) && x.w > 0),
    scans: list(db.scans).filter(x => x && dayNumber(x.date) <= today && Number.isFinite(x.total_mass_lb) && x.total_mass_lb > 0)
  });
  const lifetimeBests = new Map(), currentBests = new Map(), previousBests = new Map();
  let lastDay = null;

  for (const { session, day } of records) {
    const period = day >= first ? current : day >= previousFirst ? previous : null;
    const newDay = day !== lastDay;
    if (lastDay !== null && day - lastDay >= 10) {
      comeback.count++;
      comeback.longestGap = Math.max(comeback.longestGap, day - lastDay);
      comeback.lastReturn = session.date;
    }
    lastDay = day;

    let sets = 0, volume = 0;
    const sessionBests = new Map();
    for (const exercise of list(session.ex)) {
      if (!exercise || typeof exercise.name !== 'string' || !exercise.name.trim()) continue;
      const logged = list(exercise.sets).filter(set => set && Number.isFinite(set.r) && set.r > 0);
      if (!logged.length) continue;
      const entry = C.readEntry(data, session, { ...exercise, sets: logged });
      if (entry.info.kind === 'power') {
        if (period) period.jumps += C.jumpReps(entry);
        continue;
      }
      sets += entry.work.length / (entry.info.perSide ? 2 : 1);
      const usesBodyweight = entry.info.load === 'bw' || entry.info.load === 'assisted';
      if (usesBodyweight && !(C.bodyweightOn(data, session.date) > 0)) continue;
      for (const set of entry.work) {
        if (Number.isFinite(set.eff) && set.eff > 0) volume += set.eff * set.r;
      }
      if (Number.isFinite(entry.best) && entry.best > (sessionBests.get(entry.name) || 0)) {
        sessionBests.set(entry.name, entry.best);
      }
    }

    for (const [name, best] of sessionBests) {
      const lifetimeBest = lifetimeBests.get(name) || 0;
      if (best > lifetimeBest) {
        if (period && lifetimeBest) period.prs++;
        lifetimeBests.set(name, best);
      }
      if (period) {
        const bests = period === current ? currentBests : previousBests;
        bests.set(name, Math.max(best, bests.get(name) || 0));
      }
    }

    if (period) {
      period.sessions++;
      period.trainingDays += Number(newDay);
      period.sets += sets;
      period.volume += Math.round(volume);
      period.quick += Number(session.quick === true);
      period.minutes += duration(session);
    }
    if (period === current) {
      const cell = calendar[day - first];
      cell.sessions++;
      cell.sets += sets;
    }
  }

  current.minutes = Math.round(current.minutes);
  previous.minutes = Math.round(previous.minutes);
  const movers = [];
  for (const [name, best] of currentBests) {
    const baseline = previousBests.get(name);
    if (baseline) movers.push({ name, current: best, previous: baseline, pct: (best - baseline) / baseline * 100 });
  }
  movers.sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name));
  movers.forEach(lift => { lift.pct = C.round1(lift.pct) || 0; });
  return { current, previous, days, calendar, comeback, movers };
}

const LiftInsights = { summary };
if (typeof module !== 'undefined' && module.exports) module.exports = LiftInsights;
if (typeof window !== 'undefined') window.LiftInsights = LiftInsights;
})();
