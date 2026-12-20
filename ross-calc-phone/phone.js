// Ross Calc Phone 1.4.0: Ross Calc with a calculator keypad, for the phone.
// The sums, lists, files, Find, filter, bold and shade are Ross Calc's own (../ross-calc/app.js, engine.js and
// xlsx.js), loaded as they are; nothing here changes them. This file adds the phone's parts:
// - the keys (1–9, 0, ., ⌫, + − × ÷ =, Σ ( ) % ↵), which type into the cell, so the phone's keyboard stays down;
//   = always types an = sign; ↵ finishes the cell and goes down (1.2.0);
// - the phone's keyboard only for words: in column A (where the names go), or with ABC at the bottom;
// - two columns across the screen (standard-width columns are drawn wider; a column you've sized keeps its size);
// - the line above the keys, dragged up for bigger keys or down for more rows, or all the way to hide them (1.1.0);
// - the search button;
// - choosing cells (press and hold, then drag or tap) and a bar with Cut, Copy, Paste and Move (1.3.0).
// Lists are kept under Ross Calc's own names, so on the same phone and browser both show the same lists; XLSX
// and CSV files (Save, Open a File) open in Ross Calc on the laptop and tablet too.
import "../ross-calc/app.js?v=1.10.0";
import { ROWS } from "../ross-calc/engine.js?v=1.10.0";

const VERSION = "1.4.0";
const RC = window.RossCalc;
const S = RC.S;
const $ = (id) => document.getElementById(id);
const app = $("app"), gridwrap = $("gridwrap"), grid = $("grid"), editor = $("celledit"), formula = $("formula"),
  findbar = $("findbar"), findtext = $("findtext"), opbar = $("opbar");
const STD_W = 84;                                  // Ross Calc's standard column width
const KEYS = "ross-calc-phone-keys";               // the keys' height, as you last dragged it
const keep = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* fine */ } },
};

// dark the first time (Ross Calc keeps the choice after that: ⋮ ▸ Dark Mode)
if (!keep.get("ross-calc-settings") && !S.dark) RC.toggleDark();

// ------------------------------------------------------------------ which keyboard
// The keys type numbers and signs; the phone's own keyboard comes up only for words.
let abc = false;
const wantsWords = () => abc || (S.editing ? S.editing.c : S.cur[1]) === 0 || document.activeElement === findtext;
function setKeyboard(col) {
  const words = abc || col === 0;
  const mode = words ? "text" : "none";
  for (const el of [editor, formula]) {
    if (el.inputMode === mode) continue;
    el.inputMode = mode;
    if (document.activeElement === el) { el.blur(); el.focus({ preventScroll: true }); }   // so the phone sees it
  }
}
// before Ross Calc opens a tapped cell, set the keyboard for its column
gridwrap.addEventListener("pointerdown", (e) => {
  const td = e.target.closest && e.target.closest("td");
  if (td && e.target !== editor) setKeyboard(+td.dataset.c);
}, true);
formula.addEventListener("focus", () => setKeyboard(S.cur[1]), true);
editor.addEventListener("focus", () => setKeyboard(S.editing ? S.editing.c : S.cur[1]), true);
$("p-abc").addEventListener("pointerdown", (e) => e.preventDefault());
$("p-abc").addEventListener("click", () => {
  abc = !abc;
  $("p-abc").classList.toggle("on", abc);
  if (!S.editing && document.activeElement !== formula) RC.startEdit(null, "edit");
  setKeyboard(S.editing ? S.editing.c : S.cur[1]);
});

