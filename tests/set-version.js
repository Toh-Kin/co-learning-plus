// Run before each commit that changes the screens: node tests/set-version.js
// Puts a mark of the current files into index.html, so that phones never keep using an old screen.
const fs = require("fs"), path = require("path"), crypto = require("crypto"), root = path.join(__dirname, ".."), page = path.join(root, "index.html");
const FILE = /((?:src|href)=")([^"?:]+\.(?:js|css))(?:\?v=[0-9a-f]+)?"/g;
function marked() {
  const html = fs.readFileSync(page, "utf8"), hash = crypto.createHash("sha256");
  for (const m of html.matchAll(FILE)) hash.update(fs.readFileSync(path.join(root, m[2])));
  const v = hash.digest("hex").slice(0, 10);
  return { html, next: html.replace(FILE, (all, a, file) => a + file + "?v=" + v + '"') };
}
module.exports = marked;
if (require.main === module) { fs.writeFileSync(page, marked().next); console.log("index.html is up to date"); }
