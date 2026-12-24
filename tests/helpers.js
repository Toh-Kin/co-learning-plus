// Shared by the lesson and comment tests.
const fake = require("./fake-google"), assert = require("node:assert");
const DAY = 86400000, PDF = Buffer.from("%PDF-1.4 test").toString("base64"), PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]).toString("base64");
// Areas A and B, two schools each. Logins are made directly in the Sessions sheet to keep the tests short.
function ready() {
  const f = fake(); f.g.setup();
  [["AAA-TTC", "TTC A", "TTC"], ["AAA-DS", "GS A", "DS"], ["BBB-TTC", "TTC B", "TTC"]].forEach(r => f.sheet("Schools").appendRow(r.concat("", "Active")));
  f.g.reset_(); f.g.setup();
  const t = {};
  [["part", "AAA-TTC", "Participant"], ["amb", "AAA-TTC", "Ambassador"], ["ambDs", "AAA-DS", "Ambassador"], ["part2", "AAA-DS", "Participant"], ["sa", "AAA-TTC", "School Admin"], ["saDs", "AAA-DS", "School Admin"], ["other", "BBB-TTC", "School Admin"], ["admin", "", "Admin"], ["noSchool", "", "School Admin"]].forEach(([n, school, role]) => {
    f.sheet("Users").appendRow(["U-" + n, n.toLowerCase() + "@example.com", n, school, role, "", "Active", "", ""]);
    t[n] = "token-" + n; f.g.reset_(); f.sheet("Sessions").appendRow([f.g.hash_(t[n]), "U-" + n, new Date(), new Date(Date.now() + 90 * DAY)]);
  });
  return { f, t, call: (who, action, p) => f.call(action, p, t[who]) };
}
const date = (f, n) => new Date(Date.now() + f.clock.skew + n * DAY + 7200000).toISOString().slice(0, 10);
const basics = (f, o) => ({ theme: "Fractions", teacherId: "U-part", subject: "Maths", grade: "P4", lessonDate: date(f, -3), ...o });
const full = (f, o) => basics(f, { video: "https://youtu.be/l5QGeScx6ME?si=abc", videoOk: true, cpdDate: date(f, 3), ...o });
const ok = r => { assert.equal(r.ok, true, r.code + ": " + r.message); return r.data; };
const no = (r, code) => { assert.equal(r.ok, false); assert.equal(r.code, code, r.message); };

module.exports = { DAY, PDF, PNG, ready, date, basics, full, ok, no };
