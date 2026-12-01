# Goals

A personal goal tracker: four areas of growth (Spiritual, Social, Physical, Intellectual), steps with
progress bars, repeating goals (daily, weekly), streaks, a weekly view, reminders, photos, and a
backup file. Phone-first, dark, installable (Add to Home Screen).

- Static site, no build step, plain JavaScript. Files at the repo root are the site.
- All data lives in the browser's localStorage on the device. Nothing is sent to a server.
- `logic.js` is the rules (dates, progress, streaks, repeats, backup checks); `app.js` is the screens.

## Tests

    node tests/logic.test.js                      # rules, no browser needed
    node tests/ui.js <path to playwright module>  # phone walk-through at 390 and 320 wide, headless

## Things to know

- Reminders show while the app is open. A website cannot ring a closed phone, so each dated goal has
  "Add to my calendar" (a calendar file with an alert).
- The optional passcode is a screen lock (stored hashed), not encryption.
- Photos are shrunk to 900px JPEGs before saving. Browser storage is about 5 MB, so roughly 30 to 50 photos.
- Clearing the browser's site data erases the goals. Use Settings > Save a backup.
