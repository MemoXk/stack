// Everything is a small record {kind, id, data}. Reads come from memory, writes go to
// IndexedDB straight away, and `dirty` marks what the sync still has to send.
const records = new Map();
const listeners = new Set();
const keyOf = (kind, id) => `${kind}/${id}`;
let db = null;
let channel = null;
export let durable = false;

const wrap = req => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
const table = (name, mode) => db.transaction(name, mode).objectStore(name);

export async function open() {
  try {
    const req = indexedDB.open('gym', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('records', { keyPath: 'key' });
      req.result.createObjectStore('meta');
    };
    db = await wrap(req);
    for (const r of await wrap(table('records').getAll())) records.set(r.key, r);
    durable = true;
    navigator.storage?.persist?.().catch(() => {});
    if ('BroadcastChannel' in globalThis) {
      channel = new BroadcastChannel('gym');
      channel.onmessage = e => { records.set(e.data.key, e.data); emit(false); };
    }
  } catch { db = null; durable = false; }
}

const emit = local => listeners.forEach(fn => fn(local));
export const subscribe = fn => { listeners.add(fn); return () => listeners.delete(fn); };

async function write(rec) {
  records.set(rec.key, rec);
  if (!db) return;
  try {
    await wrap(table('records', 'readwrite').put(rec));
    channel?.postMessage(rec);
  } catch { durable = false; emit(false); }
}

export const get = (kind, id) => { const r = records.get(keyOf(kind, id)); return r && !r.deleted ? r.data : undefined; };
export const all = kind => [...records.values()].filter(r => r.kind === kind && !r.deleted).map(r => r.data);

function change(kind, id, data, deleted) {
  const key = keyOf(kind, id);
  const updated_at = Math.max(Date.now(), (records.get(key)?.updated_at ?? 0) + 1);
  const saved = write({ key, kind, id, data, deleted, updated_at, dirty: true });
  emit(true);
  return saved;
}
export const put = (kind, id, data) => change(kind, id, data, false);
export const remove = (kind, id) => change(kind, id, null, true);

// ---- used by sync and backup ----
export const dirty = () => [...records.values()].filter(r => r.dirty);
export async function markAllDirty() { for (const r of [...records.values()]) await write({ ...r, dirty: true }); }
export async function markSent(sent) {
  for (const s of sent) {
    const now = records.get(s.key);
    if (now && now.updated_at === s.updated_at) await write({ ...now, dirty: false });
  }
}
// The newest edit of a record wins.
export async function merge(rows, { dirty: d = false } = {}) {
  let n = 0;
  for (const r of rows) {
    const key = keyOf(r.kind, r.id), mine = records.get(key);
    if (mine && mine.updated_at >= r.updated_at) continue;
    await write({ key, kind: r.kind, id: r.id, data: r.data, deleted: !!r.deleted, updated_at: r.updated_at, dirty: d });
    n++;
  }
  if (n) emit(d);
  return n;
}
export const exportAll = () => [...records.values()].map(({ kind, id, data, deleted, updated_at }) => ({ kind, id, data, deleted, updated_at }));

// The sync position lives beside the records, so both are lost or kept together.
const memMeta = new Map();
export const getMeta = async k => (db ? wrap(table('meta').get(k)) : memMeta.get(k));
export const setMeta = async (k, v) => { if (db) await wrap(table('meta', 'readwrite').put(v, k)); else memMeta.set(k, v); };
