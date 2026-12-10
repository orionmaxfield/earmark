# Earmark notes

Working notes that don't belong in the changelog: what was looked into and what it turned out to be.

## The Nov 18 walk script's 4 timed-out steps (looked into Dec 10, 2026)

The screenshot walk written Nov 18 for 0.18.2/0.18.3 (`state/builder-tmp/nov18/earmark-0.18.3/walk.js`, also run on 0.19.0) listed the same four timed-out steps on every build: `stats-prev`, `stats-heat`, `ob-4`, `ob-5`. Run against 0.20.3 it listed nine. Each was checked in headless Chromium against the local `index.html` with the same mock data; none is an app bug, and the app was not changed.

- `stats-prev`: the walk clicked Previous on the Week view. The week chart covers 12 weeks (Aug 31 to Nov 22, 2026 at the walk's clock), and the mock data's earliest session is Sep 20, so there is no earlier listening to page to and the button is disabled, as `canPrev` says it should be. Playwright waits for a disabled button to become enabled, then times out. On the Day view (Nov 5 to 18) Previous is enabled and works.
- `stats-heat`: the walk picked the last chart style (the calendar) while still on the Week view. The calendar style is offered on the Day view only; elsewhere the menu shows it greyed out with "Day view only". Same disabled-button timeout.
- `ob-4`, `ob-5`: first-run setup is four screens (your name, hours so far, screenshots, you're set). The fourth click closes setup and lands on the welcome page. The walk clicked six times, so clicks five and six found nothing.
- New since 0.20.0 (`stats-day`, `stats-week`, `stats-month`, `stats-year`, `stats-style-menu`): the walk opened Stats from the Home box `[data-stats="day"]`. 0.20.0 made the first Home box "days this week", with no stats link, so the box no longer exists, Stats never opened, and every stats step after it failed too.

The corrected walk is `tests/walk.js` (serves the folder itself, finds Playwright the way `tests/a11y.test.js` does, writes screenshots to a temp folder unless told where). It opens Stats from the week box, tries Previous on the Day view and checks it is disabled on the Week view, picks the calendar style on the Day view and checks it is disabled off it, and clicks through setup's four screens and checks it has closed onto the welcome page. On 0.20.4 it runs 47 screens over the rich, empty and fresh states with no page errors, dialogs, console errors, sideways scrolling or failed steps. `node tests/all.js` does not run it (it is pictures to look at, not pass/fail checks), so it needs running by hand after a layout change.
