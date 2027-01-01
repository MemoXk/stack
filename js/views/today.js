import { html, icon, actions, changes, openSheet, closeSheet, sheetHead, toast, offerUndo } from '../ui.js';
import * as store from '../store.js';
import { state, getPlan, dayFor, dayProgress, workoutMinutes, endedEarly, setEnded, liftOn, lifts, checkins } from '../model.js';
import { today, addDays, DAYS } from '../dates.js';
import { parseNum, num, setsText, lastSession, groupsOf, upNext, daysOn } from '../calc.js';
import { stopRest } from '../rest.js';
import { openStation } from './station.js';
import { weekHeader } from './header.js';

export function todayView() {
  const plan = getPlan(), date = state.date, day = dayFor(date, plan), future = date > today();
  return html`${weekHeader('train')}<main class="${!future && 'duo'}">${!future && checkin(date)}${day ? workout(plan, day, date, future) : restDay(plan, date, future)}</main>`;
}

function checkin(date) {
  const c = store.get('checkin', date) ?? {};
  const last = checkins().filter(x => x.date < date && x.weight).at(-1);
  return html`<section class="checkin" aria-label="Daily check">
    <label class="field big"><span>Body weight</span><span class="box"><input id="ci-weight" data-change="checkin" name="weight" inputmode="decimal" autocomplete="off"
      placeholder="${last ? num(last.weight) : '–'}" value="${c.weight ?? ''}"><em>kg</em></span></label>
    <label class="field"><span>Sleep</span><span class="box"><input id="ci-sleep" data-change="checkin" name="sleep" inputmode="decimal" autocomplete="off" placeholder="–" value="${c.sleep ?? ''}"><em>h</em></span></label>
    <div class="field energy" role="group" aria-label="Energy"><span>Energy${c.energy ? ` ${c.energy} of 5` : ''}</span><div class="ebar">${[1, 2, 3, 4, 5].map(n =>
      html`<button class="${n <= (c.energy ?? 0) ? 'on' : ''}" data-act="energy" data-n="${n}" aria-label="${n} of 5" aria-pressed="${String(n === c.energy)}"></button>`)}</div></div>
    <textarea id="ci-note" class="note" data-change="checkin" name="note" rows="1" placeholder="Add a note about today" aria-label="Note">${c.note ?? ''}</textarea>
  </section>`;
}
function saveCheckin(patch) {
  const c = { ...store.get('checkin', state.date), ...patch, date: state.date };
  for (const k of Object.keys(c)) if (c[k] == null || c[k] === '') delete c[k];
  if (Object.keys(c).length > 1) store.put('checkin', state.date, c); else store.remove('checkin', state.date);
}
const LIMITS = { weight: [25, 300, 'body weight in kg'], sleep: [0, 24, 'hours of sleep'] };
changes.checkin = el => {
  if (el.name === 'note') return saveCheckin({ note: el.value.trim() });
  if (!el.value.trim()) return saveCheckin({ [el.name]: null });
  const v = parseNum(el.value), [lo, hi, what] = LIMITS[el.name];
  if (v == null || v < lo || v > hi) { el.value = store.get('checkin', state.date)?.[el.name] ?? ''; return toast(`Enter your ${what}, like ${el.name === 'weight' ? '66.8' : '7.5'}.`); }
  saveCheckin({ [el.name]: v });
};
actions.energy = el => { const n = +el.dataset.n; saveCheckin({ energy: store.get('checkin', state.date)?.energy === n ? null : n }); };

