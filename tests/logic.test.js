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

/* ---------- monthly goals ---------- */
test("monthly: month maths, short months and first Saturdays", function () {
  assert.strictEqual(L.monthAt("2027-01-31", 1, 31), "2027-02-28");
  assert.strictEqual(L.monthAt("2027-01-31", 2, 31), "2027-03-31");
  assert.strictEqual(L.monthAt("2026-12-15", 1, 15), "2027-01-15"); // across the year
  assert.strictEqual(L.monthAt("2027-03-10", -3, 1), "2026-12-01");
  assert.strictEqual(L.monthAt("2028-01-30", 1, 30), "2028-02-29"); // leap year
  assert.strictEqual(L.parseYmd("2027-01-02").getDay(), 6); // Jan 2, 2027 is a Saturday
  assert.strictEqual(L.firstSaturday("2027-01-20", 0), "2027-01-02");
  assert.strictEqual(L.firstSaturday("2027-01-02", 1), "2027-02-06");
  assert.strictEqual(L.firstSaturday("2027-04-30", 1), "2027-05-01"); // the 1st is itself a Saturday
  for (var n = 0; n < 36; n++) {
    var d = L.firstSaturday("2027-01-01", n);
    assert.ok(L.parseYmd(d).getDay() === 6 && +d.slice(8) <= 7, d);
  }
});

test("monthly: next date is the same day next month, and never in the past", function () {
  assert.strictEqual(L.nextDate("2027-01-01", "monthly", "2027-01-01"), "2027-02-01");
  assert.strictEqual(L.nextDate("2027-01-01", "monthly", "2026-12-20"), "2027-02-01"); // done early: that month is covered
  assert.strictEqual(L.nextDate("2027-01-01", "monthly", "2027-03-15"), "2027-04-01"); // long overdue
  assert.strictEqual(L.nextDate("2027-12-10", "monthly", "2027-12-10"), "2028-01-10");
  assert.strictEqual(L.nextDate("2027-01-02", "monthly", "2027-01-02", { rule: "first-sat" }), "2027-02-06");
  assert.strictEqual(L.nextDate("2027-02-06", "monthly", "2027-02-06", { rule: "first-sat" }), "2027-03-06");
  assert.strictEqual(L.nextDate("2027-01-02", "monthly", "2027-05-01", { rule: "first-sat" }), "2027-06-05");
  assert.strictEqual(L.nextDate("2026-12-01", "weekly", "2026-12-01"), "2026-12-08"); // weekly unchanged
});

