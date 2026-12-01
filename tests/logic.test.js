/* Logic checks. Run: node tests/logic.test.js */
"use strict";
var assert = require("assert");
var L = require("../logic.js");
var passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; console.log("FAIL " + name + "\n   " + e.message); }
}
var MON = "2026-11-30", TUE = "2026-12-01", WED = "2026-12-02", THU = "2026-12-03"; // Nov 30, 2026 is a Monday
function fresh() { return L.newState(); }
function add(s, f, day) { return L.addGoal(s, Object.assign({ title: "Goal", area: "physical" }, f), day || TUE); }

test("dates: add days across months and years, week starts Monday", function () {
  assert.strictEqual(L.addDays("2026-12-31", 1), "2027-01-01");
  assert.strictEqual(L.addDays("2026-03-01", -1), "2026-02-28");
  assert.strictEqual(L.addDays("2026-03-08", 1), "2026-03-09"); // daylight saving day
  assert.strictEqual(L.addDays("2026-11-01", 1), "2026-11-02");
  assert.strictEqual(L.weekStart(TUE), MON);
  assert.strictEqual(L.weekStart("2026-12-06"), MON); // Sunday belongs to the week that began Monday
  assert.strictEqual(L.weekStart(MON), MON);
  assert.ok(L.isYmd("2026-02-28") && !L.isYmd("2026-02-30") && !L.isYmd("12/01/2026"));
  assert.ok(L.isTime("07:05") && !L.isTime("24:00") && !L.isTime("7:5"));
});

test("add goal: cleans input, drops empty steps, needs a title", function () {
  var s = fresh();
  assert.strictEqual(add(s, { title: "   " }), null);
  var g = add(s, { title: "  Run  ", area: "nope", steps: ["a", " ", { text: "b", done: true }], date: "bad", reminder: "25:00", repeat: "yearly", photo: "javascript:alert(1)" });
  assert.strictEqual(g.title, "Run");
  assert.strictEqual(g.area, "spiritual");
  assert.deepStrictEqual(g.steps.map(function (x) { return x.text; }), ["a", "b"]);
  assert.ok(g.steps.every(function (x) { return !x.done; }));
  assert.strictEqual(g.date, ""); assert.strictEqual(g.reminder, ""); assert.strictEqual(g.repeat, "none"); assert.strictEqual(g.photo, "");
  assert.strictEqual(s.goals.length, 1);
});

test("a repeating goal or a reminder without a date gets today's date", function () {
  var s = fresh();
  assert.strictEqual(add(s, { repeat: "daily" }).date, TUE);
  assert.strictEqual(add(s, { reminder: "08:00" }).date, TUE);
});

test("steps: progress moves, last step finishes the goal, uncheck reopens", function () {
  var s = fresh(), g = add(s, { steps: ["a", "b", "c", "d"] });
  assert.strictEqual(L.goalProgress(g, TUE).pct, 0);
  L.toggleStep(s, g.id, g.steps[0].id, TUE);
  assert.deepStrictEqual(L.goalProgress(g, TUE), { done: 1, total: 4, pct: 25 });
  L.toggleStep(s, g.id, g.steps[0].id, TUE);
  assert.strictEqual(L.goalProgress(g, TUE).pct, 0);
  assert.strictEqual(s.log.length, 0);
  var r;
  g.steps.forEach(function (st) { r = L.toggleStep(s, g.id, st.id, TUE); });
  assert.ok(r.completed && !r.rolled);
  assert.strictEqual(g.completedAt, TUE);
  assert.strictEqual(L.goalProgress(g, TUE).pct, 100);
  assert.strictEqual(s.log.length, 5); // 4 steps + the goal
  L.toggleStep(s, g.id, g.steps[1].id, WED); // untick one later
  assert.strictEqual(g.completedAt, "");
  assert.strictEqual(L.goalProgress(g, WED).pct, 75);
  assert.strictEqual(s.log.length, 3);
});

test("undo after the last step unticks that step and reopens", function () {
  var s = fresh(), g = add(s, { steps: ["a", "b"] });
  L.toggleStep(s, g.id, g.steps[0].id, TUE);
  L.toggleStep(s, g.id, g.steps[1].id, TUE);
  assert.ok(g.completedAt);
  assert.ok(L.undoComplete(s, g.id));
  assert.strictEqual(g.completedAt, "");
  assert.deepStrictEqual(g.steps.map(function (x) { return x.done; }), [true, false]);
  assert.strictEqual(s.log.length, 1);
});

