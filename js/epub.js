// RossDraft 1.5: EPUB e-books, opened to read (a read-only project: its chapters in the list, each on the page with
// its headings, italics, lists, tables, pictures and notes) and made into a project to edit (File ▸ Export
// Project…: a Ross Writer project, readable folders or a Scrivener project, from export.js).
//
// An EPUB is a zip: META-INF/container.xml names the package (.opf: the title and author, every file, the reading
// order or "spine"), the contents list (EPUB 3 nav.xhtml, or EPUB 2 toc.ncx) and the chapters (XHTML). Each file
// of the spine is an entry, titled from the contents list (or its first heading), nested as the contents nest; a
// chapter divided by second-level headings has them as its scenes. Notes linked from the text (epub:type
// noteref/footnote/endnote, or the common "#fn1" patterns) become the page's footnote and endnote marks.

import { ProjectStore, PNote } from "./project.js?v=1.10.1";
import * as md from "./md.js?v=1.10.1";
import * as wordio from "./wordio.js?v=1.10.1";

const dec = new TextDecoder();
const BLOCK = new Set(["p", "div", "section", "article", "header", "footer", "main", "figure", "figcaption", "aside", "nav",
  "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "table", "hr", "dl", "dt", "dd", "body", "center", "address"]);
const NOTE_TYPES = /\b(footnote|endnote|rearnote|note)\b/;
const NOTE_ID = /^(fn|ftn|note|footnote|endnote|en|n)[-_:.]?\d+/i;

function resolve(base, href) {
  if (!href) return "";
  const [path] = href.split("#");
  if (!path) return base;
  if (/^[a-z]+:/i.test(path)) return path;
  const parts = base.split("/").slice(0, -1);
  for (const p of decodeURIComponent(path).split("/")) {
    if (p === "..") parts.pop();
    else if (p && p !== ".") parts.push(p);
  }
  return parts.join("/");
}
const typeOf = (el) => (el.getAttribute && (el.getAttribute("epub:type") || el.getAttributeNS("http://www.idpf.org/2007/ops", "type") || el.getAttribute("role") || "")) || "";
const local = (el) => (el.localName || el.nodeName || "").toLowerCase();
function parseXml(text) {
  let doc = new DOMParser().parseFromString(text, "application/xhtml+xml");
  if (doc.getElementsByTagName("parsererror").length) doc = new DOMParser().parseFromString(text, "text/html");
  return doc;
}
const clean = (s) => s.replace(/[\s ]+/g, " ");

// ------------------------------------------------------------------ the book
export async function readEpub(bytes) {
  const files = new Map();
  let damaged = false;
  for (const [name, got] of await wordio.unzip(bytes)) {
    if (name.endsWith("/")) continue;
    try { files.set(name, await got()); } catch (e) { damaged = true; /* a damaged file: left out */ }
  }
  const get = (p) => files.get(p) || files.get(decodeURIComponent(p)) || null;
  const text = (p) => { const b = get(p); return b ? dec.decode(b) : null; };
  const cont = text("META-INF/container.xml");
  if (!cont) throw new Error("This isn't an EPUB (it has no META-INF/container.xml).");
  const rootfile = new DOMParser().parseFromString(cont, "application/xml").getElementsByTagName("rootfile")[0];
  const opfPath = rootfile && rootfile.getAttribute("full-path");
  const opfText = opfPath && text(opfPath);
  if (!opfText) throw new Error("The e-book's package (.opf) is missing.");
  const opf = new DOMParser().parseFromString(opfText, "application/xml");
  const meta = (tag) => { const e = opf.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", tag)[0]; return e ? e.textContent.trim() : ""; };
  const title = meta("title"), author = meta("creator"), language = meta("language");
  const manifest = new Map();
  let navPath = null, ncxPath = null;
  for (const it of opf.getElementsByTagName("item")) {
    const href = resolve(opfPath, it.getAttribute("href"));
    const mt = it.getAttribute("media-type") || "";
    manifest.set(it.getAttribute("id"), { href, mt });
    if ((it.getAttribute("properties") || "").split(/\s+/).includes("nav")) navPath = href;
    if (mt === "application/x-dtbncx+xml") ncxPath = href;
  }
  const spineEl = opf.getElementsByTagName("spine")[0];
  if (!ncxPath && spineEl && spineEl.getAttribute("toc") && manifest.get(spineEl.getAttribute("toc"))) ncxPath = manifest.get(spineEl.getAttribute("toc")).href;
  const spine = [...opf.getElementsByTagName("itemref")].map((r) => manifest.get(r.getAttribute("idref")))
    .filter((m) => m && /x?html/.test(m.mt) && m.href !== navPath);
  // the contents list: [{ file, label, depth }]
  const toc = [];
  if (navPath && text(navPath)) {
    const nav = parseXml(text(navPath));
    const navs = [...nav.getElementsByTagName("nav")];
    const tocNav = navs.find((n) => /\btoc\b/.test(typeOf(n))) || navs[0];
    const walk = (ol, depth) => {
      for (const li of [...(ol ? ol.children : [])].filter((c) => local(c) === "li")) {
        const a = [...li.children].find((c) => local(c) === "a" || local(c) === "span");
        if (a) toc.push({ file: resolve(navPath, a.getAttribute("href") || ""), anchor: (a.getAttribute("href") || "").split("#")[1] || "", label: clean(a.textContent).trim(), depth });
        const sub = [...li.children].find((c) => local(c) === "ol" || local(c) === "ul");
        if (sub) walk(sub, depth + 1);
      }
    };
    if (tocNav) walk([...tocNav.children].find((c) => local(c) === "ol" || local(c) === "ul"), 0);
  }
  if (!toc.length && ncxPath && text(ncxPath)) {
    const ncx = new DOMParser().parseFromString(text(ncxPath), "application/xml");
    const walk = (parent, depth) => {
      for (const np of [...parent.children].filter((c) => local(c) === "navpoint")) {
        const lab = np.getElementsByTagName("text")[0], src = np.getElementsByTagName("content")[0];
        if (src) toc.push({ file: resolve(ncxPath, src.getAttribute("src") || ""), anchor: (src.getAttribute("src") || "").split("#")[1] || "", label: lab ? clean(lab.textContent).trim() : "", depth });
        walk(np, depth + 1);
      }
    };
    const map = ncx.getElementsByTagName("navMap")[0];
    if (map) walk(map, 0);
  }
  // every chapter's document, and the notes in them (id -> words, footnote or endnote)
  const docs = new Map(), xmlOk = new Set(), heads = new Map();
  for (const s of spine) {
    const t = text(s.href);
    if (t == null) continue;
    const d = parseXml(t);
    docs.set(s.href, d);
    // (1.27.0) saved back only as it was read: well-formed XHTML (what an EPUB's chapters are)
    if (d.contentType === "application/xhtml+xml") xmlOk.add(s.href);
    heads.set(s.href, (/^\s*(<\?xml[^>]*\?>)/.exec(t) || [])[1] || "");
  }
  const notes = new Map();      // "file#id" -> { el, kind, words }
  const noteEl = (el) => NOTE_TYPES.test(typeOf(el)) && !/noteref/.test(typeOf(el));
  for (const [file, doc] of docs) {
    for (const el of doc.querySelectorAll("[id]")) {
      const t = typeOf(el);
      if (noteEl(el) || (NOTE_ID.test(el.getAttribute("id")) && /^(aside|li|div|p|section|dd)$/.test(local(el)) && !/noteref/.test(t))) {
        const kind = /endnote|rearnote/.test(t) ? "e" : /footnote/.test(t) ? "f" : null;
        // its words, without the number linking back
        const c = el.cloneNode(true);
        for (const a of c.querySelectorAll("a[href]")) if (/^\s*(\[?(\d+|[ivxlcdm]+)\]?|[↩↑^*†‡]|back)\s*\.?\s*$/i.test(a.textContent)) a.remove();
        const words = [...c.querySelectorAll("p")].length > 1 ? [...c.querySelectorAll("p")].map((p) => clean(p.textContent).trim()).filter(Boolean).join("\n")
          : clean(c.textContent).trim().replace(/^(\[?\d+\]?[.)]?\s+)/, "").replace(/^[.):\]\s]+/, "");
        notes.set(file + "#" + el.getAttribute("id"), { el, kind, words });
      }
    }
  }
  // the pictures, kept by their place in the book
  const media = new Map();
  for (const [, m] of manifest) if (/^image\//.test(m.mt) && get(m.href)) media.set(m.href, new File([get(m.href)], m.href.split("/").pop(), { type: m.mt, lastModified: 1 }));

  // ---------------------------------------------------------------- a chapter's lines (as wordio's, for the page)
  // the notes' own paragraphs are not the text's (they're its notes, wherever they stand)
  const used = new Set([...notes.values()].map((n) => n.el));
  const refNodes = new Map();      // (1.27.0) file -> "f3" -> the note's own link in the text, kept as it is
  const linesOf = (file, doc) => {
    const out = [];
    const ownNotes = new Map();     // "f3" -> words
    const refs = new Map();
    refNodes.set(file, refs);
    let at = null;                  // (1.27.0) the element the next line comes from (null: one that can't be changed alone)
    let next = { f: 0, e: 0 };
    let cur = null;
    const flush = () => { if (cur && (cur.runs.length || cur.kind)) out.push(cur); cur = null; };
    const line = (kind = null, extra = {}) => { flush(); cur = Object.assign({ kind, depth: 1, code: false, align: null, runs: [], el: at }, extra); return cur; };
    const add = (run) => {
      if (!cur) line();
      const last = cur.runs[cur.runs.length - 1];
      if (last && !last.img && !run.img && last.href === run.href && [...last.f].sort().join() === [...run.f].sort().join()) last.t += run.t;
      else cur.runs.push(run);
    };
    const noteRef = (a) => {
      const href = a.getAttribute("href") || "";
      if (!href.includes("#")) return null;
      const key = resolve(file, href) + "#" + href.split("#")[1];
      const n = notes.get(key);
      if (!n && !/noteref/.test(typeOf(a))) return null;
      const kind = n && n.kind ? n.kind : (resolve(file, href) === file ? "f" : "e");
      next[kind] += 1;
      const id = next[kind];
      ownNotes.set(kind + id, n ? n.words : "");
      if (n) used.add(n.el);
      refs.set(kind + id, a);
      return wordio.noteToken(kind, id);
    };
    const inline = (node, f, href) => {
      for (const c of node.childNodes) {
        if (c.nodeType === 3) { const t = c.data.replace(/[\s ]+/g, (m) => (m.includes(" ") ? " " : " ")); if (t) add({ t, f: new Set(f), href }); continue; }
        if (c.nodeType !== 1 || used.has(c)) continue;
        const tag = local(c);
        if (BLOCK.has(tag)) { block(c); continue; }
        if (tag === "br") { line(cur ? cur.kind : null, cur ? { depth: cur.depth, align: cur.align } : {}); continue; }
        if (tag === "img" || tag === "image") {
          const src = resolve(file, c.getAttribute("src") || c.getAttribute("xlink:href") || c.getAttributeNS("http://www.w3.org/1999/xlink", "href") || "");
          if (media.has(src)) add({ t: "", f: new Set(), img: src });
          continue;
        }
        if (tag === "script" || tag === "style") continue;
        if (tag === "a" || (tag === "sup" && c.querySelector && c.querySelector("a[href*='#']") && c.textContent.trim().length <= 4)) {
          const a = tag === "a" ? c : c.querySelector("a[href*='#']");
          const tok = noteRef(a);
          if (tok) { refs.set(tok.replace(/[\uE000\uE001]/g, ""), c); add({ t: tok, f: new Set(), href: null }); continue; }
          if (tag === "a") { const h = c.getAttribute("href") || ""; inline(c, f, /^(https?:|mailto:)/i.test(h) ? h : href); continue; }
        }
        const g = new Set(f);
        if (tag === "b" || tag === "strong") g.add("b");
        if (tag === "i" || tag === "em" || tag === "cite" || tag === "dfn" || tag === "var") g.add("i");
        if (tag === "u" || tag === "ins") g.add("u");
        if (tag === "s" || tag === "strike" || tag === "del") g.add("s");
        if (tag === "mark") g.add("h");
        const st = (c.getAttribute("style") || "").toLowerCase(), cl = (c.getAttribute("class") || "").toLowerCase();
        if (/font-style:\s*italic/.test(st) || /\b(italic|ital|emph)\b/.test(cl)) g.add("i");
        if (/font-weight:\s*(bold|[6-9]00)/.test(st) || /\bbold\b/.test(cl)) g.add("b");
        inline(c, g, href);
      }
    };
    let listDepth = 0;
    const block = (el) => {
      if (used.has(el)) return;
      const was = at;
      try { blockIn(el); } finally { at = was; }
    };
    const blockIn = (el) => {
      const tag = local(el);
      const t = typeOf(el);
      at = tag === "body" ? null : el;
      if (/\b(footnotes|endnotes|rearnotes)\b/.test(t) || /\b(footnotes|endnotes)\b/.test(el.getAttribute("class") || "")) return;     // a chapter's or the book's notes: taken as notes
      if (/^h[1-6]$/.test(tag)) { line("h" + tag[1]); inline(el, new Set(), null); flush(); return; }
      if (tag === "ul" || tag === "ol") {
        listDepth++;
        for (const li of [...el.children]) {
          if (local(li) !== "li") continue;
          at = [...li.children].some((c) => BLOCK.has(local(c))) ? null : li;
          line(tag, { depth: listDepth });
          inline(li, new Set(), null);
          flush();
        }
        listDepth--;
        return;
      }
      if (tag === "pre") { for (const ln of el.textContent.replace(/\n$/, "").split("\n")) { line(null, { code: true }); add({ t: ln, f: new Set(), href: null }); } flush(); return; }
      if (tag === "table") {
        const rows = [...el.querySelectorAll("tr")].map((tr) => [...tr.children].filter((c) => /^t[dh]$/.test(local(c))).map((c) => clean(c.textContent).trim().replace(/\|/g, "\\|")));
        if (!rows.length) return;
        const w = Math.max(...rows.map((r) => r.length));
        const row = (r) => "| " + Array.from({ length: w }, (_, k) => r[k] || "").join(" | ") + " |";
        [row(rows[0]), "| " + Array(w).fill("---").join(" | ") + " |", ...rows.slice(1).map(row)].forEach((s) => { line(null, { code: true }); add({ t: s, f: new Set(), href: null }); });
        flush();
        return;
      }
      if (tag === "hr") { line(null, { align: "center" }); add({ t: "* * *", f: new Set(), href: null }); flush(); return; }
      if (tag === "blockquote") { if ([...el.children].some((c) => BLOCK.has(local(c)))) at = null; const before = out.length; for (const c of [...el.childNodes]) { if (c.nodeType === 1 && BLOCK.has(local(c))) block(c); else { if (!cur || cur.kind !== "quote") line("quote"); if (c.nodeType === 3) add({ t: clean(c.data), f: new Set(), href: null }); else inline({ childNodes: [c] }, new Set(), null); } } flush(); for (let k = before; k < out.length; k++) if (!out[k].kind) out[k].kind = "quote"; return; }
      // a paragraph, or a box holding paragraphs
      const hasBlocks = [...el.children].some((c) => BLOCK.has(local(c)) && !used.has(c));
      if (hasBlocks) {
        at = null;
        for (const c of [...el.childNodes]) {
          if (c.nodeType === 1 && BLOCK.has(local(c))) { flush(); block(c); }
          else if (c.nodeType === 3 ? c.data.trim() : c.nodeType === 1 && !used.has(c)) { if (!cur) line(); inline({ childNodes: [c] }, new Set(), null); }
        }
        flush();
        return;
      }
      const st = (el.getAttribute("style") || "").toLowerCase(), cl = (el.getAttribute("class") || "").toLowerCase();
      const align = /text-align:\s*center/.test(st) || /\b(center|centre|centered|centred|scene|break|separator|ornament)\b/.test(cl) ? "center"
        : /text-align:\s*right/.test(st) || /\bright\b/.test(cl) ? "right" : null;
      line(null, { align });
      inline(el, new Set(), null);
      flush();
    };
    const body = doc.body || doc.getElementsByTagName("body")[0] || doc.documentElement;
    block(body);
    flush();
    // tidy: no runs of empty lines, none at the ends; spaces trimmed at the ends of paragraphs
    for (const ln of out) {
      if (ln.code) continue;
      if (ln.runs.length && !ln.runs[0].img) ln.runs[0].t = ln.runs[0].t.replace(/^\s+/, "");
      const l = ln.runs[ln.runs.length - 1];
      if (l && !l.img) l.t = l.t.replace(/\s+$/, "");
      ln.runs = ln.runs.filter((r) => r.img || r.t);
    }
    const kept = out.filter((ln) => ln.kind || ln.code || ln.runs.length);
    return { lines: kept, notes: ownNotes };
  };

  // ---------------------------------------------------------------- the entries
  const tocFor = new Map();
  for (const t of toc) if (!tocFor.has(t.file)) tocFor.set(t.file, t);
  const entries = [];
  let lastDepth = 0;
  for (const s of spine) {
    const doc = docs.get(s.href);
    if (!doc) continue;
    const got = linesOf(s.href, doc);
    const tc = tocFor.get(s.href);
    let ttl = tc && tc.label;
    const firstHead = got.lines.findIndex((ln) => ln.kind && ln.kind[0] === "h");
    const headText = firstHead >= 0 ? got.lines[firstHead].runs.map((r) => r.t || "").join("").replace(wordio.NOTE_RE, "").trim() : "";
    if (!ttl) ttl = headText || clean((doc.querySelector("title") || { textContent: "" }).textContent).trim() || `Section ${entries.length + 1}`;
    // the chapter's own heading is its title: not again on the page
    if (firstHead >= 0 && firstHead <= 2 && headText && headText.toLowerCase() === ttl.toLowerCase()) got.lines.splice(firstHead, 1);
    // nothing left (a page of notes only, a blank page): no entry
    if (!got.lines.some((ln) => ln.runs.some((r) => r.img || (r.t || "").replace(wordio.NOTE_RE, "").trim()))) continue;
    const depth = tc ? tc.depth : lastDepth;
    lastDepth = depth;
    // divided by second-level headings (as RossDraft's own e-books are): those its scenes
    const hs = got.lines.map((ln, k) => (ln.kind === "h2" ? k : -1)).filter((k) => k >= 0);
    let children = [];
    if ((hs.length >= 2 && hs[0] <= 3) || (hs.length === 1 && hs[0] === 0)) {
      const own = got.lines.slice(0, hs[0]);
      children = hs.map((h, i) => ({ title: got.lines[h].runs.map((r) => r.t || "").join("").replace(wordio.NOTE_RE, "").trim() || `Scene ${i + 1}`,
        lines: got.lines.slice(h + 1, i + 1 < hs.length ? hs[i + 1] : got.lines.length), depth: depth + 1, children: [], file: s.href }));
      got.lines = own;
    }
    entries.push({ title: ttl, lines: got.lines, notes: got.notes, depth, children, file: s.href });
  }
  // nested as the contents list nests them
  const roots = [], stack = [];
  for (const e of entries) {
    while (stack.length && stack[stack.length - 1].depth >= e.depth) stack.pop();
    (stack.length ? stack[stack.length - 1].children : roots).push(e);
    stack.push(e);
  }
  // the notes of a chapter divided into scenes: each scene keeps those it marks
  const share = (e) => { for (const c of e.children) { c.notes = new Map([...e.notes].filter(([k]) => c.lines.some((ln) => ln.runs.some((r) => (r.t || "").includes("" + k + ""))))); share(c); } };
  roots.forEach(share);
  return { title: title || "", author, language, roots, media, files, docs, xmlOk, heads, refNodes, damaged };
}

// ------------------------------------------------------------------ (1.27.0) an e-book's chapter changed and saved back
// As Ross Writer does: the book stays the book. Only the paragraphs you changed are rewritten, each keeping its
// own tag and class (so the book's own look); everything else in the book (its styles, pictures, contents, the
// other chapters, the paragraphs you didn't touch) is written back exactly as it was.
const XHTML = "http://www.w3.org/1999/xhtml";
const sigOf = (ln) => JSON.stringify([ln.kind || "", ln.code ? 1 : 0, ln.align || "", ln.kind === "ul" || ln.kind === "ol" ? ln.depth || 1 : 0,
  (ln.runs || []).map((r) => (r.img ? ["img", imgPath(r.img)] : [r.t || "", [...(r.f || [])].filter((x) => "biush".includes(x)).sort().join(""), r.href || ""])),
  ln.kind === "table" ? ln.table || [] : 0]);
function imgPath(img) {
  if (typeof img === "string") return img.replace(/^(media\/)?epub\//, "");
  const t = img && (img.target || img.src);
  if (Array.isArray(t)) return t[0] === "media" && t[1] === "epub" ? t.slice(2).join("/") : t.join("/");
  return String(t || "").replace(/^(media\/)?epub\//, "");
}
function relPath(from, to) {
  const a = from.split("/").slice(0, -1), b = to.split("/");
  let k = 0;
  while (k < a.length && k < b.length - 1 && a[k] === b[k]) k++;
  return [...Array(a.length - k).fill(".."), ...b.slice(k)].map(encodeURI).join("/");
}
// the alignment of the old lines and the new: [[oldIndex|-1, newIndex|-1]], in order (equal lines paired)
function align(a, b) {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e);
  const n = A.length, m = B.length;
  const ops = [];
  for (let k = 0; k < s; k++) ops.push([k, k]);
  if (n * m > 4e6) { for (let k = 0; k < n; k++) ops.push([s + k, -1]); for (let k = 0; k < m; k++) ops.push([-1, s + k]); }
  else {
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && A[i] === B[j]) { ops.push([s + i, s + j]); i++; j++; }
      else if (j < m && (i === n || L[i][j + 1] >= L[i + 1][j])) { ops.push([-1, s + j]); j++; }
      else { ops.push([s + i, -1]); i++; }
    }
  }
  for (let k = 0; k < e; k++) ops.push([a.length - e + k, b.length - e + k]);
  return ops;
}
class CantSave extends Error {}
// old: the chapter's lines as read (each with its element); neu: the lines now. Changes the document; gives the
// new lines, each with its element.
function patchLines(doc, file, old, neu, refs) {
  const ops = align(old.map(sigOf), neu.map(sigOf));
  const dirty = ops.map(([o, n]) => o < 0 || n < 0);
  // a changed line changes its whole element (lines from one paragraph split by line breaks, a table, a block of code)
  for (let again = true; again;) {
    again = false;
    const els = new Set(ops.filter((op, k) => dirty[k] && op[0] >= 0).map(([o]) => old[o].el));
    if (els.has(null) || els.has(undefined)) throw new CantSave("part of this chapter is laid out in a way this app can't change: change it in Ross Writer");
    ops.forEach(([o], k) => { if (!dirty[k] && o >= 0 && els.has(old[o].el)) { dirty[k] = true; again = true; } });
  }
  const out = neu.map((ln) => Object.assign({}, ln));
  let k = 0;
  while (k < ops.length) {
    if (!dirty[k]) { const [o, n] = ops[k]; out[n].el = old[o].el; k++; continue; }
    let e = k;
    while (e < ops.length && dirty[e]) e++;
    const hunk = ops.slice(k, e);
    const olds = [...new Set(hunk.filter(([o]) => o >= 0).map(([o]) => old[o].el))];
    const news = hunk.filter(([, n]) => n >= 0).map(([, n]) => n);
    const prev = ops.slice(0, k).reverse().find(([o]) => o >= 0), next = ops.slice(e).find(([o]) => o >= 0);
    // shaped as what it replaces; a new paragraph as the one after it (a chapter's first paragraph, often styled
    // differently, isn't copied), else the one before
    const tpl = olds[0] || (next && old[next[0]].el) || (prev && old[prev[0]].el) || null;
    const made = makeElements(doc, file, tpl, olds.length === 1 && hunk.filter(([o]) => o >= 0).length > 1, news.map((n) => neu[n]), refs);
    // where: in place of the old elements, else after the line before, else before the line after
    const body = doc.body || doc.getElementsByTagName("body")[0];
    let parent, before;
    if (olds.length) { parent = olds[0].parentNode; before = olds[0]; }
    else if (prev) { parent = old[prev[0]].el.parentNode; before = old[prev[0]].el.nextSibling; }
    else if (next) { parent = old[next[0]].el.parentNode; before = old[next[0]].el; }
    else { parent = body; before = null; }
    // a list item's neighbours: a line that isn't one goes beside the list, not in it
    const inList = parent && /^(ul|ol)$/.test(local(parent));
    for (const m of made) {
      let p = parent, b = before;
      if (inList && local(m.el) !== "li") { p = parent.parentNode; b = olds.length || prev ? parent.nextSibling : parent; }
      if (!inList && local(m.el) === "li") {
        const list = doc.createElementNS(XHTML, m.list);
        list.appendChild(m.el);
        p.insertBefore(list, b);
        continue;
      }
      p.insertBefore(m.el, b);
    }
    // ids kept (the contents and links lead to them)
    olds.forEach((el, i) => {
      const id = el.getAttribute && el.getAttribute("id");
      if (!id) return;
      const to = made[i] && made[i].el;
      if (to && !to.getAttribute("id")) to.setAttribute("id", id);
      else if (el.parentNode) { const a = doc.createElementNS(XHTML, "span"); a.setAttribute("id", id); el.parentNode.insertBefore(a, el); }
    });
    for (const el of olds) {
      const p = el.parentNode;
      if (!p) continue;
      p.removeChild(el);
      // a list left empty goes too
      if (/^(ul|ol)$/.test(local(p)) && ![...p.children].length && p.parentNode) p.parentNode.removeChild(p);
    }
    news.forEach((n, i) => { out[n].el = made.length === news.length ? made[i].el : made[0] ? made[0].el : null; });
    k = e;
  }
  return out;
}
// the new lines as elements, each shaped as the one it replaces (its tag and class: the book's own look)
function makeElements(doc, file, tpl, grouped, lines, refs) {
  const mk = (tag) => doc.createElementNS(XHTML, tag);
  const like = (tag) => {
    const el = mk(tag);
    if (tpl && local(tpl) === tag) for (const at of [...tpl.attributes]) if (at.name !== "id") el.setAttributeNS(at.namespaceURI, at.name, at.value);
    return el;
  };
  const fill = (el, runs) => {
    for (const r of runs || []) {
      if (r.img) {
        const p = imgPath(r.img);
        if (!p) continue;
        const im = mk("img");
        im.setAttribute("src", relPath(file, p));
        im.setAttribute("alt", "");
        el.appendChild(im);
        continue;
      }
      for (const piece of String(r.t || "").split(/([fe]-?\d+)/)) {
        if (!piece) continue;
        const m = /^([fe]-?\d+)$/.exec(piece);
        if (m) {
          const ref = refs && refs.get(m[1]);
          if (!ref) throw new CantSave("a new footnote can't be added to an e-book here: add it in Ross Writer");
          el.appendChild(ref.cloneNode(true));
          continue;
        }
        let node = doc.createTextNode(piece.split(md.OBJ || "￼").join(""));
        const f = r.f || new Set();
        const wrap = (tag) => { const w = mk(tag); w.appendChild(node); node = w; };
        if (f.has("h")) wrap("mark");
        if (f.has("s")) wrap("s");
        if (f.has("u")) wrap("u");
        if (f.has("i")) wrap("i");
        if (f.has("b")) wrap("b");
        if (r.href) { wrap("a"); node.setAttribute("href", r.href); }
        el.appendChild(node);
      }
    }
    return el;
  };
  const tt = tpl ? local(tpl) : "";
  // lines from one element (a poem's lines split by line breaks, a table, code): one element again
  if (tt === "pre" && lines.every((l) => l.code)) {
    const el = like("pre");
    el.appendChild(doc.createTextNode(lines.map((l) => (l.runs || []).map((r) => r.t || "").join("")).join("\n")));
    return [{ el }];
  }
  if (tt === "table" && lines.every((l) => l.code || l.kind === "table")) {
    const el = like("table");
    for (const l of lines) {
      const rows = l.kind === "table" ? l.table : [(l.runs || []).map((r) => r.t || "").join("").replace(/^\s*\|/, "").replace(/\|\s*$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"))];
      for (const row of rows) {
        if (row.every((c) => /^:?-{3,}:?$/.test(c))) continue;
        const tr = mk("tr");
        for (const c of row) { const td = mk("td"); td.appendChild(doc.createTextNode(c)); tr.appendChild(td); }
        el.appendChild(tr);
      }
    }
    return [{ el }];
  }
  if (grouped && lines.length && lines.every((l) => (l.kind || null) === (lines[0].kind || null) && !l.code) && !/^(ul|ol|table|pre|hr)$/.test(tt)) {
    const tag = /^h[1-6]$/.test(lines[0].kind || "") ? lines[0].kind : tt === "li" || /^h[1-6]$/.test(tt) ? "p" : tt || "p";
    const el = like(tag);
    lines.forEach((l, i) => { if (i) el.appendChild(mk("br")); fill(el, l.runs); });
    return [{ el }];
  }
  return lines.map((l) => {
    const kind = l.kind || "";
    let tag, list = null;
    if (/^h[1-6]$/.test(kind)) tag = kind;
    else if (kind === "ul" || kind === "ol") { tag = "li"; list = kind; }
    else if (l.code) tag = "pre";
    else tag = tt === "p" || tt === "div" ? tt : "p";
    if (l.kind === "table") {
      const el = mk("table");
      for (const row of l.table || []) { const tr = mk("tr"); for (const c of row) { const td = mk("td"); td.appendChild(doc.createTextNode(c)); tr.appendChild(td); } el.appendChild(tr); }
      return { el };
    }
    const el = like(tag);
    if (l.code) { el.appendChild(doc.createTextNode((l.runs || []).map((r) => r.t || "").join(""))); return { el }; }
    if (l.runs && l.runs.length === 1 && !l.runs[0].img && (l.runs[0].t || "") === "* * *" && l.align === "center" && tt === "hr") return { el: like("hr") };
    if (l.align && (!tpl || local(tpl) !== tag)) el.setAttribute("style", "text-align: " + l.align);
    if (kind === "quote") { const q = mk("blockquote"); fill(el, l.runs); q.appendChild(el); return { el: q }; }
    fill(el, l.runs);
    return { el, list };
  });
}
function serialize(doc, head) {
  let t = new XMLSerializer().serializeToString(doc);
  if (head && !/^\s*<\?xml/.test(t)) t = head + "\n" + t;
  return t;
}

// ------------------------------------------------------------------ an e-book opened to read and to edit
// (1.27.0) Its chapters are edited in place and saved into the book, as Ross Writer does; a chapter laid out in a
// way that can't be saved back stays read-only (and says why). Chapters are added, moved and renamed in Ross Writer.
const isEmptyLine = (ln) => !ln.kind && !ln.code && !(ln.runs || []).some((r) => r.img || (r.t || "").split(md.OBJ).join("").trim());
function bodyLines(text) {
  const lines = md.parse(text);
  const ti = lines.findIndex((ln) => ln.runs.some((r) => !r.img && r.t.split(md.OBJ).join("").trim()));
  const wl = wordio.fromNoteLines(ti >= 0 ? lines.slice(ti + 1) : lines);
  return wl.filter((ln) => !isEmptyLine(ln));
}
const STORED = /\.(jpe?g|png|gif|webp|mp3|mp4|m4a|ogg|woff2?|otf|ttf)$/i;
export class EpubStore extends ProjectStore {
  constructor(fileHandle) {
    super({ name: fileHandle.name }, fileHandle.name);
    this.fileHandle = fileHandle;
    this.isEpub = true;
    this.canWrite = true;
    this.readOnlyAll = ["an e-book: its chapters are added, moved and renamed in Ross Writer"];
    this.texts = new Map();
    this.changedFiles = new Set();
  }
  get label() { return this.bookTitle || this.fileName.replace(/\.epub$/i, ""); }

  async scan() {
    const f = await this.fileHandle.getFile();
    const book = await readEpub(new Uint8Array(await f.arrayBuffer()));
    this.book = book;
    this.bookTitle = book.title;
    this.author = book.author;
    this.modifiedAt = f.lastModified;
    for (const [path, file] of book.media) this.media.set("epub/" + path, file);
    let k = 0;
    const raws = (list) => list.map((e) => {
      const raw = { id: "e" + String(++k).padStart(4, "0"), title: e.title, flag: "", include: true, expanded: true };
      this.texts.set(raw.id, { lines: e.lines, notes: e.notes || new Map(), file: e.file });
      if (e.children.length) raw.children = raws(e.children);
      return raw;
    });
    this.data = { format: "epub", title: this.label, meta: {}, compile: { headings: true, scene_break: "* * *", chapter_page: true }, nodes: raws(book.roots) };
    const top = new PNote(null, null);
    const build = (parent, list) => { for (const raw of list) { const n = new PNote(parent, raw); parent.children.push(n); if (raw.children) build(n, raw.children); } };
    build(top, this.data.nodes);
    this.root = top;
    for (const n of this.all()) await this.load(n);
    return top;
  }
  async load(n) {
    const t = this.texts.get(n.raw.id) || { lines: [], notes: new Map() };
    n.fnotes = new Map(t.notes);
    // (1.10.0) its comments: the reader's own, kept beside the book (app.js: the book's marks)
    n.comments = this.commentsFor ? this.commentsFor(n) : undefined;
    n.modified = this.modifiedAt || 1;
    n.text = md.serialize([this.titleLine(n), ...wordio.toNoteLines(t.lines, (name) => ["media", "epub", name])], { dir: [] });
    // what can be saved back: each line of the page known as the element it came from
    n.readOnly = null;
    const why = !this.canWrite ? "an e-book opened to read only" : this.book.damaged ? "an e-book with a damaged file in it: read-only here" :
      !t.file || !this.book.xmlOk.has(t.file) ? "a chapter that isn't well-formed XHTML: read-only here (Ross Writer can save it)" : "";
    if (!why && !t.base) {
      const base = bodyLines(n.text), own = t.lines.filter((ln) => !isEmptyLine(ln));
      if (base.length === own.length) { base.forEach((ln, i) => { ln.el = own[i].el; }); t.base = base; }
    }
    if (why || !t.base) n.readOnly = [why || "a chapter laid out in a way that can't be saved back here: read-only here (Ross Writer can edit it)"];
    return n.text;
  }
  async peek(n) { return { modified: n.modified, text: n.text }; }
  async write(n, text) {
    if (n.readOnly) throw new Error(`“${n.title()}”: ${n.readOnly.join(", ")}.`);
    const t = this.texts.get(n.raw.id);
    const doc = this.book.docs.get(t.file), refs = this.book.refNodes.get(t.file) || new Map();
    const neu = bodyLines(text);
    // before anything is changed: what can't be saved into the book
    for (const ln of neu) for (const r of ln.runs || []) {
      for (const m of String(r.t || "").matchAll(/([fe]-?\d+)/g)) if (!refs.has(m[1])) throw new Error("A new footnote can't be added to an e-book here: add it in Ross Writer.");
      if (r.img && !this.media.has("epub/" + imgPath(r.img))) throw new Error("A new picture can't be added to an e-book here: add it in Ross Writer.");
    }
    let got;
    try { got = patchLines(doc, t.file, t.base, neu, refs); } catch (e) { throw new Error(e instanceof CantSave ? `“${n.title()}”: ${e.message}.` : (e && e.message) || String(e)); }
    t.base = got;
    t.lines = got;
    this.changedFiles.add(t.file);
    await this.saveBook();
    n.text = text;
    n.modified = this.modifiedAt;
    if (this.onWritten) { try { this.onWritten(n); } catch (e) { /* the marks: as they were */ } }
  }
  // the whole book written back: the chapters changed, everything else byte for byte as it was
  async saveBook() {
    if (this.keepOriginal && !this.keptOriginal) {
      this.keptOriginal = true;
      try { const f = await this.fileHandle.getFile(); await this.keepOriginal(this.fileName, new Uint8Array(await f.arrayBuffer())); } catch (e) { /* kept only if it could be */ }
    }
    const out = [];
    for (const [name, bytes] of this.book.files) {
      const data = this.changedFiles.has(name) ? serialize(this.book.docs.get(name), this.book.heads.get(name)) : bytes;
      out.push([name, data, name !== "mimetype" && !STORED.test(name)]);
    }
    const mt = out.findIndex(([name]) => name === "mimetype");
    if (mt > 0) out.unshift(out.splice(mt, 1)[0]);
    const blob = await wordio.zip(out);
    const w = await this.fileHandle.createWritable();
    await w.write(new Blob([blob], { type: "application/epub+zip" }));
    await w.close();
    for (const [name, data] of out) if (this.changedFiles.has(name)) this.book.files.set(name, typeof data === "string" ? new TextEncoder().encode(data) : data);
    this.changedFiles.clear();
    try { this.modifiedAt = (await this.fileHandle.getFile()).lastModified; } catch (e) { /* as it was */ }
  }
  async saveProject() { /* nothing: the book is saved as each chapter is */ }
  async newNote() { throw new Error(this.readOnlyAll[0]); }
  async addNote() { throw new Error(this.readOnlyAll[0]); }
  async rename() { return false; }
  async move() { return false; }
  async delete() { throw new Error(this.readOnlyAll[0]); }
  async sceneFile() { return null; }
  async findTemplate() { return null; }
  async pdfFile() { return null; }
  async keepConflict() {
    throw new Error(`“${this.fileName}” has changed somewhere else since you opened it. Your latest typing wasn't saved into it: copy what you need, then open it again.`);
  }
  async savePicture() { throw new Error("A new picture can't be added to an e-book here: add it in Ross Writer."); }
  compileTicked() { return true; }
}
