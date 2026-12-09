// IndexedDB: one object store per kind of record, all keyed by `id`.
export const STORES = ['items', 'completions', 'plants', 'photos', 'cars', 'groceries', 'events', 'schedules', 'reminders', 'kv'];
export const SCHEMA = 4;
// Data migrations by target schemaVersion, run on load and on backup import: { 2: data => { ... } }
const MIGRATIONS = {
  // 2: the garage's "resets every Monday" checklist becomes ordinary weekly tasks (due a week after last done)
  2: data => { for (const it of data.items || []) if (it.freq?.t === 'weeklist') it.freq = { t: 'every', n: 1, unit: 'week' }; },
  // 3: one time estimate per task ("15–30 min" becomes 15 min)
  3: data => { for (const it of data.items || []) if (it.mins?.length > 1) it.mins = [it.mins[0]]; },
  // 4: laundry baskets: loading 5 min, folding & putting away 10 min
  4: data => { for (const it of data.items || []) if (it.basket) { it.mins = [5]; it.foldMins = 10; } },
};

let db;
export const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('haight-family', 1);
  r.onupgradeneeded = () => STORES.forEach(s => r.result.objectStoreNames.contains(s) || r.result.createObjectStore(s, { keyPath: 'id' }));
  r.onsuccess = () => res(db = r.result);
  r.onerror = () => rej(r.error);
});
const tx = (s, mode, fn) => new Promise((res, rej) => {
  const t = db.transaction(s, mode), req = fn(t.objectStore(s));
  t.oncomplete = () => res(req?.result);
  t.onerror = t.onabort = () => rej(t.error);
});
export const all = s => tx(s, 'readonly', o => o.getAll());
export const get = (s, id) => tx(s, 'readonly', o => o.get(id));
export const put = (s, v) => tx(s, 'readwrite', o => o.put(v));
export const del = (s, id) => tx(s, 'readwrite', o => o.delete(id));
export const clear = s => tx(s, 'readwrite', o => o.clear());

export function migrate(data) { // data: { settings, ...stores }
  for (let v = (data.settings.schemaVersion || 1) + 1; v <= SCHEMA; v++) MIGRATIONS[v]?.(data);
  data.settings.schemaVersion = SCHEMA;
  return data;
}

// Backup: every store in one JSON file, photo blobs as base64 data URLs.
const toDataURL = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
export async function exportAll() {
  const out = { app: 'haight-family', exportedAt: new Date().toISOString(), schemaVersion: SCHEMA };
  for (const s of STORES) out[s] = await all(s);
  for (const p of out.photos) p.blob = await toDataURL(p.blob);
  return out;
}
export async function importAll(data) {
  if (data?.app !== 'haight-family' || !Array.isArray(data.items)) throw new Error('This file is not a Haight Family backup.');
  const settings = data.kv.find(k => k.id === 'settings');
  if (settings) migrate({ ...data, settings });
  for (const p of data.photos || []) p.blob = await (await fetch(p.blob)).blob();
  await new Promise((res, rej) => { // one transaction: all or nothing
    const t = db.transaction(STORES, 'readwrite');
    for (const s of STORES) { const o = t.objectStore(s); o.clear(); for (const r of data[s] || []) o.put(r); }
    t.oncomplete = res;
    t.onerror = t.onabort = () => rej(t.error);
  });
}
