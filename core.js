// Pure logic: dates, plan, streak, spaced repetition, Quran data shaping.
// No DOM here, so it can be tested on its own.

export const pad = (n, w = 2) => String(n).padStart(w, '0');
export const dkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const pdate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (k, n) => { const d = pdate(k); d.setDate(d.getDate() + n); return dkey(d); };
export const diffDays = (a, b) => Math.round((pdate(b) - pdate(a)) / 864e5);
export const dow = k => pdate(k).getDay();

/* ---------- Quran data ---------- */

// SHA-256 of every ayah text joined by "\n", as served by api.alquran.cloud
// (edition quran-uthmani) on 12 Dec 2026. Used only to tell you if the source changes.
export const TEXT_FINGERPRINT = '876a00bbe35c23e48898ed0a111c9995bcf9574eeb55eefb6b641d55133772e3';

const stripMarks = s => s.normalize('NFC').replace(/\p{M}/gu, '');

// Turns the API response into a compact structure. The ayah text is never altered:
// the only changes are removing a byte-order mark (U+FEFF, not a letter) and
// showing the basmala that the source prefixes to ayah 1 as its own line.
export function buildQuran(json) {
  const src = json && json.data && json.data.surahs;
  if (!Array.isArray(src) || src.length !== 114) throw new Error('Unexpected response: expected 114 surahs.');
  const q = { v: 3, edition: json.data.edition && json.data.edition.identifier, fetchedAt: Date.now(),
    surahs: [], text: [], raw: [], page: [], juz: [], hq: [], sajda: [], surah: [], num: [], bas: {} };
  const clean = t => t.split(String.fromCharCode(0xFEFF)).join("");
  const basmala = clean(src[0].ayahs[0].text);
  const basSkel = stripMarks(basmala);
  for (const s of src) {
    q.surahs.push({ n: s.number, name: s.name, en: s.englishName, tr: s.englishNameTranslation,
      type: s.revelationType, start: q.text.length, count: s.ayahs.length });
    for (const a of s.ayahs) {
      const raw = clean(a.text);
      let text = raw;
      if (a.numberInSurah === 1 && s.number !== 1 && s.number !== 9) {
        const w = raw.split(' ');
        const head = w.slice(0, 4).join(' ');
        if (w.length > 4 && stripMarks(head) === basSkel) { q.bas[s.number] = head; text = w.slice(4).join(' '); }
      }
      if (a.number !== q.text.length + 1) throw new Error('Ayah numbering is not continuous.');
      q.raw.push(raw); q.text.push(text); q.page.push(a.page); q.juz.push(a.juz); q.hq.push(a.hizbQuarter);
      q.sajda.push(a.sajda ? 1 : 0); q.surah.push(s.number); q.num.push(a.numberInSurah);
    }
  }
  if (q.text.length !== 6236) throw new Error(`Expected 6236 ayat, got ${q.text.length}.`);
  indexQuran(q);
  if (q.pages !== 604) throw new Error(`Expected 604 pages, got ${q.pages}.`);
  return q;
}

export function indexQuran(q) {
  q.pageStart = {}; q.pageCount = {}; q.juzStart = {}; q.juzCount = {};
  for (let i = 0; i < q.text.length; i++) {
    const p = q.page[i], j = q.juz[i];
    if (!(p in q.pageStart)) { q.pageStart[p] = i; q.pageCount[p] = 0; }
    q.pageCount[p]++;
    if (!(j in q.juzStart)) { q.juzStart[j] = i; q.juzCount[j] = 0; }
    q.juzCount[j]++;
  }
  q.pages = Object.keys(q.pageStart).length;
  return q;
}

// Splits an ayah into words for the exercises. Pause marks and other signs that
// stand alone in the source are kept attached to the word they follow.
export function words(text) {
  const out = [];
  let lead = '';
  for (const t of text.split(' ')) {
    if (!t) continue;
    if (/\p{L}/u.test(t)) { out.push(lead + t); lead = ''; }
    else if (out.length) out[out.length - 1] += ' ' + t;
    else lead += t + ' ';
  }
  if (lead && out.length) out[0] = lead + out[0];
  if (!out.length && lead) out.push(lead.trim());
  return out;
}

