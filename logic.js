/* Goals: pure logic (no DOM). Loaded by the page and by the node tests. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GoalsLogic = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var AREAS = ["spiritual", "physical", "emotional", "social", "intellectual", "financial", "work", "home"];
  var REPEATS = ["none", "daily", "weekly", "monthly"];
  var MONTH_RULES = ["", "first-sat"]; // "" = the same day number each month; "first-sat" = the first Saturday
  var VERSION = 1;

  /* ---------- dates (all local, as "YYYY-MM-DD" text) ---------- */
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function isYmd(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    return ymd(parseYmd(s)) === s;
  }
  function parseYmd(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2], 12, 0, 0); }
  function addDays(s, n) { var d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
  function weekStart(s) { var d = parseYmd(s); var back = (d.getDay() + 6) % 7; return addDays(s, -back); } // Monday
  function daysInMonth(y, m) { return new Date(y, m + 1, 0).getDate(); } // m counts from 0
  /* The given day number in the month n months after s's month; a short month gives its last day. */
  function monthAt(s, n, day) {
    var d = parseYmd(s), idx = d.getFullYear() * 12 + d.getMonth() + n, y = Math.floor(idx / 12), m = idx - y * 12;
    return y + "-" + pad(m + 1) + "-" + pad(Math.min(day, daysInMonth(y, m)));
  }
  /* The first Saturday of the month n months after s's month. */
  function firstSaturday(s, n) {
    var first = monthAt(s, n, 1);
    return addDays(first, (6 - parseYmd(first).getDay() + 7) % 7);
  }
  var DOWS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  /* Month rules: "first-sat" (kept from 1.1.0) or "3-sat", "2-fri"... = the 1st to 4th of that weekday. */
  function ruleOk(r) { return r === "first-sat" || (typeof r === "string" && /^[1-4]-(sun|mon|tue|wed|thu|fri|sat)$/.test(r)); }
  function ruleParts(r) { return r === "first-sat" ? { k: 1, dow: 6 } : { k: +r.charAt(0), dow: DOWS.indexOf(r.slice(2)) }; }
  /* The rule's day in the month n months after s's month. */
  function ruleDate(s, n, rule) {
    var p = ruleParts(rule), first = monthAt(s, n, 1);
    return addDays(first, (p.dow - parseYmd(first).getDay() + 7) % 7 + 7 * (p.k - 1));
  }
  function isWeekend(s) { var d = parseYmd(s).getDay(); return d === 0 || d === 6; }
  /* n weekdays (Mon to Fri) after s; n may be negative. */
  function addWeekdays(s, n) {
    var step = n < 0 ? -1 : 1;
    for (var i = Math.abs(n); i > 0; i--) { do { s = addDays(s, step); } while (isWeekend(s)); }
    return s;
  }
  function isTime(s) { return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }

  var idCounter = 0;
  function uid() { idCounter++; return Date.now().toString(36) + "-" + idCounter.toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- state ---------- */
  function newState() { return { v: VERSION, goals: [], log: [], settings: { notify: false, seeds: [] } }; }

  function str(v, max) { return typeof v === "string" ? v.slice(0, max) : ""; }

  function cleanStep(s) {
    if (typeof s === "string") s = { text: s };
    if (!s || typeof s !== "object") return null;
    var text = str(s.text, 300).trim();
    if (!text) return null;
    return { id: str(s.id, 60) || uid(), text: text, done: !!s.done, doneAt: isYmd(s.doneAt) ? s.doneAt : "" };
  }

  function cleanGoal(g, today) {
    if (!g || typeof g !== "object") return null;
    var title = str(g.title, 200).trim();
    if (!title) return null;
    var repeat = REPEATS.indexOf(g.repeat) >= 0 ? g.repeat : "none";
    var out = {
      id: str(g.id, 60) || uid(),
      title: title,
      area: AREAS.indexOf(g.area) >= 0 ? g.area : "spiritual",
      steps: (Array.isArray(g.steps) ? g.steps : []).map(cleanStep).filter(Boolean),
      date: isYmd(g.date) ? g.date : "",
      reminder: isTime(g.reminder) ? g.reminder : "",
      details: str(g.details, 5000),
      photo: typeof g.photo === "string" && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(g.photo) ? g.photo : "",
      repeat: repeat,
      createdAt: isYmd(g.createdAt) ? g.createdAt : today,
      completedAt: repeat === "none" && isYmd(g.completedAt) ? g.completedAt : "",
      history: (Array.isArray(g.history) ? g.history : []).filter(isYmd),
      monthRule: repeat === "monthly" && ruleOk(g.monthRule) ? g.monthRule : "",
      weekdays: repeat === "daily" && !!g.weekdays, // Monday to Friday only
      monthDay: 0,
      end: "",
      undo: null
    };
    if (out.repeat !== "none" && !out.date) out.date = today;
    if (out.reminder && !out.date) out.date = today;
    if (out.reminder && isTime(g.end) && g.end > out.reminder) out.end = g.end; // an end time needs a start time
    if (out.weekdays && isWeekend(out.date)) out.date = addWeekdays(out.date, 1);
    if (out.monthRule) {
      // a date that does not fit the rule moves to the next day that does
      var sat = ruleDate(out.date, 0, out.monthRule);
      out.date = sat >= out.date ? sat : ruleDate(out.date, 1, out.monthRule);
    } else if (out.repeat === "monthly") {
      // monthDay remembers "the 31st" while the date sits on Feb 28, so March goes back to the 31st
      var md = g.monthDay;
      out.monthDay = typeof md === "number" && md >= 1 && md <= 31 && md === Math.floor(md) && monthAt(out.date, 0, md) === out.date
        ? md : parseYmd(out.date).getDate();
    }
    return out;
  }

  /* Accepts anything (a backup file, old saved data); returns a safe state or null. */
  function sanitizeState(obj, today) {
    if (!obj || typeof obj !== "object" || !Array.isArray(obj.goals)) return null;
    var seen = {};
    var goals = obj.goals.map(function (g) { return cleanGoal(g, today); }).filter(function (g) {
      if (!g || seen[g.id]) return false;
      seen[g.id] = true; return true;
    });
    var log = (Array.isArray(obj.log) ? obj.log : []).filter(function (e) {
      return e && typeof e === "object" && isYmd(e.d) && (e.k === "step" || e.k === "goal");
    }).map(function (e) {
      return { id: str(e.id, 60) || uid(), d: e.d, k: e.k, g: str(e.g, 60), s: str(e.s, 60), t: str(e.t, 300),
        gt: str(e.gt, 200), a: AREAS.indexOf(e.a) >= 0 ? e.a : "spiritual" };
    });
    var seeds = obj.settings && Array.isArray(obj.settings.seeds) ? obj.settings.seeds : [];
    var settings = { notify: !!(obj.settings && obj.settings.notify),
      seeds: seeds.filter(function (k, i) { return typeof k === "string" && k && k.length <= 60 && seeds.indexOf(k) === i; }) };
    return { v: VERSION, goals: goals, log: log, settings: settings };
  }

  function findGoal(state, id) {
    for (var i = 0; i < state.goals.length; i++) if (state.goals[i].id === id) return state.goals[i];
    return null;
  }

  function addGoal(state, fields, today) {
    var g = cleanGoal(Object.assign({}, fields, { id: "", createdAt: today, completedAt: "", history: [] }), today);
    if (!g) return null;
    g.steps.forEach(function (s) { s.done = false; s.doneAt = ""; });
    state.goals.push(g);
    return g;
  }

  /* Edit keeps ticks on steps that are still there. */
  function updateGoal(state, id, fields, today) {
    var old = findGoal(state, id);
    if (!old) return null;
    var merged = cleanGoal(Object.assign({}, old, fields, { id: old.id, createdAt: old.createdAt, completedAt: old.completedAt, history: old.history }), today);
    if (!merged) return null;
    if (merged.repeat !== "none") merged.completedAt = "";
    merged.undo = null;
    state.goals[state.goals.indexOf(old)] = merged;
    return merged;
  }

  function deleteGoal(state, id) {
    var g = findGoal(state, id);
    if (!g) return false;
    state.goals.splice(state.goals.indexOf(g), 1);
    return true; // the log keeps what was done, so the week view and streak stay true
  }

  /* ---------- progress ---------- */
  function isDoneForNow(g, today) {
    if (g.repeat === "none" || !g.history.length) return false;
    var last = g.history[g.history.length - 1];
    if (!(g.date > today)) return false;
    if (g.repeat === "daily") return last === today;
    if (g.repeat === "monthly") return last.slice(0, 7) === today.slice(0, 7) && last <= today;
    return last >= weekStart(today) && last <= today;
  }

  function goalProgress(g, today) {
    var total = g.steps.length, done = g.steps.filter(function (s) { return s.done; }).length;
    if (g.completedAt || isDoneForNow(g, today)) return { done: total, total: total, pct: 100 };
    return { done: done, total: total, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  /* opts (monthly only): { rule: "first-sat" } or { day: 31 }. */
  function nextDate(date, repeat, today, opts) {
    if (repeat === "monthly") {
      var base = date || today, n = 1, next;
      var rule = opts && opts.rule, day = (opts && opts.day) || parseYmd(base).getDate();
      do { next = rule ? ruleDate(base, n, rule) : monthAt(base, n, day); n++; } while (next <= today);
      return next;
    }
    var step = repeat === "weekly" ? 7 : 1;
    var d = addDays(date || today, step);
    while (d <= today) d = addDays(d, step);
    if (repeat === "daily" && opts && opts.weekdays && isWeekend(d)) d = addWeekdays(d, 1);
    return d;
  }

  function logAdd(state, g, kind, step, today) {
    state.log.push({ id: uid(), d: today, k: kind, g: g.id, s: step ? step.id : "", t: step ? step.text : g.title, gt: g.title, a: g.area });
  }
  function logRemoveLast(state, pred) {
    for (var i = state.log.length - 1; i >= 0; i--) if (pred(state.log[i])) { state.log.splice(i, 1); return true; }
    return false;
  }

  /* Marks the goal done. A repeating goal rolls to its next date with fresh steps. */
  function completeGoal(state, id, today, triggerStepId) {
    var g = findGoal(state, id);
    if (!g || g.completedAt) return null;
    if (g.repeat === "none") {
      g.completedAt = today;
      g.undo = { trigger: triggerStepId || "" };
      logAdd(state, g, "goal", null, today);
      return { goal: g, rolled: false };
    }
    g.undo = { date: g.date, steps: JSON.parse(JSON.stringify(g.steps)), trigger: triggerStepId || "" };
    g.history.push(today);
    logAdd(state, g, "goal", null, today);
    g.date = nextDate(g.date, g.repeat, today, { rule: g.monthRule, day: g.monthDay, weekdays: g.weekdays });
    g.steps.forEach(function (s) { s.done = false; s.doneAt = ""; });
    return { goal: g, rolled: true };
  }

  function uncheck(state, g, step) {
    var was = step.doneAt;
    step.done = false; step.doneAt = "";
    logRemoveLast(state, function (e) { return e.k === "step" && e.g === g.id && e.s === step.id && (!was || e.d === was); });
  }

  /* Reopens a finished goal, or takes back the last "done" on a repeating goal. */
  function undoComplete(state, id) {
    var g = findGoal(state, id);
    if (!g) return false;
    var trigger = g.undo && g.undo.trigger;
    if (g.repeat === "none") {
      if (!g.completedAt) return false;
      var when = g.completedAt;
      g.completedAt = "";
      logRemoveLast(state, function (e) { return e.k === "goal" && e.g === g.id && e.d === when; });
    } else {
      if (!g.undo || !g.undo.steps) return false;
      var last = g.history.pop();
      g.date = g.undo.date;
      g.steps = g.undo.steps;
      logRemoveLast(state, function (e) { return e.k === "goal" && e.g === g.id && e.d === last; });
    }
    if (trigger) {
      var st = g.steps.filter(function (s) { return s.id === trigger; })[0];
      if (st && st.done) uncheck(state, g, st);
    }
    g.undo = null;
    return true;
  }

  /* Ticks or unticks a step. Ticking the last one finishes the goal. */
  function toggleStep(state, goalId, stepId, today) {
    var g = findGoal(state, goalId);
    if (!g) return null;
    var step = g.steps.filter(function (s) { return s.id === stepId; })[0];
    if (!step) return null;
    if (step.done) {
      if (g.completedAt) { g.undo = null; undoComplete(state, goalId); }
      uncheck(state, g, step);
      return { goal: g, completed: false, rolled: false };
    }
    step.done = true; step.doneAt = today;
    logAdd(state, g, "step", step, today);
    if (!g.completedAt && g.steps.every(function (s) { return s.done; })) {
      var r = completeGoal(state, goalId, today, stepId);
      return { goal: g, completed: true, rolled: r.rolled };
    }
    return { goal: g, completed: false, rolled: false };
  }

  function addStep(state, goalId, text) {
    var g = findGoal(state, goalId), s = cleanStep({ text: text });
    if (!g || !s) return null;
    g.steps.push(s);
    return s;
  }

  /* ---------- views ---------- */
  function areaStats(state, area, today) {
    var ws = weekStart(today);
    var active = 0, sum = 0, n = 0, doneThisWeek = 0;
    state.goals.forEach(function (g) {
      if (g.area !== area) return;
      if (!g.completedAt) active++;
      else if (g.completedAt >= ws) doneThisWeek++;
      else return;
      sum += goalProgress(g, today).pct; n++;
    });
    return { active: active, doneThisWeek: doneThisWeek, pct: n ? Math.round(sum / n) : 0 };
  }

  function byDate(a, b) {
    return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.reminder || "99") < (b.reminder || "99") ? -1 : (a.reminder || "99") > (b.reminder || "99") ? 1 : 0;
  }

  /* Overdue, today, and the six days after today. */
  function upcoming(state, today) {
    var out = { overdue: [], today: [], week: [] }, end = addDays(today, 6);
    state.goals.forEach(function (g) {
      if (g.completedAt || !g.date) return;
      if (g.date < today) out.overdue.push(g);
      else if (g.date === today) out.today.push(g);
      else if (g.date <= end) out.week.push(g);
    });
    out.overdue.sort(byDate); out.today.sort(byDate); out.week.sort(byDate);
    return out;
  }

  function byDays(d, n) { return addDays(d, n); }
  function byWeeks(d, n) { return addDays(d, 7 * n); }
  function byMonths(d, n) { return monthAt(d, n, 1); }
  function monthStart(d) { return d.slice(0, 7) + "-01"; }
  function runs(days, today, shift) {
    // days: sorted unique "YYYY-MM-DD" period starts (days, Mondays or firsts of the month); shift moves by n periods
    var set = {}, best = 0, run = 0, prev = "";
    days.forEach(function (d) {
      set[d] = true;
      run = prev && shift(prev, 1) === d ? run + 1 : 1;
      if (run > best) best = run;
      prev = d;
    });
    var cur = 0, d = set[today] ? today : shift(today, -1);
    while (set[d]) { cur++; d = shift(d, -1); }
    return { current: cur, best: best };
  }
  function uniqSorted(list) {
    var seen = {};
    return list.filter(function (d) { if (seen[d]) return false; seen[d] = true; return true; }).sort();
  }

  /* Days in a row with at least one thing done. Today not done yet does not break it. */
  function streak(state, today) {
    return runs(uniqSorted(state.log.map(function (e) { return e.d; }).filter(function (d) { return d <= today; })), today, byDays);
  }

  function goalStreak(g, today) {
    if (g.repeat === "daily" && g.weekdays) return runs(uniqSorted(g.history.filter(function (d) { return !isWeekend(d); })), isWeekend(today) ? addWeekdays(today, -1) : today, addWeekdays);
    if (g.repeat === "daily") return runs(uniqSorted(g.history), today, byDays);
    if (g.repeat === "weekly") return runs(uniqSorted(g.history.map(weekStart)), weekStart(today), byWeeks);
    if (g.repeat === "monthly") return runs(uniqSorted(g.history.map(monthStart)), monthStart(today), byMonths);
    return { current: 0, best: 0 };
  }

  /* Seven days starting at the given Monday, each with what got done. */
  function weekSummary(state, start) {
    var days = [], total = 0;
    for (var i = 0; i < 7; i++) days.push({ date: addDays(start, i), items: [] });
    state.log.forEach(function (e) {
      for (var i = 0; i < 7; i++) if (days[i].date === e.d) { days[i].items.push(e); total++; }
    });
    var goals = 0, steps = 0;
    days.forEach(function (d) { d.items.forEach(function (e) { if (e.k === "goal") goals++; else steps++; }); });
    return { start: start, days: days, total: total, goals: goals, steps: steps };
  }

  /* Reminders whose time has come today and that have not been shown yet. */
  function dueReminders(state, now, fired) {
    var today = ymd(now), hm = pad(now.getHours()) + ":" + pad(now.getMinutes());
    return state.goals.filter(function (g) {
      return !g.completedAt && g.reminder && g.date === today && g.reminder <= hm && !(fired && fired[g.id + "|" + today]);
    });
  }

  function icsEscape(s) { return String(s).replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1"); }

  /* A calendar file, so the phone's own calendar can ring even when this app is closed. */
  function toICS(g, today) {
    var date = (g.date || today).replace(/-/g, "");
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Goals//EN", "BEGIN:VEVENT", "UID:" + g.id + "@goals",
      "DTSTAMP:" + today.replace(/-/g, "") + "T000000Z"];
    if (g.reminder) {
      var t = g.reminder.replace(":", "") + "00";
      lines.push("DTSTART:" + date + "T" + t);
      if (g.end) lines.push("DTEND:" + date + "T" + g.end.replace(":", "") + "00");
      else lines.push("DURATION:PT15M");
    } else {
      lines.push("DTSTART;VALUE=DATE:" + date);
    }
    if (g.repeat === "daily") lines.push(g.weekdays ? "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR" : "RRULE:FREQ=DAILY");
    if (g.repeat === "weekly") lines.push("RRULE:FREQ=WEEKLY");
    if (g.repeat === "monthly") {
      if (g.monthRule) { var rp = ruleParts(g.monthRule); lines.push("RRULE:FREQ=MONTHLY;BYDAY=" + rp.k + DOWS[rp.dow].slice(0, 2).toUpperCase()); }
      else if (g.monthDay > 28) { // "the 31st" means the last day in shorter months, not a skipped month
        var tail = [];
        for (var md = 28; md <= g.monthDay; md++) tail.push(md);
        lines.push("RRULE:FREQ=MONTHLY;BYMONTHDAY=" + tail.join(",") + ";BYSETPOS=-1");
      } else lines.push("RRULE:FREQ=MONTHLY");
    }
    lines.push("SUMMARY:" + icsEscape(g.title));
    var desc = [g.details].concat(g.steps.map(function (s) { return "- " + s.text; })).filter(Boolean).join("\n");
    if (desc) lines.push("DESCRIPTION:" + icsEscape(desc));
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + icsEscape(g.title), "TRIGGER:PT0M", "END:VALARM");
    lines.push("END:VEVENT", "END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }

  /* Goals Orion asked to have put in for him. Each set is added once: its key is then kept in
     settings.seeds (which travels with a backup), so a goal he deletes later stays deleted, and a
     backup from before the set gets it on restore. Never changes or removes a goal already there. */
  var SEEDS = [{
    key: "spiritual-2027",
    goals: [
      { id: "seed-2027-christlike-attributes", title: "Christlike attributes inventory", area: "spiritual", repeat: "monthly",
        date: "2027-01-01", details: "Once a month, before the temple." },
      { id: "seed-2027-temple", title: "Temple, then lunch out", area: "spiritual", repeat: "monthly", monthRule: "first-sat",
        date: "2027-01-02", reminder: "09:00", end: "15:00", steps: ["Temple, 9 AM to 3 PM", "Lunch out"],
        details: "First Saturday of each month, 9 AM to 3 PM, then lunch out." },
      { id: "seed-2027-christ-centered-book", title: "Read one Christ-centered book", area: "spiritual", repeat: "monthly",
        date: "2027-01-31", details: "One Christ-centered book each month, 12 for the year, to grow my understanding of the character of Christ. Finish by the last day of the month." }
    ]
  }, {
    key: "goals-2027",
    goals: [
      { id: "seed-2027-steps", title: "At least 10,000 steps a day", area: "physical", repeat: "daily", date: "2027-01-01" },
      { id: "seed-2027-body-fat", title: "Body fat 13 to 15% by end of 2027", area: "physical", date: "2027-12-31" },
      { id: "seed-2027-weight", title: "Weight 175 lbs", area: "physical", date: "2027-12-31", details: "Starting about 185 lbs." },
      { id: "seed-2027-monthly-hike", title: "A hike at least once a month", area: "physical", repeat: "monthly", date: "2027-01-31",
        details: "From January, winter included." },
      { id: "seed-2027-love-myself", title: "Nightly: one thing I love about myself", area: "emotional", repeat: "daily", date: "2027-01-01",
        details: "Each night, with best, worst and grateful." },
      { id: "seed-2027-cbt-workbooks", title: "One CBT workbook a quarter", area: "emotional", date: "2027-12-31",
        steps: ["Q1: Mind Over Mood", "Q2: Overcoming Low Self-Esteem", "Q3: Mindful Self-Compassion Workbook", "Q4: Self-Esteem (McKay and Fanning)"] },
      { id: "seed-2027-scales", title: "Self-esteem and self-compassion scales", area: "emotional", repeat: "monthly", date: "2027-01-01",
        details: "Once a month, with the temple inventory." },
      { id: "seed-2027-date-catherine", title: "Weekly date with Catherine", area: "social", repeat: "weekly", date: "2027-01-03" },
      { id: "seed-2027-hike-3rd-sat", title: "Hike (3rd Saturday)", area: "social", repeat: "monthly", monthRule: "3-sat", date: "2027-01-16" },
      { id: "seed-2027-book-club", title: "Book club (2nd Friday)", area: "social", repeat: "monthly", monthRule: "2-fri", date: "2027-01-08" },
      { id: "seed-2027-game-night", title: "Game night (4th Friday)", area: "social", repeat: "monthly", monthRule: "4-fri", date: "2027-01-22" },
      { id: "seed-2027-book-a-week", title: "Finish a book every week", area: "intellectual", repeat: "weekly", date: "2027-01-03",
        details: "52 for the year." },
      { id: "seed-2027-age-of-brilliance", title: "Age of Brilliance master prompt for all 3 books", area: "intellectual", date: "2027-12-31",
        steps: ["Q1: book 1 outlined", "Q2: book 2 outlined", "Q3: book 3 outlined", "Q4: style rules and test drafts"],
        details: "By end of 2027: one book outlined each quarter, Q4 for style rules and test drafts." },
      { id: "seed-2027-income", title: "2027 income: $57,000 expected, $80,000 stretch", area: "financial", date: "2027-12-31",
        details: "About $57,000 expected, $80,000 stretch." },
      { id: "seed-2027-5pm-stop", title: "Hard stop at 5 PM on weekdays", area: "work", repeat: "daily", weekdays: true, date: "2027-01-04",
        details: "Once my normal schedule starts. No work on the phone after 5 PM." },
      { id: "seed-2027-sunday-checkin", title: "Sunday check-in with Catherine", area: "home", repeat: "weekly", date: "2027-01-03",
        details: "Wins, week ahead, money, decisions, one fun thing. Aim for 45 of 52 Sundays." },
      { id: "seed-2027-yearly-review", title: "Yearly review", area: "home", date: "2027-01-03", details: "First Sunday of January." }
    ]
  }];

  /* Returns how many goals were added (0 when there was nothing to do). */
  function applySeeds(state, today) {
    var added = 0;
    if (!state.settings) state.settings = { notify: false };
    if (!Array.isArray(state.settings.seeds)) state.settings.seeds = [];
    SEEDS.forEach(function (set) {
      if (state.settings.seeds.indexOf(set.key) >= 0) return;
      set.goals.forEach(function (def) {
        if (findGoal(state, def.id)) return;
        var g = cleanGoal(Object.assign({}, def, { createdAt: today }), today);
        if (g) { state.goals.push(g); added++; }
      });
      state.settings.seeds.push(set.key);
    });
    return added;
  }

  var IDEAS = {
    spiritual: ["Read scriptures for 10 minutes", "Write in my journal", "Pray morning and night", "Go to the temple this month",
      "Study one conference talk", "Write down three things I'm grateful for", "Minister to someone this week", "Fast with a purpose"],
    social: ["Call a friend I haven't talked to in a while", "Invite someone to dinner", "Send a thank-you note", "Plan a date night",
      "Learn one new thing about a neighbor", "Put my phone away at meals", "Give one sincere compliment a day", "Host a game night"],
    physical: ["Walk 30 minutes", "Drink 8 glasses of water", "In bed by 10:30", "Hike a new trail",
      "Stretch for 10 minutes", "Three workouts this week", "Cook a healthy dinner", "No sugar for a week"],
    emotional: ["Write one thing I love about myself", "Name my best, worst and grateful for today", "Do one workbook page", "Take a 10-minute quiet walk"],
    financial: ["Review my budget for 15 minutes", "Log this week's income", "Cancel one thing I don't use", "Move money to savings"],
    work: ["Stop work at 5 PM", "Plan tomorrow's top three", "Clear my inbox once, then close it", "No work on the phone tonight"],
    home: ["Sunday check-in", "Plan one fun thing for the week", "Tidy one room for 15 minutes", "Cook dinner together"],
    intellectual: ["Read 20 pages", "Finish one book this month", "Learn 10 words in a new language", "Take an online course lesson",
      "Listen to a podcast episode and take notes", "Practice a skill for 20 minutes", "Write 300 words", "Review my budget"]
  };

  return {
    AREAS: AREAS, REPEATS: REPEATS, MONTH_RULES: MONTH_RULES, IDEAS: IDEAS, SEEDS: SEEDS, VERSION: VERSION,
    monthAt: monthAt, firstSaturday: firstSaturday, ruleOk: ruleOk, ruleDate: ruleDate, addWeekdays: addWeekdays, applySeeds: applySeeds,
    ymd: ymd, isYmd: isYmd, parseYmd: parseYmd, addDays: addDays, weekStart: weekStart, isTime: isTime, uid: uid,
    newState: newState, sanitizeState: sanitizeState, findGoal: findGoal,
    addGoal: addGoal, updateGoal: updateGoal, deleteGoal: deleteGoal, addStep: addStep,
    isDoneForNow: isDoneForNow, goalProgress: goalProgress, nextDate: nextDate,
    completeGoal: completeGoal, undoComplete: undoComplete, toggleStep: toggleStep,
    areaStats: areaStats, upcoming: upcoming, streak: streak, goalStreak: goalStreak,
    weekSummary: weekSummary, dueReminders: dueReminders, toICS: toICS
  };
});
