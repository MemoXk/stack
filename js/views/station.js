// One exercise, one screen: slide the stack to your weight, set the reps, log the set.
import { html, icon, actions, openSheet, redrawSheet, closeSheet, toast, offerUndo } from '../ui.js';
import { state, getPlan, dayFor, dayProgress, workoutMinutes, endedEarly, setEnded, liftOn, saveLift, lifts, programStart } from '../model.js';
import { today, addDays } from '../dates.js';
import { parseNum, num, round, prefill, lastSession, historyOf, readyToGoUp, setsText, weekTag, groupsOf, upNext } from '../calc.js';
import { startRest, stopRest, restBlock, tick, keepAwake } from '../rest.js';

const ROW = 40;
let st = null, watcher = null;

const item = () => st.day.items.find(i => i.ex === st.ex);
const info = () => getPlan().exercises[st.ex];
const logged = () => liftOn(st.date, st.ex)?.sets ?? [];
const done = ex => liftOn(st.date, ex)?.sets.length ?? 0;
const nextItem = () => upNext(st.day.items, done, st.ex);
const group = (ex = st.ex) => groupsOf(st.day.items).find(g => g.some(i => i.ex === ex));

// Training now, not filling in an older day. A session that runs past midnight still counts.
const live = () => st.date === today() || (new Date().getHours() < 4 && st.date === addDays(today(), -1));

// What the alert says about the coming set.
function brief(it) {
  const sets = liftOn(st.date, it.ex)?.sets ?? [], n = sets.length, prev = lastSession(lifts(), it.ex, st.day.id, st.date);
  const nameOf = i => getPlan().exercises[i.ex].name, name = nameOf(it), rir = it.rir[n] ?? it.rir.at(-1);
  const load = i => {
    const own = liftOn(st.date, i.ex)?.sets ?? [], last = lastSession(lifts(), i.ex, st.day.id, st.date), go = prefill(last, own, i);
    return last || own.length ? `${num(go.w)} kg × ${go.r}` : `${i.lo} to ${i.hi} reps`;
  };
  const g = group(it.ex), mate = g.slice(g.indexOf(it) + 1).find(i => done(i.ex) === n && n < i.sets); // the other half of this round
  return {
    ex: it.ex, date: st.date,
    title: n ? `${name}, set ${n + 1} of ${it.sets}` : `Next: ${name}`,
    body: `${load(it)}, RIR ${rir}${n ? '' : `, set 1 of ${it.sets}`}.${mate ? ` Then straight to ${nameOf(mate)}, ${load(mate)}.` : prev ? ` Last time ${setsText(prev.sets)}` : ' First time.'}`,
  };
}

// The last planned set ends the workout: no more rest, back to Today.
function finish() {
  const { day, date } = st, { total } = dayProgress(date, day), min = workoutMinutes(date, day);
  closeSheet();
  scrollTo(0, 0);
  toast(`${day.name} done. ${total} sets${min ? ` in ${min} min` : ''}.`, { ms: 5000 });
}

export function openStation(ex) {
  st = { date: state.date, day: dayFor(state.date), ex, editing: null, more: false };
  aim();
  openSheet(view, { cls: 'station', onMount: mount, onClose: () => { st = null; keepAwake(false); } });
  keepAwake(true);
}
// Point the stack at the weight for the coming set.
function aim() {
  const prev = lastSession(lifts(), st.ex, st.day.id, st.date);
  Object.assign(st, prefill(prev, logged(), item()));
}

const grid = () => {
  const step = info().step || 2.5, top = Math.max(120, st.w + 40), list = new Set([st.w]);
  for (let w = 0; w <= top; w = round(w + step)) list.add(w);
  return [...list].sort((a, b) => a - b);
};

