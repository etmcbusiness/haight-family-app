// Pure house rules: dates, due states, meters, the Home Health bar. No DOM, so tests can run it in Node.
// Time zone is America/Chicago, weeks start Monday. Days are 'YYYY-MM-DD' keys.
export const TZ = 'America/Chicago';
let offset = 0;
export const now = () => Date.now() + offset;
export const setNow = t => { offset = t - Date.now(); }; // fake clock for tests (?now= in the app)

const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayKey = (t = now()) => fmtDay.format(t);
const num = k => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / 864e5;
const key = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a, b) => num(b) - num(a); // b minus a
export const addDays = (k, n) => key(num(k) + n);
export function addMonths(k, n) {
  const y = +k.slice(0, 4), m = +k.slice(5, 7) - 1 + n, d = +k.slice(8, 10);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return key(Date.UTC(y, m, Math.min(d, last)) / 864e5);
}
export const weekday = k => (new Date(num(k) * 864e5).getUTCDay() + 6) % 7; // Monday = 0
export const weekStart = k => addDays(k, -weekday(k));
export const addInterval = (k, f) =>
  f.unit === 'month' ? addMonths(k, f.n) : f.unit === 'year' ? addMonths(k, 12 * f.n) : addDays(k, f.n * (f.unit === 'week' ? 7 : 1));
const periodDays = f => f.n * ({ day: 1, week: 7, month: 30, year: 365 }[f.unit] || 1);

export const DEFAULT_WEIGHTS = { 1: 8, 2: 4, 3: 3, 4: 1 };
export const RESET = new Set(['done', 'stillGood', 'autopaid']);
export const GROUP_CAPS = { bills: 15, water: 15 }; // one shared session, not per bill / per plant
export const minsMid = m => (m[0] + (m[1] ?? m[0])) / 2;
export const latestMiles = car => car?.odo?.length ? car.odo[car.odo.length - 1].miles : null;

// Learned interval (days): weighted moving average of the last ~5 gaps between real completions,
// stretched 15% for each "still good" / skip since the last one. Needs two completions on different days.
export function learnedDays(cs) {
  const doneIdx = cs.map((c, i) => (c.action === 'done' ? i : -1)).filter(i => i >= 0);
  const ints = [];
  for (let j = Math.max(1, doneIdx.length - 5); j < doneIdx.length; j++) {
    const d = diffDays(cs[doneIdx[j - 1]].day, cs[doneIdx[j]].day);
    if (d > 0) ints.push(d);
  }
  if (!ints.length) return null;
  let sum = 0, w = 0;
  ints.forEach((d, i) => { sum += d * (i + 1); w += i + 1; });
  const since = cs.slice(doneIdx[doneIdx.length - 1] + 1).filter(c => c.action === 'stillGood' || c.action === 'skip').length;
  return Math.min(60, Math.max(1, (sum / w) * 1.15 ** Math.min(5, since)));
}

