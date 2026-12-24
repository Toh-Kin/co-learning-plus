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
  Users: ["user_id", "email", "name", "school_id", "role", "requested_role", "status", "created_at", "last_login", "category"], // category: what kind of teacher. It changes nothing in what a person can do
  Schools: ["school_id", "name", "type", "box_id", "status"],
  Boxes: ["box_id", "name", "spreadsheet_id", "status"],
  Criteria: ["set_id", "set_name", "version", "no", "short_name", "good", "improvement", "status"],
  Settings: ["key", "value", "note"],
  Sessions: ["token_hash", "user_id", "created_at", "expires_at"],
  LoginLog: ["time", "user_id", "event"],
  RoleChangeLog: ["time", "changed_by", "user_id", "name", "from_role", "to_role"]
};
// Each box has its own spreadsheet with these sheets. In the code they are called "RUB/Lessons" and so on.
var BOX_SHEETS = {
  Lessons: ["lesson_id", "school_id", "theme", "teacher_id", "subject", "grade_class", "lesson_date", "youtube_id", "cpd_date", "criteria_set", "criteria_version",
    "aim", "focus_point", "state", "state_on", "created_by", "created_at", "updated_by", "updated_at", "teacher_name", "video_ok_by", "video_ok_at"], // teacher_name: typed by hand, for a teacher with no account. video_ok: who confirmed the permission to show the video
  LessonFiles: ["file_id", "lesson_id", "drive_id", "name", "type", "size", "added_by", "added_at"],
  // Rows of these three are never removed: many people write at the same time, so row numbers must not move.
  Comments: ["lesson_id", "comment_id", "video_time", "criterion_no", "polarity", "text", "author", "created_at", "edited_at", "deleted", "criteria_set", "criteria_version"],
  Replies: ["lesson_id", "reply_id", "parent_comment_id", "text", "author", "created_at", "deleted"],
  Reactions: ["lesson_id", "comment_id", "user", "created_at", "removed"],
  GuidingQuestions: ["lesson_id", "gq_id", "no", "text", "created_by", "created_at", "updated_by", "updated_at", "deleted"],
  GQResponses: ["lesson_id", "gq_id", "group_no", "text", "rev", "answerer", "created_at", "updated_at"], // one row for each group and question
  Attendance: ["lesson_id", "user", "group_no", "joined_at", "created_at", "marked_by"], // marked_by: who marked the person as joined, when it was not the person
  Reflections: ["lesson_id", "user", "learned", "will_try", "work_on", "rating", "rating_question", "other", "criteria_set", "criteria_version", "created_at", "updated_at"],
  Reports: ["lesson_id", "rev", "scope", "content", "created_by", "created_at", "updated_by", "updated_at"] // one row for each lesson
};
var FIRST_SETTINGS = [
  ["app_url", "https://toh-kin.github.io/co-learning-plus/", "Address of the app, used in emails"],
  ["subjects", "Maths, English, Kinyarwanda, SET, Social Studies", "Choices for a new lesson, with commas between them"],
  ["grades", "P1, P2, P3, P4, P5, P6, Year 1, Year 2, Year 3", "Choices for a new lesson, with commas between them"],
  ["rating_question", "I can use what I learned in my own lessons.", "Reflection: the sentence that people rate from 1 to 5"],
  ["rating_low", "Not at all", "Reflection: what 1 means"],
  ["rating_high", "Very much", "Reflection: what 5 means"],
  ["report_prompt", "You are helping a school write a short report on a teacher CPD session. Use ONLY the data below. Do not invent facts. Write in simple English.", "Report: the first sentences of the text for the AI"]
];
var CATEGORIES = ["Student Teacher", "DS Teacher", "TTC Tutor"];
var KEEP_BACKUPS = 14; // days
var FORM_NOTE = "Register once. We use your email only for login and contact.", FORM_NOTICE = FORM_NOTE + "\n\nWhat you write in the app can be read by teachers in your group of schools and by the project team. Your reflections can be read by your School Admin and the project team, and the CPD report may use them without your name. Please do not write pupils' names.";
var MAX_FILES = 6, MAX_FILE_MB = 5, MAX_QUESTIONS = 5, GROUPS = 10;

// ---------- What the screens can ask for. "role" is the lowest role allowed; no "role" means before login. ----------
var ACTIONS = {
  requestCode: { run: requestCode_ },
  verifyCode: { run: verifyCode_ },
  start: { role: "Participant", run: start_ },
  openLesson: { role: "Participant", run: openLesson_ },
  logout: { role: "Participant", run: logout_ },
  getBox: { role: "Participant", run: function (p, user) { return boxView_(requireBox_(user, p.boxId)); } },
  listBoxes: { role: "Admin", run: function () { return rows_("Boxes").filter(isActive_).map(boxView_); } },
  listLessons: { role: "Participant", run: listLessons_ },
  getLesson: { role: "Participant", run: function (p, user) { return lessonView_(findLesson_(user, p.id), user, true); } },
  getFile: { role: "Participant", run: getFile_ },
  listComments: { role: "Participant", run: function (p, user) { return comments_(findLesson_(user, p.id), user); } },
  news: { role: null, run: news_ }, // checks the login itself
  addComment: { role: "Participant", run: addComment_ },
  editComment: { role: "Participant", run: editComment_ },
  deleteComment: { role: "Participant", run: deleteComment_ },
  setLike: { role: "Participant", run: setLike_ },
  addReply: { role: "Participant", run: addReply_ },
  deleteReply: { role: "Participant", run: deleteReply_ },
  getDiscussion: { role: "Participant", run: function (p, user) { return discussion_(findLesson_(user, p.id), user); } },
  setAttendance: { role: "Participant", run: setAttendance_ },
  saveAnswer: { role: "Participant", run: saveAnswer_ },
  saveQuestions: { role: "Ambassador", run: saveQuestions_ },
  listParticipants: { role: "Ambassador", run: function (p, user) { return participants_(findGuided_(user, p.id)); } },
  markJoined: { role: "Ambassador", run: markJoined_ },
  exportData: { role: "School Admin", run: exportData_ },
  getReport: { role: "School Admin", run: getReport_ },
  saveReport: { role: "School Admin", run: saveReport_ },
  saveReflection: { role: "Participant", run: saveReflection_ },
  listReflections: { role: "School Admin", run: listReflections_ },
  lessonForm: { role: "School Admin", run: lessonForm_ },
  saveLesson: { role: "School Admin", run: saveLesson_ },
  setState: { role: "School Admin", run: setState_ },
  addFile: { role: "School Admin", run: addFile_ },
  deleteFile: { role: "School Admin", run: deleteFile_ }
};

function doGet() { return ContentService.createTextOutput(APP_NAME + " is running."); }

