// Co-Learning Plus: the Google Apps Script web app ("receptionist").
// All reading and writing of data goes through this file. Login, role and box are checked here on every call.
// This file is PUBLIC on GitHub. Never write passwords, keys, spreadsheet IDs or real emails here:
// setup() keeps them in Script Properties.

var APP_NAME = "Co-Learning Plus";
var TIME_ZONE = "Africa/Kigali";
var ROLES = ["Participant", "Ambassador", "School Admin", "Admin", "Super Admin"]; // lowest to highest
var CODE_MINUTES = 10, CODE_TRIES = 5, CODES_PER_HOUR = 5, CODE_WAIT_SECONDS = 60, SESSION_DAYS = 30;
var MAIL_RESERVE = 20; // stop sending codes when fewer emails than this are left today
var REGISTER_MAIL_RESERVE = 200; // stop sending registration emails earlier, so that login codes still work

var SHEETS = {
  Users: ["user_id", "email", "name", "school_id", "role", "requested_role", "status", "created_at", "last_login"],
  Schools: ["school_id", "name", "type", "box_id", "status"],
  Boxes: ["box_id", "name", "spreadsheet_id", "status"],
  Criteria: ["set_id", "set_name", "version", "no", "short_name", "good", "improvement", "status"],
  Settings: ["key", "value", "note"],
  Sessions: ["token_hash", "user_id", "created_at", "expires_at"],
  LoginLog: ["time", "user_id", "event"],
  RoleChangeLog: ["time", "changed_by", "user_id", "name", "from_role", "to_role"]
};

// ---------- What the screens can ask for. "role" is the lowest role allowed; no "role" means before login. ----------
var ACTIONS = {
  requestCode: { run: requestCode_ },
  verifyCode: { run: verifyCode_ },
  start: { role: "Participant", run: function (p, user) { return startData_(user); } },
  logout: { role: "Participant", run: logout_ },
  getBox: { role: "Participant", run: function (p, user) { return boxView_(requireBox_(user, p.boxId)); } },
  listBoxes: { role: "Admin", run: function () { return rows_("Boxes").filter(isActive_).map(boxView_); } }
};

function doGet() { return ContentService.createTextOutput(APP_NAME + " is running."); }

function doPost(e) {
  var out;
  try {
    var body = {};
    try { body = JSON.parse(e.postData.contents) || {}; } catch (x) { fail_("BAD_REQUEST", "This request is not valid."); }
    var action = Object.prototype.hasOwnProperty.call(ACTIONS, body.action) ? ACTIONS[body.action] : null;
    if (!action) fail_("BAD_REQUEST", "This request is not valid.");
    var user = action.role ? requireRole_(requireUser_(body.token), action.role) : null;
    out = { ok: true, data: action.run(body.params || {}, user, body.token) };
  } catch (err) {
    if (!err.code) console.error(err && err.stack || err);
    out = { ok: false, code: err.code || "ERROR", message: err.code ? err.message : "Something went wrong. Please try again." };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- Checks ----------
function fail_(code, message) { var e = new Error(message); e.code = code; throw e; }
function isActive_(row) { return row.status === "Active"; }
function role_(user) { return ROLES.indexOf(user.role) > -1 ? user.role : ROLES[0]; } // a wrong value gets the lowest role
function atLeast_(user, role) { return ROLES.indexOf(role_(user)) >= ROLES.indexOf(role); }
function requireRole_(user, role) {
  if (!atLeast_(user, role)) fail_("NO_ACCESS", "You do not have access to this.");
  return user;
}
function requireUser_(token) {
  var hash = typeof token === "string" && token ? hash_(token) : "", now = Date.now();
  var session = hash && rows_("Sessions").filter(function (s) { return s.token_hash === hash; })[0];
  var user = session && new Date(session.expires_at).getTime() > now &&
    rows_("Users").filter(function (u) { return String(u.user_id) === String(session.user_id); })[0];
  if (!user || !isActive_(user)) fail_("LOGIN", "Please log in again.");
  return user;
}
function requireBox_(user, boxId) {
  var box = rows_("Boxes").filter(function (b) { return boxId && String(b.box_id) === String(boxId) && isActive_(b); })[0];
  if (!box || (!atLeast_(user, "Admin") && String(box.box_id) !== boxOf_(user))) fail_("NO_ACCESS", "You do not have access to this.");
  return box;
}
function schoolOf_(user) {
  return rows_("Schools").filter(function (s) { return s.school_id !== "" && String(s.school_id) === String(user.school_id) && isActive_(s); })[0] || null;
}
function boxOf_(user) { var s = schoolOf_(user); return s ? String(s.box_id) : ""; }
function boxView_(b) { return { id: String(b.box_id), name: b.name }; } // never send the spreadsheet ID

// ---------- Login ----------
function cleanEmail_(v) {
  var email = String(v || "").trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9_][^\s@"'<>(),;:]*@[^\s@"'<>(),;:]+\.[^\s@"'<>(),;:]+$/.test(email)) fail_("BAD_EMAIL", "Check your email address.");
  return email;
}
function findByEmail_(email) {
  return rows_("Users").filter(function (u) { return String(u.email).trim().toLowerCase() === email; })[0];
}

