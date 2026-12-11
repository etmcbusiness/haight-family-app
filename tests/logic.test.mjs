// Fake-clock harness for the house rules. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { seedData } from '../js/seed.js';

const at = iso => L.setNow(Date.parse(iso)); // Chicago is UTC-6 in winter
const C = (item, action, day, extra = {}) => ({ id: Math.random() + '', itemId: item.id, action, day, ts: 0, by: item.owner, ...extra });

function world(today, comps = [], extra = {}) {
  const { items, cars } = seedData('2026-12-01');
  const byItem = {};
  for (const c of comps(items)) (byItem[c.itemId] ||= []).push(c);
  const ctx = { today, byItem, items: Object.fromEntries(items.map(i => [i.id, i])), cars: Object.fromEntries(cars.map(c => [c.id, c])), ...extra };
  const st = Object.fromEntries(items.map(i => [i.id, L.status(i, ctx)]));
  return { items, cars, st, ctx, find: n => items.find(i => i.name === n) };
}

test('Chicago day boundaries and Monday weeks', () => {
  at('2026-12-08T05:59:00Z'); assert.equal(L.dayKey(), '2026-12-07'); // 11:59 pm Chicago
  at('2026-12-08T06:00:00Z'); assert.equal(L.dayKey(), '2026-12-08'); // midnight rollover
  assert.equal(L.weekStart('2026-12-13'), '2026-12-07'); // Sunday belongs to the week that started Monday
  assert.equal(L.weekStart('2026-12-14'), '2026-12-14');
  assert.equal(L.addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(L.addMonths('2027-07-01', -1), '2027-06-01');
});

// every non-daily chore done the day before, so only the daily chores are due on Dec 1
const settled = items => items.filter(i => i.freq.t !== 'daily').map(i => C(i, 'done', '2026-11-30'));

test('daily items roll over at midnight while the app stays open', () => {
  const comps = items => [C(items[0], 'done', '2026-12-07')];
  const a = world('2026-12-07', comps), b = world('2026-12-08', comps);
  const sink = 'Clear the sink & load dishwasher';
  assert.equal(a.st[a.find(sink).id].complete, true);
  assert.equal(b.st[b.find(sink).id].complete, false);
  assert.equal(b.st[b.find(sink).id].due, true);
});

test('bar weights, Still good counts, Needs it does not, skipped drops out', () => {
  const w = world('2026-12-01', settled);
  const peter = w.items.filter(i => i.owner === 'peter' && w.st[i.id].counts).map(i => i.name).sort();
  // day one: Peter's daily items only (kitchen x3 + weights)
  assert.deepEqual(peter, ['Clear the sink & load dishwasher', 'Put weights away', 'Unload dishwasher', 'Wipe counters & stove']);
  const total = 8 + 8 + 3 + 1;
  const run = acts => { const x = world('2026-12-01', items => [...settled(items), ...acts.map(([n, a, e]) => C(items.find(i => i.name === n), a, '2026-12-01', e))]); return L.bar(x.items, x.st); };
  assert.equal(run([['Clear the sink & load dishwasher', 'done']]).peter.pct, 8 / total);
  assert.equal(run([['Unload dishwasher', 'stillGood']]).peter.pct, 8 / total);
  assert.equal(run([['Unload dishwasher', 'needsIt']]).peter.pct, 0);
  const skipped = run([['Clear the sink & load dishwasher', 'skip', { until: '2026-12-03' }]]);
  assert.equal(skipped.peter.pct, 0); // still 0 done, but total shrank:
  const x = world('2026-12-01', items => [...settled(items), C(items.find(i => i.name === 'Clear the sink & load dishwasher'), 'skip', '2026-12-01', { until: '2026-12-03' }), C(items.find(i => i.name === 'Unload dishwasher'), 'done', '2026-12-01')]);
  assert.equal(L.bar(x.items, x.st).peter.pct, 8 / (total - 8));
  // Peter doing Kiyara's item fills Kiyara's half
  const k = world('2026-12-01', items => [...settled(items), { ...C(items.find(i => i.name === 'Pick up / straighten'), 'done', '2026-12-01'), by: 'peter' }]);
  const kb = L.bar(k.items, k.st);
  assert.ok(kb.kiara.pct > 0); assert.equal(kb.peter.pct, 0);
  // minutes: range uses midpoint
  assert.equal(L.bar(w.items, w.st).peter.mins, 20); // sink 5 + unload 5 + counters 5 + weights 5
});

test('Bedding basket fills exactly 1/14 per day; garage tasks are plain weekly tasks', () => {
  for (const d of [0, 1, 7, 13, 14]) {
    const w = world(L.addDays('2026-12-01', d), items => [C(items.find(i => i.name === 'Bedding'), 'done', '2026-12-01')]);
    assert.equal(w.st[w.find('Bedding').id].meter, Math.min(1, d / 14));
  }
  const w14 = world('2026-12-15', items => [C(items.find(i => i.name === 'Bedding'), 'done', '2026-12-01')]);
  assert.equal(w14.st[w14.find('Bedding').id].due, true);
  // garage: due a week after it was last done, no Monday reset, no Friday pulse
  const g = items => [C(items.find(i => i.name === 'Keep the garage clean and organized'), 'done', '2026-12-09')];
  const garage = (day, n = 'Keep the garage clean and organized') => { const w = world(day, g); return w.st[w.find(n).id]; };
  assert.equal(garage('2026-12-14').due, false); // Monday: still done
  assert.equal(garage('2026-12-16').due, true); // a week after
  assert.equal(garage('2026-12-02', 'Look for items to remove and minimize').due, true); // never done: to do now
});

test('migration 2 turns old "resets every Monday" items into weekly tasks', async () => {
  const { migrate } = await import('../js/db.js').catch(() => ({}));
  if (!migrate) return; // db.js touches indexedDB only when opened; import works in Node
  const data = { settings: { schemaVersion: 1 }, items: [{ freq: { t: 'weeklist' } }, { freq: { t: 'daily' } }] };
  migrate(data);
  assert.deepEqual(data.items.slice(0, 2).map(i => i.freq), [{ t: 'every', n: 1, unit: 'week' }, { t: 'daily' }]);
  assert.equal(data.settings.schemaVersion, 8);
});

test('learning baskets learn from real washes', () => {
  const w0 = world('2026-12-05', items => [C(items.find(i => i.name === 'Whites'), 'done', '2026-12-01')]);
  assert.equal(w0.st[w0.find('Whites').id].learning, true);
  const days = ['2026-12-01', '2026-12-05', '2026-12-09'];
  const w = world('2026-12-11', items => days.map(d => C(items.find(i => i.name === 'Whites'), 'done', d)));
  const s = w.st[w.find('Whites').id];
  assert.equal(s.learned, 4); assert.equal(s.meter, 0.5); assert.equal(s.due, false);
  const nudged = world('2026-12-13', items => [...days.map(d => C(items.find(i => i.name === 'Whites'), 'done', d)), C(items.find(i => i.name === 'Whites'), 'stillGood', '2026-12-13')]);
  assert.ok(nudged.st[nudged.find('Whites').id].learned > 4);
});

test('month rollover, mileage, registration and inspection', () => {
  const w = world('2027-06-01', () => []);
  assert.equal(w.st[w.find('Registration renewal').id].due, true); // within 30 days of July 1
  assert.equal(w.st[w.find('Inspection').id].dueDay, '2027-06-01');
  w.cars[0].odo.push({ day: '2026-12-01', miles: 100000 }, { day: '2027-01-01', miles: 103100 });
  const s = L.status(w.find('Oil change'), w.ctx);
  assert.equal(s.due, true); assert.equal(s.pri, 3); assert.equal(s.label, '1,900 mi left');
  w.cars[0].odo.push({ day: '2027-02-01', miles: 105000 });
  assert.equal(L.status(w.find('Oil change'), w.ctx).pri, 1);
  assert.equal(L.status(w.find('Tire rotation'), w.ctx).due, false);
  const dc = items => [C(items.find(i => i.name === 'Deep clean (dust, under cushions, surfaces)'), 'done', '2026-12-01')];
  const dec = world('2026-12-31', dc); assert.equal(dec.st[dec.find('Deep clean (dust, under cushions, surfaces)').id].due, false);
  const jan = world('2027-01-01', dc);
  assert.equal(jan.st[jan.find('Deep clean (dust, under cushions, surfaces)').id].due, true);
});

test('autopay bills pay themselves on the due day, catching up', () => {
  const bill = { id: 'b', bill: true, autopay: true, due: '2026-12-15', freq: { t: 'every', n: 1, unit: 'month' } };
  assert.equal(L.autopays([bill], '2026-12-14').length, 0);
  const [a] = L.autopays([bill], '2027-02-20');
  assert.deepEqual(a.days, ['2026-12-15', '2027-01-15', '2027-02-15']); assert.equal(a.next, '2027-03-15');
  const manual = { id: 'm', bill: true, pri: 3, owner: 'peter', mins: [15], group: 'bills', due: '2026-12-10', freq: { t: 'every', n: 1, unit: 'month' }, window: 7 };
  const st = d => L.status(manual, { today: d, byItem: {}, items: {}, cars: {} });
  assert.equal(st('2026-12-02').due, false); assert.equal(st('2026-12-03').pri, 3); assert.equal(st('2026-12-08').pri, 1);
});

test('streaks count consecutive 100% days', () => {
  const h = { '2026-12-05': { home: 1 }, '2026-12-06': { home: 1 }, '2026-12-07': { home: 1 }, '2026-12-08': { home: 0.4 } };
  assert.equal(L.streak(h, 'home', '2026-12-08'), 3);
  h['2026-12-08'].home = 1;
  assert.equal(L.streak(h, 'home', '2026-12-08'), 4);
});

test('home columns: daily / weekly / monthly / beyond by how often', () => {
  const c = freq => L.cadence({ freq });
  assert.equal(c({ t: 'daily' }), 'daily');
  assert.equal(c({ t: 'every', n: 2, unit: 'day' }), 'daily'); // trash every 2 days
  assert.equal(c({ t: 'every', n: 1, unit: 'week' }), 'weekly');
  assert.equal(c({ t: 'every', n: 14, unit: 'day' }), 'weekly'); // bedding
  assert.equal(c({ t: 'trip' }), 'weekly');
  assert.equal(L.cadence({ freq: { t: 'learn' } }, { learned: null }), 'weekly');
  assert.equal(c({ t: 'every', n: 1, unit: 'month' }), 'monthly');
  assert.equal(c({ t: 'every', n: 3, unit: 'month' }), 'beyond');
  assert.equal(c({ t: 'every', n: 1, unit: 'year' }), 'beyond');
  assert.equal(c({ t: 'miles', soft: 3000, hard: 5000 }), 'beyond');
});

test('home states: never done = to do; done = crossed out until a week later', () => {
  const it = { id: 'v', freq: { t: 'every', n: 1, unit: 'week' }, created: '2026-12-08', pri: 4, mins: [15] };
  const st = (cs, today) => L.status(it, { today, byItem: { v: cs }, items: { v: it }, cars: {} });
  assert.equal(L.homeState(it, st([], '2026-12-10')), 'ready'); // never done: to do now
  const done = [{ itemId: 'v', action: 'done', day: '2026-12-10', ts: 1 }];
  assert.equal(L.homeState(it, st(done, '2026-12-10')), 'done'); // done early: crossed out
  assert.equal(L.homeState(it, st(done, '2026-12-14')), 'done'); // stays crossed out
  assert.equal(L.homeState(it, st(done, '2026-12-17')), 'ready'); // due again a week after it was done
});

test('migration 3: one time estimate per task', async () => {
  const { migrate } = await import('../js/db.js');
  const data = { settings: { schemaVersion: 2 }, items: [{ mins: [15, 30] }, { mins: [5] }] };
  migrate(data);
  assert.deepEqual(data.items.slice(0, 2).map(i => i.mins), [[15], [5]]);
});

test('migration 4 + laundry minutes: load 5, fold & put away 10', async () => {
  const { migrate } = await import('../js/db.js');
  const data = { settings: { schemaVersion: 3 }, items: [{ basket: true, mins: [25], foldMins: 20 }, { mins: [15] }] };
  migrate(data);
  assert.deepEqual(data.items[0], { basket: true, mins: [5], foldMins: 10 });
  assert.deepEqual(data.items[1].mins, [15]);
  const b = data.items[0];
  assert.equal(L.minsLeft(b, {}), 15); assert.equal(L.minsLeft(b, { stage: 'fold' }), 10); // one tap does load + fold
});

test("two cars: Kiyara's Jeep with services, Peter's Car with none; an unset registration waits for a date", async () => {
  const w = world('2026-12-09', () => []);
  assert.deepEqual(w.cars.map(c => c.nick), ["Kiyara's Jeep", "Peter's Car"]);
  assert.equal(w.items.filter(i => i.carId === w.cars[0].id).length, 6);
  assert.equal(w.items.filter(i => i.carId === w.cars[1].id).length, 0);
  const { carServices } = await import('../js/seed.js'), items = [], car = { id: 'c', odo: [] };
  carServices(car, (section, owner, name, freq, pri, mins, done, extra = {}) => { const it = { id: name, section, owner, name, freq, pri, mins, created: '2026-12-09', ...extra }; items.push(it); return it; }, null);
  const ctx = { today: '2026-12-09', byItem: {}, items: Object.fromEntries(items.map(i => [i.id, i])), cars: { c: car } };
  for (const n of ['Registration renewal', 'Inspection']) {
    const s = L.status(ctx.items[n], ctx);
    assert.equal(s.due, false); assert.match(s.label, /Set the/); assert.equal(L.homeState(ctx.items[n], s), 'later');
  }
  ctx.items['Registration renewal'].due = '2027-03-01'; // the sticker date, once entered
  assert.equal(L.status(ctx.items.Inspection, ctx).dueDay, '2027-02-01');
});

test("migrations 5-7: old iPads end with Kiyara's Jeep and a task-free Peter's Car", async () => {
  const { migrate } = await import('../js/db.js');
  const old = { settings: { schemaVersion: 4 }, cars: [{ id: 'j', name: '2013 Jeep Wrangler', style: 'jeep', odo: [] }], items: [{ id: 'r', carId: 'j', name: 'Registration renewal', due: '2027-07-01', order: 3 }] };
  migrate(old);
  assert.deepEqual(old.cars.map(c => c.name), ["Kiyara's Jeep", "Peter's Car"]);
  assert.deepEqual(old.items.map(i => i.id), ['r']);
  // an iPad that already had the Prius with its 6 services
  const v6 = { settings: { schemaVersion: 6 }, cars: [{ id: 'j', name: 'Jeep', style: 'jeep' }, { id: 'p', name: 'Toyota Prius', style: 'prius' }],
    items: [{ id: 'r', carId: 'j' }, ...[1, 2, 3, 4, 5, 6].map(n => ({ id: 'p' + n, carId: 'p' }))] };
  const keep = v6.items; migrate(v6);
  assert.equal(v6.items, keep); // same array, edited in place
  assert.deepEqual(v6.items.map(i => i.id), ['r']);
  assert.deepEqual(v6.cars.map(c => c.nick), ["Kiyara's Jeep", "Peter's Car"]);
});

test('minutes left split by daily / weekly / monthly', () => {
  const w = world('2026-12-09', () => []);
  const b = L.bar(w.items, w.st);
  for (const p of ['peter', 'kiara']) {
    const by = b[p].by;
    assert.equal(by.daily + by.weekly + by.monthly + by.beyond, b[p].mins);
  }
  assert.equal(b.peter.by.daily, 20); // sink 5 + unload 5 + counters 5 + weights 5
});

test('a task for both people counts in both halves', () => {
  const it = { id: 'b', owner: 'both', freq: { t: 'daily' }, pri: 1, mins: [10], created: '2026-12-01' };
  const st = cs => ({ b: L.status(it, { today: '2026-12-09', byItem: { b: cs }, items: { b: it }, cars: {} }) });
  const open = L.bar([it], st([]));
  assert.equal(open.peter.mins, 10); assert.equal(open.kiara.mins, 10); assert.equal(open.peter.pct, 0);
  const done = L.bar([it], st([{ itemId: 'b', action: 'done', day: '2026-12-09', by: 'peter', ts: 1 }]));
  assert.equal(done.peter.pct, 1); assert.equal(done.kiara.pct, 1); assert.equal(done.home, 1);
});

test('cadence bar: daily / weekly / monthly sections and the overall share', () => {
  const w = world('2026-12-09', items => [C(items.find(i => i.name === 'Clear the sink & load dishwasher'), 'done', '2026-12-09')]);
  const b = L.cadenceBar(w.items, w.st);
  assert.equal(b.daily.doneN, 1); assert.ok(b.daily.pct > 0 && b.daily.pct < 1);
  assert.equal(b.weekly.done, 0); assert.ok(b.weekly.n > 0);
  const sum = ['daily', 'weekly', 'monthly', 'beyond'].reduce((a, k) => a + b[k].done, 0), tot = ['daily', 'weekly', 'monthly', 'beyond'].reduce((a, k) => a + b[k].tot, 0);
  assert.equal(b.all, sum / tot);
});

test('cadence bar: a weekly task done earlier this week stays done the next day', () => {
  const vac = items => items.find(i => i.name === 'Vacuum');
  const w = world('2026-12-09', items => [C(vac(items), 'done', '2026-12-08')]); // done Tuesday, now Wednesday
  assert.ok(L.cadenceBar(w.items, w.st, undefined, '2026-12-09').weekly.doneN >= 1);
  const next = world('2026-12-14', items => [C(vac(items), 'done', '2026-12-08')]); // next Monday: last week's doesn't count
  assert.equal(L.cadenceBar(next.items, next.st, undefined, '2026-12-14').weekly.doneN, 0);
});

test('task streak: days in a row for daily, weeks for weekly, broken by a miss', () => {
  const it = { id: 'd', owner: 'peter', freq: { t: 'daily' }, pri: 2, mins: [5], created: '2026-11-01' };
  const done = days => days.map((day, i) => ({ itemId: 'd', action: 'done', day, ts: i }));
  const st = (cs, today) => L.status(it, { today, byItem: { d: cs }, items: { d: it }, cars: {} }).streak;
  assert.deepEqual(st(done(['2026-12-07', '2026-12-08', '2026-12-09']), '2026-12-09'), { n: 3, unit: 'day' });
  assert.equal(st(done(['2026-12-07', '2026-12-08']), '2026-12-09').n, 2); // not done yet today: still alive
  assert.equal(st(done(['2026-12-06', '2026-12-08']), '2026-12-08').n, 1); // missed the 7th
  assert.equal(st(done(['2026-12-06', '2026-12-07']), '2026-12-09').n, 0); // missed yesterday
  const wk = { ...it, id: 'w', freq: { t: 'every', n: 1, unit: 'week' } };
  const s2 = L.status(wk, { today: '2026-12-16', byItem: { w: ['2026-12-01', '2026-12-08', '2026-12-16'].map((day, i) => ({ itemId: 'w', action: 'done', day, ts: i })) }, items: { w: wk }, cars: {} });
  assert.deepEqual(s2.streak, { n: 3, unit: 'week' }); assert.equal(L.streakText(s2.streak), '3 weeks in a row');
});
