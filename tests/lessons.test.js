const test = require("node:test"), assert = require("node:assert"), fake = require("./fake-google");
const DAY = 86400000, PDF = Buffer.from("%PDF-1.4 test").toString("base64"), PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]).toString("base64");
// Areas A and B, two schools each. Logins are made directly in the Sessions sheet to keep the tests short.
function ready() {
  const f = fake(); f.g.setup();
  [["AAA-TTC", "TTC A", "TTC"], ["AAA-DS", "GS A", "DS"], ["BBB-TTC", "TTC B", "TTC"]].forEach(r => f.sheet("Schools").appendRow(r.concat("", "Active")));
  f.g.reset_(); f.g.setup();
  const t = {};
  [["part", "AAA-TTC", "Participant"], ["amb", "AAA-TTC", "Ambassador"], ["sa", "AAA-TTC", "School Admin"], ["saDs", "AAA-DS", "School Admin"], ["other", "BBB-TTC", "School Admin"], ["admin", "", "Admin"], ["noSchool", "", "School Admin"]].forEach(([n, school, role]) => {
    f.sheet("Users").appendRow(["U-" + n, n.toLowerCase() + "@example.com", n, school, role, "", "Active", "", ""]);
    t[n] = "token-" + n; f.g.reset_(); f.sheet("Sessions").appendRow([f.g.hash_(t[n]), "U-" + n, new Date(), new Date(Date.now() + 90 * DAY)]);
  });
  return { f, t, call: (who, action, p) => f.call(action, p, t[who]) };
}
const date = (f, n) => new Date(Date.now() + f.clock.skew + n * DAY + 7200000).toISOString().slice(0, 10);
const basics = (f, o) => ({ theme: "Fractions", teacherId: "U-part", subject: "Maths", grade: "P4", lessonDate: date(f, -3), ...o });
const full = (f, o) => basics(f, { video: "https://youtu.be/l5QGeScx6ME?si=abc", cpdDate: date(f, 3), ...o });
const ok = r => { assert.equal(r.ok, true, r.code + ": " + r.message); return r.data; };
const no = (r, code) => { assert.equal(r.ok, false); assert.equal(r.code, code, r.message); };