function requestCode_(p) {
  var email = cleanEmail_(p.email), cache = CacheService.getScriptCache(), key = hash_(email), code;
  locked_(function () {
    var user = findByEmail_(email), now = Date.now();
    if (!user) fail_("NOT_REGISTERED", "This email is not registered yet. Check the spelling, or register first.");
    if (!isActive_(user)) fail_("NOT_ACTIVE", "This account is not active. Please ask your administrator.");
    var sent = JSON.parse(cache.get("sent:" + key) || "[]").filter(function (t) { return now - t < 3600000; });
    if (sent.length && now - sent[sent.length - 1] < CODE_WAIT_SECONDS * 1000) fail_("WAIT", "Please wait one minute, then ask for a new code.");
    if (sent.length >= CODES_PER_HOUR) fail_("WAIT", "Too many codes. Please try again in one hour.");
    if (MailApp.getRemainingDailyQuota() < MAIL_RESERVE) fail_("MAIL_LIMIT", "We cannot send more emails today. Please try again tomorrow.");
    code = newCode_();
    sent.push(now);
    cache.put("sent:" + key, JSON.stringify(sent), 3600);
    cache.put("code:" + key, JSON.stringify({ hash: hash_(email + ":" + code), tries: 0, until: now + CODE_MINUTES * 60000 }), CODE_MINUTES * 60);
  });
  var shown = code.slice(0, 3) + " " + code.slice(3);
  MailApp.sendEmail({
    to: email, name: APP_NAME, subject: "Your login code",
    body: "Your login code: " + shown + "\n\nIt is valid for " + CODE_MINUTES + " minutes. Do not share it.\n\n" + APP_NAME + ": " + setting_("app_url") +
      "\n\nIf you did not ask for this code, you can ignore this email.",
    htmlBody: "<p>Your login code:</p><p style=\"font-size:28px;font-weight:bold;letter-spacing:5px\">" + shown + "</p><p>It is valid for " + CODE_MINUTES +
      " minutes. Do not share it.</p><p style=\"color:#63635e\">If you did not ask for this code, you can ignore this email.</p>"
  });
  return { minutes: CODE_MINUTES };
}

