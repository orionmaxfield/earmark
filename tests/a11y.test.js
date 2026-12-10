/* Screens and pop-ups in a real browser: every control has a name a screen reader can say, ids are unique, dialogs are
   named, the toast is a live region, closed sheets are inert, Escape and Tab behave in a question over a sheet, and the page loads with no errors.
   Serves this folder on a local port; nothing leaves the machine.
     node tests/a11y.test.js
   Needs Playwright with Chromium. It looks in this repo's node_modules, then in PLAYWRIGHT_DIR, then in a few sibling
   projects; with none found it prints SKIP and exits 0 so the rest of the suite still means something. */
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os");
const root = path.join(__dirname, "..");
const PW = [path.join(root, "node_modules", "playwright"), process.env.PLAYWRIGHT_DIR,
  path.join(os.homedir(), "agents", "projects", "strive", "node_modules", "playwright"),
  path.join(os.homedir(), "agents", "projects", "scout", "node_modules", "playwright")].filter(Boolean).find(p => fs.existsSync(p));
if (!PW) { console.log("SKIP  a11y: Playwright not found (set PLAYWRIGHT_DIR to a playwright package folder)"); process.exit(0); }
const { chromium } = require(PW);
const types = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((q, r) => {
  let u = q.url.split("?")[0]; if (u === "/") u = "/index.html";
  const f = path.join(root, u);
  if (u.startsWith("/api/")) { r.writeHead(503); return r.end(); }   // no server here: the app says it is offline
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f));
});
let pass = 0, fail = 0;
const ok = (c, m, got) => { if (c) pass++; else { fail++; console.log("FAIL  " + m + (got === undefined ? "" : "   " + JSON.stringify(got).slice(0, 600))); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m, { got: a, want: b });

srv.listen(0, async () => {
  const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: 390, height: 800 } });
  const errs = []; pg.on("pageerror", e => errs.push(String(e)));
  await pg.goto(`http://127.0.0.1:${srv.address().port}/`); await pg.waitForTimeout(800);

  /* names: every button, link, input and select has one (hidden file inputs are opened by a named button) */
  const a = await pg.evaluate(() => {
    const txt = el => (el.textContent || "").trim();
    const byIds = v => (v || "").split(/\s+/).filter(Boolean).some(id => { const e = document.getElementById(id); return e && txt(e); });
    const name = el => (el.getAttribute("aria-label") || "").trim() || byIds(el.getAttribute("aria-labelledby")) || (el.getAttribute("title") || "").trim()
      || txt(el) || [...el.querySelectorAll("img[alt]")].some(i => i.alt.trim());
    const labelled = el => name(el) || (el.id && document.querySelector(`label[for="${el.id}"]`)) || el.closest("label");
    const short = el => el.outerHTML.slice(0, 120);
    return {
      buttons: [...document.querySelectorAll("button,[role=button],a[href]")].filter(e => !name(e)).map(short),
      fields: [...document.querySelectorAll("input:not([type=hidden]):not([type=file]),select,textarea")].filter(e => !labelled(e)).map(short),
      fileInputsShown: [...document.querySelectorAll("input[type=file]")].filter(e => !e.hidden).map(short),
      imgs: [...document.querySelectorAll("img")].filter(e => !e.hasAttribute("alt")).map(short),
      dupIds: Object.entries([...document.querySelectorAll("[id]")].reduce((m, e) => (m[e.id] = (m[e.id] || 0) + 1, m), {})).filter(([, n]) => n > 1).map(([id]) => id),
      dialogs: [...document.querySelectorAll("[role=dialog]")].filter(e => !e.getAttribute("aria-label") && !byIdsLater(e)).map(e => e.id),
      positiveTabindex: [...document.querySelectorAll("[tabindex]")].filter(e => +e.getAttribute("tabindex") > 0).map(short),
      lang: document.documentElement.lang, title: document.title,
      sources: ["obSrc", "pastSrc"].map(id => document.getElementById(id).getAttribute("aria-label")),
      note: document.getElementById("noteIn").getAttribute("aria-label"),
      toast: [document.getElementById("toast").getAttribute("role"), document.getElementById("toast").getAttribute("aria-atomic")],
    };
    function byIdsLater(e) { const v = e.getAttribute("aria-labelledby"); return v && v.split(/\s+/).every(id => document.getElementById(id)); }   // a title filled in when it opens
  });
  eq(a.buttons, [], "every button and link has a name");
  eq(a.fields, [], "every input and select has a label or a name");
  eq(a.fileInputsShown, [], "file inputs are hidden behind named buttons");
  eq(a.imgs, [], "every image has alt text");
  eq(a.dupIds, [], "ids are unique");
  eq(a.dialogs, [], "every dialog is named");
  eq(a.positiveTabindex, [], "no positive tabindex");
  ok(a.lang === "en" && a.title, "the page has a language and a title", a);
  eq(a.sources, ["Where the hours are from", "Where the hours are from"], "the two 'hours from' source menus say what they choose");
  eq(a.note, "Note", "the listening note box is named, not just a placeholder");
  eq(a.toast, ["status", "true"], "the toast is a live region, so \"Saved\" and the like are read out");

  /* pop-ups: a closed sheet is inert; opening moves focus in; Escape closes and returns focus; a question over a sheet keeps Tab inside */
  const st = () => pg.evaluate(() => ({
    sheetInert: document.querySelector("#sheet").inert, bookInert: document.querySelector("#bookSheet").inert,
    sheetOpen: document.querySelector("#sheet").classList.contains("open"), alertOpen: document.querySelector("#alert").classList.contains("open"),
    active: document.activeElement && (document.activeElement.id || document.activeElement.tagName) }));
  let s = await st();
  ok(s.sheetInert && s.bookInert, "closed sheets are inert", s);
  await pg.evaluate(() => { document.querySelector("#onboard").classList.remove("open"); const p = document.querySelector("#n-plus"); p.focus(); p.click(); });
  s = await st(); ok(s.sheetOpen && !s.sheetInert && s.active === "sheet", "an open sheet takes focus", s);
  await pg.keyboard.press("Escape"); s = await st();
  ok(!s.sheetOpen && s.sheetInert && s.active === "n-plus", "Escape closes the sheet and focus goes back to the + button", s);
  await pg.evaluate(() => { const p = document.querySelector("#n-plus"); p.focus(); p.click(); document.querySelector("#setReset").click(); });
  await pg.waitForTimeout(100); s = await st();
  ok(s.alertOpen && s.sheetOpen && s.active === "aCancel", "a question opens on Cancel", s);
  await pg.keyboard.press("Tab"); await pg.keyboard.press("Tab"); s = await st(); ok(s.active === "aCancel", "Tab stays inside the question", s);
  await pg.keyboard.press("Shift+Tab"); s = await st(); ok(s.active === "aOk", "Shift+Tab wraps to OK", s);
  await pg.keyboard.press("Escape"); await pg.waitForTimeout(100); s = await st();
  ok(!s.alertOpen && s.sheetOpen, "Escape cancels the question and leaves the sheet", s);
  await pg.keyboard.press("Escape"); s = await st(); ok(!s.sheetOpen && s.active === "n-plus", "a second Escape closes the sheet", s);

  /* the + sheet's note box, by its name */
  const noteByName = await pg.getByLabel("Note", { exact: true }).count();
  ok(noteByName === 1, "the note box can be found by its name", noteByName);

  eq(errs, [], "no page errors");
  console.log(`${fail ? "FAIL" : "PASS"}  ${pass} passed, ${fail} failed`);
  await b.close(); srv.close(); process.exit(fail ? 1 : 0);
});
