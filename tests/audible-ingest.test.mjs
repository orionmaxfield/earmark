/* The Audible ingest endpoint (functions/api/audible/ingest.js) and the service-token rule in _middleware.js.
   Runs the real functions against a throwaway in-memory SQLite database with made-up books and a made-up
   Access signing key. Nothing leaves this machine.   node tests/audible-ingest.test.mjs   (Node 22.13 or later; node tests/all.js runs it too) */
import { DatabaseSync } from "node:sqlite";
import { generateKeyPairSync, createSign } from "node:crypto";
import { onRequest } from "../functions/api/_middleware.js";
import * as ingestModule from "../functions/api/audible/ingest.js";
const ingest = ingestModule.onRequestPost;
import { onRequestPost as sync } from "../functions/api/sync.js";

let pass = 0, fail = 0;
const ok = (c, msg, got) => { if (c) pass++; else { fail++; console.log("FAIL  " + msg + (got !== undefined ? "   [" + JSON.stringify(got) + "]" : "")); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), msg, { got: a, want: b });

/* a D1 look-alike over SQLite */
function d1() {
  const sql = new DatabaseSync(":memory:");
  const stmt = (text, args = []) => ({
    bind: (...a) => stmt(text, a),
    first: async () => sql.prepare(text).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(text).all(...args) }),
    run: async () => { sql.prepare(text).run(...args); return { success: true }; },
    _run: () => sql.prepare(text).run(...args),
  });
  return { prepare: t => stmt(t), raw: sql,
    batch: async list => { sql.exec("BEGIN"); try { list.forEach(s => s._run()); sql.exec("COMMIT"); } catch (e) { sql.exec("ROLLBACK"); throw e; } return []; } };
}

/* a made-up Access team: its signing key is served to the middleware in place of the real certs page */
const TEAM = "https://example-team.cloudflareaccess.com", AUD = "aud-made-up-0001", CLIENT = "0123456789abcdef.access", ME = "reader@example.com";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
globalThis.fetch = async url => String(url) === `${TEAM}/cdn-cgi/access/certs` ? new Response(JSON.stringify({ keys: [jwk] })) : new Response("", { status: 404 });
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(claims) {
  const head = b64({ alg: "RS256", kid: "k1", typ: "JWT" }), now = Math.floor(Date.now() / 1000);
  const body = b64({ aud: [AUD], iss: TEAM, iat: now, nbf: now, exp: now + 300, ...claims });
  return `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(privateKey).toString("base64url")}`;
}
const SERVICE = () => token({ common_name: CLIENT, sub: "", type: "app" }), PERSON = (email = ME) => token({ email, sub: "u1" });

const db = d1();
const ENV = { DB: db, ACCESS_TEAM_DOMAIN: "example-team.cloudflareaccess.com", ACCESS_AUD: AUD, AUDIBLE_SYNC_CLIENT_ID: CLIENT, AUDIBLE_SYNC_EMAIL: ME };
const HANDLERS = { "/api/audible/ingest": ingest, "/api/sync": sync };
async function call(path, jwt, body, env = ENV) {
  const request = new Request(`https://earmark.example${path}`, { method: "POST", headers: jwt ? { "Cf-Access-Jwt-Assertion": jwt, "content-type": "application/json" } : {}, body: JSON.stringify(body ?? {}) });
  const context = { request, env, data: {} };
  context.next = () => HANDLERS[path](context);
  const res = await onRequest(context);
  return { status: res.status, body: await res.json() };
}
const books = async (email = ME) => Object.fromEntries(db.raw.prepare("SELECT id, data, deleted, change FROM records WHERE email = ? AND kind = 'book'").all(email).map(r => [r.id, { ...JSON.parse(r.data || "null"), _deleted: r.deleted, _change: r.change }]));
const seq = (email = ME) => db.raw.prepare("SELECT seq FROM users WHERE email = ?").get(email).seq;
const A = (asin, title, authors, o = {}) => ({ asin, title, authors, minutes: 600, percent: 0, finished: false, finishedOn: null, seen: "2026-12-09", ...o });

/* ---- who may call ---- */
let r = await call("/api/audible/ingest", null, { books: [] });
eq(r.status, 401, "no token: refused");
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, books: [A("B0MADEUP01", "The Lantern Road", "Ada Quill")] });
eq([r.status, r.body.reason], [409, "no-account"], "the job never starts an account");
eq(db.raw.prepare("SELECT COUNT(*) n FROM users").get().n, 0, "no account row was made");

