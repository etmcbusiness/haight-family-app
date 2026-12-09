// IndexedDB: one object store per kind of record, all keyed by `id`.
import { PETERS_CAR } from './seed.js';
export const STORES = ['items', 'completions', 'plants', 'photos', 'cars', 'groceries', 'events', 'schedules', 'reminders', 'notes', 'kv'];
export const SCHEMA = 8;
// Data migrations by target schemaVersion, run on load and on backup import: { 2: data => { ... } }
const MIGRATIONS = {
  // 2: the garage's "resets every Monday" checklist becomes ordinary weekly tasks (due a week after last done)
  2: data => { for (const it of data.items || []) if (it.freq?.t === 'weeklist') it.freq = { t: 'every', n: 1, unit: 'week' }; },
  // 3: one time estimate per task ("15–30 min" becomes 15 min)
  3: data => { for (const it of data.items || []) if (it.mins?.length > 1) it.mins = [it.mins[0]]; },
  // 4: laundry baskets: loading 5 min, folding & putting away 10 min
  4: data => { for (const it of data.items || []) if (it.basket) { it.mins = [5]; it.foldMins = 10; } },
  // 5: short car names for the home screen, and a second car (Peter's, no services yet)
  5: data => {
    const cars = data.cars ||= [], items = data.items ||= [];
    for (const c of cars) c.nick ||= c.name;
    for (const it of items) if (it.carId && it.name === 'Registration renewal') it.dated = true;
    if (cars.length < 2) cars.push(PETERS_CAR());
  },
  // 6: the Prius gets its own drawing
  6: data => { for (const c of data.cars || []) if (/prius/i.test(c.name) && c.style === 'hatchback') c.style = 'prius'; },
  // 7: the Prius is Peter's placeholder car with no tasks; the Jeep is Kiyara's
  7: data => {
    const items = data.items ||= [];
    for (const c of data.cars || []) {
      if (c.style === 'prius' || /prius/i.test(c.name)) {
        c.name = c.nick = "Peter's Car";
        for (let i = items.length - 1; i >= 0; i--) if (items[i].carId === c.id) items.splice(i, 1); // in place: the app holds this array
      } else if (c.style === 'jeep') c.name = c.nick = "Kiyara's Jeep";
    }
  },
  // 8: kitchen dishes and counters are 5 minutes each
  8: data => { for (const it of data.items || []) if (['Clear the sink & load dishwasher', 'Wipe counters & stove'].includes(it.name)) it.mins = [5]; },
};

let db;
export const open = () => new Promise((res, rej) => {
  const r = indexedDB.open('haight-family', 2); // 2: adds the notes store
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
// Writes several stores in ONE transaction: all of it lands or none of it does (used after data migrations).
export const replace = stores => new Promise((res, rej) => {
  const names = Object.keys(stores), t = db.transaction(names, 'readwrite');
  for (const n of names) { const o = t.objectStore(n); o.clear(); for (const r of stores[n]) o.put(r); }
  t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error);
});
// Safety copies live in kv as 'safety-*' records: everything except photos (small enough to keep a few).
const isSafety = k => String(k.id).startsWith('safety');
export async function snapshot() {
  const out = { at: Date.now(), schemaVersion: SCHEMA };
  for (const s of STORES) if (s !== 'photos') out[s] = s === 'kv' ? (await all('kv')).filter(k => !isSafety(k)) : await all(s);
  return out;
}
export async function restoreSnapshot(snap) {
  const stores = Object.fromEntries(STORES.filter(s => s !== 'photos' && s !== 'kv').map(s => [s, snap[s] || []]));
  await replace(stores);
  for (const k of snap.kv || []) await put('kv', k); // settings + history; the safety copies themselves stay
}
export async function exportAll() {
  const out = { app: 'haight-family', exportedAt: new Date().toISOString(), schemaVersion: SCHEMA };
  for (const s of STORES) out[s] = s === 'kv' ? (await all('kv')).filter(k => !isSafety(k)) : await all(s);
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
