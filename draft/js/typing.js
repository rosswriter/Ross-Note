// RossDraft 1.18.0 (RW-Draft): predictive typing for the names and terms you use often, as in Ross Writer 8.15
// (predict.py). Learned from what you write (the document, or every entry of the project): a name (capitalised in the
// middle of sentences, or only ever at their start but unknown to the dictionary), a name of two or three words
// (Mother Annie), a word the dictionary doesn't know (platine), a long word you use often; each used at least twice.
// Ordinary words never. Your own list adds names before they're in the text; the never list takes words out.

export const MIN_PREFIX = 3;
const MIN_COUNT = 2, LONG = 8, LONG_COUNT = 3;
const COMMON = new Set(`
about above across after again against almost along already also although always among another anyone anything
around asked away back because become been before began behind being below beside besides better between beyond both
bring brought called came cannot could couldn didn does doesn doing done down during each either else enough even
ever every everyone everything except felt find first following found from gave give given going gone good great
hadn hasn have haven having hear heard held here herself himself hold however inside instead into itself just keep
kept knew know known last later least left less like little long look looked made make many maybe might mind more
most much must myself near need never next nothing now often once only other others otherwise ought ourselves
over perhaps place quite rather really right said same saw says second seemed seen seven several shall should
shouldn since small some someone something sometimes soon still such sure take taken tell than that their theirs
them themselves then there therefore these they thing things think this those though thought three through thus
today together told took toward towards turn turned under until upon used very want wanted wasn well went were
weren what whatever when where whether which while whole whom whose will wish with within without won't would
wouldn yes yesterday yet your yours yourself yourselves
monday tuesday wednesday thursday friday saturday sunday january february march april june july august september
october november december chapter part section`.split(/\s+/).filter(Boolean));
const WORD = /\p{L}(?:[\p{L}\p{M}’'\-]*\p{L})?/gu;
const isUpper = (c) => c !== c.toLowerCase() && c === c.toUpperCase();

function base(w) {
  for (const s of ["’s", "'s", "’", "'"]) if (w.endsWith(s) && w.length > s.length + 2) return w.slice(0, -s.length);
  return w;
}

export class Vocabulary {
  constructor() { this.words = new Map(); this.phrases = new Map(); this.counts = new Map(); }

  // texts: strings; ok(word): true when the dictionary knows it (or null: no dictionary)
  build(texts, ok, own = [], never = []) {
    const nev = new Set(never.map((n) => n.toLowerCase()));
    const counts = new Map(), caps = new Map(), lowers = new Map(), phrases = new Map();
    const inc = (m, k) => m.set(k, (m.get(k) || 0) + 1);
    for (const text of texts) {
      let prevEnd = 0, run = [];
      for (const m of text.matchAll(WORD)) {
        const w = base(m[0]);
        const gap = text.slice(prevEnd, m.index);
        const start = prevEnd === 0 || /[.!?:\n“"‘]\s*$/.test(gap) || /\n/.test(gap);
        prevEnd = m.index + m[0].length;
        inc(counts, w);
        if (isUpper(w[0])) { if (!start) inc(caps, w); } else inc(lowers, w.toLowerCase());
        if (isUpper(w[0]) && run.length && gap === " ") run.push(w); else run = isUpper(w[0]) ? [w] : [];
        if (run.length >= 2) {
          inc(phrases, run.slice(-2).join(" "));
          if (run.length >= 3) inc(phrases, run.slice(-3).join(" "));
        }
      }
    }
    const words = new Map();
    const add = (form, score) => {
      const k = form.toLowerCase();
      if (nev.has(k) || form.length <= MIN_PREFIX) return;
      if (!words.has(k) || words.get(k)[1] < score) words.set(k, [form, score]);
    };
    for (const [w, n] of counts) {
      const low = w.toLowerCase();
      if (COMMON.has(low) || w.length <= MIN_PREFIX || n < MIN_COUNT) continue;
      if (isUpper(w[0])) {
        const c = caps.get(w) || 0, l = lowers.get(low) || 0;
        if ((c >= 1 && c >= l) || (!l && w !== w.toUpperCase() && ok && !ok(w))) add(w, n * 3);
        continue;
      }
      if (w === w.toUpperCase()) continue;
      const unknown = ok && !ok(w);
      if (unknown || (w.length >= LONG && n >= LONG_COUNT)) add(w, n * (unknown ? 2 : 1));
    }
    const ph = new Map();
    for (const [p, n] of phrases) {
      const first = p.split(" ")[0].toLowerCase();
      if (n >= MIN_COUNT && !COMMON.has(first) && !nev.has(first) && !nev.has(p.toLowerCase())) {
        if (!ph.has(first)) ph.set(first, []);
        ph.get(first).push([p, n]);
      }
    }
    // a name of two or three words, used twice: its first word is offered (then the whole name), even when it's only
    // ever at a sentence's start and the dictionary knows it (Mother Annie)
    for (const [first, list] of ph) {
      const best = list.reduce((a, b) => (b[1] > a[1] ? b : a));
      const f = best[0].split(" ")[0];
      if (!words.has(first)) add(f, best[1] * 3);
    }
    const BIG = 1e6;
    for (const raw of own) {
      const w = raw.trim();
      if (!w) continue;
      const first = w.split(" ")[0];
      if (w.includes(" ")) {
        if (!ph.has(first.toLowerCase())) ph.set(first.toLowerCase(), []);
        ph.get(first.toLowerCase()).push([w, BIG]);
      }
      add(first, BIG);
    }
    this.words = words;
    this.phrases = ph;
    this.counts = new Map();
    for (const [w, n] of counts) this.counts.set(w.toLowerCase(), (this.counts.get(w.toLowerCase()) || 0) + n);
    for (const raw of own) if (raw.trim()) this.counts.set(raw.trim().split(" ")[0].toLowerCase(), BIG);
    return this;
  }

  // the rest of the best candidate for what's been typed, or ""
  suggest(prefix) {
    if (!prefix || prefix.length < MIN_PREFIX) return "";
    const lp = prefix.toLowerCase();
    let best = null;
    for (const [k, [form, score]] of this.words) {
      if (!k.startsWith(lp) || k.length <= lp.length) continue;
      if (isUpper(form[0]) && !isUpper(prefix[0])) continue;          // a name wants its capital
      if (!best || score > best[0] || (score === best[0] && form.length < best[1].length)) best = [score, form];
    }
    if (!best) return "";
    let form = best[1];
    const ps = (this.phrases.get(form.toLowerCase()) || []).slice().sort((a, b) => b[1] - a[1]);
    if (ps.length && (ps[0][1] >= 1e6 || ps[0][1] * 2 >= (this.counts.get(form.toLowerCase()) || 0))) form = ps[0][0];
    let rest = form.slice(prefix.length);
    if (prefix.length > 1 && prefix === prefix.toUpperCase()) rest = rest.toUpperCase();
    return rest;
  }
}

// the word being typed before the caret (letters only), when the caret is at its end; "" otherwise
export function prefixOf(before, after) {
  if (after && /[\p{L}\p{N}’'\-]/u.test(after[0])) return "";
  const m = before.match(/\p{L}(?:[\p{L}’'\-]*\p{L})?$/u) || before.match(/\p{L}+$/u);
  return m ? m[0] : "";
}

// ------------------------------------------------------------------ quotes and brackets
export const PAIRS = { '"': ["“", "”"], "'": ["‘", "’"], "(": ["(", ")"], "[": ["[", "]"], "{": ["{", "}"] };
export const STRAIGHT = { '"': ['"', '"'], "'": ["'", "'"] };
export const CLOSERS = { ")": "(", "]": "[", "}": "{" };
