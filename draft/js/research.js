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
  box.append(bar, note, pages);
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await L.getDocument({ data, standardFontDataUrl: new URL("../vendor/pdfjs/standard_fonts/", import.meta.url).href,
    isEvalSupported: false }).promise;
  const N = doc.numPages;
  const base = (file.name || "PDF").replace(/\.pdf$/i, "");
  let zoom = 0;            // 0: the width of the view
  const scroller = () => box.closest(".scroller") || box.closest(".pdfscroll") || document.scrollingElement;

  // --- the bar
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
    const page = await doc.getPage(k);
    const vp = page.getViewport({ scale: sc * (window.devicePixelRatio || 1) });
    // drawn on a canvas of its own; the old one (stretched to the new size: softer) stays until it's done
    const c = document.createElement("canvas");
    c.width = Math.floor(vp.width);
    c.height = Math.floor(vp.height);
    const t = page.render({ canvas: c, canvasContext: c.getContext("2d"), viewport: vp });
    tasks.set(k, t);
    try { await t.promise; } catch (e) { if (drawn.get(k) === sc) drawn.delete(k); return; }
    if (drawn.get(k) !== sc) return;
    const old = s.querySelector("canvas");
    if (old) old.replaceWith(c); else s.prepend(c);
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
    if (had) had.div.remove();
    s.appendChild(div);
    const got = { scale: sc, layer, div };
    layers.set(k, got);
    markFound(k);
    return got;
  };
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

  // --- right-click (or press and hold) on a page: the picture there, or the page
  let menu = null;
  const closeMenu = () => { if (menu) { menu.remove(); menu = null; } };
  const onMenu = async (e) => {
    const s = e.target.closest && e.target.closest(".pdfpage");
    if (!s || !box.contains(s)) return;
    const sel = window.getSelection && String(window.getSelection());
    if (sel && sel.trim()) return;        // (words selected: the browser's own menu, to copy them)
    e.preventDefault();
    closeMenu();
    const k = +s.dataset.n, r = s.getBoundingClientRect();
    const pic = await pictureAt(k, e.clientX - r.left, e.clientY - r.top);
    menu = document.createElement("div");
    menu.className = "pdfmenu";
    const item = (label, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.onclick = () => { closeMenu(); fn(); };
      menu.appendChild(b);
    };
    if (pic) item("Save Picture As…", () => savePicture(k, pic));
    item("Save This Page as a Picture…", async () => { const f = await askFormat("Save This Page as a Picture", `Page ${k}, as you see it.`); if (f) savePages("page", f, 150, k); });
    item("Pictures…", () => picturesDialog());
    document.body.appendChild(menu);
    const mw = menu.offsetWidth, mh = menu.offsetHeight;
    menu.style.left = Math.min(e.clientX, innerWidth - mw - 4) + "px";
    menu.style.top = Math.min(e.clientY, innerHeight - mh - 4) + "px";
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
    find, goTo, pageNow, pictureAt, picturesOn, savePicture, savePages,
    focusFind() { findIn.focus(); findIn.select(); },
    drawnAll() { return [...near].every((k) => drawn.has(k) && layers.has(k) && layers.get(k).scale === drawn.get(k)); },
    destroy() {
      io.disconnect(); ro.disconnect(); closeMenu();
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc, true);
      (sc0 === document.scrollingElement ? window : sc0).removeEventListener("scroll", onScroll);
      try { doc.destroy(); } catch (e) { /* gone */ }
      box.textContent = ""; box.classList.remove("pdfview");
    },
  };
}