/* the listener's own devices set the account up (made-up books) */
const T0 = Date.now() - 60000;
r = await call("/api/sync", PERSON(), { since: 0, changes: [
  { kind: "book", id: "b1", updated: T0, data: { id: "b1", t: "The Lantern Road", author: "Ada Quill", h: 10, status: "listening", started: "2026-12-01", finished: null, asin: "B0MADEUP01", note: "typed by hand" } },
  { kind: "book", id: "b2", updated: T0, data: { id: "b2", t: "Salt & Cedar: A Novel", author: "Tomás Reyé, Jo Park", h: null, status: "want", finished: null } },
  { kind: "book", id: "b3", updated: T0, data: { id: "b3", t: "Paper Moons", author: "Lin Hart", h: 7, finished: "2026-10-02", srcKey: "B0MADEUP03" } },
  { kind: "book", id: "b4", updated: T0, data: { id: "b4", t: "Twin Rivers", author: "Sam Vale", h: 5, status: "listening", finished: null } },
  { kind: "book", id: "b5", updated: T0, data: { id: "b5", t: "Twin Rivers", author: "Sam Vale", h: 5, finished: "2026-01-05" } },
  { kind: "session", id: "s1", updated: T0, data: { id: "s1", d: "2026-12-01", m: 30 } },
] });
eq(r.status, 200, "the account's first sync works as before");
const seq0 = seq();

r = await call("/api/audible/ingest", PERSON(), { dryRun: false, books: [A("B0MADEUP01", "The Lantern Road", "Ada Quill", { percent: 50 })] });
eq(r.status, 403, "a signed-in person can't call the job's endpoint");
r = await call("/api/sync", SERVICE(), { since: 0, changes: [] });
eq([r.status, r.body.reason], [401, "service-not-allowed"], "the service token can't call /api/sync");
r = await call("/api/audible/ingest", token({ common_name: "someone-else.access", sub: "" }), { books: [] });
eq([r.status, r.body.reason], [401, "service-not-allowed"], "another service token is refused");
r = await call("/api/audible/ingest", SERVICE(), { books: [] }, { ...ENV, AUDIBLE_SYNC_CLIENT_ID: "" });
eq(r.status, 401, "no client id set on the server: every service token is refused");
r = await call("/api/audible/ingest", SERVICE(), { books: [] }, { ...ENV, AUDIBLE_SYNC_EMAIL: "" });
eq(r.status, 401, "no account set on the server: refused");
r = await call("/api/audible/ingest", token({ common_name: CLIENT, aud: ["other"] }), { books: [] });
eq([r.status, r.body.reason], [401, "wrong-audience"], "a token for another application is refused");
r = await call("/api/audible/ingest", SERVICE().slice(0, -4) + "AAAA", { books: [] });
eq(r.status, 401, "a token with a bad signature is refused");
eq(seq(), seq0, "none of the refused calls wrote anything");

/* ---- inert until the token exists: production today has neither AUDIBLE setting ---- */
const BARE = { DB: db, ACCESS_TEAM_DOMAIN: ENV.ACCESS_TEAM_DOMAIN, ACCESS_AUD: AUD };   // no AUDIBLE_SYNC_CLIENT_ID, no AUDIBLE_SYNC_EMAIL
const quiet = await books();
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, addNew: true, books: [A("B0MADEUP01", "The Lantern Road", "Ada Quill", { percent: 99 })] }, BARE);
eq([r.status, r.body.reason], [401, "service-not-allowed"], "no settings on the server: the job's own token is refused");
r = await call("/api/audible/ingest", PERSON(), { dryRun: false, books: [A("B0MADEUP01", "The Lantern Road", "Ada Quill", { percent: 99 })] }, BARE);
eq(r.status, 403, "no settings on the server: a signed-in person at the endpoint is refused too");
r = await call("/api/sync", SERVICE(), { since: 0, changes: [] }, BARE);
eq([r.status, r.body.reason], [401, "service-not-allowed"], "no settings on the server: the service token can't reach sync either");
r = await call("/api/sync", PERSON(), { since: 0, changes: [] }, BARE);
eq([r.status, r.body.records.length], [200, 6], "no settings on the server: a person's sync works as it did before the ingest existed");
eq([await books(), seq()], [quiet, seq0], "and none of that wrote anything or moved the change number");
eq(Object.keys(ingestModule).sort(), ["onRequestPost"], "the endpoint answers POST only: nothing else to reach (GET falls through to the site's 404)");

