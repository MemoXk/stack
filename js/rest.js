// Rest timer. Runs on the clock, so it stays right if the phone sleeps or the app reloads.
import { html, actions } from './ui.js';
import { alerts } from './alerts.js';

let rest = null, audio = null, lock = null, wantLock = false;
try { rest = JSON.parse(localStorage.getItem('stack.rest') || 'null'); } catch { /* no timer */ }
const save = () => (rest ? localStorage.setItem('stack.rest', JSON.stringify(rest)) : localStorage.removeItem('stack.rest'));

// info: { ex, date, title, body } describes the coming set, for the alert and for tapping it.
export function startRest(minutes, next, info) {
  rest = { end: Date.now() + minutes * 60_000, total: minutes * 60_000, next, info, rang: false };
  save(); tick(); schedule();
  // Browsers only allow sound that was set up by a tap, and logging a set is one.
  try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* silent */ }
}
const schedule = () => { if (rest?.info) alerts.schedule(rest.end - Date.now(), rest.info.title, rest.info.body); };
export const restInfo = () => rest?.info ?? null;
actions['rest-add'] = () => { if (!rest) return; rest.end = Math.max(rest.end, Date.now()) + 30_000; rest.total = Math.max(rest.total, rest.end - Date.now()); rest.rang = false; rest.here = false; save(); tick(); schedule(); };
export function stopRest() { if (rest) alerts.cancel(); rest = null; save(); tick(); }
actions['rest-skip'] = stopRest;

function ring() {
  navigator.vibrate?.([120, 80, 120]);
  if (!audio) return;
  [0, 0.22].forEach(at => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = 880; g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2);
  });
}
export const restBlock = () => html`<div class="rest" data-rest hidden>
  <span class="rest-label">Rest</span><b class="rest-time" role="timer"></b><span class="rest-next"></span>
  <button data-act="rest-add">+30 s</button><button data-act="rest-skip">Skip</button><i class="rest-line"></i></div>`;

export function tick() {
  if (rest && Date.now() - rest.end > 5 * 60_000) { rest = null; save(); }
  const left = rest ? rest.end - Date.now() : 0;
  // The app is open in front of you, so the phone doesn't need to say it too.
  if (rest && left > 0 && left < 2500 && !rest.here && document.visibilityState === 'visible') { rest.here = true; alerts.cancel(); }
  if (rest && left <= 0 && !rest.rang) { rest.rang = true; save(); if (left > -3000) ring(); }
  for (const el of document.querySelectorAll('[data-rest]')) {
    el.hidden = !rest;
    if (!rest) continue;
    const s = Math.max(0, Math.ceil(left / 1000));
    el.classList.toggle('over', s === 0);
    el.querySelector('.rest-label').textContent = s ? 'Rest' : 'Rest over';
    el.querySelector('.rest-time').textContent = s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Go';
    el.querySelector('.rest-next').textContent = rest.next ?? '';
    el.style.setProperty('--left', rest.total ? Math.max(0, left / rest.total) : 0);
  }
}
setInterval(tick, 250);

// Keep the screen on while an exercise is open.
export async function keepAwake(on) {
  wantLock = on;
  try {
    if (on && !lock && document.visibilityState === 'visible') { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
    else if (!on) { await lock?.release(); lock = null; }
  } catch { /* not supported, or battery saver */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { tick(); if (wantLock) keepAwake(true); } });