// ------------------------------------------------------------------ the keys
function line() {                                  // where the keys type: the cell, the formula bar or Find
  if (S.editing) return editor;
  const a = document.activeElement;
  return a === formula || a === findtext ? a : null;
}
function typeText(t) {
  const ed = line();
  if (!ed) { RC.startEdit(t, "enter"); return; }   // a chosen cell: typing replaces it, as in Ross Calc
  const v = ed.value, a = ed.selectionStart ?? v.length, b = ed.selectionEnd ?? a;
  ed.value = v.slice(0, a) + t + v.slice(b);
  ed.setSelectionRange(a + t.length, a + t.length);
  ed.focus({ preventScroll: true });
  ed.dispatchEvent(new Event("input", { bubbles: true }));
}
function backspace() {
  let ed = line();
  if (!ed) {                                       // a chosen cell: open it, then take the last character off
    if (!S.sheet.get(...S.cur)) return;
    RC.startEdit(null, "edit");
    ed = editor;
  }
  const v = ed.value;
  let a = ed.selectionStart ?? v.length, b = ed.selectionEnd ?? a;
  if (a === b) { if (a === 0) return; a -= 1; }
  ed.value = v.slice(0, a) + v.slice(b);
  ed.setSelectionRange(a, a);
  ed.focus({ preventScroll: true });
  ed.dispatchEvent(new Event("input", { bubbles: true }));
}
function enterKey(el) {
  el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
}
function equals() {                                // 1.2.0: = is only ever the sign
  if (line()) { typeText("="); return; }
  RC.startEdit("=", "edit");                       // a chosen cell: start a formula (under numbers: =SUM offered)
  editor.dispatchEvent(new Event("input", { bubbles: true }));
}
function enter() {                                 // ↵: finish the cell and go down, ready for the next
  const ed = line();
  if (ed) { enterKey(ed); return; }
  const [r, c] = S.cur;
  RC.select(Math.min(r + 1, ROWS - 1), c);
}
function percent() { $("b-pct").click(); }         // Ross Calc's own %: the cell shown as a percentage
for (const b of opbar.querySelectorAll("button")) {
  // the key never takes the focus, so the typing (and the cursor) stay where they are
  b.addEventListener("pointerdown", (e) => { S.lastPointer = e.pointerType; e.preventDefault(); });
  if (b.classList.contains("op")) continue;        // + − × ÷: Ross Calc's own (40 becomes 40+, an empty cell =)
  b.addEventListener("click", () => {
    const t = b.dataset.t, k = b.dataset.k;
    if (t) typeText(t);
    else if (k === "back") backspace();
    else if (k === "eq") equals();
    else if (k === "enter") enter();
    else if (k === "pct") percent();
    else if (k === "sum") RC.autoSum();
  });
}
// holding ⌫ keeps deleting
{
  const back = opbar.querySelector('[data-k="back"]');
  let held = 0, rep = 0;
  const stop = () => { clearTimeout(held); clearInterval(rep); };
  back.addEventListener("pointerdown", () => { stop(); held = setTimeout(() => { rep = setInterval(backspace, 80); }, 450); });
  for (const ev of ["pointerup", "pointercancel", "pointerleave"]) back.addEventListener(ev, stop);
}

// ------------------------------------------------------------------ search
const findBtn = $("p-find");
findBtn.addEventListener("pointerdown", (e) => e.preventDefault());
findBtn.addEventListener("click", () => { if (findbar.hidden) RC.openFind(); else RC.closeFind(); });
new MutationObserver(() => findBtn.classList.toggle("on", !findbar.hidden)).observe(findbar, { attributes: true });

// ------------------------------------------------------------------ Bold and Shade at the top of ⋮
// (Ross Calc has them on its bar, which the phone hasn't room for; pressing and holding a cell has them too)
const SHADES = [["yellow", "Yellow"], ["green", "Green"], ["blue", "Blue"], ["pink", "Pink"], ["orange", "Orange"],
  ["grey", "Grey"], ["", "No shade"]];
$("b-more").addEventListener("click", () => {
  const menus = document.querySelectorAll(".menu");
  const m = menus[menus.length - 1];
  if (!m || m.dataset.phone) return;
  m.dataset.phone = "1";
  const done = () => m.remove();
  const bold = document.createElement("button");
  bold.innerHTML = '<span class="tick"></span><b>Bold</b>';
  bold.addEventListener("pointerdown", (e) => e.preventDefault());
  bold.addEventListener("click", () => { done(); RC.toggleBold(); });
  const row = document.createElement("div");
  row.className = "pshades";
  for (const [k, label] of SHADES) {
    const s = document.createElement("button");
    s.className = "pswatch" + (k ? "" : " none");
    s.title = s.ariaLabel = label;
    if (k) s.style.background = `var(--sh-${k})`; else s.textContent = "\u2715";
    s.addEventListener("pointerdown", (e) => e.preventDefault());
    s.addEventListener("click", () => { done(); RC.setShade(k || null); });
    row.append(s);
  }
  const hr = document.createElement("hr");
  m.prepend(bold, row, hr);
  // keep it on the screen with the two new rows
  const r = m.getBoundingClientRect();
  if (r.bottom > innerHeight - 4) m.style.top = Math.max(4, innerHeight - 4 - r.height) + "px";
});

