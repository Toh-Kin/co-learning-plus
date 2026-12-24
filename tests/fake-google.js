// A small stand-in for the Google services, so that apps-script/Code.gs can be tested on this computer.
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");

module.exports = function () {
  const books = {}, props = {}, cache = {}, mails = [], errors = [], logs = [], clock = { skew: 0 }, state = { quota: 1500, locked: false };
  const now = () => Date.now() + clock.skew;
  function Sheet(name) {
    const data = [];
    const pad = () => { const w = Math.max(0, ...data.map(r => r.length)); data.forEach(r => { while (r.length < w) r.push(""); }); };
    const api = {
      name, data,
      getLastRow: () => data.length, getLastColumn: () => (data[0] || []).length, getMaxRows: () => 1000,
      getDataRange: () => ({ getValues: () => { pad(); return data.length ? data.map(r => r.slice()) : [[""]]; } }),
      appendRow: r => { data.push(r.slice()); }, deleteRow: n => { data.splice(n - 1, 1); }, setFrozenRows() {},
      getRange: (r, c, nr = 1, nc = 1) => {
        const range = {
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (data[r - 1 + i] || [])[c - 1 + j] ?? "")),
          setValues: v => { v.forEach((row, i) => { data[r - 1 + i] = data[r - 1 + i] || []; row.forEach((x, j) => { data[r - 1 + i][c - 1 + j] = x; }); }); return range; },
          setValue: v => range.setValues([[v]]), setFontWeight: () => range, setDataValidation: () => range
        };
        if (r < 1 || c < 1) throw new Error("Bad range");
        return range;
      }
    };
    return api;
  }
  function Book(id) {
    let sheets = [Sheet("Sheet1")];
    return {
      getId: () => id, getUrl: () => "https://example.com/" + id, setSpreadsheetTimeZone() {},
      getSheetByName: n => sheets.find(s => s.name === n) || null,
      insertSheet: n => { const s = Sheet(n); sheets.push(s); return s; }, deleteSheet: s => { sheets = sheets.filter(x => x !== s); }
    };
  }
  const rule = { requireValueInList: () => rule, requireValueInRange: () => rule, setAllowInvalid: () => rule, build: () => ({}) };
  class FakeDate extends Date { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } }
  const g = {
    Date: FakeDate,
    console: { log: m => logs.push(m), error: m => errors.push(String(m)) },
    SpreadsheetApp: { create: () => { const id = "book" + (Object.keys(books).length + 1); return (books[id] = Book(id)); }, openById: id => books[id], flush() {}, newDataValidation: () => rule },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] && cache[k].until > now() ? cache[k].v : null, put: (k, v, s) => { cache[k] = { v, until: now() + s * 1000 }; }, remove: k => { delete cache[k]; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !state.locked, releaseLock() {} }) },
    MailApp: { getRemainingDailyQuota: () => state.quota, sendEmail: m => mails.push(m) },
    Session: { getEffectiveUser: () => ({ getEmail: () => "Kin@example.com" }) },
    Utilities: { Charset: { UTF_8: 1 }, getUuid: () => crypto.randomUUID(), computeHmacSha256Signature: (t, k) => [...new Int8Array(crypto.createHmac("sha256", k).update(t).digest())] },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) }
  };
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Code.gs"), "utf8"), g);
  return {
    g, mails, errors, logs, clock, state, props,
    sheet: n => books[props.ADMIN_SHEET_ID].getSheetByName(n),
    raw: text => { g.book_ = null; return JSON.parse(g.doPost({ postData: { contents: text } }).text); },
    call(action, params, token) { return this.raw(JSON.stringify({ action, params, token })); },
    addSamples() {
      this.sheet("Schools").appendRow(["S1", "Sample TTC", "TTC", "BOX1", "Active"]);
      this.sheet("Schools").appendRow(["S2", "Sample DS", "DS", "BOX1", "Active"]);
      this.sheet("Schools").appendRow(["S3", "Other School", "DS", "BOX2", "Active"]);
      this.sheet("Boxes").appendRow(["BOX2", "Other", "", "Active"]);
      [["U-1", "c.mugisha@example.com", "C. Mugisha", "S1", "Participant", "", "Active"],
       ["U-2", "a.mukamana@example.com", "A. Mukamana", "S1", "School Admin", "", "Active"],
       ["U-3", "j.uwase@example.com", "J. Uwase", "S3", "Boss", "Admin", "Active"],
       ["U-4", "p.habimana@example.com", "P. Habimana", "S1", "Admin", "", "Stopped"],
       ["", "E.Niyonsenga@example.com ", "E. Niyonsenga", "", "participant", "", "Active"]].forEach(r => this.sheet("Users").appendRow(r.concat("", "")));
    }
  };
};
