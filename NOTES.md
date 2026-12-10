# Notes

Working notes between versions. What each version does is in `README.md`; this file is for what is
still open.

## Dec 9, 2026 (overnight, branch `claude/overnight-dec9`, not deployed)

- **2.0.1: the Dec 6 keyboard and screen-reader polish is now in the 2.0 line.** Branch
  `goals-polish-dec6` (Goals 1.0.1 and 1.0.2) was made on 1.0.0 and never reached 1.1 / 1.2 / 2.0.0,
  so the live 2.0.0 still re-read the whole screen on every redraw, had no `aria-current` on the tab
  bar, and lost keyboard focus after a question or a step tick. Both commits were cherry-picked onto
  2.0.0 (the only conflicts were the version strings) and `tests/ui.js` gained their six keyboard
  checks: logic 37 passed, UI 148 passed (was 142) at 390 and 320 wide. Version 2.0.1, cache `v6`.
  Once this is merged, `goals-polish-dec6` is fully included and can be deleted.

## Open items (ranked)

1. `manifest.webmanifest` still says "four areas of growth" (there are eight), and the service
   worker's `SHELL` list does not include `icons/icon-maskable-512.png`, which the manifest names.
   Two one-line fixes; no decision needed.
2. `tests/ui.js` needs a path to a Playwright install (it borrows `strive/node_modules/playwright`
   today). A `package.json` with `"test"` and `"test:ui"` scripts, or a line in the README naming the
   shared path, would make the two commands one `npm test`.
3. Branch housekeeping: local `main` is still 1.0.0 while `goals` (the deploy branch) carries 2.0.0.
   Either fast-forward `main` to the deploy branch or drop it, so there is one obvious trunk.
