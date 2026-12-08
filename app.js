/* Goals: the screens. All data stays in this browser (localStorage). */
(function () {
  "use strict";
  var L = window.GoalsLogic;
  var APP_VERSION = "1.2.0";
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
  var state = load();
  var draft = null;        // prefill for the new-goal form (from an idea)
  var formPhoto = "";      // photo picked in the open form
  var ideaSeed = Math.floor(Math.random() * 1000);

  function today() { return L.ymd(new Date()); }

  /* ---------- storage ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var s = L.sanitizeState(JSON.parse(raw), L.ymd(new Date())); if (s) return s; }
    } catch (e) { /* fall through to a fresh start */ }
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
    return '<div class="bar' + (thin ? " thin" : "") + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>';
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
      function close(v) { el.hidden = true; el.innerHTML = ""; resolve(v); }
      el.querySelector("[data-no]").onclick = function () { close(false); };
      el.querySelector("[data-yes]").onclick = function () { close(true); };
      el.onclick = function (e) { if (e.target === el) close(false); };
      el.querySelector("[data-no]").focus();
    });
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
      '<div class="meta">' + (showArea ? '<span class="chip"><span class="dot"></span>' + AREA_NAMES[g.area] + "</span>" : "") + dueChip(g) + repeatChip(g) +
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
    h += '<a class="btn primary block" href="#/new" id="add-goal">+ Add a goal</a>';

    h += '<div class="tiles">';
    L.AREAS.forEach(function (a) {
      var s = L.areaStats(state, a, t);
      h += '<a class="tile" style="--c:var(--' + a + ')" href="#/area/' + a + '" data-area="' + a + '"><div class="name">' + AREA_NAMES[a] + "</div>" +
        '<div class="count">' + s.active + '</div><div class="label">active ' + (s.active === 1 ? "goal" : "goals") + (s.active ? " · " + s.pct + "%" : s.doneThisWeek ? " · " + s.doneThisWeek + " done this week" : "") + "</div>" + bar(s.pct) + "</a>";
    });
    h += "</div>";

    h += "<h2>Upcoming</h2>";
    var any = up.overdue.length + up.today.length + up.week.length;
    if (!any) h += '<div class="empty">Nothing due this week. Give a goal a date and it shows up here.</div>';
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

    h += '<div class="row spread"><h2>Goal ideas</h2><button type="button" class="btn sm" data-act="shuffle" style="margin-top:16px">Shuffle</button></div><div class="ideas">';
    L.AREAS.forEach(function (a, i) {
      var list = L.IDEAS[a], idea = list[(ideaSeed + i * 3) % list.length];
      h += '<button type="button" class="idea" data-act="idea" data-area="' + a + '" data-title="' + esc(idea) + '"><span class="dot" style="--c:var(--' + a + ')"></span><span>' + esc(idea) + '</span><span class="plus" aria-hidden="true">+</span></button>';
    });
    h += "</div>";
    return h;
  }

  function areaScreen(area, tab) {
    if (L.AREAS.indexOf(area) < 0) return notFound();
    var t = today(), s = L.areaStats(state, area, t);
    var completed = tab === "completed";
    var goals = state.goals.filter(function (g) { return g.area === area && !!g.completedAt === completed; });
    if (completed) goals.sort(function (a, b) { return a.completedAt < b.completedAt ? 1 : -1; });
    else goals.sort(function (a, b) { return (a.date || "9999") < (b.date || "9999") ? -1 : (a.date || "9999") > (b.date || "9999") ? 1 : 0; });
    var h = backLink("#/", "Home") + '<div style="--c:var(--' + area + ')"><h1 style="color:var(--c)">' + AREA_NAMES[area] + "</h1>" +
      '<p class="muted">' + plural(s.active, "active goal") + (s.active || s.doneThisWeek ? " · " + s.pct + "% this week" : "") + "</p>" + bar(s.pct) + "</div>";
    h += '<div class="tabs" role="tablist"><a role="tab" href="#/area/' + area + '" aria-selected="' + !completed + '">Active</a>' +
      '<a role="tab" href="#/area/' + area + '/completed" aria-selected="' + completed + '">Completed</a></div>';
    if (!goals.length) h += '<div class="empty">' + (completed ? "Nothing finished here yet." : "No active " + AREA_NAMES[area].toLowerCase() + " goals yet.") + "</div>";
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
      '<div class="meta"><span class="chip"><span class="dot"></span>' + AREA_NAMES[g.area] + "</span>" + dueChip(g) + repeatChip(g) + "</div>";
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
    var area = v.area || presetArea || "spiritual";
    var h = backLink(isEdit ? "#/goal/" + g.id : (presetArea ? "#/area/" + presetArea : "#/"), "Cancel") +
      "<h1>" + (isEdit ? "Edit goal" : "New goal") + '</h1><form data-form="goal" data-id="' + esc(isEdit ? g.id : "") + '" novalidate>' +
      '<label for="f-title">Title</label><input id="f-title" type="text" name="title" maxlength="200" required autocomplete="off" placeholder="What do you want to do?" value="' + esc(v.title || "") + '"><div class="err" id="f-err" hidden>Give the goal a title.</div>' +
      '<div class="label" id="f-area">Area of growth</div><div class="areas" role="radiogroup" aria-labelledby="f-area">' +
      L.AREAS.map(function (a) {
        return '<label style="--c:var(--' + a + ')"><input type="radio" name="area" value="' + a + '"' + (a === area ? " checked" : "") + '><span><i class="dot"></i>' + AREA_NAMES[a] + "</span></label>";
      }).join("") + "</div>" +
      '<div class="label">Steps</div><div id="f-steps">' + ((v.steps && v.steps.length ? v.steps : [null]).map(stepRow).join("")) + '</div><button type="button" class="btn sm" data-act="addsteprow">+ Add another step</button>' +
      '<div class="two"><div><label for="f-date">Date</label><input id="f-date" type="date" name="date" value="' + esc(v.date || "") + '"></div>' +
      '<div><label for="f-rem">Reminder</label><input id="f-rem" type="time" name="reminder" value="' + esc(v.reminder || "") + '"></div></div>' +
      '<label for="f-end">Ends at (optional, needs a reminder time)</label><input id="f-end" type="time" name="end" value="' + esc(v.end || "") + '">' +
      '<label for="f-rep">Repeat</label><select id="f-rep" name="repeat">' + REPEAT_CHOICES.map(function (r) { return '<option value="' + r[0] + '"' + (r[0] === repeatChoice(v) ? " selected" : "") + ">" + r[1] + "</option>"; }).join("") + "</select>" +
      '<label for="f-details">Details</label><textarea id="f-details" name="details" maxlength="5000" placeholder="Why it matters, notes, anything.">' + esc(v.details || "") + "</textarea>" +
      '<div class="label">Photo</div><div class="photo-pick"><span id="f-photo">' + (formPhoto ? '<img src="' + formPhoto + '" alt="Chosen photo">' : "") + "</span>" +
      '<label class="btn sm" style="margin:0;color:var(--text)">Choose photo<input type="file" accept="image/*" id="f-file" hidden></label>' +
      '<button type="button" class="btn sm" data-act="rmphoto" id="f-rmphoto"' + (formPhoto ? "" : " hidden") + ">Remove</button></div>" +
      '<div class="btns"><button type="submit" class="btn primary block">' + (isEdit ? "Save changes" : "Save goal") + "</button></div></form>";
    return h;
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

  function settingsScreen() {
    var hasLock = !!localStorage.getItem(LOCK_KEY);
    var canNotify = "Notification" in window;
    var h = backLink("#/", "Home") + "<h1>Settings</h1>" +
      '<h2>Backup</h2><div class="card"><p class="muted small">Your goals are saved on this device only. Save a backup file now and then, and use it to move to a new phone.</p>' +
      '<div class="btns"><button type="button" class="btn grow" data-act="export">Save a backup</button>' +
      '<label class="btn grow" style="margin:0;color:var(--text)">Restore a backup<input type="file" accept="application/json,.json" id="import-file" hidden></label></div></div>' +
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
      '<input type="password" name="code" inputmode="numeric" autocomplete="current-password" aria-label="Passcode" autofocus>' +
      '<div class="err" id="lock-err" hidden>That passcode is not right.</div><button type="submit" class="btn primary">Unlock</button></form>';
  }

  /* ---------- router ---------- */
  function isLocked() { return !!localStorage.getItem(LOCK_KEY) && sessionStorage.getItem(UNLOCK_KEY) !== "1"; }

  function render() {
    var parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    var html, tab = "home", form = false;
    if (isLocked()) { document.body.className = "locked"; app.innerHTML = lockScreen(); return; }
    switch (parts[0]) {
      case "": html = homeScreen(); break;
      case "area": html = areaScreen(parts[1], parts[2]); break;
      case "goal": html = goalScreen(parts[1]); break;
      case "new": html = formScreen(null, L.AREAS.indexOf(parts[1]) >= 0 ? parts[1] : ""); tab = "new"; form = true; break;
      case "edit": var g = L.findGoal(state, parts[1]); html = g ? formScreen(g) : notFound(); form = !!g; break;
      case "week": html = weekScreen(parts[1]); tab = "week"; break;
      case "settings": html = settingsScreen(); tab = ""; break;
      default: html = notFound();
    }
    document.body.className = form ? "noform" : "";
    app.innerHTML = html;
    Array.prototype.forEach.call(document.querySelectorAll("#tabbar a"), function (a) { a.classList.toggle("on", a.getAttribute("data-tab") === tab); });
    document.title = "Goals";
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
      if (!title) { document.getElementById("f-err").hidden = false; f.elements.title.focus(); return; }
      var id = f.getAttribute("data-id"), old = id ? L.findGoal(state, id) : null;
      var steps = Array.prototype.map.call(f.querySelectorAll('input[name="step"]'), function (inp) {
        var prev = old && old.steps.filter(function (s) { return s.id === inp.getAttribute("data-id"); })[0];
        return { id: prev ? prev.id : "", text: inp.value, done: prev ? prev.done : false, doneAt: prev ? prev.doneAt : "" };
      });
      var rep = f.elements.repeat.value.split(":");
      var fields = { title: title, area: f.elements.area.value, steps: steps, date: f.elements.date.value, reminder: f.elements.reminder.value,
        end: f.elements.end.value, repeat: rep[0], monthRule: rep[0] === "monthly" ? rep[1] || "" : "", weekdays: rep[1] === "weekdays", details: f.elements.details.value, photo: formPhoto };
      var saved = old ? L.updateGoal(state, id, fields, t) : L.addGoal(state, fields, t);
      if (!saved) { document.getElementById("f-err").hidden = false; return; }
      if (!save()) { // most likely the photo did not fit: keep the goal, drop the photo
        saved.photo = ""; if (!save()) return;
        toast("Saved without the photo. This phone's storage for the app is full.");
      } else toast(old ? "Changes saved." : "Goal added.");
      go("#/goal/" + saved.id);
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
        else { document.getElementById("lock-err").hidden = false; f.elements.code.value = ""; f.elements.code.focus(); }
      });
    }
  });

  app.addEventListener("input", function (e) {
    if (e.target.id === "f-title" && e.target.value.trim()) document.getElementById("f-err").hidden = true;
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
  if (seeded) save();
  render();
  if (seeded && !isLocked()) toast(plural(seeded, "new goal") + " added for 2027.");
  checkReminders();
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(function () { /* the app works without it */ });
  }
  window.__goals = { getState: function () { return state; }, version: APP_VERSION };
})();
