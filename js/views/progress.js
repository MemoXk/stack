import { html, actions, submits, openSheet, closeSheet, sheetHead, fail, formData } from '../ui.js';
import { getPlan, lifts, checkins, foods, programStart, goalWeight, saveSetting } from '../model.js';
import { today, addDays, shortDate, weekNo, DAYS } from '../dates.js';
import { avg7, historyOf, bestSet, e1rm, setsText, num, round, thousands, weekRows, weekTag, weightPace, goalText, parseNum } from '../calc.js';
import { chart, sparkline, mountCharts, resetCharts } from '../charts.js';
import { plainHeader } from './header.js';

let range = 84;
const RANGES = [[28, '4 weeks'], [84, '12 weeks'], [0, 'All']];
const signed = (n, d = 1) => (round(n, d) === 0 ? '0' : `${n > 0 ? '+' : '−'}${num(Math.abs(n), d)}`);

export function progressView() {
  resetCharts();
  const plan = getPlan(), now = today(), start = programStart();
  return html`${plainHeader('Progress', `Week ${weekNo(now, start)}`)}<main class="duo even"><div class="col">${weight(now)}${weeks(plan, now, start)}</div>${strength(plan)}</main>`;
}

function weight(now) {
  const all = checkins().filter(c => c.weight).map(c => ({ date: c.date, w: c.weight }));
  if (!all.length) return html`<section class="block"><h2>Body weight</h2><p class="hint">Add your weight on the Today screen. Your average starts with the first one.</p></section>`;
  const last = all.at(-1).date, avg = avg7(all, last), before = avg7(all, addDays(last, -7));
  const shown = range ? all.filter(p => p.date > addDays(now, -range)) : all, pts = shown.length ? shown : all.slice(-1);
  const goal = goalWeight(), g = goal && goalText({ goal, now: avg, pace: weightPace(all, now), date: last });
  return html`<section class="block"><h2>Body weight</h2>
    <p class="hero"><b>${avg.toFixed(1)}</b><span>kg, average of 7 days<small>${before == null ? 'Weigh in for a week to see the change' : `${signed(avg - before)} kg against the week before`}</small></span></p>
    <div class="seg" role="group" aria-label="Time range">${RANGES.map(([n, t]) => html`<button data-act="range" data-n="${n}" aria-pressed="${String(n === range)}">${t}</button>`)}</div>
    ${chart({ label: `Body weight, average of 7 days now ${num(avg, 1)} kg`, unit: 'kg', height: 210, target: goal && { y: goal, label: `Goal ${num(goal, 1)}` },
      points: pts.map(p => ({ date: p.date, y: p.w, tip: `${num(p.w)} kg`, sub: `average ${num(avg7(all, p.date), 1)}` })), line: pts.map(p => ({ date: p.date, y: avg7(all, p.date) })) })}
    <p class="key"><i class="dot"></i>Each day <i class="ln"></i>Average of 7 days</p>
    ${goal ? html`<div class="goal"><p><b>Goal ${num(goal, 1)} kg.</b> ${g.text}${g.by && ` You reach it around ${shortDate(g.by)}.`}${g.fast && html` <span>That is more than 1% a week. Going slower usually keeps more muscle.</span>`}</p><button class="link" data-act="goal">Change</button></div>`
      : html`<button class="soft" data-act="goal">Set a goal weight</button>`}</section>`;
}

actions.goal = () => {
  const goal = goalWeight();
  openSheet(() => html`${sheetHead('Goal weight', 'Shown as a line on your chart, with your pace towards it.')}<form data-submit="goal">
    <label class="field"><span>Goal</span><span class="box"><input name="goal" inputmode="decimal" autocomplete="off" value="${goal ?? ''}" required><em>kg</em></span></label><button class="go">Save goal</button>
    ${goal && html`<button type="button" class="soft" data-act="no-goal">Remove goal</button>`}</form>`);
};
submits.goal = f => {
  const v = parseNum(formData(f).goal);
  if (v == null || v < 40 || v > 250) return fail(f, 'goal', 'Enter a weight in kg, like 64.');
  saveSetting({ goal: round(v, 1) }); closeSheet();
};
actions['no-goal'] = () => { saveSetting({ goal: null }); closeSheet(); };

