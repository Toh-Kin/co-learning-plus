const test = require("node:test"), assert = require("node:assert"), { ready, full, date, ok, no } = require("./helpers");
const Q = "What best describes you?", answers = o => ({ Email: "new@example.com", "Type your email again": "new@example.com", "Full name, as in your school records": "New Person", School: "TTC A", "Role you are applying for": "Participant", ...o });
const user = (f, email) => { const d = f.sheet("Users").data, r = d.find(x => x[1] === email); return r && r[d[0].indexOf("category")]; };
function lesson() {
  const r = ready(), d = r.f.sheet("Users").data, c = d[0].indexOf("category"); for (const [id, v] of [["U-part", "Student Teacher"], ["U-part2", "DS Teacher"], ["U-amb", "TTC Tutor"], ["U-ambDs", "Boss"]]) { const x = d.find(u => u[0] === id); while (x.length <= c) x.push(""); x[c] = v; }
  r.id = ok(r.call("sa", "saveLesson", { publish: true, lesson: full(r.f, { cpdDate: date(r.f, -1) }) })).id; r.do = (w, a, p) => r.call(w, a, { id: r.id, ...p }); return r;
}
test("the form asks for the category once; other staff stay empty", () => {
  const { f } = ready(), items = () => f.form.items.filter(i => i.title === Q); assert.equal(items().length, 1); assert.deepEqual(items()[0].choices, ["Student Teacher", "DS Teacher", "TTC Tutor", "Other staff"]); f.form.items.splice(f.form.items.indexOf(items()[0]), 1); for (let i = 0; i < 2; i++) { f.g.reset_(); f.g.setup(); } assert.equal(items().length, 1);
  f.submit(answers({ [Q]: "Student Teacher" })); assert.equal(user(f, "new@example.com"), "Student Teacher"); f.submit(answers({ [Q]: "TTC Tutor" })); assert.equal(user(f, "new@example.com"), "Student Teacher");
  const other = { Email: "b@example.com", "Type your email again": "b@example.com" }; f.submit(answers({ ...other, [Q]: "Other staff" })); assert.equal(user(f, "b@example.com"), ""); f.submit(answers({ ...other, [Q]: "TTC Tutor" })); assert.equal(user(f, "b@example.com"), "TTC Tutor");
});
test("the category changes nothing in what a person can do", () => {
  const { do: d, call } = lesson(); assert.deepEqual(["part", "part2", "ambDs"].map(w => ok(call(w, "start")).me.category), ["Student Teacher", "DS Teacher", ""]);
  for (const w of ["part", "part2"]) { ok(d(w, "addComment", { type: "Good", criterion: 1, text: "x", sec: 1 })); ok(d(w, "setAttendance", { joined: true })); ok(d(w, "saveReflection", { learned: "a", willTry: "b", workOn: [], rating: 3 })); for (const a of ["listParticipants", "exportData", "getReport", "listReflections"]) no(d(w, a), "NO_ACCESS"); }
  assert.ok(!/Student Teacher|DS Teacher/.test(JSON.stringify(ok(d("part2", "openLesson")))));
});
test("the list, the files and the report show the category", () => {
  const { do: d } = lesson(); for (const w of ["part", "part2", "ambDs"]) ok(d(w, "addComment", { type: "Good", criterion: 1, text: "x", sec: 1 }));
  assert.deepEqual(ok(d("amb", "listParticipants")).people.map(p => p.name + ":" + p.category), ["amb:TTC Tutor", "ambDs:", "part:Student Teacher", "part2:DS Teacher", "sa:", "saDs:"]);
  for (const k of ["participants", "comments", "reflections"]) { const x = ok(d("admin", "exportData", { kind: k })); assert.ok(x.head.includes("Category")); assert.ok(x.rows.every(r => r.length === x.head.length)); } const x = ok(d("admin", "exportData", { kind: "comments" })); assert.deepEqual(x.rows.map(r => r[x.head.indexOf("Category")]).sort(), ["", "DS Teacher", "Student Teacher"]);
  ok(d("sa", "setState", { state: "Report" })); assert.deepEqual(ok(d("sa", "getReport")).counts.categories, [{ name: "Student Teacher", n: 1 }, { name: "DS Teacher", n: 1 }, { name: "Other", n: 1 }]);
});