// ------------------------------------------------------------------ two columns across the screen
// Ross Calc's standard-width columns are drawn half the grid's width each, here only; nothing in the list changes.
// A column you have made wider or narrower (in Ross Calc or here) keeps that size.
const wide = document.createElement("style");
document.head.append(wide);
let lastRule = "";
function phoneWidth() {
  const rh = grid.querySelector("col.rowheadcol");
  const rhw = rh ? rh.getBoundingClientRect().width || parseFloat(rh.style.width) || 44 : 44;
  return Math.max(STD_W, Math.floor((gridwrap.clientWidth - rhw) / 2));
}
function widen() {
  const w = phoneWidth();
  const cols = grid.querySelectorAll("colgroup col:not(.rowheadcol)");
  let total = 0;
  cols.forEach((col, c) => {
    const std = S.widths[c] === STD_W;
    col.classList.toggle("pw", std);
    total += std ? w : S.widths[c];
  });
  const rh = grid.querySelector("col.rowheadcol");
  total += rh ? parseFloat(rh.style.width) || 44 : 44;
  const rule = `#grid col.pw { width: ${w}px !important; } #grid { width: ${total}px !important; }`;
  if (rule !== lastRule) { wide.textContent = rule; lastRule = rule; }
  if (S.editing) placeEditor();
}
function placeEditor() {                           // the cell being typed in may have just grown
  const td = grid.querySelector(`td[data-r="${S.editing.r}"][data-c="${S.editing.c}"]`);
  if (!td) return;
  editor.style.left = td.offsetLeft + "px";
  editor.style.top = (S.editing.r < S.freeze ? td.getBoundingClientRect().top - gridwrap.getBoundingClientRect().top
    - gridwrap.clientTop + gridwrap.scrollTop : td.offsetTop) + "px";
  editor.style.width = Math.max(td.offsetWidth + 1, 90) + "px";
  editor.style.height = td.offsetHeight + 1 + "px";
}
let widenQueued = false;
const widenSoon = () => { if (widenQueued) return; widenQueued = true; requestAnimationFrame(() => { widenQueued = false; widen(); }); };
new MutationObserver(widenSoon).observe(grid.querySelector("colgroup"), { attributes: true, subtree: true, attributeFilter: ["style"] });
new ResizeObserver(widenSoon).observe(gridwrap);
// sizing a widened column starts from the width you see
gridwrap.addEventListener("pointerdown", (e) => {
  const h = e.target.closest && e.target.closest(".cresize");
  if (!h) return;
  const c = +h.dataset.c - (h.classList.contains("l") ? 1 : 0);
  if (c >= 0 && S.widths[c] === STD_W) S.widths[c] = phoneWidth();
}, true);
widen();

// ------------------------------------------------------------------ the line above the keys: size, hide, show
// Drag it up for bigger keys, down for more rows; all the way down (or Hide keys) slides the keys away, and the
// cells fill the screen. Show keys, or a swipe up, brings them back; so does starting to type in a number cell.
const split = $("split"), hideBtn = $("p-hide");
const HIDDEN = "ross-calc-phone-hidden";
let lastKeys = keep.get(KEYS);
function setKeys(px) {
  const h = app.clientHeight;
  const v = Math.round(Math.max(170, Math.min(h * 0.72, px)));
  app.style.setProperty("--keys", v + "px");
  return v;
}
function showKeys(on, remember = true) {
  document.body.classList.toggle("keys-off", !on);
  hideBtn.querySelector("span").textContent = on ? "Hide keys" : "Show keys";
  hideBtn.setAttribute("aria-expanded", on ? "true" : "false");
  if (remember) keep.set(HIDDEN, !on);
  widenSoon();
  if (on && S.editing) requestAnimationFrame(() => { placeEditor(); });
}
const keysOff = () => document.body.classList.contains("keys-off");
if (Number.isFinite(lastKeys)) setKeys(lastKeys);
if (keep.get(HIDDEN)) showKeys(false, false);

