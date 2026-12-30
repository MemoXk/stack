import { html, icon, actions, changes, submits, toast, formData } from '../ui.js';
import * as store from '../store.js';
import { programStart, saveSetting } from '../model.js';
import { today, monday } from '../dates.js';
import { plainHeader } from './header.js';
import { sync } from '../sync-client.js';
import { alerts } from '../alerts.js';

export function settingsView() {
  return html`${plainHeader('Settings', 'Sync, weeks and backup')}<main class="duo even"><div class="col">${syncBlock()}${alertBlock()}
    <section class="block"><h2>Week 1</h2><label class="field"><span>Starts the week of</span><span class="box"><input type="date" data-change="start" value="${programStart()}" max="${today()}"></span></label></section></div><div class="col">
    <section class="block"><h2>Backup</h2><p class="sub">A copy of everything in one file. Restoring adds to what is here and keeps the newest version of each entry.</p>
      <div class="pair"><button class="soft" data-act="export">Save a backup</button><label class="soft filebtn">Restore a backup<input type="file" accept="application/json,.json" data-change="import"></label></div></section></div></main>`;
}

function alertBlock() {
  const s = alerts.state;
  return html`<section class="block"><h2>Rest alerts</h2><p class="sub">${{
    on: 'On. When your rest is over and the phone is locked, it shows your next set with weight, reps and last time.',
    off: 'Get told when your rest is over, even with the phone locked. The alert shows your next set with weight, reps and last time.',
    blocked: 'Notifications are blocked for Stack. Allow them in your phone settings, then come back here.',
    unsupported: 'Add Stack to your home screen and open it from there to turn this on.',
    'signed-out': 'Sign in first. The alert is sent from your own database.',
  }[s]}</p>${s === 'on' ? html`<div class="pair"><button class="soft" data-act="alerts-test">Send a test</button><button class="soft" data-act="alerts-off">Turn off</button></div>`
    : s === 'off' && html`<button class="go" data-act="alerts-on">Turn on rest alerts</button>`}</section>`;
}
const attempt = async (el, render, fn) => {
  el.disabled = true;
  try { await fn(); } catch (e) { toast(navigator.onLine ? `That didn't work: ${e.message}` : 'No connection. Try again in a moment.', { ms: 5000 }); }
  render();
};
actions['alerts-on'] = (el, render) => attempt(el, render, async () => { if (await alerts.turnOn()) { await alerts.test(); toast('Rest alerts are on. A test is on its way.', { ms: 5000 }); } });
actions['alerts-off'] = (el, render) => attempt(el, render, () => alerts.turnOff());
actions['alerts-test'] = (el, render) => attempt(el, render, async () => { await alerts.test(); toast('Test sent. Lock your phone to see it there.', { ms: 5000 }); });

// What you see before signing in, or in an account that has no plan yet.
export function welcomeView() {
  const empty = sync.state === 'idle';
  return html`${plainHeader('Stack', empty ? 'No plan in this account yet' : 'Your training, food and progress')}<main>${empty
    ? html`<section class="block"><p class="sub">Restore a backup file to add your plan and everything you logged.</p><label class="soft filebtn">Restore a backup<input type="file" accept="application/json,.json" data-change="import"></label></section>` : ''}
    ${syncBlock('This loads your plan and everything you logged.', 'Sign in')}</main>`;
}

export function syncBlock(why = 'Sign in to keep your phone and laptop the same.', title = 'Sync') {
  const s = sync.state, ago = Math.round((Date.now() - sync.last) / 60000);
  return html`<section class="block" id="sync"><h2>${title}</h2>${s === 'off'
    ? html`<p class="sub">Off. Everything is saved on this device only. SETUP.md in your project folder shows how to turn sync on.</p>`
    : s === 'signed-out' ? html`<p class="sub">${why}</p>${sync.error && html`<p class="err" role="alert">${icon('alert')}${sync.error}</p>`}
      <form data-submit="signin"><label class="field"><span>Email</span><span class="box"><input id="si-email" type="email" name="email" autocomplete="username" autocapitalize="none" spellcheck="false" value="${triedEmail}" required></span></label>
      <label class="field"><span>Password</span><span class="box"><input id="si-pass" type="password" name="password" autocomplete="current-password" required></span></label><button class="go">Sign in</button></form>`
    : html`<p class="sub">${s === 'syncing' ? 'Syncing now.' : s === 'offline' ? 'No connection. Your entries are saved here and will sync later.' : s === 'error' ? '' : `Synced ${ago < 1 ? 'just now' : ago < 60 ? `${ago} min ago` : 'earlier'} as ${sync.email}.`}</p>
      ${s === 'error' && html`<p class="err" role="alert">${icon('alert')}Sync failed: ${sync.error}. Your entries are safe on this device.</p>`}
      <div class="pair"><button class="soft" data-act="sync-now">Sync now</button><button class="soft" data-act="sign-out">Sign out</button></div>`}</section>`;
}
let triedEmail = ''; // kept after a failed try, so only the password needs typing again
submits.signin = async f => { const d = formData(f); document.activeElement?.blur(); triedEmail = d.email.trim(); if (await sync.signIn(triedEmail, d.password)) { triedEmail = ''; toast('Signed in. Sync is on.'); } };
actions['sync-now'] = () => sync.sync();
actions['sign-out'] = () => sync.signOut();

changes.start = el => el.value && saveSetting({ start: monday(el.value) });

actions.export = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'gym', version: 1, records: store.exportAll() })], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `gym-backup-${today()}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
changes.import = async el => {
  try {
    const d = JSON.parse(await el.files[0].text());
    const ok = r => r && typeof r.kind === 'string' && typeof r.id === 'string' && Number.isFinite(r.updated_at) && (r.deleted || (r.data && typeof r.data === 'object'));
    if (d.app !== 'gym' || !Array.isArray(d.records) || !d.records.every(ok)) throw 0;
    const n = await store.merge(d.records, { dirty: true });
    toast(n ? `Restored ${n} ${n === 1 ? 'entry' : 'entries'}.` : 'Nothing new in that backup.');
  } catch { toast("That file isn't a backup from this app."); }
  el.value = '';
};
