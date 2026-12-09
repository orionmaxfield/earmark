import { json } from "../_middleware.js";

/* POST /api/audible/ingest
   The nightly Audible job on Orion's Mac sends what changed in the Audible library; nothing else calls this.
   It is reached only with the Access service token named in AUDIBLE_SYNC_CLIENT_ID (checked in _middleware.js),
   and it only ever writes to the one account named in AUDIBLE_SYNC_EMAIL.

   Body: { dryRun: true|false, addNew: true|false,
           books: [{ asin, title, authors, minutes, percent, finished, finishedOn }] }   (at most 500)
   For each book, matched to the account's books by Audible's ASIN:
     - found: Audible's progress is kept on the book as aud {pct, fin}; a missing length is filled in; and the first
       time Audible says "finished", a book on the Listening or Want shelf moves to Finished (with the date the job
       saw it, when there is one). Nothing typed in the app is changed, and a book is never un-finished.
     - not found by ASIN: a book with exactly the same title and first author and no ASIN of its own, when there is
       only one, is taken as the same book and gets the ASIN. Otherwise the book is "unmatched" and nothing is
       written, unless addNew is true: then it is added (Listening, or Finished) under the id aud-<ASIN>.
     - a book the listener deleted stays deleted.
   Sending the same books again changes nothing (no write, no new change number). dryRun works everything out and
   writes nothing. The reply holds counts and ASINs only, never titles:
     { ok, dryRun, received, updated, unchanged, finished, added, removed, unmatched, invalid, done: [asin], waiting: [asin] }
   done = settled on the server (the job can drop them); waiting = unmatched, nothing written.
   Writes go through the same change numbers as /api/sync, so every device picks them up on its next sync. */

