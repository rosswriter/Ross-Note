// RossDraft / RW-Draft 1.20.0: a PDF presented, a page at a time, filling the screen, with drawing over it
// (a slide show saved from PowerPoint or LibreOffice as PDF, say).
//   - Next / previous: swipe, tap the right or left side (with the Hand), the arrow keys, Page Down / Up, Space;
//     the bar's ‹ ›; Esc (or Done) to finish.
//   - Draw: Pen, Highlighter (see-through), Line, Arrow, Box, Circle; six colours; three thicknesses; Eraser (a
//     touch takes away what it touches); Undo; Clear. A stylus draws even with the Hand chosen.
//   - The drawings stay with each page while the PDF is open (back and forth, and the next time it's presented),
//     and go when it's closed. Nothing is changed in the PDF.

const TOOLS = [["hand", "✋", "Hand: swipe or tap to move between pages"], ["pen", "✎", "Pen"], ["hl", "▬", "Highlighter"],
  ["line", "╱", "Line"], ["arrow", "➚", "Arrow"], ["box", "▭", "Box"], ["circle", "◯", "Circle"], ["erase", "⌫", "Eraser: touch a drawing to take it away"]];
const INKS = ["#e53935", "#1e88e5", "#43a047", "#fdd835", "#212121", "#ffffff"];
const SIZES = [["Thin", 2], ["Medium", 4], ["Thick", 8]];
const kept = new WeakMap();          // pdf.js document -> { page: [strokes] } (while it's open)

