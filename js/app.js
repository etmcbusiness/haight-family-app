import * as L from './logic.js';
import * as DB from './db.js';
import * as Art from './art.js';
import { SECTIONS, SECTION_NAME, DEFAULT_SETTINGS, seedData, carServices } from './seed.js';

// ---------- state ----------
const STORES = ['items', 'completions', 'plants', 'cars', 'groceries', 'events', 'schedules', 'reminders', 'notes'];
const S = {
  items: [], completions: [], plants: [], cars: [], groceries: [], events: [], schedules: [], reminders: [],
  settings: null, history: { id: 'history', days: {} },
  view: { name: 'home' }, edit: false, tab: 'groceries', dimmed: false, toast: null,
  shown: {}, justDone: null, updateReady: false, version: null, photoURLs: [],
};
let C; // derived for this render: { today, ctx, st, bar }

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const uid = () => crypto.randomUUID();
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const P = () => S.settings.people;
const name = p => P()[p]?.name || 'Both';
const color = p => p === 'both' ? `linear-gradient(135deg, ${P().peter.color} 50%, ${P().kiara.color} 50%)` : P()[p]?.color || 'var(--p1)'; // 'both': half and half
const money = n => '$' + (+n || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const QUAD = { 1: 'Urgent + Important', 2: 'Urgent', 3: 'Important', 4: 'Neither' };
const SECTION_OWNER = { kitchen: 'peter', laundry: 'kiara', living: 'kiara', bedroom: 'kiara', bathroom: 'peter', trash: 'kiara', gym: 'peter', garage: 'peter', car: 'peter', plants: 'kiara', groceries: 'kiara', budget: 'peter' };
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const fmtClock = new Intl.DateTimeFormat('en-US', { timeZone: L.TZ, hour: 'numeric', minute: '2-digit' });
const fmtLong = new Intl.DateTimeFormat('en-US', { timeZone: L.TZ, weekday: 'long', month: 'long', day: 'numeric' });
const fmtHour = new Intl.DateTimeFormat('en-US', { timeZone: L.TZ, hour: 'numeric', hourCycle: 'h23' });
const dayDate = k => new Date(k + 'T12:00:00Z');
const fmtDay = (k, o = { weekday: 'short', month: 'short', day: 'numeric' }) => dayDate(k).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
const relDay = k => {
  const n = L.diffDays(C.today, k);
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n === -1 ? 'yesterday' : n < 0 ? `${-n} days ago` : n < 7 ? fmtDay(k, { weekday: 'long' }) : fmtDay(k, n > 300 ? { month: 'short', day: 'numeric', year: 'numeric' } : undefined);
};
const minsText = m => (m[0] >= 60 && m[0] % 60 === 0 ? `${m[0] / 60} hr` : `${m[0]} min`); // one estimate per task;   keeps "15 min" on one line

// ---------- storage ----------
async function load() {
  const kv = await DB.all('kv');
  let settings = kv.find(k => k.id === 'settings');
  if (!settings) { // only a truly empty iPad gets the starter chores; existing data is never wiped
    if (!(await DB.all('items')).length && !(await DB.all('completions')).length) { await resetData(); return load(); }
    settings = { ...DEFAULT_SETTINGS };
  }
  for (const s of STORES) S[s] = await DB.all(s);
  const was = settings.schemaVersion || 1;
  S.settings = DB.migrate({ ...S, settings: { ...DEFAULT_SETTINGS, ...settings } }).settings; // migrations change S.items in place
  if (was < DB.SCHEMA) { // an update changed saved data: keep a copy first, then write the change all at once
    await DB.put('kv', { ...(await DB.snapshot()), schemaVersion: was, id: 'safety-before-update' });
    await DB.replace({ items: S.items, cars: S.cars }); await DB.put('kv', S.settings);
  }
  if (S.settings.people.kiara.name === 'Kiara') { S.settings.people.kiara.name = 'Kiyara'; await DB.put('kv', S.settings); } // old misspelling
  S.history = kv.find(k => k.id === 'history') || { id: 'history', days: {} };
  S.completions.sort((a, b) => a.ts - b.ts);
  S.items.sort((a, b) => a.order - b.order);
  S.cars.sort((a, b) => (a.added || 0) - (b.added || 0)); // cars in the order they were added (Jeep first)
}
async function resetData() {
  const { items, cars } = seedData(L.dayKey());
  await DB.importAll({ app: 'haight-family', items, cars, kv: [{ ...DEFAULT_SETTINGS, lastBackup: S.settings?.lastBackup ?? null }] });
}
async function upsert(store, rec) {
  const a = S[store], i = a.findIndex(x => x.id === rec.id);
  if (i >= 0) a[i] = rec; else a.push(rec);
  await DB.put(store, rec);
}
async function remove(store, id) { S[store] = S[store].filter(x => x.id !== id); await DB.del(store, id); }
const saveSettings = () => DB.put('kv', S.settings);

// ---------- derive ----------
function derive() {
  const today = L.dayKey(), byItem = {};
  for (const c of S.completions) (byItem[c.itemId] ||= []).push(c);
  const ctx = {
    today, byItem, items: Object.fromEntries(S.items.map(i => [i.id, i])), cars: Object.fromEntries(S.cars.map(c => [c.id, c])),
    tripNeeded: L.tripNeeded(S.groceries, today),
  };
  const st = {};
  for (const it of S.items) st[it.id] = L.status(it, ctx);
  C = { today, ctx, st, bar: L.bar(S.items, st, S.settings.weights), cbar: L.cadenceBar(S.items, st, S.settings.weights, today) };
  const h = S.history.days, v = { home: C.bar.home, peter: C.bar.peter.pct, kiara: C.bar.kiara.pct };
  if (JSON.stringify(h[today]) !== JSON.stringify(v)) { h[today] = v; DB.put('kv', S.history); }
}
const sec = id => S.items.filter(i => i.section === id);
const open = it => { const s = C.st[it.id]; return s.due && !s.complete && !it.autopay; };
const maxPulse = list => list.reduce((m, it) => { const p = C.st[it.id].pulse; return p && (!m || p < m) ? p : m; }, 0);

// ---------- render ----------
function render() {
  derive();
  for (const p of ['peter', 'kiara']) document.documentElement.style.setProperty('--' + p, color(p));
  const y = scrollY;
  $('#view').innerHTML = (VIEWS[S.view.name] || VIEWS.home)();
  $('#dock').innerHTML = dockHTML();
  scrollTo(0, y);
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('[data-w]').forEach(el => { el.style.width = el.dataset.w; })));
  S.shown = { peter: C.bar.peter.pct, kiara: C.bar.kiara.pct };
  S.shownC = Object.fromEntries(L.CADENCES.map(([k]) => [k, C.cbar[k].pct]));
  S.justDone = null;
  if (S.view.name === 'plant') loadPhotos();
  if (S.view.name === 'settings') listSafety();
  markScrollable();
  if (S.dimmed) renderDim();
}
// A column fades at the bottom only while more tasks are hidden below (so nothing is ever covered at the end).
function markScrollable() { document.querySelectorAll('.cadence .col-list').forEach(l => l.classList.toggle('more', l.scrollTop + l.clientHeight < l.scrollHeight - 4)); }
document.addEventListener('scroll', e => e.target.classList?.contains('col-list') && markScrollable(), true);
const busy = () => !$('#sheet').hidden || !$('#modal').hidden || document.activeElement?.matches('input,textarea,select');

const pct = x => Math.round(x * 100) + '%';
// The progress bar: one bar in Daily / Weekly / Monthly (and Beyond when due) sections, each its own colour.
// The faded part of a section is what still needs doing; the solid part is done. Width = how much work it holds today.
function barHTML(compact) {
  const cb = C.cbar, streak = L.streak(S.history.days, 'home', C.today);
  const segs = L.CADENCES.filter(([k]) => cb[k].tot > 0), total = segs.reduce((a, [k]) => a + cb[k].tot, 0) || 1;
  const seg = ([k]) => `<span class="bseg seg-${k}" style="flex:${Math.max(cb[k].tot / total, 0.12).toFixed(3)}"><i class="bfill" style="width:${pct(S.shownC?.[k] ?? cb[k].pct)}" data-w="${pct(cb[k].pct)}"></i></span>`;
  const label = ([k, l]) => `<span class="blab seg-${k}"><span class="blab-name"><i></i><b>${l.replace(' +', '')}</b></span><small>${cb[k].pct >= 1 ? '✓ all done' : `${cb[k].doneN} of ${cb[k].n} done · <b>${hm(cb[k].mins)}</b> left`}</small></span>`;
  // each person's time left today (a task for both counts for each); tap a name for that person's list
  const who = `<span class="hero-who">${['peter', 'kiara'].map(p => `<button class="who-time" data-act="person" data-p="${p}"><span class="who-dot" style="--pc:${color(p)}">${esc(name(p)[0])}</span>${esc(name(p))} <em>${C.bar[p].mins ? `${hm(C.bar[p].mins)} left` : '✓ done'}</em></button>`).join('')}</span>`;
  return `<div class="hero glass ${compact ? 'compact' : ''}">
    <div class="hero-labels"><b>Overall Home Organization</b>${who}<span class="hero-pct">${pct(cb.all)}</span>${streak ? `<span class="streak">🔥 ${streak}-day streak</span>` : ''}</div>
    <div class="track ctrack">${segs.map(seg).join('') || '<span class="bseg seg-daily" style="flex:1"><i class="bfill" style="width:100%"></i></span>'}</div>
    ${compact ? '' : `<div class="hero-blabels" style="grid-template-columns:repeat(${segs.length || 1}, minmax(0, 1fr))">${segs.map(label).join('')}</div>`}</div>`;
}

// The next things on the calendar (events and dated reminders, next 2 weeks), shown under the clock.
const fmt12 = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
function upcoming(n = 2) {
  const end = L.addDays(C.today, 14), out = [];
  for (let k = C.today; k <= end; k = L.addDays(k, 1)) for (const e of S.events) if (eventOn(e, k)) out.push({ day: k, time: e.time || '', text: (e.yearly ? '🎂 ' : '') + e.title, person: e.person, act: 'go', v: 'calendar' });
  for (const r of S.reminders) if (!r.done && r.date && r.date >= C.today && r.date <= end) out.push({ day: r.date, time: r.time || '', text: r.text, person: r.person, act: 'go', v: 'reminders' });
  return out.sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time)).slice(0, n);
}
const dayWord = k => { const d = L.diffDays(C.today, k); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : shortDay(k); };
function comingUp() {
  const list = upcoming();
  if (!list.length) return '<button class="soon-line empty" data-act="go" data-v="section" data-s="calendar">＋ Add something to the calendar</button>';
  return list.map(x => `<button class="soon-line" data-act="go" data-v="section" data-s="${x.v}"><i style="background:${x.person === 'peter' || x.person === 'kiara' ? color(x.person) : 'var(--p1)'}"></i><span class="soon-day">${dayWord(x.day)}${x.time ? ' · ' + fmt12(x.time) : ''}</span><span class="soon-text">${esc(x.text)}</span></button>`).join('');
}
const greeting = () => { const h = +fmtHour.format(L.now()); return h < 5 ? 'Good night 🌙' : h < 12 ? 'Good morning ☀️' : h < 17 ? 'Good afternoon 🌤️' : h < 21 ? 'Good evening ✨' : 'Good night 🌙'; };
// How many To do tasks a home column has (used to celebrate when one is emptied)
const colReady = (key, room) => S.items.filter(i => !i.autopay && L.cadence(i, C.st[i.id]) === key && (!room || i.section === room) && L.homeState(i, C.st[i.id]) === 'ready').length;
// ---------- weather for ZIP 78748 (south Austin), from Open-Meteo: free, no account; only these fixed coordinates are sent ----------
const WX_URL = 'https://api.open-meteo.com/v1/forecast?latitude=30.16&longitude=-97.82&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=America%2FChicago&forecast_days=1';
const WX_ICON = c => c === 0 ? '☀️' : c <= 2 ? '🌤️' : c === 3 ? '☁️' : c <= 48 ? '🌫️' : c <= 57 ? '🌦️' : c <= 67 ? '🌧️' : c <= 77 ? '🌨️' : c <= 82 ? '🌧️' : c <= 86 ? '🌨️' : '⛈️';
const WX_WORD = c => c === 0 ? 'Clear' : c <= 2 ? 'Partly cloudy' : c === 3 ? 'Cloudy' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : c <= 86 ? 'Snow showers' : 'Storms';
async function loadWeather() {
  try {
    const j = await (await fetch(WX_URL, { cache: 'no-store' })).json();
    S.wx = { t: Math.round(j.current.temperature_2m), code: j.current.weather_code, hi: Math.round(j.daily.temperature_2m_max[0]), lo: Math.round(j.daily.temperature_2m_min[0]), rain: j.daily.precipitation_probability_max[0], at: L.now() };
    try { localStorage.setItem('hf-wx', JSON.stringify(S.wx)); } catch { /* private mode */ }
    if (S.view.name === 'home' && !busy()) render(); else if (S.dimmed) renderDim();
  } catch { /* offline: keep the last reading */ }
}
function weatherLine(cls = 'wx-line') {
  const w = S.wx;
  if (!w) return '';
  return `<span class="${cls}"><b>${WX_ICON(w.code)} ${w.t}°</b> ${WX_WORD(w.code)} · H ${w.hi}° L ${w.lo}°${w.rain ? ` · 💧 ${w.rain}%` : ''}</span>`;
}
// The newest note, front and centre in the header; tap to open the board.
function notePill() {
  const n = openNotes()[0];
  return n ? `<button class="note-pill" data-act="go" data-v="section" data-s="notes" style="--pc:${color(n.from)}"><span class="who-dot" style="--pc:${color(n.from)}">${esc(name(n.from)[0])}</span><span class="note-pill-text">${esc(n.text)}</span>${openNotes().length > 1 ? `<i>+${openNotes().length - 1}</i>` : ''}</button>`
    : '<button class="note-pill empty" data-act="go" data-v="section" data-s="notes">💬 Leave a note for each other</button>';
}
const VIEWS = {};
VIEWS.home = () => {
  const backupDays = S.settings.lastBackup ? Math.floor((L.now() - S.settings.lastBackup) / 864e5) : null;
  const nudge = backupDays == null || backupDays > 7 ? `<button class="nudge" data-act="go" data-v="settings"><i></i>Backup due</button>` : '';
  return `<div class="home ${S.filter ? 'filtered' : ''}">
    <header class="top">
      <div class="brand">${Art.mark()}<h1>The Haight Family</h1></div>
      ${notePill()}
      <div class="top-right">${nudge}<button class="add-fab" data-act="quick-add" aria-label="Add something">＋ Add</button><button class="icon-btn" data-act="go" data-v="settings" aria-label="Settings">⚙︎</button></div>
    </header>
    <section class="hero-row"><div class="clock"><b>${fmtClock.format(L.now())}</b><span>${fmtLong.format(L.now())}</span>${weatherLine()}${comingUp()}</div>${barHTML()}</section>
    ${filterBar()}<div class="cadence" style="--cols:${L.CADENCES.map(([k]) => `minmax(215px, ${(0.85 + 0.55 * Math.min(colReady(k, S.filter), 8) / 8).toFixed(2)}fr)`).join(' ')}">${L.CADENCES.map(cadenceCol).join('')}</div>
  </div>`;
};