function view() {
  const it = item(), sets = logged(), n = st.editing ?? sets.length, complete = sets.length >= it.sets && st.editing == null && !st.more;
  const prev = lastSession(lifts(), st.ex, st.day.id, st.date), same = prev?.day === st.day.id ? prev : null;
  const up = !sets.length && readyToGoUp(same, it, info().step || 2.5);
  const past = historyOf(lifts(), st.ex, st.date).slice(0, 3), start = programStart(), next = nextItem();
  const g = group(), both = g.length > 1;
  const at = st.day.items.indexOf(it) + 1, rir = it.rir[n] ?? it.rir.at(-1);
  return html`<header class="st-head"><div class="st-nav"><button data-act="sheet-close">${icon('left')}${st.day.name}</button><span>${at} of ${st.day.items.length}</span></div>
      <h2>${info().name}</h2><p>${both ? `${it.sets} × ${it.lo}–${it.hi}. Do ${g.length === 2 ? 'both' : 'all'}, then rest ${num(g.at(-1).rest)} min` : `${it.sets} ${it.sets === 1 ? 'set' : 'sets'} of ${it.lo}–${it.hi}, rest ${num(it.rest)} min`}</p>
      ${both && html`<div class="pairs" role="group" aria-label="Superset">${g.map(i => html`<button data-act="next-ex" data-ex="${i.ex}" aria-pressed="${String(i === it)}"><b>${getPlan().exercises[i.ex].name}</b><small>${done(i.ex)} of ${i.sets}</small></button>`)}</div>`}${restBlock()}</header>
    <div class="st-body">
      <div class="stack" aria-hidden="true"><div class="rods"><i></i><i></i></div><div class="stack-scroll">${grid().map(w => html`<div class="plate" data-w="${w}"><span>${num(w)}</span></div>`)}</div><div class="pin"></div></div>
      <div class="st-side">
        <p class="setline">${st.editing != null ? html`<b>Fixing set ${n + 1}</b>` : complete ? html`<b>All ${sets.length} sets done</b>` : html`<b>Set ${n + 1}${n < it.sets && ` of ${it.sets}`}</b><span>RIR ${rir}, leave ${rir} ${rir === 1 ? 'rep' : 'reps'}</span>`}</p>
        <label class="bigw"><input id="st-w" inputmode="decimal" autocomplete="off" aria-label="Weight in kg" value="${num(st.w)}"><span>kg</span></label>
        <div class="reps"><button data-act="reps" data-d="-1" aria-label="One rep less">${icon('minus')}</button><output id="st-r" aria-label="Reps">${st.r}</output><button data-act="reps" data-d="1" aria-label="One rep more">${icon('plus')}</button><span>reps</span></div>
      </div></div>
    <div class="st-log">
      ${up && html`<button class="up" data-act="go-up" data-w="${up}">You hit ${it.hi} reps on every set last time. <b>Try ${num(up)} kg</b></button>`}
      <dl>${past.map(p => html`<div><dt>${weekTag(p.date, start)}</dt><dd>${setsText(p.sets)}</dd></div>`)}
      <div class="now"><dt>${weekTag(st.date, start)}</dt><dd>${sets.length ? sets.map((s, i) => html`<button data-act="edit-set" data-i="${i}" aria-label="Fix set ${i + 1}" aria-pressed="${String(st.editing === i)}">${num(s.w)}×${s.r}</button>`) : html`<span>Nothing logged yet</span>`}</dd></div></dl></div>
    <footer class="st-foot">${st.editing != null
      ? html`<button class="soft" data-act="del-set">Delete set</button><button class="go" data-act="log-set">Save&nbsp;<span id="st-go"></span></button>`
      : complete ? html`<button class="soft" data-act="more-set">Extra set</button>${next ? html`<button class="go" data-act="next-ex" data-ex="${next.ex}">Next: ${getPlan().exercises[next.ex].name}</button>` : html`<button class="go" data-act="finish">Done</button>`}`
      : html`<button class="go" data-act="log-set">Log&nbsp;<span id="st-go"></span></button>`}</footer>`;
}