// ctx: { today, byItem: {id: completions ascending}, items: {id: item}, cars: {id: car}, tripNeeded }
export function status(item, ctx) {
  const { today } = ctx, cs = ctx.byItem[item.id] || [], f = item.freq;
  let lastReset = null, after = [];
  for (const c of cs) if (RESET.has(c.action)) { lastReset = c; after = []; } else after.push(c);
  const last = after[after.length - 1];
  const flagged = last?.action === 'needsIt';
  const skip = last?.action === 'skip' ? last : null;
  const doneToday = lastReset?.day === today;
  const base = lastReset?.day ?? item.created;
  let dueDay = null, meter = 0, learning = false, learned = null, pri = item.pri, label = '';

  if (f.t === 'daily') { dueDay = doneToday ? addDays(today, 1) : today; meter = doneToday ? 0 : 1; }
  else if (f.t === 'every') {
    const fr = f.like && ctx.items[f.like]?.freq.t === 'every' ? ctx.items[f.like].freq : f;
    if (f.before) { // e.g. inspection: one month before the registration date
      if (ctx.items[f.before]?.due) {
        dueDay = addMonths(ctx.items[f.before].due, -1);
        if (lastReset && diffDays(addDays(dueDay, -90), lastReset.day) >= 0) dueDay = addMonths(dueDay, 12);
      } else label = 'Set the registration date';
    } else if (item.dated && !item.due) label = 'Set the date';
    else dueDay = item.due ?? (lastReset ? addInterval(lastReset.day, fr) : today); // never done yet: to do now
    const p = periodDays(fr); meter = dueDay ? (p - diffDays(today, dueDay)) / p : 0;
  } else if (f.t === 'learn') {
    learned = learnedDays(cs);
    if (learned == null) { learning = true; dueDay = lastReset ? addDays(lastReset.day, 7) : today; } // guess weekly until it learns
    else { meter = diffDays(base, today) / learned; dueDay = addDays(base, Math.round(learned)); }
  } else if (f.t === 'miles') {
    const car = ctx.cars[item.carId], odo = latestMiles(car);
    if (odo == null) label = 'Log the odometer to start';
    else {
      const used = odo - (lastReset?.miles ?? car.odo[0].miles), left = f.hard - used;
      meter = used / f.hard;
      label = left > 0 ? `${left.toLocaleString()} mi left` : `${(-left).toLocaleString()} mi over`;
      if (used >= f.soft) { dueDay = today; if (used < f.hard && f.softPri) pri = f.softPri; }
    }
  } else if (f.t === 'trip') { if (ctx.tripNeeded && !doneToday) dueDay = today; }
  // trash: also due the day before collection day
  if (item.pickupDay != null && item.pickupDay !== '' && weekday(addDays(today, 1)) === +item.pickupDay && !doneToday) dueDay = today;

  let skippedUntil = null;
  if (skip) { if (skip.until > today) skippedUntil = skip.until; else dueDay = skip.until; }
  const daysLeft = dueDay ? diffDays(today, dueDay) : null;
  let due = daysLeft != null && daysLeft <= (item.window || 0);
  if (skippedUntil) due = false;
  if (flagged) due = true;
  if (item.bill) pri = daysLeft != null && daysLeft <= 2 ? 1 : 3; // Important at 7 days, urgent at 2
  const complete = doneToday && !flagged;
  const counts = !item.autopay && !skippedUntil && (f.t === 'daily' || due || complete);
  const stage = item.basket && after.some(c => c.action === 'wash') ? 'fold' : null;
  const pulse = item.autopay ? 0 : (due && !complete) ? pri : 0;
  return {
    due, dueDay, daysLeft, meter: Math.max(0, Math.min(1, meter)), doneToday, complete, counts, flagged,
    skippedUntil, learning, learned, pri, pulse, label, stage, lastReset,
    doneCount: cs.filter(c => c.action === 'done').length, streak: taskStreak(item, cs, today, skippedUntil, learned),
  };
}

// How many times in a row a task was done on time: days in a row for a daily task, weeks / months / times for others.
// A gap counts if it is no longer than the task's interval (+10% grace, at least a day) or was covered by a skip / still good.
// Mileage, trip and inspection tasks have no rhythm, so no streak. Returns { n, unit } ('day' | 'week' | 'month' | 'time').
export function taskStreak(item, cs, today, skippedUntil, learned) {
  const f = item.freq;
  const p = f.t === 'daily' ? 1 : f.t === 'learn' ? learned ?? 7 : f.t === 'every' && !f.before && !item.autopay ? periodDays(f) : 0;
  if (!p) return { n: 0, unit: 'time' };
  const allow = p === 1 ? 1 : p + Math.max(1, Math.round(p * 0.1)) + (item.window || 0);
  const days = [...new Set(cs.filter(c => c.action === 'done' || c.action === 'autopaid').map(c => c.day))].sort();
  const covered = (a, b) => cs.some(c => (c.action === 'skip' || c.action === 'stillGood') && c.day >= a && c.day <= b);
  const unit = p === 1 ? 'day' : f.t === 'every' && f.n === 1 && (f.unit === 'week' || f.unit === 'month') ? f.unit : 'time';
  if (!days.length) return { n: 0, unit };
  const last = days[days.length - 1];
  if (!(diffDays(last, today) <= allow || skippedUntil || covered(last, today))) return { n: 0, unit }; // missed: the run is over
  let n = 1;
  for (let i = days.length - 1; i > 0 && (diffDays(days[i - 1], days[i]) <= allow || covered(days[i - 1], days[i])); i--) n++;
  return { n, unit };
}
export const streakText = ({ n, unit }) => unit === 'time' ? `${n}× on time in a row` : `${n} ${unit}${n === 1 ? '' : 's'} in a row`;

// Minutes still to do for one item that counts today.
export const minsLeft = (item, s) => (s.stage === 'fold' ? item.foldMins ?? minsMid(item.mins) : minsMid(item.mins) + (item.basket ? item.foldMins || 0 : 0)); // a basket: load + fold