function doPost(e) {
  var out;
  reset_();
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
function category_(user) { return user && CATEGORIES.indexOf(user.category) > -1 ? user.category : ""; }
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

// Every call takes one or two seconds, whatever it does. So one call brings all that the first screen needs.
function start_(p, user) {
  var out = startData_(user);
  try {
    if (p.lessonId) out.page = openLesson_({ id: p.lessonId }, user);
    else if (p.list) out.lessons = listLessons_({ boxId: p.boxId }, user);
  } catch (e) { if (!e.code) throw e; } // the screen asks again by itself and shows the message
  return out;
}
function openLesson_(p, user) {
  var l = findLesson_(user, p.id), marks = marks_(l.lesson_id); // the marks first: a change made while reading is noticed later
  return { marks: marks, lesson: lessonView_(l, user, true), comments: comments_(l, user), talk: discussion_(l, user), reflect: reflection_(l, user) };
}
function startData_(user) {
  var school = schoolOf_(user);
  return {
    me: { id: String(user.user_id), name: String(user.name), role: role_(user), category: category_(user), school: school ? String(school.name) : "", boxId: boxOf_(user), canCreate: atLeast_(user, "School Admin") },
    boxes: atLeast_(user, "Admin") ? rows_("Boxes").filter(isActive_).map(boxView_) : [],
    criteria: rows_("Criteria").filter(isActive_).map(function (c) {
      return { set: String(c.set_id), version: Number(c.version), no: Number(c.no), name: c.short_name, good: c.good, improvement: c.improvement };
    })
  };
}

// ---------- Lessons ----------
// Participants see the lessons of their box. A School Admin edits the lessons of the own school only. Admins edit all.
function canManage_(user, lesson) {
  return atLeast_(user, "Admin") || (atLeast_(user, "School Admin") && user.school_id !== "" && String(user.school_id) === String(lesson.school_id));
}
// Guiding Questions: an Ambassador or School Admin of the lesson's school, or an Admin.
function canGuide_(user, lesson) {
  return canManage_(user, lesson) || (atLeast_(user, "Ambassador") && user.school_id !== "" && String(user.school_id) === String(lesson.school_id));
}
function findLesson_(user, id, manage) { // the ID starts with the box: "RUB-1a2b3c"
  var boxId = String(id || "").split("-")[0];
  if (!boxId || (!atLeast_(user, "Admin") && boxId !== boxOf_(user))) fail_("NOT_FOUND", "This lesson was not found.");
  requireBox_(user, boxId);
  var l = rows_(boxId + "/Lessons").filter(function (r) { return r.lesson_id === id; })[0];
  if (!l || (stateNow_(l) === "Draft" && !canManage_(user, l))) fail_("NOT_FOUND", "This lesson was not found.");
  if (manage && !canManage_(user, l)) fail_("NO_ACCESS", "You can only change the lessons of your school.");
  l.box = boxId;
  return l;
}
function listLessons_(p, user) {
  var boxId = atLeast_(user, "Admin") ? p.boxId || (rows_("Boxes").filter(isActive_)[0] || {}).box_id : boxOf_(user);
  if (!boxId) fail_("NO_SCHOOL", "Your school is not set yet. Please ask your administrator.");
  requireBox_(user, boxId);
  return rows_(boxId + "/Lessons").filter(function (l) { l.box = boxId; return l.lesson_id !== "" && (stateNow_(l) !== "Draft" || canManage_(user, l)); })
    .map(function (l) { return lessonView_(l, user); });
}
function today_() { return Utilities.formatDate(new Date(), TIME_ZONE, "yyyy-MM-dd"); }
function dateText_(v) { return v instanceof Date || Object.prototype.toString.call(v) === "[object Date]" ? Utilities.formatDate(v, TIME_ZONE, "yyyy-MM-dd") : String(v || ""); }
function dayNumber_(text) { return Date.UTC(+text.slice(0, 4), +text.slice(5, 7) - 1, +text.slice(8, 10)) / 86400000; }
function stateByDate_(cpd, on) { return !cpd || on < cpd ? "Before" : on === cpd ? "Discussion" : "Reflection"; }
// "Auto" follows the CPD date. A state chosen by hand stays until the date brings the next change.
function stateNow_(l) {
  var s = String(l.state), cpd = dateText_(l.cpd_date), byDate = stateByDate_(cpd, today_()), on = dateText_(l.state_on);
  if (s === "Report" || s === "Done") return s;
  if (s === "Auto") return byDate;
  if (["Before", "Discussion", "Reflection"].indexOf(s) < 0) return "Draft"; // an unknown value stays hidden
  return !on || stateByDate_(cpd, on) === byDate ? s : byDate;
}
function lessonView_(l, user, full) {
  var state = stateNow_(l), manage = canManage_(user, l), cpd = dateText_(l.cpd_date);
  var teacher = rows_("Users").filter(function (u) { return String(u.user_id) === String(l.teacher_id); })[0];
  var school = rows_("Schools").filter(function (s) { return String(s.school_id) === String(l.school_id); })[0];
  var v = {
    id: l.lesson_id, theme: String(l.theme), subject: String(l.subject), grade: String(l.grade_class), teacher: teacher ? String(teacher.name) : String(l.teacher_name || ""), school: school ? String(school.name) : "",
    video: String(l.youtube_id), focus: String(l.focus_point), aim: String(l.aim), lessonDate: dateText_(l.lesson_date), cpdDate: cpd,
    days: cpd ? dayNumber_(cpd) - dayNumber_(today_()) : null, state: state === "Report" && !manage ? "Done" : state, canManage: manage, canGuide: canGuide_(user, l),
    progress: { commented: rows_(l.box + "/Comments").some(function (c) { return c.lesson_id === l.lesson_id && isMine_(c, user) && !isOff_(c.deleted); }), joined: myAttendance_(l, user).joined, reflected: myReflections_(l, user).length > 0 }
  };
  if (manage) { v.videoOk = String(l.video_ok_by || "") !== ""; v.schoolId = String(l.school_id); v.teacherId = String(l.teacher_id); v.teacherName = String(l.teacher_name || ""); v.stateByHand = ["Before", "Discussion", "Reflection"].indexOf(l.state) > -1 && l.state === state; }
  if (full) v.files = rows_(l.box + "/LessonFiles").filter(function (f) { return f.lesson_id === l.lesson_id; })
    .map(function (f) { return { id: f.file_id, name: String(f.name), type: f.type, size: Number(f.size) }; });
  return v;
}

function people_(schoolId) {
  return rows_("Users").filter(function (u) { return isActive_(u) && u.user_id !== "" && String(u.school_id) === String(schoolId); })
    .map(function (u) { return { id: String(u.user_id), name: String(u.name) }; }).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
}
function choicesOf_(key) { return setting_(key).split(",").map(function (s) { return s.trim(); }).filter(Boolean); }
function currentCriteria_() { return rows_("Criteria").filter(isActive_)[0]; }
function schoolsToManage_(user, boxId) {
  return rows_("Schools").filter(function (s) {
    return isActive_(s) && s.school_id !== "" && canManage_(user, s) && (!atLeast_(user, "Admin") || String(s.box_id) === String(boxId));
  });
}
function lessonForm_(p, user) {
  var boxId = atLeast_(user, "Admin") ? p.boxId : boxOf_(user);
  requireBox_(user, boxId);
  var c = currentCriteria_();
  return {
    schools: schoolsToManage_(user, boxId).map(function (s) { return { id: String(s.school_id), name: String(s.name), people: people_(s.school_id) }; }),
    subjects: choicesOf_("subjects"), grades: choicesOf_("grades"),
    criteria: c ? c.set_name + " v" + c.version + " (" + rows_("Criteria").filter(isActive_).length + " items)" : ""
  };
}

function text_(v, max) { return String(v === undefined || v === null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max); }
function plain_(v) { return v === "" ? "" : "'" + v; } // the sheet keeps it as text: never a formula, a number or a date
function date_(v, label) {
  var t = String(v || "").trim();
  if (!t) return "";
  var d = /^20\d\d-\d\d-\d\d$/.test(t) ? new Date(t + "T00:00:00Z") : null;
  if (!d || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) fail_("BAD_INPUT", "Check the " + label + ".");
  return t;
}
function videoId_(v) {
  var t = String(v || "").trim();
  if (!t) return "";
  var m = t.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})(?![\w-])/) || t.match(/^([\w-]{11})$/);
  if (!m) fail_("BAD_INPUT", "This is not a YouTube link. Copy the link from YouTube again.");
  return m[1];
}
function saveLesson_(p, user) {
  var f = p.lesson || {}, id = p.id;
  return locked_(function () {
    var old = id ? findLesson_(user, id, true) : null, school, boxId;
    if (old) { boxId = old.box; school = { school_id: old.school_id }; } else {
      var schoolId = atLeast_(user, "Admin") ? f.schoolId : user.school_id;
      school = rows_("Schools").filter(function (s) { return isActive_(s) && s.school_id !== "" && String(s.school_id) === String(schoolId); })[0];
      if (!school) fail_("BAD_INPUT", "Choose a school.");
      boxId = String(school.box_id);
      requireBox_(user, boxId);
    }
    var v = {
      theme: text_(f.theme, 120), teacher_id: String(f.teacherId || ""), teacher_name: f.teacherId ? "" : text_(f.teacherName, 80), subject: String(f.subject || ""), grade_class: String(f.grade || ""),
      lesson_date: date_(f.lessonDate, "lesson date"), youtube_id: videoId_(f.video), cpd_date: date_(f.cpdDate, "CPD date"), aim: text_(f.aim, 300), focus_point: text_(f.focus, 300)
    };
    var isPerson = people_(school.school_id).some(function (x) { return x.id === v.teacher_id; }), c = currentCriteria_();
    function same(key) { return old && String(old[key]) === v[key]; } // an old choice may stay, also when it left the list
    var missing = [];
    if (!v.theme) missing.push("Theme");
    if (v.teacher_id ? !isPerson && !same("teacher_id") : !v.teacher_name) missing.push("Teacher");
    if (!v.lesson_date) missing.push("Lesson date");
    if (choicesOf_("subjects").indexOf(v.subject) < 0 && !same("subject")) missing.push("Subject");
    if (choicesOf_("grades").indexOf(v.grade_class) < 0 && !same("grade_class")) missing.push("Grade / class");
    if (missing.length) fail_("MISSING", "Please fill in: " + missing.join(", ") + ".");
    var open = old && stateNow_(old) !== "Draft";
    if (p.publish || open) {
      if (!v.youtube_id) missing.push("YouTube link");
      if (!v.cpd_date) missing.push("CPD date");
      if (!c) missing.push("Evaluation criteria");
      if (missing.length) fail_("MISSING", "To publish, please fill in: " + missing.join(", ") + ".");
    }
    var now = new Date(), sameVideo = old && String(old.youtube_id) === v.youtube_id;
    if (f.videoOk !== true && (open ? !sameVideo : p.publish)) fail_("MISSING", "Please confirm that you have permission to show this video.");
    if (f.videoOk === true && v.youtube_id) { if (!sameVideo || !old.video_ok_by) { v.video_ok_by = user.user_id; v.video_ok_at = now; } }
    else if (!sameVideo) { v.video_ok_by = ""; v.video_ok_at = ""; }
    ["theme", "teacher_id", "teacher_name", "subject", "grade_class", "lesson_date", "youtube_id", "cpd_date", "aim", "focus_point"].forEach(function (k) { v[k] = plain_(v[k]); });
    v.updated_by = user.user_id; v.updated_at = now;
    if (!old) {
      v.lesson_id = newId_(boxId); v.school_id = school.school_id; v.created_by = user.user_id; v.created_at = now;
      v.criteria_set = c ? c.set_id : ""; v.criteria_version = c ? c.version : "";
      v.state = p.publish ? "Auto" : "Draft";
      append_(boxId + "/Lessons", v);
      id = v.lesson_id;
    } else {
      if (p.publish && !open) { v.state = "Auto"; v.state_on = ""; }
      else if (open && dateText_(old.cpd_date) !== v.cpd_date.slice(1) && old.state !== "Report" && old.state !== "Done") { v.state = "Auto"; v.state_on = ""; } // a new date starts again from the date
      update_(boxId + "/Lessons", old, v);
    }
    return lessonView_(findLesson_(user, id, true), user, true);
  });
}
function setState_(p, user) {
  return locked_(function () {
    var l = findLesson_(user, p.id, true);
    if (["Auto", "Draft", "Before", "Discussion", "Reflection", "Report", "Done"].indexOf(p.state) < 0) fail_("BAD_INPUT", "Choose a status.");
    if (stateNow_(l) === "Draft") fail_("BAD_INPUT", "Publish the lesson first.");
    if (p.state === "Report" && stateNow_(l) === "Before") fail_("BAD_INPUT", "You can create the report after the CPD.");
    update_(l.box + "/Lessons", l, { state: p.state, state_on: p.state === "Auto" ? "" : plain_(today_()), updated_by: user.user_id, updated_at: new Date() });
    talked_(l, user); // open discussion pages notice the change
    return lessonView_(findLesson_(user, p.id, true), user, true);
  });
}

