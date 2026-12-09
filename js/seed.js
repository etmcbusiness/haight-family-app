// The preloaded house (§6). Everything here is editable in the app afterwards.
export const SECTIONS = [
  ['notes', 'Notes'],
  ['kitchen', 'Kitchen & Dishes'], ['laundry', 'Laundry'], ['living', 'Living Room'], ['bedroom', 'Bedroom'],
  ['bathroom', 'Bathroom'], ['trash', 'Trash'], ['gym', 'Home Gym'], ['garage', 'Cleaning Garage'],
  ['car', 'Car'], ['plants', 'Plants'], ['groceries', 'Groceries'], ['budget', 'Budget'],
  ['calendar', 'Calendar'], ['reminders', 'Reminders'],
];
export const SECTION_NAME = Object.fromEntries(SECTIONS);

export const DEFAULT_SETTINGS = {
  id: 'settings', schemaVersion: 1,
  people: { peter: { name: 'Peter', color: '#F2547F' }, kiara: { name: 'Kiyara', color: '#D96FD0' } },
  weights: { 1: 8, 2: 4, 3: 3, 4: 1 },
  dimSecs: 60, dimLevel: 0.7, burnIn: true, sound: false, sleepNight: false, lastSafety: null, sleepFrom: '23:00', sleepTo: '06:00',
  lastBackup: null, trashDay: null,
};

const daily = { t: 'daily' };
const every = (n, unit = 'day') => ({ t: 'every', n, unit });

export function seedData(today) {
  let order = 0;
  const items = [];
  const add = (section, owner, name, freq, pri, mins, done = [], extra = {}) => {
    const it = { id: crypto.randomUUID(), section, owner, name, freq, pri, mins, done, order: order++, created: today, ...extra };
    items.push(it);
    return it;
  };

  add('kitchen', 'peter', 'Clear the sink & load dishwasher', daily, 1, [5], ['Sink empty', 'Dishes loaded or washed']);
  add('kitchen', 'peter', 'Unload dishwasher', daily, 1, [5], ['Dishwasher empty', 'Everything put away'], { hint: '"Still good" if it isn\'t full yet' });
  add('kitchen', 'peter', 'Wipe counters & stove', daily, 3, [5], ['Counters and stovetop wiped clear']);

  for (const b of ['Colors', 'Whites', 'Delicates', 'Towels'])
    add('laundry', 'kiara', b, { t: 'learn' }, 3, [5], ['Washed and dried', 'Folded and put away'], { basket: true, foldMins: 10 });
  const bedding = add('laundry', 'kiara', 'Bedding', every(14), 3, [5], ['Washed and dried', 'Folded or back on the bed'], { basket: true, foldMins: 10 });

  add('living', 'kiara', 'Pick up / straighten', daily, 4, [5], ['Nothing on the floor', 'Pillows and blankets straight']);
  add('living', 'kiara', 'Vacuum', every(1, 'week'), 4, [15], ['Floor and rug vacuumed']);
  add('living', 'kiara', 'Deep clean (dust, under cushions, surfaces)', every(1, 'month'), 4, [30], ['Surfaces dusted', 'Under cushions cleared', 'Everything wiped']);

  add('bedroom', 'kiara', 'Tidy & make the bed', daily, 4, [5], ['Bed made', 'Clothes put away']);
  add('bedroom', 'kiara', 'Change sheets', { ...every(14), like: bedding.id }, 3, [10], ['Fresh sheets on', 'Old ones in the Bedding basket']);

  add('bathroom', 'peter', 'Clean bathroom (sink, toilet, mirror, wipe-down)', every(1, 'week'), 2, [15], ['Sink and toilet clean', 'Mirror streak-free', 'Surfaces wiped down']);

  add('trash', 'kiara', 'Take out trash', every(2), 1, [5], ['Bins emptied', 'New bag in']);

  add('gym', 'peter', 'Put weights away', daily, 4, [5], ['Weights back on the rack']);
  add('gym', 'peter', 'Vacuum', every(1, 'week'), 4, [10], ['Floor vacuumed']);
  add('gym', 'peter', 'Mop', every(1, 'month'), 4, [15], ['Floor mopped']);

  for (const n of ['Keep the cleaning business supplies stocked', 'Keep the garage clean and organized', 'Look for items to remove and minimize'])
    add('garage', 'peter', n, every(1, 'week'), 3, [10]);

  const car = { id: crypto.randomUUID(), added: 0, name: "Kiyara's Jeep", nick: "Kiyara's Jeep", style: 'jeep', body: '#7A1F2B', trim: '#1E1E22', odo: [] };
  carServices(car, add, '2027-07-01');
  const peters = PETERS_CAR(); // placeholder until the real car is known: no services yet

  add('groceries', 'kiara', 'Grocery trip', { t: 'trip' }, 1, [60], ['Everything on the list bought', 'Groceries put away']);

  return { items, cars: [car, peters] };
}

export const PETERS_CAR = () => ({ id: crypto.randomUUID(), added: Date.now(), name: "Peter's Car", nick: "Peter's Car", style: 'prius', body: '#1E1E22', trim: '#3A3A42', odo: [] });

// The six services every car gets; used for the preloaded Jeep and for any car added later.
export function carServices(car, add, regDue) {
  const x = { carId: car.id };
  add('car', 'peter', 'Oil change', { t: 'miles', soft: 3000, hard: 5000, softPri: 3 }, 1, [60], ['Oil and filter changed'], x);
  add('car', 'peter', 'Tire rotation', { t: 'miles', soft: 9500, hard: 10000 }, 2, [30], ['Tires rotated'], x);
  const reg = add('car', 'peter', 'Registration renewal', every(1, 'year'), 1, [15], ['Renewed', 'New sticker on'], { ...x, due: regDue, dated: true, window: 30 }); // regDue may be null: "set the date"
  add('car', 'peter', 'Inspection', { ...every(1, 'year'), before: reg.id }, 1, [60], ['Passed inspection'], { ...x, window: 30 });
  add('car', 'peter', 'Exterior wash', every(1, 'month'), 4, [15], ['Washed and dried'], x);
  add('car', 'peter', 'Interior clean', every(1, 'month'), 3, [30], ['Vacuumed', 'Trash out', 'Dash wiped'], x);
}