test("monthly: a goal on the 31st uses the last day of short months and goes back to the 31st", function () {
  var s = fresh(), g = add(s, { repeat: "monthly", date: "2027-01-31" }, "2026-12-08");
  assert.strictEqual(g.monthDay, 31);
  var seen = [];
  ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"].forEach(function (day) { L.completeGoal(s, g.id, day); seen.push(g.date); });
  assert.deepStrictEqual(seen, ["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
  var again = L.sanitizeState(JSON.parse(JSON.stringify(s)), "2027-04-30"); // survives save and load
  assert.strictEqual(again.goals[0].monthDay, 31);
  var moved = L.updateGoal(s, g.id, { date: "2027-06-12" }, "2027-05-01"); // he picks a new day: that is the new rule
  assert.strictEqual(moved.monthDay, 12);
  assert.strictEqual(add(s, { repeat: "weekly", date: "2027-01-31" }).monthDay, 0);
});

test("monthly: done this month, streak counts months in a row, undo puts it back", function () {
  var s = fresh(), g = add(s, { repeat: "monthly", date: "2027-01-01", steps: ["a"] }, "2026-12-08");
  assert.strictEqual(g.repeat, "monthly"); assert.strictEqual(g.monthRule, "");
  assert.ok(!L.isDoneForNow(g, "2027-01-01"));
  var r = L.toggleStep(s, g.id, g.steps[0].id, "2027-01-10"); // done late in the month
  assert.ok(r.completed && r.rolled);
  assert.strictEqual(g.date, "2027-02-01");
  assert.ok(!g.steps[0].done);
  assert.ok(L.isDoneForNow(g, "2027-01-10") && L.isDoneForNow(g, "2027-01-31"));
  assert.ok(!L.isDoneForNow(g, "2027-02-01"));
  assert.strictEqual(L.goalProgress(g, "2027-01-20").pct, 100);
  assert.strictEqual(L.goalProgress(g, "2027-02-01").pct, 0);
  assert.ok(L.undoComplete(s, g.id));
  assert.strictEqual(g.date, "2027-01-01"); assert.strictEqual(g.history.length, 0); assert.strictEqual(s.log.length, 0);
  L.completeGoal(s, g.id, "2027-01-10"); L.completeGoal(s, g.id, "2027-02-27"); L.completeGoal(s, g.id, "2027-03-01");
  assert.deepStrictEqual(L.goalStreak(g, "2027-03-01"), { current: 3, best: 3 });
  assert.strictEqual(L.goalStreak(g, "2027-04-15").current, 3); // April not done yet does not break it
  assert.strictEqual(L.goalStreak(g, "2027-05-01").current, 0); // April was missed
  assert.strictEqual(L.goalStreak(g, "2027-05-01").best, 3);
  var yr = add(s, { repeat: "monthly", date: "2026-12-05" }, "2026-12-01"); // a streak runs across New Year
  L.completeGoal(s, yr.id, "2026-12-05"); L.completeGoal(s, yr.id, "2027-01-05");
  assert.strictEqual(L.goalStreak(yr, "2027-01-05").current, 2);
});

test("monthly first Saturday: rolls Saturday to Saturday, a wrong date moves to the next first Saturday", function () {
  var s = fresh(), g = add(s, { repeat: "monthly", monthRule: "first-sat", date: "2027-01-02", reminder: "09:00", end: "15:00" }, "2026-12-08");
  assert.strictEqual(g.monthRule, "first-sat"); assert.strictEqual(g.end, "15:00");
  var seen = [];
  for (var i = 0; i < 12; i++) { L.completeGoal(s, g.id, g.date); seen.push(g.date); }
  assert.deepStrictEqual(seen, ["2027-02-06", "2027-03-06", "2027-04-03", "2027-05-01", "2027-06-05", "2027-07-03",
    "2027-08-07", "2027-09-04", "2027-10-02", "2027-11-06", "2027-12-04", "2028-01-01"]);
  assert.strictEqual(L.goalStreak(g, "2027-12-04").current, 12);
  assert.strictEqual(add(s, { repeat: "monthly", monthRule: "first-sat", date: "2027-01-01" }).date, "2027-01-02");
  assert.strictEqual(add(s, { repeat: "monthly", monthRule: "first-sat", date: "2027-01-03" }).date, "2027-02-06");
  assert.strictEqual(add(s, { repeat: "monthly", monthRule: "first-sat" }, "2026-12-08").date, "2027-01-02"); // no date: the next one
  assert.strictEqual(add(s, { repeat: "weekly", monthRule: "first-sat", date: "2027-01-05" }).monthRule, ""); // the rule is for monthly only
  assert.strictEqual(add(s, { repeat: "monthly", monthRule: "last-fri", date: "2027-01-05" }).monthRule, "");
});

test("end time: kept only with a start time before it", function () {
  var s = fresh();
  assert.strictEqual(add(s, { date: WED, reminder: "09:00", end: "15:00" }).end, "15:00");
  assert.strictEqual(add(s, { date: WED, end: "15:00" }).end, "");
  assert.strictEqual(add(s, { date: WED, reminder: "09:00", end: "08:00" }).end, "");
  assert.strictEqual(add(s, { date: WED, reminder: "09:00", end: "3 PM" }).end, "");
});

test("calendar file: monthly rules and an end time", function () {
  var s = fresh();
  var temple = L.toICS(add(s, { title: "Temple", repeat: "monthly", monthRule: "first-sat", date: "2027-01-02", reminder: "09:00", end: "15:00" }), TUE);
  assert.ok(temple.indexOf("DTSTART:20270102T090000\r\n") > 0 && temple.indexOf("DTEND:20270102T150000\r\n") > 0);
  assert.ok(temple.indexOf("RRULE:FREQ=MONTHLY;BYDAY=1SA\r\n") > 0 && temple.indexOf("DURATION") < 0);
  var first = L.toICS(add(s, { title: "Inventory", repeat: "monthly", date: "2027-01-01" }), TUE);
  assert.ok(first.indexOf("DTSTART;VALUE=DATE:20270101") > 0 && first.indexOf("RRULE:FREQ=MONTHLY\r\n") > 0);
  var last = L.toICS(add(s, { title: "Book", repeat: "monthly", date: "2027-01-31" }), TUE);
  assert.ok(last.indexOf("RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1\r\n") > 0);
  var plain = L.toICS(add(s, { title: "x", date: WED, reminder: "07:00" }), TUE);
  assert.ok(plain.indexOf("DURATION:PT15M") > 0 && plain.indexOf("DTEND") < 0); // unchanged without an end time
});

/* ---------- the three Spiritual goals for 2027 ---------- */
function ids(s) { return s.goals.map(function (g) { return g.id; }); }
var SEED_IDS = ["seed-2027-christlike-attributes", "seed-2027-temple", "seed-2027-christ-centered-book"];

test("seed: adds the three Spiritual goals for January 2027", function () {
  var s = fresh();
  assert.strictEqual(L.applySeeds(s, "2026-12-08"), 20);
  assert.deepStrictEqual(ids(s).slice(0, 3), SEED_IDS);
  assert.ok(s.goals.slice(0, 3).every(function (g) { return g.area === "spiritual" && g.repeat === "monthly" && !g.completedAt && g.createdAt === "2026-12-08"; }));
  var inv = s.goals[0], temple = s.goals[1], book = s.goals[2];
  assert.strictEqual(inv.title, "Christlike attributes inventory"); assert.strictEqual(inv.date, "2027-01-01"); assert.strictEqual(inv.monthDay, 1);
  assert.strictEqual(temple.date, "2027-01-02"); assert.strictEqual(temple.monthRule, "first-sat");
  assert.strictEqual(temple.reminder, "09:00"); assert.strictEqual(temple.end, "15:00");
  assert.deepStrictEqual(temple.steps.map(function (x) { return x.text; }), ["Temple, 9 AM to 3 PM", "Lunch out"]);
  assert.strictEqual(book.title, "Read one Christ-centered book"); assert.strictEqual(book.date, "2027-01-31"); assert.strictEqual(book.monthDay, 31);
  assert.deepStrictEqual(s.settings.seeds, ["spiritual-2027", "goals-2027", "types-2027"]);
  assert.strictEqual(L.upcoming(s, "2026-12-08").week.length, 0); // nothing nags in December
  assert.deepStrictEqual(L.upcoming(s, "2026-12-27").week.map(function (g) { return g.id; }).filter(function (id) { return SEED_IDS.indexOf(id) >= 0; }), SEED_IDS.slice(0, 2));
  // doing the temple trip: both steps tick, it rolls to February's first Saturday
  L.toggleStep(s, temple.id, temple.steps[0].id, "2027-01-02");
  var r = L.toggleStep(s, temple.id, temple.steps[1].id, "2027-01-02");
  assert.ok(r.completed && r.rolled); assert.strictEqual(temple.date, "2027-02-06");
  L.completeGoal(s, book.id, "2027-01-25"); assert.strictEqual(book.date, "2027-02-28");
  L.completeGoal(s, book.id, "2027-02-20"); assert.strictEqual(book.date, "2027-03-31");
});

test("seed: runs once, never duplicates, keeps every goal already there", function () {
  var s = fresh();
  var mine = add(s, { title: "My own goal", steps: ["a", "b"], date: WED, details: "keep me" });
  L.toggleStep(s, mine.id, mine.steps[0].id, TUE);
  var before = JSON.stringify(s.goals[0]), logBefore = JSON.stringify(s.log);
  assert.strictEqual(L.applySeeds(s, TUE), 20);
  assert.strictEqual(s.goals.length, 21);
  assert.strictEqual(JSON.stringify(s.goals[0]), before); // untouched and still first
  assert.strictEqual(JSON.stringify(s.log), logBefore);
  assert.strictEqual(L.applySeeds(s, TUE), 0); // second load: nothing
  assert.strictEqual(s.goals.length, 21);
  var loaded = L.sanitizeState(JSON.parse(JSON.stringify(s)), WED); // save, close, open
  assert.deepStrictEqual(loaded.settings.seeds, ["spiritual-2027", "goals-2027", "types-2027"]);
  assert.strictEqual(L.applySeeds(loaded, WED), 0);
  assert.strictEqual(loaded.goals.length, 21);
});

test("seed: a deleted or edited seeded goal stays that way", function () {
  var s = fresh();
  L.applySeeds(s, TUE);
  L.deleteGoal(s, "seed-2027-christ-centered-book");
  L.updateGoal(s, "seed-2027-christlike-attributes", { title: "My inventory", date: "2027-01-15" }, TUE);
  var loaded = L.sanitizeState(JSON.parse(JSON.stringify(s)), WED);
  assert.strictEqual(L.applySeeds(loaded, WED), 0);
  assert.deepStrictEqual(ids(loaded).slice(0, 2), SEED_IDS.slice(0, 2));
  assert.strictEqual(loaded.goals.length, 19);
  assert.strictEqual(loaded.goals[0].title, "My inventory"); assert.strictEqual(loaded.goals[0].date, "2027-01-15");
});

test("seed: data saved by the old version (no seed list) gets them once; a half-present set is not doubled", function () {
  var old = { v: 1, goals: [{ id: "a1", title: "Old goal", area: "social", repeat: "weekly", date: MON, history: [MON] }], log: [], settings: { notify: true } };
  var s = L.sanitizeState(old, TUE);
  assert.deepStrictEqual(s.settings, { notify: true, seeds: [], values: [] });
  assert.strictEqual(L.applySeeds(s, TUE), 20);
  assert.deepStrictEqual(ids(s).slice(0, 4), ["a1"].concat(SEED_IDS));
  assert.strictEqual(s.goals[0].title, "Old goal"); assert.deepStrictEqual(s.goals[0].history, [MON]); assert.strictEqual(s.goals[0].monthRule, "");
  // a backup that already holds one of them (changed by him) but lost the seed list
  var part = L.sanitizeState({ goals: [{ id: "seed-2027-temple", title: "Temple with Dad", area: "spiritual", repeat: "monthly", monthRule: "first-sat", date: "2027-03-06" }] }, TUE);
  assert.strictEqual(L.applySeeds(part, TUE), 19);
  assert.strictEqual(part.goals.length, 20);
  assert.strictEqual(L.findGoal(part, "seed-2027-temple").title, "Temple with Dad");
  assert.strictEqual(L.findGoal(part, "seed-2027-temple").date, "2027-03-06");
  // junk in the seed list is dropped
  assert.deepStrictEqual(L.sanitizeState({ goals: [], settings: { seeds: ["spiritual-2027", 5, "", "spiritual-2027", null] } }, TUE).settings.seeds, ["spiritual-2027"]);
});

/* ---------- 1.2.0: eight areas and the rest of the 2027 goals ---------- */
test("2027 set: a phone that already has the Spiritual three gets only the 17 new ones, nothing else changes", function () {
  var s = fresh();
  s.settings.seeds = ["spiritual-2027"];
  var mine = add(s, { title: "Mine", area: "social", steps: ["a"], date: WED });
  L.toggleStep(s, mine.id, mine.steps[0].id, TUE);
  var before = JSON.stringify(s.goals), logBefore = JSON.stringify(s.log);
  assert.strictEqual(L.applySeeds(s, "2026-12-08"), 17);
  assert.strictEqual(JSON.stringify(s.goals.slice(0, 1)), before);
  assert.strictEqual(JSON.stringify(s.log), logBefore);
  assert.strictEqual(L.applySeeds(s, "2026-12-09"), 0);
  var count = {};
  s.goals.slice(1).forEach(function (g) { count[g.area] = (count[g.area] || 0) + 1; assert.ok(g.date >= "2027-01-01", g.title); });
  assert.deepStrictEqual(count, { physical: 4, emotional: 3, social: 4, intellectual: 2, financial: 1, work: 1, home: 2 });
  var loaded = L.sanitizeState(JSON.parse(JSON.stringify(s)), WED);
  var noUndo = function (k, v) { return k === "undo" ? null : v; };
  assert.strictEqual(JSON.stringify(loaded.goals, noUndo), JSON.stringify(s.goals, noUndo)); // every field survives a save and load
  assert.strictEqual(L.upcoming(s, "2026-12-08").overdue.length, 0);
});

test("2027 set: 3rd Saturday, 2nd Friday, 4th Friday and weekdays-only roll to the right days", function () {
  var s = fresh(); L.applySeeds(s, "2026-12-08");
  var hike = L.findGoal(s, "seed-2027-hike-3rd-sat"), club = L.findGoal(s, "seed-2027-book-club"), game = L.findGoal(s, "seed-2027-game-night"), stop = L.findGoal(s, "seed-2027-5pm-stop");
  assert.strictEqual(hike.date, "2027-01-16"); assert.strictEqual(club.date, "2027-01-08"); assert.strictEqual(game.date, "2027-01-22");
  L.completeGoal(s, hike.id, "2027-01-16"); assert.strictEqual(hike.date, "2027-02-20");
  L.completeGoal(s, club.id, "2027-01-08"); assert.strictEqual(club.date, "2027-02-12");
  L.completeGoal(s, game.id, "2027-01-22"); assert.strictEqual(game.date, "2027-02-26");
  assert.ok(/RRULE:FREQ=MONTHLY;BYDAY=3SA/.test(L.toICS(hike, TUE)));
  assert.strictEqual(stop.date, "2027-01-04"); assert.strictEqual(stop.weekdays, true);
  ["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07"].forEach(function (d) { L.completeGoal(s, stop.id, d); });
  assert.strictEqual(stop.date, "2027-01-08");
  L.completeGoal(s, stop.id, "2027-01-08"); assert.strictEqual(stop.date, "2027-01-11"); // Friday rolls to Monday
  assert.strictEqual(L.goalStreak(stop, "2027-01-10").current, 5); // the weekend does not break it
  L.completeGoal(s, stop.id, "2027-01-11"); assert.strictEqual(L.goalStreak(stop, "2027-01-11").current, 6);
  assert.ok(/BYDAY=MO,TU,WE,TH,FR/.test(L.toICS(stop, TUE)));
  // old first-Saturday goals behave as before
  assert.strictEqual(L.ruleDate("2027-03-15", 0, "first-sat"), "2027-03-06");
  assert.strictEqual(L.sanitizeState({ goals: [{ title: "x", repeat: "monthly", monthRule: "9-zzz", date: "2027-01-05" }] }, TUE).goals[0].monthRule, "");
});

/* ---------- 2.0.0: goals as data ---------- */
test("2.0.0: data saved by 1.x keeps every field and gains year, type and start date", function () {
  var old = { v: 1, log: [{ id: "l1", d: MON, k: "goal", g: "a1", s: "", t: "Walk", gt: "Walk", a: "physical" }], settings: { notify: true, seeds: ["spiritual-2027", "goals-2027"] }, goals: [
    { id: "a1", title: "Walk", area: "physical", steps: [], date: TUE, reminder: "07:00", details: "d", photo: "", repeat: "daily", createdAt: "2026-11-20", completedAt: "", history: ["2026-11-29", MON], monthRule: "", weekdays: false, monthDay: 0, end: "", undo: null },
    { id: "seed-2027-weight", title: "Weight 175 lbs", area: "physical", date: "2027-12-31", repeat: "none", createdAt: "2026-12-08", details: "mine" },
    { id: "seed-2027-income", title: "My income goal", area: "financial", date: "2027-12-31", repeat: "none", createdAt: "2026-12-08" },
    { id: "seed-2027-cbt-workbooks", title: "CBT", area: "emotional", date: "2027-12-31", steps: [{ id: "q1", text: "Q1", done: true, doneAt: MON }, { id: "q2", text: "Q2" }], createdAt: "2026-12-08" }] };
  var s = L.sanitizeState(JSON.parse(JSON.stringify(old)), TUE);
  assert.strictEqual(L.applySeeds(s, TUE), 0); // no goal added or removed
  assert.strictEqual(s.goals.length, 4); assert.strictEqual(s.log.length, 1);
  Object.keys(old.goals[0]).forEach(function (k) { assert.deepStrictEqual(s.goals[0][k], old.goals[0][k], k); });
  assert.strictEqual(s.goals[0].year, 2026); assert.strictEqual(s.goals[0].startDate, "2026-11-29"); assert.strictEqual(L.goalType(s.goals[0]), "daily");
  var w = s.goals[1];
  assert.strictEqual(w.year, 2027); assert.strictEqual(w.kind, "number"); assert.strictEqual(w.start, 185); assert.strictEqual(w.target, 175); assert.strictEqual(w.details, "mine");
  assert.strictEqual(s.goals[2].title, "My income goal"); assert.strictEqual(s.goals[2].stretch, 80000);
  assert.strictEqual(L.goalType(s.goals[3]), "quarterly"); assert.strictEqual(s.goals[3].steps[0].done, true);
  // his own later choice is not overwritten on the next load
  w.target = 170; w.kind = "check";
  var again = L.sanitizeState(JSON.parse(JSON.stringify(s)), WED); L.applySeeds(again, WED);
  assert.strictEqual(again.goals[1].target, 170); assert.strictEqual(again.goals[1].kind, "check");
  assert.deepStrictEqual(L.years(again), [2026, 2027]);
});

test("2.0.0: one-tap check-in marks and takes back, also after a reload", function () {
  var s = fresh();
  var d = add(s, { title: "Steps", repeat: "daily", date: TUE }), w = add(s, { title: "Date", repeat: "weekly", date: TUE }), m = add(s, { title: "Hike", repeat: "monthly", date: TUE });
  [d, w, m].forEach(function (g) {
    assert.strictEqual(L.checkOff(s, g.id, TUE).done, true); assert.ok(L.isDoneForNow(L.findGoal(s, g.id), TUE));
  });
  assert.strictEqual(s.log.length, 3);
  s = L.sanitizeState(JSON.parse(JSON.stringify(s)), TUE); // reload: undo snapshots are gone
  [d, w, m].forEach(function (g) {
    assert.strictEqual(L.checkOff(s, g.id, TUE).done, false);
    var x = L.findGoal(s, g.id);
    assert.ok(!L.isDoneForNow(x, TUE)); assert.strictEqual(x.date, TUE); assert.strictEqual(x.history.length, 0);
  });
  assert.strictEqual(s.log.length, 0);
  var future = add(s, { title: "Next year", repeat: "daily", date: "2027-01-01" });
  assert.strictEqual(L.hasStarted(future, TUE), false); assert.strictEqual(L.hasStarted(L.findGoal(s, d.id), TUE), true);
});

test("2.0.0: on track, numbers, retire, new year and the monthly summary", function () {
  var s = fresh(); L.applySeeds(s, "2026-12-08");
  var steps = L.findGoal(s, "seed-2027-steps"), weight = L.findGoal(s, "seed-2027-weight"), income = L.findGoal(s, "seed-2027-income");
  assert.strictEqual(L.onTrack(steps, "2026-12-08").pct, null);
  ["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-05"].forEach(function (x) { L.checkOff(s, steps.id, x); });
  assert.deepStrictEqual([L.onTrack(steps, "2027-01-05").pct, L.onTrack(steps, "2027-01-05").note], [80, "4 of 5 days"]);
  assert.strictEqual(L.onTrack(steps, "2027-01-06").note, "4 of 5 days"); // today still open: not counted against him
  assert.strictEqual(L.onTrack(weight, "2027-01-05").pct, null);
  assert.strictEqual(L.setEntry(s, weight.id, "abc", "2027-01-05"), null);
  L.setEntry(s, weight.id, "184", "2027-01-05"); L.setEntry(s, weight.id, "183", "2027-01-05"); L.setEntry(s, weight.id, 180, "2027-07-01");
  assert.strictEqual(weight.entries.length, 2); assert.strictEqual(L.currentValue(weight), 180);
  assert.strictEqual(L.onTrack(weight, "2027-07-02").way, 50); assert.strictEqual(L.onTrack(weight, "2027-07-02").pct, 100); assert.strictEqual(L.onTrack(weight, "2027-12-31").pct, 50);
  L.setEntry(s, income.id, "$28,500", "2027-06-30"); assert.strictEqual(L.onTrack(income, "2027-06-30").way, 50);
  var cbt = L.findGoal(s, "seed-2027-cbt-workbooks");
  assert.strictEqual(L.onTrack(cbt, "2027-05-01").pct, 0); L.toggleStep(s, cbt.id, cbt.steps[0].id, "2027-03-30"); assert.strictEqual(L.onTrack(cbt, "2027-05-01").pct, 100);
  var at = L.areaOnTrack(s, 2027, "physical", "2027-07-02"); assert.strictEqual(at.goals, 4); assert.ok(at.pct !== null);
  var sum = L.monthSummary(s, 2027, 1, "2027-02-10");
  assert.ok(/PHYSICAL/.test(sum) && /At least 10,000 steps a day: 4 of 31 days/.test(sum) && /Weight 175 lbs: 183 lbs \(was 185 lbs\), target 175 lbs/.test(sum) && /stretch \$80,000/.test(sum), sum);
  // retire: out of the everyday views, history kept
  steps.retired = true;
  assert.strictEqual(L.yearGoals(s, 2027).length, 19); assert.strictEqual(L.yearGoals(s, 2027, true).length, 20); assert.strictEqual(steps.history.length, 4);
  assert.strictEqual(L.areaStats(s, "physical", "2027-07-02").active, 3);
  // new year: fresh copies, the old year untouched
  var before = JSON.stringify(L.yearGoals(s, 2027, true));
  assert.strictEqual(L.copyYear(s, 2027, 2028, "2027-12-30"), 19);
  assert.strictEqual(JSON.stringify(L.yearGoals(s, 2027, true)), before);
  assert.strictEqual(L.copyYear(s, 2027, 2028, "2027-12-30"), 0); // not doubled
  var y28 = L.yearGoals(s, 2028); assert.strictEqual(y28.length, 19);
  assert.ok(y28.every(function (g) { return !g.history.length && !g.entries.length && !g.completedAt && g.id.indexOf("seed-") < 0 && g.steps.every(function (x) { return !x.done; }) && g.date.slice(0, 4) === "2028"; }));
  var by = function (t) { return y28.filter(function (g) { return g.title === t; })[0]; };
  assert.strictEqual(by("Temple, then lunch out").date, "2028-01-01"); assert.strictEqual(by("Hike (3rd Saturday)").date, "2028-01-15");
  assert.strictEqual(by("Weekly date with Catherine").date, "2028-01-02"); assert.strictEqual(by("Weight 175 lbs").start, 180);
  var back = L.sanitizeState(JSON.parse(JSON.stringify(s)), "2028-01-01");
  assert.strictEqual(back.goals.length, 39); assert.deepStrictEqual(L.years(back), [2027, 2028]);
});

test("2.1.0: core values are kept, cleaned, travel with a backup, and show in the monthly summary", function () {
  var s = fresh();
  assert.deepStrictEqual(s.settings.values, []);
  var v = L.setValues(s, [{ name: "  Compassion ", why: "Helping others" }, { name: "" }, { name: "compassion", why: "dup" }, { name: "Building", why: "" },
    { name: "Peace", why: "Best decisions, then live with them" }, { name: "Four" }, { name: "Five" }, { name: "Six" }, "junk"]);
  assert.deepStrictEqual(v.map(function (x) { return x.name; }), ["Compassion", "Building", "Peace", "Four", "Five"]);
  assert.strictEqual(v[0].why, "Helping others");
  var back = L.sanitizeState(JSON.parse(JSON.stringify(s)), TUE);
  assert.deepStrictEqual(back.settings.values, v);
  assert.deepStrictEqual(L.sanitizeState({ goals: [], settings: { values: "nope" } }, TUE).settings.values, []);
  var g = L.addGoal(s, { title: "Serve weekly", area: "social", repeat: "weekly", date: TUE, value: "Compassion" }, TUE);
  assert.strictEqual(g.value, "Compassion");
  assert.strictEqual(L.updateGoal(s, g.id, { title: "Serve weekly" }, TUE).value, "Compassion");
  assert.strictEqual(L.updateGoal(s, g.id, { value: "" }, TUE).value, "");
  var text = L.valuesToText(v.slice(0, 3));
  assert.ok(text.indexOf("Compassion~Helping%20others") === 0);
  assert.deepStrictEqual(L.valuesFromText(text), v.slice(0, 3));
  assert.deepStrictEqual(L.valuesFromText("A+b~x%ZZ|~nameless"), [{ name: "A b", why: "" }]);
  L.setValues(s, v.slice(0, 3));
  var sum = L.monthSummary(s, 2027, 1, "2027-01-15").split("\n");
  assert.strictEqual(sum[2], "Core values: Compassion, Building, Peace");
  var empty = fresh(); L.setValues(empty, [{ name: "Peace" }]);
  assert.ok(/No goals for 2030 yet/.test(L.monthSummary(empty, 2030, 1, "2030-01-15")));
});

test("2.2.0: a goal can count toward several areas; its main area sets its color", function () {
  var s = fresh();
  var g = L.addGoal(s, { title: "Hike with friends", area: "physical", areas: ["social", "physical", "nope", "social"], repeat: "monthly", date: TUE }, TUE);
  assert.strictEqual(g.area, "physical"); assert.deepStrictEqual(g.areas, ["social"]);
  assert.deepStrictEqual(L.goalAreas(g), ["physical", "social"]);
  assert.ok(L.inArea(g, "social") && L.inArea(g, "physical") && !L.inArea(g, "home"));
  assert.strictEqual(L.areaStats(s, "social", TUE).active, 1); assert.strictEqual(L.areaStats(s, "physical", TUE).active, 1);
  assert.strictEqual(L.areaStats(s, "home", TUE).active, 0);
  var back = L.sanitizeState(JSON.parse(JSON.stringify(s)), TUE);
  assert.deepStrictEqual(back.goals[0].areas, ["social"]);
  var old = L.sanitizeState({ goals: [{ id: "x", title: "Old", area: "home" }] }, TUE);
  assert.deepStrictEqual(old.goals[0].areas, []);
  var u = L.updateGoal(s, g.id, { area: "social", areas: ["physical", "home"] }, TUE);
  assert.strictEqual(u.area, "social"); assert.deepStrictEqual(u.areas, ["physical", "home"]);
  var y = fresh(); var t = L.addGoal(y, { title: "Budget night", area: "home", areas: ["financial"], date: "2027-01-03", repeat: "weekly" }, "2026-12-21");
  assert.strictEqual(L.areaOnTrack(y, 2027, "financial", "2027-01-10").goals, 1);
  assert.ok(L.monthSummary(y, 2027, 1, "2027-01-10").indexOf("- Budget night (also Financial):") >= 0);
  assert.strictEqual(L.monthSummary(y, 2027, 1, "2027-01-10").split("Budget night").length, 2); // listed once, under its main area
});

console.log(passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
