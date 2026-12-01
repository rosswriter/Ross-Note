// RossDraft / RW-Draft 1.20.3: a PDF presented, a page at a time, filling the screen, with drawing over it
// (a slide show saved from PowerPoint or LibreOffice as PDF, say).
//   - Next / previous: swipe, tap the right or left side (with the Hand), the arrow keys, Page Down / Up, Space;
//     the bar's ‹ ›; Esc (or Done) to finish.
//   - Zoom (1.20.1): pinch with two fingers (with any tool), double-tap, Ctrl + the wheel or a trackpad pinch, + and −
//     (keys or the bar), Fit (0). Zoomed in, the page scrolls: drag it with one finger (the Hand) or two (any tool),
//     the wheel, the scroll bars at its edges. Drawings stay fixed to the page at any zoom.
//   - Boxes and circles (1.20.2): touch one (with the Hand, Box or Circle) to choose it, or draw one:
//     drag its middle to move it, a handle to resize it; Delete removes it, Esc or a touch elsewhere lets it go.
//   - Draw: Pen, Highlighter (see-through), Line, Arrow, Box, Circle; six colours; three thicknesses; Eraser (a
//     touch takes away what it touches); Undo; Clear. A stylus draws even with the Hand chosen,
//     except zoomed in, when the Hand scrolls whatever touches it.
//   - The drawings stay with each page while the PDF is open (back and forth, and the next time it's presented),
//     and go when it's closed. Nothing is changed in the PDF.

const TOOLS = [["hand", "✋", "Hand: swipe or tap to move between pages; zoomed in, drag to scroll"], ["pen", "✎", "Pen"], ["hl", "▬", "Highlighter"],
  ["line", "╱", "Line"], ["arrow", "➚", "Arrow"], ["box", "▭", "Box"], ["circle", "◯", "Circle"], ["erase", "⌫", "Eraser: touch a drawing to take it away"]];
const INKS = ["#e53935", "#1e88e5", "#43a047", "#fdd835", "#212121", "#ffffff"];
const SIZES = [["Thin", 2], ["Medium", 4], ["Thick", 8]];
const ZMAX = 8;
const kept = new WeakMap();          // pdf.js document -> { page: [strokes] } (while it's open)

