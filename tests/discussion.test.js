const test = require("node:test"), assert = require("node:assert"), { ready, full, date, ok, no } = require("./helpers");
const Q = n => Array.from({ length: n }, (_, i) => ({ text: "Question " + (i + 1) + "?" }));
// A lesson on its CPD day with n questions.
function lesson(n = 2, o) { const r = ready(); r.id = ok(r.call("sa", "saveLesson", { publish: true, lesson: full(r.f, { cpdDate: date(r.f, 0), ...o }) })).id; r.do = (w, a, p) => r.call(w, a, { id: r.id, ...p }); r.q = n ? ok(r.do("amb", "saveQuestions", { questions: Q(n), known: [] })).questions.map(q => q.id) : []; r.group = (w, g) => ok(r.do(w, "setAttendance", { group: g })); return r; }

test("Ambassadors and School Admins of the school, and Admins, set up to five questions", () => {
  const { do: d } = lesson(0), ask = (w, n) => d(w, "saveQuestions", { questions: Q(n), known: [] });
  for (const w of ["part", "ambDs", "saDs"]) no(ask(w, 1), "NO_ACCESS"); no(ask("other", 1), "NOT_FOUND"); no(ask("nobody", 1), "LOGIN");
  no(ask("amb", 6), "BAD_INPUT"); const five = ok(ask("amb", 5)).questions; assert.equal(five.length, 5); no(ask("sa", 1), "BAD_INPUT");
  const known = five.map(q => q.id), v = ok(d("admin", "saveQuestions", { known, questions: [{ id: known[2], text: "=New\ntext" }, { id: known[0], text: five[0].text }, { text: " " }] })).questions;
  assert.deepEqual(v.map(q => [q.id, q.text]), [[known[2], "=New text"], [known[0], "Question 1?"]]);
});
test("a question added by a colleague at the same time is not lost", () => {
  const { do: d, q } = lesson(1); ok(d("sa", "saveQuestions", { questions: [{ id: q[0], text: "Question 1?" }, { text: "From the School Admin" }], known: q }));
  assert.deepEqual(ok(d("amb", "saveQuestions", { questions: [{ id: q[0], text: "Changed" }], known: q })).questions.map(x => x.text), ["Changed", "From the School Admin"]);
});
test("a question with answers stays, but its text can be corrected", () => {
  const { do: d, q, group } = lesson(); group("part", 1); ok(d("part", "saveAnswer", { gq: q[0], group: 1, rev: 0, text: "A" }));
  no(d("amb", "saveQuestions", { questions: [{ id: q[1], text: "x" }], known: q }), "HAS_ANSWERS");
  assert.equal(ok(d("amb", "saveQuestions", { questions: [{ id: q[0], text: "Better?" }], known: q })).questions[0].answers[0].text, "A");
});
test("other groups' answers come only after the own group has saved, question by question", () => {
  const { do: d, q, group } = lesson(), see = w => ok(d(w, "getDiscussion")).questions.map(x => x.answers.map(a => a.group + a.text)); group("part", 1); group("part2", 2);
  const mine = ok(d("part", "saveAnswer", { gq: q[0], group: 1, rev: 0, text: "one" })).questions[0].answers[0]; assert.equal(mine.by, "part");
  const p2 = ok(d("part2", "getDiscussion")); assert.ok(!JSON.stringify(p2).includes("one")); assert.deepEqual([p2.questions[0].saved, p2.questions[0].hidden], [1, true]);
  assert.deepEqual(see("amb"), [["1one"], []]); assert.deepEqual(see("ambDs"), [["1one"], []]);
  const after = ok(d("part2", "saveAnswer", { gq: q[0], group: 2, rev: 0, text: "two" })).questions[0].answers; assert.deepEqual(after.map(a => [a.text, a.by]), [["one", ""], ["two", "part2"]]);
  ok(d("part2", "saveAnswer", { gq: q[1], group: 2, rev: 0, text: "2b" })); assert.deepEqual(see("part"), [["1one", "2two"], []]);
  assert.ok(!JSON.stringify(after).includes("@")); no(d("other", "getDiscussion"), "NOT_FOUND"); no(d("nobody", "getDiscussion"), "LOGIN");
});
test("two people of one group: the second one is told, nothing is overwritten", () => {
  const { do: d, q, group } = lesson(), save = (w, rev, text) => d(w, "saveAnswer", { gq: q[0], group: 3, rev, text }); group("part", 3); group("part2", 3);
  ok(save("part", 0, "first")); no(save("part2", 0, "second"), "CONFLICT"); assert.equal(ok(d("part2", "getDiscussion")).questions[0].answers[0].text, "first");
  ok(save("part", 0, "first")); const b = ok(save("part2", 1, "both")).questions[0].answers; assert.deepEqual([b.length, b[0].text, b[0].rev, b[0].by], [1, "both", 2, "part2"]); no(save("part", 1, "late"), "CONFLICT");
});
test("an answer needs a group, a text and a real question; text stays text", () => {
  const { do: d, q, group, f } = lesson(1), save = o => d("part", "saveAnswer", { gq: q[0], group: 1, rev: 0, text: "x", ...o });
  no(save(), "BAD_INPUT"); for (const g of [0, 11, 1.5, "1", null]) no(d("part", "setAttendance", { group: g }), "BAD_INPUT");
  group("part", 1); no(save({ text: " " }), "BAD_INPUT"); no(save({ gq: "Q-none" }), "NOT_FOUND"); no(save({ group: 2 }), "CHANGED"); no(save({ rev: undefined }), "CONFLICT");
  assert.equal(ok(save({ text: "=1+1" })).questions[0].answers[0].text, "=1+1"); f.state.locked = true; no(save({ text: "y", rev: 1 }), "BUSY");
});
test("joining: the own row only, without waiting for the lock, and it counts as progress", () => {
  const { do: d, call, f, group } = lesson(); f.state.locked = true; group("part", 4);
  const me = ok(d("part", "setAttendance", { joined: true })).me; assert.deepEqual(me, { group: 4, joined: true }); ok(d("part2", "setAttendance", { joined: true }));
  assert.equal(f.boxSheet("AAA", "Attendance").data.length, 3); assert.equal(ok(call("part", "listLessons", {}))[0].progress.joined, true); assert.equal(ok(d("amb", "getLesson")).progress.joined, false);
  assert.deepEqual(ok(d("part", "setAttendance", { joined: false })).me, { group: 4, joined: false }); no(d("other", "setAttendance", { joined: true }), "NOT_FOUND");
});
test("before the CPD day nothing opens; after the lesson is done it is read only", () => {
  const r = lesson(1), early = lesson(1); ok(early.do("sa", "setState", { state: "Before" }));
  const v = ok(early.do("part", "getDiscussion")); assert.deepEqual([v.open, v.started, v.questions.length], [false, false, 0]); assert.equal(ok(early.do("amb", "getDiscussion")).questions.length, 1); assert.equal(ok(early.do("ambDs", "getDiscussion")).questions.length, 0);
  no(early.do("part", "setAttendance", { joined: true }), "CLOSED"); no(early.do("part", "saveAnswer", { gq: early.q[0], group: 1, rev: 0, text: "x" }), "CLOSED");
  r.group("part", 1); ok(r.do("part", "saveAnswer", { gq: r.q[0], group: 1, rev: 0, text: "x" })); ok(r.do("sa", "setState", { state: "Done" }));
  no(r.do("part", "saveAnswer", { gq: r.q[0], group: 1, rev: 1, text: "y" }), "CLOSED"); assert.equal(ok(r.do("part2", "getDiscussion")).questions[0].answers.length, 1);
});
test("the mark for the discussion changes with answers, questions and the status, and only then", () => {
  const { do: d, q, group } = lesson(1), t = () => ok(d("part2", "news")); let last = t(); const next = w => { const n = t(); assert.notEqual(n.talk, last.talk, w); assert.equal(n.mark, last.mark); last = n; };
  group("part", 1); assert.equal(t().talk, last.talk); ok(d("part", "saveAnswer", { gq: q[0], group: 1, rev: 0, text: "x" })); next("answer"); ok(d("amb", "saveQuestions", { questions: [{ id: q[0], text: "z" }], known: q })); next("questions"); ok(d("sa", "setState", { state: "Reflection" })); next("status");
});
test("one call brings the whole lesson page, with the same rights as the single calls", () => {
  const { do: d, call, q, group, id } = lesson(1); group("part", 1); ok(d("part", "saveAnswer", { gq: q[0], group: 1, rev: 0, text: "hidden text" })); ok(d("part", "addComment", { type: "Good", criterion: 1, text: "c", sec: 1 }));
  for (const w of ["part", "part2", "amb", "sa"]) { const p = ok(d(w, "openLesson")); assert.deepEqual(p.lesson, ok(d(w, "getLesson"))); assert.deepEqual(p.comments, ok(d(w, "listComments"))); assert.deepEqual(p.talk, ok(d(w, "getDiscussion"))); assert.deepEqual(p.marks, ok(d(w, "news"))); }
  assert.ok(!JSON.stringify(ok(d("part2", "openLesson"))).includes("hidden text")); no(d("other", "openLesson"), "NOT_FOUND"); no(d("nobody", "openLesson"), "LOGIN");
  const s = ok(call("part", "start", { lessonId: id })); assert.equal(s.page.lesson.id, id); assert.equal(s.me.name, "part"); assert.deepEqual(ok(call("part", "start", { list: true })).lessons, ok(call("part", "listLessons", {})));
  const o = ok(call("other", "start", { lessonId: id })); assert.equal(o.page, undefined); assert.equal(o.me.name, "other"); assert.equal(ok(call("noSchool", "start", { list: true })).lessons, undefined); no(call("nobody", "start", { lessonId: id }), "LOGIN");
});
