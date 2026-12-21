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
  // Sections 1 to 13 start from an empty app: mark the 2027 starter goals as already handed out.
  // Section 14 uses its own fresh phone, where they do arrive.
  await ctx.addInitScript(() => {
    if (!localStorage.getItem("goals.v1")) localStorage.setItem("goals.v1", JSON.stringify({ v: 1, goals: [], log: [], settings: { notify: false, seeds: ["spiritual-2027", "goals-2027"] } }));
  });
  let page = await ctx.newPage();
  const errors = [];
  const watch = (p) => {
    p.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    p.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text()); });
    p.on("dialog", (d) => { errors.push("browser dialog: " + d.message()); d.dismiss(); });
  };
  watch(page);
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
  ok((await page.locator(".tile").count()) === 8, "eight area tiles");
  ok((await page.locator(".tile .name").allInnerTexts()).join() === "Spiritual,Physical,Emotional,Social,Intellectual,Financial,Work,Home", "tile names");
  ok((await page.locator(".tile .count").allInnerTexts()).join() === "0,0,0,0,0,0,0,0", "tiles start at 0");
  ok((await page.locator(".idea").count()) === 8, "goal ideas shown");
  ok(await page.locator("#add-goal").isVisible(), "add-goal button");
  await noSideScroll("home empty"); await shot("01-home-empty");

  /* 2. New goal form: validation, then a full goal */
  await page.click("#add-goal");
  await page.waitForSelector("#f-title");
  ok((await text("h1")) === "New goal", "form opens");
  await page.click('button[type=submit]');
  ok(await page.locator("#f-err").isVisible(), "title is required");
  ok((await page.getAttribute("#f-err", "role")) === "alert" && (await page.getAttribute("#f-title", "aria-describedby")) === "f-err" && (await page.getAttribute("#f-title", "aria-invalid")) === "true", "the title error is announced and tied to the box");
  await page.fill("#f-title", "x");
  ok((await page.getAttribute("#f-title", "aria-invalid")) === null && await page.locator("#f-err").isHidden(), "typing clears the error mark");
  await page.focus("#f-details"); await page.keyboard.press("Tab");
  ok(await page.evaluate(() => document.activeElement.id === "f-file"), "Tab reaches Choose photo", await page.evaluate(() => document.activeElement.id || document.activeElement.tagName));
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
  const ideaTitle = await page.locator('.idea[data-area="intellectual"]').getAttribute("data-title");
  await page.locator('.idea[data-area="intellectual"]').click();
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
  await page.focus('[data-act="export"]'); await page.keyboard.press("Tab");
  ok(await page.evaluate(() => document.activeElement.id === "import-file" && !!document.activeElement.closest("label.file-btn")), "Tab reaches Restore a backup", await page.evaluate(() => document.activeElement.id || document.activeElement.tagName));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="export"]')]);
  const backupPath = path.join(os.tmpdir(), "goals-test-backup-" + process.pid + ".json");
  await dl.saveAs(backupPath);
  const backup = JSON.parse(fs.readFileSync(backupPath, "utf8"));
  ok(dl.suggestedFilename() === "goals-backup-" + todayYmd + ".json" && backup.state.goals.length === 3 && backup.state.log.length === 5, "backup file has the goals and history");
  const before = await stable();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.goto(base + "#/");
  ok((await page.locator(".tile .count").allInnerTexts()).join() === "0,0,0,0,0,0,0,0", "wiped: tiles back to 0");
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
  ok((await page.getAttribute("#lock-err", "role")) === "alert" && (await page.getAttribute(".lock input", "aria-invalid")) === "true" && await page.evaluate(() => document.activeElement.name === "code"), "the wrong-passcode line is announced and the box is marked");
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
  ok((await page.locator(".tile").count()) === 8 && (await page.locator('.tile[data-area="spiritual"] .count').innerText()) === "1", "opens offline with the goals");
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

  /* 14. A phone that has never had the 2027 Spiritual goals gets them once */
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true });
  await ctx2.addInitScript(() => { // this phone already holds a goal saved by version 1.0.0 (no seed list)
    if (!localStorage.getItem("goals.v1") && !sessionStorage.getItem("t-wiped")) localStorage.setItem("goals.v1", JSON.stringify({ v: 1, log: [], settings: { notify: false },
      goals: [{ id: "old-1", title: "Old goal from before", area: "spiritual", steps: [{ id: "s1", text: "kept step", done: true, doneAt: "2026-12-01" }], date: "", reminder: "", details: "keep", photo: "", repeat: "none", createdAt: "2026-12-01", completedAt: "", history: [] }] }));
  });
  page = await ctx2.newPage(); watch(page);
  await page.goto(base);
  await page.waitForSelector(".tiles");
  ok((await text("#toast")).includes("20 new goals added for 2027"), "first open says the goals were added");
  ok((await page.locator(".tile .count").allInnerTexts()).join() === "4,4,3,4,2,1,1,2", "Spiritual shows the old goal plus 3 new ones");
  s = await state();
  ok(s.goals.slice(0, 4).map((g) => g.id).join() === "old-1,seed-2027-christlike-attributes,seed-2027-temple,seed-2027-christ-centered-book", "the three goals are saved after the old one");
  ok(s.goals[0].title === "Old goal from before" && s.goals[0].steps[0].done && s.goals[0].details === "keep", "the old goal is untouched");
  await page.goto(base + "#/area/spiritual");
  const cards = await page.locator(".goal").allInnerTexts();
  ok(cards.length === 4, "four cards under Spiritual", String(cards.length));
  const card = (t) => cards.find((c) => c.includes(t)) || "";
  ok(card("Christlike attributes inventory").includes("Jan 1, 2027") && card("Christlike attributes inventory").includes("Monthly"), "inventory: Jan 1, 2027, monthly", card("Christlike"));
  ok(card("Temple, then lunch out").includes("Sat, Jan 2, 2027, 9:00 AM to 3:00 PM") && card("Temple").includes("Monthly, 1st Saturday") && card("Temple").includes("0 of 2 steps"), "temple: first Saturday 9 to 3, two steps", card("Temple"));
  ok(card("Read one Christ-centered book").includes("Jan 31, 2027") && card("Read one").includes("Monthly"), "book: due the end of January", card("Read one"));
  await noSideScroll("spiritual with the 2027 goals"); await shot("11-spiritual-2027");
  await page.reload(); await page.waitForSelector(".goal");
  await page.goto(base + "#/"); await page.reload(); await page.waitForSelector(".tiles");
  ok((await state()).goals.length === 21 && await page.locator("#toast").isHidden(), "reloading adds nothing more and says nothing");

  // the temple goal: screen, calendar file, doing it
  await page.goto(base + "#/goal/seed-2027-temple");
  await page.waitForSelector(".steps");
  ok((await text('[data-act="complete"]')) === "Done for this month", "monthly goal button wording");
  ok((await text("#app")).includes("Reminder set for 9:00 AM"), "temple reminder at 9");
  await shot("12-temple");
  const [tics] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="ics"]')]);
  const ticsPath = path.join(os.tmpdir(), "goals-test-temple-" + process.pid + ".ics");
  await tics.saveAs(ticsPath);
  const ticsText = fs.readFileSync(ticsPath, "utf8"); fs.unlinkSync(ticsPath);
  ok(ticsText.includes("DTSTART:20270102T090000") && ticsText.includes("DTEND:20270102T150000") && ticsText.includes("RRULE:FREQ=MONTHLY;BYDAY=1SA"), "calendar file: 9 to 3, first Saturday every month");
  await page.locator(".step").nth(0).click();
  await page.locator(".step").nth(1).click();
  s = await state();
  const temple = s.goals.find((g) => g.id === "seed-2027-temple");
  const expectNext = await page.evaluate((d) => GoalsLogic.nextDate("2027-01-02", "monthly", d, { rule: "first-sat" }), todayYmd);
  ok(temple.date === expectNext && new Date(temple.date + "T12:00:00").getDay() === 6 && +temple.date.slice(8) <= 7 && temple.history.length === 1, "both steps done: rolls to the next first Saturday", temple.date);
  ok((await text("#toast")).includes("Done for this month") && (await text(".meta")).includes("Done this month"), "says done for this month");
  await page.click("#toast button"); // Undo
  ok((await state()).goals.find((g) => g.id === "seed-2027-temple").date === "2027-01-02", "Undo puts the temple goal back on Jan 2");
  await page.locator(".step").nth(0).click(); // untick the step Undo left ticked

  // editing keeps the monthly rule; the form offers the monthly choices
  await page.click('a:has-text("Edit")');
  await page.waitForSelector("#f-rep");
  ok((await page.inputValue("#f-rep")) === "monthly:first-sat" && (await page.inputValue("#f-end")) === "15:00" && (await page.inputValue("#f-rem")) === "09:00", "edit form shows first Saturday, 9 to 3");
  ok((await page.locator("#f-rep option").allInnerTexts()).join("|") === "Does not repeat|Every day|Every weekday (Mon to Fri)|Every week|Every month|First Saturday of every month|Third Saturday of every month|Second Friday of every month|Fourth Friday of every month", "repeat choices");
  await noSideScroll("edit temple"); await shot("13-edit-temple");
  await page.fill("#f-details", "First Saturday. Bring a friend.");
  await page.click('button[type=submit]');
  await page.waitForSelector(".steps");
  const t2 = (await state()).goals.find((g) => g.id === "seed-2027-temple");
  ok(t2.monthRule === "first-sat" && t2.end === "15:00" && t2.date === "2027-01-02" && t2.details === "First Saturday. Bring a friend." && t2.steps.length === 2, "edit saves and keeps the rule, times and steps");

  // a new monthly goal from the form
  await page.goto(base + "#/new/physical");
  await page.fill("#f-title", "Long hike");
  await page.selectOption("#f-rep", "monthly");
  await page.click('button[type=submit]');
  await page.waitForSelector('[data-act="complete"]');
  const hike = (await state()).goals.find((g) => g.title === "Long hike");
  ok(hike.repeat === "monthly" && hike.monthRule === "" && hike.date === todayYmd && hike.monthDay === +todayYmd.slice(8), "new monthly goal starts today, same day each month");
  await page.click('[data-act="complete"]');
  const hike2 = (await state()).goals.find((g) => g.title === "Long hike");
  ok(hike2.date === (await page.evaluate((d) => GoalsLogic.monthAt(d, 1, +d.slice(8)), todayYmd)) && (await text(".meta")).includes("Done this month"), "done: back next month", hike2.date);

  // deleting one of the three: it stays gone
  await page.goto(base + "#/goal/seed-2027-christ-centered-book");
  await page.click('[data-act="delete"]'); await page.click("#dialog [data-yes]");
  await page.waitForSelector(".tabs");
  await page.reload(); await page.waitForSelector(".tabs");
  s = await state();
  ok(!s.goals.some((g) => g.id === "seed-2027-christ-centered-book") && s.goals.length === 21, "a deleted starter goal does not come back");

  // backup, wipe to a brand-new phone, restore: his data wins, nothing doubled
  await page.goto(base + "#/settings");
  const [dl2] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="export"]')]);
  const backup2 = path.join(os.tmpdir(), "goals-test-backup2-" + process.pid + ".json");
  await dl2.saveAs(backup2);
  const before2 = await stable();
  await page.evaluate(() => { localStorage.clear(); sessionStorage.setItem("t-wiped", "1"); });
  await page.reload(); await page.goto(base + "#/"); await page.waitForSelector(".tiles");
  ok((await page.locator(".tile .count").allInnerTexts()).join() === "3,4,3,4,2,1,1,2", "a brand-new phone starts with the three goals");
  await page.goto(base + "#/settings");
  await page.setInputFiles("#import-file", backup2);
  await page.waitForSelector("#dialog .sheet");
  await page.click("#dialog [data-yes]");
  await page.waitForSelector(".tiles");
  ok((await stable()) === before2, "restore brings back exactly his data (deleted goal still gone, edit kept)");
  // a backup made by version 1.0.0 gets the three goals on restore
  const oldBackup = path.join(os.tmpdir(), "goals-test-oldbackup-" + process.pid + ".json");
  fs.writeFileSync(oldBackup, JSON.stringify({ app: "goals", version: "1.0.0", state: { v: 1, log: [], settings: { notify: false }, goals: [{ id: "b1", title: "From an old backup", area: "social", repeat: "weekly", date: "2026-11-30" }] } }));
  await page.goto(base + "#/settings");
  await page.setInputFiles("#import-file", oldBackup);
  await page.waitForSelector("#dialog .sheet");
  await page.click("#dialog [data-yes]");
  await page.waitForSelector(".tiles");
  s = await state();
  ok(s.goals.length === 21 && s.goals[0].id === "b1" && s.goals.filter((g) => g.id.indexOf("seed-2027-") === 0).length === 20, "an old backup is restored whole and gets the three goals once");
  [backup2, oldBackup].forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* fine */ } });

  await page.setViewportSize({ width: 320, height: 568 });
  for (const [n, h] of [["spiritual", "#/area/spiritual"], ["social", "#/area/social"], ["work stop", "#/goal/seed-2027-5pm-stop"], ["work edit", "#/edit/seed-2027-5pm-stop"], ["temple", "#/goal/seed-2027-temple"], ["temple edit", "#/edit/seed-2027-temple"], ["home", "#/"]]) {
    await page.goto(base + h); await page.waitForTimeout(80);
    await noSideScroll(n + " with the 2027 goals at 320"); await shot("320-2027-" + n.replace(" ", "-"));
  }

  /* 15. 2.0.0: check-in, numbers, progress, goals by year, summary (a phone holding 1.2.0 data) */
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
  await ctx3.addInitScript((t) => {
    if (!localStorage.getItem("goals.v1")) localStorage.setItem("goals.v1", JSON.stringify({ v: 1, log: [], settings: { notify: false, seeds: ["spiritual-2027"] }, goals: [
      { id: "d1", title: "Old daily walk", area: "physical", steps: [], date: t, reminder: "", details: "", photo: "", repeat: "daily", createdAt: t, completedAt: "", history: [] },
      { id: "w1", title: "Old weekly call", area: "social", repeat: "weekly", date: t, createdAt: t },
      { id: "seed-2027-temple", title: "Temple with Dad", area: "spiritual", repeat: "monthly", monthRule: "first-sat", date: "2027-01-02", createdAt: t }] }));
  }, todayYmd);
  page = await ctx3.newPage(); watch(page);
  const Y = +todayYmd.slice(0, 4);
  await page.goto(base + "#/checkin"); await page.waitForSelector("h1");
  s = await state();
  ok(s.goals.length === 20 && s.goals[0].id === "d1" && s.goals[2].title === "Temple with Dad" && s.goals[0].year === Y && s.settings.seeds.join() === "spiritual-2027,goals-2027,types-2027", "old data kept, new fields filled in", JSON.stringify(s.settings));
  ok((await page.locator("#tabbar a").count()) === 5 && (await page.inputValue("#year-pick")) === String(Y), "check-in opens on this year");
  ok((await page.locator('[data-act="check"]').count()) === 2, "this year's two goals are listed");
  await page.click('[data-act="check"][data-id="d1"]');
  ok((await page.locator('[data-act="check"][data-id="d1"]').getAttribute("aria-checked")) === "true" && (await state()).goals[0].history.join() === todayYmd, "one tap marks today done");
  await shot("15-checkin"); await noSideScroll("check-in");
  await page.reload(); await page.waitForSelector('[data-act="check"]');
  await page.click('[data-act="check"][data-id="d1"]');
  s = await state();
  ok(s.goals[0].history.length === 0 && s.goals[0].date === todayYmd && s.log.length === 0, "a second tap after a reload takes it back");
  await page.click('[data-act="check"][data-id="w1"]');
  ok((await page.locator('[data-act="check"][data-id="w1"]').getAttribute("aria-checked")) === "true", "weekly goal done for this week");
  if (Y < 2027) {
    await page.selectOption("#year-pick", "2027");
    ok((await page.locator('ul[data-group="daily"] [data-act="check"]:not([disabled]), ul[data-group="weekly"] [data-act="check"]:not([disabled]), ul[data-group="monthly"] [data-act="check"]:not([disabled])').count()) === 0 && (await page.locator('[data-act="check"][disabled]').count()) >= 10, "2027 goals wait for their start date");
    ok((await page.locator('ul[data-group="daily"] li').first().innerText()).includes("Starts"), "the row says when it starts");
  } else await page.selectOption("#year-pick", "2027");
  ok((await page.locator('[data-form="entry"]').count()) === 3, "three number goals have a box");
  await page.fill('[data-form="entry"][data-id="seed-2027-weight"] input', "abc"); await page.click('[data-form="entry"][data-id="seed-2027-weight"] button');
  ok((await state()).goals.find((g) => g.id === "seed-2027-weight").entries.length === 0, "letters are not saved as a number");
  await page.fill('[data-form="entry"][data-id="seed-2027-weight"] input', "183.5"); await page.click('[data-form="entry"][data-id="seed-2027-weight"] button');
  s = await state();
  ok(JSON.stringify(s.goals.find((g) => g.id === "seed-2027-weight").entries) === JSON.stringify([{ d: todayYmd, v: 183.5 }]) && (await text('[data-form="entry"][data-id="seed-2027-weight"] p')).includes("Now 183.5 lbs"), "a number is saved for today");
  const q = page.locator('[data-act="qstep"]').first(); await q.click();
  ok((await page.locator('[data-act="qstep"]').first().getAttribute("aria-checked")) === "true", "a quarterly milestone ticks");
  await page.locator('[data-act="qstep"]').first().click();
  await shot("15-checkin-2027"); await noSideScroll("check-in 2027");

  await page.goto(base + "#/progress"); await page.waitForSelector("#summary");
  ok((await page.inputValue("#year-pick")) === "2027" && (await page.locator("[data-area-progress]").count()) === 8, "progress shows the eight areas for the picked year");
  ok((await page.locator(".spark").count()) === 1, "the weight goal has a trend line");
  ok((await text("#summary")).includes("Weight 175 lbs:") && (await text("#summary")).includes("SPIRITUAL"), "monthly summary lists the goals");
  await page.click('[data-act="copysum"]'); await page.waitForTimeout(150);
  ok((await page.evaluate(() => navigator.clipboard.readText())).startsWith("Goals: "), "Copy puts the summary on the clipboard");
  const [dl3] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="dlsum"]')]);
  ok(/^goals-2027-\d\d\.txt$/.test(dl3.suggestedFilename()), "Download saves a text file", dl3.suggestedFilename());
  await shot("15-progress"); await noSideScroll("progress");
  await page.selectOption("#year-pick", String(Y)); await page.waitForSelector("#summary");
  ok((await text('[data-area-progress="social"]')).toLowerCase().includes("100% on track"), "this year's weekly goal shows on track");

  await page.goto(base + "#/settings"); await page.click('a[href="#/manage"]'); await page.waitForSelector("[data-manage]");
  await page.selectOption("#year-pick", "2027");
  ok((await page.locator("[data-manage]").count()) === 18, "goals by year lists the 18 goals for 2027");
  await page.click('[data-manage="seed-2027-steps"] [data-act="retire"]');
  ok((await state()).goals.find((g) => g.id === "seed-2027-steps").retired === true && (await text('[data-manage="seed-2027-steps"]')).includes("Retired"), "retire keeps the goal, marked retired");
  await shot("15-manage"); await noSideScroll("goals by year");
  await page.click('[data-manage="seed-2027-weight"] a'); await page.waitForSelector("#f-target");
  ok((await page.inputValue("#f-target")) === "175" && (await page.inputValue("#f-year")) === "2027" && (await page.inputValue("#f-kind")) === "number", "edit shows year, type and target");
  await page.fill("#f-target", "172"); await page.click('button[type="submit"]'); await page.waitForSelector("#pct");
  s = await state();
  ok(s.goals.find((g) => g.id === "seed-2027-weight").target === 172 && s.goals.find((g) => g.id === "seed-2027-weight").entries.length === 1, "target edited, entries kept");
  await shot("15-form"); 
  await page.goto(base + "#/manage"); await page.waitForSelector('[data-act="copyyear"]');
  await page.click('[data-act="copyyear"]'); await page.click("#dialog [data-yes]"); await page.waitForTimeout(100);
  s = await state();
  ok(s.goals.filter((g) => g.year === 2028).length === 17 && s.goals.filter((g) => g.year === 2027).length === 18 && (await page.inputValue("#year-pick")) === "2028", "a new year starts from copies (retired one left out), old year untouched");
  await page.goto(base + "#/"); await page.waitForSelector(".tiles");
  ok((await page.locator('.tile[data-area="physical"] .count').innerText()) === "7", "home counts active goals without the retired one", await page.locator('.tile[data-area="physical"] .count').innerText());
  await page.setViewportSize({ width: 320, height: 568 });
  for (const [n, h] of [["checkin", "#/checkin"], ["progress", "#/progress"], ["manage", "#/manage"], ["form", "#/edit/seed-2027-weight"]]) {
    await page.goto(base + h); await page.waitForTimeout(80);
    await noSideScroll(n + " at 320"); await shot("320-15-" + n);
  }

  /* 16. A phone whose saved data cannot be read keeps a copy instead of writing over it */
  const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const broken = '{"v":1,"goals":[{"id":"cut-off","title":"half writ';
  await ctx4.addInitScript((b) => { if (!sessionStorage.getItem("t-broken")) { sessionStorage.setItem("t-broken", "1"); localStorage.setItem("goals.v1", b); } }, broken);
  page = await ctx4.newPage(); watch(page);
  await page.goto(base); await page.waitForSelector(".tiles");
  ok((await text("#toast")).includes("could not be read") && (await text("#toast")).includes("A copy of the old data was kept"), "the first open says the saved data could not be read");
  ok((await page.evaluate(() => localStorage.getItem("goals.v1.unreadable"))) === broken, "the unreadable data is kept under its own key");
  s = await state();
  ok(s && Array.isArray(s.goals) && s.goals.length === 20, "the app starts fresh with the starter goals", s && s.goals.length);
  await page.reload(); await page.waitForSelector(".tiles"); await page.waitForTimeout(100);
  ok(!(await text("#toast")).includes("could not be read") && (await page.evaluate(() => localStorage.getItem("goals.v1.unreadable"))) === broken, "the next open is quiet and the copy is still there");
  await page.goto(base + "#/settings");
  await page.setInputFiles("#import-file", backupPath);
  await page.waitForSelector("#dialog .sheet"); await page.click("#dialog [data-yes]"); await page.waitForSelector(".tiles");
  ok((await page.evaluate(() => localStorage.getItem("goals.v1.unreadable"))) === null && (await state()).goals.length === 3, "restoring a backup clears the kept copy");

  /* 17. Core values (2.1.0): a set link fills the form, Save keeps them, Home shows them, a goal can serve one */
  const ctx5 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page = await ctx5.newPage(); watch(page);
  await page.goto(base); await page.waitForSelector("#values-card");
  ok((await text("#values-card")).includes("Tap to add them"), "home invites adding core values when there are none");
  await page.goto(base + "#/values?set=Compassion~Helping%20others%2C%20a%20proper%20amount%20of%20love|Building~Making%20things|Peace~Best%20decisions");
  await page.waitForSelector("#values-note");
  ok((await page.inputValue("#v-name-0")) === "Compassion" && (await page.inputValue("#v-why-2")) === "Best decisions" && (await page.inputValue("#v-name-3")) === "", "a set link fills the values form");
  ok((await state()).settings.values.length === 0, "nothing is saved until Save is tapped");
  await shot("17-values-form"); await noSideScroll("values form");
  await page.click('[data-form="values"] button[type="submit"]'); await page.waitForSelector(".values");
  let s5 = await state();
  ok(s5.settings.values.map((v) => v.name).join(",") === "Compassion,Building,Peace" && s5.settings.values[0].why === "Helping others, a proper amount of love", "Save keeps the values with their meanings");
  ok(!(await page.evaluate(() => location.hash)).includes("set="), "the set link is gone from the address after saving");
  ok((await page.locator(".values li").count()) === 3, "home shows the three values");
  await shot("17-values-home");
  await page.goto(base + "#/edit/seed-2027-steps"); await page.waitForSelector("#f-serves");
  await page.selectOption("#f-serves", "Building"); await page.click('button[type="submit"]'); await page.waitForSelector("#serves");
  ok((await text("#serves")).includes("Building") && (await state()).goals.find((g) => g.id === "seed-2027-steps").value === "Building", "a goal can say which value it serves");
  await page.goto(base); await page.waitForSelector(".values");
  ok((await text("#values-card")).includes("1 goal serves this"), "home counts the goals that serve a value");
  await page.goto(base + "#/settings"); ok((await text("main")).includes("Compassion, Building, Peace"), "settings lists the values");
  await page.goto(base + "#/progress"); await page.waitForSelector("#summary");
  ok((await text("#summary")).includes("Core values: Compassion, Building, Peace"), "the monthly summary names the values");
  await page.setViewportSize({ width: 320, height: 568 });
  for (const h of ["#/", "#/values"]) { await page.goto(base + h); await page.waitForTimeout(80); await noSideScroll("values at 320 " + h); }
  await shot("320-17-values");

  /* 18. The wellness wheel look (2.2.0): wheel on Home, one goal in several areas */
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base); await page.waitForSelector(".wheel");
  ok((await page.locator(".wheel [data-wedge]").count()) === 8, "the wheel has eight wedges");
  const socialBefore = +(await page.locator('.tile[data-area="social"] .count').innerText());
  await page.click("#add-goal"); await page.waitForSelector("#f-title");
  await page.fill("#f-title", "Hike with friends");
  await page.locator('.areas label:has(input[value="physical"])').click();
  await page.locator('.areas label:has(input[value="social"])').click();
  await shot("18-form-areas");
  await page.click('button[type=submit]'); await page.waitForSelector('[data-act="complete"]');
  let s6 = await state(), hk = s6.goals.find((g) => g.title === "Hike with friends");
  ok(hk && hk.area === "physical" && hk.areas.join() === "social", "the first area picked is the main one, the other is kept too", hk && hk.area + "/" + hk.areas);
  ok((await page.locator(".meta .chip:has-text('Physical')").count()) === 1 && (await page.locator(".meta .chip:has-text('Social')").count()) === 1, "the goal shows both areas");
  await page.goto(base); await page.waitForSelector(".wheel");
  ok(+(await page.locator('.tile[data-area="social"] .count').innerText()) === socialBefore + 1, "the Social tile counts it too");
  ok((await page.locator('.wheel [data-wedge="social"] .wn').textContent()) === String(socialBefore + 1), "the Social wedge counts it too");
  await shot("18-home-wheel"); await noSideScroll("home with wheel");
  await page.goto(base + "#/area/social"); await page.waitForSelector(".navbar");
  ok((await text("#app")).includes("Hike with friends"), "it is listed under Social");
  await page.goto(base + "#/edit/" + hk.id); await page.waitForSelector("#f-title");
  await page.locator('.areas label:has(input[value="physical"])').click(); // untick the main one
  await page.click('button[type=submit]'); await page.waitForSelector('[data-act="complete"]');
  hk = (await state()).goals.find((g) => g.id === hk.id);
  ok(hk.area === "social" && hk.areas.length === 0, "unticking the main area moves it to the one left");
  await page.goto(base + "#/area/home"); await page.waitForSelector(".navbar");
  await page.goto(base + "#/area/home/completed"); await page.waitForSelector(".empty.art");
  ok((await text(".empty")).includes("Nothing finished"), "an empty tab shows the ring and a short line");
  await page.setViewportSize({ width: 320, height: 568 });
  for (const h of ["#/", "#/area/social", "#/new"]) { await page.goto(base + h); await page.waitForTimeout(80); await noSideScroll("2.2.0 at 320 " + h); }
  await page.goto(base); await page.waitForTimeout(80); await shot("320-18-home");

  ok(errors.length === 0, "no page errors, console errors or browser dialogs", errors.join(" | "));
  await browser.close(); server.close();
  [photoPath, backupPath, junk, icsPath].forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* fine */ } });
  console.log(passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
