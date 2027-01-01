// What the screens need to know, derived from the stored records.
import * as store from './store.js';
import { EMPTY_PLAN } from './plan-data.js';
import { today, monday, weekday } from './dates.js';
import { minutesBetween, daysOn } from './calc.js';

export const state = { tab: 'today', date: today() };

export const getPlan = () => store.get('plan', 'main') ?? EMPTY_PLAN;
export const hasPlan = () => { const p = getPlan(); return p.days.length > 0 || p.meals.length > 0; };
export function editPlan(fn) {
  const was = getPlan(), p = structuredClone(was), now = today();
  fn(p);
  const changed = JSON.stringify(p.days) !== JSON.stringify(was.days), kept = p.past ?? [];
  if (changed && was.days.length && !kept.some(v => v.until >= now)) p.past = [...kept, { until: now, days: was.days }];
  return store.put('plan', 'main', p);
}

export const lifts = () => store.all('lift');
export const checkins = () => store.all('checkin').sort((a, b) => (a.date < b.date ? -1 : 1));
export const foods = () => store.all('food');

// Week 1 is the week of the first thing you logged, unless you set it yourself.
export function programStart() {
  const set = store.get('settings', 'main')?.start;
  if (set) return monday(set);
  const dates = [...lifts(), ...checkins(), ...foods()].map(r => r.date);
  return monday(dates.reduce((a, b) => (b < a ? b : a), today()));
}

export const liftOn = (date, ex) => store.get('lift', `${date}|${ex}`);
export const saveLift = l => (l.sets.length ? store.put('lift', `${l.date}|${l.ex}`, l) : store.remove('lift', `${l.date}|${l.ex}`));

// Your own choice for the date, else whatever was already logged, else the weekly plan.
export function dayFor(date, plan = getPlan()) {
  const pick = store.get('day', date)?.workout;
  if (pick === 'rest') return null;
  const days = daysOn(plan, date), byId = id => days.find(d => d.id === id);
  if (pick && byId(pick)) return byId(pick);
  const logged = lifts().find(l => l.date === date);
  if (logged && byId(logged.day)) return byId(logged.day);
  return days.find(d => d.weekday === weekday(date)) ?? null;
}
export function dayProgress(date, day = dayFor(date)) {
  if (!day) return { done: 0, total: 0 };
  const total = day.items.reduce((n, i) => n + i.sets, 0);
  const done = day.items.reduce((n, i) => n + Math.min(i.sets, liftOn(date, i.ex)?.sets.length ?? 0), 0);
  return { done, total };
}
export const endedEarly = date => !!store.get('day', date)?.ended;
export const setEnded = (date, day, ended) => store.put('day', date, { date, workout: day.id, ...(ended && { ended: true }) });
export const goalWeight = () => store.get('settings', 'main')?.goal ?? null;
export const saveSetting = patch => store.put('settings', 'main', { ...store.get('settings', 'main'), ...patch });
export const workoutMinutes = (date, day) => minutesBetween(day.items.flatMap(i => (liftOn(date, i.ex)?.sets ?? []).map(s => s.t)));
export const foodOn = date => store.get('food', date) ?? { date, items: {}, extras: [], supps: {} };
export const saveFood = f => store.put('food', f.date, f);