// ---------- Lesson plan files (PDF, JPEG, PNG). They stay private in Drive: people get them only through here. ----------
function fileType_(b) { // looks at the content, not at the name
  function starts(list) { return list.every(function (x, i) { return (b[i] & 255) === x; }); }
  return starts([0x25, 0x50, 0x44, 0x46]) ? "application/pdf" : starts([0xFF, 0xD8, 0xFF]) ? "image/jpeg" : starts([0x89, 0x50, 0x4E, 0x47]) ? "image/png" : "";
}
function addFile_(p, user) {
  var l = findLesson_(user, p.id, true), sheet = l.box + "/LessonFiles", data = String(p.data || ""), bytes = [];
  if (data.length > MAX_FILE_MB * 1024 * 1024 * 4 / 3 + 4) fail_("BAD_FILE", "This file is too big. The limit is " + MAX_FILE_MB + " MB.");
  try { bytes = Utilities.base64Decode(data); } catch (e) {}
  var type = fileType_(bytes), ext = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png" }[type];
  if (!type) fail_("BAD_FILE", "Use a PDF, JPEG or PNG file.");
  var name = (text_(p.name, 200).replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/[<>:"\/\\|?*]/g, "").replace(/^[\s=+\-@']+/, "").slice(0, 80) || "Lesson plan") + ext;
  function count() { return rows_(sheet).filter(function (f) { return f.lesson_id === l.lesson_id; }).length; }
  if (count() >= MAX_FILES) fail_("BAD_FILE", "A lesson can have up to " + MAX_FILES + " files.");
  var file = DriveApp.getFolderById(prop_("FILES_FOLDER_ID")).createFile(Utilities.newBlob(bytes, type, l.lesson_id + " " + name));
  try {
    locked_(function () {
      if (count() >= MAX_FILES) fail_("BAD_FILE", "A lesson can have up to " + MAX_FILES + " files.");
      append_(sheet, { file_id: newId_("F"), lesson_id: l.lesson_id, drive_id: file.getId(), name: plain_(name), type: type, size: bytes.length, added_by: user.user_id, added_at: new Date() });
    });
  } catch (e) { file.setTrashed(true); throw e; }
  return lessonView_(l, user, true).files;
}
function findFile_(l, fileId) {
  var f = rows_(l.box + "/LessonFiles").filter(function (r) { return r.lesson_id === l.lesson_id && r.file_id === fileId; })[0];
  if (!f) fail_("NOT_FOUND", "This file was not found.");
  return f;
}
function getFile_(p, user) {
  var f = findFile_(findLesson_(user, p.id), p.fileId);
  return { name: String(f.name), type: f.type, data: Utilities.base64Encode(DriveApp.getFileById(f.drive_id).getBlob().getBytes()) };
}
function deleteFile_(p, user) {
  return locked_(function () {
    var l = findLesson_(user, p.id, true), f = findFile_(l, p.fileId);
    DriveApp.getFileById(f.drive_id).setTrashed(true); // stays in the Drive trash for 30 days
    removeRows_(l.box + "/LessonFiles", function (r) { return r.file_id === f.file_id; });
    return lessonView_(l, user, true).files;
  });
}

// ---------- Comments, replies and likes. Everyone who can see the lesson can write; only the writer can edit or delete. ----------
// No lock here: new rows are added in one step by Google, and rows never move.
function isMine_(row, user) { return String(row.author) === String(user.user_id); }
function isOff_(v) { return v === true || String(v).toUpperCase() === "TRUE"; }
function comments_(l, user) {
  var names = {};
  rows_("Users").forEach(function (u) { names[u.user_id] = String(u.name); });
  function here(r) { return r.lesson_id === l.lesson_id; }
  function name(r) { return names[r.author] || "Unknown"; }
  var replies = rows_(l.box + "/Replies").filter(function (r) { return here(r) && !isOff_(r.deleted); });
  var likes = {}; // comment -> people, so that nobody counts twice
  rows_(l.box + "/Reactions").filter(here).forEach(function (r) { (likes[r.comment_id] = likes[r.comment_id] || {})[r.user] = !isOff_(r.removed); });
  return rows_(l.box + "/Comments").filter(here).map(function (c) {
    var who = likes[c.comment_id] || {}, off = isOff_(c.deleted);
    return {
      id: c.comment_id, sec: Number(c.video_time) || 0, criterion: Number(c.criterion_no), type: c.polarity === "Good" ? "Good" : "Improvement", deleted: off, edited: c.edited_at !== "",
      text: off ? "" : String(c.text), authorId: off ? "" : String(c.author), author: off ? "" : name(c), mine: !off && isMine_(c, user),
      likes: Object.keys(who).filter(function (k) { return who[k]; }).length, liked: !!who[user.user_id],
      replies: replies.filter(function (r) { return r.parent_comment_id === c.comment_id; }).map(function (r) { return { id: r.reply_id, text: String(r.text), author: name(r), mine: isMine_(r, user) }; })
    };
  }).filter(function (c) { return !c.deleted || c.replies.length; }).sort(function (a, b) { return a.sec - b.sec; });
}
// Open lesson pages ask every few seconds "is there anything new?". The answer is only a mark that changes with every
// change; the comments themselves always come from listComments, with all checks. So that many people can ask at once,
// a person who passed the checks for a lesson is not checked again for one minute.
function news_(p, user, token) {
  var cache = CacheService.getScriptCache(), id = String(p.id).slice(0, 60), pass = "pass:" + hash_(String(token) + "|" + id);
  if (!cache.get(pass)) {
    findLesson_(requireRole_(requireUser_(token), "Participant"), id);
    cache.put(pass, "1", 60);
  }
  return marks_(id);
}
function marks_(id) {
  var got = CacheService.getScriptCache().getAll(["mark:" + id, "talk:" + id]);
  return { mark: got["mark:" + id] || "", talk: got["talk:" + id] || "" };
}
function changed_(l, user) { // after every change; returns the new list
  SpreadsheetApp.flush(); // first the sheet, then the mark: whoever sees the mark also finds the change
  CacheService.getScriptCache().put("mark:" + l.lesson_id, newId_("M"), 21600);
  return comments_(l, user);
}
function longText_(v, max) { return String(v === undefined || v === null ? "" : v).replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max || 1000); }
// The screen sends the same key again when it did not get an answer, so a comment is not saved twice.
function keyId_(prefix, key, name, column, user) {
  if (!/^[a-z0-9]{12,24}$/.test(String(key))) return { id: newId_(prefix) };
  var id = prefix + "-" + key, old = rows_(name).filter(function (r) { return r[column] === id; })[0];
  return !old ? { id: id } : isMine_(old, user) ? { id: id, saved: true } : { id: newId_(prefix) };
}
function checkComment_(p, l) {
  if (p.type !== "Good" && p.type !== "Improvement") fail_("BAD_INPUT", "Choose Good or Improvement.");
  if (!rows_("Criteria").some(function (c) { return isActive_(c) && Number(c.no) === Number(p.criterion); })) fail_("BAD_INPUT", "Choose a criterion.");
  var text = longText_(p.text);
  if (!text) fail_("BAD_INPUT", "Write a comment first.");
  return { criterion_no: Number(p.criterion), polarity: p.type, text: plain_(text) };
}
function findComment_(l, id) {
  var c = rows_(l.box + "/Comments").filter(function (r) { return r.lesson_id === l.lesson_id && r.comment_id === id && !isOff_(r.deleted); })[0];
  if (!c) fail_("NOT_FOUND", "This comment was deleted.");
  return c;
}
function myComment_(l, id, user) {
  var c = findComment_(l, id);
  if (!isMine_(c, user)) fail_("NO_ACCESS", "You can only change your own comments.");
  return c;
}
function addComment_(p, user) {
  var l = findLesson_(user, p.id), v = checkComment_(p, l), sheet = l.box + "/Comments", key = keyId_("C", p.key, sheet, "comment_id", user), c = currentCriteria_();
  if (!key.saved) {
    v.lesson_id = l.lesson_id; v.comment_id = key.id; v.video_time = Math.min(86400, Math.max(0, Math.floor(Number(p.sec) || 0)));
    v.author = user.user_id; v.created_at = new Date(); v.criteria_set = c.set_id; v.criteria_version = c.version;
    append_(sheet, v);
  }
  return { id: key.id, comments: changed_(l, user) };
}
function editComment_(p, user) {
  var l = findLesson_(user, p.id), c = myComment_(l, p.commentId, user), v = checkComment_(p, l);
  v.edited_at = new Date();
  update_(l.box + "/Comments", c, v);
  return { id: c.comment_id, comments: changed_(l, user) };
}
function deleteComment_(p, user) {
  var l = findLesson_(user, p.id), c = myComment_(l, p.commentId, user);
  set_(l.box + "/Comments", c, "deleted", true);
  return { comments: changed_(l, user) };
}
function setLike_(p, user) {
  var l = findLesson_(user, p.id), c = findComment_(l, p.commentId), sheet = l.box + "/Reactions";
  var mine = rows_(sheet).filter(function (r) { return r.comment_id === c.comment_id && String(r.user) === String(user.user_id); });
  if (mine.length) mine.forEach(function (r) { if (isOff_(r.removed) === !!p.on) set_(sheet, r, "removed", !p.on); });
  else if (p.on) append_(sheet, { lesson_id: l.lesson_id, comment_id: c.comment_id, user: user.user_id, created_at: new Date() });
  return { id: c.comment_id, comments: changed_(l, user) };
}
function addReply_(p, user) {
  var l = findLesson_(user, p.id), c = findComment_(l, p.commentId), text = longText_(p.text), sheet = l.box + "/Replies";
  if (!text) fail_("BAD_INPUT", "Write a reply first.");
  var key = keyId_("R", p.key, sheet, "reply_id", user);
  if (!key.saved) append_(sheet, { lesson_id: l.lesson_id, reply_id: key.id, parent_comment_id: c.comment_id, text: plain_(text), author: user.user_id, created_at: new Date() });
  return { id: c.comment_id, comments: changed_(l, user) };
}
function deleteReply_(p, user) {
  var l = findLesson_(user, p.id), sheet = l.box + "/Replies";
  var r = rows_(sheet).filter(function (x) { return x.lesson_id === l.lesson_id && x.reply_id === p.replyId && !isOff_(x.deleted); })[0];
  if (!r) fail_("NOT_FOUND", "This reply was deleted.");
  if (!isMine_(r, user)) fail_("NO_ACCESS", "You can only change your own replies.");
  set_(sheet, r, "deleted", true);
  return { comments: changed_(l, user) };
}

// ---------- Discussion: Guiding Questions, who joined, and one answer for each group and question. ----------
function questions_(l) {
  return rows_(l.box + "/GuidingQuestions").filter(function (q) { return q.lesson_id === l.lesson_id && !isOff_(q.deleted); }).sort(function (a, b) { return a.no - b.no; });
}
function answers_(l) { return rows_(l.box + "/GQResponses").filter(function (a) { return a.lesson_id === l.lesson_id; }); }
function myAttendance_(l, user) {
  var out = { group: 0, joined: false, rows: [] };
  rows_(l.box + "/Attendance").forEach(function (r) {
    if (r.lesson_id !== l.lesson_id || String(r.user) !== String(user.user_id)) return;
    out.rows.push(r); out.group = Number(r.group_no) || out.group; out.joined = out.joined || r.joined_at !== "";
  });
  return out;
}
function isOpen_(l) { var s = stateNow_(l); return s === "Discussion" || s === "Reflection"; }
function requireOpen_(l) { if (!isOpen_(l)) fail_("CLOSED", "The discussion is not open now."); }
// The other groups' answers to a question are sent only after the own group has saved one. Ambassadors and above see all.
function discussion_(l, user) {
  var state = stateNow_(l), open = isOpen_(l), started = open || state === "Report" || state === "Done", all = atLeast_(user, "Ambassador"), me = myAttendance_(l, user), names = {};
  rows_("Users").forEach(function (u) { names[u.user_id] = String(u.name); });
  var saved = started || all ? answers_(l) : [];
  return {
    open: open, started: started, today: state === "Discussion", seesAll: all, groups: GROUPS, max: MAX_QUESTIONS, me: { group: me.group, joined: me.joined },
    questions: (started || canGuide_(user, l) ? questions_(l) : []).map(function (q) {
      var here = saved.filter(function (a) { return a.gq_id === q.gq_id; }).sort(function (a, b) { return a.group_no - b.group_no; });
      var own = me.group && here.some(function (a) { return Number(a.group_no) === me.group; }), show = all || own || (started && !open);
      return {
        id: q.gq_id, text: String(q.text), saved: here.length, hidden: !show,
        answers: here.filter(function () { return show; }).map(function (a) {
          var mine = Number(a.group_no) === me.group;
          return { group: Number(a.group_no), text: String(a.text), rev: Number(a.rev), mine: mine, by: mine || all ? names[a.answerer] || "Unknown" : "", at: new Date(a.updated_at).getTime() };
        })
      };
    })
  };
}
function talked_(l, user) { // after every change; see changed_
  SpreadsheetApp.flush();
  CacheService.getScriptCache().put("talk:" + l.lesson_id, newId_("T"), 21600);
  return discussion_(l, user);
}
// No lock: everybody presses at the same moment on the CPD day. Each person only writes the own row.
function setAttendance_(p, user) {
  var l = findLesson_(user, p.id), sheet = l.box + "/Attendance", me = myAttendance_(l, user), v = {};
  requireOpen_(l);
  if (p.group !== undefined) {
    if (typeof p.group !== "number" || p.group % 1 || p.group < 1 || p.group > GROUPS) fail_("BAD_INPUT", "Choose a group.");
    v.group_no = p.group;
  }
  if (p.joined !== undefined) { v.joined_at = p.joined ? new Date() : ""; v.marked_by = ""; }
  if (me.rows.length) me.rows.forEach(function (r) { update_(sheet, r, v); });
  else { v.lesson_id = l.lesson_id; v.user = user.user_id; v.created_at = new Date(); append_(sheet, v); }
  SpreadsheetApp.flush();
  return discussion_(l, user);
}
// "rev" is the version the person was looking at. A newer answer of a colleague is never overwritten without asking.
function saveAnswer_(p, user) {
  return locked_(function () {
    var l = findLesson_(user, p.id), group = myAttendance_(l, user).group, text = longText_(p.text, 2000), sheet = l.box + "/GQResponses", now = new Date();
    requireOpen_(l);
    if (!group) fail_("BAD_INPUT", "Choose your group first.");
    if (p.group !== group) fail_("CHANGED", "Your group has changed. Check it and save again.");
    if (!questions_(l).some(function (q) { return q.gq_id === p.gq; })) fail_("NOT_FOUND", "This question was removed.");
    if (!text) fail_("BAD_INPUT", "Write an answer first.");
    var old = answers_(l).filter(function (a) { return a.gq_id === p.gq && Number(a.group_no) === group; })[0];
    if (old && String(old.text) === text) return discussion_(l, user); // the same answer sent again
    if ((old ? Number(old.rev) : 0) !== p.rev) fail_("CONFLICT", "Another member of your group saved an answer first.");
    if (old) update_(sheet, old, { text: plain_(text), rev: p.rev + 1, answerer: user.user_id, updated_at: now });
    else append_(sheet, { lesson_id: l.lesson_id, gq_id: p.gq, group_no: group, text: plain_(text), rev: 1, answerer: user.user_id, created_at: now, updated_at: now });
    return talked_(l, user);
  });
}
// p.questions: the new list in order. p.known: the IDs that were on the screen, so that a question added by a colleague is not lost.
function saveQuestions_(p, user) {
  return locked_(function () {
    var l = findLesson_(user, p.id), sheet = l.box + "/GuidingQuestions", now = new Date(), old = questions_(l), known = Array.isArray(p.known) ? p.known : [];
    if (!canGuide_(user, l)) fail_("NO_ACCESS", "You can only change the lessons of your school.");
    var list = (Array.isArray(p.questions) ? p.questions : []).map(function (q) { return { id: String(q && q.id || ""), text: longText_(q && q.text, 300).replace(/\n+/g, " ") }; }).filter(function (q) { return q.text; });
    function kept(id) { return list.some(function (q) { return q.id === id; }); }
    var gone = old.filter(function (q) { return !kept(q.gq_id) && known.indexOf(q.gq_id) > -1; });
    var others = old.filter(function (q) { return !kept(q.gq_id) && known.indexOf(q.gq_id) < 0; });
    if (list.length + others.length > MAX_QUESTIONS) fail_("BAD_INPUT", "You can set up to " + MAX_QUESTIONS + " questions.");
    if (gone.some(function (q) { return answers_(l).some(function (a) { return a.gq_id === q.gq_id; }); })) fail_("HAS_ANSWERS", "A question that already has answers cannot be removed.");
    gone.forEach(function (q) { update_(sheet, q, { deleted: true, updated_by: user.user_id, updated_at: now }); });
    list.forEach(function (q, i) {
      var row = old.filter(function (o) { return o.gq_id === q.id; })[0];
      if (!row) append_(sheet, { lesson_id: l.lesson_id, gq_id: newId_("Q"), no: i + 1, text: plain_(q.text), created_by: user.user_id, created_at: now });
      else if (String(row.text) !== q.text || Number(row.no) !== i + 1) update_(sheet, row, { no: i + 1, text: plain_(q.text), updated_by: user.user_id, updated_at: now });
    });
    others.forEach(function (q, i) { update_(sheet, q, { no: list.length + i + 1 }); });
    return talked_(l, user);
  });
}

// ---------- Reflection: one for each person. Read by the writer, the School Admin of the writer's school, and Admins. ----------
function myReflections_(l, user) {
  return rows_(l.box + "/Reflections").filter(function (r) { return r.lesson_id === l.lesson_id && String(r.user) === String(user.user_id); });
}
function reflectionView_(r) {
  return {
    learned: String(r.learned), willTry: String(r.will_try), workOn: String(r.work_on).split(",").map(Number).filter(Boolean),
    rating: Number(r.rating), other: String(r.other), at: new Date(r.updated_at).getTime()
  };
}
function reflection_(l, user) {
  var state = stateNow_(l), mine = myReflections_(l, user)[0];
  return {
    open: state === "Reflection", started: ["Reflection", "Report", "Done"].indexOf(state) > -1, mine: mine ? reflectionView_(mine) : null,
    question: setting_("rating_question"), low: setting_("rating_low"), high: setting_("rating_high")
  };
}
// No lock: each person only writes the own row.
function saveReflection_(p, user) {
  var l = findLesson_(user, p.id), sheet = l.box + "/Reflections", now = new Date(), c = currentCriteria_(), old = myReflections_(l, user);
  if (stateNow_(l) !== "Reflection") fail_("CLOSED", "The reflection is not open now.");
  var learned = longText_(p.learned), willTry = longText_(p.willTry), other = longText_(p.other), work = Array.isArray(p.workOn) ? p.workOn : [];
  if (!learned || !willTry) fail_("BAD_INPUT", "Write what you learned and what you will try.");
  if ([1, 2, 3, 4, 5].indexOf(p.rating) < 0) fail_("BAD_INPUT", "Choose a number from 1 to 5.");
  work = work.filter(function (n, i) { return work.indexOf(n) === i; });
  if (work.length > 2 || work.some(function (n) { return !rows_("Criteria").some(function (x) { return isActive_(x) && Number(x.no) === n; }); })) fail_("BAD_INPUT", "Choose 1 or 2 criteria.");
  var v = {
    learned: plain_(learned), will_try: plain_(willTry), work_on: plain_(work.sort().join(",")), rating: p.rating, rating_question: plain_(setting_("rating_question")),
    other: plain_(other), criteria_set: c.set_id, criteria_version: c.version, updated_at: now
  };
  if (old.length) old.forEach(function (r) { update_(sheet, r, v); });
  else { v.lesson_id = l.lesson_id; v.user = user.user_id; v.created_at = now; append_(sheet, v); }
  SpreadsheetApp.flush();
  return reflection_(l, user);
}
function reflectionsFor_(l, user) { // the rows this School Admin or Admin may read
  var all = atLeast_(user, "Admin"), people = {}, seen = {}, school = String(user.school_id);
  rows_("Users").forEach(function (u) { people[u.user_id] = u; });
  return rows_(l.box + "/Reflections").filter(function (r) {
    var u = people[r.user];
    if (r.lesson_id !== l.lesson_id || seen[r.user] || !(all || (u && school !== "" && String(u.school_id) === school))) return false;
    return seen[r.user] = true;
  });
}
function listReflections_(p, user) {
  var names = {};
  rows_("Users").forEach(function (u) { names[u.user_id] = String(u.name); });
  return reflectionsFor_(findLesson_(user, p.id), user).map(function (r) { var v = reflectionView_(r); v.name = names[r.user] || "Unknown"; return v; })
    .sort(function (a, b) { return a.name < b.name ? -1 : 1; });
}

// ---------- Progress of the participants, and data files. For the people who run the lesson. ----------
function findGuided_(user, id) {
  var l = findLesson_(user, id);
  if (!canGuide_(user, l)) fail_("NO_ACCESS", "You can only change the lessons of your school.");
  return l;
}
// Everybody of the area (the TTC and its demonstration school). Only whether a reflection was written, never its text.
function participants_(l) {
  var schools = {}, by = {};
  rows_("Schools").forEach(function (s) { if (s.school_id !== "" && String(s.box_id) === l.box) schools[s.school_id] = String(s.name); });
  rows_("Users").forEach(function (u) {
    if (u.user_id !== "" && schools[u.school_id]) by[u.user_id] = { id: String(u.user_id), name: String(u.name), school: schools[u.school_id], category: category_(u), active: isActive_(u), comments: 0, joined: false, marked: false, group: 0, reflected: false };
  });
  function each(sheet, key, run) { rows_(l.box + "/" + sheet).forEach(function (r) { var p = r.lesson_id === l.lesson_id && by[r[key]]; if (p) run(p, r); }); }
  each("Comments", "author", function (p, r) { if (!isOff_(r.deleted)) p.comments++; });
  each("Attendance", "user", function (p, r) { p.group = Number(r.group_no) || p.group; if (r.joined_at !== "") { p.joined = true; p.marked = p.marked || r.marked_by !== ""; } });
  each("Reflections", "user", function (p) { p.reflected = true; });
  return { open: isOpen_(l), people: Object.keys(by).map(function (k) { return by[k]; }).filter(function (p) { return p.active || p.comments || p.joined || p.reflected; })
    .sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; }) };
}
function markJoined_(p, user) {
  var l = findGuided_(user, p.id), sheet = l.box + "/Attendance", person = participants_(l).people.filter(function (x) { return x.id === p.userId; })[0];
  requireOpen_(l);
  if (!person) fail_("NOT_FOUND", "This person was not found.");
  if (!p.joined && person.joined && !person.marked) fail_("BAD_INPUT", "This person joined by themselves. Only they can undo it.");
  if (!!p.joined !== person.joined) {
    var v = { joined_at: p.joined ? new Date() : "", marked_by: p.joined ? user.user_id : "" }, rows = myAttendance_(l, { user_id: person.id }).rows;
    if (rows.length) rows.forEach(function (r) { update_(sheet, r, v); });
    else { v.lesson_id = l.lesson_id; v.user = person.id; v.created_at = new Date(); append_(sheet, v); }
    SpreadsheetApp.flush();
  }
  return participants_(l);
}
// Rows for a CSV file. Names, but never emails.
function exportData_(p, user) {
  var l = findLesson_(user, p.id, true), people = {}, schools = {}, criteria = {}, rows, head;
  rows_("Users").forEach(function (u) { people[u.user_id] = u; });
  rows_("Schools").forEach(function (s) { schools[s.school_id] = String(s.name); });
  rows_("Criteria").filter(isActive_).forEach(function (c) { criteria[c.no] = String(c.short_name); });
  function name(id) { return people[id] ? String(people[id].name) : "Unknown"; }
  function school(id) { return people[id] && schools[people[id].school_id] || ""; }
  function kind(id) { return category_(people[id]); }
  function time(v) { return v ? Utilities.formatDate(new Date(v), TIME_ZONE, "yyyy-MM-dd HH:mm") : ""; }
  function clock(s) { s = Number(s) || 0; var r = s % 60; return Math.floor(s / 60) + ":" + (r < 10 ? "0" : "") + r; }
  function here(sheet) { return rows_(l.box + "/" + sheet).filter(function (r) { return r.lesson_id === l.lesson_id; }); }
  if (p.kind === "participants") {
    head = ["Name", "School", "Category", "Comments", "Joined", "Group", "Reflection"];
    rows = participants_(l).people.map(function (x) { return [x.name, x.school, x.category, x.comments, x.joined ? "Yes" : "No", x.group || "", x.reflected ? "Yes" : "No"]; });
  } else if (p.kind === "comments") {
    head = ["Kind", "Time in video", "Type", "Criterion", "Criterion name", "Text", "Name", "School", "Category", "Likes", "Date"]; rows = [];
    var replies = here("Replies"), full = {};
    here("Comments").forEach(function (c) { full[c.comment_id] = c; });
    comments_(l, user).forEach(function (c) {
      var r = full[c.id];
      if (!c.deleted) rows.push(["Comment", clock(c.sec), c.type, c.criterion, criteria[c.criterion] || "", c.text, name(r.author), school(r.author), kind(r.author), c.likes, time(r.created_at)]);
      replies.filter(function (x) { return x.parent_comment_id === c.id && !isOff_(x.deleted); }).forEach(function (x) {
        rows.push(["Reply", clock(c.sec), "", "", "", String(x.text), name(x.author), school(x.author), kind(x.author), "", time(x.created_at)]);
      });
    });
  } else if (p.kind === "answers") {
    head = ["Question no.", "Guiding Question", "Group", "Answer", "Written by", "Date"]; rows = [];
    questions_(l).forEach(function (q, i) {
      answers_(l).filter(function (a) { return a.gq_id === q.gq_id; }).sort(function (a, b) { return a.group_no - b.group_no; })
        .forEach(function (a) { rows.push([i + 1, String(q.text), Number(a.group_no), String(a.text), name(a.answerer), time(a.updated_at)]); });
    });
  } else if (p.kind === "reflections") {
    head = ["Name", "School", "Category", "What I learned", "What I will try", "Wants to work on", "Rating (1-5)", "Rating sentence", "Questions or other comments", "Date"];
    rows = reflectionsFor_(l, user).map(function (r) {
      return [name(r.user), school(r.user), kind(r.user), String(r.learned), String(r.will_try), String(r.work_on).split(",").filter(Boolean).map(function (n) { return n + " " + (criteria[n] || ""); }).join(", "), Number(r.rating), String(r.rating_question), String(r.other), time(r.updated_at)];
    });
  } else fail_("BAD_INPUT", "Choose a file.");
  return { head: head, rows: rows };
}