// One column per cadence: only what needs doing now, most urgent first; everything else is counted as "in order".
const urgency = it => { const s = C.st[it.id]; return [(s.daysLeft < 0 || s.flagged) ? 0 : 1, s.pri, s.daysLeft ?? 0]; };
const byUrgency = (a, b) => { const A = urgency(a), B = urgency(b); return A[0] - B[0] || A[1] - B[1] || A[2] - B[2]; };
const hm = m => { m = Math.round(m); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`; }; // 105 -> "1h 45m"
function cadenceCol([key, label]) {
  const items = S.items.filter(i => !i.autopay && L.cadence(i, C.st[i.id]) === key && (!S.filter || i.section === S.filter));
  const state = Object.fromEntries(items.map(i => [i.id, L.homeState(i, C.st[i.id])]));
  const due = i => C.st[i.id].dueDay || '9999';
  const pick = (k, cmp) => items.filter(i => state[i.id] === k).sort(cmp);
  const list = [...pick('ready', byUrgency), ...pick('later', (a, b) => due(a).localeCompare(due(b))), ...pick('done', (a, b) => due(a).localeCompare(due(b)))];
  const rems = key === 'daily' && !S.filter ? S.reminders.filter(r => !r.done && r.date && r.date <= C.today) : [];
  const mins = S.filter ? items.filter(i => state[i.id] === 'ready').reduce((a, i) => a + L.minsLeft(i, C.st[i.id]), 0) : C.bar.peter.by[key] + C.bar.kiara.by[key];
  const n = rems.length + items.filter(i => state[i.id] === 'ready').length;
  return `<section class="col glass col-${key}">
    <header class="col-head"><h2>${label}</h2>${n ? `<span class="col-time">${hm(mins)} total</span>` : ''}<span class="count ${n ? '' : 'ok'}">${n ? `${n} to do` : !items.length ? 'None' : items.every(i => state[i.id] === 'done') ? '✓ All done' : 'Nothing due'}</span></header>
    <div class="col-list">${rems.map(remRow).join('')}${list.map(i => row(i, { home: state[i.id] })).join('')}</div></section>`;
}

// Room filter: a room button in the bottom bar shows just that room's tasks in the four columns.
const FILTER_ROOMS = ['kitchen', 'laundry', 'living', 'bedroom', 'bathroom', 'trash', 'gym', 'garage', 'car', 'plants'];
function filterBar() {
  const id = S.filter;
  if (!id) return '';
  const extra = id === 'car' ? S.cars.filter(c => S.items.some(i => i.carId === c.id)).map(c => `<button class="chip" data-act="odo" data-id="${c.id}">🚗 Log odometer · ${esc(c.nick || c.name)}</button>`).join('')
    : id === 'plants' ? '<button class="chip" data-act="edit-plant">🌱 Add a plant</button>' : '';
  return `<div class="filter-bar glass"><span class="filter-art">${Art.SECTION_ART[id]()}</span><b>${SECTION_NAME[id]}</b><small>only this room</small>
    <span class="filter-extra">${extra}</span><button class="text-btn" data-act="go" data-v="section" data-s="${id}">More…</button>
    <button class="chip on" data-act="filter" data-s="${id}">✕ Show everything</button></div>`;
}
const SHORT = { kitchen: 'Kitchen', living: 'Living', bathroom: 'Bath', gym: 'Gym', garage: 'Garage' };
// The bottom bar, on every page: Home (the dashboard) on the far left, then the rooms. The current page is highlighted.
function dockHTML() {
  const v = S.view, here = v.name === 'home' ? S.filter || 'home' : v.name === 'section' ? v.s : v.name === 'plant' ? 'plants' : '';
  return `<button class="dock-btn dock-home ${here === 'home' ? 'on' : ''}" data-act="home" aria-label="Home dashboard"><span class="dock-art">${Art.mark()}</span><span class="dock-name">Home</span></button>`
    + SECTIONS.map(([id]) => dockBtn(id, here === id)).join('');
}
function dockBtn(id, on) {
  const items = sec(id), todo = items.filter(open);
  let n = todo.length, hot = maxPulse(todo) && maxPulse(todo) <= 2, art = Art.SECTION_ART[id];
  if (id === 'car' && S.cars[0]) { const c = S.cars[0]; art = () => Art.car(c.style, c.body, c.trim); }
  if (id === 'groceries') n = S.groceries.filter(g => g.onList && !g.inCart).length;
  if (id === 'reminders') { const r = S.reminders.filter(r => !r.done && r.date && r.date <= C.today); n = r.length; hot = r.some(x => x.date < C.today); }
  if (id === 'calendar') n = 0;
  if (id === 'notes') n = openNotes().filter(x => !x.seen).length;
  const has = n && !['calendar', 'budget'].includes(id);
  return `<button class="dock-btn ${on ? 'on' : ''} ${has ? 'has' : FILTER_ROOMS.includes(id) ? 'quiet' : ''}" ${id === 'budget' ? 'data-act="everydollar"' : FILTER_ROOMS.includes(id) ? `data-act="filter" data-s="${id}"` : `data-act="go" data-v="section" data-s="${id}"`}>
    <span class="dock-art">${art()}</span><span class="dock-name">${SHORT[id] || SECTION_NAME[id]}</span>${n ? `<i class="dot ${hot ? 'hot' : ''}">${n}</i>` : ''}</button>`;
}

// ---------- rows ----------
function subLine(it, s) {
  const parts = [];
  if (s.flagged) parts.push('<em class="red">Needs it</em>');
  if (s.skippedUntil) parts.push(`Skipped until ${relDay(s.skippedUntil)}`);
  else if (s.stage === 'fold') parts.push('Washed — fold & put away next');
  else if (s.learning) parts.push(`Learning… (${s.doneCount} of 2 washes)`);
  else if (it.bill) parts.push(`${money(it.amount)} · due ${relDay(it.due)} · ${it.autopay ? 'Autopay' : 'Manual'}${it.last4 ? ` · ${esc(it.method || 'Card')} •${esc(it.last4)}` : ''}`);
  else if (s.label) parts.push(s.label);
  else if (it.freq.t === 'daily') parts.push('Daily');
  else if (s.dueDay) parts.push(s.daysLeft < 0 ? `<em class="red">Overdue ${-s.daysLeft} day${s.daysLeft < -1 ? 's' : ''}</em>` : s.daysLeft === 0 ? 'Due today' : `Next ${relDay(s.dueDay)}`);
  if (s.learned) parts.push(`Learned: every ~${Math.round(s.learned)} days`);
  if (s.streak.n >= 2) parts.push(`🔥 ${L.streakText(s.streak)}`);
  parts.push(minsText([L.minsLeft(it, s)])); // laundry: loading time, or fold time once washed
  return parts.join(' · ');
}
const fmtShortDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }), fmtWkday = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' });
function shortDay(k) { // "today", "tomorrow", "Fri" within a week, else "Dec 15"
  const d = L.diffDays(C.today, k), t = Date.parse(k + 'T12:00:00Z');
  return d === 0 ? 'today' : d === 1 ? 'tomorrow' : d > 1 && d < 7 ? fmtWkday.format(t) : fmtShortDay.format(t);
}
function homeLine(it, s, state) { // two words only: "To do" or "Done"; tasks not due yet just show their date, faded
  const room = (it.carId && S.cars.find(c => c.id === it.carId)?.nick) || SHORT[it.section] || SECTION_NAME[it.section], when = s.dueDay ? shortDay(s.dueDay) : '';
  if (s.skippedUntil) return `<span class="st later">Skipped until ${shortDay(s.skippedUntil)}</span> · ${room}`;
  const by = s.lastReset?.by && s.lastReset.by !== it.owner ? ` by ${esc(name(s.lastReset.by))}` : ''; // someone else did it
  if (state === 'done') return `<span class="st done">Done${by}</span> · ${room}${when ? ` · again ${when}` : ''}`;
  if (state === 'later') return `${s.label ? s.label.replace('Log the odometer to start', 'Log odometer').replace('Set the registration date', 'Set the date') : s.learning ? 'Learning' : when ? 'Due ' + when : it.freq.t === 'trip' ? 'When the list needs a trip' : 'Later'} · ${room}`;
  const late = s.flagged ? 'Needs it' : s.daysLeft < 0 ? `${-s.daysLeft}d late` : '';
  const step = it.basket && s.stage === 'fold' ? 'Fold &amp; put away · ' : '';
  return `<span class="st ready ${s.flagged || s.daysLeft < 0 ? 'red' : ''}">To do</span>${late ? ` · ${late}` : ''} · ${room} · ${step}${minsText([L.minsLeft(it, s)])}`;
}
function row(it, { compact, home } = {}) {
  const s = C.st[it.id], by = s.complete && s.lastReset?.by && s.lastReset.by !== it.owner ? `<span class="tag">done by ${esc(name(s.lastReset.by))}</span>` : '';
  const auto = s.complete && s.lastReset?.action === 'autopaid' ? '<span class="tag">autopaid</span>' : '';
  const editing = S.edit && !compact && !home, done = home ? home === 'done' : s.complete;
  return `<div class="row glass prio-${s.pri} ${done ? 'is-done' : ''} ${home === 'later' ? 'is-later' : ''} ${s.pulse && home !== 'later' ? 'pulse-' + s.pulse : ''} ${S.justDone === it.id ? 'pop' : ''}">
    <button class="row-main" data-act="${editing ? 'edit' : 'tap'}" data-id="${it.id}">
      <span class="check">${done ? '✓' : ''}</span>
      <span class="pri p${s.pri}">${s.pri}</span>
      <span class="row-text"><b>${esc(it.name)}</b><small>${home ? homeLine(it, s, home) : subLine(it, s)}</small></span>
      ${s.flagged ? '<span class="flag" aria-label="Needs it">⚑</span>' : ''}${by}${auto}${s.streak.n >= 2 ? `<span class="streak-chip" aria-label="${L.streakText(s.streak)}">🔥${s.streak.n}</span>` : ''}
      <span class="who-dot ${it.owner === 'both' ? 'both' : ''}" style="--pc:${color(it.owner)}">${it.owner === 'both' ? 'PK' : esc(name(it.owner)[0])}</span>
    </button>
    ${editing ? '' : `<span class="row-swipe"><button class="sw-skip" data-act="skip-menu" data-id="${it.id}">⏭<b>Skip</b></button>${s.flagged ? `<button class="sw-flag" data-act="unflag" data-id="${it.id}">✕<b>Clear</b></button>` : `<button class="sw-flag" data-act="do" data-a="needsIt" data-id="${it.id}">⚑<b>Needs it</b></button>`}</span>`}
    ${editing ? `<span class="reorder"><button data-act="move" data-id="${it.id}" data-d="-1" aria-label="Move up">↑</button><button data-act="move" data-id="${it.id}" data-d="1" aria-label="Move down">↓</button></span>`
      : `<button class="row-more" data-act="menu" data-id="${it.id}" aria-label="More actions">•••</button>`}
  </div>`;
}
// A reminder row in the same To do / Done style as tasks; ✕ deletes (with Undo).
const remRow = r => {
  const late = !r.done && r.date && r.date < C.today, when = r.date ? `${dayWord(r.date)}${r.time ? ' · ' + fmt12(r.time) : ''}` : 'Any day';
  return `<div class="row glass ${r.done ? 'is-done' : late ? 'pulse-2' : ''}">
  <button class="row-main" data-act="rem-done" data-id="${r.id}"><span class="check">${r.done ? '✓' : ''}</span>
  <span class="row-text"><b>${esc(r.text)}</b><small>${r.done ? '<span class="st done">Done</span>' : `<span class="st ready ${late ? 'red' : ''}">To do</span>`} · 🔔 ${when}${r.person ? ' · ' + esc(name(r.person)) : ''}</small></span></button>
  <button class="row-more" data-act="rem-del" data-id="${r.id}" aria-label="Delete reminder">✕</button></div>`;
};

// ---------- pages ----------
function page(title, art, body, { back = 'home', edit = true, right = '' } = {}) {
  return `<div class="page">
    <header class="page-head glass"><button class="back" data-act="${back === 'home' ? 'home' : 'go'}" data-v="${back}">‹ ${back === 'home' ? 'Home' : 'Back'}</button>
      <span class="page-art">${art || ''}</span><h1>${title}</h1>${right}
      ${edit ? `<button class="pill ${S.edit ? 'on' : ''}" data-act="edit-toggle">${S.edit ? 'Done editing' : 'Edit'}</button>` : ''}</header>
    ${barHTML(true)}${body}</div>`;
}
const addBtn = (label, act, data = '') => `<button class="add-btn" data-act="${act}" ${data}>＋ ${label}</button>`;

VIEWS.person = () => {
  const p = S.view.p, b = C.bar[p], streak = L.streak(S.history.days, p, C.today);
  const mine = S.items.filter(i => i.owner === p && C.st[i.id].counts);
  const groups = SECTIONS.map(([id, n]) => [n, mine.filter(i => i.section === id)]).filter(g => g[1].length);
  return `<div class="page person-page" style="--pc:${color(p)}">
    <header class="page-head glass"><button class="back" data-act="home">‹ Home</button><span class="avatar avatar-lg">${esc(name(p)[0])}</span>
      <h1>${esc(name(p))}'s day</h1><span class="person-stats"><b>${pct(b.pct)}</b> done · ${b.left ? `~${b.mins} min left` : 'all done ✨'}${streak ? ` · 🔥 ${streak} days` : ''}</span></header>
    ${barHTML(true)}
    ${groups.length ? groups.map(([n, list]) => `<h2 class="group">${n}</h2><div class="rows">${list.map(i => row(i, { compact: true })).join('')}</div>`).join('') : '<p class="empty glass">Nothing on the list today. Enjoy it! ✨</p>'}
  </div>`;
};

VIEWS.section = () => {
  const id = S.view.s, art = Art.SECTION_ART[id]();
  const body = (BODIES[id] || listBody)(id);
  return page(SECTION_NAME[id], art, body, { edit: !['calendar', 'notes', 'reminders'].includes(id) });
};
const BODIES = {};
// One list style everywhere: To do / Done rows like the home columns; Edit mode shows the reorder arrows instead.
const taskList = (items, empty = 'No tasks here yet.') => S.edit ? `<div class="rows">${items.map(i => row(i)).join('')}</div>`
  : `<section class="col glass room-list"><div class="col-list">${items.map(i => row(i, { home: L.homeState(i, C.st[i.id]) })).join('') || `<p class="empty">${empty}</p>`}</div></section>`;
function listBody(id) {
  const items = sec(id);
  let top = '';
  if (id === 'trash') {
    const t = items[0];
    if (t?.pickupDay != null && t.pickupDay !== '') top = `<p class="chip-line">🚛 Collection day: <b>${DOW[t.pickupDay]}</b> (trash is due the day before)</p>`;
  }
  // same look as the home columns (To do / Done); Edit mode keeps the reorder arrows
  const list = taskList(items);
  return `${top}${list}${addBtn('Add a task', 'add-item', `data-s="${id}"`)}`;
}

BODIES.laundry = id => {
  const items = sec(id);
  return `<div class="baskets">${items.map(it => {
    const s = C.st[it.id], ask = s.due && !s.complete && !s.stage;
    return `<div class="basket glass ${s.pulse ? 'pulse-' + s.pulse : ''} ${S.justDone === it.id ? 'pop' : ''}">
      <button class="basket-art" data-act="${S.edit ? 'edit' : 'tap'}" data-id="${it.id}" aria-label="${esc(it.name)}">${Art.basket(s.stage ? 0.15 : s.meter, 'var(--p2)', it.id.slice(0, 8))}</button>
      <b>${esc(it.name)}</b><small>${s.learning ? `Learning… (${s.doneCount} of 2)` : s.learned ? `Every ~${Math.round(s.learned)} days` : `Every ${it.freq.n} days`}${s.complete ? ' · done ✓' : ''}</small>
      ${ask ? `<p class="ask">${esc(it.name)} might need doing — true?</p><div class="ask-btns"><button class="mini ok" data-act="do" data-a="wash" data-id="${it.id}">Start wash</button><button class="mini" data-act="skip-menu" data-id="${it.id}">Skip</button></div>`
        : `<button class="stage-btn ${s.stage ? 'fold' : ''}" data-act="tap" data-id="${it.id}">${s.stage ? `Folded &amp; put away · ${minsText([it.foldMins ?? 10])}` : `Start wash · ${minsText(it.mins)}`}</button>`}
      <button class="row-more" data-act="menu" data-id="${it.id}" aria-label="More">•••</button>
    </div>`;
  }).join('')}</div>
  <h2 class="group">Basket items</h2>${taskList(items)}`;
};

BODIES.car = () => `<div class="cars">${S.cars.map(car => {
  const items = S.items.filter(i => i.carId === car.id), odo = L.latestMiles(car), lastDay = car.odo[car.odo.length - 1]?.day;
  const stale = items.length && (!lastDay || L.diffDays(lastDay, C.today) > 30); // a car with no tasks never asks for the odometer
  return `<section class="car-card glass">
    <div class="car-top"><div class="car-art">${Art.car(car.style, car.body, car.trim)}</div>
      <div><h2>${esc(car.name)}</h2>${items.length ? `<p class="odo">${odo != null ? `<b>${odo.toLocaleString()}</b> miles · logged ${relDay(lastDay)}` : 'No odometer reading yet'}</p>` : '<p class="odo">No tasks for this car</p>'}
      ${stale ? `<p class="ask">${odo == null ? 'Log the odometer so oil and tire reminders can start.' : "It's been a while — what does the odometer say?"}</p>` : ''}
      <div class="car-btns">${items.length ? `<button class="etm-btn" data-act="odo" data-id="${car.id}">Update odometer</button>` : ''}${S.edit ? `<button class="text-btn" data-act="edit-car" data-id="${car.id}">Edit car</button>` : ''}</div></div></div>
    ${items.length ? `<h3 class="group">Services</h3>${taskList(items).replace('col glass room-list', 'col room-list car-list')}` : ''}
    ${S.edit ? addBtn('Add service', 'add-item', `data-s="car" data-car="${car.id}"`) : ''}
  </section>`;
}).join('')}</div>` + (S.edit || !S.cars.length ? addBtn('Add a car', 'edit-car') : '');

BODIES.plants = () => {
  const water = S.items.filter(i => i.kind === 'water' && open(i));
  const cards = S.plants.map(pl => {
    const w = C.ctx.items[pl.waterId], s = w && C.st[w.id], f = C.ctx.items[pl.fertId];
    return `<div class="plant-card glass ${s?.pulse ? 'pulse-' + s.pulse : ''}">
      <button class="plant-open" data-act="plant" data-id="${pl.id}"><svg class="art" viewBox="0 0 48 60">${Art.droplet(s ? 1 - s.meter : 1, 24, 30, pl.id.slice(0, 8))}</svg>
        <span><b>${esc(pl.name)}</b><small>Water ${esc(pl.waterAmt || '')} every ${w?.freq.n ?? '?'} days · ${esc(pl.sun || 'light not set')}</small>
        <small>${s?.due ? `<em class="red">Needs water ${s.daysLeft < 0 ? `(${-s.daysLeft}d late)` : 'today'}</em>` : s?.complete ? 'Watered today ✓' : `Next water ${s ? relDay(s.dueDay) : ''}`}${f && C.st[f.id].due ? ' · fertilize due' : ''}</small></span></button>
      ${s?.due && !s.complete ? `<p class="ask">${esc(pl.name)} needs water — true?</p><div class="ask-btns"><button class="mini ok" data-act="do" data-a="done" data-id="${w.id}">Watered</button><button class="mini" data-act="skip-menu" data-id="${w.id}">Skip</button></div>` : ''}
    </div>`;
  }).join('');
  return `${water.length > 1 ? `<button class="etm-btn wide" data-act="water-all">💧 Water all due plants (${water.length}) · ~15 min</button>` : ''}
    <div class="plant-grid">${cards}<button class="plant-card add glass" data-act="edit-plant">${S.plants.length ? '＋ Add a plant' : '🌱 Add your first plant<small>Name it, snap a photo, set how often it drinks — the app does the rest.</small>'}</button></div>`;
};

VIEWS.plant = () => {
  const pl = S.plants.find(p => p.id === S.view.id);
  if (!pl) { S.view = { name: 'section', s: 'plants' }; return VIEWS.section(); }
  const its = [pl.waterId, pl.fertId].map(id => C.ctx.items[id]).filter(Boolean);
  const facts = [['Pot', pl.potDia || pl.potDepth ? `${pl.potDia || '?'}″ wide × ${pl.potDepth || '?'}″ deep` : '—'], ['Water', pl.waterAmt || '—'], ['Sunlight', [pl.sun, pl.sunNote].filter(Boolean).join(' — ') || '—'], ['Location', pl.location || '—'], ['Notes', pl.notes || '—']];
  return `<div class="page"><header class="page-head glass"><button class="back" data-act="go" data-v="section" data-s="plants">‹ Plants</button>
    <span class="page-art">${Art.plant(0.8)}</span><h1>${esc(pl.name)}</h1><button class="pill" data-act="edit-plant" data-id="${pl.id}">Edit</button></header>
    ${barHTML(true)}
    <section class="glass card"><div class="card-head"><h2>Growth timeline</h2><label class="etm-btn small">📷 Add photo<input type="file" accept="image/*" capture="environment" data-photo="${pl.id}" hidden></label></div>
      <div id="photos" class="photos"><p class="empty">Loading photos…</p></div></section>
    <div class="rows">${its.map(i => row(i)).join('')}</div>
    <section class="glass card facts">${facts.map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</section></div>`;
};

BODIES.groceries = () => {
  const tab = S.tab, all = S.groceries.filter(g => g.tab === tab);
  const list = all.filter(g => g.onList && !g.inCart);
  const cart = all.filter(g => g.onList && g.inCart), trip = sec('groceries');
  const usual = kind => {
    const u = all.filter(g => g.usual === kind);
    return `<div class="shelf glass"><h3>${kind === 'weekly' ? 'Weekly' : 'Monthly'} usuals</h3>
      ${u.length ? `<div class="chips">${u.map(g => `<button class="chip ${g.onList ? 'on' : ''}" data-act="${S.edit ? 'g-del' : 'g-usual'}" data-id="${g.id}">${g.onList ? '✓ ' : ''}${esc(g.name)}${S.edit ? ' ✕' : ''}</button>`).join('')}</div>`
        : '<p class="empty">Add your usuals — tap one when you are running low and it jumps onto the list.</p>'}
      <form class="inline-form" data-form="usual" data-kind="${kind}"><label class="field">Add a ${kind} usual<input name="name" placeholder="e.g. ${tab === 'groceries' ? (kind === 'weekly' ? 'Milk' : 'Olive oil') : (kind === 'weekly' ? 'Paper towels' : 'Toothpaste')}" autocomplete="off"></label><button class="etm-btn small">Add</button></form></div>`;
  };
  const gRow = g => {
    const soon = g.needBy && L.diffDays(C.today, g.needBy) <= 2 && !g.inCart;
    return `<div class="row glass ${g.inCart ? 'is-done' : ''} ${soon ? 'pulse-1' : ''}"><button class="row-main" data-act="${S.edit ? 'g-del' : 'g-cart'}" data-id="${g.id}">
      <span class="check">${g.inCart ? '✓' : ''}</span><span class="row-text"><b>${esc(g.name)}</b><small>${g.inCart ? 'In the cart' : g.usual ? `${g.usual} usual` : 'On the list'}</small></span>${S.edit ? '<span class="flag">✕</span>' : ''}</button>
      <button class="row-more g-edit" data-act="g-edit" data-id="${g.id}" aria-label="Edit ${esc(g.name)}">✎</button></div>`;
  };
  return `<div class="seg tabs" role="radiogroup">${[['groceries', 'Groceries'], ['toiletries', 'Toiletries']].map(([k, n]) => `<button class="seg-btn" role="radio" aria-checked="${tab === k}" data-act="tab" data-t="${k}">${n}</button>`).join('')}</div>
    ${taskList(trip)}
    <div class="grocery-cols"><div>
      <form class="glass card quick" data-form="quick"><label class="field grow">Add to the list<input name="name" placeholder="e.g. ${tab === 'groceries' ? 'Milk, eggs, bread' : 'Shampoo, toothpaste'}" autocomplete="off" enterkeyhint="enter"><small class="hint">Type one or several, separated by commas</small></label><button class="etm-btn">Add</button></form>
      <h2 class="group">Shopping list · ${list.length}</h2>
      <div class="rows">${list.map(gRow).join('') || '<p class="empty glass">The list is empty.</p>'}</div>
      ${cart.length ? `<h2 class="group">In cart · ${cart.length}</h2><div class="rows">${cart.map(gRow).join('')}</div><button class="etm-btn wide" data-act="g-clear">Clear cart — trip done</button>` : ''}
    </div><div>${usual('weekly')}${usual('monthly')}</div></div>`;
};

BODIES.budget = id => {
  const bills = sec(id).filter(i => i.bill), month = C.today.slice(0, 7), ids = new Set(bills.map(b => b.id));
  const paid = S.completions.filter(c => ids.has(c.itemId) && c.day.startsWith(month) && (c.action === 'done' || c.action === 'autopaid'));
  const stillDue = bills.filter(b => b.due?.startsWith(month) || (b.due && b.due < C.today));
  const sum = a => a.reduce((t, x) => t + (+x.amount || 0), 0);
  return `<button class="etm-btn wide ed" data-act="everydollar">Open EveryDollar</button>
    <div class="summary"><div class="glass card"><small>Paid this month</small><b>${money(sum(paid))}</b><small>${paid.length} bill${paid.length === 1 ? '' : 's'}</small></div>
      <div class="glass card"><small>Still due this month</small><b class="${stillDue.length ? 'red' : ''}">${money(sum(stillDue))}</b><small>${stillDue.length} bill${stillDue.length === 1 ? '' : 's'} · pay-bills session ~15 min</small></div></div>
    <h2 class="group">Bills</h2>
    <div class="rows">${bills.map(b => row(b)).join('') || `<div class="row glass sample"><div class="row-main"><span class="pri p3">3</span><span class="row-text"><b>Sample: Electric bill</b><small>$120 · due the 15th · Autopay · Visa •0000 — just an example</small></span><span class="tag">sample</span></div></div>`}</div>
    ${addBtn('Add a bill', 'edit-bill')}`;
};

const eventOn = (e, k) => e.date === k || (e.yearly && k > e.date && e.date.slice(5) === k.slice(5)); // yearly: same month-day each year
function dayEntries(k) {
  const wd = L.weekday(k), out = [];
  for (const s of S.schedules) if (s.days.includes(wd)) out.push({ time: s.start, person: s.person, text: `${name(s.person)} · ${s.kind} ${s.start}–${s.end}`, sched: s.id });
  for (const e of S.events) if (eventOn(e, k)) out.push({ time: e.time || '', person: e.person, text: `${e.time ? fmt12(e.time) + ' ' : ''}${e.yearly ? '🎂 ' : ''}${e.title}`, ev: e.id });
  return out.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}
BODIES.calendar = () => {
  const days = Array.from({ length: 14 }, (_, i) => L.addDays(C.today, i));
  const dot = p => p === 'both' || !p ? `linear-gradient(90deg,${color('peter')} 50%,${color('kiara')} 50%)` : color(p);
  const title = k => { const d = L.diffDays(C.today, k); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : fmtDay(k, { weekday: 'long' }); };
  // chores that come due on a future day (daily ones would fill every day, so they're left out)
  const choresOn = k => k <= C.today ? [] : S.items.filter(i => !i.autopay && C.st[i.id].dueDay === k && L.cadence(i, C.st[i.id]) !== 'daily');
  const remsOn = k => S.reminders.filter(r => !r.done && r.date === k);
  return `<div class="two-btns">${addBtn('Event', 'edit-event')}${addBtn('Work / school schedule', 'edit-sched')}</div>
    <div class="cal-days">${days.map(k => {
      const e = dayEntries(k), ch = choresOn(k), rm = remsOn(k);
      return `<section class="glass card cal-day ${k === C.today ? 'today' : ''}"><h3>${title(k)} <small>${fmtDay(k, { month: 'short', day: 'numeric' })}</small></h3>
        ${e.map(x => `<button class="cal-entry" data-act="${x.ev ? 'edit-event' : 'edit-sched'}" data-id="${x.ev || x.sched}"><i style="background:${dot(x.person)}"></i>${esc(x.text)}</button>`).join('')}
        ${rm.map(r => `<button class="cal-entry rem" data-act="go" data-v="section" data-s="reminders"><i style="background:${dot(r.person)}"></i>🔔 ${r.time ? fmt12(r.time) + ' ' : ''}${esc(r.text)}</button>`).join('')}
        ${ch.length ? `<div class="cal-chores">${ch.map(i => `<button class="cal-chore" data-act="menu" data-id="${i.id}"><i style="background:${color(i.owner)}"></i><span>${esc(i.name)} <small>· ${esc((i.carId && S.cars.find(c => c.id === i.carId)?.nick) || SHORT[i.section] || SECTION_NAME[i.section])}</small></span></button>`).join('')}</div>` : ''}
        ${e.length || rm.length || ch.length ? '' : '<small class="empty">Free</small>'}</section>`;
    }).join('')}</div>`;
};

// ---------- notes: a message board for the two of you ----------
const ago = ts => { const m = Math.round((L.now() - ts) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : relDay(L.dayKey(ts)); };
const openNotes = () => S.notes.filter(n => !n.done).sort((a, b) => (b.pinned - a.pinned) || b.ts - a.ts);
function noteCard(n) {
  const to = n.from === 'peter' ? 'kiara' : 'peter';
  return `<article class="note glass ${n.done ? 'is-done' : ''}" style="--pc:${color(n.from)}">
    <p class="note-text">${esc(n.text)}</p>
    <footer class="note-foot"><span class="who-dot" style="--pc:${color(n.from)}">${esc(name(n.from)[0])}</span><small><b>${esc(name(n.from))}</b> · ${ago(n.ts)}${n.pinned ? ' · 📌 pinned' : ''}</small>
      ${n.done ? `<button class="note-btn" data-act="note-done" data-id="${n.id}">↩ Bring back</button>` : `
      <button class="note-btn ${n.seen ? 'on' : ''}" data-act="note-seen" data-id="${n.id}" aria-label="${esc(name(to))} saw it">${n.seen ? `❤️ ${esc(name(to))} saw it` : '🤍 Got it'}</button>
      <button class="note-btn" data-act="note-pin" data-id="${n.id}" aria-label="Pin">${n.pinned ? 'Unpin' : '📌'}</button>
      <button class="note-btn" data-act="note-done" data-id="${n.id}">✓ Done</button>`}
      <button class="note-btn del" data-act="note-del" data-id="${n.id}" aria-label="Delete note">✕</button></footer></article>`;
}
BODIES.notes = () => {
  const done = S.notes.filter(n => n.done).sort((a, b) => b.done - a.done).slice(0, 20), from = S.settings.lastFrom || 'peter';
  return `<form class="glass card note-form" data-form="note">
      <label class="field">Leave a note<textarea name="text" rows="2" required placeholder="e.g. Can you grab milk on the way home? ❤️"></textarea></label>
      <div class="note-form-row"><div class="field">From${seg('from', [['peter', name('peter')], ['kiara', name('kiara')]], from)}</div><button class="etm-btn">Post note</button></div></form>
    <div class="notes">${openNotes().map(noteCard).join('') || '<p class="empty glass">No notes yet. Write one above — it shows on the home screen.</p>'}</div>
    ${done.length ? `<details class="glass card"><summary><b>Done</b> · ${done.length}</summary><div class="notes">${done.map(noteCard).join('')}</div></details>` : ''}`;
};

BODIES.reminders = () => {
  const open = S.reminders.filter(r => !r.done).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const done = S.reminders.filter(r => r.done).sort((a, b) => b.done - a.done).slice(0, 8);
  return `<form class="glass card rem-form" data-form="reminder">
      <label class="field grow">Remind us to…<input name="text" required placeholder="e.g. Call the dentist" autocomplete="off"></label>
      <label class="field">Day (optional)<input type="date" name="date"></label><label class="field">Time<input type="time" name="time"></label>
      <div class="field">For${seg('person', [['', 'Anyone'], ['peter', name('peter')], ['kiara', name('kiara')]], '')}</div>
      <button class="etm-btn">Add reminder</button></form>
    <section class="col glass room-list"><div class="col-list">${open.map(remRow).join('') || '<p class="empty">No reminders. Add one above.</p>'}</div></section>
    ${done.length ? `<h2 class="group">Done recently</h2><section class="col glass room-list"><div class="col-list">${done.map(remRow).join('')}</div></section>` : ''}`;
};

VIEWS.settings = () => {
  const s = S.settings, last = s.lastBackup ? `${Math.floor((L.now() - s.lastBackup) / 864e5)} days ago (${new Date(s.lastBackup).toLocaleDateString()})` : 'never';
  return `<div class="page"><header class="page-head glass"><button class="back" data-act="home">‹ Home</button><h1>Settings</h1></header>
    <div class="settings">
    <section class="glass card"><h2>Screen</h2>
      <label class="field">Dim after (seconds without a touch)<input type="number" min="10" max="3600" data-set="dimSecs" value="${s.dimSecs}" inputmode="numeric"></label>
      <label class="field">Dim level · ${Math.round(s.dimLevel * 100)}%<input type="range" min="0.4" max="0.95" step="0.05" data-set="dimLevel" value="${s.dimLevel}"></label>
      <label class="toggle"><input type="checkbox" data-set="burnIn" ${s.burnIn ? 'checked' : ''}><span>Burn-in protection (shift the dim clock a little every few minutes)</span></label>
      <p class="hint">Keeping the screen on: <b>${lock ? 'yes, the app is doing it' : navigator.wakeLock ? 'not right now' : 'no, this iPad needs Auto-Lock → Never'}</b></p>
      <label class="toggle"><input type="checkbox" data-set="sleepNight" ${s.sleepNight ? 'checked' : ''}><span>Let the iPad sleep at night (saves battery)</span></label>
      ${s.sleepNight ? `<div class="two-col"><label class="field">Sleep from<input type="time" data-set="sleepFrom" value="${s.sleepFrom}"></label><label class="field">Until<input type="time" data-set="sleepTo" value="${s.sleepTo}"></label></div>
      <p class="hint">Also set iPad Settings → Display &amp; Brightness → Auto-Lock to <b>5 minutes</b> (not Never). Only works while "Keeping the screen on" says yes.</p>` : ''}
      <label class="toggle"><input type="checkbox" data-set="sound" ${s.sound ? 'checked' : ''}><span>Soft chime on check-off</span></label></section>
    <section class="glass card"><h2>People</h2>${['peter', 'kiara'].map(p => `<div class="two-col">
      <label class="field">Name<input data-set="name:${p}" value="${esc(s.people[p].name)}"></label><label class="field">Color<input type="color" data-set="color:${p}" value="${s.people[p].color}"></label></div>`).join('')}</section>
    <section class="glass card"><h2>Priority weights</h2><p class="hint">How much each priority fills a person's half of the bar.</p>
      <div class="four-col">${[1, 2, 3, 4].map(n => `<label class="field">${n} · ${QUAD[n]}<input type="number" min="0" max="50" data-set="w:${n}" value="${s.weights[n]}" inputmode="numeric"></label>`).join('')}</div></section>
    <section class="glass card"><h2>Backup</h2><p class="hint">Last backup: <b>${last}</b>. Everything lives only on this iPad — export a backup now and then (AirDrop or save it to Files).</p>
      <div class="two-btns"><button class="etm-btn" data-act="export">Export backup</button><label class="back-link">Import backup<input type="file" accept="application/json,.json" data-import hidden></label></div></section>
    <section class="glass card"><h2>Bills</h2><p class="hint">The Budget tile opens EveryDollar. Add or change the bills this app reminds you about here.</p><button class="back-link" data-act="go" data-v="section" data-s="budget">Edit bills</button></section>
    <section class="glass card"><h2>Coming later</h2><p class="hint">📅 Google Calendar connection · 💸 EveryDollar sync (not possible yet: EveryDollar has no public API)</p></section>
    <section class="glass card"><h2>Automatic copies</h2><p class="hint">The app keeps a copy of everything once a day (and before any update changes saved data). Photos are only in the backup file.</p>
      <div class="safety-list" id="safety-list"><small>Looking…</small></div></section>
    <section class="glass card"><h2>Start over</h2><p class="hint">Puts back the preloaded chores and deletes everything else (plants, photos, bills, lists, history).</p>
      <button class="back-link admin-danger" data-act="reset">Reset to preloaded defaults</button></section>
    <p class="version">The Haight Family · version ${esc(S.version || 'dev')} · data schema ${s.schemaVersion}${S.note ? `<br>Latest change: ${esc(S.note)}` : ''}</p></div></div>`;
};

// ---------- form bits ----------
const seg = (nameAttr, opts, val) => `<div class="seg seg-${opts.length}">${opts.map(([v, l]) => `<label><input type="radio" name="${nameAttr}" value="${esc(v)}" ${String(v) === String(val) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>`;
const field = (label, input, hint = '') => `<label class="field">${label}${input}${hint ? `<small class="hint">${hint}</small>` : ''}</label>`;
const formEnd = (delAct, id) => `<div class="form-actions"><button type="button" class="back-link" data-act="close">Cancel</button><button class="etm-btn">Save</button></div>
  ${delAct && id ? `<button type="button" class="back-link admin-danger" data-act="${delAct}" data-id="${id}">Delete</button>` : ''}`;

function itemForm(it, isNew) {
  const f = it.freq, kind = f.t === 'daily' ? 'daily' : f.t === 'learn' ? 'learn' : f.t === 'every' ? f.unit : null;
  let freq = '';
  if (kind && !f.before) freq = `<div class="two-col">${field('How often', `<select name="ft">${[['daily', 'Daily'], ['day', 'Every N days'], ['week', 'Every N weeks'], ['month', 'Every N months'], ['year', 'Every N years'], ['learn', 'Learn from history']].map(([v, l]) => `<option value="${v}" ${v === kind ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
    ${field('Every how many?', `<input type="number" name="n" min="1" max="365" value="${f.n || 1}" inputmode="numeric" placeholder="e.g. 2">`, 'e.g. 2 = every 2 weeks (not used for daily)')}</div>`;
  if (f.before) freq = '<p class="hint">Due one month before the registration date — it moves when the registration date changes.</p>';
  if ((it.due || it.dated) && !it.bill) freq += field('Next due date', `<input type="date" name="due" value="${it.due || ''}" ${it.dated ? '' : 'required'}>`, it.dated ? 'e.g. the date on the sticker' : '');
  if (f.t === 'miles') freq = `<div class="two-col">${field('Nudge after (miles)', `<input type="number" name="soft" value="${f.soft}" inputmode="numeric">`)}${field('Fully due at (miles)', `<input type="number" name="hard" value="${f.hard}" inputmode="numeric">`)}</div>`;
  if (it.section === 'trash') freq += field('Collection day (optional)', `<select name="pickupDay"><option value="">None set</option>${DOW.map((d, i) => `<option value="${i}" ${String(it.pickupDay) === String(i) ? 'selected' : ''}>${d}</option>`).join('')}</select>`);
  return `<form data-form="item" ${isNew ? `data-new='${esc(JSON.stringify(it))}'` : `data-id="${it.id}"`}><h2>${isNew ? 'New task' : 'Edit task'} <small class="h2-sub">· ${esc(SECTION_NAME[it.section])}</small></h2>
    ${field('Name', `<input name="name" required value="${esc(it.name)}" placeholder="e.g. Wipe the microwave">`)}
    <div class="field">Whose job${seg('owner', [['peter', name('peter')], ['kiara', name('kiara')], ['both', 'Both']], it.owner)}</div>
    <div class="field">Priority<div class="pri-pick">${[1, 2, 3, 4].map(n => `<label><input type="radio" name="pri" value="${n}" ${n === it.pri ? 'checked' : ''}><span><b>${n}</b><small>${QUAD[n]}</small></span></label>`).join('')}</div></div>
    ${freq}
    ${it.basket ? `<div class="two-col">${field('Loading (minutes)', `<input type="number" name="m0" min="5" step="5" value="${it.mins[0]}" inputmode="numeric" placeholder="e.g. 5">`)}${field('Fold &amp; put away (minutes)', `<input type="number" name="fold" min="5" step="5" value="${it.foldMins ?? 10}" inputmode="numeric" placeholder="e.g. 10">`)}</div>`
      : field('Minutes', `<input type="number" name="m0" min="5" step="5" value="${it.mins[0]}" inputmode="numeric" placeholder="e.g. 15">`, 'One estimate, like 5, 10 or 15')}
    ${field('What done looks like', `<textarea name="done" rows="3" placeholder="One line each, e.g. Counters wiped">${esc(it.done.join('\n'))}</textarea>`)}
    ${formEnd(isNew ? '' : 'delete-item', it.id)}</form>`;
}

function billForm(b) {
  const rec = !b ? 'month' : b.freq.unit === 'month' && b.freq.n === 3 ? 'quarter' : b.freq.unit === 'day' ? 'custom' : b.freq.unit;
  return `<form data-form="bill" data-id="${b?.id || ''}"><h2>${b ? 'Edit' : 'Add a'} bill</h2>
    ${field('Name', `<input name="name" required value="${esc(b?.name)}" placeholder="e.g. Electric">`)}
    <div class="two-col">${field('Amount ($)', `<input type="number" name="amount" step="0.01" min="0" value="${b?.amount ?? ''}" inputmode="decimal" placeholder="e.g. 120">`)}
      ${field('Next due date', `<input type="date" name="due" required value="${b?.due || ''}">`)}</div>
    <div class="two-col">${field('Repeats', `<select name="rec">${[['month', 'Monthly'], ['quarter', 'Quarterly'], ['year', 'Yearly'], ['custom', 'Every N days']].map(([v, l]) => `<option value="${v}" ${v === rec ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
      ${field('N days (custom only)', `<input type="number" name="n" min="1" value="${b?.freq.unit === 'day' ? b.freq.n : 30}" inputmode="numeric">`)}</div>
    <div class="field">How it's paid${seg('autopay', [['1', 'Autopay'], ['0', 'Manual']], b?.autopay ? '1' : '0')}</div>
    <div class="two-col">${field('Card / account nickname', `<input name="method" value="${esc(b?.method)}" placeholder="e.g. Visa">`)}
      ${field('Last 4 digits only', `<input name="last4" value="${esc(b?.last4)}" maxlength="4" inputmode="numeric" pattern="[0-9]{0,4}" placeholder="e.g. 4321" data-digits>`, 'Never the full number')}</div>
    ${formEnd('delete-item', b?.id)}</form>`;
}

function plantForm(pl) {
  const w = pl && C.ctx.items[pl.waterId], f = pl && C.ctx.items[pl.fertId];
  return `<form data-form="plant" data-id="${pl?.id || ''}"><h2>${pl ? 'Edit plant' : 'Add a plant'}</h2>
    ${field('Name / type', `<input name="name" required value="${esc(pl?.name)}" placeholder="e.g. Peace lily">`)}
    <div class="two-col">${field('Pot diameter (in)', `<input type="number" step="0.5" name="potDia" value="${pl?.potDia ?? ''}" inputmode="decimal" placeholder="e.g. 6">`)}${field('Pot depth (in)', `<input type="number" step="0.5" name="potDepth" value="${pl?.potDepth ?? ''}" inputmode="decimal" placeholder="e.g. 5">`)}</div>
    <div class="two-col">${field('Water amount', `<input name="waterAmt" value="${esc(pl?.waterAmt)}" placeholder="e.g. 1 cup">`)}${field('Water every (days)', `<input type="number" name="waterN" min="1" value="${w?.freq.n ?? 7}" inputmode="numeric">`)}</div>
    <div class="field">Sunlight${seg('sun', [['Low light', 'Low'], ['Bright indirect', 'Bright indirect'], ['Full sun', 'Full sun']], pl?.sun || 'Bright indirect')}</div>
    ${field('Sunlight note', `<input name="sunNote" value="${esc(pl?.sunNote)}" placeholder="e.g. East window, no direct afternoon sun">`)}
    <div class="two-col">${field('Fertilize every (weeks)', `<input type="number" name="fertN" min="1" value="${f?.freq.n ?? 4}" inputmode="numeric">`)}
      <div class="field">Whose plant${seg('owner', [['peter', name('peter')], ['kiara', name('kiara')]], w?.owner || 'kiara')}</div></div>
    ${field('Where in the house (optional)', `<input name="location" value="${esc(pl?.location)}" placeholder="e.g. Living room shelf">`)}
    ${field('Notes', `<textarea name="notes" rows="2" placeholder="e.g. Droops when thirsty">${esc(pl?.notes)}</textarea>`)}
    ${formEnd('delete-plant', pl?.id)}</form>`;
}

function carForm(car) {
  return `<form data-form="car" data-id="${car?.id || ''}"><h2>${car ? 'Edit car' : 'Add a car'}</h2>
    <div class="two-col">${field('Name', `<input name="name" required value="${esc(car?.name)}" placeholder="e.g. 2019 Toyota Prius">`)}${field('Short name', `<input name="nick" value="${esc(car?.nick)}" placeholder="e.g. Prius">`, 'Shown on the home screen')}</div>
    <div class="field">Style${seg('style', [['jeep', 'Jeep'], ['prius', 'Prius'], ['hatchback', 'Hatchback'], ['sedan', 'Sedan'], ['suv', 'SUV'], ['truck', 'Truck']], car?.style || 'hatchback')}</div>
    <div class="two-col">${field('Body color', `<input type="color" name="body" value="${car?.body || '#C8CDD4'}">`)}${field('Trim / fender color', `<input type="color" name="trim" value="${car?.trim || '#1E1E22'}">`)}</div>
    ${car ? '' : field('Registration due (optional)', `<input type="date" name="regDue">`, 'Leave empty if you don\'t know it yet')}
    ${formEnd('delete-car', car?.id)}</form>`;
}

function eventForm(e) {
  return `<form data-form="event" data-id="${e?.id || ''}"><h2>${e ? 'Edit' : 'Add an'} event</h2>
    ${field('What', `<input name="title" required value="${esc(e?.title)}" placeholder="e.g. Dinner with the Smiths">`)}
    <div class="two-col">${field('Day', `<input type="date" name="date" required value="${e?.date || C.today}">`)}${field('Time (optional)', `<input type="time" name="time" value="${e?.time || ''}">`)}</div>
    <div class="field">Who${seg('person', [['peter', name('peter')], ['kiara', name('kiara')], ['both', 'Both']], e?.person || 'both')}</div>
    <label class="toggle"><input type="checkbox" name="yearly" value="1" ${e?.yearly ? 'checked' : ''}><span>🎂 Every year (birthdays, anniversaries)</span></label>
    ${formEnd('delete-event', e?.id)}</form>`;
}
function schedForm(s) {
  return `<form data-form="sched" data-id="${s?.id || ''}"><h2>${s ? 'Edit' : 'Add a'} schedule</h2>
    <div class="two-col"><div class="field">Who${seg('person', [['peter', name('peter')], ['kiara', name('kiara')]], s?.person || 'peter')}</div>
      <div class="field">What${seg('kind', [['Work', 'Work'], ['School', 'School']], s?.kind || 'Work')}</div></div>
    <div class="field">Days<div class="days">${DOW.map((d, i) => `<label><input type="checkbox" name="days" value="${i}" ${(s?.days ?? [0, 1, 2, 3, 4]).includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></div>
    <div class="two-col">${field('Starts', `<input type="time" name="start" required value="${s?.start || '08:00'}">`)}${field('Ends', `<input type="time" name="end" required value="${s?.end || '17:00'}">`)}</div>
    ${formEnd('delete-sched', s?.id)}</form>`;
}

// ---------- sheets, modal, toast ----------
function sheet(html, cls = '') { // every pop-up: tap outside or × to close
  const x = html.includes('tm-x') ? '' : '<button type="button" class="sheet-x" data-act="close" aria-label="Close">×</button>';
  $('#sheet').innerHTML = `<div class="sheet-bg" data-act="close"></div><div class="sheet glass ${cls}" role="dialog" aria-modal="true">${x}${html}</div>`; $('#sheet').hidden = false;
}
function closeSheet() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; }
function ask(title, body, ok = 'OK', danger = false) {
  return new Promise(res => {
    const m = $('#modal');
    m.innerHTML = `<div class="sheet-bg"></div><div class="sheet glass small" role="alertdialog"><h2>${esc(title)}</h2><p>${esc(body)}</p>
      <div class="form-actions"><button class="back-link" data-r="0">Cancel</button><button class="etm-btn ${danger ? 'danger' : ''}" data-r="1">${esc(ok)}</button></div></div>`;
    m.hidden = false;
    m.onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; m.hidden = true; m.innerHTML = ''; res(b.dataset.r === '1'); };
  });
}
let toastTimer;
function toast(t) {
  clearTimeout(toastTimer); S.toast = t; renderToast();
  toastTimer = setTimeout(() => { S.toast = null; renderToast(); }, t.ms || 10000);
}
function renderToast() {
  const t = S.toast, el = $('#toast');
  el.hidden = !t;
  if (!t) return void (el.innerHTML = '');
  el.innerHTML = `<span class="toast-text">${t.text}</span>
    ${t.comp ? `<span class="who">Who did it?${['peter', 'kiara'].map(p => `<button data-act="who" data-p="${p}" class="${t.comp.by === p ? 'on' : ''}" style="--pc:${color(p)}">${esc(name(p))}</button>`).join('')}</span>` : ''}
    ${t.undo ? '<button class="undo" data-act="undo">Undo</button>' : ''}`;
}

// ---------- doing things ----------
const doer = it => (S.view.name === 'person' ? S.view.p : it.owner);
async function act(id, action, { extra = {}, el } = {}) {
  const it = C.ctx.items[id];
  if (!it) return;
  const before = C.bar, from = el?.getBoundingClientRect(), colBefore = colReady(L.cadence(it, C.st[id]));
  const c = { id: uid(), itemId: id, owner: it.owner, by: doer(it), action, ts: L.now(), day: C.today, ...extra };
  if (it.freq.t === 'miles') c.miles = L.latestMiles(C.ctx.cars[it.carId]);
  if (it.bill) c.amount = +it.amount || 0;
  const snap = { ...it };
  if (action === 'done' && it.due) { c.prevDue = it.due; it.due = L.addInterval(it.due, it.freq); await upsert('items', it); } // prevDue lets it be unchecked
  S.completions.push(c);
  await DB.put('completions', c);
  if (L.RESET.has(action)) { S.justDone = id; chime(); }
  closeSheet();
  render();
  if (L.RESET.has(action)) sparkle(from, it.owner);
  const words = { done: it.bill ? 'Paid' : it.basket ? 'Folded' : 'Done', stillGood: 'Still good', needsIt: 'Flagged — needs it', skip: `Skipped until ${relDay(c.until || C.today)}`, wash: 'In the wash — tap again when folded' };
  toast({
    text: `<b>${words[action]}</b> · ${esc(it.name)}`, comp: action === 'skip' ? null : c,
    undo: async () => { S.completions = S.completions.filter(x => x.id !== c.id); await DB.del('completions', c.id); if (snap.due !== it.due) await upsert('items', snap); },
  });
  if (L.RESET.has(action)) { const key = L.cadence(it, C.st[id]); if (colBefore > 0 && colReady(key) === 0) { confetti(70, [color('peter'), color('kiara'), '#fff', '#FFD77A']); banner(`${L.CADENCES.find(([k]) => k === key)[1]} list done! 🎉`); } }
  celebrate(before, C.bar);
}
function tap(id, el) {
  const it = C.ctx.items[id], s = C.st[id];
  if (!it) return;
  if (s.complete || L.homeState(it, s) === 'done') return uncheck(id); // tapping a ticked task unticks it (Undo puts it back)
  act(id, 'done', { el }); // one tap, even for laundry (no separate wash step)
}

// Takes back a "Needs it" flag (the latest one), with Undo.
async function unflag(id) {
  const it = C.ctx.items[id], c = S.completions.findLast(x => x.itemId === id && x.action === 'needsIt');
  if (!it || !c) return;
  S.completions = S.completions.filter(x => x !== c); await DB.del('completions', c.id);
  closeSheet(); render();
  toast({ text: `<b>"Needs it" removed</b> · ${esc(it.name)}`, ms: 6000, undo: async () => { S.completions.push(c); S.completions.sort((a, b) => a.ts - b.ts); await DB.put('completions', c); } });
}
// Unchecks a task: removes its latest Done / Still good (and moves a bill's or registration's date back).
async function uncheck(id) {
  const it = C.ctx.items[id], c = S.completions.findLast(x => x.itemId === id && L.RESET.has(x.action));
  if (!it || !c) return;
  const due = it.due;
  S.completions = S.completions.filter(x => x !== c); await DB.del('completions', c.id);
  if (c.prevDue) { it.due = c.prevDue; await upsert('items', it); }
  closeSheet(); render();
  toast({ text: `<b>Unchecked</b> · ${esc(it.name)}`, ms: 6000, undo: async () => {
    S.completions.push(c); S.completions.sort((a, b) => a.ts - b.ts); await DB.put('completions', c);
    if (c.prevDue) { it.due = due; await upsert('items', it); }
  } });
}
// The task card: name, what "done" means, and three actions in one row. Tap outside (or ×) to close.
const menuHead = (it, s) => `<div class="tm-head"><span class="who-dot" style="--pc:${color(it.owner)}">${esc(name(it.owner)[0])}</span>
  <div class="tm-title"><h2>${esc(it.name)}</h2><small>${subLine(it, s)}</small></div><button type="button" class="tm-x" data-act="close" aria-label="Close">×</button></div>`;
function openMenu(id) {
  const it = C.ctx.items[id], s = C.st[id], ticked = s.complete || L.homeState(it, s) === 'done';
  const doneWord = it.bill ? 'Paid' : 'Done';
  sheet(`${menuHead(it, s)}
    ${it.done.length ? `<p class="tm-looks"><b>Done means:</b> ${it.done.map(esc).join(' · ')}</p>` : ''}${it.hint ? `<p class="tm-looks">${esc(it.hint)}</p>` : ''}
    <div class="tm-actions">
      ${ticked ? `<button class="tm-btn" data-act="uncheck" data-id="${id}">↩ Uncheck</button>` : `<button class="tm-btn ok" data-act="do" data-a="done" data-id="${id}">✓ ${doneWord}</button>`}
      ${s.flagged ? `<button class="tm-btn" data-act="unflag" data-id="${id}">✕ Clear flag</button>` : `<button class="tm-btn warn" data-act="do" data-a="needsIt" data-id="${id}">⚑ Needs it</button>`}
      <button class="tm-btn" data-act="skip-menu" data-id="${id}">⏭ Skip</button></div>
    <div class="tm-foot"><small>Tip: swipe a task left to skip or flag it</small><button class="text-btn" data-act="edit" data-id="${id}">Edit task</button></div>`, 'menu');
}
const SKIPS = [['Tomorrow', 1], ['2 days', 2], ['3 days', 3], ['1 week', 7], ['2 weeks', 14], ['1 month', 'm1'], ['3 months', 'm3'], ['6 months', 'm6'], ['1 year', 'm12']];
function skipMenu(id) {
  const it = C.ctx.items[id];
  sheet(`${menuHead(it, C.st[id])}<p class="tm-looks"><b>Skip until…</b> it leaves the list and comes back on that day.</p>
    <div class="tm-chips">${SKIPS.map(([l, n]) => `<button class="chip" data-act="skip" data-id="${id}" data-n="${n}">${l}</button>`).join('')}
      <button class="chip on" data-act="pick" data-id="${id}">📅 Pick a day</button></div>
    <div class="tm-foot"><button class="text-btn" data-act="menu" data-id="${id}">‹ Back</button></div>`, 'menu');
}
function picker(id, month = C.today.slice(0, 7)) {
  const first = month + '-01', start = L.addDays(first, -L.weekday(first)), cells = [];
  for (let i = 0; i < 42; i++) {
    const k = L.addDays(start, i), out = !k.startsWith(month), past = k <= C.today;
    cells.push(`<button class="day ${out ? 'out' : ''} ${k === C.today ? 'is-today' : ''}" ${past ? 'disabled' : `data-act="skip-to" data-id="${id}" data-k="${k}"`}>${+k.slice(8)}</button>`);
  }
  sheet(`<h2>Bring it back on…</h2><div class="cal-head"><button class="icon-btn" data-act="pick" data-id="${id}" data-m="${L.addMonths(first, -1).slice(0, 7)}" aria-label="Previous month">‹</button>
    <b>${fmtDay(first, { month: 'long', year: 'numeric' })}</b><button class="icon-btn" data-act="pick" data-id="${id}" data-m="${L.addMonths(first, 1).slice(0, 7)}" aria-label="Next month">›</button></div>
    <div class="cal-grid" data-swipe="${id}" data-m="${month}">${DOW.map(d => `<small>${d[0]}</small>`).join('')}${cells.join('')}</div>
    <p class="hint center">Swipe left or right for other months.</p><div class="form-actions one"><button class="back-link" data-act="close">Cancel</button></div>`);
}

async function remDone(id) {
  const r = S.reminders.find(x => x.id === id), snap = { ...r };
  r.done = r.done ? null : L.now();
  await upsert('reminders', r);
  if (r.done) chime();
  render();
  toast({ text: `<b>${r.done ? 'Done' : 'Reopened'}</b> · ${esc(r.text)}`, undo: () => upsert('reminders', snap) });
}
function snapGroceries() {
  const snap = S.groceries.map(g => ({ ...g }));
  return async () => {
    for (const g of S.groceries) if (!snap.some(x => x.id === g.id)) await DB.del('groceries', g.id);
    for (const g of snap) await DB.put('groceries', g);
    S.groceries = snap;
  };
}

// ---------- celebrations ----------
let audio;
function chime() {
  if (!S.settings.sound) return;
  try {
    audio ||= new AudioContext();
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.6);
  } catch { /* audio is optional */ }
}
function sparkle(from, p) {
  const to = $(`.half.${p} .fill`)?.getBoundingClientRect();
  if (!from || !to || reduced()) return;
  const s = document.createElement('i');
  s.className = 'sparkle';
  document.body.append(s);
  const x0 = from.left + from.width / 2, y0 = from.top + from.height / 2, x1 = p === 'peter' ? to.right : to.left, y1 = to.top + to.height / 2;
  s.animate([{ transform: `translate(${x0}px,${y0}px) scale(.6)`, opacity: 1 }, { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 80}px) scale(1.3)`, opacity: 1 }, { transform: `translate(${x1}px,${y1}px) scale(.4)`, opacity: 0.2 }],
    { duration: 800, easing: 'cubic-bezier(.5,0,.3,1)' }).onfinish = () => s.remove();
}
function confetti(n, colors) {
  if (reduced()) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${Math.random() * 0.5}s;--dx:${(Math.random() - 0.5) * 240}px;--r:${Math.random() * 900}deg`;
    box.append(c);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 4200);
}
function banner(html, big) {
  const b = document.createElement('div');
  b.className = 'banner' + (big ? ' big' : '');
  b.innerHTML = (big ? Art.mark('dance') : '') + `<b>${html}</b>`;
  document.body.append(b);
  setTimeout(() => b.remove(), big ? 4200 : 2800);
}
function celebrate(b0, b1) {
  for (const p of ['peter', 'kiara']) if (b0[p].pct < 0.9999 && b1[p].pct >= 0.9999 && b1.home < 0.9999) { confetti(50, [color(p), '#fff', '#FFC2D4']); banner(`${esc(name(p))}'s half is done! 🎉`); }
  if (b0.home < 0.9999 && b1.home >= 0.9999) {
    confetti(140, ['#FF8FB1', '#FFC2D4', '#fff', color('peter'), color('kiara'), '#FFD77A']);
    const n = L.streak(S.history.days, 'home', C.today);
    banner([3, 7, 14, 30].includes(n) ? `${n}-day streak! The whole home is in order ✨` : 'The whole home is in order! ✨', true);
  }
}

// ---------- click handlers ----------
const ACTS = {
  home: () => { S.view = { name: 'home' }; S.filter = null; S.edit = false; render(); scrollTo(0, 0); },
  filter: d => { S.filter = S.filter === d.s ? null : d.s; S.view = { name: 'home' }; S.edit = false; closeSheet(); render(); scrollTo(0, 0); }, // tap again to show everything
  // Opens the EveryDollar app, never the website. shortcut: the app's link name isn't published; if it doesn't open, the App Store page (with its Open button) shows instead.
  everydollar: () => {
    const t = setTimeout(() => { if (document.visibilityState === 'visible') location.href = 'itms-apps://apps.apple.com/app/id942571931'; }, 1500);
    document.addEventListener('visibilitychange', () => clearTimeout(t), { once: true });
    location.href = 'everydollar://';
  },
  go: d => { S.view = { name: d.v, s: d.s }; S.edit = false; render(); scrollTo(0, 0); },
  person: d => { S.view = { name: 'person', p: d.p }; render(); scrollTo(0, 0); },
  plant: d => { S.view = { name: 'plant', id: d.id }; render(); scrollTo(0, 0); },
  'edit-toggle': () => { S.edit = !S.edit; render(); },
  close: (d, el) => { if (el?.classList.contains('sheet-bg') && S.wasTyping) return document.activeElement?.blur(); closeSheet(); }, // first tap away just hides the keyboard
  tap: (d, el) => tap(d.id, el),
  // Quick add: one button for everything you might want to add
  'quick-add': () => sheet(`<div class="tm-head"><div class="tm-title"><h2>Add…</h2><small>Pick what you want to add</small></div><button type="button" class="tm-x" data-act="close" aria-label="Close">×</button></div>
    <div class="qa-grid">${[['note', '💬', 'Note', 'for each other'], ['task', '✓', 'Task', 'a chore that repeats'], ['reminder', '🔔', 'Reminder', 'once, on a day'], ['event', '📅', 'Event', 'on the calendar'], ['grocery', '🛒', 'Grocery', 'on the list']]
      .map(([k, i, t, sub]) => `<button class="qa-tile" data-act="qa" data-k="${k}"><span>${i}</span><b>${t}</b><small>${sub}</small></button>`).join('')}</div>`, 'menu'),
  qa: d => {
    const head = (t, back = true) => `<div class="tm-head"><div class="tm-title"><h2>${t}</h2></div><button type="button" class="tm-x" data-act="close" aria-label="Close">×</button></div>`;
    const foot = btn => `<div class="form-actions"><button type="button" class="back-link" data-act="quick-add">‹ Back</button><button class="etm-btn">${btn}</button></div>`;
    if (d.k === 'note') sheet(`<form data-form="note">${head('Leave a note')}
      ${field('Note', '<textarea name="text" rows="3" required placeholder="e.g. Can you grab milk on the way home? ❤️"></textarea>')}
      <div class="field">From${seg('from', [['peter', name('peter')], ['kiara', name('kiara')]], S.settings.lastFrom || 'peter')}</div>${foot('Post note')}</form>`, 'menu');
    if (d.k === 'task') sheet(`${head('New task — which room?')}<div class="tm-chips">${SECTIONS.filter(([id]) => !['notes', 'car', 'plants', 'groceries', 'budget', 'calendar', 'reminders'].includes(id))
      .map(([id, nm]) => `<button class="chip" data-act="add-item" data-s="${id}">${nm}</button>`).join('')}</div>
      <div class="tm-foot"><button class="text-btn" data-act="quick-add">‹ Back</button></div>`, 'menu');
    if (d.k === 'reminder') sheet(`<form data-form="reminder">${head('New reminder')}
      ${field('Remind us to…', '<input name="text" required placeholder="e.g. Call the dentist" autocomplete="off">')}
      <div class="two-col">${field('Day', `<input type="date" name="date" value="${C.today}">`)}${field('Time (optional)', '<input type="time" name="time">')}</div>
      <div class="field">For${seg('person', [['', 'Both'], ['peter', name('peter')], ['kiara', name('kiara')]], '')}</div>${foot('Add reminder')}</form>`, 'menu');
    if (d.k === 'event') sheet(eventForm());
    if (d.k === 'grocery') { sheet(`<form data-form="quick"><input type="hidden" name="tab" value="groceries">${head('Add to the grocery list')}
      ${field('Items', '<input name="name" required placeholder="e.g. Milk, eggs, bread" autocomplete="off" enterkeyhint="enter">', 'One or several, separated by commas. Add as many as you like, then Done.')}
      <p class="added-line" id="added-line"></p>
      <div class="form-actions"><button type="button" class="back-link" data-act="close">Done</button><button class="etm-btn">Add</button></div></form>`, 'menu'); $('#sheet input[name=name]')?.focus(); }
  },
  'safety-restore': async d => {
    const snap = await DB.get('kv', d.id);
    if (!snap || !await ask('Restore this copy?', `Everything except photos goes back to how it was on ${new Date(snap.at).toLocaleString()}.`, 'Restore', true)) return;
    await DB.restoreSnapshot(snap); location.reload();
  },
  'note-seen': async d => { const n = S.notes.find(x => x.id === d.id); n.seen = !n.seen; await upsert('notes', n); render(); },
  'note-pin': async d => { const n = S.notes.find(x => x.id === d.id); n.pinned = !n.pinned; await upsert('notes', n); render(); },
  'note-done': async d => { const n = S.notes.find(x => x.id === d.id), was = n.done; n.done = was ? null : L.now(); await upsert('notes', n); render(); if (!was) toast({ text: '<b>Note done</b>', ms: 5000, undo: async () => { n.done = null; await upsert('notes', n); } }); },
  'note-del': async d => { const n = S.notes.find(x => x.id === d.id); await remove('notes', n.id); render(); toast({ text: '<b>Note deleted</b>', ms: 6000, undo: () => upsert('notes', n) }); },
  uncheck: d => uncheck(d.id),
  unflag: d => unflag(d.id),
  do: (d, el) => act(d.id, d.a, { el }),
  menu: d => openMenu(d.id),
  'skip-menu': d => skipMenu(d.id),
  skip: d => act(d.id, 'skip', { extra: { until: String(d.n).startsWith('m') ? L.addMonths(C.today, +d.n.slice(1)) : L.addDays(C.today, +d.n) } }),
  pick: d => picker(d.id, d.m),
  'skip-to': d => act(d.id, 'skip', { extra: { until: d.k } }),
  who: async d => { const c = S.toast?.comp; if (!c) return; c.by = d.p; await DB.put('completions', c); render(); renderToast(); },
  undo: async () => { const t = S.toast; S.toast = null; renderToast(); await t?.undo?.(); render(); },
  edit: d => {
    const it = C.ctx.items[d.id];
    if (it.bill) return sheet(billForm(it));
    if (it.plantId) return sheet(plantForm(S.plants.find(p => p.id === it.plantId)));
    sheet(itemForm(it));
  },
  'add-item': d => {
    const freq = { t: 'every', n: 1, unit: 'week' };
    sheet(itemForm({ section: d.s, owner: SECTION_OWNER[d.s] || 'peter', name: '', freq, pri: 3, mins: [10], done: [], ...(d.car ? { carId: d.car } : {}) }, true));
  },
  'delete-item': async d => {
    const it = C.ctx.items[d.id];
    if (!await ask(`Delete “${it.name}”?`, 'It disappears from every list. This cannot be undone.', 'Delete', true)) return;
    await remove('items', d.id); closeSheet(); render();
  },
  move: async d => {
    const it = C.ctx.items[d.id], list = S.items.filter(i => i.section === it.section && i.carId === it.carId && i.plantId === it.plantId);
    const j = list.indexOf(it) + +d.d, other = list[j];
    if (!other) return;
    [it.order, other.order] = [other.order, it.order];
    await upsert('items', it); await upsert('items', other);
    S.items.sort((a, b) => a.order - b.order); render();
  },
  'edit-bill': d => sheet(billForm(d.id && C.ctx.items[d.id])),
  'edit-plant': d => sheet(plantForm(d.id && S.plants.find(p => p.id === d.id))),
  'delete-plant': async d => {
    const pl = S.plants.find(p => p.id === d.id);
    if (!await ask(`Delete ${pl.name}?`, 'Its watering schedule and all its photos are deleted too.', 'Delete', true)) return;
    for (const id of [pl.waterId, pl.fertId]) await remove('items', id);
    for (const ph of (await DB.all('photos')).filter(x => x.plantId === pl.id)) await DB.del('photos', ph.id);
    await remove('plants', pl.id); closeSheet(); S.view = { name: 'section', s: 'plants' }; render();
  },
  'water-all': async (d, el) => {
    const due = S.items.filter(i => i.kind === 'water' && open(i)), before = C.bar, made = [];
    for (const it of due) { const c = { id: uid(), itemId: it.id, owner: it.owner, by: doer(it), action: 'done', ts: L.now(), day: C.today }; S.completions.push(c); await DB.put('completions', c); made.push(c); }
    chime(); render(); sparkle(el.getBoundingClientRect(), due[0]?.owner || 'kiara');
    toast({ text: `<b>Watered ${made.length} plants</b> 💧`, undo: async () => { for (const c of made) await DB.del('completions', c.id); S.completions = S.completions.filter(c => !made.includes(c)); } });
    celebrate(before, C.bar);
  },
  'edit-car': d => sheet(carForm(d.id && S.cars.find(c => c.id === d.id))),
  'delete-car': async d => {
    const car = S.cars.find(c => c.id === d.id);
    if (!await ask(`Delete ${car.name}?`, 'Its services and odometer history are deleted too.', 'Delete', true)) return;
    for (const it of S.items.filter(i => i.carId === car.id)) await remove('items', it.id);
    await remove('cars', car.id); closeSheet(); render();
  },
  odo: d => {
    const car = S.cars.find(c => c.id === d.id), last = L.latestMiles(car);
    sheet(`<form data-form="odo" data-id="${car.id}"><h2>Update odometer</h2><p class="hint">${esc(car.name)}${last != null ? ` · last ${last.toLocaleString()} mi` : ''}</p>
      ${field('Miles on the odometer now', `<input type="number" name="miles" required min="0" inputmode="numeric" class="huge" placeholder="e.g. ${last != null ? last + 250 : 120000}">`)}${formEnd()}</form>`);
    setTimeout(() => $('#sheet input')?.focus(), 50);
  },
  'edit-event': d => sheet(eventForm(d.id && S.events.find(e => e.id === d.id))),
  'edit-sched': d => sheet(schedForm(d.id && S.schedules.find(s => s.id === d.id))),
  'delete-event': async d => { await remove('events', d.id); closeSheet(); render(); },
  'delete-sched': async d => { await remove('schedules', d.id); closeSheet(); render(); },
  tab: d => { S.tab = d.t; render(); },
  'g-cart': async d => { const undo = snapGroceries(), g = S.groceries.find(x => x.id === d.id); g.inCart = !g.inCart; await upsert('groceries', g); render(); toast({ text: `<b>${g.inCart ? 'In the cart' : 'Back on the list'}</b> · ${esc(g.name)}`, undo, ms: 5000 }); },
  'g-usual': async d => { const g = S.groceries.find(x => x.id === d.id); if (g.onList) return; const undo = snapGroceries(); Object.assign(g, { onList: true, inCart: false }); await upsert('groceries', g); render(); toast({ text: `<b>Added to the list</b> · ${esc(g.name)}`, undo, ms: 5000 }); },
  'g-edit': d => { const g = S.groceries.find(x => x.id === d.id); sheet(`<form data-form="gedit" data-id="${g.id}"><h2>Edit item</h2>
      ${field('Name', `<input name="name" required value="${esc(g.name)}" autocomplete="off" placeholder="e.g. Oat milk">`)}
      <div class="form-actions"><button type="button" class="back-link" data-act="close">Cancel</button><button class="etm-btn">Save</button></div>
      <button type="button" class="back-link admin-danger wide-del" data-act="g-del" data-id="${g.id}">Delete from the list</button></form>`, 'menu'); },
  'g-del': async d => { closeSheet(); const undo = snapGroceries(), g = S.groceries.find(x => x.id === d.id); await remove('groceries', d.id); render(); toast({ text: `<b>Removed</b> · ${esc(g.name)}`, undo }); },
  'g-clear': async () => {
    const undo = snapGroceries();
    for (const g of S.groceries.filter(x => x.tab === S.tab && x.inCart)) {
      if (g.usual) { Object.assign(g, { onList: false, inCart: false, needBy: null }); await upsert('groceries', g); } else await remove('groceries', g.id);
    }
    render(); toast({ text: '<b>Cart cleared</b> — nice trip!', undo });
  },
  'rem-done': d => remDone(d.id),
  'rem-del': async d => { const r = S.reminders.find(x => x.id === d.id); await remove('reminders', d.id); render(); toast({ text: `<b>Reminder deleted</b> · ${esc(r.text)}`, ms: 6000, undo: () => upsert('reminders', r) }); },
  export: async () => {
    try {
      const data = await DB.exportAll(), file = new File([JSON.stringify(data)], `haight-family-backup-${C.today}.json`, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Haight Family backup' });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
      S.settings.lastBackup = L.now(); await saveSettings(); render(); toast({ text: '<b>Backup saved</b> 💾', ms: 4000 });
    } catch (e) { if (e.name !== 'AbortError') toast({ text: `<b>Backup failed:</b> ${esc(e.message)}`, ms: 6000 }); }
  },
  reset: async () => {
    if (!await ask('Reset everything?', 'This puts back the preloaded chores and deletes plants, photos, bills, lists and history.', 'Reset', true)) return;
    if (!await ask('Are you sure?', 'Last chance — export a backup first if you might want this data.', 'Yes, reset', true)) return;
    await resetData(); await load(); S.view = { name: 'home' }; render();
  },
};

// ---------- forms ----------
const num = (v, d = 0) => (v === '' || v == null || isNaN(+v) ? d : +v);
const FORMS = {
  async item(fd, form) {
    const it = form.dataset.id ? { ...C.ctx.items[form.dataset.id] } : { ...JSON.parse(form.dataset.new), id: uid(), created: C.today, order: Math.max(0, ...S.items.map(i => i.order)) + 1 };
    it.name = fd.get('name').trim();
    if (!it.name) return;
    it.owner = fd.get('owner'); it.pri = +fd.get('pri') || 3;
    it.mins = [num(fd.get('m0'), 10)];
    if (fd.has('fold')) it.foldMins = num(fd.get('fold'), 10);
    it.done = fd.get('done').split('\n').map(s => s.trim()).filter(Boolean);
    if (fd.has('ft')) {
      const ft = fd.get('ft'), n = Math.max(1, Math.round(num(fd.get('n'), 1))), f = it.freq;
      const same = ft === (f.t === 'every' ? f.unit : f.t) && (f.t !== 'every' || f.n === n);
      if (!same) it.freq = ft === 'daily' ? { t: 'daily' } : ft === 'learn' ? { t: 'learn' } : { t: 'every', n, unit: ft };
    }
    if (fd.has('due')) it.due = fd.get('due') || null; // a registration can stay "not set yet"
    if (fd.has('soft')) it.freq = { ...it.freq, soft: num(fd.get('soft'), it.freq.soft), hard: num(fd.get('hard'), it.freq.hard) };
    if (fd.has('pickupDay')) it.pickupDay = fd.get('pickupDay');
    await upsert('items', it); S.items.sort((a, b) => a.order - b.order); closeSheet(); render();
  },
  async bill(fd, form) {
    const old = form.dataset.id && C.ctx.items[form.dataset.id];
    const rec = fd.get('rec'), freq = rec === 'quarter' ? { t: 'every', n: 3, unit: 'month' } : rec === 'custom' ? { t: 'every', n: Math.max(1, num(fd.get('n'), 30)), unit: 'day' } : { t: 'every', n: 1, unit: rec };
    const b = {
      ...(old || { id: uid(), section: 'budget', owner: 'peter', pri: 3, mins: [15], done: ['Paid and confirmed'], group: 'bills', window: 7, bill: true, created: C.today, order: Math.max(0, ...S.items.map(i => i.order)) + 1 }),
      name: fd.get('name').trim(), amount: num(fd.get('amount')), due: fd.get('due'), freq, autopay: fd.get('autopay') === '1',
      method: fd.get('method').trim(), last4: fd.get('last4').replace(/\D/g, '').slice(0, 4), // never store more than 4 digits
    };
    if (!b.name || !b.due) return;
    await upsert('items', b); closeSheet(); await runAutopay(); render();
  },
  async plant(fd, form) {
    const old = form.dataset.id && S.plants.find(p => p.id === form.dataset.id);
    const pl = { ...(old || { id: uid(), waterId: uid(), fertId: uid() }) };
    for (const k of ['name', 'potDia', 'potDepth', 'waterAmt', 'sun', 'sunNote', 'location', 'notes']) pl[k] = (fd.get(k) || '').trim();
    if (!pl.name) return;
    const owner = fd.get('owner'), order = Math.max(0, ...S.items.map(i => i.order)) + 1;
    const mk = (id, nm, freq, extra) => ({ ...(C.ctx.items[id] || { id, created: C.today, order, done: [], pri: 3, mins: [5] }), section: 'plants', owner, plantId: pl.id, name: nm, ...extra, freq: C.ctx.items[id]?.freq.n === freq.n && C.ctx.items[id]?.freq.unit === freq.unit ? C.ctx.items[id].freq : freq });
    await upsert('items', mk(pl.waterId, `Water ${pl.name}`, { t: 'every', n: Math.max(1, num(fd.get('waterN'), 7)), unit: 'day' }, { kind: 'water', group: 'water', done: [`${pl.waterAmt || 'Water'} given`, 'Soil damp, not soggy'] }));
    await upsert('items', mk(pl.fertId, `Fertilize ${pl.name}`, { t: 'every', n: Math.max(1, num(fd.get('fertN'), 4)), unit: 'week' }, { kind: 'fert' }));
    await upsert('plants', pl); closeSheet(); render();
  },
  async car(fd, form) {
    const old = form.dataset.id && S.cars.find(c => c.id === form.dataset.id);
    const car = { ...(old || { id: uid(), added: Date.now(), odo: [] }), name: fd.get('name').trim(), nick: fd.get('nick').trim(), style: fd.get('style'), body: fd.get('body'), trim: fd.get('trim') };
    if (!car.name) return;
    if (!old) {
      let order = Math.max(0, ...S.items.map(i => i.order)) + 1;
      const add = (section, owner, nm, freq, pri, mins, done = [], extra = {}) => { const it = { id: uid(), section, owner, name: nm, freq, pri, mins, done, order: order++, created: C.today, ...extra }; S.items.push(it); DB.put('items', it); return it; };
      carServices(car, add, fd.get('regDue') || null);
    }
    await upsert('cars', car); closeSheet(); render();
  },
  async odo(fd, form) {
    const car = S.cars.find(c => c.id === form.dataset.id), miles = Math.round(num(fd.get('miles'), -1)), last = L.latestMiles(car);
    if (miles < 0) return;
    if (last != null && miles < last && !await ask('Lower than last time?', `Last reading was ${last.toLocaleString()} mi. Save ${miles.toLocaleString()} anyway?`, 'Save')) return;
    car.odo = [...car.odo, { day: C.today, miles, ts: L.now() }];
    await upsert('cars', car); closeSheet(); render(); toast({ text: `<b>Odometer saved</b> · ${miles.toLocaleString()} mi`, ms: 4000 });
  },
  async gedit(fd, form) { const g = S.groceries.find(x => x.id === form.dataset.id), nm = fd.get('name').trim(); if (!g || !nm) return; g.name = nm; await upsert('groceries', g); closeSheet(); render(); },
  async quick(fd, form) { // "milk, eggs" adds two; the box stays ready for more
    const names = fd.get('name').split(',').map(x => x.trim()).filter(Boolean);
    if (!names.length) return;
    for (const nm of names) await upsert('groceries', { id: uid(), tab: fd.get('tab') || S.tab, name: nm, usual: null, onList: true, inCart: false, needBy: null });
    chime();
    if (!$('#sheet').hidden) { // quick-add pop-up: keep it open
      render(); // counts behind the pop-up stay current
      form.querySelector('input[name=name]').value = ''; form.querySelector('input[name=name]').focus();
      const line = $('#added-line'); line.textContent = `✓ Added: ${[...(line.dataset.list ? line.dataset.list.split('|') : []), ...names].join(', ')}`; line.dataset.list = [...(line.dataset.list ? line.dataset.list.split('|') : []), ...names].join('|');
      return;
    }
    render(); $('form[data-form="quick"] input[name="name"]')?.focus();
  },
  async usual(fd, form) {
    const nm = fd.get('name').trim();
    if (!nm) return;
    await upsert('groceries', { id: uid(), tab: S.tab, name: nm, usual: form.dataset.kind, onList: false, inCart: false, needBy: null });
    render();
  },
  async note(fd, form) {
    const text = fd.get('text').trim(), from = fd.get('from') || 'peter';
    if (!text) return;
    await upsert('notes', { id: uid(), text, from, ts: L.now(), seen: false, pinned: false, done: null });
    S.settings.lastFrom = from; await saveSettings();
    form.reset?.(); closeSheet(); render(); chime();
    toast({ text: `<b>Note posted</b> · it's on the home screen`, ms: 3500 });
  },
  async reminder(fd) {
    const text = fd.get('text').trim();
    if (!text) return;
    await upsert('reminders', { id: uid(), text, date: fd.get('date') || null, time: fd.get('time') || null, person: fd.get('person') || null, done: null, created: L.now() });
    const inSheet = !$('#sheet').hidden; closeSheet(); render();
    if (inSheet) toast({ text: `<b>Reminder added</b> · ${esc(text)}`, ms: 3500 });
  },
  async event(fd, form) {
    await upsert('events', { id: form.dataset.id || uid(), title: fd.get('title').trim(), date: fd.get('date'), time: fd.get('time') || '', person: fd.get('person'), yearly: fd.get('yearly') === '1', source: 'manual' });
    closeSheet(); render();
  },
  async sched(fd, form) {
    const days = fd.getAll('days').map(Number);
    if (!days.length) return;
    await upsert('schedules', { id: form.dataset.id || uid(), person: fd.get('person'), kind: fd.get('kind'), days, start: fd.get('start'), end: fd.get('end'), source: 'manual' });
    closeSheet(); render();
  },
};

// ---------- photos ----------
async function shrink(file) {
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url;
  await img.decode();
  const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement('canvas');
  cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  URL.revokeObjectURL(url);
  return new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('Could not read that photo'))), 'image/jpeg', 0.8));
}
async function loadPhotos() {
  const id = S.view.id, box = $('#photos');
  S.photoURLs.forEach(URL.revokeObjectURL); S.photoURLs = [];
  const list = (await DB.all('photos')).filter(p => p.plantId === id).sort((a, b) => a.takenAt - b.takenAt);
  if (!box || S.view.id !== id) return;
  box.innerHTML = list.length ? list.map(p => {
    const u = URL.createObjectURL(p.blob); S.photoURLs.push(u);
    return `<figure><img src="${u}" alt="Photo from ${new Date(p.takenAt).toLocaleDateString()}"><figcaption>${new Date(p.takenAt).toLocaleDateString('en-US', { timeZone: L.TZ, month: 'short', day: 'numeric', year: 'numeric' })}</figcaption>
      ${S.edit ? `<button class="photo-del" data-act="photo-del" data-id="${p.id}" aria-label="Delete photo">✕</button>` : ''}</figure>`;
  }).join('') : '<p class="empty">No photos yet — add one to start the growth timeline.</p>';
  box.scrollLeft = box.scrollWidth;
}
ACTS['photo-del'] = async d => { if (await ask('Delete this photo?', 'It is removed from the growth timeline.', 'Delete', true)) { await DB.del('photos', d.id); loadPhotos(); } };

// ---------- clock, dim, autopay ----------
async function runAutopay() {
  for (const { item, days, next } of L.autopays(S.items, L.dayKey())) {
    for (const day of days) { const c = { id: uid(), itemId: item.id, owner: item.owner, by: item.owner, action: 'autopaid', ts: L.now(), day, amount: +item.amount || 0 }; S.completions.push(c); await DB.put('completions', c); }
    item.due = next; await upsert('items', item);
  }
}
// Once a day: a copy of everything (except photos) kept on the iPad, restorable from Settings. The day before's copy is kept too.
async function listSafety() {
  const box = $('#safety-list');
  if (!box) return;
  const copies = (await Promise.all(['safety-daily', 'safety-previous', 'safety-before-update'].map(id => DB.get('kv', id)))).filter(Boolean);
  const label = { 'safety-daily': "Today's copy", 'safety-previous': 'The copy before that', 'safety-before-update': 'Before the last data update' };
  box.innerHTML = copies.length ? copies.map(c => `<div class="safety-row"><span><b>${label[c.id]}</b><small>${new Date(c.at).toLocaleString()}</small></span><button class="back-link" data-act="safety-restore" data-id="${c.id}">Restore</button></div>`).join('') : '<small>The first copy is made within a minute.</small>';
}
async function dailySafetyCopy() {
  const today = L.dayKey();
  if (S.settings.lastSafety === today) return;
  try {
    const prev = await DB.get('kv', 'safety-daily');
    if (prev) await DB.put('kv', { ...prev, id: 'safety-previous' });
    await DB.put('kv', { ...(await DB.snapshot()), id: 'safety-daily' });
    S.settings.lastSafety = today; await saveSettings();
  } catch { /* try again next minute */ }
}
async function tick() {
  await runAutopay();
  await dailySafetyCopy();
  keepAwake();
  if (!busy()) render(); else { derive(); if (S.dimmed) renderDim(); }
}
function scheduleTick() { setTimeout(() => { tick(); scheduleTick(); }, 60000 - (L.now() % 60000) + 50); }

// ---------- resting screen ----------
// A sun (day) or moon (night, with stars) glides along an arc across the top through the day; it moves a little every
// minute with a 60 s transition, so it is always slowly travelling. Below: clock, newest note, coming up, progress.
const STARS = Array.from({ length: 34 }, (_, i) => [((i * 137.5) % 100).toFixed(1), ((i * 61.8) % 92 + 4).toFixed(1), (i % 3) + 1, ((i * 0.37) % 4).toFixed(2)]);
function skyHTML() {
  const t = new Date(L.now()), h = +fmtHour.format(t) + t.getMinutes() / 60, day = h >= 6 && h < 20;
  const f = day ? (h - 6) / 14 : ((h + 24 - 20) % 24) / 10; // 0 at rise, 1 at set
  const P = (u, a, c, e) => (1 - u) ** 2 * a + 2 * (1 - u) * u * c + u ** 2 * e;
  const x = P(f, 40, 500, 960) / 10, y = P(f, 280, -60, 280) / 3;
  const tint = !day ? 'night' : h < 8 ? 'dawn' : h >= 17.5 ? 'dusk' : 'day';
  return `<div class="sky-tint ${tint}"></div>${day ? '<i class="cloud c1"></i><i class="cloud c2"></i><i class="cloud c3"></i>' : '<i class="shoot"></i>'}${day ? '' : STARS.map(([sx, sy, r, d]) => `<i class="star" style="left:${sx}%;top:${sy}%;width:${r}px;height:${r}px;animation-delay:${d}s"></i>`).join('')}
    <svg class="sky-arc" viewBox="0 0 1000 300" preserveAspectRatio="none"><path d="M40 280Q500-60 960 280" vector-effect="non-scaling-stroke"/></svg>
    <div class="orb ${day ? 'sun' : 'moon'}" style="left:${x}%;top:${y}%"></div>`;
}
function renderDim() {
  const urgent = S.items.filter(i => open(i) && (C.st[i.id].pri <= 2 || C.st[i.id].flagged || C.st[i.id].daysLeft < 0)).sort((a, b) => C.st[a.id].pri - C.st[b.id].pri).slice(0, 5);
  const b = C.bar, note = openNotes()[0], soon = upcoming(3);
  const todo = Object.fromEntries(L.CADENCES.map(([k]) => [k, S.items.filter(i => !i.autopay && L.cadence(i, C.st[i.id]) === k && L.homeState(i, C.st[i.id]) === 'ready').length]));
  $('#dim').style.setProperty('--dim', S.settings.dimLevel);
  const sky = $('#dim .sky');
  if (!sky.firstChild || sky.dataset.tint !== skyHTML().match(/sky-tint (\w+)/)[1]) { sky.innerHTML = skyHTML(); sky.dataset.tint = sky.querySelector('.sky-tint').classList[1]; }
  else { const n = document.createElement('div'); n.innerHTML = skyHTML(); const o = n.querySelector('.orb'); Object.assign(sky.querySelector('.orb').style, { left: o.style.left, top: o.style.top }); } // glide, don't jump
  $('#dim .dim-inner').innerHTML = `<div class="dim-clock">${fmtClock.format(L.now())}</div><div class="dim-date">${fmtLong.format(L.now())} · ${greeting()}</div>${weatherLine('dim-weather')}
    ${note || soon.length ? `<div class="dim-row">
      ${note ? `<div class="dim-note" style="--pc:${color(note.from)}"><p>${esc(note.text)}</p><small>— ${esc(name(note.from))}, ${ago(note.ts)}</small></div>` : ''}
      ${soon.length ? `<div class="dim-soon"><b>Coming up</b>${soon.map(x => `<span><i>${dayWord(x.day)}${x.time ? ' ' + fmt12(x.time) : ''}</i> ${esc(x.text)}</span>`).join('')}</div>` : ''}</div>` : ''}
    <div class="dim-bar">${L.CADENCES.filter(([k]) => C.cbar[k].tot > 0).map(([k]) => `<span class="bseg seg-${k}" style="flex:${C.cbar[k].tot}"><i class="bfill" style="width:${pct(C.cbar[k].pct)}"></i></span>`).join('')}</div>
    <div class="dim-pct">Overall Home Organization · ${pct(C.cbar.all)} <small>To do: ${todo.daily} daily · ${todo.weekly} weekly · ${todo.monthly} monthly</small></div>
    <div class="dim-alerts">${urgent.map(i => `<span><i style="background:var(--pri${C.st[i.id].pri});box-shadow:0 0 14px var(--pri${C.st[i.id].pri})"></i>${esc(i.name)}</span>`).join('')}</div>`;
}
let dimTimer;
function wake() { clearTimeout(dimTimer); dimTimer = setTimeout(dim, S.settings.dimSecs * 1000); }
function dim() {
  if (busy() && document.activeElement?.matches('input,textarea')) return wake(); // never dim mid-typing
  closeSheet(); $('#modal').hidden = true; S.toast = null; renderToast();
  S.dimmed = true; document.body.classList.add('dimmed'); $('#dim').hidden = false; themeColor();
  S.view = { name: 'home' }; S.filter = null; S.edit = false; render(); scrollTo(0, 0);
  if (S.updateReady) applyUpdate();
}
function undim() { S.dimmed = false; document.body.classList.remove('dimmed'); $('#dim').hidden = true; themeColor(); wake(); }
const themeColor = () => { $('meta[name=theme-color]').content = S.dimmed ? '#12070F' : '#FFF6F9'; };
// Background drift, stepped 10 times a second instead of 60: the soft shapes move a few pixels per step, which still reads
// as slow motion, and the iPad's graphics chip sleeps between steps. Loop lengths are in seconds; --bg-speed scales them.
const DRIFT = [[24, 16, 46, 0], [-26, -14, 62, 1], [-30, 18, 78, 2], [16, 26, 70, 3]]; // x vw, y vh, seconds, phase
function drift() {
  if (reduced() || document.visibilityState !== 'visible') return;
  const t = performance.now() / 1000 / S.bgSpeed, w = 2 * Math.PI;
  document.querySelectorAll('.bg i').forEach((el, i) => {
    const [x, y, p, f] = DRIFT[i];
    el.style.transform = `translate(${(x * Math.sin(w * t / p + f)).toFixed(2)}vw,${(y * Math.sin(w * t / (p * 1.3) + f)).toFixed(2)}vh) scale(${(1 + 0.1 * Math.sin(w * t / (p * 0.8) + f)).toFixed(3)})`;
  });
  document.querySelectorAll('.wave').forEach((el, i) => { const f = (t / [96, 150][i]) % 1; el.style.transform = `translateX(${(i ? -50 * (1 - f) : -50 * f).toFixed(3)}%)`; });
}
function burnShift() {
  const el = $('#dim .dim-inner');
  if (el) el.style.transform = S.settings.burnIn ? `translate(${Math.round((Math.random() - 0.5) * 40)}px,${Math.round((Math.random() - 0.5) * 30)}px)` : '';
}

// ---------- updates, wake lock ----------
// The ?t= makes GitHub's servers and the iPad skip their caches, so a check is always current.
async function fetchInfo() { try { return await (await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' })).json(); } catch { return {}; } }
// True when GitHub already has a newer commit than the running version (pushed, still publishing — about a minute).
async function publishing() {
  const m = /^(\d{4})\.(\d\d)\.(\d\d)-(\d\d)(\d\d)(\d\d)$/.exec(S.version || '');
  if (!m) return false;
  try {
    const c = await (await fetch('https://api.github.com/repos/etmcbusiness/haight-family-app/commits/main', { cache: 'no-store' })).json();
    return Date.parse(c.commit.committer.date) - Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6]) > 60e3;
  } catch { return false; }
}
const fetchVersion = async () => (await fetchInfo()).version ?? null;
async function applyUpdate() {
  try { await Promise.all((await caches.keys()).map(k => caches.delete(k))); } catch { /* reload anyway */ }
  location.reload();
}
let lock;
const fmtHM = new Intl.DateTimeFormat('en-GB', { timeZone: L.TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function isNight() {
  const { sleepNight, sleepFrom: a, sleepTo: b } = S.settings, t = fmtHM.format(L.now());
  return !!sleepNight && (a < b ? t >= a && t < b : t >= a || t < b);
}
// At night the app lets go of the screen so iPad Auto-Lock can turn it off (the backlight is most of the battery use).
async function keepAwake() {
  if (isNight()) { lock?.release(); lock = null; return; }
  if (document.visibilityState !== 'visible' || lock) return; try { lock = await navigator.wakeLock?.request('screen'); lock?.addEventListener('release', () => { lock = null; }); } catch { lock = null; } }

// ---------- events ----------
let press, pressed = false, pressAt;
function wire() {
  document.addEventListener('pointerdown', e => {
    if (!S.dimmed) wake();
    keepAwake();
    const m = e.target.closest('.row-main[data-act="tap"]');
    pressed = false;
    if (!m) return;
    pressAt = [e.clientX, e.clientY];
    press = setTimeout(() => { pressed = true; navigator.vibrate?.(10); openMenu(m.dataset.id); }, 550);
  }, true);
  const cancel = () => clearTimeout(press);
  document.addEventListener('pointerup', cancel, true);
  document.addEventListener('pointercancel', cancel, true);
  document.addEventListener('pointermove', e => { if (pressAt && Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]) > 12) cancel(); }, true);
  document.addEventListener('contextmenu', e => e.target.closest('.row-main') && e.preventDefault());
  document.addEventListener('click', e => {
    if (pressed) { pressed = false; e.preventDefault(); return; }
    const el = e.target.closest('[data-act]');
    if (el && !el.disabled) ACTS[el.dataset.act]?.(el.dataset, el, e);
  });
  // Tapping anywhere that isn't a text box (or a control) hides the keyboard — without submitting anything.
  document.addEventListener('pointerdown', e => {
    const a = document.activeElement;
    S.wasTyping = !!a?.matches('input:not([type=checkbox]):not([type=radio]), textarea');
    if (S.wasTyping && !e.target.closest('input, textarea, select, label, button')) a.blur();
  }, true);
  document.addEventListener('submit', e => { e.preventDefault(); FORMS[e.target.dataset.form]?.(new FormData(e.target), e.target); });
  document.addEventListener('input', e => {
    if (e.target.matches('[data-digits]')) e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
    const k = e.target.dataset.set; // live colour preview while the picker is open
    if (k?.startsWith('color:')) { S.settings.people[k.slice(6)].color = e.target.value; document.documentElement.style.setProperty('--' + k.slice(6), e.target.value); }
  });
  document.addEventListener('change', async e => {
    const t = e.target, k = t.dataset.set;
    if (k) {
      const s = S.settings, v = t.type === 'checkbox' ? t.checked : t.value;
      if (k.startsWith('name:')) s.people[k.slice(5)].name = v.trim() || s.people[k.slice(5)].name;
      else if (k.startsWith('color:')) s.people[k.slice(6)].color = v;
      else if (k.startsWith('w:')) s.weights[k.slice(2)] = Math.max(0, num(v, 1));
      else if (k === 'dimSecs') s.dimSecs = Math.min(3600, Math.max(10, num(v, 60)));
      else s[k] = k === 'dimLevel' ? +v : v;
      await saveSettings(); wake();
      if (t.type !== 'color') { t.blur(); render(); } // re-rendering would close the colour picker; it stays open until tapped away
    }
    if (t.dataset.photo && t.files[0]) {
      try { await DB.put('photos', { id: uid(), plantId: t.dataset.photo, takenAt: L.now(), blob: await shrink(t.files[0]) }); loadPhotos(); toast({ text: '<b>Photo added</b> 🌱', ms: 3000 }); }
      catch (err) { toast({ text: `<b>Could not save photo:</b> ${esc(err.message)}`, ms: 6000 }); }
    }
    if (t.matches('[data-import]') && t.files[0]) {
      try {
        const data = JSON.parse(await t.files[0].text());
        if (!await ask('Restore this backup?', `Everything on this iPad is replaced with the backup from ${data.exportedAt ? new Date(data.exportedAt).toLocaleString() : 'that file'}.`, 'Restore', true)) return;
        await DB.importAll(data); await load(); S.view = { name: 'home' }; render(); toast({ text: '<b>Backup restored</b> ✓', ms: 5000 });
      } catch (err) { toast({ text: `<b>Could not import:</b> ${esc(err.message)}`, ms: 7000 }); }
      t.value = '';
    }
  });
  // swipe between months in the day picker
  let sx = null;
  document.addEventListener('pointerdown', e => { if (e.target.closest('[data-swipe]')) sx = e.clientX; });
  document.addEventListener('pointerup', e => {
    const g = e.target.closest('[data-swipe]');
    if (sx == null || !g) return void (sx = null);
    const dx = e.clientX - sx; sx = null;
    if (Math.abs(dx) > 50) { pressed = true; picker(g.dataset.swipe, L.addMonths(g.dataset.m + '-01', dx < 0 ? 1 : -1).slice(0, 7)); setTimeout(() => { pressed = false; }, 400); }
  });
  // Pull down from the top of any screen to fetch the latest version (clears the offline copy and reloads).
  // Touch events, not pointer events: iPadOS cancels pointer events once it starts its own scroll/bounce.
  const pullEl = Object.assign(document.createElement('div'), { id: 'pull', role: 'status' });
  document.body.append(pullEl);
  let pull = null;
  const PULL_AT = 70, pullShow = d => { pullEl.style.transform = `translate(-50%, ${Math.round(d - 64)}px)`; pullEl.style.opacity = Math.min(1, d / 40); };
  document.addEventListener('touchstart', e => {
    pull = null;
    if (S.dimmed || e.touches.length > 1 || scrollY > 0 || !$('#sheet').hidden || !$('#modal').hidden) return;
    const box = e.target.closest('.col-list, .photos, .cal-grid');
    if (box && box.scrollTop > 0) return;
    pull = { y: e.touches[0].clientY, d: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!pull) return;
    pull.d = Math.min(120, Math.max(0, e.touches[0].clientY - pull.y) * 0.5);
    pullEl.textContent = pull.d >= PULL_AT ? '↻ Let go to update' : '↓ Pull to update';
    pullShow(pull.d);
  }, { passive: true });
  async function checkNow() {
    const update = () => { pullEl.textContent = 'Updating…'; applyUpdate(); };
    const v = await fetchVersion();
    if (!v) { pullEl.textContent = 'Offline, try again later'; return setTimeout(() => pullShow(0), 1800); } // never clear the offline copy without a connection
    if (v !== S.version) return update();
    if (await publishing()) { // pushed but not live yet: wait for it (up to 3 minutes) instead of saying "up to date"
      for (let s = 0; s < 180; s += 5) {
        pullEl.textContent = `New update publishing… ${s}s`;
        await new Promise(r => setTimeout(r, 5000));
        const n = await fetchVersion();
        if (n && n !== S.version) return update();
      }
    }
    pullEl.textContent = '✓ Already up to date';
    setTimeout(() => pullShow(0), 1800);
  }
  const pullEnd = () => {
    if (!pull) return;
    const go = pull.d >= PULL_AT; pull = null;
    if (!go) return pullShow(0);
    pullEl.textContent = 'Checking GitHub…'; pullShow(PULL_AT);
    checkNow();
  };
  document.addEventListener('touchend', pullEnd);
  // Swipe a task left to show Skip / Needs it behind it; swipe back or tap elsewhere to close.
  const SW = 152; let sw = null, openRow = null;
  const setRow = (row, x, anim) => { const m = row.querySelector('.row-main'); m.style.transition = anim ? '' : 'none'; m.style.transform = x ? `translateX(${x}px)` : ''; };
  const closeRow = () => { if (openRow) { setRow(openRow, 0, true); openRow.classList.remove('swiped'); openRow = null; } };
  document.addEventListener('touchstart', e => {
    const row = e.target.closest('.row');
    if (openRow && openRow !== row) closeRow();
    sw = row?.querySelector('.row-swipe') && !e.target.closest('.row-swipe') ? { row, x: e.touches[0].clientX, y: e.touches[0].clientY, base: row === openRow ? -SW : 0, t: 0, axis: null } : null;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!sw) return;
    const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
    if (!sw.axis && Math.hypot(dx, dy) > 8) sw.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (sw.axis !== 'x') return;
    if (pull) { pull = null; pullShow(0); } // sideways: not a pull-to-update
    sw.t = Math.max(-SW - 24, Math.min(0, sw.base + dx));
    sw.row.classList.add('swiping'); setRow(sw.row, sw.t, false);
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (!sw) return;
    if (sw.axis === 'x') {
      pressed = true; setTimeout(() => { pressed = false; }, 350); // the swipe is not a tap
      const open = sw.t < -SW / 2;
      sw.row.classList.remove('swiping'); sw.row.classList.toggle('swiped', open); setRow(sw.row, open ? -SW : 0, true);
      openRow = open ? sw.row : null;
    }
    sw = null;
  });
  document.addEventListener('touchcancel', pullEnd);
  $('#dim').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); undim(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { keepAwake(); tick(); } });
}

// ---------- start ----------
async function start() {
  const q = new URLSearchParams(location.search).get('now');
  if (q) L.setNow(Date.parse(q)); // test hook: run the app at a fake time
  await DB.open();
  await load();
  navigator.storage?.persist?.();
  const info = await fetchInfo();
  S.version = info.version ?? null; S.note = info.note ?? '';
  let seen = null; try { seen = localStorage.getItem('hf-version'); if (S.version) localStorage.setItem('hf-version', S.version); } catch { /* private mode */ }
  if (seen && S.version && seen !== S.version) setTimeout(() => toast({ text: `<b>✨ Updated</b>${S.note ? ' · ' + esc(S.note) : ''}`, ms: 10000 }), 800);
  await runAutopay();
  wire();
  render();
  wake();
  keepAwake();
  scheduleTick();
  dailySafetyCopy();
  setInterval(async () => {
    const v = await fetchVersion();
    if (!v) return;
    if (!S.version) S.version = v;
    else if (v !== S.version) { S.updateReady = true; if (S.dimmed) applyUpdate(); }
  }, 10 * 60e3);
  setInterval(() => S.dimmed && burnShift(), 3 * 60e3);
  S.bgSpeed = +getComputedStyle(document.documentElement).getPropertyValue('--bg-speed') || 1;
  drift(); setInterval(drift, 100);
  try { S.wx = JSON.parse(localStorage.getItem('hf-wx')); } catch { /* none yet */ }
  loadWeather(); setInterval(loadWeather, 30 * 60e3); // weather every 30 minutes // 10 steps a second: smooth at this slow speed, still light on the battery
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  window.__hf = { S, tick, setNow: L.setNow, dim, undim, render }; // test harness handle
}
start().catch(e => { document.body.innerHTML = `<p style="padding:40px;font:20px sans-serif">Something went wrong starting the app: ${esc(e.message)}</p>`; console.error(e); });