let sp = null;
split.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  sp = { y: e.clientY, h: keysOff() ? 0 : opbar.getBoundingClientRect().height, id: e.pointerId, moved: false };
  split.setPointerCapture(e.pointerId);
  split.classList.add("drag");
});
split.addEventListener("pointermove", (e) => {
  if (!sp || e.pointerId !== sp.id) return;
  const dy = sp.y - e.clientY;
  if (Math.abs(dy) > 8) sp.moved = true;
  if (!sp.moved || keysOff()) return;
  const want = sp.h + dy;
  if (want >= 170) setKeys(want);
  split.classList.toggle("going", want < 120);       // let go now and the keys slide away
});
const endSplit = (e) => {
  if (!sp || e.pointerId !== sp.id) return;
  const dy = sp.y - e.clientY, { h, moved } = sp;
  sp = null;
  split.classList.remove("drag", "going");
  if (!moved) { showKeys(keysOff()); return; }       // a tap (on the line or the button): hide or show
  if (keysOff()) { if (dy > 30) showKeys(true); return; }
  if (h + dy < 120) {                                 // dragged all the way down: away, at the size they were
    if (Number.isFinite(lastKeys)) setKeys(lastKeys); else app.style.removeProperty("--keys");
    showKeys(false);
    return;
  }
  lastKeys = setKeys(h + dy);
  keep.set(KEYS, lastKeys);
  widenSoon();
};
split.addEventListener("pointerup", endSplit);
split.addEventListener("pointercancel", (e) => { if (sp && e.pointerId === sp.id) { sp = null; split.classList.remove("drag", "going"); } });
split.addEventListener("dblclick", () => { if (keysOff()) return; app.style.removeProperty("--keys"); keep.set(KEYS, null); });
// typing in a number cell with the keys away: they come back (in column A the phone's keyboard does the typing)
editor.addEventListener("focus", () => { if (keysOff() && !wantsWords()) showKeys(true); });
formula.addEventListener("focus", () => { if (keysOff() && !wantsWords()) showKeys(true); });

// the title in the phone's app list
const retitle = () => { if (/ – Ross Calc$/.test(document.title)) document.title = document.title + " Phone"; };
new MutationObserver(retitle).observe(document.querySelector("title"), { childList: true });
retitle();
// ------------------------------------------------------------------ choosing cells, and Cut, Copy, Paste, Move (1.3.0)
// Press and hold a cell: it's chosen, and the bar comes up. Keep your finger down and drag to choose more, or
// let go and tap the last cell. Then Cut, Copy, Paste or Move (Ross Calc's own, which bring bold and shade along).
// After Cut or Copy, tap where they should go and Paste. Move: tap where they should go. ✕ closes the bar.
const selbar = $("selbar"), selN = $("sel-n");
let mode = null;                                   // null | "choosing" | "copied" | "moving"
let copiedN = 0, keysWereOff = false;
const count = () => { const [r1, c1, r2, c2] = RC.area(); return (r2 - r1 + 1) * (c2 - c1 + 1); };
const cellsWord = (n) => n + (n === 1 ? " cell" : " cells");
function showBar() {
  selbar.hidden = !mode;
  selbar.classList.toggle("moving", mode === "moving");
  const btn = (a) => selbar.querySelector(`[data-a="${a}"]`);
  const only = { choosing: ["cut", "copy", "paste", "move", "close"], copied: ["paste", "close"], moving: ["close"] }[mode] || [];
  for (const b of selbar.querySelectorAll("button")) b.hidden = !only.includes(b.dataset.a);
  btn("close").textContent = mode === "moving" ? "Cancel" : "\u2715";
  if (mode === "choosing") selN.textContent = cellsWord(count()) + " chosen";
  else if (mode === "copied") selN.textContent = cellsWord(copiedN) + ": tap where, then Paste";
  else if (mode === "moving") selN.textContent = "Tap where they should go (the top-left cell)";
  widenSoon();
}
function setMode(m) { mode = m; showBar(); }
function finishMove() {
  setMode(null);
  // the tap that placed them also makes a click a moment later; the keys coming back at once would be under
  // it, so that click is ignored and the keys return just after
  const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
  document.addEventListener("click", swallow, true);
  setTimeout(() => {
    document.removeEventListener("click", swallow, true);
    if (!keysWereOff) showKeys(true, false);
  }, 400);
}
for (const b of selbar.querySelectorAll("button")) {
  b.addEventListener("pointerdown", (e) => e.preventDefault());
  b.addEventListener("click", async () => {
    const a = b.dataset.a;
    if (a === "close") {
      if (mode === "moving") { RC.cancelMove(); return; }
      const [r, c] = S.cur; RC.select(r, c); setMode(null); return;
    }
    if (S.editing) RC.endEdit(true);
    if (a === "cut" || a === "copy") { copiedN = count(); await RC.copyCells(a === "cut"); setMode("copied"); }
    else if (a === "paste") { await RC.pasteFromMenu(); setMode(null); }
    else if (a === "move") {
      keysWereOff = keysOff();
      setMode("moving");
      showKeys(false, false);                       // the keys slide away, for more rows to aim at
      RC.startMove();
    }
  });
}
document.addEventListener("rosscalc:move", (e) => { if (!e.detail.moving && mode === "moving") finishMove(); });