// Learning order: from Al-Baqarah to An-Nas, then Al-Fatihah.
export function learnOrder(q) {
  const start = q.surahs[1].start, o = [];
  for (let i = start; i < q.text.length; i++) o.push(i);
  for (let i = 0; i < start; i++) o.push(i);
  return o;
}

export function pagesDone(q, cards) {
  let s = 0;
  for (const k in cards) s += 1 / q.pageCount[q.page[k]];
  return s;
}

/* ---------- Deadline plan ---------- */

export const PLAN = { start: '2026-12-13', end: '2027-05-10', reciteStart: '2027-05-11', reciteEnd: '2027-05-25',
  ramStart: '2027-02-08', ramEnd: '2027-03-09', restDow: 5, pages: 604, ramFactor: 1.5 };

export function weight(k, cfg) {
  if (k < cfg.start || k > cfg.end) return 0;
  if (dow(k) === cfg.restDow) return 0;
  return k >= cfg.ramStart && k <= cfg.ramEnd ? cfg.ramFactor : 1;
}
export function weightSum(a, b, cfg) {
  let s = 0;
  for (let k = a < cfg.start ? cfg.start : a; k <= b && k <= cfg.end; k = addDays(k, 1)) s += weight(k, cfg);
  return s;
}
export function studyDays(a, b, cfg) {
  let s = 0;
  for (let k = a < cfg.start ? cfg.start : a; k <= b && k <= cfg.end; k = addDays(k, 1)) if (weight(k, cfg) > 0) s++;
  return s;
}

// done: pages memorized now. dayStart: pages memorized when today began.
// anchor: {date, done} when the plan was first set (or last re-based).
export function planStatus({ today, done, dayStart, anchor, cfg }) {
  const total = cfg.pages;
  const phase = today < cfg.start ? 'before' : today <= cfg.end ? 'learn' : today <= cfg.reciteEnd ? 'recite' : 'after';
  const wToday = weight(today, cfg);
  const wRem = weightSum(today, cfg.end, cfg);
  const left = Math.max(0, total - dayStart);
  const target = wRem > 0 ? left * wToday / wRem : 0;
  const wAnchor = weightSum(anchor.date, cfg.end, cfg);
  const span = Math.max(0, total - anchor.done);
  const planned = wAnchor > 0 ? span * wToday / wAnchor : 0;
  const yesterday = addDays(today, -1);
  const expected = wAnchor > 0 && yesterday >= anchor.date
    ? anchor.done + span * weightSum(anchor.date, yesterday, cfg) / wAnchor : anchor.done;
  const delta = dayStart - (phase === 'recite' || phase === 'after' ? total : expected);
  const doneToday = Math.max(0, done - dayStart);
  return { phase, total, wToday, target, planned, catchUp: target - planned, expected, delta, doneToday,
    remainingToday: Math.max(0, target - doneToday), finished: wToday > 0 && doneToday >= target - 1e-6,
    daysLeft: studyDays(today, cfg.end, cfg), left: Math.max(0, total - done),
    dayNo: phase === 'learn' ? diffDays(cfg.start, today) + 1 : 0, dayCount: diffDays(cfg.start, cfg.end) + 1,
    rest: phase === 'learn' && wToday === 0, ramadan: today >= cfg.ramStart && today <= cfg.ramEnd };
}

// Final recitation: 30 juz over the days from reciteStart to reciteEnd.
export function reciteDay(today, cfg) {
  if (today < cfg.reciteStart || today > cfg.reciteEnd) return null;
  const n = diffDays(cfg.reciteStart, cfg.reciteEnd) + 1, i = diffDays(cfg.reciteStart, today);
  const from = Math.floor(i * 30 / n) + 1, to = Math.floor((i + 1) * 30 / n);
  const juz = []; for (let j = from; j <= to; j++) juz.push(j);
  return { day: i + 1, days: n, juz };
}

/* ---------- Streak ---------- */

