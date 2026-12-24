// The app with a pretend back end, for trying the login on this computer. No email is sent: codes are printed here.
// Run: node tests/dev-server.js   then open http://127.0.0.1:8124 (users: see addSamples in fake-google.js)
const http = require("http"), fs = require("fs"), path = require("path"), f = require("./fake-google")();
f.g.setup(); f.addSamples(); f.g.reset_(); f.g.setup();
{ const d = f.sheet("Users").data, c = d[0].indexOf("category"); [["c.mugisha", "Student Teacher"], ["a.mukamana", "TTC Tutor"]].forEach(([n, v]) => { const r = d.find(x => String(x[1]).startsWith(n)); while (r.length <= c) r.push(""); r[c] = v; }); }
let delay = 0;
const root = path.join(__dirname, ".."), types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  if (url === "/delay") { delay = +q.url.split("?")[1] || 0; return r.end("Answers now take " + delay + " ms"); } // /delay?2500 is like the real one
  if (url === "/api" && q.method === "POST") {
    let b = ""; q.on("data", d => b += d).on("end", () => {
      const n = f.mails.length, out = f.raw(b);
      if (f.mails.length > n) console.log(f.mails.at(-1).to + ": " + f.mails.at(-1).body.split("\n")[0]);
      r.setHeader("Content-Type", "application/json"); setTimeout(() => r.end(JSON.stringify(out)), delay);
    });
    return;
  }
  const file = path.join(root, url === "/" ? "index.html" : url);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { r.statusCode = 404; return r.end("Not found"); }
  let body = fs.readFileSync(file);
  if (url === "/config.js") body += '\nwindow.CLP_CONFIG.API_URL = "/api";\n';
  r.setHeader("Content-Type", (types[path.extname(file)] || "application/octet-stream") + "; charset=utf-8"); r.setHeader("Cache-Control", "no-store"); r.end(body);
}).listen(8124, "127.0.0.1", () => console.log("http://127.0.0.1:8124"));