test("goal with no steps: mark done and reopen", function () {
  var s = fresh(), g = add(s, {});
  assert.strictEqual(L.goalProgress(g, TUE).pct, 0);
  assert.ok(L.completeGoal(s, g.id, TUE));
  assert.strictEqual(L.completeGoal(s, g.id, TUE), null); // not twice
  assert.strictEqual(L.goalProgress(g, TUE).pct, 100);
  assert.ok(L.undoComplete(s, g.id));
  assert.strictEqual(g.completedAt, ""); assert.strictEqual(s.log.length, 0);
  assert.strictEqual(L.undoComplete(s, g.id), false);
});

test("daily goal: done today rolls to tomorrow with fresh steps; due again tomorrow", function () {
  var s = fresh(), g = add(s, { repeat: "daily", date: TUE, steps: ["a", "b"] });
  L.toggleStep(s, g.id, g.steps[0].id, TUE);
  var r = L.toggleStep(s, g.id, g.steps[1].id, TUE);
  assert.ok(r.completed && r.rolled);
  assert.strictEqual(g.date, WED);
  assert.strictEqual(g.completedAt, "");
  assert.ok(g.steps.every(function (x) { return !x.done; }));
  assert.ok(L.isDoneForNow(g, TUE));
  assert.strictEqual(L.goalProgress(g, TUE).pct, 100);
  assert.ok(!L.isDoneForNow(g, WED));
  assert.strictEqual(L.goalProgress(g, WED).pct, 0);
  assert.strictEqual(L.upcoming(s, WED).today.length, 1);
});

test("daily goal: undo puts the day back", function () {
  var s = fresh(), g = add(s, { repeat: "daily", date: TUE, steps: ["a", "b"] });
  L.toggleStep(s, g.id, g.steps[0].id, TUE);
  L.toggleStep(s, g.id, g.steps[1].id, TUE);
  assert.ok(L.undoComplete(s, g.id));
  assert.strictEqual(g.date, TUE);
  assert.deepStrictEqual(g.history, []);
  assert.deepStrictEqual(g.steps.map(function (x) { return x.done; }), [true, false]);
  assert.ok(!L.isDoneForNow(g, TUE));
  assert.strictEqual(s.log.length, 1);
});

test("next date: overdue repeats land after today, early ones move one period", function () {
  assert.strictEqual(L.nextDate("2026-11-27", "daily", TUE), WED);
  assert.strictEqual(L.nextDate(TUE, "daily", TUE), WED);
  assert.strictEqual(L.nextDate(WED, "daily", TUE), THU); // done a day early
  assert.strictEqual(L.nextDate("2026-11-17", "weekly", TUE), "2026-12-08"); // stays on Tuesdays
  assert.strictEqual(L.nextDate(TUE, "weekly", TUE), "2026-12-08");
  assert.strictEqual(L.nextDate("", "daily", TUE), WED);
});

test("weekly goal: done for the week until the next week starts", function () {
  var s = fresh(), g = add(s, { repeat: "weekly", date: WED }, MON);
  L.completeGoal(s, g.id, WED);
  assert.strictEqual(g.date, "2026-12-09");
  assert.ok(L.isDoneForNow(g, WED) && L.isDoneForNow(g, "2026-12-06"));
  assert.ok(!L.isDoneForNow(g, "2026-12-07")); // new week
  assert.strictEqual(L.upcoming(s, "2026-12-07").week.length, 1);
});

test("streaks: per goal, daily and weekly", function () {
  var s = fresh(), g = add(s, { repeat: "daily", date: "2026-11-28" }, "2026-11-28");
  ["2026-11-28", "2026-11-29", MON].forEach(function (d) { L.completeGoal(s, g.id, d); });
  assert.deepStrictEqual(L.goalStreak(g, MON), { current: 3, best: 3 });
  assert.deepStrictEqual(L.goalStreak(g, TUE), { current: 3, best: 3 }); // today not done yet: still alive
  assert.deepStrictEqual(L.goalStreak(g, WED), { current: 0, best: 3 }); // missed Tuesday
  var w = add(s, { repeat: "weekly", date: "2026-11-18" }, "2026-11-16");
  ["2026-11-18", "2026-11-24", TUE].forEach(function (d) { L.completeGoal(s, w.id, d); });
  assert.deepStrictEqual(L.goalStreak(w, TUE), { current: 3, best: 3 });
  assert.strictEqual(L.goalStreak(w, "2026-12-15").current, 0);
});

