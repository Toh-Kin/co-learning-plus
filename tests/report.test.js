const test = require("node:test"), assert = require("node:assert"), { ready, full, date, ok, no } = require("./helpers");
const C = (text, o) => ({ type: "Good", criterion: 1, text, sec: 65, ...o }), R = (t, o) => ({ learned: t, willTry: "y", workOn: [2], rating: 4, other: "", ...o });
function lesson(o) {
  const r = ready(), users = r.f.sheet("Users").data, col = users[0].indexOf("name");
  for (const [id, name] of [["U-part", "Alice Mukamana"], ["U-part2", "Hope Uwase"], ["U-amb", "Jean-Paul Mugisha"], ["U-ambDs", "Eric Mugisha"]]) users.find(u => u[0] === id)[col] = name;
  r.id = ok(r.call("sa", "saveLesson", { publish: true, lesson: full(r.f, { cpdDate: date(r.f, -1), ...o }) })).id; r.do = (w, a, p) => r.call(w, a, { id: r.id, ...p }); r.start = () => ok(r.do("sa", "setState", { state: "Report" })); return r;
}
const content = o => ({ criteria: [{ no: 1, strengths: "S", improvements: "" }], discussion: "D", reflection: "R", recommendations: ["One", " "], ...o });

test("starting the report closes the reflection; it can be opened again", () => {
  const { do: d, start } = lesson(); no(d("sa", "getReport"), "CLOSED"); start(); assert.equal(ok(d("part", "openLesson")).lesson.state, "Done"); no(d("part", "saveReflection", R("x")), "CLOSED"); no(d("part", "setAttendance", { joined: true }), "CLOSED");
  ok(d("sa", "setState", { state: "Reflection" })); ok(d("part", "saveReflection", R("x"))); ok(d("sa", "setState", { state: "Done" })); ok(d("sa", "getReport"));
  const b = lesson(); ok(b.do("sa", "setState", { state: "Before" })); no(b.do("sa", "setState", { state: "Report" }), "BAD_INPUT");
});
test("only the School Admin of the lesson's school and Admins can make or read the report", () => {
  const { do: d, start } = lesson(); start();
  for (const [a, p] of [["getReport", {}], ["getReport", { scope: "all" }], ["saveReport", { rev: 0, content: content() }]]) { for (const w of ["part", "amb", "ambDs", "saDs"]) no(d(w, a, p), "NO_ACCESS"); no(d("other", a, p), "NOT_FOUND"); no(d("nobody", a, p), "LOGIN"); }
  ok(d("sa", "getReport")); ok(d("admin", "getReport")); no(d("part", "setState", { state: "Report" }), "NO_ACCESS");
});
test("the person chooses whose reflections are used; the numbers count everybody", () => {
  const { do: d, start } = lesson(); ok(d("part", "saveReflection", R("FROM-TTC"))); ok(d("part2", "saveReflection", R("FROM-DS", { workOn: [3] }))); ok(d("part2", "addComment", C("a"))); ok(d("amb", "setAttendance", { group: 1 })); ok(d("amb", "setAttendance", { joined: true })); start();
  const texts = r => ok(r).data.reflections.map(x => x.learned).sort();
  assert.deepEqual(texts(d("sa", "getReport")), ["FROM-TTC"]); assert.deepEqual(texts(d("sa", "getReport", { scope: "all" })), ["FROM-DS", "FROM-TTC"]); assert.deepEqual(texts(d("admin", "getReport")), ["FROM-DS", "FROM-TTC"]); assert.deepEqual(texts(d("admin", "getReport", { scope: "school" })), ["FROM-TTC"]);
  const c = ok(d("sa", "getReport")).counts; assert.deepEqual([c.participants, c.commented, c.comments, c.joined, c.reflected, c.used, c.fromSchool], [3, 1, 1, 1, 2, 1, 1]); assert.equal(ok(d("sa", "getReport", { scope: "all" })).rating, null);
  assert.deepEqual(ok(d("sa", "listReflections")).map(r => r.learned), ["FROM-TTC"]);
});
test("names, emails and phone numbers are taken out of the data for the AI", () => {
  const { do: d, start } = lesson({ focus: "See how Alice asks", teacherId: "", teacherName: "Diane Ingabire" }), q = ok(d("sa", "saveQuestions", { questions: [{ text: "What did Diane do?" }], known: [] })).questions[0].id;
  const c = ok(d("part", "addComment", C("Diane INGABIRE and mukamana helped. Uwase too. I hope so. Mugisha, call +250 788 123 456 or x.y@example.com"))).id; ok(d("part2", "addReply", { commentId: c, text: "Thanks Mukamana Alice, from Hope" })); ok(d("amb", "setAttendance", { group: 1 })); ok(d("amb", "saveAnswer", { gq: q, group: 1, rev: 0, text: "Jean Paul said yes" })); ok(d("part", "saveReflection", R("I, Alice, learned"))); start();
  const x = ok(d("sa", "getReport")).data, s = JSON.stringify(x); assert.ok(!/Alice|Mukamana|Uwase|Hope|Diane|Ingabire|Jean|Paul|Mugisha|788|@/i.test(s.replace("I hope so", "")), s); assert.match(x.comments[0].text, /I hope so/); assert.match(x.comments[0].text, /a teacher, call \[number\] or \[email\]/);
  assert.match(x.comments[0].replies[0].text, /^Thanks Teacher [A-Z], from Teacher [A-Z]$/); assert.match(x.lesson.lesson_teacher, /^Teacher [A-Z]$/); assert.ok(!("by" in x.reflections[0])); assert.equal(new Set([x.comments[0].by, x.comments[0].replies[0].by, x.lesson.lesson_teacher]).size, 3);
});
test("the average is shown from three people; criteria are counted by the system", () => {
  const { do: d, start } = lesson(); for (const [w, n] of [["part", 5], ["amb", 4], ["sa", 4]]) ok(d(w, "saveReflection", R("x", { rating: n }))); ok(d("part", "addComment", C("a"))); const del = ok(d("part", "addComment", C("b"))).id; ok(d("part", "deleteComment", { commentId: del })); ok(d("amb", "addComment", C("c", { type: "Improvement" }))); start();
  const r = ok(d("sa", "getReport")); assert.equal(r.rating.average, 4.3); assert.deepEqual([r.criteria[0].good, r.criteria[0].improvement, r.criteria[1].focus], [1, 1, 3]);
});
test("the report is saved once for each lesson and nobody overwrites another person's text", () => {
  const { do: d, start, f } = lesson(); start(); const a = ok(d("sa", "saveReport", { rev: 0, scope: "all", content: content({ criteria: [{ no: 1, strengths: "=1+1" }, { no: 99, strengths: "x" }, null] }) })); assert.equal(a.rev, 1); no(d("admin", "saveReport", { rev: 0, content: content() }), "CONFLICT");
  const s = ok(d("admin", "getReport")); assert.deepEqual([s.scope, s.saved.scope, s.saved.by, s.saved.content.recommendations, s.saved.content.criteria], ["all", "all", "sa", ["One"], [{ no: 1, strengths: "=1+1", improvements: "" }]]); ok(d("admin", "saveReport", { rev: 1, content: content() })); assert.equal(f.boxSheet("AAA", "Reports").data.length, 2);
  ok(d("sa", "saveReport", { rev: 2 })); assert.ok(!JSON.stringify(ok(d("part", "openLesson"))).includes("recommendations"));
});