function workout(plan, day, date, future) {
  const { done, total } = dayProgress(date, day), log = lifts();
  const ended = endedEarly(date) && done < total, min = workoutMinutes(date, day), time = min ? ` in ${min} min` : '';
  const next = !ended && upNext(day.items, ex => liftOn(date, ex)?.sets.length ?? 0);
  return html`<section class="work"><div class="work-head"><h2>${day.name}</h2>
      <button class="link" data-act="pick-day">Change</button>
      <p>${ended ? `Ended early. ${done} of ${total} sets${time}` : done === 0 ? `${total} sets, ${day.items.length} exercises` : done < total ? `${done} of ${total} sets done` : `All ${total} sets done${time}`}</p></div>
    ${future ? html`<p class="hint">You can log this on ${DAYS[day.weekday]}. To do it sooner, open today and choose Change.</p>`
      : next && html`<button class="go" data-act="station" data-ex="${next.ex}">${done ? 'Continue with' : 'Start with'} ${plan.exercises[next.ex].name}</button>${done > 0 && html`<button class="soft" data-act="end-workout">End workout</button>`}`}
    ${ended && html`<button class="soft" data-act="resume-workout">Resume workout</button>`}
    <ol class="card">${groupsOf(day.items).flatMap(g => g.map((i, k) => {
      const sets = liftOn(date, i.ex)?.sets ?? [], prev = !sets.length && lastSession(log, i.ex, day.id, date);
      return html`<li class="${k > 0 && 'ss'}">${g.length > 1 && k === 0 && html`<p class="sshead">Superset</p>`}<button class="row ${sets.length >= i.sets && 'done'}" data-act="station" data-ex="${i.ex}" ${future && html`disabled`}>
        <span class="plates" aria-hidden="true">${Array.from({ length: Math.max(i.sets, sets.length) }, (_, n) => html`<i class="${n < sets.length ? 'on' : i === next && n === sets.length ? 'next' : ''}"></i>`)}</span>
        <span class="row-main"><b>${plan.exercises[i.ex].name}</b>
        ${sets.length ? html`<span class="log">${setsText(sets)}</span>` : html`<small>${i.sets} × ${i.lo}–${i.hi}${prev && html` · last ${setsText(prev.sets)}`}</small>`}</span>
        ${icon('right', 'chev')}</button></li>`;
    }))}</ol></section>`;
}

function restDay(plan, date, future) {
  let next = null;
  for (let n = 1; n <= 7 && !next; n++) { const d = addDays(date, n), w = dayFor(d, plan); if (w) next = { w, d, n }; }
  return html`<section class="restday"><div class="idle" aria-hidden="true">${Array.from({ length: 9 }, () => html`<i></i>`)}</div>
    <div><h2>Rest day</h2>${next && html`<p>Next is ${next.w.name}, ${next.n === 1 ? 'the day after' : `on ${DAYS[(new Date(`${next.d}T12:00`).getDay() + 6) % 7]}`}.</p>`}
    ${!future && html`<button class="soft" data-act="pick-day">Train anyway</button>`}</div></section>`;
}

actions['pick-day'] = () => openSheet(() => html`${sheetHead('What are you training?', 'Only changes this date. Your weekly plan stays the same.')}
  <div class="choices">${daysOn(getPlan(), state.date).map(d => html`<button data-act="set-day" data-id="${d.id}" aria-pressed="${String(dayFor(state.date)?.id === d.id)}"><b>${d.name}</b><span>Planned for ${DAYS[d.weekday]}</span></button>`)}
  <button data-act="set-day" data-id="rest" aria-pressed="${String(!dayFor(state.date))}"><b>Rest day</b><span>No lifting</span></button></div>`);
actions['set-day'] = el => { store.put('day', state.date, { date: state.date, workout: el.dataset.id }); closeSheet(); };
actions['end-workout'] = () => {
  const date = state.date, day = dayFor(date), { done, total } = dayProgress(date, day), min = workoutMinutes(date, day);
  stopRest(); setEnded(date, day, true);
  offerUndo(`${day.name} ended. ${done} of ${total} sets${min ? ` in ${min} min` : ''}.`, () => setEnded(date, day, false));
};
actions['resume-workout'] = () => setEnded(state.date, dayFor(state.date), false);
actions.station = el => openStation(el.dataset.ex);
