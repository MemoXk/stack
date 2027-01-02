import { addDays, diffDays, weekNo, monday, weekday, DAYS3 } from './dates.js';

// Accepts "42.5", "42,5" and Arabic digits, since phone keypads differ.
export function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').trim()
    .replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6f0)
    .replace(/[,٫]/g, '.');
  if (!/^\d*\.?\d*$/.test(s) || !/\d/.test(s)) return null;
  return Number(s);
}
export const round = (n, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
export const num = (n, d = 2) => String(round(n, d));
export const thousands = n => Math.round(n).toLocaleString('en-US');

// Minutes from the first set to the last. Nothing if the times are missing or not one session.
export function minutesBetween(times) {
  const t = times.filter(Boolean), m = Math.round((Math.max(...t) - Math.min(...t)) / 60_000);
  return t.length > 1 && m >= 1 && m <= 240 ? m : null;
}

// Neighbours with the same `ss` mark are one superset.
export const groupsOf = items => items.reduce((all, i) => {
  if (i.ss && all.at(-1)?.[0].ss === i.ss) all.at(-1).push(i); else all.push([i]);
  return all;
}, []);
// What to do next. Inside a superset the exercise with the fewest sets goes first, so the two take turns.
// done: exercise -> sets logged. from: where you are now.
export function upNext(items, done, from) {
  const all = groupsOf(items), at = Math.max(0, all.findIndex(g => g.some(i => i.ex === from)));
  for (const g of [...all.slice(at), ...all.slice(0, at)]) {
    const open = g.filter(i => done(i.ex) < i.sets).sort((a, b) => done(a.ex) - done(b.ex));
    if (open.length) return open[0];
  }
  return null;
}
// Days that are over keep the workouts they had then.
export const daysOn = (plan, date) => (plan.past ?? []).find(v => date < v.until)?.days ?? plan.days;

export const setsText = sets => sets.map(s => `${num(s.w)}×${s.r}`).join(', ');

// Epley estimate. One number that moves when either weight or reps go up.
export const e1rm = ({ w, r }) => (r < 1 ? 0 : r === 1 ? w : w * (1 + r / 30));
export const bestSet = sets => sets.reduce((b, s) => (!b || e1rm(s) > e1rm(b) ? s : b), null);

const byDateDesc = (a, b) => (a.date < b.date ? 1 : -1);
// Only the same workout counts. Friday looks at Fridays, because what you did before an exercise changes what you can lift.
export const historyOf = (lifts, ex, day, before) =>
  lifts.filter(l => l.ex === ex && l.day === day && l.sets.length && (!before || l.date < before)).sort(byDateDesc);
export const lastSession = (lifts, ex, day, before) => historyOf(lifts, ex, day, before)[0] ?? null;

// What to put on the stack for the next set.
export function prefill(prev, done, item) {
  const n = done.length;
  if (n > 0) {
    const a = prev?.sets[n - 1], b = prev?.sets[n];
    return {
      w: Math.max(0, round(done[n - 1].w + (a && b ? b.w - a.w : 0))),
      r: b?.r ?? done[n - 1].r,
    };
  }
  if (prev) return { w: prev.sets[0].w, r: prev.sets[0].r };
  return { w: 20, r: item.lo };
}

// Top of the rep range on every planned set means the weight is ready to go up.
export function readyToGoUp(prev, item, step) {
  if (!prev || prev.sets.length < item.sets || !prev.sets.every(s => s.r >= item.hi)) return null;
  return round(Math.max(...prev.sets.map(s => s.w)) + step);
}

const ZERO = { kcal: 0, p: 0, c: 0, f: 0 };
export const sumMacros = items => items.reduce((t, i) => ({
  kcal: t.kcal + i.kcal, p: t.p + i.p, c: t.c + i.c, f: t.f + i.f,
}), ZERO);
// Meals marked `training` only count on the days you lift.
export const mealsFor = (plan, training) => plan.meals.filter(m => training || !m.training);
export const planTotals = (plan, training = true) => sumMacros(mealsFor(plan, training).flatMap(m => m.items));
export const scaleFood = (item, amt) => {
  const k = item.amt ? amt / item.amt : 1;
  return { ...item, amt, kcal: round(item.kcal * k, 1), p: round(item.p * k, 1), c: round(item.c * k, 1), f: round(item.f * k, 1) };
};
export const eatenTotals = rec => sumMacros([...Object.values(rec?.items ?? {}), ...(rec?.extras ?? [])]);
export const hasFood = rec => !!rec && (Object.keys(rec.items ?? {}).length > 0 || (rec.extras ?? []).length > 0);

const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
// points: [{date, w}] sorted by date. Mean of the 7 days ending on `date`.
export const avg7 = (points, date) => {
  const from = addDays(date, -6);
  return mean(points.filter(p => p.date >= from && p.date <= date).map(p => p.w));
};

// Kilos per week, from a straight line through the last 4 weeks. Needs two weeks of weighing to mean anything.
export function weightPace(points, today) {
  const p = points.filter(x => x.date > addDays(today, -28)).map(x => [diffDays(x.date, today), x.w]);
  if (p.length < 8 || p.at(-1)[0] - p[0][0] < 13) return null;
  const mx = mean(p.map(a => a[0])), my = mean(p.map(a => a[1]));
  return (p.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / p.reduce((s, [x]) => s + (x - mx) ** 2, 0)) * 7;
}
export function goalText({ goal, now, pace, date }) {
  if (Math.abs(now - goal) < 0.2) return { text: `You are at your goal of ${num(goal, 1)} kg.` };
  if (pace == null) return { text: 'Weigh in for two weeks to see your pace.' };
  if (Math.abs(pace) < 0.05) return { text: 'Holding steady over the last 4 weeks.' };
  const verb = pace < 0 ? 'Losing' : 'Gaining', speed = `${verb} ${num(Math.abs(pace), 1)} kg a week`;
  if ((goal - now) * pace < 0) return { text: `${speed}, away from your goal.` };
  const weeks = (goal - now) / pace, by = weeks <= 104 ? addDays(date, Math.round(weeks * 7)) : null;
  return { text: `${speed}.`, by, fast: pace < 0 && -pace > now * 0.01 };
}

export function weekRows({ plan, start, today, checkins, lifts, foods }) {
  const rows = [];
  for (let m = monday(start); m <= today; m = addDays(m, 7)) {
    const end = addDays(m, 6), inWeek = d => d >= m && d <= end;
    const ate = foods.filter(f => inWeek(f.date) && f.date < today && hasFood(f)) // today isn't finished yet
      .map(eatenTotals);
    rows.push({
      week: weekNo(m, start), from: m,
      weight: mean(checkins.filter(c => inWeek(c.date) && c.weight).map(c => c.weight)),
      workouts: new Set(lifts.filter(l => inWeek(l.date) && l.sets.length).map(l => l.date)).size,
      planned: plan.days.length,
      kcal: mean(ate.map(a => a.kcal)), protein: mean(ate.map(a => a.p)),
    });
  }
  return rows.reverse();
}

export const weekTag = (date, start) => `W${weekNo(date, start)} ${DAYS3[weekday(date)]}`;
