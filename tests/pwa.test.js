/* The installable, offline side of Earmark: the manifest, its icons, the files the service worker caches, and the
   handshake between sw.js and index.html. Everything is read from disk; no browser and no network.  node tests/pwa.test.js
   Why: a renamed icon, a missing precache file or a changed home-screen id would not fail anything else, yet each one
   quietly breaks installing or opening the app with no signal. */
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const exists = f => fs.existsSync(path.join(root, f)) && fs.statSync(path.join(root, f)).isFile();
let pass = 0, fail = 0;
const ok = (c, msg, got) => { if (c) pass++; else { fail++; console.log("FAIL  " + msg + (got !== undefined ? "   [" + JSON.stringify(got) + "]" : "")); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg, { got: a, want: b });
// a PNG's size from its header: 8 signature bytes, then the IHDR chunk with width and height
const pngSize = f => { const b = fs.readFileSync(path.join(root, f)); return b.slice(1, 4).toString() === "PNG" ? `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` : null; };
const compiles = (src, name) => { try { new vm.Script(src, { filename: name }); return null; } catch (e) { return String(e); } };

const html = read("index.html"), sw = read("sw.js");

/* the manifest */
let man = null;
try { man = JSON.parse(read("manifest.webmanifest")); } catch (e) { ok(false, "manifest.webmanifest is JSON", String(e)); }
if (man) {
  ok(html.includes('<link rel="manifest" href="manifest.webmanifest">'), "index.html links the manifest");
  ok(man.name && man.short_name && man.short_name.length <= 12, "the manifest has a name and a short name that fits under a home-screen icon", [man.name, man.short_name]);
  eq([man.start_url, man.scope, man.display], ["./", "./", "standalone"], "it opens at the app's own folder, as an app");
  eq(man.id, "./", "it has an id, so the installed app keeps its identity if start_url ever changes");
  eq([man.lang, man.dir], ["en", "ltr"], "it says its language and direction, like the page does");
  const meta = /<meta name="theme-color" content="([^"]+)">/.exec(html);
  eq([man.theme_color, man.background_color], [meta && meta[1], meta && meta[1]], "the manifest's colours match the page's theme-color");
  ok(Array.isArray(man.icons) && man.icons.length >= 3, "at least three icons (192, 512 and a maskable 512)", man.icons);
  for (const i of man.icons || []) {
    ok(exists(i.src), `icon exists: ${i.src}`);
    if (exists(i.src)) { eq(pngSize(i.src), i.sizes, `${i.src} is the size it says (${i.sizes})`); eq(i.type, "image/png", `${i.src} is declared as a PNG`); }
  }
  ok((man.icons || []).some(i => i.purpose === "maskable" && i.sizes === "512x512"), "there is a maskable 512 icon for Android");
  ok((man.icons || []).some(i => (i.purpose || "any") === "any" && i.sizes === "512x512"), "and a plain 512 icon");
}

/* the icons the page itself names */
const hrefs = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon|shortcut icon)"[^>]*href="([^"]+)"/g)].map(m => m[1]);
ok(hrefs.length >= 3, "the page links its favicons and the Apple touch icon", hrefs);
for (const h of hrefs) ok(exists(h), `linked icon exists: ${h}`);

/* the service worker and the page agree */
const pre = /const PRECACHE = (\[[\s\S]*?\])\.map/.exec(sw);
ok(pre, "sw.js lists the files it caches at install");
if (pre) {
  const list = JSON.parse(pre[1]);
  ok(list.includes("./") && list.includes("manifest.webmanifest"), "the app page and the manifest are in the precache list", list);
  for (const f of list) if (f !== "./") ok(exists(f), `precached file exists: ${f}`);
  ok(!list.includes("sw.js") && !list.includes("index.html"), "the worker doesn't cache itself, and the page is cached under ./ only", list);
}
const mark = /const APP_MARK = '([^']+)'/.exec(sw);
ok(mark && html.includes(mark[1]), "the home-screen mark sw.js looks for before caching a page is in index.html (without it the app would never be cached for offline)", mark && mark[1]);
ok(html.includes('navigator.serviceWorker.register("sw.js")'), "the page registers sw.js");
ok(/"skip-waiting"/.test(sw) && /"skip-waiting"/.test(html), "the page and worker use the same skip-waiting message");
ok(/"check-update"/.test(sw) && /"check-update"/.test(html), "and the same check-update message");
ok(/type: "update-available"/.test(sw) && /type==="update-available"/.test(html), "and the same update-available message");
ok(/REMINDER-PICK:START/.test(sw) && /REMINDER-PICK:END/.test(sw), "the reminder rule markers tests/reminders.test.js reads are in sw.js");
eq(compiles(sw, "sw.js"), null, "sw.js has no syntax error");
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
ok(scripts.length >= 1, "index.html has inline scripts", scripts.length);
scripts.forEach((s, i) => eq(compiles(s, `index.html script ${i + 1}`), null, `index.html inline script ${i + 1} has no syntax error (one would blank the whole app)`));
ok(/\/api\//.test(sw) && fs.existsSync(path.join(root, "functions", "api")), "the worker leaves /api/ to the network, and that is where the functions live");

console.log(`${fail ? "FAIL" : "PASS"}  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
