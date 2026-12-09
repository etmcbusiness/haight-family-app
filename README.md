# The Haight Family

A home command center for Peter and Kiyara. It runs all day on one iPad on the wall: one glance shows what needs doing, by whom, and how urgent it is; one tap checks it off.

**Live:** https://etmcbusiness.github.io/haight-family-app/

Plain HTML, CSS and JavaScript modules. No build step, no backend, no accounts. All data stays on the iPad (IndexedDB).

## iPad setup

1. On the iPad, open **https://etmcbusiness.github.io/haight-family-app/** in **Safari**.
2. Tap **Share** (square with an arrow) → **Add to Home Screen** → **Add**.
3. Open **Haight Family** from the Home Screen (not from Safari — the Home Screen app is the one that keeps its data and runs full screen).
4. **Settings → Display & Brightness → Auto-Lock → Never.**
5. Keep the iPad plugged in.
6. Optional, to lock the iPad to this app: **Settings → Accessibility → Guided Access → On**, then open the app and triple-click the top (or Home) button → **Start**.

The app keeps the screen awake itself where iPadOS allows it (Screen Wake Lock, iPadOS 18.4+ in Home Screen apps); Auto-Lock → Never covers older versions.

## Daily use

- **Tap a row = Done.** A bar at the bottom asks *Who did it?* for 10 seconds (it already picked the likely person — tap the other name only if someone else did it) and offers **Undo**.
- **Tap a ticked task to uncheck it** (a bar offers Undo for a few seconds). A bill or registration date moves back too. A "Needs it" flag is taken back the same way: long-press → **Remove "Needs it"**.
- **Swipe a task left** to show **Skip** and **Needs it** behind it (swipe back or tap elsewhere to close).
- **Long-press a row** or tap **•••** for a small card with **⚑ Needs it — couldn't get to it** and **Skip** (not now: 1 day … 1 year, or pick a day on a calendar; it drops out of the bar until then).
- Credit always goes to the owner's half of the bar; the row shows "done by Peter" when someone else did it.
- Each section has an **Edit** button: add, rename, reassign, change priority / frequency / minutes, reorder (↑ ↓), delete.
- The screen dims after 60 seconds. Any tap wakes it (that tap never presses a button underneath).

## Adding things

- **＋ Add** (top right of the home screen) adds a **Note**, a **Task** (pick the room), a **Reminder**, an **Event** or a **Grocery** item from one place.

## Notes for each other

- **Notes** (first room in the bottom bar) is a message board for the two of you: write a note, pick who it's from, **Post note**.
- The newest note shows at the top of the home screen; tap it to open the board. The Notes button counts notes not yet seen.
- On a note: **🤍 Got it** (the other person saw it), **📌** pin it to the top, **✓ Done** (moves it under Done, Undo offered), **✕** delete (Undo offered).

## Backup and restore

Everything lives only on this iPad. Back up every week or so (the dashboard reminds you after 7 days):

- **Settings → Export backup** → the share sheet opens → **Save to Files** (or AirDrop it to a phone or Mac). One `.json` file holds everything, photos included.
- **Settings → Import backup** → pick the file → confirm. This replaces everything on the iPad with the backup.

## Your progress is safe across updates

- Updates only replace the app's code; your tasks, ticks, notes and photos stay on the iPad.
- The starter chores are only loaded on a completely empty iPad, never over existing data.
- When an update has to change saved data, the app first keeps a copy, then writes the change in one step.
- Once a day the app keeps a copy of everything (except photos). **Settings → Automatic copies → Restore** puts it back.

## Deploying changes

Edit the files, then from this folder (Git Bash or Terminal):

```
./deploy.sh "What changed" "Short note for the iPad"
```

It runs the tests, stamps a new `version.json` (with the note, which the iPad shows as *✨ Updated · …* after it updates and under Settings → version), commits and pushes. GitHub Pages publishes the `main` branch about a minute later. (If you push without the script, the site still updates, but the iPad only picks it up when the app is next reopened, because `version.json` did not change.) To get it right away, **pull down from the top of the screen** and let go when it says *Let go to update*. Otherwise the iPad checks `version.json` every 10 minutes and reloads itself the next time the screen is dimmed (never in the middle of a tap).

