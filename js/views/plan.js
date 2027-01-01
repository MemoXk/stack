import { html, actions, changes, submits, openSheet, closeSheet, sheetHead, offerUndo, fail, formData } from '../ui.js';
import * as store from '../store.js';
import { getPlan, editPlan } from '../model.js';
import { DAYS } from '../dates.js';
import { parseNum, num, groupsOf, planTotals, sumMacros, thousands } from '../calc.js';
import { plainHeader } from './header.js';

export function planView() {
  const plan = getPlan(), t = planTotals(plan), r = planTotals(plan, false);
  const say = x => `${thousands(x.kcal)} kcal, ${num(x.p, 0)} g protein, ${num(x.c, 0)} g carbs, ${num(x.f, 0)} g fat`;
  return html`${plainHeader('Your plan', plan.name)}<main class="duo even"><div class="col">
    ${plan.days.map((d, di) => html`<section class="block"><div class="work-head"><h2>${d.name}</h2>
      <label class="daypick">${DAYS[d.weekday]}<select data-change="weekday" data-d="${di}" aria-label="Day for ${d.name}">${DAYS.map((n, i) => html`<option value="${i}" ${i === d.weekday && html`selected`}>${n}</option>`)}</select></label></div>
      <ol class="edit card">${groupsOf(d.items).flatMap(g => g.map((i, k) => html`<li class="${k > 0 && 'ss'}">${g.length > 1 && k === 0 && html`<p class="sshead">Superset</p>`}<button data-act="edit-ex" data-d="${di}" data-n="${d.items.indexOf(i)}"><b>${plan.exercises[i.ex].name}</b><small>${i.sets} × ${i.lo}–${i.hi} · RIR ${i.rir.join(', ')} · ${num(i.rest)} min</small></button></li>`))}</ol>
      <button class="soft" data-act="edit-ex" data-d="${di}" data-n="-1">Add exercise</button></section>`)}</div><div class="col">
    <section class="block"><h2>Food</h2><p class="sub">${r.kcal === t.kcal ? `Daily target: ${say(t)}.` : `Training days: ${say(t)}. Rest days: ${say(r)}.`} It is always the total of the meals below.</p>
      ${plan.meals.map((m, mi) => html`<div class="mealedit"><button class="mh" data-act="edit-meal" data-m="${mi}"><h3>${m.name}</h3><small>${m.training ? 'Training days only · ' : ''}${m.when} · ${thousands(sumMacros(m.items).kcal)} kcal</small></button>
        <ol class="edit card">${m.items.map((i, n) => html`<li><button data-act="edit-food" data-m="${mi}" data-n="${n}"><b>${i.name}</b><small>${num(i.amt)} ${i.unit} · ${thousands(i.kcal)} kcal · ${num(i.p)} P, ${num(i.c)} C, ${num(i.f)} F</small></button></li>`)}</ol>
        <button class="soft" data-act="edit-food" data-m="${mi}" data-n="-1">Add food</button></div>`)}
      <button class="soft" data-act="edit-meal" data-m="-1">Add meal</button></section></div></main>`;
}

changes.weekday = el => editPlan(p => { p.days[+el.dataset.d].weekday = +el.value; });
const slug = s => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const uid = () => Math.random().toString(36).slice(2, 9);
const txt = (name, label, value, attrs = '') => html`<label class="field"><span>${label}</span><span class="box"><input name="${name}" value="${value}" autocomplete="off" ${attrs}></span></label>`;
const dec = html`inputmode="decimal" required`, req = html`required maxlength="60"`;
const buttons = (n, len, what) => html`<button class="go">Save</button>${n >= 0 && html`<div class="pair three"><button type="button" class="soft" data-act="move" data-by="-1" ${n === 0 && html`disabled`}>Move up</button><button type="button" class="soft" data-act="move" data-by="1" ${n === len - 1 && html`disabled`}>Move down</button><button type="button" class="soft warn" data-act="remove" aria-label="Remove ${what}">Remove</button></div>`}`;