export const isActive = d => !!d && ((d.n || 0) + (d.r || 0) + (d.t || 0)) > 0;

export function freezesUsed(days, month) {
  let c = 0; for (const k in days) if (days[k].fz && k.startsWith(month)) c++; return c;
}

// Covers missed days with freezes (2 per calendar month). If the gap cannot be
// fully covered, no freeze is spent and the streak restarts.
export function reconcileFreezes(days, today, perMonth = 2) {
  const keys = Object.keys(days).filter(k => k < today && (isActive(days[k]) || days[k].fz)).sort();
  if (!keys.length) return { frozen: [], broken: false };
  const gap = [];
  for (let k = addDays(keys[keys.length - 1], 1); k < today; k = addDays(k, 1)) gap.push(k);
  if (!gap.length) return { frozen: [], broken: false };
  const used = {};
  for (const k of gap) {
    const m = k.slice(0, 7);
    if (!(m in used)) used[m] = freezesUsed(days, m);
    if (used[m] >= perMonth) return { frozen: [], broken: true };
    used[m]++;
  }
  for (const k of gap) days[k] = { ...(days[k] || {}), fz: 1 };
  return { frozen: gap, broken: false };
}

export function streak(days, today) {
  let k = today, n = 0;
  if (!isActive(days[k])) k = addDays(k, -1);
  for (let guard = 0; guard < 5000; guard++) {
    const d = days[k];
    if (isActive(d)) n++; else if (!(d && d.fz)) break;
    k = addDays(k, -1);
  }
  const ever = Object.keys(days).some(x => isActive(days[x]));
  return { n, activeToday: isActive(days[today]), broken: n === 0 && ever };
}

/* ---------- Spaced repetition ---------- */

export const MAX_INTERVAL = 40;

export function rate(card, rating, today) {
  const c = card || { i: 0, e: 2.5, l: 0, v: 0, t: today };
  const o = { ...c };
  if (rating === 'solid') { o.i = c.i < 1 ? 1 : c.i < 2 ? 3 : Math.round(c.i * c.e); o.e = Math.min(2.8, c.e + 0.05); }
  else if (rating === 'shaky') { o.i = Math.max(1, Math.round(c.i * 0.4)); o.e = Math.max(1.5, c.e - 0.15); }
  else { o.i = 1; o.e = Math.max(1.3, c.e - 0.25); o.l = (c.l || 0) + 1; }
  o.i = Math.min(MAX_INTERVAL, o.i);
  o.e = Math.round(o.e * 100) / 100;
  o.d = addDays(today, o.i); o.r = rating; o.v = (c.v || 0) + 1;
  return o;
}

// 0 not started, 1 new or weak, 2 settling, 3 good, 4 strong
export function strength(c, today) {
  if (!c) return 0;
  let s = c.r === 'forgot' || c.i < 3 ? 1 : c.i < 10 ? 2 : c.i < 21 ? 3 : 4;
  if (c.r === 'shaky' && s > 2) s = 2;
  if (c.d < today && diffDays(c.d, today) > Math.max(3, c.i)) s = Math.max(1, s - 1);
  return s;
}

export function dueList(cards, today, cap) {
  const due = [];
  for (const k in cards) if (cards[k].d <= today) due.push(+k);
  due.sort((a, b) => (cards[a].d < cards[b].d ? -1 : cards[a].d > cards[b].d ? 1 : a - b));
  const total = due.length;
  const pick = due.slice(0, Math.max(0, cap));
  pick.sort((a, b) => a - b);
  return { list: pick, total };
}

/* ---------- recitation matching (voice) ---------- */
// The phone hears plain spelling, so matching uses the plain-spelling edition
// (quran-simple-clean) from the same source. It is never shown; the page always
// shows the Uthmani text.

