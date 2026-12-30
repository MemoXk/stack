import { html, icon, actions, submits, openSheet, closeSheet, sheetHead, fail, offerUndo, formData } from '../ui.js';
import { state, getPlan, dayFor, foodOn, saveFood, foods } from '../model.js';
import { today } from '../dates.js';
import { eatenTotals, planTotals, mealsFor, sumMacros, scaleFood, parseNum, num, thousands } from '../calc.js';
import { weekHeader } from './header.js';

export const MACROS = [['p', 'Protein'], ['c', 'Carbs'], ['f', 'Fat']];
const line = m => `${num(m.p, 0)}\u00a0P, ${num(m.c, 0)}\u00a0C, ${num(m.f, 0)}\u00a0F`;

export function foodView() {
  const plan = getPlan(), rec = foodOn(state.date), training = !!dayFor(state.date, plan), meals = mealsFor(plan, training);
  const target = planTotals(plan, training), ate = eatenTotals(rec), all = meals.every(m => m.items.every(i => rec.items[i.id]) && m.supps.every(s => rec.supps[s]));
  const left = target.kcal - ate.kcal, future = state.date > today();
  const planned = new Set(meals.flatMap(m => m.items.map(i => i.id)));
  const loose = Object.values(rec.items).filter(i => !planned.has(i.id)); // eaten, but not in this day's plan
  return html`${weekHeader('food')}<main class="duo">
    <section class="fuel stay"><p class="left"><b>${thousands(Math.abs(left))}</b><span>kcal ${left < 0 ? 'over' : 'left'}<small>${thousands(ate.kcal)} of ${thousands(target.kcal)} eaten${!training && ', rest day'}</small></span></p>
      ${MACROS.map(([k, name]) => html`<div class="macro"><span>${name}</span><i><em style="width:${target[k] ? Math.min(100, (ate[k] / target[k]) * 100) : 0}%"></em></i><b>${num(ate[k], 0)}<small> / ${num(target[k], 0)} g</small></b></div>`)}
      ${!future && !all && html`<button class="ink" data-act="eat-day">${state.date === today() ? 'Ate everything today' : 'Ate everything'}</button>`}</section>
    <div class="meals">${meals.map(m => meal(m, rec, future, training))}
    <section class="meal"><header><h2>Extra food</h2><button class="soft" data-act="add-extra" ${future && html`disabled`}>Add food</button></header>
      ${rec.extras.length || loose.length ? html`<ul class="card">${loose.map(i => html`<li class="eaten"><button class="eat" data-act="eat" data-id="${i.id}" aria-pressed="true"><span class="tick">${icon('check')}</span><span>${i.name}</span></button><span class="kc">${thousands(i.kcal)}</span></li>`)}
        ${rec.extras.map((x, i) => html`<li class="eaten"><span class="eat"><span class="tick">${icon('check')}</span><span>${x.name}<small>${line(x)}</small></span></span><span class="kc">${thousands(x.kcal)}</span><button class="round sm" data-act="del-extra" data-i="${i}" aria-label="Remove ${x.name}">${icon('close')}</button></li>`)}</ul>`
        : html`<p class="hint">Ate something that is not in your plan? Add it here so your totals stay right.</p>`}</section></div></main>`;
}

function meal(m, rec, future, training) {
  const when = training ? m.when : m.whenRest ?? m.when;
  const all = m.items.every(i => rec.items[i.id]) && m.items.length > 0, total = sumMacros(m.items.map(i => rec.items[i.id] ?? i));
  return html`<section class="meal"><header><div><h2>${m.name}</h2><p>${when && `${when} · `}${thousands(total.kcal)}&nbsp;kcal · ${line(total)}</p></div>
      <button class="${all ? 'soft' : 'ink'}" data-act="eat-all" data-meal="${m.id}" ${future && html`disabled`}>${all ? 'Undo' : 'Ate it all'}</button></header>
    <ul class="card">${m.items.map(i => { const e = rec.items[i.id], s = e ?? i; return html`<li class="${e && 'eaten'}">
      <button class="eat" data-act="eat" data-id="${i.id}" aria-pressed="${String(!!e)}" ${future && html`disabled`}><span class="tick">${icon('check')}</span><span>${i.name}</span></button>
      <button class="amt" data-act="portion" data-id="${i.id}" aria-label="Change amount of ${i.name}" ${future && html`disabled`}>${num(s.amt)} ${s.unit}</button><span class="kc">${thousands(s.kcal)}</span></li>`; })}</ul>
    ${m.supps.length > 0 && html`<div class="supps" role="group" aria-label="Supplements with ${m.name}">${m.supps.map(s => html`<button data-act="supp" data-s="${s}" aria-pressed="${String(!!rec.supps[s])}" ${future && html`disabled`}>${icon('check')}${s}</button>`)}</div>`}
    ${m.note && html`<details><summary>Why it's built this way</summary><p>${m.note}</p></details>`}</section>`;
}

