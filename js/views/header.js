import { html, icon, actions } from '../ui.js';
import { state, getPlan, programStart, dayFor, dayProgress, foodOn } from '../model.js';
import { today, addDays, monday, weekNo, longDate, headDate, dayNum, DAYS, DAYS3 } from '../dates.js';
import { eatenTotals, planTotals } from '../calc.js';

// Each day carries a small bar: sets done on Today, calories eaten on Food.
export function weekHeader(mode) {
  const from = monday(state.date), now = today(), week = weekNo(state.date, programStart());
  const plan = getPlan();
  const days = DAYS.map((name, i) => {
    const date = addDays(from, i);
    const { done, total } = mode === 'food' ? { done: eatenTotals(foodOn(date)).kcal, total: planTotals(plan, !!dayFor(date, plan)).kcal } : dayProgress(date, dayFor(date));
    const pct = total ? Math.min(100, (done / total) * 100) : 0;
    return html`<button class="wd ${date === now && 'is-today'}" data-act="go-date" data-date="${date}" aria-pressed="${String(date === state.date)}"
      aria-label="${longDate(date)}${date === now ? ', today' : ''}"><span>${DAYS3[i]}</span><b>${dayNum(date)}</b><i class="${total ? '' : 'none'}"><em style="width:${pct}%"></em></i></button>`;
  });
  return html`<header class="top"><h1><span>${headDate(state.date)}</span></h1><div class="top-row"><p>${week > 0 ? `Week ${week}` : 'Before week 1'}</p>
    ${state.date !== now && html`<button class="link" data-act="go-date" data-date="${now}">Back to today</button>`}
    <span class="arrows"><button data-act="go-date" data-date="${addDays(state.date, -7)}" aria-label="Previous week">${icon('left')}</button>
    <button data-act="go-date" data-date="${addDays(state.date, 7)}" aria-label="Next week">${icon('right')}</button></span></div>
    <div class="week">${days}</div></header>`;
}
export const plainHeader = (title, sub) => html`<header class="top"><h1><span>${title}</span></h1><p class="top-row">${sub}</p></header>`;
