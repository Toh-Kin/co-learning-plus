const test = require("node:test"), assert = require("node:assert"), { ready, full, date, ok, no } = require("./helpers");
function lesson() { const r = ready(); r.id = ok(r.call("sa", "saveLesson", { publish: true, lesson: full(r.f, { cpdDate: date(r.f, -1) }) })).id; r.do = (w, a, p) => r.call(w, a, { id: r.id, ...p }); return r; }
const C = t => ({ type: "Good", criterion: 1, text: t, sec: 65 }), R = t => ({ learned: t, willTry: "y", workOn: [2], rating: 4 });
const who = (r, n) => ok(r).people.find(p => p.name === n);

test("the list shows everybody of the area and what they did, never the text of a reflection", () => {
  const { do: d } = lesson(); ok(d("part", "addComment", C("a"))); const c = ok(d("part", "addComment", C("b"))).id; ok(d("part", "deleteComment", { commentId: c })); ok(d("part2", "setAttendance", { group: 3 })); ok(d("part2", "setAttendance", { joined: true })); ok(d("part2", "saveReflection", R("SECRET")));
  const l = d("amb", "listParticipants"); assert.deepEqual(ok(l).people.map(p => p.name), ["amb", "ambDs", "part", "part2", "sa", "saDs"]);
  assert.equal(who(l, "part").comments, 1); assert.deepEqual([who(l, "part2").joined, who(l, "part2").group, who(l, "part2").reflected, who(l, "part2").school], [true, 3, true, "GS A"]); assert.ok(!/SECRET|@/.test(JSON.stringify(l)));
});
test("only the people who run the lesson see the list or mark a person", () => {
  const { do: d } = lesson(); for (const [a, p] of [["listParticipants", {}], ["markJoined", { userId: "U-part", joined: true }]]) { for (const w of ["part", "ambDs", "saDs"]) no(d(w, a, p), "NO_ACCESS"); no(d("other", a, p), "NOT_FOUND"); no(d("nobody", a, p), "LOGIN"); for (const w of ["amb", "sa", "admin"]) ok(d(w, a, p)); }
});
test("marking a person as joined, and taking it back", () => {
  const { do: d, f } = lesson(), mark = (id, joined) => d("amb", "markJoined", { userId: id, joined }); ok(d("part", "setAttendance", { group: 2 }));
  assert.deepEqual([who(mark("U-part", true), "part").marked, who(mark("U-part", true), "part").group], [true, 2]); assert.equal(ok(d("part", "getLesson")).progress.joined, true); assert.equal(f.boxSheet("AAA", "Attendance").data.length, 2);
  assert.equal(who(mark("U-part", false), "part").joined, false); ok(d("part", "setAttendance", { joined: true })); no(mark("U-part", false), "BAD_INPUT"); assert.equal(who(mark("U-part", true), "part").marked, false);
  no(mark("U-other", true), "NOT_FOUND"); no(mark("U-none", true), "NOT_FOUND"); ok(d("sa", "setState", { state: "Done" })); no(mark("U-part2", true), "CLOSED");
});
test("data files: School Admin of the lesson's school and Admins; reflections of the own school only; no emails", () => {
  const { do: d } = lesson(), get = (w, kind) => d(w, "exportData", { kind }), q = ok(d("sa", "saveQuestions", { questions: [{ text: "Why?" }], known: [] })).questions[0].id;
  const c = ok(d("part", "addComment", C("Hello"))).id; ok(d("part2", "addReply", { commentId: c, text: "Yes" })); ok(d("part", "setAttendance", { group: 1 })); ok(d("part", "saveAnswer", { gq: q, group: 1, rev: 0, text: "Because" })); ok(d("part", "saveReflection", R("MINE"))); ok(d("part2", "saveReflection", R("THEIRS")));
  for (const k of ["participants", "comments", "answers", "reflections"]) { for (const w of ["part", "amb", "saDs"]) no(get(w, k), "NO_ACCESS"); no(get("other", k), "NOT_FOUND"); no(get("nobody", k), "LOGIN"); const x = ok(get("sa", k)); assert.ok(x.rows.length && x.rows.every(r => r.length === x.head.length), k); assert.ok(!JSON.stringify(x).includes("@")); }
  assert.deepEqual(ok(get("sa", "comments")).rows.map(r => r.slice(0, 8)), [["Comment", "1:05", "Good", 1, "Links", "Hello", "part", "TTC A"], ["Reply", "1:05", "", "", "", "Yes", "part2", "GS A"]]);
  assert.deepEqual(ok(get("sa", "answers")).rows[0].slice(0, 5), [1, "Why?", 1, "Because", "part"]); assert.deepEqual(ok(get("sa", "reflections")).rows.map(r => r[3]), ["MINE"]); assert.deepEqual(ok(get("admin", "reflections")).rows.map(r => r[3]), ["MINE", "THEIRS"]); no(get("sa", "users"), "BAD_INPUT");
});
