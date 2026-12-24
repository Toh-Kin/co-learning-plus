// Run: node --test tests/*.test.js
const test = require("node:test"), assert = require("node:assert"), fake = require("./fake-google");
const MIN = 60000, DAY = 86400000;
function ready() { const f = fake(); f.g.setup(); f.addSamples(); return f; }
const lastCode = f => f.mails.at(-1).body.match(/(\d{3}) (\d{3})/).slice(1).join("");
function login(f, email) {
  const r = f.call("requestCode", { email }); assert.equal(r.ok, true, r.message);
  const v = f.call("verifyCode", { email, code: lastCode(f) }); assert.equal(v.ok, true, v.message);
  return v.data;
}
const code = r => { assert.equal(r.ok, false); return r.code; };

test("setup can run twice and keeps the data", () => {
  const f = fake(); f.g.setup(); const id = f.props.ADMIN_SHEET_ID, s = f.props.SECRET; f.g.reset_(); f.g.setup();
  assert.equal(f.props.ADMIN_SHEET_ID, id); assert.equal(f.props.SECRET, s);
  assert.equal(f.sheet("Users").data.length, 2); assert.equal(f.sheet("Criteria").data.length, 8);
  assert.equal(login(f, "kin@example.com").me.role, "Super Admin");
});
test("login works, email case and spaces do not matter", () => {
  const f = ready(), d = login(f, " C.Mugisha@Example.com ");
  assert.deepEqual(d.me, { id: "U-1", name: "C. Mugisha", role: "Participant", category: "", school: "Demo TTC", boxId: "BOX1", canCreate: false });
  assert.equal(d.criteria.length, 7);
  assert.equal(f.call("start", {}, d.token).data.me.id, "U-1");
  assert.equal(f.mails[0].to, "c.mugisha@example.com");
  const stored = JSON.stringify([f.sheet("Sessions").data, f.sheet("LoginLog").data]);
  assert.ok(!stored.includes(d.token), "token is not stored as it is");
});
test("a row typed by hand gets an ID", () => {
  const f = ready(), d = login(f, "e.niyonsenga@example.com");
  assert.match(d.me.id, /^U-/); assert.equal(d.me.role, "Participant"); assert.equal(d.me.boxId, "");
  assert.equal(f.call("start", {}, d.token).data.me.id, d.me.id);
});
test("unknown, stopped and bad emails get no code", () => {
  const f = ready();
  assert.equal(code(f.call("requestCode", { email: "nobody@example.com" })), "NOT_REGISTERED");
  assert.equal(code(f.call("requestCode", { email: "p.habimana@example.com" })), "NOT_ACTIVE");
  for (const email of ["", "x", null, { a: 1 }, "a b@example.com"]) assert.equal(code(f.call("requestCode", { email })), "BAD_EMAIL");
  assert.equal(f.mails.length, 0);
});
test("a code works once, for 10 minutes, for 5 tries, for its own email", () => {
  const f = ready(), email = "c.mugisha@example.com", other = "a.mukamana@example.com";
  login(f, email); assert.equal(code(f.call("verifyCode", { email, code: lastCode(f) })), "CODE_EXPIRED");
  f.clock.skew += 2 * MIN; f.call("requestCode", { email });
  assert.equal(code(f.call("verifyCode", { email: other, code: lastCode(f) })), "CODE_EXPIRED");
  f.clock.skew += 11 * MIN; assert.equal(code(f.call("verifyCode", { email, code: lastCode(f) })), "CODE_EXPIRED");
  f.call("requestCode", { email }); const good = lastCode(f), bad = good === "000000" ? "111111" : "000000";
  for (let i = 0; i < 4; i++) assert.equal(code(f.call("verifyCode", { email, code: bad })), "CODE_WRONG");
  assert.equal(code(f.call("verifyCode", { email, code: bad })), "CODE_EXPIRED");
  assert.equal(code(f.call("verifyCode", { email, code: good })), "CODE_EXPIRED");
});
test("codes are limited per minute, per hour and by the daily mail limit", () => {
  const f = ready(), email = "c.mugisha@example.com";
  for (let i = 0; i < 5; i++) { assert.ok(f.call("requestCode", { email }).ok); assert.equal(code(f.call("requestCode", { email })), "WAIT"); f.clock.skew += 2 * MIN; }
  assert.equal(code(f.call("requestCode", { email })), "WAIT"); assert.equal(f.mails.length, 5);
  f.clock.skew += 61 * MIN; assert.ok(f.call("requestCode", { email }).ok);
  f.state.quota = 3; assert.equal(code(f.call("requestCode", { email: "a.mukamana@example.com" })), "MAIL_LIMIT");
});
test("a session ends after 30 days, at log out, or when the account is stopped", () => {
  const f = ready(), a = login(f, "c.mugisha@example.com"), b = login(f, "a.mukamana@example.com");
  assert.ok(f.call("logout", {}, a.token).ok); assert.equal(code(f.call("start", {}, a.token)), "LOGIN");
  f.clock.skew += 29 * DAY; assert.ok(f.call("start", {}, b.token).ok);
  f.clock.skew += 2 * DAY; assert.equal(code(f.call("start", {}, b.token)), "LOGIN");
  const c = login(f, "c.mugisha@example.com"); f.sheet("Users").data[2][6] = "Stopped";
  assert.equal(code(f.call("start", {}, c.token)), "LOGIN");
  assert.equal(f.sheet("Sessions").data.length, 2, "old sessions are removed");
});
test("direct calls without login or without the right role do not pass", () => {
  const f = ready();
  for (const action of ["start", "logout", "getBox", "listBoxes"]) for (const token of [undefined, "", "wrong", {}, "h"]) assert.equal(code(f.call(action, { boxId: "BOX1" }, token)), "LOGIN");
  const p = login(f, "c.mugisha@example.com").token, s = login(f, "a.mukamana@example.com").token, w = login(f, "j.uwase@example.com"), k = login(f, "kin@example.com").token;
  assert.equal(w.me.role, "Participant", "a wrong role value becomes Participant");
  for (const t of [p, s, w.token]) assert.equal(code(f.call("listBoxes", {}, t)), "NO_ACCESS");
  assert.equal(f.call("listBoxes", {}, k).data.length, 2);
  assert.deepEqual(f.call("getBox", { boxId: "BOX1" }, p).data, { id: "BOX1", name: "Pilot" });
  assert.equal(code(f.call("getBox", { boxId: "BOX2" }, p)), "NO_ACCESS"); assert.equal(code(f.call("getBox", { boxId: "BOX2" }, s)), "NO_ACCESS");
  assert.equal(code(f.call("getBox", {}, p)), "NO_ACCESS"); assert.ok(f.call("getBox", { boxId: "BOX2" }, k).ok);
  f.sheet("Users").data[1][4] = "Participant"; assert.equal(code(f.call("listBoxes", {}, k)), "NO_ACCESS", "a role change works at once");
});
test("broken requests get a plain error", () => {
  const f = ready();
  for (const t of ["", "x", "null", "{}", '{"action":"setup"}', '{"action":"constructor"}', '{"action":"__proto__"}']) assert.equal(code(f.raw(t)), "BAD_REQUEST");
  f.state.locked = true; assert.equal(code(f.call("requestCode", { email: "c.mugisha@example.com" })), "BUSY");
  assert.deepEqual(f.errors, []);
});
test("schools are put in one box per area, and areas cannot see each other", () => {
  const f = fake(); f.g.setup();
  f.sheet("Boxes").appendRow(["BOX1", "Pilot", "", "Active"]);
  [["AAA-TTC", "TTC A", "TTC"], ["AAA-DS", "GS A", "DS"], ["BBB-TTC", "TTC B", "TTC"], ["BBB-DS", "GS B", "DS"]].forEach(r => f.sheet("Schools").appendRow(r.concat("BOX1", "Active")));
  for (let i = 0; i < 2; i++) { f.g.reset_(); f.g.setup(); }
  assert.deepEqual(f.sheet("Boxes").data.slice(1).map(r => [r[0], r[1], r[3]]), [["BOX1", "Pilot", "Archived"], ["AAA", "TTC A & GS A", "Active"], ["BBB", "TTC B & GS B", "Active"], ["SAM", "Sample TTC & Sample DS", "Active"]]);
  [["U-1", "a@example.com", "A", "AAA-TTC", "Participant"], ["U-2", "b@example.com", "B", "AAA-DS", "School Admin"], ["U-3", "c@example.com", "C", "BBB-DS", "Ambassador"]].forEach(r => f.sheet("Users").appendRow(r.concat("", "Active", "", "")));
  const a = login(f, "a@example.com").token, b = login(f, "b@example.com").token, c = login(f, "c@example.com").token, k = login(f, "kin@example.com").token;
  const see = (t, boxId) => f.call("getBox", { boxId }, t).ok;
  assert.deepEqual([a, b, c, k].map(t => [see(t, "AAA"), see(t, "BBB"), see(t, "BOX1")]), [[true, false, false], [true, false, false], [false, true, false], [true, true, false]]);
});