/* ---- bad requests ---- */
r = await call("/api/audible/ingest", SERVICE(), { nothing: 1 });
eq(r.status, 400, "no books list: 400");
r = await call("/api/audible/ingest", SERVICE(), { books: Array.from({ length: 501 }, (_, i) => A("B0" + String(i).padStart(8, "0"), "x", "y")) });
eq(r.status, 413, "more than 500 books: 413");

/* ---- the night's news ---- */
const NIGHT = [
  A("B0MADEUP01", "The Lantern Road", "Ada Quill", { percent: 42.5 }),                                     // by ASIN, in progress
  A("B0MADEUP02", "Salt & Cedar", "Tomas Reye", { minutes: 505, finished: true, finishedOn: "2026-12-08" }),  // by title + first author, on the Want shelf, finished
  A("B0MADEUP03", "Paper Moons (Unabridged)", "Lin Hart", { finished: true }),                               // by srcKey, already finished here
  A("B0MADEUP04", "Twin Rivers", "Sam Vale", { percent: 10 }),                                               // two books share the title: not a sure match
  A("B0MADEUP05", "A Book Not In Earmark", "New Author", { percent: 5 }),                                    // not here
  { asin: "nope", title: "Bad" }, null,
];
const before = await books();
r = await call("/api/audible/ingest", SERVICE(), { books: NIGHT });
eq([r.status, r.body.dryRun, r.body.updated, r.body.finished, r.body.unmatched, r.body.invalid], [200, true, 3, 1, 2, 2], "with no dryRun flag it is a dry run, with the counts a real run would give");
eq([await books(), seq()], [before, seq0], "a dry run writes nothing");

r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, books: NIGHT });
eq(r.body, { ok: true, dryRun: false, received: 7, updated: 3, unchanged: 0, finished: 1, added: 0, removed: 0, unmatched: 2, invalid: 2,
  done: ["B0MADEUP01", "B0MADEUP02", "B0MADEUP03"], waiting: ["B0MADEUP04", "B0MADEUP05"] }, "the real run: counts and ASINs only");
ok(!/Lantern|Cedar|Moons/.test(JSON.stringify(r.body)), "the reply holds no titles");
let now = await books();
eq(now.b1.aud, { pct: 42.5, fin: false }, "matched by ASIN: progress is kept on the book");
eq([now.b1.status, now.b1.note, now.b1.h, now.b1.started], ["listening", "typed by hand", 10, "2026-12-01"], "what was typed in the app is untouched");
eq([now.b2.status, now.b2.finished, now.b2.asin, now.b2.h], [undefined, "2026-12-08", "B0MADEUP02", 8.42], "matched by title: gets the ASIN and missing length, and moves to Finished on the day the job saw it");
eq([now.b3.finished, now.b3.aud], ["2026-10-02", { pct: 100, fin: true }], "already finished here: the finish date stays");
eq([now.b4.aud, now.b5.aud], [undefined, undefined], "two books with the same title: neither is guessed at");
eq(Object.keys(now).length, 5, "no book was added");
eq(seq(), seq0 + 3, "three writes, three change numbers");
eq([now.b1._change, now.b2._change, now.b3._change].sort(), [seq0 + 1, seq0 + 2, seq0 + 3], "each write has its own change number");
r = await call("/api/sync", PERSON(), { since: seq0, changes: [] });
eq(r.body.records.map(x => x.id).sort(), ["b1", "b2", "b3"], "a device's next sync brings exactly the three changed books");

/* ---- sending it again ---- */
const snap = await books();
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, books: NIGHT });
eq([r.body.updated, r.body.unchanged, r.body.finished, r.body.unmatched], [0, 3, 0, 2], "the same books again: nothing to do");
eq([await books(), seq()], [snap, seq0 + 3], "and nothing is written (same data, same change numbers)");
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, books: [NIGHT[0], NIGHT[0], NIGHT[0]] });
eq([r.body.updated, seq()], [0, seq0 + 3], "one book three times in a request: still nothing");

