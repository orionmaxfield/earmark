/* Goals: the screens. All data stays in this browser (localStorage). */
(function () {
  "use strict";
  var L = window.GoalsLogic;
  var APP_VERSION = "2.2.0";
  var KEY = "goals.v1", LOCK_KEY = "goals.lock", FIRED_KEY = "goals.fired", UNLOCK_KEY = "goals.unlocked";
  var AREA_NAMES = { spiritual: "Spiritual", physical: "Physical", emotional: "Emotional", social: "Social", intellectual: "Intellectual", financial: "Financial", work: "Work", home: "Home" };
  /* The Repeat list. "monthly:first-sat" is saved as repeat "monthly" with monthRule "first-sat". */
  var REPEAT_CHOICES = [["none", "Does not repeat"], ["daily", "Every day"], ["daily:weekdays", "Every weekday (Mon to Fri)"], ["weekly", "Every week"],
    ["monthly", "Every month"], ["monthly:first-sat", "First Saturday of every month"], ["monthly:3-sat", "Third Saturday of every month"],
    ["monthly:2-fri", "Second Friday of every month"], ["monthly:4-fri", "Fourth Friday of every month"]];
  var RULE_NAMES = { "first-sat": "1st Saturday", "3-sat": "3rd Saturday", "2-fri": "2nd Friday", "4-fri": "4th Friday" };
  var PERIOD = { daily: "today", weekly: "this week", monthly: "this month" };
  function repeatChoice(g) { return g.repeat === "monthly" && g.monthRule ? "monthly:" + g.monthRule : g.repeat === "daily" && g.weekdays ? "daily:weekdays" : g.repeat || "none"; }

  var app = document.getElementById("app");
  var unreadable = false; // set by load() when something was saved here but could not be read
  var state = load();
  var draft = null;        // prefill for the new-goal form (from an idea)
  var formPhoto = "";      // photo picked in the open form
  var ideaSeed = Math.floor(Math.random() * 1000);

  function today() { return L.ymd(new Date()); }
  var TYPE_NAMES = { daily: "Daily", weekly: "Weekly", monthly: "Monthly", quarterly: "Quarterly milestones", number: "Number toward a target", once: "One time" };
  var pickedYear = 0;      // the year shown on Check-in, Progress and Goals by year (0 = pick for me)
  var pickedMonth = 0;     // the month in the monthly summary
  function thisYear() { return new Date().getFullYear(); }
  function viewYear() {
    if (pickedYear) return pickedYear;
    var ys = L.years(state), now = thisYear();
    if (ys.indexOf(now) >= 0 && L.yearGoals(state, now).length) return now;
    var later = ys.filter(function (y) { return y > now; });
    return later.length ? later[0] : now;
  }
  function isPastYear(y) { return y < thisYear(); }
  function yearPicker() {
    var ys = L.years(state), y = viewYear();
    if (ys.indexOf(y) < 0) ys = ys.concat([y]).sort();
    return '<label for="year-pick" class="small" style="margin:0 0 6px">Year</label><select id="year-pick" aria-label="Year">' + ys.map(function (v) {
      return '<option value="' + v + '"' + (v === y ? " selected" : "") + ">" + v + (isPastYear(v) ? " (past, read-only)" : "") + "</option>"; }).join("") + "</select>";
  }
  function pctText(t) { return t.pct === null ? "" : t.pct + "% on track"; }

  /* ---------- storage ---------- */
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { return L.newState(); }
    if (raw) {
      try { var s = L.sanitizeState(JSON.parse(raw), L.ymd(new Date())); if (s) return s; } catch (e) { /* not readable */ }
      // Something is saved but cannot be read (a cut-off write, a hand edit). The first save of this
      // visit would write a fresh start over it, so keep a copy first; it stays until a backup is
      // restored or the copy is removed by hand.
      try { if (!localStorage.getItem(KEY + ".unreadable")) localStorage.setItem(KEY + ".unreadable", raw); } catch (e) { /* no room: nothing more can be done */ }
      unreadable = true;
    }
    return L.newState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
    catch (e) { toast("This phone's storage for the app is full. Remove a photo, then try again."); return false; }
  }

  /* ---------- small helpers ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  var DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(s) {
    var t = today();
    if (s === t) return "Today";
    if (s === L.addDays(t, 1)) return "Tomorrow";
    if (s === L.addDays(t, -1)) return "Yesterday";
    var d = L.parseYmd(s);
    return DAY[d.getDay()] + ", " + MON[d.getMonth()] + " " + d.getDate() + (d.getFullYear() !== new Date().getFullYear() ? ", " + d.getFullYear() : "");
  }
  function fmtTime(hm) {
    var h = +hm.slice(0, 2), m = hm.slice(3);
    return ((h + 11) % 12 + 1) + ":" + m + (h < 12 ? " AM" : " PM");
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many || one + "s"); }
  function bar(pct, thin) {
    return '<div class="bar' + (thin ? " thin" : "") + '" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>';
  }

  var toastTimer = 0;
  function toast(msg, undo) {
    var el = document.getElementById("toast");
    el.innerHTML = "<span>" + esc(msg) + "</span>" + (undo ? '<button type="button">Undo</button>' : "");
    el.hidden = false;
    if (undo) el.querySelector("button").onclick = function () { el.hidden = true; undo(); };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, undo ? 7000 : 4000);
  }

  function confirmDialog(title, text, okLabel, danger) {
    return new Promise(function (resolve) {
      var el = document.getElementById("dialog");
      el.innerHTML = '<div class="sheet" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t"><h3 id="dlg-t">' + esc(title) + "</h3>" +
        '<p class="muted">' + esc(text) + '</p><div class="btns"><button type="button" class="btn grow" data-no>Cancel</button>' +
        '<button type="button" class="btn grow ' + (danger ? "danger" : "primary") + '" data-yes>' + esc(okLabel) + "</button></div></div>";
      el.hidden = false;
      var opener = document.activeElement, no = el.querySelector("[data-no]"), yes = el.querySelector("[data-yes]");
      function close(v) {
        el.hidden = true; el.innerHTML = ""; el.onkeydown = null;
        resolve(v);
        // hand the keyboard back to the button that opened the question, if that screen is still showing
        setTimeout(function () { if (opener && document.contains(opener) && opener.focus) opener.focus(); }, 0);
      }
      no.onclick = function () { close(false); };
      yes.onclick = function () { close(true); };
      el.onclick = function (e) { if (e.target === el) close(false); };
      // Escape means Cancel, and Tab stays inside the question while it is open
      el.onkeydown = function (e) {
        if (e.key === "Escape") { e.preventDefault(); close(false); }
        else if (e.key === "Tab") { e.preventDefault(); (document.activeElement === no ? yes : no).focus(); }
      };
      no.focus();
    });
  }

  // Show a field's error line (role=alert, so a screen reader says it), mark the field and put the keyboard in it.
  function showErr(id, field) {
    document.getElementById(id).hidden = false;
    if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); }
  }
  function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }

  /* ---------- pieces ---------- */
  function dueChip(g) {
    var t = today();
    if (g.completedAt) return '<span class="chip done">Done ' + esc(fmtDate(g.completedAt)) + "</span>";
    if (L.isDoneForNow(g, t)) return '<span class="chip done">Done ' + PERIOD[g.repeat] + "</span>";
    if (!g.date) return "";
    var label = fmtDate(g.date) + (g.reminder ? ", " + fmtTime(g.reminder) + (g.end ? " to " + fmtTime(g.end) : "") : "");
    if (g.date < t) return '<span class="chip warn">Overdue: ' + esc(label) + "</span>";
    return '<span class="chip">' + esc(label) + "</span>";
  }
  function repeatChip(g) {
    if (g.repeat === "none") return "";
    var st = L.goalStreak(g, today());
    return '<span class="chip">' + (g.repeat === "daily" ? (g.weekdays ? "Weekdays" : "Daily") : g.repeat === "weekly" ? "Weekly" : g.monthRule ? "Monthly, " + (RULE_NAMES[g.monthRule] || "set day") : "Monthly") + (st.current > 1 ? " · <b>" + st.current + "</b> in a row" : "") + "</span>";
  }
  function goalCard(g, showArea) {
    var p = L.goalProgress(g, today());
    return '<a class="card goal" style="--c:var(--' + g.area + ')" href="#/goal/' + esc(g.id) + '">' +
      '<div class="title">' + esc(g.title) + "</div>" +
      '<div class="meta">' + (showArea ? '<span class="chip"><span class="dot"></span>' + AREA_NAMES[g.area] + (g.areas.length ? " +" + g.areas.length : "") + "</span>" : "") + dueChip(g) + repeatChip(g) +
      (p.total ? '<span class="chip">' + p.done + " of " + plural(p.total, "step") + "</span>" : "") + "</div>" +
      bar(p.pct, true) + "</a>";
  }
  function backLink(href, label) {
    return '<a class="back" href="' + href + '"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>' + esc(label) + "</a>";
  }

  /* ---------- screens ---------- */
  function homeScreen() {
    var t = today(), st = L.streak(state, t), up = L.upcoming(state, t);
    var week = L.weekSummary(state, L.weekStart(t));
    var d = new Date();
    var h = '<div class="top"><div><h1>What are we working on today?</h1>' +
      '<div class="row" style="flex-wrap:wrap;margin-top:8px"><span class="muted small">' + DAY[d.getDay()] + ", " + MON[d.getMonth()] + " " + d.getDate() + "</span>" +
      (st.current ? '<span class="chip" id="streak"><span><b>' + st.current + "</b>-day streak</span></span>" : "") + "</div></div>" +
      '<a class="iconbtn" href="#/settings" aria-label="Settings and backup"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.8H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.8-1.2V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8h.1a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1.1z"/></svg></a></div>';
    h += '<a class="newgoal" href="#/new" id="add-goal"><span class="plus" aria-hidden="true">+</span>Need a new goal? Let\'s do it!</a>';
    h += valuesCard();

    h += sectionHead("Active goals", "#/progress", "View all");
    h += wheel(t);
    h += '<div class="tiles">';
    L.AREAS.forEach(function (a, i) {
      var s = L.areaStats(state, a, t);
      h += '<a class="tile' + (i % 2 ? " right" : "") + '" style="--c:var(--' + a + ')" href="#/area/' + a + '" data-area="' + a + '"><div class="name">' + AREA_NAMES[a] + "</div>" +
        '<div class="count">' + s.active + '</div><div class="label">active' + (s.active ? " · " + s.pct + "%" : s.doneThisWeek ? " · " + s.doneThisWeek + " done" : "") + "</div>" + bar(s.pct) + "</a>";
    });
    h += "</div>";

    h += sectionHead("Upcoming", "#/week", "Week");
    var any = up.overdue.length + up.today.length + up.week.length;
    if (!any) h += '<div class="caughtup"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26"/><path d="M21 33l8 8 15-17"/></svg><b>You\'re all caught up!</b><span class="muted">Nothing due this week. Start a new goal or check back later.</span></div>';
    else {
      h += '<div class="list" id="upcoming">';
      [["Overdue", up.overdue], ["Today", up.today], ["This week", up.week]].forEach(function (grp) {
        if (!grp[1].length) return;
        h += '<div class="small muted" style="margin-top:4px">' + grp[0] + "</div>";
        grp[1].forEach(function (g) { h += goalCard(g, true); });
      });
      h += "</div>";
    }

    h += '<h2>This week</h2><a class="card" href="#/week" style="display:block"><div class="row spread"><span><b>' + week.total + "</b> " +
      (week.total === 1 ? "thing" : "things") + ' done</span><span class="muted small">See the week</span></div><div class="days" style="margin-bottom:0">';
    week.days.forEach(function (day) {
      h += '<div class="day' + (day.items.length ? " has" : "") + (day.date === t ? " today" : "") + '">' + DAY[L.parseYmd(day.date).getDay()].slice(0, 2) + "<b>" + day.items.length + "</b></div>";
    });
    h += "</div></a>";

    h += '<div class="shead"><h2>Goal ideas</h2><button type="button" class="link" data-act="shuffle">Shuffle</button></div><div class="ideas">';
    L.AREAS.forEach(function (a, i) {
      var list = L.IDEAS[a], idea = list[(ideaSeed + i * 3) % list.length];
      h += '<button type="button" class="idea" data-act="idea" data-area="' + a + '" data-title="' + esc(idea) + '"><span class="dot" style="--c:var(--' + a + ')"></span><span>' + esc(idea) + '</span><span class="plus" aria-hidden="true">+</span></button>';
    });
    h += "</div>";
    return h;
  }

  /* ---------- 2.2.0: the wellness wheel look ---------- */
  function sectionHead(title, href, link) {
    return '<div class="shead"><h2>' + esc(title) + '</h2>' + (href ? '<a class="link" href="' + href + '">' + esc(link) + "</a>" : "") + "</div>";
  }
  function arcPath(r1, r2, a0, a1) {
    function pt(r, a) { var rad = a * Math.PI / 180; return (100 + r * Math.cos(rad)).toFixed(2) + " " + (100 + r * Math.sin(rad)).toFixed(2); }
    return "M" + pt(r2, a0) + "A" + r2 + " " + r2 + " 0 0 1 " + pt(r2, a1) + "L" + pt(r1, a1) + "A" + r1 + " " + r1 + " 0 0 0 " + pt(r1, a0) + "Z";
  }
  /* Eight wedges, one per area, each with its count of active goals. The tiles under it are the links a screen reader uses. */
  function wheel(t) {
    var total = state.goals.filter(function (g) { return !g.retired && !g.completedAt; }).length, n = L.AREAS.length, step = 360 / n;
    var h = '<div class="wheel"><svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">';
    L.AREAS.forEach(function (a, i) {
      var a0 = -90 - step / 2 + i * step + 1.2, a1 = a0 + step - 2.4, mid = (a0 + a1) / 2 * Math.PI / 180, s = L.areaStats(state, a, t);
      var tx = (100 + 70 * Math.cos(mid)).toFixed(1), ty = (100 + 70 * Math.sin(mid)).toFixed(1);
      h += '<a href="#/area/' + a + '" tabindex="-1" data-wedge="' + a + '"><path d="' + arcPath(44, 96, a0, a1) + '" fill="var(--' + a + ')"/>' +
        '<text x="' + tx + '" y="' + (+ty - 2) + '" class="wn">' + s.active + '</text><text x="' + tx + '" y="' + (+ty + 10) + '" class="wl">' + AREA_NAMES[a] + "</text></a>";
    });
    h += '<circle cx="100" cy="100" r="40" class="hub"/><text x="100" y="101" class="hn">' + total + '</text><text x="100" y="117" class="hl">active goals</text></svg></div>';
    return h;
  }
  function ringArt() {
    var h = '<svg class="ring" viewBox="0 0 200 200" aria-hidden="true" focusable="false">';
    L.AREAS.forEach(function (a, i) { var a0 = -90 + i * 45 + 1, a1 = a0 + 43; h += '<path d="' + arcPath(60, 92, a0, a1) + '" fill="var(--' + a + ')" opacity=".28"/>'; });
    return h + "</svg>";
  }
  function areaChips(g) {
    return L.goalAreas(g).map(function (a) { return '<span class="chip" style="--c:var(--' + a + ')"><span class="dot"></span>' + AREA_NAMES[a] + "</span>"; }).join("");
  }

  /* ---------- 2.1.0: core values ---------- */
  function values() { return state.settings.values || []; }
  function valuesCard() {
    var vs = values();
    if (!vs.length) return '<a class="card values-card" id="values-card" href="#/values"><div class="label">Core values</div>' +
      '<p class="muted small" style="margin:4px 0 0">Name the values your goals serve. Tap to add them.</p></a>';
    return '<a class="card values-card" id="values-card" href="#/values" aria-label="Core values: ' + esc(vs.map(function (v) { return v.name; }).join(", ")) + '. Tap to edit."><div class="label">Core values</div>' +
      '<ul class="values">' + vs.map(function (v) {
        var n = goalsFor(v.name);
        return '<li><b>' + esc(v.name) + "</b>" + (v.why ? '<span class="muted small">' + esc(v.why) + "</span>" : "") +
          (n ? '<span class="small serve">' + plural(n, "goal") + " serve" + (n === 1 ? "s" : "") + " this</span>" : "") + "</li>";
      }).join("") + "</ul></a>";
  }
  function goalsFor(name) {
    var k = name.toLowerCase();
    return state.goals.filter(function (g) { return !g.retired && !g.completedAt && g.value && g.value.toLowerCase() === k; }).length;
  }
  function valuesScreen(prefill) {
    var vs = prefill && prefill.length ? prefill : values(), rows = [];
    for (var i = 0; i < L.MAX_VALUES; i++) rows.push(vs[i] || null);
    var h = backLink("#/", "Home") + "<h1>Core values</h1>" +
      '<p class="muted small">Values are directions, not finish lines. Name the few that matter most, and say what each means to you. A goal can then say which value it serves.</p>';
    if (prefill && prefill.length) h += '<p class="small" id="values-note" role="status">These came in with your link. Check them, then tap Save.</p>';
    h += '<form data-form="values" novalidate>' + rows.map(function (v, i) {
      return '<div class="card value-row" style="margin-bottom:10px"><label for="v-name-' + i + '" style="margin-top:0">Value ' + (i + 1) + (i >= 3 ? " (optional)" : "") + '</label>' +
        '<input id="v-name-' + i + '" type="text" name="vname" maxlength="40" autocomplete="off" placeholder="' + (i ? "" : "For example: Compassion") + '" value="' + esc(v ? v.name : "") + '">' +
        '<label for="v-why-' + i + '">What it means to me</label><textarea id="v-why-' + i + '" name="vwhy" maxlength="300" rows="2">' + esc(v ? v.why : "") + "</textarea></div>";
    }).join("") + '<div class="btns"><button type="submit" class="btn primary block">Save values</button></div></form>';
    return h;
  }

  function areaScreen(area, tab) {
    if (L.AREAS.indexOf(area) < 0) return notFound();
    var t = today(), s = L.areaStats(state, area, t);
    var completed = tab === "completed";
    var goals = state.goals.filter(function (g) { return L.inArea(g, area) && !!g.completedAt === completed; });
    if (completed) goals.sort(function (a, b) { return a.completedAt < b.completedAt ? 1 : -1; });
    else goals.sort(function (a, b) { return (a.date || "9999") < (b.date || "9999") ? -1 : (a.date || "9999") > (b.date || "9999") ? 1 : 0; });
    var h = '<div class="navbar" style="--c:var(--' + area + ')"><a class="iconbtn" href="#/" aria-label="Back to Home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a>' +
      '<h1 style="color:var(--c)">' + AREA_NAMES[area] + '</h1><a class="iconbtn plusbtn" href="#/new/' + area + '" aria-label="Add a ' + AREA_NAMES[area].toLowerCase() + ' goal"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></a></div>' +
      '<div style="--c:var(--' + area + ')"><p class="muted center">' + plural(s.active, "active goal") + (s.active || s.doneThisWeek ? " · " + s.pct + "% this week" : "") + "</p>" + bar(s.pct) + "</div>";
    h += '<div class="tabs" role="tablist"><a role="tab" href="#/area/' + area + '" aria-selected="' + !completed + '">Active</a>' +
      '<a role="tab" href="#/area/' + area + '/completed" aria-selected="' + completed + '">Completed</a></div>';
    if (!goals.length) h += '<div class="empty art">' + ringArt() + (completed ? "<b>Nothing finished here yet.</b><span>Finished goals land here.</span>" : "<b>No active goals</b><span>What will you start working on next?</span>") + "</div>";
    else h += '<div class="list">' + goals.map(function (g) { return goalCard(g, false); }).join("") + "</div>";
    h += '<div class="btns"><a class="btn primary block" href="#/new/' + area + '">+ Add a ' + AREA_NAMES[area].toLowerCase() + " goal</a></div>";
    return h;
  }

  function goalScreen(id) {
    var g = L.findGoal(state, id);
    if (!g) return notFound();
    var t = today(), p = L.goalProgress(g, t), doneNow = L.isDoneForNow(g, t);
    var h = backLink("#/area/" + g.area + (g.completedAt ? "/completed" : ""), AREA_NAMES[g.area]) + '<div style="--c:var(--' + g.area + ')">';
    if (g.photo) h += '<img class="photo" src="' + g.photo + '" alt="Photo for this goal">';
    h += '<h1 style="overflow-wrap:anywhere">' + esc(g.title) + "</h1>" +
      '<div class="meta">' + areaChips(g) + dueChip(g) + repeatChip(g) +
      (g.value ? '<span class="chip" id="serves">Serves <b>' + esc(g.value) + "</b></span>" : "") + "</div>";
    if (doneNow) h += '<p class="muted small">Next: ' + esc(fmtDate(g.date)) + "</p>";
    h += '<div class="row" style="margin:12px 0 4px"><div class="grow">' + bar(p.pct) + '</div><span class="small muted" id="pct">' + p.pct + "%</span></div>";
    if (g.details) h += '<p class="details" style="margin-top:14px">' + esc(g.details) + "</p>";

    h += "<h2>Steps</h2>";
    if (g.steps.length) {
      h += '<ul class="steps">' + g.steps.map(function (s) {
        return '<li><button type="button" class="step" role="checkbox" aria-checked="' + s.done + '" data-act="step" data-id="' + esc(s.id) + '"><span class="box"></span><span class="txt">' + esc(s.text) + "</span></button></li>";
      }).join("") + "</ul>";
    } else h += '<p class="muted small">No steps yet. Break it into small pieces, or just mark it done.</p>';
    h += '<form class="steprow" data-form="addstep" style="margin-top:8px"><input type="text" name="text" maxlength="300" placeholder="Add a step" aria-label="Add a step" autocomplete="off"><button type="submit" aria-label="Add step">+</button></form>';

    h += '<div class="btns">';
    if (g.completedAt) h += '<button type="button" class="btn grow" data-act="reopen">Reopen</button>';
    else if (doneNow) { if (g.undo) h += '<button type="button" class="btn grow" data-act="reopen">Not done after all</button>'; }
    else h += '<button type="button" class="btn primary grow" data-act="complete">' + (g.repeat === "none" ? "Mark done" : "Done for " + PERIOD[g.repeat]) + "</button>";
    h += '<a class="btn grow" href="#/edit/' + esc(g.id) + '">Edit</a></div><div class="btns">';
    if (g.date && !g.completedAt) h += '<button type="button" class="btn sm" data-act="ics">Add to my calendar</button>';
    h += '<button type="button" class="btn sm danger" data-act="delete">Delete</button></div>';
    if (g.reminder && !g.completedAt) h += '<p class="muted small" style="margin-top:14px">Reminder set for ' + fmtTime(g.reminder) + '. It pops up while this app is open. For an alert when the app is closed, tap "Add to my calendar."</p>';
    return h + "</div>";
  }

  function stepRow(s) {
    return '<div class="steprow"><input type="text" name="step" maxlength="300" placeholder="A small step" aria-label="Step" autocomplete="off" value="' + esc(s ? s.text : "") + '" data-id="' + esc(s ? s.id : "") + '"><button type="button" data-act="rmstep" aria-label="Remove step">&times;</button></div>';
  }

  function formScreen(g, presetArea) {
    var isEdit = !!(g && g.id);
    var v = g || draft || {};
    draft = null;
    formPhoto = v.photo || "";
    var picked = v.area ? [v.area].concat(v.areas || []) : presetArea ? [presetArea] : [];
    var h = backLink(isEdit ? "#/goal/" + g.id : (presetArea ? "#/area/" + presetArea : "#/"), "Cancel") +
      "<h1>" + (isEdit ? "Edit goal" : "New goal") + '</h1><form data-form="goal" data-id="' + esc(isEdit ? g.id : "") + '" novalidate>' +
      '<div class="group"><input id="f-title" type="text" name="title" maxlength="200" required autocomplete="off" aria-label="Goal title" aria-describedby="f-err" placeholder="Goal title (required)" value="' + esc(v.title || "") + '"><div class="err" id="f-err" role="alert" hidden>Give the goal a title.</div>' +
      '<div class="label">Steps to complete your goal</div><div id="f-steps">' + ((v.steps && v.steps.length ? v.steps : [null]).map(stepRow).join("")) + '</div><button type="button" class="btn sm" data-act="addsteprow">+ Add another step</button></div>' +
      '<div class="group"><div class="grouphead" id="f-area">' + ringIcon() + 'Areas of growth</div><p class="muted small hint">Pick every area this goal helps. The first one you pick sets its color.</p><div class="areas" role="group" aria-labelledby="f-area">' +
      L.AREAS.map(function (a) {
        return '<label style="--c:var(--' + a + ')"><input type="checkbox" name="area" value="' + a + '"' + (picked.indexOf(a) >= 0 ? " checked" : "") + (picked[0] === a ? ' data-main="1"' : "") + '><span><i class="dot"></i>' + AREA_NAMES[a] + "</span></label>";
      }).join("") + "</div></div>" +
      '<div class="group"><div class="two"><div><label for="f-date">When</label><input id="f-date" type="date" name="date" value="' + esc(v.date || "") + '"></div>' +
      '<div><label for="f-rem">Reminder</label><input id="f-rem" type="time" name="reminder" value="' + esc(v.reminder || "") + '"></div></div>' +
      '<label for="f-end">Ends at (optional, needs a reminder time)</label><input id="f-end" type="time" name="end" value="' + esc(v.end || "") + '">' +
      '<label for="f-rep">Repeat</label><select id="f-rep" name="repeat">' + REPEAT_CHOICES.map(function (r) { return '<option value="' + r[0] + '"' + (r[0] === repeatChoice(v) ? " selected" : "") + ">" + r[1] + "</option>"; }).join("") + "</select></div>" +
      '<div class="group"><div class="grouphead">Tracking</div><div class="two"><div><label for="f-year">Year</label><input id="f-year" type="text" inputmode="numeric" name="year" maxlength="4" value="' + esc(v.year || viewYear()) + '"></div>' +
      '<div><label for="f-kind">Type</label><select id="f-kind" name="kind"><option value="check"' + (!v.kind || v.kind === "check" ? " selected" : "") + '>Yes / no (uses Repeat)</option><option value="quarterly"' + (v.kind === "quarterly" ? " selected" : "") + '>Quarterly milestones (steps)</option><option value="number"' + (v.kind === "number" ? " selected" : "") + ">Number toward a target</option></select></div></div>" +
      '<div class="two"><div><label for="f-target">Target (number or times a year)</label><input id="f-target" type="text" inputmode="decimal" name="target" value="' + esc(v.target == null ? "" : v.target) + '"></div>' +
      '<div><label for="f-stretch">Stretch target</label><input id="f-stretch" type="text" inputmode="decimal" name="stretch" value="' + esc(v.stretch == null ? "" : v.stretch) + '"></div></div>' +
      '<div class="two"><div><label for="f-start">Starting number</label><input id="f-start" type="text" inputmode="decimal" name="start" value="' + esc(v.start == null ? "" : v.start) + '"></div>' +
      '<div><label for="f-unit">Unit (lbs, %, $)</label><input id="f-unit" type="text" name="unit" maxlength="12" autocomplete="off" value="' + esc(v.unit || "") + '"></div></div></div>' +
      '<div class="group">' + valueSelect(v.value || "") +
      '<label for="f-details">Details</label><textarea id="f-details" name="details" maxlength="5000" placeholder="Why it matters, notes, anything.">' + esc(v.details || "") + "</textarea>" +
      '<div class="label">Photo</div><div class="photo-pick"><span id="f-photo">' + (formPhoto ? '<img src="' + formPhoto + '" alt="Chosen photo">' : "") + "</span>" +
      '<label class="btn sm file-btn">Add photo<input type="file" accept="image/*" id="f-file" class="file-in"></label>' +
      '<button type="button" class="btn sm" data-act="rmphoto" id="f-rmphoto"' + (formPhoto ? "" : " hidden") + ">Remove</button></div></div>" +
      '<div class="btns"><button type="submit" class="btn primary block">' + (isEdit ? "Save changes" : "Save goal") + "</button></div></form>";
    return h;
  }

  function ringIcon() {
    var h = '<svg class="ringicon" viewBox="0 0 200 200" aria-hidden="true" focusable="false">';
    L.AREAS.forEach(function (a, i) { var a0 = -90 + i * 45 + 2, a1 = a0 + 41; h += '<path d="' + arcPath(58, 96, a0, a1) + '" fill="var(--' + a + ')"/>'; });
    return h + "</svg>";
  }
  function valueSelect(cur) {
    var vs = values().map(function (x) { return x.name; });
    if (cur && vs.indexOf(cur) < 0) vs.push(cur); // a value renamed or removed since: keep what the goal had
    if (!vs.length) return '<input type="hidden" name="serves" value="">';
    return '<label for="f-serves">Serves which value?</label><select id="f-serves" name="serves"><option value="">None</option>' + vs.map(function (n) {
      return '<option value="' + esc(n) + '"' + (n === cur ? " selected" : "") + ">" + esc(n) + "</option>"; }).join("") + "</select>";
  }

  function weekScreen(start) {
    var t = today(), thisWeek = L.weekStart(t);
    if (!L.isYmd(start || "")) start = thisWeek;
    start = L.weekStart(start);
    var w = L.weekSummary(state, start), st = L.streak(state, t);
    var end = L.addDays(start, 6), ds = L.parseYmd(start), de = L.parseYmd(end);
    var h = "<h1>" + (start === thisWeek ? "This week" : "Week of " + MON[ds.getMonth()] + " " + ds.getDate()) + "</h1>" +
      '<p class="muted">' + MON[ds.getMonth()] + " " + ds.getDate() + " to " + MON[de.getMonth()] + " " + de.getDate() + "</p>" +
      '<div class="row spread"><a class="btn sm" href="#/week/' + L.addDays(start, -7) + '">Earlier</a>' +
      (start < thisWeek ? '<a class="btn sm" href="#/week/' + L.addDays(start, 7) + '">Later</a>' : "<span></span>") + "</div>" +
      '<div class="card stats" style="margin-top:14px"><div class="stat"><b id="wk-total">' + w.total + '</b><span class="muted small">done</span></div>' +
      '<div class="stat"><b id="st-cur">' + st.current + '</b><span class="muted small">day streak</span></div>' +
      '<div class="stat"><b id="st-best">' + st.best + '</b><span class="muted small">best streak</span></div></div><div class="days">';
    w.days.forEach(function (day) {
      h += '<div class="day' + (day.items.length ? " has" : "") + (day.date === t ? " today" : "") + '">' + DAY[L.parseYmd(day.date).getDay()].slice(0, 2) + "<b>" + day.items.length + "</b></div>";
    });
    h += "</div>";
    if (!w.total) h += '<div class="empty">Nothing checked off this week' + (start === thisWeek ? " yet" : "") + ".</div>";
    w.days.forEach(function (day) {
      if (!day.items.length) return;
      h += "<h2>" + esc(fmtDate(day.date)) + '</h2><div class="card">' + day.items.map(function (e) {
        return '<div class="done-item"><span class="dot" style="--c:var(--' + e.a + ')"></span><div class="grow"><div>' + esc(e.t) + "</div>" +
          '<div class="muted small">' + (e.k === "goal" ? "Goal done" : "Step · " + esc(e.gt)) + "</div></div></div>";
      }).join("") + "</div>";
    });
    return h;
  }

  function checkRow(g, t, readOnly) {
    var done = g.repeat === "none" ? !!g.completedAt : L.isDoneForNow(g, t), started = L.hasStarted(g, t);
    var st = L.goalStreak(g, t), sub = !started ? "Starts " + fmtDate(g.startDate) : (st.current > 1 ? st.current + " in a row" : "");
    return '<li style="--c:var(--' + g.area + ')"><button type="button" class="step" role="checkbox" aria-checked="' + done + '" data-act="check" data-id="' + esc(g.id) + '"' +
      (readOnly || !started ? " disabled" : "") + '><span class="box"></span><span class="grow"><span class="txt">' + esc(g.title) + "</span>" +
      (sub ? '<span class="muted small" style="display:block">' + esc(sub) + "</span>" : "") + "</span></button></li>";
  }
  function checkinScreen() {
    var t = today(), y = viewYear(), ro = isPastYear(y), goals = L.yearGoals(state, y);
    var h = "<h1>Check-in</h1>" + yearPicker();
    if (ro) h += '<p class="muted small" style="margin-top:10px">' + y + " is over, so it is read-only.</p>";
    if (!goals.length) return h + '<div class="empty" style="margin-top:14px">No goals for ' + y + ' yet. Add one, or start the year from last year\'s goals in Settings.</div>';
    [["daily", "Today"], ["weekly", "This week"], ["monthly", "This month"], ["once", "One time"]].forEach(function (grp) {
      var list = goals.filter(function (g) { return L.goalType(g) === grp[0] && (grp[0] !== "once" || !g.steps.length); });
      if (!list.length) return;
      h += "<h2>" + grp[1] + '</h2><ul class="steps" data-group="' + grp[0] + '">' + list.map(function (g) { return checkRow(g, t, ro); }).join("") + "</ul>";
    });
    var miles = goals.filter(function (g) { return g.steps.length && (L.goalType(g) === "quarterly" || L.goalType(g) === "once"); });
    if (miles.length) h += "<h2>Milestones</h2>";
    miles.forEach(function (g) {
      h += '<div class="card" style="margin-bottom:10px;--c:var(--' + g.area + ')"><a href="#/goal/' + esc(g.id) + '"><b>' + esc(g.title) + '</b></a><ul class="steps" style="margin-top:10px">' + g.steps.map(function (s) {
        return '<li><button type="button" class="step" role="checkbox" aria-checked="' + s.done + '" data-act="qstep" data-goal="' + esc(g.id) + '" data-id="' + esc(s.id) + '"' + (ro ? " disabled" : "") + '><span class="box"></span><span class="txt">' + esc(s.text) + "</span></button></li>";
      }).join("") + "</ul></div>";
    });
    var nums = goals.filter(function (g) { return L.goalType(g) === "number"; });
    if (nums.length) h += "<h2>Numbers</h2>";
    nums.forEach(function (g) {
      var cur = L.currentValue(g), last = g.entries.length ? g.entries[g.entries.length - 1] : null;
      h += '<form class="card" data-form="entry" data-id="' + esc(g.id) + '" style="margin-bottom:10px;border-left:4px solid var(--' + g.area + ')"><label for="n-' + esc(g.id) + '" style="margin-top:0;color:var(--text)"><b>' + esc(g.title) + "</b></label>" +
        '<p class="muted small">' + (cur === null ? "No number yet" : "Now " + esc(L.fmtNum(cur, g.unit))) + (last ? " (" + esc(fmtDate(last.d)) + ")" : "") + " · target " + esc(L.fmtNum(g.target, g.unit)) + (g.stretch !== null ? " · stretch " + esc(L.fmtNum(g.stretch, g.unit)) : "") + "</p>" +
        (ro ? "" : '<div class="steprow" style="margin:0"><input type="text" inputmode="decimal" name="value" id="n-' + esc(g.id) + '" autocomplete="off" placeholder="Today\'s number' + (g.unit ? " (" + esc(g.unit) + ")" : "") + '"><button type="submit" style="width:auto;padding:0 16px;font-size:16px;color:var(--text)">Save</button></div>') + "</form>";
    });
    return h;
  }

  function spark(g) {
    var pts = g.entries.map(function (e) { return e.v; });
    if (g.start !== null) pts.unshift(g.start);
    if (pts.length < 2) return "";
    var lo = Math.min.apply(null, pts.concat(g.target !== null ? [g.target] : [])), hi = Math.max.apply(null, pts.concat(g.target !== null ? [g.target] : []));
    var span = hi - lo || 1, W = 240, H = 44;
    function yy(v) { return (H - 4 - (v - lo) / span * (H - 8)).toFixed(1); }
    var line = pts.map(function (v, i) { return (i / (pts.length - 1) * W).toFixed(1) + "," + yy(v); }).join(" ");
    return '<svg class="spark" viewBox="0 0 ' + W + " " + H + '" width="100%" height="44" preserveAspectRatio="none" role="img" aria-label="Trend from ' + esc(L.fmtNum(pts[0], g.unit)) + " to " + esc(L.fmtNum(pts[pts.length - 1], g.unit)) + '">' +
      (g.target !== null ? '<line x1="0" x2="' + W + '" y1="' + yy(g.target) + '" y2="' + yy(g.target) + '" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="4 4"/>' : "") +
      '<polyline fill="none" stroke="var(--c)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="' + line + '"/></svg>';
  }
  function progressScreen() {
    var t = today(), y = viewYear(), goals = L.yearGoals(state, y);
    var h = "<h1>Progress</h1>" + yearPicker();
    if (!goals.length) h += '<div class="empty" style="margin-top:14px">No goals for ' + y + " yet.</div>";
    L.AREAS.forEach(function (a) {
      var list = goals.filter(function (g) { return L.inArea(g, a); });
      if (!list.length) return;
      var at = L.areaOnTrack(state, y, a, t);
      h += '<div data-area-progress="' + a + '" style="--c:var(--' + a + ')"><h2 style="color:var(--c)">' + AREA_NAMES[a] + (at.pct !== null ? " · " + at.pct + "% on track" : "") + "</h2>" + (at.pct !== null ? bar(at.pct) : "") +
        '<div class="list" style="margin-top:10px">' + list.map(function (g) {
          var tr = L.onTrack(g, t), st = L.goalStreak(g, t), type = L.goalType(g);
          return '<a class="card goal" href="#/goal/' + esc(g.id) + '"><div class="title">' + esc(g.title) + '</div><div class="meta"><span class="chip">' + TYPE_NAMES[type] + "</span>" +
            (tr.pct !== null ? '<span class="chip"><b>' + tr.pct + "%</b> on track</span>" : "") + '<span class="chip" style="white-space:normal">' + esc(tr.note.replace(/\d{4}-\d\d-\d\d/, function (d) { return fmtDate(d); })) + "</span>" +
            (type === "daily" ? '<span class="chip">Streak <b>' + st.current + "</b> · best " + st.best + "</span>" : "") + "</div>" +
            (type === "number" ? spark(g) : "") + (tr.pct !== null ? bar(tr.pct, true) : "") + "</a>";
        }).join("") + "</div></div>";
    });
    var m = pickedMonth || (y === thisYear() ? new Date().getMonth() + 1 : 1);
    h += '<h2>Monthly summary</h2><div class="card"><label for="month-pick" style="margin-top:0">Month</label><select id="month-pick">' + L.MONTH_NAMES.map(function (n, i) {
      return '<option value="' + (i + 1) + '"' + (i + 1 === m ? " selected" : "") + ">" + n + " " + y + "</option>"; }).join("") + "</select>" +
      '<pre id="summary" class="small" style="white-space:pre-wrap;overflow-wrap:anywhere;margin:12px 0 0;font:inherit;font-size:14px;color:var(--muted)">' + esc(L.monthSummary(state, y, m, t)) + "</pre>" +
      '<div class="btns"><button type="button" class="btn grow" data-act="copysum">Copy</button><button type="button" class="btn grow" data-act="dlsum">Download</button></div></div>';
    return h;
  }

  function manageScreen() {
    var y = viewYear(), ro = isPastYear(y), goals = L.yearGoals(state, y, true), ys = L.years(state);
    var last = ys.length ? ys[ys.length - 1] : thisYear(), next = Math.max(last, thisYear()) + 1;
    var h = backLink("#/settings", "Settings") + "<h1>Goals by year</h1>" + yearPicker();
    if (ro) h += '<p class="muted small" style="margin-top:10px">' + y + " is over, so its goals are read-only. Copy them into a new year to keep going.</p>";
    if (!goals.length) h += '<div class="empty" style="margin-top:14px">No goals for ' + y + " yet.</div>";
    L.AREAS.forEach(function (a) {
      var list = goals.filter(function (g) { return g.area === a; });
      if (!list.length) return;
      h += '<h2 style="color:var(--' + a + ')">' + AREA_NAMES[a] + '</h2><div class="list">' + list.map(function (g) {
        return '<div class="card" data-manage="' + esc(g.id) + '" style="border-left:4px solid var(--' + a + ')' + (g.retired ? ";opacity:.6" : "") + '"><div class="title" style="font-weight:600;overflow-wrap:anywhere">' + esc(g.title) + '</div>' +
          '<div class="meta"><span class="chip">' + TYPE_NAMES[L.goalType(g)] + "</span>" + (g.target !== null ? '<span class="chip">Target ' + esc(L.fmtNum(g.target, g.unit)) + "</span>" : "") +
          '<span class="chip">From ' + esc(fmtDate(g.startDate)) + "</span>" + (g.retired ? '<span class="chip warn">Retired</span>' : "") + "</div>" +
          (ro ? "" : '<div class="btns" style="margin-top:6px"><a class="btn sm" href="#/edit/' + esc(g.id) + '">Edit</a><button type="button" class="btn sm" data-act="retire" data-id="' + esc(g.id) + '">' + (g.retired ? "Bring back" : "Retire") + "</button></div>") + "</div>";
      }).join("") + "</div>";
    });
    h += '<div class="btns"><a class="btn primary block" href="#/new">+ Add a goal</a></div>';
    if (L.yearGoals(state, last).length) h += '<h2>New year</h2><div class="card"><p class="muted small">Start ' + next + " with fresh copies of the " + last + " goals (retired ones are left out). Then edit them. " + last + ' stays as it is.</p><div class="btns"><button type="button" class="btn grow" data-act="copyyear" data-from="' + last + '" data-to="' + next + '">Start ' + next + " from " + last + "</button></div></div>";
    return h;
  }

  function settingsScreen() {
    var hasLock = !!localStorage.getItem(LOCK_KEY);
    var canNotify = "Notification" in window;
    var h = backLink("#/", "Home") + "<h1>Settings</h1>" +
      '<h2>Goals</h2><div class="card"><p class="muted small">Add, edit or retire goals, and start a new year from last year\'s goals.</p><div class="btns"><a class="btn grow" href="#/manage">Goals by year</a></div></div>' +
      '<h2>Core values</h2><div class="card"><p class="muted small">' + (values().length ? esc(values().map(function (v) { return v.name; }).join(", ")) : "None yet.") + '</p><div class="btns"><a class="btn grow" href="#/values">Edit core values</a></div></div>' +
      '<h2>Backup</h2><div class="card"><p class="muted small">Your goals are saved on this device only. Save a backup file now and then, and use it to move to a new phone.</p>' +
      '<div class="btns"><button type="button" class="btn grow" data-act="export">Save a backup</button>' +
      '<label class="btn grow file-btn">Restore a backup<input type="file" accept="application/json,.json" id="import-file" class="file-in"></label></div></div>' +
      '<h2>Reminders</h2><div class="card"><p class="muted small">Reminders pop up while the app is open' + (canNotify ? ", and as a notification if you allow it" : "") +
      '. A website cannot ring a closed phone, so for a sure alert use "Add to my calendar" on the goal.</p>' +
      (canNotify ? '<div class="btns"><button type="button" class="btn grow" data-act="notify">' + (state.settings.notify && Notification.permission === "granted" ? "Notifications are on. Turn off" : "Turn on notifications") + "</button></div>" : "") + "</div>" +
      '<h2>Passcode</h2><div class="card"><p class="muted small">Ask for a passcode when the app opens. It keeps a borrowed phone from showing your goals; it is a screen lock, not encryption.</p>' +
      '<form data-form="lock" class="btns" style="margin-top:0">' + (hasLock
        ? '<button type="button" class="btn grow danger" data-act="unlockoff">Turn off passcode</button>'
        : '<input type="password" name="code" inputmode="numeric" autocomplete="new-password" minlength="4" maxlength="32" placeholder="New passcode (4 or more)" aria-label="New passcode"><button type="submit" class="btn grow">Turn on passcode</button>') +
      "</form></div>" +
      '<p class="muted small" style="margin-top:24px;text-align:center">Goals ' + APP_VERSION + " · " + plural(state.goals.length, "goal") + "</p>";
    return h;
  }

  function notFound() { return backLink("#/", "Home") + '<div class="empty">That page is not here anymore.</div>'; }

  function lockScreen() {
    return '<form class="lock" data-form="unlock"><h1>Goals</h1><p class="muted">Enter your passcode</p>' +
      '<input type="password" name="code" inputmode="numeric" autocomplete="current-password" aria-label="Passcode" aria-describedby="lock-err" autofocus>' +
      '<div class="err" id="lock-err" role="alert" hidden>That passcode is not right.</div><button type="submit" class="btn primary">Unlock</button></form>';
  }

  /* ---------- router ---------- */
  function isLocked() { return !!localStorage.getItem(LOCK_KEY) && sessionStorage.getItem(UNLOCK_KEY) !== "1"; }

  function render() {
    var bare = location.hash.replace(/^#\/?/, ""), qi = bare.indexOf("?"), query = qi >= 0 ? bare.slice(qi + 1) : "";
    if (qi >= 0) bare = bare.slice(0, qi);
    var parts = bare.split("/").map(function (x) { try { return decodeURIComponent(x); } catch (e) { return x; } });
    var html, tab = "home", form = false;
    if (isLocked()) { document.body.className = "locked"; app.innerHTML = lockScreen(); document.title = "Goals"; return; }
    switch (parts[0]) {
      case "": html = homeScreen(); break;
      case "area": html = areaScreen(parts[1], parts[2]); break;
      case "goal": html = goalScreen(parts[1]); break;
      case "new": html = formScreen(null, L.AREAS.indexOf(parts[1]) >= 0 ? parts[1] : ""); tab = "new"; form = true; break;
      case "edit": var g = L.findGoal(state, parts[1]); html = g ? formScreen(g) : notFound(); form = !!g; break;
      case "week": html = weekScreen(parts[1]); tab = "week"; break;
      case "checkin": html = checkinScreen(); tab = "checkin"; break;
      case "progress": html = progressScreen(); tab = "progress"; break;
      case "manage": html = manageScreen(); tab = ""; break;
      case "settings": html = settingsScreen(); tab = ""; break;
      case "values": var m = query.match(/(?:^|&)set=([^&]*)/); html = valuesScreen(m ? L.valuesFromText(m[1]) : null); tab = ""; form = true; break;
      default: html = notFound();
    }
    document.body.className = form ? "noform" : "";
    app.innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll("#tabbar a"), function (a) {
      var on = a.getAttribute("data-tab") === tab;
      a.classList.toggle("on", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    // Name the tab after the screen, so a screen reader and the browser history say where you are.
    var h1 = app.querySelector("h1"), name = h1 && parts[0] ? h1.textContent.trim() : "";
    document.title = name ? name + " · Goals" : "Goals";
  }
  var lastHash = null, lastDay = L.ymd(new Date());
  window.addEventListener("hashchange", function () {
    render();
    if (location.hash !== lastHash) window.scrollTo(0, 0);
    lastHash = location.hash;
  });

  function currentGoalId() { var m = location.hash.match(/^#\/goal\/(.+)$/); return m ? decodeURIComponent(m[1]) : ""; }

  /* ---------- actions ---------- */
  function finishedMessage(g, rolled) {
    if (!rolled) return "Goal done. Nice work.";
    var when = fmtDate(g.date);
    return "Done for " + PERIOD[g.repeat] + ". Back " + (/^To/.test(when) ? when.toLowerCase() : "on " + when) + ".";
  }
  function undoFor(id) {
    return function () { if (L.undoComplete(state, id)) { save(); render(); } };
  }

  app.addEventListener("click", function (e) {
    var el = e.target.closest("[data-act]");
    if (!el) return;
    var act = el.getAttribute("data-act"), id = currentGoalId(), t = today(), g;
    if (act === "shuffle") { ideaSeed += 1 + Math.floor(Math.random() * 5); render(); }
    else if (act === "idea") { draft = { title: el.getAttribute("data-title"), area: el.getAttribute("data-area") }; go("#/new"); }
    else if (act === "step") {
      var r = L.toggleStep(state, id, el.getAttribute("data-id"), t);
      if (!r) return;
      save(); render();
      // the screen was redrawn: put the keyboard back on the step that was just checked
      var again = app.querySelector('.step[data-id="' + el.getAttribute("data-id") + '"]'); if (again) again.focus();
      if (r.completed) toast(finishedMessage(r.goal, r.rolled), undoFor(id));
    }
    else if (act === "complete") {
      var c = L.completeGoal(state, id, t);
      if (!c) return;
      save(); render();
      toast(finishedMessage(c.goal, c.rolled), undoFor(id));
    }
    else if (act === "reopen") { if (L.undoComplete(state, id)) { save(); render(); } }
    else if (act === "delete") {
      g = L.findGoal(state, id);
      if (!g) return;
      confirmDialog("Delete this goal?", '"' + g.title + '" will be removed. What you already checked off stays in your week view.', "Delete", true).then(function (yes) {
        if (!yes) return;
        var area = g.area;
        L.deleteGoal(state, id); save(); go("#/area/" + area);
      });
    }
    else if (act === "ics") {
      g = L.findGoal(state, id);
      if (g) download((g.title.replace(/[^\w ]+/g, "").trim().slice(0, 40) || "goal") + ".ics", L.toICS(g, t), "text/calendar");
    }
    else if (act === "addsteprow") {
      var wrap = document.getElementById("f-steps");
      wrap.insertAdjacentHTML("beforeend", stepRow(null));
      wrap.lastElementChild.querySelector("input").focus();
    }
    else if (act === "rmstep") {
      var rows = document.querySelectorAll("#f-steps .steprow");
      if (rows.length > 1) el.parentNode.remove(); else el.parentNode.querySelector("input").value = "";
    }
    else if (act === "rmphoto") { formPhoto = ""; document.getElementById("f-photo").innerHTML = ""; el.hidden = true; }
    else if (act === "export") {
      download("goals-backup-" + t + ".json", JSON.stringify({ app: "goals", version: APP_VERSION, exported: new Date().toISOString(), state: state }, null, 1), "application/json");
      toast("Backup saved to your downloads.");
    }
    else if (act === "notify") { toggleNotify(); }
    else if (act === "check") {
      if (isPastYear(viewYear())) return;
      var ck = L.checkOff(state, el.getAttribute("data-id"), t);
      if (!ck) return;
      save(); render();
      var again = app.querySelector('[data-act="check"][data-id="' + el.getAttribute("data-id") + '"]'); if (again) again.focus();
    }
    else if (act === "qstep") {
      if (isPastYear(viewYear())) return;
      if (L.toggleStep(state, el.getAttribute("data-goal"), el.getAttribute("data-id"), t)) { save(); render(); }
    }
    else if (act === "retire") {
      g = L.findGoal(state, el.getAttribute("data-id"));
      if (!g || isPastYear(g.year)) return;
      g.retired = !g.retired; save(); render();
      toast(g.retired ? "Retired. Its history is kept." : "Brought back.");
    }
    else if (act === "copyyear") {
      var from = +el.getAttribute("data-from"), to = +el.getAttribute("data-to");
      confirmDialog("Start " + to + "?", "This adds fresh copies of the " + from + " goals for " + to + ". Nothing in " + from + " changes.", "Start " + to, false).then(function (yes) {
        if (!yes) return;
        var n = L.copyYear(state, from, to, today());
        if (!save()) return;
        pickedYear = to; render(); toast(plural(n, "goal") + " copied into " + to + ".");
      });
    }
    else if (act === "copysum" || act === "dlsum") {
      var txt = document.getElementById("summary").textContent, mm = +document.getElementById("month-pick").value;
      if (act === "dlsum") { download("goals-" + viewYear() + "-" + (mm < 10 ? "0" : "") + mm + ".txt", txt, "text/plain"); toast("Summary saved to your downloads."); }
      else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { toast("Summary copied."); }, function () { toast("Could not copy here. Use Download."); });
      else toast("Could not copy here. Use Download.");
    }
    else if (act === "unlockoff") {
      confirmDialog("Turn off the passcode?", "The app will open without asking.", "Turn off", true).then(function (yes) {
        if (yes) { localStorage.removeItem(LOCK_KEY); render(); }
      });
    }
  });

  app.addEventListener("submit", function (e) {
    var f = e.target.closest("[data-form]");
    if (!f) return;
    e.preventDefault();
    var kind = f.getAttribute("data-form"), t = today();
    if (kind === "addstep") {
      if (L.addStep(state, currentGoalId(), f.elements.text.value)) {
        // a new step on a finished goal means it is not finished anymore
        var g0 = L.findGoal(state, currentGoalId());
        if (g0.completedAt) { g0.undo = null; L.undoComplete(state, g0.id); }
        save(); render();
        var inp = app.querySelector('[data-form="addstep"] input'); if (inp) inp.focus();
      }
    }
    else if (kind === "goal") {
      var title = f.elements.title.value.trim();
      if (!title) { showErr("f-err", f.elements.title); return; }
      var id = f.getAttribute("data-id"), old = id ? L.findGoal(state, id) : null;
      var steps = Array.prototype.map.call(f.querySelectorAll('input[name="step"]'), function (inp) {
        var prev = old && old.steps.filter(function (s) { return s.id === inp.getAttribute("data-id"); })[0];
        return { id: prev ? prev.id : "", text: inp.value, done: prev ? prev.done : false, doneAt: prev ? prev.doneAt : "" };
      });
      var rep = f.elements.repeat.value.split(":");
      var checked = Array.prototype.filter.call(f.querySelectorAll('input[name="area"]'), function (x) { return x.checked; }).map(function (x) { return x.value; });
      var mainEl = f.querySelector('input[name="area"][data-main="1"]');
      var main = mainEl && mainEl.checked ? mainEl.value : (f.getAttribute("data-first") && checked.indexOf(f.getAttribute("data-first")) >= 0 ? f.getAttribute("data-first") : checked[0] || "spiritual");
      var fields = { title: title, area: main, areas: checked.filter(function (a) { return a !== main; }), steps: steps, date: f.elements.date.value, reminder: f.elements.reminder.value,
        end: f.elements.end.value, repeat: rep[0], monthRule: rep[0] === "monthly" ? rep[1] || "" : "", weekdays: rep[1] === "weekdays",
        year: /^\d{4}$/.test(f.elements.year.value.trim()) ? +f.elements.year.value.trim() : (old ? old.year : undefined), kind: f.elements.kind.value,
        target: f.elements.target.value, stretch: f.elements.stretch.value, start: f.elements.start.value, unit: f.elements.unit.value, details: f.elements.details.value, photo: formPhoto,
        value: f.elements.serves ? f.elements.serves.value : (old ? old.value : "") };
      var saved = old ? L.updateGoal(state, id, fields, t) : L.addGoal(state, fields, t);
      if (!saved) { showErr("f-err", f.elements.title); return; }
      if (!save()) { // most likely the photo did not fit: keep the goal, drop the photo
        saved.photo = ""; if (!save()) return;
        toast("Saved without the photo. This phone's storage for the app is full.");
      } else toast(old ? "Changes saved." : "Goal added.");
      go("#/goal/" + saved.id);
    }
    else if (kind === "values") {
      var names = f.querySelectorAll('[name="vname"]'), whys = f.querySelectorAll('[name="vwhy"]'), list = [];
      for (var vi = 0; vi < names.length; vi++) list.push({ name: names[vi].value, why: whys[vi].value });
      var savedVals = L.setValues(state, list);
      if (!save()) return;
      toast(savedVals.length ? "Core values saved." : "Core values cleared.");
      history.replaceState(null, "", "#/values"); go("#/");
    }
    else if (kind === "entry") {
      if (isPastYear(viewYear())) return;
      if (L.num(f.elements.value.value) === null) { toast("Type a number first."); f.elements.value.focus(); return; }
      if (L.setEntry(state, f.getAttribute("data-id"), f.elements.value.value, t)) { save(); render(); toast("Number saved for today."); }
    }
    else if (kind === "lock") {
      var code = f.elements.code.value;
      if (code.length < 4) { toast("Use 4 or more characters."); return; }
      hashCode(code).then(function (rec) {
        localStorage.setItem(LOCK_KEY, JSON.stringify(rec)); sessionStorage.setItem(UNLOCK_KEY, "1");
        toast("Passcode is on."); render();
      }).catch(function () { toast("This browser can't set a passcode here."); });
    }
    else if (kind === "unlock") {
      var rec; try { rec = JSON.parse(localStorage.getItem(LOCK_KEY)); } catch (err) { rec = null; }
      if (!rec) { localStorage.removeItem(LOCK_KEY); render(); return; }
      hashCode(f.elements.code.value, rec.salt).then(function (h) {
        if (h.hash === rec.hash) { sessionStorage.setItem(UNLOCK_KEY, "1"); render(); }
        else { f.elements.code.value = ""; showErr("lock-err", f.elements.code); }
      });
    }
  });

  app.addEventListener("input", function (e) {
    if (e.target.id === "f-title" && e.target.value.trim()) { document.getElementById("f-err").hidden = true; e.target.removeAttribute("aria-invalid"); }
    if (e.target.name === "code" && e.target.value) { var le = document.getElementById("lock-err"); if (le) le.hidden = true; e.target.removeAttribute("aria-invalid"); }
  });

  app.addEventListener("change", function (e) {
    if (e.target.id === "f-file" && e.target.files[0]) {
      downsize(e.target.files[0]).then(function (url) {
        formPhoto = url;
        document.getElementById("f-photo").innerHTML = '<img src="' + url + '" alt="Chosen photo">';
        document.getElementById("f-rmphoto").hidden = false;
      }).catch(function () { toast("That photo could not be opened. Try a different one."); });
      e.target.value = "";
    }
    if (e.target.name === "area" && e.target.type === "checkbox") {
      // the first area picked sets the goal's color (unless its old main area is still ticked)
      var fm = e.target.form, ticked = fm.querySelectorAll('input[name="area"]:checked');
      if (e.target.checked && (ticked.length === 1 || !fm.getAttribute("data-first"))) fm.setAttribute("data-first", e.target.value);
      if (!e.target.checked && fm.getAttribute("data-first") === e.target.value) fm.setAttribute("data-first", ticked.length ? ticked[0].value : "");
    }
    if (e.target.id === "year-pick") { pickedYear = +e.target.value; pickedMonth = 0; render(); }
    if (e.target.id === "month-pick") { pickedMonth = +e.target.value; render(); }
    if (e.target.id === "import-file" && e.target.files[0]) {
      var file = e.target.files[0];
      e.target.value = "";
      readText(file).then(function (text) {
        var obj = JSON.parse(text);
        var next = L.sanitizeState(obj && obj.state ? obj.state : obj, today());
        if (!next) throw new Error("bad");
        return confirmDialog("Restore this backup?", "It has " + plural(next.goals.length, "goal") + ". It replaces the " + plural(state.goals.length, "goal") + " on this device now.", "Restore", false).then(function (yes) {
          if (!yes) return;
          var before = state; state = next;
          L.applySeeds(state, today()); // a backup from before a starter set gets that set
          if (!save()) { state = before; return; }
          try { localStorage.removeItem(KEY + ".unreadable"); } catch (err) { /* fine */ }
          toast("Backup restored."); go("#/");
        });
      }).catch(function () { toast("That file is not a Goals backup."); });
    }
  });

  /* ---------- files, photos, passcode ---------- */
  function download(name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type }));
    var a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function readText(file) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = rej; r.readAsText(file); });
  }
  /* Shrinks a photo to at most 900px on its long side so it fits in local storage. */
  function downsize(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var max = 900, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        try { res(c.toDataURL("image/jpeg", 0.72)); } catch (err) { rej(err); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("image")); };
      img.src = url;
    });
  }
  function hashCode(code, salt) {
    salt = salt || L.uid();
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + code)).then(function (buf) {
      return { salt: salt, hash: Array.prototype.map.call(new Uint8Array(buf), function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join("") };
    });
  }

  /* ---------- reminders ---------- */
  function toggleNotify() {
    if (state.settings.notify && Notification.permission === "granted") { state.settings.notify = false; save(); render(); return; }
    Promise.resolve(Notification.requestPermission()).then(function (p) {
      state.settings.notify = p === "granted"; save(); render();
      toast(p === "granted" ? "Notifications are on." : "Notifications are blocked in this browser's settings.");
    });
  }
  function checkReminders() {
    if (isLocked()) return;
    var fired = {}, t = today();
    try { fired = JSON.parse(localStorage.getItem(FIRED_KEY)) || {}; } catch (e) { fired = {}; }
    Object.keys(fired).forEach(function (k) { if (k.slice(-10) !== t) delete fired[k]; });
    var due = L.dueReminders(state, new Date(), fired);
    due.forEach(function (g) {
      fired[g.id + "|" + t] = 1;
      toast("Reminder: " + g.title);
      if (state.settings.notify && "Notification" in window && Notification.permission === "granted") {
        try { new Notification("Goals", { body: g.title, tag: g.id, icon: "icons/icon-192.png" }); } catch (e) { /* some phones only allow this from a service worker */ }
      }
    });
    try { localStorage.setItem(FIRED_KEY, JSON.stringify(fired)); } catch (e) { /* not important */ }
  }
  setInterval(checkReminders, 30000);
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible") return;
    // a new day started while the app sat in the background: redraw, unless a form is half filled in
    if (lastDay !== today() && !document.body.classList.contains("noform")) { lastDay = today(); render(); }
    checkReminders();
  });

  /* ---------- start ---------- */
  if (!location.hash) history.replaceState(null, "", "#/");
  lastHash = location.hash;
  var seeded = L.applySeeds(state, today());
  save(); // also keeps the fields 2.0.0 fills in for older goals (year, start date, type)
  render();
  if (seeded && !isLocked()) toast(plural(seeded, "new goal") + " added for 2027.");
  if (unreadable && !isLocked()) toast("The goals saved on this phone could not be read, so this is a fresh start. A copy of the old data was kept. Restore a backup from Settings.");
  checkReminders();
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(function () { /* the app works without it */ });
  }
  window.__goals = { getState: function () { return state; }, version: APP_VERSION };
})();