// ---------- Report. The system counts; an AI chosen by the person writes the text from data without names. ----------
function reportLesson_(p, user) {
  var l = findLesson_(user, p.id, true), s = stateNow_(l);
  if (s !== "Report" && s !== "Done") fail_("CLOSED", "Start the report from the Manage page.");
  return l;
}
function savedReport_(l) { return rows_(l.box + "/Reports").filter(function (r) { return r.lesson_id === l.lesson_id; })[0]; }
// Names that are also common words are replaced only when they start with a capital letter.
var WORD_NAMES = ["hope", "peace", "grace", "joy", "love", "faith", "innocent", "patience", "happy", "happiness", "blessing", "wise", "bright", "prince", "king", "divine", "gift", "will", "mark", "honest", "clever", "fair", "rose", "queen", "may", "bless", "smart", "justice", "emerald", "pacific", "modest"];
// Gives label(userId) = "Teacher A" and clean(text), which takes names, emails and phone numbers out of a text.
function masker_(l, active) {
  var schools = {}, byId = {}, letters = {}, rules = [], parts = {}, typed = String(l.teacher_name || "");
  rows_("Schools").forEach(function (s) { if (s.school_id !== "" && String(s.box_id) === l.box) schools[s.school_id] = true; });
  rows_("Users").forEach(function (u) { if (u.user_id !== "" && (schools[u.school_id] || active[u.user_id])) byId[u.user_id] = String(u.name); });
  if (typed) { byId["typed"] = typed; active["typed"] = true; }
  Object.keys(byId).filter(function (id) { return active[id]; }).sort().forEach(function (id, i) { letters[id] = "Teacher " + (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + i % 26); });
  function rule(words, flags, to) {
    var body = words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("[\\s.\\-]+");
    rules.push([new RegExp("(?<![\\p{L}\\p{N}])" + body + "(?![\\p{L}\\p{N}])", flags + "u"), to]);
  }
  Object.keys(byId).sort(function (a, b) { return byId[b].length - byId[a].length; }).forEach(function (id) {
    var words = byId[id].split(/[\s.\-]+/).filter(Boolean), to = letters[id] || "a teacher";
    if (words.length > 1) rule(words, "gi", to);
    words.forEach(function (w) { var k = w.toLowerCase(); if (w.length > 2) parts[k] = parts[k] && parts[k] !== to ? "a teacher" : to; });
  });
  Object.keys(parts).forEach(function (k) {
    if (WORD_NAMES.indexOf(k) < 0) return rule([k], "gi", parts[k]);
    rule([k.charAt(0).toUpperCase() + k.slice(1)], "g", parts[k]); rule([k.toUpperCase()], "g", parts[k]);
  });
  return {
    label: function (id) { return letters[id] || "a teacher"; }, typed: typed ? "typed" : "",
    clean: function (text) {
      var t = String(text).replace(/[^\s@<>()]+@[^\s@<>()]+/g, "[email]").replace(/\+?\d[\d\s\-]{7,}\d/g, "[number]");
      rules.forEach(function (r) { t = t.replace(r[0], r[1]); });
      return t.replace(/(Teacher [A-Z]{1,2})(?:[\s.\-]+\1)+(?![A-Za-z])/g, "$1");
    }
  };
}
// scope "school": the texts of reflections from the lesson's school only. "all": from every school of the CPD.
// The person who makes the report chooses. The numbers of people always count everybody.
function getReport_(p, user) {
  var l = reportLesson_(p, user), box = l.box + "/", saved = savedReport_(l), people = {}, names = {}, active = {}, seen = {}, criteria = {};
  var scope = p.scope === "all" || p.scope === "school" ? p.scope : saved ? String(saved.scope) : atLeast_(user, "Admin") ? "all" : "school";
  rows_("Users").forEach(function (u) { people[u.user_id] = u; names[u.user_id] = String(u.name); });
  rows_("Criteria").filter(isActive_).forEach(function (c) { criteria[c.no] = { no: Number(c.no), name: String(c.short_name), good: 0, improvement: 0, focus: 0 }; });
  function here(sheet) { return rows_(box + sheet).filter(function (r) { return r.lesson_id === l.lesson_id; }); }
  function set(rows, key) { var s = {}; rows.forEach(function (r) { s[r[key]] = active[r[key]] = true; }); return Object.keys(s).length; }
  var all = here("Comments").filter(function (c) { return !isOff_(c.deleted); }), replies = here("Replies").filter(function (r) { return !isOff_(r.deleted); });
  var reflections = here("Reflections").filter(function (r) { var first = !seen[r.user]; seen[r.user] = true; return first; });
  var used = reflections.filter(function (r) { return scope === "all" || (people[r.user] && String(people[r.user].school_id) === String(l.school_id)); });
  var commented = set(all, "author"), joined = set(here("Attendance").filter(function (r) { return r.joined_at !== ""; }), "user"), reflected = set(reflections, "user");
  var participants = Object.keys(active).length, kinds = {}; // did at least one of the three
  Object.keys(active).forEach(function (id) { var k = category_(people[id]) || "Other"; kinds[k] = (kinds[k] || 0) + 1; });
  var questions = questions_(l), answers = answers_(l).filter(function (a) { return questions.some(function (q) { return q.gq_id === a.gq_id; }); });
  set(replies, "author"); set(answers, "answerer"); if (l.teacher_id !== "") active[l.teacher_id] = true;
  var mask = masker_(l, active), clean = mask.clean;
  all.forEach(function (c) { var k = criteria[c.criterion_no]; if (k) k[c.polarity === "Good" ? "good" : "improvement"]++; });
  used.forEach(function (r) { String(r.work_on).split(",").forEach(function (n) { if (criteria[n]) criteria[n].focus++; }); });
  var groups = {}; answers.forEach(function (a) { groups[a.group_no] = true; });
  var school = rows_("Schools").filter(function (s) { return String(s.school_id) === String(l.school_id); })[0];
  return {
    scope: scope, school: school ? String(school.name) : "", prompt: setting_("report_prompt"),
    counts: { participants: participants, categories: CATEGORIES.concat("Other").filter(function (k) { return kinds[k]; }).map(function (k) { return { name: k, n: kinds[k] }; }), commented: commented, comments: all.length, joined: joined, reflected: reflected, groups: Object.keys(groups).length, used: used.length, fromSchool: reflections.filter(function (r) { return people[r.user] && String(people[r.user].school_id) === String(l.school_id); }).length },
    criteria: Object.keys(criteria).map(function (k) { return criteria[k]; }),
    // An average of one or two people would show what a person chose.
    rating: used.length > 2 ? { question: setting_("rating_question"), average: Math.round(used.reduce(function (n, r) { return n + Number(r.rating); }, 0) / used.length * 10) / 10 } : null,
    data: {
      lesson: { theme: clean(l.theme), subject: String(l.subject), grade: String(l.grade_class), focus: clean(l.focus_point), aim: clean(l.aim), lesson_teacher: mask.label(l.teacher_id !== "" ? l.teacher_id : mask.typed) },
      criteria: Object.keys(criteria).map(function (k) { return { criterion: criteria[k].no, name: criteria[k].name }; }),
      comments: all.sort(function (a, b) { return a.video_time - b.video_time; }).map(function (c) {
        var s = Number(c.video_time) || 0, r = s % 60, v = { criterion: Number(c.criterion_no), type: c.polarity === "Good" ? "Good" : "Improvement", time: Math.floor(s / 60) + ":" + (r < 10 ? "0" : "") + r, text: clean(c.text), by: mask.label(c.author) };
        var back = replies.filter(function (x) { return x.parent_comment_id === c.comment_id; }).map(function (x) { return { text: clean(x.text), by: mask.label(x.author) }; });
        if (back.length) v.replies = back;
        return v;
      }),
      group_answers: questions.reduce(function (out, q) {
        return out.concat(answers.filter(function (a) { return a.gq_id === q.gq_id; }).sort(function (a, b) { return a.group_no - b.group_no; })
          .map(function (a) { return { question: clean(q.text), group: Number(a.group_no), answer: clean(a.text) }; }));
      }, []),
      // No "by" and a mixed order: comments show names in the app, so the same letter here would tell who wrote a reflection.
      reflections: used.map(function (r) {
        return { learned: clean(r.learned), will_try: clean(r.will_try), wants_to_work_on: String(r.work_on).split(",").filter(Boolean).map(Number), other: clean(r.other) };
      }).sort(function (a, b) { return hash_(JSON.stringify(a)) < hash_(JSON.stringify(b)) ? -1 : 1; })
    },
    saved: saved ? { rev: Number(saved.rev), scope: String(saved.scope), content: JSON.parse(String(saved.content)), by: names[saved.updated_by] || "Unknown", at: new Date(saved.updated_at).getTime() } : null
  };
}
function saveReport_(p, user) {
  var c = p.content || {}, now = new Date();
  function list(v) { return Array.isArray(v) ? v : []; }
  var clean = {
    criteria: list(c.criteria).slice(0, 20).map(function (x) { x = x || {}; return { no: Number(x.no) || 0, strengths: longText_(x.strengths, 1500), improvements: longText_(x.improvements, 1500) }; })
      .filter(function (x) { return (x.strengths || x.improvements) && rows_("Criteria").some(function (k) { return isActive_(k) && Number(k.no) === x.no; }); }),
    discussion: longText_(c.discussion, 3000), reflection: longText_(c.reflection, 3000),
    recommendations: list(c.recommendations).slice(0, 10).map(function (x) { return longText_(x, 600); }).filter(Boolean)
  };
  if (JSON.stringify(clean).length > 45000) fail_("BAD_INPUT", "The report is too long. Please shorten it.");
  return locked_(function () {
    var l = reportLesson_(p, user), sheet = l.box + "/Reports", old = savedReport_(l), rev = old ? Number(old.rev) : 0;
    if (Number(p.rev) !== rev) fail_("CONFLICT", "Another person changed this report. Copy your text, then reload the page.");
    var v = { rev: rev + 1, scope: p.scope === "all" ? "all" : "school", content: plain_(JSON.stringify(clean)), updated_by: user.user_id, updated_at: now };
    if (old) update_(sheet, old, v); else { v.lesson_id = l.lesson_id; v.created_by = user.user_id; v.created_at = now; append_(sheet, v); }
    return { rev: rev + 1, content: clean, at: now.getTime() };
  });
}

