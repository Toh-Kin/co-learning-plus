const test = require("node:test"), assert = require("node:assert"), marked = require("./set-version");
test("index.html has the mark of the current files (run: node tests/set-version.js)", () => { const m = marked(); assert.equal(m.html, m.next); assert.match(m.html, /js\/app\.js\?v=[0-9a-f]{10}"/); });