const ch = String.fromCharCode;
const TATWEEL = ch(0x640), DAGGER = ch(0x670), SMALL = [ch(0x6E5), ch(0x6E6)];
const FOLD = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ئ': 'ي', 'ؤ': 'و', 'ة': 'ه', 'ء': '' };
// Reduces a word to bare letters so spelling habits do not count as mistakes.
export function arNorm(w) {
  let o = '';
  for (const c of w.normalize('NFC')) {
    if (c === TATWEEL || SMALL.includes(c) || !/\p{L}/u.test(c)) continue;
    o += c in FOLD ? FOLD[c] : c;
  }
  return o;
}
const uthNorm = w => arNorm(w.split(DAGGER).join('ا'));

export function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (x, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
export function sameWord(a, b) {
  if (a === b) return true;
  const L = Math.max(a.length, b.length), S = Math.min(a.length, b.length);
  if (S < 3) return false;
  const d = lev(a, b);
  return d <= (S >= 6 ? 2 : S >= 4 ? 1 : 0);
}

export function buildSimple(json) {
  const src = json && json.data && json.data.surahs;
  if (!Array.isArray(src) || src.length !== 114) throw new Error('Unexpected response: expected 114 surahs.');
  const text = [];
  for (const s of src) for (const a of s.ayahs) text.push(a.text.split(ch(0xFEFF)).join(''));
  if (text.length !== 6236) throw new Error(`Expected 6236 ayat, got ${text.length}.`);
  return { v: 1, edition: json.data.edition && json.data.edition.identifier, text };
}

// Surahs that open with separate letters. They are recited by letter name, which
// phones write in many ways, so those words are matched leniently.
const LETTER_SURAHS = [2, 3, 7, 10, 11, 12, 13, 14, 15, 19, 20, 26, 27, 28, 29, 30, 31, 32, 36, 38, 40, 41, 42, 43, 44, 45, 46, 50, 68];
export const opensWithLetters = (surah, num) => (num === 1 && LETTER_SURAHS.includes(surah)) || (surah === 42 && num === 2);
const LETTER_NAME = { 'ا': 'الف', 'ل': 'لام', 'م': 'ميم', 'ص': 'صاد', 'ر': 'را', 'ك': 'كاف', 'ه': 'ها', 'ي': 'يا', 'ع': 'عين', 'ط': 'طا', 'س': 'سين', 'ح': 'حا', 'ق': 'قاف', 'ن': 'نون' };

// For one ayah: the plain words to listen for, each tied to the Uthmani word it belongs to.
// uth: Uthmani ayah text as shown (basmala already removed); simple: plain text of the same ayah.
export function matchPlan(uth, simple, o = {}) {
  const uw = words(uth).map(uthNorm);
  let sw = simple.split(' ').map(arNorm).filter(Boolean);
  if (o.dropBasmala) sw = sw.slice(4);
  const m = uw.length, n = sw.length, INF = 1e9;
  const cost = (a, b) => lev(a, b) / Math.max(a.length, b.length, 1);
  const D = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(INF)), B = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(null));
  D[0][0] = 0;
  const STEPS = [[1, 1], [1, 2], [2, 1], [1, 3], [3, 1], [1, 0], [0, 1]];
  for (let i = 0; i <= m; i++) for (let j = 0; j <= n; j++) {
    if (D[i][j] >= INF) continue;
    for (const [a, b] of STEPS) {
      if (i + a > m || j + b > n) continue;
      const c = !a || !b ? 1.5 : cost(uw.slice(i, i + a).join(''), sw.slice(j, j + b).join('')) + (a + b > 2 ? 0.05 : 0);
      if (D[i][j] + c < D[i + a][j + b]) { D[i + a][j + b] = D[i][j] + c; B[i + a][j + b] = [a, b]; }
    }
  }
  const toks = new Array(n);
  for (let i = m, j = n; i > 0 || j > 0;) {
    const [a, b] = B[i][j];
    for (let k = 0; k < b; k++) toks[j - 1 - k] = { k: sw[j - 1 - k], a: Math.max(0, Math.min(m - 1, i - a)), b: Math.max(0, i - 1) };
    i -= a; j -= b;
  }
  let out = toks.map(t => ({ k: t.k, a: t.a, b: Math.max(t.a, t.b) }));
  if (o.letters && out.length) {
    const first = out[0];
    const names = [...first.k].map(c => ({ k: LETTER_NAME[c] || c, a: first.a, b: first.b, soft: true }));
    names[names.length - 1].g = names.length; names[names.length - 1].whole = first.k;
    out = [...names, ...out.slice(1)];
  }
  return { toks: out, words: m, cost: D[m][n] };
}

