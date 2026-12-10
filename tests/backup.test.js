/* Backups and imports: checks for cleanBackup (the BACKUP-CLEAN block in index.html), which looks over a backup
   before anything is restored. No dependencies:  node tests/backup.test.js */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..");
const cut = (file, a, b) => { const s = fs.readFileSync(path.join(root, file), "utf8"), i = s.indexOf(a), j = s.indexOf(b); if (i < 0 || j < i) throw new Error(`markers not found in ${file}`); return s.slice(i, j + b.length); };
// the four helpers the block leans on, as index.html defines them
const pad = n => String(n).padStart(2, "0");
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const isDayKey = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
let n = 0; const uid = () => "id" + (++n);
const cleanBackup = new Function("parseDay", "dayKey", "uid", "isDayKey", cut("index.html", "/* BACKUP-CLEAN:START", "/* BACKUP-CLEAN:END */") + "\nreturn cleanBackup;")(parseDay, dayKey, uid, isDayKey);

let pass = 0, fail = 0;
const ok = (c, msg, got) => { if (c) pass++; else { fail++; console.log("FAIL  " + msg + (got !== undefined ? "   [" + JSON.stringify(got) + "]" : "")); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg, { got: a, want: b });
const TODAY = "2026-12-09";
const clean = (st, today = TODAY) => cleanBackup(st, today);
const book = (x = {}) => Object.assign({ id: "b1", t: "Dune", author: "Frank Herbert", h: 21.1, finished: "2026-11-02" }, x);
const one = (x, today) => clean({ books: [book(x)] }, today);

/* not a backup at all */
eq(clean(null), null, "nothing: not a backup");
eq(clean({}), null, "no book list: not a backup");
eq(clean({ books: "Dune" }), null, "a book list that isn't a list: not a backup");
{ const r = clean({ books: [] }); ok(r && r.st.books.length === 0 && r.dropped === 0 && r.fixed === 0, "an empty shelf is a clean backup", r); }

/* books that can't be read are left out */
{ const r = clean({ books: [book(), null, 5, { t: "" }, { t: "   " }, book({ h: -1 }), book({ h: "21" }), book({ finished: "yesterday" }), book({ status: "paused" })] });
  eq(r.st.books.map(b => b.t), ["Dune"], "null, a number, blank titles, a bad length, a text length, a bad date and an unknown status are dropped");
  eq(r.dropped, 8, "each one counts as dropped"); eq(r.fixed, 0, "and none as corrected"); }
{ const r = one({ h: null, finished: null, status: "want" }); eq([r.dropped, r.fixed], [0, 0], "no length, no date and Want to listen are all fine"); }
{ const r = one({ status: "listening", finished: null }); eq([r.dropped, r.fixed], [0, 0], "Listening is fine"); }
{ const r = clean({ books: [book({ id: 42 }), book({ id: null })] }); ok(r.st.books[0].id === "42" && typeof r.st.books[1].id === "string" && r.st.books[1].id.length, "a numeric id becomes text, a missing id gets one", r.st.books.map(b => b.id)); }

/* fields a 0.20.0 book carries: a bad value is set back to none and counted, never the whole book dropped */
{ const good = one({ rating: 4, fmt: "print", pages: 412, words: 120000, num: 2, speed: 1.5, started: "2026-10-20", reads: [{ d: "2025-01-05", m: 60 }] });
  eq(good.fixed, 0, "good 0.20.0 values pass untouched");
  eq(good.st.books[0], book({ id: "b1", rating: 4, fmt: "print", pages: 412, words: 120000, num: 2, speed: 1.5, started: "2026-10-20", reads: [{ d: "2025-01-05", m: 60 }] }), "and come through as they were"); }
for (const v of [0, 6, 3.5, "4", -1, true, {}]) { const r = one({ rating: v }); eq([r.st.books[0].rating, r.fixed, r.dropped], [null, 1, 0], `rating ${JSON.stringify(v)} -> no rating, one correction`); }
for (const v of [1, 5]) eq(one({ rating: v }).st.books[0].rating, v, `rating ${v} is kept`);
{ const r = one({ rating: null }); eq([r.st.books[0].rating, r.fixed], [null, 0], "no rating is not a correction"); }
{ const r = one({}); ok(!("rating" in r.st.books[0]), "a book without a rating field stays without one"); }
for (const v of ["audio", "audiobook", "PRINT", "", 1]) { const r = one({ fmt: v }); eq([r.st.books[0].fmt, r.fixed], [null, 1], `format ${JSON.stringify(v)} -> audiobook (no format), one correction`); }
for (const v of ["print", "ebook"]) eq(one({ fmt: v }).st.books[0].fmt, v, `format ${v} is kept`);
for (const v of [0, -3, 2.5, "300", "lots"]) { const r = one({ pages: v }); eq([r.st.books[0].pages, r.fixed], [null, 1], `pages ${JSON.stringify(v)} -> none`); }
{ const r = one({ words: -1, num: 0 }); eq([r.st.books[0].words, r.st.books[0].num, r.fixed], [null, null, 2], "words and a series number must be whole and positive"); }
for (const v of [0.25, 4.5, 0, -1, "1.5", NaN]) { const r = one({ speed: v }); eq([r.st.books[0].speed, r.fixed], [null, 1], `speed ${String(v)} -> none`); }
for (const v of [0.5, 1, 1.75, 4]) eq(one({ speed: v }).st.books[0].speed, v, `speed ${v} is kept`);

/* dates: nothing in the future */
{ const r = one({ finished: "2026-12-10" }); eq([r.st.books[0].finished, r.fixed, r.dropped], [null, 1, 0], "a finish date after today becomes no date (the book stays finished)"); }
{ const r = one({ finished: "2026-12-09" }); eq([r.st.books[0].finished, r.fixed], ["2026-12-09", 0], "finished today is fine"); }
{ const r = one({ finished: "2026-12-10" }, "2026-12-10"); eq(r.fixed, 0, "'today' is whatever day the restore happens"); }
for (const v of ["2026-12-25", "last week", "2026-1-5", 20261020]) { const r = one({ started: v }); eq([r.st.books[0].started, r.fixed], [null, 1], `started ${JSON.stringify(v)} -> none`); }
eq(one({ started: "2026-12-09" }).st.books[0].started, "2026-12-09", "started today is fine");

/* earlier reads (rereads) */
{ const r = one({ reads: "twice" }); ok(!("reads" in r.st.books[0]) && r.fixed === 1, "reads that aren't a list are taken off, one correction", r); }
{ const r = one({ reads: [] }); ok(!("reads" in r.st.books[0]) && r.fixed === 0, "an empty list of reads is simply removed", r); }
{ const r = one({ reads: [{ d: null, m: 0 }, { d: "2024-06-01" }, { d: "2026-12-31", m: 5 }, { d: "2024-06-01", m: -4 }, "x", null, { d: 3, m: 1 }] });
  eq(r.st.books[0].reads, [{ d: null, m: 0 }, { d: "2024-06-01", m: 0 }], "an undated read and a dated one stay (a missing m is 0); a future read, a negative m, text, null and a numeric date go");
  eq(r.fixed, 5, "each read taken off is one correction"); }

/* sessions and past hours */
{ const r = clean({ books: [], sessions: [{ id: "s1", d: "2026-12-01", m: 30, at: "2026-12-01T20:00:00.000Z" }, { d: "2026-12-01", m: 0 }, { d: "2026-12-01", m: 1441 }, { d: "nope", m: 10 }, { d: "2026-12-02", m: 10, at: "soon" }, null] });
  eq(r.st.sessions.map(x => x.m), [30, 10], "a session needs a real day and 1 to 1440 minutes");
  eq(r.dropped, 4, "the rest are dropped");
  ok(r.st.sessions[1].id && !isNaN(Date.parse(r.st.sessions[1].at)) && r.st.sessions[1].at.startsWith("2026-12-0"), "a session with no id or a bad time gets both from its day", r.st.sessions[1]); }
{ const r = clean({ books: [], past: [{ h: 100 }, { h: 0 }, { h: -5 }, { h: "100" }, null], sessions: "none" });
  eq(r.st.past.map(x => x.h), [100], "past hours must be a positive number"); eq(r.dropped, 4, "the rest are dropped"); eq(r.st.sessions, [], "sessions that aren't a list are an empty list"); }

/* a day holds 24 hours (0.18.2/0.18.3 rule): a day's sessions can't add up past it; the latest keeps what fits */
const S = (d, m, hh, id) => ({ id, d, m, at: `${d}T${hh}:00:00.000Z` });
{ const r = clean({ books: [], sessions: [S("2026-12-01", 1440, "08", "a")] }); eq([r.st.sessions.map(x => x.m), r.fixed, r.dropped], [[1440], 0, 0], "exactly 24 hours in one session stays"); }
{ const r = clean({ books: [], sessions: [S("2026-12-01", 600, "08", "a"), S("2026-12-01", 840, "20", "b")] }); eq([r.st.sessions.map(x => x.m), r.fixed], [[600, 840], 0], "two sessions adding up to exactly 24 hours stay"); }
{ const r = clean({ books: [], sessions: [S("2026-12-01", 1000, "08", "a"), S("2026-12-01", 441, "20", "b")] });
  eq(r.st.sessions.map(x => [x.id, x.m]), [["a", 1000], ["b", 440]], "24 hours and a minute: the later session is trimmed to what fits"); eq([r.fixed, r.dropped], [1, 0], "one value corrected, nothing dropped"); }
{ const r = clean({ books: [], sessions: [S("2026-12-01", 441, "20", "b"), S("2026-12-01", 1000, "08", "a")] });
  eq(r.st.sessions.map(x => [x.id, x.m]), [["b", 440], ["a", 1000]], "the latest by time is trimmed, whatever its place in the list, and the list keeps its order"); eq(r.fixed, 1, "one correction"); }
{ const r = clean({ books: [], sessions: [S("2026-12-01", 1440, "08", "a"), S("2026-12-01", 1, "23", "b")] });
  eq(r.st.sessions.map(x => x.id), ["a"], "a day already full: the later session has no room and goes"); eq([r.fixed, r.dropped], [1, 0], "that counts as a correction, not a damaged entry"); }
{ const r = clean({ books: [], sessions: [S("2026-12-01", 1440, "08", "a"), S("2026-12-02", 1440, "08", "b")] }); eq([r.st.sessions.map(x => x.m), r.fixed], [[1440, 1440], 0], "two days are independent: 24 hours on each stays"); }
{ const r = clean({ books: [], sessions: [S("2026-12-01", 1440, "08", "a"), S("2026-12-02", 1440, "08", "b"), S("2026-12-02", 30, "22", "c"), S("2026-12-01", 30, "22", "d")] });
  eq(r.st.sessions.map(x => x.id), ["a", "b"], "a minute over on each of two days: each day trims its own latest"); eq(r.fixed, 2, "two corrections"); }
{ const r = clean({ books: [], sessions: [{ id: "a", d: "2026-12-01", m: 1440 }, { id: "b", d: "2026-12-01", m: 10 }] });
  eq(r.st.sessions.map(x => x.id), ["a"], "sessions with no time of day keep their order in the list (midnight, then the list order)"); eq(r.fixed, 1, "one correction"); }

/* the rest of the state */
{ const r = clean({ books: [], timer: { start: 1 }, timerUnlogged: 40, total: "12", totalBase: "x", createdAt: "yesterday", settings: ["a"], user: "Sam", legacy: { days: "all" }, readDays: ["2026-12-01"] });
  const s = r.st; ok(s.timer === null && s.timerUnlogged === null, "no timer is left running");
  eq([s.total, "totalBase" in s], [0, false], "a text total is 0 and a text totalBase is removed");
  ok(!isNaN(Date.parse(s.createdAt)), "an unreadable createdAt is replaced with a real time");
  eq([s.settings, s.user], [{}, { name: "" }], "settings and user that aren't objects are reset");
  ok(!("legacy" in s), "legacy without a day list is removed"); eq(s.readDays, {}, "readDays that aren't an object are empty"); }
{ const r = clean({ books: [], readDays: { "2026-12-01": true, "2026-12-02": false, "2026-12-3": true, "2026-12-04": "yes" } });
  eq(r.st.readDays, { "2026-12-01": true, "2026-12-02": false }, "days read keep true and false on real days only"); }

/* medals: levels are whole numbers; a store that isn't an object would otherwise merge as junk */
{ const r = clean({ books: [], medals: { hours: { lv: 3, at: ["2026-01-01T00:00:00.000Z", "bad", "2026-03-01T00:00:00.000Z"] }, streak: { lv: 0 }, books: { lv: -1 }, notes: { lv: 2.5 }, ghost: "yes", gone: null } });
  eq(r.st.medals, { hours: { lv: 3, at: ["2026-01-01T00:00:00.000Z", null, "2026-03-01T00:00:00.000Z"] }, streak: { lv: 0, at: [] } }, "good medals stay (an unreadable date becomes null), bad ones go");
  eq(r.fixed, 3, "three medal entries corrected (null is just empty)"); }
{ const r = clean({ books: [], medals: "abc" }); eq([r.st.medals, r.fixed], [{}, 0], "a medal store that isn't an object is empty"); }
eq(clean({ books: [] }).st.medals, {}, "no medal store: an empty one");

/* a backup written by this version restores without a single correction */
{ const full = { books: [book({ rating: 5, fmt: null, pages: 600, speed: null, reads: [{ d: "2024-01-01", m: 0 }], started: "2026-10-01", cover: "x", genre: "scifi", series: "Dune", num: 1 }), book({ id: "b2", t: "Circe", h: null, finished: null, status: "listening", started: "2026-12-01" })],
  sessions: [{ id: "s", d: "2026-12-08", m: 45, at: "2026-12-08T21:00:00.000Z", book: "b2" }], past: [{ id: "p", h: 300, at: "2026-01-01T00:00:00.000Z" }], readDays: { "2026-12-08": true }, medals: { hours: { lv: 2, at: ["2026-05-05T00:00:00.000Z", "2026-06-06T00:00:00.000Z"] } }, settings: { weekStart: "mon" }, user: { name: "Sam" }, total: 321.5, createdAt: "2026-01-01T00:00:00.000Z" };
  const r = clean(JSON.parse(JSON.stringify(full)));
  eq([r.dropped, r.fixed], [0, 0], "nothing dropped or corrected in a clean backup");
  eq(r.st.books, full.books, "books are unchanged"); eq(r.st.sessions, full.sessions, "sessions are unchanged"); eq(r.st.readDays, full.readDays, "days read are unchanged"); eq(r.st.medals, full.medals, "medals are unchanged"); }

console.log(`${fail ? "FAIL" : "PASS"}  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
