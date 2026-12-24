const test = require("node:test"), assert = require("node:assert"), { ready, basics, full, ok, no } = require("./helpers");
const C = o => ({ type: "Good", criterion: 1, text: "Nice start", sec: 23.7, ...o });
function lesson() { const r = ready(); r.id = ok(r.call("sa", "saveLesson", { publish: true, lesson: full(r.f) })).id; r.do = (w, a, p) => r.call(w, a, { id: r.id, ...p }); return r; }

test("a comment is seen by the others of the area, with the name and no email", () => {
  const { do: d, call, id } = lesson(), a = ok(d("part", "addComment", C()));
  assert.equal(a.comments.length, 1); assert.equal(a.comments[0].id, a.id); assert.equal(a.comments[0].mine, true);
  const s = ok(d("saDs", "listComments")); assert.equal(s[0].text, "Nice start"); assert.equal(s[0].sec, 23); assert.equal(s[0].author, "part"); assert.equal(s[0].mine, false); assert.ok(!JSON.stringify(s).includes("@"));
  assert.equal(ok(call("part", "listLessons", {}))[0].progress.commented, true); assert.equal(ok(call("sa", "getLesson", { id })).progress.commented, false);
});
test("other areas, drafts and people without login get nothing", () => {
  const { do: d, call, f } = lesson(), c = ok(d("part", "addComment", C())).id;
  for (const [a, p] of [["listComments", {}], ["addComment", C()], ["editComment", { commentId: c, ...C() }], ["deleteComment", { commentId: c }], ["setLike", { commentId: c, on: true }], ["addReply", { commentId: c, text: "x" }], ["deleteReply", { replyId: "R-1" }]]) { no(d("other", a, p), "NOT_FOUND"); no(d("nobody", a, p), "LOGIN"); }
  const draft = ok(call("sa", "saveLesson", { lesson: basics(f) })).id; no(call("part", "listComments", { id: draft }), "NOT_FOUND"); no(call("part", "addComment", { id: draft, ...C() }), "NOT_FOUND");
  no(call("part", "setLike", { id: draft, commentId: c, on: true }), "NOT_FOUND"); no(call("sa", "editComment", { id: draft, commentId: c, ...C() }), "NOT_FOUND");
});
test("only the writer can edit or delete, not even an Admin with a direct call", () => {
  const { do: d } = lesson(), c = ok(d("part", "addComment", C())).id, r = ok(d("part", "addReply", { commentId: c, text: "More" })).comments[0].replies[0].id;
  for (const w of ["amb", "sa", "admin"]) { no(d(w, "editComment", { commentId: c, ...C({ text: "X" }) }), "NO_ACCESS"); no(d(w, "deleteComment", { commentId: c }), "NO_ACCESS"); no(d(w, "deleteReply", { replyId: r }), "NO_ACCESS"); }
  const e = ok(d("part", "editComment", { commentId: c, ...C({ type: "Improvement", criterion: 5, text: "New\ntext" }) })).comments[0];
  assert.deepEqual([e.type, e.criterion, e.text, e.edited, e.sec], ["Improvement", 5, "New\ntext", true, 23]);
});
test("a comment needs a type, a criterion and a text; text stays text", () => {
  const { do: d } = lesson();
  for (const o of [{ type: "Bad" }, { criterion: 0 }, { criterion: 8 }, { text: "  " }, { text: undefined }]) no(d("part", "addComment", C(o)), "BAD_INPUT");
  for (const text of ["=1+1", "2027-01-01", "'quoted'", "-3"]) { const r = ok(d("part", "addComment", C({ text }))); const see = () => ok(d("part", "listComments")).find(c => c.id === r.id).text; assert.equal(see(), text); ok(d("amb", "setLike", { commentId: r.id, on: true })); ok(d("part", "editComment", { commentId: r.id, ...C({ text }) })); assert.equal(see(), text); }
  assert.equal(ok(d("part", "addComment", C({ text: "a".repeat(3000), sec: -5 }))).comments[0].text.length, 1000);
});
test("one like for each person, and it can be taken back", () => {
  const { do: d, f } = lesson(), c = ok(d("part", "addComment", C())).id, like = (w, on) => { const x = ok(d(w, "setLike", { commentId: c, on })).comments[0]; return [x.likes, x.liked]; };
  assert.deepEqual(like("sa", true), [1, true]); assert.deepEqual(like("sa", true), [1, true]); assert.deepEqual(like("amb", true), [2, true]); assert.deepEqual(like("sa", false), [1, false]); assert.deepEqual(like("sa", false), [1, false]); assert.deepEqual(like("sa", true), [2, true]);
  assert.equal(f.boxSheet("AAA", "Reactions").data.length, 3);
});
test("a deleted comment keeps its replies, and is not counted", () => {
  const { do: d, call, id } = lesson(), c = ok(d("part", "addComment", C())).id; ok(d("amb", "addReply", { commentId: c, text: "I agree" }));
  const s = ok(d("part", "deleteComment", { commentId: c })).comments; assert.deepEqual([s[0].deleted, s[0].text, s[0].author, s[0].replies[0].text], [true, "", "", "I agree"]);
  assert.equal(ok(call("part", "getLesson", { id })).progress.commented, false);
  no(d("sa", "addReply", { commentId: c, text: "x" }), "NOT_FOUND"); no(d("sa", "setLike", { commentId: c, on: true }), "NOT_FOUND");
  assert.equal(ok(d("amb", "deleteReply", { replyId: s[0].replies[0].id })).comments.length, 0);
  assert.equal(ok(call("amb", "getLesson", { id })).progress.commented, false, "a reply is not a comment");
});
test("sending the same comment again after a lost answer saves it once", () => {
  const { do: d } = lesson(), key = "abc123def456xy"; for (let i = 0; i < 3; i++) assert.equal(ok(d("part", "addComment", C({ key }))).comments.length, 1);
  const o = ok(d("amb", "addComment", C({ key }))); assert.equal(o.comments.length, 2); assert.notEqual(o.id, "C-" + key);
  const c = o.id; for (let i = 0; i < 2; i++) assert.equal(ok(d("part", "addReply", { commentId: c, text: "x", key })).comments.find(x => x.id === c).replies.length, 1);
});
test("writing a comment does not wait for the lock", () => { const { do: d, f } = lesson(); f.state.locked = true; ok(d("part", "addComment", C())); });
test("the mark for new comments changes with every change, and only then", () => {
  const { do: d } = lesson(), mark = () => ok(d("sa", "news")).mark; let last = mark(); assert.equal(mark(), last);
  const c = ok(d("part", "addComment", C())).id, r = () => ok(d("amb", "addReply", { commentId: c, text: "x" })).comments[0].replies.at(-1).id;
  const next = what => { const m = mark(); assert.notEqual(m, last, what); assert.equal(mark(), m); last = m; };
  next("add"); const id = r(); next("reply"); ok(d("amb", "setLike", { commentId: c, on: true })); next("like"); ok(d("part", "editComment", { commentId: c, ...C({ text: "y" }) })); next("edit");
  ok(d("amb", "deleteReply", { replyId: id })); next("delete reply"); ok(d("part", "deleteComment", { commentId: c })); next("delete");
});
test("asking for news needs the same rights, and gives no comment text", () => {
  const { do: d, call, f, id } = lesson(); ok(d("part", "addComment", C()));
  no(d("other", "news"), "NOT_FOUND"); no(d("nobody", "news"), "LOGIN"); assert.deepEqual(Object.keys(ok(d("sa", "news"))), ["mark", "talk"]); no(d("other", "news"), "NOT_FOUND"); no(d("nobody", "news"), "LOGIN");
  no(call("part", "news", { id: ok(call("sa", "saveLesson", { lesson: basics(f) })).id }), "NOT_FOUND"); no(call("part", "news", {}), "NOT_FOUND");
  ok(d("part", "news")); const users = f.sheet("Users").data, me = users.find(u => u[0] === "U-part"); me[users[0].indexOf("status")] = "Stopped";
  no(d("part", "listComments"), "LOGIN"); f.clock.skew += 61000; no(d("part", "news"), "LOGIN");
});
