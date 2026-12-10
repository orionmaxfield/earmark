/* Runs every tests/*.test.js and tests/*.test.mjs in turn and adds up the lines they print.  node tests/all.js
   Each test file is on its own (no dependencies; a11y needs Playwright and says SKIP without it; the Audible ingest
   file needs Node 22.13 or later for node:sqlite). Each file ends with a line "PASS  N passed, M failed" (or FAIL). */
const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path");
const files = fs.readdirSync(__dirname).filter(f => /\.test\.m?js$/.test(f)).sort();
let bad = 0, passed = 0, failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: "utf8" });
  const out = (r.stdout + r.stderr).trim(), last = out.split("\n").pop();
  console.log(`${f}: ${last}`);
  if (r.status !== 0) { bad++; console.log(out.split("\n").filter(l => /^FAIL/.test(l) || /Error/.test(l)).slice(0, 40).join("\n")); }
  for (const m of out.matchAll(/(\d+) passed, (\d+) failed/g)) { passed += +m[1]; failed += +m[2]; }
}
console.log(bad ? `FAILED: ${bad} of ${files.length} test files (${passed} checks passed, ${failed} failed)` : `All ${files.length} test files pass (${passed} checks)`);
process.exit(bad ? 1 : 0);
