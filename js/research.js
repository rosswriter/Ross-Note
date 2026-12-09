// A PDF to read (PDF.js 5.4, vendor/pdfjs: fetched the first time it's needed, then kept for use offline).
// RossDraft 1.4: a research PDF shown in the page's place. RossDraft / RW-Draft 1.19.0 (and Ross Note V9): any PDF,
// opened with File ▸ Open a PDF to Read…, filling the window; and in both:
//   - words to select and copy (the page's text, laid invisibly over it), and Find (Ctrl+F; Enter, ‹ ›; every match
//     marked, "3 of 12");
//   - Page n of N (type a number to go there); − / + / Fit Width, the page kept on screen, softer, while it's drawn
//     afresh at the new size; the pages either side drawn ahead;
//   - right-click (or press and hold) a picture: Save Picture As… at its own size, as PNG or JPEG; or Save This Page
//     as a Picture…; and Pictures…: this page, every page as one long picture, or every page in rows;
//   - a PDF whose text is scrambled (the pages look right, but the letters behind them aren't the ones shown, so
//     Find and Copy give nonsense) is said to be so.
// The PDF itself is only read.

let pdfjs = null;
async function lib() {
  if (pdfjs) return pdfjs;
  pdfjs = await import("../vendor/pdfjs/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  return pdfjs;
}

// Ross Writer 8.18.2's test: Latin-alphabet writing has vowels for a third or more of its letters; scrambled text
// ("7KH WURXEOH" for "The trouble") far fewer, and is mostly capitals. Other alphabets aren't judged.
export function garbled(text) {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  const latin = letters.filter((c) => c.charCodeAt(0) < 128);
  if (latin.length < 150 || latin.length < 0.7 * letters.length) return false;
  const vowels = latin.filter((c) => "AEIOUYaeiouy".includes(c)).length / latin.length;
  const upper = latin.filter((c) => c >= "A" && c <= "Z").length / latin.length;
  return vowels < 0.24 || (upper > 0.85 && vowels < 0.3);
}

const fold = (s) => s.toLowerCase().replace(/[‘’ʼ′]/g, "'").replace(/[“”″]/g, '"').replace(/[‐‑‒–—]/g, "-").replace(/\s+/g, " ");
const MAX_SIDE = 32000, MAX_AREA = 200e6;       // the largest picture a browser will make

// box: an element to fill; file: the PDF (a File);
// actions: { share(file), save(blob, name, desc, ext, mime), ask(title, el, buttons), toast(msg), close() }
// Returns { destroy, doc, find(text), goTo(n), pageNow(), pictureAt(n, x, y), savePicture(n, pic, fmt),
//           savePages(how, fmt, dpi), garbled }.
export async function showPdf(box, file, actions = {}) {
  const L = await lib();
  box.textContent = "";
  box.classList.add("pdfview");
  const bar = document.createElement("div");
  bar.className = "pdfbar";
  const note = document.createElement("div");
  note.className = "pdfnote";
  note.hidden = true;
  const pages = document.createElement("div");
  pages.className = "pdfpages";
  // 1.19.1: the pages, and beside them (when shown) the highlights and comments
  const body = document.createElement("div");
  body.className = "pdfbody";
  const side = document.createElement("div");
  side.className = "pdfside";
  side.hidden = true;
  body.append(pages, side);
  box.append(bar, note, body);
  const data = new Uint8Array(await file.arrayBuffer());
  let bytes = data.slice();            // (the PDF as it is now: PDF.js is handed the other copy, and keeps it)
  const doc = await L.getDocument({ data, standardFontDataUrl: new URL("../vendor/pdfjs/standard_fonts/", import.meta.url).href,
    isEvalSupported: false }).promise;
  const N = doc.numPages;
  const base = (file.name || "PDF").replace(/\.pdf$/i, "");
  let zoom = 0;            // 0: the width of the view
  const scroller = () => box.closest(".scroller") || box.closest(".pdfscroll") || document.scrollingElement;

  // --- the bar
  let barSel = null;
  bar.addEventListener("pointerdown", (e) => {
    const sel = window.getSelection();
    barSel = sel && !sel.isCollapsed && sel.rangeCount ? { range: sel.getRangeAt(0).cloneRange(), t: Date.now() } : null;
    if (e.target.closest("button")) e.preventDefault();          // (the button doesn't take the focus, or the selection)
  }, true);
  bar.addEventListener("click", () => setTimeout(() => { barSel = null; }, 0));
  const btn = (label, title, fn, cls) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.title = title;
    if (cls) b.className = cls;
    b.onclick = fn;
    bar.appendChild(b);
    return b;
  };
  const info = document.createElement("span");
  info.className = "pdfinfo";
  info.textContent = file.name || "PDF";
  info.title = `${file.name} · ${N} page${N === 1 ? "" : "s"}`;
  bar.appendChild(info);
  const pg = document.createElement("span");
  pg.className = "pdfpg";
  const pgIn = document.createElement("input");
  pgIn.type = "text";
  pgIn.inputMode = "numeric";
  pgIn.value = "1";
  pgIn.title = "The page shown: type a number and press Enter to go there";
  pgIn.size = 3;
  pg.append("Page ", pgIn, ` of ${N}`);
  bar.appendChild(pg);
  pgIn.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); goTo(parseInt(pgIn.value, 10) || 1); pgIn.blur(); }
  });
  btn("−", "Smaller", () => setZoom((zoom || fitScale()) / 1.2));
  btn("+", "Larger", () => setZoom((zoom || fitScale()) * 1.2));
  btn("Fit Width", "The page as wide as the view", () => setZoom(0));
  const findIn = document.createElement("input");
  findIn.type = "search";
  findIn.className = "pdffind";
  findIn.placeholder = "Find in the PDF";
  findIn.title = "Find words in the PDF (Ctrl+F); Enter for the next";
  bar.appendChild(findIn);
  const prevB = btn("‹", "The match before (Shift+Enter)", () => step(-1));
  const nextB = btn("›", "The next match (Enter)", () => step(1));
  const count = document.createElement("span");
  count.className = "pdfcount";
  bar.appendChild(count);
  btn("Pictures…", "Save this page, or every page, as a picture", () => picturesDialog());
  // 1.19.1: highlights and comments
  const hlB = btn("Highlight", "Highlight the words selected (choose the colour with ▾)", () => highlightSelection(hlColour), "pdfhl");
  const hlSw = document.createElement("span");
  hlSw.className = "pdfsw";
  hlB.prepend(hlSw);
  btn("▾", "The highlight's colour", (e) => colourMenu(e.currentTarget), "pdfhlc");
  btn("Comment…", "A comment on the words selected (none selected: a note placed where you next click or tap)", () => commentSelection());
  const listB = btn("Comments", "The highlights and comments in this PDF, beside the pages", () => toggleSide());
  const saveB = (actions.saveBack || actions.save) ? btn("Save", "Save the highlights and comments into the PDF (Ctrl+S)", () => saveMarks(), "pdfsave") : null;
  if (saveB) saveB.disabled = true;
  // 1.20.0: the PDF presented, a page filling the screen, with drawing over it
  btn("Present", "Present it, a page at a time filling the screen, and draw over it (lines, arrows, boxes, circles, highlighter)", () => presentNow(), "pdfpresent");
  if (actions.share) btn(navigator.canShare && navigator.canShare({ files: [file] }) ? "Share…" : "Save a Copy…", "Open it in another app, or keep a copy", () => actions.share(file));
  if (actions.close) btn("Close", "Close the PDF", () => actions.close(), "pdfclose");

  // --- the pages
  const first = await doc.getPage(1);
  const baseVp = first.getViewport({ scale: 1 });
  const fitScale = () => Math.max(0.2, (pages.clientWidth - 24) / baseVp.width);
  const slots = [], sizes = [];
  for (let k = 1; k <= N; k++) {
    const s = document.createElement("div");
    s.className = "pdfpage";
    s.dataset.n = k;
    s.appendChild(document.createElement("canvas"));
    pages.appendChild(s);
    slots.push(s);
  }
  // every page's own size (pages needn't all be the same), read as they're needed
  const pageSize = async (k) => {
    if (!sizes[k]) { const p = await doc.getPage(k); const v = p.getViewport({ scale: 1 }); sizes[k] = [v.width, v.height]; }
    return sizes[k];
  };
  const drawn = new Map();       // page number -> scale drawn at
  const tasks = new Map();
  const layers = new Map();      // page number -> { scale, layer, div }
  const texts = new Map();       // page number -> text content
  const textOf = async (k) => {
    if (!texts.has(k)) texts.set(k, (await doc.getPage(k)).getTextContent());
    return texts.get(k);
  };
  const size = () => {
    const sc = zoom || fitScale();
    slots.forEach((s, i) => {
      const [w, h] = sizes[i + 1] || [baseVp.width, baseVp.height];
      s.style.width = Math.floor(w * sc) + "px";
      s.style.height = Math.floor(h * sc) + "px";
      s.style.setProperty("--scale-factor", sc);
      s.style.setProperty("--total-scale-factor", sc);
      s.style.setProperty("--user-unit", 1);
    });
    return sc;
  };
  const draw = async (s) => {
    const k = +s.dataset.n, sc = zoom || fitScale();
    if (drawn.get(k) === sc) return;
    drawn.set(k, sc);
    if (tasks.get(k)) { try { tasks.get(k).cancel(); } catch (e) { /* done */ } }
    if (!sizes[k]) { await pageSize(k); size(); }
    await marksOf(k);                  // (its highlights and comments: drawn by us, not in the picture of the page)
    const page = await doc.getPage(k);
    const vp = page.getViewport({ scale: sc * (window.devicePixelRatio || 1) });
    // drawn on a canvas of its own; the old one (stretched to the new size: softer) stays until it's done
    const c = document.createElement("canvas");
    c.width = Math.floor(vp.width);
    c.height = Math.floor(vp.height);
    const t = page.render({ canvas: c, canvasContext: c.getContext("2d"), viewport: vp, annotationMode: L.AnnotationMode.ENABLE_STORAGE });
    tasks.set(k, t);
    try { await t.promise; } catch (e) { if (drawn.get(k) === sc) drawn.delete(k); return; }
    if (drawn.get(k) !== sc) return;
    const old = s.querySelector("canvas");
    if (old) old.replaceWith(c); else s.prepend(c);
    drawMarks(k);
    await textLayer(k, s, page, sc);
  };
  const textLayer = async (k, s, page, sc) => {
    const had = layers.get(k);
    if (had && had.scale === sc) return had;
    const div = document.createElement("div");
    div.className = "textLayer";
    const layer = new L.TextLayer({ textContentSource: await textOf(k), container: div, viewport: page.getViewport({ scale: sc }) });
    try { await layer.render(); } catch (e) { return had; }
    if (drawn.get(k) !== sc) return had;
    // 1.19.2: the end of the page's words: moved beside the edge of a selection as it's dragged (below), so a finger
    // or the mouse in the space between lines or words doesn't stretch the selection to the page's start or end
    const end = document.createElement("div");
    end.className = "endOfContent";
    div.append(end);
    div.addEventListener("pointerdown", () => div.classList.add("selecting"));
    div.addEventListener("copy", (ev) => {
      ev.clipboardData.setData("text/plain", String(document.getSelection()).normalize("NFKC").replace(/\u0000/g, ""));
      ev.preventDefault();
    });
    ends.set(div, end);
    if (had) { ends.delete(had.div); had.div.remove(); }
    s.appendChild(div);
    const got = { scale: sc, layer, div };
    layers.set(k, got);
    markFound(k);
    return got;
  };
  // --- 1.19.2: selecting by touch (and mouse): as PDF.js's own viewer does it
  const ends = new Map();              // text layer -> its end-of-content marker
  const resetEnd = (end, lay) => { lay.append(end); end.style.width = ""; end.style.height = ""; end.style.userSelect = ""; lay.classList.remove("selecting"); };
  let pointerDown = false, prevRange = null;
  let lastPointer = "mouse";
  const onPDown = (e) => { pointerDown = true; lastPointer = e.pointerType || "mouse"; };
  const onPUp = () => { pointerDown = false; ends.forEach(resetEnd); prevRange = null; };
  const onSelChange = () => {
    if (!box.isConnected) return;
    const sel = document.getSelection();
    if (!sel || sel.rangeCount === 0) { ends.forEach(resetEnd); prevRange = null; return; }
    const active = new Set();
    for (let i = 0; i < sel.rangeCount; i++) {
      const range = sel.getRangeAt(i);
      for (const lay of ends.keys()) if (!active.has(lay) && range.intersectsNode(lay)) active.add(lay);
    }
    for (const [lay, end] of ends) { if (active.has(lay)) lay.classList.add("selecting"); else resetEnd(end, lay); }
    if (!active.size) { prevRange = null; return; }
    const range = sel.getRangeAt(0);
    const modifyStart = prevRange && (range.compareBoundaryPoints(Range.END_TO_END, prevRange) === 0 ||
      range.compareBoundaryPoints(Range.START_TO_END, prevRange) === 0);
    let anchor = modifyStart ? range.startContainer : range.endContainer;
    if (anchor.nodeType === Node.TEXT_NODE) anchor = anchor.parentNode;
    if (!modifyStart && range.endOffset === 0) {
      try {
        do { while (!anchor.previousSibling) anchor = anchor.parentNode; anchor = anchor.previousSibling; } while (!anchor.childNodes.length);
      } catch (e) { prevRange = range.cloneRange(); return; }
    }
    const lay = anchor.parentElement && anchor.parentElement.closest(".textLayer");
    const end = lay && ends.get(lay);
    if (end && anchor.parentElement) {
      end.style.width = lay.style.width;
      end.style.height = lay.style.height;
      end.style.userSelect = "text";
      anchor.parentElement.insertBefore(end, modifyStart ? anchor : anchor.nextSibling);
    }
    prevRange = range.cloneRange();
  };
  const onBlur = () => { pointerDown = false; ends.forEach(resetEnd); };
  const onKeyUp = () => { if (!pointerDown) ends.forEach(resetEnd); };
  document.addEventListener("pointerdown", onPDown);
  document.addEventListener("pointerup", onPUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("keyup", onKeyUp);
  document.addEventListener("selectionchange", onSelChange);

  const near = new Set();
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      const k = +e.target.dataset.n;
      if (e.isIntersecting) { near.add(k); draw(e.target); } else near.delete(k);
    }
  }, { root: box.closest(".scroller") || box.closest(".pdfscroll") || null, rootMargin: "900px 0px" });
  const setZoom = (z) => {
    const keep = pageNow();
    zoom = z && Math.abs(z - fitScale()) > 0.01 ? Math.min(6, Math.max(0.2, z)) : 0;
    size();
    for (const s of slots) { io.unobserve(s); io.observe(s); }
    goTo(keep, true);
  };
  // the page shown: the one across the middle of the view
  const pageNow = () => {
    const sc = scroller();
    const r = sc && sc.getBoundingClientRect ? sc.getBoundingClientRect() : { top: 0, height: innerHeight };
    const mid = (r.top || 0) + Math.min(r.height || innerHeight, innerHeight) / 3;
    for (const s of slots) { const b = s.getBoundingClientRect(); if (b.bottom >= mid) return +s.dataset.n; }
    return N;
  };
  const goTo = (n, quiet) => {
    n = Math.max(1, Math.min(N, n | 0));
    const s = slots[n - 1], sc = scroller();
    if (sc && sc !== document.scrollingElement) sc.scrollTop += s.getBoundingClientRect().top - sc.getBoundingClientRect().top - bar.offsetHeight - 8;
    else s.scrollIntoView({ block: "start" });
    pgIn.value = n;
    if (!quiet) draw(s);
  };
  const onScroll = () => { if (document.activeElement !== pgIn) pgIn.value = pageNow(); };
  const sc0 = scroller();
  (sc0 === document.scrollingElement ? window : sc0).addEventListener("scroll", onScroll, { passive: true });
  size();
  for (const s of slots) io.observe(s);
  const ro = new ResizeObserver(() => { if (!zoom) { size(); for (const s of slots) { io.unobserve(s); io.observe(s); } } });
  ro.observe(pages);
  // every page's size known, in the background (a book of mixed page sizes lays out right)
  (async () => { for (let k = 1; k <= N; k++) await pageSize(k); size(); })().catch(() => {});

  // --- scrambled text?
  let isGarbled = false;
  (async () => {
    let t = "";
    for (let k = 1; k <= Math.min(4, N); k++) t += (await textOf(k)).items.map((i) => i.str || "").join(" ") + "\n";
    isGarbled = garbled(t);
    if (isGarbled) {
      note.hidden = false;
      note.textContent = "The text in this PDF is scrambled: the pages look right, but the letters behind them aren't the ones shown " +
        "(the program that made it didn't record which letters its fonts draw), so Find and Copy will give nonsense here.";
    }
  })().catch(() => {});

  // --- Find
  let found = [], at = -1, findSeq = 0;
  const pageText = async (k) => {
    const items = (await textOf(k)).items;
    let s = "";
    const starts = [];
    items.forEach((it, i) => {
      starts[i] = s.length;
      s += it.str || "";
      if (it.hasEOL) s += " ";
    });
    return { s: fold(s), starts, n: items.length, raw: s };
  };
  // the text items a match covers, and which part of each ([item, from, to] in the item's own text)
  const itemsIn = (pt, a, b) => {
    const out = [];
    for (let i = 0; i < pt.n; i++) {
      const s0 = pt.starts[i], s1 = i + 1 < pt.n ? pt.starts[i + 1] : pt.s.length;
      if (s1 > a && s0 < b) out.push([i, Math.max(0, a - s0), Math.min(s1, b) - s0]);
    }
    return out;
  };
  // only the words found marked (not the whole line they're in): the item's text split round them
  const markFound = (k) => {
    const lay = layers.get(k);
    if (!lay) return;
    const divs = lay.layer.textDivs || [];
    for (const d of lay.div.querySelectorAll("[data-plain]")) { d.textContent = d.dataset.plain; delete d.dataset.plain; }
    const parts = new Map();          // item -> [[from, to, current]]
    found.forEach((f, j) => {
      if (f.page !== k) return;
      for (const [i, a, b] of f.items) {
        if (!parts.has(i)) parts.set(i, []);
        parts.get(i).push([a, b, j === at]);
      }
    });
    for (const [i, list] of parts) {
      const d = divs[i];
      if (!d) continue;
      const t = d.textContent;
      d.dataset.plain = t;
      list.sort((x, y) => x[0] - y[0]);
      d.textContent = "";
      let p = 0;
      for (const [a, b, cur] of list) {
        if (a < p) continue;
        if (a > p) d.append(t.slice(p, a));
        const m = document.createElement("span");
        m.className = "pdffound" + (cur ? " pdfcur" : "");
        m.textContent = t.slice(a, Math.min(b, t.length));
        d.append(m);
        p = Math.min(b, t.length);
      }
      if (p < t.length) d.append(t.slice(p));
    }
  };
  let lastQ = "";
  const find = async (q) => {
    const seq = ++findSeq;
    lastQ = fold(q || "").trim();
    const old = new Set(found.map((f) => f.page));
    found = [];
    at = -1;
    q = fold(q || "").trim();
    if (q) {
      for (let k = 1; k <= N; k++) {
        const pt = await pageText(k);
        if (seq !== findSeq) return found.length;
        let i = pt.s.indexOf(q);
        while (i >= 0) {
          found.push({ page: k, items: itemsIn(pt, i, i + q.length) });
          i = pt.s.indexOf(q, i + Math.max(1, q.length));
        }
      }
    }
    for (const k of old) markFound(k);
    for (const k of new Set(found.map((f) => f.page))) markFound(k);
    if (found.length) {
      const now = pageNow();
      at = Math.max(0, found.findIndex((f) => f.page >= now));
      await show();
    } else count.textContent = q ? "Not found" : "";
    return found.length;
  };
  const show = async () => {
    const f = found[at];
    count.textContent = `${at + 1} of ${found.length}`;
    for (const k of new Set(found.map((x) => x.page))) markFound(k);
    goTo(f.page, true);
    await draw(slots[f.page - 1]);
    markFound(f.page);
    const lay = layers.get(f.page);
    const d0 = lay && lay.layer.textDivs && lay.layer.textDivs[f.items[0][0]];
    const d = (d0 && d0.querySelector(".pdfcur")) || d0;
    const sc = scroller();
    if (d && sc && sc !== document.scrollingElement) {
      const r = d.getBoundingClientRect(), sr = sc.getBoundingClientRect();
      if (r.top < sr.top + bar.offsetHeight + 10 || r.bottom > sr.bottom - 10) sc.scrollTop += r.top - sr.top - sr.height / 3;
    } else if (d) d.scrollIntoView({ block: "center" });
    pgIn.value = f.page;
  };
  const step = async (dir) => {
    if (!found.length) { if (findIn.value.trim()) await find(findIn.value); return; }
    at = (at + dir + found.length) % found.length;
    await show();
  };
  let findTimer = 0;
  findIn.addEventListener("input", () => { clearTimeout(findTimer); findTimer = setTimeout(() => find(findIn.value), 250); });
  findIn.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(findTimer);
      if (fold(findIn.value).trim() !== lastQ) find(findIn.value);      // (typed, not yet looked for)
      else step(e.shiftKey ? -1 : 1);
    }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); findIn.value = ""; find(""); findIn.blur(); }
  });

  // --- pictures in the page: where each is drawn (the page's drawing instructions, the drawing position followed)
  const pics = new Map();
  const picturesOn = async (k) => {
    if (pics.has(k)) return pics.get(k);
    const page = await doc.getPage(k);
    const ops = await page.getOperatorList();
    const O = L.OPS;
    const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
      m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
    const box_ = (m) => {
      const xs = [], ys = [];
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { xs.push(m[0] * x + m[2] * y + m[4]); ys.push(m[1] * x + m[3] * y + m[5]); }
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    };
    let ctm = [1, 0, 0, 1, 0, 0];
    const stack = [], out = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], a = ops.argsArray[i];
      if (fn === O.save) stack.push(ctm);
      else if (fn === O.restore) ctm = stack.pop() || ctm;
      else if (fn === O.transform) ctm = mul(a, ctm);
      else if (fn === O.paintFormXObjectBegin) { stack.push(ctm); if (a && Array.isArray(a[0]) && a[0].length === 6) ctm = mul(a[0], ctm); }
      else if (fn === O.paintFormXObjectEnd) ctm = stack.pop() || ctm;
      else if (fn === O.paintImageXObject || fn === O.paintImageXObjectRepeat || fn === O.paintInlineImageXObject) {
        const bb = box_(ctm);
        if (bb[2] - bb[0] < 3 || bb[3] - bb[1] < 3) continue;
        out.push({ bbox: bb, id: typeof a[0] === "string" ? a[0] : null, inline: typeof a[0] === "object" ? a[0] : null, order: out.length });
      }
    }
    pics.set(k, out);
    return out;
  };
  // the picture under a place on page k (CSS pixels from the page's top left), the one drawn last (on top)
  const pictureAt = async (k, x, y) => {
    const page = await doc.getPage(k);
    const vp = page.getViewport({ scale: zoom || fitScale() });
    const [px, py] = vp.convertToPdfPoint(x, y);
    const hits = (await picturesOn(k)).filter((p) => px >= p.bbox[0] - 0.5 && px <= p.bbox[2] + 0.5 && py >= p.bbox[1] - 0.5 && py <= p.bbox[3] + 0.5);
    return hits.length ? hits[hits.length - 1] : null;
  };
  // the picture as stored: its own size (else, a sharp copy of where it's drawn)
  const pictureCanvas = async (k, pic) => {
    const page = await doc.getPage(k);
    let obj = null;
    if (pic.inline) obj = pic.inline;
    else if (pic.id) {
      const store = pic.id.startsWith("g_") ? page.commonObjs : page.objs;
      try { obj = store.has(pic.id) ? store.get(pic.id) : await new Promise((ok) => store.get(pic.id, ok)); } catch (e) { obj = null; }
    }
    const c = obj && objCanvas(obj);
    if (c) return { canvas: c, copied: false };
    return { canvas: await regionCanvas(k, pic.bbox, 300), copied: true };
  };
  const objCanvas = (obj) => {
    const w = obj.width, h = obj.height;
    if (!w || !h) return null;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (obj.bitmap) { g.drawImage(obj.bitmap, 0, 0); return c; }
    if (!obj.data) return null;
    const id = g.createImageData(w, h), d = id.data, s = obj.data;
    if (obj.kind === 3 || s.length >= w * h * 4) { d.set(s.subarray(0, w * h * 4)); }
    else if (obj.kind === 2 || s.length >= w * h * 3) {
      for (let i = 0, j = 0; i < w * h; i++, j += 3) { d[i * 4] = s[j]; d[i * 4 + 1] = s[j + 1]; d[i * 4 + 2] = s[j + 2]; d[i * 4 + 3] = 255; }
    } else if (obj.kind === 1) {
      const row = (w + 7) >> 3;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = (s[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0, i = (y * w + x) * 4;
        d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
      }
    } else return null;
    g.putImageData(id, 0, 0);
    return c;
  };
  // a part of page k (PDF points: x0, y0, x1, y1), drawn at dpi, on white
  const regionCanvas = async (k, bb, dpi) => {
    const page = await doc.getPage(k);
    let sc = dpi / 72;
    const full = page.getViewport({ scale: 1 });
    while (full.width * full.height * sc * sc > 40e6 && sc > 1) sc *= 0.8;
    const vp = page.getViewport({ scale: sc });
    const pc = document.createElement("canvas");
    pc.width = Math.floor(vp.width);
    pc.height = Math.floor(vp.height);
    const g = pc.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, pc.width, pc.height);
    await page.render({ canvas: pc, canvasContext: g, viewport: vp }).promise;
    if (!bb) return pc;
    const r = vp.convertToViewportRectangle(bb);
    const x0 = Math.max(0, Math.floor(Math.min(r[0], r[2]))), y0 = Math.max(0, Math.floor(Math.min(r[1], r[3])));
    const x1 = Math.min(pc.width, Math.ceil(Math.max(r[0], r[2]))), y1 = Math.min(pc.height, Math.ceil(Math.max(r[1], r[3])));
    const c = document.createElement("canvas");
    c.width = Math.max(1, x1 - x0);
    c.height = Math.max(1, y1 - y0);
    c.getContext("2d").drawImage(pc, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
    return c;
  };
  const blobOf = (c, fmt) => new Promise((ok) => {
    if (fmt === "jpg") {
      // see-through parts on white (a JPEG can't be see-through)
      const w = document.createElement("canvas");
      w.width = c.width; w.height = c.height;
      const g = w.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, w.width, w.height); g.drawImage(c, 0, 0);
      w.toBlob(ok, "image/jpeg", 0.92);
    } else c.toBlob(ok, "image/png");
  });
  const saveBlob = async (blob, name, fmt) => {
    const ext = fmt === "jpg" ? ".jpg" : ".png";
    if (actions.save) return actions.save(blob, name + ext, fmt === "jpg" ? "JPEG picture" : "PNG picture", ext, fmt === "jpg" ? "image/jpeg" : "image/png");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name + ext; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
    return name + ext;
  };
  const askFormat = async (title, text) => {
    if (!actions.ask) return "png";
    const p = document.createElement("div");
    p.textContent = text;
    return actions.ask(title, p, [["Save as PNG", "png", true], ["Save as JPEG", "jpg"]]);
  };
  const say = (m) => { if (actions.toast) actions.toast(m); };
  const savePicture = async (k, pic, fmt) => {
    const list = await picturesOn(k);
    const n = list.indexOf(pic) + 1 || 1;
    const { canvas, copied } = await pictureCanvas(k, pic);
    if (!fmt) {
      fmt = await askFormat("Save Picture As", `The picture is ${canvas.width} × ${canvas.height}. PNG keeps it exactly (and any ` +
        "see-through parts); JPEG makes a smaller file of a photo.");
      if (!fmt) return null;
    }
    const blob = await blobOf(canvas, fmt);
    const name = await saveBlob(blob, `${base}, page ${k}, picture ${n}`, fmt);
    if (name) say(copied ? `Saved ${name}: a sharp copy of the page there (the picture itself couldn't be unpacked).` : `Saved ${name} (${canvas.width} × ${canvas.height}).`);
    return { name, blob, width: canvas.width, height: canvas.height, copied };
  };
  // every page (or one) as a picture: "page" (page k), "long" (one under another), "rows" (four to a row)
  const savePages = async (how, fmt, dpi = 150, k = pageNow(), cols = 4) => {
    const GAP = 12;
    let list = how === "page" ? [k] : Array.from({ length: N }, (_, i) => i + 1);
    for (const j of list) await pageSize(j);
    const pts = list.map((j) => sizes[j]);
    const plan = (sc) => {
      const ws = pts.map((p) => Math.floor(p[0] * sc)), hs = pts.map((p) => Math.floor(p[1] * sc));
      if (how === "rows") {
        const cw = Math.max(...ws), ch = Math.max(...hs), n = Math.min(cols, list.length), rows = Math.ceil(list.length / n);
        return { w: GAP + n * (cw + GAP), h: GAP + rows * (ch + GAP), at: list.map((_, i) => [GAP + (i % n) * (cw + GAP) + ((cw - ws[i]) >> 1), GAP + Math.floor(i / n) * (ch + GAP) + ((ch - hs[i]) >> 1)]) };
      }
      const w = Math.max(...ws);
      let y = 0;
      const at_ = hs.map((h, i) => { const r = [(w - ws[i]) >> 1, y]; y += h + GAP; return r; });
      return { w, h: Math.max(1, y - GAP), at: at_ };
    };
    let sc = dpi / 72, p = plan(sc), smaller = false;
    while ((p.w > MAX_SIDE || p.h > MAX_SIDE || p.w * p.h > MAX_AREA) && sc > 0.2) { sc *= 0.85; p = plan(sc); smaller = true; }
    const whole = document.createElement("canvas");
    whole.width = p.w; whole.height = p.h;
    const g = whole.getContext("2d");
    g.fillStyle = how === "page" ? "#fff" : "#e0e0e0";
    g.fillRect(0, 0, p.w, p.h);
    for (let i = 0; i < list.length; i++) {
      const page = await doc.getPage(list[i]);
      const vp = page.getViewport({ scale: sc });
      const c = document.createElement("canvas");
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      const cg = c.getContext("2d");
      cg.fillStyle = "#fff"; cg.fillRect(0, 0, c.width, c.height);
      await page.render({ canvas: c, canvasContext: cg, viewport: vp }).promise;
      g.drawImage(c, p.at[i][0], p.at[i][1]);
    }
    const blob = await blobOf(whole, fmt);
    const name = await saveBlob(blob, how === "page" ? `${base}, page ${k}` : how === "rows" ? `${base} (all pages)` : base, fmt);
    if (name) say(`Saved ${name} (${p.w} × ${p.h}${smaller ? `; made smaller, to fit the largest picture a browser can make: about ${Math.round(sc * 72)} dpi` : ""}).`);
    return { name, blob, width: p.w, height: p.h, smaller };
  };
  const picturesDialog = async () => {
    if (!actions.ask) return savePages("page", "png");
    const k = pageNow();
    const f = document.createElement("div");
    f.className = "pdfpics";
    f.innerHTML = `<p>Save as a picture:</p>
      <label><input type="radio" name="pdfhow" value="page" checked> This page (page ${k})</label>
      <label><input type="radio" name="pdfhow" value="long"> Every page, as one long picture (one under another)</label>
      <label><input type="radio" name="pdfhow" value="rows"> Every page, small, in rows of four</label>
      <p>Sharpness: <label><input type="radio" name="pdfdpi" value="150" checked> for the screen</label>
      <label><input type="radio" name="pdfdpi" value="300"> for printing</label></p>`;
    const fmt = await actions.ask("Pictures", f, [["Save as PNG", "png", true], ["Save as JPEG", "jpg"]]);
    if (!fmt) return null;
    const how = f.querySelector('input[name="pdfhow"]:checked').value;
    let dpi = +f.querySelector('input[name="pdfdpi"]:checked').value;
    if (how === "rows") dpi = dpi === 300 ? 100 : 60;
    return savePages(how, fmt, dpi, k);
  };

  // --- 1.19.1: highlights and comments, read from the PDF and saved into it (standard PDF highlight and note
  // annotations, as Ross Writer, Acrobat and Okular make and read). The ones it has are drawn by us over the page
  // (PDF.js told not to draw them: noView), so they can be changed, removed and added to; Save writes them all back.
  const COLOURS = { yellow: [255, 235, 59], green: [118, 255, 122], blue: [100, 181, 246], pink: [255, 128, 171] };
  const KINDS = { Highlight: "Highlight", Underline: "Underline", StrikeOut: "StrikeOut", Squiggly: "Squiggly", Text: "Text" };
  // (1.27.2) the colour you last chose, kept (actions.hlColour / actions.onHlColour: the app's own names)
  const FROM_APP = { yellow: "yellow", green: "green", cyan: "blue", magenta: "pink" };
  const TO_APP = { yellow: "yellow", green: "green", blue: "cyan", pink: "magenta" };
  let hlColour = FROM_APP[actions.hlColour] || "yellow";
  hlSw.style.background = `rgb(${COLOURS[hlColour]})`;
  const chooseColour = (name) => { hlColour = name; hlSw.style.background = `rgb(${COLOURS[name]})`; if (actions.onHlColour) actions.onHlColour(TO_APP[name] || "yellow"); };
  const marks = [];                    // { key, page, kind, colour [r,g,b], quads [[8 numbers]…], rect, text, contents, author, date, ref, changed, deleted }
  const marksRead = new Map();         // page -> promise
  let dirty = false, keyNo = 0;
  // 1.20.1: Undo / Redo for highlights, comments and notes (each change: the marks' state before and after)
  const FIELDS = ["deleted", "colour", "contents", "date", "changed"];
  const pick = (m) => Object.fromEntries(FIELDS.map((f) => [f, m[f]]));
  const undos = [], redos = [];
  const record = (entries) => { if (entries.length) { undos.push(entries); redos.length = 0; } };
  const change = (m, fn) => { const before = pick(m); fn(); return { m, before, after: pick(m) }; };
  const replay = (from, to, side) => {
    const op = from.pop();
    if (!op) return false;
    for (const e of op) { Object.assign(e.m, e[side]); redraw(e.m.page); }
    to.push(op);
    setDirty(marks.some((m) => (m.ref ? m.changed || m.deleted : !m.deleted)));
    if (side === "before" && op[0]) goTo(op[0].m.page);
    return true;
  };
  const undoMark = () => replay(undos, redos, "before");
  const redoMark = () => replay(redos, undos, "after");
  const setDirty = (v = true) => { dirty = v; if (saveB) saveB.disabled = !v; listB.textContent = `Comments (${live().length})`; };
  const live = () => marks.filter((m) => !m.deleted);
  const nowDate = () => { const d = new Date(), p2 = (n) => String(n).padStart(2, "0");
    return `D:${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`; };
  const marksOf = (k) => {
    if (!marksRead.has(k)) marksRead.set(k, (async () => {
      const page = await doc.getPage(k);
      let list = [];
      try { list = await page.getAnnotations(); } catch (e) { list = []; }
      const items = (await textOf(k)).items;
      for (const a of list) {
        const kind = KINDS[a.subtype];
        if (!kind) continue;
        let quads = [];
        if (a.quadPoints && a.quadPoints.length >= 8) {
          const q = Array.from(a.quadPoints);
          for (let i = 0; i + 7 < q.length; i += 8) quads.push(q.slice(i, i + 8));
        }
        const rect = Array.from(a.rect || [0, 0, 0, 0]);
        if (!quads.length && kind !== "Text") quads = [[rect[0], rect[3], rect[2], rect[3], rect[0], rect[1], rect[2], rect[1]]];
        const col = a.color && a.color.length >= 3 ? [a.color[0], a.color[1], a.color[2]] : (kind === "Text" ? [255, 235, 59] : COLOURS.yellow);
        const m = { key: ++keyNo, page: k, kind, colour: col, quads, rect, ref: a.id || null, popup: a.popupRef || null,
          contents: (a.contentsObj && a.contentsObj.str) || a.contents || "", author: (a.titleObj && a.titleObj.str) || a.title || "",
          date: a.modificationDate || a.creationDate || "", text: kind === "Text" ? "" : wordsUnder(items, quads), changed: false, deleted: false };
        marks.push(m);
        if (m.ref) doc.annotationStorage.setValue(m.ref, { noView: true });
      }
      listB.textContent = `Comments (${live().length})`;
      if (!side.hidden) fillSide();
    })().catch(() => {}));
    return marksRead.get(k);
  };
  // the words a highlight lies over (for the list), from the page's text
  const wordsUnder = (items, quads) => {
    const out = [];
    for (const it of items) {
      if (!it.str || !it.transform) continue;
      const x = it.transform[4], y = it.transform[5], h = Math.abs(it.transform[3]) || 10, w = it.width || 0;
      for (const q of quads) {
        const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        if (y + h * 0.5 >= y0 && y + h * 0.5 <= y1 && x + w > x0 + 1 && x < x1 - 1) {
          // only the part of the line inside the highlight (by the letters' share of its width)
          const n = it.str.length, a0 = w ? Math.max(0, Math.round((x0 - x) / w * n)) : 0, a1 = w ? Math.min(n, Math.round((x1 - x) / w * n)) : n;
          out.push(it.str.slice(a0, Math.max(a0, a1)).trim());
          break;
        }
      }
    }
    return out.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  };
  // drawn over page k (as shares of its size: the same at any zoom)
  const drawMarks = (k) => {
    const s = slots[k - 1];
    let lay = s.querySelector(".pdfmarks");
    if (!lay) { lay = document.createElement("div"); lay.className = "pdfmarks"; const c = s.querySelector("canvas"); if (c) c.after(lay); else s.prepend(lay); }
    lay.textContent = "";
    const [W, H] = sizes[k] || [baseVp.width, baseVp.height];
    const pct = (x0, y0, x1, y1, el) => {
      el.style.left = (x0 / W * 100) + "%"; el.style.width = ((x1 - x0) / W * 100) + "%";
      el.style.top = ((H - y1) / H * 100) + "%"; el.style.height = ((y1 - y0) / H * 100) + "%";
    };
    for (const m of marks) {
      if (m.page !== k || m.deleted) continue;
      const rgb = `rgb(${m.colour.map((v) => Math.round(v)).join(",")})`;
      if (m.kind === "Text") {
        const d = document.createElement("button");
        d.type = "button";
        d.className = "pdfnoteicon";
        d.dataset.key = m.key;
        d.title = (m.author ? m.author + ": " : "") + (m.contents || "(a note)");
        d.style.background = rgb;
        const x = m.rect[0], y = m.rect[3];
        d.style.left = (x / W * 100) + "%";
        d.style.top = ((H - y) / H * 100) + "%";
        d.textContent = "✎";
        d.onclick = (e) => { e.stopPropagation(); editMark(m); };
        lay.appendChild(d);
        continue;
      }
      for (const q of m.quads) {
        const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
        const d = document.createElement("div");
        d.className = "pdfmark pdfmark-" + m.kind.toLowerCase() + (m.contents ? " pdfmark-said" : "");
        d.dataset.key = m.key;
        d.style.setProperty("--mc", rgb);
        pct(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), d);
        lay.appendChild(d);
      }
      if (m.contents) {
        // a highlight with a comment: a small mark at its end, to open it
        const q = m.quads[m.quads.length - 1] || [];
        const d = document.createElement("button");
        d.type = "button";
        d.className = "pdfsaid";
        d.dataset.key = m.key;
        d.title = (m.author ? m.author + ": " : "") + m.contents;
        d.style.left = (Math.max(q[0], q[2], q[4], q[6]) / W * 100) + "%";
        d.style.top = ((H - Math.max(q[1], q[3], q[5], q[7])) / H * 100) + "%";
        d.textContent = "💬";
        d.onclick = (e) => { e.stopPropagation(); editMark(m); };
        lay.appendChild(d);
      }
    }
  };
  const redraw = (k) => { if (slots[k - 1] && slots[k - 1].querySelector("canvas")) drawMarks(k); if (!side.hidden) fillSide(); listB.textContent = `Comments (${live().length})`; };

  // the words selected on the pages: for each page, its lines as PDF boxes, and the words
  let lastSel = null;
  const isWordChar = (c) => !!c && /[\p{L}\p{N}’'\-]/u.test(c);
  // the selection with its ends taken out to whole words (within the text layer): a word half-selected by a finger
  // is highlighted whole
  const wholeWords = (range) => {
    const r = range.cloneRange();
    const inLayer = (n) => n && (n.nodeType === Node.TEXT_NODE ? n.parentElement : n) && (n.nodeType === Node.TEXT_NODE ? n.parentElement : n).closest(".textLayer");
    let n = r.startContainer, o = r.startOffset;
    if (n.nodeType === Node.TEXT_NODE && inLayer(n)) {
      while (o > 0 && isWordChar(n.data[o - 1]) && isWordChar(n.data[o])) o--;
      r.setStart(n, o);
    }
    n = r.endContainer; o = r.endOffset;
    if (n.nodeType === Node.TEXT_NODE && inLayer(n)) {
      while (o < n.data.length && isWordChar(n.data[o]) && isWordChar(n.data[o - 1])) o++;
      r.setEnd(n, o);
    }
    // spaces at the ends left out
    if (r.startContainer.nodeType === Node.TEXT_NODE) { let a = r.startOffset; const d = r.startContainer.data; while (a < d.length && /\s/.test(d[a])) a++; if (a <= d.length && !(r.startContainer === r.endContainer && a > r.endOffset)) r.setStart(r.startContainer, a); }
    if (r.endContainer.nodeType === Node.TEXT_NODE) { let b = r.endOffset; const d = r.endContainer.data; while (b > 0 && /\s/.test(d[b - 1])) b--; if (!(r.startContainer === r.endContainer && b < r.startOffset)) r.setEnd(r.endContainer, b); }
    return r;
  };
  const selectionOnPages = () => {
    const sel = window.getSelection();
    if (sel && (sel.isCollapsed || !sel.rangeCount) && barSel && Date.now() - barSel.t < 3000) {
      try { sel.removeAllRanges(); sel.addRange(barSel.range); } catch (e) { /* gone */ }
    }
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = wholeWords(sel.getRangeAt(0));
    const byPage = new Map();
    const marker = [...ends.values()].map((e) => e.getBoundingClientRect());
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      if (marker.some((m) => Math.abs(m.left - r.left) < 1 && Math.abs(m.top - r.top) < 1 && Math.abs(m.width - r.width) < 1)) continue;
      if (r.height > 120) continue;                      // (not a line of words)
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const s = slots.find((x) => { const b = x.getBoundingClientRect(); return cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom; });
      if (!s) continue;
      const k = +s.dataset.n, b = s.getBoundingClientRect();
      const [W, H] = sizes[k] || [baseVp.width, baseVp.height];
      const f = W / b.width;
      const box_ = [(r.left - b.left) * f, H - (r.bottom - b.top) * f, (r.right - b.left) * f, H - (r.top - b.top) * f];
      if (!byPage.has(k)) byPage.set(k, []);
      byPage.get(k).push(box_);
    }
    if (!byPage.size) return null;
    // the boxes of one line made one (a line's words come as several boxes)
    const out = [];
    for (const [k, boxes] of byPage) {
      boxes.sort((p_, q_) => q_[3] - p_[3] || p_[0] - q_[0]);
      const lines = [];
      for (const bx of boxes) {
        const l = lines.find((x) => Math.min(x[3], bx[3]) - Math.max(x[1], bx[1]) > 0.5 * Math.min(x[3] - x[1], bx[3] - bx[1]));
        if (l) { l[0] = Math.min(l[0], bx[0]); l[1] = Math.min(l[1], bx[1]); l[2] = Math.max(l[2], bx[2]); l[3] = Math.max(l[3], bx[3]); }
        else lines.push(bx.slice());
      }
      lines.sort((p_, q_) => q_[3] - p_[3]);
      out.push({ page: k, quads: lines.map(([x0, y0, x1, y1]) => [x0, y1, x1, y1, x0, y0, x1, y0]) });
    }
    return { pages: out, text: range.toString().replace(/\s+/g, " ").trim() };
  };
  document.addEventListener("selectionchange", function onSel() {
    if (!box.isConnected) { document.removeEventListener("selectionchange", onSel); return; }
    const got = selectionOnPages();
    if (got) lastSel = got;
  });
  const takeSelection = () => {
    const got = selectionOnPages() || lastSel;
    lastSel = null;
    return got;
  };
  const author = async () => (actions.author ? (await actions.author()) || "" : "");
  const addMarks = async (got, kind, colour, contents) => {
    const who = await author();
    const made = [];
    for (const pgSel of got.pages) {
      const xs = pgSel.quads.flatMap((q) => [q[0], q[2]]), ys = pgSel.quads.flatMap((q) => [q[1], q[5]]);
      const m = { key: ++keyNo, page: pgSel.page, kind, colour, quads: pgSel.quads, rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        text: got.pages.length === 1 ? got.text : got.text, contents: made.length ? "" : (contents || ""), author: who, date: nowDate(), ref: null, changed: true, deleted: false };
      marks.push(m);
      made.push(m);
      redraw(pgSel.page);
    }
    record(made.map((m) => ({ m, before: { ...pick(m), deleted: true }, after: pick(m) })));
    window.getSelection().removeAllRanges();
    setDirty();
    return made;
  };
  const highlightSelection = async (colour = hlColour, kind = "Highlight") => {
    const got = takeSelection();
    if (!got) { say("Select some words on the page first, then Highlight."); return null; }
    return addMarks(got, kind, COLOURS[colour] || COLOURS.yellow, "");
  };
  const commentText = async (title, words, now) => {
    if (!actions.ask) return null;
    const f = document.createElement("div");
    f.className = "pdfcomment";
    if (words) { const q = document.createElement("blockquote"); q.textContent = words.length > 240 ? words.slice(0, 240) + "…" : words; f.appendChild(q); }
    const t = document.createElement("textarea");
    t.rows = 5;
    t.value = now || "";
    t.placeholder = "Your comment";
    f.appendChild(t);
    setTimeout(() => t.focus(), 50);
    const v = await actions.ask(title, f, now != null && now !== undefined && title.startsWith("Edit") ? [["Save", "save", true], ["Remove", "remove"]] : [["Save", "save", true]]);
    if (v === "remove") return { remove: true };
    return v === "save" ? { text: t.value.trim() } : null;
  };
  let placing = false;
  const commentSelection = async () => {
    const got = takeSelection();
    if (!got) {
      placing = true;
      box.classList.add("pdfplacing");
      say("Click or tap where the note should go.");
      return null;
    }
    const r = await commentText("Comment", got.text, "");
    if (!r) return null;
    return addMarks(got, "Highlight", COLOURS[hlColour], r.text);
  };
  const placeNote = async (k, x, y, contents) => {
    const [W, H] = sizes[k] || [baseVp.width, baseVp.height];
    const px = Math.max(0, Math.min(W - 20, x)), py = Math.max(20, Math.min(H, y));
    if (contents == null) {
      const r = await commentText("Note", "", "");
      if (!r || !r.text) return null;
      contents = r.text;
    }
    const m = { key: ++keyNo, page: k, kind: "Text", colour: [255, 235, 59], quads: [], rect: [px, py - 20, px + 20, py],
      text: "", contents, author: await author(), date: nowDate(), ref: null, changed: true, deleted: false };
    marks.push(m);
    record([{ m, before: { ...pick(m), deleted: true }, after: pick(m) }]);
    redraw(k);
    setDirty();
    return m;
  };
  pages.addEventListener("click", async (e) => {
    if (!placing) return;
    const s = e.target.closest(".pdfpage");
    if (!s) return;
    placing = false;
    box.classList.remove("pdfplacing");
    const k = +s.dataset.n, b = s.getBoundingClientRect();
    const [W, H] = sizes[k] || [baseVp.width, baseVp.height];
    const f = W / b.width;
    await placeNote(k, (e.clientX - b.left) * f, H - (e.clientY - b.top) * f);
  });
  const editMark = async (m) => {
    const r = await commentText(m.kind === "Text" ? "Edit Note" : "Edit Comment", m.text, m.contents || "");
    if (!r) return;
    if (r.remove) { removeMark(m); return; }
    if (m.kind === "Text" && !r.text) { removeMark(m); return; }
    record([change(m, () => { m.contents = r.text; m.date = nowDate(); m.changed = true; })]);
    redraw(m.page);
    setDirty();
  };
  const removeMark = (m) => { record([change(m, () => { m.deleted = true; })]); redraw(m.page); setDirty(); };
  const recolour = (m, colour) => { record([change(m, () => { m.colour = COLOURS[colour]; m.changed = true; })]); redraw(m.page); setDirty(); };
  const markAt = (k, cx, cy) => {
    const s = slots[k - 1], b = s.getBoundingClientRect();
    const [W, H] = sizes[k] || [baseVp.width, baseVp.height];
    const f = W / b.width, x = (cx - b.left) * f, y = H - (cy - b.top) * f;
    const hits = marks.filter((m) => m.page === k && !m.deleted && (m.kind === "Text"
      ? x >= m.rect[0] - 4 && x <= m.rect[2] + 4 && y >= m.rect[1] - 4 && y <= m.rect[3] + 4
      : m.quads.some((q) => { const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
        return x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys); })));
    return hits.length ? hits[hits.length - 1] : null;
  };
  const colourMenu = (anchor) => {
    closeMenu();
    menu = document.createElement("div");
    menu.className = "pdfmenu";
    for (const name of Object.keys(COLOURS)) {
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = `<span class="pdfsw" style="background:rgb(${COLOURS[name]})"></span> ${name[0].toUpperCase() + name.slice(1)}`;
      b.onmousedown = (ev) => ev.preventDefault();
      b.onclick = () => { closeMenu(); chooseColour(name); if (selectionOnPages() || lastSel) highlightSelection(name); };
      menu.appendChild(b);
    }
    document.body.appendChild(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.left = Math.min(r.left, innerWidth - menu.offsetWidth - 4) + "px";
    menu.style.top = (r.bottom + 2) + "px";
  };
  for (const b of [hlB, listB]) b.addEventListener("mousedown", (e) => e.preventDefault());     // (the words stay selected)
  bar.querySelector(".pdfhlc").addEventListener("mousedown", (e) => e.preventDefault());
  [...bar.querySelectorAll("button")].find((b) => b.textContent === "Comment…").addEventListener("mousedown", (e) => e.preventDefault());

  // the list beside the pages
  const toggleSide = async () => {
    side.hidden = !side.hidden;
    box.classList.toggle("pdfwithside", !side.hidden);
    if (!side.hidden) { side.textContent = "Reading the comments…"; await allMarks(); fillSide(); }
    if (!zoom) { size(); for (const s of slots) { io.unobserve(s); io.observe(s); } }
  };
  const allMarks = async () => { for (let k = 1; k <= N; k++) await marksOf(k); };
  const fillSide = () => {
    side.textContent = "";
    const h = document.createElement("div");
    h.className = "pdfsidehead";
    const list = live().sort((a, b) => a.page - b.page || (b.rect[3] - a.rect[3]) || a.rect[0] - b.rect[0]);
    h.textContent = list.length ? `${list.length} highlight${list.length === 1 ? "" : "s"} and comment${list.length === 1 ? "" : "s"}` : "No highlights or comments yet. Select words, then Highlight or Comment…";
    side.appendChild(h);
    if (list.length && actions.wordDoc) {
      // 1.19.2: as Ross Writer's PDF window: them all in a Word document, each with its page
      const xb = document.createElement("button");
      xb.type = "button";
      xb.className = "pdfsideexport";
      xb.textContent = "Save Them as a Word Document…";
      xb.title = "Every highlight, comment and note, with its page, in a Word document";
      xb.onclick = () => exportMarks();
      side.appendChild(xb);
    }
    for (const m of list) {
      const it = document.createElement("div");
      it.className = "pdfsideitem";
      it.dataset.key = m.key;
      const top = document.createElement("div");
      top.className = "pdfsidetop";
      const sw = document.createElement("span");
      sw.className = "pdfsw";
      sw.style.background = `rgb(${m.colour.map(Math.round)})`;
      top.append(sw, `Page ${m.page}` + (m.kind === "Text" ? " · note" : m.kind !== "Highlight" ? " · " + m.kind.toLowerCase() : "") + (m.author ? " · " + m.author : ""));
      it.appendChild(top);
      if (m.text) { const q = document.createElement("div"); q.className = "pdfsidewords"; q.textContent = m.text.length > 160 ? m.text.slice(0, 160) + "…" : m.text; it.appendChild(q); }
      if (m.contents) { const c = document.createElement("div"); c.className = "pdfsidesaid"; c.textContent = m.contents; it.appendChild(c); }
      const row = document.createElement("div");
      row.className = "pdfsidebtns";
      const mk = (label, title, fn) => { const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.title = title; b.onclick = (e) => { e.stopPropagation(); fn(); }; row.appendChild(b); };
      mk(m.contents ? "Edit" : (m.kind === "Text" ? "Edit" : "Comment"), "Write or change the comment", () => editMark(m));
      mk("Remove", "Take this highlight or note away", () => removeMark(m));
      it.appendChild(row);
      it.onclick = () => showMark(m);
      side.appendChild(it);
    }
  };
  // 1.19.2: every highlight, comment and note, in page order, as paragraphs for a Word document (the app writes it)
  const COLOUR_NAMES = { yellow: COLOURS.yellow, green: COLOURS.green, cyan: COLOURS.blue, magenta: COLOURS.pink };
  const colourName = (c) => {
    let best = "yellow", bd = 1e9;
    for (const [n, v] of Object.entries(COLOUR_NAMES)) { const d = (v[0] - c[0]) ** 2 + (v[1] - c[1]) ** 2 + (v[2] - c[2]) ** 2; if (d < bd) { bd = d; best = n; } }
    return best;
  };
  const marksLines = async () => {
    await allMarks();
    const list = live().sort((a, b) => a.page - b.page || (b.rect[3] - a.rect[3]) || a.rect[0] - b.rect[0]);
    const P_ = (runs, kind = null) => ({ kind, depth: 1, code: false, align: null, runs });
    const run = (t, f = []) => ({ t, f: new Set(f) });
    const lines = [P_([run(base)], "h1"),
      P_([run(`Highlights and comments, ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`, ["i"])])];
    let pageNo = 0;
    for (const m of list) {
      if (m.page !== pageNo) { pageNo = m.page; lines.push(P_([run(`Page ${m.page}`)], "h2")); }
      if (m.kind === "Text") {
        lines.push(P_([run("Note" + (m.author ? " (" + m.author + ")" : "") + ": ", ["b"]), run((m.contents || "").replace(/\n/g, " "))]));
        continue;
      }
      const cn = colourName(m.colour);
      const f = m.kind === "Highlight" ? ["h", ...(cn !== "yellow" ? ["hc:" + cn] : [])] : m.kind === "StrikeOut" ? ["s"] : ["u"];
      if (m.text) lines.push(P_([run("“" + m.text + "”", f)], "quote"));
      if (m.contents) lines.push(P_([run("Comment" + (m.author ? " (" + m.author + ")" : "") + ": ", ["b"]), run(m.contents.replace(/\n/g, " "))]));
    }
    return { lines, count: list.length };
  };
  const exportMarks = async () => {
    const { lines, count } = await marksLines();
    if (!count) { say("There are no highlights or comments in this PDF yet."); return null; }
    return actions.wordDoc ? actions.wordDoc(lines, base + " - highlights and comments") : null;
  };
  const showMark = async (m) => {
    goTo(m.page, true);
    await draw(slots[m.page - 1]);
    const s = slots[m.page - 1], sc = scroller(), b = s.getBoundingClientRect();
    const [, H] = sizes[m.page] || [baseVp.width, baseVp.height];
    const y = b.top + (H - m.rect[3]) / H * b.height;
    if (sc && sc !== document.scrollingElement) sc.scrollTop += y - sc.getBoundingClientRect().top - sc.clientHeight / 3;
    for (const d of s.querySelectorAll(`[data-key="${m.key}"]`)) { d.classList.add("pdfflash"); setTimeout(() => d.classList.remove("pdfflash"), 1400); }
  };

  // Save: every highlight and note written into the PDF (pdf-lib); ones changed or removed taken out first
  let saving = false;
  const saveMarks = async () => {
    if (saving) return false;
    saving = true;
    try {
      await allMarks();
      const P = await import("../vendor/pdflib/pdf-lib.esm.min.js");
      const pdf = await P.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      const ctx = pdf.context;
      const refOf = (id) => { const g = /^(\d+)R(\d*)$/.exec(id || ""); return g ? [+g[1], +(g[2] || 0)] : null; };
      const pagesL = pdf.getPages();
      const annotsOf = (k) => {
        const node = pagesL[k - 1].node;
        let a = node.lookup(P.PDFName.of("Annots"));
        if (!(a instanceof P.PDFArray)) { a = ctx.obj([]); node.set(P.PDFName.of("Annots"), a); }
        return a;
      };
      const takeOut = (k, ref) => {
        const r = refOf(ref);
        if (!r) return;
        const a = annotsOf(k);
        for (let i = a.size() - 1; i >= 0; i--) {
          const x = a.get(i);
          if (x instanceof P.PDFRef && x.objectNumber === r[0] && x.generationNumber === r[1]) a.remove(i);
        }
      };
      const text = (t) => P.PDFHexString.fromText(t || "");
      const made = [];
      for (const m of marks) {
        if (!m.changed && !m.deleted) continue;
        if (m.ref) { takeOut(m.page, m.ref); if (m.popup) takeOut(m.page, m.popup); }
        if (m.deleted) continue;
        const col = m.colour.map((v) => +(v / 255).toFixed(4));
        const d = { Type: "Annot", Subtype: m.kind, Rect: m.rect.map((v) => +v.toFixed(2)), C: col, F: 4,
          T: text(m.author || ""), M: P.PDFString.of(m.date || nowDate()), NM: text(`rossdraft-${Date.now()}-${m.key}`) };
        if (m.contents) d.Contents = text(m.contents);
        if (m.kind === "Text") { d.Name = "Comment"; d.Open = false; }
        else {
          d.QuadPoints = m.quads.flat().map((v) => +v.toFixed(2));
          if (m.text) d.RD = undefined;
          // how it looks, for programs that don't draw a highlight themselves: the colour, multiplied over the words
          const [x0, y0, x1, y1] = m.rect;
          let ops = `/GS0 gs ${col.join(" ")} ${m.kind === "Highlight" ? "rg" : "RG"}\n`;
          for (const q of m.quads) {
            const xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
            const a0 = Math.min(...xs) - x0, b0 = Math.min(...ys) - y0, a1 = Math.max(...xs) - x0, b1 = Math.max(...ys) - y0;
            if (m.kind === "Highlight") ops += `${a0.toFixed(2)} ${b0.toFixed(2)} ${(a1 - a0).toFixed(2)} ${(b1 - b0).toFixed(2)} re f\n`;
            else {
              const yy = m.kind === "StrikeOut" ? (b0 + b1) / 2 : b0 + (b1 - b0) * 0.08;
              ops += `1 w ${a0.toFixed(2)} ${yy.toFixed(2)} m ${a1.toFixed(2)} ${yy.toFixed(2)} l S\n`;
            }
          }
          const ap = ctx.stream(ops, { Type: "XObject", Subtype: "Form", BBox: [0, 0, +(x1 - x0).toFixed(2), +(y1 - y0).toFixed(2)],
            Resources: { ExtGState: { GS0: { Type: "ExtGState", BM: "Multiply", CA: 1, ca: 1 } } } });
          d.AP = { N: ctx.register(ap) };
        }
        delete d.RD;
        const dict = ctx.obj(d);
        dict.set(P.PDFName.of("P"), pagesL[m.page - 1].ref);
        const ref = ctx.register(dict);
        annotsOf(m.page).push(ref);
        made.push([m, ref]);
      }
      const out = await pdf.save({ useObjectStreams: false, addDefaultPage: false, updateFieldAppearances: false });
      let where = null;
      if (actions.saveBack) where = await actions.saveBack(out, file.name);
      if (!where && actions.save) where = await actions.save(new Blob([out], { type: "application/pdf" }), file.name, "PDF document", ".pdf", "application/pdf");
      if (!where) return false;
      // what's saved is now the PDF as it is: the marks point at their new places in it
      bytes = out;
      for (let i = marks.length - 1; i >= 0; i--) if (marks[i].deleted) marks.splice(i, 1);
      for (const [m, ref] of made) { m.ref = `${ref.objectNumber}R${ref.generationNumber ? ref.generationNumber : ""}`; m.popup = null; }
      for (const m of marks) m.changed = false;
      setDirty(false);
      say(typeof where === "string" ? `Saved the highlights and comments: ${where}` : "Saved the highlights and comments into the PDF.");
      return true;
    } catch (e) {
      say("The highlights and comments couldn't be saved: " + ((e && e.message) || e));
      return false;
    } finally { saving = false; }
  };
  let presenting = null;
  const presentNow = async (start) => {
    if (presenting) return presenting;
    const { present } = await import("./present.js?v=1.10.1");
    presenting = await present(doc, start || pageNow(), { onEnd: null });
    box.classList.add("presenting");
    presenting.finished.then((last) => { presenting = null; box.classList.remove("presenting"); goTo(last); });
    return presenting;
  };
  const onKeys = (e) => {
    if (!box.isConnected) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "s" || e.key === "S") && box.closest("#reader, .pane.active")) {
      if (!saveB) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (dirty) saveMarks();
    }
  };
  document.addEventListener("keydown", onKeys, true);
  // the marks of the first pages read now; the rest in the background (for the count, and the list)
  (async () => { await allMarks(); })().catch(() => {});
  // the saving library fetched now (and so kept for use offline), not first when Save is pressed
  if (saveB) setTimeout(() => { import("../vendor/pdflib/pdf-lib.esm.min.js").catch(() => {}); }, 2500);

  // --- right-click (or press and hold) on a page: the picture there, or the page
  let menu = null;
  const closeMenu = () => { if (menu) { menu.remove(); menu = null; } };
  const onMenu = async (e) => {
    const s = e.target.closest && e.target.closest(".pdfpage");
    if (!s || !box.contains(s)) return;
    // 1.20.1: a finger held on words starts the tablet's own selecting (its handles to drag): left to it. The
    // menu then comes from pressing and holding the selected words, or a place with no words.
    const how = e.pointerType || lastPointer, byTouch = how === "touch" || how === "pen";
    const onWords = e.target.closest(".textLayer") && e.target !== e.target.closest(".textLayer") && !e.target.classList.contains("endOfContent");
    if (byTouch && onWords && !selectionOnPages()) return;
    e.preventDefault();
    closeMenu();
    const k = +s.dataset.n, r = s.getBoundingClientRect();
    const selNow = selectionOnPages();
    const onMark = selNow ? null : markAt(k, e.clientX, e.clientY);
    const pic = selNow || onMark ? null : await pictureAt(k, e.clientX - r.left, e.clientY - r.top);
    menu = document.createElement("div");
    menu.className = "pdfmenu";
    const item = (label, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.onmousedown = (ev) => ev.preventDefault();
      b.onclick = () => { closeMenu(); fn(); };
      menu.appendChild(b);
      return b;
    };
    if (selNow) {
      // words selected: highlight them (in a colour), comment on them, copy them
      const row = document.createElement("div");
      row.className = "pdfmenucolours";
      for (const name of Object.keys(COLOURS)) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "pdfsw";
        b.title = "Highlight in " + name;
        b.style.background = `rgb(${COLOURS[name]})`;
        b.onmousedown = (ev) => ev.preventDefault();
        b.onclick = () => { closeMenu(); chooseColour(name); highlightSelection(name); };
        row.appendChild(b);
      }
      item("Highlight", () => highlightSelection(hlColour));
      menu.appendChild(row);
      item("Comment…", () => commentSelection());
      item("Underline", () => highlightSelection(hlColour, "Underline"));
      item("Strike Through", () => highlightSelection(hlColour, "StrikeOut"));
      item("Copy", async () => { const t = String(window.getSelection()); try { await navigator.clipboard.writeText(t); } catch (er) { document.execCommand("copy"); } });
    } else if (onMark) {
      item(onMark.contents ? "Edit Comment…" : (onMark.kind === "Text" ? "Edit Note…" : "Comment…"), () => editMark(onMark));
      if (onMark.kind !== "Text") {
        const row = document.createElement("div");
        row.className = "pdfmenucolours";
        for (const name of Object.keys(COLOURS)) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "pdfsw";
          b.title = "Make it " + name;
          b.style.background = `rgb(${COLOURS[name]})`;
          b.onclick = () => { closeMenu(); recolour(onMark, name); };
          row.appendChild(b);
        }
        menu.appendChild(row);
      }
      item(onMark.kind === "Text" ? "Remove Note" : "Remove Highlight", () => removeMark(onMark));
    }
    if (pic) item("Save Picture As…", () => savePicture(k, pic));
    if (!selNow && !onMark) {
      const [W, H] = sizes[k] || [baseVp.width, baseVp.height];
      const f = W / r.width, px = (e.clientX - r.left) * f, py = H - (e.clientY - r.top) * f;
      item("Add a Note Here…", () => placeNote(k, px, py));
    }
    if (selNow || onMark) { document.body.appendChild(menu); place(menu, e); return; }
    item("Save This Page as a Picture…", async () => { const f = await askFormat("Save This Page as a Picture", `Page ${k}, as you see it.`); if (f) savePages("page", f, 150, k); });
    item("Pictures…", () => picturesDialog());
    document.body.appendChild(menu);
    place(menu, e);
  };
  const place = (m, e) => {
    const mw = m.offsetWidth, mh = m.offsetHeight;
    m.style.left = Math.max(4, Math.min(e.clientX, innerWidth - mw - 4)) + "px";
    m.style.top = Math.max(4, Math.min(e.clientY, innerHeight - mh - 4)) + "px";
  };
  box.addEventListener("contextmenu", onMenu);
  const away = (e) => { if (menu && !menu.contains(e.target)) closeMenu(); };
  document.addEventListener("pointerdown", away, true);
  const esc = (e) => { if (e.key === "Escape" && menu) { closeMenu(); e.stopPropagation(); } };
  document.addEventListener("keydown", esc, true);

  return {
    doc,
    get garbled() { return isGarbled; },
    get found() { return found.length; },
    present: presentNow, get presenting() { return presenting; },
    undo: undoMark, redo: redoMark, get canUndo() { return undos.length > 0; }, get canRedo() { return redos.length > 0; },
    find, goTo, pageNow, pictureAt, picturesOn, savePicture, savePages,
    get dirty() { return dirty; }, get marks() { return live(); }, selectionOnPages, marksLines, exportMarks, saveMarks, allMarks, highlightSelection, commentSelection,
    placeNote, editMark, removeMark, recolour, toggleSide, get bytes() { return bytes; },
    focusFind() { findIn.focus(); findIn.select(); },
    drawnAll() { return [...near].every((k) => drawn.has(k) && layers.has(k) && layers.get(k).scale === drawn.get(k)); },
    destroy() {
      if (presenting) presenting.done();
      io.disconnect(); ro.disconnect(); closeMenu();
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
      document.removeEventListener("keydown", onKeys, true);
      document.removeEventListener("pointerdown", onPDown);
      document.removeEventListener("pointerup", onPUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("selectionchange", onSelChange);
      (sc0 === document.scrollingElement ? window : sc0).removeEventListener("scroll", onScroll);
      try { doc.destroy(); } catch (e) { /* gone */ }
      box.textContent = ""; box.classList.remove("pdfview");
    },
  };
}