function verifyCode_(p) {
  var email = cleanEmail_(p.email), code = String(p.code || "").replace(/\s/g, "");
  var cache = CacheService.getScriptCache(), key = "code:" + hash_(email);
  return locked_(function () {
    var now = Date.now(), saved = JSON.parse(cache.get(key) || "null");
    if (!saved || saved.until <= now) fail_("CODE_EXPIRED", "This code is no longer valid. Ask for a new code.");
    if (saved.hash !== hash_(email + ":" + code)) {
      saved.tries++;
      if (saved.tries >= CODE_TRIES) { cache.remove(key); fail_("CODE_EXPIRED", "Too many wrong tries. Ask for a new code."); }
      cache.put(key, JSON.stringify(saved), Math.ceil((saved.until - now) / 1000));
      fail_("CODE_WRONG", "This code is not correct. Please check it.");
    }
    cache.remove(key);
    var user = findByEmail_(email);
    if (!user || !isActive_(user)) fail_("NOT_ACTIVE", "This account is not active. Please ask your administrator.");
    if (user.user_id === "") { user.user_id = newId_("U"); set_("Users", user, "user_id", user.user_id); } // a row typed by hand
    var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
    removeRows_("Sessions", function (s) { return new Date(s.expires_at).getTime() <= now; });
    append_("Sessions", { token_hash: hash_(token), user_id: user.user_id, created_at: new Date(now), expires_at: new Date(now + SESSION_DAYS * 86400000) });
    append_("LoginLog", { time: new Date(now), user_id: user.user_id, event: "Login" });
    set_("Users", user, "last_login", new Date(now));
    var out = startData_(user);
    out.token = token;
    return out;
  });
}

function logout_(p, user, token) {
  var hash = hash_(token);
  locked_(function () { removeRows_("Sessions", function (s) { return s.token_hash === hash; }); });
  return true;
}

function startData_(user) {
  var school = schoolOf_(user);
  return {
    me: { id: String(user.user_id), name: String(user.name), role: role_(user), school: school ? String(school.name) : "", boxId: boxOf_(user) },
    criteria: rows_("Criteria").filter(isActive_).map(function (c) {
      return { set: String(c.set_id), version: Number(c.version), no: Number(c.no), name: c.short_name, good: c.good, improvement: c.improvement };
    })
  };
}

// ---------- Registration (Google Form). The form does not prove who owns an email: the login code does. ----------
var FORM = { email: "Email", again: "Type your email again", name: "Full name, as in your school records", school: "School", role: "Role you are applying for" };
var FORM_ROLES = ["Participant", "Ambassador", "School Admin", "Admin"], NEEDS_CHECK = " (an Admin will check)";