// ---------- Registration (Google Form). The form does not prove who owns an email: the login code does. ----------
var FORM = { email: "Email", again: "Type your email again", name: "Full name, as in your school records", school: "School", role: "Role you are applying for", category: "What best describes you?" };
var NO_CATEGORY = "Other staff"; // stays empty in the Users sheet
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
      if (isActive_(user) && !category_(user) && CATEGORIES.indexOf(a[FORM.category]) > -1) set_("Users", user, "category", a[FORM.category]); // only when it is empty
      if (isActive_(user) && wanted && !atLeast_(user, wanted)) set_("Users", user, "requested_role", wanted);
      return;
    }
    var school = rows_("Schools").filter(function (s) { return isActive_(s) && String(s.name) === String(a[FORM.school]); })[0];
    user = newParticipant_(email, a[FORM.name], school ? school.school_id : "", wanted, a[FORM.category]);
    isNew = true;
  });
  if (!isActive_(user)) return "NOT_ACTIVE";
  if (MailApp.getRemainingDailyQuota() < REGISTER_MAIL_RESERVE) return "MAIL_LIMIT"; // login codes come first
  sendRegistered_(user, isNew, wanted);
  return isNew ? "NEW" : "EXISTING";
}
function newParticipant_(email, name, schoolId, wanted, category) {
  var user = { user_id: newId_("U"), email: email, name: cleanName_(name), school_id: schoolId, role: ROLES[0], requested_role: wanted, status: "Active", created_at: new Date(), category: category_({ category: category }) };
  append_("Users", user);
  return user;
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
var books_ = {}, memo_ = {}; // each spreadsheet is opened, and each sheet read, once per call
function reset_() { books_ = {}; memo_ = {}; }
function prop_(key) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  if (!v) throw new Error("Run setup() first. Missing: " + key);
  return v;
}
function book_(boxId) { // no box: the admin data
  if (books_[boxId]) return books_[boxId];
  var id = prop_("ADMIN_SHEET_ID");
  if (boxId) {
    var box = rows_("Boxes").filter(function (b) { return String(b.box_id) === boxId; })[0];
    id = box && box.spreadsheet_id;
    if (!id) throw new Error("Run setup() first. No spreadsheet for box: " + boxId);
  }
  return books_[boxId] = SpreadsheetApp.openById(id);
}
function sheet_(name) {
  var at = name.split("/"), s = at.length > 1 ? book_(at[0]).getSheetByName(at[1]) : book_("").getSheetByName(name);
  if (!s) throw new Error("Missing sheet: " + name);
  return s;
}
function rows_(name) { // columns are found by their heading, so their order can change
  if (memo_[name]) return memo_[name].slice();
  var values = sheet_(name).getDataRange().getValues(), head = values.shift();
  memo_[name] = values.map(function (v, i) {
    var row = { _row: i + 2 };
    head.forEach(function (k, c) { row[k] = v[c]; });
    return row;
  });
  return memo_[name].slice();
}
function head_(sheet) { return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]; }
function append_(name, obj) {
  var s = sheet_(name);
  delete memo_[name];
  s.appendRow(head_(s).map(function (k) { return obj[k] === undefined ? "" : obj[k]; }));
}
function set_(name, row, key, value) {
  var s = sheet_(name), col = head_(s).indexOf(key);
  if (col < 0) throw new Error("Missing column: " + name + "." + key);
  delete memo_[name];
  s.getRange(row._row, col + 1).setValue(value);
}
function update_(name, row, changes) { // writes the whole row at once
  var s = sheet_(name), head = head_(s), range = s.getRange(row._row, 1, 1, head.length), now = range.getValues()[0];
  delete memo_[name];
  range.setValues([head.map(function (k, i) { return k in changes ? changes[k] : typeof now[i] === "string" ? plain_(now[i]) : now[i]; })]);
}
function removeRows_(name, test) {
  var s = sheet_(name);
  rows_(name).filter(test).reverse().forEach(function (r) { s.deleteRow(r._row); });
  delete memo_[name];
}
function setting_(key) {
  var row = rows_("Settings").filter(function (r) { return r.key === key; })[0];
  return row ? String(row.value) : "";
}
function locked_(run) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) fail_("BUSY", "The system is busy. Please try again.");
  memo_ = {}; // read again: another person may have changed the data while we waited
  try { var out = run(); SpreadsheetApp.flush(); return out; } finally { lock.releaseLock(); }
}