const MAX_BOOKS = 500, MAX_RECORD = 64 * 1024;
const ASIN = /^[A-Z0-9]{10}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLOTH = ["#1B3556", "#17485A", "#2A3A52", "#1D4F55", "#2F3D5C", "#22466B"];
const parse = t => { try { return JSON.parse(t); } catch { return null; } };
// the app's own title key (mKey in index.html): lower case, no accents or punctuation, no subtitle, first author only
const plain = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const mKey = (t, a) => plain(String(t || "").replace(/\s*\((un)?abridged\)/gi, "").replace(/\s*[:(].*$/, "")) + "|" + plain(String(a || "").split(",")[0]);
const asinOf = b => (b && typeof b.asin === "string" && ASIN.test(b.asin)) ? b.asin : (b && typeof b.srcKey === "string" && ASIN.test(b.srcKey)) ? b.srcKey : null;
const isDone = b => !b.status || b.status === "done";

// one book as sent, checked; null when it can't be used
function clean(x) {
  if (!x || typeof x !== "object" || typeof x.asin !== "string" || !ASIN.test(x.asin)) return null;
  const pct = Number(x.percent), min = Number(x.minutes), fin = x.finished === true;
  return {
    asin: x.asin,
    title: String(x.title || "").trim().slice(0, 300),
    authors: String(x.authors || "").trim().slice(0, 300),
    minutes: Number.isFinite(min) && min > 0 && min < 60 * 24 * 30 ? Math.round(min) : 0,
    pct: fin ? 100 : Number.isFinite(pct) ? Math.round(Math.max(0, Math.min(100, pct)) * 10) / 10 : 0,
    fin,
    on: fin && typeof x.finishedOn === "string" && DAY.test(x.finishedOn) ? x.finishedOn : null,
  };
}

// the book as it should be after this news from Audible (a new object; the stored one is left alone)
function merged(old, a) {
  const b = { ...old }, was = old.aud && typeof old.aud === "object" ? old.aud : {};
  if (!asinOf(b)) b.asin = a.asin;
  if (b.h == null && a.minutes) b.h = Math.round(a.minutes / 60 * 100) / 100;
  let finished = false;
  // only the first time Audible reports it finished: after "Listen again" in the app, Audible still says finished
  if (a.fin && was.fin !== true && !isDone(b)) { delete b.status; b.finished = b.finished || a.on || null; finished = true; }
  b.aud = { pct: a.pct, fin: a.fin };
  return { book: b, finished };
}

function fresh(a, now) {
  let n = 0; for (const ch of a.asin) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  const b = { id: `aud-${a.asin}`, t: a.title, author: a.authors || null, series: null, h: a.minutes ? Math.round(a.minutes / 60 * 100) / 100 : null,
    c: CLOTH[n % CLOTH.length], added: new Date(now).toISOString(), finished: a.fin ? a.on : null, ph: true, genre: null,
    src: "audible", srcKey: a.asin, asin: a.asin, aud: { pct: a.pct, fin: a.fin } };
  if (!a.fin) { b.status = "listening"; b.started = new Date(now).toISOString().slice(0, 10); }
  return b;
}

export async function onRequestPost({ request, env, data }) {
  if (data.service !== "audible") return json({ error: "This is only for the Audible sync job." }, 403);
  const email = data.email, db = env.DB, now = Date.now();
  let body;
  try { body = await request.json(); } catch { return json({ error: "That request couldn't be read." }, 400); }
  const sent = Array.isArray(body && body.books) ? body.books : null;
  if (!sent) return json({ error: "No books were sent." }, 400);
  if (sent.length > MAX_BOOKS) return json({ error: `Send at most ${MAX_BOOKS} books at a time.` }, 413);
  const dryRun = body.dryRun !== false, addNew = body.addNew === true;   // a dry run unless the job says otherwise

  const incoming = new Map(); let invalid = 0;
  for (const x of sent) { const a = clean(x); if (a) incoming.set(a.asin, a); else invalid++; }

  // the job never starts an account, and never brings a deleted one back
  const user = await db.prepare("SELECT created FROM users WHERE email = ?1").bind(email).first();
  if (!user) return json({ error: "That account doesn't exist yet. Open Earmark and sync once first.", reason: "no-account" }, 409);

  const { results } = await db.prepare("SELECT id, data, updated, deleted FROM records WHERE email = ?1 AND kind = 'book'").bind(email).all();
  const byAsin = new Map(), byKey = new Map(), gone = new Set(), rows = new Map();
  for (const r of results) {
    rows.set(r.id, r);
    if (r.deleted) { const m = /^aud-([A-Z0-9]{10})$/.exec(r.id); if (m) gone.add(m[1]); continue; }
    const b = parse(r.data); if (!b || typeof b !== "object") continue;
    r.book = b;
    const asin = asinOf(b);
    if (asin) { if (!byAsin.has(asin)) byAsin.set(asin, r); }
    else { const k = mKey(b.t, b.author); if (k.split("|")[0].length >= 2 && k.split("|")[1]) byKey.set(k, byKey.has(k) ? null : r); }   // null: more than one, so not a sure match
  }

  const out = { ok: true, dryRun, received: sent.length, updated: 0, unchanged: 0, finished: 0, added: 0, removed: 0, unmatched: 0, invalid, done: [], waiting: [] };
  const writes = [];
  for (const a of incoming.values()) {
    let r = byAsin.get(a.asin);
    if (!r && gone.has(a.asin)) { out.removed++; out.done.push(a.asin); continue; }
    if (!r) { const k = mKey(a.title, a.authors), hit = byKey.get(k); if (hit) { r = hit; byKey.set(k, null); byAsin.set(a.asin, r); } }
    if (!r) {
      if (!addNew || !a.title || rows.has(`aud-${a.asin}`)) { out.unmatched++; out.waiting.push(a.asin); continue; }
      const b = fresh(a, now);
      writes.push({ id: b.id, text: JSON.stringify(b), updated: now });
      out.added++; out.done.push(a.asin); continue;
    }
    const m = merged(r.book, a), text = JSON.stringify(m.book);
    out.done.push(a.asin);
    if (text === JSON.stringify(r.book)) { out.unchanged++; continue; }
    if (text.length > MAX_RECORD) { out.unchanged++; continue; }
    if (m.finished) out.finished++;
    out.updated++;
    r.book = m.book;   // a second entry for the same book in one request builds on this
    writes.push({ id: r.id, text, updated: Math.max(now, r.updated + 1) });
  }

  if (writes.length && !dryRun) {
    // as in /api/sync: reserve the change numbers and write every record with its own, in one transaction.
    // A book deleted or edited on a device in the meantime is left as that device made it.
    const last = new Map(writes.map(w => [w.id, w]));   // one write per book
    const list = [...last.values()];
    await db.batch([
      db.prepare("UPDATE users SET seq = seq + ?2, last_seen = ?3 WHERE email = ?1").bind(email, list.length, new Date(now).toISOString()),
      db.prepare(`INSERT INTO records (email, kind, id, data, updated, deleted, change)
        SELECT ?1, 'book', json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), json_extract(j.value, '$[2]'), 0,
               (SELECT seq FROM users WHERE email = ?1) - ?3 + 1 + j.key
        FROM json_each(?2) AS j WHERE true
        ON CONFLICT (email, kind, id) DO UPDATE SET data = excluded.data, updated = excluded.updated, change = excluded.change
        WHERE records.deleted = 0 AND excluded.updated > records.updated`)
        .bind(email, JSON.stringify(list.map(w => [w.id, w.text, w.updated])), list.length),
    ]);
  }
  return json(out);
}
