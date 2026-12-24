// A small stand-in for the Google services, so that apps-script/Code.gs can be tested on this computer.
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");

module.exports = function () {
  const books = {}, props = {}, cache = {}, mails = [], errors = [], logs = [], clock = { skew: 0 }, state = { quota: 1500, locked: false };
  const now = () => Date.now() + clock.skew;
  let sheetIds = 0;
  const drive = {}, bookFiles = {};
  // Like the real sheet: a leading ' means plain text, a date text becomes a date, and "=" would be a formula.
  const cell = v => { if (typeof v !== "string") return v; if (v[0] === "'") return v.slice(1); if (v[0] === "=") throw new Error("Formula written: " + v);
    return /^\d{4}-\d\d-\d\d$/.test(v) ? new Date(v + "T00:00:00+02:00") : v; };
  function Sheet(name) {
    const data = [], sheetId = ++sheetIds;
    const pad = () => { const w = Math.max(0, ...data.map(r => r.length)); data.forEach(r => { while (r.length < w) r.push(""); }); };
    const api = {
      name, data, copyTo: b => { const s = b.insertSheet("Copy of " + api.name); data.forEach(r => s.data.push(r.slice())); return s; }, getSheetId: () => sheetId, getName: () => api.name, setName: n => { api.name = n; },
      getLastRow: () => data.length, getLastColumn: () => (data[0] || []).length, getMaxRows: () => 1000,
      getDataRange: () => ({ getValues: () => { pad(); return data.length ? data.map(r => r.slice()) : [[""]]; } }),
      appendRow: r => { data.push(r.map(cell)); }, deleteRow: n => { data.splice(n - 1, 1); }, setFrozenRows() {},
      getRange: (r, c, nr = 1, nc = 1) => {
        const range = {
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (data[r - 1 + i] || [])[c - 1 + j] ?? "")),
          setValues: v => { v.forEach((row, i) => { data[r - 1 + i] = data[r - 1 + i] || []; row.forEach((x, j) => { data[r - 1 + i][c - 1 + j] = cell(x); }); }); return range; },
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
      getSheets: () => sheets.slice(), getId: () => id, getUrl: () => "https://example.com/" + id, setSpreadsheetTimeZone() {},
      getSheetByName: n => sheets.find(s => s.name === n) || null,
      insertSheet: n => { const s = Sheet(n); sheets.push(s); return s; }, deleteSheet: s => { sheets = sheets.filter(x => x !== s); }
    };
  }
  const form = { items: [], id: "form1", made: 0 }, triggers = [];
  const chain = extra => new Proxy(extra, { get: (t, k) => k in t ? t[k] : () => chain(t) });
  const item = () => { const i = chain({ title: "", choices: [], setTitle: t => { i0.title = t; return i; }, setChoiceValues: c => { if (!c.length) throw new Error("No choices"); i0.choices = c; return i; }, getTitle: () => i0.title, asListItem: () => i }); const i0 = { title: "", choices: [] }; form.items.push(i0); i0.api = i; return i; };
  const formApi = chain({ getDescription: () => form.description, setDescription: t => { form.description = t; return formApi; }, getId: () => form.id, getPublishedUrl: () => "https://example.com/form", addTextItem: item, addListItem: item, addMultipleChoiceItem: item,
    getItems: () => form.items.map(i => i.api), setDestination: (t, id) => { books[id].insertSheet("フォームの回答 1"); } });
  const folders = {}; // made folders: { name, files, folders, trashed }
  function folder(name) { const id = "folder" + (Object.keys(folders).length + 1), f = folders[id] = { name, files: [], folders: [], trashed: false, getId: () => id, createFolder: n => { const x = folder(n); f.folders.push(x); return x; }, setTrashed: v => { f.trashed = v; } }; return f; }
  const rule = { requireValueInList: () => rule, requireValueInRange: () => rule, setAllowInvalid: () => rule, build: () => ({}) };
  class FakeDate extends Date { constructor(...a) { a.length ? super(...a) : super(now()); } static now() { return now(); } }
  const g = {
    Date: FakeDate,
    console: { log: m => logs.push(m), error: m => errors.push(String(m)) },
    SpreadsheetApp: { create: () => { const id = "book" + (Object.keys(books).length + 1); bookFiles[id] = { moveTo: x => x.files.push(id) }; return (books[id] = Book(id)); }, openById: id => books[id], flush() {}, newDataValidation: () => rule },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] && cache[k].until > now() ? cache[k].v : null, put: (k, v, s) => { cache[k] = { v, until: now() + s * 1000 }; }, remove: k => { delete cache[k]; }, getAll: ks => Object.fromEntries(ks.filter(k => cache[k] && cache[k].until > now()).map(k => [k, cache[k].v])) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => !state.locked, releaseLock() {} }) },
    MailApp: { getRemainingDailyQuota: () => state.quota, sendEmail: m => mails.push(m) },
    FormApp: { DestinationType: { SPREADSHEET: 1 }, create: () => { form.made++; return formApi; }, openById: () => formApi, createTextValidation: () => chain({}) },
    ScriptApp: { getProjectTriggers: () => triggers.map(n => ({ getHandlerFunction: () => n })), newTrigger: n => chain({ create: () => { triggers.push(n); } }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => "Kin@example.com" }) },
    DriveApp: { createFolder: n => folder(n), getFolderById: id => ({ ...folders[id], createFile: b => { const id = "file" + (Object.keys(drive).length + 1); return (drive[id] = { getId: () => id, getBlob: () => b, trashed: false, setTrashed(v) { this.trashed = v; } }); } }), getFileById: id => drive[id] || bookFiles[id] },
    Utilities: { formatDate: (d, z, f) => new Intl.DateTimeFormat("en-CA", { timeZone: z }).format(d), newBlob: (b, type, name) => ({ getBytes: () => b, type, name }),
      base64Encode: b => Buffer.from(b).toString("base64"), base64Decode: t => { if (!/^[A-Za-z0-9+/]*=*$/.test(t)) throw new Error("bad"); return [...new Int8Array(Buffer.from(t, "base64"))]; }, Charset: { UTF_8: 1 }, getUuid: () => crypto.randomUUID(), computeHmacSha256Signature: (t, k) => [...new Int8Array(crypto.createHmac("sha256", k).update(t).digest())] },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) }
  };
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../apps-script/Code.gs"), "utf8"), g);
  return {
    g, form, triggers, drive, folders, books, mails, errors, logs, clock, state, props,
    sheet: n => books[props.ADMIN_SHEET_ID].getSheetByName(n),
    boxSheet(box, n) { const b = this.sheet("Boxes").data.find(r => r[0] === box); return books[b[2]].getSheetByName(n); },
    raw: text => { g.reset_(); return JSON.parse(g.doPost({ postData: { contents: text } }).text); },
    call(action, params, token) { return this.raw(JSON.stringify({ action, params, token })); },
    submit(answers) { this.g.reset_(); this.g.onRegister({ response: { getItemResponses: () => Object.keys(answers).map(k => ({ getItem: () => ({ getTitle: () => k }), getResponse: () => answers[k] })) } }); },
    edit(sheet, by) { this.g.reset_(); this.g.onAdminEdit({ range: { getSheet: () => this.sheet(sheet) }, user: { getEmail: () => by } }); },
    addSamples() {
      this.sheet("Schools").appendRow(["S1", "Demo TTC", "TTC", "BOX1", "Active"]);
      this.sheet("Schools").appendRow(["S2", "Demo DS", "DS", "BOX1", "Active"]);
      this.sheet("Schools").appendRow(["S3", "Other School", "DS", "BOX2", "Active"]);
      this.sheet("Boxes").appendRow(["BOX1", "Pilot", "", "Active"]);
      this.sheet("Boxes").appendRow(["BOX2", "Other", "", "Active"]);
      [["U-1", "c.mugisha@example.com", "C. Mugisha", "S1", "Participant", "", "Active"],
       ["U-2", "a.mukamana@example.com", "A. Mukamana", "S1", "School Admin", "", "Active"],
       ["U-3", "j.uwase@example.com", "J. Uwase", "S3", "Boss", "Admin", "Active"],
       ["U-4", "p.habimana@example.com", "P. Habimana", "S1", "Admin", "", "Stopped"],
       ["", "E.Niyonsenga@example.com ", "E. Niyonsenga", "", "participant", "", "Active"]].forEach(r => this.sheet("Users").appendRow(r.concat("", "")));
    }
  };
};
