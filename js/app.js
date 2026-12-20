// Ross Note for the tablet: the RossNotes folder (kept in step with the laptop
// by a sync app such as Drivesync), read and written in place.
import * as md from "./md.js?v=1.10.2";
import * as ed from "./editor.js?v=1.10.2";
import { Store, PICTURES } from "./store.js?v=1.10.2";
import * as spell from "./spell.js?v=1.10.2";
import * as TY from "./typing.js?v=1.10.2";
import { ProjectStore, DocxStore, MdFileStore, RtfStore, findProjectFiles, findProjects, FLAG_COLOURS, alsoScrivener } from "./project.js?v=1.10.2";

if (ED.project) alsoScrivener();
md.setTables(!!ED.project);       // RossDraft 1.8.0: tables shown and edited as Ross Writer's
export const VERSION = "1.10.2";      // (1.10.0: e-books to read and mark up, Save As, as RossDraft and RW-Draft)
import { ED } from "./edition.js?v=1.10.2";
// The version shown: RossDraft has its own number (built on V9 VERSION).
const SHOWN = ED.version ? ED.version + " · V9 " + VERSION : VERSION;
export const EDITION = ED.short;   // V9 or RossDraft (js/edition.js); V9 was V7-full until 1.9.2
const SAVE_AFTER_MS = 700;
const LONG_SIDE = 2000;
const SPACINGS = [["Single", 100], ["1.15", 115], ["1.5", 150], ["Double", 200]];

const $ = (id) => document.getElementById(id);
const S = {
  store: null, busy: Promise.resolve(),
  settings: loadSettings(), urls: new Map(), searching: "",
};

// ------------------------------------------------------------------ the two panes (one unless split)
const P = [0, 1].map((k) => {
  const el = $("pane" + k);
  const head = el.querySelector(".head");
  head.innerHTML = '<span class="hname"></span><button type="button" class="hcomments" hidden></button><span class="hwords"></span>';
  // the page and, beside it (or under it when the pane is narrow), the scene's comments
  const scroller = el.querySelector(".scroller");
  const pbody = document.createElement("div");
  pbody.className = "pbody";
  scroller.before(pbody);
  pbody.appendChild(scroller);
  const cpanel = document.createElement("aside");
  cpanel.className = "cpanel";
  cpanel.hidden = true;
  pbody.appendChild(cpanel);
  const hc = head.querySelector(".hcomments");
  hc.addEventListener("click", (e) => { e.preventDefault(); toggleComments(); });
  hc.addEventListener("mousedown", (e) => e.preventDefault());
  return { k, el, head, hname: head.firstChild, hcomments: hc, hwords: head.lastChild, scroller, cpanel,
    page: el.querySelector(".page"), note: null, dirty: false, timer: 0 };
});
let A = P[0];            // the pane you're working in
let page = A.page;       // its page
Object.defineProperty(S, "note", { get: () => A.note, set: (v) => { A.note = v; } });
const paneOf = (el) => P.find((p) => p.page === el || p.el.contains(el)) || A;

function setActive(p) {
  if (A === p) return;
  A = p;
  page = p.page;
  for (const q of P) q.el.classList.toggle("active", q === p);
  S.settings.active = p.k;
  saveSettings();
  renderTree();
  updateHead();
  if (ED.project && typeof renderOutline === "function") renderOutline();
}

// ------------------------------------------------------------------ settings
function loadSettings() {
  const d = { dark: false, size: 18, spacing: 100, paraGap: false, keepFull: false, side: 260, list: true,
    open: "", open2: "", expanded: [], split: "", ratio: 0.5, active: 0,
    // 1.9.0 (from 1.6.8): the new look
    toolbar: false, measure: "medium", font: "literata", focus: false, wordList: true, goal: 0, day: null, colours: {},
    classic: false, ui: 100, ink: "normal", rwlook: !!ED.rwlook,
    // 1.18.0: typing aids (as Ross Writer 8.15)
    // (in RossDraft and RW-Draft; Ross Note as it was)
    predict: !!ED.project, wrapSel: !!ED.project, closeBrackets: !!ED.project, wrapStraight: false, predictOwn: [], predictNever: [] };
  try { return Object.assign(d, JSON.parse(localStorage.getItem(ED.key) || "{}")); } catch (e) { return d; }
}
function saveSettings() { try { localStorage.setItem(ED.key, JSON.stringify(S.settings)); } catch (e) { /* private */ } }

// 1.9.21: what's drawn at the interface size is zoomed, so a pop-up's place is given in its own (zoomed) pixels
const UI_SIZES = [["Small", 90], ["Normal", 100], ["Large", 115], ["Larger", 130], ["Largest", 150]];
const INKS = [["Normal", "normal"], ["Darker", "dark"], ["Darkest", "darkest"]];
function uiz() { const v = +((S && S.settings && S.settings.ui) || 100); return Math.min(2, Math.max(0.8, v / 100)) || 1; }
function putAt(el, left, top) { const z = uiz(); el.style.left = left / z + "px"; el.style.top = top / z + "px"; }
function setUiSize(v) { S.settings.ui = v; saveSettings(); applyLook(); toast("Interface size " + v + "%", 1200); }
function setInk(v) { S.settings.ink = v; saveSettings(); applyLook(); }
// 1.9.22: a red text cursor (a browser can't make it thicker, but red is what stands out), as Ross Writer's
function setCaret(v) { S.settings.caret = v; saveSettings(); applyLook(); toast(v === "red" ? "Red text cursor" : "Normal text cursor", 1200); }
const MEASURES = { narrow: 32, medium: 38, wide: 46, full: 38 };
function applyLook() {
  if (typeof applyMenuSee === "function") applyMenuSee();
  const s = S.settings;
  document.documentElement.classList.toggle("dark", !!s.dark);
  document.body.classList.toggle("dark", !!s.dark);
  document.body.classList.toggle("gridlines", !!s.gridlines);     // (1.8.0) faint guides where a table has no lines
  $("app").classList.toggle("dark", !!s.dark);
  document.documentElement.style.setProperty("--size", s.size + "px");
  // 1.9.21: the interface size (menus, bars, the list, dialogs; the page keeps its own text size), and darker text
  document.documentElement.style.setProperty("--uiz", String(uiz()));
  document.body.classList.toggle("ink-dark", s.ink === "dark" || s.ink === "darkest");
  document.body.classList.toggle("ink-darkest", s.ink === "darkest");
  document.body.classList.toggle("caret-red", s.caret === "red");
  document.documentElement.style.setProperty("--lh", String(1.25 * s.spacing / 100));
  document.documentElement.style.setProperty("--gap", s.paraGap ? "10px" : "0px");
  document.documentElement.style.setProperty("--side", s.side + "px");
  document.documentElement.style.setProperty("--measure", (MEASURES[s.measure] || MEASURES.medium) + "em");
  document.body.classList.toggle("fullwidth", s.measure === "full");
  document.body.classList.toggle("classicfont", s.font === "classic");
  document.documentElement.style.setProperty("--pagefont", (PAGE_FONTS.find((f) => f[0] === s.font) || PAGE_FONTS[0])[2]);
  document.body.classList.toggle("focus", !!s.focus);
  document.body.classList.toggle("nowordlist", !s.wordList);
  document.body.classList.toggle("classic", !!s.classic);
  $("toolbar").hidden = !(s.toolbar || s.classic);       // the classic look has its toolbar
  $("b-cmd").hidden = !!s.classic;
  $("modes").textContent = s.focus ? "Focus" : "";
  document.querySelector('meta[name="theme-color"]').content = s.classic ? (s.dark ? "#1e2023" : "#1b523d") :
    (s.dark ? "#2F6296" : "#3B78B4");
  if (typeof applyRw === "function") applyRw();
  layout();
}

function layout() {
  const narrow = window.innerWidth < 720;
  $("app").classList.toggle("app-narrow", narrow);
  $("app").classList.toggle("list-off", narrow ? !S.sideOpenNarrow : !S.settings.list);
  const split = S.settings.split;
  const v = split === "v" || (split && narrow);            // narrow screens: always one above the other
  $("panes").classList.toggle("split", !!split);
  $("panes").classList.toggle("split-v", !!v);
  P[1].el.hidden = !split;
  $("pdiv").hidden = !split;
  const r = Math.max(0.15, Math.min(0.85, S.settings.ratio || 0.5));
  P[0].el.style.flex = split ? `${r} 1 0` : "";
  P[1].el.style.flex = split ? `${1 - r} 1 0` : "";
  for (const b of document.querySelectorAll("[data-cmd=splith],[data-cmd=splitv]")) {
    b.classList.toggle("on", split === (b.dataset.cmd === "splith" ? "h" : "v"));
  }
  if (typeof renderComments === "function") renderComments();
  if (ED.project && typeof renderOutline === "function" && OL.el) sizeOutline();
  if (ED.project && typeof sizeSpread === "function") sizeSpread();
}

// Ctrl+\ side by side, Ctrl+Shift+\ top and bottom; the same again goes back to one
async function setSplit(kind) {
  const s = S.settings;
  if (s.split === kind || !kind) {
    await flushSave();
    s.split = "";
    if (A === P[1]) {
      // the note you were working in stays
      const n = P[1].note;
      setActive(P[0]);
      if (n && n !== P[0].note) await openNote(n, P[0]);
    }
    P[1].note = null;
    P[1].page.textContent = "";
  } else {
    const was = s.split;
    s.split = kind;
    if (!was) {
      layout();
      const n = P[0].note;
      if (n) await openNote(n, P[1]);
    }
  }
  saveSettings();
  layout();
  updateHead();
}

// ------------------------------------------------------------------ places: RossNotes, or a Ross Writer project
// each keeps its own open notes and open branches in the list
function placeId(store) {
  if (store && (store.isDoc || store.isEpub)) return "doc:" + store.fileName;
  if (store && store.isProject) return "project:" + store.handle.name + "/" + store.fileName;
  return store && store.handle && typeof S.settings.firstNotes === "string" && store.handle.name !== S.settings.firstNotes ?
    "notes:" + store.handle.name : "notes";      // the first notes folder keeps the old "notes"
}
function enterPlace(store) {
  const s = S.settings;
  s.places = s.places || {};
  if (S.store || S.closed) {
    // leaving one place for another: this one's open notes kept, the other's taken up
    // (what's open in each pane now: a note renamed since it was opened has a new key)
    // (1.26.2) after Ctrl+W: kept when it was closed
    if (S.store) s.places[placeId(S.store)] = { open: P[0].note ? P[0].note.key() : s.open, open2: P[1].note ? P[1].note.key() : s.open2,
      expanded: s.expanded };
    S.closed = false;
    const p = s.places[placeId(store)];
    if (p) Object.assign(s, { open: p.open || "", open2: p.open2 || "", expanded: p.expanded || [] });
    else Object.assign(s, { open: "", open2: "", expanded: [] });
  }
  else if (!store.isDoc && !store.isProject && s.where && (s.where !== "notes" || (typeof s.notesName === "string" && store.handle &&
      s.notesName !== store.handle.name))) {
    // starting up after a session that ended in a project, a document or another notes folder: this one's own
    const p = s.places[placeId(store)] || {};
    Object.assign(s, { open: p.open || "", open2: p.open2 || "", expanded: p.expanded || [] });
  }
  s.where = store.isDoc || store.isEpub ? "doc" : store.isProject ? "project" : "notes";
  if (!store.isDoc && !store.isProject && store.handle) {
    if (typeof s.firstNotes !== "string") s.firstNotes = store.handle.name;
    s.notesName = store.handle.name;
  }
  // the last place's search results go with it
  if ($("results")) $("results").hidden = true;
  // what to offer to reopen (File ▸ Reopen …): Android asks again for each folder after a restart, so
  // V9 never reopens a project or a document by itself at the start; one tap does it
  if (store.isDoc || store.isEpub) s.lastDoc = { name: store.isEpub ? store.fileName : store.label || store.fileName };
  else if (store.isProject) s.lastProject = { name: store.label, file: store.fileName };
  saveSettings();
  if (typeof rememberPlace === "function") setTimeout(() => rememberPlace(store), 0);
}

// ------------------------------------------------------------------ the folder (kept between visits)
function idb() {
  return new Promise((ok, bad) => {
    const r = indexedDB.open(ED.key, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => bad(r.error);
  });
}
// tests only (?test=opfs): folders are kept in memory, as headless Chromium crashes reading a test-storage
// folder back out of IndexedDB (a folder you chose on the tablet is kept in IndexedDB as always)
const KV_TEST = /[?&]test=opfs/.test(location.search) ? new Map() : null;

// ------------------------------------------------------------------ 1.9.21: the device check's log
// What happened when you opened something, kept on the tablet (the last 120 steps), so a tablet that won't open
// folders or files (Honor's MagicOS) shows where it fails: Help ▸ Device Check….
const DIAG_KEY = ED.key + "-diag";
function diag(event, detail = "") {
  try {
    const l = JSON.parse(localStorage.getItem(DIAG_KEY) || "[]");
    l.push([Date.now(), event, String(detail == null ? "" : detail).slice(0, 400)]);
    localStorage.setItem(DIAG_KEY, JSON.stringify(l.slice(-120)));
  } catch (e) { /* not kept */ }
}
const diagErr = (e) => `${(e && e.name) || "Error"}: ${(e && e.message) || e}`;
let keepAsked = false;
// the pickers: what was asked, what came back (or why not)
for (const name of ["showDirectoryPicker", "showOpenFilePicker", "showSaveFilePicker"]) {
  const orig = window[name];
  if (typeof orig !== "function") continue;
  window[name] = async function (opts) {
    diag(name + " asked", JSON.stringify(opts || {}));
    try {
      const got = await orig.call(window, opts);
      diag(name + " gave", Array.isArray(got) ? got.map((h) => h.kind + " " + h.name).join(", ") : got.kind + " " + got.name);
      // 1.9.21: a folder came back: Chrome asked to keep what the app remembers (the folders), so the picker
      // is seldom needed again
      if (!keepAsked && navigator.storage && navigator.storage.persist) {
        keepAsked = true;
        navigator.storage.persist().then((ok) => diag("storage kept", ok ? "yes" : "no")).catch(() => {});
      }
      return got;
    } catch (e) { diag(name + " failed", diagErr(e)); throw e; }
  };
}
document.addEventListener("visibilitychange", () => diag("app " + document.visibilityState));
window.addEventListener("pagehide", (e) => diag("page closing", e.persisted ? "kept in memory" : "unloaded"));
window.addEventListener("pageshow", (e) => { if (e.persisted) diag("page back", "from memory"); });
document.addEventListener("freeze", () => diag("app frozen (by the system)"));
document.addEventListener("resume", () => diag("app resumed"));
window.addEventListener("error", (e) => diag("error", (e.message || "") + (e.filename ? " @" + e.filename.split("/").pop() + ":" + e.lineno : "")));
window.addEventListener("unhandledrejection", (e) => diag("error (async)", diagErr(e.reason)));
async function kvGet(k) {
  if (KV_TEST && KV_TEST.has(k)) return KV_TEST.get(k);
  const db = await idb();
  return new Promise((ok) => {
    const r = db.transaction("kv").objectStore("kv").get(k);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ok(undefined);
  });
}
async function kvSet(k, v) {
  if (KV_TEST && v && typeof v === "object") { KV_TEST.set(k, v); return; }
  if (KV_TEST && v == null) KV_TEST.delete(k);
  const db = await idb();
  return new Promise((ok) => {
    const t = db.transaction("kv", "readwrite");
    try { t.objectStore("kv").put(v, k); } catch (e) { diag("couldn't keep " + k, diagErr(e)); ok(); return; }
    t.oncomplete = () => ok();
    t.onerror = () => { diag("couldn't keep " + k, diagErr(t.error)); ok(); };
  });
}

// ------------------------------------------------------------------ "working on it": a bar along the top and a
// line saying what, for anything that takes a while (shown only if it takes more than a moment, so quick things
// don't flicker)
const busyJobs = [];
let busyTimer = 0;
// the bar's element: made here if the page hasn't got it (an older page kept by the browser, straight after
// an update, can come with this newer program)
function busyEl() {
  let el = $("busy");
  if (!el) {
    el = document.createElement("div");
    el.id = "busy";
    el.hidden = true;
    el.setAttribute("role", "status");
    document.body.appendChild(el);
  }
  if (!el.querySelector(".bar")) el.prepend(Object.assign(document.createElement("div"), { className: "bar" }));
  if (!el.querySelector(".txt")) el.appendChild(Object.assign(document.createElement("span"), { className: "txt" }));
  return el;
}
function busyShow() {
  const top = busyJobs[busyJobs.length - 1];
  const el = busyEl();
  if (!top) { clearTimeout(busyTimer); busyTimer = 0; el.hidden = true; document.documentElement.classList.remove("is-busy"); return; }
  el.querySelector(".txt").textContent = top.label;
  el.classList.toggle("quiet", !!top.quiet);
  if (!el.hidden) return;
  if (!busyTimer) {
    busyTimer = setTimeout(() => {
      busyTimer = 0;
      if (busyJobs.length) { el.hidden = false; document.documentElement.classList.add("is-busy"); }
    }, Math.min(...busyJobs.map((j) => j.after)));
  }
}
// busy("Reading…", async (say) => { ...; say("Reading… 12"); ... }, {after: ms, quiet: true for a small one})
async function busy(label, fn, opts = {}) {
  const job = { label, after: opts.after ?? 250, quiet: !!opts.quiet };
  busyJobs.push(job);
  busyShow();
  const say = (text) => { job.label = text; if (busyJobs[busyJobs.length - 1] === job) busyEl().querySelector(".txt").textContent = text; };
  try { return await fn(say); } finally {
    busyJobs.splice(busyJobs.indexOf(job), 1);
    busyShow();
  }
}
// lets the screen draw (a long run of work otherwise holds the bar and its words back)
const breathe = () => new Promise((ok) => setTimeout(ok, 0));

// one thing at a time with the folder
function queue(fn) {
  const p = S.busy.then(fn, fn);
  S.busy = p.catch((e) => { console.error(e); toast("Something went wrong: " + whatWentWrong(e), 15000); });
  return p;
}

// an error as a line you can read out: what, and where in Ross Note it happened
function whatWentWrong(e) {
  const msg = (e && e.message) || String(e);
  const at = ((e && e.stack) || "").split("\n").map((l) => l.trim())
    .filter((l) => /\.js/.test(l)).slice(0, 2)
    .map((l) => l.replace(/^at\s+/, "").replace(/https?:\/\/[^\s)]*\/js\//, "").replace(/\[\d.]+/, ""));
  return msg + (at.length ? "  [" + at.join(" ← ") + "]" : "") + "  (" + ED.name + " " + SHOWN + ")";
}
window.addEventListener("error", (ev) => { if (ev.error) toast("Something went wrong: " + whatWentWrong(ev.error), 15000); });
window.addEventListener("unhandledrejection", (ev) => toast("Something went wrong: " + whatWentWrong(ev.reason), 15000));

async function start() {
  try {
    const nav = performance.getEntriesByType("navigation")[0];
    diag("started", `${nav ? nav.type : "?"}${document.wasDiscarded ? ", after the system closed it" : ""}; last place: ${S.settings.where || "none"}`);
  } catch (e) { /* none */ }
  applyLook();
  const boot = busyEl();
  boot.hidden = true;
  boot.classList.remove("boot");
  if ("serviceWorker" in navigator && location.protocol !== "file:" && !location.search.includes("nosw")) {
    navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => {});
  }
  const test = new URLSearchParams(location.search).get("test");
  if (test === "opfs") return openRoot(await navigator.storage.getDirectory(), true);
  let handle = null;
  try { handle = await kvGet("root"); } catch (e) { /* none */ }
  // 1.9.2: where you were (a project, a document, or your notes), straight back if Android still lets
  // Ross Note in; otherwise one tap, on the start screen
  const where = S.settings.where;
  if (where === "project" || where === "doc") {
    let h = null, f = null;
    try { h = await kvGet(where === "doc" ? "docFile" : "project"); f = where === "doc" ? true : await kvGet("projectFile"); } catch (e) { h = null; }
    if (h && f) {
      let mode = "prompt";
      try { mode = h.queryPermission ? await h.queryPermission({ mode: "readwrite" }) : "granted"; } catch (e) { /* asked */ }
      if (mode === "granted") return where === "doc" ? openDocFile(h) : openProject(h, f);
      return showStart("again", handle, { where, h, f });
    }
  }
  if (ED.project) {
    // RossDraft 1.0.3: always the start screen (projects first), with "Carry on where I was" when there's a last place
    const dirH = handle && handle.kind === "directory" ? handle : null;
    let was = null;
    if (where === "notes" && dirH) was = { where: "notes", h: dirH };
    else if (where === "project" || where === "doc") {
      try {
        const h = await kvGet(where === "doc" ? "docFile" : "project");
        const f = where === "doc" ? true : await kvGet("projectFile");
        if (h && f) was = { where, h, f };
      } catch (e) { was = null; }
    }
    return showStart(dirH ? "again" : "first", dirH, was);
  }
  if (handle && handle.kind === "directory") {
    const mode = handle.queryPermission ? await handle.queryPermission({ mode: "readwrite" }) : "granted";
    if (mode === "granted") return openRoot(handle);
    return showStart("again", handle, { where: "notes", h: handle });
  }
  showStart(window.showDirectoryPicker ? "first" : "unsupported");
}

// 1.9.2: the start screen: Carry on where I was, Open my notes, Open a Ross Writer Project, Open a Word Document,
// Choose another folder (another set of notes, or the folder holding the projects). Each is one tap: Android
// lets a web app into a folder or a file only from a tap.
function showStart(kind, handle, was = null) {
  diag("start screen", kind + (was ? ", carry on: " + was.where : "") + (handle ? ", notes: " + handle.name : ""));
  if (rwOn() && kind !== "unsupported") { rwStart(kind, handle, was); return; }
  if ($("start").classList.contains("rwstart")) { $("start").classList.remove("rwstart", "over"); $("start").innerHTML = START_HTML; }
  $("start").hidden = false;
  // RossDraft 1.0, and Ross Note V9 1.9.21: the raised start screen (paper; midnight in dark mode), compact
  // buttons that sink when tapped.
  if (!$("start").classList.contains("raised")) {
    $("start").classList.add("raised");
    const up = () => $("start").querySelectorAll(".down").forEach(x => x.classList.remove("down"));
    $("start").addEventListener("pointerdown", e => { const b = e.target.closest("#start-buttons button"); if (b) b.classList.add("down"); });
    ["pointerup", "pointercancel"].forEach(t => window.addEventListener(t, up));
    $("start").addEventListener("pointerout", e => { const b = e.target.closest && e.target.closest(".down"); if (b && !b.contains(e.relatedTarget)) b.classList.remove("down"); });
  }
  $("start").querySelector("h1").textContent = ED.name;
  $("start").querySelector("h1").title = "Version " + SHOWN;
  const msg = $("start-msg"), btns = $("start-buttons"), note = $("start-note");
  btns.textContent = "";
  const button = (text, main, fn) => {
    const b = document.createElement("button");
    b.className = "big" + (main ? " main" : "");
    b.textContent = text;
    b.onclick = fn;
    btns.appendChild(b);
    return b;
  };
  if (kind === "unsupported") {
    msg.textContent = `This browser can't open a folder on this device. ${ED.name} needs Chrome or Edge (on Android, version 132 or later).`;
    note.textContent = "";
    return;
  }
  const into = async (h) => {
    let r = "denied";
    try { r = h.queryPermission && (await h.queryPermission({ mode: "readwrite" })) === "granted" ? "granted" : await h.requestPermission({ mode: "readwrite" }); } catch (e) { r = "denied"; }
    if (r !== "granted") toast(`Android didn't let ${ED.name} into “${h.name}”.`);
    return r === "granted";
  };
  if (was && was.h) {
    const name = was.where === "doc" ? (S.settings.lastDoc || {}).name || was.h.name :
      was.where === "project" ? (S.settings.lastProject || {}).name || was.h.name : was.h.name;
    msg.textContent = `Last: “${name}”${was.where === "project" ? " (a project)" : was.where === "doc" ? "" : " (your notes)"}.`;
    button("Carry on where I was", true, async () => {
      if (!await into(was.h)) return;
      if (was.where === "doc") openDocFile(was.h);
      else if (was.where === "project") openProject(was.h, was.f);
      else openRoot(was.h);
    });
  } else if (ED.project) {
    // RossDraft: projects first
    msg.textContent = "Open a Ross Writer project, a document, or your notes.";
    button("Open a Ross Writer Project…", true, chooseProject);
  } else if (kind === "first") {
    msg.textContent = "Choose your RossNotes folder: the one your sync app keeps in step with the laptop.";
    button("Choose the RossNotes folder…", true, chooseFolder);
  }
  if (handle && !(was && was.where === "notes")) button(`Open my notes (“${handle.name}”)`, false, async () => { if (await into(handle)) openRoot(handle); });
  else if (handle && !was) button("Open my notes", false, async () => { if (await into(handle)) openRoot(handle); });
  else if (ED.project) button("Choose the RossNotes folder…", false, chooseFolder);
  if (!(ED.project && !was)) button("Open a Ross Writer Project…", false, chooseProject);
  if (window.showOpenFilePicker || window.showDirectoryPicker) button(OPEN_DOC, false, chooseWordDoc);
  if (kind !== "first") button("Choose another folder…", false, chooseAnotherFolder);
  note.textContent = ED.project && !was ? "Edited in place, as Ross Writer on the laptop sees them." : kind === "first" ?
    "One Markdown file for each note, as on the laptop." : "Everything was saved as you typed.";
  const ver = document.createElement("span");
  ver.className = "ver";
  ver.textContent = "Version " + SHOWN;
  note.appendChild(document.createElement("br"));
  note.appendChild(ver);
  // 1.9.21: a way to the device check from here (a tablet that won't open folders never gets past this screen)
  const dc = document.createElement("button");
  dc.type = "button";
  dc.className = "devlink";
  dc.textContent = "Trouble opening? Device Check";
  dc.onclick = () => deviceCheck();
  note.appendChild(document.createElement("br"));
  note.appendChild(dc);
}

// ------------------------------------------------------------------ 1.9.2: more than one set of notes
// Any folder of Markdown notes can be opened as your notes; the last few are remembered (kv "noteFolders"),
// each keeping its own open notes and branches (places "notes:<folder>"). The one open is "my notes".
async function noteFolders() {
  let list = [];
  try { list = (await kvGet("noteFolders")) || []; } catch (e) { list = []; }
  return list.filter((h) => h && h.kind === "directory");
}
async function rememberNoteFolder(h) {
  let list = await noteFolders();
  const out = [h];
  for (const x of list) {
    let same = false;
    try { same = await x.isSameEntry(h); } catch (e) { same = x.name === h.name; }
    if (!same && out.length < 6) out.push(x);
  }
  try { await kvSet("noteFolders", out); } catch (e) { /* this visit only */ }
}

async function chooseAnotherFolder() {
  const list = await noteFolders();
  let cur = null;
  try { cur = S.notes ? S.notes.handle : await kvGet("root"); } catch (e) { cur = null; }
  const others = [];
  for (const h of list) {
    let same = false;
    try { same = cur ? await h.isSameEntry(cur) : false; } catch (e) { same = cur && h.name === cur.name; }
    if (!same) others.push(h);
  }
  const box = document.createElement("div");
  box.className = "choose";
  const p = document.createElement("p");
  p.textContent = "Which folder?";
  box.appendChild(p);
  const opts = [];
  const add = (label, value, on) => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="radio" name="fold" value="${opts.length}"${on ? " checked" : ""}> `;
    l.append(label);
    box.appendChild(l);
    opts.push(value);
  };
  others.forEach((h, k) => add(`Notes: “${h.name}”`, { kind: "notes", h }, k === 0));
  add("Another folder of notes…", { kind: "newnotes" }, !others.length);
  add("The folder holding my Ross Writer projects…", { kind: "projects" }, false);
  const v = await ask("Choose Another Folder", box, [["Open", "go", true]]);
  if (v !== "go") return;
  const o = opts[+box.querySelector("input:checked").value];
  if (o.kind === "projects") return chooseProjectsFolder();
  if (o.kind === "newnotes") return chooseFolder();
  let r = "denied";
  try { r = (await o.h.queryPermission({ mode: "readwrite" })) === "granted" ? "granted" : await o.h.requestPermission({ mode: "readwrite" }); } catch (e) { r = "denied"; }
  if (r !== "granted") { toast(`Android didn't let ${ED.name} into “${o.h.name}”.`); return; }
  try { await kvSet("root", o.h); } catch (e) { /* this visit only */ }
  await rememberNoteFolder(o.h);
  return openRoot(o.h);
}

async function chooseFolder() {
  try {
    pickStart("notes");
    let h;
    try { h = await window.showDirectoryPicker({ id: "rossnotes", mode: "readwrite" }); } finally { pickEnd(); }
    await kvSet("root", h);
    await rememberNoteFolder(h);
    openRoot(h);
  } catch (e) {
    if (e && e.name === "AbortError") pickedNothing("folder", chooseFolder);
    else toast("Couldn't open that folder: " + e.message);
  }
}

async function openRoot(handle, quiet) {
  diag("opening notes", handle && handle.name);
  $("start").hidden = true;
  await flushSave();
  const st = new Store(handle);
  st.onWrite = wordSoon;
  enterPlace(st);
  for (const p of P) { p.note = null; p.dirty = false; }
  S.store = st;
  S.notes = st;                 // your notes (the spelling dictionary lives in their folder)
  await busy("Reading your notes…", (say) => queue(async () => {
    S.store.onProgress = (n) => say(`Reading your notes… ${n}`);
    try { await S.store.scan(); } finally { S.store.onProgress = null; }
    if (!S.store.root.children.length) await makeWelcome();
  }), { after: 0 });
  dictTime = 0;
  if (spellMode() === "ross" && spell.ready()) readDictionary(true);
  if (S.settings.pop && S.settings.pop.open && PN.el.hidden) setTimeout(() => popShow(true), 300);
  fitScope();
  setTimeout(applySpellMode, 50);
  renderTree();
  layout();
  const n = S.store.find(S.settings.open) || S.store.root.children[0];
  if (S.settings.split) {
    const n2 = S.store.find(S.settings.open2) || n;
    if (n2) await openNote(n2, P[1]);
  }
  if (n) await openNote(n, P[0]);
  if (S.settings.split && S.settings.active === 1) setActive(P[1]);
  updateCount();
  restoreSpot();
  rememberNoteFolder(handle).catch(() => {});      // in the list of notes folders to switch between
  if (!quiet) setTimeout(lostPick, 400);
}


// ================================================================== RossDraft: the project panel
// Only in RossDraft (ED.project) and only in a Ross Writer project. Everything is kept where Ross Writer keeps it
// (8.6), so the laptop sees it: each entry's synopsis and notes in its node in the .rwproj ("synopsis",
// "notes"), Include in Compile ("include"), and in the .rwproj's "meta": status{id}, scene_targets{id},
// target, deadline (yyyy-mm-dd), days[7] (Monday first), day{date, start} (today's starting total).
const DRAFT_STATUSES = [["", "None"], ["draft", "Draft"], ["revised", "Revised"], ["final", "Final"]];
function draftOn() { return !!(ED.project && S.store && S.store.isProject && !S.store.isDoc); }   // a project (not a document opened by itself)
function pmeta() {
  if (!draftOn()) return {};
  const d = S.store.data;
  if (!d.meta || typeof d.meta !== "object") d.meta = {};
  return d.meta;
}
let projectSaveTimer = 0;
function saveProjectSoon(now) {
  clearTimeout(projectSaveTimer);
  const go = () => queue(() => S.store.saveProject()).catch((e) => toast("Couldn't save the project file: " + ((e && e.message) || e), 8000));
  if (now) return go();
  projectSaveTimer = setTimeout(go, 900);
}
function statusOf(n) { return (pmeta().status || {})[n.raw.id] || ""; }
function statusLabel(v) { const x = DRAFT_STATUSES.find(([k]) => k === v); return x ? x[1] : v; }
function setStatus(nodes, v) {
  const st = pmeta().status || (pmeta().status = {});
  for (const n of nodes) { if (v) st[n.raw.id] = v; else delete st[n.raw.id]; }
  saveProjectSoon(true);
  renderTree();
  renderComments();
}
function toggleInclude(n) {
  n = n || S.note;
  if (!n || !draftOn()) return;
  n.raw.include = n.raw.include === false;
  n.raw.modified = nowIsoLocal();
  saveProjectSoon(true);
  renderTree();
  renderComments();
  toast(n.raw.include ? `“${n.title()}” is in Compile.` : `“${n.title()}” is left out of Compile.`, 2000);
}
function nowIsoLocal() { return new Date().toISOString().replace(/\.\d+Z$/, "Z"); }
function statusChip(n) {
  const v = draftOn() && pmeta().show_status !== false ? statusOf(n) : "";
  if (!v) return null;
  const c = document.createElement("span");
  c.className = "stchip st-" + (["draft", "revised", "final"].includes(v) ? v : "own");
  c.textContent = statusLabel(v);
  return c;
}

// -- the project's words, today's, and how many a day to finish by the date (as Ross Writer's targets.py)
function projectWords() {
  if (!draftOn()) return 0;
  let t = 0;
  for (const n of S.store.all()) if (!n.raw.pdf) t += wordsOfNote(n);
  return t;
}
function writingDaysLeft(m) {
  if (!m.deadline) return null;
  const end = new Date(m.deadline + "T00:00:00");
  if (isNaN(end)) return null;
  const days = Array.isArray(m.days) && m.days.length === 7 ? m.days : [true, true, true, true, true, true, false];
  const d = new Date(); d.setHours(0, 0, 0, 0);
  let n = 0;
  while (d <= end) { if (days[(d.getDay() + 6) % 7]) n++; d.setDate(d.getDate() + 1); }
  return n;
}
function todayIso() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function targetFigures() {
  const m = pmeta();
  const target = +m.target || 0;
  if (!target) return null;
  const total = projectWords();
  if (!m.day || m.day.date !== todayIso()) { m.day = { date: todayIso(), start: total }; saveProjectSoon(); }
  const start = m.day.start;
  const left = writingDaysLeft(m);
  const perDay = left ? Math.ceil(Math.max(0, target - start) / left) : left === 0 ? Math.max(0, target - start) : null;
  return { total, target, perDay, today: Math.max(0, total - start), deadline: m.deadline || "" };
}
function niceDate(iso) {
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d)) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
}
function renderDraftHead() {
  let h = $("draft-head");
  if (!h) {
    h = document.createElement("div");
    h.id = "draft-head";
    h.addEventListener("click", targetsDialog);
    h.title = "Targets and Status…";
    $("tree").before(h);
  }
  const f = draftOn() ? targetFigures() : null;
  h.hidden = !f;
  if (!f) return;
  const fmt = (x) => x.toLocaleString("en-GB");
  h.innerHTML = "";
  const top = document.createElement("div");
  top.className = "dh-top";
  const b = document.createElement("b"); b.textContent = S.store.label;
  const by = document.createElement("span"); by.textContent = f.deadline ? "by " + niceDate(f.deadline) : "";
  top.append(b, by);
  const bar = document.createElement("div"); bar.className = "dh-bar";
  const fill = document.createElement("div"); fill.style.width = Math.min(100, Math.round(100 * f.total / f.target)) + "%";
  bar.appendChild(fill);
  const line = document.createElement("div"); line.className = "dh-line";
  line.textContent = `${fmt(f.total)} of ${fmt(f.target)}` + (f.total >= f.target ? " · target reached" : f.perDay != null ? ` · ${fmt(f.perDay)} a day to go` : "");
  const today = document.createElement("div"); today.className = "dh-line";
  today.textContent = f.perDay ? `Today: ${fmt(f.today)} of ${fmt(f.perDay)}` : `Today: ${fmt(f.today)}`;
  h.append(top, bar, line, today);
}

// ------------------------------------------------------------------ RossDraft 1.1: Compile (Ctrl+Alt+E)
// The ticked entries as one book (compile.js, as Ross Writer's Compile): Word, RTF, PDF or print, e-book.
// Its settings are the project's (the .rwproj's "compile", shared with Ross Writer); the book is saved into
// the project's folder as "<title> (compiled).<ext>" (PDF: the print view's "Save as PDF").
let CM = null;
async function compileModule() { return CM || (CM = await import("./compile.js?v=1.10.2")); }
function projectTitle() { return draftOn() ? (S.store.data.title || String(S.store.fileName || "Book").replace(/\.rwproj$/i, "")) : ""; }
const WORD_FONT = { literata: "Literata", classic: "Cambria", garamond: "EB Garamond", lora: "Lora", sourceserif: "Source Serif 4",
  inter: "Inter", courier: "Courier Prime" };

async function compileDialog() {
  if (!draftOn()) { toast("Compile is for a Ross Writer project: open one first."); return; }
  const C = await compileModule();
  await flushSave();
  const d = S.store.data;
  const o = Object.assign({}, C.DEFAULT_COMPILE, d.compile || {});
  if (!o.author) o.author = S.settings.commentAuthor || "";
  const nodes = S.store.all().filter((n) => !n.raw.pdf);
  const box = document.createElement("div");
  box.className = "compile";
  const row = (n) => `<label class="cmp-row" style="padding-left:${6 + 18 * n.ancestors().length}px"><input type="checkbox" data-k="${escapeHtml(n.key())}"` +
    `${(S.store.compileTicked ? S.store.compileTicked(n) : n.raw.include !== false) ? " checked" : ""}> ${escapeHtml(n.title())}</label>`;
  const breaks = ["* * *", "#", "~", "* * * *"];
  box.innerHTML = `<div class="cmp-what"><div class="cmp-head">What goes in <span class="cmp-n"></span>
      <button type="button" data-all="1">All</button><button type="button" data-all="0">None</button>
      <button type="button" data-all="inc">As ticked in the list</button></div>
    <div class="cmp-list">${nodes.map(row).join("")}</div></div>
    <div class="cmp-opts">
    <label><input type="checkbox" class="o-head"${o.headings ? " checked" : ""}> Titles of chapters and scenes as headings</label>
    <label><input type="checkbox" class="o-page"${o.chapter_page ? " checked" : ""}> Each top-level chapter starts on a new page</label>
    <label class="o-sb">Between scenes without titles <input class="o-break" list="cmp-breaks" value="${escapeHtml(o.scene_break || "")}" placeholder="(nothing)">
      <datalist id="cmp-breaks">${breaks.map((b) => `<option value="${escapeHtml(b)}">`).join("")}</datalist></label>
    <label><input type="checkbox" class="o-com"${o.comments ? " checked" : ""}> Keep the comments (Word)</label>
    <div class="cmp-lay">${Object.entries(C.LAYOUTS).map(([k, v]) => `<label><input type="radio" name="cmp-layout" value="${k}"${o.layout === k ? " checked" : ""}>` +
      ` <b>${v.label}</b> <small>${escapeHtml(v.what)}</small></label>`).join("")}</div>
    <label><input type="checkbox" class="o-tp"${o.title_page ? " checked" : ""}> A title page, with the title, <span class="o-wc"></span> and your name:</label>
    <label class="o-au">Your name <input class="o-author" value="${escapeHtml(o.author)}" placeholder="as on the cover"></label>
    </div>
    <p class="muted">Saved in the project's folder as “${escapeHtml(projectTitle())} (compiled)”. The settings are the project's: Ross Writer on the laptop uses them too.</p>`;
  const ticks = () => [...box.querySelectorAll(".cmp-list input")];
  const count = () => {
    const on = ticks().filter((x) => x.checked);
    const words = on.reduce((t, x) => { const n = S.store.find(x.dataset.k); return t + (n ? wordsOfNote(n) : 0); }, 0);
    box.querySelector(".cmp-n").textContent = `· ${on.length} of ${ticks().length}, ${words.toLocaleString("en")} words`;
    box.querySelector(".o-wc").textContent = aboutWords(words);
  };
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-all]");
    if (!b) return;
    for (const x of ticks()) { const n = S.store.find(x.dataset.k); x.checked = b.dataset.all === "inc" ? !!n && (S.store.compileTicked ? S.store.compileTicked(n) : n.raw.include !== false) : b.dataset.all === "1"; }
    count();
  });
  box.addEventListener("change", count);
  count();
  const v = await ask("Compile", box, [["Word…", "docx", true], ["RTF…", "rtf"], ["PDF or Print…", "print"], ["E-book…", "epub"]]);
  if (!v) return;
  const opts = {
    headings: box.querySelector(".o-head").checked, chapter_page: box.querySelector(".o-page").checked,
    scene_break: box.querySelector(".o-break").value.trim(), comments: box.querySelector(".o-com").checked,
    layout: (box.querySelector('input[name="cmp-layout"]:checked') || { value: "own" }).value,
    title_page: box.querySelector(".o-tp").checked, author: box.querySelector(".o-author").value.trim(),
  };
  d.compile = Object.assign({}, d.compile || {}, opts);
  saveProjectSoon();
  const chosen = ticks().filter((x) => x.checked).map((x) => S.store.find(x.dataset.k)).filter(Boolean);
  if (!chosen.length) { dialog("Compile", "Nothing is ticked."); return; }
  return compileBook(v, chosen, d.compile);
}

function aboutWords(n) {
  const r = n >= 10000 ? Math.round(n / 1000) * 1000 : n >= 1000 ? Math.round(n / 100) * 100 : n;
  return `about ${r.toLocaleString("en")} words`;
}

// the book's lines from the chosen entries (in the list's order)
async function compileLines(chosen, o) {
  const C = await compileModule();
  const W = await wordModule();
  const order = new Map(S.store.all().map((n, i) => [n, i]));
  const nodes = chosen.slice().sort((a, b) => order.get(a) - order.get(b));
  const missing = [];
  const entries = [];
  let words = 0;
  for (const n of nodes) {
    if (n.raw.pdf) continue;
    const text = await queue(() => S.store.read(n));
    if (n.readOnly && n.readOnly.some((w) => /not on this device|couldn't read/.test(w))) { missing.push(n.title()); continue; }
    const nl = md.finalLines(md.parse(text)).slice(1);
    entries.push({ title: n.title(), depth: n.ancestors().length, hasChildren: n.children.length > 0, lines: W.fromNoteLines(nl),
      comments: n.comments || [], notes: n.fnotes || null });
    words += wordsOfNote(n);
  }
  const title = projectTitle();
  // the scenes' footnotes and endnotes, numbered through the book
  const rn = C.renumberNotes(entries);
  rn.lines.forEach((l, i) => { entries[i].lines = l; });
  const lines = C.markIndents(C.bookLines(entries, Object.assign({}, o, { title, words: aboutWords(words) })));
  return { lines, entries, missing, title, words, notes: rn.notes };
}

async function compileBook(kind, chosen, o) {
  const C = await compileModule();
  const got = await busy("Gathering the book…", () => compileLines(chosen, o), { after: 0 });
  if (got.missing.length) {
    dialog("Compile", `These entries' Word files aren't on this device yet (your sync app may still be copying them), ` +
      `so the book would be missing them:\n\n${got.missing.map((t) => "• " + t).join("\n")}\n\nTry again once they're here, or untick them.`);
    return null;
  }
  const { lines, title, entries, notes } = got;
  const bytes = (img) => S.store.pictureBytes(img);
  const surname = (o.author || "").trim().split(/\s+/).pop() || "";
  const shortTitle = title.toUpperCase().slice(0, 40);
  const pageFont = WORD_FONT[S.settings.font] || "Literata";
  if (kind === "print") return compilePrint(lines, o, title, surname, shortTitle, notes);
  let blob, ext;
  if (kind === "docx") {
    const W = await wordModule();
    ext = "docx";
    blob = await busy("Making the Word document…", async () => {
      if (o.layout === "manuscript") {
        return W.writeDocx(lines, bytes, title, "Times New Roman", { notes, size: 24, line: 480, indent: 720, margins: 1440,
          header: surname ? `${surname} / ${shortTitle} / ` : `${shortTitle} / `, titlePage: !!o.title_page, headingsPlain: true });
      }
      if (o.layout === "reading") {
        return W.writeDocx(lines, bytes, title, pageFont, { notes, size: 23, line: 312, indent: 340, justify: true, footer: "page",
          titlePage: !!o.title_page });
      }
      // the project's own look: its first entry's Word file's styles and page (as Ross Writer's Compile)
      let tpl = null;
      for (const e of chosen) { const sc = S.store.scenes && S.store.scenes.get(e.raw.id); if (sc && sc.files && !sc.readOnly) { tpl = sc; break; } }
      if (!tpl) tpl = await S.store.findTemplate();
      if (tpl && tpl.files) {
        const { patchDocx } = await import("./wordpatch.js?v=1.10.2");
        return patchDocx(tpl.files, tpl.lines, tpl.sigs, lines, bytes, notes, true);
      }
      return W.writeDocx(lines, bytes, title, "Cambria", { notes, footer: "page", titlePage: !!o.title_page });
    }, { after: 0 });
    if (o.comments && entries.some((e) => e.comments.length)) {
      const { exportComments } = await import("./wordpatch.js?v=1.10.2");
      blob = await busy("Putting the comments in…", async () => exportComments(await blob.arrayBuffer(),
        entries.map((e) => ({ title: e.title, comments: e.comments }))), { after: 0 });
    }
  } else if (kind === "rtf") {
    const R = await import("./rtf.js?v=1.10.2");
    ext = "rtf";
    const out = await busy("Making the RTF document…", () => {
      if (o.layout === "manuscript") return R.writeRtf(lines, { notes, title, pictureBytes: bytes, indent: 720, headingsPlain: true,
        look: { font: "Times New Roman", fs: 24, sl: 480, slmult: 1, margl: 1440, margr: 1440, margt: 1440, margb: 1440 },
        header: surname ? `${surname} / ${shortTitle} / ` : `${shortTitle} / `, titlePage: !!o.title_page });
      if (o.layout === "reading") return R.writeRtf(lines, { notes, title, pictureBytes: bytes, indent: 340, justify: true, footer: "page",
        look: { font: pageFont, fs: 23, sl: 312, slmult: 1 }, titlePage: !!o.title_page });
      return R.writeRtf(lines, { notes, title, pictureBytes: bytes, indent: 0, footer: "page", titlePage: !!o.title_page,
        look: { font: "Cambria", fs: 24, sl: 276, slmult: 1 } });
    }, { after: 0 });
    blob = new Blob([out], { type: "application/rtf" });
  } else if (kind === "epub") {
    ext = "epub";
    const d = S.store.data;
    if (!d.compile.epub_id) { d.compile.epub_id = "urn:uuid:" + (crypto.randomUUID ? crypto.randomUUID() : Date.now()); saveProjectSoon(); }
    blob = await busy("Making the e-book…", () => C.epubBlob(lines, { notes, title, author: o.author, title_page: true,
      identifier: d.compile.epub_id }, bytes), { after: 0 });
  }
  const name = md.safeName(title) + " (compiled)." + ext;
  try {
    await queue(async () => {
      const h = await S.store.handle.getFileHandle(name, { create: true });
      const w = await h.createWritable();
      await w.write(blob);
      await w.close();
    });
  } catch (e) {
    // not into the folder (no permission to write there): saved wherever you choose instead
    const saved = await saveFile(blob, name, { docx: "Word document", rtf: "Rich Text Format (RTF)", epub: "E-book (EPUB)" }[ext], "." + ext, blob.type);
    if (saved) toast("Saved " + saved);
    return saved;
  }
  const file = new File([blob], name, { type: blob.type });
  const p = document.createElement("div");
  p.textContent = `“${name}” is in the project's folder (${got.entries.length} entr${got.entries.length === 1 ? "y" : "ies"}, ${got.words.toLocaleString("en")} words).`;
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  const v = await ask("Compiled", p, canShare ? [["Share…", "share"], ["OK", "ok", true]] : [["OK", "ok", true]]);
  if (v === "share") { try { await navigator.share({ files: [file], title }); } catch (e) { /* not shared */ } }
  return name;
}

// PDF or print: the book laid out in the print view, the browser's print (and its "Save as PDF")
async function compilePrint(lines, o, title, surname, shortTitle, notes = null) {
  const C = await compileModule();
  const urls = new Map();
  for (const ln of lines) for (const r of ln.runs || []) {
    if (!r.img || urls.has(r.img)) continue;
    try {
      const b = await S.store.pictureBytes(r.img);
      if (b) urls.set(r.img, URL.createObjectURL(new Blob([b])));
    } catch (e) { /* left out */ }
  }
  const font = (PAGE_FONTS.find((f) => f[0] === S.settings.font) || PAGE_FONTS[0])[2];
  const { html, css } = C.printHtml(lines, o.layout, { notes, header: surname ? `${surname} / ${shortTitle}` : shortTitle, font,
    titlePage: !!o.title_page, pictureUrl: (img) => urls.get(img) });
  const doc = $("printdoc");
  doc.innerHTML = html;
  doc.classList.add("book");
  const st = document.createElement("style");
  st.id = "book-css";
  st.textContent = "@media print {" + css.replace(/@page[^{]*\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, "") + "}\n" +
    (css.match(/@page[^{]*\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g) || []).join("\n");
  document.head.appendChild(st);
  await Promise.all([...doc.querySelectorAll("img")].map((i) => (i.decode ? i.decode().catch(() => {}) : null)));
  try { await document.fonts.ready; } catch (e) { /* as they are */ }
  document.body.classList.add("print-joined");
  const old = document.title;
  document.title = title;
  const after = () => {
    document.body.classList.remove("print-joined");
    document.title = old;
    doc.textContent = "";
    doc.classList.remove("book");
    st.remove();
    for (const u of urls.values()) URL.revokeObjectURL(u);
    window.removeEventListener("afterprint", after);
  };
  window.addEventListener("afterprint", after);
  if (!window.RN_NOPRINT) window.print();
  return title;
}

// -- Targets and Status… (as Ross Writer's dialog)
async function targetsDialog() {
  if (!draftOn()) return;
  const m = pmeta(), n = S.note;
  const box = document.createElement("div");
  box.className = "targets";
  const days = Array.isArray(m.days) && m.days.length === 7 ? m.days : [true, true, true, true, true, true, false];
  const dn = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  box.innerHTML = `<fieldset><legend>The project</legend>
    <label>Words <input id="tg-target" type="number" min="0" step="1000" value="${+m.target || ""}" placeholder="no target"></label>
    <label>By <input id="tg-date" type="date" value="${m.deadline || ""}"></label>
    <div class="tg-days">Writing days: ${dn.map((d, i) => `<label><input type="checkbox" data-d="${i}"${days[i] ? " checked" : ""}> ${d}</label>`).join(" ")}</div>
    <div id="tg-sum" class="tg-sum"></div></fieldset>` +
    (n ? `<fieldset><legend>This entry · ${escapeHtml(n.title())}</legend>
    <label>Words <input id="tg-scene" type="number" min="0" step="250" value="${+((m.scene_targets || {})[n.raw.id]) || ""}" placeholder="no target"></label>
    <label>Status <input id="tg-status" list="tg-statuses" value="${escapeHtml(statusLabel(statusOf(n)) === "None" ? "" : statusLabel(statusOf(n)))}" placeholder="None">
    <datalist id="tg-statuses">${DRAFT_STATUSES.slice(1).map(([, l]) => `<option value="${l}">`).join("")}</datalist></label>
    <label class="tg-inc"><input id="tg-include" type="checkbox"${n.raw.include !== false ? " checked" : ""}> Include in Compile</label></fieldset>` : "") +
    `<label class="tg-inc"><input id="tg-show" type="checkbox"${m.show_status !== false ? " checked" : ""}> Show the status in the list</label>
    <p class="muted">Kept in the project file, so Ross Writer on the laptop sees it too.</p>`;
  const sum = () => {
    const t = +box.querySelector("#tg-target").value || 0, el = box.querySelector("#tg-sum");
    if (!t) { el.textContent = ""; return; }
    const tot = projectWords();
    const mm = { deadline: box.querySelector("#tg-date").value, days: [...box.querySelectorAll("[data-d]")].map((c) => c.checked) };
    const left = writingDaysLeft(mm);
    el.textContent = `${tot.toLocaleString("en-GB")} written · ${Math.max(0, t - tot).toLocaleString("en-GB")} to go` +
      (left ? ` · ${Math.ceil(Math.max(0, t - tot) / left).toLocaleString("en-GB")} a day on your writing days to finish on time` :
        left === 0 ? " · the date has passed, or there are no writing days before it" : "");
  };
  box.addEventListener("input", sum);
  sum();
  const v = await ask("Targets and Status", box, [["OK", "ok", true]]);
  if (v !== "ok") return;
  const t = +box.querySelector("#tg-target").value || 0;
  if (t && !m.target) delete m.day;
  if (t) m.target = t; else delete m.target;
  const dl = box.querySelector("#tg-date").value;
  if (dl) m.deadline = dl; else delete m.deadline;
  m.days = [...box.querySelectorAll("[data-d]")].map((c) => c.checked);
  m.show_status = box.querySelector("#tg-show").checked;
  if (n) {
    const st = m.scene_targets || (m.scene_targets = {});
    const sv = +box.querySelector("#tg-scene").value || 0;
    if (sv) st[n.raw.id] = sv; else delete st[n.raw.id];
    const typed = box.querySelector("#tg-status").value.trim();
    const known = DRAFT_STATUSES.find(([, l]) => l.toLowerCase() === typed.toLowerCase());
    const v2 = known ? known[0] : typed;
    const sm = m.status || (m.status = {});
    if (v2) sm[n.raw.id] = v2; else delete sm[n.raw.id];
    n.raw.include = box.querySelector("#tg-include").checked;
  }
  saveProjectSoon(true);
  renderTree();
  renderDraftHead();
  renderComments();
  updateCount();
}
function escapeHtml(t) { return String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }

// -- the side panel's Synopsis and Notes tab (beside Comments), for the entry the caret is in
function inspectorOn(p) { return draftOn() && !S.store.isEpub && !!p.note && !p.el.hidden; }
// RossDraft 1.2: the Footnotes tab, for a scene (or a Word document) of the page, not a page of several
function fnOn(p) { return ED.project && !!p.note && !!p.note.fnotes && !p.joined && !p.el.hidden; }
function inspectedNote(p) {
  if (!p.joined) return p.note;
  // on a page of several: the part the caret is in
  const sel = window.getSelection();
  const n0 = sel.rangeCount ? sel.anchorNode : null;
  if (!n0 || !p.page.contains(n0)) return p.inspected && p.joined.includes(p.inspected) ? p.inspected : p.note;
  let el = n0.nodeType === 1 ? n0 : n0.parentNode;
  while (el && el.parentNode !== p.page) el = el.parentNode;
  let k = 0;
  for (let c = el; c; c = c.previousElementSibling) if (c.classList && c.classList.contains("jdiv")) k++;
  return p.joined[k] || p.note;
}
const shownInspector = new WeakMap();
function renderInspector(p, tabs) {
  const n = inspectedNote(p);
  p.inspected = n;
  const key = n.raw.id + "|" + statusOf(n) + "|" + (n.raw.include !== false) + "|" + ((pmeta().scene_targets || {})[n.raw.id] || "") + "|" + (p.note.comments || []).length;
  if (shownInspector.get(p.cpanel) === key && p.cpanel.querySelector(".insp")) return;
  shownInspector.set(p.cpanel, key);
  shownComments.delete(p.cpanel);
  p.cpanel.textContent = "";
  p.cpanel.appendChild(tabs);
  const w = document.createElement("div");
  w.className = "insp";
  const title = document.createElement("div");
  title.className = "insp-title";
  title.textContent = n.title();
  w.appendChild(title);
  // status, compile, the entry's target
  const row = document.createElement("div");
  row.className = "insp-row";
  const sel = document.createElement("select");
  sel.title = "Status";
  const cur = statusOf(n);
  for (const [k, l] of DRAFT_STATUSES) { const o = document.createElement("option"); o.value = k; o.textContent = k ? l : "No status"; sel.appendChild(o); }
  if (cur && !DRAFT_STATUSES.some(([k]) => k === cur)) { const o = document.createElement("option"); o.value = cur; o.textContent = cur; sel.appendChild(o); }
  sel.value = cur;
  sel.onchange = () => setStatus([n], sel.value);
  const inc = document.createElement("label");
  inc.className = "insp-inc";
  inc.innerHTML = `<input type="checkbox"${n.raw.include !== false ? " checked" : ""}> In Compile`;
  inc.querySelector("input").onchange = () => toggleInclude(n);
  row.append(sel, inc);
  const tw = (pmeta().scene_targets || {})[n.raw.id];
  if (tw) {
    const t = document.createElement("span");
    t.className = "insp-target";
    t.textContent = `${wordsOfNote(n).toLocaleString("en-GB")} of ${(+tw).toLocaleString("en-GB")} words`;
    row.appendChild(t);
  }
  w.appendChild(row);
  const field = (label, prop, rows, hint) => {
    const l = document.createElement("label");
    l.className = "insp-label";
    l.textContent = label;
    const ta = document.createElement("textarea");
    ta.rows = rows;
    ta.placeholder = hint;
    ta.spellcheck = true;
    ta.value = n.raw[prop] || "";
    ta.className = "insp-" + prop;
    ta.addEventListener("input", () => {
      if (ta.value.trim()) n.raw[prop] = ta.value; else delete n.raw[prop];
      n.raw.modified = nowIsoLocal();
      saveProjectSoon();
      if (prop === "synopsis") { const r = $("tree").querySelector(`.row[data-key="${CSS.escape(n.key())}"]`); if (r) r.title = ta.value || n.title(); }
    });
    ta.addEventListener("blur", () => saveProjectSoon(true));
    w.append(l, ta);
  };
  field("Synopsis", "synopsis", 4, "What happens here, in a line or two (Scrivener's index card)");
  field("Notes", "notes", 10, "Notes for this entry: research, reminders, what to fix");
  p.cpanel.appendChild(w);
}
function panelTabs(p, cs) {
  const top = document.createElement("div");
  top.className = "ctop ptabs";
  const tab = (label, v) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ptab" + ((S.settings.ptab || "notes") === v ? " on" : "");
    b.textContent = label;
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.onclick = () => { S.settings.ptab = v; saveSettings(); shownComments.delete(p.cpanel); shownInspector.delete(p.cpanel); shownFootnotes.delete(p.cpanel); renderComments(); };
    top.appendChild(b);
  };
  // (three tabs: shorter names, so they fit side by side)
  const rw = rwOn();
  const three = (inspectorOn(p) && fnOn(p)) || rw;
  if (rw) tab(cs.length ? `Comments ${cs.length}` : "Comments", "comments");
  if (inspectorOn(p)) tab(three ? "Synopsis" : "Synopsis & Notes", "notes");
  if (!rw) tab(cs.length ? `Comments${three ? " " : " · "}${cs.length}` : "Comments", "comments");
  if (fnOn(p)) { const nf = p.page.querySelectorAll("sup.fnref").length; tab(nf ? `Footnotes${three ? " " : " · "}${nf}` : "Footnotes", "footnotes"); }
  rwChangesTab(p, cs, tab);
  const x = document.createElement("button");
  x.type = "button";
  x.className = "pclose";
  x.textContent = "✕";
  x.title = "Hide the panel";
  x.onclick = toggleComments;
  top.appendChild(x);
  return top;
}
// -- the Footnotes tab (as Ross Writer's Notes tab): each note in the order of the page, its number, its words
// to edit; Footnote and Endnote put a new one at the caret (Ctrl+Alt+F, Ctrl+Alt+D, as Ross Writer)
const shownFootnotes = new WeakMap();
function renderFootnotes(p, tabs) {
  const marks = [...p.page.querySelectorAll("sup.fnref")];
  const labels = ed.numberNotes(p.page);
  const key = marks.map((m) => m.dataset.k).join(",");
  if (shownFootnotes.get(p.cpanel) === key && p.cpanel.querySelector(".fnl")) return;
  shownFootnotes.set(p.cpanel, key);
  shownComments.delete(p.cpanel);
  shownInspector.delete(p.cpanel);
  p.cpanel.textContent = "";
  p.cpanel.appendChild(tabs);
  const w = document.createElement("div");
  w.className = "fnl";
  const row = document.createElement("div");
  row.className = "fn-add";
  const ro = !!p.note.readOnly;
  for (const [label, kind, keys] of [["Footnote", "footnote", "Ctrl+Alt+F"], ["Endnote", "endnote", "Ctrl+Alt+D"]]) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "+ " + label;
    b.title = `A new ${kind} at the caret (${keys})`;
    b.disabled = ro;
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.onclick = () => insertNote(kind, p);
    row.appendChild(b);
  }
  w.appendChild(row);
  if (!marks.length) {
    const e = document.createElement("p");
    e.className = "fn-empty";
    e.textContent = ro ? "No notes." : "No notes yet. Put the caret where the note's number should go, then + Footnote or + Endnote.";
    w.appendChild(e);
  }
  for (const m of marks) {
    const k = m.dataset.k;
    const it = document.createElement("div");
    it.className = "fn-item";
    it.dataset.k = k;
    const head = document.createElement("div");
    head.className = "fn-head";
    const lab = document.createElement("b");
    lab.textContent = (k[0] === "e" ? "Endnote " : "Footnote ") + (labels.get(k) || "");
    const go = document.createElement("button");
    go.type = "button";
    go.textContent = "Show";
    go.title = "Its place in the text";
    go.onclick = () => { m.scrollIntoView({ block: "center" }); m.classList.add("flash"); setTimeout(() => m.classList.remove("flash"), 1200); };
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "Delete";
    del.disabled = ro;
    del.onclick = () => { m.remove(); changed(p); shownFootnotes.delete(p.cpanel); renderComments(); toast("Note deleted (Ctrl+Z on the page brings back its number; its words are kept until you leave the scene)."); };
    head.append(lab, go, del);
    const ta = document.createElement("textarea");
    ta.rows = 3;
    ta.value = p.note.fnotes.get(k) || "";
    ta.readOnly = ro;
    ta.spellcheck = true;
    ta.placeholder = "The note's words";
    ta.addEventListener("input", () => {
      p.note.fnotes.set(k, ta.value);
      p.note.fnDirty = true;
      m.title = ta.value;
      changed(p);
    });
    it.append(head, ta);
    w.appendChild(it);
    m.title = p.note.fnotes.get(k) || "";
  }
  p.cpanel.appendChild(w);
}
const fnTimers = new WeakMap();
function fnotesSoon(p) {
  clearTimeout(fnTimers.get(p));
  fnTimers.set(p, setTimeout(() => { if (p.note && (S.settings.ptab === "footnotes" || !(p.note.comments || []).length)) renderComments(); }, 400));
}

// a new footnote or endnote at the caret: its mark in the text, its words in the Footnotes tab
function insertNote(kind, pane = A) {
  const p = pane;
  if (!ED.project || !p.note || !p.note.fnotes) { toast("Footnotes are for a Ross Writer project's scenes, or a Word document."); return; }
  if (p.joined) { toast("Open the scene by itself to add a note."); return; }
  if (p.note.readOnly) { toast("This scene is read-only here."); return; }
  const sel = window.getSelection();
  let r = sel.rangeCount ? sel.getRangeAt(0) : null;
  if (!r || !p.page.contains(r.endContainer)) { toast("Put the caret in the text where the note's number should go."); return; }
  const k = kind === "endnote" ? "e" : "f";
  const ids = [...p.note.fnotes.keys()].filter((x) => x[0] === k).map((x) => +x.slice(1) || 0);
  for (const m of p.page.querySelectorAll("sup.fnref")) if (m.dataset.k[0] === k) ids.push(+m.dataset.k.slice(1) || 0);
  const id = Math.max(0, ...ids) + 1;
  const token = "\uE000" + k + id + "\uE001";
  r = r.cloneRange();
  r.collapse(false);
  const sup = ed.noteElement(token);
  r.insertNode(sup);
  const after = document.createRange();
  after.setStartAfter(sup);
  after.collapse(true);
  sel.removeAllRanges();
  sel.addRange(after);
  p.note.fnotes.set(k + id, "");
  p.note.fnDirty = true;
  changed(p);
  S.settings.showComments = true;
  S.settings.ptab = "footnotes";
  saveSettings();
  shownFootnotes.delete(p.cpanel);
  renderComments();
  const ta = p.cpanel.querySelector(`.fn-item[data-k="${k + id}"] textarea`);
  if (ta) ta.focus();
}
// a note's number tapped: its words in the Footnotes tab
document.addEventListener("click", (e) => {
  const m = e.target.closest && e.target.closest("sup.fnref");
  if (!m || !ED.project) return;
  const p = P.find((q) => q.page.contains(m));
  if (!p || !fnOn(p)) return;
  S.settings.showComments = true;
  S.settings.ptab = "footnotes";
  saveSettings();
  renderComments();
  const ta = p.cpanel.querySelector(`.fn-item[data-k="${m.dataset.k}"] textarea`);
  if (ta) { ta.focus(); ta.scrollIntoView({ block: "nearest" }); }
});

function showInspector() {
  S.settings.showComments = true;
  S.settings.ptab = "notes";
  saveSettings();
  for (const p of P) { shownInspector.delete(p.cpanel); shownComments.delete(p.cpanel); }
  renderComments();
  const ta = A.cpanel.querySelector(".insp-synopsis");
  if (ta) ta.focus();
}
// the caret moving to another part of a joined page: the panel follows it
document.addEventListener("selectionchange", () => {
  if (!draftOn() || !S.settings.showComments) return;
  for (const p of P) if (p.joined && !p.cpanel.hidden && (S.settings.ptab || "notes") === "notes" && inspectedNote(p) !== p.inspected) renderComments();
});

// -- drag and drop in the binder (with the mouse; a finger's long press selects)
let dragNote = null;
function dragRow(row, note) {
  if (!ED.project || (S.store && S.store.isDoc)) return;
  row.addEventListener("pointerdown", (e) => { row.draggable = e.pointerType === "mouse" && !e.shiftKey && !e.ctrlKey; });
  row.addEventListener("dragstart", (e) => {
    dragNote = note;
    e.dataTransfer.effectAllowed = "move";
    try { e.dataTransfer.setData("text/plain", note.title()); } catch (err) { /* fine */ }
    row.classList.add("dragging");
  });
  row.addEventListener("dragend", () => { dragNote = null; row.classList.remove("dragging"); clearDrop(); });
  const where = (e) => {
    const r = row.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
    return y < 0.28 ? "before" : y > 0.72 ? "after" : "in";
  };
  row.addEventListener("dragover", (e) => {
    if (!dragNote || dragNote === note || [...dragNote.walk()].includes(note)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    clearDrop();
    row.classList.add("drop-" + where(e));
  });
  row.addEventListener("dragleave", () => row.classList.remove("drop-before", "drop-after", "drop-in"));
  row.addEventListener("drop", async (e) => {
    e.preventDefault();
    const n = dragNote, w = where(e);
    clearDrop();
    dragNote = null;
    if (!n || n === note || [...n.walk()].includes(note)) return;
    let target, index;
    if (w === "in") { target = note; index = note.children.length; }
    else { target = note.parent; index = note.parent.children.indexOf(note) + (w === "after" ? 1 : 0); }
    await moveTo(n, target, index);
    toast(`“${n.title()}” moved` + (w === "in" ? ` into “${note.title()}”.` : "."), 1800);
  });
}
function clearDrop() { for (const r of document.querySelectorAll(".drop-before, .drop-after, .drop-in")) r.classList.remove("drop-before", "drop-after", "drop-in"); }

// ------------------------------------------------------------------ 1.9.3: several notes as one page
// As in Ross Writer and the laptop's Ross Note: Ctrl-click notes in the list (or Shift-click for a run of them)
// and they show as one continuous page, in the list's order, a dashed line where one ends and the next begins.
// Everything is edited there and each part is saved back into its own note. A plain click: one note again.
S.sel = new Set();
S.selAnchor = null;
function clearSel() {
  if (!S.sel.size) return;
  S.sel.clear();
  for (const r of $("tree").querySelectorAll(".row.sel")) r.classList.remove("sel");
}
function inListOrder(keys) {
  return S.store.all().filter((n) => keys.has(n.key()));
}
async function selectClick(note, e) {
  const k = note.key();
  if (!S.sel.size && e.shiftKey && !(e.ctrlKey || e.metaKey)) {
    // 1.9.21 (as Ross Writer): the run goes from the note you're on to the one Shift-clicked: click node 1, Shift-click
    // node 7, and 1 to 7 are selected. Nothing open, or the open note not showing in the list: it starts at the click.
    const shown = [...$("tree").querySelectorAll(".row")].map((r) => r.dataset.key);
    const here = A.note && shown.includes(A.note.key()) ? A.note.key() : k;
    S.selAnchor = here;
    const a = shown.indexOf(here), b = shown.indexOf(k);
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) S.sel.add(shown[i]);
    for (const r of $("tree").querySelectorAll(".row")) r.classList.toggle("sel", S.sel.has(r.dataset.key));
    const run = inListOrder(S.sel);
    return run.length >= 2 ? openJoined(run) : openNote(note);
  }
  if (!S.sel.size) {
    // Ctrl-click: starting from what's open: the note, or the notes already joined
    if (A.joined) for (const n of A.joined) S.sel.add(n.key());
    else if (A.note) S.sel.add(A.note.key());
    S.selAnchor = A.note ? A.note.key() : k;
  }
  if (e.shiftKey) {
    const rows = [...$("tree").querySelectorAll(".row")].map((r) => r.dataset.key);
    let a = rows.indexOf(S.selAnchor), b = rows.indexOf(k);
    if (a < 0) a = b;
    if (!(e.ctrlKey || e.metaKey)) S.sel.clear();
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) S.sel.add(rows[i]);
  } else {
    if (S.sel.has(k)) S.sel.delete(k); else S.sel.add(k);
    S.selAnchor = k;
  }
  for (const r of $("tree").querySelectorAll(".row")) r.classList.toggle("sel", S.sel.has(r.dataset.key));
  const notes = inListOrder(S.sel);
  if (notes.length >= 2) return openJoined(notes);
  if (notes.length === 1) { if (!e.shiftKey) clearSel(); return openNote(notes[0]); }
}

// Ctrl+Shift+A: everything showing in the list as one page (not what's inside closed branches)
function selectAllShown() {
  const keys = [...$("tree").querySelectorAll(".row")].map((r) => r.dataset.key);
  if (!keys.length) return;
  S.sel = new Set(keys);
  S.selAnchor = keys[0];
  for (const r of $("tree").querySelectorAll(".row")) r.classList.add("sel");
  const notes = keys.map((k) => S.store.find(k)).filter(Boolean);
  if (notes.length >= 2) return openJoined(notes);
  if (notes.length === 1) return openNote(notes[0]);
}

async function openJoined(notes, pane = A) {
  await busy(`Opening ${notes.length} notes as one page…`, async () => {
    await flushSave();
    await queue(async () => { for (const n of notes) { try { await S.store.read(n); } catch (e) { /* as we had it */ } } });
    // 1.9.21: split, the joined page goes into both halves (as Ross Writer's split shows one document twice);
    // each half scrolls by itself, and what's saved from one shows in the other
    const panes = S.settings.split ? P.filter((q) => !q.el.hidden) : [pane];
    for (const q of panes) {
      q.joined = notes;
      q.note = notes[0];
      S.settings[q.k ? "open2" : "open"] = notes[0].key();
      showJoined(q);
      q.scroller.scrollTop = 0;
    }
    saveSettings();
    markCurrent();
    updateHead();
    updateCount();
  });
  const ro = notes.filter((n) => n.readOnly);
  toast(`${notes.length} notes as one page: each part is saved into its own note.` +
    (ro.length ? ` (Read-only: ${ro.map((n) => "“" + n.title() + "” has " + n.readOnly.join(", ")).join("; ")}.)` : ""), 4000);
}

function showJoined(pane) {
  const page = pane.page;
  page.textContent = "";
  pane.joined.forEach((n, i) => {
    if (i) {
      const d = document.createElement("div");
      d.className = "jdiv";
      d.contentEditable = "false";
      d.dataset.part = String(i);
      d.title = "“" + n.title() + "” begins";
      page.appendChild(d);
    }
    const lines = md.parse(n.text || "");
    const dir = n.folderParts();
    for (const ln of lines) for (const r of ln.runs) if (r.img) r.img.target = md.resolvePicture(r.img.src, dir);
    const tmp = document.createElement("div");
    ed.renderLines(tmp, lines);
    while (tmp.firstChild) page.appendChild(tmp.firstChild);
  });
  ed.relayout(page);
  const ro = pane.joined.some((n) => n.readOnly);
  page.contentEditable = ro ? "false" : "true";
  pane.el.classList.toggle("readonly", ro);
  pane.el.classList.add("joined");
  loadPictures(page);
  page.dataset.loaded = "1";
  spellSoon(0);
  paintBookSoon();
}

// the parts of a joined page: the lines of each note, in order
function joinedPieces(page) {
  const parts = [[]];
  for (const c of page.children) {
    if (c.classList.contains("jdiv")) parts.push([]);
    else if (c.classList.contains("ln")) parts[parts.length - 1].push(c);
  }
  return parts;
}

async function saveJoined(pane) {
  pane.dirty = false;
  const parts = joinedPieces(pane.page);
  if (parts.length !== pane.joined.length) {
    // a note's start was lost: nothing saved over the notes; the page shown again as they are
    toast("Where one note ends and the next begins got lost, so that change wasn't saved. The notes are shown again as they were.", 7000);
    showJoined(pane);
    return;
  }
  for (let i = 0; i < parts.length; i++) {
    const note = pane.joined[i];
    if (note.readOnly) continue;
    const lines = parts[i].map(ed.readLine);
    const text = md.serialize(lines, { dir: note.folderParts() });
    if (text !== note.text) {
      const now = await S.store.peek(note);
      if (now && now.modified !== note.modified && now.text !== note.text && now.text !== text) {
        await S.store.keepConflict(note, now.text);
        toast(`“${note.title()}” had also changed on another device; that version is kept in ` +
          (S.store.isProject ? "the project's Trash folder." : "the .trash folder."));
      }
      await S.store.write(note, text);
      for (const q of P) if (q !== pane && !q.dirty && (q.note === note || (q.joined && q.joined.includes(note)))) refill(q);
    }
    const title = md.titleOfLines(lines) || "Untitled";
    if (md.safeName(title) !== note.name) {
      const old = note.key();
      if (await S.store.rename(note, title)) {
        rekey(old, note.key());
        if (S.sel.has(old)) { S.sel.delete(old); S.sel.add(note.key()); }
        for (const q of P) if (q.note === note) S.settings[q.k ? "open2" : "open"] = note.key();
        saveSettings();
        renderTree();
      }
    }
  }
}

// a note's start can't be typed or deleted away: Backspace at the start of a part, Delete at the end of the one
// before, and anything typed over a selection that runs across a part's start are stopped
function guardJoined(e, p) {
  if (!p.joined) return;
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const r = sel.getRangeAt(0);
  const across = [...p.page.querySelectorAll(".jdiv")].some((d) => r.intersectsNode(d));
  const lineOfNode = (n) => { while (n && n.parentNode !== p.page) n = n.parentNode; return n; };
  let stop = false;
  if (!r.collapsed) stop = across && e.inputType !== "formatBold" && !String(e.inputType).startsWith("format");
  else if (e.inputType === "deleteContentBackward" || e.inputType === "deleteWordBackward") {
    const ln = lineOfNode(r.startContainer);
    if (ln && ln.previousElementSibling && ln.previousElementSibling.classList.contains("jdiv")) {
      const c = ed.caret(p.page);
      stop = c && c.a && c.a.pos === 0;
    }
  } else if (e.inputType === "deleteContentForward" || e.inputType === "deleteWordForward") {
    const ln = lineOfNode(r.startContainer);
    if (ln && ln.nextElementSibling && ln.nextElementSibling.classList.contains("jdiv")) {
      const c = ed.caret(p.page);
      stop = c && c.a && c.a.pos >= ed.lineText(ln).length;
    }
  }
  if (stop) {
    e.preventDefault();
    toast("That's where one note ends and the next begins: each note keeps its own start. (A plain click in the list: one note again.)", 4000);
  }
}

// ------------------------------------------------------------------ 1.9.2: steady as a word processor
// Where you are (each pane's note, its scroll and caret) is kept whenever Ross Note is put aside, closed or
// reloaded, and put back when it starts again. A reload by accident is hard to do: F5 and Ctrl+Shift+R do nothing
// here, the page doesn't pull down to reload, and the browser asks before leaving or reloading.
function keepSpot() {
  if (!S.store) return;          // nothing open yet: nothing to keep (and newer settings aren't written over)
  try {
    S.settings.spot = { where: S.settings.where, panes: P.map((p) => {
      if (!p.note) return null;
      const inIt = p.page.contains(window.getSelection().anchorNode);
      const c = inIt ? ed.caret(p.page) : (p.lastCaret && p.lastCaret.key === p.note.key() ? p.lastCaret.c : null);
      return { key: p.note.key(), top: p.scroller.scrollTop, c };
    }), active: P.indexOf(A) };
    saveSettings();
  } catch (e) { /* kept as before */ }
}
let spotDone = false;
function restoreSpot() {
  if (spotDone) return;
  spotDone = true;
  const sp = S.settings.spot;
  if (!sp || !sp.panes || sp.where !== S.settings.where) return;
  setTimeout(() => {
    sp.panes.forEach((x, k) => {
      const p = P[k];
      if (!x || !p || !p.note || p.note.key() !== x.key) return;
      p.scroller.scrollTop = x.top || 0;
      if (x.c && k === (sp.active || 0)) {
        try { p.page.focus({ preventScroll: true }); ed.setCaret(p.page, x.c); p.scroller.scrollTop = x.top || 0; } catch (e) { /* the top */ }
      }
    });
  }, 300);
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") keepSpot(); });
// the caret in each pane, kept as it moves (a reload can come when the selection is somewhere else)
document.addEventListener("selectionchange", () => {
  const n = window.getSelection().anchorNode;
  for (const p of P) if (p.note && n && p.page.contains(n)) { try { p.lastCaret = { key: p.note.key(), c: ed.caret(p.page) }; } catch (e) { /* as it was */ } }
});
window.addEventListener("pagehide", keepSpot);
window.addEventListener("beforeunload", (e) => {
  keepSpot();
  if (S.store && !location.search.includes("test=")) { e.preventDefault(); e.returnValue = ""; }   // "Leave site?"
});
document.addEventListener("keydown", (e) => {
  const k = e.key;
  // (Ctrl+R alone is Align Right, which keeps the browser from reloading too)
  if (k === "F5" || ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === "r" || k === "R"))) {
    e.preventDefault();
    toast(`${ED.name} doesn't reload: everything is saved as you type.`, 3000);
  }
}, true);
setInterval(() => { if (document.visibilityState === "visible" && S.store) keepSpot(); }, 15000);

// ------------------------------------------------------------------ 1.9.2: a folder choice lost to a restart
// On Android, choosing a folder or a file hands Ross Note over to the system's picker; when the tablet is short
// of memory, Android closes Ross Note meanwhile and starts it afresh when you come back, so what you chose never
// arrives (and Ross Note opens on your notes). A note is kept while a picker is open; finding it on starting
// again, Ross Note says what happened and offers to choose again.
const PICK_KEY = ED.key + "-picking";
function pickStart(what) {
  diag("choosing", what);
  S.picking = true;
  try { localStorage.setItem(PICK_KEY, JSON.stringify({ what, t: Date.now() })); } catch (e) { /* not kept */ }
}
function pickEnd() {
  try { localStorage.removeItem(PICK_KEY); } catch (e) { /* none */ }
  setTimeout(() => { S.picking = false; }, 1500);
}
// 1.9.21: the picker came back with nothing. Cancelled, or (on Honor's MagicOS, now and then) empty even after
// Allow: what to do, and Try Again from a fresh tap (Android opens a picker only from one)
async function pickedNothing(what, retry) {
  const q = document.createElement("div");
  q.innerHTML = `<p>No ${what} came back from the picker.</p>` +
    "<p>If you did choose one: some tablets (Honor's MagicOS among them) now and then hand back nothing even so. Try again: it usually works the next time.</p>" +
    (what === "folder" ? "<p>Choosing a folder: go <b>into</b> it, tap <b>Use this folder</b>, then <b>Allow</b>. Android won't give the top of the " +
      "tablet's storage or the Download folder itself: choose a folder inside one of those.</p>" : "") +
    "<p>Once it has opened, the app remembers it: <b>Carry on</b> brings you back without the picker.</p>";
  if (await ask(what === "folder" ? "No Folder Came Back" : "No File Came Back", q, [["Try Again", "go", true]]) === "go") retry();
}

let lostPickSeen = false;
async function lostPick() {
  if (lostPickSeen) return;
  lostPickSeen = true;
  let was = null;
  try { was = JSON.parse(localStorage.getItem(PICK_KEY) || "null"); localStorage.removeItem(PICK_KEY); } catch (e) { was = null; }
  if (!was || Date.now() - was.t > 15 * 60 * 1000) return;
  const what = was.what === "doc" ? "the Word document" : was.what === "notes" ? "the folder of notes" : "the project's folder";
  const q = document.createElement("div");
  q.innerHTML = `<p>Android closed ${ED.name} while you were choosing ${what}, and started it afresh when you came back, ` +
    "so what you chose didn't reach it. This happens when the tablet is short of memory.</p>" +
    "<p>Choose it again now. Closing other apps first helps. Once it has opened, File ▸ Reopen opens it " +
    "again without the picker.</p>";
  const v = await ask(was.what === "doc" ? "Open a Word Document" : "Open a Ross Writer Project", q,
    [[was.what === "doc" ? "Choose the document again…" : "Choose the folder again…", "go", true]]);
  if (v === "go") (was.what === "doc" ? chooseWordDoc : was.what === "notes" ? chooseFolder : chooseProject)();
}

// ------------------------------------------------------------------ Ross Writer projects
// A project folder (made by Ross Writer: <name>.rwproj and Scenes/) somewhere your sync app keeps;
// its entries are edited here and saved back into their Word files (project.js)
async function chooseProject() {
  // 1.9.2: the folder holding your projects, once chosen, is remembered: after that, your projects are listed
  // here and the Android folder picker isn't needed
  if (!window.showDirectoryPicker) {
    dialog("Open a Ross Writer Project", `This browser can't open folders on this device. ${ED.name} needs Chrome (version 132 or later on Android).`);
    return;
  }
  let root = null;
  try { root = await kvGet("projectsRoot"); } catch (e) { root = null; }
  if (root && root.kind === "directory") {
    let mode = "prompt";
    try { mode = root.queryPermission ? await root.queryPermission({ mode: "readwrite" }) : "granted"; } catch (e) { /* asked */ }
    if (mode !== "granted") { try { mode = await root.requestPermission({ mode: "readwrite" }); } catch (e) { mode = "denied"; } }
    if (mode === "granted") return pickFromFolder(root, true);
  }
  return chooseProjectsFolder();
}

async function chooseProjectsFolder() {
  toast("Choose the folder that holds your Ross Writer projects (or one project's own folder)…", 8000);
  let h;
  pickStart("project");
  try { h = await window.showDirectoryPicker({ id: "rwproject", mode: "readwrite" }); } catch (e) {
    if (e && e.name === "AbortError") pickedNothing("folder", chooseProjectsFolder);
    else dialog("Open a Ross Writer Project", `The folder picker didn't open.\n\n${(e && e.name) || "Error"}: ${(e && e.message) || e}`);
    return;
  } finally { pickEnd(); }
  return pickFromFolder(h, false);
}

async function pickFromFolder(h, remembered) {
  let found;
  try { found = await busy(`Looking for projects in “${h.name}”…`, () => findProjects(h), { after: 0 }); } catch (e) {
    dialog("Open a Ross Writer Project", `Couldn't read the folder “${h.name}”.\n\n${(e && e.name) || "Error"}: ${(e && e.message) || e}`);
    return;
  }
  if (!found.length) {
    // what is there, so it's clear which folder this was
    const seen = [];
    try { for await (const [name, e] of h.entries()) { seen.push(e.kind === "directory" ? name + "/" : name); if (seen.length >= 25) break; } } catch (e) { /* none */ }
    const q = document.createElement("div");
    q.style.whiteSpace = "pre-wrap";
    q.textContent = `There's no ${ED.project ? "Ross Writer or Scrivener project (.rwproj file, or .scriv folder)" : "Ross Writer project (.rwproj file)"} in “${h.name}” or the folders inside it.\n\n` +
      (seen.length ? "This folder holds:\n" + seen.sort().map((x) => "  " + x).join("\n") : `This folder looks empty to ${ED.name}.`) +
      "\n\nChoose the folder that holds your projects, or a project's own folder (the one with the .rwproj file and the Scenes folder).";
    const v = await ask("Open a Ross Writer Project", q, [["Choose another folder…", "other", true]]);
    if (v === "other") chooseProjectsFolder();
    return;
  }
  // a folder holding projects (not a project's own): remembered, so next time they're listed straight away
  const own = found.length === 1 && found[0].dir === h;
  if (!own || !remembered) {
    let had = null;
    try { had = await kvGet("projectsRoot"); } catch (e) { had = null; }
    if (!own || !had) { try { await kvSet("projectsRoot", h); } catch (e) { /* this visit only */ } }
  }
  if (found.length === 1 && !remembered) return openProject(found[0].dir, found[0].file);
  const box = document.createElement("div");
  box.className = "choose";
  const p = document.createElement("p");
  p.textContent = `In “${h.name}”:`;
  box.appendChild(p);
  const cur = S.store && S.store.isProject ? S.store.fileName : (S.settings.lastProject || {}).file;
  let firstOn = found.findIndex((x) => x.file === cur);
  if (firstOn < 0) firstOn = 0;
  found.forEach((x, k) => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="radio" name="rwp" value="${k}"${k === firstOn ? " checked" : ""}> `;
    const where = x.path.split("/").slice(1).join(" › ");
    l.append(x.file.replace(/\.rwproj$/i, "").replace(/\.scrivx$/i, " (Scrivener)") + (where ? "   (" + where + ")" : ""));
    box.appendChild(l);
  });
  const v = await ask("Open a Ross Writer Project", box, [["Open", "go", true], ["Another folder…", "other"]]);
  if (v === "other") return chooseProjectsFolder();
  if (v !== "go") return;
  const x = found[+box.querySelector("input:checked").value];
  return openProject(x.dir, x.file);
}

async function openProject(handle, file, made = null, fileHandle = null) {
  diag("opening project", (handle && handle.name) + " / " + file);
  $("start").hidden = true;
  await flushSave();
  let st;
  if (made) st = made;       // (an e-book: EpubStore)
  else if (/\.scrivx$/i.test(file)) {
    // RossDraft 1.3: a Scrivener project, opened and saved in place (scriv.js)
    if (!ED.project) { dialog("Open a Project", "Scrivener projects open in RossDraft."); return; }
    const SV = await import("./scriv.js?v=1.10.2");
    st = new SV.ScrivStore(handle, file);
    const locks = await st.findLocks();
    if (locks.length) {
      const q = document.createElement("div");
      q.style.whiteSpace = "pre-wrap";
      q.textContent = `Scrivener seems to have “${st.label}” open: it leaves a lock file in the project while it does ` +
        `(${locks.join(", ")}).\n\nIf Scrivener is open on this project (here or on another computer), close it there first: ` +
        "two programs saving one project can lose work. If it isn't (Scrivener didn't close properly), open it anyway.";
      const v = await ask("Scrivener Has It Open?", q, [["Open Read-Only", "ro", true], ["Open Anyway", "go"]]);
      if (!v) { if (!S.store) start(); return; }
      if (v === "ro") st.readOnlyAll = ["open read-only here (Scrivener had it open)"];
    }
  } else st = new ProjectStore(handle, file);
  st._diag = true;
  try {
    await busy("Opening the project…", (say) => queue(async () => {
      st.onProgress = (k, n) => say(`Opening the project: ${k} of ${n} scenes`);
      try { await st.scan(); } finally { st.onProgress = null; }
    }), { after: 0 });
  } catch (e) {
    dialog(st.isEpub ? "Open an E-book" : st.isScriv ? "Open a Scrivener Project" : "Open a Ross Writer Project", `Couldn't open “${file}”.\n\n${e.message || e}`);
    if (!S.store) start();
    return;
  }
  try {
    if (st.isEpub) await kvSet("docFile", fileHandle);
    else { await kvSet("project", handle); await kvSet("projectFile", file); }
  } catch (e) { /* kept for this visit only */ }
  const fresh = !(S.settings.places || {})[placeId(st)];
  enterPlace(st);
  for (const p of P) { p.note = null; p.dirty = false; }
  S.store = st;
  if (typeof fitScope === "function") fitScope();
  // the first time: the branches open as Ross Writer had them
  if (fresh) S.settings.expanded = st.all().filter((n) => n.children.length && n.raw.expanded !== false).map((n) => n.key());
  renderTree();
  layout();
  const n = st.find(S.settings.open) || st.root.children[0];
  if (S.settings.split) {
    const n2 = st.find(S.settings.open2) || n;
    if (n2) await openNote(n2, P[1]);
  }
  if (n) await openNote(n, P[0]);
  else for (const p of P) { p.page.textContent = ""; p.page.contentEditable = "false"; }
  if (S.settings.split && S.settings.active === 1) setActive(P[1]);
  updateCount();
  restoreSpot();
  const roNotes = st.all().filter((x) => x.readOnly && !x.raw.pdf);
  const ro = roNotes.length;
  const why = [...new Set(roNotes.flatMap((x) => x.readOnly))];
  if (st.isEpub) { toast(`“${st.label}”${st.author ? " by " + st.author : ""}: an e-book, ${st.all().length} entr${st.all().length === 1 ? "y" : "ies"}` +
    (!st.canWrite ? `, to read (this device didn't let ${ED.name} save into it).` : ro ? ` (${ro} read-only here: ${why.slice(0, 2).join("; ")}).` : ". Edit it as you read: it's saved into the book.") , 7000); return; }
  toast(`${st.label}${st.isScriv ? " (Scrivener)" : ""}: ${st.all().length} entr${st.all().length === 1 ? "y" : "ies"}` +
    (st.readOnlyAll ? " — read-only" : ro ? ` (${ro} read-only here, as ${ro === 1 ? "it has" : "they have"} ${why.slice(0, 4).join(", ")}${why.length > 4 ? "…" : ""}: hover over “read-only” in the list to see which)` : ""), ro ? 6000 : undefined);
}

// ------------------------------------------------------------------ a Word document by itself
// File ▸ Open a Word Document…: edited and commented in place, saved straight back into it (DocxStore)
// (Ross Note V9 1.10.0: e-books too, to read and mark up, as RossDraft and RW-Draft do)
const DOC_RE = ED.project ? /\.(docx|rtf|epub|md|markdown|mdown|mkd|txt)$/i : /\.(docx|epub|md|markdown|mdown|mkd|txt)$/i;
// RossDraft 1.0.2: "Open a Document…" takes RTF too (and says what it takes)
const DOC_WHAT = ED.project ? "a Word document (.docx), an RTF document (.rtf), an e-book (.epub) or a Markdown note (.md)" :
  "a Word document (.docx), an e-book (.epub) or a Markdown note (.md)";
const OPEN_DOC = ED.project ? "Open a Document…" : "Open a Word Document or E-book…";
let docDir = null;      // the folder a document was chosen from (an RTF's original is kept beside it)

// File ▸ Open a Word Document or Note…: Android's file picker, showing every file (it often doesn't know a
// synced .docx or .md for what it is, and would grey it out). Where that picker isn't there or won't
// open: the folder picker (which works wherever RossNotes does), then the Word and Markdown files in it.
async function chooseWordDoc() {
  toast(ED.project ? "Choose the document (Word, RTF, e-book or Markdown)…" : "Choose the Word document, e-book or Markdown note…", 8000);
  let fh = null;
  docDir = null;
  if (window.showOpenFilePicker) {
    pickStart("doc");
    try {
      [fh] = await window.showOpenFilePicker({ id: "worddoc", multiple: false });
    } catch (e) {
      if (e && e.name === "AbortError") { pickedNothing("file", chooseWordDoc); return; }
      fh = null;      // the file picker can't: the folder way instead
    } finally { pickEnd(); }
  }
  if (!fh) fh = await chooseDocInFolder();
  if (!fh) return;
  await openDocFile(fh, true);
}

// (1.26.0) Ctrl+N, as a word processor's: a new, empty Word document, saved where you choose, then open to write in
async function newWordDoc() {
  if (!window.showSaveFilePicker) {
    dialog("New Word Document", `This browser can't make files on this device. Use File ▸ New Note, or the ${ED.name} desktop app.`);
    return;
  }
  let h;
  pickStart("doc");
  try {
    h = await window.showSaveFilePicker({ suggestedName: "Untitled.docx", id: "worddoc",
      types: [{ description: "Word document", accept: { "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"] } }] });
  } catch (e) {
    if (!(e && e.name === "AbortError")) dialog("New Word Document", `The save dialog didn't open.\n\n${(e && e.name) || "Error"}: ${(e && e.message) || e}`);
    return;
  } finally { pickEnd(); }
  if (!/\.docx$/i.test(h.name)) toast("It's a Word document whatever its name: “" + h.name + "”.", 4000);
  const W = await wordModule();
  const blob = await W.writeDocx(md.parse(""), async () => null, "", "Cambria", {});
  const w = await h.createWritable();
  await w.write(blob);
  await w.close();
  await openDocFile(h);
  toast(`New Word document: “${h.name}”.`, 3000);
}

// (1.26.0) Ctrl+S: saved now (RW-Draft saves as you write anyway; this stops the browser's "Save Page As")
async function saveKey() {
  if (!S.note) return;
  await flushSave();
  toast("Saved.", 1200);
}

async function chooseDocInFolder() {
  if (!window.showDirectoryPicker) {
    dialog("Open a Word Document or Note", "This browser can't open files on this device for saving back into them. " +
      "Use File ▸ Import a Word Document… instead (it becomes notes).");
    return null;
  }
  let dir;
  pickStart("doc");
  try { dir = await window.showDirectoryPicker({ id: "docfolder", mode: "readwrite" }); } catch (e) {
    if (e && e.name === "AbortError") pickedNothing("folder", chooseWordDoc);
    else dialog("Open a Word Document or Note", `The folder picker didn't open.\n\n${(e && e.name) || "Error"}: ${(e && e.message) || e}`);
    return null;
  } finally { pickEnd(); }
  const names = [];
  try { for await (const [name, h] of dir.entries()) if (h.kind === "file" && DOC_RE.test(name) && !name.startsWith("~$")) names.push(name); } catch (e) { /* none */ }
  names.sort((x, y) => x.localeCompare(y, undefined, { sensitivity: "base" }));
  if (!names.length) {
    dialog("Open a Word Document or Note", ED.project ? `There are no Word, RTF, e-book or Markdown documents in “${dir.name}”.` :
      `There are no Word documents (.docx), e-books (.epub) or Markdown notes (.md) in “${dir.name}”.`);
    return null;
  }
  const box = document.createElement("div");
  box.className = "choose";
  names.forEach((n, k) => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="radio" name="docpick" value="${k}"${k === 0 ? " checked" : ""}> `;
    l.append(n);
    box.appendChild(l);
  });
  const v = await ask(`Open from “${dir.name}”`, box, [["Open", "go", true]]);
  if (!v) return null;
  const k = +box.querySelector('input[name="docpick"]:checked').value;
  docDir = dir;
  return dir.getFileHandle(names[k]);
}

async function openDocFile(fh, ask = false) {
  if (/\.pdf$/i.test(fh.name)) return openPdfReader(await fh.getFile(), fh.createWritable ? fh : null);     // (1.19.0)
  if (SLIDES_RE.test(fh.name)) return openSlides(await fh.getFile());                                     // (1.21.0)
  if (!DOC_RE.test(fh.name)) {
    dialog("Open a Word Document or Note", `“${fh.name}” isn't ${DOC_WHAT}. ` +
      "Older .doc files: save them as .docx in Word or LibreOffice first.");
    return;
  }
  // RossDraft 1.5: an e-book (epub.js); (1.27.0) to read and to edit, as in Ross Writer
  if (/\.epub$/i.test(fh.name)) {
    let canWrite = true;
    try {
      let m = fh.queryPermission ? await fh.queryPermission({ mode: "readwrite" }) : "granted";
      if (m !== "granted" && fh.requestPermission) m = await fh.requestPermission({ mode: "readwrite" });
      canWrite = m === "granted";
    } catch (e) { canWrite = false; }
    const EP = await import("./epub.js?v=1.10.2");
    const st = new EP.EpubStore(fh);
    st.canWrite = canWrite;
    // the book as it was before RW-Draft first saved into it (File ▸ Save the Original E-book…)
    st.keepOriginal = async (name, bytes) => { await kvSet("epubOriginal", { name, bytes }); };
    const r = await openProject(null, fh.name, st, fh);
    if (S.store === st) await bookOpened(st, fh);      // (1.10.0) its highlights, comments, bookmarks, your place
    return r;
  }
  let ro = false;
  if (ask) {
    try {
      const r = fh.requestPermission ? await fh.requestPermission({ mode: "readwrite" }) : "granted";
      ro = r !== "granted";
    } catch (e) { ro = true; }
  }
  if (/\.docx$/i.test(fh.name)) await openWordDoc(fh, ro);
  else if (/\.rtf$/i.test(fh.name)) await openRtfFile(fh, ro);
  else await openMdFile(fh, ro);
}

// RossDraft 1.6.0: an RTF document with comments opens as Ross Writer opens it: as a Word document. A Word copy
// ("<name>.docx", beside it when its folder is known) is made with the text and the comments, and that is what's
// edited, comments and all; the RTF is left as it was. (RTF can't carry comments back faithfully.)
async function openRtfFile(fh, ro) {
  let got = null;
  try {
    const R = await import("./rtf.js?v=1.10.2");
    got = R.readRtf(new Uint8Array(await (await fh.getFile()).arrayBuffer()));
  } catch (e) { got = null; }
  if (!got || !got.comments || !got.comments.length) return openMdFile(fh, ro, "rtf");
  let dir = docDir;
  if (!dir || !(await sameEntryIn(dir, fh))) {
    dir = null;
    try { const d = await kvGet("docDir"); if (d && d.kind === "directory" && await sameEntryIn(d, fh)) dir = d; } catch (e) { dir = null; }
  }
  const base = fh.name.replace(/\.rtf$/i, "");
  const nc = got.comments.length;
  const box = document.createElement("div");
  box.style.whiteSpace = "pre-line";
  box.textContent = `“${fh.name}” has ${nc} comment${nc === 1 ? "" : "s"}.\n\n` +
    "RossDraft opens it as Ross Writer does: as a Word document. A Word copy, “" + base + ".docx”, is made " +
    (dir ? "beside it" : "where you choose") + ", with the text and the comments, and that is what you edit and save " +
    "(the text, and the comments: reply, edit, resolve, add). The RTF itself is left as it is.";
  const v = await ask("An RTF Document with Comments", box, [["Make the Word Copy", "word", true], ["Open the RTF Read-Only", "ro"]]);
  if (v === "ro") return openMdFile(fh, true, "rtf");
  if (v !== "word") { if (!S.store) start(); return; }
  let h = null;
  try { h = await busy("Making the Word copy…", () => rtfToWord(got, base, dir), { after: 0 }); } catch (e) {
    dialog("An RTF Document with Comments", "Couldn't make the Word copy.\n\n" + ((e && e.message) || e));
    if (!S.store) start();
    return;
  }
  if (!h) { if (!S.store) start(); return; }
  S.settings.showComments = true;        // opened for its comments: show them
  saveSettings();
  await openWordDoc(h, false);
  renderComments();
  toast(`Opened as a Word document: “${h.name}”, with ${nc} comment${nc === 1 ? "" : "s"}. The RTF is as it was.`, 6000);
}

async function rtfToWord(got, base, dir) {
  const W = await wordModule();
  const lines = got.lines.map((ln) => Object.assign({}, ln, { runs: ln.runs.map((r) => Object.assign({}, r, { f: new Set(r.f) })) }));
  while (lines.length && !lines[lines.length - 1].kind && !lines[lines.length - 1].runs.some((r) => (r.t || "").trim())) lines.pop();
  let blob = await W.writeDocx(lines, async () => null, base, (got.look && got.look.font) || "Cambria", {});
  const first = lines.find((ln) => ln.runs.some((r) => (r.t || "").trim()));
  const title = first ? first.runs.map((r) => r.t || "").join("") : "";
  const { exportComments } = await import("./wordpatch.js?v=1.10.2");
  blob = await exportComments(await blob.arrayBuffer(), [{ title, comments: got.comments }]);
  const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  let h = null;
  if (dir) {
    // beside the RTF: "<name>.docx", or "<name> (from RTF).docx" (then numbered) if that's taken
    const taken = async (nm) => { try { await dir.getFileHandle(nm); return true; } catch (e) { return false; } };
    let name = base + ".docx";
    for (let k = 1; await taken(name); k++) name = `${base} (from RTF${k > 1 ? " " + k : ""}).docx`;
    h = await dir.getFileHandle(name, { create: true });
  } else if (window.showSaveFilePicker) {
    try {
      h = await window.showSaveFilePicker({ suggestedName: base + ".docx", id: "rossdraft-rtfword",
        types: [{ description: "Word document", accept: { [mime]: [".docx"] } }] });
    } catch (e) { if (e && e.name === "AbortError") return null; throw e; }
  } else throw new Error("Open the RTF from its folder (Open a Document ▸ Choose the folder), so the Word copy can be made beside it.");
  const w = await h.createWritable();
  await w.write(blob);
  await w.close();
  return h;
}

async function openMdFile(fh, readOnly = false, kind = "md") {
  $("start").hidden = true;
  await flushSave();
  let dir = docDir;
  if (kind === "rtf" && !dir) { try { const d = await kvGet("docDir"); if (d && d.kind === "directory" && await sameEntryIn(d, fh)) dir = d; } catch (e) { dir = null; } }
  const st = kind === "rtf" ? new RtfStore(fh, dir) : new MdFileStore(fh);
  if (kind === "rtf") {
    // no folder to keep it beside: the original is kept here, File ▸ Save the Original RTF… gives it back
    st.keepOriginal = async (name, bytes) => { await kvSet("rtfOriginal", { name, bytes }); };
    try { await kvSet("docDir", dir || null); } catch (e) { /* kept for this visit only */ }
  }
  st.canWrite = !readOnly;
  try { await busy("Opening " + fh.name + "…", () => queue(() => st.scan()), { after: 0 }); } catch (e) {
    dialog(kind === "rtf" ? "Open an RTF Document" : "Open a Note", `Couldn't open “${fh.name}”.\n\n${(e && e.message) || e}`);
    if (!S.store) start();
    return;
  }
  try { await kvSet("docFile", fh); } catch (e) { /* kept for this visit only */ }
  enterPlace(st);
  for (const p of P) { p.note = null; p.dirty = false; }
  S.store = st;
  if (typeof fitScope === "function") fitScope();
  renderTree();
  layout();
  const n = st.root.children[0];
  if (S.settings.split) await openNote(n, P[1]);
  await openNote(n, P[0]);
  updateCount();
  toast(fh.name + (n.readOnly ? " (read-only: " + n.readOnly.join(", ") + ")" : ""));
}

async function openWordDoc(fh, readOnly = false) {
  $("start").hidden = true;
  await flushSave();
  const st = new DocxStore(fh);
  st.canWrite = !readOnly;
  try { await busy("Opening " + fh.name + "…", () => queue(() => st.scan()), { after: 0 }); } catch (e) {
    dialog("Open a Word Document", `Couldn't open “${fh.name}”.\n\n${(e && e.message) || e}`);
    if (!S.store) start();
    return;
  }
  try { await kvSet("docFile", fh); } catch (e) { /* kept for this visit only */ }
  enterPlace(st);
  for (const p of P) { p.note = null; p.dirty = false; }
  S.store = st;
  if (typeof fitScope === "function") fitScope();
  renderTree();
  layout();
  const n = st.root.children[0];
  if (S.settings.split) await openNote(n, P[1]);
  await openNote(n, P[0]);
  updateCount();
  const cs = n.comments ? n.comments.length : 0;
  toast(`${fh.name}${n.readOnly ? " (read-only: " + n.readOnly.join(", ") + ")" : ""}${cs ? ` · ${cs} comment${cs === 1 ? "" : "s"}` : ""}`);
}

// (1.26.2) Ctrl+W, as a word processor's: the work saved and closed, and the start page, to open the next
async function closeToStart() {
  if (!S.store) return;
  if (reader && !(await closeReader())) return;
  await flushSave();
  try { await wordFlush(); } catch (e) { console.error(e); }
  const s = S.settings;
  s.places = s.places || {};
  s.places[placeId(S.store)] = { open: P[0].note ? P[0].note.key() : s.open, open2: P[1].note ? P[1].note.key() : s.open2, expanded: s.expanded };
  for (const p of P) {
    clearTimeout(fnTimers.get(p));
    if (p.hist) clearTimeout(p.hist.timer);
    p.note = null; p.dirty = false;
    p.page.innerHTML = "";
    p.page.contentEditable = "false";
    p.page.blur();
  }
  S.store = null;
  S.closed = true;
  s.where = "start";                     // the next start: the start page, not straight back into it
  saveSettings();
  try { renderTree(); } catch (e) { /* nothing to show */ }
  try { updateHead(); } catch (e) { $("crumb").textContent = ""; }
  start();
}

async function backToNotes() {
  await flushSave();
  if (S.notes) return openRoot(S.notes.handle, true);
  let h = null;
  try { h = await kvGet("root"); } catch (e) { /* none */ }
  if (h && h.kind === "directory") {
    let mode = "denied";
    try { mode = h.queryPermission ? await h.queryPermission({ mode: "readwrite" }) : "granted"; } catch (e) { /* asked below */ }
    if (mode !== "granted") { try { mode = await h.requestPermission({ mode: "readwrite" }); } catch (e) { mode = "denied"; } }
    if (mode === "granted") return openRoot(h);
  }
  chooseFolder();
}

// File ▸ Reopen …: the last project (or document), one tap; Android asks for the folder once after a restart
async function reopenProject() {
  let h = null, f = null;
  try { h = await kvGet("project"); f = await kvGet("projectFile"); } catch (e) { /* none */ }
  if (!h || h.kind !== "directory" || !f) return chooseProject();
  let mode = "denied";
  try { mode = h.queryPermission ? await h.queryPermission({ mode: "readwrite" }) : "granted"; } catch (e) { /* asked below */ }
  if (mode !== "granted") { try { mode = await h.requestPermission({ mode: "readwrite" }); } catch (e) { mode = "denied"; } }
  if (mode !== "granted") { dialog("Reopen the Project", `Android didn't let ${ED.name} into “${h.name}”. Use File ▸ Open a Ross Writer Project… to choose it again.`); return; }
  return openProject(h, f);
}

async function reopenDoc() {
  let fh = null;
  try { fh = await kvGet("docFile"); } catch (e) { /* none */ }
  if (!fh || fh.kind !== "file") return chooseWordDoc();
  return openDocFile(fh, true);
}

// ------------------------------------------------------------------ notebooks' colours
// each top-level note (a notebook) has a colour: its own, chosen, or the next of these in turn
const NB_COLOURS = ["#B4532A", "#2F7D78", "#2F5D8A", "#8A5A9E", "#5B8C3A", "#B0466A", "#C08A1E"];
function notebookOf(note) {
  if (!note) return null;
  const up = note.ancestors();
  return up.length ? up[up.length - 1] : note;
}
function colourOf(note) {
  const top = notebookOf(note);
  if (!top || !S.store) return null;
  const own = (S.settings.colours || {})[top.key()];
  if (own) return own;
  const k = S.store.root.children.indexOf(top);
  return NB_COLOURS[(k < 0 ? 0 : k) % NB_COLOURS.length];
}
function chooseColour() {
  const top = notebookOf(S.note);
  if (!top) return;
  const box = document.createElement("div");
  const p = document.createElement("p");
  p.textContent = `The colour of “${top.title()}” and the notes in it: its mark in the list and the line along the top of its pages.`;
  const row = document.createElement("div");
  row.className = "colours";
  const now = colourOf(top);
  for (const c of NB_COLOURS) {
    const b = document.createElement("button");
    b.style.background = c;
    b.setAttribute("aria-label", c);
    if (c === now) b.classList.add("on");
    b.onclick = () => {
      S.settings.colours = Object.assign({}, S.settings.colours, { [top.key()]: c });
      saveSettings(); $("dialog-close").click(); renderTree(); updateHead();
    };
    row.appendChild(b);
  }
  box.append(p, row);
  ask("Notebook Colour", box, []);
}

// a note's words, or a branch's (the note and every note under it), for the list
function branchWords(n) {
  let w = wordsOfNote(n);
  for (const c of n.children) w += branchWords(c);
  return w;
}
const shortCount = (w) => (w >= 10000 ? Math.round(w / 1000) + "k" : w >= 1000 ? (w / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(w));

// ------------------------------------------------------------------ the list of notes
const ALIGN_TAGS = /<(p|h[1-6]) align="(center|right|justify)">|<\/(p|h[1-6])>$/gm;   // not words in the note
function renderTree() {
  if (ED.project) setTimeout(renderDraftHead, 0);
  const tree = $("tree");
  tree.textContent = "";
  const q = S.searching.trim().toLowerCase();
  const exp = new Set(S.settings.expanded);
  const add = (note, depth) => {
    const row = document.createElement("div");
    row.className = "row" + (S.note && note.key() === S.note.key() ? " cur" : "") + (S.sel.has(note.key()) ? " sel" : "");
    row.style.paddingLeft = (depth * 18) + "px";
    row.dataset.key = note.key();
    row.setAttribute("role", "treeitem");
    const tw = document.createElement("span");
    tw.className = "tw";
    tw.textContent = note.children.length && !q ? (exp.has(note.key()) ? "▾" : "▸") : "";
    const lbl = document.createElement("span");
    lbl.className = "lbl";
    lbl.textContent = note.title();
    row.append(tw);
    if (depth === 0 && !q) {
      const nb = document.createElement("span");
      nb.className = "nb";
      nb.style.background = colourOf(note);
      row.append(nb);
    }
    row.append(lbl);
    if (S.settings.wordList) {
      const wn = document.createElement("span");
      wn.className = "wn";
      const w = note.children.length && !exp.has(note.key()) ? branchWords(note) : wordsOfNote(note);
      wn.textContent = w ? shortCount(w) : "";
      row.append(wn);
    }
    if (note.flag && FLAG_COLOURS[note.flag()]) {
      const f = document.createElement("span");
      f.className = "flag";
      f.style.background = FLAG_COLOURS[note.flag()];
      row.insertBefore(f, lbl);
    }
    // RossDraft: the status before the title, left out of Compile shown dim, the synopsis on pointing, dragging
    if (draftOn() && note.raw) {
      const chip = statusChip(note);
      if (chip) row.insertBefore(chip, lbl);
      if (note.raw.include === false) { row.classList.add("noinc"); lbl.title = "Left out of Compile"; }
      if (note.raw.synopsis) row.title = note.raw.synopsis;
    }
    dragRow(row, note);
    if (note.readOnly) {
      const ro = document.createElement("span");
      ro.className = "ro";
      ro.textContent = "read-only";
      ro.title = `Has ${note.readOnly.join(", ")}: edit it in Ross Writer`;
      row.appendChild(ro);
    }
    tw.onclick = (e) => {
      e.stopPropagation();
      if (!note.children.length) return openNote(note);
      const k = note.key();
      const s = new Set(S.settings.expanded);
      if (s.has(k)) s.delete(k); else s.add(k);
      S.settings.expanded = [...s];
      saveSettings();
      renderTree();
    };
    // 1.9.4: a long press with a finger is a Ctrl-click (several notes as one page, by touch)
    row.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch") return;
      const x0 = e.clientX, y0 = e.clientY;
      clearTimeout(row._lpTimer);
      const stop = () => { clearTimeout(row._lpTimer); row.removeEventListener("pointermove", move); row.removeEventListener("pointerup", stop); row.removeEventListener("pointercancel", stop); };
      const move = (m) => { if (Math.abs(m.clientX - x0) > 10 || Math.abs(m.clientY - y0) > 10) stop(); };
      row.addEventListener("pointermove", move);
      row.addEventListener("pointerup", stop);
      row.addEventListener("pointercancel", stop);
      row._lpTimer = setTimeout(() => {
        stop();
        row._lp = true;
        if (navigator.vibrate) { try { navigator.vibrate(15); } catch (err) { /* none */ } }
        selectClick(note, { ctrlKey: true, metaKey: false, shiftKey: false });
      }, 500);
    });
    row.addEventListener("contextmenu", (e) => { if (row._lp || e.pointerType === "touch") e.preventDefault(); });
    row.onclick = (e) => {
      if (row._lp) { row._lp = false; e.preventDefault(); return; }         // the tap that ended a long press
      if (e.ctrlKey || e.metaKey || e.shiftKey) { e.preventDefault(); return selectClick(note, e); }   // 1.9.3: several as one page
      clearSel();
      openNote(note);
      if ($("app").classList.contains("app-narrow")) { S.sideOpenNarrow = false; layout(); }
    };
    row.addEventListener("mousedown", (e) => { if (e.shiftKey) e.preventDefault(); });     // no text selected in the list
    tree.appendChild(row);
    if (!q && note.children.length && exp.has(note.key())) for (const c of note.children) add(c, depth + 1);
  };
  if (q) {
    for (const n of S.store.all()) {
      if (n.title().toLowerCase().includes(q) || (n.text || "").replace(ALIGN_TAGS, "").toLowerCase().includes(q)) {
        add(n, 0);
        tree.lastChild.classList.add("match");
      }
    }
  } else {
    for (const n of S.store.root.children) add(n, 0);
  }
  const cur = tree.querySelector(".row.cur");
  if (cur) cur.scrollIntoView({ block: "nearest" });
}

function updateCount() {
  if (ED.project) setTimeout(renderDraftHead, 0);
  goalSoon();
  const n = S.store ? S.store.all().length : 0;
  const proj = S.store && S.store.isProject;
  $("count").textContent = S.store && S.store.isDoc ? `${S.store.isRtf ? "RTF" : S.store.isMd ? "Note" : "Word"}: ${S.store.label} · ${ED.name} ${SHOWN}` :
    `${n} ${proj ? (n === 1 ? "entry" : "entries") : n === 1 ? "note" : "notes"} · ` +
    `${S.store ? (proj ? (S.store.isEpub ? "E-book: " : S.store.isScriv ? "Scrivener: " : "Ross Writer: ") + S.store.label : S.store.handle.name) : ""} · ${ED.name} ${SHOWN}`;
  document.body.classList.toggle("in-project", !!proj);
}

function expandTo(note) {
  const s = new Set(S.settings.expanded);
  const before = s.size;
  for (const a of note.ancestors()) s.add(a.key());
  S.settings.expanded = [...s];
  return s.size !== before;
}

function updateHead() {
  for (const p of P) {
    const n = p.note;
    p.hname.textContent = n ? [...n.ancestors().reverse().map((a) => a.title()), titleNow(p.page)].join("  ›  ") +
      (n.readOnly ? `  (read-only: it has ${n.readOnly.join(", ")}; edit it in Ross Writer)` : "") : "No note open";
    p.el.style.setProperty("--nb", n ? colourOf(n) : "transparent");
  }
  showSaved();
  // where you are, in the top bar
  const c = $("crumb");
  c.textContent = "";
  const n = A.note;
  if (n) {
    const nb = document.createElement("span");
    nb.className = "nb";
    nb.style.background = colourOf(n);
    c.appendChild(nb);
    const up = n.ancestors().reverse().map((a) => a.title());
    if (up.length) c.appendChild(document.createTextNode(up.join("  ›  ") + "  ›  "));
    const b = document.createElement("b");
    b.textContent = titleNow(A.page);
    c.appendChild(b);
  }
  wordsSoon();
  renderComments();
}

// ------------------------------------------------------------------ Word comments (Ross Writer scenes)
// The scene's comments listed beside the page: who, when, the words they're on, what they say. They're
// kept in the Word file as you edit (wordpatch.js); here they're read only. Tap one to go to its words.
// the comments pane's own text size (11 to 26), remembered
function commentSize(step) {
  const s = S.settings;
  s.cSize = step === 0 ? 13 : Math.max(11, Math.min(26, (s.cSize || 13) + step));
  saveSettings();
  document.documentElement.style.setProperty("--csize", s.cSize + "px");
  toast("Comments text size " + s.cSize, 1200);
}
document.documentElement.style.setProperty("--csize", (S.settings.cSize || 13) + "px");

function toggleComments() {
  S.settings.showComments = !S.settings.showComments;
  saveSettings();
  renderComments();
}

function commentDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

const shownComments = new WeakMap();
function renderComments() {
  for (const p of P) {
    const cs = (p.note && p.note.comments) || [];
    const open = cs.filter((c) => !c.done).length;
    p.hcomments.hidden = !cs.length;
    p.hcomments.textContent = cs.length ? `${cs.length} comment${cs.length === 1 ? "" : "s"}${open < cs.length ? ` (${cs.length - open} resolved)` : ""}` : "";
    p.hcomments.classList.toggle("on", !!S.settings.showComments);
    p.hcomments.title = S.settings.showComments ? "Hide the comments" : "Show the comments";
    const insp = inspectorOn(p);
    const fn = fnOn(p);
    const show = !!S.settings.showComments && (cs.length > 0 || insp || fn || rwOn()) && !p.el.hidden;
    p.cpanel.hidden = !show;
    p.el.classList.toggle("cbelow", p.el.clientWidth < 760);
    if (!show) continue;
    // RossDraft: the panel's two tabs, Synopsis & Notes, and Comments
    const rw = rwOn();
    if (rw && S.settings.ptab === "changes" && !p.joined) { renderChanges(p, rwPanelHead(p, panelTabs(p, cs))); continue; }
    if (fn && S.settings.ptab === "footnotes") { renderFootnotes(p, rwPanelHead(p, panelTabs(p, cs))); continue; }
    if (insp && ((S.settings.ptab || "notes") === "notes" || (!cs.length && !rw))) { renderInspector(p, rwPanelHead(p, panelTabs(p, cs))); continue; }
    if (fn && !cs.length && !rw) { renderFootnotes(p, panelTabs(p, cs)); continue; }
    const key = JSON.stringify(cs) + (insp || fn ? "|tabs" : "") + (rw ? "|rw" : "");
    if (shownComments.get(p.cpanel) === key) continue;
    shownComments.set(p.cpanel, key);
    shownInspector.delete(p.cpanel);
    p.cpanel.textContent = "";
    if (insp || fn || rw) { p.cpanel.appendChild(rwPanelHead(p, panelTabs(p, cs))); }
    if (rw) {
      p.cpanel.appendChild(rwCommentButtons(p));
      if (!cs.length) {
        const e = document.createElement("div");
        e.className = "rwempty";
        e.textContent = "No comments here. Choose some words and press New Comment (Ctrl+Alt+M).";
        p.cpanel.appendChild(e);
      }
    }
    const top = document.createElement("div");
    top.className = "ctop";
    top.textContent = insp ? "" : "Comments";
    const x = document.createElement("button");
    x.type = "button";
    x.textContent = "✕";
    x.title = "Hide the comments";
    x.onclick = toggleComments;
    // the comments' text size: A− / A+ (also View ▸ Comments Text Larger / Smaller, Ctrl+Alt+= / Ctrl+Alt+−)
    const sizes = document.createElement("span");
    sizes.className = "csizes";
    for (const [label, step, tip] of [["A−", -1, "Smaller text in the comments (Ctrl+Alt+−)"], ["A+", 1, "Larger text in the comments (Ctrl+Alt+=)"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.title = tip;
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.onclick = (e) => { e.stopPropagation(); commentSize(step); };
      sizes.appendChild(b);
    }
    top.appendChild(sizes);
    top.appendChild(x);
    if (!rw) p.cpanel.appendChild(top);
    const replies = (id) => cs.filter((c) => c.parent === id);
    const item = (c, reply) => {
      const it = document.createElement("div");
      it.className = "citem" + (reply ? " reply" : "") + (c.done ? " done" : "");
      const who = document.createElement("div");
      who.className = "cwho";
      who.textContent = [c.author || "Someone", commentDate(c.date), c.done ? "resolved" : ""].filter(Boolean).join(" · ");
      it.appendChild(who);
      if (c.words && !reply) {
        const q = document.createElement("div");
        q.className = "cwords";
        q.textContent = "“" + (c.words.length > 140 ? c.words.slice(0, 140) + "…" : c.words) + "”";
        it.appendChild(q);
      }
      const t = document.createElement("div");
      t.className = "ctext";
      if (c.rich) richToDom(t, c.rich, c.text);      // 1.7.0: its bold, italic, underline, highlighting
      else t.textContent = c.text;
      it.appendChild(t);
      const acts = document.createElement("div");
      acts.className = "cacts";
      const act = (label, fn) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.onclick = (e) => { e.stopPropagation(); fn(); };
        acts.appendChild(b);
      };
      // (Scrivener's comments have no replies or resolving)
      if (!c.scriv && !c.book) act("Reply", () => commentAction(p, c, "reply"));
      act("Edit", () => commentAction(p, c, "edit"));
      if (!reply && !c.scriv && !c.book) act(c.done ? "Reopen" : "Resolve", () => commentAction(p, c, "resolve"));
      act("Delete", () => commentAction(p, c, "delete"));
      it.appendChild(acts);
      it.onclick = () => goToWords(p, c.words || (cs.find((o) => o.id === c.parent) || {}).words || "");
      p.cpanel.appendChild(it);
      for (const r of replies(c.id)) item(r, true);
    };
    for (const c of cs) if (!c.parent || !cs.some((o) => o.id === c.parent)) item(c, false);
  }
}

// your name on comments (asked the first time; Insert ▸ Your Name for Comments… to change it)
async function askAuthor(force) {
  const s = S.settings;
  if (s.commentAuthor && !force) return { author: s.commentAuthor, initials: s.commentInitials || "" };
  const box = document.createElement("div");
  box.className = "cform";
  box.innerHTML = '<label>Your name, as comments show it<input type="text" class="cname"></label>' +
    '<label>Initials<input type="text" class="cinit" maxlength="6"></label>';
  const nameIn = box.querySelector(".cname"), initIn = box.querySelector(".cinit");
  nameIn.value = s.commentAuthor || "";
  initIn.value = s.commentInitials || "";
  nameIn.addEventListener("input", () => {
    if (!initIn.dataset.touched) initIn.value = nameIn.value.split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).join("").slice(0, 4);
  });
  initIn.addEventListener("input", () => { initIn.dataset.touched = "1"; });
  setTimeout(() => nameIn.focus(), 50);
  const v = await ask("Your Name for Comments", box, [["OK", "ok", true]]);
  if (!v || !nameIn.value.trim()) return null;
  s.commentAuthor = nameIn.value.trim();
  s.commentInitials = initIn.value.trim();
  saveSettings();
  return { author: s.commentAuthor, initials: s.commentInitials };
}

// a comment's words, typed in a box. RossDraft 1.7.0: with bold, italic, underline and highlighting (as Word's
// comments and Ross Writer's); Ctrl+B / I / U and Ctrl+Shift+H there too. -> { text, rich } (rich: lines of runs
// [{ t, b, i, u, h }], null when it's all plain), or null. plain: no formatting (Scrivener's comments)
const RICH_TAGS = { B: "b", STRONG: "b", I: "i", EM: "i", U: "u", MARK: "h" };
function richToDom(el, rich, text) {
  el.textContent = "";
  const lines = rich && rich.length ? rich : String(text || "").split("\n").map((t) => (t ? [{ t }] : []));
  for (const line of lines) {
    const div = document.createElement("div");
    for (const r of line) {
      let node = document.createTextNode(r.t);
      for (const [tag, on] of [["U", r.u], ["I", r.i], ["B", r.b], ["MARK", r.h]]) {
        if (!on) continue;
        const w = document.createElement(tag);
        w.appendChild(node);
        node = w;
      }
      div.appendChild(node);
    }
    if (!div.firstChild) div.appendChild(document.createElement("br"));
    el.appendChild(div);
  }
}
function domToRich(el) {
  const lines = [[]];
  const push = (t, f) => {
    const line = lines[lines.length - 1];
    const last = line[line.length - 1];
    if (last && last.b === f.b && last.i === f.i && last.u === f.u && last.h === f.h) last.t += t;
    else line.push({ t, ...f });
  };
  const walk = (node, f) => {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) { const d = c.data.replace(/\u00a0/g, " ").replace(/\u200b/g, ""); if (d) push(d, f); continue; }
      if (c.nodeType !== 1) continue;
      if (c.tagName === "BR") { lines.push([]); continue; }
      const g = { ...f };
      if (RICH_TAGS[c.tagName]) g[RICH_TAGS[c.tagName]] = true;
      const cs = c.style;
      if (cs) {
        if (cs.fontWeight === "bold" || +cs.fontWeight >= 600) g.b = true;
        if (cs.fontStyle === "italic") g.i = true;
        if ((cs.textDecorationLine || cs.textDecoration || "").includes("underline")) g.u = true;
        const bg = cs.backgroundColor;
        if (bg && bg !== "transparent" && !/rgba\(0, 0, 0, 0\)/.test(bg)) g.h = true;
      }
      const block = /^(DIV|P|LI)$/.test(c.tagName);
      if (block && lines[lines.length - 1].length) lines.push([]);
      walk(c, g);
      if (block && lines[lines.length - 1].length) lines.push([]);
    }
  };
  walk(el, { b: false, i: false, u: false, h: false });
  while (lines.length && !lines[lines.length - 1].some((r) => r.t.trim())) lines.pop();
  while (lines.length && !lines[0].some((r) => r.t.trim())) lines.shift();
  // a line's last run without its trailing spaces
  for (const l of lines) { const r = l[l.length - 1]; if (r) r.t = r.t.replace(/\s+$/, ""); }
  const text = lines.map((l) => l.map((r) => r.t).join("")).join("\n");
  const any = lines.some((l) => l.some((r) => r.b || r.i || r.u || r.h));
  return { text, rich: any ? lines.map((l) => l.filter((r) => r.t)) : null };
}
// (1.17.0) bullets in a comment: "- " or "* " at the start of a line makes it a bullet (•); Enter on a bullet starts
// the next; Enter on an empty bullet, or Backspace straight after the •, ends the list
const BULLET = "• ";
function bulletKeys(box) {
  // the text of the line the caret is on, before and after it (lines end at <br> and at <div>s)
  const textOf = (frag) => {
    let t = "", after = false;          // after: a paragraph (<div>) has just ended: what follows is a new line
    const nl = () => { if (t && !t.endsWith("\n")) t += "\n"; after = false; };
    const walk = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { if (after) nl(); t += c.data.replace(/\u200b/g, "").replace(/\u00a0/g, " "); }
        else if (c.nodeType === 1) {
          if (c.tagName === "BR") { t += "\n"; after = false; }
          else if (/^(DIV|P|LI)$/.test(c.tagName)) { nl(); walk(c); after = true; }
          else walk(c);
        }
      }
    };
    walk(frag);
    return t;
  };
  const around = () => {
    const sel = getSelection();
    if (!sel.rangeCount || !sel.isCollapsed || !box.contains(sel.anchorNode)) return null;
    const r = sel.getRangeAt(0);
    const pre = document.createRange();
    pre.selectNodeContents(box);
    pre.setEnd(r.startContainer, r.startOffset);
    const post = document.createRange();
    post.selectNodeContents(box);
    post.setStart(r.endContainer, r.endOffset);
    const b = textOf(pre.cloneContents()), a = textOf(post.cloneContents());
    return { before: b.slice(b.lastIndexOf("\n") + 1), after: a.split("\n")[0] };
  };
  const del = (n) => { for (let k = 0; k < n; k++) document.execCommand("delete"); };
  box.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    const at = around();
    if (!at) return;
    if (e.key === " " && (at.before === "-" || at.before === "*")) {
      e.preventDefault();
      del(1);
      document.execCommand("insertText", false, BULLET);
    } else if (e.key === "Enter" && !e.shiftKey && at.before.startsWith(BULLET)) {
      e.preventDefault();
      if (at.before === BULLET && !at.after.trim()) { del(BULLET.length); return; }     // an empty bullet: the list ends
      document.execCommand("insertLineBreak");
      document.execCommand("insertText", false, BULLET);
    } else if (e.key === "Backspace" && at.before === BULLET) {
      e.preventDefault();
      del(BULLET.length);
    }
  });
  // (the tablet's keyboard may send no key names: the space after - or * looked at once it's typed)
  box.addEventListener("input", (e) => {
    if (e.inputType !== "insertText" || e.data !== " ") return;
    const at = around();
    if (at && (at.before === "- " || at.before === "* ")) { del(2); document.execCommand("insertText", false, BULLET); }
  });
}
async function commentText(title, quoted, start = "", button = "OK", rich = null, plain = false) {
  const box = document.createElement("div");
  box.className = "cform";
  if (quoted) {
    const q = document.createElement("div");
    q.className = "cquote";
    q.textContent = "“" + (quoted.length > 160 ? quoted.slice(0, 160) + "…" : quoted) + "”";
    box.appendChild(q);
  }
  const ed2 = document.createElement("div");
  ed2.className = "crich";
  ed2.contentEditable = plain ? "plaintext-only" : "true";
  ed2.spellcheck = true;
  ed2.setAttribute("role", "textbox");
  ed2.setAttribute("aria-multiline", "true");
  richToDom(ed2, plain ? null : rich, start);
  if (!plain) {
    const bar = document.createElement("div");
    bar.className = "cbar";
    const fmt = (k) => {
      ed2.focus();
      document.execCommand("styleWithCSS", false, false);
      if (k === "h") {
        const sel = getSelection();
        let n = sel.anchorNode, on = null;
        while (n && n !== ed2) { if (n.nodeType === 1 && (n.tagName === "MARK" || (n.style && n.style.backgroundColor && n.style.backgroundColor !== "transparent"))) on = on || n; n = n.parentNode; }
        // the caret at the end of highlighted words: out of the highlighting, to type on without it
        if (on && sel.isCollapsed && sel.rangeCount) {
          const r = sel.getRangeAt(0), tail = document.createRange();
          tail.setStart(r.endContainer, r.endOffset);
          tail.setEnd(on, on.childNodes.length);
          if (!tail.toString()) {
            const z = document.createTextNode("\u200b");
            on.parentNode.insertBefore(z, on.nextSibling);
            const at = document.createRange();
            at.setStart(z, 1);
            at.collapse(true);
            sel.removeAllRanges();
            sel.addRange(at);
            return;
          }
        }
        document.execCommand("styleWithCSS", false, true);
        document.execCommand("hiliteColor", false, on ? "transparent" : "#fff176");
        document.execCommand("styleWithCSS", false, false);
      } else document.execCommand({ b: "bold", i: "italic", u: "underline" }[k]);
    };
    for (const [k, label, tip] of [["b", "B", "Bold (Ctrl+B)"], ["i", "I", "Italic (Ctrl+I)"], ["u", "U", "Underline (Ctrl+U)"], ["h", "H", "Highlight (Ctrl+Shift+H)"]]) {
      const bt = document.createElement("button");
      bt.type = "button";
      bt.className = "cfmt cfmt-" + k;
      bt.textContent = label;
      bt.title = tip;
      bt.addEventListener("mousedown", (e) => e.preventDefault());
      bt.onclick = () => fmt(k);
      bar.appendChild(bt);
    }
    box.appendChild(bar);
    ed2.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const which = e.shiftKey ? (k === "h" ? "h" : null) : ({ b: "b", i: "i", u: "u" }[k] || null);
      if (!which) return;
      e.preventDefault();
      e.stopPropagation();
      fmt(which);
    });
  }
  bulletKeys(ed2);
  box.appendChild(ed2);
  setTimeout(() => {
    ed2.focus();
    const r = document.createRange();
    r.selectNodeContents(ed2);
    r.collapse(false);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  }, 50);
  const v = await ask(title, box, [[button, "ok", true]]);
  if (!v) return null;
  const got = domToRich(ed2);
  return plain ? { text: got.text, rich: null } : got;
}

// Insert ▸ Comment (Ctrl+Alt+M): on the words selected (or the word at the caret)
async function addComment() {
  if (bookOn()) return bookComment();
  const p = A;
  const n = p.note;
  if (!n || !S.store || !S.store.isProject || !n.comments) {
    toast("Comments are for Ross Writer scenes and Word documents.");
    return;
  }
  let c = ed.caret(p.page);
  if (!c) { toast("Select the words the comment is on first."); return; }
  if (c.a.line === c.b.line && c.a.pos === c.b.pos) {
    // no selection: the word at the caret
    const t = ed.lineText(p.page.children[c.a.line]);
    let a = c.a.pos, b = c.a.pos;
    while (a > 0 && /[\p{L}\p{N}'’-]/u.test(t[a - 1])) a--;
    while (b < t.length && /[\p{L}\p{N}'’-]/u.test(t[b])) b++;
    if (a === b) { toast("Select the words the comment is on first."); return; }
    c = { a: { line: c.a.line, pos: a }, b: { line: c.a.line, pos: b } };
  }
  const lines = [...p.page.children].map((d) => ed.lineText(d));
  const words = lines.slice(c.a.line, c.b.line + 1).map((t, k, arr) =>
    t.slice(k === 0 ? c.a.pos : 0, k === arr.length - 1 ? c.b.pos : undefined)).join(" ").trim();
  const who = await askAuthor(false);
  if (!who) return;
  const got = await commentText("New Comment", words, "", "Add", null, !!S.store.isScriv);
  if (!got || !got.text.trim()) return;
  const { text, rich } = got;
  await flushSave();
  try {
    await queue(() => S.store.commentOp(n, { kind: "add", a: c.a, b: c.b, pageLines: [...p.page.children].map((d) => ed.lineText(d)), text, rich, ...who }));
  } catch (e) { dialog("New Comment", (e && e.message) || String(e)); return; }
  S.settings.showComments = true;
  saveSettings();
  renderComments();
  toast("Comment added.");
}

async function commentAction(p, c, kind) {
  const n = p.note;
  if (!n) return;
  let op = { kind, id: c.id };
  if (kind === "reply" || kind === "edit") {
    const who = kind === "reply" ? await askAuthor(false) : {};
    if (!who) return;
    const got = await commentText(kind === "reply" ? "Reply" : "Edit Comment", c.words, kind === "edit" ? c.text : "",
      kind === "reply" ? "Reply" : "Save", kind === "edit" ? c.rich : null, !!c.scriv);
    if (!got || (kind === "reply" && !got.text.trim())) return;
    op = { ...op, text: got.text, rich: got.rich, ...who };
  } else if (kind === "resolve") op.done = !c.done;
  else if (kind === "delete") {
    const replies = (n.comments || []).filter((x) => x.parent === c.id).length;
    if (!confirm(`Delete ${c.author ? c.author + "’s" : "this"} comment${replies ? ` and its ${replies} repl${replies === 1 ? "y" : "ies"}` : ""}?`)) return;
  }
  await flushSave();
  try { await queue(() => S.store.commentOp(n, op)); } catch (e) { dialog("Comments", (e && e.message) || String(e)); return; }
  renderComments();
  toast({ reply: "Reply added.", edit: "Comment changed.", resolve: op.done ? "Resolved." : "Reopened.", delete: "Comment deleted." }[kind]);
}

// the words a comment is on, found in the page, selected and scrolled to
function goToWords(p, words) {
  // (1.10.2) found however the page has them: note marks, pictures and runs of spaces left out on both sides
  const norm = (t) => t.replace(/\uE000[^\uE001]*\uE001/g, "").replace(/[\uFFFC\uE000-\uE0FF]/g, "").replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\s+/g, " ");
  const want = norm(words || "").trim().slice(0, 80);
  if (!want) { toast("That bookmark has no words beside it to find."); return false; }
  const lines = [...p.page.children];
  // the page's text, letter by letter, each kept letter with its place (line, letters in)
  let flat = "";
  const at = [];
  lines.forEach((d, i) => {
    const t = ed.lineText(d);
    for (let k = 0; k < t.length; k++) {
      const c = t[k];
      if (c === "\uE000") { const e = t.indexOf("\uE001", k); if (e > k) { k = e; continue; } }   // (a note's whole mark)
      if (c === "\uFFFC" || (c >= "\uE000" && c <= "\uE0FF")) continue;
      const n = norm(c);
      if (n === " " && flat.endsWith(" ")) continue;
      flat += n;
      at.push([i, k]);
    }
    if (!flat.endsWith(" ")) { flat += " "; at.push([i, t.length]); }
  });
  const k = flat.indexOf(want);
  if (k < 0) { toast("Those words aren't in the page any more."); return false; }
  const [l0, p0] = at[k], [l1, p1] = at[k + want.length - 1];
  const r = document.createRange();
  r.setStart(...ed.pointAt(lines[l0], p0));
  r.setEnd(...ed.pointAt(lines[l1], p1 + 1));
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  lines[l0].scrollIntoView({ block: "center" });
  return true;
}

// saved, or being saved, in the status bar
function showSaved() {
  const el = $("saved");
  const dirty = P.some((p) => p.dirty);
  el.textContent = !A.note ? "" : dirty ? "Saving…" : "Saved";
  el.classList.toggle("ok", !dirty && !!A.note);
}

// ------------------------------------------------------------------ word count (as the laptop counts)
// letters and digits, with ' ’ or - inside a word (don't, well-known) as one word
const WORD_RE = /[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu;
function wordsIn(text) { return (text.match(WORD_RE) || []).length; }

function pageWords(pg) {
  // (1.13.0) taken-out words (tracked) aren't counted
  const textOf = (d) => { if (!d.querySelector("del.tc")) return ed.lineText(d); const c = d.cloneNode(true); for (const x of c.querySelectorAll("del.tc")) x.remove(); return ed.lineText(c); };
  return [...pg.children].map(textOf).join("\n").split(md.OBJ).join("").split("\u200b").join("").replace(/\uE000[fe]-?\d+\uE001/g, "");
}

let wordsTimer = 0;
function wordsSoon() { clearTimeout(wordsTimer); wordsTimer = setTimeout(countWords, 300); if (typeof pageEndsSoon === "function") pageEndsSoon(); }

function countWords() {
  for (const p of P) {
    if (!p.note) { p.hwords.textContent = ""; continue; }
    const text = pageWords(p.page);
    const n = wordsIn(text);
    let msg = `${n.toLocaleString("en")} word${n === 1 ? "" : "s"} · ${text.replace(/\n/g, "").length.toLocaleString("en")} characters`;
    const sel = window.getSelection();
    if (sel.rangeCount && !sel.isCollapsed && p.page.contains(sel.anchorNode)) {
      const t = sel.toString().split(md.OBJ).join("").split("\u200b").join("");
      if (t.trim()) msg = `${wordsIn(t).toLocaleString("en")} of ${n.toLocaleString("en")} words`;
    }
    p.hwords.textContent = msg;
  }
  updateCorner();
}

// the words in a note (or the selected notes) and every note under it
async function countBranch() {
  const n = S.note;
  if (!n) return null;
  await flushSave();
  let total = 0, k = 0;
  await busy("Counting…", () => queue(async () => {
    await S.store.readAll([n, ...n.walk()]);
    for (const x of [n, ...n.walk()]) {
      const text = x.text;
      const t = md.finalLines(md.parse(text || "")).map((ln) => ln.runs.map((r) => (r.img ? "" : r.t)).join("")).join("\n");
      total += wordsIn(t.split(md.OBJ).join(""));
      k++;
    }
  }));
  alert(`“${n.title()}”${k > 1 ? ` and the ${k - 1} note${k === 2 ? "" : "s"} under it` : ""}:\n\n${total.toLocaleString("en")} words`);
  return total;
}

function titleNow(pg = page) {
  for (const div of pg.children) {
    const t = ed.lineText(div).split(md.OBJ).join("").trim();
    if (t) return t.slice(0, 80);
  }
  return "Untitled";
}

// ------------------------------------------------------------------ opening a note
async function openNote(note, pane = A) {
  if (TA) { ghostHide(); learnSoon(600); }
  if (!note) return;
  // (1.10.1) a book read as one page: its chapter there, not on its own
  if (bookOn() && S.settings.bookWhole && pane.joined && pane.joined.includes(note)) { bookScrollTo(note, 0, pane); markBookChapter(note); return; }
  await busy("Opening “" + note.title() + "”…", async () => {
    await flushSave();
    await queue(async () => {
      try { await S.store.read(note); } catch (e) { /* gone: show what we had */ }
    });
    pane.note = note;
    if (pane.joined) { pane.joined = null; pane.el.classList.remove("joined"); }
    S.settings[pane.k ? "open2" : "open"] = note.key();
    rememberRecent(note);
    const opened = expandTo(note);
    saveSettings();
    showText(note.text || "", pane);
    // the list redrawn only if a branch had to open to show it; otherwise just the current row moves
    if (opened || !markCurrent()) renderTree();
    updateHead();
    pane.scroller.scrollTop = 0;
  });
}

function markCurrent() {
  const tree = $("tree");
  const key = S.note && S.note.key();
  const row = key && tree.querySelector(`.row[data-key="${CSS.escape(key)}"]`);
  if (key && !row && !S.searching.trim()) return false;
  for (const r of tree.querySelectorAll(".row.cur")) r.classList.remove("cur");
  if (row) row.classList.add("cur");
  return true;
}

function showText(text, pane = A) {
  const lines = md.parse(text);
  const dir = pane.note.folderParts();
  for (const ln of lines) for (const r of ln.runs) if (r.img) r.img.target = md.resolvePicture(r.img.src, dir);
  pane.page.style.setProperty("--usz", String(pane.note.usz || 24));
  ed.renderLines(pane.page, lines);
  ed.relayout(pane.page);
  pane.page.contentEditable = pane.note.readOnly ? "false" : "true";
  pane.el.classList.toggle("readonly", !!pane.note.readOnly);
  loadPictures(pane.page);
  pane.page.dataset.loaded = "1";
  spellSoon(0);
  showPdfIn(pane);
  paintBookSoon();
  if (ED.project && pane.note && pane.note.changes && pane.note.changes.length) paintAuthors(pane.page, pane.note);   // (1.12.0)
  // (Review ▸ Original: the scene drawn as it was before its changes, to read)
  delete pane.page.dataset.orig;
  if (ED.project) { applyPageWidth(); pageEndsSoon(); }       // (1.14.0)
  histReset(pane);                                            // (1.26.1) Undo starts afresh with each note
  if (ED.project && markupView() === "original") {
    pane.page.contentEditable = "false";
    if (pane.note.changes && pane.note.changes.length && !pane.joined) {
      const orig = md.originalLines(md.parse(text), pane.note.changes);
      for (const ln of orig) for (const r of ln.runs || []) if (r.img) r.img.target = md.resolvePicture(r.img.src, dir);
      ed.renderLines(pane.page, orig);
      ed.relayout(pane.page);
      loadPictures(pane.page);
      pane.page.dataset.orig = "1";
    }
  }
}

// RossDraft 1.4: a PDF entry (research) shown in the page's place (research.js), read-only
async function showPdfIn(pane) {
  // (1.19.1: a research PDF's highlights and comments saved into it on leaving it, as a note is saved)
  if (pane.pdfv && pane.pdfv.dirty) { try { await pane.pdfv.saveMarks(); } catch (e) { /* said */ } }
  if (pane.pdfv) { try { pane.pdfv.destroy(); } catch (e) { /* gone */ } pane.pdfv = null; }
  if (pane.pdfbox) pane.pdfbox.hidden = true;
  pane.page.hidden = false;
  const n = pane.note;
  if (!ED.project || !n || !n.raw || !n.raw.pdf || pane.joined || !S.store || !S.store.pdfFile) return;
  const f = await S.store.pdfFile(n);
  if (!f || pane.note !== n) return;
  if (!pane.pdfbox) {
    pane.pdfbox = document.createElement("div");
    pane.pdfbox.className = "pdfbox";
    pane.page.parentNode.insertBefore(pane.pdfbox, pane.page.nextSibling);
  }
  pane.pdfbox.hidden = false;
  pane.page.hidden = true;
  try {
    const R = await busy("Opening the PDF…", () => import("./research.js?v=1.10.2"), { after: 400 });
    const v = await R.showPdf(pane.pdfbox, f, { hlColour: hlChosen(), onHlColour: (c) => { S.settings.hl = c; saveSettings(); }, share: sharePdf, save: saveFile, ask, toast, author: pdfAuthor, wordDoc: pdfWordDoc,
      saveBack: S.store.writePdf ? async (bytes) => { await S.store.writePdf(n, bytes); return n.title(); } : null });
    if (pane.note !== n) { v.destroy(); return; }
    pane.pdfv = v;
  } catch (e) {
    pane.pdfbox.hidden = true;
    pane.page.hidden = false;
    toast("The PDF couldn't be shown here: " + ((e && e.message) || e));
  }
}
// 1.19.0: File ▸ Open a PDF to Read…: any PDF, filling the window (research.js): read, Find, pictures out of it.
// Nothing is changed or kept; the notes or project come back as they were with Close (or any other command).
let reader = null;
async function choosePdf() {
  if (window.showOpenFilePicker) {
    pickStart("pdf");
    let fh = null;
    try {
      [fh] = await window.showOpenFilePicker({ id: "pdfread", multiple: false,
        types: [{ description: "PDF or PowerPoint", accept: { "application/pdf": [".pdf"],
          "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx", ".ppsx"] } }] });
    } catch (e) {
      if (e && e.name === "AbortError") return;
      fh = null;
    } finally { pickEnd(); }
    if (fh) { if (SLIDES_RE.test(fh.name)) await openSlides(await fh.getFile()); else await openPdfReader(await fh.getFile(), fh); return; }
  }
  $("file-pdf").click();
}

// 1.21.0: a PowerPoint presentation (.pptx), read and never changed: made into a PDF (pptx.js), each slide a page,
// and opened in the reader as any PDF is, with its highlights, comments, Present, drawing, zoom. Saving the marks
// keeps a marked copy as a PDF; the .pptx itself is left as it was.
const SLIDES_RE = /\.(pptx|ppsx|potx|pptm|ppsm)$/i;
async function openSlides(file) {
  try { await flushSave(); } catch (e) { /* saved as it may */ }
  if (!(await closeReader())) return null;
  let bytes;
  try {
    bytes = await busy(`Reading the slides of “${file.name}”…`, async (say) => {
      const P = await import("./pptx.js?v=1.10.2");
      return P.pptxToPdf(await file.arrayBuffer(), { onProgress: (k, n) => say(`Reading the slides of “${file.name}”… ${k} of ${n}`) });
    }, { after: 0 });
  } catch (e) {
    console.error(e);
    dialog("Open a PowerPoint File", `Couldn't read “${file.name}”.\n\n${(e && e.message) || e}`);
    return null;
  }
  const pdf = new File([bytes], file.name.replace(SLIDES_RE, ".pdf"), { type: "application/pdf" });
  const r = await openPdfReader(pdf, null);
  if (r) {
    r.slides = file.name;
    diag("pptx", `read ${file.name}: ${r.doc.numPages} slides`);
    toast(`“${file.name}”: read-only. Its highlights, comments and drawings stay here; Save keeps a marked copy as a PDF.`, 7000);
  }
  return r;
}
$("file-pdf").addEventListener("click", () => { S.picking = true; });
$("file-pdf").addEventListener("cancel", () => { S.picking = false; });
$("file-pdf").addEventListener("change", async (e) => {
  S.picking = false;
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (f) { if (SLIDES_RE.test(f.name)) await openSlides(f); else await openPdfReader(f); }
});

async function openPdfReader(file, handle = null) {
  if (!/\.pdf$/i.test(file.name || "") && file.type !== "application/pdf") {
    dialog("Open a PDF to Read", `“${file.name}” isn't a PDF.`);
    return null;
  }
  try { await flushSave(); } catch (e) { /* saved as it may */ }
  if (!(await closeReader())) return null;
  const box = document.createElement("div");
  $("reader").querySelector(".pdfscroll").appendChild(box);
  document.body.classList.add("reading");
  $("reader").hidden = false;
  try {
    const R = await busy("Opening the PDF…", () => import("./research.js?v=1.10.2"), { after: 400 });
    reader = await R.showPdf(box, file, { hlColour: hlChosen(), onHlColour: (c) => { S.settings.hl = c; saveSettings(); }, share: sharePdf, save: saveFile, ask, toast, close: closeReader,
      author: pdfAuthor, saveBack: handle ? (bytes) => writeBack(handle, bytes) : null, wordDoc: pdfWordDoc });
    reader.file = file;
    reader.handle = handle;
    diag("pdf", `opened ${file.name}: ${reader.doc.numPages} pages`);
    return reader;
  } catch (e) {
    closeReader();
    dialog("Open a PDF to Read", `“${file.name}” couldn't be opened: ${(e && e.message) || e}`);
    return null;
  }
}
// 1.19.1: highlights or comments not yet saved: asked first. Returns false if Cancel.
async function closeReader() {
  if (reader && reader.dirty) {
    const v = await ask("Highlights and comments", askText(`Save the highlights and comments in “${reader.file.name}”?`),
      [["Save", "save", true], ["Don't Save", "drop"]]);
    if (!v) return false;
    if (v === "save" && !(await reader.saveMarks())) return false;
  }
  if (reader) { try { reader.destroy(); } catch (e) { /* gone */ } reader = null; }
  $("reader").querySelector(".pdfscroll").textContent = "";
  $("reader").hidden = true;
  document.body.classList.remove("reading");
  return true;
}
// 1.19.2: a PDF's highlights and comments saved as a Word document (as Ross Writer's PDF window does), then Open It
async function pdfWordDoc(lines, base) {
  const blob = await busy("Making the Word document…", async () => (await wordModule()).writeDocx(lines, async () => null, base), { after: 0 });
  const saved = await saveFile(blob, md.safeName(base) + ".docx", "Word document", ".docx", blob.type);
  if (saved) await offerToOpen("The highlights and comments");
  return saved;
}
// whose highlights and comments they are: the name you're asked for once (as for comments in your notes)
async function pdfAuthor() {
  try { const a = await askAuthor(); return (a && a.author) || ""; } catch (e) { return ""; }
}
// a PDF opened from a file this browser may write to: saved back into it (asked once, as Chrome asks)
async function writeBack(h, bytes) {
  try {
    if (h.queryPermission && (await h.queryPermission({ mode: "readwrite" })) !== "granted") {
      if (!h.requestPermission || (await h.requestPermission({ mode: "readwrite" })) !== "granted") return null;
    }
    const w = await h.createWritable();
    await w.write(bytes);
    await w.close();
    return h.name;
  } catch (e) {
    diag("pdf", "couldn't write back: " + ((e && e.message) || e));
    return null;            // (then a copy is offered)
  }
}
window.addEventListener("beforeunload", (e) => {
  if ((reader && reader.dirty) || P.some((p) => p && p.pdfv && p.pdfv.dirty)) { e.preventDefault(); e.returnValue = ""; }
});
// the bar's buttons (New, Open, Save, Undo, Writing / Page…) are the notes': pressed while reading, the PDF is put away first
for (const id of ["rwbar", "toolbar"]) {
  const el = $(id);
  if (el) el.addEventListener("click", (e) => {
    // (only the ones that only change how things look leave the PDF open: light or dark, the command list)
    // 1.20.1: Undo / Redo while reading: the PDF's highlights and comments (the note behind isn't touched)
    const ur = reader && e.target.closest('[data-rw="undo"], [data-rw="redo"], [data-cmd="undo"], [data-cmd="redo"]');
    if (ur) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (/undo/.test(ur.dataset.rw || ur.dataset.cmd)) reader.undo(); else reader.redo();
      return;
    }
    if (reader && e.target.closest("button, select") && !e.target.closest('#rw-cmd, #b-dark, [data-rw="dark"]')) {
      if (reader.dirty) { e.preventDefault(); e.stopImmediatePropagation(); closeReader(); return; }   // (asked first; then press it again)
      closeReader();
    }
  }, true);
}
// while a PDF is being read: Ctrl+F finds in it; keys that would change the (hidden) note do nothing
document.addEventListener("keydown", (e) => {
  if (!reader || $("reader").hidden || !$("dialog").hidden) return;
  const c = e.ctrlKey || e.metaKey;
  if (c && !e.altKey && (e.key === "f" || e.key === "F" || e.code === "KeyF")) { e.preventDefault(); e.stopImmediatePropagation(); reader.focusFind(); return; }
  if (c && !e.altKey && !e.shiftKey && (e.key === "s" || e.key === "S" || e.code === "KeyS")) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (reader.dirty) reader.saveMarks();                     // (1.19.1: the PDF's highlights and comments)
    return;
  }
  if (c && e.shiftKey && !e.altKey && (e.key === "d" || e.key === "D" || e.code === "KeyD")) return;   // (1.19.2: light or dark, as ever)
  if (c && !e.altKey && (e.key === "z" || e.key === "Z" || e.key === "y" || e.key === "Y") && !(document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName))) {
    e.preventDefault(); e.stopImmediatePropagation();          // (1.20.1: the PDF's highlights and comments)
    if (/z/i.test(e.key) && !e.shiftKey) reader.undo(); else reader.redo();
    return;
  }
  if (c && !e.altKey && !e.shiftKey && /^(c|a|p|k|o)$/i.test(e.key)) {
    if (/^a$/i.test(e.key) && !(document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName))) e.preventDefault();
    if (/^[ck]$/i.test(e.key) || /^o$/i.test(e.key)) return;    // copy, the command list, Open: as ever
    if (/^p$/i.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); }
    else e.stopImmediatePropagation();
    return;
  }
  if (c || e.altKey) e.stopImmediatePropagation();          // (the note's own shortcuts: not while reading)
}, true);

async function sharePdf(file) {
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: file.name }); return; } catch (e) { if (e && e.name === "AbortError") return; }
  }
  const saved = await saveFile(file, file.name, "PDF", ".pdf", "application/pdf");
  if (saved) toast("Saved " + saved);
}

// File ▸ Export Project… (as Ross Writer's): a Ross Writer project (a copy; from Scrivener, one made from it),
// readable folders, or a Scrivener project (export.js). The project itself is never changed.
async function exportProject() {
  if (!draftOn() && !bookOn()) { toast("Export Project is for a Ross Writer or Scrivener project, or an e-book: open one first."); return; }
  if (!window.showDirectoryPicker) { dialog("Export Project", "This browser can't make folders on this device."); return; }
  await flushSave();
  const X = await import("./export.js?v=1.10.2");
  const scr = !!(S.store.isScriv || S.store.isEpub);
  const box = document.createElement("div");
  box.className = "choose";
  const p = document.createElement("p");
  p.textContent = `Export “${S.store.label}” as:`;
  box.appendChild(p);
  const opts = [["copy", X.KINDS.copy.label, scr ? X.KINDS.copy.scriv : X.KINDS.copy.rw],
    ["readable", X.KINDS.readable.label, X.KINDS.readable.all], ...(S.store.isScriv ? [] : [["scrivener", X.KINDS.scrivener.label, X.KINDS.scrivener.rw]])];
  opts.forEach(([v, label, what], k) => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="radio" name="xk" value="${v}"${k ? "" : " checked"}> <span><b>${escapeHtml(label)}</b><br><small>${escapeHtml(what)}</small></span>`;
    box.appendChild(l);
  });
  const n2 = document.createElement("p");
  n2.className = "muted";
  n2.textContent = "Next you choose where: a new folder named after the project is made there. Nothing there is overwritten, and the project itself isn't changed.";
  box.appendChild(n2);
  if (await ask("Export Project", box, [["Choose Where…", "go", true]]) !== "go") return;
  const kind = box.querySelector("input[name=xk]:checked").value;
  let where;
  try { where = await window.showDirectoryPicker({ id: "rdexport", mode: "readwrite" }); } catch (e) {
    if (e && e.name !== "AbortError") dialog("Export Project", `The folder picker didn't open.\n\n${(e && e.message) || e}`);
    return;
  }
  return exportProjectTo(kind, where);
}
async function exportProjectTo(kind, where) {
  const X = await import("./export.js?v=1.10.2");
  let got;
  try {
    got = await busy("Exporting…", (say) => queue(async () => {
      const prog = (k, n) => say(`Exporting: ${k} of ${n}`);
      if (kind === "copy") return X.exportRoss(S.store, where, prog);
      if (kind === "readable") return X.exportReadable(S.store, where, prog);
      return X.exportScrivener(S.store, where, prog);
    }), { after: 0 });
  } catch (e) {
    dialog("Export Project", `The project couldn't be exported.\n\n${(e && e.message) || e}`);
    return null;
  }
  const what = kind === "readable" ? "readable folders" : kind === "scrivener" ? "a Scrivener project" : "a Ross Writer project";
  const q = document.createElement("div");
  q.textContent = `Exported as ${what}: “${got.dir.name}” in “${where.name}”.`;
  if (kind !== "readable" && !RN_TEST_NOASK) {
    if (await ask("Export Project", q, [["Open It", "open"], ["OK", "ok", true]]) === "open") await openProject(got.dir, got.file);
  } else toast(q.textContent, 6000);
  return got;
}
let RN_TEST_NOASK = false;

// Notes ▸ Add a PDF…: a research PDF as an entry where you are (copied into the project, left out of Compile)
function addPdfEntry() {
  if (!draftOn() || !S.store.addPdf) { toast("A PDF entry goes into a Ross Writer or Scrivener project: open one first."); return; }
  const inp = document.createElement("input");
  inp.type = "file";
  inp.accept = ".pdf,application/pdf";
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") { dialog("Add a PDF", `“${f.name}” isn't a PDF.`); return; }
    await flushSave();
    const cur = S.note;
    const parent = cur ? cur.parent : S.store.root;
    const index = cur ? parent.children.indexOf(cur) + 1 : parent.children.length;
    let n;
    try { n = await busy("Adding “" + f.name + "”…", () => queue(() => S.store.addPdf(parent, index, f.name.replace(/\.pdf$/i, ""), f)), { after: 0 }); } catch (e) {
      dialog("Add a PDF", `Couldn't add it.\n\n${(e && e.message) || e}`);
      return;
    }
    renderTree();
    await openNote(n);
    toast(`“${n.title()}” is in the project (left out of Compile).`);
  };
  inp.click();
}

// ------------------------------------------------------------------ spelling
// "ross": Ross Note's own British English check (the laptop's dictionary, your words shared through the
// RossNotes folder); "device": the tablet's own spell checker; "off": none.
const DICT_FILE = "Ross Note dictionary.txt";
let spellTimer = 0, dictTime = 0;
const spellMode = () => S.settings.spell || "ross";

function applySpellMode() {
  for (const p of P) p.page.spellcheck = spellMode() === "device";
  if (spellMode() !== "ross") {
    if (window.CSS && CSS.highlights) CSS.highlights.delete("spell");
    hideSpellBar();
    return;
  }
  if (!spell.ready()) {
    busy("Loading the dictionary…", () => spell.load(), { after: 800, quiet: true })
      .then(() => readDictionary()).then(() => spellSoon(0))
      .catch((e) => toast("The spelling dictionary couldn't be loaded: " + (e.message || e) + ". Spelling isn't checked."));
  } else spellSoon(0);
}

// your own words: the dictionary file in the RossNotes folder (read again when another device changes it)
async function readDictionary(force = false) {
  if (!S.store && !S.notes) return;
  const home = S.notes || (S.store && S.store.readTop ? S.store : null);
  if (!home) return;
  const [text, when] = await home.readTop(DICT_FILE);
  if (!force && when && when === dictTime) return;
  dictTime = when;
  spell.setOwn(text ? text.split(/\r?\n/) : []);
  spellSoon(0);
}

async function saveDictionary() {
  const text = spell.ownWords().join("\n") + "\n";
  const home = S.notes || (S.store && S.store.writeTop ? S.store : null);
  if (!home) { toast("Open your notes once first: your dictionary is kept in the RossNotes folder."); return; }
  try { await queue(async () => { dictTime = await home.writeTop(DICT_FILE, text); }); } catch (e) { /* the queue said so */ }
}

function spellSoon(ms = 600) {
  clearTimeout(spellTimer);
  spellTimer = setTimeout(spellCheckNow, ms);
}

// every misspelt word in the open notes, underlined (the page itself is never changed)
function spellCheckNow() {
  if (!(window.CSS && CSS.highlights && window.Highlight)) return;
  if (spellMode() !== "ross" || !spell.ready()) { CSS.highlights.delete("spell"); return; }
  const ranges = [];
  for (const p of P) {
    if (!p.note || p.el.hidden) continue;
    for (const div of p.page.children) {
      if (div.dataset.code) continue;
      const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (node.parentElement && node.parentElement.closest("code, pre")) continue;
        const code = dictAt(node, p);                    // (1.15.0) the words' language
        if (!code) continue;
        if (!spell.ready(code)) { wantDict(code); continue; }
        for (const [a, b, w] of spell.wordsIn(node.data)) {
          if (spell.ok(w, code)) continue;
          const r = new Range();
          r.setStart(node, a);
          r.setEnd(node, b);
          ranges.push(r);
        }
      }
    }
  }
  S.spellRanges = ranges;
  if (ranges.length) CSS.highlights.set("spell", new Highlight(...ranges));
  else CSS.highlights.delete("spell");
}

// the misspelt word at a place in the page, if there is one
function misspeltAt(node, offset) {
  for (const r of S.spellRanges || []) {
    if (r.startContainer === node && offset >= r.startOffset && offset <= r.endOffset && r.toString()) return r;
  }
  return null;
}

// a bar of suggestions under the word: tap one, or add the word to your dictionary, or ignore it
function showSpellBar(range) {
  const word = range.toString();
  const bar = $("spellbar");
  bar.textContent = "";
  const sug = spell.suggest(word, 6, dictAt(range.startContainer));
  const btn = (label, cls, fn) => {
    const b = document.createElement("button");
    b.className = cls;
    b.textContent = label;
    b.addEventListener("pointerdown", (e) => e.preventDefault());        // the caret stays in the note
    b.onclick = () => { hideSpellBar(); fn(); };
    bar.appendChild(b);
  };
  for (const x of sug) btn(x, "sug", () => replaceWord(range, x));
  if (!sug.length) { const n = document.createElement("span"); n.className = "none"; n.textContent = "No suggestions"; bar.appendChild(n); }
  btn("Add to Dictionary", "act", () => { spell.addOwn(word); saveDictionary(); spellSoon(0); toast(`“${word}” is in your dictionary.`); });
  btn("Ignore", "act", () => { spell.ignore(word); spellSoon(0); });
  bar.hidden = false;
  const r = range.getBoundingClientRect(), z = uiz();
  const top = r.bottom + 8 + bar.offsetHeight * z > window.innerHeight ? r.top - bar.offsetHeight * z - 8 : r.bottom + 8;
  putAt(bar, Math.max(8, Math.min(r.left, window.innerWidth - bar.offsetWidth * z - 8)), Math.max(8, top));
  S.spellBarFor = range;
}

function hideSpellBar() {
  const bar = $("spellbar");
  if (bar) bar.hidden = true;
  S.spellBarFor = null;
}

function replaceWord(range, text) {
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  document.execCommand("insertText", false, text);
  spellSoon(0);
}

// a tap (or a click) in a misspelt word brings up its suggestions; right-click too, on the laptop
document.addEventListener("selectionchange", () => {
  if (spellMode() !== "ross" || !spell.ready()) return;
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) { hideSpellBar(); return; }
  const node = sel.anchorNode;
  if (!node || node.nodeType !== 3 || !P.some((p) => p.page.contains(node))) { hideSpellBar(); return; }
  if (S.typing) return;
  if (lastPointer !== "touch" || Date.now() - lastPointerAt > 1500) { hideSpellBar(); return; }
  const r = misspeltAt(node, sel.anchorOffset);
  if (r && r !== S.spellBarFor) showSpellBar(r);
  else if (!r) hideSpellBar();
});
for (const p of P) {
  p.page.addEventListener("input", () => {
    S.typing = true;
    hideSpellBar();
    clearTimeout(S.typingTimer);
    S.typingTimer = setTimeout(() => { S.typing = false; }, 900);
    spellSoon(700);
  });
  p.page.addEventListener("contextmenu", (e) => pageMenu(e, p));
  p.scroller.addEventListener("scroll", hideSpellBar, { passive: true });
}

function showDictionary() {
  const box = document.createElement("div");
  box.className = "choose";
  const words = spell.ownWords();
  const p = document.createElement("p");
  p.textContent = words.length
    ? `${words.length} word${words.length === 1 ? "" : "s"} you've added. They're kept in “${DICT_FILE}” in your RossNotes folder, ` +
      "so the laptop's Ross Note knows them too. Untick any to take them out."
    : `None yet. A word you add (tap it, then Add to Dictionary) is kept in “${DICT_FILE}” in your RossNotes folder, ` +
      "so the laptop's Ross Note knows it too.";
  box.appendChild(p);
  const list = document.createElement("div");
  list.className = "picklist";
  for (const w of words) {
    const l = document.createElement("label");
    l.innerHTML = '<input type="checkbox" checked> ';
    l.querySelector("input").dataset.word = w;
    l.append(w);
    list.appendChild(l);
  }
  if (words.length) box.appendChild(list);
  ask("Your Dictionary", box, words.length ? [["Save", "go", true]] : []).then((v) => {
    if (v !== "go") return;
    const keep = [...list.querySelectorAll("input:checked")].map((i) => i.dataset.word);
    if (keep.length === words.length) return;
    spell.setOwn(keep);
    saveDictionary();
    spellSoon(0);
  });
}

async function loadPictures(pg = page) {
  await Promise.all([...pg.querySelectorAll("img.pic:not([data-loaded])")].map((img) => loadPicture(img)));
}

async function loadPicture(img) {
  {
    img.dataset.loaded = "1";
    let parts = img.dataset.target ? img.dataset.target.split("/") : null;
    let file = null;
    if (parts) {
      try { file = await S.store.pictureFile(parts); } catch (e) {
        // as the laptop does: look in Pictures for a file of that name
        const alt = [PICTURES, parts[parts.length - 1]];
        try { file = await S.store.pictureFile(alt); img.dataset.target = alt.join("/"); parts = alt; } catch (e2) { /* missing */ }
      }
    }
    if (!file) {
      img.classList.add("missing");
      img.alt = "Picture not found: " + md.unquote(img.dataset.src.split("/").pop() || "");
      return;
    }
    const key = parts.join("/") + "@" + file.lastModified;
    let url = S.urls.get(key);
    if (!url) { url = URL.createObjectURL(file); S.urls.set(key, url); }
    img.onload = () => sizePicture(img);
    img.src = url;
  }
}

function sizePicture(img) {
  const share = { small: 1 / 3, medium: 0.6 }[img.dataset.size];
  const nat = img.naturalWidth;
  img.style.width = share && nat ? `min(${(share * 100).toFixed(1)}%, ${nat}px)` : "";
}

// ------------------------------------------------------------------ saving
function changed(pane = A) {
  if (!pane.note || pane.note.readOnly) return;
  histChanged(pane);
  pane.dirty = true;
  if (TA && S.settings.predict && !TA.timer) learnSoon();
  if (pane.note.fnotes && !pane.joined) { ed.numberNotes(pane.page); fnotesSoon(pane); }
  clearTimeout(pane.timer);
  pane.timer = setTimeout(() => queue(() => saveNow(pane)), SAVE_AFTER_MS);
  showSaved();
  // the title in the list and the head, as you type
  const row = $("tree").querySelector(`.row[data-key="${CSS.escape(pane.note.key())}"] .lbl`);
  const t = titleNow(pane.page);
  if (row && row.textContent !== t) row.textContent = t;
  // the same note in the other half follows as you type
  for (const q of P) if (q !== pane && q.note === pane.note) mirrorSoon(pane, q);
  updateHead();
}

// the other half shows what this half has: at most one redraw per frame
function mirrorSoon(from, to) {
  if (to.mirrorDue) return;
  to.mirrorDue = true;
  requestAnimationFrame(() => {
    to.mirrorDue = false;
    if (to.note !== from.note || document.activeElement === to.page) return;
    const top = to.scroller.scrollTop;
    ed.renderLines(to.page, ed.readLines(from.page));
    ed.relayout(to.page);
    // pictures: the ones already showing in the first half, not read again
    const have = [...from.page.querySelectorAll("img.pic")];
    [...to.page.querySelectorAll("img.pic")].forEach((img, k) => {
      const src = have[k];
      if (!src || !src.dataset.loaded) return;
      img.dataset.loaded = "1";
      if (src.classList.contains("missing")) { img.classList.add("missing"); img.alt = src.alt; return; }
      img.onload = () => sizePicture(img);
      img.src = src.src;
    });
    loadPictures(to.page);
    to.scroller.scrollTop = top;
  });
}

function flushSave() {
  for (const p of P) clearTimeout(p.timer);
  return queue(async () => { for (const p of P) await saveNow(p); });
}

async function saveNow(pane) {
  try { await saveNowIn(pane); } finally { showSaved(); goalSoon(); }
}
async function saveNowIn(pane) {
  if (!pane.dirty || !pane.note) return;
  if (pane.joined) return saveJoined(pane);
  if (pane.note.readOnly) { pane.dirty = false; return; }
  pane.dirty = false;
  const note = pane.note;
  const lines = ed.readLines(pane.page);
  const text = md.serialize(lines, { dir: note.folderParts() });
  if (text !== note.text || note.fnDirty) {
    const now = await S.store.peek(note);
    if (now && now.modified !== note.modified && now.text !== note.text && now.text !== text) {
      // changed on the laptop too since we read it: theirs is kept, not lost
      await S.store.keepConflict(note, now.text);
      toast(S.store.isProject ? "This scene had also changed on another device; that version is kept in the project's Trash folder."
        : "This note had also changed on another device; that version is kept in the .trash folder.");
    }
    await S.store.write(note, text);
    // the same note open in the other pane shows what was just saved
    for (const q of P) if (q !== pane && q.note === note && !q.dirty) refill(q);
    // a scene's comments as the saved file has them now (one on deleted words is gone)
    if (note.comments) renderComments();
  }
  const title = md.titleOfLines(lines) || "Untitled";
  if (md.safeName(title) !== note.name) {
    const old = note.key();
    if (await S.store.rename(note, title)) {
      rekey(old, note.key());
      for (const q of P) if (q.note === note) S.settings[q.k ? "open2" : "open"] = note.key();
      saveSettings();
      renderTree();
    }
  }
}

// a pane shows its note again, keeping its place (and the caret, if it's there)
function refill(q) {
  if (q.joined) {
    const top = q.scroller.scrollTop, had = document.activeElement === q.page, c = had ? ed.caret(q.page) : null;
    showJoined(q);
    q.scroller.scrollTop = top;
    if (had) ed.setCaret(q.page, c);
    return;
  }
  const top = q.scroller.scrollTop;
  const had = document.activeElement === q.page;
  const c = had ? ed.caret(q.page) : null;
  showText(q.note.text || "", q);
  q.scroller.scrollTop = top;
  if (had) ed.setCaret(q.page, c);
}

function rekey(oldKey, newKey) {
  S.settings.expanded = S.settings.expanded.map((k) => (k === oldKey ? newKey : k.startsWith(oldKey + "/") ? newKey + k.slice(oldKey.length) : k));
}

// ------------------------------------------------------------------ changes made elsewhere
let lastRefresh = 0;
async function refresh(force = false) {
  if (!S.store) return;
  // back from one of Ross Note's own pickers (a picture, a file to import): nothing else changed meanwhile
  if (!force && (S.picking || Date.now() - lastRefresh < 3000)) return;
  lastRefresh = Date.now();
  await busy("Checking for changes…", () => refreshNow(), { after: 600, quiet: true });
}

async function refreshNow() {
  if (spellMode() === "ross" && spell.ready()) readDictionary();
  await flushSave();
  await queue(async () => {
    const was = P.map((p) => [p.note && p.note.key(), p.note && p.note.text]);
    await S.store.scan();
    let told = false;
    P.forEach((p, k) => {
      const [key, shown] = was[k];
      const n = key && S.store.find(key);
      if (n) {
        p.note = n;
        if (!p.dirty && n.text !== shown) {
          refill(p);
          if (!told) toast("Read again: changed on another device.");
          told = true;
        }
      } else if (key) {
        p.note = null;
        const first = S.store.root.children[0];
        if (first) setTimeout(() => openNote(first, p));
        else p.page.textContent = "";
      }
    });
  });
  renderTree();
  updateHead();
  updateCount();
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushSave().then(() => setTimeout(() => { if (wordDue.size) wordFlush(); }, 50));
  else { refresh(); setTimeout(() => { S.picking = false; }, 1500); }
});
window.addEventListener("pagehide", () => flushSave());

// ------------------------------------------------------------------ notes: new, move, delete
async function newNote(under) {
  if (S.store && S.store.isDoc) { toast("A Word document opened by itself is one page. File ▸ Back to My Notes for notes."); return; }
  await flushSave();
  const cur = S.note;
  let note;
  await queue(async () => {
    let parent, index;
    if (!cur) { parent = S.store.root; index = parent.children.length; }
    else if (under) { parent = cur; index = cur.children.length; }
    else { parent = cur.parent; index = parent.children.indexOf(cur) + 1; }
    note = await S.store.newNote(parent, index, "");
  });
  await openNote(note);
  page.focus();
  updateCount();
}

async function moveNote(how) {
  if (S.store && S.store.isDoc) { toast("A Word document opened by itself is one page. File ▸ Back to My Notes for notes."); return; }
  const n = S.note;
  if (!n) return;
  await flushSave();
  const parent = n.parent, sib = parent.children, i = sib.indexOf(n);
  let target = null, index = 0;
  if (how === "up" && i > 0) { target = parent; index = i - 1; }
  else if (how === "down" && i < sib.length - 1) { target = parent; index = i + 2; }
  else if (how === "out" && !parent.isRoot()) { target = parent.parent; index = target.children.indexOf(parent) + 1; }
  else if (how === "in" && i > 0) { target = sib[i - 1]; index = target.children.length; }
  if (!target) return;
  return moveTo(n, target, index);
}

// a note (and the notes under it) to its new place: under target, at index (also drag and drop)
async function moveTo(n, target, index) {
  await flushSave();
  if (n === target || [...n.walk()].includes(target)) return;
  const moving = [n, ...n.walk()];
  const before = moving.map((x) => ({ x, dir: x.folderParts(), text: x.text }));
  const oldKey = n.key();
  await queue(async () => {
    if (!(await S.store.move(n, target, index))) return;
    // a note that moved up or down a level: its picture links made right for where it is now
    for (const b of before) {
      if (!b.text || !b.text.includes("![")) continue;
      const lines = md.parse(b.text);
      for (const ln of lines) for (const r of ln.runs) if (r.img) r.img.target = md.resolvePicture(r.img.src, b.dir);
      const t2 = md.serialize(lines, { dir: b.x.folderParts() });
      if (t2 !== b.text) await S.store.write(b.x, t2);
    }
  });
  rekey(oldKey, n.key());
  if (!target.isRoot()) S.settings.expanded = [...new Set([...S.settings.expanded, target.key()])];
  S.settings.open = n.key();
  saveSettings();
  for (const p of P) if (p.note && moving.includes(p.note)) { S.settings[p.k ? "open2" : "open"] = p.note.key(); refill(p); }
  saveSettings();
  renderTree();
  updateHead();
}

async function deleteNote() {
  if (S.store && S.store.isDoc) { toast("A Word document opened by itself is one page. File ▸ Back to My Notes for notes."); return; }
  const n = S.note;
  if (!n) return;
  const under = [...n.walk()].length;
  const proj = S.store.isProject;
  if (!confirm(`Delete “${n.title()}”${under ? ` and the ${under} ${proj ? "entr" + (under === 1 ? "y" : "ies") : "note" + (under === 1 ? "" : "s")} under it` : ""}?\n\n` +
    (proj ? "Its Word file goes to the project's Trash folder, as in Ross Writer." : "It goes to the .trash folder inside RossNotes, in case."))) return;
  await flushSave();
  const parent = n.parent, i = parent.children.indexOf(n);
  const gone = [n, ...n.walk()];
  await queue(() => S.store.delete(n));
  const next = parent.children[Math.min(i, parent.children.length - 1)] || (parent.isRoot() ? null : parent) ||
    S.store.root.children[0];
  for (const p of P) {
    if (!p.note || !gone.includes(p.note)) continue;
    p.note = null;
    p.dirty = false;
    if (next) await openNote(next, p);
    else p.page.textContent = "";
  }
  if (!next) await newNote(false);
  renderTree();
  updateCount();
}

async function makeWelcome() {
  const text = `# Welcome to Ross Note
${md.longDate()}

The first line of a note is its title, in the list on the left.

## On the tablet
- **New** makes a note; the buttons over the list add one under this note, move it up, down, out or in, or delete it
- **B**, **I**, **U**, **S**, **H** bold, italic, underline, strikethrough, ==highlight==
- **H1**, **H2**, **H3** headings, **¶** normal text; **• List**, **1. List**, **❝ Quote**
- **Date** puts in today's date; **Picture** adds a photo (tap it for small, medium or full width)
- **⋯** has line spacing, light or dark, printing and the folder

## Markdown as you type
Start a line with # , ## or ### for a heading, - for a bullet, 1. for a numbered list, > for a quote. Type \\*\\*bold\\*\\*, \\*italic\\*, \\=\\=highlight\\=\\= or \\~\\~strikethrough\\~\\~ and it changes as you finish.

Your notes are the Markdown files in this folder, one for each note, the same as on the laptop.
`;
  const n = await S.store.newNote(S.store.root, 0, text);
  await S.store.rename(n, md.titleOf(text));
}

// ------------------------------------------------------------------ formatting
function exec(cmd, val) {
  page.focus();
  document.execCommand("styleWithCSS", false, false);
  document.execCommand(cmd, false, val);
}

function flagsAtCaret() {
  const sel = window.getSelection();
  if (!sel.rangeCount) return new Set();
  let n = sel.getRangeAt(0).startContainer;
  if (n.nodeType === 1 && n.childNodes[sel.getRangeAt(0).startOffset]) n = n.childNodes[sel.getRangeAt(0).startOffset];
  const line = ed.lineOf(n, page);
  if (!line) return new Set();
  const f = new Set();
  for (let e = n.nodeType === 3 ? n.parentNode : n; e && e !== line; e = e.parentNode) {
    const tg = e.tagName;
    if (tg === "B" || tg === "STRONG") f.add("b");
    if (tg === "I" || tg === "EM") f.add("i");
    if (tg === "U") f.add("u");
    if (tg === "S" || tg === "STRIKE" || tg === "DEL") f.add("s");
    if (e.style && e.style.backgroundColor && !/transparent|rgba\(0, 0, 0, 0\)/.test(e.style.backgroundColor)) f.add("h");
    if (e.style && (e.style.fontWeight === "bold" || +e.style.fontWeight >= 600)) f.add("b");
  }
  return f;
}

function toggleHighlight() {
  if (bookOn()) return bookHighlight("toggle");        // (1.10.0) a book: a highlight of yours
  page.focus();
  const on = flagsAtCaret().has("h");
  if (!on && hlChosen() !== "yellow") { setWordsLook("hc:", hlChosen()); return; }     // (1.27.2) your colour
  document.execCommand("styleWithCSS", false, true);
  document.execCommand("hiliteColor", false, on ? "transparent" : ed.HL);
  document.execCommand("styleWithCSS", false, false);
  tidyStyles();
  afterEdit();
}

// remove the "no highlight" spans the browser leaves behind
function tidyStyles() {
  for (const sp of page.querySelectorAll("span[style]")) {
    const st = sp.style;
    if (st.backgroundColor === "transparent" || st.backgroundColor === "rgba(0, 0, 0, 0)") st.removeProperty("background-color");
    if (!sp.getAttribute("style").trim()) sp.replaceWith(...sp.childNodes);
  }
}

function setBlock(kind) {
  page.focus();
  const lines = ed.selectedLines(page);
  if (!lines.length) return;
  const all = lines.every((d) => d.dataset.kind === kind);
  for (const d of lines) {
    delete d.dataset.mark;
    delete d.dataset.raw;
    delete d.dataset.code;
    if (kind && !all) d.dataset.kind = kind; else delete d.dataset.kind;
    if (kind && kind[0] === "h" && !all) {
      // headings are bold already: bold inside them means nothing
      for (const b of d.querySelectorAll("b,strong")) b.replaceWith(...b.childNodes);
    }
  }
  afterEdit();
}

// alignment: the lines the selection touches; pressed again (or Left) back to the left
function setAlign(align) {
  page.focus();
  const lines = ed.selectedLines(page).filter((d) => !d.dataset.code);
  if (!lines.length) return;
  const all = align && lines.every((d) => d.dataset.align === align);
  for (const d of lines) {
    if (align && !all) d.dataset.align = align; else delete d.dataset.align;
  }
  afterEdit();
  const what = { center: "Centred", right: "Aligned right", justify: "Justified" }[align && !all ? align : ""] || "Aligned left";
  toast(what, 900);
}

function clearFormatting() {
  page.focus();
  document.execCommand("removeFormat");
  document.execCommand("unlink");
  tidyStyles();
  afterEdit();
}

function insertText(s) {
  page.focus();
  document.execCommand("insertText", false, s);
}

function afterEdit() {
  ed.tidy(page);
  ed.relayout(page);
  changed();
  updateButtons();
}

function updateButtons() {
  const f = flagsAtCaret();
  for (const b of document.querySelectorAll("#toolbar .fmt")) {
    const k = { bold: "b", italic: "i", underline: "u", strike: "s", highlight: "h" }[b.dataset.cmd];
    b.classList.toggle("on", f.has(k));
  }
}


// ------------------------------------------------------------------ RossDraft 1.9.0: the words' own look
// Font… (Ctrl+D: the font and size of the chosen words, as in Word and Ross Writer), Grow / Shrink Font
// (Ctrl+Shift+> / <, with words chosen), Text Colour, Highlight Colour, Superscript (Ctrl+.), Subscript (Ctrl+,),
// Line Spacing for the paragraphs, Page Break (Ctrl+Enter) and Start on New Page. Written into the Word file
// (wordpatch: rFonts, sz, color, highlight, vertAlign; spacing, pageBreakBefore, a page-break run).
const WORD_FONTS = ["Cambria", "Calibri", "Times New Roman", "Georgia", "Garamond", "EB Garamond", "Book Antiqua",
  "Palatino Linotype", "Baskerville Old Face", "Arial", "Helvetica", "Verdana", "Tahoma", "Courier New", "Courier Prime",
  "Literata", "Lora", "Source Serif 4", "Inter"];
const FONT_SIZES = [8, 9, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 22, 24, 28, 32, 36, 48, 72];
const TEXT_COLOURS = [["Automatic", null], ["Black", "000000"], ["Dark Red", "C00000"], ["Red", "FF0000"],
  ["Orange", "C55A11"], ["Gold", "BF9000"], ["Green", "00B050"], ["Dark Green", "375623"], ["Blue", "0070C0"],
  ["Dark Blue", "1F3864"], ["Purple", "7030A0"], ["Grey", "7F7F7F"]];
const HL_COLOURS = [["Yellow", "yellow"], ["Green", "green"], ["Turquoise", "cyan"], ["Pink", "magenta"], ["Grey", "lightGray"]];
function hasWordsChosen() {
  const sel = window.getSelection();
  return !!sel.rangeCount && !sel.isCollapsed && P.some((p) => p.page.contains(sel.anchorNode));
}
function lookRO() { return page.contentEditable === "false" || !!(A.note && A.note.readOnly) || !!cellOfSel() && tableRO(); }
// is this element one that gives the words a look of this kind (c:, font:, sz:, hc:)?
function givesLook(el, pre) {
  if (!el || el.nodeType !== 1) return false;
  if (el.dataset && el.dataset.rd) return el.dataset.rd.startsWith(pre);
  if (pre === "hc:") return !!(el.dataset && el.dataset.hc) || el.tagName === "MARK" || (el.style && !!el.style.backgroundColor && el.style.backgroundColor !== "transparent");
  if (el.tagName === "FONT") return (pre === "c:" && el.hasAttribute("color")) || (pre === "font:" && el.hasAttribute("face"));
  const st = el.style;
  return !!st && ((pre === "c:" && !!st.color) || (pre === "font:" && !!st.fontFamily) || (pre === "sz:" && !!st.fontSize));
}
function unwrapEl(el) { el.replaceWith(...el.childNodes); }
// an element around `inner` split so `inner` is outside it (what's before and after keeps it)
function splitOut(outer, inner) {
  const before = document.createRange();
  before.setStart(outer, 0);
  before.setEndBefore(inner);
  const after = document.createRange();
  after.setStartAfter(inner);
  after.setEnd(outer, outer.childNodes.length);
  const a = after.extractContents(), b = before.extractContents();
  if (b.textContent) { const c = outer.cloneNode(false); c.appendChild(b); outer.before(c); }
  if (a.textContent) { const c = outer.cloneNode(false); c.appendChild(a); outer.after(c); }
  unwrapEl(outer);
}
function lookSpan(pre, value) {
  const sp = document.createElement("span");
  if (pre === "hc:") {
    sp.style.backgroundColor = ed.HLS[value] || ed.HLS.yellow;
    sp.dataset.hc = value;
    return sp;
  }
  sp.dataset.rd = pre + value;
  if (pre === "c:") sp.style.color = "#" + value;
  if (pre === "font:") sp.style.fontFamily = `"${value}", var(--page-font, serif)`;
  if (pre === "sz:") sp.style.fontSize = `calc(1em * ${value} / var(--usz, 24))`;
  return sp;
}
// the chosen words given a look of this kind (value null: none of their own)
function setWordsLook(pre, value) {
  const sel = window.getSelection();
  if (!sel.rangeCount || sel.isCollapsed) { toast("Choose the words first."); return false; }
  if (lookRO()) { toast("This can't be changed here."); return false; }
  const host = cellOfSel() || page;
  // each chosen piece of words wrapped (the ends split where the choice starts and stops)
  const r0 = sel.getRangeAt(0);
  let { startContainer: sc, startOffset: so, endContainer: ec, endOffset: eo } = r0;
  if (ec.nodeType === 3 && eo < ec.data.length && eo > 0) ec.splitText(eo);
  if (sc.nodeType === 3 && so > 0 && so < sc.data.length) {
    const rest = sc.splitText(so);
    if (ec === sc) { ec = rest; eo = rest.data.length; }
    sc = rest; so = 0;
  }
  const rr = document.createRange();
  rr.setStart(sc, so);
  rr.setEnd(ec, eo);
  const root = rr.commonAncestorContainer.nodeType === 1 ? rr.commonAncestorContainer : rr.commonAncestorContainer.parentNode;
  const texts = [];
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = tw.nextNode(); t; t = tw.nextNode()) {
    if (!t.data || !rr.intersectsNode(t)) continue;
    if (t === ec && eo === 0) continue;
    if (t === sc && so >= t.data.length) continue;
    const el = t.parentElement;
    if (!el || !page.contains(el) || el.closest(".fnref") || el.closest('[contenteditable="false"]:not(.page)') && !el.closest("td.rcell")) continue;
    texts.push(t);
  }
  if (!texts.length) return false;
  const beforeHtml = page.innerHTML;
  const marks = texts.map((t) => { const m = document.createElement("span"); t.before(m); m.appendChild(t); return m; });
  const made = [];
  for (const m of marks) {
    const line = m.closest(".ln, .cp") || host;
    // inside it: no look of this kind of their own
    for (const e of [...m.querySelectorAll("*")]) {
      if (!givesLook(e, pre)) continue;
      if (e.dataset.rd || e.dataset.hc || e.tagName === "MARK") unwrapEl(e);
      else if (e.tagName === "FONT") e.removeAttribute(pre === "c:" ? "color" : "face");
      else if (pre === "c:") e.style.removeProperty("color");
      else if (pre === "font:") e.style.removeProperty("font-family");
      else if (pre === "sz:") e.style.removeProperty("font-size");
      else if (pre === "hc:") e.style.removeProperty("background-color");
    }
    // around it: out of any of this kind
    for (let up = m.parentElement; up && up !== line && up !== host; ) {
      const next = up.parentElement;
      if (givesLook(up, pre)) splitOut(up, m);
      up = next;
    }
    const sp = value == null ? document.createElement("span") : lookSpan(pre, value);
    sp.append(...m.childNodes);
    m.replaceWith(sp);
    made.push(sp);
  }
  // the words still chosen; empty spans away
  const r = document.createRange();
  r.setStartBefore(made[0]);
  r.setEndAfter(made[made.length - 1]);
  for (const sp of made) if (value == null || !sp.textContent) unwrapEl(sp);
  sel.removeAllRanges();
  try { sel.addRange(r); } catch (e) { /* as it is */ }
  tidyStyles();
  afterEdit();
  OL.undo = { page, before: beforeHtml, after: page.innerHTML };      // (Ctrl+Z puts it back)
  return true;
}
function lookAtSel(pre) {
  const sel = window.getSelection();
  if (!sel.rangeCount) return null;
  let n = sel.getRangeAt(0).startContainer;
  if (n.nodeType === 3 && sel.getRangeAt(0).startOffset >= n.data.length && n.nextSibling) n = n.nextSibling;
  for (let e = n.nodeType === 1 ? n : n.parentElement; e && !e.classList.contains("ln") && !e.classList.contains("page"); e = e.parentElement) {
    if (e.dataset && e.dataset.rd && e.dataset.rd.startsWith(pre)) return e.dataset.rd.slice(pre.length);
  }
  return null;
}
async function fontWordsDialog() {
  if (!ED.project) return fontsDialog();
  const sel = window.getSelection();
  if (!sel.rangeCount || sel.isCollapsed) { toast("Choose the words first (the page's own typeface: View ▸ Typeface)."); return; }
  if (lookRO()) { toast("This can't be changed here."); return; }
  const keep = sel.getRangeAt(0).cloneRange();
  const usz = (A.note && A.note.usz) || 24;
  const curF = lookAtSel("font:"), curS = lookAtSel("sz:");
  const box = document.createElement("div");
  box.className = "cform wfont";
  box.innerHTML = `<label>Font<input class="wf-name" list="wf-fonts" value="${(curF || "").replace(/"/g, "")}" placeholder="As the document"></label>` +
    `<datalist id="wf-fonts">${WORD_FONTS.map((f) => `<option value="${f}">`).join("")}</datalist>` +
    `<label>Size<input class="wf-size" list="wf-sizes" value="${curS ? +curS / 2 : ""}" placeholder="${usz / 2} (as the document)" inputmode="decimal"></label>` +
    `<datalist id="wf-sizes">${FONT_SIZES.map((x) => `<option value="${x}">`).join("")}</datalist>` +
    `<div class="wf-sample">The night came down on St David’s.</div>`;
  const nameI = box.querySelector(".wf-name"), sizeI = box.querySelector(".wf-size"), sample = box.querySelector(".wf-sample");
  const show = () => {
    sample.style.fontFamily = nameI.value.trim() ? `"${nameI.value.trim()}", serif` : "";
    const z = parseFloat(sizeI.value);
    sample.style.fontSize = z > 0 ? Math.min(40, z * 1.333) + "px" : "";
  };
  nameI.addEventListener("input", show);
  sizeI.addEventListener("input", show);
  show();
  setTimeout(() => nameI.select(), 50);
  const v = await ask("Font of the Chosen Words", box, [["As the Document", "clear"], ["OK", "ok", true]]);
  if (!v) return;
  page.focus();
  sel.removeAllRanges();
  sel.addRange(keep);
  const spot = ed.caret(page);               // (1.11.0: the words chosen again for the second change)
  const again = () => { ed.setCaret(page, spot); page.focus(); };
  if (v === "clear") { setWordsLook("font:", null); again(); setWordsLook("sz:", null); return; }
  const name = nameI.value.trim().replace(/["<>;]/g, "").slice(0, 60);
  const z = parseFloat(sizeI.value);
  if (name !== (curF || "")) { setWordsLook("font:", name || null); again(); }
  if (!(z > 0)) { if (curS) setWordsLook("sz:", null); }
  else { const hp = Math.round(Math.min(400, Math.max(2, z)) * 2); if (String(hp) !== curS) setWordsLook("sz:", hp === usz ? null : String(hp)); }
}
function growFont(d) {
  const usz = (A.note && A.note.usz) || 24;
  const cur = +(lookAtSel("sz:") || usz) / 2;
  let next = d > 0 ? FONT_SIZES.find((x) => x > cur) || cur + 12 : [...FONT_SIZES].reverse().find((x) => x < cur) || Math.max(1, cur - 1);
  const hp = Math.round(next * 2);
  if (setWordsLook("sz:", hp === usz ? null : String(hp))) toast(next + " point", 900);
}
function supSub(kind) {
  if (lookRO()) return;
  page.focus();
  document.execCommand("styleWithCSS", false, false);
  document.execCommand(kind === "sup" ? "superscript" : "subscript");
  afterEdit();
}
function textColour(hex) { setWordsLook("c:", hex); }
function highlightColour(name) {
  if (name) { S.settings.hl = name; saveSettings(); }          // (1.27.2) remembered: Highlight uses it from now on
  if (bookOn()) return bookHighlight(name);
  if (name == null) { setWordsLook("hc:", null); return; }
  setWordsLook("hc:", name);
}
function hlChosen() { return (S.settings.hl && ed.HLS[S.settings.hl]) ? S.settings.hl : "yellow"; }
// the paragraphs' own line spacing (null: the document's usual)
function paraSpacing(ls) {
  if (lookRO()) return;
  const beforeHtml = page.innerHTML;
  const lines = ed.selectedLines(page).filter((d) => d.dataset.kind !== "table" && !d.dataset.code);
  for (const d of lines) {
    if (ls) { d.dataset.ls = ls; d.style.setProperty("--ls", ls); }
    else { delete d.dataset.ls; d.style.removeProperty("--ls"); }
  }
  afterEdit();
  OL.undo = { page, before: beforeHtml, after: page.innerHTML };
  toast(ls ? `Line spacing ${ls === "1" ? "single" : ls === "2" ? "double" : ls}` : "Line spacing as the document", 1000);
}
function startNewPage() {
  if (lookRO()) return;
  const beforeHtml = page.innerHTML;
  const lines = ed.selectedLines(page).filter((d) => d.dataset.kind !== "table");
  const on = !lines.every((d) => d.dataset.newpage);
  for (const d of lines) { if (on) d.dataset.newpage = "1"; else delete d.dataset.newpage; }
  afterEdit();
  OL.undo = { page, before: beforeHtml, after: page.innerHTML };
}
function pageBreak() {
  if (lookRO() || cellOfSel()) return;
  page.focus();
  const got = splitAtCaret();
  if (!got) return;
  const [line, nl] = got;
  if (line.dataset.ls) { nl.dataset.ls = line.dataset.ls; nl.style.setProperty("--ls", line.dataset.ls); }
  if (line.dataset.align) nl.dataset.align = line.dataset.align;
  nl.dataset.pagebreak = "1";
  ed.placeCaret(nl, 0);
  afterEdit();
  scrollCaretIntoView();
}
function lookItems() {
  const ro = lookRO();
  const lineNow = caretLine();
  return {
    font: [
      { label: "Font…", fn: fontWordsDialog, keys: "Ctrl+D", off: ro },
      { label: "Grow Font", fn: () => growFont(1), keys: "Ctrl+Shift+>", off: ro },
      { label: "Shrink Font", fn: () => growFont(-1), keys: "Ctrl+Shift+<", off: ro },
    ],
    colour: [
      ...TEXT_COLOURS.map(([l, h]) => ({ label: l, fn: () => textColour(h), off: ro })),
    ],
    hl: [
      ...HL_COLOURS.map(([l, n]) => ({ label: l, fn: () => highlightColour(n), off: ro && !bookOn() })),
      "-",
      { label: "No Highlight", fn: () => highlightColour(null), off: ro && !bookOn() },
    ],
    spacing: [
      ...[["Line Spacing 1.0", "1"], ["Line Spacing 1.15", "1.15"], ["Line Spacing 1.5", "1.5"], ["Line Spacing 2.0", "2"]].map(([l, v]) => ({ label: l, on: !!lineNow && lineNow.dataset.ls === v, fn: () => paraSpacing(v), off: ro })),
      "-",
      { label: "As the Document", fn: () => paraSpacing(null), off: ro },
    ],
  };
}


// ------------------------------------------------------------------ RossDraft 1.10.0: e-books marked up
// A book opened to read can be highlighted (five colours), commented on (the comments panel) and bookmarked, and it
// remembers where you stopped. The marks are kept apart from the book (the .epub is never changed): in this
// browser's own storage, and in "<book>.epub.notes" beside the book when its folder is known (so they go with it,
// and Ross Writer can read the same). File ▸ Export Highlights and Comments… gives them all as a Word document,
// each with its chapter. A mark: { id, kind: "hl" | "bm", entry (the chapter's id), title, line (its paragraph,
// counting the title as 0), start, end (letters in), words, colour, text (a comment), name (a bookmark), date }.
const BK = { st: null, key: null, dir: null, fh: null, marks: [], last: null, saving: null };
const BK_COLOURS = { yellow: "#fff176", green: "#b9f6ca", cyan: "#b2ebf2", magenta: "#f8bbd0", lightGray: "#e0e0e0" };
function bookOn() { return !!(S.store && S.store.isEpub && BK.st === S.store); }
async function bookOpened(st, fh) {
  BK.st = st;
  BK.fh = fh;
  BK.marks = [];
  BK.last = null;
  let size = 0;
  try { size = (await fh.getFile()).size; } catch (e) { /* as it is */ }
  BK.key = "booknotes:" + fh.name + ":" + size;
  // (1.27.0) the marks beside the book (<book>.notes, Ross Writer's and RW-Draft's), as opening it in Ross Writer
  // brings them: the desktop app reaches the file beside the book itself; a browser only through the book's folder
  BK.dir = null;
  BK.side = fh.companion ? fh.companion(".notes") : null;
  if (!BK.side) BK.dir = await bookFolder(fh);
  let saved = null, beside = null;
  try { saved = await kvGet(BK.key); } catch (e) { saved = null; }
  const sideH = await bookNotesHandle(false);
  if (sideH) {
    try { beside = JSON.parse(await (await sideH.getFile()).text()); } catch (e) { beside = null; }
  }
  const got = [saved, beside].filter((x) => x && Array.isArray(x.marks)).sort((a, b) => String(b.saved || "").localeCompare(String(a.saved || "")))[0];
  if (got) { BK.marks = got.marks; BK.last = got.last || null; }
  // (1.23.1) marks made in Ross Writer come with their words and chapter title but not this book's chapter and
  // paragraph: found here from those, and the file saved with their places
  if (bookPlaceLoose(st)) await saveBook();
  st.commentsFor = bookComments;
  st.commentOp = bookCommentOp;
  // (1.27.0) a chapter changed and saved: its marks whose words have moved found again by their words
  st.onWritten = (n) => {
    if (BK.st !== st) return;
    const ls = bookLinesOf(st, n.raw.id);
    let moved = false;
    for (const m of BK.marks) {
      if (m.entry !== n.raw.id || !m.words) continue;
      const line = ls[(m.line || 0) - 1];
      if (line != null && line.slice(m.start, m.start + m.words.length) === m.words) continue;
      if (line != null && m.kind === "bm" && line.startsWith(m.words.split(/\s+/)[0] || "\u0000")) continue;
      m.entry = null; m.line = null; m.start = null; m.end = null;
      moved = true;
    }
    if (moved) { bookPlaceLoose(st); saveBook(); }
    paintBookSoon();
  };
  st.bookmarks = async (n) => BK.marks.filter((m) => m.kind === "bm" && m.entry === n.raw.id)
    .map((m) => ({ id: m.id, name: m.name, para: m.line, off: m.start, words: m.words }));
  st.bookmarkOp = bookBookmarkOp;
  for (const n of st.all()) n.comments = bookComments(n);
  // where you stopped (the whole book as one page, if that's how you read it)
  if (S.settings.bookWhole) { await bookWhole(true, true); paintBook(); return; }
  if (BK.last) {
    const n = st.all().find((x) => x.raw.id === BK.last.entry);
    if (n) {
      await openNote(n);
      setTimeout(() => {
        const ln = A.page.children[BK.last.line];
        if (ln) ln.scrollIntoView({ block: "start" });
        toast("Where you stopped reading.", 2200);
      }, 150);
    }
  }
  paintBook();
}
// the book's notes file (<book>.notes): beside it (the desktop app), or in its folder
async function bookNotesHandle(create) {
  if (BK.side) return BK.side;
  if (!BK.dir) return null;
  try { return await BK.dir.getFileHandle(BK.fh.name + ".notes", create ? { create: true } : undefined); } catch (e) { return null; }
}
// (1.27.0) a browser can't see the folder a book was chosen from: the folders you've shown it are remembered
// (the book's own, or one above it such as Books or Download), and a book in one of them brings its marks;
// a book in none: you're asked once for its folder
async function permitted(d, ask) {
  try {
    let m = d.queryPermission ? await d.queryPermission({ mode: "readwrite" }) : "granted";
    if (m !== "granted" && ask) m = await d.requestPermission({ mode: "readwrite" });
    return m === "granted";
  } catch (e) { return false; }
}
async function folderOfIn(d, fh) {
  try {
    if (await sameEntryIn(d, fh)) return d;
    if (!d.resolve) return null;
    const path = await d.resolve(fh);
    if (!path || !path.length) return null;
    let at = d;
    for (const part of path.slice(0, -1)) at = await at.getDirectoryHandle(part);
    return at;
  } catch (e) { return null; }
}
async function bookFolder(fh) {
  let dirs = [];
  try { dirs = (await kvGet("bookDirs")) || []; } catch (e) { dirs = []; }
  const tried = [docDir, await kvGet("docDir").catch(() => null), ...dirs].filter((d) => d && d.kind === "directory");
  for (const d of tried) {
    if (!(await permitted(d, true))) continue;
    const at = await folderOfIn(d, fh);
    if (at) return at;
  }
  if (!window.showDirectoryPicker) return null;
  let no = false;
  try { no = !!(await kvGet("bookNoFolder:" + fh.name)); } catch (e) { no = false; }
  if (no) return null;
  const v = await ask("Highlights, Comments and Bookmarks", askText(`Ross Writer keeps the highlights, comments and bookmarks of “${fh.name}” beside it, and RW-Draft does too.\n\nThis device lets ${ED.name} into a book's folder only when you show it once: choose the folder the book is in, or one above it (such as Books or Download). It's remembered: every book in it opens with its marks from then on.`),
    [["Choose the Folder…", "pick", true], ["Not for This Book", "no"]]);
  if (v === "no") { try { await kvSet("bookNoFolder:" + fh.name, true); } catch (e) { /* asked again next time */ } return null; }
  if (v !== "pick") return null;
  let d;
  pickStart("doc");
  try { d = await window.showDirectoryPicker({ id: "books", mode: "readwrite" }); } catch (e) { return null; } finally { pickEnd(); }
  const at = await folderOfIn(d, fh);
  if (!at) { dialog("Highlights, Comments and Bookmarks", `“${fh.name}” isn't in “${d.name}”. Open the book again and choose the folder it's in.`); return null; }
  const kept = [];
  for (const x of dirs) { try { if (!(await x.isSameEntry(d))) kept.push(x); } catch (e) { kept.push(x); } }
  try { await kvSet("bookDirs", [d, ...kept].slice(0, 12)); } catch (e) { /* this visit only */ }
  return at;
}
// (1.27.0) which time its words come in its chapter (0: the first): with the same words more than once in a chapter,
// Ross Writer and RW-Draft put a mark on the same one
function bookLinesOf(st, id) { return ((st.texts.get(id) || {}).lines || []).map((l) => (l.runs || []).map((r) => r.t || "").join("")); }
function bookNth(m) {
  if (!BK.st || !m.entry || !m.words || !(m.line >= 1)) return;
  const ls = bookLinesOf(BK.st, m.entry);
  let n = 0;
  for (let i = 0; i < ls.length && i < m.line; i++) {
    for (let k = ls[i].indexOf(m.words); k >= 0; k = ls[i].indexOf(m.words, k + 1)) {
      if (i === m.line - 1 && k >= m.start) break;
      n++;
    }
  }
  m.nth = n;
  delete m.file;          // its "nth" now counted in its own entry (as Ross Writer reads it: from the entry's title)
}
// marks without a chapter (written by Ross Writer): their words looked for in the chapter of the same title first,
// then in every chapter; a paragraph is a line of the page, the title counting as 0
function bookPlaceLoose(st) {
  let changed = false;
  const all = st.all();
  const lines = (n) => ((st.texts.get(n.raw.id) || {}).lines || []).map((l) => (l.runs || []).map((r) => r.t || "").join(""));
  for (const m of BK.marks) {
    if (m.entry || !m.words) continue;
    const named = all.filter((n) => m.title && n.title() === m.title);
    const order = [...named, ...all];
    let hit = null;
    // (1.27.0) in its chapter's file (its scenes in turn), the same time its words come there (Ross Writer's "file"
    // and "nth")
    if (m.file) {
      let left = m.nth || 0;
      for (const n of all.filter((x) => (st.texts.get(x.raw.id) || {}).file === m.file)) {
        const ls = lines(n);
        for (let i = 0; i < ls.length && !hit; i++) {
          for (let k = ls[i].indexOf(m.words); k >= 0 && !hit; k = ls[i].indexOf(m.words, k + 1)) {
            if (left-- === 0) hit = { n, line: i + 1, k };
          }
        }
        if (hit) break;
      }
    }
    // in its own chapter, the same time its words come there (Ross Writer's "nth")
    for (const n of (!hit && m.nth > 0 ? named : [])) {
      const ls = lines(n);
      let left = m.nth;
      for (let i = 0; i < ls.length && !hit; i++) {
        for (let k = ls[i].indexOf(m.words); k >= 0 && !hit; k = ls[i].indexOf(m.words, k + 1)) {
          if (left-- === 0) hit = { n, line: i + 1, k };
        }
      }
      if (hit) break;
    }
    for (const n of (hit ? [] : order)) {
      const ls = lines(n);
      for (let i = 0; i < ls.length && !hit; i++) {
        const k = ls[i].indexOf(m.words);
        if (k >= 0) hit = { n, line: i + 1, k };
      }
      if (hit) break;
    }
    if (!hit) continue;
    m.entry = hit.n.raw.id;
    m.title = hit.n.title();
    m.line = hit.line;
    m.start = hit.k;
    m.end = hit.k + (m.kind === "bm" ? Math.max(1, (m.words.split(/\s+/)[0] || "x").length) : m.words.length);
    changed = true;
  }
  return changed;
}
function bookComments(n) {
  return BK.marks.filter((m) => m.kind === "hl" && m.entry === n.raw.id && m.text)
    .map((m) => ({ id: m.id, author: m.author || "", initials: m.initials || "", date: m.date || "", text: m.text,
      words: m.words, parent: null, done: false, book: true }));
}
async function saveBook() {
  if (!BK.key) return;
  const data = { format: "ross-book-notes", version: 1, book: { file: BK.fh && BK.fh.name, title: BK.st && BK.st.label, author: BK.st && BK.st.author || "" },
    saved: new Date().toISOString(), marks: BK.marks, last: BK.last };
  try { await kvSet(BK.key, data); } catch (e) { /* this browser's storage refused */ }
  for (const m of BK.marks) bookNth(m);
  if (BK.side || BK.dir) {
    try {
      const h = await bookNotesHandle(true);
      const w = await h.createWritable();
      await w.write(JSON.stringify(data, null, 1));
      await w.close();
    } catch (e) { /* only kept here */ }
  }
}
// the page's parts: each note shown and its lines (a joined page: each part)
function bookParts(pane) {
  if (!pane.note) return [];
  if (pane.joined) { const parts = joinedPieces(pane.page); return pane.joined.map((n, k) => ({ n, lines: parts[k] || [] })); }
  return [{ n: pane.note, lines: [...pane.page.children] }];
}
// a place in the page as a mark's: which note, which paragraph, how many letters in
function bookWhere(pane, node, off) {
  const line = ed.lineOf(node, pane.page);
  if (!line) return null;
  for (const part of bookParts(pane)) {
    const k = part.lines.indexOf(line);
    if (k >= 0) return { n: part.n, line: k, pos: ed.offsetIn(line, node, off) };
  }
  return null;
}
function bookSel() {
  const sel = window.getSelection();
  if (!sel.rangeCount || sel.isCollapsed || !A.page.contains(sel.anchorNode)) return null;
  const r = sel.getRangeAt(0);
  const a = bookWhere(A, r.startContainer, r.startOffset), b = bookWhere(A, r.endContainer, r.endOffset);
  if (!a || !b) return null;
  if (a.n !== b.n || a.line !== b.line) {
    toast("Choose words within one paragraph.", 2200);
    return null;
  }
  if (a.line === 0) { toast("Choose words in the text, not its title."); return null; }
  const part = bookParts(A).find((p) => p.n === a.n);
  const t = ed.lineText(part.lines[a.line]);
  // whole words (as e-book readers do): a word only partly chosen is taken whole
  const isW = (c) => /[\p{L}\p{N}'’-]/u.test(c || "");
  let s0 = a.pos, e0 = b.pos;
  while (s0 > 0 && isW(t[s0 - 1]) && isW(t[s0])) s0--;
  while (e0 < t.length && isW(t[e0 - 1]) && isW(t[e0])) e0++;
  while (s0 < e0 && /\s/.test(t[s0])) s0++;
  while (e0 > s0 && /\s/.test(t[e0 - 1])) e0--;
  const words = t.slice(s0, e0);
  if (!words.trim()) return null;
  return { n: a.n, line: a.line, start: s0, end: e0, words };
}
const bkId = () => "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// the marks drawn on the page (CSS highlights: the page itself is never changed)
function paintBook() {
  if (!window.CSS || !CSS.highlights || typeof Highlight === "undefined") return;
  const by = new Map();
  for (const c of Object.keys(BK_COLOURS)) by.set(c, []);
  by.set("note", []);
  by.set("bm", []);
  if (bookOn()) {
    for (const pane of P) {
      if (!pane.note || pane.page.hidden) continue;
      for (const part of bookParts(pane)) {
        for (const m of BK.marks) {
          if (m.entry !== part.n.raw.id) continue;
          const line = part.lines[m.line];
          if (!line) continue;
          // its words, where they are (else nearest the same place)
          const t = ed.lineText(line);
          let s0 = m.start, e0 = m.end;
          if (t.slice(s0, e0) !== m.words) { const k = t.indexOf(m.words); if (k < 0) continue; s0 = k; e0 = k + m.words.length; }
          const r = document.createRange();
          try { r.setStart(...ed.pointAt(line, s0)); r.setEnd(...ed.pointAt(line, Math.max(s0 + 1, e0))); } catch (e) { continue; }
          if (m.kind === "bm") by.get("bm").push(r);
          else { if (m.colour && by.has(m.colour)) by.get(m.colour).push(r); if (m.text) by.get("note").push(r); }
        }
      }
    }
  }
  for (const [c, ranges] of by) CSS.highlights.set("bk-" + c, new Highlight(...ranges));
}
function paintBookSoon() { if (BK.st) { setTimeout(paintBook, 0); noteBookPlace(); } }
// Highlight (or a colour from Format ▸ Highlight Colour): the chosen words; null takes it off
async function bookHighlight(colour) {
  const w = bookSel();
  if (!w) { if (!window.getSelection().isCollapsed) return; toast("Choose the words to highlight."); return; }
  const over = BK.marks.filter((m) => m.kind === "hl" && m.entry === w.n.raw.id && m.line === w.line && m.start < w.end && m.end > w.start);
  if (colour === "toggle") colour = over.some((m) => m.colour) ? null : hlChosen();
  else if (colour && ed.HLS[colour] && colour !== S.settings.hl) { S.settings.hl = colour; saveSettings(); }   // (1.27.2) remembered
  if (colour == null) {
    // off: the highlighting taken off (a comment on them stays, as a comment)
    for (const m of over) m.colour = null;
    BK.marks = BK.marks.filter((m) => !(m.kind === "hl" && !m.colour && !m.text));
  } else {
    const same = over.find((m) => m.start === w.start && m.end === w.end);
    if (same) same.colour = colour;
    else BK.marks.push({ id: bkId(), kind: "hl", entry: w.n.raw.id, title: w.n.title(), line: w.line, start: w.start, end: w.end,
      words: w.words, colour, text: "", date: new Date().toISOString() });
  }
  window.getSelection().collapseToEnd();
  paintBook();
  await saveBook();
  toast(colour ? "Highlighted." : "Highlight taken off.", 900);
}
async function bookComment() {
  const w = bookSel();
  if (!w) { toast("Choose the words the comment is on first."); return; }
  const who = await askAuthor(false);
  if (!who) return;
  const got = await commentText("New Comment", w.words, "", "Add", null, true);
  if (!got || !got.text.trim()) return;
  const same = BK.marks.find((m) => m.kind === "hl" && m.entry === w.n.raw.id && m.line === w.line && m.start === w.start && m.end === w.end);
  if (same && !same.text) Object.assign(same, { text: got.text, author: who.author || "", initials: who.initials || "" });
  else BK.marks.push({ id: bkId(), kind: "hl", entry: w.n.raw.id, title: w.n.title(), line: w.line, start: w.start, end: w.end,
    words: w.words, colour: null, text: got.text, author: who.author || "", initials: who.initials || "", date: new Date().toISOString() });
  for (const n of S.store.all()) n.comments = bookComments(n);
  S.settings.showComments = true;
  saveSettings();
  renderComments();
  paintBook();
  await saveBook();
  toast("Comment added.", 900);
}
async function bookCommentOp(n, op) {
  const m = BK.marks.find((x) => x.id === op.id);
  if (op.kind === "edit" && m) m.text = op.text;
  else if (op.kind === "delete" && m) {
    if (m.colour) m.text = "";               // (its highlighting stays)
    else BK.marks = BK.marks.filter((x) => x !== m);
  } else if (op.kind !== "edit" && op.kind !== "delete") throw new Error("A book's comments have no replies or resolving: edit or delete them instead.");
  for (const x of S.store.all()) x.comments = bookComments(x);
  paintBook();
  await saveBook();
  return n.comments;
}
async function bookBookmarkOp(n, op) {
  if (op.kind === "delete") BK.marks = BK.marks.filter((m) => !(m.kind === "bm" && m.entry === n.raw.id && m.name === op.name));
  else if (op.kind === "rename") {
    for (const m of BK.marks) if (m.kind === "bm" && m.entry === n.raw.id && m.name === op.name) m.name = op.to;
  } else {
    // the caret's place as Insert ▸ Bookmark… had it (op.line: the page's line, joined page or not), in its chapter
    let where = null;
    const el = op.line != null ? A.page.children[op.line] : null;
    if (el) for (const part of bookParts(A)) { const k = part.lines.indexOf(el); if (k >= 0) { where = { n: part.n, line: k, pos: op.pos || 0 }; break; } }
    if (!where) {
      const sel = window.getSelection();
      where = (sel.rangeCount && A.page.contains(sel.anchorNode) ? bookWhere(A, sel.anchorNode, sel.anchorOffset) : null) || { n, line: 1, pos: 0 };
    }
    const part = bookParts(A).find((p) => p.n === where.n);
    const t = part && part.lines[where.line] ? ed.lineText(part.lines[where.line]) : "";
    const start = Math.min(where.pos, Math.max(0, t.length - 1));
    const words = t.slice(start).split(/\s+/).filter(Boolean).slice(0, 8).join(" ") || t.slice(0, 60);
    BK.marks = BK.marks.filter((m) => !(m.kind === "bm" && m.name === op.name));
    BK.marks.push({ id: bkId(), kind: "bm", entry: where.n.raw.id, title: where.n.title(), line: where.line, start,
      end: start + Math.max(1, (words.split(/\s+/)[0] || "x").length), words, name: op.name, date: new Date().toISOString() });
  }
  paintBook();
  await saveBook();
}

// (1.10.1) the whole book as one continuous page (View ▸ Whole Book as One Page; remembered): its chapters one after
// another, the place you stopped kept and found again; a chapter chosen in the list is scrolled to
async function bookWhole(on, quiet = false) {
  if (!bookOn()) return;
  S.settings.bookWhole = on;
  saveSettings();
  const at = BK.last;
  if (on) await openJoined(S.store.all().filter((n) => !(n.raw && n.raw.pdf)));
  else {
    const n = (at && S.store.all().find((x) => x.raw.id === at.entry)) || S.store.all()[0];
    if (A.joined) { A.joined = null; A.el.classList.remove("joined"); }
    await openNote(n);
  }
  if (at) setTimeout(() => { const n = S.store.all().find((x) => x.raw.id === at.entry); if (n) bookScrollTo(n, at.line); }, 120);
  if (!quiet) toast(on ? "The whole book as one page." : "One chapter at a time.", 1400);
}
function bookScrollTo(n, line, pane = A) {
  const part = bookParts(pane).find((p) => p.n === n);
  const el = part && (part.lines[line] || part.lines[0]);
  if (!el) return;
  const jd = line === 0 && el.previousElementSibling && el.previousElementSibling.classList.contains("jdiv") ? el.previousElementSibling : el;
  jd.scrollIntoView({ block: "start" });
}
function markBookChapter(n) {
  for (const r of $("tree").querySelectorAll(".row")) r.classList.toggle("current", r.dataset.key === n.key());
}

// where you are: kept as you read
let bookPlaceTimer = 0;
function noteBookPlace() {
  if (!bookOn() || !A.note) return;
  clearTimeout(bookPlaceTimer);
  bookPlaceTimer = setTimeout(() => {
    const top = A.page.getBoundingClientRect().top;
    const sc = A.page.closest(".scroller") || A.page.parentElement;
    const y = sc ? sc.getBoundingClientRect().top : top;
    for (const part of bookParts(A)) {
      const k = part.lines.findIndex((d) => d.getBoundingClientRect().bottom > y + 4);
      if (k >= 0) {
        const was = BK.last;
        BK.last = { entry: part.n.raw.id, line: k };
        if (!was || was.entry !== BK.last.entry || was.line !== BK.last.line) saveBook();
        return;
      }
    }
  }, 700);
}
document.addEventListener("scroll", noteBookPlace, true);
// File ▸ Export Highlights and Comments…: a Word document, chapter by chapter
async function exportBookMarks() {
  if (!bookOn()) return;
  if (!BK.marks.length) { dialog("Export Highlights and Comments", "There are no highlights, comments or bookmarks in this book yet."); return; }
  const blob = await busy("Making the Word document…", bookMarksBlob, { after: 0 });
  const name = md.safeName(S.store.label + " - highlights and comments") + ".docx";
  const saved = await saveFile(blob, name, "Word document", ".docx", blob.type);
  if (saved) await offerToOpen("The highlights and comments");
}
async function bookMarksBlob() {
  const st = S.store;
  const order = st.all();
  const marks = BK.marks.slice().sort((a, b) => order.findIndex((n) => n.raw.id === a.entry) - order.findIndex((n) => n.raw.id === b.entry) ||
    a.line - b.line || a.start - b.start);
  const P_ = (t, f = [], extra = {}) => ({ kind: null, depth: 1, code: false, align: null, runs: [{ t, f: new Set(f) }], ...extra });
  const lines = [{ kind: "h1", depth: 1, code: false, runs: [{ t: st.label, f: new Set() }] }];
  if (st.author) lines.push(P_("by " + st.author, ["i"]));
  lines.push(P_(`Highlights, comments and bookmarks, ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`, ["i"]));
  let entry = null;
  for (const m of marks) {
    if (m.entry !== entry) {
      entry = m.entry;
      const n = order.find((x) => x.raw.id === m.entry);
      lines.push({ kind: "h2", depth: 1, code: false, runs: [{ t: n ? n.title() : m.title || "", f: new Set() }] });
    }
    if (m.kind === "bm") { lines.push(P_(`Bookmark “${m.name}”: ${m.words}…`, ["i"])); continue; }
    const f = m.colour ? ["h", ...(m.colour !== "yellow" ? ["hc:" + m.colour] : [])] : [];
    lines.push({ kind: "quote", depth: 1, code: false, runs: [{ t: "“" + m.words + "”", f: new Set(f) }] });
    if (m.text) lines.push({ kind: null, depth: 1, code: false, runs: [{ t: "Comment" + (m.author ? " (" + m.author + ")" : "") + ": ", f: new Set(["b"]) }, { t: m.text.replace(/\n/g, " "), f: new Set() }] });
  }
  const W = await wordModule();
  return W.writeDocx(lines, async () => null, st.label + " — highlights and comments");
}

const COMMANDS = {
  bold: () => { exec("bold"); afterEdit(); },
  italic: () => { exec("italic"); afterEdit(); },
  underline: () => { exec("underline"); afterEdit(); },
  strike: () => { exec("strikeThrough"); afterEdit(); },
  highlight: toggleHighlight,
  h1: () => setBlock("h1"), h2: () => setBlock("h2"), h3: () => setBlock("h3"),
  normal: () => setBlock(null), ul: () => setBlock("ul"), ol: () => setBlock("ol"), quote: () => setBlock("quote"),
  date: () => insertText(md.longDate()),
  datetime: () => insertText(md.longDate(true)),
  picture: () => { rememberCaret(); $("file-pic").click(); },
  undo: () => { if (!undoReplaceAll() && !(typeof undoOutline === "function" && undoOutline()) && !(typeof undoDecision === "function" && undoDecision())) histStep(true); },
  find: () => openFind(true),
  headings: () => showHeadings(),
  redo: () => histStep(false),
  smaller: () => setSize(-1), bigger: () => setSize(1),
  dark: () => { S.settings.dark = !S.settings.dark; saveSettings(); applyLook(); },
  print: () => printNote(),
  share: () => shareNote(),
  splith: () => setSplit("h"),
  splitv: () => setSplit("v"),
  clear: clearFormatting,
  palette: () => commandPalette(),
  focus: () => toggleFocus(),
  left: () => setAlign(null), center: () => setAlign("center"), right: () => setAlign("right"), justify: () => setAlign("justify"),
};

// ------------------------------------------------------------------ 1.9.21: Fonts (Ctrl+D)
// The writing page's typeface and size (the page's look: the files keep their own; a note's Markdown has no fonts).
// All are bundled (SIL Open Font License), so the page looks the same on the tablet and the laptop, offline too.
const SERIF = '"Liberation Serif", "Noto Serif", serif';
const PAGE_FONTS = [
  ["literata", "Literata", `Literata, Cambria, Caladea, ${SERIF}`, "made for reading on screens"],
  ["classic", "Cambria (as Ross Writer)", `Cambria, Caladea, ${SERIF}`, "the laptop's look (Caladea here: the same widths)"],
  ["garamond", "EB Garamond", `"EB Garamond", Garamond, ${SERIF}`, "a classic book face"],
  ["lora", "Lora", `Lora, ${SERIF}`, "warm, for long reading"],
  ["sourceserif", "Source Serif", `"Source Serif 4", "Source Serif Pro", ${SERIF}`, "clear and even"],
  ["inter", "Inter", 'Inter, "Helvetica Neue", Arial, sans-serif', "a clean sans-serif"],
  ["courier", "Courier Prime", '"Courier Prime", "Courier New", monospace', "typewriter: a manuscript's look"],
];

async function fontsDialog() {
  const s = S.settings;
  const was = { font: s.font, size: s.size, ink: s.ink, ui: s.ui };
  const box = document.createElement("div");
  box.className = "fonts";
  const sample = "The night came down on St David’s.";
  box.innerHTML = `<div class="fonts-list">${PAGE_FONTS.map(([id, label, stack, what]) =>
    `<label class="fontrow"><input type="radio" name="pagefont" value="${id}"${(s.font || "literata") === id ? " checked" : ""}>` +
    `<span class="fname">${label} <small>${what}</small></span><span class="fsample" style='font-family: ${stack}'>${sample}</span></label>`).join("")}</div>` +
    `<div class="fonts-size">Size <button type="button" class="fminus" aria-label="Smaller">A−</button>` +
    `<b class="fsize">${s.size}</b><button type="button" class="fplus" aria-label="Larger">A+</button>` +
    `<button type="button" class="freset">Usual (18)</button></div>` +
    `<div class="fonts-size fonts-ink">Darkness ${INKS.map(([l, v]) => `<button type="button" data-ink="${v}"${(s.ink || "normal") === v ? ' class="on"' : ""}>${l}</button>`).join("")}</div>` +
    `<div class="fonts-size fonts-ui">Interface <select class="fui">${UI_SIZES.map(([l, v]) => `<option value="${v}"${(s.ui || 100) === v ? " selected" : ""}>${l} (${v}%)</option>`).join("")}</select></div>`;
  const show = () => { box.querySelector(".fsize").textContent = s.size; applyLook(); };
  box.addEventListener("change", (e) => { if (e.target.name === "pagefont") { s.font = e.target.value; show(); } });
  box.querySelector(".fminus").onclick = () => { s.size = Math.max(11, s.size - 1); show(); };
  box.querySelector(".fplus").onclick = () => { s.size = Math.min(40, s.size + 1); show(); };
  box.querySelector(".freset").onclick = () => { s.size = 18; show(); };
  for (const b of box.querySelectorAll("[data-ink]")) b.onclick = () => {
    s.ink = b.dataset.ink; for (const o of box.querySelectorAll("[data-ink]")) o.classList.toggle("on", o === b); show(); };
  box.querySelector(".fui").onchange = (e) => { s.ui = +e.target.value; show(); };
  const v = await ask("Fonts", box, [["OK", "ok", true]]);
  if (v !== "ok") Object.assign(s, was);
  saveSettings();
  applyLook();
}

function setSize(step) {
  S.settings.size = step === 0 ? 18 : Math.max(11, Math.min(40, S.settings.size + step));
  saveSettings();
  applyLook();
  toast("Text size " + S.settings.size, 1200);
}

// ------------------------------------------------------------------ typing
// what's done on a page is done in its pane: that pane becomes the one you're working in
function onPages(type, fn) {
  for (const p of P) p.page.addEventListener(type, (e) => { setActive(p); return fn(e); });
}
for (const p of P) {
  p.page.addEventListener("focus", () => setActive(p));
  p.el.addEventListener("pointerdown", () => setActive(p));
}

let savedCaret = null;
function rememberCaret() { savedCaret = { pane: A, c: ed.caret(page) }; }

onPages("beforeinput", (e) => {
  if (A.joined) { guardJoined(e, A); if (e.defaultPrevented) return; }
  // (1.8.0) in a table's cell: the browser's own typing there (Enter: a new paragraph in the cell); nothing in a
  // scene that can't be written
  if (cellAt(e.target) || cellOfSel()) {
    if (page.contentEditable === "false") e.preventDefault();
    return;
  }
  if (e.inputType === "insertParagraph" || e.inputType === "insertLineBreak") {
    e.preventDefault();
    enter();
  } else if (e.inputType === "deleteContentBackward") {
    const sel = window.getSelection();
    if (!sel.isCollapsed || !sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    const line = ed.lineOf(r.startContainer, page);
    if (line && line.dataset.kind && ed.offsetIn(line, r.startContainer, r.startOffset) === 0) {
      // at the start of a heading, list line or quote: back to plain text first
      e.preventDefault();
      delete line.dataset.kind;
      delete line.dataset.mark;
      afterEdit();
    }
  }
});

// ------------------------------------------------------------------ 1.18.0: typing aids (as Ross Writer 8.15)
// Select words and type " ' ( [ or {: they go round the words (one undo step; the words stay selected). ( [ and {
// put in their closing bracket, the caret between; typing the closer steps over it; Backspace straight after takes
// both away. Names and terms you use often: offered in grey after three letters (Tab, or a tap on it, takes it).
// Not while Track Changes is recording (its own record of what's typed comes first).
function typingMenuToggle(key, label) {
  return { label, on: !!S.settings[key], fn: () => { S.settings[key] = !S.settings[key]; saveSettings(); if (key === "predict") { ghostHide(); learnSoon(0); } } };
}
function typingAidsMenu() {
  return [typingMenuToggle("predict", "Predictive Typing for Names and Terms"),
    { label: "Predictive Typing Words…", fn: predictWordsDialog },
    "-",
    typingMenuToggle("wrapSel", "Wrap the Selection in Quotes or Brackets"),
    { label: "Straight Quotes When Wrapping", on: !!S.settings.wrapStraight, fn: () => { S.settings.wrapStraight = !S.settings.wrapStraight; saveSettings(); } },
    typingMenuToggle("closeBrackets", "Close Brackets as You Type")];
}
var TA = { auto: null, vocab: null, timer: 0, ghost: null, rest: "", at: null, cache: null };
function aidsOff() { return typeof trackingHere === "function" && trackingHere(); }
function selIn(pg) {
  const sel = window.getSelection();
  return sel.rangeCount && pg.contains(sel.anchorNode) ? sel : null;
}
function charAfter(pg) {
  const c = ed.caret(pg);
  if (!c) return "";
  const line = pg.children[c.b.line];
  return line ? ed.lineText(line).slice(c.b.pos, c.b.pos + 1) : "";
}
function charBefore(pg) {
  const c = ed.caret(pg);
  if (!c) return "";
  const line = pg.children[c.a.line];
  return line && c.a.pos > 0 ? ed.lineText(line).slice(c.a.pos - 1, c.a.pos) : "";
}
onPages("beforeinput", (e) => {
  if (e.defaultPrevented || aidsOff() || page.contentEditable === "false" || cellOfSel()) return;
  const t = e.data;
  const sel = selIn(page);
  if (!sel) return;
  if (e.inputType === "insertText" && t && t.length === 1) {
    // quotes and brackets round the words selected
    if (S.settings.wrapSel && !sel.isCollapsed && TY.PAIRS[t]) {
      const c = ed.caret(page);
      if (c && c.a.line === c.b.line) {
        const r = sel.getRangeAt(0);
        const text = r.toString();
        if (text.trim() && !text.includes(md.OBJ)) {
          e.preventDefault();
          // (spaces at either end stay outside)
          const lead = text.length - text.trimStart().length, trail = text.length - text.trimEnd().length;
          const line = page.children[c.a.line];
          const a = c.a.pos + lead, b = c.b.pos - trail;
          ed.setCaret(page, { a: { line: c.a.line, pos: a }, b: { line: c.a.line, pos: b } });
          const [op, cl] = (S.settings.wrapStraight && TY.STRAIGHT[t]) || TY.PAIRS[t];
          const div = document.createElement("div");
          div.appendChild(window.getSelection().getRangeAt(0).cloneContents());
          document.execCommand("insertHTML", false, escapeHtml(op) + div.innerHTML + escapeHtml(cl));
          ed.setCaret(page, { a: { line: c.a.line, pos: a + 1 }, b: { line: c.a.line, pos: b + 1 } });
          TA.auto = null;
          void line;
          afterEdit();
          return;
        }
      }
    }
    // a closing bracket put in as you type: stepped over
    if (sel.isCollapsed && TY.CLOSERS[t] && TA.auto && TA.auto.page === page && TY.CLOSERS[t] === TA.auto.open) {
      const c = ed.caret(page);
      const line = c && page.children[c.a.line];
      if (line && c.a.line === TA.auto.line && c.a.pos > TA.auto.at && ed.lineText(line)[TA.auto.at] === TA.auto.open
          && charAfter(page) === t) {
        e.preventDefault();
        ed.setCaret(page, { a: { line: c.a.line, pos: c.a.pos + 1 }, b: { line: c.a.line, pos: c.a.pos + 1 } });
        TA.auto = null;
        return;
      }
    }
    // ( [ { closed as you type (not straight before a word)
    if (S.settings.closeBrackets && sel.isCollapsed && (t === "(" || t === "[" || t === "{")) {
      const nx = charAfter(page);
      if (!nx || /[\s)\]}.,;:!?”’"'\u00a0]/.test(nx)) {
        e.preventDefault();
        document.execCommand("insertText", false, t + TY.PAIRS[t][1]);
        const c = ed.caret(page);
        if (c) {
          ed.setCaret(page, { a: { line: c.a.line, pos: c.a.pos - 1 }, b: { line: c.a.line, pos: c.a.pos - 1 } });
          TA.auto = { page, line: c.a.line, at: c.a.pos - 2, open: t };     // (at: where the opening bracket is)
        }
        return;
      }
    }
  } else if (e.inputType === "deleteContentBackward" && sel.isCollapsed && TA.auto && TA.auto.page === page) {
    // Backspace straight after a bracket put in with its closer: both go
    const c = ed.caret(page);
    if (c && c.a.line === TA.auto.line && c.a.pos === TA.auto.at + 1 && charBefore(page) === TA.auto.open
        && charAfter(page) === TY.PAIRS[TA.auto.open][1]) {
      e.preventDefault();
      ed.setCaret(page, { a: { line: c.a.line, pos: c.a.pos - 1 }, b: { line: c.a.line, pos: c.a.pos + 1 } });
      document.execCommand("delete");
      TA.auto = null;
    }
  }
});

// -- predictive typing
function ghostEl() {
  if (TA.ghost) return TA.ghost;
  const g = document.createElement("span");
  g.id = "ghost";
  g.className = "ghost";
  g.hidden = true;
  g.title = "Tab, or tap here, to take it";
  // a tap takes it (the page keeps the keyboard: no focus moves)
  const take = (e) => { e.preventDefault(); e.stopPropagation(); ghostTake(); };
  g.addEventListener("pointerdown", take);
  g.addEventListener("mousedown", (e) => e.preventDefault());
  document.body.appendChild(g);
  TA.ghost = g;
  return g;
}
function ghostHide() {
  if (TA.ghost) TA.ghost.hidden = true;
  TA.rest = "";
  TA.at = null;
}
function ghostShow(rest) {
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const r = sel.getRangeAt(0).cloneRange();
  r.collapse(false);
  let rect = r.getBoundingClientRect();
  if (!rect || (!rect.height && !rect.left)) {
    const rs = r.getClientRects();
    rect = rs.length ? rs[rs.length - 1] : null;
  }
  if (!rect || !rect.height) return;
  let el = r.startContainer;
  if (el.nodeType !== 1) el = el.parentNode;
  const cs = getComputedStyle(el);
  const g = ghostEl();
  g.textContent = rest;
  Object.assign(g.style, { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight,
    fontStyle: cs.fontStyle, letterSpacing: cs.letterSpacing, lineHeight: rect.height + "px",
    left: rect.left + "px", top: rect.top + "px", height: rect.height + "px" });
  g.hidden = false;
  TA.rest = rest;
  TA.at = ed.caret(page);
}
function ghostTake() {
  const rest = TA.rest;
  if (!rest) return false;
  ghostHide();
  page.focus();
  document.execCommand("insertText", false, rest);
  afterEdit();
  return true;
}
function predictAfterInput(e) {
  if (!S.settings.predict || aidsOff() || !TA.vocab || page.contentEditable === "false") { ghostHide(); return; }
  if (!(e.inputType === "insertText" || e.inputType === "insertCompositionText") || !e.data || !/\p{L}$/u.test(e.data)) { ghostHide(); return; }
  const sel = selIn(page);
  if (!sel || !sel.isCollapsed) { ghostHide(); return; }
  const c = ed.caret(page);
  const line = c && page.children[c.a.line];
  if (!line) { ghostHide(); return; }
  const text = ed.lineText(line);
  const prefix = TY.prefixOf(text.slice(0, c.a.pos), text.slice(c.a.pos));
  const rest = prefix ? TA.vocab.suggest(prefix) : "";
  if (rest) ghostShow(rest); else ghostHide();
}
onPages("input", predictAfterInput);
// anything else and it goes: another key, a click, the caret moved, the page scrolled
window.addEventListener("keydown", (e) => {
  if (!TA.rest) return;
  if (e.key === "Tab" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && P.some((p) => p.page === document.activeElement)) {
    e.preventDefault();
    e.stopImmediatePropagation();
    ghostTake();
    return;
  }
  if (!["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(e.key) && !(e.key.length === 1 && /\p{L}/u.test(e.key))) ghostHide();
}, true);
document.addEventListener("selectionchange", () => {
  if (!TA.rest) return;
  const c = ed.caret(page);
  if (!c || !TA.at || c.a.line !== TA.at.a.line || c.a.pos !== TA.at.a.pos || c.b.pos !== TA.at.b.pos) {
    // (typing a letter moves the caret too: the input handler shows the next offer)
    setTimeout(() => { const d = ed.caret(page); if (TA.rest && (!d || !TA.at || d.a.pos !== TA.at.a.pos || d.a.line !== TA.at.a.line)) ghostHide(); }, 0);
  }
});
for (const p of P) {
  p.scroller.addEventListener("scroll", () => ghostHide(), { passive: true });
  p.page.addEventListener("blur", () => setTimeout(() => { if (!P.some((q) => q.page === document.activeElement)) ghostHide(); }, 0));
}
window.addEventListener("resize", () => ghostHide());

// what the names are learned from: the page, and (in a project) every entry
function plainOf(n) {
  const t = n.text || "";
  return md.finalLines(md.parse(t)).map((ln) => ln.runs.map((r) => (r.img ? "" : r.t)).join("")).join("\n").split(md.OBJ).join("");
}
function learnWords() {
  if (!S.settings.predict) { TA.vocab = null; return; }
  const texts = P.filter((p) => p.note).map((p) => pageWords(p.page));
  if (S.store && S.store.isProject && !S.store.isDoc) {
    if (!TA.cache || TA.cache.store !== S.store) TA.cache = { store: S.store, map: new Map() };
    for (const n of S.store.all()) {
      if (P.some((p) => p.note === n) || (n.raw && n.raw.pdf)) continue;
      const t = n.text || "";
      const had = TA.cache.map.get(n);
      if (had && had[0] === t) { texts.push(had[1]); continue; }
      const plain = plainOf(n);
      TA.cache.map.set(n, [t, plain]);
      texts.push(plain);
    }
  }
  const code = typeof docLangTag === "function" ? spell.dictFor(docLangTag()) : "en-GB";
  const ok = spell.ready(code) ? (w) => spell.ok(w, code) : null;
  TA.vocab = new TY.Vocabulary().build(texts, ok, S.settings.predictOwn || [], S.settings.predictNever || []);
}
function learnSoon(ms = 4000) {
  clearTimeout(TA.timer);
  TA.timer = setTimeout(() => { TA.timer = 0; try { learnWords(); } catch (e) { TA.vocab = null; } }, ms);
}
async function predictWordsDialog() {
  const box = document.createElement("div");
  box.className = "cform";
  box.innerHTML = `<p>Names and terms to offer, one to a line (names of two or three words too: Pynter Bender).
    ${escapeHtml(ED.name)} also learns them from your writing: anything used twice.</p>
    <textarea class="own" rows="7" style="width:100%"></textarea>
    <p>Never offer these, one to a line:</p><textarea class="never" rows="4" style="width:100%"></textarea>`;
  box.querySelector(".own").value = (S.settings.predictOwn || []).join("\n");
  box.querySelector(".never").value = (S.settings.predictNever || []).join("\n");
  const v = await ask("Predictive Typing Words", box, [["OK", "ok", true]]);
  if (v !== "ok") return;
  const clean = (t) => t.split("\n").map((x) => x.trim()).filter(Boolean);
  S.settings.predictOwn = clean(box.querySelector(".own").value);
  S.settings.predictNever = clean(box.querySelector(".never").value);
  saveSettings();
  learnSoon(0);
}

function splitAtCaret() {
  const sel = window.getSelection();
  if (!sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (!r.collapsed) r.deleteContents();
  const line = ed.lineOf(r.startContainer, page);
  if (!line) return null;
  const tail = document.createRange();
  tail.setStart(r.startContainer, r.startOffset);
  tail.setEnd(line, line.childNodes.length);
  const frag = tail.extractContents();
  const nl = document.createElement("div");
  nl.className = "ln";
  nl.appendChild(frag);
  // empty formatting left at the ends goes
  for (const el of [...line.querySelectorAll("*"), ...nl.querySelectorAll("*")]) {
    if (el.tagName !== "IMG" && el.tagName !== "BR" && !el.textContent && !el.querySelector("img")) el.remove();
  }
  if (!ed.lineText(line)) { line.textContent = ""; line.appendChild(document.createElement("br")); }
  if (!ed.lineText(nl)) { nl.textContent = ""; nl.appendChild(document.createElement("br")); }
  else for (const br of nl.querySelectorAll("br")) br.remove();
  line.after(nl);
  return [line, nl];
}

function enter() {
  linkifyBeforeCaret();
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const line = ed.lineOf(sel.getRangeAt(0).startContainer, page);
  if (!line) return;
  const kind = line.dataset.kind;
  if ((kind === "ul" || kind === "ol" || kind === "quote") && !ed.lineText(line).trim()) {
    // Enter on an empty bullet or quote line: the list (or quote) ends
    delete line.dataset.kind;
    delete line.dataset.mark;
    afterEdit();
    return;
  }
  const got = splitAtCaret();
  if (!got) return;
  const [, nl] = got;
  if (kind === "ul" || kind === "ol" || kind === "quote") {
    nl.dataset.kind = kind;
    if (line.dataset.mark) nl.dataset.mark = line.dataset.mark;
  }
  if (line.dataset.code) { nl.dataset.code = "1"; nl.dataset.raw = ""; }
  else if (line.dataset.align) nl.dataset.align = line.dataset.align;      // as in Word: the next line goes on aligned
  if (line.dataset.ls && !line.dataset.code) { nl.dataset.ls = line.dataset.ls; nl.style.setProperty("--ls", line.dataset.ls); }
  ed.placeCaret(nl, 0);
  afterEdit();
  scrollCaretIntoView();
}

function scrollCaretIntoView() {
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const node = sel.getRangeAt(0).startContainer;
  const el = node.nodeType === 1 ? node : node.parentNode;
  if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
}

const INLINE = [
  [/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, "b"],
  [/==([^=\s](?:[^=]*[^=\s])?)==$/, "h"],
  [/~~([^~\s](?:[^~]*[^~\s])?)~~$/, "s"],
  [/(?:^|[^*\p{L}\p{N}])\*([^*\s](?:[^*]*[^*\s])?)\*$/u, "i"],
  [/(?:^|[^_\p{L}\p{N}])_([^_\s](?:[^_]*[^_\s])?)_$/u, "i"],
];

onPages("input", (e) => {
  decisionUndo = null;                // (1.12.0: Ctrl+Z after typing undoes the typing, not an accept or reject)
  if (cellAt(e.target) || cellOfSel()) { tidyCell(cellAt(e.target) || cellOfSel()); changed(); return; }
  if (ed.tidy(page)) { /* put right */ }
  if (e.inputType === "insertText" && e.data) {
    const ch = e.data[e.data.length - 1];
    if (ch === " ") { blockMarkdown(); linkifyBeforeCaret(1); }
    if ("*=~_".includes(ch)) inlineMarkdown();
  }
  ed.relayout(page);
  changed();
});

// "# ", "## ", "- ", "1. ", "> " at the start of a line
function blockMarkdown() {
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return;
  const r = sel.getRangeAt(0);
  const line = ed.lineOf(r.startContainer, page);
  if (!line || line.dataset.kind || line.dataset.code) return;
  const pos = ed.offsetIn(line, r.startContainer, r.startOffset);
  const before = ed.lineText(line).slice(0, pos);
  let kind = null;
  const m = /^(#{1,3}) $|^([-*+]) $|^(\d+)[.)] $|^> $/.exec(before.replace(/ /g, " "));
  if (!m) return;
  if (m[1]) kind = "h" + m[1].length;
  else if (m[2]) kind = "ul";
  else if (m[3]) kind = "ol";
  else kind = "quote";
  const del = document.createRange();
  const [n1, o1] = ed.pointAt(line, 0);
  del.setStart(n1, o1);
  del.setEnd(r.startContainer, r.startOffset);
  del.deleteContents();
  delete line.dataset.raw;
  line.dataset.kind = kind;
  if (!ed.lineText(line)) { line.textContent = ""; line.appendChild(document.createElement("br")); ed.placeCaret(line, 0); }
}

// **bold**, *italic*, ==highlight==, ~~strike~~ as you finish typing them
function inlineMarkdown() {
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return;
  const r = sel.getRangeAt(0);
  const node = r.startContainer;
  if (node.nodeType !== 3) return;
  const line = ed.lineOf(node, page);
  if (!line || line.dataset.code) return;
  const before = node.data.slice(0, r.startOffset);
  for (const [re, f] of INLINE) {
    const m = re.exec(before);
    if (!m) continue;
    const inner = m[1];
    const markLen = f === "i" ? 1 : 2;
    const end = r.startOffset;
    const start = end - inner.length - 2 * markLen;            // a character before the marker is kept
    const rng = document.createRange();
    rng.setStart(node, start);
    rng.setEnd(node, end);
    rng.deleteContents();
    const el = f === "b" ? document.createElement("b") : f === "i" ? document.createElement("i") :
      f === "s" ? document.createElement("strike") : document.createElement("span");
    if (f === "h") el.setAttribute("style", "background-color: " + ed.HL + ";");
    el.textContent = inner;
    rng.insertNode(el);
    // typing goes on outside it
    const after = document.createTextNode("​");
    el.after(after);
    ed.placeCaret(after, 1);
    return;
  }
}

// a web address before the caret becomes a live link
function linkifyBeforeCaret(back = 0) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !sel.isCollapsed) return;
  const r = sel.getRangeAt(0);
  const node = r.startContainer;
  if (node.nodeType !== 3) return;
  const line = ed.lineOf(node, page);
  if (!line || line.dataset.code || node.parentNode.closest && node.parentNode.closest("a")) return;
  const upto = r.startOffset - back;
  const text = node.data.slice(0, upto);
  const k = Math.max(text.lastIndexOf(" "), text.lastIndexOf(" "), text.lastIndexOf("​")) + 1;
  const word = text.slice(k);
  if (!word) return;
  const end = md.urlSpan(word, 0);
  if (!end) return;
  const rng = document.createRange();
  rng.setStart(node, k);
  rng.setEnd(node, k + end);
  const a = document.createElement("a");
  a.href = md.hrefOf(word.slice(0, end));
  rng.surroundContents(a);
  const sel2 = window.getSelection();
  const tailNode = a.nextSibling;
  if (tailNode && tailNode.nodeType === 3) ed.placeCaret(tailNode, Math.min(tailNode.data.length, upto - (k + end) + back));
  else { const t = document.createTextNode(""); a.after(t); ed.placeCaret(t, 0); }
  void sel2;
}

// ------------------------------------------------------------------ RW-Draft 1.26.1: Undo and Redo of its own
// The browser's own Undo couldn't be relied on: RW-Draft tidies the page as you type, which broke it into a letter at
// a time (Chrome) or emptied it (the desktop app's WebKit). Now RW-Draft keeps the page as it was before each change:
// typing is one step until you pause (0.8 s) or start a new word or line, and each other change (bold, a heading,
// a paste, Replace) is a step of its own. Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z, and Edit ▸ Undo / Redo, step through them.
// (While changes are tracked, Review's own Undo, which keeps the tracked changes, is used as before.)
const HIST_MAX = 300, HIST_PAUSE_MS = 800;
function histOf(pane) { return pane.hist || (pane.hist = { note: null, undo: [], redo: [], last: null, open: false, timer: 0, kind: "", busy: false }); }
function histSnap(pane) { return { html: pane.page.innerHTML, c: ed.caret(pane.page) }; }
function histReset(pane) {
  const H = histOf(pane);
  clearTimeout(H.timer);
  Object.assign(H, { note: pane.note, undo: [], redo: [], last: histSnap(pane), open: false, kind: "" });
}
function histSettle(pane) {
  const H = histOf(pane);
  clearTimeout(H.timer);
  if (H.note !== pane.note || !H.last) return histReset(pane);
  if (H.open) { H.last = histSnap(pane); H.open = false; H.kind = ""; }
}
function histPush(pane) {
  const H = histOf(pane);
  // (1.27.2) the page as it was, with the caret where the change is made (Undo takes you back to it)
  let c = null;
  try { if (pane.page.contains(window.getSelection().anchorNode)) c = ed.caret(pane.page); } catch (e) { c = null; }
  H.undo.push(c ? { html: H.last.html, c } : H.last);
  if (H.undo.length > HIST_MAX) H.undo.shift();
  H.redo = [];
}
// before the browser changes the page (typing, deleting, pasting, dropping)
function histBefore(pane, e) {
  const H = histOf(pane);
  if (H.busy || pane.note !== H.note) { if (pane.note !== H.note) histReset(pane); if (H.busy) return; }
  const t = e.inputType || "";
  const kind = t.startsWith("insertText") || t === "insertCompositionText" ? "type" : t.startsWith("delete") ? "delete" : t;
  const boundary = kind !== H.kind || kind === "insertParagraph" || t.startsWith("insertFrom") ||
    (kind === "type" && /^\s$/.test(e.data || "") && H.kind === "type" && !H.space);
  if (H.open && boundary) histSettle(pane);
  if (!H.open) { histPush(pane); H.open = true; H.kind = kind; }
  H.space = kind === "type" && /^\s$/.test(e.data || "");
  clearTimeout(H.timer);
  H.timer = setTimeout(() => histSettle(pane), HIST_PAUSE_MS);
}
// after a change: one RW-Draft made itself (bold, a heading, Replace…) is a step of its own
function histChanged(pane) {
  const H = histOf(pane);
  if (H.busy) return;
  if (H.note !== pane.note) { histReset(pane); return; }
  if (H.open) return;                          // typing: closed when you pause
  if (H.last && H.last.html === pane.page.innerHTML) return;
  histPush(pane);
  H.last = histSnap(pane);
}
function histStep(back) {
  const pane = A;
  if (!pane.note || pane.note.readOnly || pane.page.contentEditable === "false") return;
  const H = histOf(pane);
  if (H.note !== pane.note) histReset(pane);
  histSettle(pane);
  const from = back ? H.undo : H.redo, to = back ? H.redo : H.undo;
  if (!from.length) { toast(back ? "Nothing to undo." : "Nothing to redo.", 1200); return; }
  to.push(histSnap(pane));
  const st = from.pop();
  H.busy = true;
  try {
    pane.page.innerHTML = st.html;
    ed.relayout(pane.page);
    loadPictures(pane.page);
    pane.page.focus({ preventScroll: true });
    if (st.c) { ed.setCaret(pane.page, st.c); caretIntoView(pane); }
    changed(pane);
    updateButtons();
  } finally { H.busy = false; }
  H.last = histSnap(pane);
}
for (const p of P) p.page.addEventListener("beforeinput", (e) => {
  if (typeof trackingHere === "function" && trackingHere(p)) return;
  const t = e.inputType || "";
  if (t === "historyUndo" || t === "historyRedo") {            // the browser's own Undo (its menu, a shake…): ours
    if (cellOfSel()) return;
    e.preventDefault(); setActive(p);
    if (t === "historyUndo") COMMANDS.undo(); else COMMANDS.redo();
    return;
  }
  if (p.note && !p.note.readOnly) histBefore(p, e);
}, true);
// ------------------------------------------------------------------ (1.27.2) your place kept
// A command that comes back to the page (a menu, Find, the palette, a dialog, Highlight…) used to find no caret
// there (it was in the menu or box) and the browser put one at the start: the page jumped to the top. Now each
// page remembers where you were (the caret or the words chosen), and coming back puts you there, the view as
// it was. Only going somewhere (a bookmark, a heading, a match you went to) moves you.
const SPOT = new Map();          // pane -> { note, range }
document.addEventListener("selectionchange", () => {
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const p = P.find((q) => q.page.contains(sel.anchorNode));
  if (p && p.note) SPOT.set(p, { note: p.note, range: sel.getRangeAt(0).cloneRange() });
});
function scrollerOf(p) { return p.page.closest(".scroller"); }
function caretIntoView(p) {
  const sel = window.getSelection(), sc = scrollerOf(p);
  if (!sel.rangeCount || !sc) return;
  let r = sel.getRangeAt(0).getBoundingClientRect();
  if (!r.height) { const n = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement); if (n) r = n.getBoundingClientRect(); }
  const box = sc.getBoundingClientRect();
  if (r.top < box.top + 20 || r.bottom > box.bottom - 20) sc.scrollTop += r.top - box.top - sc.clientHeight / 3;
}
function backToSpot(p) {
  const s = SPOT.get(p);
  if (!s || s.note !== p.note || !s.range.startContainer.isConnected || !p.page.contains(s.range.startContainer)) return false;
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(s.range.cloneRange());
  return true;
}
for (const p of P) {
  const focusIt = HTMLElement.prototype.focus;
  p.page.focus = function (opts) {
    const sel = window.getSelection();
    const inside = sel.rangeCount && p.page.contains(sel.anchorNode);
    const sc = scrollerOf(p), top = sc ? sc.scrollTop : 0;
    focusIt.call(p.page, { preventScroll: true });
    if (!inside) backToSpot(p);
    if (sc && !(opts && opts.scrollToCaret)) sc.scrollTop = top;
  };
}
// a dialog or the palette closed with nothing else to go to: back to the page, where you were
new MutationObserver(() => {
  if (!$("dialog").hidden) return;
  setTimeout(() => {
    const a = document.activeElement;
    if ((!a || a === document.body || $("dialog").contains(a)) && A.note && $("findbar").hidden !== false && !reader) A.page.focus();
  }, 0);
}).observe($("dialog"), { attributes: true, attributeFilter: ["hidden"] });

// Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z in the page (Review's tracking has its own; boxes keep the browser's)
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || !$("dialog").hidden) return;
  const k = (e.key || "").toLowerCase(), code = e.code;
  const undo = (k === "z" || code === "KeyZ") && !e.shiftKey, redo = k === "y" || code === "KeyY" || ((k === "z" || code === "KeyZ") && e.shiftKey);
  if (!undo && !redo) return;
  const inPage = P.some((p) => p.page === document.activeElement || (p.page.contains(document.activeElement) && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)));
  if (!inPage) return;
  const p = P.find((q) => q.page.contains(document.activeElement));
  if (p && p !== A) setActive(p);
  if (typeof trackingHere === "function" && trackingHere()) return;     // Review's Undo, below
  if (cellOfSel()) return;                                               // in a table's cell: the browser's
  e.preventDefault();
  e.stopImmediatePropagation();
  if (undo) COMMANDS.undo(); else COMMANDS.redo();
}, true);

// ------------------------------------------------------------------ keys
document.addEventListener("keydown", (e) => {
  const c = e.ctrlKey || e.metaKey;
  const k = e.key;
  let fn = null;
  const plainCtrl = c && !e.shiftKey && !e.altKey;
  const ak = plainCtrl ? { KeyL: "left", KeyE: "center", KeyR: "right", KeyJ: "justify" }[e.code] ||
    { l: "left", e: "center", r: "right", j: "justify" }[(k || "").toLowerCase()] : null;
  if (ak) {
    // Ctrl+L / E / R / J: alignment, as in Ross Writer and Word (the browser's own uses of them don't happen)
    e.preventDefault();
    const inBox = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (!inBox && page.isContentEditable) COMMANDS[ak]();
    return;
  }
  // (1.26.0) a word processor's own: Ctrl+O open, Ctrl+N a new Word document, Ctrl+W close the document,
  // Ctrl+] / Ctrl+[ the chosen words' size up or down a point (Word's)
  if (c && !e.shiftKey && !e.altKey && (e.code === "KeyO" || k === "o" || k === "O")) fn = chooseWordDoc;
  else if (c && !e.shiftKey && !e.altKey && (e.code === "KeyN" || k === "n" || k === "N")) fn = newWordDoc;
  else if (c && !e.shiftKey && !e.altKey && (e.code === "KeyW" || k === "w" || k === "W") && S.store) fn = closeToStart;
  else if (c && !e.shiftKey && !e.altKey && (e.code === "KeyS" || k === "s" || k === "S")) fn = saveKey;
  else if (c && !e.shiftKey && !e.altKey && (e.code === "BracketRight" || e.code === "BracketLeft")) {
    const up = e.code === "BracketRight";
    fn = ED.project && hasWordsChosen() ? () => growFont(up ? 1 : -1) : COMMANDS[up ? "bigger" : "smaller"];
  }
  else if (c && e.altKey && !e.shiftKey && (k === "m" || k === "M" || e.code === "KeyM")) fn = addComment;
  else if (c && !e.altKey && !e.shiftKey && (k === "F1" || e.code === "F1")) fn = commandPalette;   // 1.27.3: Ctrl+F1
  else if (c && !e.altKey && !e.shiftKey && (e.code === "KeyK" || k === "k" || k === "K")) fn = commandPalette;   // (still works)
  else if (c && e.shiftKey && !e.altKey && k === "Enter") fn = toggleFocus;
  else if (c && e.shiftKey && !e.altKey && (e.code === "KeyA" || k === "a" || k === "A")) fn = selectAllShown;
  else if (c && e.altKey && !e.shiftKey && (e.code === "KeyY" || k === "y" || k === "Y") && draftOn()) fn = showInspector;
  else if (c && e.altKey && !e.shiftKey && (e.code === "KeyE" || k === "e" || k === "E") && draftOn()) fn = compileDialog;
  else if (c && e.altKey && !e.shiftKey && (e.code === "KeyL" || k === "l" || k === "L")) fn = toggleClassic;
  else if (c && e.altKey && !e.shiftKey && ED.project && (e.code === "KeyW" || k === "w" || k === "W")) fn = toggleRwLook;
  else if (c && e.altKey && !e.shiftKey && (e.code === "BracketLeft" || e.code === "BracketRight")) fn = () => sideWidth(e.code === "BracketRight" ? 30 : -30);
  else if (c && e.shiftKey && (k === "H" || k === "h")) fn = COMMANDS.highlight;
  else if (c && e.shiftKey && (k === "X" || k === "x")) fn = COMMANDS.strike;
  else if (c && e.shiftKey && (k === "N" || k === "n")) fn = COMMANDS.normal;
  else if (c && e.shiftKey && (k === "*" || e.code === "Digit8")) fn = COMMANDS.ul;
  else if (c && e.shiftKey && (k === "&" || e.code === "Digit7")) fn = COMMANDS.ol;
  else if (c && e.shiftKey && (k === "D" || k === "d")) fn = COMMANDS.dark;
  else if (c && !e.shiftKey && !e.altKey && (k === "d" || k === "D" || e.code === "KeyD")) fn = ED.project ? fontWordsDialog : fontsDialog;
  else if (c && e.shiftKey && !e.altKey && (k === "L" || k === "l")) fn = () => { if (S.settings.spread) toggleSpread(); else togglePageView(); };
  else if (c && e.altKey && !e.shiftKey && (k === "p" || k === "P" || e.code === "KeyP") && ED.project) fn = toggleSpread;
  else if (c && e.altKey && !e.shiftKey && (k === "j" || k === "J" || e.code === "KeyJ")) fn = toggleList;
  else if (c && e.altKey && !e.shiftKey && (k === "i" || k === "I" || e.code === "KeyI")) fn = togglePop;
  else if (c && e.altKey && !e.shiftKey && (k === "o" || k === "O" || e.code === "KeyO")) fn = ED.project ? toggleOutline : showHeadings;
  else if (c && e.altKey && !e.shiftKey && ED.project && (k === "b" || k === "B" || e.code === "KeyB")) fn = toggleBookmarksPane;   // (1.24.0) as Ross Writer
  else if (c && e.altKey && !e.shiftKey && (k === "f" || k === "F" || e.code === "KeyF")) fn = fnOn(A) ? () => insertNote("footnote") : focusSearch;
  else if (c && e.altKey && !e.shiftKey && (k === "d" || k === "D" || e.code === "KeyD") && fnOn(A)) fn = () => insertNote("endnote");
  else if (c && e.altKey && e.shiftKey && (k === "v" || k === "V" || e.code === "KeyV")) fn = () => pasteFromClipboard(true);
  else if (c && e.altKey && !e.shiftKey && (k === "=" || k === "+" || e.code === "Equal")) fn = () => commentSize(1);
  else if (c && e.altKey && !e.shiftKey && (k === "-" || e.code === "Minus")) fn = () => commentSize(-1);
  else if (c && e.altKey && !e.shiftKey && (k === "0" || e.code === "Digit0")) fn = () => commentSize(0);
  else if (c && e.shiftKey && !e.altKey && ED.project && (k === ">" || e.code === "Period") && hasWordsChosen()) fn = () => growFont(1);
  else if (c && e.shiftKey && !e.altKey && ED.project && (k === "<" || e.code === "Comma") && hasWordsChosen()) fn = () => growFont(-1);
  else if (c && !e.shiftKey && !e.altKey && ED.project && (k === "." || e.code === "Period")) fn = () => supSub("sup");
  else if (c && !e.shiftKey && !e.altKey && ED.project && (k === "," || e.code === "Comma")) fn = () => supSub("sub");
  else if (c && !e.shiftKey && !e.altKey && ED.project && k === "Enter") fn = pageBreak;
  else if (c && e.shiftKey && (k === ">" || e.code === "Period")) fn = COMMANDS.bigger;
  else if (c && e.shiftKey && (k === "<" || e.code === "Comma")) fn = COMMANDS.smaller;
  else if (c && e.shiftKey && !e.altKey && (k === "G" || k === "g")) fn = () => findGo(true);
  else if ((c && !e.shiftKey && !e.altKey && (k === "g" || k === "G")) || (k === "F5" && !c)) fn = goTo;
  else if (k === "F7" && e.shiftKey && !c && ED.project) fn = () => thesaurus();
  else if (k === "F7" && !c) fn = toggleSpelling;
  else if (k === "F6" && !c) fn = e.shiftKey ? switchPane : () => setSplit(S.settings.split ? "" : "h");
  else if (e.altKey && !c && !e.shiftKey && ["1", "2", "3"].includes(k)) fn = () => setSpacingTo({ 1: 100, 2: 200, 3: 150 }[k]);
  else if (e.altKey && e.shiftKey && !c && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(k)) {
    fn = () => moveNote({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "out", ArrowRight: "in" }[k]);
  }
  else if (c && !e.shiftKey && (k === "1" || k === "2" || k === "3")) fn = COMMANDS["h" + k];
  else if (c && !e.altKey && (k === "m" || k === "M")) fn = ED.project && inList() ? () => listLevel(e.shiftKey ? -1 : 1)
    : e.shiftKey ? COMMANDS.normal : COMMANDS.quote;
  else if (c && (k === ";" || k === ":")) fn = e.shiftKey ? COMMANDS.datetime : COMMANDS.date;
  else if (c && k === " ") fn = COMMANDS.clear;
  else if (c && (k === "=" || k === "+")) fn = COMMANDS.bigger;
  else if (c && k === "-") fn = COMMANDS.smaller;
  else if (c && k === "0") fn = () => setSize(0);
  else if (c && (k === "p" || k === "P")) fn = PV.on ? printPreview : printNote;
  else if (c && k === "F2" && ED.project) fn = () => (PV.on ? closePreview() : printPreview());
  else if (c && e.shiftKey && !e.altKey && (k === "F" || k === "f")) fn = listAll;
  else if (c && e.shiftKey && !e.altKey && (k === "O" || k === "o")) fn = showRecent;
  else if (c && !e.shiftKey && (k === "f" || k === "F")) fn = () => openFind(false);
  else if (c && !e.shiftKey && (k === "h" || k === "H")) fn = () => openFind(true);
  else if (k === "F3" && e.shiftKey && ED.project) fn = () => changeCase();
  else if (c && e.shiftKey && !e.altKey && (k === "S" || k === "s")) fn = saveAs;        // (V9 1.10.0 too)
  else if (k === "F3" && e.shiftKey && c && ED.project) fn = () => findGo(true);
  else if (k === "F5" && c && e.shiftKey && (ED.project || bookOn())) fn = insertBookmark;
  else if (k === "F3") fn = () => findGo(e.shiftKey);
  else if (k === "Escape" && PV.on && !openMenu && $("dialog").hidden) fn = closePreview;
  else if (k === "Escape" && !$("findbar").hidden && !openMenu && $("dialog").hidden) fn = closeFind;
  else if (c && e.altKey && (k === "n" || k === "N")) fn = () => newNote(false);
  else if (c && (k === "\\" || k === "|" || e.code === "Backslash")) fn = e.shiftKey ? COMMANDS.splitv : COMMANDS.splith;
  else if (c && (k === "b" || k === "B" || k === "i" || k === "I" || k === "u" || k === "U") && document.activeElement === page) {
    fn = COMMANDS[{ b: "bold", i: "italic", u: "underline" }[k.toLowerCase()]];
  } else if (e.altKey && !c && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(k)) {
    fn = () => moveNote({ ArrowUp: "up", ArrowDown: "down", ArrowLeft: "out", ArrowRight: "in" }[k]);
  }
  if (fn) { e.preventDefault(); fn(); }
});

// ------------------------------------------------------------------ pasting and dropping
onPages("paste", async (e) => {
  const dt = e.clipboardData;
  if (!dt) return;
  if (cellOfSel()) {
    // (1.8.0) into a table's cell: the words only
    e.preventDefault();
    if (page.contentEditable === "false") return;
    const t = (dt.getData("text/plain") || "").replace(/\r\n?/g, "\n");
    if (t) document.execCommand("insertText", false, t);
    return;
  }
  const files = [...dt.files].filter((f) => f.type.startsWith("image/"));
  e.preventDefault();
  if (files.length) { await addPictures(files); return; }
  const html = dt.getData("text/html");
  const text = dt.getData("text/plain");
  // (RossDraft 1.11.0) as Edit ▸ Paste Special ▸ Ctrl+V Pastes says (Ross Note: as before)
  const { lines, plain } = pastedLines(ED.project ? pasteMode() : "match", html, text);
  if (!lines.length) return;
  pasteLines(lines, plain);
});

function pasteLines(lines, plain) {
  if (plain) { insertText(lines.map((l) => l.runs.map((r) => r.t).join("")).join(" ")); return; }
  const got = splitAtCaret();
  if (!got) return;
  const [first, rest] = got;
  let at = first;
  // the first pasted line joins the line the caret was in (unless it's a heading or list line)
  let k = 0;
  if (!lines[0].kind && !lines[0].code) {
    const el = ed.lineElement(lines[0]);
    for (const br of first.querySelectorAll("br")) br.remove();
    while (el.firstChild) { if (el.firstChild.tagName === "BR") el.firstChild.remove(); else first.appendChild(el.firstChild); }
    k = 1;
  }
  for (; k < lines.length; k++) {
    const el = ed.lineElement(lines[k]);
    at.after(el);
    at = el;
  }
  // the rest of the line the caret was in follows the pasted text
  if (ed.lineText(rest)) {
    const last = at;
    for (const br of last.querySelectorAll("br")) br.remove();
    const pos = ed.lineText(last).length;
    while (rest.firstChild) last.appendChild(rest.firstChild);
    rest.remove();
    const [n, o] = ed.pointAt(last, pos);
    ed.placeCaret(n, o);
  } else {
    rest.remove();
    const [n, o] = ed.pointAt(at, ed.lineText(at).length);
    ed.placeCaret(n, o);
  }
  if (!ed.lineText(first) && first !== at && !first.querySelector("img")) first.remove();
  loadPictures();
  afterEdit();
  scrollCaretIntoView();
}

onPages("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) e.preventDefault(); });
onPages("drop", async (e) => {
  if (cellAt(e.target)) { e.preventDefault(); return; }
  const pdf = [...e.dataTransfer.files].find((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
  if (pdf) { e.preventDefault(); await openPdfReader(pdf); return; }
  const deck = [...e.dataTransfer.files].find((f) => SLIDES_RE.test(f.name));
  if (deck) { e.preventDefault(); await openSlides(deck); return; }
  const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
  if (!files.length) return;
  e.preventDefault();
  const pos = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) :
    document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
  if (pos) ed.placeCaret(pos.offsetNode || pos.startContainer, pos.offset != null ? pos.offset : pos.startOffset);
  await addPictures(files);
});

for (const id of ["file-pic", "file-book", "file-docx"]) {
  $(id).addEventListener("click", () => { S.picking = true; });
  $(id).addEventListener("cancel", () => { S.picking = false; });
}
$("file-pic").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  if (!files.length) return;
  if (savedCaret) setActive(savedCaret.pane);
  page.focus();
  if (savedCaret) ed.setCaret(page, savedCaret.c);
  await addPictures(files);
});

// ------------------------------------------------------------------ pictures
function pictureStamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
}

// a photo larger than 2,000 pixels is stored reduced to that (unless Keep Photos at Full Size)
async function preparePicture(file) {
  let name = file.name && file.name !== "image.png" && file.name !== "blob" ? file.name : `Pasted ${pictureStamp()}.png`;
  name = name.replace(/[\\/:*?"<>|#%]/g, " ").trim() || "Picture.jpg";
  if (S.settings.keepFull || /gif|svg/.test(file.type)) return [file, name];
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const big = Math.max(bmp.width, bmp.height);
    if (big <= LONG_SIDE) { bmp.close && bmp.close(); return [file, name]; }
    const k = LONG_SIDE / big;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    const g = c.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const png = file.type === "image/png";
    const blob = await new Promise((ok) => c.toBlob(ok, png ? "image/png" : "image/jpeg", 0.9));
    const stem = name.replace(/\.[^.]+$/, "");
    return [blob, stem + (png ? ".png" : ".jpg")];
  } catch (e) {
    return [file, name];
  }
}

async function addPictures(files) {
  if (!S.note) return;
  toast("Adding the picture…", 60000);
  const parts = [];
  await queue(async () => {
    for (const f of files) {
      const [blob, name] = await preparePicture(f);
      parts.push(await S.store.savePicture(blob, name));
    }
  });
  page.focus();
  // each picture on a line of its own
  let got = splitAtCaret();
  if (!got) {
    const last = page.lastElementChild;
    ed.placeCaret(last, last.childNodes.length);
    got = splitAtCaret();
    if (!got) return;
  }
  let [line, rest] = got;
  let at = line;
  if (!ed.lineText(line) && !line.querySelector("img")) { at = line.previousElementSibling; line.remove(); }
  for (const p of parts) {
    const div = ed.lineElement({ kind: null, runs: [{ t: md.OBJ, f: new Set(), img: { src: "", size: "", target: p } }] });
    if (at) at.after(div); else page.prepend(div);
    at = div;
  }
  ed.placeCaret(rest, 0);
  loadPictures();
  afterEdit();
  hideToast();
  scrollCaretIntoView();
}

// ------------------------------------------------------------------ taps on links and pictures
function showChip(el, buttons) {
  const chip = $("chip");
  chip.textContent = "";
  for (const [label, fn, on] of buttons) {
    if (fn == null) { const l = document.createElement("span"); l.className = "chiplab"; l.textContent = label; chip.appendChild(l); continue; }
    const b = document.createElement("button");
    b.textContent = label;
    if (on) b.classList.add("on");
    b.onmousedown = (e) => e.preventDefault();
    b.onclick = (e) => { e.preventDefault(); fn(); };
    chip.appendChild(b);
  }
  chip.hidden = false;
  const r = el.getBoundingClientRect();
  const w = chip.offsetWidth * uiz(), h = chip.offsetHeight * uiz();
  let top = r.bottom + 6;
  if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
  putAt(chip, Math.max(8, Math.min(window.innerWidth - w - 8, r.left)), top);
}
function hideChip() { $("chip").hidden = true; for (const i of document.querySelectorAll(".page img.sel")) i.classList.remove("sel"); }

onPages("click", (e) => {
  const img = e.target.closest && e.target.closest("img.pic");
  if (img) {
    hideChip();
    img.classList.add("sel");
    const size = img.dataset.size || "";
    const set = (s) => () => { img.dataset.size = s; img.dataset.changed = "1"; delete img.dataset.alt; sizePicture(img); afterEdit(); hideChip(); };
    showChip(img, [
      ["Small", set("small"), size === "small"], ["Medium", set("medium"), size === "medium"],
      ["Full width", set(""), size === ""],
      ["Open", () => { if (img.src) window.open(img.src, "_blank"); hideChip(); }],
      ["Remove", () => { const line = img.closest(".ln"); img.remove(); if (line && !ed.lineText(line)) line.appendChild(document.createElement("br")); afterEdit(); hideChip(); }],
    ]);
  }
});

document.addEventListener("selectionchange", () => {
  if (!S.note) return;
  wordsSoon();
  updateButtons();
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const p = P.find((q) => q.page.contains(sel.anchorNode));
  if (!p) return;
  setActive(p);
  if (document.querySelector(".page img.sel")) return;
  const n = sel.anchorNode;
  const a = (n.nodeType === 1 ? n : n.parentNode).closest && (n.nodeType === 1 ? n : n.parentNode).closest("a");
  if (a && sel.isCollapsed && page.contains(a)) {
    const href = a.getAttribute("href");
    const local = /^file:/i.test(href);
    showChip(a, [[local ? "On the laptop: " + md.unquote(href.split("/").pop()) : "Open ↗", () => {
      if (!local) window.open(href, "_blank", "noopener");
      hideChip();
    }]]);
  } else if (!(tcChipId != null && ED.project && (changeAtCaret() || {}).id === tcChipId)) { tcChipId = null; hideChip(); }   // (1.12.0: a change's chip stays while on it)
});

// ------------------------------------------------------------------ the menus (as on the laptop)
let openMenu = null;
function fillMenu(m, items, sub) {
  m.textContent = "";
  for (const it of items) {
    if (it === "-") { m.appendChild(document.createElement("hr")); continue; }
    if (typeof it === "string") { const l = document.createElement("div"); l.className = "lab"; l.textContent = it; m.appendChild(l); continue; }
    const b = document.createElement("button");
    const tick = document.createElement("span");
    tick.className = "tick";
    tick.textContent = it.on ? "✓" : "";
    b.append(tick, document.createTextNode(it.label));
    if (it.keys || it.sub) { const k = document.createElement("span"); k.className = "keys"; k.textContent = it.sub ? "▸" : it.keys; b.appendChild(k); }
    if (it.off) b.disabled = true;
    b.addEventListener("mousedown", (e) => e.preventDefault());       // the caret stays in the note
    if (it.sub) {
      // 1.9.4: a submenu, opened by pointing at it, a click or a tap, or → on the keyboard
      b.classList.add("has-sub");
      const open = () => showSubmenu(b, it.sub);
      b.addEventListener("mouseenter", open);
      b.onclick = open;
      b.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") { e.preventDefault(); open(); const f = $("submenu").querySelector("button:not(:disabled)"); if (f) f.focus(); } });
    } else {
      if (!sub) b.addEventListener("mouseenter", hideSubmenu);
      if (sub) b.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") { e.preventDefault(); const o = $("menu").querySelector("button.has-sub.open"); hideSubmenu(); if (o) o.focus(); } });
      b.onclick = async () => { hideMenu(); if (reader && !it.reader && !(await closeReader())) return; it.fn(); };
    }
    m.appendChild(b);
  }
}
function showMenu(anchor, items) {
  const m = $("menu");
  hideSubmenu();
  fillMenu(m, items, false);
  m.hidden = false;
  const r = anchor.getBoundingClientRect(), z = uiz();
  putAt(m, 0, 0);          // measured where there's room for all of it
  putAt(m, Math.max(8, Math.min(r.left, window.innerWidth - m.offsetWidth * z - 8)),
    Math.max(8, Math.min(r.bottom + 2, window.innerHeight - m.offsetHeight * z - 8)));
}
function showSubmenu(btn, items) {
  const sm = $("submenu");
  for (const o of $("menu").querySelectorAll("button.has-sub.open")) o.classList.remove("open");
  btn.classList.add("open");
  fillMenu(sm, typeof items === "function" ? items() : items, true);
  sm.hidden = false;
  const r = btn.getBoundingClientRect(), mr = $("menu").getBoundingClientRect(), z = uiz();
  putAt(sm, 0, 0);
  const sw = sm.offsetWidth * z, sh = sm.offsetHeight * z;
  let left = mr.right - 4;
  if (left + sw > window.innerWidth - 8) left = Math.max(8, mr.left - sw + 4);   // no room: on the left
  putAt(sm, left, Math.max(8, Math.min(r.top - 4, window.innerHeight - sh - 8)));
}
function hideSubmenu() {
  const sm = $("submenu");
  if (sm) sm.hidden = true;
  for (const o of document.querySelectorAll("#menu button.has-sub.open")) o.classList.remove("open");
}
// (1.15.1) the page's menu, opened by a finger: put where it doesn't cover the words chosen (below them, above
// them, or beside them, whichever has room; else where it covers least); gone once the selection's ends are moved
const TM = { at: 0, range: null };
function menuClearOf(r) {
  const m = $("menu"), z = uiz();
  const mw = m.offsetWidth * z, mh = m.offsetHeight * z, W = window.innerWidth, H = window.innerHeight, gap = 28;
  const x = Math.max(8, Math.min(r.left, W - mw - 8));
  if (r.bottom + gap + mh <= H - 8) return putAt(m, x, r.bottom + gap);
  if (r.top - gap - mh >= 8) return putAt(m, x, r.top - gap - mh);
  const y = Math.max(8, Math.min(r.top, H - mh - 8));
  if (W - r.right - gap >= mw + 8) return putAt(m, r.right + gap, y);
  if (r.left - gap - mw >= 8) return putAt(m, r.left - gap - mw, y);
  // no room clear of it: the side of the screen it covers least
  const below = H - r.bottom, above = r.top;
  putAt(m, W - mw - 8, below >= above ? H - mh - 8 : 8);
}
document.addEventListener("selectionchange", () => {
  if ($("menu").hidden || !TM.range || Date.now() - TM.at < 600) return;
  const sel = window.getSelection();
  if (!sel.rangeCount) return;
  const r = sel.getRangeAt(0);
  if (r.compareBoundaryPoints(Range.START_TO_START, TM.range) !== 0 || r.compareBoundaryPoints(Range.END_TO_END, TM.range) !== 0) { TM.range = null; hideMenu(); }
});
function hideMenu() {
  hideSubmenu();
  $("menu").hidden = true;
  openMenu = null;
  for (const b of document.querySelectorAll("#menubar button")) b.classList.remove("open");
}
document.addEventListener("pointerdown", (e) => {
  if (!$("menu").hidden && !$("menu").contains(e.target) && !$("submenu").contains(e.target) && !$("menubar").contains(e.target)) hideMenu();
  if (!$("chip").hidden && !$("chip").contains(e.target) && !(e.target.closest && e.target.closest("img.pic"))) hideChip();
});


// RossDraft 1.7.0: the menus rationalised. Each menu's commands in the order below, like with like; the File
// menu's exports and imports in submenus; nothing in two menus (New Note Under This One and Delete Note live in
// Notes, Compile in File, the Daily Word Target with the other targets); Save As… covers Word, RTF, Markdown and
// plain text, so Save As RTF… went. Anything not named here keeps its place at the end (nothing goes missing).
const MENU_ORDER = {
  file: ["New Note", "New Ross Writer Project…", "New Scrivener Project…", "-",
    /^Open a Project/, /^Open a Document/, /^Reopen “/, "Choose Another Folder…", "Back to My Notes (RossNotes)", "-",
    "Save As…", "Save the Original RTF…", "-",
    "Compile…", { sub: "Export", items: ["Export as Word…", "Export as PDF…", "Export as Markdown…", "Export Highlights and Comments…", "Export Project…"] },
    { sub: "Import", items: ["Import a Word Document…", /^Import a Notebook/, "Import a NobleNote Folder…", "Import a Ross Writer Project as Notes…"] }, "-",
    "Email or Share This Note…", "Copy This Note for Email", "Print This Note…", "Print Preview", "Export Comments…", "-",
    { sub: "Word Copies of Notes", items: ["Update Word Copy", "Keep Word Copies Updated"] }, "-",
    /^Read the (Project|Folder) Again$/, "Scrivener Backups…"],
  fileDrop: ["New Note Under This One", "Save As RTF…", "Delete Note…"],
  editDrop: ["Paste as Plain Text"],
  edit: ["Find or Do Anything…", "-", "Undo", "Redo", "-", "Cut", "Copy", "Paste", "Select All",
    "Paste Special", "-", "Find in This Note…", "Find and Replace…", "Find Next", "Find Previous", "Next Result (or Page)", "Previous Result (or Page)",
    /^List All/, "Search the Notes (the list)", "-", "Go To…", "-", "Search the Web"],
  insert: ["Picture…", "Keep Photos at Full Size", "-", "Table", "Page Break", "-", "Special Character…", "Link…", "Field", "Header and Footer…", "Table of Contents", "Update Table of Contents", "-", "Comment…", "Your Name for Comments…", "-", "Footnote", "Endnote", "-",
    "Bookmark…", "-", "Date", "Date and Time"],
  format: ["Font", "-", "Bold", "Italic", "Underline", "Strikethrough", "Highlight", "Highlight Colour", "Text Colour",
    "Superscript", "Subscript", "Change Case", "-", "Copy Formatting", "Paste Formatting", "-",
    "Heading 1", "Heading 2", "Heading 3", "Normal Text", "-", "Bullets and Numbering", "Indent (as a Quote)", "-",
    "Align Left", "Centre", "Align Right", "Justify", "Line Spacing", "Start on New Page", "Page Setup…", "-", "Make Quotes Curly", "Make Quotes Straight", "-",
    "Clear Formatting", "Remove Text Colours…"],
  notes: ["New Note Under This One", "-", "Move Up", "Move Down", "Move Out a Level", "Move Under the Note Above", "-",
    "Select Everything in the List (as one page)", "Count Words (with the notes under it)…", "Notebook Colour…", "-",
    "Synopsis and Notes", "Status", "Include in Compile", "Targets and Status…", "Daily Word Target…", "Add a PDF…", "-", "Delete Note…"],
  notesDrop: ["New Note", "Compile…"],
};
function tidyMenu(name, items) {
  const order = MENU_ORDER[name];
  if (!order) return items;
  const drop = MENU_ORDER[name + "Drop"] || [];
  const is = (m, it) => it && typeof it === "object" && (m instanceof RegExp ? m.test(it.label) : it.label === m);
  const pool = items.filter((it) => it !== "-" && !drop.some((m) => is(m, it)));
  const used = new Set();
  const take = (m) => { const got = pool.filter((it) => !used.has(it) && is(m, it)); got.forEach((it) => used.add(it)); return got; };
  const out = [];
  for (const m of order) {
    if (m === "-") out.push("-");
    else if (m && typeof m === "object" && Array.isArray(m.items)) {
      const sub = m.items.flatMap(take);
      if (sub.length && !sub.every((x) => x.off)) out.push({ label: m.sub, sub });   // (none of them for here: not shown)
    } else out.push(...take(m));
  }
  const rest = pool.filter((it) => !used.has(it) && typeof it === "object");
  if (rest.length) out.push("-", ...rest);
  // no separator at either end, nor two together
  return out.filter((it, k) => it !== "-" || (k > 0 && out[k - 1] !== "-" && out.slice(k + 1).some((x) => x !== "-")));
}
function menuItems(name) {
  if (rwOn()) return rwMenu(name);
  const items = menuItemsAll(name);
  return ED.project ? tidyMenu(name, items) : items;
}

function menuItemsAll(name) {
  const s = S.settings;
  const n = S.note;
  const sib = n ? n.parent.children : [];
  const i = n ? sib.indexOf(n) : -1;
  const spacing = (v) => () => { s.spacing = v; saveSettings(); applyLook(); };
  switch (name) {
    case "file": return [
      { label: "New Word Document…", fn: newWordDoc, keys: "Ctrl+N", off: !window.showSaveFilePicker },
      { label: "New Note", fn: () => newNote(false), keys: "Ctrl+Alt+N" },
      { label: "New Note Under This One", fn: () => newNote(true), off: !n || !!(S.store && S.store.isDoc) },
      "-",
      { label: "New Ross Writer Project…", fn: () => newProject(), off: !window.showDirectoryPicker },
      ...(ED.project ? [{ label: "New Scrivener Project…", fn: () => newProject({ scrivener: true }), off: !window.showDirectoryPicker }] : []),
      { label: ED.project ? "Open a Project (Ross Writer or Scrivener)…" : "Open a Ross Writer Project…", fn: chooseProject, off: !window.showDirectoryPicker },
      ...(ED.project ? [{ label: "Scrivener Backups…", fn: () => scrivBackups() }] : []),
      { label: "Choose Another Folder…", fn: chooseAnotherFolder, off: !window.showDirectoryPicker },
      ...(s.lastProject && !(S.store && S.store.isProject && !S.store.isDoc && S.store.fileName === s.lastProject.file)
        ? [{ label: `Reopen “${s.lastProject.name}”`, fn: reopenProject }] : []),
      { label: ED.project ? "Open a Document (Word, RTF, E-book, Markdown)…" : "Open a Word Document, E-book or Note…", fn: chooseWordDoc, keys: "Ctrl+O", off: !window.showOpenFilePicker && !window.showDirectoryPicker },
      { label: "Open a PDF or PowerPoint to Read…", fn: choosePdf, reader: true },
      ...(reader ? [{ label: "Close the PDF", fn: closeReader, reader: true }] : []),
      ...(s.lastDoc && !(S.store && S.store.isDoc) ? [{ label: `Reopen “${s.lastDoc.name}”`, fn: reopenDoc }] : []),
      ...(S.store && (S.store.isProject || S.store.isDoc) ? [{ label: "Close the Document (Back to My Notes)", fn: backToNotes }] : []),
      ...(S.store ? [{ label: "Close (Start Page)", fn: closeToStart, keys: "Ctrl+W" }] : []),
      "-",
      { label: "Import a Word Document…", fn: () => $("file-docx").click(), off: !!(S.store && S.store.isDoc) },
      { label: "Import a Notebook (NoteCase Pro, FeatherNotes)…", fn: () => $("file-book").click(), off: !!(S.store && (S.store.isDoc || S.store.isProject)) },
      { label: "Import a NobleNote Folder…", fn: () => importNoble(), off: !!(S.store && (S.store.isDoc || S.store.isProject)) },
      { label: "Import a Ross Writer Project as Notes…", fn: () => importProject(), off: !!(S.store && (S.store.isDoc || S.store.isProject)) },
      { label: "Save", fn: saveKey, keys: "Ctrl+S", off: !n },
      { label: "Save As…", fn: saveAs, keys: "Ctrl+Shift+S", off: !n },
      { label: "Export as Word…", fn: () => exportNotes("word"), off: !n },
      { label: "Export as PDF…", fn: () => exportNotes("pdf"), off: !n },
      { label: "Export as Markdown…", fn: () => exportNotes("md"), off: !n },
      ...(bookOn() ? [{ label: "Export Highlights and Comments…", fn: exportBookMarks }] : []),
      ...(ED.project ? [{ label: "Save As RTF…", fn: () => exportNotes("rtf"), off: !n }] : []),
      ...(draftOn() ? [{ label: "Compile…", fn: compileDialog, keys: "Ctrl+Alt+E" }, { label: "Export Project…", fn: exportProject }]
        : bookOn() ? [{ label: "Export Project… (the book as a project to edit)", fn: exportProject }] : []),
      ...(S.store && S.store.isRtf && S.store.keptWhere === "RossDraft" ? [{ label: "Save the Original RTF…", fn: () => saveOriginalRtf() }] : []),
      ...(S.store && S.store.isEpub && S.store.keptOriginal ? [{ label: "Save the Original E-book…", fn: () => saveOriginalEpub() }] : []),
      "-",
      { label: "Email or Share This Note…", fn: () => shareNote(), off: !n },
      { label: "Copy This Note for Email", fn: () => copyForEmail(), off: !n },
      "-",
      { label: "Update Word Copy", fn: () => updateWordCopy(), off: !n || !!(S.store && S.store.isProject) },
      { label: "Keep Word Copies Updated", on: s.wordAuto !== false, off: !!(S.store && S.store.isProject), fn: () => {
        s.wordAuto = s.wordAuto === false; saveSettings();
        toast(s.wordAuto ? "A note's Word copy is written again each time the note is saved." : "Word copies are written only when you choose Update Word Copy.");
      } },
      "-",
      { label: "Print This Note…", fn: printNote, keys: "Ctrl+P", off: !n },
      ...(ED.project ? [{ label: "Print Preview", fn: printPreview, keys: "Ctrl+F2", off: !n },
        { label: "Export Comments…", fn: exportComments, off: !n || !(n.comments && n.comments.length) }] : []),
      "-",
      { label: S.store && S.store.isProject ? "Read the Project Again" : "Read the Folder Again", fn: () => refresh(true) },
      "-",
      { label: "Delete Note…", fn: deleteNote, off: !n },
    ];
    case "edit": return [
      { label: "Find or Do Anything…", fn: commandPalette, keys: "Ctrl+F1" },
      "-",
      { label: "Undo", fn: () => (reader ? reader.undo() : COMMANDS.undo()), keys: "Ctrl+Z", reader: true },
      { label: "Redo", fn: () => (reader ? reader.redo() : COMMANDS.redo()), keys: "Ctrl+Shift+Z", reader: true },
      "-",
      { label: "Cut", fn: () => { page.focus(); document.execCommand("cut"); }, keys: "Ctrl+X" },
      { label: "Copy", fn: () => { page.focus(); document.execCommand("copy"); }, keys: "Ctrl+C" },
      { label: "Paste", fn: pasteFromMenu, keys: "Ctrl+V" },
      { label: "Select All", fn: () => { page.focus(); document.execCommand("selectAll"); }, keys: "Ctrl+A" },
      "-",
      { label: "Find in This Note…", fn: () => openFind(false), keys: "Ctrl+F" },
      { label: "Find and Replace…", fn: () => openFind(true), keys: "Ctrl+H" },
      { label: "Find Next", fn: () => findGo(false), keys: "F3" },
      { label: "Find Previous", fn: () => findGo(true), keys: "Ctrl+Shift+G" },
      { label: S.store && S.store.isProject && !S.store.isDoc ? "List All (Whole Project)" : "List All Matches", fn: () => { if ($("findbar").hidden) openFind(false); listAll(); }, keys: "Ctrl+Shift+F" },
      { label: "Go To…", fn: goTo, keys: "Ctrl+G" },
      ...(ED.project ? [
        { label: "Next Result (or Page)", fn: () => browse(1), keys: "Ctrl+Page Down" },
        { label: "Previous Result (or Page)", fn: () => browse(-1), keys: "Ctrl+Page Up" },
        { label: "Paste Special", sub: pasteSpecialItems(!!(A.note && A.note.readOnly)) },
        { label: "Search the Web", sub: searchWebItems() },
      ] : []),
      "-",
      { label: "Search the Notes (the list)", fn: focusSearch, keys: "Ctrl+Alt+F" },
      { label: "Paste as Plain Text", fn: () => pasteFromClipboard(true), keys: "Ctrl+Alt+Shift+V" },
    ];
    case "insert": return [
      { label: "Date", fn: COMMANDS.date, keys: "Ctrl+;" },
      { label: "Date and Time", fn: COMMANDS.datetime, keys: "Ctrl+Shift+;" },
      "-",
      { label: "Picture…", fn: COMMANDS.picture },
      ...(ED.project ? [{ label: "Table", sub: tableItems() }, { label: "Page Break", fn: pageBreak, keys: "Ctrl+Enter" },
        { label: "Special Character…", fn: specialCharDialog }, { label: "Link…", fn: linkDialog, keys: "Ctrl+Alt+K" },
        { label: "Field", sub: fieldItems() }, { label: "Header and Footer…", fn: headerFooterDialog },
        { label: "Table of Contents", fn: insertToc }, { label: "Update Table of Contents", fn: updateToc, off: !(A.page && A.page.querySelector(".ln[data-toc]")) }] : []),
      "-",
      { label: "Comment…", fn: addComment, keys: "Ctrl+Alt+M", off: !(A.note && A.note.comments) },
      ...(ED.project ? [{ label: "Bookmark…", fn: insertBookmark, keys: "Ctrl+Shift+F5", off: !A.note }] : []),
      ...(ED.project ? [
        { label: "Footnote", fn: () => insertNote("footnote"), keys: "Ctrl+Alt+F", off: !fnOn(A) || !!A.note.readOnly },
        { label: "Endnote", fn: () => insertNote("endnote"), keys: "Ctrl+Alt+D", off: !fnOn(A) || !!A.note.readOnly },
      ] : []),
      { label: "Your Name for Comments…", fn: () => askAuthor(true) },
      { label: "Keep Photos at Full Size", on: s.keepFull, fn: () => {
        s.keepFull = !s.keepFull; saveSettings();
        toast(s.keepFull ? "New photos are kept exactly as they come." : "Photos larger than 2,000 pixels are stored reduced to 2,000.");
      } },
    ];
    case "format": return [
      ...(ED.project ? (() => { const L = lookItems(); return [
        { label: "Font", sub: L.font },
        { label: "Text Colour", sub: L.colour },
        { label: "Highlight Colour", sub: L.hl },
        { label: "Superscript", fn: () => supSub("sup"), keys: "Ctrl+." },
        { label: "Subscript", fn: () => supSub("sub"), keys: "Ctrl+," },
        { label: "Line Spacing", sub: L.spacing },
        { label: "Start on New Page", on: !!(caretLine() && caretLine().dataset.newpage), fn: startNewPage },
      ]; })() : [{ label: "Fonts…", fn: fontsDialog, keys: "Ctrl+D" },
        { label: "Highlight Colour", sub: lookItems().hl }]),            // (1.27.2) in Ross Note V9 too
      "-",
      { label: "Bold", fn: COMMANDS.bold, keys: "Ctrl+B" },
      { label: "Italic", fn: COMMANDS.italic, keys: "Ctrl+I" },
      { label: "Underline", fn: COMMANDS.underline, keys: "Ctrl+U" },
      { label: "Strikethrough", fn: COMMANDS.strike, keys: "Ctrl+Shift+X" },
      { label: "Highlight", fn: COMMANDS.highlight, keys: "Ctrl+Shift+H" },
      "-",
      { label: "Heading 1", fn: COMMANDS.h1, keys: "Ctrl+1" },
      { label: "Heading 2", fn: COMMANDS.h2, keys: "Ctrl+2" },
      { label: "Heading 3", fn: COMMANDS.h3, keys: "Ctrl+3" },
      { label: "Normal Text", fn: COMMANDS.normal, keys: "Ctrl+Shift+N" },
      "-",
      ...(ED.project ? [{ label: "Bullets and Numbering", sub: listItems() }] : [
        { label: "Bullet List", fn: COMMANDS.ul, keys: "Ctrl+Shift+8" },
        { label: "Numbered List", fn: COMMANDS.ol, keys: "Ctrl+Shift+7" }]),
      { label: "Indent (as a Quote)", fn: COMMANDS.quote, keys: "Ctrl+M" },
      "-",
      { label: "Align Left", fn: COMMANDS.left, keys: "Ctrl+L" },
      { label: "Centre", fn: COMMANDS.center, keys: "Ctrl+E" },
      { label: "Align Right", fn: COMMANDS.right, keys: "Ctrl+R" },
      { label: "Justify", fn: COMMANDS.justify, keys: "Ctrl+J" },
      "-",
      { label: "Clear Formatting", fn: COMMANDS.clear, keys: "Ctrl+Space" },
      ...(ED.project ? [{ label: "Page Setup…", fn: pageSetupDialog }] : []),
      ...(ED.project ? [{ label: "Copy Formatting", fn: copyFormat, keys: "Ctrl+Shift+C" },
        { label: "Paste Formatting", fn: pasteFormat, keys: "Ctrl+Shift+V", off: !copiedFormat },
        { label: "Make Quotes Curly", fn: () => convertQuotes(true) },
        { label: "Make Quotes Straight", fn: () => convertQuotes(false) }] : []),
      ...(ED.project ? [{ label: "Change Case", sub: [
        { label: "Next in Turn (lower → UPPER → Title)", fn: () => changeCase(), keys: "Shift+F3" },
        "-",
        ...["lower", "upper", "title", "sentence", "toggle"].map((m) => ({ label: CASE_LABELS[m], fn: () => changeCase(m) })),
      ] }, { label: "Remove Text Colours…", fn: removeColours }] : []),
    ];
    case "notes": return [
      { label: "Select Everything in the List (as one page)", fn: selectAllShown, keys: "Ctrl+Shift+A" },
      { label: "New Note", fn: () => newNote(false), keys: "Ctrl+Alt+N" },
      { label: "Count Words (with the notes under it)…", fn: countBranch, off: !n },
      { label: "New Note Under This One", fn: () => newNote(true), off: !n },
      "-",
      { label: "Move Up", fn: () => moveNote("up"), keys: "Alt+Up", off: i < 1 },
      { label: "Move Down", fn: () => moveNote("down"), keys: "Alt+Down", off: !n || i >= sib.length - 1 },
      { label: "Move Out a Level", fn: () => moveNote("out"), keys: "Alt+Left", off: !n || n.parent.isRoot() },
      { label: "Move Under the Note Above", fn: () => moveNote("in"), keys: "Alt+Right", off: i < 1 },
      "-",
      { label: "Delete Note…", fn: deleteNote, off: !n },
      "-",
      { label: "Notebook Colour…", fn: chooseColour, off: !n },
      ...(ED.project ? [{ label: "Daily Word Target…", fn: setGoal }] : []),
      ...(draftOn() ? [
        "-",
        { label: "Synopsis and Notes", fn: showInspector, keys: "Ctrl+Alt+Y", off: !n },
        { label: "Status", off: !n, sub: DRAFT_STATUSES.map(([k, l]) => ({ label: l, on: !!n && statusOf(n) === k, fn: () => setStatus(S.sel.size > 1 ? inListOrder(S.sel) : [n], k) })) },
        { label: "Include in Compile", on: !!n && n.raw.include !== false, fn: () => toggleInclude(n), off: !n },
        { label: "Targets and Status…", fn: targetsDialog },
        { label: "Compile…", fn: compileDialog, keys: "Ctrl+Alt+E" },
        { label: "Add a PDF…", fn: addPdfEntry },
      ] : []),
    ];
    case "review": return ED.project ? reviewItems() : [];
    case "view": return [
      // 1.9.4: shorter, the settings in submenus
      ...(bookOn() ? [{ label: "Whole Book as One Page", on: !!(s.bookWhole && A.joined), fn: () => bookWhole(!(s.bookWhole && A.joined)) }] : []),
      ...(ED.project ? [{ label: "Outline", on: !!s.outline, fn: toggleOutline, keys: "Ctrl+Alt+O" },
        { label: "Show the Scene List", on: !treeHidden(), fn: toggleTree },
        { label: "Bookmarks", on: bmOn() && olTab() === "bookmarks", fn: toggleBookmarksPane, keys: "Ctrl+Alt+B" },
        { label: "Headings in This Note…", fn: showHeadings }]
        : [{ label: "Headings in This Note…", fn: showHeadings, keys: "Ctrl+Alt+O" }]),
      { label: "Recent…", fn: showRecent, keys: "Ctrl+Shift+O" },
      "-",
      { label: "Show the Note List", on: $("app").classList.contains("app-narrow") ? !!S.sideOpenNarrow : s.list,
        fn: toggleList, keys: "Ctrl+Alt+J" },
      { label: "Note List Width", sub: [
        { label: "Narrower", fn: () => sideWidth(-30), keys: "Ctrl+Alt+[" },
        { label: "Wider", fn: () => sideWidth(30), keys: "Ctrl+Alt+]" },
        "-",
        { label: "Usual Width", on: !s.side || s.side === 260, fn: () => sideWidth(0), keys: "double-click the divider" },
        { label: "Extra Wide", on: s.side >= 440, fn: () => sideWidth("extra") },
      ] },
      { label: "Page View", on: !!s.pageView && !s.spread, fn: () => { if (S.settings.spread) toggleSpread(); else togglePageView(); }, keys: "Ctrl+Shift+L" },
      ...(ED.project ? [{ label: "Show Where Pages End", on: s.pageEnds !== false, off: !s.pageView, fn: () => { s.pageEnds = s.pageEnds === false; saveSettings(); paintPageEnds(); } }] : []),
      ...(ED.project ? [{ label: "Two Pages Side by Side", on: !!s.spread, fn: toggleSpread, keys: "Ctrl+Alt+P" }] : []),
      { label: "Focus (the paragraph you're in)", on: !!s.focus, fn: toggleFocus, keys: "Ctrl+Shift+Enter" },
      { label: "Split", sub: [
        { label: "Side by Side", on: s.split === "h", fn: COMMANDS.splith, keys: "Ctrl+\\" },
        { label: "Top and Bottom", on: s.split === "v", fn: COMMANDS.splitv, keys: "Ctrl+Shift+\\" },
        { label: "One Note Only", on: !s.split, fn: () => setSplit("") },
      ] },
      "-",
      { label: "Text Size and Darkness", sub: [
        { label: "Larger Text", fn: COMMANDS.bigger, keys: "Ctrl+= or Ctrl+Shift+>" },
        { label: "Smaller Text", fn: COMMANDS.smaller, keys: "Ctrl+− or Ctrl+Shift+<" },
        { label: "Normal Size", fn: () => setSize(0), keys: "Ctrl+0" },
        "-",
        ...INKS.map(([l, v]) => ({ label: l === "Normal" ? "Normal Darkness" : l + " Text", on: (s.ink || "normal") === v, fn: () => setInk(v) })),
        "-",
        { label: "Red Text Cursor", on: s.caret === "red", fn: () => setCaret(s.caret === "red" ? "normal" : "red") },
      ] },
      { label: "Interface Size", sub: UI_SIZES.map(([l, v]) => ({ label: `${l} (${v}%)`, on: (s.ui || 100) === v, fn: () => setUiSize(v) })) },
      { label: ED.project ? "Line Spacing on Screen" : "Line Spacing", sub: [
        ...SPACINGS.map(([l, v]) => ({ label: l, on: s.spacing === v, fn: spacing(v), keys: { 100: "Alt+1", 150: "Alt+3", 200: "Alt+2" }[v] })),
        "-",
        { label: "Space Between Paragraphs", on: s.paraGap, fn: () => { s.paraGap = !s.paraGap; saveSettings(); applyLook(); } },
      ] },
      { label: "Line Length", sub: [["Narrow", "narrow"], ["Medium", "medium"], ["Wide", "wide"], ["The Full Width", "full"]].map(([l, v]) =>
        ({ label: l, on: (s.measure || "medium") === v, fn: () => { s.measure = v; saveSettings(); applyLook(); } })) },
      { label: "Typeface", sub: [
        ...PAGE_FONTS.map(([id, label]) => ({ label, on: (s.font || "literata") === id, fn: () => { s.font = id; saveSettings(); applyLook(); } })),
        "-",
        { label: "Fonts…", fn: fontsDialog, keys: "Ctrl+D" },
      ] },
      "-",
      { label: "Dark Mode", on: s.dark, fn: COMMANDS.dark, keys: "Ctrl+Shift+D", reader: true },
      { label: "Menus See-Through", sub: MENU_SEE.map(([v, l]) => ({ label: l, on: (s.menuSee ?? 70) === v, fn: () => setMenuSee(v) })) },
      { label: "Look", sub: [
        ...(ED.project ? [{ label: "Ross Writer Look", on: !!s.rwlook, fn: toggleRwLook, keys: "Ctrl+Alt+W" }] : []),
        { label: "Classic Look", on: !!s.classic, fn: toggleClassic, keys: "Ctrl+Alt+L" },
        { label: "Toolbar", on: !!s.toolbar || !!s.classic, off: !!s.classic || rwOn(), fn: () => { s.toolbar = !s.toolbar; saveSettings(); applyLook(); } },
        { label: "Word Counts in the List", on: !!s.wordList, fn: () => { s.wordList = !s.wordList; saveSettings(); applyLook(); renderTree(); } },
      ] },
      { label: "Spelling", sub: [
        { label: "Check Spelling", on: spellMode() === "ross", fn: () => { s.spell = "ross"; saveSettings(); applySpellMode(); }, keys: "F7" },
        { label: "Use the Tablet's Own Spell Checker", on: spellMode() === "device", fn: () => { s.spell = "device"; saveSettings(); applySpellMode(); } },
        { label: "No Spelling Check", on: spellMode() === "off", fn: () => { s.spell = "off"; saveSettings(); applySpellMode(); } },
        "-",
        { label: "Your Dictionary…", fn: showDictionary, off: spellMode() !== "ross" || !spell.ready() },
        ...(ED.project ? [{ label: "Language…", fn: languageDialog }] : []),
      ] },
      { label: "Comments", sub: [
        { label: "Show Comments", on: !!s.showComments, fn: toggleComments, off: !(A.note && A.note.comments && A.note.comments.length) },
        "-",
        { label: "Comments Text Larger", fn: () => commentSize(1), keys: "Ctrl+Alt+=" },
        { label: "Comments Text Smaller", fn: () => commentSize(-1), keys: "Ctrl+Alt+−" },
        { label: "Comments Text Normal Size", fn: () => commentSize(0), keys: "Ctrl+Alt+0" },
      ] },
      "-",
      { label: "Pop-up Draft", on: !PN.el.hidden, fn: togglePop, keys: "Ctrl+Alt+I" },
      ...(ED.project ? [{ label: "Typing Aids", sub: typingAidsMenu() }] : []),
      ...(ED.project ? [] : [{ label: "Daily Word Target…", fn: setGoal }]),
    ];
    case "help": return [
      { label: "Keyboard Shortcuts", fn: showKeys, keys: "F1" },
      { label: "Device Check…", fn: deviceCheck },
      { label: `About ${ED.name}`, fn: () => dialog(`About ${ED.name}`,
        `${ED.name} (${SHOWN})\n` + (ED.project
          ? "Ross Note with Ross Writer’s project tools: chapters and scenes, Compile, footnotes and endnotes, " +
            "Scrivener projects, research PDFs and e-books, and Word, RTF and Markdown documents edited in place."
          : "A simple, fast tree of notes, with Ross Writer projects and Word documents edited in place.") +
        (S.notes ? `\n\nYour notes are the Markdown files in the folder “${S.notes.handle.name}”, ` +
          "one for each note, the same as on the laptop. Your sync app keeps them in step." : "")) },
    ];
  }
  return [];
}

// Help ▸ Device Check…: this tablet and browser, what the app may do with folders and files, the folders it
// remembers (and whether it may still go into them), and the log of what happened; Test the Folder Picker tries
// the picker by itself. The report can be copied or shared.
async function deviceCheck() {
  const out = [];
  const line = (k, v) => out.push(`${k}: ${v}`);
  line("App", `${ED.name} ${SHOWN}`);
  line("Browser", navigator.userAgent);
  try {
    if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
      const h = await navigator.userAgentData.getHighEntropyValues(["model", "platformVersion", "fullVersionList"]);
      line("Device", `${h.model || "?"}, Android ${h.platformVersion || "?"}; ${(h.fullVersionList || []).map((b) => b.brand + " " + b.version).filter((x) => !/Not.A.Brand/i.test(x)).join(", ")}`);
    }
  } catch (e) { /* not told */ }
  line("Installed as an app", matchMedia("(display-mode: standalone)").matches ? "yes" : "no (in a browser tab)");
  line("Folder picker", typeof window.showDirectoryPicker === "function" ? "yes" : "NO (this browser can't open folders)");
  line("File picker", typeof window.showOpenFilePicker === "function" ? "yes" : "no");
  try { line("Storage kept", (await navigator.storage.persisted()) ? "yes" : "no (the system may clear it)"); } catch (e) { line("Storage kept", "?"); }
  for (const [k, label] of [["root", "My notes folder"], ["projectsRoot", "Projects folder"], ["project", "Last project"], ["docFile", "Last document"]]) {
    let h = null;
    try { h = await kvGet(k); } catch (e) { h = null; }
    if (!h || !h.name) { line(label, "none remembered"); continue; }
    let mode = "?";
    try { mode = h.queryPermission ? await h.queryPermission({ mode: "readwrite" }) : "?"; } catch (e) { mode = diagErr(e); }
    line(label, `“${h.name}”, permission: ${mode}`);
  }
  let log = [];
  try { log = JSON.parse(localStorage.getItem(DIAG_KEY) || "[]"); } catch (e) { log = []; }
  const fmt = (t) => { const d = new Date(t); return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " " + d.toTimeString().slice(0, 8); };
  const report = () => out.join("\n") + "\n\nWhat happened (newest last):\n" + (log.length ? log.slice(-60).map(([t, e, d]) => `${fmt(t)}  ${e}${d ? " — " + d : ""}`).join("\n") : "(nothing yet)");
  const box = document.createElement("div");
  box.className = "devcheck";
  const pre = document.createElement("pre");
  pre.textContent = report();
  const p = document.createElement("p");
  p.textContent = "Try opening your folder or project the way that fails, then come back here: the steps are kept, even if the app is closed and started again. Copy or share this report.";
  box.append(p, pre);
  setTimeout(() => { pre.scrollTop = pre.scrollHeight; }, 50);
  const v = await ask("Device Check", box, [["Test the Folder Picker…", "test", true], ["Copy", "copy"], ["Share…", "share"], ["Clear the Log", "clear"]]);
  if (v === "copy") { try { await navigator.clipboard.writeText(report()); toast("The report is copied."); } catch (e) { toast("Couldn't copy: " + diagErr(e)); } }
  else if (v === "share") { try { await navigator.share({ title: "Device Check", text: report() }); } catch (e) { if (!(e && e.name === "AbortError")) toast("Couldn't share: " + diagErr(e)); } }
  else if (v === "clear") { try { localStorage.removeItem(DIAG_KEY); } catch (e) { /* none */ } toast("The log is cleared."); }
  else if (v === "test") {
    // the picker by itself: what it gives, whether the folder can be read and remembered
    diag("test", "the folder picker");
    let h = null;
    try { h = await window.showDirectoryPicker({ id: "devcheck", mode: "readwrite" }); } catch (e) { diag("test: no folder", diagErr(e)); return deviceCheck(); }
    try {
      const names = [];
      for await (const [n] of h.entries()) { names.push(n); if (names.length >= 12) break; }
      diag("test: read the folder", `“${h.name}”: ${names.length ? names.join(", ") : "empty"}`);
    } catch (e) { diag("test: couldn't read the folder", diagErr(e)); }
    try { diag("test: permission", await h.queryPermission({ mode: "readwrite" })); } catch (e) { diag("test: permission", diagErr(e)); }
    try {
      await kvSet("devcheck", h);
      const back = await kvGet("devcheck");
      diag("test: remembered", back && back.name === h.name ? "yes" : "NO");
    } catch (e) { diag("test: couldn't remember it", diagErr(e)); }
    try {
      const t = await h.getFileHandle(".rossdraft-test", { create: true });
      const w = await t.createWritable(); await w.write("ok"); await w.close();
      await h.removeEntry(".rossdraft-test");
      diag("test: write", "yes");
    } catch (e) { diag("test: couldn't write", diagErr(e)); }
    return deviceCheck();
  }
}

function showMenuNamed(name) {
  const btn = document.querySelector(`#menubar [data-menu="${name}"]`);
  for (const b of document.querySelectorAll("#menubar button")) b.classList.toggle("open", b === btn);
  openMenu = name;
  showMenu(btn, menuItems(name));
}
for (const b of document.querySelectorAll("#menubar [data-menu]")) {
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", () => (openMenu === b.dataset.menu ? hideMenu() : showMenuNamed(b.dataset.menu)));
  // with one menu open, pointing at another opens it
  b.addEventListener("pointerenter", (e) => { if (openMenu && openMenu !== b.dataset.menu && e.pointerType === "mouse") showMenuNamed(b.dataset.menu); });
}
// Alt shows the menus' letters; Alt+F, Alt+E ... open them
document.addEventListener("keydown", (e) => {
  if (e.key === "Alt") $("menubar").classList.add("keys");
  const letters = rwOn() ? { f: "file", p: "project", n: "project", e: "edit", v: "view", i: "insert", a: "table", o: "format", r: "review", t: "tools", h: "help" } :
    { f: "file", e: "edit", i: "insert", o: "format", r: "review", n: "notes", v: "view", h: "help" };
  if (e.altKey && !e.ctrlKey && !e.shiftKey && letters[e.key.toLowerCase()]) {
    e.preventDefault();
    showMenuNamed(letters[e.key.toLowerCase()]);
  } else if (e.key === "Escape" && openMenu) hideMenu();
  else if (e.key === "F1" && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); showKeys(); }
});
document.addEventListener("keyup", (e) => { if (e.key === "Alt") $("menubar").classList.remove("keys"); });

async function pasteFromMenu() {
  page.focus();
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) {
      const img = it.types.find((t) => t.startsWith("image/"));
      if (img) { const b = await it.getType(img); return addPictures([new File([b], "image.png", { type: img })]); }
    }
    if (ED.project) return pasteFromClipboard(false);
    for (const it of items) {
      if (it.types.includes("text/html")) return pasteLines(ed.linesFromHtml(await (await it.getType("text/html")).text()), false);
    }
    const t = await navigator.clipboard.readText();
    if (t) pasteLines(md.parse(t), !/\n/.test(t.trim()) && !/[*_~=<#>[`]/.test(t));
  } catch (e) {
    toast("Paste with Ctrl+V, or press and hold in the note and choose Paste.");
  }
}

function focusSearch() {
  if ($("app").classList.contains("app-narrow")) { S.sideOpenNarrow = true; layout(); }
  else if (!S.settings.list) { S.settings.list = true; saveSettings(); layout(); }
  $("search").focus();
  $("search").select();
}

function dialog(title, text) {
  diag("box", title + ": " + text);
  $("dialog").querySelector("h2").textContent = title;
  $("dialog").querySelector(".body").textContent = text;
  $("dialog-close").textContent = "Close";
  $("dialog-close").classList.add("main");
  for (const b of $("dialog").querySelectorAll(".extra")) b.remove();
  $("dialog").hidden = false;
}

// a few lines of text for ask()
function askText(t) {
  const d = document.createElement("div");
  d.style.whiteSpace = "pre-line";
  d.textContent = t;
  return d;
}

// a dialog with a form in it and buttons: resolves with the button's value (null for Cancel)
function ask(title, bodyEl, buttons) {
  return new Promise((ok) => {
    const d = $("dialog");
    d.querySelector("h2").textContent = title;
    const body = d.querySelector(".body");
    body.textContent = "";
    body.appendChild(bodyEl);
    for (const b of d.querySelectorAll(".extra")) b.remove();
    const close = $("dialog-close");
    close.textContent = "Cancel";
    close.classList.remove("main");
    const row = close.parentNode;
    const done = (v) => { d.hidden = true; close.onclick = () => { d.hidden = true; }; ok(v); };
    for (const [label, value, main] of buttons) {
      const b = document.createElement("button");
      b.className = "big extra" + (main ? " main" : "");
      b.textContent = label;
      b.onclick = () => done(value);
      row.insertBefore(b, close);
    }
    close.onclick = () => done(null);
    d.hidden = false;
  });
}
$("dialog-close").onclick = () => { $("dialog").hidden = true; };
// Escape closes a dialog (as Cancel)
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("dialog").hidden) { e.preventDefault(); e.stopPropagation(); $("dialog-close").click(); }
}, true);
$("dialog").addEventListener("click", (e) => { if (e.target === $("dialog")) $("dialog-close").click(); });

function showKeys() {
  dialog("Keyboard Shortcuts (as in Ross Writer)", [
    "New note: Ctrl+Alt+N    Go to a note or heading: Ctrl+G or F5    Recent: Ctrl+Shift+O",
    "Bold / Italic / Underline: Ctrl+B / I / U    Highlight: Ctrl+Shift+H    Strikethrough: Ctrl+Shift+X",
    "Open a document: Ctrl+O    New Word document: Ctrl+N    Save: Ctrl+S    Save As: Ctrl+Shift+S    Close the document: Ctrl+W    Print: Ctrl+P",
    "Headings: Ctrl+1 / 2 / 3    Normal text: Ctrl+Shift+N    Clear formatting: Ctrl+Space    Text size: Ctrl+] / Ctrl+[",
    "Indent (as a quote): Ctrl+M    Back out: Ctrl+Shift+M    Bullets: Ctrl+Shift+8    Numbers: Ctrl+Shift+7",
    "Insert date: Ctrl+;    Date and time: Ctrl+Shift+;",
    ED.project ? "Find: Ctrl+F    Find and Replace: Ctrl+H    Next: F3    Previous: Ctrl+Shift+G    Change Case: Shift+F3    Bookmark: Ctrl+Shift+F5"
      : "Find: Ctrl+F    Find and Replace: Ctrl+H    Next: F3    Previous: Ctrl+Shift+G (or Shift+F3)",
    "List all matches (this note, all notes, or the whole project): Ctrl+Shift+F    ^p a line's end, ^t a tab",
    "Comment: Ctrl+Alt+M, or right-click the words    Comments text size: Ctrl+Alt+=  Ctrl+Alt+−  Ctrl+Alt+0 (or A− A+ in the pane)",
    "Paste as plain text: Ctrl+Alt+Shift+V    Right-click: spelling, cut, copy, paste, comment",
    "Check spelling on or off: F7",
    "Text size: Ctrl+= / Ctrl+Shift+>   Ctrl+− / Ctrl+Shift+<   Ctrl+0    Line spacing: Alt+1 single, Alt+3 1.5, Alt+2 double",
    "Find a note or a command: Ctrl+F1    Focus: Ctrl+Shift+Enter    Align: Ctrl+L / E / R / J    Classic look: Ctrl+Alt+L",
    "Several notes as one page: Ctrl-click them in the list, or a long press with a finger; Shift-click the first and Shift-click the last for a run; everything showing in the list: Ctrl+Shift+A; a plain click: one note again",
    `Page view: Ctrl+Shift+L    Note list (project panel): Ctrl+Alt+J (narrower / wider: Ctrl+Alt+[ / ])    ${ED.project ? "Outline: Ctrl+Alt+O    Bookmarks: Ctrl+Alt+B (add one: Ctrl+Shift+F5)" : "Headings: Ctrl+Alt+O"}    Light / dark: Ctrl+Shift+D`,
    "Split view: Ctrl+\\ or F6 (top and bottom: Ctrl+Shift+\\)    Switch pane: Shift+F6",
    "Pop-up note (reminders, things to do): Ctrl+Alt+I",
    "Search the note list: Ctrl+Alt+F",
    "Move a note: Alt+arrows or Alt+Shift+arrows",
    "Print or save as PDF: Ctrl+P    Menus: Alt+F, Alt+E, Alt+I, Alt+O, Alt+N, Alt+V, Alt+H",
    "Word count: lower right (click it for more); today's words beside it, once you set a target (View ▸ Daily Word Target)",
  ].join("\n"));
}

async function printNote() {
  await flushSave();
  hideChip();
  window.print();
}

// ------------------------------------------------------------------ the toolbar and the list's buttons
for (const b of document.querySelectorAll("#toolbar [data-cmd]")) {
  b.addEventListener("mousedown", (e) => e.preventDefault());     // the caret stays in the note
  b.addEventListener("click", () => COMMANDS[b.dataset.cmd]());
}
$("b-new").onclick = () => newNote(false);
$("b-list").onclick = toggleList;
$("b-dark").onclick = () => COMMANDS.dark();
$("b-cmd").onclick = () => commandPalette();
function toggleList() {
  if ($("app").classList.contains("app-narrow")) S.sideOpenNarrow = !S.sideOpenNarrow;
  else { S.settings.list = !S.settings.list; saveSettings(); }
  layout();
}
for (const b of document.querySelectorAll("#treebar [data-tree]")) {
  b.addEventListener("click", () => {
    const t = b.dataset.tree;
    if (t === "new") newNote(false);
    else if (t === "child") newNote(true);
    else if (t === "delete") deleteNote();
    else moveNote(t);
  });
}
$("search").addEventListener("input", (e) => { S.searching = e.target.value; renderTree(); });

// the divider: the list wider or narrower (Ctrl+Alt+[ / ]; a double-click: as it was at first)
function sideWidth(step) {
  if (!S.settings.list) { S.settings.list = true; }
  const most = window.innerWidth - 300;
  S.settings.side = step === 0 ? 260 :
    step === "extra" ? Math.max(160, Math.min(most, Math.max(440, Math.round(window.innerWidth * 0.4)))) :   // 1.9.5
    Math.max(160, Math.min(most, $("side").offsetWidth + step));
  saveSettings();
  applyLook();
  toast("The list: " + S.settings.side + " wide", 900);
}
$("divider").addEventListener("dblclick", () => sideWidth(0));
(() => {
  const d = $("divider");
  let x0 = 0, w0 = 0;
  d.addEventListener("pointerdown", (e) => {
    x0 = e.clientX; w0 = $("side").offsetWidth;
    d.setPointerCapture(e.pointerId);
    const move = (ev) => {
      S.settings.side = Math.max(120, Math.min(window.innerWidth - 200, w0 + ev.clientX - x0));
      document.documentElement.style.setProperty("--side", S.settings.side + "px");
    };
    const up = () => { d.removeEventListener("pointermove", move); d.removeEventListener("pointerup", up); saveSettings(); };
    d.addEventListener("pointermove", move);
    d.addEventListener("pointerup", up);
  });
})();
window.addEventListener("resize", layout);
(() => {
  const d = $("pdiv");
  d.addEventListener("pointerdown", (e) => {
    d.setPointerCapture(e.pointerId);
    const box = $("panes").getBoundingClientRect();
    const v = $("panes").classList.contains("split-v");
    const move = (ev) => {
      S.settings.ratio = v ? (ev.clientY - box.top) / box.height : (ev.clientX - box.left) / box.width;
      layout();
    };
    const up = () => { d.removeEventListener("pointermove", move); d.removeEventListener("pointerup", up); saveSettings(); };
    d.addEventListener("pointermove", move);
    d.addEventListener("pointerup", up);
  });
})();
for (const p of P) p.scroller.addEventListener("click", (e) => {
  // a tap below the last line puts the caret at the end
  setActive(p);
  if (e.target === p.scroller || (e.target === page && e.clientY > page.lastElementChild.getBoundingClientRect().bottom)) {
    const last = page.lastElementChild;
    page.focus();
    const [n, o] = ed.pointAt(last, ed.lineText(last).length);
    ed.placeCaret(n, o);
  }
});

// ------------------------------------------------------------------ toasts
let toastTimer = 0;
function toast(msg, ms = 3500) {
  diag("message", msg);
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}
function hideToast() { $("toast").hidden = true; }

// ------------------------------------------------------------------ Word in; Word, PDF and Markdown out
let wordio = null;
async function wordModule() { return wordio || (wordio = await import("./wordio.js?v=1.10.2")); }

$("file-docx").addEventListener("change", async (e) => {
  if (S.newProjectWord && e.target.files[0] && S.store && S.store.isProject) {
    S.newProjectWord = false;
    const f = e.target.files[0];
    e.target.value = "";
    await importWord(f, true);
    return;
  }
  S.newProjectWord = false;
  const f = e.target.files[0];
  e.target.value = "";
  if (f) await importWord(f);
});

async function importWord(file, split = null) {
  if (S.store && S.store.isDoc) { toast("A Word document opened by itself is one page. File ▸ Back to My Notes for notes."); return; }
  await flushSave();
  const W = await busy("Opening " + file.name + "…", () => wordModule(), { after: 0 });
  let got;
  try { got = await busy("Reading " + file.name + "…", async () => W.readDocx(await file.arrayBuffer()), { after: 0 }); } catch (err) {
    dialog("Import a Word Document", `Couldn't read “${file.name}” as a Word document.\n\n${err.message || err}`);
    return null;
  }
  const stem = file.name.replace(/\.[^.]+$/, "");
  const { pre, secs } = W.splitSections(got.lines);
  const proj = !!S.store.isProject;
  // in a project, as Ross Writer does it: the top headings chapters, the ones under them scenes
  const subOf = (sec) => W.splitSections(sec.slice(1));
  const nested = proj && secs.some((sec) => subOf(sec).secs.length);
  if (split == null) {
    split = false;
    if (secs.length > 1 || nested) {
      const p = document.createElement("div");
      p.textContent = proj
        ? `“${stem}” has ${secs.length} chapter heading${secs.length === 1 ? "" : "s"}. Bring it in as one entry, or as ` +
          "a chapter for each top heading with a scene for each heading under it (after this entry)?"
        : `“${stem}” has ${secs.length} headings. Bring it in as one note, or as a note for each heading ` +
          "(under a note named after the document)?";
      const v = await ask("Import a Word Document", p, proj
        ? [["One entry", "one", true], ["Chapters and scenes", "many"]]
        : [["One note", "one", true], ["A note for each heading", "many"]]);
      if (!v) return null;
      split = v === "many";
    }
  }
  return busy("Importing " + file.name + "…", (say) => importWordNow(file, W, got, stem, pre, secs, split, say), { after: 0 });
}

async function importWordNow(file, W, got, stem, pre, secs, split, say) {
  const saved = new Map();
  const pictureNames = [...got.media.keys()];
  if (pictureNames.length) say(`Importing ${file.name}: ${pictureNames.length} picture${pictureNames.length === 1 ? "" : "s"}…`);
  await queue(async () => {
    for (const name of pictureNames) {
      const data = got.media.get(name);
      const ext = name.split(".").pop().toLowerCase();
      const type = { png: "image/png", gif: "image/gif", bmp: "image/bmp", webp: "image/webp" }[ext] || "image/jpeg";
      const [blob, nm] = await preparePicture(new File([data], `${stem} ${name}`, { type }));
      saved.set(name, await S.store.savePicture(blob, nm));
    }
  });
  const titleLine = { kind: null, depth: 1, code: false, runs: [{ t: got.title || stem, f: new Set() }] };
  const startsWithTitle = (ls) => {
    for (const ln of ls) if (ln.runs.some((r) => r.t.trim())) return !!ln.kind && ln.kind[0] === "h";
    return false;
  };
  const cur = S.note;
  const into = S.importInto && S.store.all().includes(S.importInto) ? S.importInto : null;    // (a new Scrivener project's Draft)
  S.importInto = null;
  const parent = into || (cur ? cur.parent : S.store.root);
  const index = into ? into.children.length : cur ? parent.children.indexOf(cur) + 1 : parent.children.length;
  let top;
  const orders = new Set();
  const total = split ? secs.length + 1 : 1;
  let done = 0;
  const make = async (par, idx, lines) => {
    const textFor = (n) => md.serialize(W.toNoteLines(lines, (name) => saved.get(name)), { dir: n.folderParts() });
    const n = await S.store.addNote(par, idx, md.titleOf(textFor({ folderParts: () => par.childParts() })) || "Untitled", textFor);
    orders.add(par);
    done++;
    if (total > 1) { say(`Importing ${file.name}: ${done} of ${total} notes`); await breathe(); }
    return n;
  };
  const onWrite = S.store.onWrite;
  S.store.onWrite = null;
  try {
    await queue(async () => {
      if (!split) top = await make(parent, index, startsWithTitle(got.lines) ? got.lines : [titleLine, ...got.lines]);
      else if (S.store.isProject) {
        // in a project, as Ross Writer does it: the top headings chapters, the ones under them scenes
        let at = index;
        const hasText = (ls) => ls.some((ln) => ln.runs.some((r) => r.img || r.t.trim()));
        if (hasText(pre)) {
          const opening = { kind: null, depth: 1, code: false, runs: [{ t: "Opening", f: new Set() }] };
          top = await make(parent, at++, pre.length && pre[0].title ? pre : [opening, ...pre]);
        }
        for (const sec of secs) {
          const sub = W.splitSections(sec.slice(1));
          const ch = await make(parent, at++, [sec[0], ...(sub.secs.length ? sub.pre : sec.slice(1))]);
          if (!top) top = ch;
          for (const s2 of sub.secs) await make(ch, ch.children.length, s2);
          if (sub.secs.length) S.settings.expanded = [...new Set([...S.settings.expanded, ch.key()])];
        }
      } else {
        top = await make(parent, index, pre.length && pre[0].title ? pre : [titleLine, ...pre]);
        for (const sec of secs) await make(top, top.children.length, sec);
      }
      for (const par of orders) await S.store.writeOrder(par);
    });
  } finally { S.store.onWrite = onWrite; }
  if (onWrite) onWrite(top);
  S.settings.expanded = [...new Set([...S.settings.expanded, top.key()])];
  await openNote(top);
  updateCount();
  toast(`Imported ${file.name}`);
  return top;
}

// ------------------------------------------------------------------ notebooks from other programs
$("file-book").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f) await importNotebook(f);
});

// ------------------------------------------------------------------ a NobleNote folder, brought in as notes
// The folder is only read: each notebook (folder) becomes a note with its notes under it, all under one
// note named after the folder, placed after the open note. Empty notes and non-notes are left out.
async function importNoble(dir = null) {
  await flushSave();
  if (S.store && (S.store.isDoc || S.store.isProject)) {
    dialog("Import a NobleNote Folder", "Go back to your notes first (File ▸ Back to My Notes): NobleNote's notes come in among them.");
    return null;
  }
  if (!dir) {
    if (!window.showDirectoryPicker) { dialog("Import a NobleNote Folder", `This browser can't open a folder. ${ED.name} needs Chrome or Edge.`); return null; }
    S.picking = true;
    try { dir = await window.showDirectoryPicker({ id: "noblenote", mode: "read" }); } catch (e) {
      if (e && e.name !== "AbortError") dialog("Import a NobleNote Folder", "Couldn't open that folder: " + (e.message || e));
      return null;
    } finally { setTimeout(() => { S.picking = false; }, 1500); }
  }
  return busy("Looking in “" + dir.name + "”…", (say) => importNobleNow(dir, say), { after: 0 });
}

async function importNobleNow(dir, say) {
  const NB = await import("./notebooks.js?v=1.10.2");
  let got;
  try { got = await NB.readNobleFolder(dir, (k) => say(`Reading “${dir.name}”: ${k} notes…`)); } catch (e) {
    dialog("Import a NobleNote Folder", "Couldn't read that folder: " + (e.message || e));
    return null;
  }
  const notes = (t) => t.reduce((a, n) => a + (n.folder ? 0 : 1) + notes(n.children), 0);
  const total = NB.count(got.tree);
  if (!notes(got.tree)) {
    dialog("Import a NobleNote Folder", `There are no notes in “${dir.name}”.\n\nChoose NobleNote's notes folder ` +
      "(usually called nobleNote): the one that holds a folder for each notebook.");
    return null;
  }
  const cur = S.note;
  const parent = cur ? cur.parent : S.store.root;
  const index = cur ? parent.children.indexOf(cur) + 1 : parent.children.length;
  const orders = new Set();
  const conflicts = [];
  let done = 0;
  const make = async (par, idx, node) => {
    let textFor;
    if (node.html != null) {
      const lines = await NB.qtHtmlLines(node.html, async () => null, { pre: true, webPictures: true, relative: true });
      textFor = (n) => NB.tidyNote(md.serialize(lines, { dir: n.folderParts() }), "");
    } else if (node.text != null) textFor = () => NB.tidyNote(node.text.replace(/\r\n?/g, "\n"), "");
    else textFor = () => "";
    // its name as its first line; a name Ross Note would read as something else (“1. Digger…”, a list) as a heading
    const body = textFor;
    const head = md.titleOf(node.title) === node.title.trim() ? node.title.trim() : "# " + node.title.trim();
    textFor = (n) => { const t = body(n).replace(/[\u00a0\u202f]/g, " ").replace(/^\n+/, ""); return md.titleOf(t) === node.title.trim() ? t : head + "\n" + t; };
    const name = md.titleOf(textFor({ folderParts: () => par.childParts() })) || node.title || "Untitled";
    const n = await S.store.addNote(par, idx, name, textFor);
    orders.add(par);
    if (/\(conflict \d{4}-\d\d-\d\d/i.test(node.title)) conflicts.push(n);
    done++;
    if (done % 3 === 0 || done === total + 1) { say(`Importing “${dir.name}”: ${done} of ${total + 1} notes`); await breathe(); }
    for (const c of node.children) await make(n, n.children.length, c);
    return n;
  };
  let top;
  const title = /^noblenote$/i.test(dir.name) ? "NobleNote" : dir.name;
  const onWrite = S.store.onWrite;
  S.store.onWrite = null;
  try {
    await queue(async () => {
      top = await make(parent, index, { title, children: got.tree });
      say(`Importing “${dir.name}”: putting them in order…`);
      for (const par of orders) await S.store.writeOrder(par);
    });
  } finally { S.store.onWrite = onWrite; }
  if (onWrite) onWrite(top);
  S.settings.expanded = [...new Set([...S.settings.expanded, top.key()])];
  await openNote(top);
  updateCount();
  const n = notes(got.tree), nb = total - n;
  dialog("Import a NobleNote Folder", `Imported ${n} note${n === 1 ? "" : "s"}` + (nb ? ` in ${nb} notebook${nb === 1 ? "" : "s"}` : "") +
    ` under “${top.title()}”.` +
    (got.skipped.empty ? `\n\n${got.skipped.empty} empty note${got.skipped.empty === 1 ? " was" : "s were"} left out.` : "") +
    (got.skipped.other ? `\n\n${got.skipped.other} other file${got.skipped.other === 1 ? "" : "s"} or folder${got.skipped.other === 1 ? "" : "s"} (settings, backups, programs) left out.` : "") +
    (conflicts.length ? `\n\n${conflicts.length} note${conflicts.length === 1 ? " is a" : "s are"} sync-conflict cop${conflicts.length === 1 ? "y" : "ies"} (“conflict” in the name): ` +
      "compare each with its namesake and keep the one you want." : "") +
    "\n\nThe NobleNote folder itself isn't changed.");
  return top;
}

async function importNotebook(file) {
  if (S.store && (S.store.isDoc || S.store.isProject)) { toast("Notebooks come in as notes: File ▸ Back to My Notes first."); return null; }
  return busy("Opening " + file.name + "…", (say) => importNotebookNow(file, say), { after: 0 });
}

async function importNotebookNow(file, say) {
  await flushSave();
  const NB = await import("./notebooks.js?v=1.10.2");
  const W = await wordModule();
  say("Reading " + file.name + "…");
  await breathe();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = NB.kindOf(bytes);
  let got;
  try {
    if (kind === "ncdb") {
      say("Loading the NoteCase reader…");
      await breathe();
      got = await NB.readNcdb(bytes);
    } else if (kind === "fnx") got = NB.readFnx(new TextDecoder().decode(bytes));
    else throw new Error("it isn't a NoteCase Pro or FeatherNotes notebook");
  } catch (err) {
    dialog("Import a Notebook", `Couldn't import “${file.name}”: ${err.message || err}`);
    return null;
  }
  const total = NB.count(got.tree) + 1;
  let done = 0;
  say(`Importing ${file.name}: ${total} notes…`);
  await breathe();
  const stem = file.name.replace(/\.[^.]+$/, "");
  const saved = new Map();
  const typeOf = (b) => (b[0] === 0x89 ? "image/png" : b[0] === 0x47 ? "image/gif" : b[0] === 0x42 ? "image/bmp"
    : b[0] === 0x52 && b[8] === 0x57 ? "image/webp" : "image/jpeg");
  const savePic = async (data, name) => {
    // named for what the picture really is (as the laptop does)
    const ext = { "image/png": "png", "image/gif": "gif", "image/bmp": "bmp", "image/webp": "webp" }[typeOf(data)] || "jpg";
    name = name.replace(/\.[^.]+$/, "") + "." + ext;
    const [blob, nm] = await preparePicture(new File([data], name, { type: typeOf(data) }));
    return S.store.savePicture(blob, nm);
  };
  const stamp = () => pictureStamp();
  // pictures carried inside a page (data: addresses)
  const pagePicture = async (src) => {
    if (!src.startsWith("data:")) return null;
    try {
      const [head, b64] = src.split(",", 2);
      const data = head.includes(";base64") ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
        : new TextEncoder().encode(decodeURIComponent(b64));
      const ext = { "image/png": "png", "image/gif": "gif", "image/bmp": "bmp" }[typeOf(data)] || "jpg";
      return await savePic(data, `Picture ${stamp()}.${ext}`);
    } catch (e) { return null; }
  };
  const cur = S.note;
  const parent = cur ? cur.parent : S.store.root;
  const index = cur ? parent.children.indexOf(cur) + 1 : parent.children.length;
  let top;
  // each note named from its title and written once; each folder's order written once, at the end
  const orders = new Set();
  const make = async (par, idx, node) => {
    let lines = null;
    if (node.lines) {
      for (const ln of node.lines) for (const r of ln.runs) {
        if (r.img && !saved.has(r.img)) saved.set(r.img, got.pictures.get(r.img) ? await savePic(got.pictures.get(r.img), `${stem} ${r.img}`) : null);
      }
    } else lines = await NB.qtHtmlLines(node.html, pagePicture);
    const textFor = (n) => {
      if (lines) return NB.tidyNote(md.serialize(lines, { dir: n.folderParts() }), node.title);
      return node.lines.length ? md.serialize(W.toNoteLines(node.lines, (name) => saved.get(name)), { dir: n.folderParts() })
        : node.title + "\n";
    };
    // the title the text will give it (its name), worked out as the laptop does
    const probe = textFor({ folderParts: () => par.childParts() });
    const n = await S.store.addNote(par, idx, md.titleOf(probe) || node.title || "Untitled", textFor);
    orders.add(par);
    done++;
    if (done % 3 === 0 || done === total) { say(`Importing ${file.name}: ${done} of ${total} notes`); await breathe(); }
    for (const c of node.children) await make(n, n.children.length, c);
    return n;
  };
  const onWrite = S.store.onWrite;
  S.store.onWrite = null;
  try {
    await queue(async () => {
      top = await make(parent, index, { title: stem, lines: [], children: got.tree });
      say(`Importing ${file.name}: putting them in order…`);
      for (const par of orders) await S.store.writeOrder(par);
    });
  } finally { S.store.onWrite = onWrite; }
  if (onWrite) onWrite(top);
  S.settings.expanded = [...new Set([...S.settings.expanded, top.key()])];
  await openNote(top);
  updateCount();
  toast(`Imported ${NB.count(got.tree)} notes from ${file.name}`);
  return top;
}

// ------------------------------------------------------------------ a Ross Writer project, brought in as notes
// The project's folder is only read: its chapters and scenes become notes (a note named after the project,
// the chapters under it, their scenes under them), each scene's words and pictures from its Word file.
// ------------------------------------------------------------------ a new Ross Writer project
// As Ross Writer makes one (Project.create): a folder holding "<title>.rwproj" and an empty Scenes folder.
// Then it's open here like any project; it can start with a Word document brought in as chapters and scenes.
const rwSafe = (t) => (String(t || "").replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").trim().slice(0, 80) || "Untitled").replace(/[. ]+$/, "") || "Untitled";

async function newProject(opts = null) {
  // RossDraft 1.3: opts.scrivener: a new Scrivener project (Scrivener 3's Novel template), the same way
  const scr = !!(opts && opts.scrivener);
  const KIND = scr ? "New Scrivener Project" : "New Ross Writer Project";
  if (!window.showDirectoryPicker) {
    dialog(KIND, `This browser can't make folders on this device. ${ED.name} needs Chrome (version 132 or later on Android).`);
    return null;
  }
  let title, start;
  if (opts && opts.title) ({ title, start } = opts);
  else {
    const box = document.createElement("div");
    box.className = "choose";
    const lab = document.createElement("div");
    lab.className = "lab";
    lab.textContent = "The project's title";
    const inp = document.createElement("input");
    inp.type = "text";
    inp.className = "wide";
    inp.placeholder = "e.g. The Book";
    inp.setAttribute("autocapitalize", "words");
    box.append(lab, inp);
    const lab2 = document.createElement("div");
    lab2.className = "lab";
    lab2.textContent = "Start it with";
    box.appendChild(lab2);
    for (const [v, t, on] of [["word", "A Word document: its headings become the chapters and scenes", true],
      ["empty", "Nothing yet: one empty chapter", false]]) {
      const l = document.createElement("label");
      l.innerHTML = `<input type="radio" name="start" value="${v}"${on ? " checked" : ""}> `;
      l.append(t);
      box.appendChild(l);
    }
    const p = document.createElement("p");
    p.textContent = scr ? "Next you choose where it goes: a project folder (“…scriv”) is made there, from Scrivener's own Novel " +
      "template. Scrivener 3 (Windows, Mac, iPad) and Ross Writer on the laptop open it." :
      "Next you choose where it goes: a folder named after the project is made there (or, if the folder you " +
      "choose is empty, the project goes in it). Ross Writer on the laptop opens it as one of its own.";
    box.appendChild(p);
    if (scr) box.querySelector('input[value="empty"]').parentNode.lastChild.textContent = "Nothing yet: one chapter with one scene";
    setTimeout(() => inp.focus(), 50);
    for (;;) {
      if (!await ask(KIND, box, [["Choose Where…", "go", true]])) return null;
      title = inp.value.trim();
      if (title) break;
      toast("Give the project a title first.");
    }
    start = box.querySelector("input[name=start]:checked").value;
  }
  // where: the picker straight from the tap
  let where;
  try { where = opts && opts.folder ? opts.folder : await window.showDirectoryPicker({ id: "rwnewproject", mode: "readwrite" }); } catch (e) {
    if (e && e.name === "AbortError") toast("No folder chosen: no project made.");
    else dialog(KIND, `The folder picker didn't open.\n\n${(e && e.name) || "Error"}: ${(e && e.message) || e}`);
    return null;
  }
  if (scr) return newScrivener(where, title, start, opts);
  const name = rwSafe(title);
  const file = name + ".rwproj";
  let dir;
  try {
    dir = await busy(`Making “${title}”…`, async () => {
      // an empty folder: the project goes in it; otherwise a new folder for it, named after it ("… (2)" if taken)
      const there = [];
      for await (const [n] of where.entries()) { if (!n.startsWith(".")) there.push(n); }
      let d = where;
      if (there.length) {
        let cand = name, k = 2;
        const taken = new Set(there);
        while (taken.has(cand)) cand = `${name} (${k++})`;
        d = await where.getDirectoryHandle(cand, { create: true });
      }
      await d.getDirectoryHandle("Scenes", { create: true });
      const data = { format: "ross-writer-project", version: 1, title, compile: {}, nodes: [] };
      const fh = await d.getFileHandle(file, { create: true });
      const w = await fh.createWritable();
      await w.write(JSON.stringify(data, null, 1));
      await w.close();
      return d;
    }, { after: 0 });
  } catch (e) {
    dialog("New Ross Writer Project", `Couldn't make the project in “${where.name}”.\n\n${(e && e.name) || "Error"}: ${(e && e.message) || e}`);
    return null;
  }
  await openProject(dir, file);
  if (!S.store || !S.store.isProject) return null;
  if (start === "empty") {
    const n = await queue(() => S.store.addNote(S.store.root, 0, "Chapter One", "Chapter One\n"));
    renderTree();
    await openNote(n);
  } else if (opts && opts.wordFile) {
    await importWord(opts.wordFile, true);
  } else {
    // a Word document to start it: chosen from a tap of its own (Android lets a picker open only then)
    const q = document.createElement("div");
    q.textContent = `“${title}” is made. Now choose the Word document to bring in: its top headings become the chapters, ` +
      "the headings under them the scenes.";
    if (await ask("New Ross Writer Project", q, [["Choose the Word Document…", "go", true]])) {
      S.newProjectWord = true;
      $("file-docx").click();
    }
  }
  toast(`“${title}” is a Ross Writer project in “${dir.name}”.`, 6000);
  return dir;
}

async function newScrivener(where, title, start, opts) {
  const SV = await import("./scriv.js?v=1.10.2");
  let made;
  try { made = await busy(`Making “${title}”…`, () => SV.makeScrivener(where, title), { after: 0 }); } catch (e) {
    dialog("New Scrivener Project", `Couldn't make the project in “${where.name}”.\n\n${(e && e.message) || e}`);
    return null;
  }
  const [dir, xname] = made;
  await openProject(dir, xname);
  if (!S.store || !S.store.isScriv) return null;
  const draft = S.store.root.children.find((c) => c.raw.scrivType === "DraftFolder") || S.store.root;
  if (start === "empty") {
    // as Ross Writer's new_blank: a chapter (a folder) with a scene in it, ready to write in
    const ch = await queue(() => S.store.addNote(draft, draft.children.length, "Chapter 1", "Chapter 1\n"));
    ch.raw.scrivType = "Folder";
    const sc = await queue(() => S.store.addNote(ch, 0, "Scene 1", "Scene 1\n"));
    S.settings.expanded = [...new Set([...(S.settings.expanded || []), draft.key(), ch.key()])];
    renderTree();
    await openNote(sc);
  } else if (opts && opts.wordFile) {
    S.importInto = draft;
    await importWord(opts.wordFile, true);
  } else {
    const q = document.createElement("div");
    q.textContent = `“${title}” is made. Now choose the Word document to bring in: its top headings become the chapters, ` +
      "the headings under them the scenes, in Scrivener's Draft.";
    if (await ask("New Scrivener Project", q, [["Choose the Word Document…", "go", true]])) {
      S.importInto = draft;
      S.newProjectWord = true;
      $("file-docx").click();
    }
  }
  toast(`“${title}” is a Scrivener project in “${where.name}”.`, 6000);
  return dir;
}

// RossDraft keeps a zip of a Scrivener project before its first save each visit (the last 10): one saved out
async function scrivBackups() {
  const SV = await import("./scriv.js?v=1.10.2");
  const list = await SV.listBackups();
  if (!list.length) { dialog("Scrivener Backups", "None yet. Before RossDraft first saves into a Scrivener project each time you open it, it keeps a zip of the whole project here (the last 10)."); return; }
  const box = document.createElement("div");
  box.className = "choose";
  const p = document.createElement("p");
  p.textContent = "Kept before RossDraft first saved into each project, newest first. Save one out, then unzip it to get the project back as it was.";
  box.appendChild(p);
  list.forEach(([name], k) => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="radio" name="bk" value="${k}"${k ? "" : " checked"}> `;
    l.append(name);
    box.appendChild(l);
  });
  if (await ask("Scrivener Backups", box, [["Save Out…", "go", true]]) !== "go") return;
  const [name, h] = list[+box.querySelector("input:checked").value];
  const saved = await saveFile(await h.getFile(), name, "Zip file", ".zip", "application/zip");
  if (saved) toast("Saved " + saved);
}

async function chooseProjectFolder() {
  if (!window.showDirectoryPicker) {
    dialog("Import a Ross Writer Project", `This browser can't open a folder. ${ED.name} needs Chrome or Edge.`);
    return null;
  }
  S.picking = true;
  let dir;
  try { dir = await window.showDirectoryPicker({ id: "rwproject", mode: "read" }); } catch (e) {
    if (e && e.name !== "AbortError") dialog("Import a Ross Writer Project", "Couldn't open that folder: " + (e.message || e));
    return null;
  } finally { setTimeout(() => { S.picking = false; }, 1500); }
  return dir;
}

async function importProject(dir = null, opts = null) {
  if (S.store && (S.store.isDoc || S.store.isProject)) { toast("This brings a project in as notes: File ▸ Back to My Notes first (or use File ▸ Open a Ross Writer Project to work on it in place)."); return null; }
  await flushSave();
  dir = dir || await chooseProjectFolder();
  if (!dir) return null;
  const RW = await busy("Looking in “" + dir.name + "”…", () => import("./rwimport.js?v=1.10.2"), { after: 0 });
  let names;
  try { names = await busy("Looking in “" + dir.name + "”…", () => RW.projectFiles(dir), { after: 0 }); } catch (e) {
    dialog("Import a Ross Writer Project", "Couldn't look in that folder: " + (e.message || e));
    return null;
  }
  if (!names.length) {
    dialog("Import a Ross Writer Project", `There's no Ross Writer project in “${dir.name}”.\n\nChoose the project's own ` +
      "folder: the one that holds the project's .rwproj file and its Scenes folder.");
    return null;
  }
  let fileName = names[0];
  if (names.length > 1 && !opts) {
    const box = document.createElement("div");
    box.className = "choose";
    names.forEach((n, k) => {
      const l = document.createElement("label");
      l.innerHTML = `<input type="radio" name="proj" value="${k}"${k ? "" : " checked"}> `;
      l.append(n.replace(/\.rwproj$/i, ""));
      box.appendChild(l);
    });
    if (!await ask("Which Project?", box, [["Next", "go", true]])) return null;
    fileName = names[+box.querySelector("input:checked").value];
  }
  let data;
  try { data = await RW.readProject(dir, fileName); } catch (e) {
    dialog("Import a Ross Writer Project", `Couldn't read “${fileName}”: ${e.message || e}`);
    return null;
  }
  const title = (data.title || fileName.replace(/\.rwproj$/i, "")).trim() || "Ross Writer project";
  const total = RW.countEntries(data.nodes);
  if (!opts) {
    const box = document.createElement("div");
    box.className = "choose";
    const p = document.createElement("p");
    p.textContent = `“${title}”: ${total} entr${total === 1 ? "y" : "ies"}. They come in as notes under a note named ` +
      "after the project, chapters with their scenes under them. The project itself isn't changed.";
    box.appendChild(p);
    const group = (name, items) => {
      const h = document.createElement("div");
      h.className = "lab";
      h.textContent = items[0];
      box.appendChild(h);
      items.slice(1).forEach(([value, label], k) => {
        const l = document.createElement("label");
        l.innerHTML = `<input type="radio" name="${name}" value="${value}"${k ? "" : " checked"}> `;
        l.append(label);
        box.appendChild(l);
      });
    };
    group("split", ["Scenes", ["whole", "Each scene as one note"], ["split", "Split scenes at their headings (a note for each heading, under the scene)"]]);
    group("comments", ["Ross Writer's comments", ["text", "Bring them in as text, at the end of each note"], ["none", "Leave them out"]]);
    if (!await ask("Import a Ross Writer Project", box, [["Import", "go", true]])) return null;
    opts = { split: box.querySelector('input[name="split"]:checked').value === "split",
      comments: box.querySelector('input[name="comments"]:checked').value === "text" };
  }
  return busy(`Importing “${title}”…`, (say) => importProjectNow(RW, dir, data, title, total, opts, say), { after: 0 });
}

async function importProjectNow(RW, dir, data, title, total, opts, say) {
  const W = await wordModule();
  const T = (t, f = []) => ({ t, f: new Set(f) });
  const plain = (t) => ({ kind: null, depth: 1, code: false, runs: [T(t)] });
  const textOf = (ln) => ln.runs.filter((r) => !r.img).map((r) => r.t).join("").trim();
  const cur = S.note;
  const parent = cur ? cur.parent : S.store.root;
  const index = cur ? parent.children.indexOf(cur) + 1 : parent.children.length;
  const orders = new Set();
  let done = 0, missing = 0, comments = 0;
  const add = async (par, idx, lines, picture) => {
    const textFor = (n) => md.serialize(W.toNoteLines(lines, picture), { dir: n.folderParts() });
    const name = md.titleOf(textFor({ folderParts: () => par.childParts() })) || "Untitled";
    const n = await S.store.addNote(par, idx, name, textFor);
    orders.add(par);
    return n;
  };
  const entry = async (par, raw) => {
    const name = String(raw.title || "Untitled").trim() || "Untitled";
    const head = plain(name);
    let lines = [], media = new Map(), cs = [];
    if (raw.pdf) lines = [plain(""), plain("A PDF in Ross Writer: " + String(raw.pdf).split(/[\\/]/).pop())];
    else {
      const buf = await RW.sceneBytes(dir, raw);
      if (buf) {
        try {
          const got = await W.readDocx(buf);
          lines = got.lines;
          media = got.media;
          if (opts.comments) cs = await RW.readComments(buf);
        } catch (e) { lines = [plain(""), plain("(Its Word file couldn't be read: " + (e.message || e) + ")")]; }
      } else if (raw.file) {
        missing++;
        lines = [plain(""), plain("(Its Word file, " + raw.file + ", wasn't in the project folder.)")];
      }
    }
    // a scene that starts with its own title as a heading: not twice
    const firstText = lines.findIndex((ln) => textOf(ln) || ln.runs.some((r) => r.img));
    if (firstText >= 0 && textOf(lines[firstText]).toLowerCase() === name.toLowerCase() &&
        lines[firstText].kind && lines[firstText].kind[0] === "h") lines = lines.slice(firstText + 1);
    // its pictures, into Pictures
    const saved = new Map();
    for (const [pname, bytes] of media) {
      const ext = pname.split(".").pop().toLowerCase();
      const type = { png: "image/png", gif: "image/gif", bmp: "image/bmp", webp: "image/webp" }[ext] || "image/jpeg";
      const [blob, nm] = await preparePicture(new File([bytes], `${md.safeName(name)} ${pname}`, { type }));
      saved.set(pname, await S.store.savePicture(blob, nm));
    }
    const picture = (p) => saved.get(p);
    comments += cs.length;
    // split at the headings: the scene's opening, then a note for each heading
    let own = lines, secs = [];
    if (opts.split) {
      const sp = W.splitSections(lines);
      if (sp.secs.length) { own = sp.pre; secs = sp.secs; }
    }
    // each comment goes with the part its words are in; a reply goes with the comment it answers
    const forOwn = [], forSec = secs.map(() => []);
    let last = forOwn;
    for (const c of cs) {
      if (c.reply) { last.push(c); continue; }
      const k = c.words ? secs.findIndex((sec) => sec.map(textOf).join(" ").includes(c.words.slice(0, 40))) : -1;
      last = k >= 0 ? forSec[k] : forOwn;
      last.push(c);
    }
    const n = await add(par, par.children.length, [head, ...own, ...RW.commentLines(forOwn)], picture);
    done++;
    if (done % 2 === 0 || done === total) { say(`Importing “${data.title || "the project"}”: ${done} of ${total}`); await breathe(); }
    for (let k = 0; k < secs.length; k++) await add(n, n.children.length, [...secs[k], ...RW.commentLines(forSec[k])], picture);
    for (const c of raw.children || []) if (c && typeof c === "object") await entry(n, c);
    return n;
  };
  let top;
  const onWrite = S.store.onWrite;
  S.store.onWrite = null;
  try {
    await queue(async () => {
      const when = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      top = await add(parent, index, [plain(title), plain(""),
        plain(`Brought in from the Ross Writer project “${title}” on ${when}. Editing these notes doesn't change the project.`)], () => null);
      for (const raw of data.nodes) if (raw && typeof raw === "object") await entry(top, raw);
      say(`Importing “${title}”: putting them in order…`);
      for (const par of orders) await S.store.writeOrder(par);
    });
  } finally { S.store.onWrite = onWrite; }
  if (onWrite) onWrite(top);
  S.settings.expanded = [...new Set([...S.settings.expanded, top.key(), ...top.children.map((c) => c.key())])];
  await openNote(top);
  updateCount();
  toast(`Imported “${title}”: ${done} entr${done === 1 ? "y" : "ies"}` + (comments ? `, ${comments} comment${comments === 1 ? "" : "s"}` : "") +
    (missing ? ` (${missing} Word file${missing === 1 ? "" : "s"} missing)` : ""), 6000);
  return top;
}

// which notes, for an export: this one, with those under it, or ones you tick
async function chooseNotes(title, withPages, withComments = false) {
  const n = S.note;
  const box = document.createElement("div");
  box.className = "choose";
  const opt = (value, label, checked) => {
    const l = document.createElement("label");
    l.innerHTML = `<input type="radio" name="which" value="${value}"${checked ? " checked" : ""}> `;
    l.append(label);
    box.appendChild(l);
    return l;
  };
  opt("one", `“${n.title()}”`, true);
  const withKids = opt("kids", "This note and the notes under it", false);
  if (!n.children.length) withKids.querySelector("input").disabled = true;
  opt("pick", "Notes I choose:", false);
  const list = document.createElement("div");
  list.className = "picklist";
  const top = Math.min(...S.store.all().map((x) => x.ancestors().length));
  for (const x of S.store.all()) {
    const l = document.createElement("label");
    l.style.paddingLeft = (x.ancestors().length - top) * 18 + "px";
    l.innerHTML = '<input type="checkbox"> ';
    l.querySelector("input").dataset.key = x.key();
    l.querySelector("input").checked = x === n;
    l.append(x.title());
    list.appendChild(l);
  }
  list.addEventListener("change", () => { box.querySelector('input[value="pick"]').checked = true; });
  box.appendChild(list);
  let pages = null;
  if (withPages) {
    const l = document.createElement("label");
    l.className = "pages";
    l.innerHTML = `<input type="checkbox"${S.settings.newPages ? " checked" : ""}> `;
    l.append("Each note on a new page");
    pages = l.querySelector("input");
    box.appendChild(l);
  }
  let cbox = null;
  if (withComments && S.store.all().some((x) => x.comments && x.comments.length)) {
    const l = document.createElement("label");
    l.className = "pages";
    l.innerHTML = `<input type="checkbox"${S.settings.exportComments !== false ? " checked" : ""}> `;
    l.append("With the comments");
    cbox = l.querySelector("input");
    box.appendChild(l);
  }
  const v = await ask(title, box, [["Export", "go", true]]);
  if (!v) return null;
  if (cbox) { S.settings.exportComments = cbox.checked; saveSettings(); }
  const which = box.querySelector('input[name="which"]:checked').value;
  let notes;
  if (which === "one") notes = [n];
  else if (which === "kids") notes = [n, ...n.walk()];
  else {
    const keys = new Set([...list.querySelectorAll("input:checked")].map((i) => i.dataset.key));
    notes = S.store.all().filter((x) => keys.has(x.key()));
  }
  if (!notes.length) return null;
  if (pages) { S.settings.newPages = pages.checked; saveSettings(); }
  return { notes, pages: !!(pages && pages.checked), comments: !!(cbox && cbox.checked) };
}

// the chosen notes, each with its title as a heading; picture links from `dir`
async function joinedParts(notes, dir) {
  const top = Math.min(...notes.map((x) => x.ancestors().length));
  const out = [];
  await queue(async () => {
    await S.store.readAll(notes);
    for (const n of notes) {
      const text = n.text;
      const lines = md.finalLines(md.parse(text || ""));
      for (const ln of lines) for (const r of ln.runs) if (r.img) r.img.target = md.resolvePicture(r.img.src, n.folderParts());
      out.push([n, md.titleAsHeading(md.serialize(lines, { dir }), n.ancestors().length - top + 1)]);
    }
  });
  return out;
}

// save a file where you choose (or to Downloads where the browser can't ask)
let lastSaved = null;          // (1.17.0) the file saveFile last made: { handle or null, blob, name }
async function saveFile(blob, name, desc, ext, mime) {
  lastSaved = { handle: null, blob, name };
  if (window.showSaveFilePicker) {
    try {
      const h = await window.showSaveFilePicker({ suggestedName: name, id: "rossnote-export",
        types: [{ description: desc, accept: { [mime]: [ext] } }] });
      const w = await h.createWritable();
      await w.write(blob);
      await w.close();
      lastSaved = { handle: h, blob, name: h.name };
      return h.name;
    } catch (e) {
      if (e && e.name === "AbortError") return null;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  return name;
}

// (1.17.0) after saving exported comments: open the file just saved? (the saved file itself when there is one;
// a downloaded one, which can't be reached again from here, is opened from memory, read-only)
async function offerToOpen(what) {
  const got = lastSaved;
  if (!got) return;
  const box = document.createElement("div");
  box.className = "cform";
  const p = document.createElement("p");
  p.textContent = `${what} saved: “${got.name}”.` + (got.handle ? "" : " (It's in your Downloads.)");
  box.appendChild(p);
  const asked = ask("Saved", box, [["Open It", "open", true]]);
  $("dialog-close").textContent = "Close";
  const v = await asked;
  if (v !== "open") return;
  const fh = got.handle || { kind: "file", name: got.name, getFile: async () => new File([got.blob], got.name, { type: got.blob.type }) };
  if (got.handle) await openDocFile(fh, true);
  else if (/\.docx$/i.test(got.name)) await openWordDoc(fh, true);
  else await openMdFile(fh, true);
}

// the parts' lines (with their footnotes and endnotes, numbered through: RossDraft 1.2), for Word and RTF
async function exportLines(notes, pages, parts) {
  const W = await wordModule();
  const per = parts.map(([, text]) => {
    const nl = md.finalLines(md.parse(text));
    for (const ln of nl) for (const r of ln.runs) if (r.img) r.img.target = md.resolvePicture(r.img.src, []);
    const part = W.fromNoteLines(nl);
    while (part.length && !part[part.length - 1].runs.length && !part[part.length - 1].kind) part.pop();
    return part;
  });
  const C = await compileModule();
  const rn = C.renumberNotes(per.map((l, k) => ({ lines: l, notes: notes[k] && notes[k].fnotes })));
  const lines = [];
  rn.lines.forEach((part, k) => {
    if (k && part.length) part[0] = Object.assign({}, part[0], { [pages ? "pageBreak" : "gapBefore"]: true });
    lines.push(...part);
  });
  return { lines, notes: rn.notes };
}

async function wordBlob(notes, pages, name, parts = null) {
  parts = parts || await joinedParts(notes, []);
  const W = await wordModule();
  const { lines, notes: fnotes } = await exportLines(notes, pages, parts);
  const bytes = async (img) => {
    try { return new Uint8Array(await (await S.store.pictureFile(img.target)).arrayBuffer()); } catch (e) {
      try { return new Uint8Array(await (await S.store.pictureFile([PICTURES, img.target[img.target.length - 1]])).arrayBuffer()); } catch (e2) { return null; }
    }
  };
  return W.writeDocx(lines, bytes, name, "Cambria", { notes: fnotes });
}

// RossDraft 1.0.2: File ▸ Save As RTF…: the chosen notes as one RTF document (rtf.js), for any word processor,
// old ones included. An RTF document that's open keeps its own font, size and page.
async function rtfBlob(notes, pages, name, parts = null) {
  parts = parts || await joinedParts(notes, []);
  const R = await import("./rtf.js?v=1.10.2");
  const { lines, notes: fnotes } = await exportLines(notes, pages, parts);
  const bytes = async (img) => {
    try { return new Uint8Array(await (await S.store.pictureFile(img.target)).arrayBuffer()); } catch (e) {
      try { return new Uint8Array(await (await S.store.pictureFile([PICTURES, img.target[img.target.length - 1]])).arrayBuffer()); } catch (e2) { return null; }
    }
  };
  const own = S.store && S.store.isRtf ? { look: S.store.look, paras: S.store.paras } : {};
  const out = await R.writeRtf(lines, { ...own, notes: fnotes, pictureBytes: bytes, title: name });
  return new Blob([out], { type: "application/rtf" });
}

// an RTF opened without its folder: its original, as it was before RossDraft first saved into it
async function saveOriginalRtf() {
  let o = null;
  try { o = await kvGet("rtfOriginal"); } catch (e) { o = null; }
  if (!o || !o.bytes) { dialog("Save the Original RTF", "There's no original kept: it's kept when RossDraft first saves into an RTF document."); return; }
  const saved = await saveFile(new Blob([o.bytes], { type: "application/rtf" }), o.name.replace(/\.rtf$/i, "") + " (original).rtf",
    "Rich Text Format (RTF)", ".rtf", "application/rtf");
  if (saved) toast("Saved " + saved);
}

// (1.27.0) the e-book as it was before RW-Draft first saved into it
async function saveOriginalEpub() {
  let o = null;
  try { o = await kvGet("epubOriginal"); } catch (e) { o = null; }
  if (!o || !o.bytes) { dialog("Save the Original E-book", `There's no original kept: it's kept when ${ED.name} first saves into an e-book.`); return; }
  const saved = await saveFile(new Blob([o.bytes], { type: "application/epub+zip" }), o.name.replace(/\.epub$/i, "") + " (original).epub",
    "E-book (EPUB)", ".epub", "application/epub+zip");
  if (saved) toast("Saved " + saved);
}

async function sameEntryIn(dir, fh) {
  try { const h = await dir.getFileHandle(fh.name); return h.isSameEntry ? await h.isSameEntry(fh) : false; } catch (e) { return false; }
}

// ------------------------------------------------------------------ Word copies (as the laptop keeps them)
// RossNotes/Word Copies/<the note's place>.docx: the note and the notes under it, as Export as Word
// makes them; the same file each time, so your sync app carries the latest to the laptop and Drive
async function updateWordCopy(note = null, quiet = false) {
  const n = note || S.note;
  if (!n) return null;
  return busy(quiet ? "Updating the Word copy of “" + n.title() + "”…" : "Saving the Word copy…",
    () => updateWordCopyNow(n, quiet), { after: quiet ? 800 : 0, quiet });
}

async function updateWordCopyNow(n, quiet) {
  if (!quiet) await flushSave();
  const notes = [n, ...n.walk()];
  const parts = await joinedParts(notes, []);
  const blob = await wordBlob(notes, !!S.settings.newPages, md.safeName(n.title()), parts);
  const where = await queue(() => S.store.writeWordCopy(n, blob));
  if (!quiet) toast("Word copy saved: " + where);
  return where;
}

const wordDue = new Set();
let wordTimer = 0;
// a note was saved: its Word copy, and those of the notes it's under, follow (after a pause)
async function wordSoon(note) {
  if (S.settings.wordAuto === false) return;
  for (const x of [note, ...note.ancestors()]) if (await S.store.hasWordCopy(x)) wordDue.add(x.key());
  if (wordDue.size) { clearTimeout(wordTimer); wordTimer = setTimeout(wordFlush, 2000); }
}

async function wordFlush() {
  clearTimeout(wordTimer);
  if (!S.store) return;
  const due = [...wordDue].sort();
  wordDue.clear();
  for (const k of due) {
    const n = S.store.find(k);
    if (n) { try { await updateWordCopy(n, true); } catch (e) { console.error(e); } }
  }
}

async function exportNotes(kind) {
  if (!S.note) return null;
  await flushSave();
  const label = { word: "Export as Word", pdf: "Export as PDF", md: "Export as Markdown", rtf: "Save As RTF" }[kind];
  const got = await chooseNotes(label, kind !== "md", kind === "word" || kind === "pdf");
  if (!got) return null;
  const { notes, pages } = got;
  const withComments = got.comments && notes.some((x) => x.comments && x.comments.length);
  const name = md.safeName(notes.length === 1 ? notes[0].title() : notes[0].title());
  const parts = await busy(`Gathering ${notes.length} note${notes.length === 1 ? "" : "s"}…`, () => joinedParts(notes, []));
  if (kind === "md") {
    const blob = new Blob([parts.map(([, t]) => t).join("\n")], { type: "text/markdown" });
    const saved = await saveFile(blob, name + ".md", "Markdown", ".md", "text/markdown");
    if (saved) toast("Saved " + saved);
    return saved;
  }
  if (kind === "rtf") {
    const blob = await busy("Making the RTF document…", () => rtfBlob(notes, pages, name, parts), { after: 0 });
    const saved = await saveFile(blob, name + ".rtf", "Rich Text Format (RTF)", ".rtf", "application/rtf");
    if (saved) toast("Saved " + saved);
    return saved;
  }
  if (kind === "word") {
    let blob = await busy("Making the Word document…", () => wordBlob(notes, pages, name, parts), { after: 0 });
    if (withComments) {
      // the comments into it, each on its words in its note's part (wordpatch.exportComments)
      const { exportComments } = await import("./wordpatch.js?v=1.10.2");
      blob = await busy("Putting the comments in…", async () => exportComments(await blob.arrayBuffer(),
        notes.map((x) => ({ title: x.title(), comments: x.comments || [] }))), { after: 0 });
    }
    const saved = await saveFile(blob, name + ".docx", "Word document", ".docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    if (saved) toast("Saved " + saved);
    return saved;
  }
  // PDF: the joined notes laid out for printing; the browser's "Save as PDF"
  const doc = $("printdoc");
  doc.textContent = "";
  parts.forEach(([, text], k) => {
    const part = document.createElement("div");
    part.className = "part" + (k && pages ? " newpage" : k ? " gap" : "");
    const lines = md.finalLines(md.parse(text));
    for (const ln of lines) for (const r of ln.runs) if (r.img) r.img.target = md.resolvePicture(r.img.src, []);
    ed.renderLines(part, lines);
    ed.relayout(part);
    part.querySelector(".ln.title") && part.querySelector(".ln.title").classList.remove("title");
    doc.appendChild(part);
    // the note's comments after it: who, when, the words they're on, what they say
    const cs = withComments ? notes[k].comments || [] : [];
    if (cs.length) {
      const box = document.createElement("div");
      box.className = "pcomments";
      const h = document.createElement("div");
      h.className = "pch";
      h.textContent = "Comments";
      box.appendChild(h);
      const one = (c, reply) => {
        const it = document.createElement("div");
        it.className = "pc" + (reply ? " reply" : "");
        const who = document.createElement("div");
        who.className = "pcwho";
        who.textContent = [c.author || "Someone", commentDate(c.date), c.done ? "resolved" : ""].filter(Boolean).join(" · ");
        it.appendChild(who);
        if (c.words && !reply) {
          const q = document.createElement("div");
          q.className = "pcwords";
          q.textContent = "“" + c.words + "”";
          it.appendChild(q);
        }
        const t = document.createElement("div");
        t.className = "pctext";
        t.textContent = c.text;
        it.appendChild(t);
        box.appendChild(it);
        for (const r of cs.filter((o) => o.parent === c.id)) one(r, true);
      };
      for (const c of cs) if (!c.parent || !cs.some((o) => o.id === c.parent)) one(c, false);
      doc.appendChild(box);
    }
  });
  await loadPictures(doc);
  await Promise.all([...doc.querySelectorAll("img.pic")].map((i) => (i.decode ? i.decode().catch(() => {}) : null)));
  document.body.classList.add("print-joined");
  const old = document.title;
  document.title = name;
  const after = () => {
    document.body.classList.remove("print-joined");
    document.title = old;
    doc.textContent = "";
    window.removeEventListener("afterprint", after);
  };
  window.addEventListener("afterprint", after);
  window.print();
  return name;
}

// ------------------------------------------------------------------ email and sharing
async function noteForEmail() {
  const W = await wordModule();
  return { W, title: titleNow(), lines: W.fromNoteLines(ed.readLines(page)) };
}

async function shareNote() {
  if (!S.note) return null;
  await flushSave();
  const p = document.createElement("div");
  p.textContent = "Send “" + titleNow() + "” by email or another app (Android's share panel opens), or copy it " +
    "with its formatting to paste into an email.";
  const how = await ask("Email or Share", p, [["As the message", "text", true], ["As a Word document", "word"],
    ["Copy with formatting", "copy"]]);
  if (how === "text") return shareText();
  if (how === "word") return shareWord();
  if (how === "copy") return copyForEmail();
  return null;
}

async function shareText() {
  const { W, title, lines } = await noteForEmail();
  const text = W.plainText(lines);
  if (navigator.share) {
    try { await navigator.share({ title, text }); return "shared"; } catch (e) {
      if (e && e.name === "AbortError") return null;
    }
  }
  // no share panel here: a new email in the mail app
  location.href = "mailto:?subject=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(text.replace(/\n/g, "\r\n"));
  return "mailto";
}

async function copyForEmail() {
  const { W, title, lines } = await noteForEmail();
  try {
    await navigator.clipboard.write([new ClipboardItem({
      "text/html": new Blob([W.htmlText(lines)], { type: "text/html" }),
      "text/plain": new Blob([W.plainText(lines)], { type: "text/plain" }),
    })]);
    toast(`“${title}” copied, with its formatting: paste it into an email.`);
    return true;
  } catch (e) {
    toast("Couldn't copy here: use Email or Share instead.");
    return false;
  }
}

async function shareWord() {
  const got = await chooseNotes("Share as a Word Document", true);
  if (!got) return null;
  const { notes, pages } = got;
  const name = md.safeName(notes[0].title());
  const blob = await busy("Making the Word document…", () => wordBlob(notes, pages, name), { after: 0 });
  const file = new File([blob], name + ".docx", { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    // a fresh tap, so Android lets the share panel open
    const p = document.createElement("div");
    p.textContent = `“${file.name}” is ready.`;
    if (await ask("Share as a Word Document", p, [["Share", "go", true]])) {
      try { await navigator.share({ files: [file], title: name }); return "shared"; } catch (e) {
        if (e && e.name === "AbortError") return null;
      }
    }
    return null;
  }
  const saved = await saveFile(blob, file.name, "Word document", ".docx", blob.type);
  if (saved) toast("Saved " + saved + " (this browser can't share files): attach it to an email from there.");
  return saved;
}

// ------------------------------------------------------------------ find and replace in the note you're in
const FB = { text: $("find-text"), repl: $("find-repl"), count: $("find-count"), case: $("find-case"), whole: $("find-whole") };
let replaceUndo = null;

function openFind(replace) {
  // (1.27.2) where you were: Find looks from here, and closing it without going to a match brings you back
  if ($("findbar").hidden) {
    const sel = window.getSelection();
    if (!(sel.rangeCount && page.contains(sel.anchorNode))) backToSpot(A);
    const sc = scrollerOf(A);
    FB.home = { pane: A, note: A.note, c: page.contains(window.getSelection().anchorNode) ? ed.caret(page) : null, top: sc ? sc.scrollTop : 0 };
    FB.went = false;
    findCur = -1;
  }
  $("findbar").hidden = false;
  fitScope();
  const show = replace || (!$("find-repl").hidden && !$("findbar").dataset.closed);
  for (const id of ["find-repl", "find-one", "find-all"]) $(id).hidden = !show;
  delete $("findbar").dataset.closed;
  const sel = window.getSelection();
  const t = sel.rangeCount && page.contains(sel.anchorNode) ? sel.toString() : "";
  if (t && !t.includes("\n") && t.length < 100) FB.text.value = t;
  (replace && FB.text.value ? FB.repl : FB.text).focus();
  if (!replace || !FB.text.value) FB.text.select();
  findRefresh();
}

function closeFind() {
  const ms = findAll();
  $("findbar").hidden = true;
  page.focus();
  const h = FB.home;
  if (FB.went && findCur >= 0 && ms[findCur]) selectMatch(ms[findCur]);   // the caret at the word you went to
  else if (h && h.pane === A && h.note === A.note) {                          // (1.27.2) back where you were
    if (h.c) { try { ed.setCaret(page, h.c); } catch (e) { /* as it is */ } }
    const sc = scrollerOf(A);
    if (sc) sc.scrollTop = h.top;
  }
  FB.home = null;
  if (window.CSS && CSS.highlights) CSS.highlights.delete("find-current");
  $("findbar").dataset.closed = "1";
  if (window.CSS && CSS.highlights) CSS.highlights.delete("find");
  page.focus();
}

// Word's codes: ^p a paragraph mark (a line's end), ^t a tab, ^^ a ^
function codes(t) {
  let out = "";
  for (let k = 0; k < t.length; k++) {
    if (t[k] === "^" && k + 1 < t.length && "pPtT^".includes(t[k + 1])) {
      out += { p: "\n", t: "\t", "^": "^" }[t[k + 1].toLowerCase()];
      k++;
    } else out += t[k];
  }
  return out;
}

function findRegex() {
  const t = codes(FB.text.value);
  if (!t) return null;
  let src = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (FB.whole.checked) src = "(?<![\\p{L}\\p{N}])" + src + "(?![\\p{L}\\p{N}])";
  return new RegExp(src, "gu" + (FB.case.checked ? "" : "i"));
}

// the page's words, a line's end as "\n", and where each line starts
function pageText() {
  const lines = [...page.children];
  const starts = [];
  let at = 0;
  const parts = lines.map((d) => { const t = ed.lineText(d); starts.push(at); at += t.length + 1; return t; });
  return { lines, starts, text: parts.join("\n") };
}

function pointOf(pt, off) {
  let i = 0;
  while (i + 1 < pt.starts.length && pt.starts[i + 1] <= off) i++;
  return { line: i, pos: off - pt.starts[i] };
}

// every match: {a: {line, pos}, b: {line, pos}, start, end} (a match can run over a line's end)
function findAll() {
  const re = findRegex();
  const out = [];
  if (!re) return out;
  const pt = pageText();
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(pt.text))) {
    if (!m[0].length) { re.lastIndex++; continue; }
    out.push({ a: pointOf(pt, m.index), b: pointOf(pt, m.index + m[0].length), start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function rangeOf(m) {
  const lines = [...page.children];
  const r = document.createRange();
  const [n1, o1] = ed.pointAt(lines[m.a.line], m.a.pos);
  const [n2, o2] = ed.pointAt(lines[m.b.line], m.b.pos);
  r.setStart(n1, o1);
  r.setEnd(n2, o2);
  return r;
}

let findCur = -1;      // which match is the current one (marked; selected in the page when you go to the page)

function findFrom() {
  const h = FB.home;
  const c = h && h.pane === A && h.note === A.note && h.c && !FB.went ? h.c : ed.caret(page);
  if (!c) return 0;
  const pt = pageText();
  return (pt.starts[c.a.line] || 0) + c.a.pos;
}

function findRefresh(jump = false) {
  if ($("findbar").hidden) return [];
  const ms = findAll();
  if (jump) {
    const at = findFrom();
    findCur = ms.length ? Math.max(0, ms.findIndex((m) => m.start >= at)) : -1;
  } else if (findCur >= ms.length) findCur = ms.length ? 0 : -1;
  findMark(ms);
  if (jump && findCur >= 0) showMatch(ms[findCur]);
  return ms;
}

function findMark(ms) {
  if (window.CSS && CSS.highlights && window.Highlight) {
    try {
      CSS.highlights.set("find", new Highlight(...ms.slice(0, 5000).map(rangeOf)));
      if (findCur >= 0 && ms[findCur]) CSS.highlights.set("find-current", new Highlight(rangeOf(ms[findCur])));
      else CSS.highlights.delete("find-current");
    } catch (e) { /* no marks */ }
  }
  FB.count.textContent = !FB.text.value ? "" : findCur >= 0 && ms.length ? `${findCur + 1} of ${ms.length}` : "Not found";
  FB.text.classList.toggle("none", !!FB.text.value && !ms.length);
}

// scrolled to, without taking the caret from where you're typing
function showMatch(m) {
  const div = page.children[m.a.line];
  const sc = div && div.closest(".scroller");
  if (!sc) return;
  const top = div.getBoundingClientRect().top - sc.getBoundingClientRect().top;
  if (top < 0 || top > sc.clientHeight - 40) sc.scrollTop += top - sc.clientHeight / 3;
}

function selectMatch(m) {
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(rangeOf(m));
  showMatch(m);
}

function findGo(back) {
  if ($("findbar").hidden || !FB.text.value) { openFind(false); return; }
  const ms = findAll();
  if (!ms.length) { findCur = -1; findMark(ms); return; }
  if (findCur < 0) { const at = findFrom(); findCur = Math.max(0, ms.findIndex((m) => m.start >= at)); }
  else if (FB.went || !FB.home) findCur = (findCur + (back ? ms.length - 1 : 1)) % ms.length;
  FB.went = true;                       // you've gone to a match: closing Find leaves you there
  findMark(ms);
  if (document.activeElement === page) selectMatch(ms[findCur]); else showMatch(ms[findCur]);
}

// a match replaced in the page itself: lines joined where a line's end is taken out (the first line's
// kind stays), a new line (of the same kind, as Enter) for each ^p in the new words. Like the laptop.
function replaceRange(m, text) {
  const lines = [...page.children];
  const A = lines[m.a.line], B = lines[m.b.line];
  const r = rangeOf(m);
  r.deleteContents();
  if (A !== B) {
    for (const x of [...lines.slice(m.a.line + 1, m.b.line)]) if (x.parentNode) x.remove();
    for (const br of A.querySelectorAll("br")) br.remove();
    for (const br of B.querySelectorAll("br")) br.remove();
    while (B.firstChild) A.appendChild(B.firstChild);
    B.remove();
  }
  let div = A;
  let pos = m.a.pos;
  text.split("\n").forEach((part, k) => {
    if (k) {
      // a new line from here, as Enter makes it
      const [n, o] = ed.pointAt(div, pos);
      const tail = document.createRange();
      tail.setStart(n, o);
      tail.setEnd(div, div.childNodes.length);
      const frag = tail.extractContents();
      const nl = document.createElement("div");
      nl.className = "ln";
      for (const key of ["kind", "mark", "code"]) if (div.dataset[key] != null) nl.dataset[key] = div.dataset[key];
      if (div.dataset.code) nl.dataset.raw = "";
      nl.appendChild(frag);
      div.after(nl);
      div = nl;
      pos = 0;
    }
    if (part) {
      const [n, o] = ed.pointAt(div, pos);
      if (n.nodeType === 3) n.insertData(o, part);
      else {
        const t = document.createTextNode(part);
        const rr = document.createRange();
        rr.setStart(n, o);
        rr.insertNode(t);
      }
      pos += part.length;
    }
  });
  for (const d of [A, div]) {
    if (!d.parentNode) continue;
    for (const el of [...d.querySelectorAll("*")]) {
      if (el.tagName !== "IMG" && el.tagName !== "BR" && !el.textContent && !el.querySelector("img")) el.remove();
    }
    if (!ed.lineText(d)) { if (!d.querySelector("br")) d.appendChild(document.createElement("br")); }
    else for (const br of d.querySelectorAll("br")) br.remove();
  }
  return { line: page.children.length ? [...page.children].indexOf(div) : 0, pos };
}

function readOnlyHere() {
  if (!A.note || !A.note.readOnly) return false;
  toast(`Read-only: “${A.note.title()}” has ${A.note.readOnly.join(", ")}. Edit it in Ross Writer.`);
  return true;
}

function replaceOne() {
  if (readOnlyHere()) return;
  const ms = findAll();
  if (findCur < 0 || !ms[findCur]) { findGo(false); return; }
  const m = ms[findCur];
  const back = document.activeElement;
  const text = codes(FB.repl.value);
  let after;
  if (m.a.line === m.b.line && !text.includes("\n")) {
    selectMatch(m);
    page.focus();
    document.execCommand("insertText", false, text);   // keeps the words' formatting; Undo as usual
    after = m.start + text.length;
    afterEdit();
  } else {
    const before = page.innerHTML;
    replaceRange(m, text);
    ed.tidy(page);
    replaceUndo = { page, before, after: page.innerHTML };
    ed.relayout(page);
    changed();
    after = m.start + text.length;
  }
  // the next one: the first match after the replaced words
  const ms2 = findAll();
  findCur = ms2.length ? ms2.findIndex((x) => x.start >= after) : -1;
  if (findCur < 0 && ms2.length) findCur = 0;
  findMark(ms2);
  if (findCur >= 0) showMatch(ms2[findCur]);
  if (back && back !== page && back.focus) back.focus();
}

function replaceAll() {
  if (readOnlyHere()) return 0;
  const ms = findAll();
  if (!ms.length) return 0;
  const before = page.innerHTML;
  const text = codes(FB.repl.value);
  for (const m of [...ms].reverse()) replaceRange(m, text);   // from the end, so the places before stay right
  ed.tidy(page);
  replaceUndo = { page, before, after: page.innerHTML };
  ed.relayout(page);
  changed();
  findCur = -1;
  findRefresh();
  FB.count.textContent = `Replaced ${ms.length}`;
  toast(`Replaced ${ms.length}`);
  return ms.length;
}

// Undo straight after Replace All: everything back as it was
function undoReplaceAll() {
  if (!replaceUndo || replaceUndo.page !== page || page.innerHTML !== replaceUndo.after) { replaceUndo = null; return false; }
  page.innerHTML = replaceUndo.before;
  replaceUndo = null;
  ed.relayout(page);
  changed();
  findRefresh();
  return true;
}

$("find-prev").onclick = () => findGo(true);
$("find-next").onclick = () => findGo(false);
$("find-one").onclick = replaceOne;
$("find-all").onclick = replaceAll;
$("find-close").onclick = closeFind;
for (const id of ["find-prev", "find-next", "find-one", "find-all", "find-close"]) $(id).addEventListener("mousedown", (e) => e.preventDefault());
FB.text.addEventListener("input", () => findRefresh(true));
FB.case.addEventListener("change", () => findRefresh());
FB.whole.addEventListener("change", () => findRefresh());
FB.text.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); findGo(e.shiftKey); } });
FB.repl.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); replaceOne(); } });
let findTimer = 0;
for (const p of P) p.page.addEventListener("input", () => { clearTimeout(findTimer); findTimer = setTimeout(() => findRefresh(), 250); });


// ================================================================== 1.8.0
// ------------------------------------------------------------------ the word count, lower right
// The note (or the selection), and in a Ross Writer project its chapter and the whole project. Click it for more.
const wcCache = new WeakMap();   // note -> [text, words] (the notes not on screen are counted once, until they change)
function wordsOfNote(n) {
  if (n.raw && n.raw.pdf) return 0;     // (a research PDF: no words of the project's)
  for (const p of P) if (p.note === n) return wordsIn(pageWords(p.page));
  const t = n.text || "";
  const had = wcCache.get(n);
  if (had && had[0] === t) return had[1];
  const plain = md.finalLines(md.parse(t)).map((ln) => ln.runs.map((r) => (r.img ? "" : r.t)).join("")).join("\n").split(md.OBJ).join("").replace(/\uE000[fe]-?\d+\uE001/g, "");
  const w = wordsIn(plain);
  wcCache.set(n, [t, w]);
  return w;
}
const fmt = (k) => k.toLocaleString("en");
function cornerFigures() {
  const p = A, n = p.note;
  if (!n) return null;
  const text = pageWords(p.page);
  const words = wordsIn(text);
  const out = { note: n, words, chars: text.replace(/\n/g, "").length, charsNoSpaces: text.replace(/\s/g, "").length,
    paras: [...p.page.children].filter((d) => ed.lineText(d).trim()).length, sel: null };
  const sel = window.getSelection();
  if (sel.rangeCount && !sel.isCollapsed && p.page.contains(sel.anchorNode)) {
    const t = sel.toString().split(md.OBJ).join("").split("​").join("");
    if (t.trim()) out.sel = wordsIn(t);
  }
  if (S.store && S.store.isProject && !S.store.isDoc) {
    const anc = n.ancestors();
    const top = anc.length ? anc[anc.length - 1] : n;
    if (top !== n || n.children.length) { out.chapter = top; out.chapterWords = [top, ...top.walk()].reduce((s, x) => s + wordsOfNote(x), 0); }
    out.project = S.store.all().reduce((s, x) => s + wordsOfNote(x), 0);
  } else if (n.children.length) out.branch = [n, ...n.walk()].reduce((s, x) => s + wordsOfNote(x), 0);
  return out;
}
function updateCorner() {
  const el = $("wc");
  const f = cornerFigures();
  if (!f) { el.textContent = ""; return; }
  el.textContent = "";
  const main = document.createElement("b");
  main.textContent = f.sel != null ? `${fmt(f.sel)} of ${fmt(f.words)} words` : `${fmt(f.words)} word${f.words === 1 ? "" : "s"}`;
  el.appendChild(main);
  const more = [];
  if (f.chapter && f.chapter !== f.note) more.push(`chapter ${fmt(f.chapterWords)}`);
  if (f.project != null) more.push(`project ${fmt(f.project)}`);
  if (f.branch != null) more.push(`with the notes under it ${fmt(f.branch)}`);
  if (more.length) {
    const m = document.createElement("span");
    m.className = "more";
    m.textContent = "  ·  " + more.join("  ·  ");
    el.appendChild(m);
  }
}
$("wc").onclick = () => {
  const f = cornerFigures();
  if (!f) return;
  const rows = [[`“${f.note.title()}”`, ""], ["Words", fmt(f.words)], ["Characters", fmt(f.chars)],
    ["Characters (no spaces)", fmt(f.charsNoSpaces)], ["Paragraphs", fmt(f.paras)]];
  if (f.sel != null) rows.push(["Selected", fmt(f.sel) + " words"]);
  if (f.branch != null) rows.push(["With the notes under it", fmt(f.branch) + " words"]);
  if (f.chapter && f.chapter !== f.note) rows.push([`The chapter, “${f.chapter.title()}”`, fmt(f.chapterWords) + " words"]);
  if (f.project != null) rows.push([`The project, “${S.store.label}”`, fmt(f.project) + " words"]);
  dialog("Word Count", rows.map(([a, b]) => (b ? `${a}: ${b}` : a)).join("\n"));
};
document.addEventListener("selectionchange", () => wordsSoon());

// ------------------------------------------------------------------ right-click in a page
// Spelling suggestions (on a misspelt word), Cut, Copy, Paste, and Comment… (in Word documents and scenes)
let lastPointer = "mouse", lastPointerAt = 0;
document.addEventListener("pointerdown", (e) => { lastPointer = e.pointerType || "mouse"; lastPointerAt = Date.now(); }, true);

function caretAtPoint(x, y) {
  const pos = document.caretPositionFromPoint ? document.caretPositionFromPoint(x, y) : null;
  if (pos) return { node: pos.offsetNode, off: pos.offset };
  const cr = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
  return cr ? { node: cr.startContainer, off: cr.startOffset } : null;
}

async function pasteFromClipboard(plain) {
  // (RossDraft 1.11.0) plain: true (Plain Text), false (as Ctrl+V does), or a mode ("keep", "match", "plain")
  const mode = plain === true ? "plain" : typeof plain === "string" ? plain : ED.project ? pasteMode() : "match";
  plain = mode === "plain";
  let html = "", text = "";
  try {
    if (!plain && navigator.clipboard.read) {
      for (const item of await navigator.clipboard.read()) {
        if (item.types.includes("text/html")) html = await (await item.getType("text/html")).text();
        if (item.types.includes("text/plain")) text = await (await item.getType("text/plain")).text();
      }
    } else text = await navigator.clipboard.readText();
  } catch (e) { toast("The browser didn't allow pasting from here: use Ctrl+V" + (plain ? " (or Ctrl+Alt+Shift+V)" : "") + "."); return; }
  if (readOnlyHere()) return;
  if (plain && !ED.project) { if (text) { insertText(text.replace(/\r?\n/g, " ")); afterEdit(); } return; }
  if (plain && cellOfSel()) { if (text) { insertText(text.replace(/\r?\n/g, " ")); afterEdit(); } return; }
  const got = pastedLines(mode, html, text);
  if (got.lines.length) pasteLines(got.lines, got.plain);
}

function pageMenu(e, p) {
  e.preventDefault();
  if (A !== p) setActive(p);
  const sel = window.getSelection();
  // (1.15.1) a finger: the words the tablet chose are left as they are (the finger's point is often a line below
  // them: moving the caret there made a selection spill into the next lines), and the menu goes clear of them
  const touch = (e.pointerType === "touch") || (lastPointer === "touch" && Date.now() - lastPointerAt < 3000);
  const r0 = touch && sel.rangeCount && p.page.contains(sel.anchorNode) ? sel.getRangeAt(0) : null;
  const at = r0 ? { node: r0.startContainer, off: r0.startOffset } : caretAtPoint(e.clientX, e.clientY);
  let inSel = !!r0;
  if (!inSel && sel.rangeCount && !sel.isCollapsed && at) { try { inSel = sel.getRangeAt(0).isPointInRange(at.node, at.off); } catch (err) { inSel = false; } }
  if (!inSel && at && p.page.contains(at.node)) {
    const r = document.createRange();
    r.setStart(at.node, at.off);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }
  const items = [];
  if (spellMode() === "ross" && spell.ready() && at && at.node.nodeType === 3) {
    const r = misspeltAt(at.node, at.off);
    if (r) {
      const word = r.toString();
      const sug = spell.suggest(word, 6, dictAt(r.startContainer, p));
      for (const x of sug) items.push({ label: x, fn: () => replaceWord(r, x) });
      if (!sug.length) items.push({ label: "(no suggestions)", fn: () => {}, off: true });
      items.push({ label: "Add to Dictionary", fn: () => { spell.addOwn(word); saveDictionary(); spellSoon(0); toast(`“${word}” is in your dictionary.`); } });
      items.push({ label: "Ignore", fn: () => { spell.ignore(word); spellSoon(0); } });
      items.push("-");
    }
  }
  const has = !window.getSelection().isCollapsed;
  const ro = !!(p.note && p.note.readOnly);
  items.push({ label: "Cut", keys: "Ctrl+X", off: !has || ro, fn: () => { document.execCommand("cut"); afterEdit(); } });
  items.push({ label: "Copy", keys: "Ctrl+C", off: !has, fn: () => document.execCommand("copy") });
  items.push({ label: "Paste", keys: "Ctrl+V", off: ro, fn: () => pasteFromClipboard(false) });
  if (ED.project) {
    items.push({ label: "Paste Special", sub: pasteSpecialItems(ro) });
    items.push({ label: "Copy Formatting", keys: "Ctrl+Shift+C", fn: copyFormat });
    items.push({ label: "Paste Formatting", keys: "Ctrl+Shift+V", off: ro || !copiedFormat, fn: pasteFormat });
    items.push({ label: "Link…", keys: "Ctrl+Alt+K", off: ro, fn: linkDialog });
    // (1.15.0) the word's synonyms, straight from here
    const tw = thesaurusWord();
    if (tw && tw.word && !/\s/.test(tw.word)) {
      const got = spell.thesaurusReady() ? spell.lookUp(tw.word) : null;
      const syns = got ? [...new Set(got.meanings.flatMap((m) => m.words.concat(m.similar)))].slice(0, 8) : [];
      const en = dictAt(tw.range.startContainer, p) === "en-GB";
      items.push({ label: "Synonyms", sub: [...syns.map((x) => { const y = en ? spell.british(x) : x; return { label: y, off: ro, fn: () => thesaurusReplace(tw.range, tw.word, y) }; }),
        ...(syns.length ? ["-"] : got ? [{ label: "(none found)", off: true, fn: () => {} }, "-"] : []),
        { label: "Thesaurus…", keys: "Shift+F7", fn: () => thesaurus() }] });
    }
    const w = wordsToSearch();
    if (w) items.push({ label: `Search Google for “${w.length > 24 ? w.slice(0, 23) + "…" : w}”`, fn: () => searchWeb("web") });
  } else items.push({ label: "Paste as Plain Text", keys: "Ctrl+Alt+Shift+V", off: ro, fn: () => pasteFromClipboard(true) });
  items.push("-");
  const canComment = !!(S.store && S.store.isProject && p.note && p.note.comments);
  items.push({ label: "Comment…", keys: "Ctrl+Alt+M", off: !canComment, fn: addComment });
  items.push({ label: "Highlight", keys: "Ctrl+Shift+H", off: (ro && !bookOn()) || !has, fn: COMMANDS.highlight });
  if (bookOn()) {
    // (1.10.0) a book being read: its own highlights, comments and bookmarks
    items.push({ label: "Highlight Colour", sub: [...HL_COLOURS.map(([l, c]) => ({ label: l, fn: () => bookHighlight(c), off: !has })), "-",
      { label: "No Highlight", fn: () => bookHighlight(null), off: !has }] });
    items.push({ label: "Bookmark…", keys: "Ctrl+Shift+F5", fn: insertBookmark });
  }
  if (ED.project) items.push({ label: "Bullets and Numbering", off: ro || !!cellOfSel(), sub: listItems() });
  if (ED.project) items.push({ label: "Table", sub: tableItems() });
  // 1.9.1: the split, straight from here
  const sp = S.settings.split;
  items.push("-");
  items.push({ label: "Split Side by Side", on: sp === "h", keys: "Ctrl+\\", fn: () => setSplit("h") });
  items.push({ label: "Split Top and Bottom", on: sp === "v", keys: "Ctrl+Shift+\\", fn: () => setSplit("v") });
  if (sp) {
    items.push({ label: "One Note Only", fn: () => setSplit("") });
    items.push({ label: "Switch Pane", keys: "Shift+F6", fn: switchPane });
  }
  showMenu({ getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY, 0, 0) }, items);
  if (r0) { menuClearOf(r0.getBoundingClientRect()); TM.at = Date.now(); TM.range = r0.cloneRange(); }
}

// ------------------------------------------------------------------ page view (Ross Writer's Ctrl+Shift+L)
function togglePageView() {
  S.settings.pageView = !S.settings.pageView;
  saveSettings();
  document.body.classList.toggle("pageview", !!S.settings.pageView);
  applyPageWidth();
  pageEndsSoon();
  toast(S.settings.pageView ? (ED.project ? "Page view: the page's own width, where each page ends marked" : "Page view: a page-wide column") : "The page fills the width", 1500);
}
document.body.classList.toggle("pageview", !!S.settings.pageView);

// RossDraft 1.7.0: Two Pages Side by Side (View; Ctrl+Alt+P), for the tablet held sideways: the text flows down a
// left page and a right page, the next two to the right; Page Down / Page Up turn two pages. Still a page to type
// in. Ctrl+Shift+L (or again) back to one.
function toggleSpread() {
  S.settings.spread = !S.settings.spread;
  if (S.settings.spread) S.settings.pageView = true;
  saveSettings();
  applySpread();
  toast(S.settings.spread ? "Two pages side by side: Page Down / Page Up turn them" : "One page", 1800);
}
function applySpread() {
  const on = !!(ED.project && S.settings.spread);
  document.body.classList.toggle("spread", on);
  document.body.classList.toggle("pageview", !!S.settings.pageView || on);
  sizeSpread();
  if (typeof applyPageWidth === "function") { applyPageWidth(); pageEndsSoon(); }
}
function sizeSpread() {
  if (!document.body.classList.contains("spread")) return;
  for (const q of P) {
    const sc = q.page.closest(".scroller");
    if (!sc || !sc.clientHeight) continue;
    q.page.style.setProperty("--spread-h", Math.max(200, sc.clientHeight - 48) + "px");
    q.page.style.setProperty("--spread-w", Math.max(300, sc.clientWidth - 48) + "px");
  }
}
window.addEventListener("resize", () => sizeSpread());
document.addEventListener("keydown", (e) => {
  if (!document.body.classList.contains("spread") || (e.key !== "PageDown" && e.key !== "PageUp") || e.ctrlKey || e.altKey) return;
  const sc = A.page.closest(".scroller");
  if (!sc) return;
  e.preventDefault();
  sc.scrollBy({ left: (e.key === "PageDown" ? 1 : -1) * (sc.clientWidth - 24), behavior: "smooth" });
}, true);
if (ED.project) setTimeout(applySpread, 0);

function switchPane() {
  if (!S.settings.split) { toast("One pane only: Ctrl+\\ or F6 splits the view."); return; }
  const q = P.find((x) => x !== A && !x.el.hidden);
  if (q) { setActive(q); q.page.focus(); }
}

// ---- (RossDraft 1.15.0) the thesaurus (Review ▸ Thesaurus…, Shift+F7): the word at the caret (or the words
// chosen), its meanings and their words; a word chosen replaces it (Replace, or a double-click); a word looked up
// in its turn (a click), Back to the one before
function thesaurusWord() {
  const sel = window.getSelection();
  if (!sel.rangeCount || !A.page.contains(sel.anchorNode)) return null;
  const r = sel.getRangeAt(0);
  if (!r.collapsed) { const w = r.toString().trim(); return w && w.length < 60 ? { word: w, range: r.cloneRange() } : null; }
  const n = r.startContainer;
  if (n.nodeType !== 3) return null;
  const t = n.data;
  let a = r.startOffset, b = r.startOffset;
  const isL = (c) => /[\p{L}\p{M}'’-]/u.test(c);
  while (a > 0 && isL(t[a - 1])) a--;
  while (b < t.length && isL(t[b])) b++;
  while (a < b && /['’-]/.test(t[a])) a++;
  while (b > a && /['’-]/.test(t[b - 1])) b--;
  if (a === b) return null;
  const rr = document.createRange();
  rr.setStart(n, a); rr.setEnd(n, b);
  return { word: t.slice(a, b), range: rr };
}
function thesaurusReplace(range, was, word) {
  if (!range || (A.note && A.note.readOnly)) return;
  // its capitals as the word it replaces
  let w = word;
  if (was && was === was.toUpperCase() && was.length > 1) w = w.toUpperCase();
  else if (was && /^\p{Lu}/u.test(was)) w = w[0].toUpperCase() + w.slice(1);
  A.page.focus();
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  document.execCommand("insertText", false, w);
  spellSoon(0);
}
async function thesaurus(word0) {
  const tw = word0 ? null : thesaurusWord();
  const start = word0 || (tw && tw.word) || "";
  if (!spell.thesaurusReady()) {
    try { await busy("Loading the thesaurus…", () => spell.loadThesaurus(), { after: 300 }); }
    catch (e) { toast("The thesaurus couldn't be loaded: " + (e.message || e)); return; }
  }
  const en = tw ? dictAt(tw.range.startContainer) === "en-GB" : spell.dictFor(docLangTag()) === "en-GB";
  const canReplace = !!tw && !(A.note && A.note.readOnly);
  const box = document.createElement("div");
  box.className = "thform";
  box.innerHTML = '<div class="throw"><button type="button" class="th-back" title="Back" disabled>←</button>' +
    '<input type="search" class="th-word" spellcheck="false" placeholder="A word to look up"><button type="button" class="th-look">Look Up</button></div>' +
    '<div class="th-list" tabindex="-1"></div>' +
    (canReplace ? `<div class="thhint">Choose a word, then Replace (or double-click it) to put it in place of “${escapeHtml(tw.word)}”. A chosen word goes in the box above: Look Up to see its own.</div>` : "");
  const inp = box.querySelector(".th-word"), list = box.querySelector(".th-list"), back = box.querySelector(".th-back");
  const hist = [];
  let chosen = null;
  const show = (w, push = true) => {
    if (push && inp.dataset.cur) hist.push(inp.dataset.cur);
    back.disabled = !hist.length;
    inp.value = w; inp.dataset.cur = w;
    list.textContent = "";
    const got = spell.lookUp(w);
    if (!got || !got.meanings.length) {
      const p = document.createElement("p");
      p.className = "thnone";
      p.textContent = w ? `No words found for “${w}”.` : "";
      list.appendChild(p);
      return;
    }
    if (got.found && got.found.toLowerCase() !== w.toLowerCase()) {
      const p = document.createElement("p"); p.className = "thform-of"; p.textContent = `Words for “${got.found}”:`; list.appendChild(p);
    }
    for (const m of got.meanings) {
      const sec = document.createElement("div");
      sec.className = "thm";
      const h = document.createElement("div");
      h.className = "thpos";
      h.textContent = m.pos;
      sec.appendChild(h);
      const row = (label, ws) => {
        if (!ws.length) return;
        const r = document.createElement("div");
        r.className = "thws";
        if (label) { const l = document.createElement("span"); l.className = "thlab"; l.textContent = label; r.appendChild(l); }
        const seen = new Set([w.toLowerCase(), (got.found || "").toLowerCase()]);
        for (const x0 of ws) {
          const x = en ? spell.british(x0) : x0;
          if (seen.has(x.toLowerCase())) continue;          // (the word itself, or the same once made British)
          seen.add(x.toLowerCase());
          const b = document.createElement("button");
          b.type = "button";
          b.className = "thw";
          b.textContent = x;
          b.onclick = () => { for (const o of list.querySelectorAll(".thw.on")) o.classList.remove("on"); b.classList.add("on"); chosen = x; inp.value = x; };
          b.ondblclick = () => { chosen = x; if (canReplace) { const ok = $("dialog").querySelector(".extra.main"); if (ok) ok.click(); } else show(x); };
          r.appendChild(b);
        }
        sec.appendChild(r);
      };
      row("", m.words);
      row("similar", m.similar);
      row("broader", m.broader);
      row("related", m.related);
      row("opposite", m.opposite);
      list.appendChild(sec);
    }
  };
  box.querySelector(".th-look").onclick = () => { const w = inp.value.trim(); if (w) { chosen = null; show(w); } };
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); const w = inp.value.trim(); if (w) show(w); } });
  back.onclick = () => { if (hist.length) show(hist.pop(), false); };
  setTimeout(() => { show(start, false); (start ? list : inp).focus(); }, 0);
  const v = await ask("Thesaurus", box, canReplace ? [["Replace", "replace", true]] : []);
  if (v === "replace" && chosen && canReplace) thesaurusReplace(tw.range, tw.word, chosen);
}

// ---- (RossDraft 1.15.0) spelling in other languages: the language everything here is in (Review ▸ Language…:
// for this project or folder of notes; a Word file's own language if it has one), and words marked as in another
// (a span data-rd="lang:fr-FR"; "zxx": not checked), each checked with its own list
const projKey = () => (S.store && (S.store.label || S.store.name)) || "notes";
function docLangTag(p = A) {
  const s = S.settings.proof || {};
  return s[projKey()] || (p.note && p.note.lang) || "en-GB";
}
function langTagAt(node, p = A) {
  const el = node && (node.nodeType === 3 ? node.parentElement : node);
  const m = el && el.closest && el.closest('[data-rd^="lang:"]');
  if (m && (!p || p.page.contains(m))) return m.dataset.rd.slice(5);
  return docLangTag(p);
}
function dictAt(node, p) {
  if (!p) p = P.find((q) => q.page.contains(node)) || A;
  return spell.dictFor(langTagAt(node, p));
}
const wantingDict = new Set();
function wantDict(code) {
  if (spell.ready(code) || wantingDict.has(code)) return;
  wantingDict.add(code);
  busy(`Loading the ${spell.langName(code)} dictionary…`, () => spell.load(undefined, code), { after: 800, quiet: true })
    .then(() => spellSoon(0))
    .catch((e) => toast(`The ${spell.langName(code)} dictionary couldn't be loaded: ` + (e.message || e)))
    .finally(() => wantingDict.delete(code));
}
// the language tag Word uses for each list
const WORD_TAG = { "en-GB": "en-GB", "en-US": "en-US", fr: "fr-FR", es: "es-ES", de: "de-DE", "pt-BR": "pt-BR", it: "it-IT", nl: "nl-NL" };
async function languageDialog() {
  const sel = window.getSelection();
  const chosen = sel.rangeCount && !sel.isCollapsed && A.page.contains(sel.anchorNode);
  const here = sel.rangeCount ? langTagAt(sel.getRangeAt(0).startContainer) : docLangTag();
  const box = document.createElement("div");
  box.className = "cform langform";
  const opts = spell.LANGS.map(([c, name]) => `<option value="${WORD_TAG[c]}">${name}</option>`).join("") +
    '<option value="zxx">Not checked (names, made-up words)</option>';
  box.innerHTML = (chosen ? '<p>The words you’ve chosen are in:</p>' : '<p>Everything in this ' + (S.store && S.store.isProject ? "project" : "folder") + ' is in:</p>') +
    `<label><select class="lg-pick">${opts}</select></label>` +
    (chosen ? `<p class="lghint">Everything else here: ${spell.langName(docLangTag())} (choose no words first to change that).</p>`
      : `<p class="lghint">To mark some words as in another language (a line of French, a name not to check), choose them first.</p>`);
  const pick = box.querySelector(".lg-pick");
  const cur = spell.dictFor(here);
  pick.value = here.toLowerCase() === "zxx" ? "zxx" : (WORD_TAG[cur] || "en-GB");
  const buttons = chosen ? [["Mark the Words", "mark", true], ["As Everything Else", "clear"]] : [["OK", "all", true]];
  const v = await ask("Language", box, buttons);
  if (!v) return;
  const tag = pick.value;
  if (v === "all") {
    S.settings.proof = { ...(S.settings.proof || {}), [projKey()]: tag };
    saveSettings();
    toast(`Spelling checked in ${spell.langName(tag)}`, 1800);
  } else {
    page.focus();
    if (!setWordsLook("lang:", v === "clear" || tag.toLowerCase() === docLangTag().toLowerCase() ? null : tag)) return;
    toast(v === "clear" ? "Those words: as everything else" : `Those words: ${spell.langName(tag)}`, 1800);
  }
  const code = spell.dictFor(tag);
  if (code && !spell.ready(code)) wantDict(code);
  spellSoon(0);
  langStatus();
}
// the language at the caret, in the status bar (a tap: Language…)
function langStatus() {
  const b = $("langbtn");
  if (!b) return;
  const on = ED.project && spellMode() === "ross" && !!A.note;
  b.hidden = !on;
  if (!on) return;
  const sel = window.getSelection();
  const node = sel.rangeCount && A.page.contains(sel.anchorNode) ? sel.anchorNode : null;
  const t = node ? langTagAt(node) : docLangTag();
  b.textContent = spell.langName(t);
}
document.addEventListener("selectionchange", () => { clearTimeout(langStatus.t); langStatus.t = setTimeout(langStatus, 200); });
$("langbtn") && $("langbtn").addEventListener("click", languageDialog);

// (1.15.0) how much of the page shows through the menus (100: none)
const MENU_SEE = [[100, "Solid"], [85, "A Little"], [70, "Halfway"], [55, "A Lot"], [40, "Mostly Clear"]];
function setMenuSee(v) {
  S.settings.menuSee = v;
  saveSettings();
  applyMenuSee();
  toast("Menus: " + MENU_SEE.find((m) => m[0] === v)[1].toLowerCase() + (v === 100 ? "" : " see-through"), 1500);
}
function applyMenuSee() { document.documentElement.style.setProperty("--menu-a", (S.settings.menuSee ?? 70) + "%"); }

function toggleSpelling() {
  S.settings.spell = spellMode() === "ross" ? "off" : "ross";
  saveSettings();
  applySpellMode();
  toast(spellMode() === "ross" ? "Spelling is checked" : "Spelling isn't checked", 1500);
}

function setSpacingTo(v) {
  S.settings.spacing = v;
  saveSettings();
  applyLook();
  toast("Line spacing " + (SPACINGS.find((x) => x[1] === v) || [v])[0], 1200);
}

// ------------------------------------------------------------------ Go To (Ctrl+G, F5): a note or a heading
function goTo() {
  const box = document.createElement("div");
  box.className = "goto";
  const inp = document.createElement("input");
  inp.type = "search";
  inp.className = "wide";
  inp.placeholder = S.store && S.store.isProject ? "A scene, a chapter or a heading…" : "A note or a heading…";
  const list = document.createElement("div");
  list.className = "golist";
  box.append(inp, list);
  const heads = [...page.children].filter((d) => /^h[1-6]$/.test(d.dataset.kind || "") && ed.lineText(d).split(md.OBJ).join("").trim());
  const all = [
    ...heads.map((d) => ({ label: "§ " + ed.lineText(d).split(md.OBJ).join("").trim(), hint: "heading in this note", go: () => {
      const sc = d.closest(".scroller"); sc.scrollTop += d.getBoundingClientRect().top - sc.getBoundingClientRect().top - 12;
      ed.setCaret(page, { a: { line: [...page.children].indexOf(d), pos: 0 }, b: { line: [...page.children].indexOf(d), pos: 0 } }); page.focus(); } })),
    ...(S.store ? S.store.all() : []).map((n) => ({ label: n.title(), hint: n.ancestors().reverse().map((a) => a.title()).join(" › "), go: () => openNote(n) })),
  ];
  // RossDraft 1.7.0: the project's bookmarks too (Word's own, in the scenes' files), found as the list shows
  if ((ED.project || bookOn()) && S.store && typeof S.store.bookmarks === "function") {
    (async () => {
      const st = S.store;
      await new Promise((ok) => setTimeout(ok, 0));          // (the list is on the screen by then)
      for (const n of st.all()) {
        if (!box.isConnected) return;
        if (n.raw && n.raw.pdf) continue;
        for (const bm of await st.bookmarks(n)) {
          all.unshift({ label: "🔖 " + bm.name, hint: "bookmark in " + n.title(), go: () => goToBookmark(n, bm) });
        }
        if (box.isConnected) fill();
      }
    })();
  }
  let shown = [];
  const fill = () => {
    const q = inp.value.trim().toLowerCase();
    shown = (q ? all.filter((x) => x.label.toLowerCase().includes(q)) : all).slice(0, 60);
    list.textContent = "";
    shown.forEach((x, k) => {
      const b = document.createElement("button");
      b.className = "goitem" + (k ? "" : " cur");
      b.innerHTML = "<span></span><small></small>";
      b.firstChild.textContent = x.label;
      b.lastChild.textContent = x.hint;
      b.onclick = () => { $("dialog-close").click(); x.go(); };
      list.appendChild(b);
    });
  };
  inp.addEventListener("input", fill);
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && shown[0]) { e.preventDefault(); $("dialog-close").click(); shown[0].go(); }
  });
  fill();
  ask("Go To", box, []);
  inp.focus();          // at once: what you type straight after Ctrl+G goes here, not into the note
}

// ------------------------------------------------------------------ Recent (Ctrl+Shift+O)
function rememberRecent(n) {
  const s = S.settings;
  const place = placeId(S.store);
  s.recent = [{ place, key: n.key(), title: n.title() }, ...(s.recent || []).filter((r) => !(r.place === place && r.key === n.key()))].slice(0, 20);
}
function showRecent() {
  const s = S.settings;
  const place = S.store ? placeId(S.store) : "";
  const here = (s.recent || []).filter((r) => r.place === place).map((r) => ({ r, n: S.store.find(r.key) })).filter((x) => x.n);
  const box = document.createElement("div");
  box.className = "goto";
  const list = document.createElement("div");
  list.className = "golist";
  box.appendChild(list);
  const add = (label, hint, fn) => {
    const b = document.createElement("button");
    b.className = "goitem";
    b.innerHTML = "<span></span><small></small>";
    b.firstChild.textContent = label;
    b.lastChild.textContent = hint;
    b.onclick = () => { $("dialog-close").click(); fn(); };
    list.appendChild(b);
  };
  for (const { n } of here.slice(0, 15)) if (n !== S.note) add(n.title(), n.ancestors().reverse().map((a) => a.title()).join(" › "), () => openNote(n));
  if (s.lastProject && !(S.store && S.store.isProject && !S.store.isDoc && S.store.fileName === s.lastProject.file)) add(`Reopen “${s.lastProject.name}”`, "Ross Writer project", reopenProject);
  if (s.lastDoc && !(S.store && S.store.isDoc)) add(`Reopen “${s.lastDoc.name}”`, "document", reopenDoc);
  if (S.store && (S.store.isProject || S.store.isDoc)) add("My Notes", "RossNotes", backToNotes);
  if (!list.children.length) { toast("Nothing recent yet."); return; }
  ask("Recent", box, []);
  const first = list.querySelector("button");
  if (first) first.focus();
  list.addEventListener("keydown", (e) => {
    const bs = [...list.querySelectorAll("button")];
    const k = bs.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && k < bs.length - 1) { e.preventDefault(); bs[k + 1].focus(); }
    if (e.key === "ArrowUp" && k > 0) { e.preventDefault(); bs[k - 1].focus(); }
  });
}

// ------------------------------------------------------------------ Find in every note, or the whole project
// List All: every match, with its words around it, in the Results panel; click one to go there.
// Replace All with "All notes" / "Whole project": every note or scene with a match is first copied (a
// snapshot: .snapshots in RossNotes; Snapshots in a project), then changed and saved; read-only scenes are left.
FB.scope = $("find-scope");
function scopeAll() { return FB.scope.value === "all" && S.store && !S.store.isDoc; }
function fitScope() {
  const o = FB.scope.querySelector('option[value="all"]');
  o.textContent = S.store && S.store.isProject && !S.store.isDoc ? "Whole project" : "All notes";
  o.disabled = !!(S.store && S.store.isDoc);
  if (o.disabled) FB.scope.value = "note";
}

const plainLine = (ln) => ln.runs.map((r) => (r.img ? md.OBJ : r.t || "")).join("");

// the matches in a note's text: [{line, a, b, before, hit, after}]
function noteMatches(text, re) {
  const out = [];
  const lines = md.parse(text || "");
  const plain = lines.map(plainLine);
  const whole = plain.join("\n");
  const starts = [];
  let at = 0;
  for (const t of plain) { starts.push(at); at += t.length + 1; }
  re.lastIndex = 0;
  let m;
  while ((m = re.exec(whole))) {
    if (!m[0].length) { re.lastIndex++; continue; }
    let i = 0;
    while (i + 1 < starts.length && starts[i + 1] <= m.index) i++;
    // the words around it, from its own line (as Ross Writer's Search Results show them)
    const ls = starts[i], le = ls + plain[i].length;
    const s0 = Math.max(ls, m.index - 60), e0 = Math.min(le, m.index + m[0].length + 60);
    const clean = (t) => t.split(md.OBJ).join("");
    out.push({ line: i, start: m.index, end: m.index + m[0].length,
      before: (s0 > ls ? "…" : "") + clean(whole.slice(s0, m.index)),
      hit: m[0].replace(/\n/g, " ¶ "),
      after: clean(whole.slice(m.index + m[0].length, Math.max(e0, m.index + m[0].length))) + (e0 < le ? "…" : "") });
  }
  return out;
}

async function listAll(fromPane) {
  if (!fromPane && $("findbar").hidden) openFind(false);
  const re = findRegex();
  if (!re) { (fromPane && SRP.input ? SRP.input : FB.text).focus(); return; }
  await flushSave();
  const notes = scopeAll() ? S.store.all() : (S.note ? [S.note] : []);
  const res = [];
  let total = 0;
  for (const n of notes) {
    const text = n === S.note ? md.serialize(ed.readLines(page), { dir: n.folderParts() }) : n.text;
    const ms = noteMatches(text, re);
    if (ms.length) { res.push({ n, ms }); total += ms.length; }
  }
  showResults(res, total, notes.length);
  return total;
}

function showResults(res, total, of) {
  const inPane = resultsInPane();
  const el = $("results");
  if (inPane) el.hidden = true;
  (inPane ? SRP.title : el.querySelector(".rtitle")).textContent = total
    ? `“${FB.text.value}”: ${fmt(total)} in ${res.length} ${S.store.isProject && !S.store.isDoc ? "entr" + (res.length === 1 ? "y" : "ies") : "note" + (res.length === 1 ? "" : "s")}`
    : `“${FB.text.value}”: not found` + (of > 1 ? ` in ${of} notes` : "");
  const list = inPane ? SRP.list : el.querySelector(".rlist");
  list.textContent = "";
  for (const { n, ms } of res) {
    const h = document.createElement("div");
    h.className = "rnote";
    h.textContent = [...n.ancestors().reverse().map((a) => a.title()), n.title()].join(" › ") + `  (${ms.length})`;
    if (n.readOnly) { const ro = document.createElement("span"); ro.className = "ro"; ro.textContent = "  read-only"; h.appendChild(ro); }
    list.appendChild(h);
    ms.forEach((m, k) => {
      const b = document.createElement("button");
      b.className = "ritem";
      const mk = document.createElement("mark");
      mk.textContent = m.hit;
      // in the narrow Search tab, a little of the words before, so the match itself shows
      const before = m.before.trimStart();
      b.append(inPane && before.length > 22 ? "…" + before.slice(-22).replace(/^\S*\s/, "") : before, mk, m.after.trimEnd());
      b.title = (m.before + m.hit + m.after).replace(/\s+/g, " ").trim();
      b.onclick = async () => {
        for (const x of list.querySelectorAll(".ritem.cur")) x.classList.remove("cur");
        b.classList.add("cur");
        if (S.note !== n) await openNote(n);
        const all = findAll();
        findCur = Math.min(k, all.length - 1);
        findMark(all);
        if (all[findCur]) { selectMatch(all[findCur]); page.focus(); }
      };
      list.appendChild(b);
    });
  }
  if (!inPane) el.hidden = false;
}
$("results").querySelector(".rclose").onclick = () => { $("results").hidden = true; };

// a match replaced in a note's lines (its formatting from the run it starts in)
function spliceRuns(runs, a, b, rep) {
  let pos = 0;
  const out = [];
  let placed = false;
  for (const r of runs) {
    const len = r.img ? 1 : (r.t || "").length;
    const s = pos, e = pos + len;
    pos = e;
    if (e <= a || s >= b || r.img) { if (!(r.img && s >= a && e <= b)) out.push(r); continue; }
    const keepBefore = (r.t || "").slice(0, Math.max(0, a - s));
    const keepAfter = (r.t || "").slice(Math.max(0, b - s));
    const nr = { ...r, t: keepBefore + (placed ? "" : rep) + keepAfter };
    placed = true;
    if (nr.t) out.push(nr);
  }
  return out;
}

function replaceInText(text, re, rep, dir) {
  const lines = md.parse(text || "");
  let count = 0;
  for (const ln of lines) {
    const plain = plainLine(ln);
    const hits = [];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(plain))) { if (!m[0].length) { re.lastIndex++; continue; } hits.push([m.index, m.index + m[0].length]); }
    for (const [a, b] of hits.reverse()) { ln.runs = spliceRuns(ln.runs, a, b, rep); count++; }
    if (hits.length && ln.code) ln.raw = plainLine(ln);
  }
  return [md.serialize(lines, { dir }), count];
}

const stamp = () => { const d = new Date(), z = (k) => String(k).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}`; };

// a copy of a note (or a scene's Word file) before it's changed by a Replace All across notes
async function snapshot(n, when) {
  try {
    if (S.store.isProject && !S.store.isDoc && n.raw && n.raw.file) {
      const parts = String(n.raw.file).split(/[\\\\/]+/).filter(Boolean);
      let d = S.store.handle;
      for (const x of parts.slice(0, -1)) d = await d.getDirectoryHandle(x);
      const bytes = await (await (await d.getFileHandle(parts[parts.length - 1])).getFile()).arrayBuffer();
      const snaps = await S.store.handle.getDirectoryHandle("Snapshots", { create: true });
      const w = await (await snaps.getFileHandle(`${rwSafe(n.title())} ${n.raw.id} ${when}.docx`, { create: true })).createWritable();
      await w.write(bytes);
      await w.close();
    } else if (S.store.handle) {
      const snaps = await S.store.handle.getDirectoryHandle(".snapshots", { create: true });
      const w = await (await snaps.getFileHandle(`${n.key().split("/").join(" › ")} ${when}.md`, { create: true })).createWritable();
      await w.write(n.text || "");
      await w.close();
    }
    return true;
  } catch (e) { return false; }
}

async function replaceEverywhere() {
  const re = findRegex();
  if (!re) return 0;
  const rep = codes(FB.repl.value);
  if (codes(FB.text.value).includes("\n") || rep.includes("\n")) {
    dialog("Replace All", "^p (a paragraph mark) can be replaced in one note at a time: choose “This note” for that.");
    return 0;
  }
  await flushSave();
  const all = S.store.all();
  const hits = [];
  for (const n of all) {
    const ms = noteMatches(n.text, re);
    if (ms.length) hits.push({ n, k: ms.length });
  }
  const ro = hits.filter((h) => h.n.readOnly);
  const todo = hits.filter((h) => !h.n.readOnly);
  const total = todo.reduce((s, h) => s + h.k, 0);
  const kind = S.store.isProject && !S.store.isDoc ? ["scene", "scenes", "the project's Snapshots folder"] : ["note", "notes", "the .snapshots folder in RossNotes"];
  if (!todo.length) {
    dialog("Replace All", ro.length ? `Found only in read-only ${kind[1]} (${ro.map((h) => h.n.title()).join(", ")}): nothing replaced.` : "Not found.");
    return 0;
  }
  const q = document.createElement("div");
  q.textContent = `Replace ${fmt(total)} × “${FB.text.value}” with “${FB.repl.value}” in ${todo.length} ${todo.length === 1 ? kind[0] : kind[1]}?\n\n` +
    `Undo can't take this back in one go, so each ${kind[0]} is first copied to ${kind[2]}.` +
    (ro.length ? `\n\nLeft as they are (read-only): ${ro.map((h) => h.n.title()).join(", ")}.` : "");
  q.style.whiteSpace = "pre-wrap";
  if (!await ask("Replace All", q, [["Replace All", "go", true]])) return 0;
  const when = stamp();
  let done = 0, changed = 0;
  await busy("Replacing…", (say) => queue(async () => {
    for (const { n } of todo) {
      await snapshot(n, when);
      const [text, k] = replaceInText(n.text, re, rep, n.folderParts());
      if (!k) continue;
      await S.store.write(n, text);
      changed++;
      done += k;
      say(`Replacing… ${changed} of ${todo.length}`);
      // a title that changed: the note's name too (as when you type it)
      if (!S.store.isProject) {
        const title = md.titleOf(text) || "Untitled";
        if (md.safeName(title) !== n.name) {
          const old = n.key();
          if (await S.store.rename(n, title)) rekey(old, n.key());
        }
      }
    }
  }), { after: 0 });
  for (const p of P) if (p.note && todo.some((h) => h.n === p.note)) refill(p);
  for (const p of P) if (p.note) S.settings[p.k ? "open2" : "open"] = p.note.key();
  saveSettings();
  renderTree();
  updateHead();
  findRefresh();
  FB.count.textContent = `Replaced ${fmt(done)}`;
  toast(`Replaced ${fmt(done)} in ${changed} ${changed === 1 ? kind[0] : kind[1]}. The ${kind[1]} as they were are in ${kind[2]}.`, 7000);
  if (!$("results").hidden) listAll();
  return done;
}

$("find-list").onclick = listAll;
$("find-list").addEventListener("mousedown", (e) => e.preventDefault());
FB.scope.addEventListener("change", () => { if (!$("results").hidden) listAll(); });
$("find-all").onclick = () => (scopeAll() ? replaceEverywhere() : replaceAll());

// ------------------------------------------------------------------ the pop-up note (Ctrl+Alt+I)
// A small notepad over whatever you're doing, for reminders and things to do. Plain words, kept as the note
// "Reminders" at the top of your RossNotes folder, so the laptop has it too.
// 1.9.21: pop-up drafts (Jacob: scenes that come to mind, drafted quickly). Each opening is a fresh draft, kept
// as a note in the folder "Reminders" in the working folder: the notes folder (a Reminders branch in the list), or
// the Ross Writer project's folder when one is open (as Ross Writer and the laptop's Ross Note keep them). The
// folder is made if it isn't there. A blank draft isn't kept. Drafts lists the earlier ones (newest first);
// Insert puts the draft at the cursor in the page.
const PN = { el: $("popnote"), ta: $("popnote").querySelector("textarea"), list: $("popnote").querySelector(".plist"),
  timer: 0, cur: null, R: null, range: null };

async function popPlace() {
  const st = S.store;
  if (st && st.isProject && !st.isDoc && !st.isScriv && !st.isEpub && st.handle && /\.rwproj$/i.test(st.fileName || "")) {
    if (!PN.R || PN.R.project !== st) {
      const d = await st.handle.getDirectoryHandle("Reminders", { create: true });
      const store = new Store(d);
      await store.scan();
      PN.R = { store, parent: store.root, project: st, where: "the project’s folder" };
    }
    return PN.R;
  }
  const home = S.notes || (st && !st.isProject ? st : null);
  if (!home) return null;
  let parent = home.find("Reminders");
  if (!parent) {
    parent = await home.addNote(home.root, home.root.children.length, "Reminders", "Reminders\n");
    await home.writeOrder(home.root);
    if (S.store === home) renderTree();
  }
  PN.R = { store: home, parent, project: null, where: "your notes" };
  return PN.R;
}

function popLines() {
  return PN.ta.value.split("\n").map((t) => ({ kind: null, mark: null, runs: t ? [{ t, f: new Set() }] : [] }));
}
function popTitle() {
  const first = (PN.ta.value.split("\n")[0] || "").trim().slice(0, 80);
  return first;
}
function draftStamp() {
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  return `Draft ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}`;
}

async function popSave() {
  clearTimeout(PN.timer);
  const text = PN.ta.value;
  if (!PN.cur && !text.trim()) return;
  const R = PN.R || await popPlace();
  if (!R) { toast("Open your notes (or a Ross Writer project) first: drafts are kept in its Reminders folder."); return; }
  const body = md.serialize(popLines(), { dir: [] });
  await queue(async () => {
    const st = R.store;
    // the notes were read again (coming back to the app): the same notes, found afresh
    if (!R.parent.isRoot()) R.parent = st.find(R.parent.key()) || R.parent;
    if (PN.cur) PN.cur = st.find(PN.cur.key()) || PN.cur;
    if (!PN.cur) {
      PN.cur = await st.addNote(R.parent, 0, popTitle() || draftStamp(), body);
      await st.writeOrder(R.parent);
    } else {
      if (PN.cur.text !== body) await st.write(PN.cur, body);
      const t = popTitle();
      if (t && t !== PN.cur.name && md.safeName && md.safeName(t) !== PN.cur.name) await st.rename(PN.cur, t);
    }
    if (st === S.store) renderTree();
    for (const p of P) if (p.note === PN.cur && !p.dirty) refill(p);
  });
  popCount();
}

function popCount() {
  const b = PN.el.querySelector(".pdrafts");
  const n = PN.R ? PN.R.parent.children.length : 0;
  b.textContent = "Drafts" + (n ? ` (${n})` : "") + (PN.list.hidden ? " ▾" : " ▴");
}

async function popNew() {
  if (PN.cur || PN.ta.value.trim()) await popSave();
  PN.cur = null;
  PN.ta.value = "";
  popListShow(false);
  PN.ta.focus();
}

async function popOpenDraft(n) {
  await popSave();
  try { await PN.R.store.read(n); } catch (e) { /* as we had it */ }
  PN.cur = n;
  PN.ta.value = md.parse(n.text || "").map(plainLine).join("\n").replace(/\n+$/, "");
  popListShow(false);
  PN.ta.focus();
}

async function popListShow(on) {
  PN.list.hidden = !on;
  PN.ta.hidden = on;
  if (on) {
    await popSave();
    const R = await popPlace();
    PN.list.textContent = "";
    const drafts = R ? [...R.parent.children] : [];
    for (const n of drafts) { if (!n.modified) { try { await R.store.read(n); } catch (e) { /* skip */ } } }
    drafts.sort((a, b) => (b.modified || 0) - (a.modified || 0));
    if (!drafts.length) {
      const e = document.createElement("div");
      e.className = "pempty";
      e.textContent = "No drafts yet. Type in the pop-up and it’s kept in Reminders.";
      PN.list.appendChild(e);
    }
    for (const n of drafts) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pitem" + (n === PN.cur ? " cur" : "");
      const when = n.modified ? new Date(n.modified).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
      b.innerHTML = "<span></span><small></small>";
      b.firstChild.textContent = n.title();
      b.lastChild.textContent = when;
      b.onclick = () => popOpenDraft(n);
      PN.list.appendChild(b);
    }
  }
  popCount();
}

async function popInsert() {
  await popSave();
  const text = PN.ta.value.replace(/\s+$/, "");
  if (!text) { toast("Nothing in the draft to put in the page."); return; }
  if (!A || !A.page || readOnlyHere()) return;
  A.page.focus();
  const sel = getSelection();
  if (PN.range && A.page.contains(PN.range.startContainer)) { sel.removeAllRanges(); sel.addRange(PN.range); }
  // the draft as paragraphs of its own: after a line with words in it, it starts on the next line
  const lines = md.parse(text);
  let at = sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
  while (at && at.parentNode !== A.page) at = at.parentNode;
  if (at && ed.lineText(at).split(md.OBJ).join("").trim()) lines.unshift({ kind: null, mark: null, runs: [] });
  pasteLines(lines, false);
  afterEdit();
  toast("The draft is in the page (it’s kept in Reminders too).");
}

// where the cursor was in the page, for Insert
document.addEventListener("selectionchange", () => {
  const sel = getSelection();
  if (sel.rangeCount && A && A.page && A.page.contains(sel.anchorNode)) PN.range = sel.getRangeAt(0).cloneRange();
});

function popShow(on) {
  const s = S.settings;
  s.pop = s.pop || {};
  s.pop.open = on;
  saveSettings();
  PN.el.hidden = !on;
  if (on) {
    const r = s.pop;
    if (r.w) { PN.el.style.width = r.w + "px"; PN.el.style.height = r.h + "px"; }
    const x = r.x != null ? r.x : window.innerWidth - 360, y = r.y != null ? r.y : 130;
    PN.el.style.left = Math.max(0, Math.min(x, window.innerWidth - 120)) + "px";
    PN.el.style.top = Math.max(0, Math.min(y, window.innerHeight - 60)) + "px";
    PN.cur = null;
    PN.ta.value = "";
    PN.list.hidden = true;
    PN.ta.hidden = false;
    PN.R = null;
    PN.ta.focus();          // ready to type at once; where it's kept is found meanwhile
    popPlace().then((R) => {
      PN.ta.placeholder = R ? `A quick draft… (kept in Reminders, in ${R.where})` : "A quick draft…";
      popCount();
    });
  } else popSave();
}
function togglePop() { popShow(PN.el.hidden); }
PN.ta.addEventListener("input", () => { clearTimeout(PN.timer); PN.timer = setTimeout(popSave, 800); });
PN.el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); popShow(false); page.focus(); } });
PN.el.querySelector(".pclose").onclick = () => popShow(false);
PN.el.querySelector(".pnew").onclick = () => popNew();
PN.el.querySelector(".pdrafts").onclick = () => popListShow(PN.list.hidden);
PN.el.querySelector(".pins").onclick = () => popInsert();
(() => {
  const head = PN.el.querySelector(".phead");
  let drag = null;
  head.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    drag = { x: e.clientX - PN.el.offsetLeft, y: e.clientY - PN.el.offsetTop };
    head.setPointerCapture(e.pointerId);
  });
  head.addEventListener("pointermove", (e) => {
    if (!drag) return;
    PN.el.style.left = Math.max(0, Math.min(e.clientX - drag.x, window.innerWidth - 120)) + "px";
    PN.el.style.top = Math.max(0, Math.min(e.clientY - drag.y, window.innerHeight - 40)) + "px";
  });
  head.addEventListener("pointerup", () => {
    if (!drag) return;
    drag = null;
    S.settings.pop = Object.assign(S.settings.pop || {}, { x: PN.el.offsetLeft, y: PN.el.offsetTop });
    saveSettings();
    PN.ta.focus();
  });
  if (window.ResizeObserver) new ResizeObserver(() => {
    if (PN.el.hidden) return;
    S.settings.pop = Object.assign(S.settings.pop || {}, { w: PN.el.offsetWidth, h: PN.el.offsetHeight });
    saveSettings();
  }).observe(PN.el);
})();

// ------------------------------------------------------------------ the headings in the note: go to one
function showHeadings() {
  const hs = [...page.children].filter((d) => /^h[1-6]$/.test(d.dataset.kind || "") && ed.lineText(d).split(md.OBJ).join("").trim());
  const top = Math.min(...hs.map((d) => +d.dataset.kind[1]), 9);
  const items = hs.length ? hs.map((d) => ({
    label: "\u2003".repeat(+d.dataset.kind[1] - top) + ed.lineText(d).split(md.OBJ).join("").trim().slice(0, 70),
    fn: () => {
      const sc = d.closest(".scroller");
      if (sc) sc.scrollTop += d.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8;
      page.focus();
      ed.placeCaret(...ed.pointAt(d, 0));
    },
  })) : [{ label: "No headings in this note", off: true, fn: () => {} }];
  showMenu(document.querySelector('[data-cmd="headings"]') || $("toolbar"), items);
}

// ------------------------------------------------------------------ 1.6.8: Find or Do Anything (Ctrl+F1 from 1.27.3; Ctrl+K too)
// every command in the menus, every note, the headings in this note, and Find in all notes: type a few letters
function commandPalette() {
  if (!$("dialog").hidden && $("dialog").querySelector(".palette")) return;
  hideMenu();
  const had = { pane: A, c: page.contains(window.getSelection().anchorNode) ? ed.caret(page) : null };
  const box = document.createElement("div");
  box.className = "goto palette";
  const inp = document.createElement("input");
  inp.type = "search";
  inp.className = "wide";
  inp.placeholder = "A command, a note or a heading…";
  inp.setAttribute("aria-label", "A command, a note or a heading");
  const list = document.createElement("div");
  list.className = "golist";
  list.setAttribute("role", "listbox");
  box.append(inp, list);
  const NAMES = { file: "File", edit: "Edit", insert: "Insert", format: "Format", review: "Review", notes: "Notes", view: "View", help: "Help" };
  const cmds = [];
  for (const m of MENUS_HERE) {
    let section = "";
    const flat = [];
    for (const it of menuItems(m)) {
      if (it && typeof it === "object" && Array.isArray(it.sub)) { flat.push(it.label); for (const x of it.sub) flat.push(x); flat.push("-"); } else flat.push(it);
    }
    for (const it of flat) {
      if (it === "-") { section = ""; continue; }
      if (typeof it === "string") { section = it; continue; }
      if (it.off || /Find or Do Anything/.test(it.label)) continue;
      const label = (section ? section + ": " : "") + it.label.replace(/…$/, "");
      cmds.push({ label, hint: NAMES[m] + (it.on ? " · on" : ""), keys: it.keys || "", kind: "cmd",
        go: it.reader ? it.fn : async (...a) => { if (reader && !(await closeReader())) return; return it.fn(...a); } });
    }
  }
  const heads = [...page.children].filter((d) => /^h[1-6]$/.test(d.dataset.kind || "") && ed.lineText(d).split(md.OBJ).join("").trim());
  const headItems = heads.map((d) => ({ label: "§ " + ed.lineText(d).split(md.OBJ).join("").trim(), hint: "heading in this note", kind: "head", go: () => {
    const sc = d.closest(".scroller"); sc.scrollTop += d.getBoundingClientRect().top - sc.getBoundingClientRect().top - 12;
    const k = [...page.children].indexOf(d); ed.setCaret(page, { a: { line: k, pos: 0 }, b: { line: k, pos: 0 } }); page.focus(); } }));
  const notes = (S.store ? S.store.all() : []).map((n) => ({ label: n.title(), hint: n.ancestors().reverse().map((a) => a.title()).join(" › ") || "note",
    kind: "note", go: () => openNote(n) }));
  const recent = (S.settings.recent || []).filter((r) => r.place === placeId(S.store)).map((r) => S.store.find(r.key)).filter((n) => n && n !== S.note)
    .slice(0, 5).map((n) => ({ label: n.title(), hint: "recent", kind: "note", go: () => openNote(n) }));
  let shown = [], cur = 0;
  const score = (x, words, q) => {
    const l = x.label.toLowerCase();
    if (!words.every((w) => l.includes(w) || (x.kind === "note" && x.hint.toLowerCase().includes(w)))) return -1;
    const ws = l.split(/[^\p{L}\p{N}]+/u);
    let sc = l.startsWith(q) ? 3 : ws.some((w) => w.startsWith(words[0])) ? 2 : 1;
    if (ws.includes(words[0])) sc += 0.25;          // 1.9.21: "dark" finds Dark Mode before Darker Text
    if (x.kind === "cmd") sc += 0.5;
    return sc;
  };
  const fill = () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) shown = [...recent, ...cmds.slice(0, 40)];
    else {
      const words = q.split(/\s+/);
      shown = [...cmds, ...headItems, ...notes].map((x) => [score(x, words, q), x]).filter(([sc]) => sc > 0)
        .sort((a, b) => b[0] - a[0]).map(([, x]) => x).slice(0, 40);
      shown.push({ label: `Find “${inp.value.trim()}” in all notes`, hint: "", keys: "Ctrl+Shift+F", kind: "find", go: () => {
        openFind(false); $("find-text").value = inp.value.trim(); $("find-scope").value = "all"; listAll(); } });
    }
    cur = 0;
    list.textContent = "";
    shown.forEach((x, k) => {
      const b = document.createElement("button");
      b.className = "goitem" + (k === cur ? " cur" : "");
      b.setAttribute("role", "option");
      b.innerHTML = "<span></span><small></small>";
      b.firstChild.textContent = x.label;
      b.lastChild.textContent = x.keys || x.hint;
      if (x.keys) b.lastChild.className = "k";
      b.onclick = () => run(x);
      list.appendChild(b);
    });
  };
  const run = (x) => {
    $("dialog-close").click();
    if (x.kind === "cmd" && had.c) { setActive(had.pane); page.focus(); ed.setCaret(page, had.c); }
    setTimeout(() => x.go(), 0);
  };
  const move = (d) => {
    const bs = list.querySelectorAll(".goitem");
    if (!bs.length) return;
    bs[cur].classList.remove("cur");
    cur = (cur + d + bs.length) % bs.length;
    bs[cur].classList.add("cur");
    bs[cur].scrollIntoView({ block: "nearest" });
  };
  inp.addEventListener("input", fill);
  inp.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Enter" && shown[cur]) { e.preventDefault(); run(shown[cur]); }
  });
  fill();
  ask("Find or Do Anything", box, []);
  inp.focus();
}
const MENUS_HERE = ["file", "edit", "insert", "format", "review", "notes", "view", "help"];

// ------------------------------------------------------------------ 1.6.8: focus (Ctrl+Shift+Enter)
function toggleFocus() {
  S.settings.focus = !S.settings.focus;
  saveSettings();
  applyLook();
  markHere();
  toast(S.settings.focus ? "Focus: the paragraph you're in" : "Focus off", 1200);
}
let hereEl = null;
function markHere() {
  const sel = window.getSelection();
  const line = S.settings.focus && sel.rangeCount && page.contains(sel.anchorNode) ? ed.lineOf(sel.anchorNode, page) : null;
  if (line === hereEl) return;
  if (hereEl) hereEl.classList.remove("here");
  hereEl = line;
  if (hereEl) hereEl.classList.add("here");
}

// ------------------------------------------------------------------ 1.6.8: the bar over a selection
const FMB = $("fmtbar");
for (const b of FMB.querySelectorAll("button")) {
  b.addEventListener("mousedown", (e) => e.preventDefault());        // the selection stays
  b.addEventListener("click", () => { COMMANDS[b.dataset.cmd](); requestAnimationFrame(placeFmtbar); });
}
let fbDue = false;
function placeFmtbar() {
  fbDue = false;
  const sel = window.getSelection();
  const pg = sel.rangeCount ? P.map((p) => p.page).find((x) => x.contains(sel.anchorNode)) : null;
  const ok = pg && pg.isContentEditable && !sel.isCollapsed && sel.toString().trim() && $("dialog").hidden && $("menu").hidden &&
    lastPointer !== "touch" && !(ed.lineOf(sel.anchorNode, pg) || {}).dataset?.code && !rwOn();
  if (!ok) { FMB.hidden = true; return; }
  const r = sel.getRangeAt(0).getBoundingClientRect();
  if (!r.width && !r.height) { FMB.hidden = true; return; }
  FMB.hidden = false;
  const w = FMB.offsetWidth * uiz(), h = FMB.offsetHeight * uiz();
  const topLimit = $("topbar").getBoundingClientRect().bottom + 4;
  let top = r.top - h - 8;
  if (top < topLimit) top = r.bottom + 8;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  putAt(FMB, left, top);
}
function fmtbarSoon() { if (!fbDue) { fbDue = true; requestAnimationFrame(placeFmtbar); } }
document.addEventListener("selectionchange", () => { fmtbarSoon(); markHere(); });
for (const p of P) p.scroller.addEventListener("scroll", () => { if (!FMB.hidden) fmtbarSoon(); }, { passive: true });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") FMB.hidden = true; });

// ------------------------------------------------------------------ 1.6.8: today's words (View ▸ Daily Word Target)
// the words in all your notes now, less as many as there were when you first opened Ross Note today
function todayKey() { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
function allWords() {
  if (!S.store || S.store.isProject || S.store.isDoc) return null;
  let w = 0;
  for (const n of S.store.all()) w += wordsOfNote(n);
  return w;
}
function goalNow() {
  const el = $("goal");
  const s = S.settings;
  const total = allWords();
  if (total == null) { el.hidden = true; return null; }
  if (!s.day || s.day.date !== todayKey()) { s.day = { date: todayKey(), base: total }; saveSettings(); }
  const today = Math.max(0, total - s.day.base);
  el.hidden = !(s.goal > 0);
  if (s.goal > 0) {
    el.querySelector(".done").setAttribute("stroke-dashoffset", String(94.25 * (1 - Math.min(1, today / s.goal))));
    el.querySelector(".txt").innerHTML = "";
    const b = document.createElement("b");
    b.textContent = fmt(today);
    el.querySelector(".txt").append(b, document.createTextNode(` today of ${fmt(s.goal)}`));
  }
  return today;
}
let goalTimer = 0;
function goalSoon() { clearTimeout(goalTimer); goalTimer = setTimeout(goalNow, 1200); }
async function setGoal() {
  const box = document.createElement("div");
  const p = document.createElement("p");
  p.textContent = "How many words a day? Today's words show beside the word count, lower right, with a ring that fills as you go. 0: none shown.";
  const inp = document.createElement("input");
  inp.type = "number"; inp.min = "0"; inp.step = "100"; inp.className = "wide";
  inp.value = String(S.settings.goal || 1000);
  inp.setAttribute("aria-label", "Words a day");
  box.className = "goto";
  box.append(p, inp);
  const v = ask("Daily Word Target", box, [["Set", "set", true]]);
  inp.focus(); inp.select();
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("dialog").querySelector(".extra.main").click(); } });
  if (await v !== "set") return;
  S.settings.goal = Math.max(0, Math.round(+inp.value || 0));
  saveSettings();
  goalNow();
}
$("goal").onclick = setGoal;

// ------------------------------------------------------------------ 1.9.0: Classic Look (Ctrl+Alt+L)
// the look before 1.9.0 (yellow paper, Cambria, the toolbar, no blue bar, a light list); again: the new look
function toggleClassic() {
  S.settings.classic = !S.settings.classic;
  if (S.settings.classic) S.settings.rwlook = false;
  saveSettings();
  applyLook();
  renderTree();
  updateHead();
  toast(S.settings.classic ? "Classic look (Ctrl+Alt+L for the new one)" : "New look (Ctrl+Alt+L for the classic one)");
}

// ------------------------------------------------------------------ RossDraft 1.6.0: the Outline (as Ross Writer's)
// The headings of the scene or document in front of you, as a tree (Ctrl+Alt+O; View ▸ Outline). Click one to go
// there; it follows the caret; drag one to move its whole section (to before another heading, or after its section);
// right-click: Move Up, Move Down, Promote, Demote. On a page of several scenes, each scene's headings under its name.
// Ctrl+Z puts back the last move. RossDraft and RW-Draft (ED.project), for a project's scenes and a document alike.
// 1.22.0 (Ross Writer 8.19.0's): the Outline shares the list's place as a tab (Project | Outline), one or the other;
// its branches open and close (▾ ▸), remembered for each document; Show Levels (Heading 1 only, 1-2, 1-3 at first,
// all); several headings chosen (Ctrl-click, Shift-click, or the right-click's Choose This Too) are dragged together
// in their order, copied (Ctrl+C), saved as a document of their own (and opened, if you like); right-click
// Split into Project / Split into Scrivener Project makes a project of a copy of the document.
const OL = { el: null, split: null, list: null, empty: null, rows: [], timer: 0, ftimer: 0, drag: null, undo: null,
  tabs: null, chosen: new Set(), anchor: null };
function outlineOn() { return ED.project && !!S.settings.outline; }
function olTab() {
  if (!ED.project) return "list";
  if (S.settings.olTab === "bookmarks" && bmOn()) return "bookmarks";
  if (S.settings.olTab === "search" && srOn()) return "search";
  return outlineOn() && S.settings.olTab === "outline" ? "outline" : "list";
}
// (1.25.0) the Search tab, as Ross Writer's Search Results: open or not
function srOn() { return ED.project && !!S.settings.srPane; }
// (1.24.0) the Bookmarks tab, as Ross Writer's Bookmarks pane: open or not
function bmOn() { return ED.project && !!S.settings.bmPane; }
function olText(d) { return ed.lineText(d).split(md.OBJ).join("").trim(); }
function olLevel(d) { const k = d && d.dataset ? d.dataset.kind || "" : ""; return /^h[1-6]$/.test(k) ? +k[1] : 0; }
function olMax() { const v = S.settings.olLevels; return v === 0 || v === 1 || v === 2 || v === 3 ? v : 3; }

function buildOutline() {
  if (!ED.project || OL.el) return;
  // (kept for the layout code; since 1.22.0 the Outline has the panel to itself, so the divider never shows)
  const split = document.createElement("div");
  split.id = "olsplit";
  const box = document.createElement("section");
  box.id = "outline";
  box.setAttribute("aria-label", "Outline");
  const head = document.createElement("div");
  head.className = "olhead";
  const t = document.createElement("span");
  t.textContent = "Outline";
  const lv = document.createElement("button");
  lv.type = "button";
  lv.className = "olx ollv";
  lv.addEventListener("mousedown", (e) => e.preventDefault());
  lv.onclick = () => showMenu(lv, olLevelItems());
  const x = document.createElement("button");
  x.type = "button";
  x.className = "olx";
  x.textContent = "✕";
  x.title = "Close the outline (Ctrl+Alt+O)";
  x.addEventListener("mousedown", (e) => e.preventDefault());
  x.onclick = toggleOutline;
  const btns = document.createElement("span");
  btns.append(lv, x);
  head.append(t, btns);
  Object.assign(OL, { lvBtn: lv });
  const list = document.createElement("div");
  list.className = "ollist";
  list.setAttribute("role", "tree");
  list.tabIndex = 0;
  const empty = document.createElement("div");
  empty.className = "olempty";
  empty.hidden = true;
  box.append(head, list, empty);
  box.hidden = split.hidden = true;
  // the tabs: Project (the list) | Outline, at the top of the panel; one shows at a time
  const tabs = document.createElement("div");
  tabs.id = "sidetabs";
  tabs.setAttribute("role", "tablist");
  tabs.hidden = true;
  for (const [k, label] of [["list", "Project"], ["outline", "Outline"], ["bookmarks", "Bookmarks"], ["search", "Search"]]) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.tab = k;
    b.setAttribute("role", "tab");
    b.textContent = label;
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.onclick = () => setOlTab(k);
    tabs.appendChild(b);
  }
  $("side").insertBefore(tabs, $("side").firstChild);
  $("side").insertBefore(split, $("count"));
  $("side").insertBefore(box, $("count"));
  Object.assign(OL, { el: box, split, list, empty, tabs });
  // the page changes: the outline follows (a moment after typing stops)
  const mo = new MutationObserver(() => { if (olTab() === "outline" && !OL.drag) { clearTimeout(OL.timer); OL.timer = setTimeout(renderOutline, 350); } });
  for (const q of P) mo.observe(q.page, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-kind"] });
  document.addEventListener("selectionchange", () => { if (olTab() === "outline") { clearTimeout(OL.ftimer); OL.ftimer = setTimeout(followOutline, 120); } });
  // Ctrl+Z straight after a move: put it back
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "z" || e.key === "Z") && undoOutline()) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  // Ctrl+C in the outline: the chosen sections (or the one marked)
  list.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "c" || e.key === "C")) { e.preventDefault(); olCopy(); }
  });
  // dropping
  list.addEventListener("dragover", (e) => {
    if (!OL.drag) return;
    const r = e.target.closest(".olrow");
    for (const x of list.querySelectorAll(".dropbefore,.dropafter")) x.classList.remove("dropbefore", "dropafter");
    if (!r || r === OL.drag.row) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const b = r.getBoundingClientRect();
    r.classList.add(r.classList.contains("oltitle") ? "dropafter" : r.classList.contains("olscene") || e.clientY < b.top + b.height / 2 ? "dropbefore" : "dropafter");
  });
  list.addEventListener("dragleave", (e) => { if (!list.contains(e.relatedTarget)) for (const x of list.querySelectorAll(".dropbefore,.dropafter")) x.classList.remove("dropbefore", "dropafter"); });
  list.addEventListener("drop", (e) => {
    if (!OL.drag) return;
    e.preventDefault();
    const r = list.querySelector(".dropbefore,.dropafter");
    if (!r) return;
    const after = r.classList.contains("dropafter");
    r.classList.remove("dropbefore", "dropafter");
    const drag = OL.drag, dst = OL.rows[+r.dataset.i];
    OL.drag = null;
    if (drag.items && drag.items.length > 1) outlineMoveMany(drag.items, dst, after);
    else outlineMove(drag.item, dst, after);
  });
}

function sizeOutline() {
  if (!OL.el) return;
  OL.el.style.height = "";          // (1.22.0) the Outline fills the panel under its tab
}

// the tab in front: the list (Project) or the Outline
function setOlTab(k) {
  if (!ED.project) return;
  buildOutline();
  if (k === "outline" && !S.settings.outline) S.settings.outline = true;
  if (k === "bookmarks" && !S.settings.bmPane) S.settings.bmPane = true;
  if (k === "search" && !S.settings.srPane) S.settings.srPane = true;
  S.settings.olTab = k;
  if ($("app").classList.contains("app-narrow")) S.sideOpenNarrow = true;
  else S.settings.list = true;
  saveSettings();
  layout();
  renderOutline();
  if (k === "outline" && OL.list) OL.list.focus({ preventScroll: true });
  if (k === "bookmarks" && BMP.list) { BMP.list.focus({ preventScroll: true }); refreshBookmarksPane(); }
  if (k === "search" && SRP.input) { SRP.input.focus({ preventScroll: true }); SRP.input.select(); }
}

// RossDraft 1.7.1 / 1.22.0: Ctrl+Alt+B (View ▸ Show the Scene List): with the Outline open, its tab and the list's
// change places
function treeHidden() { return ED.project && olTab() !== "list"; }
function applyTree() {
  const on = outlineOn() || bmOn() || srOn();
  document.body.classList.toggle("notree", treeHidden());
  if (OL.tabs) {
    OL.tabs.hidden = !on;
    OL.tabs.firstChild.textContent = draftOn() ? "Project" : "List";
    for (const b of OL.tabs.children) { const cur = b.dataset.tab === olTab(); b.classList.toggle("on", cur); b.setAttribute("aria-selected", cur ? "true" : "false"); }
    sideTabNames();
  }
}
function toggleTree() {
  if (!ED.project) return;
  // (as before: with the Outline closed, the list makes way for it; with it open, the tabs change places)
  setOlTab(outlineOn() && olTab() === "outline" ? "list" : "outline");
  toast(treeHidden() ? "The Outline in front: its Project tab brings the list back" : "The list in front: Ctrl+Alt+O brings the Outline back", 1600);
}

// ------------------------------------------------------------------ RW-Draft 1.24.0: the Bookmarks pane (as Ross Writer's)
// A tab beside Project and Outline (Ctrl+Alt+B): every bookmark in the project, document or book, with where it is and
// the words beside it; a click goes there. Add (Ctrl+Shift+F5 as before), Rename, Delete. In a narrow panel the tab
// names shorten and the buttons become symbols, as in Ross Writer.
const BMP = { el: null, list: null, empty: null, rows: [], chosen: -1, busy: false, stamp: 0, btns: null, store: null };

function buildBookmarksPane() {
  if (BMP.el || !ED.project) return;
  buildOutline();
  const box = document.createElement("section");
  box.id = "bmpane";
  box.setAttribute("aria-label", "Bookmarks");
  box.hidden = true;
  const head = document.createElement("div");
  head.className = "olhead bmhead";
  const t = document.createElement("span");
  t.textContent = "Bookmarks";
  const btns = document.createElement("span");
  const mk = (label, sym, title, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "olx bmb";
    b.dataset.label = label;
    b.dataset.sym = sym;
    b.textContent = label;
    b.title = title;
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.onclick = fn;
    return b;
  };
  const add = mk("Add", "+", "Add a bookmark at the caret (Ctrl+Shift+F5)", () => insertBookmark().then(() => refreshBookmarksPane()));
  const ren = mk("Rename", "✎", "Rename the chosen bookmark", renameChosenBookmark);
  const del = mk("Delete", "🗑", "Delete the chosen bookmark", deleteChosenBookmark);
  const x = mk("✕", "✕", "Close the bookmarks (Ctrl+Alt+B)", toggleBookmarksPane);
  btns.append(add, ren, del, x);
  head.append(t, btns);
  const list = document.createElement("div");
  list.className = "ollist bmplist";
  list.setAttribute("role", "listbox");
  list.tabIndex = 0;
  const empty = document.createElement("div");
  empty.className = "olempty";
  empty.hidden = true;
  box.append(head, list, empty);
  $("side").insertBefore(box, $("count"));
  Object.assign(BMP, { el: box, list, empty, title: t, btns: { add, ren, del } });
  list.addEventListener("keydown", (e) => {
    const n = BMP.rows.length;
    if (!n) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      chooseBookmarkRow(Math.max(0, Math.min(n - 1, (BMP.chosen < 0 ? -1 : BMP.chosen) + (e.key === "ArrowDown" ? 1 : -1))));
    } else if (e.key === "Enter" && BMP.chosen >= 0) { e.preventDefault(); goToBookmarkRow(BMP.chosen); }
    else if ((e.key === "Delete" || e.key === "Backspace") && BMP.chosen >= 0) { e.preventDefault(); deleteChosenBookmark(); }
    else if (e.key === "F2" && BMP.chosen >= 0) { e.preventDefault(); renameChosenBookmark(); }
  });
  // narrow or wide: the buttons as words or symbols
  if (typeof ResizeObserver === "function") new ResizeObserver(() => { bmButtonLook(); sideTabNames(); }).observe($("side"));
}

function bmButtonLook() {
  if (!BMP.btns) return;
  const w = $("side").getBoundingClientRect().width, narrow = w < 220;
  for (const b of Object.values(BMP.btns)) b.textContent = narrow ? b.dataset.sym : b.dataset.label;
  if (BMP.title) BMP.title.textContent = w < 300 ? "" : "Bookmarks";      // the tab above says so; room for the buttons
}
// the tab names shorten when the panel is narrow (Ross Writer: under 170 pixels)
function sideTabNames() {
  if (!OL.tabs) return;
  const w = $("side").getBoundingClientRect().width;
  const names = w < 170 ? { list: draftOn() ? "Proj" : "List", outline: "Outl", bookmarks: "Bkm", search: "Find" }
    : w < 290 ? { list: draftOn() ? "Proj" : "List", outline: "Outline", bookmarks: "Marks", search: "Find" }
    : { list: draftOn() ? "Project" : "List", outline: "Outline", bookmarks: "Bookmarks", search: "Search" };
  for (const b of OL.tabs.children) {
    b.textContent = names[b.dataset.tab] || b.textContent;
    b.title = { list: draftOn() ? "Project" : "List", outline: "Outline (Ctrl+Alt+O)", bookmarks: "Bookmarks (Ctrl+Alt+B)",
      search: "Search: every match in the project (Ctrl+Shift+F)" }[b.dataset.tab] || "";
  }
}

function toggleBookmarksPane() {
  if (!ED.project) return;
  buildBookmarksPane();
  if (bmOn() && olTab() === "bookmarks") {
    // in front: closed, the list (or the Outline, if it was open) in its place
    S.settings.bmPane = false;
    S.settings.olTab = outlineOn() ? "outline" : "list";
    saveSettings();
    layout();
    renderOutline();
    return;
  }
  setOlTab("bookmarks");
  refreshBookmarksPane();
}

function renderBookmarksPane() {
  if (!ED.project) return;
  if (!BMP.el) { if (!bmOn()) return; buildBookmarksPane(); }
  const front = bmOn() && olTab() === "bookmarks";
  BMP.el.hidden = !front;
  if (BMP.store !== S.store) { BMP.store = S.store; BMP.rows = []; BMP.list.textContent = ""; }   // another project
  if (front) { bmButtonLook(); if (!BMP.rows.length && !BMP.busy) refreshBookmarksPane(); }
}

// every bookmark, in the order of the list: [{ n, bm }]
async function allBookmarks() {
  const st = S.store, out = [];
  if (!st || typeof st.bookmarks !== "function") return out;
  for (const n of st.all()) {
    if (n.raw && n.raw.pdf) continue;
    let got = [];
    try { got = await st.bookmarks(n); } catch (e) { got = []; }
    for (const bm of got) out.push({ n, bm });
  }
  return out;
}

async function refreshBookmarksPane() {
  if (!BMP.el) return;
  const stamp = ++BMP.stamp;
  BMP.busy = true;
  const keepName = BMP.rows[BMP.chosen] ? BMP.rows[BMP.chosen].bm.name : null;
  const rows = await allBookmarks();
  BMP.busy = false;
  if (stamp !== BMP.stamp) return;              // a newer refresh is on its way
  BMP.rows = rows;
  BMP.list.textContent = "";
  const one = S.store && S.store.isDoc;
  rows.forEach((r, i) => {
    const row = document.createElement("div");
    row.className = "olrow bmprow";
    row.setAttribute("role", "option");
    row.dataset.i = i;
    const nm = document.createElement("div");
    nm.className = "bmpname";
    nm.textContent = "🔖 " + r.bm.name;
    const where = document.createElement("div");
    where.className = "bmpwhere";
    const words = (r.bm.words || "").replace(/\s+/g, " ").trim();
    where.textContent = (one ? "" : r.n.title() + " — ") + "“" + (words.length > 60 ? words.slice(0, 60) + "…" : words) + "”";
    row.title = r.bm.name + "\n" + (one ? "" : r.n.title() + "\n") + words;
    row.append(nm, where);
    row.addEventListener("mousedown", (e) => e.preventDefault());
    row.onclick = () => { chooseBookmarkRow(i); goToBookmarkRow(i); };
    BMP.list.appendChild(row);
  });
  BMP.empty.hidden = rows.length > 0;
  BMP.empty.textContent = "No bookmarks yet.\nPut the caret where one should go and choose Add (Ctrl+Shift+F5).";
  const k = keepName ? rows.findIndex((r) => r.bm.name === keepName) : -1;
  chooseBookmarkRow(k >= 0 ? k : (rows.length ? 0 : -1), true);
}

function chooseBookmarkRow(i, quiet) {
  BMP.chosen = i;
  [...BMP.list.children].forEach((r, k) => { r.classList.toggle("cur", k === i); r.setAttribute("aria-selected", k === i ? "true" : "false"); });
  if (i >= 0 && !quiet && BMP.list.children[i]) BMP.list.children[i].scrollIntoView({ block: "nearest" });
  if (BMP.btns) for (const b of [BMP.btns.ren, BMP.btns.del]) b.disabled = i < 0;
}

function goToBookmarkRow(i) {
  const r = BMP.rows[i];
  if (r) goToBookmark(r.n, r.bm);
}

async function deleteChosenBookmark() {
  const r = BMP.rows[BMP.chosen];
  if (!r) return;
  await flushSave();
  try { await queue(() => S.store.bookmarkOp(r.n, { kind: "delete", name: r.bm.name })); }
  catch (e) { dialog("Bookmark", (e && e.message) || String(e)); return; }
  toast(`Bookmark “${r.bm.name}” deleted.`);
  refreshBookmarksPane();
}

async function renameChosenBookmark() {
  const r = BMP.rows[BMP.chosen];
  if (!r) return;
  const box = document.createElement("div");
  const lab = document.createElement("label");
  lab.textContent = "A new name (letters, digits and _; spaces become _):";
  const inp = document.createElement("input");
  inp.type = "text";
  inp.className = "wide";
  inp.value = r.bm.name;
  lab.appendChild(inp);
  box.appendChild(lab);
  setTimeout(() => { inp.focus(); inp.select(); }, 0);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("dialog").querySelector("button.extra.main").click(); } });
  if (await ask("Rename Bookmark", box, [["Rename", "ok", true]]) !== "ok") return;
  const book = bookOn();
  const name = book ? inp.value.trim() : bookmarkName(inp.value);
  if (!name) { toast("A bookmark needs a name with a letter in it."); return; }
  if (name === r.bm.name) return;
  if (BMP.rows.some((x) => x.bm.name === name)) { toast(`There's already a bookmark called “${name}”.`); return; }
  await flushSave();
  try { await queue(() => S.store.bookmarkOp(r.n, { kind: "rename", name: r.bm.name, to: name })); }
  catch (e) { dialog("Bookmark", (e && e.message) || String(e)); return; }
  toast(`Bookmark renamed “${name}”.`);
  BMP.rows[BMP.chosen].bm.name = name;
  refreshBookmarksPane();
}

// ------------------------------------------------------------------ RW-Draft 1.25.0: the Search tab (Ross Writer's Search Results)
// In a project or Word document, List All's results (Ctrl+Shift+F) are listed here, in the left panel, instead of a
// panel floating over the page. The tab has its own box: type and press Enter for every match in the whole project
// (Match Case, Whole Words and the other options are the Find bar's).
const SRP = { el: null, input: null, title: null, list: null };

function buildSearchPane() {
  if (SRP.el || !ED.project) return;
  buildOutline();
  const box = document.createElement("section");
  box.id = "srpane";
  box.setAttribute("aria-label", "Search");
  box.hidden = true;
  const head = document.createElement("div");
  head.className = "olhead srhead";
  const t = document.createElement("span");
  t.textContent = "Search";
  const x = document.createElement("button");
  x.type = "button";
  x.className = "olx";
  x.textContent = "✕";
  x.title = "Close the search";
  x.addEventListener("mousedown", (e) => e.preventDefault());
  x.onclick = closeSearchPane;
  head.append(t, x);
  const row = document.createElement("div");
  row.className = "srbox";
  const inp = document.createElement("input");
  inp.type = "search";
  inp.placeholder = "Find in the project…";
  inp.setAttribute("aria-label", "Find in the project");
  inp.spellcheck = false;
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); searchFromPane(); }
    else if (e.key === "Escape") { e.preventDefault(); page.focus(); }
  });
  row.appendChild(inp);
  const title = document.createElement("div");
  title.className = "srtitle";
  const list = document.createElement("div");
  list.className = "rlist srlist";
  box.append(head, row, title, list);
  $("side").insertBefore(box, $("count"));
  Object.assign(SRP, { el: box, input: inp, title, list });
}

function renderSearchPane() {
  if (!ED.project) return;
  if (!SRP.el) { if (!srOn()) return; buildSearchPane(); }
  SRP.el.hidden = !(srOn() && olTab() === "search");
}

function closeSearchPane() {
  S.settings.srPane = false;
  S.settings.olTab = outlineOn() ? "outline" : "list";
  saveSettings();
  layout();
  renderOutline();
}

async function searchFromPane() {
  const q = SRP.input.value;
  if (!q.trim()) return;
  FB.text.value = q;
  if (!S.store.isDoc) FB.scope.value = "all";
  await listAll(true);
}

// List All's results: into the Search tab when there is one (projects and Word documents)
function resultsInPane() {
  if (!ED.project) return false;
  buildSearchPane();
  if (!srOn() || olTab() !== "search") setOlTab("search");
  if (SRP.input && SRP.input.value !== FB.text.value) SRP.input.value = FB.text.value;
  return true;
}

function toggleOutline() {
  if (!ED.project) return showHeadings();
  buildOutline();
  if (outlineOn() && olTab() === "list") return setOlTab("outline");     // behind its tab: brought forward
  S.settings.outline = !S.settings.outline;
  S.settings.olTab = "outline";
  if (S.settings.outline && !$("app").classList.contains("app-narrow") && !S.settings.list) S.settings.list = true;
  if (S.settings.outline && $("app").classList.contains("app-narrow")) S.sideOpenNarrow = true;
  saveSettings();
  layout();
  renderOutline();
}

function olLevelItems() {
  const now = olMax();
  return [["Heading 1 only", 1], ["Headings 1 and 2", 2], ["Headings 1, 2 and 3", 3], ["All headings", 0]]
    .map(([label, v]) => ({ label, on: v === now, fn: () => { S.settings.olLevels = v; saveSettings(); renderOutline(); } }));
}

// a heading's section: the heading and what follows, up to the next heading as high or higher (or the next scene)
function olSection(h) {
  const lvl = olLevel(h);
  const out = [h];
  for (let n = h.nextElementSibling; n; n = n.nextElementSibling) {
    if (n.classList.contains("jdiv")) break;
    const l = olLevel(n);
    if (l && l <= lvl) break;
    out.push(n);
  }
  return out;
}

// the closed branches, for each document (its key), by "level|words|n"
function olDocKey() { const n = A.note; return n && typeof n.key === "function" ? String(n.key()) : ""; }
function olClosed() {
  const all = S.settings.olClosed || (S.settings.olClosed = {});
  const k = olDocKey();
  return new Set(all[k] || []);
}
function olSetClosed(set) {
  const all = S.settings.olClosed || (S.settings.olClosed = {});
  const k = olDocKey();
  if (!k) return;
  delete all[k];
  if (set.size) all[k] = [...set];
  const keys = Object.keys(all);
  while (keys.length > 60) delete all[keys.shift()];          // the last 60 documents
  saveSettings();
}

function renderOutline() {
  if (!ED.project) return;
  buildOutline();
  const on = outlineOn();
  const front = on && olTab() === "outline";
  OL.el.hidden = !front;
  OL.split.hidden = true;
  applyTree();
  renderBookmarksPane();
  renderSearchPane();
  if (!front) return;
  sizeOutline();
  const p = A, pg = p.page;
  const keep = OL.list.scrollTop;
  const rows = [];
  const max = olMax();
  if (p.note && pg.dataset.loaded !== "0") {
    if (p.joined) rows.push({ scene: p.joined[0], part: 0, el: null });
    let part = 0;
    const seen = new Map();
    for (const c of pg.children) {
      if (c.classList.contains("jdiv")) { part++; rows.push({ scene: p.joined && p.joined[part], part, el: c }); continue; }
      // a scene's first line (its title) is listed too, as Word keeps it as a heading; it stays where it is
      const title = c.classList.contains("title");
      if (title && p.joined) continue;                       // (the scene's name above stands for it)
      const lvl = olLevel(c) || (title ? 1 : 0);
      if (!lvl || (max && lvl > max && !title)) continue;
      const text = olText(c);
      if (!text) continue;
      const base = part + "|" + lvl + "|" + text;
      seen.set(base, (seen.get(base) || 0) + 1);
      rows.push({ lvl, text, el: c, part, title, key: base + "|" + seen.get(base) });
    }
  }
  const hs = rows.filter((r) => r.lvl);
  const top = Math.min(...hs.map((r) => r.lvl), 9);
  const ro = pg.contentEditable === "false";
  // which rows have headings under them, and which are inside a closed branch
  const closed = olClosed();
  const stack = [];
  rows.forEach((r, i) => {
    if (r.scene !== undefined) { stack.length = 0; r.hidden = false; return; }
    if (r.title && !p.joined) { r.hidden = false; return; }      // the document's own title line: always shown
    while (stack.length && stack[stack.length - 1].lvl >= r.lvl) stack.pop();
    r.hidden = stack.some((x) => closed.has(x.key));
    if (stack.length) stack[stack.length - 1].kids = true;
    stack.push(r);
    r.i = i;
  });
  // chosen headings that are gone (moved away, deleted) are forgotten
  for (const el of [...OL.chosen]) if (!rows.some((r) => r.el === el)) OL.chosen.delete(el);
  OL.rows = rows;
  OL.list.textContent = "";
  rows.forEach((r, i) => {
    const d = document.createElement("div");
    d.className = "olrow" + (r.scene !== undefined ? " olscene" : " l" + r.lvl + (r.lvl === top ? " top" : ""));
    d.dataset.i = String(i);
    d.setAttribute("role", "treeitem");
    const text = r.scene !== undefined ? (r.scene ? r.scene.title() : "Scene " + (r.part + 1)) : r.text;
    const tw = document.createElement("span");
    tw.className = "oltw";
    const lbl = document.createElement("span");
    lbl.className = "ollbl";
    lbl.textContent = text;
    d.append(tw, lbl);
    d.title = text;
    if (r.kids) {
      const shut = closed.has(r.key);
      tw.textContent = shut ? "▸" : "▾";
      tw.title = shut ? "Show the headings under it" : "Hide the headings under it";
      d.setAttribute("aria-expanded", shut ? "false" : "true");
      tw.addEventListener("mousedown", (e) => e.preventDefault());
      tw.onclick = (e) => { e.stopPropagation(); olToggleBranch(r); };
    }
    const indent = r.scene !== undefined ? 0 : (r.lvl - top) * 16 + (p.joined ? 12 : 0);
    d.style.paddingLeft = 4 + indent + "px";
    if (r.title) d.classList.add("oltitle");
    if (r.hidden) d.hidden = true;
    if (r.el && OL.chosen.has(r.el)) d.classList.add("chosen");
    if (r.lvl && !ro && !r.title) {
      d.draggable = true;
      d.addEventListener("dragstart", (e) => {
        const items = OL.chosen.has(r.el) && OL.chosen.size > 1 ? olChosenItems() : null;
        OL.drag = { item: r, row: d, items };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", items ? items.map((x) => x.text).join("\n") : r.text);
        d.classList.add("dragging");
        if (items) for (const x of items) if (x.row) x.row.classList.add("dragging");
      });
      d.addEventListener("dragend", () => { for (const x of OL.list.querySelectorAll(".dragging")) x.classList.remove("dragging"); OL.drag = null; });
    }
    d.addEventListener("mousedown", (e) => { if (e.shiftKey) e.preventDefault(); });
    d.addEventListener("click", (e) => {
      if (r.lvl && !r.title && (e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); olChooseClick(r, e); return; }
      if (OL.chosen.size) olChoose(null);
      OL.anchor = r.el;
      olGo(r);
    });
    d.addEventListener("contextmenu", (e) => { e.preventDefault(); if (r.lvl) olMenu(r, d); });
    r.row = d;
    OL.list.appendChild(d);
  });
  const none = !hs.some((r) => !r.title);
  OL.empty.hidden = !none;
  OL.empty.textContent = !p.note ? "Open a scene or a document and its headings are listed here." :
    "No headings yet.\n\nUse H1, H2 and H3 (Ctrl+1, 2, 3) on chapter and section titles and they will be listed here.\n\n" +
    "Drag a heading to move its whole section.";
  const lvl = olMax();
  OL.lvBtn.textContent = lvl ? "H1" + (lvl > 1 ? "–" + lvl : "") + " ▾" : "All ▾";
  OL.lvBtn.title = "Show Levels: which headings are listed";
  OL.list.scrollTop = keep;
  followOutline();
}

function olToggleBranch(r) {
  const s = olClosed();
  if (s.has(r.key)) s.delete(r.key); else s.add(r.key);
  olSetClosed(s);
  renderOutline();
}
function olAllBranches(open) {
  const s = open ? new Set() : new Set(OL.rows.filter((r) => r.kids).map((r) => r.key));
  olSetClosed(s);
  renderOutline();
}

// ---- several headings chosen (1.22.0)
function olChosenItems() {
  // in the page's order, leaving out any inside another chosen one (it goes with it)
  const picked = OL.rows.filter((r) => r.el && r.lvl && !r.title && OL.chosen.has(r.el));
  const out = [];
  let cover = new Set();
  for (const r of picked) {
    if (cover.has(r.el)) continue;
    out.push(r);
    for (const n of olSection(r.el)) cover.add(n);
  }
  return out;
}
function olChoose(r, add = false) {
  if (!add) OL.chosen.clear();
  if (r && r.el) { if (add && OL.chosen.has(r.el)) OL.chosen.delete(r.el); else OL.chosen.add(r.el); }
  for (const x of OL.rows) if (x.row) x.row.classList.toggle("chosen", !!x.el && OL.chosen.has(x.el));
}
function olChooseClick(r, e) {
  if (e.shiftKey && OL.anchor) {
    const vis = OL.rows.filter((x) => x.el && x.lvl && !x.title && !x.hidden);
    const a = vis.findIndex((x) => x.el === OL.anchor), b = vis.indexOf(r);
    if (a >= 0 && b >= 0) {
      if (!(e.ctrlKey || e.metaKey)) OL.chosen.clear();
      for (let k = Math.min(a, b); k <= Math.max(a, b); k++) OL.chosen.add(vis[k].el);
      olChoose(null, true);
      return;
    }
  }
  if (!OL.chosen.size && OL.anchor && OL.anchor !== r.el && OL.rows.some((x) => x.el === OL.anchor && x.lvl && !x.title)) OL.chosen.add(OL.anchor);
  olChoose(r, true);
  OL.anchor = r.el;
}
function olItemsFor(r) {
  if (r && OL.chosen.has(r.el) && OL.chosen.size > 1) return olChosenItems();
  return r ? [r] : olChosenItems();
}
// the lines of the chosen sections, as the page holds them
function olLinesOf(items) {
  const lines = [];
  for (const r of items) for (const n of olSection(r.el)) if (n.classList.contains("ln")) lines.push(ed.readLine(n));
  return lines;
}
function olDescribe(items) { return items.length === 1 ? `“${items[0].text.slice(0, 40)}”` : items.length + " sections"; }

async function olCopy(r = null) {
  const items = r ? olItemsFor(r) : (OL.chosen.size ? olChosenItems() : OL.rows.filter((x) => x.row && x.row.classList.contains("cur") && x.lvl && !x.title));
  if (!items.length) { toast("Choose a heading first."); return false; }
  const W = await wordModule();
  const lines = W.fromNoteLines(olLinesOf(items));
  try {
    await navigator.clipboard.write([new ClipboardItem({
      "text/html": new Blob([W.htmlText(lines)], { type: "text/html" }),
      "text/plain": new Blob([W.plainText(lines)], { type: "text/plain" }),
    })]);
  } catch (e) {
    try { await navigator.clipboard.writeText(W.plainText(lines)); } catch (e2) { toast("Couldn't copy here."); return false; }
  }
  toast(`Copied ${olDescribe(items)}, headings and all.`);
  return true;
}

// the chosen sections as a document of their own: a Word file saved where you choose; open: then worked on
async function olSaveSections(r, open = false) {
  const items = olItemsFor(r);
  if (!items.length) return null;
  const n = A.note;
  await flushSave();
  const name = md.safeName(items.length === 1 ? items[0].text : (n && n.title ? n.title() + " (sections)" : "Sections"));
  const text = md.serialize(olLinesOf(items), { dir: [] });
  const blob = await busy("Making the document…", () => wordBlob(n ? [n] : [], false, name, [[n, text]]), { after: 0 });
  if (!blob) return null;
  if (window.showSaveFilePicker) {
    let h;
    try {
      h = await window.showSaveFilePicker({ suggestedName: name + ".docx", id: "rossdraft-sections",
        types: [{ description: "Word document", accept: { [SAVE_TYPES[0][2]]: [".docx"] } }] });
    } catch (e) { if (e && e.name === "AbortError") return null; h = null; }
    if (h) {
      const w = await h.createWritable();
      await w.write(blob);
      await w.close();
      if (open) {
        await openDocFile(h);
        toast(`${olDescribe(items)} on their own, as “${h.name}”. The document you were in is unchanged.`, 6000);
      } else toast(`Saved ${olDescribe(items)} as “${h.name}”. This document is unchanged.`, 5000);
      return h.name;
    }
  }
  const saved = await saveFile(blob, name + ".docx", "Word document", ".docx", SAVE_TYPES[0][2]);
  if (saved) toast(`Saved ${olDescribe(items)} as ${saved}. This document is unchanged.`, 5000);
  return saved;
}

// Split into Project: a copy of the document made a project, its first-level headings chapters and the second-level
// ones scenes in them (as Ross Writer's). The document itself is unchanged.
async function olSplitIntoProject(scrivener = false) {
  const st = S.store, n = A.note;
  if (!n || !st) return null;
  if (!OL.rows.some((r) => !r.title && (r.lvl === 1 || r.lvl === 2)) && ![...A.page.children].some((c) => olLevel(c) === 1 || olLevel(c) === 2)) {
    dialog("Split into Project", "There are no Heading 1 or Heading 2 paragraphs to split at.");
    return null;
  }
  await flushSave();
  const name = md.safeName(n.title() || "Untitled");
  const blob = await busy("Copying the document…", () => saveAsBlob(st, n, name, ".docx"), { after: 0 });
  if (!blob) return null;
  const file = new File([blob], name + ".docx", { type: SAVE_TYPES[0][2] });
  const kind = scrivener ? "Scrivener project" : "Ross Writer project";
  const q = document.createElement("div");
  q.textContent = `A new ${kind} is made from a copy of “${n.title() || name}”: each Heading 1 a chapter, each Heading 2 ` +
    "a scene in it. The document itself stays as it is. Next, choose where the project goes.";
  if (await ask("Split into " + (scrivener ? "Scrivener " : "") + "Project", q, [["Choose Where…", "go", true]]) !== "go") return null;
  return newProject({ title: n.title() || name, start: "word", wordFile: file, scrivener });
}

// the heading the caret is under, marked (and kept in view)
function followOutline() {
  if (olTab() !== "outline" || !OL.rows.length) return;
  const sel = window.getSelection();
  const pg = A.page;
  let line = null;
  if (sel.rangeCount && pg.contains(sel.anchorNode)) {
    line = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentNode;
    while (line && line.parentNode !== pg) line = line.parentNode;
  }
  let cur = null;
  if (line) {
    for (const r of OL.rows) {
      if (!r.el || !r.lvl) continue;
      if (r.el === line || (r.el.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING)) cur = r; else break;
    }
  }
  // inside a closed branch: the branch's visible heading is marked
  while (cur && cur.hidden) {
    const i = OL.rows.indexOf(cur);
    let up = null;
    for (let k = i - 1; k >= 0; k--) { const x = OL.rows[k]; if (x.lvl && x.lvl < cur.lvl && x.scene === undefined) { up = x; break; } if (x.scene !== undefined) break; }
    cur = up;
  }
  for (const r of OL.rows) r.row.classList.toggle("cur", r === cur);
  if (cur) {
    const lr = OL.list.getBoundingClientRect(), rr = cur.row.getBoundingClientRect();
    if (rr.top < lr.top || rr.bottom > lr.bottom) OL.list.scrollTop += rr.top - lr.top - lr.height / 3;
  }
}

function olGo(r) {
  const pg = A.page;
  let el = r.el;
  if (r.scene !== undefined) el = r.el ? r.el.nextElementSibling : pg.firstElementChild;
  if (!el || !pg.contains(el)) return;
  const sc = el.closest(".scroller");
  if (document.body.classList.contains("spread")) el.scrollIntoView({ block: "nearest", inline: "start" });
  else if (sc) sc.scrollTop += el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 8;
  pg.focus({ preventScroll: true });
  ed.placeCaret(...ed.pointAt(el, 0));
  followOutline();
}

function olMenu(r, d) {
  const ro = A.page.contentEditable === "false";
  const tail = ["-", { label: "Show Levels", sub: olLevelItems }, { label: "Open All", fn: () => olAllBranches(true) },
    { label: "Close All", fn: () => olAllBranches(false) }];
  if (r.title) return showMenu(d, [{ label: "Go There", fn: () => olGo(r) }, "-",
    { label: "Split into Project…", fn: () => olSplitIntoProject(false), off: !S.store || !draftEdition() },
    { label: "Split into Scrivener Project…", fn: () => olSplitIntoProject(true), off: !S.store || !draftEdition() }, ...tail]);
  const several = OL.chosen.has(r.el) && olChosenItems().length > 1;
  if (several) {
    const k = olChosenItems().length;
    return showMenu(d, [
      { label: `Copy These ${k} Sections`, fn: () => olCopy(r), keys: "Ctrl+C" },
      { label: `Save These ${k} Sections As…`, fn: () => olSaveSections(r, false) },
      { label: `Open These ${k} Sections on Their Own…`, fn: () => olSaveSections(r, true) },
      "-",
      { label: "Leave This One Out", fn: () => olChoose(r, true) },
      { label: "Choose None", fn: () => olChoose(null) },
      { label: "Drag one of them to move them all together", fn: () => {}, off: true },
      ...tail]);
  }
  showMenu(d, [
    { label: "Go There", fn: () => olGo(r) },
    { label: OL.chosen.has(r.el) ? "Leave This One Out" : "Choose This Too", fn: () => {
      if (!OL.chosen.size && OL.anchor && OL.anchor !== r.el && OL.rows.some((x) => x.el === OL.anchor && x.lvl && !x.title)) OL.chosen.add(OL.anchor);
      olChoose(r, true); OL.anchor = r.el; } },
    "-",
    { label: "Move Up", fn: () => olStep(r, -1), off: ro },
    { label: "Move Down", fn: () => olStep(r, 1), off: ro },
    "-",
    { label: "Promote (a level higher)", fn: () => olLevelBy(r, -1), off: ro || r.lvl <= 1 },
    { label: "Demote (a level lower)", fn: () => olLevelBy(r, 1), off: ro || r.lvl >= 6 },
    "-",
    { label: "Copy Section", fn: () => olCopy(r), keys: "Ctrl+C" },
    { label: "Save Section As…", fn: () => olSaveSections(r, false) },
    { label: "Open Section on Its Own…", fn: () => olSaveSections(r, true) },
    "-",
    { label: "Split into Project…", fn: () => olSplitIntoProject(false), off: !S.store || !draftEdition() },
    { label: "Split into Scrivener Project…", fn: () => olSplitIntoProject(true), off: !S.store || !draftEdition() },
    ...tail,
  ]);
}
function draftEdition() { return !!ED.project; }

function olBefore(fn, what) {
  const p = A, pg = p.page;
  const before = pg.innerHTML;
  const ok = fn(pg);
  if (!ok) return false;
  ed.relayout(pg);
  changed(p);
  OL.undo = { page: pg, before, after: pg.innerHTML };
  renderOutline();
  if (what) toast(what + " Ctrl+Z puts it back.");
  return true;
}

function undoOutline() {
  const u = OL.undo;
  if (!u || u.page !== page || page.innerHTML !== u.after) { OL.undo = null; return false; }
  page.innerHTML = u.before;
  OL.undo = null;
  OL.chosen.clear();
  ed.relayout(page);
  changed();
  renderOutline();
  toast("Put back as it was.");
  return true;
}

// where a drop on dst puts sections: before dst (a heading, or a scene: its start), or after dst's section
function olAnchor(dst, after) {
  if (dst.scene !== undefined) {
    // a scene: at its start, after its title line
    let first = dst.el ? dst.el.nextElementSibling : A.page.firstElementChild;
    if (first && first.classList.contains("title")) first = first.nextElementSibling;
    return first;
  }
  if (dst.title) return dst.el.nextSibling;        // the title line stays first
  if (after) { const sec = olSection(dst.el); return sec[sec.length - 1].nextSibling; }
  return dst.el;
}

// move src's section to before dst (a heading, or a scene: its start), or after dst's section
function outlineMove(src, dst, after) {
  if (!src || !dst || src === dst || !src.el) return false;
  const nodes = olSection(src.el);
  const anchor = olAnchor(dst, after);
  if (nodes.includes(anchor) || (dst.el && nodes.includes(dst.el))) { toast("A heading can't go inside its own section."); return false; }
  const title = src.text;
  const ok = olBefore((pg) => {
    for (const n of nodes) pg.insertBefore(n, anchor || null);
    return true;
  }, `Moved “${title.slice(0, 40)}” and its section.`);
  if (ok) { const r = OL.rows.find((x) => x.el === nodes[0]); if (r) olGo(r); }
  return ok;
}

// 1.22.0: several sections moved together, kept in their order, to before dst or after its section (one Ctrl+Z)
function outlineMoveMany(items, dst, after) {
  items = (items || []).filter((x) => x && x.el);
  if (!items.length || !dst) return false;
  if (items.length === 1) return outlineMove(items[0], dst, after);
  const groups = items.map((x) => olSection(x.el));
  const all = new Set(groups.flat());
  const anchor = olAnchor(dst, after);
  if ((anchor && all.has(anchor)) || (dst.el && all.has(dst.el) && !(after && groups.some((g) => g[0] === dst.el)))) {
    toast("They can't go inside one of the sections being moved.");
    return false;
  }
  const heads = items.map((x) => x.el);
  const ok = olBefore((pg) => {
    for (const g of groups) for (const n of g) pg.insertBefore(n, anchor || null);
    return true;
  }, `Moved ${items.length} sections together.`);
  if (ok) {
    OL.chosen = new Set(heads);
    renderOutline();
    const r = OL.rows.find((x) => x.el === heads[0]);
    if (r) olGo(r);
  }
  return ok;
}

// Move Up / Move Down: past the heading of the same level before (or after) it, under the same heading
function olStep(r, dir) {
  const same = OL.rows.filter((x) => x.lvl && x.part === r.part && !x.title);
  const i = same.indexOf(r);
  let j = i + dir;
  while (j >= 0 && j < same.length && same[j].lvl > r.lvl) j += dir;
  const other = same[j];
  if (!other || other.lvl < r.lvl) { toast(dir < 0 ? "Already the first under its heading." : "Already the last under its heading."); return false; }
  return outlineMove(r, other, dir > 0);
}

// Promote / Demote: the heading and every heading in its section, a level higher or lower
function olLevelBy(r, by) {
  const nodes = olSection(r.el).filter((n) => olLevel(n));
  if (nodes.some((n) => olLevel(n) + by < 1 || olLevel(n) + by > 6)) { toast("It can't go any " + (by < 0 ? "higher." : "lower.")); return false; }
  return olBefore(() => { for (const n of nodes) n.dataset.kind = "h" + (olLevel(n) + by); return true; },
    `“${r.text.slice(0, 40)}” ${by < 0 ? "promoted" : "demoted"}${nodes.length > 1 ? ", with the headings under it" : ""}.`);
}
if (ED.project) { buildOutline(); if (S.settings.outline) setTimeout(renderOutline, 0); }

// ------------------------------------------------------------------ RossDraft 1.7.0: Remove Text Colours
// Coloured lettering (from Word, or a client's) taken out of the Word files: this scene, the scenes on this page,
// or every scene. (1.9.0: the page shows them now.) Compile never adds them.
async function removeColours() {
  const st = S.store;
  if (!st || typeof st.stripColours !== "function") {
    return dialog("Remove Text Colours", "Text colours are kept only in Word files: open a Ross Writer project or a Word document.\n\n" +
      "(A compiled book never has them: Compile builds the book from the text.)");
  }
  const here = A.joined ? A.joined.slice() : A.note ? [A.note] : [];
  const every = st.all().filter((n) => !(n.raw && n.raw.pdf) && !n.raw.trash);
  const btns = [];
  if (A.note && !A.joined) btns.push([st.isDoc ? "This Document" : "This Scene", "one", true]);
  if (A.joined) btns.push([`The ${here.length} Scenes on This Page`, "page", true]);
  if (every.length > 1) btns.push([`Every Scene (${every.length})`, "all", !btns.length]);
  if (!btns.length) return;
  const v = await ask("Remove Text Colours", askText("Coloured lettering is taken out of the Word files, so it's all in the usual colour. " +
    "Highlighting and links are kept.\n\n(A compiled book never has them.)"), btns);
  if (!v) return;
  const list = v === "all" ? every : here;
  await flushSave();
  let places = 0, scenes = 0;
  await busy("Removing text colours…", async () => {
    for (const n of list) {
      const k = await queue(() => st.stripColours(n));
      if (k) { places += k; scenes++; }
    }
  }, { after: 0 });
  // the pages showing them, without the colours now
  for (const p of P) if (p.note && !p.joined && list.includes(p.note) && p.page.dataset.loaded) showText(p.note.text, p);
  toast(places ? `Text colours removed: ${places} place${places === 1 ? "" : "s"} in ${scenes} ${st.isDoc ? "document" : scenes === 1 ? "scene" : "scenes"}.`
    : "No text colours found: nothing to remove.", 5000);
}

// ------------------------------------------------------------------ RossDraft 1.7.0: File ▸ Save As… (Ctrl+Shift+S)
// The page in front of you under a new name, in a folder you choose, as Word, RTF, Markdown or plain text. A Word
// file saved as Word is copied whole (comments, styles and all). A document opened by itself: the window then works
// on the new file, as a word processor does. A scene in a project: a copy, the scene staying where it is.
const SAVE_TYPES = [
  [".docx", "Word document", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  [".rtf", "Rich Text Format (RTF)", "application/rtf"],
  [".md", "Markdown", "text/markdown"],
  [".txt", "Plain text", "text/plain"],
  [".epub", "E-book (EPUB)", "application/epub+zip"],      // (1.10.0)
];
async function saveAs() {
  const st = S.store, n = A.note;
  if (!n || !st) return;
  await flushSave();
  const name = md.safeName(n.title() || "Untitled");
  const own = st.isDoc ? ((st.fileName || "").match(/\.(docx|rtf|md|markdown|txt)$/i) || [])[0] : null;
  const first = own ? own.toLowerCase().replace(".markdown", ".md") : ".docx";
  const types = [...SAVE_TYPES].sort((a, b) => (a[0] === first ? -1 : b[0] === first ? 1 : 0));
  let h = null, ext = first;
  if (window.showSaveFilePicker) {
    try {
      h = await window.showSaveFilePicker({ suggestedName: name + first, id: "rossdraft-saveas",
        types: types.map(([x, d, m]) => ({ description: d, accept: { [m]: [x] } })) });
    } catch (e) { if (e && e.name === "AbortError") return; h = null; }
    if (h) ext = ((h.name.match(/\.(docx|rtf|md|markdown|txt|epub)$/i) || [first])[0]).toLowerCase().replace(".markdown", ".md");
  } else {
    const v = await ask("Save As", askText("Save “" + name + "” as:"), SAVE_TYPES.map(([x, d]) => [d + " (" + x + ")", x, x === first]));
    if (!v) return;
    ext = v;
  }
  const blob = await busy("Saving…", () => saveAsBlob(st, n, name, ext), { after: 0 });
  if (!blob) return;
  if (!h) {
    const t = SAVE_TYPES.find((x) => x[0] === ext);
    const saved = await saveFile(blob, name + ext, t[1], ext, t[2]);
    if (saved) toast("Saved " + saved);
    return;
  }
  const w = await h.createWritable();
  await w.write(blob);
  await w.close();
  if (st.isDoc && !st.isEpub && ext !== ".epub") {
    // as a word processor: the window goes on with the new file (an e-book made of it: a copy, to read)
    await openDocFile(h);
    toast(`Saved as “${h.name}”: you're now working in it. (The first file is as it was when you last saved it.)`, 6000);
  } else toast(`Saved a copy: “${h.name}”. The ${st.isProject ? "scene stays in the project" : "note stays where it is"}.`, 5000);
  return h.name;
}

async function saveAsBlob(st, n, name, ext) {
  const parts = await joinedParts([n], []);
  if (ext === ".docx") {
    // a Word file as Word: the file itself, whole
    if (n.comments && typeof st.sceneFile === "function") {
      try {
        const got = await st.sceneFile(n.raw || {}, false);
        if (got) {
          const f = await (await got[0].getFileHandle(got[1])).getFile();
          if (/\.docx$/i.test(f.name) || f.type.includes("word")) return new Blob([await f.arrayBuffer()], { type: SAVE_TYPES[0][2] });
        }
      } catch (e) { /* made from the text instead */ }
    }
    let blob = await wordBlob([n], false, name, parts);
    if (n.comments && n.comments.length) {
      const { exportComments } = await import("./wordpatch.js?v=1.10.2");
      blob = await exportComments(await blob.arrayBuffer(), [{ title: n.title(), comments: n.comments }]);
    }
    return blob;
  }
  if (ext === ".rtf") return rtfBlob([n], false, name, parts);
  if (ext === ".epub") {
    // (1.10.0) an e-book of it, as Compile makes them: its headings (a chapter at each first-level one), italics,
    // notes, tables and pictures; its title, and your name as the author
    const C = await compileModule();
    const { lines, notes: fnotes } = await exportLines([n], false, parts);
    const bytes = async (img) => {
      try { return new Uint8Array(await (await S.store.pictureFile(img.target)).arrayBuffer()); } catch (e) {
        try { return new Uint8Array(await (await S.store.pictureFile([PICTURES, img.target[img.target.length - 1]])).arrayBuffer()); } catch (e2) { return null; }
      }
    };
    const author = (S.store && S.store.data && S.store.data.meta && S.store.data.meta.author) || S.settings.commentAuthor || "";
    return C.epubBlob(lines, { notes: fnotes, title: n.title() || name, author, title_page: true }, bytes);
  }
  const text = parts.map(([, t]) => t).join("\n");
  if (ext === ".md") return new Blob([text], { type: "text/markdown" });
  // plain text: the words, without Markdown's marks
  const plain = md.finalLines(md.parse(text)).map((ln) => {
    const t = ln.raw != null ? ln.raw : ln.runs.map((r) => (r.img ? "" : r.t || "")).join("");
    return t.split(md.OBJ).join("");
  }).join("\n");
  return new Blob([plain.replace(/\n{3,}/g, "\n\n").trim() + "\n"], { type: "text/plain" });
}

// ------------------------------------------------------------------ RossDraft 1.7.0: lists, as Ross Writer's
// Tab / Shift+Tab (and Ctrl+M / Ctrl+Shift+M) on a list item: a level in or out (bullets • ◦ ▪, numbers 1. a. i.,
// saved as Word's list levels); Restart Numbering at 1 / Continue Numbering; all in Format ▸ Bullets and
// Numbering and on right-click.

// ------------------------------------------------------------------ RossDraft 1.8.0: tables, as Ross Writer's
// A table is one line of the page (editor.js tableElement): its cells are typed in as Ross Writer's are; Tab and
// Shift+Tab go from cell to cell (Tab in the last cell adds a row); Up and Down leave the table at its top and
// foot. Insert ▸ Table… puts one in; Insert ▸ Table (and the right-click menu, in a cell) has the rows, columns,
// Make Columns Equal, Hide Table Lines and Show Table Gridlines. Saved into the scene's Word file (wordpatch:
// the table's own settings kept), or as a Markdown table in a note.
function cellAt(node) {
  const el = node && (node.nodeType === 1 ? node : node.parentElement);
  const td = el && el.closest ? el.closest("td.rcell") : null;
  return td && P.some((p) => p.page.contains(td)) ? td : null;
}
function cellOfSel() {
  const s = window.getSelection();
  return s.rangeCount ? cellAt(s.anchorNode) : null;
}
function tableOf(td) {
  const tr = td.parentElement, tb = tr.parentElement;
  return { tr, tb, line: td.closest(".tline"), r: [...tb.children].indexOf(tr), c: [...tr.children].indexOf(td) };
}
// a cell kept as paragraphs (<div class="cp">) however the typing left it
function tidyCell(td) {
  if (!td) return;
  if (!td.firstChild) { td.appendChild(cellPara()); return; }
  let loose = null;
  for (const c of [...td.childNodes]) {
    if (c.nodeType === 1 && (c.tagName === "DIV" || c.tagName === "P")) {
      loose = null;
      if (c.tagName === "P" || !c.classList.contains("cp")) {
        const d = c.tagName === "P" ? document.createElement("div") : c;
        if (d !== c) { while (c.firstChild) d.appendChild(c.firstChild); c.replaceWith(d); }
        d.className = "cp";
      }
      continue;
    }
    if (c.nodeType === 3 && !c.data && !loose) { c.remove(); continue; }
    if (c.nodeType === 1 && c.tagName === "BR" && !loose && td.childNodes.length > 1) { c.remove(); continue; }
    if (!loose) { loose = document.createElement("div"); loose.className = "cp"; c.before(loose); }
    loose.appendChild(c);
  }
}
function cellPara() {
  const d = document.createElement("div");
  d.className = "cp";
  d.appendChild(document.createElement("br"));
  return d;
}
function newCell() {
  return ed.cellElement([{ kind: null, runs: [] }]);
}
function caretInto(el, atEnd) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let t = null, last = null;
  while ((t = w.nextNode())) { if (!last && !atEnd) { last = t; break; } last = t; }
  const r = document.createRange();
  if (last) r.setStart(last, atEnd ? last.data.length : 0);
  else {
    const blk = (atEnd ? el.querySelector(".cp:last-child") : el.querySelector(".cp")) || el;
    r.setStart(blk, 0);
  }
  r.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  const host = el.closest ? el.closest("td.rcell") : null;
  (host || el).focus && (host || el).focus({ preventScroll: true });
  sel.removeAllRanges();
  sel.addRange(r);
}
function tableRO() { return page.contentEditable === "false" || !!(A.note && A.note.readOnly); }
function tableChanged() {
  // (1.13.0) merged cells drawn again (a row or column put in or taken out)
  const td = cellOfSel();
  const t = td && td.closest("table.rtable");
  for (const x of t ? [t] : page.querySelectorAll("table.rtable")) ed.applySpans(x);
  ed.relayout(page);
  changed();
}
function insertTableAt(rows, cols) {
  if (tableRO()) return;
  if (cellOfSel()) { toast("Not inside a table: put the cursor where the table should go."); return; }
  const line = caretLine();
  const cells = Array.from({ length: rows }, () => Array.from({ length: cols }, () => [{ kind: null, runs: [] }]));
  const tl = ed.lineElement({ kind: "table", runs: [], cells });
  if (line && line.dataset.kind !== "table" && !ed.lineText(line).trim() && line.previousElementSibling &&
      !line.previousElementSibling.classList.contains("jdiv")) line.replaceWith(tl);
  else if (line) line.after(tl);
  else page.appendChild(tl);
  // a line after it to go on writing in
  if (!tl.nextElementSibling || tl.nextElementSibling.classList.contains("jdiv")) tl.after(ed.lineElement({ kind: null, runs: [] }));
  caretInto(tl.querySelector("td"), false);
  tableChanged();
}
async function insertTableDialog() {
  if (tableRO()) { toast("This scene can't be changed here."); return; }
  if (cellOfSel()) { toast("Not inside a table: put the cursor where the table should go."); return; }
  const keep = ed.caret(page);
  const box = document.createElement("div");
  box.className = "cform";
  box.innerHTML = '<label>Rows<input type="number" class="trows" min="1" max="100" value="3"></label>' +
    '<label>Columns<input type="number" class="tcols" min="1" max="20" value="3"></label>';
  setTimeout(() => box.querySelector(".trows").select(), 50);
  for (const i of box.querySelectorAll("input")) i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("dialog").querySelector(".extra.main").click(); } });
  const v = await ask("Insert Table", box, [["Insert", "ok", true]]);
  if (v !== "ok") return;
  const rows = Math.max(1, Math.min(100, parseInt(box.querySelector(".trows").value, 10) || 3));
  const cols = Math.max(1, Math.min(20, parseInt(box.querySelector(".tcols").value, 10) || 3));
  page.focus();
  if (keep) ed.setCaret(page, keep);
  insertTableAt(rows, cols);
}
function tableRow(where) {
  const td = cellOfSel();
  if (!td || tableRO()) return;
  const { tr } = tableOf(td);
  const nr = document.createElement("tr");
  // (1.13.0) inside a merge that goes down: the new row is part of it too (as the row below it is)
  const below = where > 0 ? tr.nextElementSibling : tr;
  for (let k = 0; k < tr.children.length; k++) {
    const nc = newCell();
    const b = below && below.children[k];
    if (b && b.dataset.m === "u") nc.dataset.m = "u";
    else if (b && b.dataset.m === "l") {
      // merged across, in a merge that also goes down through here: the new cell too
      let i = k;
      while (i > 0 && below.children[i].dataset.m === "l") i--;
      if (below.children[i].dataset.m === "u") nc.dataset.m = "l";
    }
    nr.appendChild(nc);
  }
  if (where > 0) tr.after(nr); else tr.before(nr);
  caretInto(nr.children[Math.min(tableOf(td).c, nr.children.length - 1)], false);
  tableChanged();
}
function tableCol(where) {
  const td = cellOfSel();
  if (!td || tableRO()) return;
  const { tb, c } = tableOf(td);
  const t = tb.parentElement;
  const ws = ed.widthsOf(t);
  if (ws) {
    // (1.8.1) the new column takes half of the one it's beside
    const half = Math.max(300, Math.round(ws[c] / 2));
    ws[c] = Math.max(300, ws[c] - half);
    ws.splice(where > 0 ? c + 1 : c, 0, half);
    ed.setWidths(t, ws);
  }
  let first = null;
  for (const tr of tb.children) {
    const ref = tr.children[c];
    const nc = newCell();
    // (1.13.0) inside a merge that goes across: the new cell is part of it (as the one to its right is)
    const right = where > 0 ? ref.nextElementSibling : ref;
    if (right && right.dataset.m === "l") nc.dataset.m = "l";
    if (where > 0) ref.after(nc); else ref.before(nc);
    if (tr === td.parentElement) first = nc;
  }
  caretInto(first, false);
  tableChanged();
}
function tableDelete(what) {
  const td = cellOfSel();
  if (!td || tableRO()) return;
  const { tr, tb, line, r, c } = tableOf(td);
  const nRows = tb.children.length, nCols = tr.children.length;
  if (what === "table" || (what === "row" && nRows === 1) || (what === "col" && nCols === 1)) {
    const next = line.nextElementSibling && !line.nextElementSibling.classList.contains("jdiv") ? line.nextElementSibling : null;
    const prev = line.previousElementSibling;
    const blank = ed.lineElement({ kind: null, runs: [] });
    if (!next) line.after(blank);
    line.remove();
    const to = next || blank;
    page.focus();
    ed.placeCaret(to, 0);
    tableChanged();
    toast("Table deleted. Ctrl+Z puts it back.", 1600);
    return;
  }
  if (what === "row") {
    const to = tb.children[r + 1] || tb.children[r - 1];
    // (1.13.0) a cell merged down over the row below: that one takes its place (and its words)
    const next = tb.children[r + 1];
    if (next) [...tr.children].forEach((x, k) => {
      const y = next.children[k];
      if (y && y.dataset.m === "u" && x.dataset.m !== "u") { delete y.dataset.m; y.textContent = ""; for (const cp of [...x.childNodes]) y.appendChild(cp); if (!y.firstChild) y.appendChild(cellPara()); }
    });
    tr.remove();
    caretInto(to.children[Math.min(c, to.children.length - 1)], false);
  } else {
    const t = tb.parentElement, ws = ed.widthsOf(t);
    if (ws) {
      // (1.8.1) its width to the column beside it
      const gone = ws.splice(c, 1)[0];
      ws[Math.min(c, ws.length - 1)] += gone;
      ed.setWidths(t, ws);
    }
    for (const row of tb.children) {
      const x = row.children[c], y = row.children[c + 1];
      // (1.13.0) a cell merged across into the next column: that one takes its place
      if (x && y && y.dataset.m === "l" && x.dataset.m !== "l") { if (x.dataset.m) y.dataset.m = x.dataset.m; else delete y.dataset.m; y.textContent = ""; for (const cp of [...x.childNodes]) y.appendChild(cp); if (!y.firstChild) y.appendChild(cellPara()); }
      if (x) x.remove();
    }
    caretInto(tr.children[Math.min(c, tr.children.length - 1)], false);
  }
  tableChanged();
}
function tableEqual() {
  const td = cellOfSel();
  if (!td || tableRO()) return;
  const line = tableOf(td).line, t = line.querySelector(":scope > table");
  const ws = ed.widthsOf(t);
  const n = t.querySelector("tr").children.length;
  const total = ws ? ws.reduce((a, b) => a + b, 0) : 9000;
  ed.setWidths(t, Array(n).fill(Math.floor(total / n)));
  line.dataset.equal = "1";
  tableChanged();
  toast("Columns equal (in the Word file).", 1400);
}
function tableLines() {
  const td = cellOfSel();
  if (!td || tableRO()) return;
  const line = tableOf(td).line;
  if (line.dataset.nolines) delete line.dataset.nolines; else line.dataset.nolines = "1";
  tableChanged();
  toast(line.dataset.nolines ? "Table lines hidden." + (S.settings.gridlines ? "" : " Insert ▸ Table ▸ Show Table Gridlines shows faint guides on screen.") : "Table lines shown.", 2200);
}
function setGridlines() {
  S.settings.gridlines = !S.settings.gridlines;
  saveSettings();
  document.body.classList.toggle("gridlines", !!S.settings.gridlines);
}
// (1.13.0) Merge Cells: the cell with the one to its right (Merge Right) or below it (Merge Down), as Word does: the
// words of the cell taken in put after its own; Split Cells: a merged cell back to the cells it covered (empty)
function anchorOf(td) {
  // a covered cell: the cell it's merged into
  const tb = td.parentElement.parentElement;
  let r = [...tb.children].indexOf(td.parentElement), c = [...td.parentElement.children].indexOf(td);
  while (tb.children[r] && tb.children[r].children[c] && tb.children[r].children[c].dataset.m) {
    if (tb.children[r].children[c].dataset.m === "u") r--; else c--;
  }
  return tb.children[r].children[c];
}
function mergeCells(dir) {
  const td0 = cellOfSel();
  if (!td0 || tableRO()) return false;
  const td = anchorOf(td0);
  const { tb, r, c } = tableOf(td);
  const cs = td.colSpan || 1, rs = td.rowSpan || 1;
  const target = dir === "right" ? (tb.children[r] && tb.children[r].children[c + cs]) : (tb.children[r + rs] && tb.children[r + rs].children[c]);
  if (!target || target.dataset.m) { toast(dir === "right" ? "There's no cell to its right to merge with." : "There's no cell below it to merge with."); return false; }
  if (dir === "right" ? (target.rowSpan || 1) !== rs : (target.colSpan || 1) !== cs) {
    toast("Those cells aren't the same " + (dir === "right" ? "height" : "width") + ": they can't be merged into one."); return false;
  }
  const tr0 = tableOf(target).r, tc0 = tableOf(target).c, trs = target.rowSpan || 1, tcs = target.colSpan || 1;
  // its words after the cell's own (when it has any)
  const words = ed.readCell(target).some((p) => (p.runs || []).some((x) => (x.t || "").trim()));
  if (words) for (const cp of [...target.childNodes]) td.appendChild(cp);
  for (let rr = tr0; rr < tr0 + trs; rr++) for (let cc = tc0; cc < tc0 + tcs; cc++) {
    const x = tb.children[rr].children[cc];
    x.dataset.m = dir === "down" && cc === c ? "u" : "l";
    x.textContent = "";
    x.appendChild(cellPara());
  }
  tidyCell(td);
  caretInto(td, true);
  tableChanged();
  return true;
}
function splitCells() {
  const td0 = cellOfSel();
  if (!td0 || tableRO()) return false;
  const td = anchorOf(td0);
  const { tb, r, c } = tableOf(td);
  const cs = td.colSpan || 1, rs = td.rowSpan || 1;
  if (cs === 1 && rs === 1) { toast("That cell isn't merged."); return false; }
  for (let rr = r; rr < r + rs; rr++) for (let cc = c; cc < c + cs; cc++) delete tb.children[rr].children[cc].dataset.m;
  caretInto(td, true);
  tableChanged();
  return true;
}
function tableItems() {
  const td = cellOfSel(), ro = tableRO(), off = !td || ro;
  const line = td ? tableOf(td).line : null;
  return [
    { label: "Insert Table…", fn: insertTableDialog, off: ro || !!td || !A.note },
    "-",
    { label: "Insert Row Above", fn: () => tableRow(-1), off },
    { label: "Insert Row Below", fn: () => tableRow(1), off },
    { label: "Insert Column Left", fn: () => tableCol(-1), off },
    { label: "Insert Column Right", fn: () => tableCol(1), off },
    "-",
    { label: "Delete Row", fn: () => tableDelete("row"), off },
    { label: "Delete Column", fn: () => tableDelete("col"), off },
    { label: "Delete Table", fn: () => tableDelete("table"), off },
    "-",
    { label: "Merge with the Cell to the Right", fn: () => mergeCells("right"), off },
    { label: "Merge with the Cell Below", fn: () => mergeCells("down"), off },
    { label: "Split Merged Cells", fn: splitCells, off: off || !(td && ((anchorOf(td).colSpan || 1) > 1 || (anchorOf(td).rowSpan || 1) > 1)) },
    "-",
    { label: "Make Columns Equal", fn: tableEqual, off },
    { label: "Hide Table Lines", on: !!(line && line.dataset.nolines), fn: tableLines, off },
    { label: "Show Table Gridlines", on: !!S.settings.gridlines, fn: setGridlines },
  ];
}

// (1.8.1) a column's edge dragged, as in Ross Writer: the pointer on the line between two columns (or at the
// the table keeps its width) becomes ↔; dragging moves it, the column on the left wider and the one on the right
// narrower. Saved as the Word table's column widths.
const COL_EDGE = 5;
function colEdgeAt(e) {
  const td = e.target && e.target.closest ? e.target.closest("td.rcell") : null;
  if (!td || !P.some((p) => p.page.contains(td))) return null;
  const r = td.getBoundingClientRect();
  const tr = td.parentElement;
  let c = [...tr.children].indexOf(td);
  if (Math.abs(e.clientX - r.right) <= COL_EDGE && c < tr.children.length - 1) return { td, c };
  if (c > 0 && Math.abs(e.clientX - r.left) <= COL_EDGE) return { td: tr.children[c - 1], c: c - 1 };
  return null;
}
let colDrag = null;
document.addEventListener("pointermove", (e) => {
  if (colDrag) return;
  const at = colEdgeAt(e);
  for (const p of P) p.page.classList.toggle("coledge", !!at && p.page.contains(at.td));
}, { passive: true });
document.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const at = colEdgeAt(e);
  if (!at) return;
  const line = at.td.closest(".tline"), t = line.querySelector(":scope > table");
  const pg = line.parentElement;
  if (pg.contentEditable === "false") return;
  e.preventDefault();
  e.stopPropagation();
  const n = at.td.parentElement.children.length;
  const px = [...at.td.parentElement.children].map((c) => c.getBoundingClientRect().width);
  const tablePx = t.getBoundingClientRect().width;
  let ws = ed.widthsOf(t);
  if (!ws || ws.length !== n) {
    // the widths as they show now, out of the text's width (about 9,000 twips)
    const total = Math.round(9000 * Math.min(1, tablePx / Math.max(1, pg.getBoundingClientRect().width)));
    ws = px.map((w) => Math.round(total * w / tablePx));
  }
  const perPx = ws.reduce((a, b) => a + b, 0) / tablePx;
  colDrag = { t, line, c: at.c, x0: e.clientX, ws0: ws.slice(), perPx, last: at.c === n - 1, moved: false };
  document.body.classList.add("coldrag");
  const move = (ev) => {
    const d = Math.round((ev.clientX - colDrag.x0) * colDrag.perPx);
    const w = colDrag.ws0.slice();
    const MIN = 360;
    if (colDrag.last) w[colDrag.c] = Math.max(MIN, Math.min(colDrag.ws0[colDrag.c] + d, 9000 * 1.5));
    else {
      const dd = Math.max(MIN - w[colDrag.c], Math.min(d, w[colDrag.c + 1] - MIN));
      w[colDrag.c] += dd;
      w[colDrag.c + 1] -= dd;
    }
    colDrag.moved = true;
    ed.setWidths(colDrag.t, w);
  };
  const up = () => {
    document.removeEventListener("pointermove", move);
    document.body.classList.remove("coldrag");
    const was = colDrag;
    colDrag = null;
    if (was.moved) {
      delete was.line.dataset.equal;
      setActive(P.find((p) => p.page === pg) || A);
      tableChanged();
    }
  };
  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", up, { once: true });
  document.addEventListener("pointercancel", up, { once: true });
}, true);

// Tab and Shift+Tab: the next cell or the one before (Tab in the last cell: a new row)
function tableTab(td, d) {
  const { tr, tb, r, c } = tableOf(td);
  const cells = [...tb.querySelectorAll(":scope > tr > td")];
  const k = cells.indexOf(td) + d;
  if (k >= cells.length) {
    if (tableRO()) return;
    const nr = document.createElement("tr");
    for (let x = 0; x < tr.children.length; x++) nr.appendChild(newCell());
    tb.appendChild(nr);
    caretInto(nr.children[0], false);
    tableChanged();
    return;
  }
  if (k < 0) return;
  const to = cells[k];
  caretInto(to, false);
  // the whole of its words chosen, as Word does
  const sel = window.getSelection();
  const rr = document.createRange();
  rr.selectNodeContents(to);
  if (ed.lineText(to).trim()) { sel.removeAllRanges(); sel.addRange(rr); }
  void r; void c;
}
// Up at the top of a cell / Down at its foot: the cell above or below; out of the table at its edges
function tableEdge(td, d) {
  const sel = window.getSelection();
  const blk = (() => { let n = sel.anchorNode; while (n && n.parentNode !== td) n = n.parentNode; return n; })();
  const paras = [...td.childNodes].filter((n) => n.nodeType === 1 || (n.nodeType === 3 && n.data.trim()));
  if (paras.length > 1 && blk && blk !== (d < 0 ? paras[0] : paras[paras.length - 1])) return false;
  const { tb, line, r, c } = tableOf(td);
  const row = tb.children[r + d];
  if (row) { caretInto(row.children[Math.min(c, row.children.length - 1)], d < 0); return true; }
  let to = d < 0 ? line.previousElementSibling : line.nextElementSibling;
  if (!to || to.classList.contains("jdiv")) {
    if (tableRO()) return true;
    to = ed.lineElement({ kind: null, runs: [] });
    if (d < 0) line.before(to); else line.after(to);
    tableChanged();
  }
  page.focus();
  if (to.dataset.kind === "table") caretInto(d < 0 ? to.querySelector("tr:last-child td") : to.querySelector("td"), d < 0);
  else ed.placeCaret(...(d < 0 ? ed.pointAt(to, ed.lineText(to).length) : ed.pointAt(to, 0)));
  return true;
}
// a scene that can't be written: its tables' cells can't be typed in either
for (const p of P) {
  const sync = () => {
    const v = p.page.contentEditable === "false" ? "false" : "true";
    for (const td of p.page.querySelectorAll("td.rcell")) if (td.contentEditable !== v) td.contentEditable = v;
  };
  new MutationObserver(sync).observe(p.page, { attributes: true, attributeFilter: ["contenteditable"], childList: true });
}
window.addEventListener("keydown", (e) => {
  const td = cellOfSel();
  if (!td || !page.contains(td)) return;
  const k = e.key, mod = e.ctrlKey || e.metaKey;
  if (k === "Tab" && !mod && !e.altKey) {
    e.preventDefault();
    e.stopImmediatePropagation();
    tableTab(td, e.shiftKey ? -1 : 1);
    return;
  }
  if ((k === "ArrowUp" || k === "ArrowDown") && !mod && !e.altKey && !e.shiftKey) {
    e.stopImmediatePropagation();
    if (tableEdge(td, k === "ArrowUp" ? -1 : 1)) e.preventDefault();
    return;
  }
  if (!mod && !e.altKey && (k === "Enter" || k === "Backspace" || k === "Delete" || k.length === 1)) {
    e.stopImmediatePropagation();          // the browser's own typing in the cell
    if (tableRO()) e.preventDefault();
    return;
  }
  // what changes a whole line (headings, lists, quotes, alignment) isn't for a cell
  if (mod && !e.altKey && ((/^[1-6]$/.test(k) && !e.shiftKey) || (e.shiftKey && /^[nN78&*mM]$/.test(k)) ||
      (!e.shiftKey && /^[lLeErRjJmM]$/.test(k)))) {
    e.preventDefault();
    e.stopImmediatePropagation();
    toast("That's for a paragraph, not a table's cell.", 1400);
  }
}, true);

function caretLine() {
  const c = ed.caret(page);
  return c ? page.children[c.a.line] : null;
}
function inList() {
  const d = caretLine();
  return !!d && (d.dataset.kind === "ul" || d.dataset.kind === "ol");
}
function listItems() {
  const d = caretLine();
  const k = d && d.dataset.kind;
  const isL = k === "ul" || k === "ol";
  const ro = page.contentEditable === "false";
  return [
    { label: "Bullet List", fn: COMMANDS.ul, keys: "Ctrl+Shift+8", on: k === "ul", off: ro },
    { label: "Numbered List", fn: COMMANDS.ol, keys: "Ctrl+Shift+7", on: k === "ol", off: ro },
    "-",
    { label: "Indent a Level", fn: () => listLevel(1), keys: "Tab", off: ro || !isL },
    { label: "Back a Level", fn: () => listLevel(-1), keys: "Shift+Tab", off: ro || !isL || !(d && d.dataset.depth > 1) },
    "-",
    { label: "Restart Numbering at 1", fn: () => restartNumbering(true), off: ro || k !== "ol" || d.dataset.n === "1." || !!d.dataset.restart },
    { label: "Continue Numbering", fn: () => restartNumbering(false), off: ro || k !== "ol" || !d.dataset.restart },
  ];
}
function listLevel(by) {
  if (page.contentEditable === "false") return;
  page.focus();
  const lines = ed.selectedLines(page).filter((d) => d.dataset.kind === "ul" || d.dataset.kind === "ol");
  if (!lines.length) return;
  for (const d of lines) {
    const kind = d.dataset.kind;
    const mark = d.dataset.mark || "";
    let lead, rest;
    if (kind === "ul") {
      const body = mark.startsWith("ul:") ? mark.slice(3) : "- ";
      lead = body.match(/^\s*/)[0];
      rest = body.slice(lead.length);
    } else {
      const [l, sep] = mark.startsWith("ol:") ? mark.slice(3).split("\u0000") : ["", ". "];
      lead = l;
      rest = sep;
    }
    const now = by > 0 ? lead + "  " : lead.replace(/^( {1,2}|\t)/, "");
    if (now === lead) continue;
    const plain = kind === "ul" ? now === "" && rest === "- " : now === "" && rest === ". ";
    if (plain) delete d.dataset.mark;
    else d.dataset.mark = kind === "ul" ? "ul:" + now + rest : "ol:" + now + "\u0000" + rest;
  }
  afterEdit();
}
function restartNumbering(on) {
  const d = caretLine();
  if (!d || d.dataset.kind !== "ol" || page.contentEditable === "false") return;
  if (on) d.dataset.restart = "1"; else delete d.dataset.restart;
  afterEdit();
  toast(on ? "Numbering starts again at 1 here." : "Numbering goes on from the list above.", 1500);
}
// Tab on a list item: a level in; Shift+Tab: out (anywhere else Tab is as it was)
document.addEventListener("keydown", (e) => {
  if (!ED.project || e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
  const pg = e.target && e.target.closest && e.target.closest(".page");
  if (!pg || pg !== page || !inList()) return;
  e.preventDefault();
  e.stopPropagation();
  listLevel(e.shiftKey ? -1 : 1);
}, true);

// ------------------------------------------------------------------ RossDraft 1.7.0: Change Case (Shift+F3)
// Ross Writer's: the selection (or the word at the caret) to lowercase, UPPERCASE, Title Case, Sentence case or
// tOGGLE cASE; with no choice, the next in Word's cycle. Letter by letter in place, so formatting, comments and
// footnotes stay where they were. Ctrl+Z puts it back.
const CASE_LABELS = { lower: "lowercase", upper: "UPPERCASE", title: "Title Case", sentence: "Sentence case", toggle: "tOGGLE cASE" };
let casingMod = null;
async function changeCase(mode) {
  const p = A, pg = p.page;
  if (!p.note || pg.contentEditable === "false") return;
  const C = casingMod || (casingMod = await import("./casing.js?v=1.10.2"));
  const sel = getSelection();
  if (!sel.rangeCount || !pg.contains(sel.anchorNode)) return;
  let r = sel.getRangeAt(0).cloneRange();
  if (r.collapsed) {
    // the word at the caret
    const nd = r.startContainer;
    if (nd.nodeType !== 3) return;
    const t = nd.nodeValue;
    let a = r.startOffset, b = r.startOffset;
    while (a > 0 && /[\p{L}\p{N}'’]/u.test(t[a - 1])) a--;
    while (b < t.length && /[\p{L}\p{N}'’]/u.test(t[b])) b++;
    if (a === b) return;
    r = document.createRange();
    r.setStart(nd, a);
    r.setEnd(nd, b);
  }
  // the text nodes in the range, in order, a break between lines (for Title and Sentence case)
  const lineOf = (n) => { while (n && n.parentNode !== pg) n = n.parentNode; return n; };
  const walker = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (r.intersectsNode(n) && !(n.parentElement && n.parentElement.closest("[contenteditable=false]")) ? 1 : 2) });
  const bits = [];
  let text = "", lastLine = null;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const s0 = n === r.startContainer ? r.startOffset : 0;
    const e0 = n === r.endContainer ? r.endOffset : n.nodeValue.length;
    if (e0 <= s0) continue;
    const ln = lineOf(n);
    if (lastLine && ln !== lastLine) text += "\n";
    lastLine = ln;
    bits.push([n, s0, e0, text.length]);
    text += n.nodeValue.slice(s0, e0);
  }
  if (!bits.length) return;
  mode = mode || C.nextMode(text);
  if (!mode) return;
  const now = C.convert(text, mode);
  if (now === text || now.length !== text.length) return;
  const before = pg.innerHTML;
  // (setting a text node's words moves a range's ends inside it to its start: keep them, and put them back)
  const ends = [r.startContainer, r.startOffset, r.endContainer, r.endOffset];
  for (const [n, s0, e0, at] of bits) {
    const v = n.nodeValue;
    n.nodeValue = v.slice(0, s0) + now.slice(at, at + (e0 - s0)) + v.slice(e0);
  }
  r = document.createRange();
  r.setStart(ends[0], ends[1]);
  r.setEnd(ends[2], ends[3]);
  sel.removeAllRanges();
  sel.addRange(r);
  changed(p);
  OL.undo = { page: pg, before, after: pg.innerHTML };
  toast(CASE_LABELS[mode], 1200);
}

// ------------------------------------------------------------------ RossDraft 1.7.0: bookmarks (as Ross Writer's)
// Insert ▸ Bookmark… (Ctrl+Shift+F5): a name for the place at the caret, kept as one of Word's own bookmarks in the
// scene's file (so Word and Ross Writer see it); the project's bookmarks listed there to go to or delete, and in
// Go To (Ctrl+G).
function bookmarkName(t) {
  // Word's rule: letters, digits and _, starting with a letter, at most 40
  let s = (t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "_").replace(/[^\p{L}\p{N}_]/gu, "");
  s = s.replace(/^[^\p{L}]+/u, "");
  return s.slice(0, 40);
}

async function goToBookmark(n, bm) {
  if (A.note !== n && !(A.joined && A.joined.includes(n))) await openNote(n);
  else if (A.joined && bookOn()) await openNote(n);           // (a book as one page: scrolled to its chapter)
  await new Promise((ok) => setTimeout(ok, 120));
  // (1.10.2) a book's own bookmark: its very place
  const m = bookOn() && BK.marks.find((x) => x.id === bm.id);
  if (m) {
    const part = bookParts(A).find((p) => p.n === n);
    const line = part && part.lines[m.line];
    if (line) {
      const r = document.createRange();
      const t = ed.lineText(line);
      r.setStart(...ed.pointAt(line, Math.min(m.start, t.length)));
      r.setEnd(...ed.pointAt(line, Math.min(m.end, t.length)));
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      line.scrollIntoView({ block: "center" });
      return;
    }
  }
  goToWords(A, bm.words);
}

async function insertBookmark() {
  const st = S.store, p = A, n = p.note;
  if (!n || !st || typeof st.bookmarkOp !== "function" || !n.comments) {
    return dialog("Bookmark", "Bookmarks are kept in Word files, as Ross Writer keeps them: they're for Ross Writer projects and Word documents.");
  }
  const c = ed.caret(p.page);
  const lines = [...p.page.children].map((d) => ed.lineText(d));
  // a name from the words at the caret, as a start
  const t = c ? lines[c.a.line] || "" : "";
  const guess = bookmarkName(t.slice(c ? c.a.pos : 0).split(/\s+/).filter(Boolean).slice(0, 3).join(" "));
  const box = document.createElement("div");
  box.className = "bmbox";
  const lab = document.createElement("label");
  lab.textContent = "A name for this place (letters, digits and _; spaces become _):";
  const inp = document.createElement("input");
  inp.type = "text";
  inp.className = "wide";
  inp.value = guess;
  lab.appendChild(inp);
  const listHead = document.createElement("p");
  listHead.className = "muted";
  listHead.textContent = "Bookmarks in this " + (st.isDoc ? "document" : "project") + ":";
  const list = document.createElement("div");
  list.className = "bmlist";
  box.append(lab, listHead, list);
  const fillList = async () => {
    list.textContent = "";
    let any = false;
    for (const m of st.all()) {
      if (m.raw && m.raw.pdf) continue;
      for (const bm of await st.bookmarks(m)) {
        any = true;
        const row = document.createElement("div");
        row.className = "bmrow";
        const nm = document.createElement("span");
        nm.textContent = "🔖 " + bm.name;
        const where = document.createElement("small");
        where.textContent = m.title() + " — “" + bm.words.slice(0, 40) + "”";
        const go = document.createElement("button");
        go.type = "button";
        go.className = "small";
        go.textContent = "Go To";
        go.onclick = () => { $("dialog-close").click(); goToBookmark(m, bm); };
        const del = document.createElement("button");
        del.type = "button";
        del.className = "small";
        del.textContent = "Delete";
        del.onclick = async () => {
          await flushSave();
          await queue(() => st.bookmarkOp(m, { kind: "delete", name: bm.name }));
          toast(`Bookmark “${bm.name}” deleted.`);
          fillList();
          if (BMP.el) refreshBookmarksPane();
        };
        row.append(nm, where, go, del);
        list.appendChild(row);
      }
    }
    if (!any) list.textContent = "None yet.";
  };
  fillList();
  setTimeout(() => { inp.focus(); inp.select(); }, 0);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("dialog").querySelector("button.extra.main").click(); } });
  const v = await ask("Bookmark", box, [["Add", "add", true]]);
  if (v !== "add") return;
  const name = bookmarkName(inp.value);
  if (!name) { toast("A bookmark needs a name with a letter in it."); return; }
  if (!c) { toast("Put the caret where the bookmark goes first."); return; }
  await flushSave();
  try {
    await queue(() => st.bookmarkOp(n, { kind: "add", name, line: c.a.line, pos: c.a.pos, pageLines: [...p.page.children].map((d) => ed.lineText(d)) }));
  } catch (e) { dialog("Bookmark", (e && e.message) || String(e)); return; }
  toast(`Bookmark “${name}” added. Ctrl+G lists it, to go back to.`, 4000);
  if (BMP.el) refreshBookmarksPane();
}

// ------------------------------------------------------------------ RossDraft 1.11.0: stage 1 (as Ross Writer's)
// Insert ▸ Special Character…, Format ▸ Make Quotes Curly / Straight, Insert ▸ Link… (Ctrl+Alt+K), Format ▸ Copy /
// Paste Formatting (Ctrl+Shift+C / V), Edit ▸ Paste Special (Keep Source Formatting, Match This Document, Plain Text;
// and which of them Ctrl+V does), Edit ▸ Next / Previous Result (or Page) (Ctrl+Page Down / Up), Edit ▸ Search the
// Web (Ctrl+Alt+G).

// a place in the page kept while a dialog is open, and put back after
function keepPlace() {
  const sel = window.getSelection();
  const p = A;
  const r = sel.rangeCount && p.page.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  return () => {
    if (A !== p) setActive(p);
    p.page.focus();
    if (r) { sel.removeAllRanges(); sel.addRange(r); }
    return !!r;
  };
}
function editableHere() {
  if (!A.note) { toast("Open a scene or note first."); return false; }
  if (readOnlyHere()) return false;
  if (A.page.contentEditable === "false") { toast("This can't be changed here."); return false; }
  return true;
}

// ---- Special Character
const SPECIAL_CHARS = [
  ["Dashes and punctuation", [["—", "Em dash"], ["–", "En dash"], ["…", "Ellipsis"], ["“", "Opening double quote"],
    ["”", "Closing double quote"], ["‘", "Opening single quote"], ["’", "Apostrophe or closing single quote"],
    ["«", "Opening guillemet"], ["»", "Closing guillemet"], ["•", "Bullet"], ["·", "Middle dot"], ["†", "Dagger"],
    ["‡", "Double dagger"], ["§", "Section"], ["¶", "Paragraph mark"], ["⁂", "Asterism (a scene break)"],
    [" ", "Non-breaking space"], ["­", "Optional hyphen"], ["‑", "Non-breaking hyphen"]]],
  ["Accented letters", [..."éèêëàâäáãåçñôöóòõøîïíìûüúùÿýæœß"].map((c) => [c, c]).concat(
    [..."ÉÈÊÀÂÇÑÔÖÎÏÛÜÆŒ"].map((c) => [c, c]))],
  ["Symbols", [["£", "Pound"], ["€", "Euro"], ["$", "Dollar"], ["¢", "Cent"], ["©", "Copyright"], ["®", "Registered"],
    ["™", "Trade mark"], ["°", "Degree"], ["′", "Prime (feet, minutes)"], ["″", "Double prime (inches, seconds)"],
    ["½", "One half"], ["¼", "One quarter"], ["¾", "Three quarters"], ["×", "Times"], ["÷", "Divided by"], ["±", "Plus or minus"],
    ["≈", "About"], ["≠", "Not equal"], ["≤", "Less or equal"], ["≥", "More or equal"], ["→", "Arrow right"], ["←", "Arrow left"],
    ["✓", "Tick"], ["★", "Star"], ["♪", "Music note"], ["♥", "Heart"]]],
];
const SC_NAMES = {};
for (const [, list] of SPECIAL_CHARS) for (const [c, n] of list) SC_NAMES[c] = n;
function scLabel(c) { return c === " " ? "nbsp" : c === "­" ? "opt -" : c === "‑" ? "nb -" : c; }
async function specialCharDialog() {
  if (!editableHere()) return;
  const back = keepPlace();
  const box = document.createElement("div");
  box.className = "schars";
  let chosen = null;
  const grid = (title, chars) => {
    const h = document.createElement("div");
    h.className = "schead";
    h.textContent = title;
    const g = document.createElement("div");
    g.className = "scgrid";
    for (const c of chars) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "sc" + (c.length > 1 || scLabel(c) !== c ? " scw" : "");
      b.textContent = scLabel(c);
      b.title = SC_NAMES[c] || c;
      b.setAttribute("aria-label", SC_NAMES[c] || c);
      b.onclick = () => { chosen = c; $("dialog").querySelector(".extra.main").click(); };
      g.appendChild(b);
    }
    box.append(h, g);
  };
  const recent = (S.settings.recentChars || []).filter((c) => SC_NAMES[c]);
  if (recent.length) grid("Used lately", recent);
  for (const [title, list] of SPECIAL_CHARS) grid(title, list.map(([c]) => c));
  const v0 = ask("Special Character", box, [["Insert", "ok", true]]);
  $("dialog").querySelector(".extra.main").hidden = true;      // (a tap on a character inserts it)
  const v = await v0;
  if (v !== "ok" || !chosen) { back(); return; }
  if (!back()) { toast("Put the caret where it goes first."); return; }
  insertText(chosen);
  afterEdit();
  S.settings.recentChars = [chosen, ...(S.settings.recentChars || []).filter((c) => c !== chosen)].slice(0, 12);
  saveSettings();
}

// ---- Make Quotes Curly / Straight (the selection, or the whole page)
const Q_OPENERS = new Set([..." \t\n ([{“‘—–-/ ​"]);
const Q_ELISIONS = ["tis", "twas", "em", "cause", "til", "n'", "n’", "bout", "nuff", "round"];
function curlyFor(ch, before, after) {
  const opening = before === "" || Q_OPENERS.has(before);
  if (ch === '"') return opening ? "“" : "”";
  if (opening) {
    const low = (after || "").toLowerCase();
    if (/^\d/.test(low) || Q_ELISIONS.some((e) => low.startsWith(e) && !/\p{L}/u.test(low.slice(e.length, e.length + 1)))) return "’";
    return "‘";
  }
  return "’";
}
// the page's words as text nodes in order, with where each sits in one flat text (a line's end as "\n")
function pageBits(pg, r) {
  const bits = [];
  let text = "", lastLine = null;
  const lineOf = (n) => { while (n && n.parentNode !== pg) n = n.parentNode; return n; };
  const walker = document.createTreeWalker(pg, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      const el = n.parentElement;
      if (!el || el.closest(".fnref") || (el.closest('[contenteditable="false"]') && !el.closest("td.rcell"))) return 2;
      return 1;
    } });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const ln = lineOf(n);
    if (lastLine && ln !== lastLine) text += "\n";
    lastLine = ln;
    let s0 = 0, e0 = n.nodeValue.length;
    if (r) {
      if (!r.intersectsNode(n)) { text += n.nodeValue; continue; }
      if (n === r.startContainer) s0 = r.startOffset;
      if (n === r.endContainer) e0 = r.endOffset;
    }
    bits.push([n, s0, e0, text.length, !!(ln && ln.dataset && ln.dataset.code)]);
    text += n.nodeValue;
  }
  return { bits, text };
}
function convertQuotes(curly) {
  if (!editableHere()) return 0;
  const p = A, pg = p.page;
  const sel = window.getSelection();
  const r = sel.rangeCount && !sel.isCollapsed && pg.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
  const { bits, text } = pageBits(pg, r);
  const before = pg.innerHTML;
  const ends = r ? [r.startContainer, r.startOffset, r.endContainer, r.endOffset] : null;
  let done = 0;
  for (const [n, s0, e0, at, code] of bits) {
    if (code) continue;
    const v = n.nodeValue;
    let out = "";
    for (let k = 0; k < v.length; k++) {
      let ch = v[k];
      if (k >= s0 && k < e0) {
        const i = at + k;
        let nu = null;
        if (curly && (ch === '"' || ch === "'")) nu = curlyFor(ch, i > 0 ? text[i - 1] : "", text.slice(i + 1, i + 6));
        else if (!curly && "“”„".includes(ch)) nu = '"';
        else if (!curly && "‘’‚".includes(ch)) nu = "'";
        if (nu && nu !== ch) { ch = nu; done++; }
      }
      out += ch;
    }
    if (out !== v) n.nodeValue = out;
  }
  if (ends) { const r2 = document.createRange(); r2.setStart(ends[0], ends[1]); r2.setEnd(ends[2], ends[3]); sel.removeAllRanges(); sel.addRange(r2); }
  if (done) { changed(p); OL.undo = { page: pg, before, after: pg.innerHTML }; }
  toast(`${done ? done.toLocaleString("en") : "No"} quote${done === 1 ? "" : "s"} made ${curly ? "curly" : "straight"} in ${r ? "the selection" : "this " + (S.store && S.store.isProject && !S.store.isDoc ? "scene" : "document")}${done ? " (Ctrl+Z puts them back)" : ""}`, 3000);
  return done;
}

// ---- Link… (Ctrl+Alt+K)
function linkAtSel() {
  const sel = window.getSelection();
  if (!sel.rangeCount) return null;
  const n = sel.getRangeAt(0).startContainer;
  const el = n.nodeType === 1 ? n : n.parentElement;
  const a = el && el.closest("a[href]");
  return a && A.page.contains(a) ? a : null;
}
function cleanAddress(t) {
  t = (t || "").trim();
  if (!t) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return t;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(t)) return "mailto:" + t;
  return "https://" + t.replace(/^\/+/, "");
}
async function linkDialog() {
  if (!editableHere()) return;
  const sel = window.getSelection();
  if (!sel.rangeCount || !A.page.contains(sel.anchorNode)) { toast("Put the caret where the link goes first."); return; }
  const a = linkAtSel();
  if (a) { const r = document.createRange(); r.selectNodeContents(a); sel.removeAllRanges(); sel.addRange(r); }
  const words = sel.toString();
  const back = keepPlace();
  const box = document.createElement("div");
  box.className = "cform";
  box.innerHTML = '<label>Words to show<input type="text" class="lk-text"></label>' +
    '<label>Address (a web page, or an email address)<input type="url" class="lk-url" placeholder="www.example.com" inputmode="url"></label>';
  const ti = box.querySelector(".lk-text"), ui = box.querySelector(".lk-url");
  ti.value = words.replace(/\n/g, " ");
  ui.value = a ? a.getAttribute("href").replace(/^mailto:/, "") : (md.urlSpan(words.trim(), 0) === words.trim().length && words.trim() ? words.trim() : "");
  if (words.includes("\n")) { ti.disabled = true; ti.value = "(the chosen words)"; }
  setTimeout(() => (ti.value && !ui.value ? ui : ti.value ? ui : ti).focus(), 50);
  for (const i of [ti, ui]) i.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("dialog").querySelector(".extra.main").click(); } });
  const v = await ask(a ? "Change the Link" : "Link", box, a ? [["Remove Link", "remove"], ["OK", "ok", true]] : [["OK", "ok", true]]);
  if (!back() || !v) return;
  const before = A.page.innerHTML;
  if (v === "remove") {
    document.execCommand("unlink");
  } else {
    const href = cleanAddress(ui.value);
    if (!href) { toast("A link needs an address."); return; }
    const show = ti.disabled ? null : ti.value.trim() || ui.value.trim();
    if (show != null && show !== words) {
      // new words (or none chosen): typed in, then made the link
      insertText(show);
      const s2 = window.getSelection();
      const r = s2.getRangeAt(0);
      const n = r.startContainer;
      if (n.nodeType === 3 && r.startOffset >= show.length) {
        const rr = document.createRange();
        rr.setStart(n, r.startOffset - show.length);
        rr.setEnd(n, r.startOffset);
        s2.removeAllRanges();
        s2.addRange(rr);
      }
    }
    document.execCommand("unlink");
    document.execCommand("createLink", false, href);
    const s3 = window.getSelection();
    if (s3.rangeCount) s3.collapseToEnd();
  }
  afterEdit();
  OL.undo = { page: A.page, before, after: A.page.innerHTML };
  toast(v === "remove" ? "Link removed" : "Link made (tap it to open it)", 1500);
}

// ---- Copy Formatting / Paste Formatting (Ctrl+Shift+C / V)
let copiedFormat = null;
const FMT_TOGGLES = [["b", "bold"], ["i", "italic"], ["u", "underline"], ["s", "strikeThrough"], ["sup", "superscript"], ["sub", "subscript"]];
function textNodeAt(r) {
  let n = r.startContainer, o = r.startOffset;
  if (n.nodeType === 3) {
    if (r.collapsed && o > 0) return n;                          // (the caret: the look of the letter before it)
    if (o < n.data.length) return n;
  } else if (n.childNodes[o]) n = n.childNodes[o];
  const tw = document.createTreeWalker(A.page, NodeFilter.SHOW_TEXT);
  tw.currentNode = n;
  for (let t = n.nodeType === 3 ? tw.nextNode() : tw.nextNode(); t; t = tw.nextNode()) if (t.data.trim()) return t;
  return r.startContainer.nodeType === 3 ? r.startContainer : null;
}
function copyFormat() {
  const sel = window.getSelection();
  if (!sel.rangeCount || !A.page.contains(sel.anchorNode)) { toast("Put the caret in the words whose look you want."); return false; }
  const r = sel.getRangeAt(0);
  const t = textNodeAt(r);
  const line = t && ed.lineOf(t, A.page);
  if (!line) return false;
  const f = ed.flagsOf(t, line, /^h[1-6]$/.test(line.dataset.kind || "")).f;
  const look = [...f].filter((k) => k !== "h" && !k.startsWith("hc:"));
  if (f.has("h")) look.push("hc:" + ([...f].find((k) => k.startsWith("hc:")) || "hc:yellow").slice(3));
  // whole paragraphs chosen: their kind, alignment and spacing too
  let para = null;
  if (!r.collapsed) {
    const lines = ed.selectedLines(A.page);
    const a = ed.offsetIn(lines[0], r.startContainer, r.startOffset);
    const last = lines[lines.length - 1];
    const z = ed.offsetIn(last, r.endContainer, r.endOffset);
    if (a === 0 && z >= ed.lineText(last).length && !lines[0].dataset.code && lines[0].dataset.kind !== "table") {
      const k = lines[0].dataset.kind || null;
      para = { kind: /^(h[1-3]|quote)$/.test(k || "") ? k : null, align: lines[0].dataset.align || null, ls: lines[0].dataset.ls || null };
    }
  }
  copiedFormat = { look, para };
  const names = look.map((k) => ({ b: "bold", i: "italic", u: "underlined", s: "struck through", sup: "superscript", sub: "subscript" }[k] ||
    (k.startsWith("font:") ? k.slice(5) : k.startsWith("sz:") ? +k.slice(3) / 2 + " point" : k.startsWith("c:") ? "coloured" : k.startsWith("hc:") ? "highlighted" : ""))).filter(Boolean);
  toast(`Copied ${para ? "paragraph and text formatting" : "formatting"}${names.length ? " (" + names.join(", ") + ")" : " (plain)"}. Choose words and press Ctrl+Shift+V to give them this look.`, 3500);
  return true;
}
function pasteFormat() {
  if (!copiedFormat) { toast("Copy some formatting first (Ctrl+Shift+C)."); return false; }
  if (!editableHere() || lookRO()) return false;
  const sel = window.getSelection();
  if (!sel.rangeCount || !A.page.contains(sel.anchorNode)) return false;
  const pg = A.page;
  if (sel.isCollapsed) {
    // the word at the caret
    const r = sel.getRangeAt(0), nd = r.startContainer;
    if (nd.nodeType !== 3) { toast("Choose the words first."); return false; }
    let a = r.startOffset, b = a;
    while (a > 0 && /[\p{L}\p{N}'’-]/u.test(nd.data[a - 1])) a--;
    while (b < nd.data.length && /[\p{L}\p{N}'’-]/u.test(nd.data[b])) b++;
    if (a === b) { toast("Choose the words first."); return false; }
    const rr = document.createRange();
    rr.setStart(nd, a);
    rr.setEnd(nd, b);
    sel.removeAllRanges();
    sel.addRange(rr);
  }
  const before = pg.innerHTML;
  const spot = ed.caret(pg);                 // (each step tidies the line: the words chosen again by place)
  const again = () => { ed.setCaret(pg, spot); pg.focus(); };
  const want = new Set(copiedFormat.look);
  const para = copiedFormat.para;
  const lines = ed.selectedLines(pg).filter((d) => d.dataset.kind !== "table" && !d.dataset.code);
  if (para) {
    for (const d of lines) {
      if (/^(h[1-3]|quote)?$/.test(d.dataset.kind || "")) {
        delete d.dataset.raw;
        if (para.kind) d.dataset.kind = para.kind; else delete d.dataset.kind;
      }
      if (para.align) d.dataset.align = para.align; else delete d.dataset.align;
      if (para.ls) { d.dataset.ls = para.ls; d.style.setProperty("--ls", para.ls); } else { delete d.dataset.ls; d.style.removeProperty("--ls"); }
    }
  }
  const heading = lines.some((d) => /^h[1-6]$/.test(d.dataset.kind || ""));
  pg.focus();
  document.execCommand("styleWithCSS", false, false);
  for (const [k, cmd] of FMT_TOGGLES) {
    if (k === "b" && heading) continue;
    const on = want.has(k);
    again();
    for (let tries = 0; tries < 2 && document.queryCommandState(cmd) !== on; tries++) document.execCommand(cmd);
  }
  for (const pre of ["font:", "sz:", "c:", "hc:"]) {
    const k = [...want].find((x) => x.startsWith(pre));
    again();
    setWordsLook(pre, k ? k.slice(pre.length) : null);
  }
  again();
  afterEdit();
  OL.undo = { page: pg, before, after: pg.innerHTML };
  return true;
}

// ---- Paste Special
const PASTE_MODES = [["keep", "Keep Source Formatting", "its fonts, sizes and colours, as in the other program"],
  ["match", "Match This Document", "bold, italic, underline and links; the rest as this document"],
  ["plain", "Plain Text", "the words only, in their paragraphs"]];
function pasteMode() { const m = S.settings.pasteMode; return ["keep", "match", "plain"].includes(m) ? m : "match"; }
function setPasteMode(m) {
  S.settings.pasteMode = m;
  saveSettings();
  toast("Ctrl+V now pastes: " + PASTE_MODES.find((x) => x[0] === m)[1], 2500);
}
// what's on the clipboard (as HTML and text) made into lines, as this mode keeps them
function pastedLines(mode, html, text) {
  text = (text || "").replace(/\r\n?/g, "\n");
  if (mode === "plain") {
    const parts = text.split("\n");
    while (parts.length > 1 && !parts[parts.length - 1].trim()) parts.pop();
    return { lines: parts.map((t) => ({ kind: null, runs: t ? [{ t, f: new Set(), href: null }] : [] })), plain: parts.length === 1 };
  }
  if (html && /<[a-z]/i.test(html)) return { lines: ed.linesFromHtml(html, mode === "keep"), plain: false };
  return { lines: md.parse(text), plain: !/\n/.test(text.trim()) && !/[*_~=<#>[`]/.test(text) };
}
function pasteSpecialItems(ro) {
  return [
    ...PASTE_MODES.map(([k, l, d]) => ({ label: l, keys: k === "plain" ? "Ctrl+Alt+Shift+V" : undefined, off: ro, title: d, fn: () => pasteFromClipboard(k) })),
    "-",
    { label: "Ctrl+V Pastes:", off: true, fn: () => {} },
    ...PASTE_MODES.map(([k, l]) => ({ label: "   " + l, on: pasteMode() === k, fn: () => setPasteMode(k) })),
  ];
}

// ---- Next / Previous Result (or Page): a search's next match; with nothing searched for, the next page
// (a page: what fits on a printed page at the width the text is shown, about; a page break starts a new one)
// (1.14.0) the page, as the Word file sets it (Page Setup), here: as many lines on a page as Word puts there (its
// text's height over Word's line for the usual size and spacing), at the page's own line height; the text's width
// (Page View) the page's, at the size the words are shown
const A4_PAGE = { w: 11906, h: 16838, top: 1440, bottom: 1440, left: 1440, right: 1440, landscape: false };
function pageGeom(pg) {
  const p = P.find((q) => q.page === pg) || A;
  const n = p.note;
  let pi = (n && n.pageInfo) || A4_PAGE;
  // (Print Preview) a header or footer taller than its margin pushes the words in, as Word does
  if (pg.dataset.hfTop || pg.dataset.hfBottom) pi = { ...pi, top: Math.max(pi.top, +pg.dataset.hfTop || 0), bottom: Math.max(pi.bottom, +pg.dataset.hfBottom || 0) };
  const cs = getComputedStyle(pg);
  const fontPx = parseFloat(cs.fontSize) || 18;
  const lh = parseFloat(cs.lineHeight) || fontPx * 1.5;
  const usz = (n && n.usz) || 24;
  const k = fontPx / (usz * 10);                       // px for a twip, at the size the words are shown
  const mult = ((n && n.uline) || 240) / 240;
  const wordLine = usz * 10 * 1.15 * mult;             // a line in Word (twips): its size, a little more, its spacing
  const linesOnPage = Math.max(5, (pi.h - pi.top - pi.bottom) / wordLine);
  return { pi, k, textW: Math.max(200, (pi.w - pi.left - pi.right) * k), pageH: linesOnPage * lh };
}
// where each page ends, as Word lays them: [{ el (the paragraph the next page starts in), y (in the page), byhand }]:
// lines counted at the page's line height, the space after each paragraph, a page break or Start on New Page; a
// paragraph goes on over the page (but not one line alone at either side), a heading stays with what follows it
function pageBreaks(pg) {
  const lines = [...pg.children].filter((d) => !d.classList.contains("jdiv"));
  if (lines.length < 2) return [];
  const g = pageGeom(pg);
  const p = P.find((q) => q.page === pg) || A;
  const n = p.note || {};
  const lh = parseFloat(getComputedStyle(pg).lineHeight) || 24;
  const wordLine = (n.usz || 24) * 10 * 1.15 * ((n.uline || 240) / 240);
  const after = (n.uafter || 0) / wordLine * lh;
  const cap = g.pageH;
  const out = [];
  let used = 0;
  const pgTop = pg.getBoundingClientRect().top;
  const topOf = (d) => d.getBoundingClientRect().top - pgTop;
  const isHead = (d) => d && /^h[1-6]$/.test(d.dataset.kind || "");
  lines.forEach((d, idx) => {
    if (idx === 0) { used = 0; }
    else if (d.dataset.pagebreak || d.dataset.newpage) { out.push({ el: d, y: topOf(d) - 2, byhand: true }); used = 0; }
    const H = d.offsetHeight || lh;
    const rows = Math.max(1, Math.round(H / lh));
    const rowH = H / rows;
    for (let i = 0; i < rows; i++) {
      if (used + rowH > cap + 0.5 && used > 0) {
        let at = i;
        // not one line alone: at the bottom of a page (widow), or at the top of the next (orphan)
        if (rows > 1 && at === rows - 1) at = Math.max(0, at - 1);
        if (rows > 1 && at === 1) at = 0;
        // a heading goes over with what follows it
        if (at === 0 && idx > 0 && isHead(lines[idx - 1]) && !(lines[idx - 1].dataset.pagebreak || lines[idx - 1].dataset.newpage)) {
          const h = lines[idx - 1];
          if (!out.length || out[out.length - 1].el !== h) { out.push({ el: h, y: topOf(h) - 2, byhand: false }); used = h.offsetHeight + after; }
          used += rowH * (i - at);
        } else {
          out.push({ el: d, y: at === 0 ? topOf(d) - 2 : topOf(d) + at * rowH, byhand: false });
          used = rowH * (i - at);
        }
      }
      used += rowH;
    }
    used += after;
  });
  return out;
}
function pageStarts(pg) {
  const lines = [...pg.children].filter((d) => !d.classList.contains("jdiv"));
  if (!lines.length) return [];
  const out = [lines[0]];
  for (const b of pageBreaks(pg)) if (out[out.length - 1] !== b.el) out.push(b.el);
  return out;
}
function browse(step) {
  if (!$("findbar").hidden && FB.text.value) { findGo(step < 0); return; }
  const pg = A.page;
  if (document.body.classList.contains("spread")) {
    const sc = pg.closest(".scroller");
    if (sc) sc.scrollBy({ left: step * (sc.clientWidth - 24), behavior: "smooth" });
    return;
  }
  const starts = pageStarts(pg);
  if (!starts.length) return;
  const c = ed.caret(pg);
  const here = c ? pg.children[c.a.line] : starts[0];
  let k = 0;
  for (let i = 0; i < starts.length; i++) if (starts[i].offsetTop <= here.offsetTop) k = i;
  const n = Math.max(0, Math.min(starts.length - 1, k + step));
  const d = starts[n];
  pg.focus();
  ed.placeCaret(d, 0);
  const sc = pg.closest(".scroller");
  if (sc) sc.scrollTop += d.getBoundingClientRect().top - sc.getBoundingClientRect().top - 12;
  toast(`Page ${n + 1} of ${starts.length}`, 1200);
}

// ---- (1.14.0) Page View: the page's own width, and where each page ends (as Ross Writer's Option C: a line across
// the page, "Page N" in a tab at each end, in the margins)
function applyPageWidth() {
  const on = ED.project && document.body.classList.contains("pageview") && !document.body.classList.contains("spread");
  for (const q of P) {
    if (on && q.note) q.page.style.setProperty("--measure", Math.round(pageGeom(q.page).textW) + "px");
    else q.page.style.removeProperty("--measure");
  }
}
let pageEndsTimer = 0;
function pageEndsSoon() { clearTimeout(pageEndsTimer); pageEndsTimer = setTimeout(paintPageEnds, 250); }
function paintPageEnds() {
  const on = ED.project && document.body.classList.contains("pageview") && !document.body.classList.contains("spread") && S.settings.pageEnds !== false;
  for (const q of P) {
    const sc = q.page.closest(".scroller");
    if (!sc) continue;
    let layer = sc.querySelector(":scope > .pgmarks");
    if (!on || !q.note || !q.page.dataset.loaded) { if (layer) layer.textContent = ""; continue; }
    if (!layer) { layer = document.createElement("div"); layer.className = "pgmarks"; layer.setAttribute("aria-hidden", "true"); sc.appendChild(layer); }
    layer.textContent = "";
    const breaks = pageBreaks(q.page);
    const sr = sc.getBoundingClientRect(), pr = q.page.getBoundingClientRect();
    const left = pr.left - sr.left + sc.scrollLeft, width = pr.width;
    const pad = parseFloat(getComputedStyle(q.page).paddingLeft) || 60;
    const top0 = pr.top - sr.top + sc.scrollTop;
    breaks.forEach((b, k) => {
      const i = k + 1;
      const m = document.createElement("div");
      m.className = "pgend" + (b.byhand ? " byhand" : "");
      m.style.top = (top0 + b.y) + "px";
      m.style.left = left + "px";
      m.style.width = width + "px";
      const label = pad >= 58 ? "Page " + (i + 1) : pad >= 40 ? "p. " + (i + 1) : String(i + 1);
      for (const side of ["l", "r"]) { const t = document.createElement("span"); t.className = "pgtab " + side; t.textContent = label; t.style.maxWidth = (pad - 6) + "px"; m.appendChild(t); }
      layer.appendChild(m);
    });
  }
}
window.addEventListener("resize", () => { applyPageWidth(); pageEndsSoon(); });

// ---- (1.14.0) Format ▸ Page Setup… (as Ross Writer's Format ▸ Page): paper size, orientation, margins, written into
// the Word file (in a project: every scene's, or this one's)
const PAPERS = [["A4", 11906, 16838], ["A5", 8391, 11906], ["B5", 9979, 14175], ["US Letter", 12240, 15840], ["US Legal", 12240, 20160],
  ["Trade paperback (6 × 9 in)", 8640, 12960], ["Royal (156 × 234 mm)", 8845, 13268], ["Demy (138 × 216 mm)", 7824, 12246]];
const MARGINS = [["Normal (2.54 cm)", 1440, 1440, 1440, 1440], ["Narrow (1.27 cm)", 720, 720, 720, 720], ["Moderate (2.54 / 1.91 cm)", 1440, 1440, 1080, 1080],
  ["Wide (2.54 / 5.08 cm)", 1440, 1440, 2880, 2880]];
const cmOf = (tw) => (tw / 566.93).toFixed(2).replace(/\.?0+$/, "");
async function pageSetupDialog() {
  const n = A.note, st = S.store;
  if (!n || !st || typeof st.setPageSetup !== "function" || !Array.isArray(n.changes)) { toast("Page Setup is for Word files: open a Ross Writer project's scene or a Word document."); return; }
  const pi = { ...(n.pageInfo || A4_PAGE) };
  const portrait = [Math.min(pi.w, pi.h), Math.max(pi.w, pi.h)];
  const box = document.createElement("div");
  box.className = "cform psform";
  const pIdx = PAPERS.findIndex((x) => Math.abs(x[1] - portrait[0]) < 60 && Math.abs(x[2] - portrait[1]) < 60);
  box.innerHTML = '<label>Paper size<select class="ps-paper">' + PAPERS.map((x, i) => `<option value="${i}">${x[0]}</option>`).join("") +
    (pIdx < 0 ? `<option value="own">Its own (${cmOf(portrait[0])} × ${cmOf(portrait[1])} cm)</option>` : "") + "</select></label>" +
    '<div class="psrow"><label class="hfrow"><input type="radio" name="psor" class="ps-portrait"> Portrait</label><label class="hfrow"><input type="radio" name="psor" class="ps-landscape"> Landscape</label></div>' +
    '<label>Margins<select class="ps-mar">' + MARGINS.map((x, i) => `<option value="${i}">${x[0]}</option>`).join("") + '<option value="own">Your own</option></select></label>' +
    '<div class="psgrid">' + [["top", "Top"], ["bottom", "Bottom"], ["left", "Left"], ["right", "Right"]].map(([k, l]) => `<label>${l} (cm)<input type="number" step="0.1" min="0" max="10" class="ps-${k}"></label>`).join("") + "</div>" +
    (st.isDoc ? "" : '<label class="hfrow"><input type="checkbox" class="ps-all" checked> Every scene in the project (else this scene)</label>');
  const q = (c) => box.querySelector(c);
  q(".ps-paper").value = pIdx < 0 ? "own" : String(pIdx);
  (pi.landscape || pi.w > pi.h ? q(".ps-landscape") : q(".ps-portrait")).checked = true;
  for (const k of ["top", "bottom", "left", "right"]) q(".ps-" + k).value = cmOf(pi[k]);
  const mIdx = MARGINS.findIndex((x) => x[1] === pi.top && x[2] === pi.bottom && x[3] === pi.left && x[4] === pi.right);
  q(".ps-mar").value = mIdx < 0 ? "own" : String(mIdx);
  q(".ps-mar").addEventListener("change", () => {
    const m = MARGINS[+q(".ps-mar").value];
    if (m) ["top", "bottom", "left", "right"].forEach((k, i) => { q(".ps-" + k).value = cmOf(m[i + 1]); });
  });
  for (const k of ["top", "bottom", "left", "right"]) q(".ps-" + k).addEventListener("input", () => { q(".ps-mar").value = "own"; });
  const v = await ask("Page Setup", box, [["OK", "ok", true]]);
  if (v !== "ok") return;
  const pp = PAPERS[+q(".ps-paper").value];
  let [w, h] = pp ? [pp[1], pp[2]] : portrait;
  const land = q(".ps-landscape").checked;
  if (land) [w, h] = [h, w];
  const tw = (k) => Math.round(Math.max(0, Math.min(10, parseFloat(q(".ps-" + k).value) || 0)) * 566.93);
  const ps = { w, h, landscape: land, top: tw("top"), bottom: tw("bottom"), left: tw("left"), right: tw("right") };
  if (ps.left + ps.right > w - 1440 || ps.top + ps.bottom > h - 1440) { toast("Those margins leave too little room for the words."); return; }
  const all = !st.isDoc && q(".ps-all") && q(".ps-all").checked;
  await flushSave();
  let k = 0;
  try {
    if (all) {
      await busy("Setting every scene's page…", async () => {
        for (const x of st.all()) {
          if (!x.raw || x.raw.pdf || x.raw.trash) continue;
          try { if (await queue(() => st.setPageSetup(x, ps))) k++; } catch (e) { /* the next */ }
        }
      }, { after: 0 });
    } else if (await queue(() => st.setPageSetup(n, ps))) k = 1;
  } catch (e) { dialog("Page Setup", (e && e.message) || String(e)); return; }
  for (const qq of P) if (qq.note && !qq.joined && qq.page.dataset.loaded) showText(qq.note.text, qq);
  applyPageWidth();
  pageEndsSoon();
  toast(k ? `Page set${all ? ` in ${k} scene${k === 1 ? "" : "s"}` : ""}: ${pp ? pp[0] : "its own size"}, ${land ? "landscape" : "portrait"}` : "Nothing changed.", 3000);
}

// ---- (1.14.0) Insert ▸ Table of Contents: the headings (1 to 3) listed with their pages, as Word's contents list
// (a TOC field: Word can bring it up to date too); Update Table of Contents makes it again; a tap on a line goes to
// its heading
function pageOfEl(pg, el) {
  const top = el.getBoundingClientRect().top - pg.getBoundingClientRect().top;
  let k = 1;
  for (const b of pageBreaks(pg)) if (b.y <= top + 2) k++;
  return k;
}
// ---- (1.14.0) Print Preview: the scene as Word prints it, page by page (its paper, margins, header and footer),
// its comments listed after it if you like; and Export Comments (each with its page)
const PV = { on: false, comments: false, zoom: 1 };
function previewEl() {
  let v = $("pview");
  if (v) return v;
  v = document.createElement("div");
  v.id = "pview";
  v.hidden = true;
  v.innerHTML = '<div class="pvbar"><button type="button" class="pv-close" title="Back to the scene (Esc)">← Back</button>' +
    '<span class="pv-title"></span><span class="pv-sp"></span>' +
    '<label class="pv-c"><input type="checkbox" class="pv-comments"> Comments listed at the end</label>' +
    '<select class="pv-zoom" title="Size"><option value="0.5">50%</option><option value="0.75">75%</option><option value="1">100%</option><option value="1.25">125%</option></select>' +
    '<button type="button" class="pv-export">Export Comments…</button>' +
    '<button type="button" class="pv-print main">Print…</button></div><div class="pvsheets"></div>';
  document.body.appendChild(v);
  v.querySelector(".pv-close").onclick = closePreview;
  v.querySelector(".pv-print").onclick = () => printPreview();
  v.querySelector(".pv-export").onclick = () => exportComments();
  v.querySelector(".pv-comments").onchange = (e) => { PV.comments = e.target.checked; S.settings.pvComments = PV.comments; saveSettings(); renderPreview(); };
  v.querySelector(".pv-zoom").onchange = (e) => { PV.zoom = +e.target.value; S.settings.pvZoom = PV.zoom; saveSettings(); zoomPreview(); };
  v.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); closePreview(); } });
  return v;
}
// lines into pages: [ [y0, y1] … ] in the measured page, Word's lines and paper
function previewPages(pg) {
  const ends = pageBreaks(pg).map((b) => b.y);
  const ys = [0, ...ends, pg.scrollHeight];
  const out = [];
  for (let i = 0; i + 1 < ys.length; i++) if (ys[i + 1] - ys[i] > 1 || i === 0) out.push([ys[i], ys[i + 1]]);
  return out;
}
// a page laid out as Word would (its width, its line height, the space after each paragraph), to be measured
function measuredPage(lines, g, n) {
  const fontPx = parseFloat(getComputedStyle(A.page).fontSize) || 18;
  const mult = ((n && n.uline) || 240) / 240;
  const d = document.createElement("div");
  d.className = "page pvpage";
  d.style.cssText = `--size:${fontPx}px;--lh:${1.15 * mult};--gap:${((n && n.uafter) || 0) * g.k}px;width:${g.textW}px;` +
    `font-size:${fontPx}px;line-height:${fontPx * 1.15 * mult}px;font-family:${getComputedStyle(A.page).fontFamily}`;
  // a header's line (its distance from the paper's edge, and its own height) can need more than the margin
  const hf = PV.on && PV.hf && PV.hf.hf, pi = (n && n.pageInfo) || A4_PAGE;
  if (hf) {
    const hl = ((n && n.usz) || 24) * 10 * 1.15;
    if ((hf.header || []).some(Boolean)) d.dataset.hfTop = (pi.header || 708) + hl;
    if ((hf.footer || []).some(Boolean)) d.dataset.hfBottom = (pi.footer || 708) + hl;
  }
  for (const l of lines) d.appendChild(l);
  return d;
}
function hfText(t, page, pages, props) {
  return (t || "").replace(/\[Page\]/g, String(page)).replace(/\[Pages\]/g, String(pages)).replace(/\[Title\]/g, props.title || "")
    .replace(/\[Author\]/g, props.author || "").replace(/\[Date\]/g, new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }));
}
// the comments as lines for the page: each with its page, who and when, the words it's on, and its replies
function commentPageOf(pg, words, starts) {
  const norm = (t) => t.replace(/[^]*/g, "").replace(/[￼-]/g, "").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ");
  const want = norm(words || "").trim().slice(0, 40);
  if (!want) return null;
  const lines = [...pg.children];
  const i = lines.findIndex((d) => norm(ed.lineText(d)).includes(want));
  if (i < 0) return null;
  let k = 0;
  for (let j = 0; j < starts.length; j++) if (lines.indexOf(starts[j]) <= i) k = j;
  return k + 1;
}
function commentEntries(n, pg) {
  const cs = (n && n.comments) || [];
  const starts = pageStarts(pg);
  const out = [];
  const top = cs.filter((c) => !c.parent);
  for (const c of top) {
    const pageNo = commentPageOf(pg, c.words, starts);
    out.push({ c, reply: false, page: pageNo });
    for (const r of cs.filter((x) => x.parent === c.id)) out.push({ c: r, reply: true, page: pageNo });
  }
  return out;
}
async function printPreview() {
  if (PV.on) { await flushSave(); doPrintPreview(); return; }
  const n = A.note;
  if (!n) return;
  await flushSave();
  hideChip();
  PV.on = true;
  PV.comments = !!S.settings.pvComments;
  PV.zoom = S.settings.pvZoom || 1;
  const v = previewEl();
  v.querySelector(".pv-comments").checked = PV.comments;
  v.querySelector(".pv-zoom").value = String(PV.zoom);
  const has = !!(n.comments && n.comments.length);
  v.querySelector(".pv-c").hidden = !has;
  v.querySelector(".pv-export").hidden = !has;
  PV.hf = null;
  const st = S.store;
  if (st && typeof st.headerFooter === "function" && !(n.raw && n.raw.pdf)) {
    try { PV.hf = await queue(() => st.headerFooter(n)); } catch (e) { PV.hf = null; }
  }
  v.hidden = false;
  document.body.classList.add("previewing");
  renderPreview();
  v.tabIndex = -1;
  v.focus();
}
function closePreview() {
  PV.on = false;
  if (PV.css) { PV.css.remove(); PV.css = null; }
  const v = $("pview");
  if (v) { v.hidden = true; v.querySelector(".pvsheets").textContent = ""; }
  document.body.classList.remove("previewing");
  A.page.focus();
}
function renderPreview() {
  const v = previewEl();
  const n = A.note;
  const g = pageGeom(A.page);
  const pi = g.pi;
  const box = v.querySelector(".pvsheets");
  box.textContent = "";
  const host = A.page.closest(".scroller") || document.body;
  // the scene, measured as Word lays it out
  const src = [...A.page.children].filter((d) => d.classList.contains("ln"));
  const mp = measuredPage(src.map((d) => d.cloneNode(true)), g, n);
  mp.style.position = "absolute"; mp.style.left = "-99999px"; mp.style.top = "0"; mp.style.visibility = "hidden";
  host.appendChild(mp);
  const pages = previewPages(mp);
  // its comments, after it, on pages of their own
  let cpages = [], cp = null;
  if (PV.comments && n.comments && n.comments.length) {
    const ents = commentEntries(n, mp);
    const L = (cls, text) => { const d = document.createElement("div"); d.className = "ln " + cls; d.textContent = text; return d; };
    const lines = [L("pvch", "Comments" + (n.title ? " — " + n.title() : ""))];
    lines[0].dataset.kind = "h2";
    for (const e of ents) {
      const d = document.createElement("div");
      d.className = "ln pvcm" + (e.reply ? " reply" : "") + (e.c.done ? " done" : "");
      const who = document.createElement("div");
      who.className = "pvcwho";
      who.textContent = [e.reply ? "Reply" : (e.page ? "Page " + e.page : "Page ?"), e.c.author || "Someone", commentDate(e.c.date), e.c.done ? "resolved" : ""].filter(Boolean).join(" · ");
      d.appendChild(who);
      if (e.c.words && !e.reply) { const q = document.createElement("div"); q.className = "pvcwords"; q.textContent = "“" + e.c.words + "”"; d.appendChild(q); }
      const t = document.createElement("div");
      t.className = "pvctext";
      if (e.c.rich) richToDom(t, e.c.rich, e.c.text); else t.textContent = e.c.text || "";
      d.appendChild(t);
      lines.push(d);
    }
    cp = measuredPage(lines, g, n);
    cp.classList.add("pvcomments");
    cp.style.position = "absolute"; cp.style.left = "-99999px"; cp.style.top = "0"; cp.style.visibility = "hidden";
    host.appendChild(cp);
    cpages = previewPages(cp);
  }
  const total = pages.length + cpages.length;
  const hf = PV.hf && PV.hf.hf, props = (PV.hf && PV.hf.props) || {};
  if (!props.title) props.title = n.title ? n.title() : "";
  if (!props.author && S.settings.commentAuthor) props.author = S.settings.commentAuthor;
  const start = hf && hf.start != null ? hf.start : 1;
  const sheet = (from, [y0, y1], no) => {
    const sh = document.createElement("div");
    sh.className = "sheet";
    sh.style.width = pi.w * g.k + "px";
    sh.style.height = pi.h * g.k + "px";
    const body = document.createElement("div");
    body.className = "pvbody";
    const topT = Math.max(pi.top, +from.dataset.hfTop || 0);
    body.style.cssText = `left:${pi.left * g.k}px;top:${topT * g.k}px;width:${g.textW}px;height:${y1 - y0}px`;
    const inner = measuredPage([], g, n);
    if (from.classList.contains("pvcomments")) inner.classList.add("pvcomments");
    inner.style.position = "absolute";
    let first = null;
    for (const d of from.children) {
      const t = d.offsetTop, b = t + d.offsetHeight;
      if (b <= y0 + 1 || t >= y1 - 1) continue;
      if (!first) first = d;
      inner.appendChild(d.cloneNode(true));
    }
    if (first) {
      // (the first line's own top margin kept, as it's measured)
      inner.style.top = (first.offsetTop - y0) + "px";
      inner.firstChild.style.marginTop = getComputedStyle(first).marginTop;
    }
    body.appendChild(inner);
    sh.appendChild(body);
    const pageNo = start + no - 1;
    if (hf && !(hf.first && no === 1)) {
      const hl = ((n && n.usz) || 24) * 10 * 1.15 * g.k;
      for (const [k, at] of [["header", (pi.header || 708) * g.k + hl / 2], ["footer", pi.h * g.k - (pi.footer || 708) * g.k - hl / 2]]) {
        if (!(hf[k] || []).some((x) => x)) continue;
        const r = document.createElement("div");
        r.className = "pvhf " + k;
        r.style.cssText = `left:${pi.left * g.k}px;width:${g.textW}px;top:${at}px`;
        for (const i of [0, 1, 2]) { const c = document.createElement("span"); c.textContent = hfText((hf[k] || [])[i], pageNo, start + total - 1, props); r.appendChild(c); }
        sh.appendChild(r);
      }
    }
    const lab = document.createElement("div");
    lab.className = "pvno";
    lab.textContent = `${no} of ${total}`;
    const wrap = document.createElement("div");
    wrap.className = "sheetwrap";
    wrap.appendChild(sh);
    wrap.appendChild(lab);
    box.appendChild(wrap);
  };
  pages.forEach((r, i) => sheet(mp, r, i + 1));
  cpages.forEach((r, i) => sheet(cp, r, pages.length + i + 1));
  mp.remove();
  if (cp) cp.remove();
  const paper = (PAPERS.find((p) => Math.abs(p[1] - Math.min(pi.w, pi.h)) < 60 && Math.abs(p[2] - Math.max(pi.w, pi.h)) < 60) || ["Custom"])[0];
  v.querySelector(".pv-title").textContent = `${n.title ? n.title() : ""} · ${total} page${total === 1 ? "" : "s"} · ${paper}${pi.landscape ? ", landscape" : ""}`;
  PV.pi = pi; PV.k = g.k;
  zoomPreview();
}
function zoomPreview() {
  const v = $("pview");
  if (v) v.querySelector(".pvsheets").style.zoom = String(PV.zoom || 1);
}
function doPrintPreview() {
  const pi = PV.pi;
  if (PV.css) { PV.css.remove(); PV.css = null; }
  const st = document.createElement("style");
  st.id = "pv-css";
  // each sheet the paper's own size: no margins of the browser's own
  const wIn = pi.w / 1440, hIn = pi.h / 1440;
  st.textContent = `@page { size: ${wIn}in ${hIn}in; margin: 0; }\n@media print { #pview .pvsheets { zoom: 1 !important; } ` +
    `#pview .sheet { zoom: ${(wIn * 96) / (pi.w * PV.k)}; } }`;
  document.head.appendChild(st);
  const old = document.title;
  document.title = A.note && A.note.title ? A.note.title() : old;
  const after = () => { st.remove(); document.title = old; window.removeEventListener("afterprint", after); };
  if (window.RN_NOPRINT) { PV.css = st; document.title = old; return; }    // (tests: printed to a PDF by hand)
  window.addEventListener("afterprint", after);
  window.print();
}
// Export Comments…: a Word document (or text) of the scene's comments, each with its page
async function exportComments() {
  const n = A.note;
  if (!n || !(n.comments && n.comments.length)) { toast("There are no comments in this scene."); return; }
  await flushSave();
  const g = pageGeom(A.page);
  const host = A.page.closest(".scroller") || document.body;
  const mp = measuredPage([...A.page.children].filter((d) => d.classList.contains("ln")).map((d) => d.cloneNode(true)), g, n);
  mp.style.position = "absolute"; mp.style.left = "-99999px"; mp.style.visibility = "hidden";
  host.appendChild(mp);
  const ents = commentEntries(n, mp);
  mp.remove();
  const box = document.createElement("div");
  box.className = "cform";
  box.innerHTML = `<p>${ents.filter((e) => !e.reply).length} comment${ents.filter((e) => !e.reply).length === 1 ? "" : "s"} (with ${ents.filter((e) => e.reply).length} repl${ents.filter((e) => e.reply).length === 1 ? "y" : "ies"}), each with the page it's on.</p>` +
    '<label class="hfrow"><input type="checkbox" class="ec-done" checked> Include resolved comments</label>';
  const v = await ask("Export Comments", box, [["Word…", "docx", true], ["Text…", "txt"]]);
  if (!v) return;
  const withDone = box.querySelector(".ec-done").checked;
  const list = ents.filter((e) => withDone || !e.c.done);
  const title = n.title ? n.title() : "Comments";
  const when = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const head = (e) => [e.reply ? "Reply" : (e.page ? "Page " + e.page : "Page ?"), e.c.author || "Someone", commentDate(e.c.date), e.c.done ? "resolved" : ""].filter(Boolean).join(" · ");
  const base = md.safeName(title + " - comments");
  if (v === "txt") {
    const t = [`Comments: ${title}`, when, ""].concat(list.flatMap((e) => [(e.reply ? "    " : "") + head(e),
      ...(e.c.words && !e.reply ? ["“" + e.c.words + "”"] : []), ...(e.c.text || "").split("\n").map((x) => (e.reply ? "    " : "") + x), ""])).join("\n");
    const blob = new Blob([t], { type: "text/plain" });
    const saved = await saveFile(blob, base + ".txt", "Text", ".txt", "text/plain");
    if (saved) await offerToOpen("The comments");
    return;
  }
  const P_ = (runs, extra = {}) => ({ kind: null, depth: 1, code: false, align: null, runs: runs.map(([t, f]) => ({ t, f: new Set(f || []) })), ...extra });
  const lines = [{ kind: "h1", depth: 1, code: false, runs: [{ t: "Comments: " + title, f: new Set() }] }, P_([[when, ["i"]]])];
  for (const e of list) {
    lines.push(P_([[head(e), ["b"]]], e.reply ? { kind: "quote" } : {}));
    if (e.c.words && !e.reply) lines.push({ kind: "quote", depth: 1, code: false, runs: [{ t: "“" + e.c.words + "”", f: new Set(["i"]) }] });
    for (const x of (e.c.text || "").split("\n")) lines.push(P_([[x]], e.reply ? { kind: "quote" } : {}));
  }
  const W = await wordModule();
  const blob = await W.writeDocx(lines, async () => null, "Comments: " + title);
  const saved = await saveFile(blob, base + ".docx", "Word document", ".docx", blob.type);
  if (saved) await offerToOpen("The comments");
}
function tocLines(pg) {
  const lines = [...pg.children].filter((d) => d.classList.contains("ln"));
  const out = [];
  lines.forEach((d, i) => {
    if (i === 0) return;                                  // (the scene's or document's own title)
    const m = /^h([1-3])$/.exec(d.dataset.kind || "");
    if (!m || d.dataset.toc) return;
    const t = ed.lineText(d).replace(/[￼]/g, "").replace(/[fe]-?\d+/g, "").trim();
    if (t) out.push({ kind: null, runs: [{ t: t + "\t" + pageOfEl(pg, d), f: new Set() }], toc: m[1] });
  });
  if (out.length) { out[0].toc += "s"; out[out.length - 1].toc += "e"; }
  return out;
}
function insertToc() {
  if (!editableHere()) return;
  if (A.page.querySelector(".ln[data-toc]")) return updateToc();
  const list = tocLines(A.page);
  if (!list.length) { toast("No headings to list: make some lines Heading 1, 2 or 3 first."); return; }
  const before = A.page.innerHTML;
  const line = caretLine() || A.page.children[1] || A.page.lastElementChild;
  const c = ed.caret(A.page);
  const atStart = c && c.a.pos === 0 && line !== A.page.firstElementChild && ed.lineText(line).trim();
  if (atStart) for (const ln of list) line.before(ed.lineElement(ln));   // (at the start of a line: above it)
  else {
    let at = line;
    for (const ln of list) { const el = ed.lineElement(ln); at.after(el); at = el; }
    if (line && !ed.lineText(line).trim() && line !== A.page.firstElementChild) line.remove();
  }
  afterEdit();
  OL.undo = { page: A.page, before, after: A.page.innerHTML };
  toast(`Contents: ${list.length} heading${list.length === 1 ? "" : "s"} with their pages (Update Table of Contents makes it again)`, 3000);
}
function updateToc() {
  if (!editableHere()) return;
  const old = [...A.page.querySelectorAll(":scope > .ln[data-toc]")];
  if (!old.length) { toast("There's no contents list here (Insert ▸ Table of Contents)."); return; }
  const before = A.page.innerHTML;
  const list = tocLines(A.page);
  let at = old[0];
  const mark = document.createElement("div");
  at.before(mark);
  for (const d of old) d.remove();
  // (the pages again, with the list's own length)
  for (const ln of list) mark.before(ed.lineElement(ln));
  mark.remove();
  const again = tocLines(A.page);
  const now = [...A.page.querySelectorAll(":scope > .ln[data-toc]")];
  if (again.length === now.length) now.forEach((d, i) => d.replaceWith(ed.lineElement(again[i])));
  afterEdit();
  OL.undo = { page: A.page, before, after: A.page.innerHTML };
  toast("Contents brought up to date", 1500);
}
onPages("click", (e) => {
  const d = e.target.closest && e.target.closest(".ln[data-toc]");
  if (!d || !A.page.contains(d)) return;
  const want = ed.lineText(d).split("\t")[0].replace(/\s+\S+$/, "").trim();
  const name = (d.dataset.tocln ? JSON.parse(d.dataset.tocln).runs.map((r) => r.t).join("") : ed.lineText(d)).split("\t")[0].trim();
  const h = [...A.page.children].find((x, i) => i > 0 && /^h[1-6]$/.test(x.dataset.kind || "") && ed.lineText(x).trim() === name) ||
    [...A.page.children].find((x, i) => i > 0 && /^h[1-6]$/.test(x.dataset.kind || "") && ed.lineText(x).trim().startsWith(want));
  if (!h) return;
  e.preventDefault();
  A.page.focus();
  ed.placeCaret(h, 0);
  h.scrollIntoView({ block: "start", behavior: "smooth" });
});

// ---- Search the Web (Google; Google Books, Google Images)
function wordsToSearch() {
  const sel = window.getSelection();
  let t = sel.rangeCount && A.page.contains(sel.anchorNode) ? sel.toString() : "";
  if (!t.trim() && sel.rangeCount) {
    const r = sel.getRangeAt(0), nd = r.startContainer;
    if (nd.nodeType === 3) {
      let a = r.startOffset, b = a;
      while (a > 0 && /[\p{L}\p{N}'’-]/u.test(nd.data[a - 1])) a--;
      while (b < nd.data.length && /[\p{L}\p{N}'’-]/u.test(nd.data[b])) b++;
      t = nd.data.slice(a, b);
    }
  }
  return t.replace(/[￼-]/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
}
function searchWeb(kind) {
  const t = wordsToSearch();
  if (!t) { toast("Choose some words to search for first."); return null; }
  const url = "https://www.google.com/search?q=" + encodeURIComponent(t) + ({ books: "&tbm=bks", images: "&tbm=isch" }[kind] || "");
  window.open(url, "_blank", "noopener");
  return url;
}
function searchWebItems() {
  return [{ label: "Search Google", fn: () => searchWeb("web"), keys: "Ctrl+Alt+G" },
    { label: "Search Google Books", fn: () => searchWeb("books") },
    { label: "Search Google Images", fn: () => searchWeb("images") }];
}

// the keys
document.addEventListener("keydown", (e) => {
  if (!ED.project) return;
  const c = e.ctrlKey || e.metaKey, k = (e.key || "").toLowerCase();
  const inBox = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !$("dialog").hidden;
  let fn = null;
  if (c && e.altKey && !e.shiftKey && (e.code === "KeyK" || k === "k")) fn = linkDialog;
  else if (c && e.altKey && !e.shiftKey && (e.code === "KeyG" || k === "g")) fn = () => searchWeb("web");
  else if (c && !e.altKey && e.shiftKey && (e.code === "KeyC" || k === "c") && P.some((p) => p.page.contains(document.activeElement) || p.page === document.activeElement)) fn = copyFormat;
  else if (c && !e.altKey && e.shiftKey && (e.code === "KeyV" || k === "v") && P.some((p) => p.page === document.activeElement)) fn = pasteFormat;
  else if (c && !e.altKey && !e.shiftKey && (e.key === "PageDown" || e.key === "PageUp")) fn = () => browse(e.key === "PageDown" ? 1 : -1);
  if (!fn || inBox) return;
  e.preventDefault();
  e.stopPropagation();
  fn();
}, true);

// ------------------------------------------------------------------ RossDraft 1.12.0: tracked changes (Review)
// A Word scene or document with tracked changes is shown and edited like any other: words added underlined,
// words taken out struck through (each in the colour of who made it), formatting changes marked, a paragraph's
// end added or taken out shown with ¶. Review ▸ Next / Previous Change (Alt+Page Down / Up), Accept / Reject
// Change (Alt+Shift+A / R: then the next), Accept / Reject All, Changes… (the list), Show Changes in the Text,
// Preview Final…. Accepting and rejecting is done in the Word file itself (project.changeOp), as Word does it;
// Ctrl+Z just after takes it back. Typing isn't tracked (yet): what you type goes in as ordinary words.
const TC_KINDS = { ins: "Added", del: "Taken out", fmt: "Formatting changed", pins: "New paragraph", pdel: "Paragraphs joined",
  pfmt: "Paragraph settings changed", rowins: "Table row added", rowdel: "Table row taken out", tfmt: "Table settings changed" };
const TC_COLOURS = ["#1b6fb3", "#b3261e", "#2e7d32", "#8e24aa", "#e65100", "#00838f"];
let decisionUndo = null;
let tcChipId = null;
function tcNote() { return A.note && !A.joined ? A.note : null; }
function tcInfo(id, n = A.note) { return n && n.changes ? n.changes.find((c) => String(c.id) === String(id)) || null : null; }
function tcDate(d) {
  if (!d) return "";
  const t = new Date(d);
  return isNaN(t) ? "" : t.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: t.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
function tcLabel(c) {
  if (!c) return "A change";
  let w = (c.words || "").replace(/\s+/g, " ").trim();
  if (!w && A.page) w = [...A.page.querySelectorAll(`[data-tc="${c.id}"], [data-tf="${c.id}"]`)].map((e) => e.textContent).join("").replace(/\s+/g, " ").trim();
  return `${TC_KINDS[c.kind] || "Changed"}${c.author ? " by " + c.author : ""}${c.date ? ", " + tcDate(c.date) : ""}` +
    (w && (c.kind === "ins" || c.kind === "del" || c.kind === "fmt") ? `: “${w.length > 50 ? w.slice(0, 49) + "…" : w}”` : "");
}
// each author's colour (as Word gives each reviewer one)
function paintAuthors(pg = A.page, n = A.note) {
  if (!n || !n.changes || !n.changes.length) return;
  const authors = [...new Set(n.changes.map((c) => c.author || ""))];
  for (const e of pg.querySelectorAll("ins.tc[data-tc], del.tc[data-tc], span.tcf[data-tf], .ln[data-tcp]")) {
    const id = e.dataset.tc || e.dataset.tf || (e.dataset.tcp || "").split(" ")[0].slice(1);
    const c = tcInfo(id, n);
    const k = authors.indexOf(c ? c.author || "" : "");
    e.style.setProperty("--tcc", TC_COLOURS[Math.max(0, k) % TC_COLOURS.length]);
    e.title = tcLabel(c);
  }
}
// the changes in the page, in order: [{ id, el }] (one per id: its first place)
function changesInPage(pg = A.page) {
  const out = [], seen = new Set();
  for (const e of pg.querySelectorAll("ins.tc[data-tc], del.tc[data-tc], span.tcf[data-tf], .ln[data-tcp]")) {
    const ids = e.dataset.tcp ? e.dataset.tcp.split(" ").map((x) => x.slice(1)) : [e.dataset.tc || e.dataset.tf];
    for (const id of ids) if (!seen.has(id)) { seen.add(id); out.push({ id, el: e }); }
  }
  return out;
}
function tcRangeOf(el) {
  const r = document.createRange();
  if (el.classList.contains("ln")) {
    // a paragraph's end: the end of its words
    r.selectNodeContents(el);
    r.collapse(false);
  } else if (el.tagName === "DEL") r.selectNode(el);
  else r.selectNodeContents(el);
  return r;
}
// the change the caret is in or beside (null: none)
function changeAtCaret() {
  const sel = window.getSelection();
  if (!sel.rangeCount || !A.page.contains(sel.anchorNode)) return null;
  const r = sel.getRangeAt(0);
  const start = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
  const inEl = start && start.closest("ins.tc[data-tc], del.tc[data-tc], span.tcf[data-tf]");
  if (inEl && A.page.contains(inEl)) return { id: inEl.dataset.tc || inEl.dataset.tf, el: inEl };
  // beside one (a taken-out word can't hold the caret), or one in the selection
  const line = ed.lineOf(r.startContainer, A.page);
  if (!line) return null;
  const near = r.cloneRange();
  try {
    if (r.collapsed) {
      const c = ed.caret(A.page);
      const len = ed.lineText(line).length;
      near.setStart(...ed.pointAt(line, Math.max(0, c.a.pos - 1)));
      near.setEnd(...ed.pointAt(line, Math.min(len, c.a.pos + 1)));
    }
  } catch (e) { /* as it is */ }
  for (const e of line.querySelectorAll("ins.tc[data-tc], del.tc[data-tc], span.tcf[data-tf]")) {
    if (near.intersectsNode(e)) return { id: e.dataset.tc || e.dataset.tf, el: e };
  }
  if (line.dataset.tcp && r.collapsed && ed.caret(A.page).a.pos >= ed.lineText(line).length) return { id: line.dataset.tcp.split(" ")[0].slice(1), el: line };
  return null;
}
function showChange(ch) {
  const r = tcRangeOf(ch.el);
  const sel = window.getSelection();
  A.page.focus();
  sel.removeAllRanges();
  sel.addRange(r);
  const sc = A.page.closest(".scroller");
  const box = (ch.el.classList.contains("ln") ? ch.el : ch.el).getBoundingClientRect();
  if (sc) {
    const top = box.top - sc.getBoundingClientRect().top;
    if (top < 40 || top > sc.clientHeight - 80) sc.scrollTop += top - sc.clientHeight / 3;
  }
  changeChip(ch);
}
function changeChip(ch) {
  const c = tcInfo(ch.id);
  tcChipId = ch.id;
  const anchor = ch.el.classList.contains("ln") ? { getBoundingClientRect: () => tcRangeOf(ch.el).getBoundingClientRect() } : ch.el;
  showChip(anchor, [[tcLabel(c), null], ["Accept", () => { hideChip(); decideHere(true, ch.id); }], ["Reject", () => { hideChip(); decideHere(false, ch.id); }]]);
}
function stepChange(d) {
  const list = changesInPage();
  if (!list.length) { toast(A.note && A.note.changes && A.note.changes.length ? "No changes shown in the page (Review ▸ Changes… lists them)." : "No tracked changes here."); return null; }
  const sel = window.getSelection();
  let here = null;
  if (sel.rangeCount && A.page.contains(sel.anchorNode)) here = sel.getRangeAt(0);
  const after = (ch) => {
    if (!here) return true;
    const r = tcRangeOf(ch.el);
    return d > 0 ? r.compareBoundaryPoints(Range.START_TO_END, here) > 0 && r.compareBoundaryPoints(Range.START_TO_START, here) > 0
      : r.compareBoundaryPoints(Range.START_TO_START, here) < 0;
  };
  let ch = d > 0 ? list.find(after) : [...list].reverse().find(after);
  if (!ch) { ch = d > 0 ? list[0] : list[list.length - 1]; toast(d > 0 ? "Back to the first change" : "On to the last change", 1200); }
  showChange(ch);
  return ch;
}
async function decideIds(n, ids, accept) {
  const st = S.store;
  if (!st || typeof st.changeOp !== "function") return 0;
  const p = P.find((q) => q.note === n && !q.joined) || A;
  const c = p.page === A.page ? ed.caret(A.page) : null;
  await flushSave();
  let k = 0;
  try { k = await queue(() => st.changeOp(n, { ids, accept })); }
  catch (e) { dialog("Review", (e && e.message) || String(e)); return 0; }
  for (const q of P) if (q.note === n && !q.joined && q.page.dataset.loaded) { showText(n.text, q); }
  if (c && p === A) {
    const lines = [...A.page.children];
    const ln = lines[Math.min(c.a.line, lines.length - 1)];
    if (ln) { A.page.focus(); ed.placeCaret(...ed.pointAt(ln, Math.min(c.a.pos, ed.lineText(ln).length))); }
  }
  decisionUndo = k ? { n } : null;
  return k;
}
async function decideHere(accept, id) {
  const n = tcNote();
  if (!n) { toast(A.joined ? "Open the scene on its own to accept or reject its changes." : "Open a scene first."); return; }
  const ch = id != null ? { id } : changeAtCaret();
  if (!ch) { toast("Put the caret in a change first (or use Next Change, Alt+Page Down)."); return; }
  const k = await decideIds(n, [ch.id], accept);
  if (!k) return;
  toast(`${accept ? "Accepted" : "Rejected"} (Ctrl+Z takes it back)`, 1500);
  const next = changesInPage();
  if (next.length) stepChange(1);
}
async function decideAll(accept) {
  const st = S.store;
  if (!st || typeof st.changeOp !== "function") { toast("Tracked changes are in Word files: open a Ross Writer project or a Word document."); return; }
  const n = tcNote();
  const here = n && n.changes ? n.changes.length : 0;
  const every = st.isDoc ? [] : st.all().filter((x) => !(x.raw && x.raw.pdf) && !x.raw.trash);
  const btns = [];
  if (n && here) btns.push([`${st.isDoc ? "This Document" : "This Scene"} (${here})`, "one", true]);
  if (every.length > 1) btns.push(["Every Scene in the Project", "all", !btns.length]);
  if (!btns.length) { toast("No tracked changes here."); return; }
  const v = await ask(accept ? "Accept All Changes" : "Reject All Changes",
    askText(accept ? "Every tracked change is made part of the text: added words stay, taken-out words go, new formatting stays."
      : "Every tracked change is undone: added words go, taken-out words come back, the old formatting comes back."), btns);
  if (!v) return;
  let total = 0, scenes = 0;
  if (v === "one") { total = await decideIds(n, null, accept); scenes = total ? 1 : 0; }
  else {
    await flushSave();
    await busy(accept ? "Accepting every change…" : "Rejecting every change…", async () => {
      for (const x of every) {
        let k = 0;
        try { k = await queue(() => st.changeOp(x, { ids: null, accept })); } catch (e) { k = 0; }
        if (k) { total += k; scenes++; }
      }
    }, { after: 0 });
    for (const q of P) if (q.note && !q.joined && q.page.dataset.loaded) { showText(q.note.text, q); }
    decisionUndo = null;
  }
  toast(total ? `${total} change${total === 1 ? "" : "s"} ${accept ? "accepted" : "rejected"}${scenes > 1 ? ` in ${scenes} scenes` : ""}${v === "one" ? " (Ctrl+Z takes it back)" : ""}.`
    : "No tracked changes found.", 4000);
}
function undoDecision() {
  const u = decisionUndo;
  if (!u || A.note !== u.n) { decisionUndo = null; return false; }
  decisionUndo = null;
  (async () => {
    const c = ed.caret(A.page);
    const ok = await queue(() => S.store.undoChange(u.n));
    if (!ok) return;
    for (const q of P) if (q.note === u.n && !q.joined && q.page.dataset.loaded) { showText(u.n.text, q); }
    if (c) ed.setCaret(A.page, c);
    toast("Put back as it was.");
  })();
  return true;
}
// Review ▸ Changes…: every change in the scene, to go to, accept or reject
async function changesDialog() {
  const n = tcNote();
  if (!n) { toast(A.joined ? "Open the scene on its own to see its changes." : "Open a scene first."); return; }
  const box = document.createElement("div");
  box.className = "tclist";
  const fill = () => {
    box.textContent = "";
    const shownIds = new Set(changesInPage().map((c) => String(c.id)));
    const list = (n.changes || []).filter((c) => !c.mine || shownIds.has(String(c.id)));
    if (!list.length) { box.textContent = "No tracked changes in this " + (S.store.isDoc ? "document." : "scene."); return; }
    const inPage = new Map(changesInPage().map((c) => [String(c.id), c]));
    for (const c of list) {
      const row = document.createElement("div");
      row.className = "tcrow";
      const t = document.createElement("div");
      t.className = "tctext";
      t.textContent = tcLabel(c);
      const b = document.createElement("span");
      b.className = "tcbtns";
      const mk = (label, fn, off) => { const x = document.createElement("button"); x.type = "button"; x.textContent = label; x.disabled = !!off; x.onclick = fn; b.appendChild(x); };
      const here = inPage.get(String(c.id));
      mk("Go", () => { $("dialog-close").click(); setTimeout(() => showChange(here), 50); }, !here);
      mk("Accept", async () => { await decideIds(n, [c.id], true); fill(); });
      mk("Reject", async () => { await decideIds(n, [c.id], false); fill(); });
      row.append(t, b);
      box.appendChild(row);
    }
  };
  fill();
  const v = await ask("Tracked Changes", box, [["Accept All", "acc"], ["Reject All", "rej"]]);
  if (v === "acc" || v === "rej") {
    const k = await decideIds(n, null, v === "acc");
    toast(k ? `${k} change${k === 1 ? "" : "s"} ${v === "acc" ? "accepted" : "rejected"} (Ctrl+Z takes it back).` : "No tracked changes found.", 3000);
  }
}
// how the changes are shown: "all" (All Markup), "final" (No Markup: as if accepted), "original" (as before them;
// to read, not to type in). Ctrl+Alt+R: the next of the three.
const MARKUPS = [["all", "All Markup", "Changes shown in the text"], ["final", "No Markup (as if accepted)", "No markup: the text as it would read with every change accepted"],
  ["original", "Original (as before the changes)", "The original: the text as it was before the changes (to read: typing is off)"]];
function markupView() { const m = S.settings.markup || (S.settings.markupOff ? "final" : "all"); return MARKUPS.some((x) => x[0] === m) ? m : "all"; }
function applyMarkup() {
  const m = markupView();
  document.body.classList.toggle("nomarkup", m === "final");
  document.body.classList.toggle("origview", m === "original");
  for (const q of P) {
    if (!q.note || !q.page.dataset.loaded) continue;
    const ro = !!q.note.readOnly || (bookOn && bookOn());
    q.page.contentEditable = m === "original" || ro ? "false" : "true";
  }
}
async function setMarkup(m) {
  const was = markupView();
  if ((was === "original") !== (m === "original")) await flushSave();
  S.settings.markup = m;
  delete S.settings.markupOff;
  saveSettings();
  // into or out of Original: the scenes with changes drawn again (as they were, or as they are)
  if ((was === "original") !== (m === "original")) {
    for (const q of P) if (q.note && !q.joined && q.page.dataset.loaded && q.note.changes && q.note.changes.length) showText(q.note.text, q);
  }
  applyMarkup();
  toast(MARKUPS.find((x) => x[0] === m)[2], 2500);
}
function nextMarkup() { const k = MARKUPS.findIndex((x) => x[0] === markupView()); setMarkup(MARKUPS[(k + 1) % MARKUPS.length][0]); }
function toggleMarkup() { setMarkup(markupView() === "all" ? "final" : "all"); }
setTimeout(applyMarkup, 0);
{ const rb = document.querySelector('#menubar [data-menu="review"]'); if (rb) rb.hidden = !ED.project; }
function previewFinal() {
  const n = A.note;
  if (!n) return;
  const lines = md.finalLines(ed.readLines(A.page));
  const box = document.createElement("div");
  box.className = "tcfinal page";
  for (const ln of lines) box.appendChild(ed.lineElement(ln));
  for (const img of box.querySelectorAll("img.pic")) img.remove();
  box.style.setProperty("--usz", String(n.usz || 24));
  ask("Preview Final (every change accepted)", box, []).then(() => {});
  $("dialog-close").textContent = "Close";
}
function reviewItems() {
  const n = tcNote();
  const has = !!(A.note && A.note.changes && A.note.changes.length);
  return [
    { label: "Track Changes", on: !!S.settings.track, fn: () => toggleTrack(), keys: "Ctrl+Shift+E" },
    "-",
    { label: "Thesaurus…", fn: () => thesaurus(), keys: "Shift+F7" },
    { label: "Language…", fn: languageDialog },
    "-",
    { label: "Changes…", fn: changesDialog, off: !n },
    "-",
    { label: "Next Change", fn: () => stepChange(1), keys: "Alt+Page Down", off: !has },
    { label: "Previous Change", fn: () => stepChange(-1), keys: "Alt+Page Up", off: !has },
    "-",
    { label: "Accept Change", fn: () => decideHere(true), keys: "Alt+Shift+A", off: !has || !n },
    { label: "Reject Change", fn: () => decideHere(false), keys: "Alt+Shift+R", off: !has || !n },
    "-",
    { label: "Accept All Changes…", fn: () => decideAll(true) },
    { label: "Reject All Changes…", fn: () => decideAll(false) },
    "-",
    ...MARKUPS.map(([k, l]) => ({ label: l, on: markupView() === k, fn: () => setMarkup(k) })),
    { label: "Next Markup View", fn: nextMarkup, keys: "Ctrl+Alt+R" },
    { label: "Preview Final…", fn: previewFinal, off: !A.note },
    "-",
    { label: "Comment…", fn: addComment, keys: "Ctrl+Alt+M", off: !(A.note && A.note.comments) },
  ];
}
// Ctrl+Z straight after an accept or reject: taken back (in the Word file)
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === "z" || e.key === "Z") && decisionUndo && $("dialog").hidden && undoDecision()) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}, true);
// a tap on a change: who made it, Accept, Reject
onPages("click", (e) => {
  const el = e.target.closest && e.target.closest("ins.tc[data-tc], del.tc[data-tc], span.tcf[data-tf]");
  if (!el || !A.page.contains(el)) return;
  setTimeout(() => changeChip({ id: el.dataset.tc || el.dataset.tf, el }), 0);
});
document.addEventListener("keydown", (e) => {
  if (!ED.project || !$("dialog").hidden) return;
  const k = (e.key || "").toLowerCase();
  let fn = null;
  if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === "PageDown" || e.key === "PageUp")) fn = () => stepChange(e.key === "PageDown" ? 1 : -1);
  else if (e.altKey && (e.ctrlKey || e.metaKey) && !e.shiftKey && (e.code === "KeyR" || k === "r")) fn = nextMarkup;
  else if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === "KeyA" || k === "a")) fn = () => decideHere(true);
  else if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === "KeyR" || k === "r")) fn = () => decideHere(false);
  if (!fn) return;
  e.preventDefault();
  e.stopPropagation();
  fn();
}, true);

// ------------------------------------------------------------------ RossDraft 1.13.0: fields
// Insert ▸ Field: Page Number, Number of Pages, Date, Title, Author: Word's fields (PAGE, NUMPAGES, DATE, TITLE,
// AUTHOR), shown as their result in a box of their own; Word brings them up to date when it opens or prints the
// file. Update Fields (F9): their results here worked out again. Fields from Word (cross-references, sequence
// numbers…) are shown with the result Word last gave them.
const FIELDS = [["page", "Page Number", "PAGE"], ["pages", "Number of Pages", "NUMPAGES"], ["date", "Date", 'DATE \\@ "d MMMM yyyy"'],
  ["title", "Title", "TITLE"], ["author", "Author", "AUTHOR"]];
function fieldResult(instr, at) {
  const w = (instr || "").trim().split(/\s+/)[0].toUpperCase();
  if (w === "DATE" || w === "CREATEDATE" || w === "SAVEDATE" || w === "PRINTDATE") return new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  if (w === "TITLE") return (S.store && !S.store.isDoc && S.store.label) || (A.note && A.note.title) || "";
  if (w === "AUTHOR") return S.settings.commentAuthor || "";
  if (w === "PAGE" || w === "NUMPAGES") {
    const starts = typeof pageStarts === "function" ? pageStarts(A.page) : [];
    if (w === "NUMPAGES") return String(Math.max(1, starts.length));
    let k = 0;
    const top = at ? at.getBoundingClientRect().top : 0;
    for (let i = 0; i < starts.length; i++) if (starts[i].getBoundingClientRect().top <= top + 1) k = i;
    return String(k + 1);
  }
  return null;
}
async function insertField(kind) {
  if (!editableHere()) return;
  const def = FIELDS.find((x) => x[0] === kind);
  if (!def) return;
  if (kind === "author" && !S.settings.commentAuthor) { const a = await askAuthor(); if (!a) return; }
  const sel = window.getSelection();
  if (!sel.rangeCount || !A.page.contains(sel.anchorNode)) { toast("Put the caret where the field goes first."); return; }
  const before = A.page.innerHTML;
  const r = sel.getRangeAt(0);
  r.deleteContents();
  const sp = document.createElement("span");
  sp.className = "fld";
  sp.contentEditable = "false";
  sp.dataset.fld = encodeURIComponent(def[2]);
  sp.title = "Field: " + def[2];
  r.insertNode(sp);
  sp.textContent = fieldResult(def[2], sp) || "[" + def[2].split(" ")[0] + "]";
  const r2 = document.createRange();
  r2.setStartAfter(sp);
  r2.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r2);
  afterEdit();
  OL.undo = { page: A.page, before, after: A.page.innerHTML };
}
function updateFields() {
  const list = [...A.page.querySelectorAll("span.fld[data-fld]")];
  let k = 0;
  for (const sp of list) {
    let ins = "";
    try { ins = decodeURIComponent(sp.dataset.fld); } catch (e) { continue; }
    const v = fieldResult(ins, sp);
    if (v != null && v !== sp.textContent) { sp.textContent = v; k++; }
  }
  if (k) afterEdit();
  toast(list.length ? `${list.length} field${list.length === 1 ? "" : "s"}${k ? ", " + k + " brought up to date" : ", all up to date"}` : "No fields here.", 2000);
  return k;
}
function fieldItems() {
  return [...FIELDS.map(([k, l]) => ({ label: l, fn: () => insertField(k) })), "-", { label: "Update Fields", fn: updateFields, keys: "F9" }];
}
document.addEventListener("keydown", (e) => {
  if (!ED.project || e.key !== "F9" || e.ctrlKey || e.altKey || e.metaKey || !$("dialog").hidden) return;
  if (!P.some((p) => p.page === document.activeElement)) return;
  e.preventDefault();
  updateFields();
}, true);

// ------------------------------------------------------------------ RossDraft 1.13.0: Header and Footer… (as Ross Writer)
// The Word file's header and footer: left, centre and right text with the fields [Page], [Pages], [Title], [Author],
// [Date]; layouts to start from; nothing on the first page; numbering's first number. Saved as real Word headers and
// footers (Word keeps their numbers up to date). In a project, each scene's file has its own; Compile uses the
// first scene's.
const HF_PRESETS = [["", "Choose a layout…"], ["bc", "Page number, bottom centre"], ["br", "Page number, bottom right"],
  ["of", "“Page 3 of 220”, bottom centre"], ["ms", "Manuscript: Surname / Title / page, top right"],
  ["tt", "Title top centre, page bottom centre"], ["none", "No headers or footers"]];
async function headerFooterDialog() {
  const n = A.note;
  const st = S.store;
  if (!n || !st || typeof st.headerFooter !== "function" || (n.raw && n.raw.pdf)) { toast("Headers and footers are in Word files: open a Ross Writer project's scene or a Word document."); return; }
  await flushSave();
  let got;
  try { got = await queue(() => st.headerFooter(n)); } catch (e) { got = null; }
  if (!got) { toast("This scene's Word file can't be read."); return; }
  const { hf, props, elaborate } = got;
  if (!props.author && S.settings.commentAuthor) props.author = S.settings.commentAuthor;
  if (!props.title) props.title = st.isDoc ? n.title : st.label || n.title;
  const box = document.createElement("div");
  box.className = "cform hfform";
  box.innerHTML = (elaborate ? '<div class="hfwarn">This file’s own headers or footers have more in them (pictures, tables, several sections). They’re kept as they are unless you press OK here, which puts the simple ones below in their place.</div>' : "") +
    '<label>Title<input type="text" class="hf-title"></label><label>Author<input type="text" class="hf-author"></label>' +
    '<label>Layout<select class="hf-preset">' + HF_PRESETS.map(([k, l]) => `<option value="${k}">${l}</option>`).join("") + "</select></label>" +
    '<div class="hfgrid"><span></span><span>Left</span><span>Centre</span><span>Right</span>' +
    ["header", "footer"].map((k) => `<span>${k === "header" ? "Header" : "Footer"}</span>` + [0, 1, 2].map((i) => `<input type="text" class="hf-${k}${i}">`).join("")).join("") + "</div>" +
    '<div class="hfins">Insert: ' + [["Page", "Page Number"], ["Pages", "Number of Pages"], ["Title", "Title"], ["Author", "Author"], ["Date", "Date"]]
      .map(([k, l]) => `<button type="button" data-f="${k}">${l}</button>`).join("") + "</div>" +
    '<label class="hfrow"><input type="checkbox" class="hf-first"> Different first page (nothing on page 1)</label>' +
    '<label class="hfrow">Start numbering at <input type="number" class="hf-start" min="0" max="9999" style="width:6em"></label>' +
    '<div class="hfhint">Fields show as [Page], [Title]… here, and as the real values when the file is printed or opened in Word.</div>';
  const q = (c) => box.querySelector(c);
  q(".hf-title").value = props.title || "";
  q(".hf-author").value = props.author || "";
  for (const k of ["header", "footer"]) for (const i of [0, 1, 2]) q(`.hf-${k}${i}`).value = hf[k][i] || "";
  q(".hf-first").checked = !!hf.first;
  q(".hf-start").value = String(hf.start == null ? 1 : hf.start);
  let last = q(".hf-footer1");
  for (const inp of box.querySelectorAll(".hfgrid input")) inp.addEventListener("focus", () => { last = inp; });
  for (const b of box.querySelectorAll(".hfins button")) b.addEventListener("click", () => {
    const t = "[" + b.dataset.f + "]";
    const a = last.selectionStart ?? last.value.length, z = last.selectionEnd ?? a;
    last.value = last.value.slice(0, a) + t + last.value.slice(z);
    last.focus();
    last.setSelectionRange(a + t.length, a + t.length);
  });
  q(".hf-preset").addEventListener("change", () => {
    const v = q(".hf-preset").value;
    const set = (h, f, first) => {
      for (const i of [0, 1, 2]) { q(".hf-header" + i).value = h[i]; q(".hf-footer" + i).value = f[i]; }
      if (first != null) q(".hf-first").checked = first;
    };
    const sur = (q(".hf-author").value.trim().split(/\s+/).pop() || "Surname");
    if (v === "bc") set(["", "", ""], ["", "[Page]", ""], false);
    else if (v === "br") set(["", "", ""], ["", "", "[Page]"], false);
    else if (v === "of") set(["", "", ""], ["", "Page [Page] of [Pages]", ""], false);
    else if (v === "ms") set(["", "", sur + " / [Title] / [Page]"], ["", "", ""], true);
    else if (v === "tt") set(["", "[Title]", ""], ["", "[Page]", ""], false);
    else if (v === "none") set(["", "", ""], ["", "", ""], false);
  });
  const v = await ask("Header and Footer", box, [["OK", "ok", true]]);
  if (v !== "ok") return;
  const nhf = { header: [0, 1, 2].map((i) => q(".hf-header" + i).value), footer: [0, 1, 2].map((i) => q(".hf-footer" + i).value),
    first: q(".hf-first").checked, start: Math.max(0, parseInt(q(".hf-start").value, 10) || 0) };
  const nprops = { title: q(".hf-title").value.trim(), author: q(".hf-author").value.trim() };
  try { await queue(() => st.setHeaderFooter(n, nhf, nprops)); }
  catch (e) { dialog("Header and Footer", (e && e.message) || String(e)); return; }
  for (const qq of P) if (qq.note === n && !qq.joined && qq.page.dataset.loaded) showText(n.text, qq);
  toast("Header and footer saved into the Word file", 2000);
}

// ------------------------------------------------------------------ RossDraft 1.13.0: Track Changes (recording)
// Review ▸ Track Changes (Ctrl+Shift+E): in a Word scene or document, what you type goes in as an addition and what
// you delete stays, struck through, as a deletion, each under your name (Insert ▸ Your Name for Comments) and the
// time, as Word records them; Enter marks a new paragraph end, joining two paragraphs a taken-out one. Deleting
// your own addition takes it away. Pasting goes in as an addition (its words and paragraphs). Formatting isn't
// recorded. While it's on, Ctrl+Z / Ctrl+Y take back and redo these, step by step.
const TRK = { undo: [], redo: [] };
function trackWanted() { return !!(ED.project && S.settings.track); }
function trackingHere(p = A) {
  return trackWanted() && p.note && Array.isArray(p.note.changes) && !p.joined && p.page.contentEditable === "true" && !(p.note.readOnly);
}
function showTracking() {
  const b = $("tracking");
  if (b) b.hidden = !trackWanted();
}
async function toggleTrack(on) {
  const want = on == null ? !S.settings.track : !!on;
  if (want && !S.settings.commentAuthor) { const a = await askAuthor(); if (!a) return; }
  S.settings.track = want;
  saveSettings();
  showTracking();
  TRK.undo.length = 0;
  TRK.redo.length = 0;
  toast(want ? (A.note && Array.isArray(A.note.changes) ? "Track Changes on: what you type and delete is marked, under " + S.settings.commentAuthor
    : "Track Changes on (for Word scenes and documents)") : "Track Changes off", 2500);
}
$("tracking") && $("tracking").addEventListener("click", () => toggleTrack(false));
setTimeout(showTracking, 0);
// a new change, under your name, now
function newChangeId(kind) {
  const n = A.note;
  let max = 0;
  for (const c of n.changes) if (/^\d+$/.test(String(c.id))) max = Math.max(max, +c.id);
  for (const e of A.page.querySelectorAll("[data-tc], [data-tf]")) max = Math.max(max, +(e.dataset.tc || e.dataset.tf) || 0);
  for (const e of A.page.querySelectorAll("[data-tcp]")) for (const t of e.dataset.tcp.split(" ")) max = Math.max(max, +t.slice(1) || 0);
  const id = String(Math.max(max + 1, 1001));
  n.changes.push({ id, kind, author: S.settings.commentAuthor || "", date: new Date().toISOString().replace(/\.\d+Z$/, "Z"), words: "", mine: true });
  return id;
}
function isMine(el) {
  const c = el && tcInfo(el.dataset.tc);
  return !!(c && c.mine);
}
function trkSnap() {
  TRK.undo.push({ html: A.page.innerHTML, c: ed.caret(A.page), changes: A.note.changes.slice() });
  if (TRK.undo.length > 100) TRK.undo.shift();
  TRK.redo.length = 0;
}
function trkDone() {
  paintAuthors(A.page, A.note);
  afterEdit();
}
// put text in at the caret as an addition (yours goes on growing as you type)
function trackInsert(text) {
  const sel = window.getSelection();
  if (!sel.rangeCount || !text) return false;
  let r = sel.getRangeAt(0);
  if (!r.collapsed) { trackDeleteRange(r, false); r = sel.getRangeAt(0); r.collapse(false); }
  const node = r.startContainer, off = r.startOffset;
  const el = node.nodeType === 1 ? node : node.parentElement;
  const host = el && el.closest("ins.tc[data-tc]");
  if (host && A.page.contains(host) && isMine(host)) {
    // in your own addition: the words go in there
    if (node.nodeType === 3) { node.insertData(off, text); placeAt(node, off + text.length); }
    else { const t = document.createTextNode(text); r.insertNode(t); placeAt(t, text.length); }
    return true;
  }
  // just after your own addition: on the end of it
  const before = node.nodeType === 3 ? (off === 0 ? node.previousSibling : null) : node.childNodes[off - 1];
  if (before && before.nodeType === 1 && before.matches && before.matches("ins.tc[data-tc]") && isMine(before)) {
    const last = before.lastChild && before.lastChild.nodeType === 3 ? before.lastChild : before.appendChild(document.createTextNode(""));
    last.appendData(text);
    placeAt(last, last.data.length);
    return true;
  }
  // in someone else's addition: it's split round yours
  if (host && A.page.contains(host)) {
    const tail = document.createRange();
    tail.setStart(node, off);
    tail.setEnd(host, host.childNodes.length);
    const rest = host.cloneNode(false);
    rest.appendChild(tail.extractContents());
    host.after(rest);
    r = document.createRange();
    r.setStartAfter(host);
    r.collapse(true);
  }
  const ins = document.createElement("ins");
  ins.className = "tc";
  ins.dataset.tc = newChangeId("ins");
  ins.textContent = text;
  r.insertNode(ins);
  placeAt(ins.firstChild, text.length);
  return true;
}
function placeAt(node, off) {
  const sel = window.getSelection();
  const r = document.createRange();
  r.setStart(node, off);
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
}
// a range taken out: your own additions in it go; the rest stays, marked; a paragraph end crossed is marked
function trackDeleteRange(range, backward) {
  const pg = A.page;
  const lines = [...pg.children];
  const l0 = ed.lineOf(range.startContainer, pg), l1 = ed.lineOf(range.endContainer, pg);
  const i0 = lines.indexOf(l0), i1 = lines.indexOf(l1);
  if (i0 < 0 || i1 < 0) return false;
  let id = null;
  const delId = () => (id = id || newChangeId("del"));
  const made = [];
  // the text nodes in the range (not in a deletion already)
  const tw = document.createTreeWalker(range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentNode,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const items = [];
  for (let n = tw.currentNode; n; n = tw.nextNode()) {
    if (!range.intersectsNode(n)) continue;
    if (n.nodeType === 1) {
      // a field, a picture or a note's mark: taken out whole
      if ((n.matches("span.fld, img, .fnref") && !n.closest("del.tc")) && range.intersectsNode(n)) {
        const rr = document.createRange(); rr.selectNode(n);
        if (range.compareBoundaryPoints(Range.START_TO_START, rr) <= 0 && range.compareBoundaryPoints(Range.END_TO_END, rr) >= 0) items.push([n, null, null]);
      }
      continue;
    }
    const p = n.parentElement;
    if (!p || p.closest("del.tc, span.fld, .fnref") || p.closest('[contenteditable="false"]:not(.page)')) continue;
    const s0 = n === range.startContainer ? range.startOffset : 0;
    const e0 = n === range.endContainer ? range.endOffset : n.data.length;
    if (e0 > s0) items.push([n, s0, e0]);
  }
  for (const [n, s0, e0] of items) {
    if (s0 == null) {
      const del = document.createElement("del");
      del.className = "tc"; del.contentEditable = "false"; del.dataset.tc = delId();
      n.before(del); del.appendChild(n);
      made.push(del);
      continue;
    }
    const host = n.parentElement.closest("ins.tc[data-tc]");
    if (host && isMine(host)) {
      n.deleteData(s0, e0 - s0);
      if (!host.textContent) host.remove();
      continue;
    }
    let seg = n;
    if (e0 < seg.data.length) seg.splitText(e0);
    if (s0 > 0) seg = seg.splitText(s0);
    const del = document.createElement("del");
    del.className = "tc"; del.contentEditable = "false"; del.dataset.tc = delId();
    seg.before(del); del.appendChild(seg);
    made.push(del);
  }
  // yours side by side: one deletion (as Word keeps them)
  const sib = (el, dir) => { let x = dir < 0 ? el.previousSibling : el.nextSibling; while (x && x.nodeType === 3 && !x.data) x = dir < 0 ? x.previousSibling : x.nextSibling; return x; };
  for (const del of made) {
    if (!del.isConnected) continue;
    for (const dir of [-1, 1]) {
      const o = sib(del, dir);
      if (o && o.nodeType === 1 && o.matches("del.tc[data-tc]") && o !== del && isMine(o)) {
        const gone = del.dataset.tc;
        if (dir < 0) { while (del.firstChild) o.appendChild(del.firstChild); } else { while (del.firstChild) o.insertBefore(del.lastChild, o.firstChild); }
        del.remove();
        if (gone !== o.dataset.tc && !A.page.querySelector(`[data-tc="${gone}"]`)) A.note.changes = A.note.changes.filter((c) => c.id !== gone);
        made[made.indexOf(del)] = o;
        break;
      }
    }
  }
  // the paragraph ends crossed: taken out (marked); one you made yourself goes (the two lines joined again)
  const join = [];
  for (let i = i0; i < i1; i++) {
    const ln = lines[i];
    const toks = (ln.dataset.tcp || "").split(" ").filter(Boolean);
    const mineIns = toks.find((t) => t[0] === "i" && (tcInfo(t.slice(1)) || {}).mine);
    if (mineIns) { join.push(i); continue; }
    if (toks.some((t) => t[0] === "d")) continue;
    toks.push("d" + newChangeId("pdel"));
    ln.dataset.tcp = toks.join(" ");
  }
  for (const i of join.reverse()) {
    const prev = lines[i], ln = lines[i + 1];
    if (!prev.isConnected || !ln.isConnected || ln.dataset.kind === "table" || prev.dataset.kind === "table") continue;
    for (const br of prev.querySelectorAll(":scope > br")) br.remove();
    while (ln.firstChild) prev.appendChild(ln.firstChild);
    // the joined line ends where the second did: its end's marks
    if (ln.dataset.tcp) prev.dataset.tcp = ln.dataset.tcp; else delete prev.dataset.tcp;
    ln.remove();
  }
  // the caret: before what was taken out (Backspace) or after it (Delete)
  const sel = window.getSelection();
  const at = backward ? (made[0] || null) : (made[made.length - 1] || null);
  const r = document.createRange();
  if (at) { if (backward) r.setStartBefore(at); else r.setStartAfter(at); }
  else { r.setStart(range.startContainer.isConnected ? range.startContainer : l0, range.startContainer.isConnected ? Math.min(range.startOffset, range.startContainer.nodeType === 3 ? range.startContainer.data.length : range.startContainer.childNodes.length) : 0); }
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
  return true;
}
// Backspace / Delete (a letter, a word…): the range it would take, past what's already taken out
function trackDeleteStep(backward, unit) {
  const sel = window.getSelection();
  if (!sel.rangeCount) return false;
  if (!sel.isCollapsed) return trackDeleteRange(sel.getRangeAt(0).cloneRange(), backward);
  const start = sel.getRangeAt(0).cloneRange();
  let range = null;
  for (let tries = 0; tries < 40; tries++) {
    sel.modify("extend", backward ? "backward" : "forward", unit);
    const r = sel.getRangeAt(0).cloneRange();
    if (r.collapsed) break;
    // only taken-out words in it so far: one more
    const txt = (() => { const c = r.cloneContents(); for (const d of c.querySelectorAll("del.tc")) d.remove(); return c.textContent; })();
    const crossesLine = ed.lineOf(r.startContainer, A.page) !== ed.lineOf(r.endContainer, A.page);
    if (txt || crossesLine) { range = r; break; }
  }
  sel.removeAllRanges();
  sel.addRange(start);
  if (!range) return true;
  return trackDeleteRange(range, backward);
}
function trackEnter() {
  const sel = window.getSelection();
  if (!sel.rangeCount) return false;
  if (!sel.isCollapsed) trackDeleteRange(sel.getRangeAt(0).cloneRange(), false);
  const line = ed.lineOf(sel.getRangeAt(0).startContainer, A.page);
  if (!line) return false;
  const was = line.dataset.tcp || "";
  enter();
  const nl = line.nextElementSibling;
  // the paragraph's own end marks go with its end (the new line); this line's end is new
  if (nl && nl !== line) { if (was) nl.dataset.tcp = was; else delete nl.dataset.tcp; }
  line.dataset.tcp = "i" + newChangeId("pins");
  return true;
}
function trackPaste(text) {
  const parts = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  parts.forEach((t, k) => {
    if (k) trackEnter();
    if (t) trackInsert(t);
  });
}
// the typing, while Track Changes is on (before the page's own handling)
function trackBeforeInput(e) {
  if (!trackingHere()) return;
  if (cellAt(e.target) || cellOfSel()) return;          // (in a table's cell: as usual, not recorded)
  const t = e.inputType;
  const run = (fn) => { e.preventDefault(); e.stopImmediatePropagation(); trkSnap(); fn(); trkDone(); };
  if (t === "insertText" || t === "insertReplacementText") run(() => trackInsert(e.data != null ? e.data : (e.dataTransfer && e.dataTransfer.getData("text/plain")) || ""));
  else if (t === "insertParagraph" || t === "insertLineBreak") run(trackEnter);
  else if (t === "deleteContentBackward" || t === "deleteContentForward") run(() => trackDeleteStep(t.endsWith("Backward"), "character"));
  else if (t === "deleteWordBackward" || t === "deleteWordForward") run(() => trackDeleteStep(t.endsWith("Backward"), "word"));
  else if (t === "deleteSoftLineBackward" || t === "deleteHardLineBackward") run(() => trackDeleteStep(true, "lineboundary"));
  else if (t === "deleteSoftLineForward" || t === "deleteHardLineForward") run(() => trackDeleteStep(false, "lineboundary"));
  else if (t === "deleteByCut" || t === "deleteContent" || t === "deleteByDrag") run(() => { const s = window.getSelection(); if (s.rangeCount && !s.isCollapsed) trackDeleteRange(s.getRangeAt(0).cloneRange(), true); });
  else if (t === "insertFromDrop" || t === "insertFromPasteAsQuotation") { e.preventDefault(); toast("While changes are tracked, paste (Ctrl+V) instead."); }
}
for (const p of P) p.page.addEventListener("beforeinput", (e) => { setActive(p); trackBeforeInput(e); }, true);
for (const p of P) p.page.addEventListener("paste", (e) => {
  setActive(p);
  if (!trackingHere() || cellOfSel()) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
  if (!text) return;
  trkSnap();
  const s = window.getSelection();
  if (s.rangeCount && !s.isCollapsed) trackDeleteRange(s.getRangeAt(0).cloneRange(), false);
  trackPaste(text);
  trkDone();
}, true);
// Ctrl+Z / Ctrl+Y while recording: step by step
document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || !trackingHere() || !$("dialog").hidden || !P.some((p) => p.page === document.activeElement)) return;
  const k = (e.key || "").toLowerCase();
  const undo = k === "z" && !e.shiftKey, redo = k === "y" || (k === "z" && e.shiftKey);
  if (k === "e" && e.shiftKey) return;
  if (!undo && !redo) return;
  const from = undo ? TRK.undo : TRK.redo, to = undo ? TRK.redo : TRK.undo;
  if (!from.length) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  to.push({ html: A.page.innerHTML, c: ed.caret(A.page), changes: A.note.changes.slice() });
  const st = from.pop();
  A.page.innerHTML = st.html;
  A.note.changes = st.changes;
  if (st.c) ed.setCaret(A.page, st.c);
  trkDone();
}, true);
document.addEventListener("keydown", (e) => {
  if (!ED.project || !(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || (e.code !== "KeyE" && (e.key || "").toLowerCase() !== "e")) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  toggleTrack();
}, true);

// for the tests
// ------------------------------------------------------------------ RossDraft 1.16.0: the Ross Writer look
// View ▸ Look ▸ Ross Writer Look (Ctrl+Alt+W): RossDraft dressed as Ross Writer on the laptop. Ross Writer's menus
// (File, Project, Edit, View, Insert, Table, Format, Review, Tools, Help), its file bar (with Writing / Page) and
// format bar (style, font, size, bold…, alignment, spacing, lists, copy formatting, highlight, text colour), the
// project list on the left, Comments and Notes docked on the right (with the changes), the status bar's page and
// zoom, and a start page with what you had open lately. The same commands as RossDraft's own look: only the
// dress is different. Ctrl+Alt+W again: RossDraft's own look.
function rwOn() { return !!(ED.project && S.settings.rwlook); }
function toggleRwLook() {
  const s = S.settings;
  s.rwlook = !s.rwlook;
  if (s.rwlook) s.classic = false;
  saveSettings();
  applyLook();
  renderTree();
  updateHead();
  shownPanels();
  renderComments();
  toast(s.rwlook ? "The Ross Writer look (Ctrl+Alt+W again for RossDraft's own)" : "RossDraft's own look (Ctrl+Alt+W for Ross Writer's)", 2500);
}
function shownPanels() { for (const p of P) { shownComments.delete(p.cpanel); shownInspector.delete(p.cpanel); shownFootnotes.delete(p.cpanel); } }
const qs = (s) => document.querySelector(s);
function applyRw() {
  const on = rwOn();
  document.body.classList.toggle("rwlook", on);
  $("rwbar").hidden = !on;
  $("rwfmt").hidden = !on;
  for (const m of ["project", "table", "tools"]) qs(`#menubar [data-menu="${m}"]`).hidden = !on;
  qs('#menubar [data-menu="notes"]').hidden = on;
  if (on) {
    $("toolbar").hidden = true;
    $("b-cmd").hidden = true;
  }
  $("b-list").hidden = on;
  $("b-dark").hidden = on;
  $("rw-page").hidden = !on;
  $("rw-zoom").hidden = !on;
  if (on) document.querySelector('meta[name="theme-color"]').content = S.settings.dark ? "#1B2433" : "#24507E";
  $("search").placeholder = on && S.store && S.store.isProject && !S.store.isDoc ? "Search the project…" : "Search the notes…";
  rwSyncSoon();
}

// -- the menus, as Ross Writer's: Notes becomes Project; Insert ▸ Table its own menu; spelling, the thesaurus,
// counting and targets, searching the web and the pop-up draft in Tools
const RW_TOOLS = { review: ["Thesaurus…", "Language…"], view: ["Spelling", "Pop-up Draft", "Typing Aids"],
  notes: ["Count Words (with the notes under it)…", "Targets and Status…", "Daily Word Target…"], edit: ["Search the Web"] };
function tidySeps(out) { return out.filter((it, k) => it !== "-" || (k > 0 && out[k - 1] !== "-" && out.slice(k + 1).some((x) => x !== "-"))); }
function takeOut(items, labels) {
  const got = [];
  const walk = (xs) => xs.filter((it) => {
    if (it && typeof it === "object") {
      if (labels.includes(it.label)) { got.push(it); return false; }
      if (Array.isArray(it.sub)) it.sub = tidySeps(walk(it.sub));
    }
    return true;
  });
  const left = tidySeps(walk(items));
  return { left, got: labels.map((l) => got.find((it) => it.label === l)).filter(Boolean) };
}
function rwMenu(name) {
  const base = (n) => tidyMenu(n, menuItemsAll(n));
  if (name === "project" || name === "notes") return takeOut(base("notes"), RW_TOOLS.notes).left;
  if (name === "table") {
    const t = base("insert").find((it) => it && it.label === "Table" && Array.isArray(it.sub));
    return t ? t.sub.map((it) => (it && it.label === "Insert Table…" ? Object.assign({}, it, { label: "Insert Table…" }) : it)) : [];
  }
  if (name === "insert") {
    return base("insert").map((it) => {
      if (!(it && it.label === "Table" && Array.isArray(it.sub))) return it;
      const ins = it.sub.find((x) => x && x.label === "Insert Table…");
      return ins ? Object.assign({}, ins, { label: "Table…" }) : it;
    });
  }
  if (name === "tools") {
    const v = takeOut(base("view"), RW_TOOLS.view).got, r = takeOut(base("review"), RW_TOOLS.review).got;
    const nt = takeOut(base("notes"), RW_TOOLS.notes).got, e = takeOut(base("edit"), RW_TOOLS.edit).got;
    const spelling = (v.find((it) => it.label === "Spelling") || { sub: [] }).sub;
    const thes = r.filter((it) => it.label === "Thesaurus…");
    return tidySeps([...spelling, "-", ...thes, "-", ...nt, "-", ...e, "-", ...v.filter((it) => it.label === "Pop-up Draft" || it.label === "Typing Aids"), "-",
      { label: "Find or Do Anything…", fn: commandPalette, keys: "Ctrl+F1" }]);
  }
  return RW_TOOLS[name] ? takeOut(base(name), RW_TOOLS[name]).left : base(name);
}

// -- the file bar
const RWB = {
  new: () => newNote(false),
  open: () => rwOpenPage(),
  save: async () => { await flushSave(); showSaved(); toast("Saved", 900); },
  print: () => printNote(),
  undo: () => COMMANDS.undo(), redo: () => COMMANDS.redo(),
  find: () => openFind(true),
  list: () => toggleList(),
  outline: () => toggleOutline(),
  panel: () => toggleComments(),
  changes: () => openChangesPanel(),
  draft: () => togglePop(),
  dark: () => COMMANDS.dark(),
};
for (const b of document.querySelectorAll("#rwbar [data-rw]")) {
  b.addEventListener("mousedown", (e) => e.preventDefault());       // the caret stays in the page
  b.addEventListener("click", () => { hideMenu(); RWB[b.dataset.rw](); rwSyncSoon(); });
}
$("rw-cmd").addEventListener("click", () => commandPalette());
for (const b of document.querySelectorAll("#rw-mode button")) {
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", () => {
    const page = b.dataset.mode === "page";
    if (S.settings.spread) toggleSpread();
    if (!!S.settings.pageView !== page) togglePageView();
    rwSyncSoon();
  });
}

// -- the format bar
const RWF = { style: $("rwf-style"), font: $("rwf-font"), size: $("rwf-size"), spacing: $("rwf-spacing") };
RWF.font.innerHTML = '<option value="">(as the document)</option>' + WORD_FONTS.map((f) => `<option>${f}</option>`).join("");
RWF.size.innerHTML = FONT_SIZES.map((z) => `<option value="${z}">${z}</option>`).join("");
var rwRange = null, rwPainter = false, rwColour = "C00000";
// a list's choice takes the caret out of the page: where it was, kept and put back
function rwKeep() {
  const sel = window.getSelection();
  rwRange = sel.rangeCount && A.page.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : rwRange;
}
function rwBack() {
  A.page.focus();
  if (!rwRange || !A.page.contains(rwRange.startContainer)) return;
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(rwRange);
}
for (const el of Object.values(RWF)) { el.addEventListener("pointerdown", rwKeep); el.addEventListener("focus", rwKeep); }
RWF.style.addEventListener("change", () => {
  rwBack();
  const v = RWF.style.value, line = caretLine();
  const now = line && line.dataset.kind && ["h1", "h2", "h3", "quote", "ul", "ol"].includes(line.dataset.kind) ? line.dataset.kind : "normal";
  if (v !== now) setBlock(v === "normal" ? null : v);
  rwSyncSoon();
});
function rwWords(what) {
  rwBack();
  const sel = window.getSelection();
  if (!sel.rangeCount || sel.isCollapsed) { toast(`Choose the words first, then their ${what}.`); rwSyncSoon(); return false; }
  if (lookRO()) { toast("This can't be changed here."); rwSyncSoon(); return false; }
  return true;
}
RWF.font.addEventListener("change", () => {
  if (!rwWords("font")) return;
  setWordsLook("font:", RWF.font.value || null);
  rwSyncSoon();
});
RWF.size.addEventListener("change", () => {
  if (!rwWords("size")) return;
  const usz = (A.note && A.note.usz) || 24;
  const hp = Math.round(parseFloat(RWF.size.value) * 2);
  setWordsLook("sz:", hp === usz ? null : String(hp));
  rwSyncSoon();
});
RWF.spacing.addEventListener("change", () => { rwBack(); paraSpacing(RWF.spacing.value || null); rwSyncSoon(); });
const RWFB = {
  h1: () => COMMANDS.h1(), h2: () => COMMANDS.h2(), h3: () => COMMANDS.h3(),
  bold: () => COMMANDS.bold(), italic: () => COMMANDS.italic(), underline: () => COMMANDS.underline(),
  left: () => COMMANDS.left(), center: () => COMMANDS.center(), right: () => COMMANDS.right(), justify: () => COMMANDS.justify(),
  ul: () => COMMANDS.ul(), ol: () => COMMANDS.ol(),
  // copy formatting: pressed, the look at the caret is copied; pressed again with words chosen, they're given it
  painter: () => {
    if (rwPainter && copiedFormat) { pasteFormat(); rwPainter = false; }
    else rwPainter = copyFormat();
  },
  highlight: () => COMMANDS.highlight(),
  hlmenu: (b) => showMenu(b, lookItems().hl),
  colour: () => { if (rwWords("colour")) textColour(rwColour); },
  colourmenu: (b) => showMenu(b, lookItems().colour.map((it) => Object.assign({}, it, { fn: () => {
    const c = TEXT_COLOURS.find((x) => x[0] === it.label);
    if (c && c[1]) { rwColour = c[1]; document.documentElement.style.setProperty("--rwcolour", "#" + c[1]); }
    it.fn();
  } }))),
  more: (b) => showMenu(b, rwMenu("format")),
};
for (const b of document.querySelectorAll("#rwfmt [data-f]")) {
  b.addEventListener("mousedown", (e) => e.preventDefault());
  b.addEventListener("click", () => {
    const menu = ["hlmenu", "colourmenu", "more"].includes(b.dataset.f);
    if (menu && !$("menu").hidden) { hideMenu(); return; }
    if (!menu) hideMenu();
    RWFB[b.dataset.f](b);
    rwSyncSoon();
  });
}

// -- the status bar: the page you're on, and the zoom (the size the page is shown at: View's text size)
const RW_ZOOMS = [75, 90, 100, 110, 125, 150, 175, 200];
const zoomOf = (size) => RW_ZOOMS.reduce((a, z) => (Math.abs(z * 18 / 100 - size) < Math.abs(a * 18 / 100 - size) ? z : a), 100);
$("rw-zoom").innerHTML = RW_ZOOMS.map((z) => `<option value="${z}">${z}%</option>`).join("");
$("rw-zoom").addEventListener("change", () => {
  S.settings.size = Math.round(18 * +$("rw-zoom").value / 100);
  saveSettings();
  applyLook();
  pageEndsSoon();
});
$("rw-page").addEventListener("click", () => goTo());

// what the bars show, kept in step with the caret
var rwDue = 0;
function rwSyncSoon() { if (!rwOn() || rwDue) return; rwDue = requestAnimationFrame(rwSync); }
function rwSync() {
  rwDue = 0;
  if (!rwOn()) return;
  $("search").placeholder = S.store && S.store.isProject && !S.store.isDoc ? "Search the project…" : "Search the notes…";
  const s = S.settings;
  const on = (sel, v) => { for (const b of document.querySelectorAll(sel)) b.classList.toggle("on", !!v); };
  on('#rw-mode [data-mode="page"]', s.pageView || s.spread);
  on('#rw-mode [data-mode="writing"]', !(s.pageView || s.spread));
  on('#rwbar [data-rw="list"]', !$("app").classList.contains("list-off"));
  on('#rwbar [data-rw="outline"]', typeof outlineOn === "function" && outlineOn());
  on('#rwbar [data-rw="panel"]', !!s.showComments);
  on('#rwbar [data-rw="draft"]', PN && PN.el && !PN.el.hidden);
  $("rw-zoom").value = String(zoomOf(s.size));
  const sel = window.getSelection();
  const inPage = !!A.note && sel.rangeCount && A.page.contains(sel.anchorNode);
  $("rwfmt").classList.toggle("dim", !A.note || A.page.contentEditable === "false");
  const line = inPage ? caretLine() : null;
  const kind = line && line.dataset.kind;
  RWF.style.value = ["h1", "h2", "h3", "quote", "ul", "ol"].includes(kind) ? kind : "normal";
  const f = inPage ? flagsAtCaret() : new Set();
  for (const [k, fl] of [["bold", "b"], ["italic", "i"], ["underline", "u"], ["highlight", "h"]]) on(`#rwfmt [data-f="${k}"]`, f.has(fl));
  for (const k of ["h1", "h2", "h3", "ul", "ol"]) on(`#rwfmt [data-f="${k}"]`, kind === k);
  const al = line && line.dataset.align;
  for (const k of ["left", "center", "right", "justify"]) on(`#rwfmt [data-f="${k}"]`, inPage && (k === "left" ? !al : al === k));
  on('#rwfmt [data-f="painter"]', rwPainter && copiedFormat);
  const font = inPage ? lookAtSel("font:") || "" : "";
  if (font && ![...RWF.font.options].some((o) => o.value === font)) RWF.font.add(new Option(font, font));
  RWF.font.value = font;
  const usz = (A.note && A.note.usz) || 24;
  const z = String(+(inPage && lookAtSel("sz:") || usz) / 2);
  if (![...RWF.size.options].some((o) => o.value === z)) {
    const o = new Option(z, z);
    const after = [...RWF.size.options].find((x) => +x.value > +z);
    RWF.size.add(o, after || null);
  }
  RWF.size.value = z;
  RWF.spacing.value = (line && line.dataset.ls) || "";
  rwPageSoon();
}
document.addEventListener("selectionchange", rwSyncSoon);
window.addEventListener("resize", rwSyncSoon);
// Page k of n (in Page view): worked out a moment after the caret stops
var rwPageT = 0;
function rwPageSoon() { clearTimeout(rwPageT); rwPageT = setTimeout(rwPage, 300); }
function rwPage() {
  const el = $("rw-page");
  const pv = document.body.classList.contains("pageview");
  if (!rwOn() || !A.note || !pv || !A.page.dataset.loaded) { el.textContent = ""; el.hidden = true; return; }
  const starts = pageStarts(A.page);
  if (!starts.length) { el.hidden = true; return; }
  const c = ed.caret(A.page);
  const here = c ? A.page.children[c.a.line] : null;
  let k = 0;
  if (here) for (let i = 0; i < starts.length; i++) if (starts[i].offsetTop <= here.offsetTop) k = i;
  el.textContent = `Page ${k + 1} of ${starts.length}`;
  el.hidden = false;
}
for (const p of P) p.page.addEventListener("input", () => { rwPageSoon(); rwChangesSoon(); });

// -- Comments and Notes: docked on the right, its tabs as Ross Writer's (the comments, the synopsis and notes, the
// footnotes, and the scene's tracked changes, each to go to, accept or reject)
function rwPanelHead(p, tabs) {
  if (!rwOn()) return tabs;
  const w = document.createElement("div");
  w.className = "rwphead";
  const t = document.createElement("div");
  t.className = "rwptitle";
  t.textContent = "Comments and notes";
  const x = tabs.querySelector(".pclose");
  if (x) t.appendChild(x);
  w.append(t, tabs);
  return w;
}
function rwChangesTab(p, cs, tab) {
  if (!rwOn() || p.joined) return;
  const n = p.note;
  const k = (n && n.changes || []).length;
  tab(k ? `Changes ${k}` : "Changes", "changes");
}
var rwChT = 0;
function rwChangesSoon() { if (!rwOn() || S.settings.ptab !== "changes") return; clearTimeout(rwChT); rwChT = setTimeout(() => { shownPanels(); renderComments(); }, 900); }
function renderChanges(p, head) {
  const n = p.note;
  p.cpanel.textContent = "";
  p.cpanel.appendChild(head);
  const box = document.createElement("div");
  box.className = "tclist rwchanges";
  p.cpanel.appendChild(box);
  const pg = p.page;
  const inPage = new Map(changesInPage(pg).map((c) => [String(c.id), c]));
  const list = ((n && n.changes) || []).filter((c) => !c.mine || inPage.has(String(c.id)));
  const mk = (where, label, fn, off) => { const x = document.createElement("button"); x.type = "button"; x.textContent = label; x.disabled = !!off; x.onclick = fn; where.appendChild(x); return x; };
  // 1.23.0 (as Ross Writer 8.20-8.23): Preview Only; the paragraph (or the selection) without markup, as you go
  const po = previewOnly();
  p.cpanel.classList.toggle("rwpo", po);
  const pobar = document.createElement("div");
  pobar.className = "rwpobar";
  const pob = mk(pobar, "⤢ Preview Only", () => togglePreviewOnly());
  pob.classList.toggle("on", po);
  pob.title = "Just the paragraph without markup, filling the panel (Alt+Shift+P); again for the buttons and the list";
  pob.addEventListener("mousedown", (e) => e.preventDefault());
  box.appendChild(pobar);
  const cbox = document.createElement("div");
  cbox.className = "rwcleanbox";
  const clab = document.createElement("div");
  clab.className = "rwcleanlab";
  const clean = document.createElement("div");
  clean.className = "rwclean";
  cbox.append(clab, clean);
  box.appendChild(cbox);
  p.rwClean = { lab: clab, el: clean, key: null };
  rwCleanUpdate(p, true);
  if (po) return;
  const top = document.createElement("div");
  top.className = "rwpbtns";
  mk(top, TRK && trackingHere() ? "Tracking: On" : "Track Changes", () => { toggleTrack(); shownPanels(); renderComments(); }).classList.toggle("on", !!(TRK && trackingHere()));
  mk(top, "Accept All", async () => { await decideIds(n, null, true); shownPanels(); renderComments(); }, !list.length);
  mk(top, "Reject All", async () => { await decideIds(n, null, false); shownPanels(); renderComments(); }, !list.length);
  box.appendChild(top);
  if (!list.length) {
    const e = document.createElement("div");
    e.className = "rwempty";
    e.textContent = "No tracked changes in this " + (S.store && S.store.isDoc ? "document." : "scene.") + " Review ▸ Track Changes (Ctrl+Shift+E) marks what you type and delete.";
    box.appendChild(e);
    return;
  }
  for (const c of list) {
    const row = document.createElement("div");
    row.className = "tcrow";
    const t = document.createElement("div");
    t.className = "tctext";
    t.textContent = tcLabel(c);
    const b = document.createElement("span");
    b.className = "tcbtns";
    const here = inPage.get(String(c.id));
    mk(b, "Accept", async (e) => { e.stopPropagation(); await decideIds(n, [c.id], true); shownPanels(); renderComments(); });
    mk(b, "Reject", async (e) => { e.stopPropagation(); await decideIds(n, [c.id], false); shownPanels(); renderComments(); });
    row.append(t, b);
    row.dataset.tc = String(c.id);
    if (here) row.onclick = () => showChange(here);
    box.appendChild(row);
  }
  rwFollowChanges(p);
}

// ---- 1.23.0: the paragraph (or the chosen words) as it reads with the changes accepted, in the Changes tab
function previewOnly() { return !!S.settings.previewOnly; }
function togglePreviewOnly(on) {
  S.settings.previewOnly = on === undefined ? !S.settings.previewOnly : !!on;
  if (S.settings.previewOnly) openChangesPanel(true);
  saveSettings();
  shownPanels();
  renderComments();
}
// Shift+Space (and the toolbar's Changes button): the panel, at its Changes tab; it stays until you close it
function openChangesPanel(quiet) {
  if (!ED.project) return;
  // (the Changes tab is part of the Ross Writer look; in RossDraft's own look, Review ▸ Changes… instead)
  if (!rwOn()) { if (!quiet) changesDialog(); return; }
  S.settings.showComments = true;
  S.settings.ptab = "changes";
  saveSettings();
  shownPanels();
  renderComments();
  if (!quiet) toast("Changes panel (Shift+Space). It stays until you close it.", 1800);
}
// the lines (.ln) a range covers, as copies without the markup: taken-out words gone, added ones kept as text
function tcCleanNode(node) {
  for (const d of node.querySelectorAll ? node.querySelectorAll("del.tc") : []) d.remove();
  const unwrap = (sel) => { for (const e of node.querySelectorAll ? [...node.querySelectorAll(sel)] : []) e.replaceWith(...e.childNodes); };
  unwrap("ins.tc");
  unwrap("span.tcf");
  if (node.querySelectorAll) for (const e of node.querySelectorAll("[data-tcp]")) e.removeAttribute("data-tcp");
  if (node.querySelectorAll) for (const e of node.querySelectorAll(".cm, .cmt, [data-cm]")) { e.removeAttribute("data-cm"); }
  return node;
}
function tcHasMarkup(el) { return !!(el && (el.querySelector("ins.tc, del.tc, span.tcf") || (el.dataset && el.dataset.tcp))); }
// how far the caret is into the line, counting only what's left without markup
function tcCleanOffset(line, node, off) {
  const r = document.createRange();
  r.selectNodeContents(line);
  try { r.setEnd(node, off); } catch (e) { return 0; }
  const f = r.cloneContents();
  for (const d of f.querySelectorAll("del.tc")) d.remove();
  return f.textContent.length;
}
function tcMarkWord(el, at) {
  // the word at `at` (a count of characters into el's text) wrapped in a red mark
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n, pos = 0, hit = null, hitOff = 0;
  while ((n = walker.nextNode())) {
    const len = n.nodeValue.length;
    if (at <= pos + len) { hit = n; hitOff = at - pos; break; }
    pos += len;
  }
  if (!hit) return null;
  const t = hit.nodeValue;
  let a = hitOff, z = hitOff;
  const isW = (ch) => /[\p{L}\p{N}'’-]/u.test(ch);
  while (a > 0 && isW(t[a - 1])) a--;
  while (z < t.length && isW(t[z])) z++;
  if (a === z) { if (a > 0) a--; else if (z < t.length) z++; else return null; }
  const r = document.createRange();
  r.setStart(hit, a);
  r.setEnd(hit, z);
  const m = document.createElement("span");
  m.className = "rwmark";
  try { r.surroundContents(m); } catch (e) { return null; }
  return m;
}
function rwCleanUpdate(p = A, force = false) {
  const rc = p && p.rwClean;
  if (!rc || !rc.el.isConnected) return;
  const pg = p.page;
  const sel = window.getSelection();
  let range = null;
  if (sel.rangeCount && pg.contains(sel.anchorNode)) range = sel.getRangeAt(0);
  const lineOf = (nd) => { let x = nd && nd.nodeType === 1 ? nd : nd && nd.parentNode; while (x && x.parentNode !== pg) x = x.parentNode; return x; };
  let key, html = "", changed = false, label, markAt = null;
  if (range && !range.collapsed) {
    const f = range.cloneContents();
    const holder = document.createElement("div");
    holder.appendChild(f);
    changed = tcHasMarkup(holder);
    tcCleanNode(holder);
    key = "s|" + holder.innerHTML;
    html = holder.innerHTML;
    label = "The selection without markup" + (changed ? ":" : " (no changes in it):");
  } else {
    const line = range ? lineOf(range.startContainer) : null;
    if (!line || line === pg) {
      key = "none";
      label = "This paragraph without markup:";
      html = "";
    } else {
      changed = tcHasMarkup(line);
      const copy = tcCleanNode(line.cloneNode(true));
      markAt = tcCleanOffset(line, range.startContainer, range.startOffset);
      key = "p|" + copy.innerHTML + "|" + markAt;
      html = copy.innerHTML;
      label = "This paragraph without markup" + (changed ? ":" : " (no changes in it):");
    }
  }
  if (!force && key === rc.key) return;
  rc.key = key;
  rc.lab.textContent = label;
  rc.el.innerHTML = html || '<span class="rwcleanempty">Put the cursor in a paragraph, or choose some words.</span>';
  for (const e of rc.el.querySelectorAll("[contenteditable]")) e.removeAttribute("contenteditable");
  for (const e of rc.el.querySelectorAll("[id]")) e.removeAttribute("id");
  if (markAt !== null) {
    const m = tcMarkWord(rc.el, markAt);
    if (m) {
      const cr = rc.el.getBoundingClientRect(), mr = m.getBoundingClientRect();
      if (mr.top < cr.top || mr.bottom > cr.bottom) rc.el.scrollTop += mr.top - cr.top - cr.height / 3;
    }
  }
}
// the list keeps pace: the change at the cursor (or the next one after it) marked and kept in view
function rwFollowChanges(p = A) {
  if (!p || !p.cpanel || p.cpanel.hidden) return null;
  const rows = [...p.cpanel.querySelectorAll(".rwchanges .tcrow[data-tc]")];
  if (!rows.length) return null;
  const sel = window.getSelection();
  if (!sel.rangeCount || !p.page.contains(sel.anchorNode)) return null;
  const caret = sel.getRangeAt(0);
  const found = changesInPage(p.page);
  let pick = null;
  for (const c of found) {
    const r = tcRangeOf(c.el);
    // the first change that ends at or after the caret
    if (r.compareBoundaryPoints(Range.START_TO_END, caret) >= 0 || tcTouches(c.el, caret)) { pick = c; break; }
  }
  if (!pick) pick = found[found.length - 1];
  let row = null;
  for (const r of rows) { const on = !!pick && r.dataset.tc === String(pick.id); r.classList.toggle("cur", on); if (on) row = r; }
  if (row) {
    // (the list scrolls in its own box when it's long; otherwise the panel does)
    const box = row.closest(".tclist");
    const sc = box && box.scrollHeight > box.clientHeight + 2 ? box : p.cpanel;
    const pr = sc.getBoundingClientRect(), rr = row.getBoundingClientRect();
    if (rr.top < pr.top || rr.bottom > pr.bottom) sc.scrollTop += rr.top - pr.top - pr.height / 2 + rr.height / 2;
  }
  return pick ? String(pick.id) : null;
}
// a change right before the caret (the caret at the start of the words after it) counts as the one you're at
function tcTouches(el, caret) {
  if (caret.startOffset !== 0) return false;
  let n = caret.startContainer;
  while (n && n !== A.page) {
    let prev = n.previousSibling;
    while (prev && prev.nodeType === 3 && !prev.nodeValue) prev = prev.previousSibling;
    if (prev) return prev === el || (prev.contains && prev.contains(el) && prev.lastChild === el);
    n = n.parentNode;
  }
  return false;
}
var rwCleanT = 0;
function rwCleanSoon() {
  if (!ED.project || S.settings.ptab !== "changes" || !S.settings.showComments) return;
  clearTimeout(rwCleanT);
  rwCleanT = setTimeout(() => { for (const p of P) if (p.rwClean) { rwCleanUpdate(p); rwFollowChanges(p); } }, 90);
}
document.addEventListener("selectionchange", rwCleanSoon);
for (const p of P) p.page.addEventListener("input", rwCleanSoon);
// Shift+Space in the page: the Changes panel (a space is just Space); Alt+Shift+P: Preview Only
document.addEventListener("keydown", (e) => {
  if (!ED.project) return;
  if (e.key === " " && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.target && e.target.closest && e.target.closest(".page")) {
    e.preventDefault();
    e.stopImmediatePropagation();
    openChangesPanel();
  } else if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.code === "KeyP" || e.key === "p" || e.key === "P")) {
    e.preventDefault();
    e.stopImmediatePropagation();
    togglePreviewOnly();
  }
}, true);
// the Comments tab's own buttons: a new one, and the size of the words
function rwCommentButtons(p) {
  const top = document.createElement("div");
  top.className = "rwpbtns";
  const mk = (label, fn, tip) => { const x = document.createElement("button"); x.type = "button"; x.textContent = label; x.title = tip || ""; x.addEventListener("mousedown", (e) => e.preventDefault()); x.onclick = fn; top.appendChild(x); };
  mk("New Comment", () => addComment(), "A comment on the chosen words (Ctrl+Alt+M)");
  mk("A−", () => commentSize(-1), "Smaller text in the comments (Ctrl+Alt+−)");
  mk("A+", () => commentSize(1), "Larger text in the comments (Ctrl+Alt+=)");
  return top;
}

// -- Recent: what you had open lately (projects, documents, notes folders), kept in this browser with the way back
// into each (Android may ask once more to let RossDraft into it)
async function rememberPlace(st) {
  if (!ED.project || !st) return;
  let r = null;
  try {
    if (st.isDoc || st.isEpub) {
      const fh = st.fileHandle;
      if (!fh) return;
      const ext = (fh.name.match(/\.(\w+)$/) || ["", ""])[1].toLowerCase();
      r = { kind: "doc", name: fh.name, h: fh, type: { docx: "Word", rtf: "RTF", md: "Markdown", markdown: "Markdown", txt: "Text", epub: "E-book" }[ext] || "Document" };
    } else if (st.isProject && st.handle) {
      const n = typeof st.all === "function" ? st.all().filter((x) => !x.children.length).length : 0;
      r = { kind: "project", name: st.label || st.fileName, file: st.fileName, h: st.handle, type: st.isScriv ? "Scrivener project" : "Ross Writer project",
        info: `In “${st.handle.name}”` + (n ? ` · ${n} scene${n === 1 ? "" : "s"}` : "") };
    } else if (st.handle) {
      const n = typeof st.all === "function" ? st.all().length : 0;
      r = { kind: "notes", name: st.handle.name, h: st.handle, type: "Notes folder", info: n ? `${n} note${n === 1 ? "" : "s"}` : "" };
    }
  } catch (e) { return; }
  if (!r || !r.name) return;
  r.when = Date.now();
  let list = [];
  try { list = (await kvGet("recentList")) || []; } catch (e) { list = []; }
  list = list.filter((x) => !(x.kind === r.kind && x.name === r.name && (x.file || "") === (r.file || "")));
  list.unshift(r);
  try { await kvSet("recentList", list.slice(0, 20)); } catch (e) { /* this visit only */ }
}
async function recentList() { try { return (await kvGet("recentList")) || []; } catch (e) { return []; } }
function whenText(t) {
  const d = new Date(t), now = new Date();
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  const hm = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return "Today, " + hm;
  if (diff === 1) return "Yesterday";
  if (diff < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
async function openRecent(r) {
  let ok = "denied";
  const mode = r.kind === "doc" && /\.epub$/i.test(r.name) ? "read" : "readwrite";
  try { ok = !r.h.queryPermission || (await r.h.queryPermission({ mode })) === "granted" ? "granted" : await r.h.requestPermission({ mode }); } catch (e) { ok = "denied"; }
  if (ok !== "granted" && r.kind !== "doc") { toast(`Android didn't let ${ED.name} into “${r.h.name}”.`); return; }
  $("start").hidden = true;
  if (r.kind === "project") return openProject(r.h, r.file);
  if (r.kind === "notes") { try { await kvSet("root", r.h); } catch (e) { /* this visit */ } return openRoot(r.h); }
  return openDocFile(r.h, ok !== "granted");
}
// Blank Page: a new Word document, saved where you choose, then opened
async function newBlankDoc() {
  if (!window.showSaveFilePicker) { dialog("Blank Page", "This browser can't make a new file on this device. Make a new project (File ▸ New Ross Writer Project…), or open a document."); return; }
  let h;
  try {
    h = await window.showSaveFilePicker({ suggestedName: "Untitled.docx", id: "rossdraft-blank",
      types: [{ description: "Word document", accept: { "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"] } }] });
  } catch (e) { return; }
  const W = await wordModule();
  const blob = await W.writeDocx([{ kind: null, runs: [] }], async () => null, h.name.replace(/\.docx$/i, ""), "Cambria", {});
  const w = await h.createWritable();
  await w.write(blob);
  await w.close();
  $("start").hidden = true;
  return openWordDoc(h);
}

// the start page (and File bar ▸ Open, Ctrl+Shift+O): the ways in on the left, Recent on the right
var rwFilter = "all";
async function rwStart(kind, handle, was) {
  const st = $("start");
  st.hidden = false;
  st.classList.add("rwstart");
  st.classList.remove("raised");
  const back = !!S.store;
  st.classList.toggle("over", back);
  st.innerHTML = `<div class="rwsbars"></div><div class="rwswrap"><div class="rwsacts">
      <div class="rwsbrand"><img src="icons/icon-192.png" alt="" width="46" height="46"><div><b>${ED.name}</b><small>Version ${ED.version || SHOWN}</small></div></div>
      <div class="rwsbtns"></div>
      <div class="rwsfoot"></div></div>
    <div class="rwsrecent"><h2>Recent <span>Click to reopen. Android may ask once to let ${ED.name} into it again.</span></h2>
      <div class="rwsfilter"></div><div class="rwslist"></div>
      <div class="rwsbottom"><button type="button" class="rwsclear">Clear All</button><button type="button" class="rwsless" title="Smaller (Ctrl+−)">A−</button><button type="button" class="rwsmore" title="Larger (Ctrl+=)">A+</button>
        <span class="rwsnote">${back ? "Esc: back to your work" : ""}</span></div></div></div>`;
  rwPlaceStart();
  const ic = {
    doc: '<svg viewBox="0 0 24 24"><path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 12h6M9 15h6M9 18h4"/></svg>',
    project: '<svg viewBox="0 0 24 24"><path d="M8 3h10v14H8z"/><path d="M5 6v15h11"/><path d="M11 7h4M11 10h4M11 13h3"/></svg>',
    notes: '<svg viewBox="0 0 24 24"><path d="M3 7h6l2 2h10v10H3z"/></svg>',
    blank: '<svg viewBox="0 0 24 24"><path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M12 11v6M9 14h6"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
  };
  const btns = st.querySelector(".rwsbtns");
  const act = (icon, label, sub, fn, main) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "rwsact" + (main ? " primary" : "");
    b.innerHTML = `${ic[icon]}<span><span class="l"></span><small></small></span>`;
    b.querySelector(".l").textContent = label;
    b.querySelector("small").textContent = sub;
    b.onclick = fn;
    btns.appendChild(b);
  };
  if (kind === "unsupported") {
    btns.textContent = `This browser can't open a folder on this device. ${ED.name} needs Chrome or Edge (on Android, version 132 or later).`;
  } else {
    if (back) act("back", "Back to Your Work", A.note ? A.note.title() : "", () => { st.hidden = true; A.page.focus(); });
    if (window.showOpenFilePicker || window.showDirectoryPicker) act("doc", "Open a Document…", "Word, Markdown, text, RTF, EPUB", () => { st.hidden = true; chooseWordDoc(); }, !back);
    act("project", "Open a Ross Writer Project…", "Edited in place, as Ross Writer sees it", () => { st.hidden = true; chooseProject(); });
    act("notes", "Choose the RossNotes Folder…", "Your notes, as a tree", () => { st.hidden = true; chooseFolder(); });
    act("blank", "Blank Page", "A new Word document", () => newBlankDoc());
  }
  const foot = st.querySelector(".rwsfoot");
  const dc = document.createElement("button");
  dc.type = "button";
  dc.className = "devlink";
  dc.textContent = "Trouble opening? Device Check";
  dc.onclick = () => deviceCheck();
  const look = document.createElement("button");
  look.type = "button";
  look.className = "devlink";
  look.textContent = "RossDraft's own look";
  look.title = "View ▸ Look ▸ Ross Writer Look (Ctrl+Alt+W)";
  look.onclick = () => { toggleRwLook(); st.classList.remove("rwstart", "over"); st.innerHTML = START_HTML; if (back) st.hidden = true; else showStart(kind, handle, was); };
  foot.append(dc, document.createElement("br"), look);
  // Recent
  const all = await recentList();
  // (something kept from before 1.16.0's list: the last project and document)
  if (!all.length && was && was.h) all.push({ kind: was.where === "doc" ? "doc" : was.where === "project" ? "project" : "notes", h: was.h, file: was.f,
    name: was.where === "doc" ? (S.settings.lastDoc || {}).name || was.h.name : was.where === "project" ? (S.settings.lastProject || {}).name || was.h.name : was.h.name,
    type: was.where === "doc" ? "Document" : was.where === "project" ? "Ross Writer project" : "Notes folder", when: 0 });
  const filt = st.querySelector(".rwsfilter"), list = st.querySelector(".rwslist");
  const fill = () => {
    filt.textContent = "";
    for (const [v, l] of [["all", "All"], ["project", "Projects"], ["doc", "Documents"], ["notes", "Notes"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = rwFilter === v ? "on" : "";
      b.textContent = l;
      b.onclick = () => { rwFilter = v; fill(); };
      filt.appendChild(b);
    }
    list.textContent = "";
    const shown = all.filter((r) => rwFilter === "all" || r.kind === rwFilter);
    if (!shown.length) {
      const e = document.createElement("div");
      e.className = "rwsempty";
      e.textContent = all.length ? "None of these yet." : "Nothing yet: what you open is listed here, to reopen with one tap.";
      list.appendChild(e);
    }
    const cur = S.store && placeId(S.store);
    shown.forEach((r, k) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "rwsitem" + (k === 0 && !back ? " cur" : "");
      b.innerHTML = `<span class="ic">${ic[r.kind] || ic.doc}</span><span class="tx"><span class="t"><span class="nm"></span><span class="tag"></span></span><span class="p"></span></span><span class="when"></span>`;
      b.querySelector(".nm").textContent = r.name;
      b.querySelector(".tag").textContent = r.type || "";
      b.querySelector(".tag").classList.add(r.kind);
      b.querySelector(".p").textContent = r.info || (r.kind === "doc" ? "A document" : "");
      b.querySelector(".when").textContent = r.when ? whenText(r.when) : "";
      b.onclick = () => openRecent(r);
      list.appendChild(b);
    });
    void cur;
  };
  fill();
  st.querySelector(".rwsclear").onclick = async () => { all.length = 0; try { await kvSet("recentList", []); } catch (e) { /* */ } fill(); };
  const sz = (d) => { S.settings.startSize = Math.max(85, Math.min(150, (S.settings.startSize || 100) + d)); saveSettings(); st.style.setProperty("--rwsz", S.settings.startSize / 100); };
  st.querySelector(".rwsless").onclick = () => sz(-10);
  st.querySelector(".rwsmore").onclick = () => sz(10);
  st.style.setProperty("--rwsz", (S.settings.startSize || 100) / 100);
  const first = st.querySelector(".rwsitem") || st.querySelector(".rwsact.primary");
  if (first && back) first.focus();
}
const START_HTML = $("start").innerHTML;
// below the bars (they work over it), above the status bar
function rwPlaceStart() {
  const st = $("start");
  if (!st.classList.contains("rwstart")) return;
  const t = $("rwfmt").getBoundingClientRect().bottom, b = $("status").getBoundingClientRect();
  st.style.setProperty("--rwtop", Math.max(0, t) + "px");
  st.style.setProperty("--rwbot", (b.height ? Math.max(0, window.innerHeight - b.top) : 0) + "px");
}
window.addEventListener("resize", rwPlaceStart);
function rwOpenPage() { rwStart("open", null, null); }
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && $("start").classList.contains("over") && !$("start").hidden && $("dialog").hidden) {
    e.preventDefault();
    $("start").hidden = true;
    if (A.note) A.page.focus();
  }
});

window.RN = { shownPanels, renderComments, rwCleanUpdate, rwFollowChanges, togglePreviewOnly, openChangesPanel, previewOnly, learnWords, get TA() { return TA; }, ghostTake, typingAidsMenu, predictWordsDialog, applyLook, rwOn, toggleRwLook, rwMenu, rwSync, rwStart, rememberPlace, recentList, openRecent, newBlankDoc, renderChanges, menuClearOf, TM, setMenuSee, showMenu, languageDialog, langTagAt, docLangTag, dictAt, thesaurus, measuredPage, previewPages, printPreview, closePreview, renderPreview, exportComments, commentEntries, PV, insertToc, updateToc, tocLines, pageBreaks, pageGeom, paintPageEnds, applyPageWidth, pageSetupDialog, toggleTrack, trackingHere, TRK, headerFooterDialog, mergeCells, splitCells, insertField, updateFields, fieldResult, stepChange, changeAtCaret, changesInPage, decideHere, decideIds, decideAll, changesDialog, toggleMarkup, setMarkup, nextMarkup, markupView, previewFinal, reviewItems, undoDecision, paintAuthors, specialCharDialog, convertQuotes, curlyFor, linkDialog, copyFormat, pasteFormat, get copiedFormat() { return copiedFormat; }, pastedLines, pasteMode, setPasteMode, pageStarts, browse, searchWeb, wordsToSearch, bookWhole, setDocDir: (d) => { docDir = d; }, bookMarksBlob, BK, bookHighlight, bookComment, bookCommentOp, bookBookmarkOp, exportBookMarks, paintBook, bookOn, setWordsLook, growFont, supSub, paraSpacing, pageBreak, startNewPage, fontWordsDialog, insertTableAt, tableRow, tableCol, tableDelete, tableEqual, tableLines, tableItems, cellOfSel, toggleTree, treeHidden, menuItems, menuItemsAll, toggleSpread, sizeSpread, saveAs, saveAsBlob, removeColours, changeCase, listLevel, restartNumbering, listItems, insertBookmark, goToBookmark, bookmarkName, toggleBookmarksPane, refreshBookmarksPane, BMP, bmOn, SRP, srOn, listAll, setOlTab, renderOutline, toggleOutline, outlineMove, outlineMoveMany, olStep, olLevelBy, undoOutline, OL, setOlTab, olTab, olCopy, olSaveSections, olSplitIntoProject, olChoose, olChooseClick, olChosenItems, olToggleBranch, olAllBranches, olMax, popNew, popListShow, popInsert, popOpenDraft, PN, draftOn, pmeta, setStatus, toggleInclude, targetsDialog, targetFigures, showInspector, moveTo, ED, selectAllShown, openJoined, selectClick, clearSel, joinedPieces, chooseAnotherFolder, noteFolders, chooseFolder, chooseProjectsFolder, pickFromFolder, lostPick, keepSpot, restoreSpot, showStart, toggleClassic, commandPalette, toggleFocus, chooseColour, colourOf, setGoal, goalNow, sideWidth, showSaved, importNoble, S, P, commentSize, importProject, newProject, importWord, listAll, replaceEverywhere, togglePop, popSave, goTo, showRecent, togglePageView, updateCorner, cornerFigures, pageMenu, spell, spellCheckNow, showDictionary, saveDictionary, openWordDoc, openMdFile, openDocFile, chooseWordDoc, addComment,
  commentAction, askAuthor, renderComments, toggleComments, goToWords, openProject, chooseProject, backToNotes, closeToStart, reopenProject, reopenDoc, openRoot, updateWordCopy, wordFlush, get wordDue() { return [...wordDue]; }, wordsIn, countWords, countBranch, codes, get findCur() { return findCur; }, openFind, findAll, findGo, replaceOne, replaceAll, showHeadings, importNotebook, shareNote, shareText, shareWord, copyForEmail, importWord, exportNotes, rtfBlob, saveOriginalRtf, useDocDir: (d) => { docDir = d; }, pickedNothing, deviceCheck, diag, renderTree, showPdfIn, addPdfEntry, openPdfReader, openSlides, closeReader, choosePdf, get reader() { return reader; }, exportProject, exportProjectTo, set testNoAsk(v) { RN_TEST_NOASK = v; }, newScrivener, scrivBackups, insertNote, fnOn, renderFootnotes, fontsDialog, PAGE_FONTS, compileDialog, compileBook, compileLines, compilePrint, compileModule, kvGet, kvSet, joinedParts, wordModule, saveFile, setActive, setSplit, get A() { return A; }, md, ed, flushSave, refresh, openNote, newNote, moveNote, addPictures, pasteLines, COMMANDS, VERSION };

start();