// ---------- First setup: run this once by hand. Running it again adds only what is missing. ----------
function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty("SECRET")) props.setProperty("SECRET", Utilities.getUuid() + Utilities.getUuid());
  var id = props.getProperty("ADMIN_SHEET_ID"), book = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create(APP_NAME + " - Admin data");
  if (!id) { props.setProperty("ADMIN_SHEET_ID", book.getId()); book.setSpreadsheetTimeZone(TIME_ZONE); }
  reset_();
  books_[""] = book;
  makeSheets_(book, SHEETS);

  choices_("Users", "role", ROLES);
  choices_("Users", "requested_role", ROLES);
  choices_("Users", "status", ["Active", "Stopped"]);
  choices_("Users", "category", CATEGORIES);
  choices_("Schools", "type", ["TTC", "DS"]);
  ["Schools", "Boxes", "Criteria"].forEach(function (n) { choices_(n, "status", ["Active", "Archived"]); });
  choicesFrom_("Users", "school_id", "Schools", "school_id");
  choicesFrom_("Schools", "box_id", "Boxes", "box_id");

  addSampleSchools_(props);
  sortBoxes_();
  makeBoxBooks_();
  if (!props.getProperty("FILES_FOLDER_ID")) props.setProperty("FILES_FOLDER_ID", DriveApp.createFolder(APP_NAME + " - Lesson plan files").getId());
  FIRST_SETTINGS.forEach(function (x) {
    if (!rows_("Settings").some(function (r) { return r.key === x[0]; })) append_("Settings", { key: x[0], value: x[1], note: x[2] });
  });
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
  setupTrigger_("backup", function (t) { return t.timeBased().everyDays(1).atHour(2).inTimezone(TIME_ZONE); });
  console.log("Registration form: " + formUrl);
  console.log("Setup is done. Open the admin data here: " + book.getUrl());
}
// A separate area for trying things out. Added once: if an Admin removes it later, it does not come back.
function addSampleSchools_(props) {
  var ids = rows_("Schools").map(function (s) { return String(s.school_id); }).filter(Boolean);
  if (!ids.length || props.getProperty("SAMPLE_ADDED")) return;
  [["SAM-TTC", "Sample TTC", "TTC"], ["SAM-DS", "Sample DS", "DS"]].forEach(function (s) {
    if (ids.indexOf(s[0]) < 0) append_("Schools", { school_id: s[0], name: s[1], type: s[2], status: "Active" });
  });
  props.setProperty("SAMPLE_ADDED", "yes");
}

