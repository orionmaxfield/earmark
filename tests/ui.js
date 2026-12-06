/* Phone walk-through in headless Chromium against a local copy.
   Run: node tests/ui.js <path to playwright module>   (screenshots land in tests/shots/) */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os");
const { chromium } = require(process.argv[2] || "playwright");
const ROOT = path.join(__dirname, ".."), SHOTS = path.join(__dirname, "shots");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".txt": "text/plain" };
const CSP = (fs.readFileSync(path.join(ROOT, "_headers"), "utf8").match(/Content-Security-Policy: (.*)/) || [])[1];

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end("not found"); }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Content-Security-Policy": CSP, "Cache-Control": "no-store" });
  res.end(fs.readFileSync(file));
});

let passed = 0, failed = 0;
function ok(cond, name, extra) {
  if (cond) passed++; else { failed++; console.log("FAIL " + name + (extra ? "  -> " + extra : "")); }
}

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port + "/";
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
  page.on("dialog", (d) => { errors.push("browser dialog: " + d.message()); d.dismiss(); });
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + ".png"), fullPage: true });
  const noSideScroll = async (n) => ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll: " + n);
  const text = (sel) => page.locator(sel).first().innerText();
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem("goals.v1")));
  // "undo" is a same-visit convenience and is dropped on every load, so leave it out when comparing
  const stable = async () => JSON.stringify(await state(), (k, v) => (k === "undo" ? null : v));
  const todayYmd = await (async () => { await page.goto(base); return page.evaluate(() => GoalsLogic.ymd(new Date())); })();

  // a big test photo (2400x1600)
  const big = await browser.newPage({ viewport: { width: 2400, height: 1600 } });
  await big.setContent('<body style="margin:0;background:linear-gradient(45deg,#f5a524,#4aa3ff);height:100vh"></body>');
  const photoPath = path.join(os.tmpdir(), "goals-test-photo-" + process.pid + ".png");
  await big.screenshot({ path: photoPath }); await big.close();

  /* 1. Home, empty */
  ok((await text("h1")) === "What are we working on today?", "home heading");
  ok((await page.locator(".tile").count()) === 4, "four area tiles");
  ok((await page.locator(".tile .name").allInnerTexts()).join() === "Spiritual,Social,Physical,Intellectual", "tile names");
  ok((await page.locator(".tile .count").allInnerTexts()).join() === "0,0,0,0", "tiles start at 0");
  ok((await page.locator(".idea").count()) === 4, "goal ideas shown");
  ok(await page.locator("#add-goal").isVisible(), "add-goal button");
  await noSideScroll("home empty"); await shot("01-home-empty");

  /* 2. New goal form: validation, then a full goal */
  await page.click("#add-goal");
  await page.waitForSelector("#f-title");
  ok((await text("h1")) === "New goal", "form opens");
  await page.click('button[type=submit]');
  ok(await page.locator("#f-err").isVisible(), "title is required");
  const evil = '<img src=x onerror="window.__xss=1"> Morning run';
  await page.fill("#f-title", evil);
  await page.locator('.areas label:has(input[value="physical"])').click();
  await page.fill('input[name="step"]', "Lay out shoes");
  await page.click('[data-act="addsteprow"]');
  await page.locator('input[name="step"]').nth(1).fill("Run 2 miles");
  await page.click('[data-act="addsteprow"]'); // left blank on purpose
  await page.fill("#f-date", todayYmd);
  await page.fill("#f-rem", "23:59");
  await page.fill("#f-details", "Why: energy for the day.\nSecond line.");
  await page.setInputFiles("#f-file", photoPath);
  await page.waitForSelector("#f-photo img");
  await noSideScroll("form"); await shot("02-form");
  await page.click('button[type=submit]');
  await page.waitForSelector(".steps");
  let s = await state();
  ok(s.goals.length === 1 && s.goals[0].area === "physical", "goal saved in Physical");
  ok(s.goals[0].steps.length === 2, "blank step dropped");
  ok(/^data:image\/jpeg;base64,/.test(s.goals[0].photo), "photo stored as a JPEG data URL");
  const dims = await page.evaluate((src) => new Promise((r) => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = src; }), s.goals[0].photo);
  ok(dims[0] === 900 && dims[1] === 600, "photo downsized to 900 wide", dims.join("x"));
  ok(s.goals[0].photo.length < 200000, "photo is small", s.goals[0].photo.length + " chars");
  ok((await text("h1")).includes("<img src=x") && !(await page.evaluate(() => window.__xss)), "title shown as plain text, not run as HTML");
  ok(await page.locator("img.photo").isVisible(), "photo shown on the goal");
  ok((await text(".details")).includes("Second line."), "details shown");
  await shot("03-goal");

  /* 3. Steps and progress */
  await page.locator(".step").nth(0).click();
  ok((await text("#pct")) === "50%", "one of two steps = 50%");
  await page.goto(base + "#/");
  ok((await page.locator('.tile[data-area="physical"] .count').innerText()) === "1", "Physical tile counts 1 active");
  ok((await page.locator('.tile[data-area="physical"] .bar').getAttribute("aria-valuenow")) === "50", "Physical tile bar at 50%");
  ok((await page.locator('.tile[data-area="social"] .count').innerText()) === "0", "other tiles stay 0");
  ok((await text("#upcoming")).includes("Today"), "goal listed under Upcoming, Today");
  ok((await text("#streak")).includes("1"), "streak chip shows 1 day");
  await shot("04-home-one-goal");
  await page.reload();
  ok((await page.locator('.tile[data-area="physical"] .count').innerText()) === "1", "data still there after reload");

  await page.locator("#upcoming .goal").first().click();
  await page.locator(".step").nth(1).click();
  ok(await page.locator("#toast").isVisible() && (await text("#toast")).includes("Goal done"), "last step finishes the goal (toast)");
  ok((await text("#pct")) === "100%", "finished goal = 100%");
  await page.click("#toast button"); // Undo
  ok((await text("#pct")) === "50%" && !(await state()).goals[0].completedAt, "Undo reopens it");
  await page.locator(".step").nth(1).click();
  await page.goto(base + "#/area/physical");
  ok((await page.locator(".goal").count()) === 0 && (await text(".empty")).includes("No active"), "Active tab is empty after finishing");
  await page.click('.tabs a:has-text("Completed")');
  await page.waitForSelector('.tabs a[aria-selected="true"]:has-text("Completed")');
  ok((await page.locator(".goal").count()) === 1 && (await text(".goal")).includes("Done"), "Completed tab lists it");
  await noSideScroll("area"); await shot("05-area-completed");

  /* 4. Repeating goal */
  await page.goto(base + "#/new/spiritual");
  ok(await page.locator('input[name="area"][value="spiritual"]').isChecked(), "area preset from the tile");
  await page.fill("#f-title", "Read scriptures");
  await page.selectOption("#f-rep", "daily");
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-act="complete"]');
  s = await state();
  ok(s.goals[1].repeat === "daily" && s.goals[1].date === todayYmd, "daily goal starts today");
  ok((await text('[data-act="complete"]')) === "Done for today", "daily goal button wording");
  await page.click('[data-act="complete"]');
  ok((await text(".meta")).includes("Done today"), "daily goal shows Done today");
  ok((await text("#app")).includes("Next: Tomorrow"), "daily goal rolls to tomorrow");
  ok((await state()).goals[1].history.length === 1, "daily history recorded");
  await shot("06-daily-done");
  await page.goto(base + "#/area/spiritual");
  ok((await page.locator(".goal").count()) === 1, "daily goal stays on the Active tab");

  /* 5. Overdue + idea */
  const past = await page.evaluate(() => GoalsLogic.addDays(GoalsLogic.ymd(new Date()), -3));
  await page.goto(base + "#/new");
  await page.fill("#f-title", "Call Grandpa");
  await page.locator('.areas label:has(input[value="social"])').click();
  await page.fill("#f-date", past);
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-act="complete"]');
  await page.goto(base + "#/");
  ok((await text("#upcoming")).includes("Overdue") && (await page.locator("#upcoming .chip.warn").count()) === 1, "overdue goal flagged on Home");
  const ideaTitle = await page.locator(".idea").nth(3).getAttribute("data-title");
  await page.locator(".idea").nth(3).click();
  ok((await page.inputValue("#f-title")) === ideaTitle && await page.locator('input[name="area"][value="intellectual"]').isChecked(), "idea fills the new-goal form");
  await page.fill('input[name="step"]', "First step");
  await page.click('button[type=submit]');
  await page.waitForSelector(".steps");

  /* 6. Edit keeps ticks; add a step from the goal page; delete with an in-app box */
  await page.fill('[data-form="addstep"] input', "Second step");
  await page.press('[data-form="addstep"] input', "Enter");
  ok((await page.locator(".step").count()) === 2, "step added from the goal page");
  await page.locator(".step").nth(0).click();
  await page.click('a:has-text("Edit")');
  await page.fill("#f-title", "Edited idea");
  await page.click('button[type=submit]');
  await page.waitForSelector(".steps");
  ok((await text("h1")) === "Edited idea" && (await page.locator('.step[aria-checked="true"]').count()) === 1, "edit keeps the ticked step");
  await page.click('[data-act="delete"]');
  ok(await page.locator("#dialog .sheet").isVisible(), "delete asks first (in-app box)");
  await page.click("#dialog [data-no]");
  ok((await state()).goals.length === 4, "Cancel keeps the goal");
  await page.click('[data-act="delete"]'); await page.click("#dialog [data-yes]");
  ok((await state()).goals.length === 3, "Delete removes it");

  /* 7. Week view */
  await page.goto(base + "#/");
  await shot("07-home-full"); await noSideScroll("home full");
  await page.click('#tabbar a[data-tab="week"]');
  await page.waitForSelector("#wk-total");
  ok((await text("h1")) === "This week", "week screen opens");
  const total = +(await text("#wk-total"));
  ok(total === 5, "week counts what got done (2 steps + goal + daily + 1 step of the deleted goal)", String(total));
  ok((await text("#st-cur")) === "1" && (await text("#st-best")) === "1", "streak 1 day, best 1");
  ok((await page.locator(".day.has").count()) === 1 && (await page.locator(".day.today.has").count()) === 1, "today is marked in the 7-day strip");
  await noSideScroll("week"); await shot("08-week");
  await page.click('a:has-text("Earlier")');
  await page.waitForSelector(".empty");
  ok((await text(".empty")).includes("Nothing checked off"), "earlier week is empty");

  /* 8. Backup: export, wipe, restore */
  await page.goto(base + "#/settings");
  await noSideScroll("settings"); await shot("09-settings");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="export"]')]);
  const backupPath = path.join(os.tmpdir(), "goals-test-backup-" + process.pid + ".json");
  await dl.saveAs(backupPath);
  const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  ok(dl.suggestedFilename() === "goals-backup-" + todayYmd + ".json" && backup.state.goals.length === 3 && backup.state.log.length === 5, "backup file has the goals and history");
  const before = await stable();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.goto(base + "#/");
  ok((await page.locator(".tile .count").allInnerTexts()).join() === "0,0,0,0", "wiped: tiles back to 0");
  await page.goto(base + "#/settings");
  await page.setInputFiles("#import-file", backupPath);
  await page.waitForSelector("#dialog .sheet");
  ok((await text("#dialog")).includes("3 goals"), "restore says what the file holds");
  await page.click("#dialog [data-yes]");
  await page.waitForSelector(".tiles");
  ok((await stable()) === before, "restore brings back exactly the same data");
  const junk = path.join(os.tmpdir(), "goals-test-junk-" + process.pid + ".json");
  fs.writeFileSync(junk, "not json at all");
  await page.goto(base + "#/settings");
  await page.setInputFiles("#import-file", junk);
  await page.waitForSelector("#toast:not([hidden])");
  ok((await text("#toast")).includes("not a Goals backup") && (await stable()) === before, "a junk file is refused and nothing changes");

  /* 9. Calendar file */
  await page.goto(base + "#/area/social");
  await page.locator(".goal").first().click();
  const [ics] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="ics"]')]);
  const icsPath = path.join(os.tmpdir(), "goals-test-" + process.pid + ".ics");
  await ics.saveAs(icsPath);
  ok(/BEGIN:VEVENT[\s\S]*SUMMARY:Call Grandpa/.test(fs.readFileSync(icsPath, "utf8")), "calendar file downloads");

  /* 10. Reminder pops up while the app is open */
  await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem("goals.v1"));
    const g = st.goals.find((x) => x.title === "Call Grandpa");
    g.date = GoalsLogic.ymd(new Date()); g.reminder = "00:00";
    localStorage.setItem("goals.v1", JSON.stringify(st)); localStorage.removeItem("goals.fired");
  });
  await page.goto(base + "#/"); await page.reload();
  await page.waitForSelector("#toast:not([hidden])");
  ok((await text("#toast")) === "Reminder: Call Grandpa", "reminder shows when its time has come");
  await page.reload(); await page.waitForTimeout(300);
  ok(await page.locator("#toast").isHidden(), "reminder shows once, not on every open");

  /* 11. Passcode */
  await page.goto(base + "#/settings");
  await page.fill('[data-form="lock"] input', "2468");
  await page.click('[data-form="lock"] button[type=submit]');
  await page.waitForSelector('[data-act="unlockoff"]');
  const lockRec = await page.evaluate(() => localStorage.getItem("goals.lock"));
  ok(lockRec && !lockRec.includes("2468"), "passcode is stored hashed, not as typed");
  await page.evaluate(() => sessionStorage.clear()); await page.goto(base + "#/"); await page.reload();
  ok((await page.locator(".lock").count()) === 1 && (await page.locator(".tile").count()) === 0 && await page.locator("#tabbar").isHidden(), "app opens locked, no goals visible");
  await shot("10-lock");
  await page.fill(".lock input", "1111"); await page.click(".lock button");
  await page.waitForSelector("#lock-err:not([hidden])");
  ok((await page.locator(".tile").count()) === 0, "wrong passcode stays locked");
  await page.fill(".lock input", "2468"); await page.click(".lock button");
  await page.waitForSelector(".tiles");
  ok(true, "right passcode unlocks");
  await page.goto(base + "#/settings");
  await page.click('[data-act="unlockoff"]'); await page.click("#dialog [data-yes]");
  ok((await page.evaluate(() => localStorage.getItem("goals.lock"))) === null, "passcode can be turned off");

  /* 11b. Keyboard: Escape cancels a question and focus goes back; a checked step keeps focus; the bar marks the open tab */
  await page.goto(base + "#/settings");
  await page.fill('[data-form="lock"] input', "2468");
  await page.click('[data-form="lock"] button[type=submit]');
  await page.waitForSelector('[data-act="unlockoff"]');
  await page.focus('[data-act="unlockoff"]'); await page.keyboard.press("Enter");
  await page.waitForSelector("#dialog:not([hidden])");
  await page.keyboard.press("Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
  ok(await page.evaluate(() => !!document.activeElement.closest("#dialog")), "Tab stays inside the open question");
  await page.keyboard.press("Escape");
  ok(await page.locator("#dialog").isHidden() && (await page.evaluate(() => localStorage.getItem("goals.lock"))) !== null, "Escape cancels the question and changes nothing");
  await page.waitForTimeout(50);
  ok(await page.evaluate(() => document.activeElement.getAttribute("data-act") === "unlockoff"), "focus returns to the button that asked");
  await page.click('[data-act="unlockoff"]'); await page.click("#dialog [data-yes]");
  ok((await page.evaluate(() => localStorage.getItem("goals.lock"))) === null, "passcode off again after the keyboard check");
  const kbId = await page.evaluate(() => {
    const st = JSON.parse(localStorage.getItem("goals.v1")), id = "kbtest1";
    st.goals.push(Object.assign({}, st.goals[0], { id: id, title: "Keyboard check", completedAt: "", repeat: "none", photo: "", undo: null,
      steps: [{ id: "kb-s1", text: "One", done: false, doneAt: "" }, { id: "kb-s2", text: "Two", done: false, doneAt: "" }] }));
    localStorage.setItem("goals.v1", JSON.stringify(st)); return id;
  });
  await page.goto(base + "#/goal/" + kbId); await page.reload();
  await page.waitForSelector('.step[data-id="kb-s1"]');
  await page.focus('.step[data-id="kb-s1"]'); await page.keyboard.press("Enter");
  ok(await page.evaluate(() => { const a = document.activeElement; return a.getAttribute("data-id") === "kb-s1" && a.getAttribute("aria-checked") === "true"; }), "a step checked by keyboard keeps the focus");
  await page.evaluate((id) => { const st = JSON.parse(localStorage.getItem("goals.v1")); st.goals = st.goals.filter((g) => g.id !== id); st.log = (st.log || []).filter((e) => e.g !== id); localStorage.setItem("goals.v1", JSON.stringify(st)); }, kbId);
  await page.goto(base + "#/week"); await page.reload();
  ok((await page.locator('#tabbar a[aria-current="page"]').count()) === 1 && (await page.locator('#tabbar a[aria-current="page"]').getAttribute("data-tab")) === "week", "the bottom bar marks the open tab");

  /* 12. Installable + offline */
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8"));
  ok(manifest.display === "standalone" && manifest.icons.every((i) => fs.existsSync(path.join(ROOT, i.src))), "manifest is valid and its icons exist");
  const swFiles = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8").match(/var SHELL = (\[.*?\]);/)[1];
  ok(JSON.parse(swFiles).every((f) => f === "./" || fs.existsSync(path.join(ROOT, f))), "every file the service worker saves exists");
  await page.goto(base + "#/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForTimeout(500);
  await ctx.setOffline(true);
  await page.reload();
  ok((await page.locator(".tile").count()) === 4 && (await page.locator('.tile[data-area="spiritual"] .count').innerText()) === "1", "opens offline with the goals");
  await ctx.setOffline(false);

  /* 13. Small phone (320 wide) */
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [n, h] of [["home", "#/"], ["area", "#/area/social"], ["form", "#/new"], ["week", "#/week"], ["settings", "#/settings"]]) {
    await page.goto(base + h); await page.waitForTimeout(80);
    await noSideScroll(n + " at 320"); await shot("320-" + n);
  }
  await page.goto(base + "#/area/social"); await page.locator(".goal").first().click();
  await noSideScroll("goal at 320"); await shot("320-goal");
  const small = await page.evaluate(() => Array.from(document.querySelectorAll("a.btn, button.btn, .step, #tabbar a")).filter((e) => e.offsetParent && e.getBoundingClientRect().height < 40).length);
  ok(small === 0, "buttons are finger-sized", small + " too small");

  ok(errors.length === 0, "no page errors, console errors or browser dialogs", errors.join(" | "));
  await browser.close(); server.close();
  [photoPath, backupPath, junk, icsPath].forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* fine */ } });
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
