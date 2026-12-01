// RossDraft / RW-Draft 1.21.0: a PowerPoint file (.pptx, .ppsx) read, never changed, and turned into a PDF to read,
// mark up and present like any other. Each slide becomes a page: its background, shapes and pictures drawn as one
// picture; its words laid over it as real text (sharp at any zoom, and the words to select, highlight and comment on).
//   Drawn: backgrounds (colour, gradient, picture), the slide's design (master and layout shapes), shapes (the
//   common ones, and drawn outlines), lines and arrows, pictures (cropped), tables, groups, SmartArt's drawn form,
//   text with its sizes, colours, bold / italic / underline, alignment, bullets and numbering, spacing and shrinking.
//   Not drawn: animations and transitions (each slide as it ends), charts (a grey box says so), video, sound; fonts
//   become the nearest of Helvetica / Times / Courier, so lines may break a little differently.
import { unzip } from "./wordio.js?v=1.9.22-d1.21.0";

const EMU = 12700;                                     // (EMUs to a point)
const R = 3.5;                                         // (the picture layer: pixels to a point)
const NS_R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

// --- reading the XML
const kids = (el, name) => (el ? [...el.children].filter((c) => c.localName === name) : []);
const kid = (el, name) => (el ? [...el.children].find((c) => c.localName === name) || null : null);
const dig = (el, ...names) => { for (const n of names) { el = kid(el, n); if (!el) return null; } return el; };
const num = (el, a, d = 0) => { const v = el && el.getAttribute(a); return v == null || v === "" ? d : +v; };
const attr = (el, a, d = null) => { const v = el && el.getAttribute(a); return v == null ? d : v; };
const rid = (el, a) => el && (el.getAttributeNS(NS_R, a) || el.getAttribute("r:" + a));

// --- colours
const hex = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
const PRESET = { black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF", yellow: "FFFF00", gray: "808080", grey: "808080", darkGray: "A9A9A9", lightGray: "D3D3D3", orange: "FFA500", navy: "000080", darkRed: "8B0000", darkBlue: "00008B", darkGreen: "006400" };
const toHsl = ([r, g, b]) => {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
};
const fromHsl = ([h, s, l]) => {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return 255 * (t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p); };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
};

