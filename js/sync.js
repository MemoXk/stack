// Private sync with one Supabase table. Plain fetch, no library.
const PAGE = 500;
const OVERLAP_MS = 10_000;

export function createSync({ url, key, store, kv, fetch = globalThis.fetch.bind(globalThis), now = Date.now }) {
  const base = (url || '').replace(/\/+$/, '');
  const configured = !!(base && key);
  let session = null;
  try { session = JSON.parse(kv.getItem('session') || 'null'); } catch { /* start signed out */ }
  let state = configured ? (session ? 'idle' : 'signed-out') : 'off';
  let error = '', last = Number(kv.getItem('lastSync') || 0), running = null, again = false;
  const subs = new Set();
  const set = (s, e = '') => { state = s; error = e; subs.forEach(f => f()); };

  const saveSession = s => {
    session = s && { access: s.access_token, refresh: s.refresh_token, exp: now() + s.expires_in * 1000, uid: s.user.id, email: s.user.email };
    if (session) kv.setItem('session', JSON.stringify(session)); else kv.removeItem('session');
  };

  class AuthError extends Error {}
  async function auth(grant, body) {
    const res = await fetch(`${base}/auth/v1/token?grant_type=${grant}`, {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    const msg = data.msg || data.error_description || data.message || `Error ${res.status}`;
    throw res.status >= 400 && res.status < 500 && res.status !== 429 ? new AuthError(msg) : new Error(msg);
  }

  // A renewal token works once, so everything that needs a fresh login shares one request.
  let renewing = null;
  const renew = () => (renewing ??= auth('refresh_token', { refresh_token: session.refresh }).then(saveSession).finally(() => { renewing = null; }));

  async function api(path, opts = {}, retried = false) {
    if (session.exp - now() < 60_000) await renew();
    const res = await fetch(`${base}/rest/v1/${path}`, {
      ...opts, headers: { apikey: key, Authorization: `Bearer ${session.access}`, 'Content-Type': 'application/json', ...opts.headers },
    });
    if (res.status === 401 && !retried) { session.exp = 0; return api(path, opts, true); }
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.message || `Error ${res.status}`); }
    return res;
  }

  async function push() {
    const out = store.dirty();
    for (let i = 0; i < out.length; i += PAGE) {
      const part = out.slice(i, i + PAGE);
      await api('records?on_conflict=user_id,kind,id', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(part.map(r => ({ user_id: session.uid, kind: r.kind, id: r.id, data: r.data, deleted: r.deleted, updated_at: r.updated_at }))),
      });
      await store.markSent(part);
    }
  }

  async function pull() {
    const cursorKey = `cursor:${session.uid}`;
    const cursor = (await store.getMeta(cursorKey)) || '1970-01-01T00:00:00Z';
    let max = cursor;
    for (let offset = 0; ; offset += PAGE) {
      const res = await api(`records?select=kind,id,data,deleted,updated_at,synced_at&synced_at=gte.${encodeURIComponent(cursor)}&order=synced_at,kind,id&limit=${PAGE}&offset=${offset}`);
      const rows = await res.json();
      await store.merge(rows);
      for (const r of rows) if (Date.parse(r.synced_at) > Date.parse(max)) max = r.synced_at;
      if (rows.length < PAGE) break;
    }
    if (max !== cursor) await store.setMeta(cursorKey, new Date(Date.parse(max) - OVERLAP_MS).toISOString());
  }

  async function once() {
    set('syncing');
    try {
      await push();
      await pull();
      last = now(); kv.setItem('lastSync', String(last));
      set('idle');
    } catch (e) {
      if (e instanceof AuthError) { saveSession(null); set('signed-out', 'Your login expired. Sign in again to keep syncing. Nothing on this device was lost.'); }
      else if (e instanceof TypeError) set('offline');
      else set('error', e.message);
    }
  }

  function sync() {
    if (!configured || !session) return Promise.resolve();
    if (running) { again = true; return running; }
    const job = async () => { do { again = false; await once(); } while (again && state === 'idle'); };
    const locks = globalThis.navigator?.locks;
    running = (locks ? locks.request('gym-sync', () => {
      // Another tab may have renewed the login while this one waited.
      try { session = JSON.parse(kv.getItem('session') || 'null') ?? session; } catch { /* keep ours */ }
      return job();
    }) : job()).finally(() => { running = null; });
    return running;
  }

  return {
    get state() { return state; }, get error() { return error; }, get last() { return last; },
    get email() { return session?.email ?? ''; }, configured,
    subscribe: f => subs.add(f),
    async token(lasting = 60_000) { if (!session) return null; if (session.exp - now() < lasting) await renew(); return session?.access ?? null; },
    sync,
    async signIn(email, password) {
      try { saveSession(await auth('password', { email, password })); }
      catch (e) {
        set('signed-out', e instanceof TypeError ? "Can't reach the database. Check your connection and try again."
          : /invalid login/i.test(e.message) ? 'That email and password do not match.' : e.message);
        return false;
      }
      await store.markAllDirty(); // anything logged before signing in goes up too
      await sync();
      return true;
    },
    async signOut() {
      const s = session; saveSession(null); set('signed-out');
      if (s) await fetch(`${base}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${s.access}` } }).catch(() => {});
    },
  };
}