To try it on a computer first: run any static server in this folder (for example `npx serve .`) and open it in a browser. Add `?now=2027-06-01T15:00:00Z` to the address to run the app at a fake date and time.

Tests (house rules with a fake clock: midnight, Monday and month rollovers, bar weights, learning baskets, bedding 1/14 per day, mileage, registration/inspection, autopay, streaks):

```
node --test tests/logic.test.mjs
```

## Files

| File | What it does |
|---|---|
| `index.html` | Page shell, iPad/PWA meta tags |
| `styles.css` | All styling; colors are tokens on `:root` |
| `js/logic.js` | The rules: due dates, meters, learning, the bar, streaks, autopay. No DOM. |
| `js/seed.js` | The preloaded chores, the Jeep, default settings |
| `js/db.js` | IndexedDB, schema version + migrations, backup export/import |
| `js/art.js` | The animated SVG illustrations |
| `js/app.js` | Screens, taps, dim mode, live updates |
| `sw.js` | Offline support |

## Defaults I chose

- **First day / new tasks:** a task that has never been done is **To do** right away. Once done, it is crossed out until its next turn (a day, a week, a month… after it was done).
- **Priority colours:** the circle of a task shows its priority: **1 red** (urgent + important), **2 orange** (urgent), **3 yellow** (important), **4 green** (neither).
- **Both:** a task can belong to both of you (Whose job → Both); it counts in each half of the bar and its badge shows PK.
- **Grocery items:** tap ✎ to rename or delete (Undo offered).
- **Time estimates** are one number per task (5, 10, 15…), never a range. Task names and times always show in full; long ones wrap.
- **"Who did it?"** — one tap completes and credits the likely person (the dashboard you're on, or the owner on the main screen); the bottom bar lets you switch to the other person for 10 seconds. This keeps it truly one tap.
- **Long-press** opens the action menu after about half a second.
- **Learning baskets:** weighted average of the last 5 gaps between washes (most recent counts most). Each skip since the last wash stretches it 15% (up to 5 times). Kept between 1 and 60 days. Until it has learned (2 washes), a basket guesses once a week; a new basket starts as To do. A wash counts when **Folded & put away** is tapped; **Start wash** only marks the stage.
- **Laundry minutes:** loading takes 5 min, folding & putting away 10 min (both editable per basket in Edit).
- **Basket credit:** the bar fills when the basket is folded, not when the wash starts. Minutes left drop to 20 after the wash starts.
- **Change sheets** follows the Bedding basket's interval (14 days) but keeps its own clock.
- **Oil change:** at 3,000 miles it shows as due with the gentle (Important) pulse; at 5,000 the fast P1 pulse. **Tire rotation** is due within 500 miles of 10,000. Until a service is logged, miles count from the first odometer reading entered.
- **Cars:** **Kiyara's Jeep** (red Wrangler, with all its services) and **Peter's Car** (a black Prius drawing as a placeholder, no tasks until services are added in Edit), side by side on the Car page. A car with no tasks never asks for the odometer.
- **Registration / inspection** start showing 30 days before their date. An inspection done within 90 days before its date counts for that year.
- **Bills:** stored with the other items (one list of things that come due) with the bill fields added. Manual bills pulse at 7 days (Important) and 2 days (Urgent + Important). Autopay bills never count toward the bar — they just check themselves off. "Pay bills" counts as one 15-minute session in minutes left, however many bills are due; watering plants likewise counts as 15 minutes total.
- **Groceries:** type one or several items separated by commas ("milk, eggs, bread") and tap Add; the box stays ready for more. **Grocery trip** comes due when the list reaches 10 items.
- **Keyboard:** tap anywhere outside a text box to hide the keyboard (nothing is submitted); a first tap outside a pop-up only hides the keyboard, a second closes it. Enter always adds / saves.
- **Cleaning Garage** tasks are ordinary weekly tasks (due a week after they were last done), like every other chore. There is no Monday reset.
- **Trash collection day** (optional, set in Edit): trash is also due the day before.
- **Monthly** means the same date next month (Jan 31 → Feb 28).
- **Streaks** count days the bar was at 100% when the day ended (or is at 100% now, for today).

- **Overall Home Organization** is one bar in sections: **Daily** (coral), **Weekly** (violet), **Monthly** (teal) and **Beyond** (amber, only when something is due). The faded part of a section is what still needs doing, the solid part is done; a section's width is how much work it holds today. Under it: "3 of 7 done · 15 min left" per section. Each column has a stripe in its section's colour.
- **Room buttons are filters:** tap Kitchen, Laundry, Living, Bedroom, Bath, Trash, Gym, Garage, Car or Plants in the bottom bar and the dashboard shows only that room's tasks (tap again, ✕ Show everything, or Home to see all). Car adds a Log odometer button, Plants an Add a plant button; More… opens the old detailed page. Notes, Groceries, Calendar and Reminders open their own pages.
- **Laundry is one tap:** tapping a basket marks it done (load + fold, 15 min).
- **Home screen:** clock, Overall Home Organization, then four columns — **Daily** (less than a week apart), **Weekly** (under 4 weeks), **Monthly**, **Beyond +** (longer, mileage, registration). Each column shows every task: **To do** (do it now, most urgent first), then faded ones not due yet (with their date; tap to do one early), then **Done** (ticked and crossed out until it comes due again). The badge says how many are ready; urgent tasks have a steady red circle (nothing blinks). The bottom bar is on every page: **Home** (this dashboard) on the far left, then the rooms (with a count badge); the page you are on is highlighted. Autopay bills never show.
- **Moving background:** slow drifting colour clouds and two waves (like Roku's). Colours and speed are the `--bg-*`, `--wave-*` and `--bg-speed` tokens at the top of `styles.css`.
- **Resting screen (dim):** a sun by day (6 am–8 pm) and a moon with twinkling stars at night glide along an arc across the top, moving a little every minute. Below: the clock, the newest note as a floating sticky note, what is coming up, Overall Home Organization with the to-do counts, and urgent tasks. The moving background keeps drifting behind it. The content shifts up to ±20px every 3 minutes (burn-in protection).
- **Battery:** the background moves in 4 small steps a second (not 60) and the red dots hold still while dimmed, so the graphics chip rests between steps. Settings → Screen → **Let the iPad sleep at night** (off by default) lets go of the screen between two times so iPad Auto-Lock can turn it off; set Auto-Lock to 5 minutes for it to work.
- **Logo:** an H made of two pillars (Peter's and Kiyara's colours) joined by the shared split bar.
- **Colors:** Peter `#F2547F` (rose), Kiyara `#D96FD0` (orchid pink) — both editable in Settings.
- **Font:** Nunito from Google Fonts; it's cached for offline use after the first load.
- **Plant photo date stamp** is an overlay label on the photo, not burned into the image.
- **Calendar** shows the next 14 days: events, dated reminders and the chores that come due each day; work/school schedules repeat on the chosen weekdays, and events marked **🎂 Every year** (birthdays, anniversaries) come back every year.
- **Budget tile** opens the EveryDollar app directly (never the website); if iPadOS doesn't recognise the app's link, the App Store page opens instead with an **Open** button. Bills this app tracks are edited in **Settings → Bills**.
- **Weather** for ZIP 78748 (south Austin) shows under the date and on the resting screen: now, today's high / low and chance of rain. It comes from Open-Meteo (free, no account; only that area's fixed coordinates are sent) every 30 minutes; offline it keeps the last reading.
- **Time zone** is always America/Chicago, even if the iPad is set to something else.
- Deleting an item leaves its old history records in the database (harmless, tiny).

## Roadmap

- **Google Calendar connection** — events already carry a `source` field so imported events can sit next to manual ones.
- **Phone access / sync** between the iPad and phones — needs a free cloud database such as Firebase or Supabase.
- **EveryDollar sync** — not possible today; EveryDollar has no public API.
