const test = require("node:test"), assert = require("node:assert"), { ready, full, basics, date, ok, no, DAY } = require("./helpers");

test("setup adds the Sample area once, with its own data", () => {
  const { f, call } = ready(), has = () => f.sheet("Schools").data.filter(r => /^SAM-/.test(r[0])); assert.deepEqual(has().map(r => r.slice(0, 5)), [["SAM-TTC", "Sample TTC", "TTC", "SAM", "Active"], ["SAM-DS", "Sample DS", "DS", "SAM", "Active"]]);
  f.g.reset_(); f.g.setup(); assert.equal(has().length, 2); assert.ok(f.form.items.find(i => i.choices.includes("Sample TTC"))); const l = ok(call("admin", "saveLesson", { publish: true, lesson: full(f, { schoolId: "SAM-TTC", teacherId: "", teacherName: "Test" }) })); assert.match(l.id, /^SAM-/); no(call("part", "getLesson", { id: l.id }), "NOT_FOUND");
  const d = f.sheet("Schools").data; d.splice(d.findIndex(r => r[0] === "SAM-TTC"), 2); f.g.reset_(); f.g.setup(); assert.equal(has().length, 0);
});
test("the backup copies every spreadsheet, keeps 14 days and removes only its own older copies", () => {
  const { f, call } = ready(); ok(call("sa", "saveLesson", { publish: true, lesson: full(f, { theme: "Keep me" }) })); assert.ok(f.triggers.includes("backup")); f.g.backup();
  const main = Object.values(f.folders).find(x => /Backups/.test(x.name)), first = main.folders[0], names = b => b.getSheets().map(s => s.name); assert.equal(first.files.length, 4);
  const admin = f.books[first.files[0]], box = first.files.map(x => f.books[x]).find(b => b.getSheetByName("Lessons") && b.getSheetByName("Lessons").data.length > 1); assert.ok(admin.getSheetByName("Users").data.length > 5 && !names(admin).includes("Sessions") && !names(admin).includes("(empty)")); assert.equal(box.getSheetByName("Lessons").data[1][2], "Keep me");
  f.g.backup(); assert.deepEqual(main.folders.map(x => x.trashed), [true, false]); for (let i = 0; i < 15; i++) { f.clock.skew += DAY; f.g.backup(); }
  assert.equal(main.folders.filter(x => !x.trashed).length, 14); assert.equal(main.trashed, false); assert.equal(f.boxSheet("AAA", "Lessons").data.length, 2); assert.equal(f.sheet("Users").data.length > 5, true);
});
test("a backup that fails leaves the older copies alone", () => {
  const { f } = ready(); f.g.backup(); f.clock.skew += DAY; const bad = f.boxSheet("AAA", "Lessons"); bad.copyTo = () => { throw new Error("Google is busy"); }; assert.throws(() => f.g.backup(), /busy/);
  const main = Object.values(f.folders).find(x => /Backups/.test(x.name)); assert.deepEqual(main.folders.map(x => x.trashed), [false, true]); assert.equal(JSON.parse(f.props.BACKUPS).length, 1);
});
test("the notice is added to the form, but a text changed by hand stays", () => {
  const { f } = ready(); assert.match(f.form.description, /pupils' names/); f.form.description = "Register once. We use your email only for login and contact."; f.g.reset_(); f.g.setup(); assert.match(f.form.description, /pupils' names/); f.form.description = "Mine"; f.g.reset_(); f.g.setup(); assert.equal(f.form.description, "Mine");
});
test("publishing needs the permission for the video; a new video needs it again", () => {
  const { f, call } = ready(), save = (o, p) => call("sa", "saveLesson", { ...p, lesson: full(f, o) }); for (const videoOk of [false, undefined, "true"]) no(save({ videoOk }, { publish: true }), "MISSING"); const dr = ok(save({ videoOk: false })); assert.equal(dr.videoOk, false);
  const l = ok(save({}, { id: dr.id, publish: true })); assert.equal(l.videoOk, true); ok(save({ videoOk: false, theme: "New" }, { id: l.id })); no(save({ videoOk: false, video: "https://youtu.be/AAAAAAAAAAA" }, { id: l.id }), "MISSING"); assert.equal(ok(save({ video: "https://youtu.be/AAAAAAAAAAA" }, { id: l.id })).videoOk, true);
  const s = f.boxSheet("AAA", "Lessons").data, c = k => s[0].indexOf(k); assert.equal(s[1][c("video_ok_by")], "U-sa"); s[1][c("video_ok_by")] = ""; assert.equal(ok(save({ videoOk: false, video: "https://youtu.be/AAAAAAAAAAA" }, { id: l.id })).videoOk, false); assert.equal(ok(call("part", "getLesson", { id: l.id })).videoOk, undefined);
});