export async function present(doc, start = 1, opts = {}) {
  const N = doc.numPages;
  let n = Math.max(1, Math.min(N, start | 0));
  const drawings = kept.get(doc) || {};
  kept.set(doc, drawings);
  const root = document.createElement("div");
  root.className = "present";
  root.tabIndex = -1;
  root.innerHTML = `<div class="pstage"><canvas class="pslide"></canvas><canvas class="pink"></canvas></div>
    <div class="pbar"><button data-a="prev" title="The page before (←)">‹</button><span class="pnum"></span>
    <button data-a="next" title="The next page (→, Space)">›</button><span class="psep"></span><span class="ptools"></span>
    <span class="psep"></span><span class="pinks"></span><span class="psep"></span><select class="psize" title="How thick"></select>
    <button data-a="undo" title="Undo the last drawing (Ctrl+Z)">↶</button><button data-a="clear" title="Clear this page's drawings">Clear</button>
    <span class="psep"></span><button data-a="done" class="pdone" title="Finish (Esc)">Done</button></div>`;
  document.body.appendChild(root);
  const stage = root.querySelector(".pstage"), slide = root.querySelector(".pslide"), ink = root.querySelector(".pink");
  const num = root.querySelector(".pnum"), bar = root.querySelector(".pbar");
  let tool = opts.tool || "hand", colour = INKS[0], width = 4;
  const tb = root.querySelector(".ptools");
  for (const [id, label, title] of TOOLS) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.tool = id; b.textContent = label; b.title = title;
    b.onclick = () => setTool(id);
    tb.appendChild(b);
  }
  const ib = root.querySelector(".pinks");
  for (const c of INKS) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "pinkc"; b.dataset.c = c; b.style.background = c; b.title = "Colour";
    b.onclick = () => { colour = c; mark(); if (tool === "hand" || tool === "erase") setTool("pen"); };
    ib.appendChild(b);
  }
  const sz = root.querySelector(".psize");
  for (const [l, w] of SIZES) { const o = document.createElement("option"); o.value = w; o.textContent = l; sz.appendChild(o); }
  sz.value = String(width);
  sz.onchange = () => { width = +sz.value; };
  const setTool = (t) => { tool = t; mark(); };
  const mark = () => {
    for (const b of tb.children) b.classList.toggle("on", b.dataset.tool === tool);
    for (const b of ib.children) b.classList.toggle("on", b.dataset.c === colour);
    root.dataset.tool = tool;
  };
  mark();

  // --- the page, as large as the screen allows
  let box = { x: 0, y: 0, w: 1, h: 1 }, renderTask = null, seq = 0;
  const dpr = () => window.devicePixelRatio || 1;
  const showPage = async () => {
    const my = ++seq;
    num.textContent = `${n} / ${N}`;
    const page = await doc.getPage(n);
    if (my !== seq) return;
    const v1 = page.getViewport({ scale: 1 });
    const W = stage.clientWidth, H = stage.clientHeight;
    const sc = Math.min(W / v1.width, H / v1.height);
    box = { w: Math.floor(v1.width * sc), h: Math.floor(v1.height * sc) };
    box.x = Math.floor((W - box.w) / 2); box.y = Math.floor((H - box.h) / 2);
    for (const c of [slide, ink]) {
      c.style.left = box.x + "px"; c.style.top = box.y + "px"; c.style.width = box.w + "px"; c.style.height = box.h + "px";
    }
    const vp = page.getViewport({ scale: sc * dpr() });
    const off = document.createElement("canvas");
    off.width = Math.floor(vp.width); off.height = Math.floor(vp.height);
    const g = off.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, off.width, off.height);
    if (renderTask) { try { renderTask.cancel(); } catch (e) { /* done */ } }
    renderTask = page.render({ canvas: off, canvasContext: g, viewport: vp });
    try { await renderTask.promise; } catch (e) { return; }
    if (my !== seq) return;
    slide.width = off.width; slide.height = off.height;
    slide.getContext("2d").drawImage(off, 0, 0);
    ink.width = off.width; ink.height = off.height;
    paint();
    // the next page drawn ahead (PDF.js keeps it), so turning is quick
    if (n < N) doc.getPage(n + 1).catch(() => {});
  };
  const go = (to) => { to = Math.max(1, Math.min(N, to)); if (to !== n) { n = to; showPage(); } };

  // --- drawings: points as shares of the page (0..1), so any size of screen
  const strokes = () => (drawings[n] = drawings[n] || []);
  const paint = (extra) => {
    const g = ink.getContext("2d");
    g.clearRect(0, 0, ink.width, ink.height);
    for (const s of strokes().concat(extra ? [extra] : [])) drawStroke(g, s);
  };
  const drawStroke = (g, s) => {
    const W = ink.width, H = ink.height, k = W / 1000;
    g.save();
    g.lineCap = "round"; g.lineJoin = "round";
    g.strokeStyle = s.colour; g.fillStyle = s.colour;
    g.lineWidth = s.width * k * (s.tool === "hl" ? 5 : 1);
    if (s.tool === "hl") { g.globalAlpha = 0.35; g.lineCap = "butt"; }
    const P = s.points.map(([x, y]) => [x * W, y * H]);
    if (s.tool === "pen" || s.tool === "hl") {
      g.beginPath();
      P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (P.length === 1) g.lineTo(P[0][0] + 0.1, P[0][1]);
      g.stroke();
    } else if (P.length >= 2) {
      const [a, b] = [P[0], P[P.length - 1]];
      g.beginPath();
      if (s.tool === "line" || s.tool === "arrow") {
        g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
        if (s.tool === "arrow") {
          const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), L = Math.max(12 * k, g.lineWidth * 4);
          g.beginPath();
          g.moveTo(b[0], b[1]);
          g.lineTo(b[0] - L * Math.cos(ang - 0.45), b[1] - L * Math.sin(ang - 0.45));
          g.lineTo(b[0] - L * Math.cos(ang + 0.45), b[1] - L * Math.sin(ang + 0.45));
          g.closePath(); g.fill();
        }
      } else if (s.tool === "box") {
        g.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      } else if (s.tool === "circle") {
        g.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 || 1, Math.abs(b[1] - a[1]) / 2 || 1, 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
    g.restore();
  };
  const at = (e) => {
    const r = ink.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  // which drawing is under a place (for the Eraser)
  const near = (s, p) => {
    const W = ink.width, H = ink.height, tol = 14 * (W / 1000) + s.width;
    const pts = s.points.map(([x, y]) => [x * W, y * H]), q = [p[0] * W, p[1] * H];
    const dseg = (a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2)) : 0;
      return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy);
    };
    if (s.tool === "pen" || s.tool === "hl" || s.tool === "line" || s.tool === "arrow") {
      const seg = s.tool === "pen" || s.tool === "hl" ? pts : [pts[0], pts[pts.length - 1]];
      for (let i = 0; i < seg.length; i++) if (dseg(seg[i], seg[Math.min(i + 1, seg.length - 1)]) <= tol * (s.tool === "hl" ? 3 : 1)) return true;
      return false;
    }
    const [a, b] = [pts[0], pts[pts.length - 1]];
    if (s.tool === "box") {
      const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
      return [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]].some(([u, v]) => dseg(u, v) <= tol);
    }
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, rx = Math.abs(b[0] - a[0]) / 2 || 1, ry = Math.abs(b[1] - a[1]) / 2 || 1;
    const d = Math.hypot((q[0] - cx) / rx, (q[1] - cy) / ry);
    return Math.abs(d - 1) * Math.min(rx, ry) <= tol;
  };
  const undone = [];
  let cur = null, swipe = null;
  ink.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    const t = tool === "hand" && e.pointerType === "pen" ? "pen" : tool;          // (a stylus always draws)
    if (t === "hand") { swipe = { x: e.clientX, y: e.clientY, t: Date.now() }; return; }
    try { ink.setPointerCapture(e.pointerId); } catch (er) { /* (gone already) */ }
    e.preventDefault();
    if (t === "erase") {
      const p = at(e), list = strokes();
      for (let i = list.length - 1; i >= 0; i--) if (near(list[i], p)) { undone.push({ removed: list[i], page: n }); list.splice(i, 1); paint(); break; }
      cur = { tool: "erase" };
      return;
    }
    cur = { tool: t, colour, width, points: [at(e)] };
  });
  ink.addEventListener("pointermove", (e) => {
    if (!cur) return;
    if (cur.tool === "erase") {
      if (!(e.buttons & 1) && e.pointerType === "mouse") return;
      const p = at(e), list = strokes();
      for (let i = list.length - 1; i >= 0; i--) if (near(list[i], p)) { undone.push({ removed: list[i], page: n }); list.splice(i, 1); paint(); }
      return;
    }
    const p = at(e);
    if (cur.tool === "pen" || cur.tool === "hl") cur.points.push(p);
    else cur.points[1] = p;
    paint(cur);
  });
  const finish = (e) => {
    if (swipe && tool === "hand") {
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y, dt = Date.now() - swipe.t;
      swipe = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { go(n + (dx < 0 ? 1 : -1)); return; }
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 500) {
        const r = ink.getBoundingClientRect();
        go(n + ((e.clientX - r.left) > r.width / 3 ? 1 : -1));        // a tap: the right two thirds onward, the left back
      }
      return;
    }
    if (!cur) return;
    if (cur.tool !== "erase" && cur.points.length) {
      if (cur.tool === "pen" || cur.tool === "hl" || cur.points.length > 1) { strokes().push(cur); undone.push({ added: cur, page: n }); }
    }
    cur = null;
    paint();
  };
  ink.addEventListener("pointerup", finish);
  ink.addEventListener("pointercancel", () => { cur = null; swipe = null; paint(); });
  const undo = () => {
    const u = undone.pop();
    if (!u) return;
    const list = drawings[u.page] = drawings[u.page] || [];
    if (u.added) { const i = list.indexOf(u.added); if (i >= 0) list.splice(i, 1); }
    if (u.removed) list.push(u.removed);
    if (u.cleared) list.push(...u.cleared);
    if (u.page !== n) go(u.page); else paint();
  };
  const clear = () => {
    const list = strokes();
    if (!list.length) return;
    undone.push({ cleared: list.slice(), page: n });        // (one Undo brings them all back)
    drawings[n] = [];
    paint();
  };

  // --- the bar's buttons, keys, and finishing
  let resolveDone;
  const finished = new Promise((ok) => { resolveDone = ok; });
  const done = async () => {
    window.removeEventListener("resize", onResize);
    window.removeEventListener("keydown", onKey, true);
    document.removeEventListener("fullscreenchange", onFs);
    if (document.fullscreenElement === root) { try { await document.exitFullscreen(); } catch (e) { /* left */ } }
    root.remove();
    resolveDone(n);
  };
  bar.addEventListener("click", (e) => {
    const a = e.target.closest("[data-a]");
    if (!a) return;
    ({ prev: () => go(n - 1), next: () => go(n + 1), undo, clear, done })[a.dataset.a]();
  });
  const onKey = (e) => {
    if (e.target && /^(SELECT|INPUT)$/.test(e.target.tagName) && e.key !== "Escape") return;
    const k = e.key;
    let used = true;
    if (k === "ArrowRight" || k === "ArrowDown" || k === "PageDown" || k === " " || k === "Enter") go(n + 1);
    else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp" || k === "Backspace") go(n - 1);
    else if (k === "Home") go(1);
    else if (k === "End") go(N);
    else if (k === "Escape") done();
    else if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "Z")) undo();
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
    else if ((e.ctrlKey || e.metaKey || e.altKey) && !/^F\d+$/.test(k)) { e.preventDefault(); e.stopImmediatePropagation(); }   // (nothing behind it changed)
  };
  window.addEventListener("keydown", onKey, true);      // (before the reader's and the notes' own keys)
  let rt = 0;
  const onResize = () => { clearTimeout(rt); rt = setTimeout(showPage, 120); };
  window.addEventListener("resize", onResize);
  // leaving full screen with the device's own back gesture: finished too
  const onFs = () => { if (!document.fullscreenElement && root.isConnected && root.dataset.fs) done(); };
  document.addEventListener("fullscreenchange", onFs);
  try {
    if (root.requestFullscreen && opts.fullscreen !== false) { await root.requestFullscreen({ navigationUI: "hide" }); root.dataset.fs = "1"; }
  } catch (e) { /* the window's own size, then */ }
  root.focus();
  await showPage();
  return {
    finished, go, undo, clear, setTool, done,
    get page() { return n; },
    get drawings() { return drawings; },
    setColour(c) { colour = c; mark(); },
    setWidth(w) { width = w; sz.value = String(w); },
  };
}
