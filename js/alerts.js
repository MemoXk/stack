// Rest alerts that reach a locked phone. The timer runs in a small function next to the database,
// because phones stop web apps in the background.
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';
import { sync } from './sync-client.js';

const FLAG = 'stack.alerts';
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isOn = () => localStorage.getItem(FLAG) === 'on' && supported() && Notification.permission === 'granted';

async function call(action, data = {}) {
  const token = await sync.token(10 * 60_000); // the alert may be minutes away, so the login must last
  if (!token) throw new Error('Sign in first.');
  const res = await fetch(`${SUPABASE_URL}/functions/v1/rest-alert`, {
    method: 'POST', keepalive: true, body: JSON.stringify({ action, ...data }),
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Error ${res.status}`);
  return res.json();
}
// One at a time and in order, so a late "start" can't overtake a "cancel".
let queue = Promise.resolve();
const send = (action, data) => (queue = queue.then(() => call(action, data)).catch(() => {}));

async function subscribe() {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await call('key');
    const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  }
  await call('subscribe', { sub: sub.toJSON() });
}

export const alerts = {
  get state() {
    if (sync.state === 'off' || sync.state === 'signed-out') return 'signed-out';
    if (!supported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    return isOn() ? 'on' : 'off';
  },
  async turnOn() {
    if (await Notification.requestPermission() !== 'granted') return false;
    await subscribe(); localStorage.setItem(FLAG, 'on'); return true;
  },
  async turnOff() {
    localStorage.removeItem(FLAG);
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await call('unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
  },
  test: () => call('test', { title: 'Rest alerts are on', body: 'This is how your phone tells you the next set, with weight and reps.' }),
  schedule(ms, title, body) { if (isOn()) send('schedule', { in: Math.round(ms), title, body }); },
  cancel() { if (isOn()) send('cancel'); },
  // Phones replace the address now and then, so check in once a day.
  refresh() {
    if (!isOn() || Date.now() - Number(localStorage.getItem('stack.alertsSeen') || 0) < 864e5) return;
    subscribe().then(() => localStorage.setItem('stack.alertsSeen', String(Date.now())), () => {});
  },
};
export async function clearNotifications() {
  try { for (const n of await (await navigator.serviceWorker?.getRegistration())?.getNotifications() ?? []) n.close(); } catch { /* not supported */ }
}