export async function pptxToPdf(buf, opts = {}) {
  const PDF = opts.pdflib || await import("../vendor/pdflib/pdf-lib.esm.min.js");
  const files = await unzip(buf);
  const texts = new Map(), docs = new Map(), bins = new Map(), imgs = new Map();
  const read = async (p) => { if (!texts.has(p)) { const f = files.get(p); texts.set(p, f ? new TextDecoder().decode(await f()) : null); } return texts.get(p); };
  const bin = async (p) => { if (!bins.has(p)) { const f = files.get(p); bins.set(p, f ? await f() : null); } return bins.get(p); };
  const xml = async (p) => {
    if (!docs.has(p)) {
      const t = await read(p);
      docs.set(p, t ? new DOMParser().parseFromString(t, "application/xml").documentElement : null);
    }
    return docs.get(p);
  };
  const dirOf = (p) => p.slice(0, p.lastIndexOf("/") + 1);
  const resolve = (base, t) => {
    if (t.startsWith("/")) return t.slice(1);
    const parts = (dirOf(base) + t).split("/"), out = [];
    for (const x of parts) { if (x === "..") out.pop(); else if (x !== ".") out.push(x); }
    return out.join("/");
  };
  const relsOf = async (p) => {
    const r = await xml(dirOf(p) + "_rels/" + p.slice(p.lastIndexOf("/") + 1) + ".rels"), m = new Map();
    if (r) for (const e of kids(r, "Relationship")) {
      if (attr(e, "TargetMode") === "External") continue;
      m.set(attr(e, "Id"), { target: resolve(p, attr(e, "Target")), type: attr(e, "Type") || "" });
    }
    return m;
  };
  const relOfType = (rels, end) => [...rels.values()].find((r) => r.type.endsWith(end));
  const image = async (path) => {
    if (!imgs.has(path)) {
      imgs.set(path, (async () => {
        const b = await bin(path);
        if (!b) return null;
        const ext = path.split(".").pop().toLowerCase();
        const type = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp", tif: "image/tiff", tiff: "image/tiff" }[ext];
        if (!type) return null;                         // (EMF / WMF: not drawn)
        try {
          if (type === "image/svg+xml") {
            const url = URL.createObjectURL(new Blob([b], { type }));
            const im = new Image(); im.src = url; await im.decode(); return im;
          }
          return await createImageBitmap(new Blob([b], { type }));
        } catch (e) { return null; }
      })());
    }
    return imgs.get(path);
  };

  // --- the presentation, its slides in order, their size
  const pres = await xml("ppt/presentation.xml");
  if (!pres) throw new Error("This isn't a PowerPoint presentation (.pptx).");
  const presRels = await relsOf("ppt/presentation.xml");
  const sz = kid(pres, "sldSz"), SW = num(sz, "cx", 9144000) / EMU, SH = num(sz, "cy", 6858000) / EMU;
  const slidePaths = kids(kid(pres, "sldIdLst"), "sldId").map((e) => presRels.get(rid(e, "id"))).filter(Boolean).map((r) => r.target);
  const defaultText = kid(pres, "defaultTextStyle");

  // --- pdf: the fonts (Helvetica, Times, Courier, each plain, bold, italic, both)
  const out = await PDF.PDFDocument.create();
  const SF = PDF.StandardFonts;
  const fonts = {};
  for (const [k, n] of Object.entries({ h: SF.Helvetica, hb: SF.HelveticaBold, hi: SF.HelveticaOblique, hbi: SF.HelveticaBoldOblique,
    t: SF.TimesRoman, tb: SF.TimesRomanBold, ti: SF.TimesRomanItalic, tbi: SF.TimesRomanBoldItalic,
    c: SF.Courier, cb: SF.CourierBold, ci: SF.CourierOblique, cbi: SF.CourierBoldOblique })) fonts[k] = await out.embedFont(n);
  const encOk = new Map();
  const canEncode = (ch) => {
    if (!encOk.has(ch)) { try { fonts.h.encodeText(ch); encOk.set(ch, true); } catch (e) { encOk.set(ch, false); } }
    return encOk.get(ch);
  };
  const SUBST = { "→": "->", "←": "<-", "✓": "v", "✔": "v", "▪": "•", "●": "•", "■": "•", "➢": "•", "−": "-", " ": " ", " ": " ", "​": "", "‐": "-", "‑": "-", "′": "'", "″": "\"", "≥": ">=", "≤": "<=", "×": "x" };
  const clean = (s) => [...s.replace(/\t/g, "    ")].map((ch) => (canEncode(ch) ? ch : SUBST[ch] != null ? SUBST[ch] : "?")).join("");
  const fontKey = (face, b, i) => {
    const f = (face || "").toLowerCase();
    const fam = /courier|consolas|mono|lucida console/.test(f) ? "c"
      : /times|georgia|cambria|garamond|palatino|book antiqua|baskerville|bookman|schoolbook|constantia|minion|caslon|didot|bodoni|rockwell|serif|perpetua|goudy|century(?! gothic)/.test(f) && !/sans/.test(f) ? "t" : "h";
    return fam + (b ? "b" : "") + (i ? "i" : "");
  };
  const cssFont = (key, size) => {
    const fam = key[0] === "t" ? "'Liberation Serif', 'Times New Roman', Times, serif" : key[0] === "c" ? "'Liberation Mono', 'Courier New', monospace" : "'Liberation Sans', Arial, Helvetica, sans-serif";
    return `${key.includes("i") ? "italic " : ""}${key.includes("b") ? "bold " : ""}${size}px ${fam}`;
  };

  let done = 0;
  const total = slidePaths.length;
  for (const sp of slidePaths) {
    const slide = await xml(sp);
    if (!slide) continue;
    done++;
    if (opts.onProgress) opts.onProgress(done, total);
    if (attr(slide, "show") === "0" && !opts.hidden) continue;       // (a hidden slide: left out, as PowerPoint does)
    const sRels = await relsOf(sp);
    const lr = relOfType(sRels, "/slideLayout"), lp = lr && lr.target, layout = lp ? await xml(lp) : null;
    const lRels = lp ? await relsOf(lp) : new Map();
    const mr = relOfType(lRels, "/slideMaster"), mp = mr && mr.target, master = mp ? await xml(mp) : null;
    const mRels = mp ? await relsOf(mp) : new Map();
    const tr = relOfType(mRels, "/theme"), theme = tr ? await xml(tr.target) : null;

    // the theme's colours and fonts, the master's colour mapping (and any override)
    const scheme = {};
    const cs = dig(theme, "themeElements", "clrScheme");
    if (cs) for (const c of cs.children) {
      const v = kid(c, "srgbClr") ? attr(kid(c, "srgbClr"), "val") : kid(c, "sysClr") ? attr(kid(c, "sysClr"), "lastClr", "000000") : "000000";
      scheme[c.localName] = v;
    }
    const fsch = dig(theme, "themeElements", "fontScheme");
    const majorFont = attr(dig(fsch, "majorFont", "latin"), "typeface", "Arial"), minorFont = attr(dig(fsch, "minorFont", "latin"), "typeface", "Arial");
    const clrMap = {};
    const cm = kid(master, "clrMap");
    if (cm) for (const a of cm.attributes) clrMap[a.name] = a.value;
    for (const ovr of [dig(layout, "clrMapOvr", "overrideClrMapping"), dig(slide, "clrMapOvr", "overrideClrMapping")]) if (ovr) for (const a of ovr.attributes) clrMap[a.name] = a.value;
    const fmt = dig(theme, "themeElements", "fmtScheme");

    // a colour element (srgbClr, schemeClr…) with its changes → [r, g, b, alpha]
    const colour = (holder, ph) => {
      const c = holder && [...holder.children].find((x) => /Clr$/.test(x.localName));
      if (!c) return null;
      let rgb, a = 1;
      const n = c.localName;
      if (n === "srgbClr") rgb = hex(attr(c, "val", "000000"));
      else if (n === "schemeClr") {
        let v = attr(c, "val");
        if (v === "phClr") return ph ? applyMods(ph.slice(0, 3), ph[3], c) : applyMods([0, 0, 0], 1, c);
        v = clrMap[v] || v;
        rgb = hex(scheme[v] || "000000");
      } else if (n === "sysClr") rgb = hex(attr(c, "lastClr", attr(c, "val") === "window" ? "FFFFFF" : "000000"));
      else if (n === "prstClr") rgb = hex(PRESET[attr(c, "val")] || "000000");
      else if (n === "scrgbClr") rgb = ["r", "g", "b"].map((k) => 255 * Math.pow(num(c, k) / 100000, 1 / 2.2));
      else if (n === "hslClr") rgb = fromHsl([num(c, "hue") / 21600000, num(c, "sat") / 100000, num(c, "lum") / 100000]);
      else rgb = [0, 0, 0];
      return applyMods(rgb, a, c);
    };
    const applyMods = (rgb, a, c) => {
      let [r, g, b] = rgb;
      for (const m of c.children) {
        const v = num(m, "val") / 100000;
        switch (m.localName) {
          case "alpha": a = v; break;
          case "alphaMod": a *= v; break;
          case "shade": r *= v; g *= v; b *= v; break;
          case "tint": r += (255 - r) * (1 - v); g += (255 - g) * (1 - v); b += (255 - b) * (1 - v); break;
          case "lumMod": case "lumOff": case "satMod": case "hueOff": {
            const h = toHsl([r, g, b]);
            if (m.localName === "lumMod") h[2] *= v; else if (m.localName === "lumOff") h[2] += v; else if (m.localName === "satMod") h[1] *= v; else h[0] += num(m, "val") / 21600000;
            h[1] = Math.max(0, Math.min(1, h[1])); h[2] = Math.max(0, Math.min(1, h[2]));
            [r, g, b] = fromHsl(h); break;
          }
          default: break;
        }
      }
      return [Math.max(0, Math.min(255, r)), Math.max(0, Math.min(255, g)), Math.max(0, Math.min(255, b)), a];
    };
    const css = (c) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${c[3]})`;

    // --- the picture layer
    const cv = document.createElement("canvas");
    cv.width = Math.round(SW * R); cv.height = Math.round(SH * R);
    const g = cv.getContext("2d");
    g.scale(R, R);
    g.fillStyle = "#fff"; g.fillRect(0, 0, SW, SH);
    const page = out.addPage([SW, SH]);
    const words = [];                                  // (text to lay over the picture: done after it's drawn)

    // a fill (solid, gradient, picture, pattern) in the current path; `box` the area it spreads over
    const fillWith = async (f, box, rels, ph, path) => {
      if (!f) return false;
      const n = f.localName;
      if (n === "noFill") return true;
      if (n === "solidFill") { const c = colour(f, ph); if (c) { g.fillStyle = css(c); g.fill(path, "evenodd"); } return true; }
      if (n === "pattFill") { const c = colour(kid(f, "fgClr"), ph); if (c) { g.fillStyle = css(c); g.fill(path, "evenodd"); } return true; }
      if (n === "gradFill") {
        const stops = kids(kid(f, "gsLst"), "gs").map((s) => [num(s, "pos") / 100000, colour(s, ph)]).filter((s) => s[1]).sort((a, b) => a[0] - b[0]);
        if (!stops.length) return true;
        let grad;
        const pth = kid(f, "path");
        if (pth) {
          const ftr = kid(pth, "fillToRect"), cx = box.x + box.w * (num(ftr, "l") + (100000 - num(ftr, "r"))) / 200000, cy = box.y + box.h * (num(ftr, "t") + (100000 - num(ftr, "b"))) / 200000;
          const rr = Math.hypot(Math.max(cx - box.x, box.x + box.w - cx), Math.max(cy - box.y, box.y + box.h - cy));
          grad = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
        } else {
          const ang = num(kid(f, "lin"), "ang") / 60000 * Math.PI / 180, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
          const L = Math.abs(box.w * Math.cos(ang)) + Math.abs(box.h * Math.sin(ang));
          grad = g.createLinearGradient(cx - Math.cos(ang) * L / 2, cy - Math.sin(ang) * L / 2, cx + Math.cos(ang) * L / 2, cy + Math.sin(ang) * L / 2);
        }
        for (const [p, c] of stops) grad.addColorStop(Math.max(0, Math.min(1, p)), css(c));
        g.fillStyle = grad; g.fill(path, "evenodd");
        return true;
      }
      if (n === "blipFill") {
        const blip = kid(f, "blip"), r = rels.get(rid(blip, "embed"));
        const im = r && await image(r.target);
        if (im) {
          g.save(); g.clip(path, "evenodd");
          const af = kid(blip, "alphaModFix");
          if (af) g.globalAlpha = num(af, "amt", 100000) / 100000;
          const src = kid(f, "srcRect"), iw = im.width, ih = im.height;
          const sx = iw * num(src, "l") / 100000, sy = ih * num(src, "t") / 100000;
          const swi = iw * (1 - (num(src, "l") + num(src, "r")) / 100000), shi = ih * (1 - (num(src, "t") + num(src, "b")) / 100000);
          if (kid(f, "tile")) {
            const pat = g.createPattern(im, "repeat");
            const t = kid(f, "tile"), k = num(t, "sx", 100000) / 100000 / R * (96 / 72);
            pat.setTransform(new DOMMatrix().translate(box.x, box.y).scale(k, num(t, "sy", 100000) / 100000 / R * (96 / 72)));
            g.fillStyle = pat; g.fill(path);
          } else if (swi > 0 && shi > 0) g.drawImage(im, sx, sy, swi, shi, box.x, box.y, box.w, box.h);
          g.restore();
        }
        return true;
      }
      if (n === "grpFill") return false;
      return false;
    };
    const firstFill = (el) => el && [...el.children].find((c) => /^(noFill|solidFill|gradFill|blipFill|pattFill|grpFill)$/.test(c.localName));
    // a theme style (fillRef / lnRef / bgRef idx) → its fill, coloured by the ref's colour
    const themeFill = (idx) => {
      if (!idx) return null;
      const list = idx >= 1001 ? kid(fmt, "bgFillStyleLst") : kid(fmt, "fillStyleLst");
      const items = list ? [...list.children] : [];
      return items[(idx >= 1001 ? idx - 1001 : idx - 1)] || null;
    };

    // --- the background: the slide's, else the layout's, else the master's
    const bgOf = (root) => dig(root, "cSld", "bg");
    const bgRoot = [[slide, sRels], [layout, lRels], [master, mRels]].find(([r]) => bgOf(r));
    if (bgRoot) {
      const bg = bgOf(bgRoot[0]), box = { x: 0, y: 0, w: SW, h: SH }, path = new Path2D();
      path.rect(0, 0, SW, SH);
      const pr = kid(bg, "bgPr");
      if (pr) await fillWith(firstFill(pr), box, bgRoot[1], null, path);
      else if (kid(bg, "bgRef")) { const ref = kid(bg, "bgRef"); await fillWith(themeFill(num(ref, "idx")), box, mRels, colour(ref), path); }
    }

    // --- placeholders: a slide's (or layout's) shape and the ones it takes after
    const phOf = (s) => dig(s, "nvSpPr", "nvPr", "ph") || dig(s, "nvPicPr", "nvPr", "ph") || dig(s, "nvGraphicFramePr", "nvPr", "ph");
    const phType = (ph) => { const t = attr(ph, "type", "obj"); return t === "ctrTitle" ? "title" : t === "subTitle" || t === "obj" ? "body" : t; };
    const shapesOf = (root) => { const t = dig(root, "cSld", "spTree"); return t ? flat(t) : []; };
    const flat = (t) => { const o = []; for (const c of t.children) { if (c.localName === "grpSp") o.push(...flat(c)); else if (c.localName === "AlternateContent") { const fb = kid(c, "Fallback") || kid(c, "Choice"); if (fb) o.push(...flat(fb)); } else o.push(c); } return o; };
    const findPh = (root, ph) => {
      if (!root || !ph) return null;
      const list = shapesOf(root).filter((s) => phOf(s));
      const idx = attr(ph, "idx"), type = attr(ph, "type");
      return (idx != null && list.find((s) => attr(phOf(s), "idx") === idx && (!type || phType(phOf(s)) === phType(ph))))
        || (idx != null && list.find((s) => attr(phOf(s), "idx") === idx))
        || list.find((s) => phType(phOf(s)) === phType(ph)) || null;
    };
    // the chain of shapes a shape takes after: itself, the layout's placeholder, the master's
    const chainOf = (s, level) => {
      const ph = phOf(s);
      if (!ph) return [s];
      if (level === "slide") { const l = findPh(layout, ph), m = findPh(master, phOf(l) || ph); return [s, l, m].filter(Boolean); }
      if (level === "layout") return [s, findPh(master, ph)].filter(Boolean);
      return [s];
    };
    const spPrOf = (s) => kid(s, "spPr") || kid(s, "grpSpPr");

    // --- geometry: a shape's outline in its own box (0…w, 0…h)
    const adj = (geom, name, d) => {
      const gd = kids(kid(geom, "avLst"), "gd").find((x) => attr(x, "name") === name);
      const m = gd && /val\s+(-?\d+)/.exec(attr(gd, "fmla") || "");
      return m ? +m[1] : d;
    };
    const presetPath = (geom, w, h) => {
      const p = new Path2D(), prst = attr(geom, "prst", "rect"), ss = Math.min(w, h);
      const poly = (pts) => { pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); };
      switch (prst) {
        case "ellipse": case "donut": case "pie": case "chord": case "flowChartConnector": p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); break;
        case "roundRect": case "flowChartAlternateProcess": {
          const r = Math.min(w, h) * adj(geom, "adj", 16667) / 100000;
          if (p.roundRect) p.roundRect(0, 0, w, h, r); else p.rect(0, 0, w, h); break;
        }
        case "flowChartTerminator": if (p.roundRect) p.roundRect(0, 0, w, h, Math.min(w, h) / 2); else p.rect(0, 0, w, h); break;
        case "triangle": { const a = adj(geom, "adj", 50000) / 100000; poly([[w * a, 0], [w, h], [0, h]]); break; }
        case "rtTriangle": poly([[0, 0], [w, h], [0, h]]); break;
        case "diamond": case "flowChartDecision": poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]); break;
        case "parallelogram": case "flowChartInputOutput": { const a = ss * adj(geom, "adj", 25000) / 100000; poly([[a, 0], [w, 0], [w - a, h], [0, h]]); break; }
        case "trapezoid": { const a = ss * adj(geom, "adj", 25000) / 100000; poly([[a, 0], [w - a, 0], [w, h], [0, h]]); break; }
        case "pentagon": poly([[w / 2, 0], [w, h * 0.382], [w * 0.809, h], [w * 0.191, h], [0, h * 0.382]]); break;
        case "hexagon": { const a = ss * adj(geom, "adj", 25000) / 100000; poly([[a, 0], [w - a, 0], [w, h / 2], [w - a, h], [a, h], [0, h / 2]]); break; }
        case "octagon": { const a = ss * adj(geom, "adj", 29289) / 100000; poly([[a, 0], [w - a, 0], [w, a], [w, h - a], [w - a, h], [a, h], [0, h - a], [0, a]]); break; }
        case "homePlate": { const a = ss * adj(geom, "adj", 50000) / 100000; poly([[0, 0], [w - a, 0], [w, h / 2], [w - a, h], [0, h]]); break; }
        case "chevron": { const a = ss * adj(geom, "adj", 50000) / 100000; poly([[0, 0], [w - a, 0], [w, h / 2], [w - a, h], [0, h], [a, h / 2]]); break; }
        case "rightArrow": case "leftArrow": {
          const a1 = h * adj(geom, "adj1", 50000) / 100000, a2 = ss * adj(geom, "adj2", 50000) / 100000, y0 = (h - a1) / 2;
          const pts = [[0, y0], [w - a2, y0], [w - a2, 0], [w, h / 2], [w - a2, h], [w - a2, y0 + a1], [0, y0 + a1]];
          poly(prst === "leftArrow" ? pts.map(([x, y]) => [w - x, y]) : pts); break;
        }
        case "upArrow": case "downArrow": {
          const a1 = w * adj(geom, "adj1", 50000) / 100000, a2 = ss * adj(geom, "adj2", 50000) / 100000, x0 = (w - a1) / 2;
          const pts = [[x0, h], [x0, a2], [0, a2], [w / 2, 0], [w, a2], [x0 + a1, a2], [x0 + a1, h]];
          poly(prst === "downArrow" ? pts.map(([x, y]) => [x, h - y]) : pts); break;
        }
        case "plus": case "flowChartSummingJunction": { const a = ss * adj(geom, "adj", 25000) / 100000; poly([[a, 0], [w - a, 0], [w - a, a], [w, a], [w, h - a], [w - a, h - a], [w - a, h], [a, h], [a, h - a], [0, h - a], [0, a], [a, a]]); break; }
        case "star5": {
          const pts = [];
          for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.38 : 1, t = -Math.PI / 2 + i * Math.PI / 5; pts.push([w / 2 + r * w / 2 * Math.cos(t), h / 2 + r * h / 2 * Math.sin(t) * 1.05 + h * 0.03]); }
          poly(pts); break;
        }
        case "snip1Rect": { const a = ss * adj(geom, "adj", 16667) / 100000; poly([[0, 0], [w - a, 0], [w, a], [w, h], [0, h]]); break; }
        case "round2SameRect": { const a = ss * adj(geom, "adj1", 16667) / 100000; if (p.roundRect) p.roundRect(0, 0, w, h, [a, a, 0, 0]); else p.rect(0, 0, w, h); break; }
        case "round1Rect": { const a = ss * adj(geom, "adj", 16667) / 100000; if (p.roundRect) p.roundRect(0, 0, w, h, [0, a, 0, 0]); else p.rect(0, 0, w, h); break; }
        case "line": case "straightConnector1": case "bentConnector2": case "bentConnector3": case "curvedConnector3": p.moveTo(0, 0); p.lineTo(w, h); break;
        case "wedgeRectCallout": case "wedgeRoundRectCallout": case "flowChartProcess": default: p.rect(0, 0, w, h);
      }
      return { path: p, line: /^(line|straightConnector1|bentConnector\d|curvedConnector\d)$/.test(prst), open: /^(line|straightConnector1|bentConnector\d|curvedConnector\d|arc)$/.test(prst) };
    };
    const customPath = (geom, w, h) => {
      const p = new Path2D();
      let open = true;
      for (const pa of kids(kid(geom, "pathLst"), "path")) {
        const pw = num(pa, "w", 0) || w * EMU, ph = num(pa, "h", 0) || h * EMU;
        const kx = w / pw, ky = h / ph;
        const pt = (e) => [num(e, "x") * kx, num(e, "y") * ky];
        let last = [0, 0];
        for (const c of pa.children) {
          const pts = kids(c, "pt").map(pt);
          if (c.localName === "moveTo" && pts[0]) { p.moveTo(...pts[0]); last = pts[0]; }
          else if (c.localName === "lnTo" && pts[0]) { p.lineTo(...pts[0]); last = pts[0]; }
          else if (c.localName === "cubicBezTo" && pts.length === 3) { p.bezierCurveTo(...pts[0], ...pts[1], ...pts[2]); last = pts[2]; }
          else if (c.localName === "quadBezTo" && pts.length === 2) { p.quadraticCurveTo(...pts[0], ...pts[1]); last = pts[1]; }
          else if (c.localName === "arcTo") {
            const wr = num(c, "wR") * kx, hr = num(c, "hR") * ky, st = num(c, "stAng") / 60000 * Math.PI / 180, sw = num(c, "swAng") / 60000 * Math.PI / 180;
            const cx = last[0] - wr * Math.cos(st), cy = last[1] - hr * Math.sin(st);
            p.ellipse(cx, cy, wr || 0.001, hr || 0.001, 0, st, st + sw, sw < 0);
            last = [cx + wr * Math.cos(st + sw), cy + hr * Math.sin(st + sw)];
          } else if (c.localName === "close") { p.closePath(); open = false; }
        }
      }
      return { path: p, line: false, open };
    };

    // --- the lines of text in a box: laid out with the PDF fonts' own widths
    const lvlProps = (styleEl, lvl) => styleEl ? kid(styleEl, `lvl${lvl + 1}pPr`) : null;
    const textStylesFor = (chain, isPh, phT) => {
      // lowest first: the presentation's default text style, the master's style for this kind of text, then the
      // placeholders' list styles from the master up, and the shape's own
      const tx = kid(master, "txStyles");
      const base = phT === "title" ? kid(tx, "titleStyle") : isPh && /^(body|obj)$/.test(phT || "body") ? kid(tx, "bodyStyle") : isPh ? kid(tx, "otherStyle") : null;
      const list = [defaultText, isPh ? null : kid(tx, "otherStyle"), base];
      for (const s of chain.slice().reverse()) list.push(dig(s, "txBody", "lstStyle"));
      return list.filter(Boolean);
    };
    const mergeAttrs = (to, el) => { if (el) for (const a of el.attributes) to.attrs[a.name] = a.value; };
    const resolvePara = (styles, lvl, pPr) => {
      const P = { attrs: {}, kids: {}, rpr: { attrs: {}, kids: {} } };
      const take = (el) => {
        if (!el) return;
        mergeAttrs(P, el);
        for (const c of el.children) {
          if (c.localName === "defRPr") { mergeAttrs(P.rpr, c); for (const cc of c.children) P.rpr.kids[cc.localName] = cc; if (kid(c, "solidFill") || kid(c, "gradFill")) P.rpr.fill = firstFill(c); }
          else if (/^bu/.test(c.localName)) {
            if (/^(buNone|buChar|buAutoNum|buBlip)$/.test(c.localName)) { delete P.kids.buNone; delete P.kids.buChar; delete P.kids.buAutoNum; delete P.kids.buBlip; }
            if (/^(buClr|buClrTx)$/.test(c.localName)) { delete P.kids.buClr; delete P.kids.buClrTx; }
            if (/^(buSzPct|buSzPts|buSzTx)$/.test(c.localName)) { delete P.kids.buSzPct; delete P.kids.buSzPts; delete P.kids.buSzTx; }
            P.kids[c.localName] = c;
          } else P.kids[c.localName] = c;
        }
      };
      for (const st of styles) take(lvlProps(st, lvl));
      take(pPr);
      return P;
    };
    const spacing = (el, size) => {
      if (!el) return null;
      const pct = kid(el, "spcPct"), pts = kid(el, "spcPts");
      return pct ? { pct: num(pct, "val") / 100000 } : pts ? { pts: num(pts, "val") / 100 } : null;
    };
    const ROMAN = (n, up) => { const r = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]]; let s = ""; for (const [v, t] of r) while (n >= v) { s += t; n -= v; } return up ? s.toUpperCase() : s; };
    const autoNum = (scheme_, n) => {
      const al = (x, up) => { let s = ""; x--; do { s = String.fromCharCode(97 + (x % 26)) + s; x = Math.floor(x / 26) - 1; } while (x >= 0); return up ? s.toUpperCase() : s; };
      const m = /^(arabic|alphaLc|alphaUc|romanLc|romanUc)(.*)$/.exec(scheme_ || "arabicPeriod") || [0, "arabic", "Period"];
      const core = m[1] === "arabic" ? String(n) : m[1] === "alphaLc" ? al(n) : m[1] === "alphaUc" ? al(n, true) : m[1] === "romanLc" ? ROMAN(n) : ROMAN(n, true);
      return m[2] === "ParenR" ? core + ")" : m[2] === "ParenBoth" ? "(" + core + ")" : m[2] === "Plain" ? core : m[2] === "Minus" ? core + " -" : core + ".";
    };
    const SYMBOLFONT = /wingdings|symbol|webdings|marlett/i;
    // the text of a shape, laid out in its box (w × h, its own coordinates), drawn through `toPage`
    const layText = async (shape, chain, box, toPage, styleColour, rels) => {
      const tb = kid(shape, "txBody") || dig(shape, "txBody");
      if (!tb) return;
      const paras = kids(tb, "p");
      if (!paras.some((p) => kids(p, "r").some((r) => (kid(r, "t") || {}).textContent) || kids(p, "fld").length)) return;
      const ph = phOf(chain[0]), isPh = !!ph, phT = ph ? phType(ph) : null;
      const styles = textStylesFor(chain, isPh, phT);
      // the box's settings: the shape's own, else its placeholders'
      const bp = {};
      for (const s of chain.slice().reverse()) { const b = dig(s, "txBody", "bodyPr"); if (b) { for (const a of b.attributes) bp[a.name] = a.value; for (const c of b.children) bp["_" + c.localName] = c; } }
      const ins = { l: num({ getAttribute: (a) => bp[a] }, "lIns", 91440) / EMU, t: num({ getAttribute: (a) => bp[a] }, "tIns", 45720) / EMU,
        r: num({ getAttribute: (a) => bp[a] }, "rIns", 91440) / EMU, b: num({ getAttribute: (a) => bp[a] }, "bIns", 45720) / EMU };
      const fitEl = kid(dig(shape, "txBody", "bodyPr"), "normAutofit") || bp._normAutofit;
      const fontScale = fitEl && !kid(dig(shape, "txBody", "bodyPr"), "noAutofit") ? num(fitEl, "fontScale", 100000) / 100000 : 1;
      const lnRed = fitEl ? num(fitEl, "lnSpcReduction", 0) / 100000 : 0;
      const wrap = bp.wrap !== "none";
      const anchor = bp.anchor || "t";
      const W = Math.max(1, box.w - ins.l - ins.r);
      const lines = [];
      let y = 0, counters = {}, firstPara = true;
      for (const p of paras) {
        const pPr = kid(p, "pPr"), lvl = num(pPr, "lvl", 0);
        const P = resolvePara(styles, lvl, pPr);
        const pa = (a, d) => (P.attrs[a] != null ? +P.attrs[a] : d);
        const marL = pa("marL", 0) / EMU, indent = pa("indent", 0) / EMU, algn = P.attrs.algn || "l";
        const lnSpc = spacing(P.kids.lnSpc), spcBef = spacing(P.kids.spcBef), spcAft = spacing(P.kids.spcAft);
        // the runs, with their resolved looks
        const runs = [];
        const runLook = (rPr) => {
          const a = { ...P.rpr.attrs }; if (rPr) for (const x of rPr.attributes) a[x.name] = x.value;
          const k = { ...P.rpr.kids }; let fill = P.rpr.fill || null;
          if (rPr) for (const c of rPr.children) { k[c.localName] = c; if (/^(solidFill|gradFill|noFill)$/.test(c.localName)) fill = c; }
          let face = attr(k.latin, "typeface") || minorFont;
          if (face === "+mj-lt") face = majorFont; else if (face === "+mn-lt") face = minorFont;
          if (phT === "title" && !attr(k.latin, "typeface")) face = majorFont;
          const size = (a.sz != null ? +a.sz / 100 : 18) * fontScale;
          let col = fill && fill.localName === "solidFill" ? colour(fill) : fill && fill.localName === "gradFill" ? colour(kid(kid(fill, "gsLst"), "gs")) : null;
          if (!col) col = styleColour || [...hex(scheme[clrMap.tx1 || "dk1"] || "000000"), 1];
          return { face, size, b: a.b === "1" || a.b === "true", i: a.i === "1" || a.i === "true", u: a.u && a.u !== "none", strike: a.strike && a.strike !== "noStrike",
            caps: a.cap === "all", base: a.baseline ? +a.baseline / 100000 : 0, col, hl: k.highlight ? colour(k.highlight) : null };
        };
        for (const c of p.children) {
          if (c.localName === "r") runs.push({ text: (kid(c, "t") || {}).textContent || "", look: runLook(kid(c, "rPr")) });
          else if (c.localName === "br") runs.push({ br: true, look: runLook(kid(c, "rPr")) });
          else if (c.localName === "fld") {
            const t = attr(c, "type") === "slidenum" ? String(done) : (kid(c, "t") || {}).textContent || "";
            runs.push({ text: t, look: runLook(kid(c, "rPr")) });
          }
        }
        const endLook = runLook(kid(p, "endParaRPr"));
        const sizes_ = runs.filter((r) => !r.br && r.text).map((r) => r.look.size), sizeOfPara = sizes_.length ? Math.max(...sizes_) : endLook.size;
        // the bullet
        let bullet = null;
        const hasText = runs.some((r) => r.text && r.text.trim());
        if (hasText && !P.kids.buNone && (P.kids.buChar || P.kids.buAutoNum)) {
          const first = runs.find((r) => r.text) ? runs.find((r) => r.text).look : endLook;
          let ch;
          if (P.kids.buChar) {
            ch = attr(P.kids.buChar, "char", "•");
            const bf = attr(P.kids.buFont, "typeface", "");
            // a symbol font's bullet (kept as F0xx, or as its own code): the nearest ordinary character
            if (SYMBOLFONT.test(bf) || /[\uF000-\uF0FF]/.test(ch)) {
              const code = ch.charCodeAt(0) & 0xFF;
              ch = /symbol/i.test(bf) ? ({ 0x2D: "\u2013", 0xB7: "\u2022", 0x2A: "*", 0x3E: ">", 0xAE: "->", 0x6F: "o", 0xB0: "\u00B0" }[code] || "\u2022")
                : ({ 0x77: "\u2022", 0x9F: "\u2022", 0x6C: "\u2022", 0xFC: "v", 0xFB: "x", 0xE0: "->", 0xE8: "->", 0xF0: "->", 0xD8: ">", 0x71: "o", 0x6F: "o", 0xA7: "\u2022", 0x6E: "\u2022", 0x76: "\u2022", 0x2D: "\u2013" }[code] || "\u2022");
            }
            if (!canEncode(ch)) ch = "\u2022";
            if (ch === "\u2022") P._big = true;
          } else {
            const key = attr(P.kids.buAutoNum, "type", "arabicPeriod") + ":" + lvl;
            counters[key] = (counters[key] || num(P.kids.buAutoNum, "startAt", 1) - 1) + 1;
            ch = autoNum(attr(P.kids.buAutoNum, "type"), counters[key]);
          }
          let bs = first.size;
          if (P.kids.buSzPct) bs = first.size * num(P.kids.buSzPct, "val", 100000) / 100000;
          else if (P.kids.buSzPts) bs = num(P.kids.buSzPts, "val", 1800) / 100 * fontScale;
          if (P._big) bs *= 1.3;                  // (a round bullet: Helvetica's is smaller than the symbol fonts')
          const bc = P.kids.buClr ? colour(P.kids.buClr) : first.col;
          bullet = { text: ch, look: { ...first, size: bs, col: bc, u: false, strike: false, b: P.kids.buChar ? false : first.b, face: P.kids.buChar ? "Arial" : first.face } };
        }
        if (!hasText) counters = Object.fromEntries(Object.entries(counters).filter(([k]) => +k.split(":")[1] < lvl));
        // spacing before (none above the first paragraph)
        const spB = spcBef ? (spcBef.pts != null ? spcBef.pts : spcBef.pct * sizeOfPara * 1.2) : 0;
        if (!firstPara) y += spB * (1 - lnRed);
        firstPara = false;
        // wrap into lines
        const startX = marL + indent, contX = marL;
        const pieces = [];
        for (const r of runs) {
          if (r.br) { pieces.push({ br: true, look: r.look }); continue; }
          const t = clean(r.look.caps ? r.text.toUpperCase() : r.text);
          // (a line may break after a space, or after a hyphen or slash within a word: "genre-|focused")
          for (const w of t.split(/(\s+)/)) if (w) {
            if (/^\s+$/.test(w)) pieces.push({ text: w, look: r.look, space: true });
            else for (const part of w.split(/(?<=[-\u2013\u2014/])(?=.)/)) pieces.push({ text: part, look: r.look, space: false });
          }
        }
        const fontOf = (lk) => fonts[fontKey(lk.face, lk.b, lk.i)];
        const widthOf = (t, lk) => fontOf(lk).widthOfTextAtSize(t, lk.size * (lk.base ? 0.7 : 1));
        let line = { items: [], w: 0, x0: startX, size: 0 }, paraLines = [];
        const pushLine = () => { paraLines.push(line); line = { items: [], w: 0, x0: contX, size: 0 }; };
        if (bullet) {
          const bw = widthOf(bullet.text, bullet.look);
          const bx = indent < 0 ? marL + indent : startX;
          line.bullet = { ...bullet, x: bx, w: bw };
          if (indent >= 0) { line.x0 = startX + bw + bullet.look.size * 0.4; }
          else line.x0 = Math.max(marL, bx + bw + bullet.look.size * 0.25);
        }
        for (const pc of pieces) {
          if (pc.br) { line.size = Math.max(line.size, pc.look.size); pushLine(); continue; }
          const pw = widthOf(pc.text, pc.look);
          if (wrap && !pc.space && line.items.some((it) => !it.space) && line.x0 + line.w + pw > W + 0.01) {
            while (line.items.length && line.items[line.items.length - 1].space) line.w -= line.items.pop().w;
            pushLine();
          }
          if (pc.space && !line.items.length && paraLines.length) continue;       // (no space at the start of a wrapped line)
          // a single word wider than the box: broken across lines
          if (wrap && !pc.space && pw > W - (line.x0 - contX) && pc.text.length > 1) {
            let rest = pc.text;
            while (rest) {
              let k = rest.length;
              while (k > 1 && line.x0 + line.w + widthOf(rest.slice(0, k), pc.look) > W) k--;
              const part = rest.slice(0, k), ww = widthOf(part, pc.look);
              line.items.push({ text: part, look: pc.look, w: ww }); line.w += ww; line.size = Math.max(line.size, pc.look.size);
              rest = rest.slice(k);
              if (rest) pushLine();
            }
            continue;
          }
          line.items.push({ text: pc.text, look: pc.look, w: pw, space: pc.space }); line.w += pw;
          line.size = Math.max(line.size, pc.look.size);
        }
        if (!line.size) line.size = bullet ? bullet.look.size : endLook.size;
        pushLine();
        for (const ln of paraLines) {
          while (ln.items.length && ln.items[ln.items.length - 1].space) ln.w -= ln.items.pop().w;
          const s = ln.size || endLook.size;
          let lh = s * 1.2;
          if (lnSpc) lh = lnSpc.pts != null ? lnSpc.pts : s * 1.2 * lnSpc.pct;
          lh *= 1 - lnRed;
          ln.top = y; ln.h = lh; ln.base = y + lh - s * 0.25;          // (extra spacing goes above the words, as PowerPoint puts it)
          ln.algn = algn; ln.left = marL;
          y += lh;
          lines.push(ln);
        }
        const spA = spcAft ? (spcAft.pts != null ? spcAft.pts : spcAft.pct * sizeOfPara * 1.2) : 0;
        y += spA * (1 - lnRed);
      }
      const totalH = y;
      const innerH = box.h - ins.t - ins.b;
      const dy = anchor === "ctr" ? (innerH - totalH) / 2 : anchor === "b" ? innerH - totalH : 0;
      for (const ln of lines) {
        let x = ln.x0;
        if (ln.algn === "ctr") x = ln.x0 + (W - ln.x0 - ln.w) / 2;
        else if (ln.algn === "r") x = W - ln.w;
        const by = ins.t + dy + ln.base;
        if (ln.bullet) words.push({ ...ln.bullet, at: toPage(ins.l + (ln.algn === "ctr" ? x - (ln.x0 - ln.bullet.x) : ln.bullet.x), by) });
        for (const it of ln.items) {
          if (!it.space) words.push({ text: it.text, look: it.look, w: it.w, at: toPage(ins.l + x, by + (it.look.base ? -it.look.size * it.look.base : 0)) });
          else if (it.look.u) words.push({ text: it.text, look: it.look, w: it.w, at: toPage(ins.l + x, by) });
          x += it.w;
        }
      }
    };

    // --- drawing a shape tree. `M`: the transform from these shapes' coordinates to the slide (in points)
    const outlineOf = (spPr, styleEl, ph) => {
      const ln = kid(spPr, "ln");
      let w = ln && ln.getAttribute("w") != null ? num(ln, "w") / EMU : null;
      let fill = ln ? firstFill(ln) : null;
      if (!fill || (!ln && styleEl)) {
        const ref = kid(styleEl, "lnRef"), idx = num(ref, "idx", 0);
        if (idx > 0 && (!ln || !firstFill(ln))) {
          const tl = [...(kid(fmt, "lnStyleLst") || { children: [] }).children][idx - 1];
          if (tl) { if (w == null) w = num(tl, "w", 9525) / EMU; fill = firstFill(tl); ph = colour(ref); }
        }
      }
      if (!fill || fill.localName === "noFill") return null;
      const c = fill.localName === "solidFill" ? colour(fill, ph) : fill.localName === "gradFill" ? colour(kid(kid(fill, "gsLst"), "gs"), ph) : null;
      if (!c) return null;
      const dash = attr(kid(ln, "prstDash"), "val", "solid");
      return { c, w: Math.max(w == null ? 0.75 : w, 0.25), dash, head: attr(kid(ln, "headEnd"), "type", "none"), tail: attr(kid(ln, "tailEnd"), "type", "none") };
    };
    const xfrmOf = (s, chain) => {
      for (const x of chain || [s]) { const f = dig(x, "spPr", "xfrm") || dig(x, "grpSpPr", "xfrm"); if (f && kid(f, "off")) return f; }
      return null;
    };
    const drawTree = async (tree, rels, M, level) => {
      for (const s of tree.children) {
        const n = s.localName;
        if (n === "AlternateContent") { const fb = kid(s, "Fallback") || kid(s, "Choice"); if (fb) await drawTree(fb, rels, M, level); continue; }
        if (n === "grpSp") {
          const xf = dig(s, "grpSpPr", "xfrm");
          if (!xf) { await drawTree(s, rels, M, level); continue; }
          const off = kid(xf, "off"), ext = kid(xf, "ext"), co = kid(xf, "chOff"), ce = kid(xf, "chExt");
          const x = num(off, "x") / EMU, y = num(off, "y") / EMU, w = num(ext, "cx") / EMU, h = num(ext, "cy") / EMU;
          const cx = num(co, "x") / EMU, cy = num(co, "y") / EMU, cw = num(ce, "cx") / EMU || w, chh = num(ce, "cy") / EMU || h;
          let m = M.translate(x + w / 2, y + h / 2).rotate(num(xf, "rot") / 60000).scale(attr(xf, "flipH") === "1" ? -1 : 1, attr(xf, "flipV") === "1" ? -1 : 1).translate(-w / 2, -h / 2);
          m = m.scale(cw ? w / cw : 1, chh ? h / chh : 1).translate(-cx, -cy);
          await drawTree(s, rels, m, level);
          continue;
        }
        if (!/^(sp|cxnSp|pic|graphicFrame)$/.test(n)) continue;
        const ph = phOf(s);
        if (ph && level !== "slide") continue;          // (a layout's or master's placeholders aren't shown on the slide)
        const chain = level === "slide" ? chainOf(s, "slide") : [s];
        const xf = n === "graphicFrame" ? kid(s, "xfrm") : xfrmOf(s, chain);
        if (!xf) continue;
        const off = kid(xf, "off"), ext = kid(xf, "ext");
        const x = num(off, "x") / EMU, y = num(off, "y") / EMU, w = num(ext, "cx") / EMU, h = num(ext, "cy") / EMU;
        const rot = num(xf, "rot") / 60000, fh = attr(xf, "flipH") === "1", fv = attr(xf, "flipV") === "1";
        const m = M.translate(x + w / 2, y + h / 2).rotate(rot).scale(fh ? -1 : 1, fv ? -1 : 1).translate(-w / 2, -h / 2);
        // text isn't mirrored with its shape: its own transform keeps the rotation, not the flip
        const mt = M.translate(x + w / 2, y + h / 2).rotate(rot + (fv && !fh ? 180 : 0)).translate(-w / 2, -h / 2);
        const toPage = (px, py) => { const p = mt.transformPoint(new DOMPoint(px, py)); return { x: p.x, y: p.y, rot: rot + (fv && !fh ? 180 : 0) + Math.atan2(M.b, M.a) * 180 / Math.PI, k: Math.hypot(M.a, M.b) }; };
        g.save();
        g.setTransform(new DOMMatrix([R, 0, 0, R, 0, 0]).multiply(m));
        const box = { x: 0, y: 0, w, h };
        if (n === "pic") {
          const bf = kid(s, "blipFill"), path = new Path2D();
          const geom = dig(s, "spPr", "prstGeom");
          if (geom && attr(geom, "prst") !== "rect") { const pp = presetPath(geom, w, h); path.addPath(pp.path); } else path.rect(0, 0, w, h);
          await fillWith(bf, box, rels, null, path);
          const o = outlineOf(kid(s, "spPr"), kid(s, "style"));
          if (o) { g.strokeStyle = css(o.c); g.lineWidth = o.w; g.stroke(path); }
        } else if (n === "graphicFrame") {
          await drawFrame(s, w, h, rels, toPage, m);
        } else {
          const spPr = kid(s, "spPr");
          let geomEl = null;
          for (const c of chain) { const sp_ = kid(c, "spPr"); geomEl = kid(sp_, "prstGeom") || kid(sp_, "custGeom"); if (geomEl) break; }
          const shape = geomEl && geomEl.localName === "custGeom" ? customPath(geomEl, w, h) : presetPath(geomEl, w, h);
          const styleEl = kid(s, "style");
          let fill = null;
          for (const c of chain) { fill = firstFill(kid(c, "spPr")); if (fill) break; }
          if (fill && fill.localName === "grpFill") fill = null;
          let phc = null;
          if (!fill && styleEl && num(kid(styleEl, "fillRef"), "idx") > 0) { fill = themeFill(num(kid(styleEl, "fillRef"), "idx")); phc = colour(kid(styleEl, "fillRef")); }
          if (fill && !shape.line) await fillWith(fill, box, rels, phc, shape.path);
          let o = null;
          for (const c of chain) { if (kid(kid(c, "spPr"), "ln")) { o = outlineOf(kid(c, "spPr"), kid(c, "style")); break; } }
          if (!o && !chain.some((c) => kid(kid(c, "spPr"), "ln"))) o = outlineOf(spPr, styleEl);
          if (o) {
            g.strokeStyle = css(o.c); g.lineWidth = o.w; g.lineJoin = "round";
            g.setLineDash(o.dash === "solid" ? [] : o.dash === "dot" || o.dash === "sysDot" ? [o.w, o.w * 2] : [o.w * 4, o.w * 3]);
            g.stroke(shape.path);
            g.setLineDash([]);
            // arrow heads on lines
            if (shape.line) for (const [end, t] of [["head", o.head], ["tail", o.tail]]) {
              if (!t || t === "none") continue;
              const [ax, ay, bx, by] = end === "tail" ? [0, 0, w, h] : [w, h, 0, 0], ang = Math.atan2(by - ay, bx - ax), L = Math.max(o.w * 4, 5);
              g.fillStyle = css(o.c); g.beginPath(); g.moveTo(bx, by);
              g.lineTo(bx - L * Math.cos(ang - 0.45), by - L * Math.sin(ang - 0.45)); g.lineTo(bx - L * Math.cos(ang + 0.45), by - L * Math.sin(ang + 0.45));
              g.closePath(); g.fill();
            }
          }
          // the text's own colour from the shape's style (white on a coloured shape, say)
          const fr = kid(styleEl, "fontRef"), styleColour = fr ? colour(fr) : null;
          g.restore(); g.save();
          await layText(s, chain, box, toPage, styleColour, rels);
        }
        g.restore();
      }
    };
    // tables, and SmartArt's drawn form; charts: a box saying so
    const drawFrame = async (s, w, h, rels, toPage, m) => {
      const gd = dig(s, "graphic", "graphicData");
      const tbl = kid(gd, "tbl");
      if (tbl) {
        const cols = kids(kid(tbl, "tblGrid"), "gridCol").map((c) => num(c, "w") / EMU);
        let ty = 0;
        for (const tr of kids(tbl, "tr")) {
          const rh = num(tr, "h") / EMU;
          let tx = 0, ci = 0;
          for (const tc of kids(tr, "tc")) {
            const span = num(tc, "gridSpan", 1), cw = cols.slice(ci, ci + span).reduce((a, b) => a + b, 0);
            if (attr(tc, "hMerge") !== "1" && attr(tc, "vMerge") !== "1") {
              const tcPr = kid(tc, "tcPr"), path = new Path2D();
              path.rect(tx, ty, cw, rh);
              await fillWith(firstFill(tcPr), { x: tx, y: ty, w: cw, h: rh }, rels, null, path);
              for (const [side, a, b] of [["lnL", [tx, ty], [tx, ty + rh]], ["lnR", [tx + cw, ty], [tx + cw, ty + rh]], ["lnT", [tx, ty], [tx + cw, ty]], ["lnB", [tx, ty + rh], [tx + cw, ty + rh]]]) {
                const ln = kid(tcPr, side), f = ln && firstFill(ln), c = f && f.localName === "solidFill" ? colour(f) : null;
                const wl = ln ? num(ln, "w", 12700) / EMU : 0;
                if (c && wl) { g.strokeStyle = css(c); g.lineWidth = wl; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
                else if (!ln) { g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 0.5; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
              }
              const ins = { l: num(tcPr, "marL", 91440) / EMU, r: num(tcPr, "marR", 91440) / EMU, t: num(tcPr, "marT", 45720) / EMU, b: num(tcPr, "marB", 45720) / EMU };
              const fake = document.implementation.createDocument(null, "sp", null).documentElement;
              const txb = kid(tc, "txBody");
              if (txb) {
                const clone = txb.cloneNode(true);
                let bpr = kid(clone, "bodyPr");
                if (!bpr) { bpr = clone.ownerDocument.createElementNS(clone.namespaceURI, "a:bodyPr"); clone.insertBefore(bpr, clone.firstChild); }
                bpr.setAttribute("lIns", Math.round(ins.l * EMU)); bpr.setAttribute("rIns", Math.round(ins.r * EMU));
                bpr.setAttribute("tIns", Math.round(ins.t * EMU)); bpr.setAttribute("bIns", Math.round(ins.b * EMU));
                bpr.setAttribute("anchor", attr(tcPr, "anchor", "t"));
                fake.appendChild(fake.ownerDocument.importNode(clone, true));
                const ox = tx, oy = ty;
                await layText(fake, [fake], { x: 0, y: 0, w: cw, h: rh }, (px, py) => toPage(ox + px, oy + py), null, rels);
              }
            }
            tx += cw; ci += span;
          }
          ty += rh;
        }
        return;
      }
      const dm = kid(gd, "relIds");
      if (dm) {
        const dr = [...rels.values()].find((r) => r.type.endsWith("/diagramDrawing"));
        const dPath = dr && dr.target, d = dPath ? await xml(dPath) : null;
        const tree = d && dig(d, "spTree");
        if (tree) {
          // SmartArt's drawn form: its shapes placed within the frame
          const dRels = await relsOf(dPath);
          await drawTree(tree, dRels, m, "drawing");
          return;
        }
      }
      if (kid(gd, "chart") || /chart/.test(attr(gd, "uri", ""))) {
        g.fillStyle = "rgba(0,0,0,0.06)"; g.fillRect(0, 0, w, h);
        g.strokeStyle = "rgba(0,0,0,0.3)"; g.lineWidth = 0.75; g.strokeRect(0, 0, w, h);
        const p = toPage(w / 2 - 40, h / 2);
        words.push({ text: "(a chart: not shown)", look: { face: "Arial", size: 12, b: false, i: true, col: [110, 110, 110, 1] }, at: p });
      }
    };

    // the master's shapes, the layout's, then the slide's
    const showMaster = (el) => attr(dig(el, "cSld") ? el : null, "showMasterSp") !== "0";
    const ident = new DOMMatrix();
    if (master && showMaster(layout) && showMaster(slide)) await drawTree(dig(master, "cSld", "spTree"), mRels, ident, "master");
    if (layout && showMaster(slide)) await drawTree(dig(layout, "cSld", "spTree"), lRels, ident, "layout");
    await drawTree(dig(slide, "cSld", "spTree"), sRels, ident, "slide");

    // --- the picture into the page, then the words over it
    const jpg = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.9));
    const im = await out.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
    page.drawImage(im, { x: 0, y: 0, width: SW, height: SH });
    cv.width = 1; cv.height = 1;
    for (const wd of words) {
      const lk = wd.look, font = fonts[fontKey(lk.face, lk.b, lk.i)], size = lk.size * (lk.base ? 0.7 : 1) * (wd.at.k || 1);
      const [r, gg, b, a] = lk.col || [0, 0, 0, 1];
      const t = clean(wd.text);
      if (!t) continue;
      const opt = { x: wd.at.x, y: SH - wd.at.y, size, font, color: PDF.rgb(r / 255, gg / 255, b / 255), opacity: a };
      if (wd.at.rot) opt.rotate = PDF.degrees(-wd.at.rot);
      if (lk.hl) {
        const tw = font.widthOfTextAtSize(t, size);
        page.drawRectangle({ x: opt.x, y: opt.y - size * 0.22, width: tw, height: size * 1.1, color: PDF.rgb(lk.hl[0] / 255, lk.hl[1] / 255, lk.hl[2] / 255), rotate: opt.rotate });
      }
      if (!/^\s+$/.test(t)) page.drawText(t, opt);
      if (lk.u || lk.strike) {
        const tw = font.widthOfTextAtSize(t, size), rad = (wd.at.rot || 0) * Math.PI / 180;
        const dy = lk.u ? -size * 0.12 : size * 0.3;
        const sx = opt.x + Math.sin(rad) * dy, sy = opt.y + Math.cos(rad) * dy;
        page.drawLine({ start: { x: sx, y: sy }, end: { x: sx + Math.cos(-rad) * tw, y: sy + Math.sin(-rad) * tw }, thickness: Math.max(0.5, size / 18), color: opt.color, opacity: a });
      }
    }
    await new Promise((ok) => setTimeout(ok, 0));       // (the screen kept alive between slides)
  }
  if (!out.getPageCount()) throw new Error("There are no slides to show in it.");
  return out.save();
}