/* ---- later nights ---- */
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, books: [A("B0MADEUP01", "The Lantern Road", "Ada Quill", { finished: true, finishedOn: "2026-12-10" })] });
now = await books();
eq([r.body.finished, now.b1.status, now.b1.finished, now.b1.aud], [1, undefined, "2026-12-10", { pct: 100, fin: true }], "the book is finished in Audible: it moves to Finished with that date");
// "Listen again" in the app, on a device
await new Promise(f => setTimeout(f, 5));   // a later moment than the job's write
await call("/api/sync", PERSON(), { since: 0, changes: [{ kind: "book", id: "b1", updated: Date.now(), data: { ...now.b1, _deleted: undefined, _change: undefined, status: "listening", finished: null, started: "2026-12-11" } }] });
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, books: [A("B0MADEUP01", "The Lantern Road", "Ada Quill", { finished: true, finishedOn: "2026-12-10" })] });
now = await books();
eq([r.body.finished, r.body.unchanged, now.b1.status], [0, 1, "listening"], "Listen again in the app isn't undone by Audible still saying finished");
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, books: [A("B0MADEUP03", "Paper Moons", "Lin Hart", { percent: 12 })] });
now = await books();
eq([now.b3.finished, now.b3.status, now.b3.aud], ["2026-10-02", undefined, { pct: 12, fin: false }], "a re-listen in Audible never un-finishes a book here");
// first-run style: finished in Audible with no date
await call("/api/sync", PERSON(), { since: 0, changes: [{ kind: "book", id: "b6", updated: Date.now() - 5, data: { id: "b6", t: "Quiet Harbor", author: "Di Marsh", h: 3, status: "listening", finished: null, asin: "B0MADEUP06" } }] });
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, books: [A("B0MADEUP06", "Quiet Harbor", "Di Marsh", { finished: true })] });
now = await books();
eq([now.b6.status, now.b6.finished], [undefined, null], "finished with no date known: Finished, date left blank (never invented)");

/* ---- adding books, only when asked ---- */
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, addNew: true, books: [NIGHT[4], A("B0MADEUP07", "Old Favourite", "Kit Rowe", { finished: true, minutes: 90 })] });
now = await books();
eq([r.body.added, r.body.unmatched], [2, 0], "addNew: the two books not here are added");
eq([now["aud-B0MADEUP05"].status, now["aud-B0MADEUP05"].t, now["aud-B0MADEUP05"].asin, now["aud-B0MADEUP07"].status, now["aud-B0MADEUP07"].finished, now["aud-B0MADEUP07"].h],
  ["listening", "A Book Not In Earmark", "B0MADEUP05", undefined, null, 1.5], "one on Listening, one Finished, each under its ASIN");
const s1 = seq();
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, addNew: true, books: [NIGHT[4], A("B0MADEUP07", "Old Favourite", "Kit Rowe", { finished: true, minutes: 90 })] });
eq([r.body.added, r.body.unchanged, seq(), Object.keys(await books()).length], [0, 2, s1, 8], "sent again: no second copy");
// the listener deletes one; the job must not bring it back
await call("/api/sync", PERSON(), { since: 0, changes: [{ kind: "book", id: "aud-B0MADEUP05", updated: Date.now(), deleted: true }, { kind: "book", id: "b6", updated: Date.now(), deleted: true }] });
r = await call("/api/audible/ingest", SERVICE(), { dryRun: false, addNew: true, books: [A("B0MADEUP05", "A Book Not In Earmark", "New Author", { percent: 60 })] });
now = await books();
eq([r.body.removed, r.body.added, now["aud-B0MADEUP05"]._deleted], [1, 0, 1], "a book the listener deleted stays deleted");

/* ---- only ever the one account ---- */
await call("/api/sync", PERSON("other@example.com"), { since: 0, changes: [{ kind: "book", id: "o1", updated: T0, data: { id: "o1", t: "The Lantern Road", author: "Ada Quill", h: 10, status: "listening", asin: "B0MADEUP01" } }] });
await call("/api/audible/ingest", SERVICE(), { dryRun: false, addNew: true, books: [A("B0MADEUP01", "The Lantern Road", "Ada Quill", { percent: 77 }), A("B0MADEUP08", "Brand New", "Zed")] });
const other = await books("other@example.com");
eq([Object.keys(other), other.o1.aud, seq("other@example.com")], [["o1"], undefined, 1], "another account with the same book is never touched");
eq(db.raw.prepare("SELECT COUNT(*) n FROM records WHERE kind = 'session' AND email = ?").get(ME).n, 1, "listening sessions are never created or changed");

console.log(`${fail ? "FAIL" : "PASS"}  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