const series = (ex, day) => historyOf(lifts(), ex, day).reverse().map(l => { const s = bestSet(l.sets); return { date: l.date, y: round(e1rm(s), 1), best: s, sets: l.sets }; });
const change = (from, to) => (from ? ((to - from) / from) * 100 : 0);
const nameOf = id => getPlan().exercises[id]?.name ?? lifts().find(l => l.ex === id).name;

// One list per workout, each exercise against the last time in that same workout.
function strength(plan) {
  const log = lifts(), groups = plan.days.map(d => {
    const now = d.items.map(i => i.ex), gone = [...new Set(log.filter(l => l.day === d.id).map(l => l.ex))].filter(id => !now.includes(id));
    return { d, rows: [...now, ...gone].map(id => ({ id, gone: gone.includes(id), s: series(id, d.id) })).filter(r => r.s.length) };
  }).filter(g => g.rows.length);
  return html`<section class="block"><h2>Strength</h2>${!groups.length ? html`<p class="hint">Log your first workout and every exercise gets its own line here.</p>`
    : html`<p class="sub">Each workout is compared only with the same workout before it. The percentage is the change in estimated one rep max.</p>
    ${groups.map(({ d, rows }) => html`<h3>${d.name}, ${DAYS[d.weekday]}</h3><ul class="lifts card">${rows.map(({ id, gone, s }) => {
      const last = s.at(-1), before = s.at(-2);
      return html`<li><button data-act="lift" data-ex="${id}" data-day="${d.id}"><span><b>${nameOf(id)}</b><small>${setsText(last.sets)}</small>${before && html`<small class="before">before ${setsText(before.sets)}</small>`}${gone && html`<small class="before">not in this workout now</small>`}</span>
        ${sparkline(s.map(p => p.y))}<em>${before ? `${signed(change(before.y, last.y), 0)}%` : 'First'}</em></button></li>`; })}</ul>`)}`}</section>`;
}

actions.lift = el => {
  const { ex, day } = el.dataset, s = series(ex, day), start = programStart(), d = getPlan().days.find(x => x.id === day), last = s.at(-1);
  openSheet(() => html`${sheetHead(nameOf(ex), `${d.name} only. Best set last time: ${num(last.best.w)} kg × ${last.best.r}. Estimated one rep max: ${num(last.y, 1)} kg${s.length > 1 ? `, ${signed(change(s[0].y, last.y), 0)}% since your first` : ''}.`)}
    ${chart({ label: `${nameOf(ex)} in ${d.name}, estimated one rep max`, unit: 'kg', height: 200, points: s.map(p => ({ date: p.date, y: p.y, tip: `${num(p.y, 1)} kg`, sub: `best ${num(p.best.w)}×${p.best.r}` })) })}
    <dl class="wlines">${[...s].reverse().map(p => html`<div><dt>${weekTag(p.date, start)}</dt><dd>${setsText(p.sets)}</dd><dd class="when">${shortDate(p.date)}</dd></div>`)}</dl>`, { onMount: mountCharts });
};
actions.range = (el, render) => { range = +el.dataset.n; render(); };

function weeks(plan, now, start) {
  const rows = weekRows({ plan, start, today: now, checkins: checkins(), lifts: lifts(), foods: foods() });
  return html`<section class="block"><h2>Week by week</h2><div class="scroll card"><table><thead><tr><th>Week</th><th>Weight</th><th>Workouts</th><th>Calories</th><th>Protein</th></tr></thead><tbody>
    ${rows.map(r => html`<tr><th>${r.week}<small>${shortDate(r.from)}</small></th><td>${r.weight ? r.weight.toFixed(1) : '–'}</td><td>${r.workouts}/${r.planned}</td><td>${r.kcal ? thousands(r.kcal) : '–'}</td><td>${r.protein ? `${num(r.protein, 0)} g` : '–'}</td></tr>`)}</tbody></table></div>
    <p class="sub">Weight, calories and protein are daily averages for the days you logged. Today’s food counts from tomorrow.</p></section>`;
}