test("overall streak: days in a row with something done", function () {
  var s = fresh(), g = add(s, { steps: ["a", "b", "c", "d", "e", "f"] }, "2026-11-20");
  assert.deepStrictEqual(L.streak(s, TUE), { current: 0, best: 0 });
  ["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-29", MON].forEach(function (d, i) { L.toggleStep(s, g.id, g.steps[i].id, d); });
  assert.deepStrictEqual(L.streak(s, MON), { current: 2, best: 3 });
  assert.deepStrictEqual(L.streak(s, TUE), { current: 2, best: 3 });
  assert.deepStrictEqual(L.streak(s, WED), { current: 0, best: 3 });
  L.toggleStep(s, g.id, g.steps[5].id, TUE);
  assert.strictEqual(L.streak(s, TUE).current, 3);
});

test("area tile: counts active goals, averages progress, counts this week's finished goals", function () {
  var s = fresh();
  assert.deepStrictEqual(L.areaStats(s, "physical", TUE), { active: 0, doneThisWeek: 0, pct: 0 });
  var a = add(s, { steps: ["1", "2"] }), b = add(s, { steps: ["1", "2"] });
  add(s, { area: "social" });
  L.toggleStep(s, a.id, a.steps[0].id, TUE);
  assert.deepStrictEqual(L.areaStats(s, "physical", TUE), { active: 2, doneThisWeek: 0, pct: 25 });
  L.toggleStep(s, a.id, a.steps[1].id, TUE);
  assert.deepStrictEqual(L.areaStats(s, "physical", TUE), { active: 1, doneThisWeek: 1, pct: 50 });
  assert.deepStrictEqual(L.areaStats(s, "physical", "2026-12-07"), { active: 1, doneThisWeek: 0, pct: 0 }); // next week
  assert.strictEqual(L.areaStats(s, "social", TUE).active, 1);
  assert.ok(b);
});

test("upcoming: overdue flagged, today, next six days, sorted; finished and undated left out", function () {
  var s = fresh();
  add(s, { title: "late", date: "2026-11-28" });
  add(s, { title: "today-late", date: TUE, reminder: "18:00" });
  add(s, { title: "today-early", date: TUE, reminder: "07:00" });
  add(s, { title: "today-anytime", date: TUE });
  add(s, { title: "sat", date: "2026-12-05" });
  add(s, { title: "edge", date: "2026-12-07" });
  add(s, { title: "too far", date: "2026-12-08" });
  add(s, { title: "no date" });
  var done = add(s, { title: "done", date: TUE }); L.completeGoal(s, done.id, TUE);
  var u = L.upcoming(s, TUE);
  assert.deepStrictEqual(u.overdue.map(function (g) { return g.title; }), ["late"]);
  assert.deepStrictEqual(u.today.map(function (g) { return g.title; }), ["today-early", "today-late", "today-anytime"]);
  assert.deepStrictEqual(u.week.map(function (g) { return g.title; }), ["sat", "edge"]);
});

test("week view: groups what got done by day; deleting a goal keeps its history", function () {
  var s = fresh(), g = add(s, { title: "Read", steps: ["ch 1", "ch 2"] }, MON);
  L.toggleStep(s, g.id, g.steps[0].id, MON);
  L.toggleStep(s, g.id, g.steps[1].id, WED);
  var w = L.weekSummary(s, MON);
  assert.strictEqual(w.days.length, 7);
  assert.strictEqual(w.days[6].date, "2026-12-06");
  assert.deepStrictEqual(w.days.map(function (d) { return d.items.length; }), [1, 0, 2, 0, 0, 0, 0]);
  assert.deepStrictEqual([w.total, w.steps, w.goals], [3, 2, 1]);
  assert.strictEqual(L.weekSummary(s, "2026-11-23").total, 0);
  L.deleteGoal(s, g.id);
  assert.strictEqual(s.goals.length, 0);
  assert.strictEqual(L.weekSummary(s, MON).total, 3);
});