// press and hold (Ross Calc's own press-and-hold choice is replaced by this one on the phone)
let lp = null;
const HOLD = 450;
const cellAtPoint = (x, y) => {
  const el = document.elementFromPoint(x, y);
  const td = el && el.closest && el.closest("#grid td");
  return td ? [+td.dataset.r, +td.dataset.c] : null;
};
gridwrap.addEventListener("contextmenu", (e) => {
  if (e.target === editor) return;
  if (e.pointerType === "touch" || lp || (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents)) {
    e.preventDefault(); e.stopPropagation();
  }
}, true);
gridwrap.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch" || mode === "moving") return;
  const td = e.target.closest && e.target.closest("#grid td");
  if (!td || e.target === editor) return;
  const r = +td.dataset.r, c = +td.dataset.c;
  lp = { x: e.clientX, y: e.clientY, r, c, id: e.pointerId, on: false, moved: false };
  lp.timer = setTimeout(() => {
    if (!lp || lp.moved) return;
    lp.on = true;
    if (S.editing) RC.endEdit(true);
    RC.select(r, c);
    try { navigator.vibrate && navigator.vibrate(12); } catch (err) { /* fine */ }
    setMode("choosing");
  }, HOLD);
}, true);
gridwrap.addEventListener("pointermove", (e) => {
  if (!lp || e.pointerId !== lp.id || lp.on) return;
  if (Math.abs(e.clientX - lp.x) > 10 || Math.abs(e.clientY - lp.y) > 10) { lp.moved = true; clearTimeout(lp.timer); }
}, true);
// once held, the finger chooses instead of scrolling
gridwrap.addEventListener("touchmove", (e) => {
  if (!lp || !lp.on) return;
  e.preventDefault();
  const t = e.touches[0], at = t && cellAtPoint(t.clientX, t.clientY);
  if (at && (at[0] !== S.cur[0] || at[1] !== S.cur[1])) { RC.select(at[0], at[1], true); showBar(); }
}, { passive: false });
const endHold = () => { if (lp) clearTimeout(lp.timer); };
gridwrap.addEventListener("touchend", endHold);
gridwrap.addEventListener("pointercancel", (e) => { if (lp && e.pointerId === lp.id && !lp.on) { endHold(); lp = null; } }, true);
gridwrap.addEventListener("pointerup", (e) => {
  if (e.pointerType !== "touch") return;
  const held = lp && e.pointerId === lp.id ? lp : null;
  if (held) { clearTimeout(held.timer); lp = null; }
  if (held && held.on) { e.stopPropagation(); showBar(); return; }          // the hold itself: no tap
  if (mode === "moving") return;                                            // Ross Calc moves them there
  if (!held || held.moved) return;                                          // a scroll
  const at = cellAtPoint(e.clientX, e.clientY);
  if (!at) return;
  if (mode === "choosing") { e.stopPropagation(); RC.select(at[0], at[1], true); showBar(); return; }   // tap the last
  if (mode === "copied") { e.stopPropagation(); RC.select(at[0], at[1]); return; }                     // where to paste
}, true);

window.RossCalcPhone = { VERSION, setMode, widen, setKeys, showKeys, typeText, backspace, equals, enter, wantsWords };