let at = null; // what the open form edits
actions['edit-ex'] = el => {
  const plan = getPlan(), d = +el.dataset.d, n = +el.dataset.n, day = plan.days[d];
  at = { list: p => p.days[d].items, n };
  const i = day.items[n] ?? { sets: 2, lo: 8, hi: 12, rir: [1, 0], rest: 2.5 }, e = plan.exercises[i.ex] ?? { name: '', step: 2.5 };
  const above = day.items[(n < 0 ? day.items.length : n) - 1];
  openSheet(() => html`${sheetHead(n < 0 ? 'Add exercise' : e.name, day.name)}<form data-submit="ex" data-d="${d}">
    ${txt('name', 'Name', e.name, html`required maxlength="60" list="exs"`)}<datalist id="exs">${Object.values(plan.exercises).map(x => html`<option value="${x.name}">`)}</datalist>
    <div class="grid3">${txt('sets', 'Sets', i.sets, dec)}${txt('lo', 'Reps from', i.lo, dec)}${txt('hi', 'Reps to', i.hi, dec)}</div>
    <div class="grid3">${txt('rir', 'RIR per set', i.rir.join(', '), req)}${txt('rest', 'Rest (min)', num(i.rest), dec)}${txt('step', 'Plate step (kg)', num(e.step), dec)}</div>
    ${above && html`<label class="check"><input type="checkbox" name="ss" ${i.ss && i.ss === above.ss && html`checked`}><span>Superset with ${plan.exercises[above.ex].name}</span></label>`}${buttons(n, day.items.length, 'exercise')}</form>`);
};
submits.ex = f => {
  const v = formData(f), [sets, lo, hi, rest, step] = ['sets', 'lo', 'hi', 'rest', 'step'].map(k => parseNum(v[k]));
  const rir = v.rir.split(/[\s,،]+/).filter(Boolean).map(parseNum), name = v.name.trim();
  if (!name) return fail(f, 'name', 'Give the exercise a name.');
  if (!(sets >= 1 && sets <= 12 && Number.isInteger(sets))) return fail(f, 'sets', 'Use 1 to 12 sets.');
  if (!(lo >= 1)) return fail(f, 'lo', 'Use at least 1 rep.');
  if (!(hi >= lo)) return fail(f, 'hi', `Use ${num(lo)} reps or more here.`);
  if (!rir.length || rir.includes(null)) return fail(f, 'rir', 'Write one number per set, like 1, 1, 0.');
  if (rest == null || rest > 15) return fail(f, 'rest', 'Use 0 to 15 minutes.');
  if (!(step > 0)) return fail(f, 'step', 'Use a step above 0, like 2.5.');
  const plan = getPlan(), d = +f.dataset.d, old = plan.days[d].items[at.n]?.ex;
  const same = Object.keys(plan.exercises).find(id => plan.exercises[id].name.toLowerCase() === name.toLowerCase());
  const ex = same ?? old ?? (plan.exercises[slug(name)] ? `${slug(name)}-${uid()}` : slug(name) || uid());
  if (plan.days[d].items.some((i, n) => i.ex === ex && n !== at.n)) return fail(f, 'name', `${name} is already in this workout.`);
  editPlan(p => {
    p.exercises[ex] = { ...p.exercises[ex], name, step };
    const item = { ex, sets, lo, hi, rir: Array.from({ length: sets }, (_, k) => rir[k] ?? rir.at(-1)), rest };
    const list = p.days[d].items, n = at.n < 0 ? list.length : at.n, was = list[n]?.ss, above = list[n - 1];
    if (v.ss && above) item.ss = above.ss ??= uid();
    else if (was && above?.ss !== was) item.ss = was; // first of its own superset, leave that alone
    list[n] = item;
  }); closeSheet();
};

actions['edit-food'] = el => {
  const plan = getPlan(), m = +el.dataset.m, n = +el.dataset.n, meal = plan.meals[m], i = meal.items[n] ?? { name: '', amt: 100, unit: 'g', kcal: '', p: '', c: '', f: '' };
  at = { list: p => p.meals[m].items, n };
  openSheet(() => html`${sheetHead(n < 0 ? 'Add food' : i.name, meal.name)}<form data-submit="food" data-m="${m}">${txt('name', 'Name', i.name, req)}
    <div class="grid2">${txt('amt', 'Amount', i.amt, dec)}${txt('unit', 'Unit', i.unit, req)}</div>
    <div class="grid4">${txt('kcal', 'Calories', i.kcal, dec)}${txt('p', 'Protein', i.p, dec)}${txt('c', 'Carbs', i.c, dec)}${txt('f', 'Fat', i.f, dec)}</div>${buttons(n, meal.items.length, 'food')}</form>`);
};
submits.food = f => {
  const v = formData(f), item = { name: v.name.trim(), unit: v.unit.trim() };
  for (const k of ['amt', 'kcal', 'p', 'c', 'f']) { item[k] = parseNum(v[k]); if (item[k] == null) return fail(f, k, 'Use a number here, like 12.5.'); }
  if (!item.name) return fail(f, 'name', 'Give the food a name.');
  if (!item.amt) return fail(f, 'amt', 'Use an amount above 0.');
  editPlan(p => { const l = at.list(p); if (at.n < 0) l.push({ id: uid(), ...item }); else l[at.n] = { ...l[at.n], ...item }; }); closeSheet();
};

actions['edit-meal'] = el => {
  const n = +el.dataset.m, plan = getPlan(), m = plan.meals[n] ?? { name: '', when: '', supps: [], note: '' };
  at = { list: p => p.meals, n };
  openSheet(() => html`${sheetHead(n < 0 ? 'Add meal' : m.name)}<form data-submit="meal">${txt('name', 'Name', m.name, req)}${txt('when', 'When, on training days', m.when)}${txt('whenRest', 'When, on rest days', m.whenRest ?? m.when)}
    <label class="check"><input type="checkbox" name="training" ${m.training && html`checked`}><span>Only on training days</span></label>${txt('supps', 'Supplements with it, separated by commas', m.supps.join(', '))}
    <label class="field"><span>Note</span><textarea name="note" rows="4">${m.note}</textarea></label>${buttons(n, plan.meals.length, 'meal')}</form>`);
};
submits.meal = f => {
  const v = formData(f), m = { name: v.name.trim(), when: v.when.trim(), whenRest: v.whenRest.trim(), training: !!v.training, note: v.note.trim(), supps: v.supps.split(/[,،]/).map(s => s.trim()).filter(Boolean) };
  if (!m.name) return fail(f, 'name', 'Give the meal a name.');
  editPlan(p => { if (at.n < 0) p.meals.push({ id: uid(), items: [], ...m }); else Object.assign(p.meals[at.n], m); }); closeSheet();
};
actions.move = el => { const to = at.n + +el.dataset.by; editPlan(p => { const l = at.list(p); l.splice(to, 0, ...l.splice(at.n, 1)); }); closeSheet(); };
actions.remove = () => { const was = getPlan(); editPlan(p => at.list(p).splice(at.n, 1)); closeSheet(); offerUndo('Removed from the plan. What you logged is kept.', () => store.put('plan', 'main', was)); };