const R2 = require("../js/report.js"), GOOD = { criteria_themes: [{ criterion: 1, strengths: "Clear “links”", improvements: "" }], discussion_summary: "D", reflection_summary: "R", recommendations: ["One"] };
test("the AI's answer is read with or without extra text, and problems are explained", () => {
  const j = JSON.stringify(GOOD); for (const t of [j, "Here it is:\n```json\n" + j + "\n```\nHope it helps!", j.replace('["One"]', '["One",]')]) assert.deepEqual(R2.read(t).content, { criteria: [{ no: 1, strengths: "Clear “links”", improvements: "" }], discussion: "D", reflection: "R", recommendations: ["One"] });
  assert.equal(R2.read('{“criteria_themes”: [], “discussion_summary”: “D”, “reflection_summary”: “R”, “recommendations”: []}').content.discussion, "D");
  assert.match(R2.read(j.slice(0, 90)).problem, /cut off, and .*"reflection_summary"/); assert.match(R2.read("Sorry").problem, /no JSON/); const { reflection_summary, ...rest } = GOOD; assert.match(R2.read(JSON.stringify(rest)).problem, /"reflection_summary" is missing/); assert.match(R2.repair("x."), /criteria_themes/);
});
test("the prompt holds all the data, also in three parts", () => {
  const data = { lesson: { theme: "T" }, comments: Array.from({ length: 60 }, (_, i) => ({ text: "comment number " + i })), reflections: [] }, p = R2.prompt("First.", data, " more "), parts = R2.split(p, 3);
  assert.deepEqual(JSON.parse(p.split("DATA:\n")[1].split("\n\nOTHER")[0]), data); assert.match(p, /OTHER DATA:\nmore$/); assert.equal(parts.length, 3); assert.equal(parts.map(x => x.slice(x.indexOf("\n\n") + 2)).join("\n"), p.trim()); assert.match(parts[2], /last part/);
});
