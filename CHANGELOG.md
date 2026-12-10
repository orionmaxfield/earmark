# Earmark changelog

Newest first. The version is shown in Settings > About.

## 0.20.5 (Dec 10, 2026) - branch `claude/earmark-dec10` (maintenance round, not merged)

Rebased onto main after the Mac mini merged the Audible ingest (bba3eb5, Dec 9). Small checks and polish; no change to sync, the database, settings or how anything counts.

Checks
- `node tests/all.js` now runs `tests/audible-ingest.test.mjs` too (the 40 checks the Audible ingest came with), so the suite is 717 checks, and the GitHub Actions workflow runs on Node 22 (the ingest test uses `node:sqlite`, which Node 20 doesn't have). The ingest test ends with the same "PASS  N passed, M failed" line as the others so the runner can count it.
- `tests/audible-ingest.test.mjs`: 6 new checks that the Audible ingest is inert until Orion creates the service token. With neither `AUDIBLE_SYNC_CLIENT_ID` nor `AUDIBLE_SYNC_EMAIL` set (production today) the job's own token is refused (401), a signed-in person at `/api/audible/ingest` is refused (403), the service token can't reach `/api/sync`, a person's sync works exactly as before, nothing is written, and the endpoint answers POST only. Also looked at and left alone: the app keeps the `aud` and `asin` fields the ingest writes on a book through sync (`writeLocal` copies every field) and through a restore (`cleanBackup` does too), so a device never strips them and the next night's run has nothing to redo.

Fixes
- Screen readers: the toast ("Saved", "Copied", "Note added" and the like) is now a live region (`role="status"`, read whole), so what it says is read out instead of appearing silently for two seconds. `tests/a11y.test.js` checks it (21 checks).

Offline and installing
- The web app manifest now carries `id` ("./", the same identity the app already had from its start URL, so nothing is reinstalled), `lang` and `dir`, matching the page. Chrome and Lighthouse flag a manifest without `id`.
- `tests/pwa.test.js` (46 checks, plain Node): the manifest parses and has the fields above; every icon it names exists, is a PNG and is the size it says; the page's favicons and Apple touch icon exist; every file `sw.js` precaches exists; the home-screen mark `sw.js` looks for before caching a page is in `index.html` (without it the app would never be cached for offline); the page and worker use the same skip-waiting, check-update and update-available messages; `sw.js` and each inline script in `index.html` compile (a syntax error would blank the whole app). The suite is now 770 checks.

Not changed: the Audible ingest itself (`functions/api/audible/ingest.js` and the service-token rule in `_middleware.js` are as the Mac mini merged them), the beta end date (still Nov 13, 2026), the service worker, the database.

Still for Orion: the Cloudflare Access service token (SITDOWN.md item 3) and the merge of this branch.

## 0.20.4 (Dec 10, 2026) - branch `claude/overnight-dec9` (overnight build, not merged)

A restore keeps every day inside 24 hours, and the Nov 18 screenshot walk is back in working order. No change to sync, the database, settings or how anything counts.

Fixes
- Restore from backup (and the imports that share its check): a day's sessions can no longer add up past 24 hours. The rule is the one logging has had since 0.18.2 (typed time) and 0.18.3 (timer time): on each day the sessions are taken in time order and each keeps what fits beside the ones before it, so the latest is trimmed to what is left, or left out when nothing is. Each one touched counts in the note after the restore ("1 value corrected"). Exactly 24 hours on a day is fine, and each day is checked on its own. Before this, a backup edited by hand (or from a build before 0.18.2) could restore 30 hours onto one day and hand out medals for it.

Checks
- `tests/backup.test.js`: 93 checks (13 new: exactly 24 hours stays, a minute over trims the latest session by time rather than by its place in the list, a full day drops the next session as a correction, two days are independent). The suite is now 677 checks.
- `tests/walk.js`: the Nov 18 screenshot walk (70-odd screens at iPhone size over rich, empty and first-run states) now lives in the repo and runs clean on this build. Its four steps that timed out on every build since Nov 18 were the script's own mistakes, not the app's: Previous clicked on the Week view where there is nothing earlier to show, the calendar chart style clicked off the Day view (the only view it is offered on), and two clicks at setup after its four screens had closed. Five more had broken since 0.20.0 made the first Home box "days this week", so Stats never opened. The details are in NOTES.md. It is pictures to look at, not pass/fail checks, so `node tests/all.js` leaves it out.

Not changed: nothing under `functions/api/audible` or any Audible import code, the beta end date (still Nov 13, 2026), the service worker.

## 0.20.3 (Dec 9, 2026) - branch `claude/overnight-dec9` (overnight build, not merged)

A restore checks every field, three controls get names for screen readers, and the checks now run as one suite. No change to sync, the database, settings or how anything counts.

Fixes
- Restore from backup (and the imports that share its check): the fields 0.20.0 added to a book are now looked over before anything is saved. A rating that isn't 1 to 5 stars, a format other than print or ebook, pages, words or a series number that aren't whole positive numbers, a speed outside 0.5x to 4x, a start date or an earlier read in the future, or a finish date after today (which drops the book out of the Year view) is set back to "none" and counted, while the book itself is kept. A medal store with junk in it (a level that isn't a whole number, or an entry that isn't an object) no longer merges as junk levels. The note after a restore says both counts: "Restored from your backup (2 damaged entries skipped, 1 value corrected)". Backups written by this version restore with no corrections.
- Screen readers: the "where the hours are from" menus (first-run setup and Hours from the past) and the listening note box in the + sheet had no name, only a placeholder or nothing. They now read "Where the hours are from" and "Note". Found by a headless scan of every button, link, input, select, image and dialog on the page; nothing else was missing.

Checks
- `node tests/all.js` runs every test file and adds up the counts. Files: `tests/reminders.test.js` (94 reminder checks in 6 timezones), `tests/backup.test.js` (80 checks of the BACKUP-CLEAN block, Node only), `tests/a11y.test.js` (20 checks in headless Chromium: names, unique ids, named dialogs, inert closed sheets, Escape and Tab in a question over a sheet, no page errors; this is the Dec 6 pop-up smoke check brought into the repo). The a11y file needs Playwright: it looks in `node_modules`, then `PLAYWRIGHT_DIR`, then sibling projects, and says SKIP when there is none.
- Before this change: 94 x 6 reminder checks and no checks on restore or names; the a11y file fails 4 checks on 0.20.2.

Not changed: nothing under `functions/api/audible` or any Audible import code, the beta end date (still Nov 13, 2026), the service worker.

## 0.20.2 (Dec 6, 2026) - preview branch `earmark-0.20.1-preview`

Keyboard and screen-reader fixes for pop-ups. No change to data, sync or how anything counts.

- Escape answers a question (Delete this book? and the like) as Cancel, and no longer closes the sheet behind it while leaving the question up. Tab stays inside the question, and focus goes back to where it was.
- A closed sheet (Add, Edit book) can no longer be reached with Tab or read by a screen reader. Opening one moves focus into it; closing gives focus back.

## 0.20.1 (Dec 6, 2026) - preview branch `earmark-0.20.1-preview`

Small screen-reader fixes. No change to data, sync or how anything counts.

- The bottom bar tells a screen reader which tab you are on (Bookshelf or Home).
- The medal pop-up is announced by its title when it opens.

## 0.20.0 (Nov 28, 2026) - preview branch `earmark-0.20.0-preview`

Days you read, not minutes you log. Earmark is now a bookshelf first.

New: mark the days you read
- **I read today** on Home marks today. Tap again to unmark it. A day you mark counts toward your streak the same as a day with enough time logged.
- **This week** on Home: a circle for each day. Tap a day to mark or unmark it.
- **Days you read** (Mark earlier days on Home, or + › Mark days you read): a calendar, a month at a time, up to a year back. Tap each day you read or listened. Days with time logged show a dot, and they count already.
- Logging time is optional. It still works as before, and it's renamed "Add listening time" in the + menu.
- The streak reminder (and its card on Home) now says "Read or listened today? Tap I read today to keep it alive." The card's button is I read today. Marking today means no reminder tonight.

New: a finished book counts its full length
- When you finish a book, its full length counts toward your total, rank and hour medals, whatever speed you listened at. A 16-hour book is 16 hours even at 1.6×. Speed is optional, in the book's details, and only shows how much of your own time it took.
- Those hours are shared across the days you marked or logged while reading it: from the day you started it, or else the day after the book you finished before it, to the day you finished it, 90 days at most. So they show in your week, month and charts. Time logged to the book is taken off first, so nothing counts twice. A book finished with no days marked counts toward the lifetime total only, as before.
- Home's week and month boxes, the weekly hours goal and the charts include these hours. The first box is now days read this week.

New: bookshelf
- Format: audiobook, print or ebook. Print and ebooks take a page count, and the hours are optional: type the hours it took, or leave them blank and Earmark estimates them from the pages at 40 pages an hour.
- Ratings: 1 to 5 stars, on the finished-book card or in the book's details.
- Rereads: Listen again (or Read again) on a finished book keeps that finish and starts it over. Each finish counts the full length again. "Finished N times" can also be set by hand for books finished before Earmark.
- Shelf sorts: Your rating, Series (grouped, in series order), Author (grouped by last name) and Most finished, as well as the ones before.
- The finished-book card has stars and a "Mark the days you listened" button.

New: stats and goals
- Stats has "Books and days": books this year and this month, days read this year, books a month over the last 12 months, your average rating, and a chart of books finished each month (rereads included).
- Goals: "Days a week" (5 unless you change it) replaces the daily minutes goal. The weekly hours goal stays.

Your data
- Nothing you have is changed or lost. Logged time, streaks, books and medals all stay. Medal levels never go down.
- Totals only go up: a finished book's length is counted the same way as before, now also on the days you read it.
- Days you mark sync to your account as their own records, and are in backups. A backup Merge adds the days read from the backup; Replace takes the backup's days.
- Devices still on 0.19 ignore the new day records until they update. The server accepts the new kind.

Checks: `node tests/reminders.test.js`, plus checks in a browser emulator of 0.19 data (totals and streaks unchanged), marking and unmarking days, finished-book hours on the days read, rereads, print books, sync records and a backup round trip.

## 0.19.0 (Nov 18, 2026) - preview branch `earmark-0.19.0-preview`

New: Streak reminders (Settings > Notifications). The "Coming soon" row is gone.
- A switch and a time ("Remind me at", 8:00 PM unless you change it). Off until you turn it on.
- One reminder a day at that time on your phone's clock, and only if today doesn't count toward your streak yet. It names the streak: "Keep your 12-day streak going. Nothing logged yet today. 5 minutes keeps it alive." If you've logged a little but not enough it says how close you are ("You've logged 2 minutes today. 3 more and today counts."), if a rest day is saved it says so, and with no streak it reads "Start a new streak today".
- Turning it on first explains what it does in Earmark's own box, then your device asks about notifications. Not now leaves it off and the device is never asked.
- Notifications blocked, or a browser that has none: the switch still works. The note under it says how to allow them, and the reminder shows as a card at the top of Home (with a Log button) when you open Earmark after your time. On iPhone in Safari the note says to add Earmark to the Home Screen first.
- Where the reminder comes from: while Earmark is open, a card on Home. While it is in the background, a notification. When it is fully closed, a notification only where the phone lets Earmark wake up by itself (installed on Android or desktop Chrome); everywhere else, iPhone included, the card is waiting on Home the next time you open it.
- "Send a test reminder" shows one right away so you can see what it looks like.
- Turned on, or the time moved, after tonight's time has already passed: nothing pops up tonight; it starts with the next time.
- Tapping the notification opens Earmark. The X on the card puts it away for the day.
- The switch and time are kept on this device only (notification permission is per device). Nothing new is stored on the server or synced. Sign out and Reset all data forget them.

Limits to know
- A notification at the exact minute with the app fully closed, on every phone, needs server-sent push. That is not in this version.
- A closed app is only told about listening logged on this device. If you logged on another device, a closed Android app can still remind you; opening Earmark corrects it.
- A closed app keeps reminding for 7 days after it was last opened, then waits until you open it again.

Checks: `node tests/reminders.test.js` (the reminder rules, in six timezones including daylight-saving days).

Not changed: no database or sync changes, and the beta end date (still Nov 13, 2026).

## 0.18.3 (Nov 18, 2026) - preview branch `earmark-0.18.3-preview`

Fixes
- Timer: timer time now follows the same rule as typed time, a day holds 24 hours. If a timer's time doesn't fit beside what is already logged on a day, Earmark keeps what fits and a box says how much was left off and for which day ("Logged 10h of your timer. 1h 30m was left off..."). If nothing fits, the form stays open and the timer's time is still there to change or discard. Typing more than the timer ran (30 in the hours box) is stopped the same way as typed time.
- Timer: a second timer can no longer replace time that isn't logged yet. Stopping a timer, closing the form, then starting and stopping another used to drop the first one's time without a word. Now the form shows "1h from your timer isn't logged yet" with a Log it button until it is logged or discarded.
- Timer: after you stop a timer the form says "Timer stopped at 40m" instead of offering to start a timer again.
- Genre: books picked from search already arrive with their genre from the book database (checked, and the old to-do note in the code is gone). A book with no genre now reads "No genre" in Edit book, and a genre this version doesn't know no longer shows as a blank box.
- Quick start from Audible: minutes over 59 carry into the hours (100 hrs 75 mins adds 101h 15m) instead of being cut to 59. Same on the first-run setup page.

Checked, nothing to change: the app has no browser alert, confirm or prompt boxes left; every question already uses Earmark's own box.

Not changed: no database or sync changes, no new settings, the beta end date (still Nov 13, 2026).

## 0.18.2 (Nov 18, 2026) - preview branch `earmark-0.18.2-preview`

Fixes
- Logging: typed time can no longer take today past 24 hours. Typing 30 in the hours box (a slip for 30 minutes) used to log 30 hours at once and hand out several medals. Now the form stays open and says why. Timer time is unchanged (0.18.3 gives the timer the same limit).
- Logging: the button adds hours and minutes up, so 1 hour and 90 minutes reads "Log 2h 30m" instead of "Log 1h 90m".
- Stats: averages start on the first day you listened. A listener three days in used to see "Daily average 10m over 14 days" and "Weekly average 11m over 12 weeks"; now it is "45m over 3 days" and "2h 15m over 1 week".
- Stats: the Trend tile no longer compares with time before you started ("2h 15m more than the 12 months before", "more this year than 2025"). It shows "No earlier listening to compare yet" until there is an earlier period with listening in it.
- Books: a finish date can't be in the future (Edit book, Add a book and the + sheet). The date field's limit isn't enforced everywhere (typed dates, some phone pickers), and a book saved with a 2027 date dropped out of the Bookshelf's "Year" view.
- Books: minutes over 59 in a book's length carry into the hours (8 h 75 min saves as 9h 15m) instead of being cut to 59.

Not changed: no database or sync changes, no new settings, the beta end date (still Nov 13, 2026).

## 0.18.1 (Nov 18, 2026)

- A new day shows up without reopening the app; yesterday's "Logged today" notes clear, and a note logged just after midnight stays.
- "See all" on Home opens the Bookshelf on the books it names and clears a shelf search.
- Add a book's finish date allows today after midnight.
- The welcome page reads correctly after the planned beta end date.

## 0.18.0

- Stricter duplicate checks, Bookshelf search, a shorter Home, Find cover lists every edition.