test("edit: keeps ticks on steps that stay, drops removed ones, keeps the id", function () {
  var s = fresh(), g = add(s, { steps: ["a", "b"] });
  L.toggleStep(s, g.id, g.steps[0].id, TUE);
  var u = L.updateGoal(s, g.id, { title: "New", area: "social", steps: [{ id: g.steps[0].id, text: "a2", done: true, doneAt: TUE }, { text: "c" }] }, TUE);
  assert.strictEqual(u.id, g.id);
  assert.strictEqual(L.findGoal(s, g.id).title, "New");
  assert.deepStrictEqual(u.steps.map(function (x) { return [x.text, x.done]; }), [["a2", true], ["c", false]]);
  assert.strictEqual(L.updateGoal(s, g.id, { title: "" }, TUE), null);
  assert.strictEqual(L.findGoal(s, g.id).title, "New");
});

test("reminders: due once the time arrives on the day, once only", function () {
  var s = fresh(), g = add(s, { date: TUE, reminder: "09:30" });
  add(s, { date: WED, reminder: "09:30" });
  assert.strictEqual(L.dueReminders(s, new Date(2026, 11, 1, 9, 29), {}).length, 0);
  assert.strictEqual(L.dueReminders(s, new Date(2026, 11, 1, 9, 30), {}).length, 1);
  var fired = {}; fired[g.id + "|" + TUE] = 1;
  assert.strictEqual(L.dueReminders(s, new Date(2026, 11, 1, 10, 0), fired).length, 0);
  L.completeGoal(s, g.id, TUE);
  assert.strictEqual(L.dueReminders(s, new Date(2026, 11, 1, 10, 0), {}).length, 0);
});

test("backup: export then import gives the same data", function () {
  var s = fresh(), g = add(s, { title: "A <b>bold</b> goal", steps: ["x", "y"], date: TUE, reminder: "08:00", details: "why\nnot", repeat: "weekly",
    photo: "data:image/jpeg;base64,/9j/4AAQ" });
  L.toggleStep(s, g.id, g.steps[0].id, TUE);
  var back = L.sanitizeState(JSON.parse(JSON.stringify({ app: "goals", state: s })).state, TUE);
  assert.deepStrictEqual(back, JSON.parse(JSON.stringify(s)));
});

test("import: rejects junk, repairs what it can", function () {
  assert.strictEqual(L.sanitizeState(null, TUE), null);
  assert.strictEqual(L.sanitizeState("hi", TUE), null);
  assert.strictEqual(L.sanitizeState({ goals: "no" }, TUE), null);
  var s = L.sanitizeState({ goals: [{ title: "ok", id: "1" }, { title: "dup", id: "1" }, { nope: 1 }, null,
    { title: "x", photo: "data:text/html;base64,AAAA", steps: [{ text: "s", done: 1 }, 5], history: ["bad", TUE] }], log: [{ d: "x" }, { d: TUE, k: "step", t: "s" }] }, TUE);
  assert.strictEqual(s.goals.length, 2);
  assert.strictEqual(s.goals[1].photo, "");
  assert.deepStrictEqual(s.goals[1].history, [TUE]);
  assert.strictEqual(s.goals[1].steps.length, 1);
  assert.strictEqual(s.log.length, 1);
});

test("calendar file: date, time, repeat rule and escaped text", function () {
  var s = fresh(), g = add(s, { title: "Run; fast, far", date: TUE, reminder: "06:15", repeat: "weekly", steps: ["shoes"] });
  var ics = L.toICS(g, TUE);
  assert.ok(/DTSTART:20261201T061500\r\n/.test(ics));
  assert.ok(/RRULE:FREQ=WEEKLY\r\n/.test(ics));
  assert.ok(ics.indexOf("SUMMARY:Run\\; fast\\, far") > 0);
  assert.ok(ics.indexOf("BEGIN:VALARM") > 0 && /END:VCALENDAR\r\n$/.test(ics));
  var allDay = L.toICS(add(s, { title: "x", date: WED }), TUE);
  assert.ok(allDay.indexOf("DTSTART;VALUE=DATE:20261202") > 0 && allDay.indexOf("RRULE") < 0);
});

test("ideas: every area has some", function () {
  L.AREAS.forEach(function (a) { assert.ok(L.IDEAS[a].length >= 4); });
});

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
