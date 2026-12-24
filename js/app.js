// Screens: lesson list and lesson page. Text from people is always set as plain text, never as HTML.
(function () {
  "use strict";
  var API = window.CLP_API, APP = window.CLP_CONFIG.APP_NAME;
  var root = document.getElementById("app"), VERSION = /[?&]v=([0-9a-f]+)/.exec((document.currentScript || {}).src || "");
  var me = null, criteria = [], leave = null, soft = null, visit = 0; // soft: brings the open page up to date without drawing it again
  var list = { sort: "action", state: "", box: "" }, drafts = {}, boxes = [], flash = "";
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
    if (API.hasLogin) return null;
    return h("div", { class: "sample" }, "Sample data. What you write is saved on this device only. ",
      h("button", { class: "text", type: "button", onclick: function () { API.resetSample().then(function () { drafts = {}; route(); }); } }, "Reset sample"));
  }

  // ---------- Lesson list ----------
  function showList(v) {
    var old = API.hasLogin ? API.peekList(list.box) : null, change = null, note = h("span", { class: "small", role: "status" });
    if (old) draw0(old.lessons); else loading();
    if (old && Date.now() - old.at < 10000) return;
    if (old) note.textContent = "Updating...";
    API.listLessons(list.box).then(function (d) {
      if (v !== visit) return; note.textContent = "";
      if (!change) draw0(d.lessons); else if (d.text !== old.text) change(d.lessons);
    }).catch(function (e) { if (v !== visit) return; if (!change || e.code) problem(e); else note.textContent = "No connection. This list may be old."; });
    function draw0(lessons) {
      document.title = APP;
      change = function (now) { lessons = now; draw(); };
      var grid = h("div", { class: "cards" });
      var sort = h("select", { "aria-label": "Sort", onchange: function () { list.sort = sort.value; draw(); } });
      options(sort, [["action", "Sort: Needs action first"], ["date", "Sort: CPD date"]], list.sort);
      var state = h("select", { "aria-label": "State", onchange: function () { list.state = state.value; draw(); } });
      options(state, [["", "State: All"]].concat((me.canCreate ? ["Draft"] : []).concat(STAGES, me.canCreate ? ["Report"] : [], "Done").map(function (s) { return [s, "State: " + s]; })), list.state);
      function draw() {
        var rows = lessons.filter(function (l) { return !list.state || l.state === list.state; }).sort(function (a, b) {
          if (a.days === null || b.days === null) return (a.days !== null) - (b.days !== null); // no CPD date yet: first
          if (list.sort === "date") return b.days - a.days;
          return needsAction(b) - needsAction(a) || (a.state === "Done") - (b.state === "Done") || Math.abs(a.days) - Math.abs(b.days);
        });
        fill(grid, rows.length ? rows.map(card) : h("p", { class: "empty" }, lessons.length ? "No lessons here." : "No lessons yet."));
      }
      draw();
      fill(root, h("header", { class: "top hometop" }, h("strong", { class: "brand" }, APP), h("div", { class: "row whoami" }, h("span", { class: "prog" }, me.name), me.role ? h("span", { class: "tag role" }, me.role + (me.category ? " · " + me.category : "")) : null,
        API.hasLogin ? h("button", { type: "button", class: "text", onclick: function () { API.logout(); drafts = {}; try { sessionStorage.removeItem("clp-answers"); } catch (e) {} me = null; showLogin(); } }, "Log out") : null)), sampleBar(),
        h("main", { class: "listpage" }, h("h1", { class: "sr" }, "Lessons"), h("div", { class: "tools" }, boxPicker(), sort, state,
          me.canCreate ? h("a", { class: "add", href: "#/new" }, "+ New lesson") : null, note), grid));
    }
  }
  function boxPicker() { // Admins only
    if (boxes.length < 2) return null;
    var s = h("select", { "aria-label": "Schools", onchange: function () { list.box = s.value; route(); } });
    options(s, boxes.map(function (b) { return [b.id, b.name]; }), list.box);
    return s;
  }
  function when(l) { return l.cpdDate ? "CPD " + day(l.cpdDate) + (l.state === "Done" ? "" : " · " + near(l.days)) : "CPD date not set"; }
  function card(l) {
    var n = count(l.progress), act = needsAction(l), done = l.state === "Done", draft = l.state === "Draft";
    var label = { Before: "Write comments", Discussion: "Join discussion", Reflection: act ? "Write reflection" : "Open lesson", Draft: "Continue editing", Report: "Open lesson" }[l.state];
    var img = h("img", { src: "https://i.ytimg.com/vi/" + l.video + "/mqdefault.jpg", alt: "", loading: "lazy", onerror: function () { img.remove(); } });
    return h("article", { class: "card" + (act ? " act" : "") + (done ? " done" : "") },
      h("div", { class: "thumb" }, l.video ? img : null),
      h("div", { class: "body" },
        h("div", { class: "when s-" + l.state }, when(l)),
        h("span", { class: "tag sub-" + l.subject }, l.subject + " · " + l.grade),
        h("h2", null, h("a", { href: link(l), class: "cover" }, l.theme)),
        h("div", { class: "who" }, l.teacher),
        draft ? null : h("div", { class: "bar", "aria-hidden": "true" }, [l.progress.commented, l.progress.joined, l.progress.reflected].map(function (x) { return h("i", { class: x ? "on" : "" }); })),
        h("div", { class: "row" }, h("span", { class: "tag s-" + l.state }, l.state), h("span", { class: "who" }, draft ? "Only managers see this" : n + " / 3")),
        done ? null : h("a", { class: "go", href: link(l), tabindex: "-1", "aria-hidden": "true" }, label)));
  }

  // ---------- Lesson page ----------
  var FRESH = 120000; // a page received less than two minutes ago is shown as it is: the page itself asks for news
  function showLesson(v, id, wanted) {
    var old = API.peekLesson(id), fresh = old && Date.now() - old.at < FRESH;
    var form = wanted === "edit" && API.hasLogin && me.canCreate ? API.lessonForm(id.split("-")[0]) : null;
    if (form) form.catch(function () {});
    var quick = old && (old.reflect || !API.hasLogin) && wanted !== "edit" && (fresh || (wanted !== "manage" && old.lesson.state !== "Draft"));
    if (quick) try { draw(old); } catch (e) { quick = false; }
    if (quick && fresh) return;
    if (!quick) loading();
    API.openLesson(id).then(function (d) {
      if (v !== visit) return;
      var a = document.activeElement, writing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
      if (quick && soft && (old.info === d.info || writing)) soft(d); else draw(d);
    }).catch(function (e) { if (v === visit && (!quick || e.code)) problem(e); }); // no connection: what is already here stays
    function draw(d) {
      var lesson = d.lesson;
      if (leave) { leave(); leave = null; } soft = null;
      if (lesson.canGuide && wanted === "present") return showPresent(lesson, d.talk);
      if (lesson.canGuide && wanted === "manage") return showManage(lesson, d.talk);
      if (lesson.canManage && wanted === "report") return showReport(lesson);
      if (lesson.canManage && lesson.state === "Draft" && !wanted) { location.replace(link(lesson, "manage")); return; }
      if (lesson.canManage && wanted === "edit") return showForm(v, lesson, form);
      if (!lesson.video) throw new Error("This lesson has no video yet.");
      var stage = STAGES.filter(function (s) { return s.toLowerCase() === wanted; })[0] || (STAGES.indexOf(lesson.state) > -1 ? lesson.state : lesson.state === "Draft" ? "Before" : "Reflection");
      document.title = lesson.theme + " - " + APP;
      var prog = h("span", { class: "prog" });
      function drawProgress(l) { prog.textContent = "Your progress: " + count(l.progress) + " / 3"; }
      drawProgress(lesson);
      var head = lessonHead(lesson, stage, h("div", { class: "prog" }, prog, lesson.canGuide ? h("a", { class: "manage", href: link(lesson, "manage") }, "Manage") : null));
      if (stage === "Before" || (stage === "Discussion" && d.talk) || (stage === "Reflection" && d.reflect)) before(lesson, d.comments, head, drawProgress, stage === "Discussion" ? d.talk : null, d.marks || {}, stage === "Reflection" ? d : null);
      else fill(root, head, sampleBar(), h("main", { class: "soon" }, h("h1", null, stage), h("p", null, "This part is not ready yet."),
        h("a", { class: "go", href: link(lesson, "Before") }, "See video and comments")));
    }
  }

  function lessonHead(lesson, stage, right) {
    return h("header", { class: "top lessontop" },
      h("div", { class: "l" }, h("a", { href: "#/" }, "← Lessons"), h("strong", null, lesson.theme)),
      h("nav", { class: "steps", "aria-label": "Stages" }, STAGES.map(function (s, i) {
        return h("a", { href: link(lesson, s), class: s === stage ? "on" : "", "aria-current": s === stage ? "step" : null }, (i + 1) + " " + s);
      })), right);
  }

  // ---------- Lesson plan files ----------
  function newKey() { // letters and numbers, made on this device
    var a = new Uint8Array(16), s = ""; window.crypto.getRandomValues(a);
    for (var i = 0; i < a.length; i++) s += (a[i] % 36).toString(36);
    return s;
  }
  function planFiles(lesson) {
    if (!lesson.files || !lesson.files.length) return h("p", { class: "aim" }, "No lesson plan yet.");
    return h("ul", { class: "files" }, lesson.files.map(function (f) {
      var out = h("div"), show = h("button", { type: "button", class: "text", onclick: function () {
        show.disabled = true; show.textContent = "Loading...";
        API.getFile(lesson.id, f.id).then(function (d) {
          var url = URL.createObjectURL(new Blob([bytes(d.data)], { type: d.type }));
          show.hidden = true;
          if (d.type === "application/pdf") return fill(out, h("a", { class: "go", href: url, target: "_blank", rel: "noopener" }, "Open the PDF"));
          var larger = function () { window.CLP_VIEWER.open(url, d.name); };
          fill(out, h("button", { type: "button", class: "picture", "aria-label": "Make larger: " + d.name, onclick: larger }, h("img", { src: url, alt: "" })), h("p", { class: "small" }, "Tap the picture to make it larger."));
          if (out.isConnected && !out.closest("[hidden]")) larger();
        }).catch(function (e) { show.disabled = false; show.textContent = "Show"; fill(out, h("p", { class: "msg", role: "alert" }, e.message)); });
      } }, "Show");
      return h("li", null, h("span", null, f.name, h("span", { class: "n" }, " · " + size(f.size))), show, out);
    }));
  }
  function size(n) { return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(1) + " MB"; }
  function bytes(b64) { var s = atob(b64), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function toBase64(blob) {
    return new Promise(function (ok, ng) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).split(",")[1] || ""); }; r.onerror = function () { ng(new Error("This file could not be read.")); };
      r.readAsDataURL(blob);
    });
  }
  // Large photos are made smaller first: quicker to send, and quicker for colleagues to open.
  function shrink(file) {
    if (!/^image\/(jpeg|png)$/.test(file.type) || file.size < 600 * 1024) return Promise.resolve(file);
    return new Promise(function (ok) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { URL.revokeObjectURL(url); ok(b && b.size < file.size ? b : file); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ok(file); };
      img.src = url;
    });
  }
  function sendFile(id, file) {
    return shrink(file).then(function (b) {
      if (b.size > 5 * 1048576) throw new Error("This file is too big. The limit is 5 MB.");
      return toBase64(b);
    }).then(function (data) { return API.addFile(id, file.name, data); });
  }

  // ---------- Manage tab ----------
  function showManage(lesson, talk) {
    if (leave) { leave(); leave = null; }
    document.title = "Manage - " + lesson.theme + " - " + APP;
    var note = flash, err = h("p", { class: "err", role: "alert" }), draft = lesson.state === "Draft"; flash = "";
    var pick = h("select", { "aria-label": "Change status", onchange: function () {
      var to = pick.value; pick.disabled = true; err.textContent = "";
      API.setState(lesson.id, to).then(function (l) { flash = "Status changed."; return API.getDiscussion(l.id).then(function (d) { if (page.isConnected) showManage(l, d); }); }, function (e) { if (e.code === "LOGIN") return problem(e); err.textContent = e.message; pick.value = ""; pick.disabled = false; });
    } });
    options(pick, [["", "Change", true], ["Auto", "Follow the CPD date"]].concat(STAGES.map(function (s) { return [s, s]; }), lesson.state === "Before" ? [] : [["Report", "Report (closes the reflection)"]], [["Done", "Done"], ["Draft", "Draft (hide from participants)"]]), "");
    var groups = h("div", { class: "stackin" });
    function drawGroups(d) {
      talk = d;
      fill(groups, d.questions.length ? d.questions.map(function (q, i) {
        return h("div", { class: "stackin" }, h("p", null, h("b", null, (d.questions.length > 1 ? i + 1 + ". " : "") + q.text)), q.answers.length ? q.answers.map(function (a) {
          return h("div", { class: "other" }, h("b", null, "Group " + a.group), h("span", { class: "n" }, " · " + a.by + " · saved " + hour(a.at)), h("p", { class: "tx" }, a.text));
        }) : h("p", { class: "small" }, "No answers yet."));
      }) : h("p", { class: "small" }, "Set a Guiding Question first."));
      present.hidden = !d.questions.length;
    }
    var present = h("a", { class: "primary present-link", href: link(lesson, "present") }, "Present (project on screen)");
    var asked = questionBox(lesson, function () { return talk; }, drawGroups); drawGroups(talk);
    var people = draft ? null : participantBox(lesson), stop = followDiscussion(lesson, function (d) { drawGroups(d); asked.update(); });
    leave = function () { stop(); if (people) people.stop(); };
    var page = h("main", { class: "managepage" },
        h("div", { class: "tabs", role: "tablist" }, h("a", { role: "tab", "aria-selected": "false", href: lesson.video ? link(lesson, "Before") : null }, "Overview"), h("span", { role: "tab", "aria-selected": "true" }, "Manage")),
        note ? h("p", { class: "okmsg", role: "status" }, note) : null,
        h("div", { class: "columns" }, h("div", null, lesson.canManage ? h("section", { class: "box" }, h("h2", null, "Lesson settings"),
          h("p", { class: "small" }, draft ? "This is a draft. Participants cannot see it. Complete it and publish." : "Status follows the CPD date automatically. You can also change it by hand."),
          h("div", { class: "row" }, "Status: ", h("span", { class: "tag s-" + lesson.state }, lesson.state), lesson.stateByHand ? h("span", { class: "small" }, "changed by hand") : null, draft ? null : pick), err,
          h("p", null, when(lesson) + " · YouTube link: " + (lesson.video ? "OK" : "not set") + " · Lesson plan: " + (lesson.files.length ? lesson.files.length + (lesson.files.length > 1 ? " files" : " file") : "none")),
          h("div", { class: "row" }, h("a", { class: "go", href: link(lesson, "edit") }, draft ? "Edit and publish" : "Edit lesson info"))) : null, asked.el, people ? people.el : null),
        h("div", null, h("section", { class: "box" }, h("h2", null, "Group answers (Discussion)"), h("p", { class: "small" }, "All groups. New answers appear by themselves."), groups, h("div", { class: "row" }, present)),
          me.canCreate ? h("section", { class: "box" }, h("h2", null, "Reflections"), reflectionList(lesson)) : null, lesson.canManage && !draft ? reportBox(lesson) : null, lesson.canManage && !draft ? exportBox(lesson) : null)));
    fill(root, lessonHead(lesson, "", h("div", { class: "prog" }, lesson.school)), page);
  }
  // Who has commented, joined and reflected. Looks again every 30 seconds while the page is on the screen.
  function participantBox(lesson) {
    var data = null, school = "", kind = "", gone = false, busyId = "", loading = false;
    var sum = h("p", { class: "small", role: "status" }, "Loading..."), err = h("p", { class: "msg", role: "alert" }), table = h("div", { class: "scroll" });
    var pick = h("select", { "aria-label": "School", hidden: true, onchange: function () { school = pick.value; draw(); } });
    var kinds = h("select", { "aria-label": "Category", hidden: true, onchange: function () { kind = kinds.value; draw(); } });
    var again = h("button", { type: "button", class: "text", onclick: load }, "Refresh");
    function show(d) { if (gone) return; data = d; err.textContent = ""; draw(); }
    function failed(x) { if (gone) return; if (x.code === "LOGIN") return problem(x); err.textContent = x.message; if (!data) sum.textContent = ""; }
    function load() {
      if (loading || busyId) return; loading = true; again.textContent = "Loading...";
      API.listParticipants(lesson.id).then(function (d) { if (!busyId) show(d); }).catch(failed).then(function () { loading = false; again.textContent = "Refresh"; });
    }
    function mark(p, joined) {
      if (busyId) return; busyId = p.id; draw();
      API.markJoined(lesson.id, p.id, joined).then(function (d) { busyId = ""; show(d); }, function (x) { busyId = ""; draw(); failed(x); });
    }
    function draw() {
      var schools = data.people.map(function (p) { return p.school; }).filter(function (s, i, a) { return a.indexOf(s) === i; }).sort();
      pick.hidden = schools.length < 2; if (document.activeElement !== pick) options(pick, [["", "All schools"]].concat(schools.map(function (s) { return [s, s]; })), school);
      var rows = data.people.filter(function (p) { return (!school || p.school === school) && (!kind || (p.category || "none") === kind); });
      var used = data.people.map(function (p) { return p.category || "none"; }).filter(function (s, i, a) { return a.indexOf(s) === i; }).sort();
      kinds.hidden = used.length < 2; if (document.activeElement !== kinds) options(kinds, [["", "All categories"]].concat(used.map(function (s) { return [s, s === "none" ? "No category" : s]; })), kind);
      function n(test) { return rows.filter(test).length + " / " + rows.length; }
      sum.textContent = "Commented " + n(function (p) { return p.comments; }) + "  ·  Joined " + n(function (p) { return p.joined; }) + "  ·  Reflected " + n(function (p) { return p.reflected; });
      fill(table, rows.length ? h("table", null, h("thead", null, h("tr", null, ["Name", "Comments", "Joined", "Reflection"].map(function (x) { return h("th", { scope: "col" }, x); }))),
        h("tbody", null, rows.map(function (p) {
          function button(text, to) { return h("button", { type: "button", class: "text", disabled: !!busyId, "aria-label": text + ": " + p.name, onclick: function () { mark(p, to); } }, busyId === p.id ? "Saving..." : text); }
          return h("tr", null, h("th", { scope: "row" }, p.name, h("span", { class: "n" }, [schools.length > 1 && !school ? p.school : "", kind ? "" : p.category].filter(Boolean).join(" · "))), h("td", { class: p.comments ? "yes" : "no" }, p.comments),
            h("td", null, p.joined ? [h("span", { class: "yes" }, "✓"), p.group ? h("span", { class: "n" }, " Group " + p.group) : null, p.marked && data.open ? [" ", button("Undo", false)] : null] : data.open ? button("Mark as joined", true) : h("span", { class: "no" }, "—")),
            h("td", null, p.reflected ? h("span", { class: "yes" }, "✓") : h("span", { class: "no" }, "—")));
        }))) : h("p", { class: "small" }, "No participants yet."));
    }
    var timer = setInterval(function () { if (!document.hidden) load(); }, 30000); load();
    return { el: h("section", { class: "box" }, h("div", { class: "listtop" }, h("h2", null, "Participants"), again), sum, h("div", { class: "row" }, pick, kinds), err, table), stop: function () { gone = true; clearInterval(timer); } };
  }

  // ---------- Report: check the data, copy the text for an AI, paste its answer, review and export ----------
  function reportBox(lesson) {
    var err = h("p", { class: "msg", role: "alert" }), ask = h("div", { class: "stackin", hidden: true }), started = lesson.state === "Report" || lesson.state === "Done", early = lesson.state === "Before";
    var go = h("button", { type: "button", class: "primary", disabled: early, onclick: function () { if (started) { location.hash = link(lesson, "report"); return; } ask.hidden = false; go.hidden = true; } }, started ? "Open report" : "Create report");
    var yes = h("button", { type: "button", class: "primary", onclick: function () {
      yes.disabled = true; yes.textContent = "Starting..."; err.textContent = "";
      API.setState(lesson.id, "Report").then(function (l) { if (err.isConnected) location.hash = link(l, "report"); }, function (x) { if (x.code === "LOGIN") return problem(x); yes.disabled = false; yes.textContent = "Yes, start"; err.textContent = x.message; });
    } }, "Yes, start");
    fill(ask, h("p", null, "This closes the discussion and the reflection. Participants cannot write any more. You can open them again with \"Status\"."), h("div", { class: "row" }, yes, h("button", { type: "button", class: "go", onclick: function () { ask.hidden = true; go.hidden = false; } }, "Cancel")));
    return h("section", { class: "box" }, h("h2", null, "Report"), h("p", { class: "small" }, early ? "You can create the report after the CPD." : "The system counts. An AI that you choose helps to write the text."), h("div", { class: "row" }, go), ask, err);
  }
  function saveFile(bytes, type, name) {
    var url = URL.createObjectURL(new Blob([bytes], { type: type })), a = h("a", { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
  }
  function fileName(lesson) { return lesson.theme.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "lesson"; }
  function showReport(lesson) {
    var R = window.CLP_REPORT, key = lesson.id + "/report", d = null, gone = false, step = 1, busy = false, changed = false;
    document.title = "Report - " + lesson.theme + " - " + APP;
    leave = function () { gone = true; };
    var v = kept(key) || { extra: "", answer: "", content: null, scope: "" }, page = h("main", { class: "report" }, h("p", { role: "status" }, "Loading..."));
    fill(root, h("header", { class: "top reporttop" }, h("div", { class: "l" }, h("a", { href: link(lesson, "manage") }, "← Lesson"), h("strong", null, "Create report")), h("div", { class: "prog" }, lesson.theme + " · " + lesson.subject + " " + lesson.grade + (lesson.cpdDate ? " · CPD " + day(lesson.cpdDate) : ""))), page);
    function keep() { kept(key, v); }
    function load(scope, done) {
      return API.getReport(lesson.id, scope).then(function (x) { if (gone) return; d = x; done(); }, function (x) {
        if (gone) return; if (x.code === "LOGIN") return problem(x);
        if (!d) fill(page, h("p", { class: "msg", role: "alert" }, x.message), h("p", null, h("a", { class: "go", href: link(lesson, "manage") }, "Back to Manage"))); else throw x;
      });
    }
    load(v.scope || undefined, function () {
      if (v.content && d.saved && v.rev !== d.saved.rev) changed = true; // saved again somewhere else since this text was typed
      if (!v.content && d.saved) { v.content = d.saved.content; v.rev = d.saved.rev; }
      if (v.rev === undefined) v.rev = d.saved ? d.saved.rev : 0;
      v.scope = d.scope; go(v.content ? 4 : 1);
    });
    function go(n) {
      step = n; var names = ["Check data", "Copy prompt", "Paste AI answer", "Review and export"];
      var steps = h("nav", { class: "steps", "aria-label": "Report steps" }, names.map(function (x, i) {
        return h("button", { type: "button", class: i + 1 === n ? "on" : i + 1 < n ? "past" : "", "aria-current": i + 1 === n ? "step" : null, disabled: i === 3 && !v.content, onclick: function () { go(i + 1); } }, (i + 1) + " " + x);
      }));
      fill(page, steps, [check, copy, paste, review][n - 1]()); window.scrollTo(0, 0);
    }
    function next(n, text) { return h("button", { type: "button", class: "primary", onclick: function () { go(n); } }, text); }
    function back(n) { return h("button", { type: "button", class: "go", onclick: function () { go(n); } }, "← Back"); }
    function counts() {
      return h("table", null, h("thead", null, h("tr", null, ["Criterion", "Good", "Improvement"].map(function (x) { return h("th", { scope: "col" }, x); }))),
        h("tbody", null, d.criteria.map(function (c) { return h("tr", null, h("th", { scope: "row" }, c.no + " " + c.name), h("td", null, c.good), h("td", null, c.improvement)); })));
    }

    function check() {
      var n = d.counts, err = h("p", { class: "msg", role: "alert" }), more = n.reflected > n.fromSchool, first = d.data.comments[0];
      function choice(scope, text, small) {
        var r = h("input", { type: "radio", name: "scope", checked: d.scope === scope, onchange: function () {
          var all = page.querySelectorAll("input[name=scope],.primary"); all.forEach(function (x) { x.disabled = true; }); err.textContent = "";
          load(scope, function () { v.scope = d.scope; keep(); if (step === 1) go(1); }).catch(function (x) { all.forEach(function (y) { y.disabled = false; }); page.querySelectorAll("input[name=scope]").forEach(function (y) { y.checked = false; }); r.checked = false; err.textContent = x.message; });
        } });
        return h("label", { class: "choice" }, r, h("span", null, text, h("span", { class: "n" }, " " + small)));
      }
      var extra = h("textarea", { class: "promptbox", rows: 4, value: v.extra, "aria-label": "Data from another source", oninput: function () { v.extra = extra.value; keep(); } });
      var other = h("div", { class: "stackin", hidden: !v.extra }, h("p", { class: "small" }, "This text goes to the AI together with the CPD data. Names in it are NOT replaced, so take them out first."), extra);
      return [h("div", null, h("h1", null, "Check the data"), h("p", { class: "small" }, "The system has collected the CPD data. Nothing leaves the system until you copy it yourself.")),
        h("div", { class: "tiles" }, h("div", null, h("b", null, n.participants), "Participants"), h("div", null, h("b", null, n.commented), "Commented (" + n.comments + (n.comments === 1 ? " comment)" : " comments)")), h("div", null, h("b", null, n.joined), "Joined the discussion"), h("div", null, h("b", null, n.reflected), "Wrote a reflection")),
        h("div", { class: "columns" }, h("div", null, h("section", { class: "box" }, h("h2", null, "Comments by criterion"), counts())),
          h("div", null, h("section", { class: "box" }, h("h2", null, "Also included"), h("p", null, "✓ Group answers (" + n.groups + (n.groups === 1 ? " group)" : " groups)")), h("p", null, "✓ Reflections (" + n.used + (more ? " of " + n.reflected : "") + ")"), h("p", null, d.rating ? "✓ Rating average (" + d.rating.average + ") and focus criteria" : "✓ Focus criteria. The rating average is shown from 3 reflections.")),
            h("section", { class: "box" }, h("h2", null, "Whose reflections to use"), h("div", { role: "radiogroup", "aria-label": "Whose reflections to use" }, choice("school", (d.school || "The lesson's school") + " only", "(" + n.fromSchool + ")"), choice("all", "All schools in this CPD", "(" + n.reflected + ")")),
              h("p", { class: "small" }, "Choose \"All schools\" for a joint CPD. The texts have no names. The numbers of people always count everybody."), err),
            h("section", { class: "box" }, h("h2", null, "Names"), h("p", { class: "okmsg" }, "✓ Names are replaced with Teacher A, B, C..."), first ? h("p", { class: "small" }, "Example: \"" + first.text.slice(0, 80) + "\" (" + first.by + ")") : null))),
        h("div", { class: "row" }, next(2, "Next: create prompt"), h("button", { type: "button", class: "text", onclick: function () { other.hidden = !other.hidden; } }, "or add data from another source")), other];
    }
    function copier(text, label, primary) { // the button says what happened; without the clipboard the text is selected
      var b = h("button", { type: "button", class: primary ? "primary" : "go", onclick: function () {
        function done(ok) { b.textContent = ok ? "✓ Copied" : "Select the text and copy it"; setTimeout(function () { b.textContent = label; }, 2500); }
        try { navigator.clipboard.writeText(text()).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
      } }, label); return b;
    }
    function copy() {
      var text = R.prompt(d.prompt, d.data, v.extra), n = R.words(text), parts = h("div", { class: "stackin" }), long = n > 6000;
      var area = h("textarea", { class: "promptbox", rows: 14, readonly: true, value: text, "aria-label": "Report prompt" });
      var cut = h("button", { type: "button", class: "go", onclick: function () {
        fill(parts, h("p", { class: "small" }, "Send the parts one by one, in the same AI chat. Wait for the AI to reply \"OK\" each time."), R.split(text, 3).map(function (p, i, a) {
          return h("div", { class: "row" }, copier(function () { return p; }, "Copy part " + (i + 1) + " of " + a.length), h("span", { class: "small" }, "About " + R.words(p).toLocaleString("en") + " words"));
        }));
      } }, "Split into 3 parts");
      return [h("div", null, h("h1", null, "Copy the prompt"), h("p", { class: "small" }, "Paste it into the AI you usually use (free or paid). Then copy the answer it gives.")),
        h("section", { class: "box" }, h("div", { class: "listtop" }, h("h2", null, "Report prompt"), h("span", { class: "small" }, "About " + n.toLocaleString("en") + " words · " + (long ? "long: use \"Split\" if needed" : "fits most AI tools"))), area,
          h("p", { class: "look" }, "Please look through the text first. Nicknames and wrong spellings of names may still be there. If you see one, delete it after you paste the text into the AI."),
          h("div", { class: "row" }, copier(function () { return text; }, "Copy prompt", true), cut, h("span", { class: "small" }, "Use \"Split\" if your AI tool says the text is too long.")), parts),
        h("div", { class: "row" }, back(1), next(3, "Next: paste the AI answer"))];
    }
    function paste() {
      var result = h("div", { class: "stackin", role: "status" });
      var area = h("textarea", { class: "promptbox", rows: 12, value: v.answer, "aria-label": "The AI's answer", oninput: function () { v.answer = area.value; keep(); look(); } });
      function look() {
        if (!area.value.trim()) return fill(result);
        var x = R.read(area.value);
        if (x.problem) return fill(result, h("p", { class: "warn" }, "Problem: " + x.problem), h("div", { class: "row" }, copier(function () { return R.repair(x.problem); }, "Copy repair prompt", true), h("span", { class: "small" }, "Paste it into the same AI chat, then paste the new answer here.")));
        fill(result, h("p", { class: "okmsg" }, "✓ Looks good. All 4 parts were found."), v.content ? h("p", { class: "small" }, "This replaces the text you have in step 4.") : null,
          h("div", { class: "row" }, h("button", { type: "button", class: "primary", onclick: function () { v.content = x.content; v.answer = ""; keep(); go(4); } }, "Next: review and edit")));
      }
      look();
      return [h("div", null, h("h1", null, "Paste the AI's answer"), h("p", { class: "small" }, "Copy the whole answer from the AI and paste it here. The system checks it.")), h("section", { class: "box" }, area, result), h("div", { class: "row" }, back(2))];
    }
    // Everything in the report, once for the screen and once for Word.
    function people() { var n = d.counts; return n.participants + (n.participants === 1 ? " participant" : " participants") + " · " + n.commented + " commented · " + n.joined + " joined · " + n.reflected + " reflected"; }
    function kindsLine() { var a = d.counts.categories || []; return a.length > 1 || (a[0] && a[0].name !== "Other") ? a.map(function (k) { return k.name + ": " + k.n; }).join(" · ") : ""; }
    function under() { return [lesson.school, lesson.subject + " " + lesson.grade, lesson.teacher ? "Teacher: " + lesson.teacher : "", lesson.cpdDate ? "CPD " + day(lesson.cpdDate) + " " + lesson.cpdDate.getFullYear() : ""].filter(Boolean).join(" · "); }
    function numbers() {
      var f = d.criteria.filter(function (c) { return c.focus; }).sort(function (a, b) { return b.focus - a.focus; }).map(function (c) { return c.no + " " + c.name + " (" + c.focus + ")"; });
      return [d.rating ? d.rating.question + " Average: " + d.rating.average + " / 5" : "", f.length ? "Teachers want to work on: " + f.join(", ") : ""].filter(Boolean);
    }
    function reflectionTitle() { return "Reflection summary" + (d.scope === "school" && d.counts.reflected > d.counts.fromSchool ? " (" + (d.school || "one school") + " only)" : ""); }
    function word() {
      var c = v.content, b = [["title", "CPD report: " + lesson.theme], ["small", under()], ["h", "Participation"], ["p", people() + (kindsLine() ? "\n" + kindsLine() : "")], ["h", "Comments by criterion"],
        ["table", [["Criterion", "Good", "Improvement"]].concat(d.criteria.map(function (x) { return [x.no + " " + x.name, x.good, x.improvement]; })), [5300, 1900, 2100]]];
      c.criteria.forEach(function (x) { if (!x.strengths && !x.improvements) return; b.push(["h", "Themes: criterion " + short(x.no)]); if (x.strengths) b.push(["p", x.strengths, "Strengths:"]); if (x.improvements) b.push(["p", x.improvements, "To improve:"]); });
      b.push(["h", "Discussion summary"], ["p", c.discussion || "No data."], ["h", reflectionTitle()], ["p", c.reflection || "No data."]); numbers().forEach(function (t) { b.push(["p", t]); });
      if (c.recommendations.length) { b.push(["h", "Recommendations"]); c.recommendations.forEach(function (t, i) { b.push(["p", t, i + 1 + "."]); }); }
      return R.docx(b);
    }
    function review() {
      var c = v.content, msg = h("p", { class: "small", role: "status" }), err = h("p", { class: "msg", role: "alert" }), end = h("div", { class: "stackin" });
      function edited() { keep(); msg.textContent = "Not saved yet."; }
      // fields: [label, get, set]
      function draft(title, fields) {
        var box = h("div", { class: "draftbox" });
        function showText() {
          fill(box, fields.map(function (f) { return f[1]() || fields.length === 1 ? h("p", { class: "tx" }, f[0] ? h("b", null, f[0] + " ") : null, f[1]() || "No text.") : null; }),
            h("div", null, h("button", { type: "button", class: "text", "aria-label": "Edit: " + title, onclick: write }, "✎ Edit")));
        }
        function write() {
          fill(box, fields.map(function (f) { var t = h("textarea", { rows: Math.min(10, Math.ceil((f[1]().length || 1) / 60) + 1), maxlength: f[3] || 3000, value: f[1](), "aria-label": f[0] || title, oninput: function () { f[2](t.value); edited(); } }); return h("div", { class: "field" }, f[0] ? h("b", null, f[0]) : null, t); }),
            h("div", { class: "row" }, h("button", { type: "button", class: "go", onclick: showText }, "Close"))); box.querySelector("textarea").focus();
        }
        showText(); return [title ? h("h3", null, title, h("span", { class: "from ai" }, "AI draft")) : null, box];
      }
      function save() {
        if (busy) return Promise.reject(new Error("Saving...")); busy = true; err.textContent = ""; msg.textContent = "Saving..."; var text = JSON.stringify(c);
        return API.saveReport(lesson.id, v.rev, d.scope, c).then(function (x) {
          busy = false; v.rev = x.rev; d.saved = { rev: x.rev, at: x.at, by: me.name || "you", content: x.content }; if (JSON.stringify(c) === text) { kept(key, null); msg.textContent = "✓ Saved " + hour(x.at); } else { keep(); msg.textContent = "Not saved yet."; }
        }, function (x) { busy = false; msg.textContent = ""; if (x.code === "LOGIN") { problem(x); throw x; } err.textContent = x.message; throw x; });
      }
      function finish() {
        if (lesson.state !== "Report") return;
        var b = h("button", { type: "button", class: "go", onclick: function () { b.disabled = true; API.setState(lesson.id, "Done").then(function (l) { lesson = l; fill(end, h("p", { class: "okmsg" }, "✓ The lesson is done.")); }, function (x) { if (x.code === "LOGIN") return problem(x); b.disabled = false; err.textContent = x.message; }); } }, "Mark the lesson as done");
        fill(end, h("p", { class: "small" }, "Is the report finished?"), b);
      }
      var out = h("button", { type: "button", class: "primary", onclick: function () {
        out.disabled = true; var name = fileName(lesson) + "-report.docx";
        saveFile(word(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document", name);
        save().then(function () { msg.textContent = "✓ Saved, and exported as " + name; finish(); }, function () { msg.textContent = "Exported as " + name + ", but not saved in the system."; }).then(function () { out.disabled = false; });
      } }, "Export to Word");
      if (d.saved && !kept(key)) msg.textContent = "Saved " + day(new Date(d.saved.at)) + " by " + d.saved.by; else if (kept(key)) msg.textContent = "Not saved yet.";
      if (d.saved && lesson.state === "Report") finish();
      var sys = function () { return h("span", { class: "from" }, "from system"); };
      return h("div", { class: "paper" }, h("section", { class: "box" }, h("h1", null, "CPD report: " + lesson.theme), h("p", { class: "small" }, under()),
        h("h3", null, "Participation", sys()), h("p", null, people()), kindsLine() ? h("p", null, kindsLine()) : null, h("h3", null, "Comments by criterion", sys()), counts(),
        c.criteria.map(function (x) { return draft("Themes: criterion " + short(x.no), [["Strengths:", function () { return x.strengths; }, function (t) { x.strengths = t; }, 1500], ["To improve:", function () { return x.improvements; }, function (t) { x.improvements = t; }, 1500]]); }),
        draft("Discussion summary", [["", function () { return c.discussion; }, function (t) { c.discussion = t; }]]), draft(reflectionTitle(), [["", function () { return c.reflection; }, function (t) { c.reflection = t; }]]),
        numbers().length ? [h("h3", null, "Reflection numbers", sys()), numbers().map(function (t) { return h("p", null, t); })] : null,
        draft("Recommendations", [["", function () { return c.recommendations.join("\n"); }, function (t) { c.recommendations = t.split("\n").map(function (x) { return x.trim(); }).filter(Boolean); }]])),
        h("div", { class: "side stackin" }, h("section", { class: "box" }, h("h2", null, "Review"), h("p", null, "Numbers come from the system and cannot be edited here. AI text can be edited. Check that the text matches what happened.")),
          h("section", { class: "box" }, changed ? h("p", { class: "look" }, "Someone saved a newer report. ", h("button", { type: "button", class: "text", onclick: function () { v.content = d.saved.content; v.rev = d.saved.rev; changed = false; kept(key, null); go(4); } }, "Show the newer one")) : null, out,
            h("button", { type: "button", class: "go", onclick: function () { save().then(finish, function () {}); } }, "Save draft"), back(3), msg, err, end)));
    }
  }

  // ---------- Data files (CSV) ----------
  function csv(d) {
    return "\ufeff" + [d.head].concat(d.rows).map(function (r) { // the first mark tells Excel that names may have accents
      return r.map(function (v) {
        var t = String(v === null || v === undefined ? "" : v);
        if (typeof v === "string" && /^[=+\-@\t\r]/.test(t)) t = "'" + t; // Excel must not run a text as a formula
        return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
      }).join(",");
    }).join("\r\n") + "\r\n";
  }
  var FILES = [["participants", "Participants"], ["comments", "Comments"], ["answers", "Group answers"], ["reflections", "Reflections"]];
  // The four tables in one file, one below the other, each with its title.
  function allData(lesson) {
    return Promise.all(FILES.map(function (f) { return API.exportData(lesson.id, f[0]); })).then(function (all) {
      var rows = [];
      all.forEach(function (d, i) { rows.push([], [FILES[i][1]]); rows = rows.concat(d.rows.length ? [d.head].concat(d.rows) : [["No data yet."]]); });
      return { head: ["Lesson", lesson.theme], rows: rows, count: all.reduce(function (n, d) { return n + d.rows.length; }, 0) };
    });
  }
  function exportBox(lesson) {
    var msg = h("p", { class: "small", role: "status" });
    function button(kind, text) {
      var b = h("button", { type: "button", class: "go", onclick: function () {
        if (b.disabled) return; b.disabled = true; b.textContent = "Preparing..."; msg.textContent = "";
        (kind === "all" ? allData(lesson) : API.exportData(lesson.id, kind)).then(function (d) {
          var count = d.count === undefined ? d.rows.length : d.count;
          if (!count) { msg.textContent = "There is no data in this file yet."; return; }
          var url = URL.createObjectURL(new Blob([csv(d)], { type: "text/csv;charset=utf-8" })), name = (lesson.theme.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "lesson") + "-" + kind + ".csv";
          var a = h("a", { href: url, download: name }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
          msg.textContent = "Saved: " + name + " (" + count + (count === 1 ? " row)" : " rows)");
        }).catch(function (x) { if (x.code === "LOGIN") return problem(x); msg.textContent = x.message; }).then(function () { b.disabled = false; b.textContent = text; });
      } }, text);
      return b;
    }
    return h("section", { class: "box" }, h("h2", null, "Export (CSV)"), h("p", { class: "small" }, "You can open these files in Excel or Google Sheets. They include people's names, so share them with care." + (me.role === "School Admin" ? " Reflections are from your school only." : "")),
      h("div", { class: "row" }, FILES.map(function (f) { return button(f[0], f[1]); })), h("div", { class: "row" }, button("all", "All in one file")), msg);
  }
  function questionBox(lesson, talk, saved) {
    var body = h("div", { class: "stackin" }), editing = false;
    function view() {
      editing = false; var q = talk().questions;
      fill(body, q.length ? h("ol", { class: "gqlist" + (q.length > 1 ? "" : " one") }, q.map(function (x) { return h("li", null, x.text); })) : null,
        h("p", { class: "small" }, (q.length ? "" : "Not set yet. ") + "Participants see the questions when the discussion opens."), h("div", { class: "row" }, h("button", { type: "button", class: "go", onclick: edit }, q.length ? "Edit" : "Set the questions")));
    }
    function edit() {
      editing = true;
      var now = talk().questions, known = now.map(function (x) { return x.id; }), rows = h("div", { class: "stackin" }), err = h("p", { class: "err", role: "alert" });
      var more = h("button", { type: "button", class: "text", onclick: function () { line({ id: "", text: "" }).focus(); } }, "+ Add a question"), save = h("button", { type: "submit", class: "primary" }, "Save");
      function line(x) {
        var t = h("textarea", { rows: "2", maxlength: "300", value: x.text, "data-id": x.id }); rows.appendChild(t); number(); return t;
      }
      function number() { Array.prototype.forEach.call(rows.children, function (t, i) { t.setAttribute("aria-label", "Question " + (i + 1)); t.placeholder = "Question " + (i + 1); }); more.hidden = rows.children.length >= talk().max; }
      (now.length ? now : [{ id: "", text: "" }]).forEach(line);
      fill(body, h("form", { class: "stackin", onsubmit: function (e) {
        e.preventDefault(); if (save.disabled) return; save.disabled = true; save.textContent = "Saving..."; err.textContent = "";
        API.saveQuestions(lesson.id, Array.prototype.map.call(rows.children, function (t) { return { id: t.getAttribute("data-id"), text: t.value }; }), known).then(function (d) { saved(d); view(); }, function (x) {
          if (x.code === "LOGIN") return problem(x); err.textContent = x.message; save.disabled = false; save.textContent = "Save";
        });
      } }, h("p", { class: "small" }, "Up to " + talk().max + ". To remove a question, leave it empty."), rows, more, err, h("div", { class: "row" }, save, h("button", { type: "button", class: "text", onclick: view }, "Cancel"))));
      rows.firstChild.focus();
    }
    view();
    return { el: h("section", { class: "box" }, h("h2", null, "Guiding Questions"), body), update: function () { if (!editing) view(); } };
  }

  // ---------- New lesson and editing ----------
  function showForm(v, lesson, form) {
    if (!me.canCreate) return problem(new Error("You do not have access to this."));
    loading();
    (form || API.lessonForm(list.box)).then(function (o) {
      if (v !== visit) return;
      var isNew = !lesson, draft = isNew || lesson.state === "Draft", l = lesson || {}, files = isNew ? [] : lesson.files, waiting = [], preview = null, shown = "";
      document.title = (isNew ? "New lesson" : "Edit lesson") + " - " + APP;
      var school = lesson ? o.schools.filter(function (s) { return s.id === lesson.schoolId; })[0] : o.schools[0];
      if (!school) return problem(new Error("Your school is not set yet. Please ask your administrator."));

      function input(id, attrs) { var a = { id: id, oninput: check }; for (var k in attrs) a[k] = attrs[k]; return h("input", a); }
      function field(el, label, need, help) { return h("div", { class: "field" }, h("label", { for: el.id }, label, need ? h("i", null, " *") : null), el, help ? h("p", { class: "small" }, help) : null); }
      function choice(id, items, cur, change) {
        var s = h("select", { id: id, onchange: function () { if (change) change(); check(); } });
        if (cur && !items.some(function (x) { return x[0] === cur; })) items = items.concat([[cur, (id === "teacher" ? l.teacher : cur) || cur]]);
        options(s, [["", "Choose", true]].concat(items), cur || ""); return s;
      }
      function pairs(a) { return a.map(function (x) { return [x, x]; }); }
      function people() { return school.people.map(function (x) { return [x.id, x.name]; }).concat([OTHER]); }

      var theme = input("theme", { type: "text", maxlength: "120", value: l.theme || "" });
      var OTHER = ["other", "Not in the list: type a name"]; // for example a student teacher with no account
      var teacher = choice("teacher", people(), l.teacherId || (l.teacherName ? "other" : ""), function () { typed.hidden = teacher.value !== "other"; if (!typed.hidden) teacherName.focus(); });
      var teacherName = input("teacherName", { type: "text", maxlength: "80", autocomplete: "off", value: l.teacherName || "" });
      var typed = field(teacherName, "Teacher's name", true, "No email or account is needed."); typed.hidden = teacher.value !== "other";
      var lessonDate = input("lessonDate", { type: "date", value: l.lessonDate || "" });
      var subject = choice("subject", pairs(o.subjects), l.subject), grade = choice("grade", pairs(o.grades), l.grade);
      var video = input("video", { type: "url", placeholder: "Paste the link here", value: l.video ? "https://youtu.be/" + l.video : "", oninput: function () { if (videoId() !== okFor) allowed.checked = false; check(); showVideo(); } });
      var allowed = h("input", { type: "checkbox", id: "videoOk", checked: !!l.videoOk, onchange: function () { okFor = videoId(); check(); } }), okFor = l.video || "";
      var cpdDate = input("cpdDate", { type: "date", value: l.cpdText || "" });
      var aim = input("aim", { type: "text", maxlength: "300", placeholder: "What should pupils be able to do?", value: l.aim || "" });
      var focus = input("focus", { type: "text", maxlength: "300", placeholder: "What would you like colleagues to look at?", value: l.focus || "" });
      var schoolPick = isNew && o.schools.length > 1 ? choice("school", o.schools.map(function (s) { return [s.id, s.name]; }), school.id, function () {
        school = o.schools.filter(function (s) { return s.id === schoolPick.value; })[0];
        options(teacher, [["", "Choose", true]].concat(people()), ""); typed.hidden = true;
      }) : null;

      // Video check
      var frame = h("div", { class: "frame" }), videoMsg = h("p", { class: "small", role: "status" }, "After pasting, the video appears here so you can check that it plays."), videoBox = h("div", { class: "preview", hidden: true }, frame);
      function videoId() { var m = video.value.trim().match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})(?![\w-])/); return m ? m[1] : ""; }
      function stopVideo() { if (preview) preview.destroy(); preview = null; fill(frame); }
      function showVideo() {
        var id = videoId(); if (id && id === shown) return;
        stopVideo(); shown = id; videoBox.hidden = !id;
        videoMsg.textContent = id ? "Play the video to check it." : video.value.trim() ? "This is not a YouTube link. Copy the link from YouTube again." : "After pasting, the video appears here so you can check that it plays.";
        if (id) preview = window.CLP_PLAYER.create(frame, id, { ready: function () {}, error: function (m) { videoMsg.textContent = m; } });
      }
      leave = stopVideo;

      // Lesson plan files: sent at once for a saved lesson, after saving for a new one
      var fileList = h("ul", { class: "files" }), fileMsg = h("p", { class: "msg", role: "alert" });
      var pickFile = h("input", { id: "plan", type: "file", class: "sr", multiple: true, accept: "application/pdf,image/jpeg,image/png", onchange: function () {
        var chosen = Array.prototype.slice.call(pickFile.files); pickFile.value = ""; fileMsg.textContent = "";
        var good = chosen.filter(function (f) { return /^(application\/pdf|image\/jpeg|image\/png)$/.test(f.type); });
        if (good.length < chosen.length) fileMsg.textContent = "Use PDF, JPEG or PNG files.";
        if (files.length + waiting.length + good.length > 6) { fileMsg.textContent = "A lesson can have up to 6 files."; return; }
        if (isNew) { waiting = waiting.concat(good); drawFiles(); return; }
        if (good.length) busy(addBtn, "Sending...", function () {
          return good.reduce(function (p, f) { return p.then(function () { return sendFile(lesson.id, f); }).then(function (a) { files = lesson.files = a; drawFiles(); }); }, Promise.resolve()).catch(function (e) { fileMsg.textContent = e.message; });
        });
      } });
      var addBtn = h("button", { type: "button", class: "go", onclick: function () { pickFile.click(); } }, "Add files");
      function drawFiles() {
        fill(fileList, files.map(function (f) {
          var del = h("button", { type: "button", class: "text", onclick: function () {
            if (!del.classList.contains("sure")) { del.classList.add("sure"); del.textContent = "Tap again to delete"; return; }
            busy(del, "Deleting...", function () { return API.deleteFile(lesson.id, f.id).then(function (a) { files = lesson.files = a; drawFiles(); }, function (e) { fileMsg.textContent = e.message; }); });
          } }, "Delete");
          return h("li", null, h("span", null, f.name, h("span", { class: "n" }, " · " + size(f.size))), del);
        }), waiting.map(function (f) {
          return h("li", null, h("span", null, f.name, h("span", { class: "n" }, " · will be sent when you save")), h("button", { type: "button", class: "text", onclick: function () { waiting.splice(waiting.indexOf(f), 1); drawFiles(); } }, "Remove"));
        }));
      }

      // Saving
      var need = h("p", { class: "need" }), err = h("p", { class: "err", role: "alert" });
      var save = h("button", { type: "button", class: "go", onclick: function () { send(save, false); } }, draft ? "Save draft" : "Save changes");
      var publish = draft ? h("button", { type: "button", class: "primary", onclick: function () { send(publish, true); } }, "Publish") : null;
      function empty(a) { return a.filter(function (x) { return !x[1]; }).map(function (x) { return x[0]; }); }
      function check() {
        err.textContent = "";
        var first = empty([["Theme", theme.value.trim()], ["Teacher", teacher.value === "other" ? teacherName.value.trim() : teacher.value], ["Lesson date", lessonDate.value], ["Subject", subject.value], ["Grade / class", grade.value]]);
        var then = empty([["YouTube link", videoId()], ["CPD date", cpdDate.value], ["permission to show the video", allowed.checked || (!draft && videoId() === l.video)]]);
        need.textContent = draft ? (first.length ? "To save a draft, still needed: " + first.join(", ") : then.length ? "To publish, still needed: " + then.join(", ") : "") : first.concat(then).length ? "Still needed: " + first.concat(then).join(", ") : "";
        save.disabled = !!(first.length || (!draft && then.length));
        if (publish) publish.disabled = !!(first.length || then.length);
      }
      function send(btn, pub) {
        err.textContent = "";
        var data = { schoolId: school.id, theme: theme.value, teacherId: teacher.value === "other" ? "" : teacher.value, teacherName: teacher.value === "other" ? teacherName.value : "", subject: subject.value, grade: grade.value, lessonDate: lessonDate.value, video: video.value, videoOk: allowed.checked && !!videoId(), cpdDate: cpdDate.value, aim: aim.value, focus: focus.value };
        busy(btn, pub ? "Publishing..." : "Saving...", function () {
          return API.saveLesson(isNew ? "" : lesson.id, data, pub).then(function (saved) {
            var bad = [];
            return waiting.reduce(function (p, f) { return p.then(function () { btn.textContent = "Sending files..."; return sendFile(saved.id, f); }).catch(function (e) { bad.push(f.name + ": " + e.message); }); }, Promise.resolve()).then(function () {
              flash = (pub ? "Published. Participants can see this lesson now." : "Saved.") + (bad.length ? " These files were not added. " + bad.join(" ") : "");
              if (v === visit) location.hash = link(saved, "manage");
            });
          }, function (e) { if (e.code === "LOGIN") return problem(e); err.textContent = e.message; });
        }).then(function () { if (v === visit) { var keep = err.textContent; check(); err.textContent = keep; } });
      }

      fill(root, h("header", { class: "top lessontop" }, h("div", { class: "l" }, h("a", { href: isNew ? "#/" : link(lesson, "manage") }, isNew ? "← Lessons" : "← Manage"), h("strong", null, isNew ? "New lesson" : lesson.theme)),
          h("span", { class: "tag s-" + (isNew ? "Draft" : lesson.state) }, isNew ? "Draft" : lesson.state), h("div", { class: "prog" }, schoolPick ? "" : school.name)),
        h("main", { class: "formpage" }, h("h1", null, isNew ? "New lesson" : "Edit lesson"), draft ? h("p", { class: "small" }, "Fill in the basics and save as a draft. Complete the rest before you publish.") : null,
          h("section", { class: "box" }, h("h2", null, "Basic information"), h("p", { class: "small" }, draft ? "Needed to save a draft" : ""),
            schoolPick ? field(schoolPick, "School", true) : null, field(theme, "Theme (lesson title)", true),
            h("div", { class: "two" },
              h("div", null, field(teacher, "Teacher", true), h("p", { class: "small" }, "Choose from the registered people of the school, or type a name."), typed),
              field(lessonDate, "Lesson date", true), field(subject, "Subject", true), field(grade, "Grade / class", true))),
          h("section", { class: "box" }, h("h2", null, "Needed to publish"), h("p", { class: "small" }, "Participants can see the lesson once these are filled in and you publish it."),
            field(video, "YouTube link (unlisted)", true), videoMsg, videoBox,
            h("label", { class: "choice" }, allowed, h("span", null, "I have permission to show this video to the participants, also from the people who can be seen in it.", h("i", null, " *"))),
            h("div", { class: "two" }, field(cpdDate, "CPD date", true), h("div", { class: "field" }, h("b", null, "Evaluation criteria"), h("div", { class: "fixed" }, o.criteria), h("p", { class: "small" }, "Fixed for the pilot.")))),
          h("section", { class: "box" }, h("h2", null, "Optional"), h("p", { class: "small" }, "Helps participants prepare"),
            h("div", { class: "two" }, field(aim, "Aim (one line)"), field(focus, "Please look at (one line)")),
            h("div", { class: "field" }, h("label", { for: "plan" }, "Lesson plan"), h("p", { class: "small" }, "PDF, JPEG or PNG. Up to 6 files, 5 MB each."), fileList, fileMsg, h("div", { class: "row" }, addBtn, pickFile))),
          need, err, h("div", { class: "row" }, save, publish)));
      drawFiles(); check(); showVideo();
    }).catch(problem);
  }

  // The page with the video and the comments: "Before", "Discussion" when talk (the discussion data) is given, "Reflection" when after (the page data) is given.
  function before(lesson, comments, head, drawProgress, talk, marks, after) {
    var filter = { mine: false, type: "", person: "", criterion: 0 }, open = null; // open: { id, mode } for reply, edit, delete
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

    // New comments of the others: asks every few seconds while the page is on the screen, less often when the back end is slow.
    var EVERY = 5000, gone = false, asking = false, mark = marks.mark, talked = marks.talk, next = 0;
    var panel = talk ? discussionPanel(lesson, talk, drawProgress) : null;
    var reflect = after ? reflectionPanel(lesson, after, drawProgress, function (sec) { player.seek(sec); box.scrollIntoView({ block: "nearest" }); }) : null;
    function later(ms) { clearTimeout(next); if (!gone && API.hasLogin && !reflect) next = setTimeout(ask, ms); }
    function ask() {
      if (gone || asking || document.hidden) return; // wake() starts it again
      asking = true; var began = Date.now(), wait = 30000;
      API.news(lesson.id).then(function (d) {
        wait = Math.max(EVERY, (Date.now() - began) * 2) + Math.random() * 1000;
        if (gone || !panel || d.talk === talked) return d;
        var turn = panel.turn();
        return API.getDiscussion(lesson.id).then(function (t) { if (!gone && turn === panel.turn()) { talked = d.talk; panel.update(t); } return d; }); // an answer older than the person's last tap is not used
      }).then(function (d) {
        if (gone || d.mark === mark) return;
        if (busyList()) return; // not while the person is writing in the list: tries again next time
        return API.listComments(lesson.id).then(function () { if (gone || busyList()) return; mark = d.mark; return reload(null, true); });
      }).catch(function (x) { if (!gone && x.code === "LOGIN") problem(x); }).then(function () { asking = false; later(wait); });
    }
    function busyList() { return !!open || comments.some(function (c) { return c.busy; }); }
    function wake() { if (!document.hidden) later(0); }
    document.addEventListener("visibilitychange", wake);
    later(EVERY);
    soft = function (d) { // newer data than what was shown first
      mark = d.marks.mark; talked = d.marks.talk; if (panel && panel.turn()) talked = null; else { drawProgress(d.lesson); if (panel) panel.update(d.talk); if (reflect) reflect.update(d); }
      if (busyList()) mark = null; else reload(null, true);
    };
    leave = function () { gone = true; clearTimeout(next); clearInterval(timer); document.removeEventListener("visibilitychange", wake); player.destroy(); };

    // Lesson information
    var tabInfo = h("button", { type: "button", role: "tab", onclick: function () { tab(true); } }, "Overview");
    var tabPlan = h("button", { type: "button", role: "tab", onclick: function () { tab(false); } }, "Lesson plan");
    var paneInfo = h("div", { role: "tabpanel" }, h("h1", null, lesson.theme),
      h("div", { class: "meta" }, h("span", { class: "tag sub-" + lesson.subject }, lesson.subject + " · " + lesson.grade), h("span", null, "Teacher: " + lesson.teacher),
        h("span", null, lesson.cpdDate ? "CPD: " + day(lesson.cpdDate) + " (" + near(lesson.days) + ")" : "CPD date not set")),
      lesson.aim ? h("p", { class: "aim" }, h("b", null, "Aim: "), lesson.aim) : null);
    var panePlan = h("div", { role: "tabpanel" }, planFiles(lesson));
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
      e.preventDefault(); if (post.disabled) return; post.disabled = true; post.textContent = "Posting..."; msg.textContent = "";
      draft.key = draft.key || newKey();
      API.addComment(lesson.id, { type: draft.type, criterion: draft.criterion, text: draft.text, sec: draft.sec === null ? player.time() : draft.sec, key: draft.key }).then(function (c) {
        draft.text = ta.value = ""; draft.sec = null; draft.key = null; draft.criterion = 0; f.draw(); ta.blur(); hint();
        filter.mine = false; filter.type = filter.person = ""; filter.criterion = 0;
        if (pausedByUs) player.play(); pausedByUs = false;
        return reload(c.id);
      }).catch(oops).then(function () { post.disabled = false; post.textContent = "Post"; });
    } }, f.row, f.sel, ta, msg,
      h("div", { class: "row" }, post, h("button", { type: "button", class: "text", onclick: function () { draft.sec = player.time(); hint(); } }, "Reset time"), at),
      h("label", { class: "pause" }, pause, "Pause the video while I write"));

    // Comment list
    var title = h("h2"), items = h("div", { class: "items" });
    var fMine = h("button", { type: "button", class: "chip", onclick: function () { filter.mine = !filter.mine; drawList(); } }, "Mine");
    var fGood = h("button", { type: "button", class: "chip g", onclick: function () { filter.type = filter.type === "Good" ? "" : "Good"; drawList(); } }, "Good");
    var fImp = h("button", { type: "button", class: "chip i", onclick: function () { filter.type = filter.type === "Improvement" ? "" : "Improvement"; drawList(); } }, "Improvement");
    var fWho = h("select", { class: "chip", "aria-label": "By person", onchange: function () { filter.person = fWho.value; drawList(); } });

    var fCrit = h("select", { class: "chip", "aria-label": "By criterion", onchange: function () { filter.criterion = +fCrit.value; drawList(); } });
    var again = h("button", { type: "button", class: "text again", onclick: function () { refresh(); } }, "Refresh");

    function refresh() {
      if (again.disabled) return; again.disabled = true; again.textContent = "Loading...";
      API.listComments(lesson.id).then(function () { if (!open) return reload(); }).catch(oops).then(function () { again.disabled = false; again.textContent = "Refresh"; });
    }
    function reload(showId, quiet) { // quiet: new comments of the others, without moving what the person is reading
      return Promise.all([API.listComments(lesson.id, true), API.getLesson(lesson.id, true)]).then(function (r) {
        if (gone || (quiet && JSON.stringify(r[0]) === JSON.stringify(comments))) return;
        var had = {}, top = quiet && anchor(); comments.forEach(function (c) { had[c.id] = 1; });
        if (!quiet) msg.textContent = "";
        comments = r[0]; drawProgress(r[1]); tick(); drawList();
        if (quiet) {
          comments.forEach(function (c) { var e = !had[c.id] && row(c.id); if (e) e.classList.add("new"); });
          var stay = top && row(top.id), by = stay ? stay.getBoundingClientRect().top - top.y : 0;
          if (by) { if (items.scrollHeight > items.clientHeight + 1) items.scrollTop += by; else window.scrollBy(0, by); }
        }
        var el = showId && items.querySelector('[data-id="' + showId + '"]');
        if (el) { el.classList.add("new"); items.scrollTop += el.getBoundingClientRect().top - items.getBoundingClientRect().top - 20; }
      });
    }
    function row(id) { return items.querySelector('[data-id="' + id + '"]'); }
    function anchor() { // the first comment on the screen, when the person has scrolled into the list
      var limit = Math.max(items.getBoundingClientRect().top, box.getBoundingClientRect().bottom < window.innerHeight / 2 && window.innerWidth < 900 ? box.getBoundingClientRect().bottom : 0);
      var all = items.querySelectorAll(".cm");
      if (!all.length || all[0].getBoundingClientRect().top >= limit) return null;
      for (var i = 0; i < all.length; i++) { var r = all[i].getBoundingClientRect(); if (r.bottom > limit) return { id: all[i].getAttribute("data-id"), y: r.top }; }
      return null;
    }
    function drawList() {
      if (reflect) return reflect.comments(comments);
      var live = comments.filter(function (c) { return !c.deleted; }), people = [], seen = {};
      live.forEach(function (c) { if (!seen[c.authorId]) { seen[c.authorId] = 1; people.push([c.authorId, c.mine ? c.author + " (you)" : c.author]); } });
      if (filter.person && !seen[filter.person]) filter.person = "";
      options(fWho, [["", "By person"]].concat(people), filter.person);
      options(fCrit, [["0", "By criterion"]].concat(criteria.map(function (c) { // how many comments for each criterion
        function n(type) { return live.filter(function (x) { return x.criterion === c.no && x.type === type; }).length; }
        return [String(c.no), c.no + " " + c.name + ": " + n("Good") + " Good, " + n("Improvement") + " Improvement"];
      })), String(filter.criterion));
      fMine.setAttribute("aria-pressed", filter.mine); fGood.setAttribute("aria-pressed", filter.type === "Good"); fImp.setAttribute("aria-pressed", filter.type === "Improvement");
      var on = filter.mine || filter.type || filter.person || filter.criterion;
      var shown = comments.filter(function (c) {
        return !on || (!c.deleted && (!filter.mine || c.mine) && (!filter.type || c.type === filter.type) && (!filter.person || c.authorId === filter.person) && (!filter.criterion || c.criterion === filter.criterion));
      });
      title.textContent = "Comments (" + (on ? shown.length + " of " + live.length : live.length) + ")";
      fill(items, shown.length ? (panel ? folded(shown) : shown.map(item)) : h("p", { class: "empty" }, on ? "No comments match." : "No comments yet. Write the first one."));
    }
    // In the discussion the comments are in one fold for each criterion. The one with the most comments is open first.
    var order = [], unfolded = {};
    function folded(shown) {
      var by = {}; shown.forEach(function (c) { (by[c.criterion] = by[c.criterion] || []).push(c); });
      var fresh = Object.keys(by).filter(function (k) { return order.indexOf(k) < 0; }).sort(function (a, b) { return by[b].length - by[a].length || a - b; });
      if (!order.length && fresh.length) unfolded[fresh[0]] = true;
      order = order.concat(fresh);
      return order.filter(function (k) { return by[k]; }).map(function (k) {
        var cr = criterion(+k), n = by[k].filter(function (c) { return !c.deleted; }).length;
        return h("section", { class: "fold" }, h("button", { type: "button", class: "foldtop", "aria-expanded": !!unfolded[k] + "", onclick: function () { unfolded[k] = !unfolded[k]; drawList(); } },
          h("span", { "aria-hidden": "true" }, unfolded[k] ? "▾ " : "▸ "), "Criterion " + k + (cr ? " · " + cr.name : "") + " (" + n + ")"), unfolded[k] ? by[k].map(item) : null);
      });
    }
    function setOpen(id, mode) { open = open && open.id === id && open.mode === mode ? null : { id: id, mode: mode }; drawList(); var t = items.querySelector(".sub textarea"); if (t) t.focus({ preventScroll: true }); }
    function item(c) {
      var replies = c.replies.map(function (r) { 
        var del = r.mine ? h("button", { type: "button", class: "text", onclick: function () {
          if (!del.classList.contains("sure")) { del.classList.add("sure"); del.textContent = "Tap again to delete"; return; }
          del.disabled = true; del.textContent = "Deleting..."; API.deleteReply(lesson.id, r.id).then(function () { return reload(); }).catch(function (x) { oops(x); drawList(); });
        } }, "Delete") : null;
        return h("div", { class: "rep" }, r.text, h("span", { class: "n" }, " · " + (r.mine ? "you" : r.author)), del ? " " : null, del);
      });
      if (c.deleted) return h("div", { class: "cm", "data-id": c.id }, h("span", { class: "n" }, "This comment was deleted."), replies);
      var cr = criterion(c.criterion), mode = open && open.id === c.id ? open.mode : "";
      if (mode === "edit") return h("div", { class: "cm", "data-id": c.id }, editor(c), replies);
      return h("div", { class: "cm", "data-id": c.id },
        h("div", null,
          h("button", { type: "button", class: "t", "aria-label": "Play from " + clock(c.sec), onclick: function () { pausedByUs = false; player.seek(c.sec); } }, clock(c.sec)),
          h("span", { class: "cb " + (c.type === "Good" ? "g" : "i"), title: wording(cr, c.type) }, c.type + " · " + c.criterion),
          h("span", { class: "tx" }, c.text), h("span", { class: "n" }, " · " + (c.mine ? "you" : c.author) + (c.edited ? " · edited" : ""))),
        h("div", { class: "b" },
          h("button", { type: "button", class: "like" + (c.liked ? " liked" : ""), "aria-pressed": c.liked, "aria-label": "Like, " + c.likes, onclick: function () { like(c); } }, "👍 " + c.likes),
          h("button", { type: "button", onclick: function () { setOpen(c.id, "reply"); } }, "Reply"),
          c.mine ? h("button", { type: "button", onclick: function () { setOpen(c.id, "edit"); } }, "Edit") : null,
          c.mine ? h("button", { type: "button", onclick: function () { setOpen(c.id, "delete"); } }, "Delete") : null),
        mode === "delete" ? h("div", { class: "sub row" }, "Delete this comment?",
          h("button", { type: "button", class: "danger", onclick: function (e) {
            e.target.disabled = true; e.target.textContent = "Deleting...";
            API.deleteComment(lesson.id, c.id).then(function () { open = null; return reload(); }).catch(function (x) { oops(x); drawList(); });
          } }, "Delete"),
          h("button", { type: "button", class: "text", onclick: function () { open = null; drawList(); } }, "Cancel")) : null,
        replies, mode === "reply" ? replier(c) : null);
    }
    function like(c) { // shown at once; the answer from the back end comes later
      if (c.busy) return; c.busy = true;
      c.liked = !c.liked; c.likes += c.liked ? 1 : -1; drawLikes(c);
      API.setLike(lesson.id, c.id, c.liked).then(function () { if (!open) return reload(); }).catch(function (x) { c.liked = !c.liked; c.likes += c.liked ? 1 : -1; oops(x); drawLikes(c); }).then(function () { c.busy = false; });
    }
    function drawLikes(c) {
      var b = items.querySelector('[data-id="' + c.id + '"] .like'); if (!b) return;
      b.classList.toggle("liked", c.liked); b.setAttribute("aria-pressed", c.liked); b.setAttribute("aria-label", "Like, " + c.likes); b.textContent = "👍 " + c.likes;
    }
    function subForm(t, label, extra, send) {
      var m = h("p", { class: "msg", role: "alert" }), go = h("button", { type: "submit", class: "primary" }, label);
      return h("form", { class: "sub", onsubmit: function (e) {
        e.preventDefault(); if (go.disabled) return; go.disabled = true; go.textContent = "Saving..."; m.textContent = "";
        send().then(function () { open = null; return reload(); }).catch(function (x) { if (x.code === "LOGIN") return problem(x); m.textContent = x.message; go.disabled = false; go.textContent = label; });
      } }, extra, t, m, h("div", { class: "row" }, go,
        h("button", { type: "button", class: "text", onclick: function () { open = null; drawList(); } }, "Cancel")));
    }
    function replier(c) {
      var t = h("textarea", { rows: "2", maxlength: "1000", "aria-label": "Reply", placeholder: "Write a reply..." });
      var key = newKey();
      return subForm(t, "Reply", null, function () { return API.addReply(lesson.id, c.id, t.value, key); });
    }
    function editor(c) {
      var val = { type: c.type, criterion: c.criterion }, ef = fields(val), t = h("textarea", { rows: "3", maxlength: "1000", "aria-label": "Comment", value: c.text });
      return subForm(t, "Save", [ef.row, ef.sel], function () { return API.editComment(lesson.id, c.id, { type: val.type, criterion: val.criterion, text: t.value }); });
    }
    function oops(x) { if (x.code === "LOGIN") return problem(x); msg.textContent = x.message; }

    hint(); drawList();
    var listBox = h("section", { class: "list" }, h("div", { class: "listtop" }, title, API.hasLogin ? again : null), h("div", { class: "chips" }, fMine, fGood, fImp, fWho, fCrit), items);
    if (reflect) return fill(root, head, h("main", { class: "lesson talk reflect" },
      h("div", { class: "left" }, h("div", { class: "video" }, box, h("div", { class: "ctl" }, line, now, " · white marks = comments"), warn), info),
      h("div", { class: "middle" }, reflect.reference), reflect.form));
    if (panel) {
      var main = h("main", { class: "lesson talk" }), toC = h("button", { type: "button", onclick: function () { side(false); } }, "Comments"), toA = h("button", { type: "button", onclick: function () { side(true); } }, "Group answer");
      var side = function (answer) { main.classList.toggle("answering", answer); toC.setAttribute("aria-pressed", !answer); toA.setAttribute("aria-pressed", answer); };
      side(false);
      add(main, [h("div", { class: "left" }, h("div", { class: "video" }, box, h("div", { class: "ctl" }, line, now, " · white marks = comments"), warn), info),
        h("div", { class: "middle" }, panel.questions, h("div", { class: "switch", role: "group", "aria-label": "Show" }, toC, toA), listBox, msg), panel.answers]);
      return fill(root, head, main);
    }
    fill(root, head, sampleBar(), h("main", { class: "lesson" },
      h("div", { class: "left" }, h("div", { class: "video" }, box, h("div", { class: "ctl" }, line, now, " · white marks = comments"), warn), info),
      h("div", { class: "side" }, listBox, form)));
  }

  // ---------- Discussion: Guiding Questions, "I joined" and the group's answers ----------
  // What a person is writing stays on this device until it is saved, also when the phone loads the page again.
  function kept(key, value) {
    try {
      var all = JSON.parse(sessionStorage.getItem("clp-answers")) || {};
      if (value === undefined) return all[key] || null;
      if (value) all[key] = value; else delete all[key];
      sessionStorage.setItem("clp-answers", JSON.stringify(all));
    } catch (e) {}
    return null;
  }
  function hour(ms) { var d = new Date(ms); return (d.getHours() < 10 ? "0" : "") + d.getHours() + ":" + (d.getMinutes() < 10 ? "0" : "") + d.getMinutes(); }
  function discussionPanel(lesson, data, drawProgress) {
    var questions = h("section", { class: "gqs" }), cards = {}, sending = false;
    var joined = h("div", { class: "row" }), msg = h("p", { class: "msg", role: "alert" }), closed = h("p", { class: "small" });
    var pick = h("select", { id: "group", onchange: function () { send({ group: +pick.value }); } }), list = h("div", { class: "answers" });
    var groupBox = h("div", { class: "field" }, h("label", { for: "group" }, "Your group"), pick);
    var help = h("p", { class: "small" }, "One person writes for the group. The other members can read the saved answer.");
    var answers = h("section", { class: "answerside" }, joined, h("h2", null, "Group answer"), closed, groupBox, help, msg, list);

    // The choice is shown at once and sent in the background. If it could not be saved, the screen goes back and says so.
    var sent = Promise.resolve(true), turns = 0;
    function send(v) {
      if (sending) return; turns++; var was = data, now = JSON.parse(JSON.stringify(data)); msg.textContent = "";
      if (v.group !== undefined) { now.me.group = v.group; if (!now.seesAll && now.open) now.questions.forEach(function (q) { q.hidden = true; q.answers = []; }); }
      if (v.joined !== undefined) now.me.joined = v.joined;
      progress(now); update(now); sending = true; lock(true);
      sent = API.setAttendance(lesson.id, v).then(function (d) { sending = false; lock(false); progress(d); update(d); return true; }, function (x) {
        sending = false; lock(false); if (x.code === "LOGIN") { problem(x); return false; }
        progress(was); update(was); msg.textContent = x.message; return false;
      });
    }
    function progress(d) { lesson.progress.joined = d.me.joined; drawProgress(lesson); }
    function lock(on) { pick.disabled = on; joined.querySelectorAll("button").forEach(function (b) { b.disabled = on; }); }
    function drawJoined() {
      if (!data.open && !data.me.joined) return fill(joined);
      var name = data.today ? "I joined today's CPD" : "I joined the CPD";
      fill(joined, data.me.joined ? [h("span", { class: "joined" }, "✓ " + name), data.open ? h("button", { type: "button", class: "text", onclick: function () { send({ joined: false }); } }, "Undo") : null]
        : h("button", { type: "button", class: "join", onclick: function () { send({ joined: true }); } }, name));
    }
    function update(d) {
      if (sending) return; // the answer to the tap comes next
      data = d;
      var asked = d.questions.length > 0;
      fill(questions, h("h2", null, d.questions.length > 1 ? "Guiding Questions" : "Guiding Question"),
        asked ? h("ol", { class: d.questions.length > 1 ? "" : "one" }, d.questions.map(function (q) { return h("li", null, q.text); }))
          : h("p", null, d.started ? "Not set yet." : "You will see it here when the discussion opens."),
        lesson.canGuide && !asked ? h("a", { class: "u", href: link(lesson, "manage") }, "Set it in Manage") : null);
      drawJoined();
      closed.textContent = d.open ? "" : d.started ? "The discussion is closed. You can read the answers." : lesson.cpdDate && lesson.days > 0 ? "The discussion opens on the CPD day: " + day(lesson.cpdDate) + "." : "The discussion is not open yet.";
      groupBox.hidden = !d.open; help.hidden = !d.open || !asked; pick.disabled = false;
      if (document.activeElement !== pick || +pick.value !== d.me.group) {
        var g = [["0", "Choose your group", true]]; for (var i = 1; i <= d.groups; i++) g.push([String(i), "Group " + i]);
        options(pick, g, String(d.me.group));
      }
      Object.keys(cards).forEach(function (id) { if (!d.questions.some(function (q) { return q.id === id; })) { cards[id].el.remove(); delete cards[id]; } });
      if (d.started) d.questions.forEach(function (q, i) {
        if (!cards[q.id]) cards[q.id] = answerCard(q.id);
        cards[q.id].update(q, i + 1);
        if (list.children[i] !== cards[q.id].el) list.insertBefore(cards[q.id].el, list.children[i] || null); // moves only when the order changed, so that writing goes on
      });
    }
    function answerCard(id) {
      var q, group = 0, busyNow = false;
      var head = h("p", { class: "ask" }), own = h("div", { class: "own" }), others = h("div", { class: "others" }), err = h("p", { class: "msg", role: "alert" }), clash = h("div", { class: "clash", hidden: true });
      var t = h("textarea", { rows: "4", maxlength: "2000", placeholder: "Write the group's answer...", oninput: function () { var k = kept(key()) || { rev: rev() }; k.text = t.value; kept(key(), k.text || k.editing ? k : null); draw(); } });
      var save = h("button", { type: "submit", class: "primary" }, "Save"), cancel = h("button", { type: "button", class: "text", onclick: function () { kept(key(), null); err.textContent = ""; draw(); } }, "Cancel");
      var form = h("form", { class: "write", onsubmit: function (e) { e.preventDefault(); store(); } }, t, err, h("div", { class: "row" }, save, cancel));
      var el = h("article", { class: "answer" }, head, own, clash, form, others);
      function key() { return lesson.id + "/" + id + "/" + group; }
      function mine() { return q.answers.filter(function (a) { return a.group === group; })[0]; }
      function rev() { var m = group && mine(); return m ? m.rev : 0; }
      function store() {
        if (busyNow) return; var k = kept(key()) || { rev: rev() }, was = key();
        turns++; busyNow = true; save.disabled = t.readOnly = true; save.textContent = "Saving..."; err.textContent = "";
        sent.then(function (ok) { if (!ok) throw new Error("Your group was not saved. Choose it again."); return API.saveAnswer(lesson.id, { gq: id, group: group, rev: k.rev, text: t.value }); }).then(function (d) { done(); kept(was, null); update(d); }, function (x) {
          done(); if (x.code === "LOGIN") return problem(x);
          if (["CONFLICT", "CHANGED", "NOT_FOUND", "CLOSED"].indexOf(x.code) < 0) { err.textContent = x.message; return; }
          return API.getDiscussion(lesson.id).then(function (d) { update(d); if (x.code !== "CONFLICT") err.textContent = msg.textContent = x.message; }, function () { err.textContent = x.message; });
        });
        function done() { busyNow = false; save.disabled = t.readOnly = false; save.textContent = "Save"; }
      }
      function draw() {
        if (busyNow) return;
        var m = group ? mine() : null, k = group ? kept(key()) : null, writing = data.open && group && (!m || k), newer = m && k && m.rev !== k.rev;
        fill(own, m && !k ? [h("p", { class: "n" }, "Group " + group + " · " + m.by + " · saved " + hour(m.at)), h("p", { class: "tx" }, m.text),
          data.open ? h("button", { type: "button", class: "text", onclick: function () { kept(key(), { rev: m.rev, text: m.text, editing: true }); draw(); t.focus(); } }, "Edit") : null] : null);
        form.hidden = !writing; cancel.hidden = !m || !!newer;
        t.setAttribute("aria-label", "Group answer to: " + q.text);
        var text = k ? k.text || "" : ""; if (writing && t.value !== text) t.value = text;
        clash.hidden = !newer;
        if (newer) fill(clash, h("p", null, h("b", null, m.by + " saved an answer for your group first:")), h("p", { class: "tx" }, m.text), h("p", { class: "small" }, "Your text is below and is not saved yet."),
          h("div", { class: "row" }, h("button", { type: "button", class: "go", onclick: function () { kept(key(), null); draw(); } }, "Keep the saved answer"),
            h("button", { type: "button", class: "go", onclick: function () { k.rev = m.rev; k.editing = true; k.text = m.text + "\n" + k.text; kept(key(), k); draw(); t.focus(); } }, "Put both together"),
            h("button", { type: "button", class: "go", onclick: function () { k.rev = m.rev; k.editing = true; kept(key(), k); draw(); store(); } }, "Use my text")));
        save.hidden = !!newer;
        var rest = q.answers.filter(function (a) { return a.group !== group; }), n = q.saved - (m ? 1 : 0);
        fill(others, q.hidden ? h("p", { class: "small" }, n ? n + (n > 1 ? " groups have" : " group has") + " saved an answer. Save yours to see " + (n > 1 ? "them." : "it.") : !data.open ? "" : group ? "You can see the other groups after your group saves an answer." : "Choose your group to write an answer.")
          : rest.length ? rest.map(function (a) { return h("div", { class: "other" }, h("b", null, "Group " + a.group), h("p", { class: "tx" }, a.text)); }) : h("p", { class: "small" }, data.open ? "No answers from other groups yet." : m ? "" : "No answers."));
      }
      return { el: el, update: function (now, no) {
        if (group !== data.me.group) err.textContent = "";
        q = now; group = busyNow ? group : data.me.group; fill(head, h("b", null, data.questions.length > 1 ? no + ". " : ""), q.text); draw();
      } };
    }
    update(data);
    return { questions: questions, answers: answers, update: update, turn: function () { return turns; } };
  }

  // ---------- Reflection: things to look back at, and the person's own reflection ----------
  function fold(title, open) {
    var body = h("div", { class: "foldbody", hidden: !open }), mark = h("span", { "aria-hidden": "true" }, open ? "▾ " : "▸ "), name = h("span", null, title);
    var top = h("button", { type: "button", class: "foldtop", "aria-expanded": open + "", onclick: function () { body.hidden = !body.hidden; top.setAttribute("aria-expanded", !body.hidden + ""); mark.textContent = body.hidden ? "▸ " : "▾ "; if (el.onopen && !body.hidden) el.onopen(); } }, mark, name);
    var el = h("section", { class: "refer" }, top, body); el.set = function (t, what) { name.textContent = t; fill(body, what); }; return el;
  }
  function stars(r) { return r.rating + " / 5"; }
  // For School Admins and Admins. Loaded only when it is opened.
  function reflectionList(lesson) {
    if (!me.canCreate) return null;
    var name = me.role === "School Admin" ? "Reflections from your school" : "All reflections", el = fold(name, false);
    el.onopen = function () {
      el.set(name, h("p", { class: "small", role: "status" }, "Loading..."));
      API.listReflections(lesson.id).then(function (a) {
        el.set(name + " (" + a.length + ")", a.length ? a.map(function (r) {
          return h("div", { class: "other" }, h("b", null, r.name), h("span", { class: "n" }, " · " + stars(r) + " · " + day(new Date(r.at))),
            h("p", { class: "n" }, "Learned"), h("p", { class: "tx" }, r.learned), h("p", { class: "n" }, "Will try"), h("p", { class: "tx" }, r.willTry),
            r.workOn.length ? [h("p", { class: "n" }, "Wants to work on"), h("p", null, r.workOn.map(short).join(", "))] : null, r.other ? [h("p", { class: "n" }, "Questions or other comments"), h("p", { class: "tx" }, r.other)] : null);
        }) : h("p", { class: "small" }, "No reflections yet."));
      }).catch(function (x) { if (x.code === "LOGIN") return problem(x); el.set(name, h("p", { class: "msg", role: "alert" }, x.message)); });
    };
    return el;
  }
  function short(no) { var c = criterion(no); return no + (c ? " " + c.name : ""); }
  function reflectionPanel(lesson, page, drawProgress, seek) {
    var data = page.reflect, talk = page.talk, wide = window.innerWidth > 860, key = lesson.id + "/reflection", busyNow = false;
    var mine = fold("My comments", false), group = fold("Group answer", wide), asked = fold("Guiding Questions", false);
    var reference = h("section", { class: "refs" }, h("h2", null, "For reference"), mine, group, asked, reflectionList(lesson));
    var body = h("form", { class: "reflection", novalidate: true, onsubmit: function (e) { e.preventDefault(); send(); } }), form = h("section", { class: "answerside" }, h("h2", null, "Reflection"), h("p", { class: "small" }, "Only you, your School Admin and the project team can read this. The CPD report may use it without your name."), body);
    function first() { var m = data.mine; return m ? { learned: m.learned, willTry: m.willTry, workOn: m.workOn.slice(), rating: m.rating, other: m.other } : { learned: "", willTry: "", workOn: [], rating: 0, other: "" }; }
    var v = kept(key) || first(), msg = h("p", { class: "msg", role: "alert" }), said = h("p", { class: "okmsg", role: "status" }), go = h("button", { type: "submit", class: "primary" });

    function comments(all) {
      var own = all.filter(function (c) { return c.mine && !c.deleted; });
      mine.set("My comments (" + own.length + ")", own.length ? own.map(function (c) {
        return h("div", { class: "cm" }, h("button", { type: "button", class: "t", "aria-label": "Play from " + clock(c.sec), onclick: function () { seek(c.sec); } }, clock(c.sec)), h("span", { class: "cb " + (c.type === "Good" ? "g" : "i") }, c.type + " · " + c.criterion), h("span", { class: "tx" }, c.text));
      }) : h("p", { class: "small" }, "You did not write comments for this lesson."));
    }
    function drawTalk() {
      var g = talk.me.group, some = talk.questions.map(function (q, i) { var a = q.answers.filter(function (x) { return x.group === g; })[0]; return a ? h("div", { class: "gone" }, h("p", { class: "n" }, (talk.questions.length > 1 ? i + 1 + ". " : "") + q.text), h("p", { class: "tx" }, a.text), h("p", { class: "n" }, "written by " + a.by)) : null; }).filter(Boolean);
      group.set(g ? "Group " + g + " answer" : "Group answer", some.length ? some : h("p", { class: "small" }, g ? "Your group did not save an answer." : "You did not choose a group."));
      asked.set(talk.questions.length === 1 ? "Guiding Question" : "Guiding Questions", talk.questions.length ? h("ol", { class: "gqlist" + (talk.questions.length > 1 ? "" : " one") }, talk.questions.map(function (q) { return h("li", null, q.text); })) : h("p", { class: "small" }, "Not set."));
    }
    function keep() { kept(key, v); said.textContent = msg.textContent = ""; label(); }
    function label() {
      go.textContent = busyNow ? "Saving..." : data.mine ? "Save changes" : "Submit"; go.disabled = busyNow;
      if (data.mine && !kept(key)) { said.textContent = "✓ Saved " + day(new Date(data.mine.at)) + ", " + hour(data.mine.at) + ". You can change it until the lesson is done."; go.disabled = true; }
    }
    function area(id, name, need, rows) {
      var t = h("textarea", { id: id, rows: rows, maxlength: "1000", value: v[id], oninput: function () { v[id] = t.value; keep(); } });
      return h("div", { class: "field" }, h("label", { for: id }, name, need ? h("i", null, " *") : null), t);
    }
    function draw() {
      if (!data.open) {
        var m = data.mine;
        return fill(body, h("p", null, !data.started ? "The reflection opens after the CPD." + (lesson.cpdDate && lesson.days >= 0 ? " CPD date: " + day(lesson.cpdDate) + "." : "") : m ? "The lesson is done. This is your reflection." : "The reflection is closed."),
          m ? h("div", { class: "own" }, h("p", { class: "n" }, "What I learned from this CPD"), h("p", { class: "tx" }, m.learned), h("p", { class: "n" }, "What I will try in my own lessons"), h("p", { class: "tx" }, m.willTry),
            m.workOn.length ? [h("p", { class: "n" }, "I want to work on"), h("p", null, m.workOn.map(short).join(", "))] : null, h("p", { class: "n" }, "Rating"), h("p", null, stars(m)), m.other ? [h("p", { class: "n" }, "Questions or other comments"), h("p", { class: "tx" }, m.other)] : null) : null);
      }
      var chips = criteria.map(function (c) {
        var b = h("button", { type: "button", class: "chip w", "aria-pressed": (v.workOn.indexOf(c.no) > -1) + "", onclick: function () {
          var i = v.workOn.indexOf(c.no); if (i > -1) v.workOn.splice(i, 1); else if (v.workOn.length > 1) { msg.textContent = "Choose 1 or 2. Tap a chosen one to remove it."; return; } else v.workOn.push(c.no);
          b.setAttribute("aria-pressed", (i < 0) + ""); keep();
        } }, c.no + " " + c.name); return b;
      });
      var rate = [1, 2, 3, 4, 5].map(function (n) {
        return h("label", { class: "rate" }, h("input", { type: "radio", name: "rating", value: n, checked: v.rating === n, class: "sr", "aria-label": n + (n === 1 ? ", " + data.low : n === 5 ? ", " + data.high : ""), onchange: function () { v.rating = n; keep(); } }), h("span", null, n));
      });
      fill(body, area("learned", "What I learned from this CPD", true, 3), area("willTry", "What I will try in my own lessons", true, 3),
        h("div", { class: "field", role: "group", "aria-label": "I want to work on" }, h("b", null, "I want to work on ", h("span", { class: "n" }, "(choose 1 or 2, optional)")), h("div", { class: "chips" }, chips)),
        h("fieldset", { class: "field" }, h("legend", null, data.question, h("i", null, " *")), h("div", { class: "rates" }, rate), h("div", { class: "ends" }, h("span", null, "1 = " + data.low), h("span", null, "5 = " + data.high))),
        area("other", "Questions or other comments", false, 2), msg, said, h("div", { class: "row" }, go));
      label();
    }
    function send() {
      if (busyNow) return;
      var need = [[v.learned.trim(), "what you learned"], [v.willTry.trim(), "what you will try"], [v.rating, "a number from 1 to 5"]].filter(function (x) { return !x[0]; }).map(function (x) { return x[1]; });
      if (need.length) { msg.textContent = "Still needed: " + need.join(", ") + "."; return; }
      busyNow = true; msg.textContent = said.textContent = ""; var text = JSON.stringify(v); label();
      API.saveReflection(lesson.id, v).then(function (d) {
        busyNow = false; data = d; if (JSON.stringify(v) === text) kept(key, null); // something typed while saving stays to be saved
        lesson.progress.reflected = true; drawProgress(lesson); label();
      }, function (x) {
        busyNow = false; if (x.code === "LOGIN") return problem(x); label(); msg.textContent = x.message;
      });
    }
    function update(d) {
      talk = d.talk; drawTalk(); if (busyNow) return;
      var same = JSON.stringify(d.reflect) === JSON.stringify(data); data = d.reflect; if (same) return;
      if (!kept(key)) v = first(); draw();
    }
    drawTalk(); draw();
    return { reference: reference, form: form, comments: comments, update: update };
  }

  // Calls again(data) whenever the discussion changes. Stops when the person leaves the page.
  function followDiscussion(lesson, again) {
    var gone = false, asking = false, talked = null, next = 0;
    function ask() {
      if (gone || asking || document.hidden) return;
      asking = true; var began = Date.now(), wait = 30000;
      API.news(lesson.id).then(function (d) {
        wait = Math.max(5000, (Date.now() - began) * 2) + Math.random() * 1000;
        if (!gone && d.talk !== talked) return API.getDiscussion(lesson.id).then(function (t) { talked = d.talk; if (!gone) again(t); });
      }).catch(function (x) { if (!gone && x.code === "LOGIN") problem(x); }).then(function () { asking = false; clearTimeout(next); if (!gone) next = setTimeout(ask, wait); });
    }
    function wake() { if (!document.hidden) { clearTimeout(next); ask(); } }
    document.addEventListener("visibilitychange", wake); next = setTimeout(ask, 1500);
    return function () { gone = true; clearTimeout(next); document.removeEventListener("visibilitychange", wake); };
  }

  // ---------- Present: for the projector. Questions and group numbers only, no names. ----------
  function showPresent(lesson, data) {
    document.title = "Present - " + lesson.theme + " - " + APP;
    var at = 0, only = 0, page = h("main", { class: "present" });
    function go(n) { at = n; only = 0; draw(); }
    function draw() {
      var all = data.questions; at = Math.max(0, Math.min(at, all.length - 1)); var q = all[at];
      var shown = q ? q.answers.filter(function (a) { return !only || a.group === only; }) : [];
      fill(page, h("div", { class: "pbar" }, h("a", { href: link(lesson, "manage") }, "← Close"),
          all.length > 1 ? h("div", { class: "row" }, h("button", { type: "button", disabled: at === 0, onclick: function () { go(at - 1); } }, "Previous"), h("span", null, "Question " + (at + 1) + " of " + all.length), h("button", { type: "button", disabled: at === all.length - 1, onclick: function () { go(at + 1); } }, "Next")) : null,
          document.documentElement.requestFullscreen ? h("button", { type: "button", onclick: function () { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(function () {}); } }, "Full screen") : null),
        h("h1", null, q ? q.text : "The Guiding Question is not set yet."),
        q ? h("div", { class: "pcards" + (shown.length === 1 ? " single" : "") }, shown.length ? shown.map(function (a) {
          return h("button", { type: "button", class: "pcard", "aria-label": (only ? "Show all groups" : "Show only group " + a.group), onclick: function () { only = only ? 0 : a.group; draw(); } }, h("b", null, "Group " + a.group), h("span", null, a.text));
        }) : h("p", { class: "pnone" }, "No answers yet.")) : null,
        only ? h("p", { class: "phint" }, "Tap the answer to see all groups.") : null);
    }
    function keys(e) { if (e.key === "ArrowRight") go(at + 1); if (e.key === "ArrowLeft") go(at - 1); }
    document.addEventListener("keydown", keys);
    var stop = followDiscussion(lesson, function (d) { if (JSON.stringify(d.questions) !== JSON.stringify(data.questions)) { data = d; draw(); } });
    soft = function (d) { data = d.talk; draw(); };
    leave = function () { stop(); document.removeEventListener("keydown", keys); if (document.fullscreenElement) document.exitFullscreen(); };
    fill(root, page); draw();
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
    var old = btn.textContent, all = root.querySelectorAll("button:not(:disabled)");
    if (btn.disabled) return Promise.resolve();
    all.forEach(function (b) { b.disabled = true; }); btn.textContent = text;
    return run().catch(function () {}).then(function () { all.forEach(function (b) { b.disabled = false; }); btn.textContent = old; });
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
      h("p", { class: "small" }, "You stay logged in on this device for 30 days."),
      h("p", { class: "small" }, "What you write can be read by teachers in your group of schools and by the project team. Please do not write pupils' names."));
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
    if (leave) { leave(); leave = null; } soft = null;
    var v = ++visit, m = location.hash.match(/^#\/lesson\/([^/]+)(?:\/([a-z]+))?$/), id = "";
    try { id = m ? decodeURIComponent(m[1]) : ""; } catch (e) {}
    window.scrollTo(0, 0);
    if (id) showLesson(v, id, m[2]); else if (location.hash === "#/new" && API.hasLogin) showForm(v, null); else showList(v);
  }
  function loading() { if (API.hasLogin) fill(root, h("p", { class: "empty", role: "status" }, "Loading...")); }
  function know(d) { me = d.me; criteria = d.criteria; boxes = d.boxes || []; }
  function begin(d) {
    waiting(""); know(d);
    if (!boxes.some(function (b) { return b.id === list.box; })) list.box = boxes.length ? boxes[0].id : "";
    route();
  }
  function boot() {
    if (!API.loggedIn()) return showLogin();
    var kept = API.hasLogin && API.keptStart(), at = location.hash.match(/^#\/lesson\/([^/]+)/), want = {};
    if (kept) { // the last screen appears at once; the name, role and schools are checked in the background
      begin(kept);
      setTimeout(function () {
        API.start({}).then(function (d) { if (!me) return; var same = JSON.stringify([d.me, d.boxes, d.criteria]) === JSON.stringify([kept.me, kept.boxes, kept.criteria]); know(d); if (!same && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName)) route(); })
          .catch(function (e) { if (me && e.code === "LOGIN") problem(e); });
      }, 3000);
      return;
    }
    try { if (at) want.lessonId = decodeURIComponent(at[1]); } catch (e) {}
    if (!at && location.hash !== "#/new") want.list = true;
    API.start(want).then(begin).catch(function (e) {
      if (e.code === "LOGIN") return showLogin(e.message);
      fill(root, h("main", { class: "soon" }, h("h1", null, "Something went wrong"), h("p", null, e.message),
        h("button", { type: "button", class: "go", onclick: function () { fill(root, h("p", { class: "empty" }, "Loading...")); boot(); } }, "Try again")));
    });
  }
  // Browsers can keep an old page. Compare with the newest one, and change to it.
  var checkedAt = 0;
  function checkVersion(first) {
    if (!VERSION || !window.fetch || Date.now() - checkedAt < 300000) return; checkedAt = Date.now();
    fetch(location.pathname, { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; }).then(function (t) {
      var v = /js\/app\.js\?v=([0-9a-f]+)/.exec(t); if (!v || v[1] === VERSION[1]) return;
      var again = true; try { again = sessionStorage.getItem("clp-version") === v[1]; sessionStorage.setItem("clp-version", v[1]); } catch (e) {}
      var a = document.activeElement, writing = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.value;
      if (first && !again && !writing) return location.reload(); // only once for each version
      if (!document.querySelector(".update")) document.body.appendChild(h("div", { class: "update", role: "status" }, "A new version is ready.", h("button", { type: "button", onclick: function () { location.reload(); } }, "Update")));
    }).catch(function () {});
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) checkVersion(false); });
  window.addEventListener("hashchange", route);
  boot(); checkVersion(true);
})();