const edit = fn => { const r = structuredClone(foodOn(state.date)); fn(r); saveFood(r); };
const find = id => getPlan().meals.flatMap(m => m.items).find(i => i.id === id);
actions.eat = el => edit(r => { const id = el.dataset.id; if (r.items[id]) delete r.items[id]; else r.items[id] = find(id); });
actions['eat-all'] = el => edit(r => {
  const items = getPlan().meals.find(m => m.id === el.dataset.meal).items, all = items.every(i => r.items[i.id]);
  for (const i of items) if (all) delete r.items[i.id]; else r.items[i.id] ??= i;
});
actions['eat-day'] = () => {
  const was = structuredClone(foodOn(state.date)), meals = mealsFor(getPlan(), !!dayFor(state.date));
  edit(r => { for (const m of meals) { for (const i of m.items) r.items[i.id] ??= i; for (const s of m.supps) r.supps[s] = true; } });
  offerUndo('All meals and supplements ticked.', () => saveFood(was));
};
actions.supp = el => edit(r => { const s = el.dataset.s; if (r.supps[s]) delete r.supps[s]; else r.supps[s] = true; });
actions['del-extra'] = el => { const was = structuredClone(foodOn(state.date)), x = was.extras[+el.dataset.i]; edit(r => r.extras.splice(+el.dataset.i, 1)); offerUndo(`${x.name} removed.`, () => saveFood(was)); };

actions.portion = el => {
  const i = find(el.dataset.id), now = foodOn(state.date).items[i.id] ?? i;
  openSheet(() => html`${sheetHead(i.name, `Planned: ${num(i.amt)} ${i.unit}, ${thousands(i.kcal)} kcal`)}
    <form data-submit="portion" data-id="${i.id}"><label class="field"><span>How much did you eat?</span><span class="box"><input name="amt" inputmode="decimal" autocomplete="off" value="${num(now.amt)}" required><em>${i.unit}</em></span></label>
    <button class="go">Save amount</button></form>`);
};
submits.portion = f => {
  const amt = parseNum(formData(f).amt);
  if (!amt) return fail(f, 'amt', 'Enter an amount above 0.');
  edit(r => { r.items[f.dataset.id] = scaleFood(find(f.dataset.id), amt); }); closeSheet();
};

actions['add-extra'] = () => {
  const recent = [...new Map(foods().sort((a, b) => (a.date < b.date ? -1 : 1)).flatMap(d => d.extras ?? []).map(x => [x.name.toLowerCase(), x])).values()].reverse().slice(0, 8);
  openSheet(() => html`${sheetHead('Add food', 'Use the numbers on the pack for the amount you ate.')}
    ${recent.length > 0 && html`<div class="again"><p>Add again</p>${recent.map(x => html`<button data-act="again" data-x="${JSON.stringify(x)}">${x.name}<small>${thousands(x.kcal)}</small></button>`)}</div>`}
    <form data-submit="extra"><label class="field"><span>Name</span><span class="box"><input name="name" autocomplete="off" required maxlength="60"></span></label>
    <div class="grid4">${[['kcal', 'Calories'], ['p', 'Protein'], ['c', 'Carbs'], ['f', 'Fat']].map(([k, n]) => html`<label class="field"><span>${n}</span><span class="box"><input name="${k}" inputmode="decimal" autocomplete="off" placeholder="0" ${k === 'kcal' && html`required`}></span></label>`)}</div>
    <button class="go">Add food</button></form>`);
};
submits.extra = f => {
  const d = formData(f), x = { name: d.name.trim() };
  for (const k of ['kcal', 'p', 'c', 'f']) { const v = d[k].trim() ? parseNum(d[k]) : 0; if (v == null) return fail(f, k, 'Use a number here, like 12.5.'); x[k] = v; }
  if (!x.name) return fail(f, 'name', 'Give the food a name.');
  edit(r => r.extras.push(x)); closeSheet();
};
actions.again = el => { edit(r => r.extras.push(JSON.parse(el.dataset.x))); closeSheet(); };
