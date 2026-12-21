# Goals

A personal goal tracker: eight areas (Spiritual, Physical, Emotional, Social, Intellectual, Financial, Work, Home), steps with
progress bars, repeating goals (daily, weekly, monthly), streaks, a weekly view, reminders, photos, and a
backup file. Phone-first, dark, installable (Add to Home Screen).

- Static site, no build step, plain JavaScript. Files at the repo root are the site.
- All data lives in the browser's localStorage on the device. Nothing is sent to a server.
- `logic.js` is the rules (dates, progress, streaks, repeats, backup checks); `app.js` is the screens.

## Monthly goals (1.1.0)

- Repeat has "Every month" (same day number; the 31st becomes the last day of a short month, then goes
  back to the 31st) and "First Saturday of every month". Saved as `repeat: "monthly"` plus
  `monthRule: "first-sat"` or `monthDay`. Marking it done moves it to the next month; the chip reads
  "Done this month" and the streak counts months in a row.
- "Ends at" is an optional end time (needs a reminder time, which is the start). The calendar file then
  runs start to end, with a monthly rule (`FREQ=MONTHLY`, `BYDAY=1SA` for the first Saturday).

## Starter goals

`SEEDS` in `logic.js` holds goals Orion asked to have put in for him, with fixed ids. Because data lives
in each browser, they are added by the app itself the first time it opens on a device (and when a backup
from before the set is restored). Each set is added once: its key is saved in `settings.seeds`, which
travels with the backup, so a goal he edits stays edited and one he deletes stays deleted. Nothing
already there is changed or removed. To add another set, append to `SEEDS` with a new key.

- `spiritual-2027`: Christlike attributes inventory (monthly from Jan 1, 2027); Temple, then lunch out
  (first Saturday, 9 AM to 3 PM, from Jan 2, 2027); Read one Christ-centered book (monthly, due the last
  day of the month, from Jan 31, 2027).

- `goals-2027` (1.2.0): the other 17 goals for 2027 across Physical, Emotional, Social, Intellectual, Financial,
  Work and Home. 1.2.0 also adds month rules like `3-sat` / `2-fri` / `4-fri` and `weekdays: true` on daily goals.

## Goals as data (2.0.0)

Every goal carries `year`, `area`, `kind` (`check` = yes/no by its repeat, `quarterly` = milestones as steps,
`number` = toward a target), `target`, `stretch`, `start`, `unit`, `entries` (`[{d, v}]`, one per day),
`startDate` and `retired`. Older goals get these filled in on load (`cleanGoal`); nothing they had is changed.
`applyTypes` (seed key `types-2027`) gives the 2027 starter goals their kinds and targets once.

- Check-in (`#/checkin`): one tap per daily / weekly / monthly goal (`checkOff`), milestone ticks, a number box.
- Progress (`#/progress`): percent on track per goal and area (`onTrack`, `areaOnTrack`), streaks, a trend line
  for number goals, and the monthly summary (`monthSummary`) with Copy and Download.
- Settings > Goals by year (`#/manage`): edit, retire / bring back, and "Start next year from this year"
  (`copyYear`: fresh copies, old year untouched). A year before the current one is read-only on these screens.

## Keyboard and screen readers (2.0.1)

The Dec 6 polish (branch `goals-polish-dec6`, made on 1.0.0) carried over: the screen is a `<main>` and is
no longer `aria-live` (a screen reader stops re-reading the whole page on every redraw; the toast still
announces), the browser tab is named after the open screen ("Check-in · Goals"), the bottom bar marks the
open tab with `aria-current`, progress bars have a name, Escape cancels a question and Tab stays inside it,
and after a question or a step tick the keyboard focus goes back where it was. Service worker cache `v6`.

## 2.0.2

Two one-line fixes: the manifest description says eight areas (it said four), and the service worker's
`SHELL` list now includes `icons/icon-maskable-512.png`, which the manifest names. Service worker cache `v7`.
`package.json` added with the two test scripts (below); the site itself is unchanged and still has no build step.

## 2.0.3

Maintenance, no new features. Choose photo and Restore a backup can be reached with Tab (the file
input is in the page at 1px instead of hidden; the button-shaped label shows the focus ring). The two
form errors (no title, wrong passcode) are `role=alert`, named by the field's `aria-describedby`, and
the field is `aria-invalid` until something is typed. If the saved data in localStorage cannot be read,
it is copied to `goals.v1.unreadable` before the fresh start is saved over it, a toast says so, and
restoring a backup removes the copy (before, the first save quietly wrote over it). Service worker
cache `v8`. Tests: logic 37, UI 158.

## Core values (2.1.0)

`settings.values` holds up to five core values, each `{ name, why }` (`cleanValues`), and travels with a backup.
Home shows them at the top (tap to edit, `#/values`), Settings links to the same screen, and the monthly summary
names them under its title. A goal can say which value it serves (`value`, the "Serves which value?" box on the
goal form); the goal screen shows it and Home counts the goals serving each value. The values are personal, so
they are not in this repo: `#/values?set=Name~meaning|Name~meaning` (each part URL-encoded, `valuesToText` /
`valuesFromText`) opens the form filled in, and nothing is saved until Save is tapped. Service worker cache `v9`.

## Wellness wheel look (2.2.0)

Home leads with "Need a new goal? Let's do it!", the core values, then Active goals: a wheel of the eight areas
(each wedge shows its count and opens that area) over solid color tiles, then Upcoming ("You're all caught up!"
when nothing is due). Area screens have a back button, the area name and a + button, Active / Completed, and a
ring picture when a tab is empty. The goal form is in groups (title and steps; areas of growth; when and repeat;
tracking; value, details and photo).

A goal can count toward several areas: `area` is its main one (its color) and `areas` holds the others
(`inArea`, `goalAreas`). Area counts, area screens, on-track and Progress include it in every area it has; the
monthly summary lists it once, under its main area, with "(also ...)". On the form the first area ticked is the
main one; unticking it moves the main to the next ticked. Service worker cache `v10`.

## Deploy

Cloudflare Pages project `earmark`, branch `goals` of github.com/orionmaxfield/earmark (remote `pages`).
A push to `goals` publishes https://goals.earmark-eue.pages.dev (behind Cloudflare Access). Roll back by
pushing the previous commit back to `goals`.

## Tests

    node tests/logic.test.js                      # rules, no browser needed
    node tests/ui.js <path to playwright module>  # phone walk-through at 390 and 320 wide, headless

Or through `package.json`: `npm test` runs the logic checks; `PLAYWRIGHT_DIR=<path to playwright module> npm run test:ui`
runs the phone walk-through (locally that path is `../strive/node_modules/playwright`).

## Things to know

- Reminders show while the app is open. A website cannot ring a closed phone, so each dated goal has
  "Add to my calendar" (a calendar file with an alert).
- The optional passcode is a screen lock (stored hashed), not encryption.
- Photos are shrunk to 900px JPEGs before saving. Browser storage is about 5 MB, so roughly 30 to 50 photos.
- Clearing the browser's site data erases the goals. Use Settings > Save a backup.