// ---------- Backup: runs by itself every night. Copies every spreadsheet into a private folder and keeps the last 14 days. ----------
// Sheet by sheet: a copy of the whole admin file would also make a new registration form every night.
function backup() {
  reset_();
  var props = PropertiesService.getScriptProperties(), id = props.getProperty("BACKUP_FOLDER_ID"), day = today_();
  if (!id) { id = DriveApp.createFolder(APP_NAME + " - Backups").getId(); props.setProperty("BACKUP_FOLDER_ID", id); }
  var folder = DriveApp.getFolderById(id).createFolder(day), files = 0;
  try {
    [["", "Admin data"]].concat(rows_("Boxes").filter(function (b) { return b.box_id !== "" && b.spreadsheet_id !== ""; }).map(function (b) { return [String(b.box_id), "Box " + b.box_id]; })).forEach(function (x) {
      var copy = SpreadsheetApp.create(APP_NAME + " - " + x[1] + " - backup " + day);
      DriveApp.getFileById(copy.getId()).moveTo(folder);
      copy.setSpreadsheetTimeZone(TIME_ZONE);
      var empty = copy.getSheets()[0];
      empty.setName("(empty)");
      book_(x[0]).getSheets().forEach(function (s) { if (s.getName() !== "Sessions") s.copyTo(copy).setName(s.getName()); }); // logins are not needed
      copy.deleteSheet(empty);
      files++;
      console.log("Copied: " + x[1]);
    });
  } catch (e) { console.error("Backup stopped after " + files + " files: " + e.message); folder.setTrashed(true); throw e; } // Google tells the owner by email; the older copies stay
  // Only folders that this function made are removed, and only after a new copy is complete.
  var made = JSON.parse(props.getProperty("BACKUPS") || "[]"), old = made.filter(function (b) { return b.day === day; });
  made = made.filter(function (b) { return b.day !== day; }).concat({ day: day, id: folder.getId() });
  while (made.length > KEEP_BACKUPS) old.push(made.shift());
  props.setProperty("BACKUPS", JSON.stringify(made));
  old.forEach(function (b) { try { DriveApp.getFolderById(b.id).setTrashed(true); } catch (e) { console.log("Already removed: " + b.day); } });
  console.log("Backup is done: " + files + " files, " + made.length + " day(s) kept.");
}
function makeSheets_(book, sheets) {
  Object.keys(sheets).forEach(function (name) {
    var s = book.getSheetByName(name), head = sheets[name];
    if (s) { // an older sheet: add only the new columns, at the end
      var have = head_(s), add = head.filter(function (k) { return have.indexOf(k) < 0; });
      if (add.length) s.getRange(1, have.length + 1, 1, add.length).setValues([add]).setFontWeight("bold");
      return;
    }
    s = book.insertSheet(name);
    s.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight("bold");
    s.setFrozenRows(1);
  });
  var first = book.getSheetByName("Sheet1") || book.getSheetByName("シート1");
  if (first && first.getLastRow() === 0) book.deleteSheet(first);
}
function makeBoxBooks_() {
  rows_("Boxes").filter(isActive_).forEach(function (b) {
    if (b.box_id === "") return;
    var id = b.spreadsheet_id, book = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.create(APP_NAME + " - Box " + b.box_id);
    if (!id) { book.setSpreadsheetTimeZone(TIME_ZONE); set_("Boxes", b, "spreadsheet_id", book.getId()); }
    makeSheets_(book, BOX_SHEETS);
  });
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
  if (id) {
    updateSchoolChoices_();
    var made = FormApp.openById(id);
    if (!made.getItems().some(function (i) { return i.getTitle() === FORM.category; })) addCategoryItem_(made);
    if (made.getDescription() === FORM_NOTE) made.setDescription(FORM_NOTICE); // a text changed by hand stays
    return made.getPublishedUrl();
  }
  var form = FormApp.create(APP_NAME + ": register", true);
  form.setDescription(FORM_NOTICE)
    .setCollectEmail(false).setLimitOneResponsePerUser(false).setShowLinkToRespondAgain(false)
    .setConfirmationMessage("Thank you. We sent you an email. If it does not arrive in a few minutes, check the spam folder. If it is not there, your email address may have a mistake: please register again.");
  try { form.setRequireLogin(false); } catch (e) { console.log("Please check in the form settings that anyone with the link can respond."); }
  var isEmail = FormApp.createTextValidation().setHelpText("Enter an email address.").requireTextIsEmail().build();
  form.addTextItem().setTitle(FORM.email).setRequired(true).setValidation(isEmail);
  form.addTextItem().setTitle(FORM.again).setRequired(true).setValidation(isEmail);
  form.addTextItem().setTitle(FORM.name).setRequired(true);
  form.addListItem().setTitle(FORM.school).setChoiceValues(schoolNames_()).setRequired(true);
  form.addMultipleChoiceItem().setTitle(FORM.role).setChoiceValues(FORM_ROLES.map(function (r) { return r + (r === ROLES[0] ? "" : NEEDS_CHECK); })).setRequired(true);
  addCategoryItem_(form);
  props.setProperty("FORM_ID", form.getId());
  // Google keeps the raw answers in the form and in this sheet. Do not edit them.
  var before = book.getSheets().map(function (s) { return s.getSheetId(); });
  form.setDestination(FormApp.DestinationType.SPREADSHEET, book.getId());
  SpreadsheetApp.flush();
  books_[""] = SpreadsheetApp.openById(book.getId());
  books_[""].getSheets().forEach(function (s) { if (before.indexOf(s.getSheetId()) < 0) s.setName("FormResponses"); });
  return form.getPublishedUrl();
}
function addCategoryItem_(form) {
  form.addMultipleChoiceItem().setTitle(FORM.category).setChoiceValues(CATEGORIES.concat(NO_CATEGORY)).setRequired(true);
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
