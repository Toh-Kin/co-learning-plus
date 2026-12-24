const test = require("node:test"), assert = require("node:assert"), fake = require("./fake-google");
function ready() { const f = fake(); f.g.setup(); f.addSamples(); f.g.reset_(); f.g.setup(); return f; }
const answers = o => ({ "Email": "new.teacher@example.com", "Type your email again": "New.Teacher@example.com ", "Full name, as in your school records": "New Teacher", "School": "Demo DS", "Role you are applying for": "Participant", ...o });
const user = (f, email) => f.sheet("Users").data.find(r => String(r[1]).trim().toLowerCase() === email);

test("setup makes one form, after the schools are there, and can run again", () => {
  const f = fake(); f.g.setup(); assert.equal(f.form.made, 0); assert.match(f.logs.join(), /Add the schools/);
  f.addSamples(); for (let i = 0; i < 2; i++) { f.g.reset_(); f.g.setup(); }
  assert.equal(f.form.made, 1); assert.deepEqual(f.triggers, ["onRegister", "onAdminEdit", "backup"]);
  assert.ok(f.sheet("FormResponses")); assert.deepEqual([...f.form.items[3].choices], ["Demo TTC", "Demo DS", "Other School", "Sample TTC", "Sample DS"]);
});
test("a new person can use the app at once, as a Participant", () => {
  const f = ready(); f.submit(answers({}));
  const m = f.mails[0]; assert.equal(m.to, "new.teacher@example.com"); assert.match(m.body, /registered at Demo DS as Participant/); assert.doesNotMatch(m.body, /You asked/);
  assert.ok(f.call("requestCode", { email: "new.teacher@example.com" }).ok);
  const me = f.call("verifyCode", { email: "new.teacher@example.com", code: f.mails[1].body.match(/\d{3} \d{3}/)[0] }).data.me;
  assert.equal(me.role, "Participant"); assert.equal(me.school, "Demo DS"); assert.equal(me.boxId, "BOX1");
});
test("a higher role is only a request, Ambassador too", () => {
  for (const r of ["Ambassador", "School Admin", "Admin"]) {
    const f = ready(); f.submit(answers({ "Role you are applying for": r + " (an Admin will check)" }));
    const u = user(f, "new.teacher@example.com"); assert.equal(u[4], "Participant"); assert.equal(u[5], r);
    assert.ok(f.mails[0].body.includes("You asked for the role " + r + ". An Admin will check this. Until then, you can use the system as a Participant."));
  }
  const f = ready(); f.submit(answers({ "Role you are applying for": "Super Admin" })); assert.equal(user(f, "new.teacher@example.com")[5], "");
});
test("different emails register nobody", () => {
  const f = ready(), n = f.sheet("Users").data.length; f.submit(answers({ "Type your email again": "other@example.com" }));
  assert.equal(f.sheet("Users").data.length, n); assert.equal(f.mails.length, 0);
});
test("registering again changes no name, school or role", () => {
  const f = ready(), n = f.sheet("Users").data.length, e = "a.mukamana@example.com";
  const again = { "Email": e, "Type your email again": e };
  f.submit(answers(again)); f.submit(answers({ ...again, "Role you are applying for": "Ambassador (an Admin will check)" }));
  assert.equal(f.sheet("Users").data.length, n); assert.deepEqual(user(f, e).slice(2, 7), ["A. Mukamana", "S1", "School Admin", "", "Active"]);
  assert.match(f.mails[0].body, /already registered at Demo TTC as School Admin/);
  const s = "p.habimana@example.com"; f.submit(answers({ "Email": s, "Type your email again": s })); assert.equal(user(f, s)[6], "Stopped"); assert.equal(f.mails.length, 2);
});
test("names cannot carry formulas, links or HTML", () => {
  const f = ready(); f.submit(answers({ "Full name, as in your school records": "=+IMPORTXML(\"https://x.example.com\")<b>Bad & co" }));
  const name = user(f, "new.teacher@example.com")[2]; assert.match(name, /^IMPORTXML/); assert.doesNotMatch(name, /[<>\/:="]/); assert.match(f.mails[0].htmlBody, /&amp; co/);
  f.submit(answers({ "Email": "z@example.com", "Type your email again": "z@example.com", "Full name, as in your school records": "Jean d'Arc Uwase-Kamana" }));
  assert.equal(user(f, "z@example.com")[2], "Jean d'Arc Uwase-Kamana");
  assert.throws(() => f.submit(answers({ "Email": "=a@example.com", "Type your email again": "=a@example.com" })));
});
test("role changes by hand are written in the log once", () => {
  const f = ready(), rows = () => f.sheet("RoleChangeLog").data.slice(1).map(r => r.slice(1).join("|")), start = rows().length;
  user(f, "c.mugisha@example.com")[4] = "Ambassador"; f.edit("Users", "kin@example.com"); f.edit("Users", "kin@example.com");
  assert.equal(rows().length, start + 1); assert.equal(rows().at(-1), "kin@example.com|U-1|C. Mugisha|Participant|Ambassador");
  user(f, "c.mugisha@example.com")[4] = "Participant"; f.edit("Users", ""); assert.equal(rows().at(-1), "Unknown|U-1|C. Mugisha|Ambassador|Participant");
});
test("a new school shows up in the form", () => {
  const f = ready(); f.sheet("Schools").appendRow(["S9", "New School", "DS", "BOX1", "Active"]); f.edit("Schools", "kin@example.com");
  assert.ok(f.form.items[3].choices.includes("New School"));
});
test("registration emails stop before login codes do", () => {
  const f = ready(); f.state.quota = 100; f.submit(answers({})); assert.equal(f.mails.length, 0);
  assert.ok(f.call("requestCode", { email: "new.teacher@example.com" }).ok);
});