function onRegister(e) { // runs by itself when a person sends the form
  var a = {};
  e.response.getItemResponses().forEach(function (r) { a[r.getItem().getTitle()] = r.getResponse(); });
  register_(a);
}
function register_(a) {
  var email = cleanEmail_(a[FORM.email]);
  if (email !== cleanEmail_(a[FORM.again])) return "EMAILS_DIFFER"; // the form tells people to register again if no email arrives
  var asked = String(a[FORM.role] || "").replace(NEEDS_CHECK, "");
  if (FORM_ROLES.indexOf(asked) < 0) asked = ROLES[0];
  var wanted = asked === ROLES[0] ? "" : asked, isNew = false, user;
  locked_(function () {
    user = findByEmail_(email);
    if (user) { // never change the name, school or role of a person who is already here
      if (isActive_(user) && wanted && !atLeast_(user, wanted)) set_("Users", user, "requested_role", wanted);
      return;
    }
    var school = rows_("Schools").filter(function (s) { return isActive_(s) && String(s.name) === String(a[FORM.school]); })[0];
    user = { user_id: newId_("U"), email: email, name: cleanName_(a[FORM.name]), school_id: school ? school.school_id : "", role: ROLES[0], requested_role: wanted, status: "Active", created_at: new Date() };
    append_("Users", user);
    isNew = true;
  });
  if (!isActive_(user)) return "NOT_ACTIVE";
  if (MailApp.getRemainingDailyQuota() < REGISTER_MAIL_RESERVE) return "MAIL_LIMIT"; // login codes come first
  sendRegistered_(user, isNew, wanted);
  return isNew ? "NEW" : "EXISTING";
}
function cleanName_(v) { // no formulas in the sheet and no web links in the email
  return String(v || "").replace(/[\s]+/g, " ").replace(/[<>\/\\:="@]/g, "").replace(/^[\s+\-']+/, "").trim().slice(0, 80) || "No name";
}
function sendRegistered_(user, isNew, wanted) {
  var school = schoolOf_(user), url = setting_("app_url"), role = role_(user), wait = wanted && !atLeast_(user, wanted);
  var lines = [
    ["Hello ", ["b", user.name], ","],
    [isNew ? "You are registered" : "You are already registered", school ? " at " : "", ["b", school ? school.name : ""], " as ", ["b", role], "."],
    ["To log in:\n1. Open " + APP_NAME + ": ", ["a", url], "\n2. Enter this email address\n3. Enter the 6-digit code we send you"]
  ];
  if (wait) lines.push(["You asked for the role ", ["b", wanted], ". An Admin will check this. Until then, you can use the system as " + (role === "Participant" ? "a " : "") + role + "."]);
  lines.push(["If you did not register, you can ignore this email."]);
  function text(p) { return typeof p === "string" ? p : String(p[1]); }
  function html(p) {
    var t = text(p).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "<br>");
    return typeof p === "string" ? t : p[0] === "a" ? '<a href="' + t + '">' + t + "</a>" : "<b>" + t + "</b>";
  }
  MailApp.sendEmail({
    to: String(user.email).trim(), name: APP_NAME, subject: "You are registered",
    body: lines.map(function (l) { return l.map(text).join(""); }).join("\n\n"),
    htmlBody: lines.map(function (l) { return "<p>" + l.map(html).join("") + "</p>"; }).join("")
  });
}

// ---------- Changes made by hand in the admin data ----------
function onAdminEdit(e) { // runs by itself when an Admin edits the spreadsheet
  var name = e.range.getSheet().getName();
  if (name === "Users") locked_(function () { checkUsers_(e.user && e.user.getEmail() || "Unknown"); });
  if (name === "Schools") updateSchoolChoices_();
}
// Compares each role with the last one in the log, so pasted rows are found too.
function checkUsers_(by) {
  var last = {};
  rows_("RoleChangeLog").forEach(function (r) { last[r.user_id] = r.to_role; });
  rows_("Users").forEach(function (u) {
    if (u.email === "") return;
    if (u.user_id === "") { u.user_id = newId_("U"); set_("Users", u, "user_id", u.user_id); }
    var before = last[u.user_id] || ROLES[0], now = role_(u);
    if (now === before) return;
    append_("RoleChangeLog", { time: new Date(), changed_by: by, user_id: u.user_id, name: u.name, from_role: before, to_role: now });
    last[u.user_id] = now;
  });
}
function schoolNames_() { return rows_("Schools").filter(isActive_).map(function (s) { return String(s.name); }).filter(Boolean); }
function updateSchoolChoices_() {
  var id = PropertiesService.getScriptProperties().getProperty("FORM_ID"), names = schoolNames_();
  if (!id || !names.length) return;
  FormApp.openById(id).getItems().forEach(function (i) { if (i.getTitle() === FORM.school) i.asListItem().setChoiceValues(names); });
}

// ---------- Codes and hashes ----------
function hash_(text) { // "h" keeps the sheet from reading a hash as a number
  return "h" + Utilities.computeHmacSha256Signature(String(text), prop_("SECRET"), Utilities.Charset.UTF_8)
    .map(function (b) { return ("0" + (b & 255).toString(16)).slice(-2); }).join("");
}
function newCode_() { return ("00000" + parseInt(hash_(Utilities.getUuid()).slice(1, 13), 16) % 1000000).slice(-6); }
function newId_(prefix) { return prefix + "-" + Utilities.getUuid().replace(/-/g, "").slice(0, 10); }

// ---------- Sheets ----------
var book_ = null; // opened once per call
function prop_(key) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  if (!v) throw new Error("Run setup() first. Missing: " + key);
  return v;
}
function sheet_(name) {
  book_ = book_ || SpreadsheetApp.openById(prop_("ADMIN_SHEET_ID"));
  var s = book_.getSheetByName(name);
  if (!s) throw new Error("Missing sheet: " + name);
  return s;
}
function rows_(name) { // columns are found by their heading, so their order can change
  var values = sheet_(name).getDataRange().getValues(), head = values.shift();
  return values.map(function (v, i) {
    var row = { _row: i + 2 };
    head.forEach(function (k, c) { row[k] = v[c]; });
    return row;
  });
}
function head_(sheet) { return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]; }
function append_(name, obj) {
  var s = sheet_(name);
  s.appendRow(head_(s).map(function (k) { return obj[k] === undefined ? "" : obj[k]; }));
}
function set_(name, row, key, value) {
  var s = sheet_(name), col = head_(s).indexOf(key);
  if (col < 0) throw new Error("Missing column: " + name + "." + key);
  s.getRange(row._row, col + 1).setValue(value);
}
function removeRows_(name, test) {
  var s = sheet_(name);
  rows_(name).filter(test).reverse().forEach(function (r) { s.deleteRow(r._row); });
}
function setting_(key) {
  var row = rows_("Settings").filter(function (r) { return r.key === key; })[0];
  return row ? String(row.value) : "";
}
function locked_(run) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) fail_("BUSY", "The system is busy. Please try again.");
  try { var out = run(); SpreadsheetApp.flush(); return out; } finally { lock.releaseLock(); }
}

