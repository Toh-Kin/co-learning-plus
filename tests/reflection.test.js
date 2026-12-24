const test = require("node:test"), assert = require("node:assert"), { ready, full, date, ok, no } = require("./helpers");
const R = o => ({ learned: "Pair work helps", willTry: "Ask why", workOn: [5, 2], rating: 4, other: "", ...o });
// A lesson one day after its CPD day.
function lesson() { const r = ready(); r.id = ok(r.call("sa", "saveLesson", { publish: true, lesson: full(r.f, { cpdDate: date(r.f, -1) }) })).id; r.do = (w, a, p) => r.call(w, a, { id: r.id, ...p }); return r; }

test("a reflection is saved once for each person and can be changed", () => {
  const { do: d, f } = lesson(), a = ok(d("part", "saveReflection", R())); assert.deepEqual([a.mine.learned, a.mine.workOn, a.mine.rating, a.question], ["Pair work helps", [2, 5], 4, "I can use what I learned in my own lessons."]);
  ok(d("part", "saveReflection", R({ learned: "=1+1", willTry: "2027-01-01", workOn: [], rating: 5, other: "'q'" }))); const m = ok(d("part", "openLesson")).reflect.mine; assert.deepEqual([m.learned, m.willTry, m.workOn, m.rating, m.other], ["=1+1", "2027-01-01", [], 5, "'q'"]);
  assert.equal(f.boxSheet("AAA", "Reflections").data.length, 2); assert.equal(ok(d("part", "getLesson")).progress.reflected, true); assert.equal(ok(d("part2", "getLesson")).progress.reflected, false);
});
test("one chosen criterion stays a number list, and wrong input is refused", () => {
  const { do: d } = lesson(); assert.deepEqual(ok(d("part", "saveReflection", R({ workOn: [3, 3] }))).mine.workOn, [3]);
  for (const o of [{ learned: " " }, { willTry: undefined }, { rating: 0 }, { rating: 6 }, { rating: "4" }, { rating: 2.5 }, { workOn: [1, 2, 3] }, { workOn: [9] }, { workOn: ["1"] }]) no(d("part", "saveReflection", R(o)), "BAD_INPUT");
});
test("only the writer, the School Admin of the writer's school, and Admins can read it", () => {
  const { do: d, call, id } = lesson(); ok(d("part", "saveReflection", R({ learned: "SECRET-TTC" }))); ok(d("part2", "saveReflection", R({ learned: "SECRET-DS" })));
  const see = w => ok(d(w, "listReflections")).map(r => r.learned); assert.deepEqual(see("sa"), ["SECRET-TTC"]); assert.deepEqual(see("saDs"), ["SECRET-DS"]); assert.deepEqual(see("admin"), ["SECRET-TTC", "SECRET-DS"]);
  for (const w of ["part", "part2", "amb", "ambDs"]) no(d(w, "listReflections"), "NO_ACCESS"); no(d("other", "listReflections"), "NOT_FOUND"); no(d("nobody", "listReflections"), "LOGIN"); no(d("noSchool", "listReflections"), "NOT_FOUND"); no(d("other", "saveReflection", R()), "NOT_FOUND");
  for (const w of ["amb", "ambDs", "part2", "saDs", "sa", "admin"]) for (const [a, p] of [["openLesson", { id }], ["getLesson", { id }], ["getDiscussion", { id }], ["listComments", { id }], ["start", { lessonId: id }], ["start", { list: true }]]) assert.ok(!JSON.stringify(call(w, a, p)).includes("SECRET-TTC"), w + " " + a);
  assert.ok(!JSON.stringify(ok(d("admin", "listReflections"))).includes("@"));
});
test("it opens after the CPD day and closes when the lesson is done", () => {
  const { do: d } = lesson(); ok(d("sa", "setState", { state: "Discussion" })); no(d("part", "saveReflection", R()), "CLOSED"); assert.equal(ok(d("part", "openLesson")).reflect.started, false);
  ok(d("sa", "setState", { state: "Reflection" })); ok(d("part", "saveReflection", R())); ok(d("sa", "setState", { state: "Done" })); no(d("part", "saveReflection", R({ learned: "x" })), "CLOSED");
  const r = ok(d("part", "openLesson")).reflect; assert.deepEqual([r.open, r.started, r.mine.learned], [false, true, "Pair work helps"]);
});
test("the rating sentence can be changed in Settings; the old sentence stays with the old answers; no lock is needed", () => {
  const { do: d, f } = lesson(); ok(d("part", "saveReflection", R())); const s = f.sheet("Settings").data; s.find(r => r[0] === "rating_question")[1] = "New sentence"; f.state.locked = true;
  assert.equal(ok(d("part2", "saveReflection", R())).question, "New sentence"); const b = f.boxSheet("AAA", "Reflections").data, c = b[0].indexOf("rating_question"); assert.deepEqual([b[1][c], b[2][c]], ["I can use what I learned in my own lessons.", "New sentence"]);
});
