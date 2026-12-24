// Screens: lesson list and lesson page. Text from people is always set as plain text, never as HTML.
(function () {
  "use strict";
  var API = window.CLP_API, APP = window.CLP_CONFIG.APP_NAME;
  var root = document.getElementById("app");
  var me = null, criteria = [], leave = null, visit = 0;
  var list = { sort: "action", state: "" }, drafts = {};
  var STAGES = ["Before", "Discussion", "Reflection"];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function h(tag, attrs) {
    var el = document.createElement(tag), k;
    for (k in attrs || {}) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else if (c !== null && c !== undefined && c !== false) el.appendChild(c.nodeType ? c : document.createTextNode(c));
  }
  function fill(el) { el.textContent = ""; for (var i = 1; i < arguments.length; i++) add(el, arguments[i]); }
  function options(sel, items, cur) {
    fill(sel, items.map(function (o) { return h("option", { value: o[0], disabled: o[2] }, o[1]); })); sel.value = cur;
  }
  function clock(s) { s = Math.max(0, Math.floor(s)); var m = Math.floor(s / 60), r = s % 60; return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r; }
  function day(d) { return d.getDate() + " " + MONTHS[d.getMonth()]; }
  function near(n) { return n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n > 0 ? "in " + n + " days" : -n + " days ago"; }
  function count(p) { return (p.commented ? 1 : 0) + (p.joined ? 1 : 0) + (p.reflected ? 1 : 0); }
  function needsAction(l) {
    return l.state === "Before" ? !l.progress.commented : l.state === "Discussion" ? !l.progress.joined : l.state === "Reflection" ? !l.progress.reflected : false;
  }
  function criterion(no) { return criteria.filter(function (c) { return c.no === no; })[0]; }
  function wording(c, type) { return type === "Good" ? c.good : c.improvement; }
  function link(l, stage) { return "#/lesson/" + encodeURIComponent(l.id) + (stage ? "/" + stage.toLowerCase() : ""); }

  function sampleBar() {
    if (!API.isSample) return null;
    return h("div", { class: "sample" }, API.hasLogin ? "Sample lessons. What you write is saved on this device only. " : "Sample data. What you write is saved on this device only. ",
      h("button", { class: "text", type: "button", onclick: function () { API.resetSample().then(function () { drafts = {}; route(); }); } }, "Reset sample"));
  }

  // ---------- Lesson list ----------
  function showList(v) {
    API.listLessons().then(function (lessons) {
      if (v !== visit) return;
      document.title = APP;
      var grid = h("div", { class: "cards" });
      var sort = h("select", { "aria-label": "Sort", onchange: function () { list.sort = sort.value; draw(); } });
      options(sort, [["action", "Sort: Needs action first"], ["date", "Sort: CPD date"]], list.sort);
      var state = h("select", { "aria-label": "State", onchange: function () { list.state = state.value; draw(); } });
      options(state, [["", "State: All"]].concat(STAGES.concat("Done").map(function (s) { return [s, "State: " + s]; })), list.state);
      function draw() {
        var rows = lessons.filter(function (l) { return !list.state || l.state === list.state; }).sort(function (a, b) {
          if (list.sort === "date") return b.days - a.days;
          return needsAction(b) - needsAction(a) || (a.state === "Done") - (b.state === "Done") || Math.abs(a.days) - Math.abs(b.days);
        });
        fill(grid, rows.length ? rows.map(card) : h("p", { class: "empty" }, "No lessons here."));
      }
      draw();
      fill(root, h("header", { class: "top" }, h("strong", { class: "brand" }, APP), h("div", { class: "row" }, h("span", { class: "prog" }, me.name),
        API.hasLogin ? h("button", { type: "button", class: "text", onclick: function () { API.logout(); drafts = {}; me = null; showLogin(); } }, "Log out") : null)), sampleBar(),
        h("main", { class: "listpage" }, h("h1", { class: "sr" }, "Lessons"), h("div", { class: "tools" }, sort, state), grid));
    }).catch(problem);
  }
  function card(l) {
    var n = count(l.progress), act = needsAction(l), done = l.state === "Done";
    var label = { Before: "Write comments", Discussion: "Join discussion", Reflection: act ? "Write reflection" : "Open lesson" }[l.state];
    var img = h("img", { src: "https://i.ytimg.com/vi/" + l.video + "/mqdefault.jpg", alt: "", loading: "lazy", onerror: function () { img.remove(); } });
    return h("article", { class: "card" + (act ? " act" : "") + (done ? " done" : "") },
      h("div", { class: "thumb" }, img),
      h("div", { class: "body" },
        h("div", { class: "when s-" + l.state }, "CPD " + day(l.cpdDate) + (done ? "" : " · " + near(l.days))),
        h("span", { class: "tag sub-" + l.subject }, l.subject + " · " + l.grade),
        h("h2", null, h("a", { href: link(l), class: "cover" }, l.theme)),
        h("div", { class: "who" }, l.teacher),
        h("div", { class: "bar", "aria-hidden": "true" }, [l.progress.commented, l.progress.joined, l.progress.reflected].map(function (x) { return h("i", { class: x ? "on" : "" }); })),
        h("div", { class: "row" }, h("span", { class: "tag s-" + l.state }, l.state), h("span", { class: "who" }, n + " / 3")),
        done ? null : h("a", { class: "go", href: link(l), tabindex: "-1", "aria-hidden": "true" }, label)));
  }

  // ---------- Lesson page ----------
  function showLesson(v, id, wanted) {
    Promise.all([API.getLesson(id), API.listComments(id)]).then(function (r) {
      if (v !== visit) return;
      var lesson = r[0], stage = STAGES.filter(function (s) { return s.toLowerCase() === wanted; })[0] || (lesson.state === "Done" ? "Reflection" : lesson.state);
      document.title = lesson.theme + " - " + APP;
      var prog = h("span", { class: "prog" });
      function drawProgress(l) { prog.textContent = "Your progress: " + count(l.progress) + " / 3"; }
      drawProgress(lesson);
      var head = h("header", { class: "top lessontop" },
        h("div", { class: "l" }, h("a", { href: "#/" }, "← Lessons"), h("strong", null, lesson.theme)),
        h("nav", { class: "steps", "aria-label": "Stages" }, STAGES.map(function (s, i) {
          return h("a", { href: link(lesson, s), class: s === stage ? "on" : "", "aria-current": s === stage ? "step" : null }, (i + 1) + " " + s);
        })), prog);
      if (stage === "Before") before(lesson, r[1], head, drawProgress);
      else fill(root, head, sampleBar(), h("main", { class: "soon" }, h("h1", null, stage), h("p", null, "This part is not ready yet."),
        h("a", { class: "go", href: link(lesson, "Before") }, "See video and comments")));
    }).catch(problem);
  }

  function before(lesson, comments, head, drawProgress) {
    var filter = { mine: false, type: "", person: "" }, open = null; // open: { id, mode } for reply, edit, delete
    var draft = drafts[lesson.id] || (drafts[lesson.id] = { type: "Good", criterion: 0, text: "", sec: null });
    var pausedByUs = false;

    // Video
    var box = h("div", { class: "frame" }), warn = h("p", { class: "warn", role: "alert", hidden: true });
    var fillBar = h("u"), marks = h("span"), now = h("span", null, "00:00");
    var line = h("div", { class: "line", onclick: function (e) {
      var r = line.getBoundingClientRect(), d = player.duration();
      if (d) player.seek(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * d);
    } }, h("div", { class: "track" }, fillBar, marks));
    var markKey = "";
    var player = window.CLP_PLAYER.create(box, lesson.video, {
      ready: function () { warn.hidden = true; tick(); },
      error: function (m) { warn.textContent = m; warn.hidden = false; }
    });
    function tick() {
      var d = player.duration(), t = player.time();
      now.textContent = clock(t) + (d ? " / " + clock(d) : "");
      fillBar.style.width = d ? Math.min(100, t / d * 100) + "%" : "0";
      var live = comments.filter(function (c) { return !c.deleted; }), key = d + ":" + live.map(function (c) { return c.sec; }).join();
      if (key !== markKey) {
        markKey = key;
        fill(marks, d ? live.map(function (c) { return h("s", { style: "left:" + Math.min(100, c.sec / d * 100) + "%" }); }) : null);
      }
      if (draft.sec === null) hint();
    }
    var timer = setInterval(tick, 500);
    leave = function () { clearInterval(timer); player.destroy(); };

    // Lesson information
    var tabInfo = h("button", { type: "button", role: "tab", onclick: function () { tab(true); } }, "Overview");
    var tabPlan = h("button", { type: "button", role: "tab", onclick: function () { tab(false); } }, "Lesson plan");
    var paneInfo = h("div", { role: "tabpanel" }, h("h1", null, lesson.theme),
      h("div", { class: "meta" }, h("span", { class: "tag sub-" + lesson.subject }, lesson.subject + " · " + lesson.grade), h("span", null, "Teacher: " + lesson.teacher),
        h("span", null, "CPD: " + day(lesson.cpdDate) + " (" + near(lesson.days) + ")")),
      lesson.aim ? h("p", { class: "aim" }, h("b", null, "Aim: "), lesson.aim) : null);
    var panePlan = h("div", { role: "tabpanel" }, h("p", { class: "aim" }, "No lesson plan yet."));
    function tab(info) {
      tabInfo.setAttribute("aria-selected", info); tabPlan.setAttribute("aria-selected", !info);
      paneInfo.hidden = !info; panePlan.hidden = info;
    }
    tab(true);
    var more = h("button", { type: "button", class: "text morebtn", "aria-expanded": "false", onclick: function () {
      var o = info.classList.toggle("open"); more.setAttribute("aria-expanded", o); more.textContent = o ? "Hide lesson information" : "Show lesson information";
    } }, "Show lesson information");
    var info = h("section", { class: "info" },
      h("div", { class: "more tabs", role: "tablist" }, tabInfo, tabPlan),
      lesson.focus ? h("p", { class: "look" }, h("b", null, "Please look at: "), lesson.focus) : null,
      h("div", { class: "more" }, paneInfo, panePlan), more);

    // Type and criterion fields, used for a new comment and for editing
    function fields(val) {
      var good = h("button", { type: "button", class: "chip g", onclick: function () { val.type = "Good"; draw(); } }, "Good");
      var imp = h("button", { type: "button", class: "chip i", onclick: function () { val.type = "Improvement"; draw(); } }, "Improvement");
      var sel = h("select", { "aria-label": "Criterion", onchange: function () { val.criterion = +sel.value; } });
      function draw() {
        good.setAttribute("aria-pressed", val.type === "Good"); imp.setAttribute("aria-pressed", val.type === "Improvement");
        options(sel, [["0", "Choose a criterion", true]].concat(criteria.map(function (c) { return [String(c.no), c.no + " " + wording(c, val.type)]; })), String(val.criterion));
      }
      draw();
      return { row: h("div", { class: "chips" }, good, imp), sel: sel, draw: draw };
    }

    // New comment
    var f = fields(draft), msg = h("p", { class: "msg", role: "alert" });
    var ta = h("textarea", { rows: "2", "aria-label": "Comment", maxlength: "1000", value: draft.text,
      onfocus: function () {
        if (!ta.value.trim()) draft.sec = player.time();
        if (pause.checked && player.isPlaying()) { player.pause(); pausedByUs = true; }
        hint();
      },
      oninput: function () { draft.text = ta.value; if (draft.sec === null) draft.sec = player.time(); hint(); }
    });
    var at = h("span", { class: "at" }), pause = h("input", { type: "checkbox", checked: true });
    function hint() {
      var t = clock(draft.sec === null ? player.time() : draft.sec);
      ta.placeholder = "Write a comment at " + t + "..."; at.textContent = "Time: " + t;
    }
    var post = h("button", { type: "submit", class: "primary" }, "Post");
    var form = h("form", { class: "inp", onsubmit: function (e) {
      e.preventDefault(); if (post.disabled) return; post.disabled = true; msg.textContent = "";
      API.addComment(lesson.id, { type: draft.type, criterion: draft.criterion, text: draft.text, sec: draft.sec === null ? player.time() : draft.sec }).then(function (c) {
        draft.text = ta.value = ""; draft.sec = null; draft.criterion = 0; f.draw(); ta.blur(); hint();
        filter.mine = false; filter.type = filter.person = "";
        if (pausedByUs) player.play(); pausedByUs = false;
        return reload(c.id);
      }).catch(function (x) { msg.textContent = x.message; }).then(function () { post.disabled = false; });
    } }, f.row, f.sel, ta, msg,
      h("div", { class: "row" }, post, h("button", { type: "button", class: "text", onclick: function () { draft.sec = player.time(); hint(); } }, "Reset time"), at),
      h("label", { class: "pause" }, pause, "Pause the video while I write"));

    // Comment list
    var title = h("h2"), items = h("div", { class: "items" });
    var fMine = h("button", { type: "button", class: "chip", onclick: function () { filter.mine = !filter.mine; drawList(); } }, "Mine");
    var fGood = h("button", { type: "button", class: "chip g", onclick: function () { filter.type = filter.type === "Good" ? "" : "Good"; drawList(); } }, "Good");
    var fImp = h("button", { type: "button", class: "chip i", onclick: function () { filter.type = filter.type === "Improvement" ? "" : "Improvement"; drawList(); } }, "Improvement");
    var fWho = h("select", { class: "chip", "aria-label": "By person", onchange: function () { filter.person = fWho.value; drawList(); } });

    function reload(showId) {
      return Promise.all([API.listComments(lesson.id), API.getLesson(lesson.id)]).then(function (r) {
        comments = r[0]; drawProgress(r[1]); tick(); drawList();
        var el = showId && items.querySelector('[data-id="' + showId + '"]');
        if (el) { el.classList.add("new"); items.scrollTop += el.getBoundingClientRect().top - items.getBoundingClientRect().top - 20; }
      });
    }
    function drawList() {
      var live = comments.filter(function (c) { return !c.deleted; }), people = [], seen = {};
      live.forEach(function (c) { if (!seen[c.authorId]) { seen[c.authorId] = 1; people.push([c.authorId, c.mine ? c.author + " (you)" : c.author]); } });
      if (filter.person && !seen[filter.person]) filter.person = "";
      options(fWho, [["", "By person"]].concat(people), filter.person);
      fMine.setAttribute("aria-pressed", filter.mine); fGood.setAttribute("aria-pressed", filter.type === "Good"); fImp.setAttribute("aria-pressed", filter.type === "Improvement");
      var on = filter.mine || filter.type || filter.person;
      var shown = comments.filter(function (c) {
        return !on || (!c.deleted && (!filter.mine || c.mine) && (!filter.type || c.type === filter.type) && (!filter.person || c.authorId === filter.person));
      });
      title.textContent = "Comments (" + (on ? shown.length + " of " + live.length : live.length) + ")";
      fill(items, shown.length ? shown.map(item) : h("p", { class: "empty" }, on ? "No comments match." : "No comments yet. Write the first one."));
    }
    function setOpen(id, mode) { open = open && open.id === id && open.mode === mode ? null : { id: id, mode: mode }; drawList(); var t = items.querySelector(".sub textarea"); if (t) t.focus({ preventScroll: true }); }
    function item(c) {
      var replies = c.replies.map(function (r) { return h("div", { class: "rep" }, r.text, h("span", { class: "n" }, " · " + (r.mine ? "you" : r.author))); });
      if (c.deleted) return h("div", { class: "cm", "data-id": c.id }, h("span", { class: "n" }, "This comment was deleted."), replies);
      var cr = criterion(c.criterion), mode = open && open.id === c.id ? open.mode : "";
      if (mode === "edit") return h("div", { class: "cm", "data-id": c.id }, editor(c), replies);
      return h("div", { class: "cm", "data-id": c.id },
        h("div", null,
          h("button", { type: "button", class: "t", "aria-label": "Play from " + clock(c.sec), onclick: function () { pausedByUs = false; player.seek(c.sec); } }, clock(c.sec)),
          h("span", { class: "cb " + (c.type === "Good" ? "g" : "i"), title: wording(cr, c.type) }, c.type + " · " + c.criterion),
          h("span", { class: "tx" }, c.text), h("span", { class: "n" }, " · " + (c.mine ? "you" : c.author) + (c.edited ? " · edited" : ""))),
        h("div", { class: "b" },
          h("button", { type: "button", class: c.liked ? "liked" : "", "aria-pressed": c.liked, "aria-label": "Like, " + c.likes, onclick: function () { API.toggleLike(c.id).then(function () { return reload(); }).catch(oops); } }, "👍 " + c.likes),
          h("button", { type: "button", onclick: function () { setOpen(c.id, "reply"); } }, "Reply"),
          c.mine ? h("button", { type: "button", onclick: function () { setOpen(c.id, "edit"); } }, "Edit") : null,
          c.mine ? h("button", { type: "button", onclick: function () { setOpen(c.id, "delete"); } }, "Delete") : null),
        mode === "delete" ? h("div", { class: "sub row" }, "Delete this comment?",
          h("button", { type: "button", class: "danger", onclick: function () { API.deleteComment(c.id).then(function () { open = null; return reload(); }).catch(oops); } }, "Delete"),
          h("button", { type: "button", class: "text", onclick: function () { open = null; drawList(); } }, "Cancel")) : null,
        replies, mode === "reply" ? replier(c) : null);
    }
    function subForm(t, label, extra, send) {
      var m = h("p", { class: "msg", role: "alert" });
      return h("form", { class: "sub", onsubmit: function (e) {
        e.preventDefault(); send().then(function () { open = null; return reload(); }).catch(function (x) { m.textContent = x.message; });
      } }, extra, t, m, h("div", { class: "row" }, h("button", { type: "submit", class: "primary" }, label),
        h("button", { type: "button", class: "text", onclick: function () { open = null; drawList(); } }, "Cancel")));
    }
    function replier(c) {
      var t = h("textarea", { rows: "2", maxlength: "1000", "aria-label": "Reply", placeholder: "Write a reply..." });
      return subForm(t, "Reply", null, function () { return API.addReply(c.id, t.value); });
    }
    function editor(c) {
      var val = { type: c.type, criterion: c.criterion }, ef = fields(val), t = h("textarea", { rows: "3", maxlength: "1000", "aria-label": "Comment", value: c.text });
      return subForm(t, "Save", [ef.row, ef.sel], function () { return API.editComment(c.id, { type: val.type, criterion: val.criterion, text: t.value }); });
    }
    function oops(x) { msg.textContent = x.message; }

    hint(); drawList();
    fill(root, head, sampleBar(), h("main", { class: "lesson" },
      h("div", { class: "left" }, h("div", { class: "video" }, box, h("div", { class: "ctl" }, line, now, " · white marks = comments"), warn), info),
      h("div", { class: "side" }, h("section", { class: "list" }, title, h("div", { class: "chips" }, fMine, fGood, fImp, fWho), items), form)));
  }

  // ---------- Login ----------
  function showLogin(message) {
    if (leave) { leave(); leave = null; }
    visit++; document.title = "Log in - " + APP; window.scrollTo(0, 0);
    var w = waiting();
    if (w && !message) askCode(w); else askEmail("", message);
  }
  // Phones may reload the page while the person reads the email, so the app remembers who is waiting for a code.
  function waiting(email) {
    try {
      if (email === undefined) { var w = JSON.parse(localStorage.getItem("clp-waiting")); return w && w.until > Date.now() ? w.email : ""; }
      if (email) localStorage.setItem("clp-waiting", JSON.stringify({ email: email, until: Date.now() + 600000 })); else localStorage.removeItem("clp-waiting");
    } catch (e) {}
    return "";
  }
  function loginPage(title) {
    fill(root, h("main", { class: "login" }, h("h1", null, title), Array.prototype.slice.call(arguments, 1)));
  }
  // Runs one request at a time, and shows that the app is working: the back end can take a few seconds.
  function busy(btn, text, run) {
    var old = btn.textContent, all = root.querySelectorAll(".login button");
    if (btn.disabled) return;
    all.forEach(function (b) { b.disabled = true; }); btn.textContent = text;
    run().catch(function () {}).then(function () { all.forEach(function (b) { b.disabled = false; }); btn.textContent = old; });
  }
  function askEmail(email, message) {
    var err = h("p", { class: "err", role: "alert" }, message || ""), register = window.CLP_CONFIG.REGISTER_URL;
    var input = h("input", { type: "email", id: "email", autocomplete: "email", autocapitalize: "none", spellcheck: "false", maxlength: "254", required: true, value: email });
    var send = h("button", { type: "submit", class: "big" }, "Send me a code");
    var help = h("div", { class: "stack", hidden: true }, register ? h("a", { class: "big", href: register }, "Register (opens the form)") : h("p", null, "To register, please ask your school or e-Education."),
      h("button", { type: "button", class: "big second", onclick: function () { askEmail(""); } }, "Try another email"));
    loginPage(APP, h("p", null, "Log in with your email. No password is needed."),
      h("form", { class: "stack", novalidate: true, onsubmit: function (e) {
        e.preventDefault(); err.textContent = "";
        var typed = input.value.trim().toLowerCase();
        busy(send, "Sending...", function () {
          return API.requestCode(typed).then(function () { waiting(typed); askCode(typed); }, function (x) {
            if (x.code === "WAIT") { waiting(typed); return askCode(typed, x.message); } // an earlier code may still work
            err.textContent = x.message;
            if (x.code === "NOT_REGISTERED") { send.hidden = true; help.hidden = false; }
          });
        });
      } }, h("label", { for: "email" }, "Email"), input, err, send, help),
      register ? h("p", { class: "small" }, "New here? ", h("a", { href: register, class: "u" }, "Register")) : null,
      h("p", { class: "small" }, "You stay logged in on this device for 30 days."));
    input.addEventListener("input", function () { err.textContent = ""; send.hidden = false; help.hidden = true; });
    input.focus();
  }
  function askCode(email, message) {
    var err = h("p", { class: "err", role: "alert" }, message || ""), ok = h("p", { class: "small", role: "status" });
    var boxes = [0, 1, 2, 3, 4, 5].map(function () { return h("span"); });
    var input = h("input", { type: "text", inputmode: "numeric", autocomplete: "one-time-code", "aria-label": "6-digit code", oninput: function () {
      input.value = input.value.replace(/\D/g, "").slice(0, 6); err.textContent = ""; draw();
    } });
    function draw() { boxes.forEach(function (b, i) { b.textContent = input.value[i] || ""; b.className = i === Math.min(5, input.value.length) ? "now" : ""; }); }
    var login = h("button", { type: "submit", class: "big" }, "Log in");
    var again = h("button", { type: "button", class: "big second", onclick: function () {
      err.textContent = ok.textContent = "";
      busy(again, "Sending...", function () {
        return API.requestCode(email).then(function () { waiting(email); input.value = ""; draw(); ok.textContent = "We sent a new code. Use the newest email."; input.focus(); }, function (x) { err.textContent = x.message; });
      });
    } }, "Send a new code");
    loginPage("Check your email", h("p", null, "We sent a 6-digit code to", h("br"), h("b", null, email)),
      h("form", { class: "stack", onsubmit: function (e) {
        e.preventDefault(); ok.textContent = "";
        if (input.value.length < 6) { err.textContent = "Enter the 6 numbers from the email."; input.focus(); return; }
        busy(login, "Logging in...", function () {
          return API.verifyCode(email, input.value).then(begin, function (x) { err.textContent = x.message; input.value = ""; draw(); input.focus(); });
        });
      } }, h("div", { class: "code" }, boxes, input), err, login, again, ok),
      h("p", { class: "small" }, "Not in your inbox? Check the spam folder. The code is valid for 10 minutes."),
      h("button", { type: "button", class: "text", onclick: function () { waiting(""); askEmail(email); } }, "Use another email"));
    draw(); input.focus();
  }

  function problem(e) {
    if (e.code === "LOGIN") return showLogin(e.message);
    fill(root, h("main", { class: "soon" }, h("h1", null, "Something went wrong"), h("p", null, e.message), h("a", { class: "go", href: "#/" }, "Back to lessons")));
  }
  function route() {
    if (!me) return; // not logged in yet
    if (leave) { leave(); leave = null; }
    var v = ++visit, m = location.hash.match(/^#\/lesson\/([^/]+)(?:\/([a-z]+))?$/), id = "";
    try { id = m ? decodeURIComponent(m[1]) : ""; } catch (e) {}
    window.scrollTo(0, 0);
    if (id) showLesson(v, id, m[2]); else showList(v);
  }
  function begin(d) { waiting(""); me = d.me; criteria = d.criteria; route(); }
  function boot() {
    if (!API.loggedIn()) return showLogin();
    API.start().then(begin).catch(function (e) {
      if (e.code === "LOGIN") return showLogin(e.message);
      fill(root, h("main", { class: "soon" }, h("h1", null, "Something went wrong"), h("p", null, e.message),
        h("button", { type: "button", class: "go", onclick: function () { fill(root, h("p", { class: "empty" }, "Loading...")); boot(); } }, "Try again")));
    });
  }
  window.addEventListener("hashchange", route);
  boot();
})();