function paint(root) {
  const input = root.querySelector('#st-w'), t = num(st.w), dot = t.includes('.');
  input.style.width = `calc(${t.length - dot}ch + ${dot ? '.32em' : '2px'})`;
  input.classList.toggle('long', t.length > 4);
  root.querySelector('#st-r').textContent = st.r;
  const go = root.querySelector('#st-go'); if (go) go.textContent = `${num(st.w)} × ${st.r}`;
}
function mount(root) {
  const box = root.querySelector('.stack-scroll'), plates = [...box.children], input = root.querySelector('#st-w');
  const ws = plates.map(p => +p.dataset.w);
  let at = -1;
  const mark = i => { if (i === at) return; at = i; plates.forEach((p, n) => { p.classList.toggle('on', n <= i); p.classList.toggle('sel', n === i); }); };
  // The rest timer coming and going changes the height. Only a slide may change the weight, never a resize.
  let height = 0;
  const seat = () => {
    height = box.clientHeight;
    box.style.setProperty('--pad', `${(height - ROW) / 2}px`);
    box.scrollTop = ws.indexOf(st.w) * ROW; mark(ws.indexOf(st.w));
  };
  tick(); seat(); paint(root);
  watcher?.disconnect();
  watcher = new ResizeObserver(() => { if (st && box.clientHeight !== height) seat(); });
  watcher.observe(box);
  box.addEventListener('scroll', () => {
    if (!st) return;
    if (box.clientHeight !== height) return seat();
    const i = Math.max(0, Math.min(ws.length - 1, Math.round(box.scrollTop / ROW)));
    if (i === at) return;
    mark(i); st.w = ws[i]; input.value = num(st.w); paint(root);
  }, { passive: true });
  box.addEventListener('click', e => { const p = e.target.closest('.plate'); if (p) box.scrollTo({ top: plates.indexOf(p) * ROW, behavior: 'smooth' }); });
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') input.blur();
    const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (d) { e.preventDefault(); box.scrollTop = Math.max(0, at + d) * ROW; }
  });
  input.addEventListener('change', () => {
    const v = parseNum(input.value);
    if (v == null || v > 600) { input.value = num(st.w); return toast('Enter a weight in kg, like 42.5.'); }
    st.w = round(v);
    input.value = num(st.w);
    if (ws.includes(st.w)) { seat(); paint(root); } else redrawSheet();
  });
}

actions.reps = el => { st.r = Math.max(0, Math.min(100, st.r + +el.dataset.d)); paint(document); };
actions['go-up'] = el => { st.w = +el.dataset.w; redrawSheet(); };
actions['log-set'] = () => {
  if (st.r < 1) return toast('Add at least 1 rep before logging the set.');
  const it = item(), sets = [...logged()], fixing = st.editing != null, { name } = info();
  if (fixing) sets[st.editing] = { ...sets[st.editing], w: st.w, r: st.r };
  else sets.push({ w: st.w, r: st.r, ...(live() && { t: Date.now() }) });
  saveLift({ date: st.date, day: st.day.id, ex: st.ex, name, sets });
  if (endedEarly(st.date)) setEnded(st.date, st.day, false);
  st.editing = null; st.more = false;
  const next = nextItem();
  if (!fixing) {
    // Halfway through a superset round there is no rest, the other exercise comes straight away.
    const straight = next && next !== it && group().includes(next) && done(next.ex) < sets.length;
    if (live()) {
      if (next && !straight) startRest(it.rest, next === it ? `then set ${sets.length + 1}` : `then ${getPlan().exercises[next.ex].name}`, brief(next));
      else stopRest();
    }
    navigator.vibrate?.(15);
  }
  if (sets.length < it.sets) aim();
  redrawSheet();
  if (!fixing) document.querySelector('.stack')?.classList.add('lift');
  // The last planned set ends the workout by itself. No delay, so a locked phone can't leave it half finished.
  if (!fixing && sets.length <= it.sets) {
    if (!next) return finish();
    if (next === it) return;
    // On to the next exercise by itself, with a way back to fix a set or add one.
    const g = group();
    back = st.ex; go(next.ex);
    const box = document.querySelector('.station'); box?.classList.add('arrive'); setTimeout(() => box?.classList.remove('arrive'), 600);
    if (!g.includes(next)) toast(g.length > 1 ? 'Superset done.' : `${name} done.`, { act: 'prev-ex', label: 'Go back', ms: 6000 });
  }
};
actions['edit-set'] = el => { const i = +el.dataset.i; if (st.editing === i) { st.editing = null; aim(); } else { st.editing = i; Object.assign(st, { w: logged()[i].w, r: logged()[i].r }); } redrawSheet(); };
actions['del-set'] = () => {
  const was = liftOn(st.date, st.ex), sets = was.sets.filter((_, i) => i !== st.editing);
  saveLift({ ...was, sets }); st.editing = null; aim(); redrawSheet();
  offerUndo('Set deleted.', () => { saveLift(was); if (st) { st.editing = null; aim(); redrawSheet(); } });
};
actions['more-set'] = () => { st.more = true; redrawSheet(); };
actions.finish = finish;
let back = null;
const go = ex => { st = { ...st, ex, editing: null, more: false }; aim(); redrawSheet(); };
actions['next-ex'] = el => go(el.dataset.ex);
actions['prev-ex'] = () => { if (st && back) go(back); };
export const stationOpenOn = ex => st?.ex === ex;