// ---------- First setup: run this once by hand. Running it again adds only what is missing. ----------
function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty("SECRET")) props.setProperty("SECRET", Utilities.getUuid() + Utilities.getUuid());
  var id = props.getProperty("ADMIN_SHEET_ID"), book = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create(APP_NAME + " - Admin data");
  if (!id) { props.setProperty("ADMIN_SHEET_ID", book.getId()); book.setSpreadsheetTimeZone(TIME_ZONE); }
  book_ = book;

  Object.keys(SHEETS).forEach(function (name) {
    if (book.getSheetByName(name)) return;
    var s = book.insertSheet(name), head = SHEETS[name];
    s.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold");
    s.setFrozenRows(1);
  });
  var first = book.getSheetByName("Sheet1") || book.getSheetByName("シート1");
  if (first && first.getLastRow() === 0) book.deleteSheet(first);

  choices_("Users", "role", ROLES);
  choices_("Users", "requested_role", ROLES);
  choices_("Users", "status", ["Active", "Stopped"]);
  choices_("Schools", "type", ["TTC", "DS"]);
  ["Schools", "Boxes", "Criteria"].forEach(function (n) { choices_(n, "status", ["Active", "Archived"]); });
  choicesFrom_("Users", "school_id", "Schools", "school_id");
  choicesFrom_("Schools", "box_id", "Boxes", "box_id");

  sortBoxes_();
  if (!rows_("Settings").length) append_("Settings", { key: "app_url", value: "https://toh-kin.github.io/co-learning-plus/", note: "Address of the app, used in emails" });
  if (!rows_("Criteria").length) FIRST_CRITERIA.forEach(function (c, i) {
    append_("Criteria", { set_id: "RP", set_name: "Rwanda Primary", version: 1, no: i + 1, short_name: c[0], good: c[1], improvement: c[2], status: "Active" });
  });
  var owner = Session.getEffectiveUser().getEmail().toLowerCase();
  if (!findByEmail_(owner)) append_("Users", { user_id: newId_("U"), email: owner, name: "Kin", role: "Super Admin", status: "Active", created_at: new Date() });
  checkUsers_(owner);
  SpreadsheetApp.flush();
  if (!schoolNames_().length) { console.log("Add the schools to the Schools sheet, then run setup again to make the registration form."); return; }
  var formUrl = setupForm_(props, book);
  setupTrigger_("onRegister", function (t) { return t.forForm(FormApp.openById(props.getProperty("FORM_ID"))).onFormSubmit(); });
  setupTrigger_("onAdminEdit", function (t) { return t.forSpreadsheet(book).onEdit(); });
  console.log("Registration form: " + formUrl);
  console.log("Setup is done. Open the admin data here: " + book.getUrl());
}
// A TTC and its demonstration school share one box: "RUB-TTC" and "RUB-DS" go to the box "RUB".
// Only schools with no box yet, or in the first temporary box (BOX1), are moved.
function sortBoxes_() {
  var move = rows_("Schools").filter(function (s) { return (s.box_id === "" || s.box_id === "BOX1") && /^[A-Z]+-(TTC|DS)$/.test(s.school_id); });
  if (!move.length) return;
  var names = {}, have = rows_("Boxes").map(function (b) { return String(b.box_id); });
  move.forEach(function (s) { var id = s.school_id.split("-")[0]; (names[id] = names[id] || []).push(s.name); });
  Object.keys(names).forEach(function (id) {
    if (have.indexOf(id) < 0) append_("Boxes", { box_id: id, name: names[id].join(" & "), status: "Active" });
  });
  SpreadsheetApp.flush(); // the box must be in the list before a school can use it
  move.forEach(function (s) { set_("Schools", s, "box_id", s.school_id.split("-")[0]); });
  if (rows_("Schools").some(function (s) { return s.box_id === "BOX1"; })) return;
  rows_("Boxes").forEach(function (b) { if (b.box_id === "BOX1") set_("Boxes", b, "status", "Archived"); });
}
function setupForm_(props, book) {
  var id = props.getProperty("FORM_ID");
  if (id) { updateSchoolChoices_(); return FormApp.openById(id).getPublishedUrl(); }
  var form = FormApp.create(APP_NAME + ": register", true);
  form.setDescription("Register once. We use your email only for login and contact.")
    .setCollectEmail(false).setLimitOneResponsePerUser(false).setShowLinkToRespondAgain(false)
    .setConfirmationMessage("Thank you. We sent you an email. If it does not arrive in a few minutes, check the spam folder. If it is not there, your email address may have a mistake: please register again.");
  try { form.setRequireLogin(false); } catch (e) { console.log("Please check in the form settings that anyone with the link can respond."); }
  var isEmail = FormApp.createTextValidation().setHelpText("Enter an email address.").requireTextIsEmail().build();
  form.addTextItem().setTitle(FORM.email).setRequired(true).setValidation(isEmail);
  form.addTextItem().setTitle(FORM.again).setRequired(true).setValidation(isEmail);
  form.addTextItem().setTitle(FORM.name).setRequired(true);
  form.addListItem().setTitle(FORM.school).setChoiceValues(schoolNames_()).setRequired(true);
  form.addMultipleChoiceItem().setTitle(FORM.role).setChoiceValues(FORM_ROLES.map(function (r) { return r + (r === ROLES[0] ? "" : NEEDS_CHECK); })).setRequired(true);
  props.setProperty("FORM_ID", form.getId());
  // Google keeps the raw answers in the form and in this sheet. Do not edit them.
  var before = book.getSheets().map(function (s) { return s.getSheetId(); });
  form.setDestination(FormApp.DestinationType.SPREADSHEET, book.getId());
  SpreadsheetApp.flush();
  book_ = SpreadsheetApp.openById(book.getId());
  book_.getSheets().forEach(function (s) { if (before.indexOf(s.getSheetId()) < 0) s.setName("FormResponses"); });
  return form.getPublishedUrl();
}
function setupTrigger_(name, make) {
  if (ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === name; })) return;
  make(ScriptApp.newTrigger(name)).create();
}
function column_(name, key) {
  var s = sheet_(name);
  return s.getRange(2, head_(s).indexOf(key) + 1, s.getMaxRows() - 1, 1);
}
function choices_(name, key, list) {
  column_(name, key).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build());
}
function choicesFrom_(name, key, fromName, fromKey) {
  column_(name, key).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(column_(fromName, fromKey), true).setAllowInvalid(false).build());
}

// The wording and the short names are waiting for final confirmation.
var FIRST_CRITERIA = [
  ["Links", "Learning links to past and next lessons", "Make links to past and next learning clearer"],
  ["Pace", "Lesson pace keeps learners engaged", "Adjust timing to keep learners engaged"],
  ["Questions", "Questions focus on the main lesson task", "Use more questions linked to the main task"],
  ["Resources", "Resources fit learners' needs", "Match resources more closely to learner needs"],
  ["Checking understanding", "Learners' understanding is checked during activities", "Check learners' understanding more often"],
  ["Support", "Support matches different learner needs", "Target support more clearly to learners' needs"],
  ["Deep learning", "Activities build deep understanding", "Add more chances to build deep understanding"]
];
