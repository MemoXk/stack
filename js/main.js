import * as store from './store.js';
import { state, hasPlan } from './model.js';
import { actions, changes, submits, html, icon, toast, clearFail } from './ui.js';
import { today } from './dates.js';
import { restBlock, tick, restInfo } from './rest.js';
import { alerts, clearNotifications } from './alerts.js';
import { openStation, stationOpenOn } from './views/station.js';
import { mountCharts } from './charts.js';
import { sync } from './sync-client.js';
import { todayView } from './views/today.js';
import { foodView } from './views/food.js';
import { progressView } from './views/progress.js';
import { planView } from './views/plan.js';
import { settingsView, welcomeView } from './views/settings.js';

const VIEWS = { today: todayView, food: foodView, progress: progressView, plan: planView, settings: settingsView };
const TABS = [['today', 'Today'], ['food', 'Food'], ['progress', 'Progress'], ['plan', 'Plan'], ['settings', 'Settings']];
const app = document.getElementById('app'), bar = document.getElementById('bar');
document.getElementById('restbar').innerHTML = restBlock();

function render() {
  app.removeAttribute('aria-busy');
  const ready = hasPlan();
  app.innerHTML = ready ? VIEWS[state.tab]() : welcomeView();
  bar.hidden = !ready;
  bar.innerHTML = html`${TABS.map(([id, name]) => html`<button data-act="tab" data-tab="${id}" ${id === state.tab && html`aria-current="page"`}>${icon(id)}<span>${name}</span></button>`)}`;
  mountCharts(app); tick();
}

// Redrawing in the middle of a tap or while typing would lose the tap or the keyboard, so wait.
let pending = false, pressing = false;
const typing = () => app.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
const flush = () => { if (pending && !pressing && !typing()) { pending = false; render(); } };
const schedule = () => { pending = true; setTimeout(flush); };
addEventListener('pointerdown', () => { pressing = true; }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => { pressing = false; flush(); }, 60), true);
app.addEventListener('focusout', () => setTimeout(flush, 80));

document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el && !el.disabled) actions[el.dataset.act]?.(el, render); });
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el) changes[el.dataset.change]?.(el, render); });
document.addEventListener('submit', e => { const f = e.target.closest('[data-submit]'); if (f) { e.preventDefault(); clearFail(f); submits[f.dataset.submit]?.(f, render); } });

const swap = fn => (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(fn) : fn());
actions.tab = el => { if (el.dataset.tab === 'today' && state.tab === 'today') state.date = today(); swap(() => { state.tab = el.dataset.tab; render(); scrollTo(0, 0); }); };
actions['go-date'] = el => { state.date = el.dataset.date; render(); };

let warned = false, syncTimer, openedOn = today();
store.subscribe(local => {
  schedule();
  if (local) { clearTimeout(syncTimer); syncTimer = setTimeout(() => sync.sync(), 1500); }
  if (!store.durable && !warned) { warned = true; toast("This browser isn't saving. Turn off private browsing, or free up space."); }
});
sync.subscribe(() => { if (state.tab === 'settings' || !hasPlan()) schedule(); });

// The day changes at midnight, also while the app is open. An open exercise or form is left alone until you close it.
const checkDay = () => {
  const now = today();
  if (now === openedOn || document.getElementById('sheet').open) return;
  if (state.date === openedOn) state.date = now;
  openedOn = now; schedule();
};
setInterval(checkDay, 5000);

const wake = () => {
  if (document.visibilityState !== 'visible') return;
  checkDay();
  sync.sync();
  clearNotifications(); alerts.refresh();
  navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {}); // look for a new version
};
document.addEventListener('visibilitychange', wake);
addEventListener('pageshow', checkDay);
addEventListener('online', wake);
setInterval(wake, 5 * 60_000);
let lastW = innerWidth;
addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; schedule(); } });

// Tapping the alert opens the set it was about.
function openNext() {
  const info = restInfo(); if (!info || !hasPlan()) return;
  if (stationOpenOn(info.ex)) return;
  state.tab = 'today'; state.date = info.date; render(); openStation(info.ex);
}
navigator.serviceWorker?.addEventListener('message', e => { if (e.data === 'next') openNext(); });

await store.open();
render();
if (location.search.includes('next')) { history.replaceState(null, '', './'); openNext(); }
alerts.refresh();
if (!store.durable) { warned = true; toast("This browser isn't saving. Turn off private browsing, or free up space."); }
sync.sync();

// Offline support. On localhost add ?sw to the address, so it doesn't get in the way of editing.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
if ('serviceWorker' in navigator && (!local || location.search.includes('sw'))) {
  const hadOne = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOne) toast('A new version is ready.', { act: 'reload', label: 'Reload' }); });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
actions.reload = () => location.reload();