export function bar(items, st, weights = DEFAULT_WEIGHTS, people = ['peter', 'kiara']) {
  const out = {};
  for (const p of people) {
    let tot = 0, done = 0;
    const groups = {}, list = [];
    for (const it of items) {
      const s = st[it.id];
      if ((it.owner !== p && it.owner !== 'both') || !s?.counts) continue; // a 'both' task counts in each person's half
      const w = +weights[s.pri] || 0;
      tot += w;
      if (s.complete) done += w;
      else { const g = cadence(it, s) + ':' + (it.group || it.id); groups[g] = (groups[g] || 0) + minsLeft(it, s); list.push(it); }
    }
    // minutes left, split by home column (daily / weekly / monthly / beyond); a shared session (bills, watering) counts once
    const by = { daily: 0, weekly: 0, monthly: 0, beyond: 0 };
    for (const [k, m] of Object.entries(groups)) { const [c, g] = k.split(':'); by[c] += Math.min(m, GROUP_CAPS[g] ?? m); }
    const mins = by.daily + by.weekly + by.monthly + by.beyond;
    out[p] = { pct: tot ? done / tot : 1, mins: Math.round(mins), left: list.length, by };
  }
  out.home = people.reduce((a, p) => a + out[p].pct, 0) / people.length;
  return out;
}

// Autopay bills check themselves off on (or after) their due date, catching up if the iPad was off.
export function autopays(items, today) {
  const out = [];
  for (const it of items) {
    if (!it.bill || !it.autopay || !it.due) continue;
    const days = [];
    let due = it.due;
    while (due <= today && days.length < 60) { days.push(due); due = addInterval(due, it.freq); }
    if (days.length) out.push({ item: it, days, next: due });
  }
  return out;
}

// Consecutive days at 100%. Today only counts once it is reached; until then yesterday decides.
export function streak(history, field, today) {
  let n = 0, d = today;
  if (!(history[d]?.[field] >= 0.9999)) d = addDays(d, -1);
  while (history[d]?.[field] >= 0.9999) { n++; d = addDays(d, -1); }
  return n;
}

export const tripNeeded = (groceries, today) => {
  const list = groceries.filter(g => g.onList && !g.inCart);
  return list.length >= 10 || list.some(g => g.needBy && diffDays(today, g.needBy) <= 2);
};

// Which home-screen column an item lives in: daily (under a week), weekly (under four weeks), monthly, or beyond.
export const CADENCES = [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['beyond', 'Beyond +']];
export function cadence(item, s) {
  const f = item.freq;
  if (f.t === 'daily') return 'daily';
  if (f.t === 'trip') return 'weekly';
  const d = f.t === 'learn' ? s?.learned ?? 7 : f.t === 'every' && !f.before ? periodDays(f) : Infinity;
  return d < 7 ? 'daily' : d < 28 ? 'weekly' : d <= 31 ? 'monthly' : 'beyond';
}

// How a task shows on the home screen: 'ready' (do it now), 'done' (done this cycle, crossed out until it comes due
// again), or 'later' (not due yet, faded; it can still be done early).
export function homeState(item, s) {
  if (s.due && !s.complete) return 'ready';
  if (s.complete || (s.lastReset && !s.skippedUntil)) return 'done';
  return 'later';
}

// The progress bar by home column: for each of daily / weekly / monthly / beyond, how much is done this period
// (today / this week from Monday / this month). A task done earlier in the period stays done until it is due again.
// A task for both people counts once here. Shared sessions (bills, watering) count their minutes once.
export function cadenceBar(items, st, weights = DEFAULT_WEIGHTS, today = dayKey()) {
  const out = Object.fromEntries(CADENCES.map(([k]) => [k, { tot: 0, done: 0, n: 0, doneN: 0, mins: 0, groups: {} }]));
  const month = today.slice(0, 8) + '01', start = { daily: today, weekly: weekStart(today), monthly: month, beyond: month };
  for (const it of items) {
    const s = st[it.id];
    if (!s) continue;
    const k = cadence(it, s);
    const donePeriod = !s.due && !s.skippedUntil && !it.autopay && s.lastReset?.day >= start[k];
    if (!s.counts && !donePeriod) continue;
    const c = out[k], w = +weights[s.pri] || 0;
    c.tot += w; c.n++;
    if (s.complete || donePeriod) { c.done += w; c.doneN++; } else { const g = it.group || it.id; c.groups[g] = (c.groups[g] || 0) + minsLeft(it, s); }
  }
  let tot = 0, done = 0;
  for (const c of Object.values(out)) {
    c.mins = Math.round(Object.entries(c.groups).reduce((a, [g, m]) => a + Math.min(m, GROUP_CAPS[g] ?? m), 0));
    c.pct = c.tot ? c.done / c.tot : 1; delete c.groups; tot += c.tot; done += c.done;
  }
  out.all = tot ? done / tot : 1;
  return out;
}