export async function present(doc, start = 1, opts = {}) {
  const N = doc.numPages;
  let n = Math.max(1, Math.min(N, start | 0));
  const drawings = kept.get(doc) || {};
  kept.set(doc, drawings);
  const root = document.createElement("div");
  root.className = "present";
  root.tabIndex = -1;
  root.innerHTML = `<div class="pstage"><canvas class="pslide"></canvas><canvas class="pink"></canvas>
    <div class="pscroll pscrollx"><div></div></div><div class="pscroll pscrolly"><div></div></div></div>
    <div class="pbar"><button data-a="prev" title="The page before (←)">‹</button><span class="pnum"></span>
    <button data-a="next" title="The next page (→, Space)">›</button><span class="psep"></span>
    <button data-a="out" title="Smaller (−)">−</button><button data-a="fit" class="pzoom" title="Fit the page to the screen (0)">Fit</button>
    <button data-a="in" title="Larger (+); or pinch, or double-tap">+</button><span class="psep"></span><span class="ptools"></span>
    <span class="psep"></span><span class="pinks"></span><span class="psep"></span><select class="psize" title="How thick"></select>
    <button data-a="undo" title="Undo the last drawing (Ctrl+Z)">↶</button><button data-a="clear" title="Clear this page's drawings">Clear</button>
    <span class="psep"></span><button data-a="done" class="pdone" title="Finish (Esc)">Done</button></div>`;
  document.body.appendChild(root);
  const stage = root.querySelector(".pstage"), slide = root.querySelector(".pslide"), ink = root.querySelector(".pink");
  const num = root.querySelector(".pnum"), bar = root.querySelector(".pbar"), zb = root.querySelector(".pzoom");
  const sx = root.querySelector(".pscrollx"), sy = root.querySelector(".pscrolly");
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

  // --- the view: the page (pw × ph points) at fit × zoom, its top left at (ox, oy) on the stage (CSS pixels).
  // Both canvases cover the stage; only what shows is drawn, so zooming far in stays sharp and light.
  let page = null, pw = 1, ph = 1, fit = 1, zoom = 1, ox = 0, oy = 0, W = 1, H = 1;
  let rendered = null, renderTask = null, seq = 0, rt = 0;
  const dpr = () => window.devicePixelRatio || 1;
  const scale = () => fit * zoom;
  const sizeStage = () => {
    W = stage.clientWidth; H = stage.clientHeight;
    const d = dpr();
    for (const c of [slide, ink]) {
      c.style.left = "0px"; c.style.top = "0px"; c.style.width = W + "px"; c.style.height = H + "px";
      const cw = Math.round(W * d), ch = Math.round(H * d);
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    }
  };
  // keep the page on the screen: centred where it's smaller than the stage, never pulled past its edges where larger
  const clamp = () => {
    const w = pw * scale(), h = ph * scale();
    ox = w <= W ? (W - w) / 2 : Math.min(0, Math.max(W - w, ox));
    oy = h <= H ? (H - h) / 2 : Math.min(0, Math.max(H - h, oy));
  };
  const zoomTo = (z, cx = W / 2, cy = H / 2) => {
    z = Math.max(1, Math.min(ZMAX, z));
    const s0 = scale(), fx = (cx - ox) / s0, fy = (cy - oy) / s0;      // the place under (cx, cy), kept there
    zoom = z;
    ox = cx - fx * scale(); oy = cy - fy * scale();
    view();
  };
  const panBy = (dx, dy) => { ox += dx; oy += dy; view(); };
  // the page moved or zoomed: shown at once (the last drawing stretched into place), drawn sharp a moment later
  const view = () => {
    clamp();
    if (rendered) {
      const k = scale() / rendered.s;
      slide.style.transformOrigin = "0 0";
      slide.style.transform = `translate(${ox - rendered.ox * k}px, ${oy - rendered.oy * k}px) scale(${k})`;
    }
    paint();
    bars();
    zb.textContent = zoom <= 1.001 ? "Fit" : Math.round(zoom * 100) + "%";
    root.classList.toggle("zoomed", zoom > 1.001);
    clearTimeout(rt); rt = setTimeout(render, 90);
  };
  const render = async () => {
    if (!page) return;
    const my = ++seq, d = dpr(), s = scale(), at0 = { s, ox, oy };
    const off = document.createElement("canvas");
    off.width = slide.width; off.height = slide.height;
    const g = off.getContext("2d");
    const vp = page.getViewport({ scale: s * d });
    g.fillStyle = "#fff";
    g.fillRect(Math.round(ox * d), Math.round(oy * d), Math.ceil(vp.width), Math.ceil(vp.height));
    if (renderTask) { try { renderTask.cancel(); } catch (e) { /* done */ } }
    renderTask = page.render({ canvas: off, canvasContext: g, viewport: vp, transform: [1, 0, 0, 1, Math.round(ox * d), Math.round(oy * d)] });
    try { await renderTask.promise; } catch (e) { return; }
    if (my !== seq) return;
    const sg = slide.getContext("2d");
    sg.clearRect(0, 0, slide.width, slide.height);
    sg.drawImage(off, 0, 0);
    rendered = at0;
    const k = scale() / rendered.s;           // (moved again while it was drawing: stretched into place till the next)
    slide.style.transform = k === 1 && ox === at0.ox && oy === at0.oy ? "" : `translate(${ox - at0.ox * k}px, ${oy - at0.oy * k}px) scale(${k})`;
  };
  const showPage = async (keepView) => {
    const my = ++seq;
    num.textContent = `${n} / ${N}`;
    const p = await doc.getPage(n);
    if (my !== seq) return;
    page = p;
    const v1 = page.getViewport({ scale: 1 });
    sizeStage();
    const cx = keepView ? (W / 2 - ox) / (pw * scale()) : 0.5, cy = keepView ? (H / 2 - oy) / (ph * scale()) : 0.5;
    pw = v1.width; ph = v1.height;
    fit = Math.min(W / pw, H / ph);
    if (!keepView) zoom = 1;
    ox = W / 2 - cx * pw * scale(); oy = H / 2 - cy * ph * scale();
    rendered = null; slide.style.transform = "";
    slide.getContext("2d").clearRect(0, 0, slide.width, slide.height);
    view();
    clearTimeout(rt);
    await render();
    if (n < N) doc.getPage(n + 1).catch(() => {});        // the next page fetched ahead, so turning is quick
  };
  const go = (to) => { to = Math.max(1, Math.min(N, to)); if (to !== n) { n = to; chosen = null; shaping = null; showPage(); } };

  // --- scroll bars along the stage's edges, when zoomed in (drag them with a mouse)
  const bars = () => {
    const w = pw * scale(), h = ph * scale();
    sx.hidden = w <= W + 1; sy.hidden = h <= H + 1;
    if (!sx.hidden) { const t = sx.firstChild; t.style.width = (100 * W / w) + "%"; t.style.left = (100 * -ox / w) + "%"; }
    if (!sy.hidden) { const t = sy.firstChild; t.style.height = (100 * H / h) + "%"; t.style.top = (100 * -oy / h) + "%"; }
  };
  for (const [el, horiz] of [[sx, true], [sy, false]]) {
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      try { el.setPointerCapture(e.pointerId); } catch (er) { /* */ }
      const r = el.getBoundingClientRect(), t = el.firstChild.getBoundingClientRect();
      const onThumb = horiz ? (e.clientX >= t.left && e.clientX <= t.right) : (e.clientY >= t.top && e.clientY <= t.bottom);
      const full = horiz ? pw * scale() : ph * scale(), track = horiz ? r.width : r.height;
      if (!onThumb) {        // a click beside the thumb: that part of the page brought into view
        const f = ((horiz ? e.clientX - r.left : e.clientY - r.top) / track);
        if (horiz) ox = W / 2 - f * full; else oy = H / 2 - f * full;
        view();
      }
      let last = horiz ? e.clientX : e.clientY;
      const mv = (ev) => {
        const now = horiz ? ev.clientX : ev.clientY, d = (now - last) * full / track;
        last = now;
        if (horiz) panBy(-d, 0); else panBy(0, -d);
      };
      const up = () => { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
      el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    });
  }

  // --- drawings: points as shares of the page (0..1), so any screen, any zoom
  const strokes = () => (drawings[n] = drawings[n] || []);
  const paint = (extra) => {
    const g = ink.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, ink.width, ink.height);
    for (const s of strokes().concat(extra ? [extra] : [])) drawStroke(g, s);
    if (chosen && strokes().includes(chosen)) drawHandles(g, chosen);
  };
  // --- 1.20.2: a box or circle chosen (touched, or just drawn): moved by its middle, resized by its handles
  let chosen = null, shaping = null;
  const SHAPES = new Set(["box", "circle"]);
  const boundsOf = (s) => {
    const [a, b] = [s.points[0], s.points[s.points.length - 1]];
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  };
  // the eight handles (corners and sides), as [which x (-1 left, 0 middle, 1 right), which y], on the stage in CSS px
  const handlesOf = (s) => {
    const [x0, y0, x1, y1] = boundsOf(s), w = pw * scale(), h = ph * scale(), out = [];
    for (const hy of [-1, 0, 1]) for (const hx of [-1, 0, 1]) {
      if (!hx && !hy) continue;
      out.push({ hx, hy, x: ox + (hx < 0 ? x0 : hx > 0 ? x1 : (x0 + x1) / 2) * w, y: oy + (hy < 0 ? y0 : hy > 0 ? y1 : (y0 + y1) / 2) * h });
    }
    return out;
  };
  const drawHandles = (g, s) => {
    const d = dpr(), [x0, y0, x1, y1] = boundsOf(s), w = pw * scale(), h = ph * scale();
    g.save();
    g.setLineDash([6 * d, 4 * d]); g.lineWidth = 1.5 * d; g.strokeStyle = "#3d6fb6";
    g.strokeRect((ox + x0 * w) * d, (oy + y0 * h) * d, (x1 - x0) * w * d, (y1 - y0) * h * d);
    g.setLineDash([]);
    for (const k of handlesOf(s)) {
      g.beginPath(); g.arc(k.x * d, k.y * d, 8 * d, 0, Math.PI * 2);
      g.fillStyle = "#fff"; g.fill(); g.lineWidth = 2.5 * d; g.strokeStyle = "#3d6fb6"; g.stroke();
    }
    g.restore();
  };
  const handleAt = (s, x, y) => {
    let best = null, bd = 24;                     // (a fingertip's reach)
    for (const k of handlesOf(s)) { const d = Math.hypot(k.x - x, k.y - y); if (d <= bd) { best = k; bd = d; } }
    return best;
  };
  const insideOf = (s, p) => { const [x0, y0, x1, y1] = boundsOf(s); return p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1; };
  // the box or circle at a place: its outline, or (for the one chosen) anywhere inside it
  const shapeAt = (p) => {
    if (chosen && strokes().includes(chosen) && (insideOf(chosen, p) || near(chosen, p))) return chosen;
    const list = strokes();
    for (let i = list.length - 1; i >= 0; i--) if (SHAPES.has(list[i].tool) && near(list[i], p)) return list[i];
    return null;
  };
  const choose = (s) => { chosen = s; paint(); };
  // the page's size and place on the drawing canvas (device pixels)
  const pageBox = () => { const d = dpr(); return { x: ox * d, y: oy * d, w: pw * scale() * d, h: ph * scale() * d }; };
  const drawStroke = (g, s) => {
    const B = pageBox(), k = B.w / 1000;          // (a line's thickness a share of the page's width: it grows as you zoom)
    g.save();
    g.lineCap = "round"; g.lineJoin = "round";
    g.strokeStyle = s.colour; g.fillStyle = s.colour;
    g.lineWidth = s.width * k * (s.tool === "hl" ? 5 : 1);
    if (s.tool === "hl") { g.globalAlpha = 0.35; g.lineCap = "butt"; }
    const P = s.points.map(([x, y]) => [B.x + x * B.w, B.y + y * B.h]);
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
  const stageXY = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const at = (e) => { const [x, y] = stageXY(e); return [(x - ox) / (pw * scale()), (y - oy) / (ph * scale())]; };
  // which drawing is under a place (for the Eraser); the reach is about a fingertip on the screen, whatever the zoom
  const near = (s, p) => {
    const B = pageBox(), tol = 14 * dpr() + s.width * B.w / 1000;
    const pts = s.points.map(([x, y]) => [x * B.w, y * B.h]), q = [p[0] * B.w, p[1] * B.h];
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
  const eraseAt = (p, once) => {
    const list = strokes();
    for (let i = list.length - 1; i >= 0; i--) if (near(list[i], p)) { if (list[i] === chosen) chosen = null; undone.push({ removed: list[i], page: n }); list.splice(i, 1); paint(); if (once) break; }
  };

  // --- fingers, stylus, mouse
  const undone = [];
  const touches = new Map();          // the fingers on the glass (pointerId -> [x, y] on the stage)
  let cur = null, swipe = null, drag = null, pinch = null, lastTap = null;
  const pinchState = () => {
    const [a, b] = [...touches.values()];
    return { d: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, zoom };
  };
  ink.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    try { ink.setPointerCapture(e.pointerId); } catch (er) { /* (gone already) */ }
    e.preventDefault();
    if (e.pointerType === "touch") touches.set(e.pointerId, stageXY(e));
    if (touches.size >= 2) {                  // a second finger: pinch and scroll, whatever the tool; the stroke begun dropped
      cur = null; swipe = null; drag = null;
      if (shaping) { shaping.s.points = shaping.before; shaping = null; }
      pinch = pinchState();
      paint();
      return;
    }
    // (with the Hand, a stylus draws on the whole page, but zoomed in it scrolls, as a finger does: 1.20.3)
    const t = tool === "hand" && e.pointerType === "pen" && zoom <= 1.001 ? "pen" : tool;
    // a box or circle: its handles resize it, its middle moves it (with the Hand, Box or Circle chosen)
    if (tool === "hand" || SHAPES.has(tool)) {
      const [sx0, sy0] = stageXY(e), p = at(e);
      const k = chosen && strokes().includes(chosen) ? handleAt(chosen, sx0, sy0) : null;
      const s0 = k ? chosen : shapeAt(p);
      if (s0) {
        if (s0 !== chosen) choose(s0);
        const [x0, y0, x1, y1] = boundsOf(s0);
        s0.points = [[x0, y0], [x1, y1]];
        shaping = { s: s0, k, from: p, before: s0.points.map((q) => q.slice()), moved: false };
        return;
      }
    }
    if (chosen) {                  // a touch away from it: let it go (and that touch does nothing else)
      const had = chosen;
      chosen = null; paint();
      if (had && (t === "hand")) { swipe = null; return; }
    }
    if (t === "hand") {
      swipe = { x: e.clientX, y: e.clientY, t: Date.now() };
      if (zoom > 1.001) drag = { x: e.clientX, y: e.clientY };
      return;
    }
    if (t === "erase") { eraseAt(at(e), true); cur = { tool: "erase" }; return; }
    cur = { tool: t, colour, width, points: [at(e)] };
  });
  ink.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" && touches.has(e.pointerId)) touches.set(e.pointerId, stageXY(e));
    if (pinch && touches.size >= 2) {
      const now = pinchState();
      const z = Math.max(1, Math.min(ZMAX, pinch.zoom * now.d / pinch.d));
      // the place under the fingers' middle stays under it, and follows it as they move
      const s0 = scale(), fx = (pinch.cx - ox) / s0, fy = (pinch.cy - oy) / s0;
      zoom = z;
      ox = now.cx - fx * scale(); oy = now.cy - fy * scale();
      pinch.cx = now.cx; pinch.cy = now.cy;
      view();
      return;
    }
    if (shaping) {
      const p = at(e), S = shaping, [[x0, y0], [x1, y1]] = S.before;
      const dx = p[0] - S.from[0], dy = p[1] - S.from[1];
      if (!S.moved && Math.hypot(dx * pw * scale(), dy * ph * scale()) < 3) return;
      S.moved = true;
      if (!S.k) S.s.points = [[x0 + dx, y0 + dy], [x1 + dx, y1 + dy]];          // moved whole
      else {                                                                        // one edge or corner moved
        const nx0 = S.k.hx < 0 ? x0 + dx : x0, nx1 = S.k.hx > 0 ? x1 + dx : x1;
        const ny0 = S.k.hy < 0 ? y0 + dy : y0, ny1 = S.k.hy > 0 ? y1 + dy : y1;
        S.s.points = [[nx0, ny0], [nx1, ny1]];
      }
      paint();
      return;
    }
    if (drag) {
      panBy(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX; drag.y = e.clientY;
      return;
    }
    if (!cur) return;
    if (cur.tool === "erase") {
      if (!(e.buttons & 1) && e.pointerType === "mouse") return;
      eraseAt(at(e));
      return;
    }
    const p = at(e);
    if (cur.tool === "pen" || cur.tool === "hl") cur.points.push(p);
    else cur.points[1] = p;
    paint(cur);
  });
  const finish = (e) => {
    touches.delete(e.pointerId);
    if (pinch) { if (touches.size < 2) pinch = null; return; }       // (lifting the fingers after a pinch does nothing more)
    if (shaping) {
      const S = shaping;
      shaping = null;
      if (S.moved) {
        const [x0, y0, x1, y1] = boundsOf(S.s);                  // (dragged past the other side: turned round, kept tidy)
        S.s.points = [[x0, y0], [x1, y1]];
        undone.push({ reshaped: S.s, before: S.before, page: n });
      }
      paint();
      return;
    }
    if (swipe && (tool === "hand" || drag)) {
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y, dt = Date.now() - swipe.t;
      const wasZoomed = !!drag;
      swipe = null; drag = null;
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 500) {
        // a double tap: zoom in to twice there, or back to the whole page
        const [x, y] = stageXY(e), now = Date.now();
        if (lastTap && now - lastTap.t < 350 && Math.hypot(x - lastTap.x, y - lastTap.y) < 30) {
          clearTimeout(lastTap.timer); lastTap = null;
          if (zoom > 1.001) zoomTo(1); else zoomTo(2.5, x, y);
          return;
        }
        // a single tap (once it's clear it wasn't the first of two): the right two thirds onward, the left back;
        // zoomed in, a tap does nothing (it's for scrolling then)
        const timer = wasZoomed ? 0 : setTimeout(() => { lastTap = null; go(n + (x > W / 3 ? 1 : -1)); }, 300);
        lastTap = { t: now, x, y, timer };
        return;
      }
      if (!wasZoomed && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(n + (dx < 0 ? 1 : -1));
      return;
    }
    if (!cur) return;
    if (cur.tool !== "erase" && cur.points.length) {
      if (cur.tool === "pen" || cur.tool === "hl" || cur.points.length > 1) {
        strokes().push(cur); undone.push({ added: cur, page: n });
        if (SHAPES.has(cur.tool)) {                        // (a box or circle just drawn: ready to move or resize)
          const [x0, y0, x1, y1] = boundsOf(cur);
          cur.points = [[x0, y0], [x1, y1]];
          chosen = cur;
        }
      }
    }
    cur = null;
    paint();
  };
  ink.addEventListener("pointerup", finish);
  ink.addEventListener("pointercancel", (e) => {
    touches.delete(e.pointerId); if (touches.size < 2) pinch = null; cur = null; swipe = null; drag = null;
    if (shaping) { shaping.s.points = shaping.before; shaping = null; }
    paint();
  });
  // the wheel: Ctrl + wheel (and a trackpad's pinch) zooms there; otherwise it scrolls a zoomed page, and turns the
  // page when the whole page shows
  let wheelTurn = 0, wheelAt = 0;
  stage.addEventListener("wheel", (e) => {
    e.preventDefault();
    const [x, y] = stageXY(e), dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY, dx = e.deltaMode === 1 ? e.deltaX * 30 : e.deltaX;
    if (e.ctrlKey || e.metaKey) { zoomTo(zoom * Math.exp(-dy / 200), x, y); return; }
    if (zoom > 1.001) { panBy(-(e.shiftKey ? dy : dx), e.shiftKey ? 0 : -dy); return; }
    const now = Date.now();
    if (now - wheelAt > 250) wheelTurn = 0;            // (a new turn of the wheel, after a pause)
    wheelAt = now;
    if (wheelTurn === null) return;                     // (one page for one turn, however long it spins)
    wheelTurn += dy;
    if (Math.abs(wheelTurn) > 50) { go(n + (wheelTurn > 0 ? 1 : -1)); wheelTurn = null; }
  }, { passive: false });
  const undo = () => {
    const u = undone.pop();
    if (!u) return;
    const list = drawings[u.page] = drawings[u.page] || [];
    if (u.added) { const i = list.indexOf(u.added); if (i >= 0) list.splice(i, 1); }
    if (u.removed) list.push(u.removed);
    if (u.cleared) list.push(...u.cleared);
    if (u.reshaped) u.reshaped.points = u.before;
    if (u.page !== n) go(u.page); else paint();
  };
  const clear = () => {
    const list = strokes();
    if (!list.length) return;
    undone.push({ cleared: list.slice(), page: n });        // (one Undo brings them all back)
    drawings[n] = [];
    chosen = null;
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
    ({ prev: () => go(n - 1), next: () => go(n + 1), undo, clear, done,
      in: () => zoomTo(zoom * 1.25), out: () => zoomTo(zoom / 1.25), fit: () => zoomTo(1) })[a.dataset.a]();
  });
  const onKey = (e) => {
    if (e.target && /^(SELECT|INPUT)$/.test(e.target.tagName) && e.key !== "Escape") return;
    const k = e.key, zoomed = zoom > 1.001, step = 60;
    let used = true;
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "Z")) undo();
    else if (chosen && k === "Escape") { chosen = null; paint(); }
    else if (chosen && (k === "Delete" || k === "Backspace")) { const l = strokes(), i = l.indexOf(chosen); if (i >= 0) { l.splice(i, 1); undone.push({ removed: chosen, page: n }); } chosen = null; paint(); }
    else if (k === "+" || k === "=") zoomTo(zoom * 1.25);
    else if (k === "-" || k === "_") zoomTo(zoom / 1.25);
    else if (k === "0") zoomTo(1);
    // zoomed in, the arrows scroll the page; otherwise they (and the rest) turn it
    else if (zoomed && k === "ArrowDown") panBy(0, -step);
    else if (zoomed && k === "ArrowUp") panBy(0, step);
    else if (zoomed && k === "ArrowRight") panBy(-step, 0);
    else if (zoomed && k === "ArrowLeft") panBy(step, 0);
    else if (k === "ArrowRight" || k === "ArrowDown" || k === "PageDown" || k === " " || k === "Enter") go(n + 1);
    else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp" || k === "Backspace") go(n - 1);
    else if (k === "Home") go(1);
    else if (k === "End") go(N);
    else if (k === "Escape") done();
    else used = false;
    if (used) { e.preventDefault(); e.stopImmediatePropagation(); }
    else if ((e.ctrlKey || e.metaKey || e.altKey) && !/^F\d+$/.test(k)) { e.preventDefault(); e.stopImmediatePropagation(); }   // (nothing behind it changed)
  };
  window.addEventListener("keydown", onKey, true);      // (before the reader's and the notes' own keys)
  let rz = 0;
  const onResize = () => { clearTimeout(rz); rz = setTimeout(() => showPage(true), 120); };   // (the tablet turned: the zoom and place kept)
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
    finished, go, undo, clear, setTool, done, zoomTo, panBy,
    get page() { return n; },
    get zoom() { return zoom; },
    get drawings() { return drawings; },
    get chosen() { return chosen; },
    // where the page is on the screen (client pixels)
    pageRect() { const r = stage.getBoundingClientRect(); return { left: r.left + ox, top: r.top + oy, width: pw * scale(), height: ph * scale() }; },
    setColour(c) { colour = c; mark(); },
    setWidth(w) { width = w; sz.value = String(w); },
  };
}
