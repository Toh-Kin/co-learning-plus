// All reading and writing goes through this file.
// With API_URL in config.js, everything comes from the Google Apps Script web app.
// Without it, the app shows sample data kept on this device.
window.CLP_API = (function () {
  "use strict";
  var URL = window.CLP_CONFIG.API_URL, TOKEN = "clp-token", token = null;
  try { token = localStorage.getItem(TOKEN); } catch (e) {}
  function keep(t) { token = t; try { if (t) localStorage.setItem(TOKEN, t); else localStorage.removeItem(TOKEN); } catch (e) {} }

  // text/plain keeps the browser from sending a pre-check that Apps Script cannot answer.
  // The token goes in the body, never in the address.
  function call(action, params) {
    var ctl = window.AbortController ? new AbortController() : null, timer = ctl && setTimeout(function () { ctl.abort(); }, 45000);
    return fetch(URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, credentials: "omit", signal: ctl ? ctl.signal : undefined,
      body: JSON.stringify({ action: action, params: params || {}, token: token || undefined }) })
      .then(function (r) { return r.json(); })
      .catch(function () { throw new Error("Could not connect. Check your internet and try again."); })
      .then(function (r) {
        clearTimeout(timer);
        if (r.ok) return r.data;
        if (r.code === "LOGIN") keep(null);
        var e = new Error(r.message); e.code = r.code; throw e;
      }, function (e) { clearTimeout(timer); throw e; });
  }
  var seen = {}, latest = {}; // lessons and their comments already received, by lesson ID
  function realLesson(l) {
    var p = l.cpdDate ? l.cpdDate.split("-") : null;
    l.cpdText = l.cpdDate; l.cpdDate = p ? new Date(+p[0], +p[1] - 1, +p[2], 12) : null;
    seen[l.id] = l; return l;
  }
  function received(lessonId, comments) {
    latest[lessonId] = comments;
    if (seen[lessonId]) seen[lessonId].progress.commented = comments.some(function (c) { return c.mine && !c.deleted; });
    return comments;
  }
  // Every change brings back all comments of the lesson, so the list is always up to date.
  function change(action, lessonId, p) {
    p.id = lessonId;
    return call(action, p).then(function (d) { received(lessonId, d.comments); return { id: d.id }; });
  }

  var KEY = "clp-sample-v1", S = window.CLP_SAMPLE, db = load();

  function fresh() { return JSON.parse(JSON.stringify({ comments: S.comments, next: 1 })); }
  function load() {
    try { var d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.comments)) return d; } catch (e) {}
    return fresh();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }
  function done(v) { return Promise.resolve(v); }
  function fail(m) { return Promise.reject(new Error(m)); }
  function newId(p) { return p + "n" + (db.next++); }

  function commentView(c) {
    return {
      id: c.id, sec: c.sec, criterion: c.criterion, type: c.type, deleted: !!c.deleted, edited: !!c.edited,
      text: c.deleted ? "" : c.text, authorId: c.author, author: S.users[c.author], mine: c.author === S.me,
      likes: c.likes.length, liked: c.likes.indexOf(S.me) > -1,
      replies: c.replies.map(function (r) { return { id: r.id, text: r.text, author: S.users[r.author], mine: r.author === S.me }; })
    };
  }
  function lessonView(l) {
    var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + l.cpdInDays);
    var commented = db.comments.some(function (c) { return c.lesson === l.id && c.author === S.me && !c.deleted; });
    return {
      id: l.id, theme: l.theme, subject: l.subject, grade: l.grade, teacher: S.users[l.teacher], video: l.video,
      focus: l.focus, aim: l.aim, cpdDate: d, days: l.cpdInDays, state: l.state === "Report" ? "Done" : l.state,
      progress: { commented: commented, joined: l.joined, reflected: l.reflected }
    };
  }
  function findLesson(id) { return S.lessons.filter(function (l) { return l.id === id; })[0]; }
  function find(id) { return db.comments.filter(function (c) { return c.id === id && !c.deleted; })[0]; }
  function check(v) {
    if (v.type !== "Good" && v.type !== "Improvement") return "Choose Good or Improvement.";
    if (!S.criteria.some(function (c) { return c.no === v.criterion; })) return "Choose a criterion.";
    if (!String(v.text || "").trim()) return "Write a comment first.";
    return "";
  }

  return {
    isSample: true,
    hasLogin: !!URL,
    loggedIn: function () { return !URL || !!token; },
    requestCode: function (email) { return call("requestCode", { email: email }); },
    verifyCode: function (email, code) { return call("verifyCode", { email: email, code: code }).then(function (d) { keep(d.token); return d; }); },
    logout: function () { var p = call("logout"); keep(null); return p.catch(function () {}); }, // this device forgets the login even without internet
    start: function () {
      return URL ? call("start") : done({ me: { id: S.me, name: S.users[S.me], role: "Participant" }, criteria: S.criteria });
    },
    listLessons: function (boxId) {
      return URL ? call("listLessons", { boxId: boxId }).then(function (a) { return a.map(realLesson); }) : done(S.lessons.map(lessonView));
    },
    lessonForm: function (boxId) { return call("lessonForm", { boxId: boxId }); },
    saveLesson: function (id, lesson, publish) { return call("saveLesson", { id: id || undefined, lesson: lesson, publish: !!publish }).then(realLesson); },
    setState: function (id, state) { return call("setState", { id: id, state: state }).then(realLesson); },
    addFile: function (id, name, data) { return call("addFile", { id: id, name: name, data: data }); },
    deleteFile: function (id, fileId) { return call("deleteFile", { id: id, fileId: fileId }); },
    getFile: function (id, fileId) { return call("getFile", { id: id, fileId: fileId }); },
    // again: only the progress may have changed, so the lesson is not asked for a second time
    getLesson: function (id, again) {
      if (URL) return again && seen[id] ? done(seen[id]) : call("getLesson", { id: id }).then(realLesson);
      var l = findLesson(id); return l ? done(lessonView(l)) : fail("This lesson was not found."); },
    listComments: function (lessonId, again) {
      if (URL) return again && latest[lessonId] ? done(latest[lessonId]) : call("listComments", { id: lessonId }).then(function (a) { return received(lessonId, a); });
      return done(db.comments.filter(function (c) { return c.lesson === lessonId && (!c.deleted || c.replies.length); })
        .sort(function (a, b) { return a.sec - b.sec; }).map(commentView));
    },
    news: function (lessonId) { return call("news", { id: lessonId }); }, // two marks: one changes with the comments, one with the discussion
    getDiscussion: function (lessonId) { return call("getDiscussion", { id: lessonId }); },
    setAttendance: function (lessonId, v) { // v.group or v.joined
      return call("setAttendance", { id: lessonId, group: v.group, joined: v.joined }).then(function (d) { if (seen[lessonId]) seen[lessonId].progress.joined = d.me.joined; return d; });
    },
    saveAnswer: function (lessonId, v) { return call("saveAnswer", { id: lessonId, gq: v.gq, group: v.group, rev: v.rev, text: v.text }); },
    saveQuestions: function (lessonId, questions, known) { return call("saveQuestions", { id: lessonId, questions: questions, known: known }); },
    addComment: function (lessonId, v) { // v.key: the same for every try, so that a comment is never saved twice
      if (URL) return change("addComment", lessonId, { type: v.type, criterion: v.criterion, text: v.text, sec: v.sec, key: v.key });
      var m = check(v); if (m) return fail(m);
      var c = { id: newId("c"), lesson: lessonId, sec: Math.max(0, Math.floor(v.sec || 0)), criterion: v.criterion, type: v.type, text: v.text.trim(), author: S.me, likes: [], replies: [] };
      db.comments.push(c); save(); return done(commentView(c));
    },
    editComment: function (lessonId, id, v) {
      if (URL) return change("editComment", lessonId, { commentId: id, type: v.type, criterion: v.criterion, text: v.text });
      var c = find(id), m = check(v);
      if (!c || c.author !== S.me) return fail("You can only edit your own comments.");
      if (m) return fail(m);
      c.type = v.type; c.criterion = v.criterion; c.text = v.text.trim(); c.edited = true; save(); return done(commentView(c));
    },
    deleteComment: function (lessonId, id) {
      if (URL) return change("deleteComment", lessonId, { commentId: id });
      var c = find(id);
      if (!c || c.author !== S.me) return fail("You can only delete your own comments.");
      c.deleted = true; save(); return done(true);
    },
    setLike: function (lessonId, id, on) {
      if (URL) return change("setLike", lessonId, { commentId: id, on: on });
      var c = find(id); if (!c) return fail("This comment was deleted.");
      var i = c.likes.indexOf(S.me); if (i > -1) c.likes.splice(i, 1); if (on) c.likes.push(S.me);
      save(); return done(commentView(c));
    },
    deleteReply: function (lessonId, replyId) {
      if (URL) return change("deleteReply", lessonId, { replyId: replyId });
      db.comments.forEach(function (c) { c.replies = c.replies.filter(function (r) { return r.id !== replyId || r.author !== S.me; }); });
      save(); return done(true);
    },
    addReply: function (lessonId, id, text, key) {
      if (URL) return change("addReply", lessonId, { commentId: id, text: text, key: key });
      var c = find(id); if (!c) return fail("This comment was deleted.");
      if (!String(text || "").trim()) return fail("Write a reply first.");
      c.replies.push({ id: newId("r"), text: text.trim(), author: S.me }); save(); return done(commentView(c));
    },
    resetSample: function () { db = fresh(); save(); return done(true); }
  };
})();