test("setup makes one spreadsheet per area and keeps it", () => {
  const { f } = ready(), ids = () => f.sheet("Boxes").data.slice(1).map(r => r[2]).join(), a = ids(); f.g.reset_(); f.g.setup();
  assert.equal(ids(), a); assert.ok(f.boxSheet("AAA", "Lessons")); assert.ok(f.boxSheet("BBB", "LessonFiles"));
  assert.ok(f.sheet("Settings").data.some(r => r[0] === "subjects" && r[1] === "Maths, English, Kinyarwanda, SET, Social Studies"));
});
test("a draft needs the basics, and only its own school and Admins see it", () => {
  const { f, call } = ready();
  for (const k of ["theme", "teacherId", "subject", "grade", "lessonDate"]) no(call("sa", "saveLesson", { lesson: basics(f, { [k]: "" }) }), "MISSING");
  const l = ok(call("sa", "saveLesson", { lesson: basics(f) }));
  assert.equal(l.state, "Draft"); assert.equal(l.lessonDate, date(f, -3)); assert.equal(l.school, "TTC A"); assert.match(l.id, /^AAA-/);
  for (const w of ["part", "amb", "saDs", "other"]) { no(call(w, "getLesson", { id: l.id }), "NOT_FOUND"); assert.equal(ok(call(w, "listLessons", {})).length, 0); }
  assert.equal(ok(call("sa", "listLessons", {})).length, 1); assert.equal(ok(call("admin", "listLessons", { boxId: "AAA" })).length, 1);
  assert.equal(ok(call("admin", "listLessons", { boxId: "BBB" })).length, 0);
});
test("publishing needs the video and the CPD date; then the area sees it, other areas do not", () => {
  const { f, call } = ready();
  no(call("sa", "saveLesson", { publish: true, lesson: basics(f) }), "MISSING");
  const l = ok(call("sa", "saveLesson", { publish: true, lesson: full(f) }));
  assert.equal(l.state, "Before"); assert.equal(l.video, "l5QGeScx6ME"); assert.equal(l.days, 3);
  for (const w of ["part", "amb", "saDs"]) { const v = ok(call(w, "getLesson", { id: l.id })); assert.equal(v.canManage, false); assert.equal(v.teacherId, undefined); }
  no(call("other", "getLesson", { id: l.id }), "NOT_FOUND"); assert.equal(ok(call("other", "listLessons", { boxId: "AAA" })).length, 0);
  no(call("sa", "saveLesson", { id: l.id, lesson: basics(f) }), "MISSING");
  no(call("noSchool", "listLessons", {}), "NO_SCHOOL");
});
test("only the own School Admin and Admins can change a lesson, also with direct calls", () => {
  const { f, call } = ready(), l = ok(call("sa", "saveLesson", { publish: true, lesson: full(f) }));
  const tries = [["saveLesson", { id: l.id, lesson: full(f, { theme: "X" }) }], ["setState", { id: l.id, state: "Done" }], ["addFile", { id: l.id, name: "a.pdf", data: PDF }], ["deleteFile", { id: l.id, fileId: "F-1" }]];
  for (const [a, p] of tries) { no(call("part", a, p), "NO_ACCESS"); no(call("amb", a, p), "NO_ACCESS"); no(call("saDs", a, p), "NO_ACCESS"); no(call("other", a, p), "NOT_FOUND"); no(call("nobody", a, p), "LOGIN"); }
  for (const w of ["part", "amb"]) for (const a of ["saveLesson", "lessonForm"]) no(call(w, a, { lesson: full(f) }), "NO_ACCESS");
  assert.equal(ok(call("part", "getLesson", { id: l.id })).theme, "Fractions");
  assert.equal(ok(call("admin", "saveLesson", { id: l.id, lesson: full(f, { theme: "By admin" }) })).theme, "By admin");
  const mine = ok(call("sa", "saveLesson", { lesson: basics(f, { schoolId: "BBB-TTC" }) })); assert.equal(mine.school, "TTC A", "a School Admin cannot choose another school");
  no(call("admin", "saveLesson", { lesson: basics(f) }), "BAD_INPUT"); assert.match(ok(call("admin", "saveLesson", { lesson: basics(f, { schoolId: "BBB-TTC", teacherId: "U-other" }) })).id, /^BBB-/);
});
test("the teacher must be a person of the school; choices must be in the list", () => {
  const { f, call } = ready();
  for (const o of [{ teacherId: "U-other" }, { teacherId: "U-saDs" }, { teacherId: "x" }, { subject: "Magic" }, { grade: "P9" }]) no(call("sa", "saveLesson", { lesson: basics(f, o) }), "MISSING");
  for (const o of [{ lessonDate: "2027-02-30" }, { lessonDate: "soon" }, { video: "https://example.com/l5QGeScx6ME" }, { video: "https://youtu.be/short" }]) no(call("sa", "saveLesson", { lesson: basics(f, o) }), "BAD_INPUT");
  for (const v of ["https://www.youtube.com/watch?v=l5QGeScx6ME", "https://m.youtube.com/watch?app=desktop&v=l5QGeScx6ME&t=5s", "youtube.com/shorts/l5QGeScx6ME", "l5QGeScx6ME", "https://www.youtube.com/live/l5QGeScx6ME?x=1"]) assert.equal(ok(call("sa", "saveLesson", { lesson: basics(f, { video: v }) })).video, "l5QGeScx6ME");
  const form = ok(call("sa", "lessonForm", {})); assert.deepEqual(form.schools.map(s => s.id), ["AAA-TTC"]); assert.ok(!JSON.stringify(form).includes("@"), "no emails");
  assert.equal(form.criteria, "Rwanda Primary v1 (7 items)"); assert.deepEqual(ok(call("admin", "lessonForm", { boxId: "AAA" })).schools.map(s => s.id), ["AAA-TTC", "AAA-DS"]);
});
test("text is kept as text: no formulas, dates or numbers", () => {
  const { f, call } = ready();
  for (const theme of ["=1+1", "2027-01-08", "1/2", "+1"]) { const l = ok(call("sa", "saveLesson", { lesson: basics(f, { theme, aim: "=A1" }) })); assert.equal(l.theme, theme); assert.equal(ok(call("sa", "saveLesson", { id: l.id, lesson: basics(f, { theme, aim: "=A1" }) })).aim, "=A1"); ok(call("sa", "saveLesson", { id: l.id, publish: true, lesson: full(f, { theme }) })); assert.equal(ok(call("sa", "setState", { id: l.id, state: "Done" })).theme, theme); }
});
test("the state follows the CPD date, and a choice by hand stays until the next change", () => {
  const { f, call } = ready(), l = ok(call("sa", "saveLesson", { publish: true, lesson: full(f, { cpdDate: date(f, 2) }) })), see = w => ok(call(w || "part", "getLesson", { id: l.id })).state, set = state => ok(call("sa", "setState", { id: l.id, state })).state;
  assert.equal(see(), "Before"); f.clock.skew += DAY; assert.equal(see(), "Before");
  assert.equal(set("Discussion"), "Discussion"); f.clock.skew += DAY; assert.equal(see(), "Discussion");
  assert.equal(set("Before"), "Before"); f.clock.skew += DAY; assert.equal(see(), "Reflection");
  assert.equal(set("Discussion"), "Discussion"); f.clock.skew += 5 * DAY; assert.equal(see(), "Discussion"); assert.equal(set("Auto"), "Reflection");
  ok(call("sa", "saveLesson", { id: l.id, lesson: full(f, { cpdDate: date(f, 4) }) })); assert.equal(see(), "Before", "a new CPD date starts again");
  assert.equal(set("Done"), "Done"); f.clock.skew += 9 * DAY; assert.equal(see(), "Done");
  f.boxSheet("AAA", "Lessons").data[1][13] = "Report"; assert.equal(see(), "Done"); assert.equal(see("sa"), "Report");
  f.boxSheet("AAA", "Lessons").data[1][13] = "Opne"; no(call("part", "getLesson", { id: l.id }), "NOT_FOUND");
  no(call("sa", "setState", { id: l.id, state: "Before" }), "BAD_INPUT");
});
test("lesson plan files: checked by content, limited, private to the area", () => {
  const { f, call } = ready(), l = ok(call("sa", "saveLesson", { publish: true, lesson: full(f) })), d = ok(call("sa", "saveLesson", { lesson: basics(f) }));
  const files = ok(call("sa", "addFile", { id: l.id, name: "=My/plan.exe", data: PDF })); assert.equal(files[0].name, "Myplan.pdf"); assert.equal(files[0].type, "application/pdf");
  assert.deepEqual(ok(call("part", "getFile", { id: l.id, fileId: files[0].id })), { name: "Myplan.pdf", type: "application/pdf", data: PDF });
  assert.ok(!JSON.stringify(ok(call("part", "getLesson", { id: l.id }))).includes("file1"), "the Drive ID is not sent");
  no(call("other", "getFile", { id: l.id, fileId: files[0].id }), "NOT_FOUND");
  const hidden = ok(call("sa", "addFile", { id: d.id, name: "x", data: PNG }))[0]; no(call("part", "getFile", { id: d.id, fileId: hidden.id }), "NOT_FOUND"); no(call("part", "getFile", { id: l.id, fileId: hidden.id }), "NOT_FOUND");
  for (const data of ["", "!!!", Buffer.from("<html>").toString("base64"), "A".repeat(7.1e6)]) no(call("sa", "addFile", { id: l.id, name: "a.pdf", data }), "BAD_FILE");
  for (let i = 0; i < 5; i++) ok(call("sa", "addFile", { id: l.id, name: "p" + i, data: PNG })); no(call("sa", "addFile", { id: l.id, name: "p", data: PNG }), "BAD_FILE");
  assert.equal(ok(call("sa", "deleteFile", { id: l.id, fileId: files[0].id })).length, 5); assert.equal(f.drive.file1.trashed, true); no(call("part", "getFile", { id: l.id, fileId: files[0].id }), "NOT_FOUND");
});
test("a teacher with no account: a typed name, no email", () => {
  const { f, call } = ready(), typed = o => basics(f, { teacherId: "", teacherName: "  Student  Teacher ", ...o }), users = f.sheet("Users").data.length;
  const l = ok(call("sa", "saveLesson", { publish: true, lesson: full(f, { teacherId: "", teacherName: "  Student  Teacher " }) }));
  assert.equal(l.teacher, "Student Teacher"); assert.equal(ok(call("part", "listLessons", {}))[0].teacher, "Student Teacher"); assert.equal(f.sheet("Users").data.length, users); assert.equal(f.mails.length, 0);
  no(call("sa", "saveLesson", { lesson: typed({ teacherName: "  " }) }), "MISSING"); assert.equal(ok(call("sa", "saveLesson", { lesson: typed({ teacherName: "=1+1" }) })).teacher, "=1+1");
  const c = ok(call("sa", "saveLesson", { id: l.id, lesson: full(f, { teacherName: "ignored" }) })); assert.equal(c.teacher, "part"); assert.equal(c.teacherName, "");
});
test("setup adds a new column to an older sheet and keeps its lessons", () => {
  const { f, call } = ready(), l = ok(call("sa", "saveLesson", { lesson: basics(f) })), s = f.boxSheet("AAA", "Lessons"); s.data.forEach(r => r.pop());
  assert.ok(!s.data[0].includes("teacher_name")); assert.equal(ok(call("sa", "getLesson", { id: l.id })).teacher, "part");
  f.g.reset_(); f.g.setup(); assert.equal(s.data[0].at(-1), "teacher_name"); assert.equal(ok(call("sa", "saveLesson", { id: l.id, lesson: basics(f, { teacherId: "", teacherName: "New" }) })).teacher, "New");
});