// Follows a recitation. toks: expected plain words (k, soft). heard: normalised words so far.
// Returns how far the reciter has got (pos) and, for each word before pos, 'ok', 'bad'
// (another word was said) or 'miss' (skipped). A trailing word that does not match yet
// is left pending, so a mistake is only counted once the reciter has moved past it.
export function follow(toks, heard) {
  const m = toks.length, n = heard.length, INS = 0.6;
  const skip = j => (toks[j].soft ? 0.2 : 1);
  const memo = new Map();
  const same = (a, b) => { const key = a + '|' + b; let v = memo.get(key); if (v === undefined) { v = sameWord(a, b); memo.set(key, v); } return v; };
  const W = m + 1, D = new Float64Array((n + 1) * W), B = new Uint8Array((n + 1) * W);
  for (let j = 1; j <= m; j++) { D[j] = D[j - 1] + skip(j - 1); B[j] = 2; }
  for (let i = 1; i <= n; i++) {
    D[i * W] = i <= 12 ? Math.min(INS * i, 1.5) : 1.5 + INS * (i - 12); B[i * W] = 1;   // words said before the passage (isti'adha, basmala) cost little
    for (let j = 1; j <= m; j++) {
      const e = toks[j - 1].k, hw = heard[i - 1];
      let best = D[(i - 1) * W + j] + INS, op = 1;                                    // extra word heard
      let c = D[i * W + j - 1] + skip(j - 1); if (c < best) { best = c; op = 2; }      // expected word skipped
      const eq = same(hw, e);
      c = D[(i - 1) * W + j - 1] + (eq ? 0 : toks[j - 1].soft ? 0.5 : 1); if (c <= best) { best = c; op = eq ? 3 : 4; }
      if (toks[j - 1].g && hw === toks[j - 1].whole) { c = D[(i - 1) * W + j - toks[j - 1].g]; if (c <= best) { best = c; op = 7; } }   // opening letters heard as one word
      if (i > 1 && heard[i - 2] + hw === e) { c = D[(i - 2) * W + j - 1]; if (c <= best) { best = c; op = 5; } }      // one word heard as two
      if (j > 1 && hw === toks[j - 2].k + e) { c = D[(i - 1) * W + j - 2]; if (c <= best) { best = c; op = 6; } }     // two words heard as one
      D[i * W + j] = best; B[i * W + j] = op;
    }
  }
  let end = 0;
  for (let j = 1; j <= m; j++) if (D[n * W + j] <= D[n * W + end] + 1e-9) end = j;
  const st = new Array(m).fill(null), real = new Uint8Array(m);
  for (let i = n, j = end; j > 0;) {
    const op = i === 0 ? 2 : B[i * W + j];
    if (op === 1) i--;
    else if (op === 2) { st[j - 1] = toks[j - 1].soft ? 'ok' : 'miss'; j--; }
    else if (op === 3) { st[j - 1] = 'ok'; real[j - 1] = 1; i--; j--; }
    else if (op === 4) { st[j - 1] = toks[j - 1].soft ? 'ok' : 'bad'; i--; j--; }
    else if (op === 5) { st[j - 1] = 'ok'; real[j - 1] = 1; i -= 2; j--; }
    else if (op === 6) { st[j - 1] = 'ok'; st[j - 2] = 'ok'; real[j - 1] = 1; i--; j -= 2; }
    else { const g = toks[j - 1].g; for (let k = 1; k <= g; k++) st[j - k] = 'ok'; real[j - 1] = 1; i--; j -= g; }
  }
  // Leave unconfirmed trailing words pending.
  let pos = end;
  while (pos > 0 && !real[pos - 1]) pos--;
  for (let j = pos; j < m; j++) st[j] = null;
  return { pos, st };
}
