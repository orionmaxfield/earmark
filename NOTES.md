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
- **2.0.2: the two one-line fixes and the test scripts.** Manifest description says eight areas,
  `SHELL` lists `icons/icon-maskable-512.png`, cache `v7`. `package.json` has `test` (logic) and
  `test:ui` (reads `$PLAYWRIGHT_DIR`). Open items 1 and 2 below are done.

## Dec 10, 2026 (maintenance, branch `claude/goals-dec10`, cut from `claude/overnight-dec9`, not deployed)

- **2.0.3**: keyboard-reachable file pickers, announced form errors, and an unreadable save is kept
  under `goals.v1.unreadable` instead of being overwritten (README, "2.0.3"). Logic 37, UI 158 (was
  148) at 390 and 320 wide. Cache `v8`. Each change is its own commit; none changes stored data.
- Found while testing: Playwright is loaded by `require()` from `tests/ui.js`, so a relative path
  argument (`../strive/node_modules/playwright`) is resolved from `tests/`, not from where the
  command was typed. Use an absolute path, or `PLAYWRIGHT_DIR=$PWD/../strive/node_modules/playwright npm run test:ui`.

## Dec 21, 2026 (2.1.0, branch `claude/goals-2.1.0`, cut from `claude/goals-dec10`)

- Orion asked (Dec 21) to have his goals set up before January, with his core values shown. All 20 starter goals
  were already in 2.0.0; 2.1.0 adds core values (README, "Core values") and carries the 2.0.1 to 2.0.3 polish to
  the deploy branch. Logic 38. His values go in from a set link, not from this repo (it is public).

## Open items (ranked)

1. ~~`manifest.webmanifest` "four areas" and the missing `icon-maskable-512.png` in `SHELL`~~ done in 2.0.2.
2. ~~`package.json` with `"test"` and `"test:ui"` scripts~~ done in 2.0.2; `test:ui` reads `$PLAYWRIGHT_DIR`.
3. Branch housekeeping: local `main` is still 1.0.0 while `goals` (the deploy branch) carries 2.0.0.
   Either fast-forward `main` to the deploy branch or drop it, so there is one obvious trunk.
4. `goals.v1.unreadable` (2.0.3) is only cleared by restoring a backup. If it is ever worth more, a
   Settings line could offer to download it as a file; a toast is enough for now.
5. The UI walk-through needs Playwright from another folder (`../strive`); a `tests/package.json` of
   its own would make the run self-contained at the price of a lockfile here.
