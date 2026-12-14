import * as C from './core.js';
const { dkey, addDays, diffDays, pad } = C;

/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return e;
}
const IC = {
  home: 'M3 11l9-7 9 7v8a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', map: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  chart: 'M3 20h18M6 20v-8M12 20V5M18 20v-11', bookmark: 'M6 3h12v18l-6-4-6 4z', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5',
  play: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z', flame: 'M12 3c.6 3.2 4.5 4.6 4.5 9a4.5 4.5 0 0 1-9 0c0-1.7.7-2.8 1.7-3.8C10.4 7 11.6 5.3 12 3z',
  snow: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', stop: 'M7 7h10v10H7z', book: 'M4 5c3-1 5-1 8 1 3-2 5-2 8-1v14c-3-1-5-1-8 1-3-2-5-2-8-1zM12 6v14',
};
const icon = n => h('span', { html: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n]}"/></svg>`, style: 'display:contents' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fmt = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d).replace(/\.0+$/, '');
const plural = (n, w, pl) => `${n} ${n === 1 ? w : pl || w + 's'}`;
const arDigits = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const endMark = n => '۝' + arDigits(n);
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2800); }

function openSheet(...kids) {
  const s = $('#sheet'); s.replaceChildren(h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, kids));
  s.hidden = false; s.onclick = e => { if (e.target === s) closeSheet(); };
}
function closeSheet() { $('#sheet').hidden = true; $('#sheet').replaceChildren(); }
function overlay(el) { const o = $('#overlay'); o.replaceChildren(el); o.hidden = false; o.scrollTop = 0; }
function closeOverlay() { player.stop(); mic.stop(); $('#overlay').hidden = true; $('#overlay').replaceChildren(); render(); }

/* ================= storage ================= */
const idb = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => { const r = indexedDB.open('wird', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const tx = (mode, f) => open().then(db => new Promise((res, rej) => { const t = db.transaction('kv', mode); const q = f(t.objectStore('kv')); t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }));
  return { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)) };
})();

const DEFAULTS = () => ({ v: 2, cards: {}, days: {}, saved: [], labels: ['patience', 'worry', 'gratitude'], known: {}, anchor: null, ds: null,
  recite: {}, best: 0, lastTest: null, setup: false, kspread: 0,
  settings: { theme: 'system', reciter: 'husary', repeat: 3, mode: 'deadline', goalUnit: 'ayahs', goalN: 10, ramFactor: 1.5, reviewCap: 60, block: 5, prefetch: true, mic: true } });
let S = null, Q = null, TODAY = dkey(new Date()), ORDER = null, textVerified = null;

async function loadState() {
  let s = null;
  try { s = await idb.get('state'); } catch (e) { /* fall through */ }
  if (!s) { try { s = JSON.parse(localStorage.getItem('wird-state') || 'null'); } catch (e) { s = null; } }
  return migrate(s);
}
function migrate(s) {
  const d = DEFAULTS(); if (!s || typeof s !== 'object') return d;
  const out = { ...d, ...s, settings: { ...d.settings, ...(s.settings || {}) } };
  if ((s.v || 1) < 2) { out.settings.block = 5; out.v = 2; }   // passages became 5 ayat by request
  return out;
}
let saveT;
function save(now) {
  clearTimeout(saveT);
  const go = () => { idb.set('state', S).catch(() => { try { localStorage.setItem('wird-state', JSON.stringify(S)); } catch (e) { /* storage unavailable */ } }); };
  if (now) go(); else saveT = setTimeout(go, 250);
}

/* ================= Quran text ================= */
const TEXT_API = 'https://api.alquran.cloud/v1/quran/quran-uthmani';
async function loadQuran(onProgress) {
  let q = null;
  try { q = await idb.get('quran'); } catch (e) { q = null; }
  if (q && q.v === 3 && q.text && q.text.length === 6236) return q;
  const res = await fetch(TEXT_API);
  if (!res.ok) throw new Error('The text source answered ' + res.status + '.');
  let body;
  if (res.body && res.body.getReader) {
    const rd = res.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress && onProgress(got); }
    body = await new Blob(parts).text();
  } else body = await res.text();
  q = C.buildQuran(JSON.parse(body));
  try { await idb.set('quran', q); } catch (e) { /* works for this visit even if it cannot be stored */ }
  return q;
}
async function verifyText() {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(Q.raw.join('\n')));
    textVerified = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('') === C.TEXT_FINGERPRINT;
  } catch (e) { textVerified = null; }
}
const surahOf = i => Q.surahs[Q.surah[i] - 1];
const ref = i => `${surahOf(i).en} ${Q.surah[i]}:${Q.num[i]}`;
const where = i => `Page ${Q.page[i]} · Juz ${Q.juz[i]}`;
function qText(i, cls = '') { return h('div', { class: 'q ' + cls, lang: 'ar', dir: 'rtl' }, Q.text[i], ' ', h('span', { class: 'end' }, endMark(Q.num[i]))); }
function basmalaFor(i) { return Q.num[i] === 1 && Q.bas[Q.surah[i]] ? h('div', { class: 'basmala', lang: 'ar', dir: 'rtl' }, Q.bas[Q.surah[i]]) : null; }

/* ================= listening ================= */
// A plain-spelling copy of the same text, used only to compare with what the phone hears.
const SIMPLE_API = 'https://api.alquran.cloud/v1/quran/quran-simple-clean';
let SIMPLE = null, simpleP = null;
function loadSimple() {
  if (SIMPLE) return Promise.resolve(SIMPLE);
  if (!simpleP) {
    simpleP = (async () => {
      let x = null; try { x = await idb.get('simple'); } catch (e) { x = null; }
      if (!(x && x.v === 1 && x.text && x.text.length === 6236)) {
        const res = await fetch(SIMPLE_API); if (!res.ok) throw new Error('The text source answered ' + res.status + '.');
        x = C.buildSimple(await res.json());
        try { await idb.set('simple', x); } catch (e) { /* usable for this visit */ }
      }
      return (SIMPLE = x);
    })();
    simpleP.catch(() => { simpleP = null; });
  }
  return simpleP;
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const micWanted = () => !!SR && S.settings.mic !== false;
const canRecite = () => micWanted() && !!SIMPLE;
const heardWords = t => t.split(/\s+/).map(C.arNorm).filter(Boolean);
const MIC_ERR = {
  'not-allowed': 'The microphone is blocked. Allow it for this site in your browser settings, or use Reveal.',
  'service-not-allowed': 'This browser does not allow listening here. Use Reveal and check yourself.',
  'audio-capture': 'No microphone was found.',
  'language-not-supported': 'This phone has no Arabic speech recognition. Use Reveal and check yourself.',
  network: 'Listening needs an internet connection on this phone. Use Reveal while offline.',
  stopped: 'Listening stopped. Tap the mic to try again, or use Reveal.',
  unsupported: 'This browser cannot listen. Use Reveal and check yourself.',
};
const mic = {
  rec: null, on: false, base: '', cur: '', cb: null, fails: 0,
  start(cb) { this.stop(); player.stop(); this.cb = cb; this.on = true; this.base = ''; this.cur = ''; this.fails = 0; this.go(); },
  go() {
    let r; try { r = new SR(); } catch (e) { return this.fail('unsupported'); }
    this.rec = r; r.lang = 'ar-SA'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    const t0 = Date.now(); let got = false;
    r.onstart = () => { if (this.rec === r && this.cb) this.cb({ state: 'on' }); };
    r.onresult = e => {
      if (this.rec !== r) return; got = true;
      // Phones report results differently: some repeat everything said so far in each
      // result, others give separate pieces. Keep whichever reading does not repeat.
      let acc = '';
      for (let k = 0; k < e.results.length; k++) {
        const t = (e.results[k][0].transcript || '').trim(); if (!t) continue;
        acc = acc && heardWords(t).join(' ').startsWith(heardWords(acc).join(' ')) ? t : (acc + ' ' + t).trim();
      }
      this.cur = acc; this.cb && this.cb({ text: (this.base + ' ' + acc).trim() });
    };
    r.onerror = e => { if (this.rec === r && MIC_ERR[e.error] && e.error !== 'stopped' && e.error !== 'unsupported') this.fail(e.error); };
    r.onend = () => {
      if (this.rec !== r || !this.on) return;
      this.base = (this.base + ' ' + this.cur).trim(); this.cur = '';
      if (!got && Date.now() - t0 < 1500) { if (++this.fails >= 3) return this.fail('stopped'); } else this.fails = 0;
      setTimeout(() => { if (this.on && this.rec === r) this.go(); }, 250);
    };
    try { r.start(); } catch (e) { this.fail('unsupported'); }
  },
  fail(code) { const cb = this.cb; this.stop(); cb && cb({ error: code }); },
  stop() {
    const was = this.on, cb = this.cb; this.on = false; this.cb = null; const r = this.rec; this.rec = null;
    if (r) { r.onresult = r.onerror = r.onend = r.onstart = null; try { r.abort(); } catch (e) { /* already stopped */ } }
    if (was && cb) cb({ state: 'off' });
  },
};

/* ================= audio ================= */
const RECITERS = { husary: { name: 'Mahmoud Khalil Al-Husary', dir: 'Husary_64kbps' }, muallim: { name: 'Al-Husary, Muallim (slow, for learners)', dir: 'Husary_Muallim_128kbps' } };
const AUDIO_CACHE = 'wird-audio-v1';
const audioUrl = i => `https://everyayah.com/data/${(RECITERS[S.settings.reciter] || RECITERS.husary).dir}/${pad(Q.surah[i], 3)}${pad(Q.num[i], 3)}.mp3`;
async function audioResponse(i) {
  const url = audioUrl(i); let cache = null;
  try { cache = await caches.open(AUDIO_CACHE); } catch (e) { cache = null; }
  let r = cache && await cache.match(url);
  if (!r) { r = await fetch(url, { mode: 'cors' }); if (!r.ok) throw new Error('audio ' + r.status); if (cache) cache.put(url, r.clone()).catch(() => {}); }
  return r;
}
const player = {
  el: new Audio(), token: 0, blob: null, btn: null, wake: null,
  async play(ids, times, onCount, btn, onAyah) {
    ids = [].concat(ids); this.stop(); const tk = ++this.token; this.btn = btn; this.onAyah = onAyah; setBtn(btn, true);
    if (ids.length > 1) ids.forEach(i => audioResponse(i).catch(() => {}));
    try {
      for (let n = 0; n < times; n++) {
        for (const i of ids) {
          let src, isBlob = true;
          try { const r = await audioResponse(i); src = URL.createObjectURL(await r.blob()); }
          catch (e) { if (!navigator.onLine) throw e; src = audioUrl(i); isBlob = false; }
          if (tk !== this.token) { if (isBlob) URL.revokeObjectURL(src); return; }
          if (this.blob) URL.revokeObjectURL(this.blob); this.blob = isBlob ? src : null;
          onAyah && onAyah(i);
          this.el.src = src; await this.el.play();
          await new Promise((res, rej) => { this.el.onended = res; this.el.onerror = () => rej(new Error('audio')); this.wake = res; });
          if (tk !== this.token) return;
        }
        onAyah && onAyah(null); onCount && onCount(n + 1);
        if (n < times - 1) await sleep(500);
        if (tk !== this.token) return;
      }
    } catch (e) { if (tk === this.token) toast(navigator.onLine ? 'This audio could not be played.' : 'This audio is not downloaded yet. Connect once to fetch it.'); }
    finally { if (tk === this.token) { setBtn(btn, false); this.btn = null; onAyah && onAyah(null); this.onAyah = null; } }
  },
  stop() { this.token++; try { this.el.pause(); } catch (e) { /* not started */ } if (this.wake) this.wake(); this.wake = null; if (this.blob) { URL.revokeObjectURL(this.blob); this.blob = null; } if (this.btn) setBtn(this.btn, false); this.btn = null; if (this.onAyah) this.onAyah(null); this.onAyah = null; },
};
function setBtn(b, playing) { if (!b) return; b.replaceChildren(icon(playing ? 'pause' : 'play')); b.setAttribute('aria-label', playing ? 'Stop' : 'Play'); b.dataset.playing = playing ? '1' : ''; }
function playBtn(i, opts = {}) {
  const b = h('button', { class: 'play' + (opts.small ? ' sm' : ''), type: 'button' });
  setBtn(b, false);
  b.onclick = () => { if (b.dataset.playing) player.stop(); else player.play(i, opts.times ? opts.times() : 1, opts.onCount, b, opts.onAyah); };
  return b;
}
let prefetching = false;
async function prefetch(list) {
  if (prefetching || !S.settings.prefetch || !navigator.onLine || !('caches' in window)) return;
  prefetching = true;
  try { for (const i of list) { if (!navigator.onLine) break; await audioResponse(i).catch(() => {}); } } finally { prefetching = false; }
}

/* ================= day, plan, goal ================= */
const cfg = () => ({ ...C.PLAN, ramFactor: S.settings.ramFactor });
const pagesNow = () => C.pagesDone(Q, S.cards);
const dayRec = () => (S.days[TODAY] = S.days[TODAY] || {});
let freezeNote = null;
function startDay() {
  TODAY = dkey(new Date());
  const r = C.reconcileFreezes(S.days, TODAY);
  if (r.frozen.length) freezeNote = r.frozen.length;
  const p = pagesNow();
  if (!S.anchor) S.anchor = { date: TODAY, done: p };
  if (!S.ds || S.ds.k !== TODAY) S.ds = { k: TODAY, done: p };
  save();
}
function reviewsLeft() { const cap = Math.max(0, S.settings.reviewCap - ((S.days[TODAY] || {}).r || 0)); return C.dueList(S.cards, TODAY, cap); }
function newQueue(maxCount, pageBudget) {
  const out = []; let acc = 0;
  for (const i of ORDER) {
    if (out.length >= maxCount || acc >= pageBudget - 1e-9) break;
    if (S.cards[i]) continue;
    out.push(i); acc += 1 / Q.pageCount[Q.page[i]];
  }
  return out;
}
function goal() {
  const pages = pagesNow(), d = S.days[TODAY] || {}, rl = reviewsLeft();
  const g = { pages, rl, mode: S.settings.mode, p: null, hasTarget: false, target: 0, done: 0, unit: 'pages', finished: false, budget: 0, rest: false };
  if (g.mode === 'deadline') {
    const p = g.p = C.planStatus({ today: TODAY, done: pages, dayStart: S.ds.done, anchor: S.anchor, cfg: cfg() });
    g.rest = p.rest;
    if (p.wToday > 0) { g.hasTarget = true; g.target = p.target; g.done = p.doneToday; g.finished = p.finished; g.budget = p.remainingToday; }
    else if (p.rest) g.finished = rl.list.length === 0 && (C.isActive(d) || !Object.keys(S.cards).length);
    else if (p.phase === 'recite') { const rd = C.reciteDay(TODAY, cfg()); g.finished = !!rd && rd.juz.every(j => S.recite[j]); }
  } else {
    g.hasTarget = true; g.unit = S.settings.goalUnit; g.target = S.settings.goalN;
    g.done = g.unit === 'ayahs' ? (d.n || 0) : pages - S.ds.done;
    g.finished = g.done >= g.target - 1e-6;
    g.budget = g.unit === 'pages' ? Math.max(0, g.target - g.done) : Infinity;
    g.countBudget = g.unit === 'ayahs' ? Math.max(0, g.target - g.done) : Infinity;
  }
  g.newToday = g.hasTarget && !g.finished ? newQueue(g.countBudget == null ? Infinity : g.countBudget, g.budget) : [];
  return g;
}
function markDay() {
  const g = goal(), d = dayRec();
  if (g.finished && C.isActive(d)) d.fin = 1;
  const st = C.streak(S.days, TODAY); if (st.n > S.best) S.best = st.n;
  save();
}
function setKnown(sn, on) {
  const s = Q.surahs[sn - 1], before = pagesNow(); let pages = 0, lastPage = -1;
  for (let i = s.start; i < s.start + s.count; i++) {
    if (on) {
      if (Q.page[i] !== lastPage) { pages++; lastPage = Q.page[i]; }
      if (!S.cards[i]) S.cards[i] = { i: 7, e: 2.5, l: 0, v: 0, r: '', t: TODAY, k: 1, d: addDays(TODAY, 1 + (S.kspread + pages) % 14) };
    } else if (S.cards[i] && S.cards[i].k) delete S.cards[i];
  }
  if (on) { S.kspread += pages; S.known[sn] = true; } else delete S.known[sn];
  const delta = pagesNow() - before;
  if (S.anchor) S.anchor.done = Math.max(0, S.anchor.done + delta);
  if (S.ds) S.ds.done = Math.max(0, S.ds.done + delta);
  save();
}

/* ================= session ================= */
const blockSize = () => S.settings.block || 10;
const REV_CHUNK = 30;
// Splits ayat into passages: consecutive ayat of one surah, at most `max` long.
function runs(list, max) {
  const out = []; let cur = [];
  for (const i of list) {
    const p = cur[cur.length - 1];
    if (cur.length && (i !== p + 1 || Q.surah[i] !== Q.surah[p] || cur.length >= max)) { out.push(cur); cur = []; }
    cur.push(i);
  }
  if (cur.length) out.push(cur);
  return out;
}
const nextBlock = () => runs(newQueue(blockSize(), Infinity), blockSize())[0] || [];
const refRange = ids => ids.length === 1 ? ref(ids[0]) : `${surahOf(ids[0]).en} ${Q.surah[ids[0]]}:${Q.num[ids[0]]}–${Q.num[ids[ids.length - 1]]}`;
const whereRange = ids => { const a = Q.page[ids[0]], b = Q.page[ids[ids.length - 1]]; return (a === b ? `Page ${a}` : `Pages ${a}–${b}`) + ` · Juz ${Q.juz[ids[0]]}`; };

// Renders a passage. o.hide(k) hides word k; o.onTap(i, span) makes each ayah tappable.
function passage(ids, o = {}) {
  const box = h('div', {}); const b = basmalaFor(ids[0]); if (b) box.append(b);
  const q = h('div', { class: 'q ' + (ids.length === 1 ? 'center' : ''), lang: 'ar', dir: 'rtl' }); let k = 0; box.spans = {};
  for (const i of ids) {
    const sp = h('span', { class: 'ay' + (o.onTap ? ' tap' : '') });
    if (o.hide || o.wcls) for (const w of C.words(Q.text[i])) {
      const hid = o.hide ? o.hide(k) : false, ws = h('span', { class: 'w' + (hid ? ' hide' : '') + (o.wcls && o.wcls[k] ? ' ' + o.wcls[k] : '') + (o.noPeek ? ' still' : '') }, w);
      if (hid && !o.noPeek) ws.onclick = () => { ws.classList.add('peek'); setTimeout(() => ws.classList.remove('peek'), 1600); };
      sp.append(ws, ' '); k++;
    } else sp.append(Q.text[i], ' ');
    sp.append(h('span', { class: 'end' }, endMark(Q.num[i])), ' ');
    if (o.onTap) { sp.tabIndex = 0; sp.setAttribute('role', 'button'); sp.onclick = () => o.onTap(i, sp); }
    box.spans[i] = sp; q.append(sp);
  }
  box.append(q); return box;
}
// After revealing, tap an ayah to mark it: once shaky, twice forgot, again to clear.
function markable(ids, marks, onChange, wcls) {
  const pas = passage(ids, { wcls, onTap: (i, sp) => {
    marks[i] = marks[i] === 'shaky' ? 'forgot' : marks[i] === 'forgot' ? undefined : 'shaky';
    sp.classList.toggle('m-shaky', marks[i] === 'shaky'); sp.classList.toggle('m-forgot', marks[i] === 'forgot'); onChange();
  } });
  for (const i of ids) if (marks[i]) pas.spans[i].classList.add('m-' + marks[i]);
  return pas;
}
function markDone(ids, marks, cb) {
  const btn = h('button', { class: 'btn wide', onclick: cb });
  const upd = () => { const s = ids.filter(i => marks[i] === 'shaky').length, f = ids.filter(i => marks[i] === 'forgot').length;
    btn.textContent = !s && !f ? 'All solid' : 'Done · ' + [s ? `${s} shaky` : '', f ? `${f} forgot` : ''].filter(Boolean).join(', '); };
  upd(); return { btn, upd, hint: h('p', { class: 'small muted', style: 'text-align:center' }, 'Tap an ayah to change its mark: once for shaky, twice for forgot, again to clear.') };
}

// The words to listen for across a passage, each tied to a shown word.
function recitePlan(ids) {
  const toks = [], wordAy = []; let off = 0;
  for (const i of ids) {
    const p = C.matchPlan(Q.text[i], SIMPLE.text[i], { dropBasmala: Q.num[i] === 1 && !!Q.bas[Q.surah[i]], letters: C.opensWithLetters(Q.surah[i], Q.num[i]) });
    for (const t of p.toks) toks.push({ ...t, a: t.a + off, b: t.b + off });
    for (let k = 0; k < p.words; k++) wordAy.push(i);
    off += p.words;
  }
  return { toks, wordAy, n: off };
}
// Recite with every word hidden. Words appear as the phone hears them; a word said
// differently or skipped is marked. onDone gets marks per ayah and classes per word.
function reciteBox(ids, onDone) {
  const plan = recitePlan(ids), bad = new Uint8Array(plan.n), peeked = new Set();
  let shown = 0, minTok = 0, heard = [], finished = false;
  const pas = passage(ids, { hide: () => true, noPeek: true }), wEls = [...pas.querySelectorAll('.w')];
  const status = h('div', { class: 'small muted', role: 'status' }, 'Tap the mic, then recite. Each word appears as you say it.');
  const heardEl = h('div', { class: 'heard', lang: 'ar', dir: 'rtl', 'aria-hidden': 'true' });
  const count = h('span', { class: 'num small muted' });
  const btn = h('button', { class: 'micbtn', type: 'button' });
  const peekBtn = h('button', { class: 'btn ghost', type: 'button' }, 'Peek');
  const setMic = on => { btn.replaceChildren(icon(on ? 'stop' : 'mic')); btn.classList.toggle('on', on); btn.setAttribute('aria-label', on ? 'Stop listening' : 'Start listening'); btn.setAttribute('aria-pressed', String(on)); };
  setMic(false);
  function paint() {
    let nb = 0;
    wEls.forEach((el, k) => {
      const open = k < shown;
      el.classList.toggle('hide', !open); el.classList.toggle('cur', k === shown && !finished);
      el.classList.toggle('r-bad', open && !!bad[k]); el.classList.toggle('r-hint', open && peeked.has(k) && !bad[k]);
      if (open && bad[k]) nb++;
    });
    count.textContent = `${shown} of ${plan.n} words` + (nb ? ` · ${plural(nb, 'mistake')}` : '');
    const cur = wEls[Math.min(shown, plan.n - 1)]; if (cur && shown > 0) cur.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function apply() {
    const r = C.follow(plan.toks, heard), pos = Math.max(r.pos, minTok);
    bad.fill(0);
    for (let j = 0; j < r.pos; j++) if (r.st[j] === 'bad' || r.st[j] === 'miss') for (let w = plan.toks[j].a; w <= plan.toks[j].b; w++) bad[w] = 1;
    shown = pos >= plan.toks.length ? plan.n : plan.toks[pos].a;
    paint();
    if (shown >= plan.n && !finished) { finished = true; mic.stop(); peekBtn.disabled = true; status.textContent = 'Complete.'; paint(); setTimeout(() => onDone(result()), 900); }
  }
  function result() {
    const marks = {}, wcls = {}, per = {};
    for (let k = 0; k < plan.n; k++) {
      const a = plan.wordAy[k], o = per[a] = per[a] || { n: 0, bad: 0, hint: 0, open: 0 };
      o.n++; if (k < shown) { o.open++; if (bad[k]) { o.bad++; wcls[k] = 'r-bad'; } else if (peeked.has(k)) { o.hint++; wcls[k] = 'r-hint'; } }
    }
    let mistakes = 0;
    for (const i of ids) { const o = per[i]; if (!o || o.open < o.n) continue; mistakes += o.bad;
      if (o.bad >= Math.max(2, Math.ceil(o.n / 4))) marks[i] = 'forgot'; else if (o.bad || o.hint) marks[i] = 'shaky'; }
    return { marks, wcls, mistakes, words: shown, total: plan.n, used: heard.length > 0 || peeked.size > 0 };
  }
  btn.onclick = () => {
    if (mic.on) { mic.stop(); return; }
    mic.start(ev => {
      if (ev.state === 'on') { setMic(true); status.textContent = 'Listening. Recite now.'; }
      else if (ev.state === 'off') { setMic(false); if (!finished && !status.dataset.err) status.textContent = 'Paused. Tap the mic to go on.'; }
      else if (ev.error) { setMic(false); status.dataset.err = '1'; status.textContent = MIC_ERR[ev.error] || MIC_ERR.stopped; }
      else if (ev.text != null) { delete status.dataset.err; heard = heardWords(ev.text); heardEl.textContent = ev.text.split(/\s+/).slice(-5).join(' '); apply(); }
    });
    setMic(true); delete status.dataset.err; status.textContent = 'Starting the microphone…';
  };
  peekBtn.onclick = () => {
    if (finished || shown >= plan.n) return;
    peeked.add(shown); const w = shown; let j = minTok; while (j < plan.toks.length && plan.toks[j].a <= w) j++;
    minTok = Math.max(minTok, j); apply();
  };
  paint();
  const el = h('div', { class: 'recite' }, pas, h('div', { class: 'microw' }, peekBtn, btn, count), status, heardEl);
  return { el, result };
}

function buildSession(extra) {
  const g = goal(), items = [];
  for (const ids of runs(g.rl.list.slice(0, REV_CHUNK), blockSize())) items.push({ type: 'review', ids });
  if (g.rl.list.length <= REV_CHUNK && (g.newToday.length || extra || !items.length)) { const b = nextBlock(); if (b.length) items.push({ type: 'learn', ids: b }); }
  return items;
}
function startSession(extra) {
  const items = buildSession(extra);
  if (!items.length) { toast('Everything is memorized and nothing is due. Alhamdulillah.'); return; }
  runSession({ items, idx: 0, newDone: [], rev: 0, kind: 'daily' });
}
function pickAyah(ids, cb) {
  if (ids.length === 1) return cb(ids[0]);
  openSheet(h('h2', {}, 'Save which ayah?'), h('div', { class: 'list' }, ids.map(i => h('button', { class: 'item', onclick: () => cb(i) }, h('div', { class: 'meta' }, h('span', {}, ref(i))),
    h('div', { class: 'q sm', lang: 'ar', dir: 'rtl' }, C.words(Q.text[i]).slice(0, 5).join(' '), C.words(Q.text[i]).length > 5 ? h('span', { class: 'muted' }, ' …') : null)))));
}
function sessionShell(ses, body, ids, stepNo) {
  const total = ses.items.length;
  const saved = ids && ids.some(i => S.saved.some(x => x.n === i));
  return h('div', { class: 'sess' },
    h('div', { class: 'sess-head' },
      h('button', { class: 'iconbtn', 'aria-label': 'Close and keep progress', onclick: closeOverlay }, icon('x')),
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': ses.idx, 'aria-valuemax': total }, h('i', { style: `width:${Math.round(100 * ses.idx / Math.max(1, total))}%` })),
      ids ? h('button', { class: 'iconbtn' + (saved ? ' on' : ''), 'aria-label': 'Save an ayah', onclick: () => { player.stop(); pickAyah(ids, i => saveSheet(i, () => runSession(ses))); } }, icon('bookmark')) : null),
    stepNo ? h('div', { class: 'steps', 'aria-label': `Step ${stepNo} of 4` }, [1, 2, 3, 4].map(n => h('i', { class: n <= stepNo ? 'on' : '' }))) : null,
    ids ? h('div', { class: 'meta' }, h('span', {}, refRange(ids)), h('span', {}, whereRange(ids))) : null,
    body);
}
function runSession(ses) {
  player.stop(); mic.stop();
  if (ses.idx >= ses.items.length) return finishSession(ses);
  const it = ses.items[ses.idx];
  if (it.type === 'learn') lesson(ses, it); else if (it.type === 'review') review(ses, it); else if (it.type === 'free') freeItem(ses, it); else testItem(ses, it);
}
const nextItem = ses => { ses.idx++; markDay(); runSession(ses); };

function lesson(ses, it) {
  const ids = it.ids, many = ids.length > 1, nWords = ids.reduce((a, i) => a + C.words(Q.text[i]).length, 0);
  const st = it.st = it.st || { step: 1, listens: 0, reads: 0, hide: 1, off: Math.floor(Math.random() * 3), retry: false, revealed: false, repeat: S.settings.repeat, marks: {} };
  const go = step => { st.step = step; player.stop(); mic.stop(); draw(); $('#overlay').scrollTop = 0; };
  const skip = to => h('button', { class: 'linkbtn', onclick: () => go(to) }, 'Skip this step');
  const what = many ? `these ${ids.length} ayat` : 'the ayah';
  function draw() {
    let stage, actions;
    if (st.step === 1) {
      const count = h('span', { class: 'num muted' }, `${st.listens} / ${st.repeat}`);
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Repeat' }, [3, 5, 10].map(n => h('button', { 'aria-pressed': String(st.repeat === n), onclick: () => { st.repeat = S.settings.repeat = n; st.listens = 0; save(); go(1); } }, n + '×')));
      const pas = passage(ids, many ? { onTap: i => player.play([i], 1, null, null, now) } : {});
      const now = i => { for (const k in pas.spans) pas.spans[k].classList.toggle('now', +k === i); if (i != null && many) pas.spans[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
      stage = h('div', { class: 'stage' }, h('div', { class: 'prompt' }, h('b', {}, 'Listen'), h('span', { class: 'muted small' }, many ? 'Follow the words. Tap one ayah to hear it alone.' : 'Follow each word with your eyes.')),
        many ? null : pas,
        h('div', { class: 'playrow' }, seg, playBtn(ids, { times: () => Math.max(1, st.repeat - st.listens), onCount: () => { st.listens++; count.textContent = `${st.listens} / ${st.repeat}`; }, onAyah: now }), count),
        many ? pas : null);
      actions = [h('button', { class: 'btn wide', onclick: () => go(2) }, 'Next')];
    } else if (st.step === 2) {
      stage = h('div', { class: 'stage' }, h('div', { class: 'prompt' }, h('b', {}, 'Read aloud'), h('span', { class: 'muted small' }, `Read ${what} three times, looking at the words.`)), passage(ids),
        h('div', { class: 'playrow' }, playBtn(ids, { small: true })));
      actions = [h('button', { class: 'btn wide', onclick: () => { st.reads++; if (st.reads >= 3) go(3); else draw(); } }, `I read it aloud (${Math.min(st.reads + 1, 3)} of 3)`), skip(3)];
    } else if (st.step === 3) {
      const hid = k => st.hide >= 3 || nWords === 1 || (st.hide === 2 ? (k + st.off) % 3 !== 1 : (k + st.off) % 3 === 0);
      stage = h('div', { class: 'stage' }, h('div', { class: 'prompt' }, h('b', {}, ['Some words hidden', 'More words hidden', 'All words hidden'][st.hide - 1]), h('span', { class: 'muted small' }, `Recite ${what} aloud. Tap a gap to peek.`)), passage(ids, { hide: hid }),
        h('div', { class: 'playrow' }, playBtn(ids, { small: true })));
      actions = [h('button', { class: 'btn wide', onclick: () => { if (st.hide < 3) { st.hide++; draw(); $('#overlay').scrollTop = 0; } else go(4); } }, st.hide < 3 ? 'Hide more' : 'Next'), skip(4)];
    } else {
      const finish = () => {
        if (ids.some(i => st.marks[i] === 'forgot') && !st.retry) { st.retry = true; st.revealed = false; st.hide = 2; st.marks = {}; st.wcls = null; st.heardNote = ''; toast('No problem. One more pass, then try again.'); return go(3); }
        for (const i of ids) {
          const had = S.cards[i];
          S.cards[i] = { ...C.rate(had || null, st.marks[i] || 'solid', TODAY), t: had ? had.t : TODAY };
          if (had) { dayRec().r = (dayRec().r || 0) + 1; ses.rev++; } else { dayRec().n = (dayRec().n || 0) + 1; ses.newDone.push(i); }
        }
        nextItem(ses);
      };
      let content;
      const take = res => { st.revealed = true; st.marks = res.marks; st.wcls = res.wcls; st.heardNote = heardNote(res); draw(); $('#overlay').scrollTop = 0; };
      const listen = !st.revealed && canRecite();
      if (listen) { const box = reciteBox(ids, take); content = box.el; actions = [h('button', { class: 'btn ghost wide', onclick: () => { mic.stop(); take(box.result()); } }, 'Reveal')]; }
      else if (!st.revealed) { needSimple(draw); content = h('div', { class: 'hidden-box' }, h('div', {}, h('div', {}, refRange(ids)), h('div', { class: 'small' }, whereRange(ids)))); actions = [h('button', { class: 'btn wide', onclick: () => { st.revealed = true; draw(); } }, 'Reveal')]; }
      else if (many) { const md = markDone(ids, st.marks, finish); content = [markable(ids, st.marks, md.upd, st.wcls), md.hint]; actions = [md.btn]; }
      else { content = [passage(ids, { wcls: st.wcls }), h('div', { class: 'playrow' }, playBtn(ids, { small: true }))]; actions = [rateButtons(r => { st.marks[ids[0]] = r === 'solid' ? undefined : r; finish(); })]; }
      stage = h('div', { class: 'stage' }, h('div', { class: 'prompt' }, h('b', {}, 'Recite from memory'), h('span', { class: 'muted small' }, st.revealed ? (st.heardNote || 'How did it go?') : listen ? 'All words are hidden. They appear as you recite.' : `Recite ${what} aloud, then check yourself.`)), content);
    }
    overlay(sessionShell(ses, [stage, h('div', { class: 'actions' }, actions)], ids, st.step));
  }
  draw();
}
// What the mic check found, in one line for the marking screen.
function heardNote(res, plain) {
  if (!res.used) return '';
  if (res.words < res.total) return 'Revealed early.' + (plain ? '' : ' Mark how it went.');
  return res.mistakes ? `I heard ${plural(res.mistakes, 'mistake')}, underlined below.` + (plain ? '' : ' Change any mark that is wrong.') : 'No mistakes heard.' + (plain ? '' : ' Change a mark if you disagree.');
}
// If listening is wanted but the plain text is not on the device yet, fetch it and redraw once.
let simpleAsked = false;
function needSimple(redraw) {
  if (!micWanted() || SIMPLE || simpleAsked || !navigator.onLine) return;
  simpleAsked = true; loadSimple().then(() => { if (!$('#overlay').hidden) redraw(); }, () => {});
}
function rateButtons(cb) {
  return h('div', { class: 'rates' },
    h('button', { class: 'solid', onclick: () => cb('solid') }, 'Solid', h('small', {}, 'no mistakes')),
    h('button', { class: 'shaky', onclick: () => cb('shaky') }, 'Shaky', h('small', {}, 'hesitated')),
    h('button', { class: 'forgot', onclick: () => cb('forgot') }, 'Forgot', h('small', {}, 'comes back soon')));
}
function cueBefore(i) {
  if (Q.num[i] === 1) return h('p', { class: 'muted small', style: 'text-align:center' }, `Beginning of Surah ${surahOf(i).en}`);
  const w = C.words(Q.text[i - 1]), tail = w.slice(-6).join(' ');
  return h('div', {}, h('p', { class: 'muted small', style: 'text-align:center' }, 'The ayah before ends with'),
    h('div', { class: 'q sm dim center', lang: 'ar', dir: 'rtl' }, w.length > 6 ? h('span', { class: 'muted' }, '… ') : null, tail, ' ', h('span', { class: 'end' }, endMark(Q.num[i - 1]))));
}
function review(ses, it) {
  const ids = it.ids, many = ids.length > 1; let marks = {}, revealed = false, hint = false, wcls = null, note = '';
  const finish = () => {
    if (!it.retry) {
      for (const i of ids) { S.cards[i] = C.rate(S.cards[i], marks[i] || 'solid', TODAY); dayRec().r = (dayRec().r || 0) + 1; ses.rev++; }
      const again = ids.filter(i => marks[i] === 'forgot');
      if (again.length) { let at = ses.items.findIndex((x, k) => k > ses.idx && x.type !== 'review'); if (at < 0) at = ses.items.length; ses.items.splice(at, 0, ...runs(again, blockSize()).map(r => ({ type: 'review', ids: r, retry: true }))); }
    }
    nextItem(ses);
  };
  function draw() {
    let content, actions;
    const take = res => { revealed = true; marks = res.marks; wcls = res.wcls; note = heardNote(res); draw(); };
    const listen = !revealed && canRecite();
    if (listen) { const box = reciteBox(ids, take); content = box.el; actions = h('button', { class: 'btn ghost wide', onclick: () => { mic.stop(); take(box.result()); } }, 'Reveal'); }
    else if (!revealed) {
      needSimple(draw);
      content = h('div', { class: 'hidden-box' }, hint ? h('div', { class: 'q sm center', lang: 'ar', dir: 'rtl' }, C.words(Q.text[ids[0]])[0], h('span', { class: 'muted' }, ' …')) : h('button', { class: 'linkbtn', onclick: () => { hint = true; draw(); } }, 'Show the first word'));
      actions = h('button', { class: 'btn wide', onclick: () => { revealed = true; draw(); } }, 'Reveal');
    } else if (many) { const md = markDone(ids, marks, finish); content = [markable(ids, marks, md.upd, wcls), md.hint]; actions = md.btn; }
    else { content = [passage(ids, { wcls }), h('div', { class: 'playrow' }, playBtn(ids, { small: true }))]; actions = rateButtons(r => { marks[ids[0]] = r === 'solid' ? undefined : r; finish(); }); }
    const stage = h('div', { class: 'stage' }, h('div', { class: 'prompt' }, h('b', {}, it.retry ? 'Once more' : 'Review'), h('span', { class: 'muted small' }, revealed && note ? note : many ? `Recite ayat ${Q.num[ids[0]]}–${Q.num[ids[ids.length - 1]]} from memory.` : `Recite ayah ${Q.num[ids[0]]} from memory.`)),
      revealed ? null : cueBefore(ids[0]), content);
    overlay(sessionShell(ses, [stage, h('div', { class: 'actions' }, actions)], ids));
  }
  draw();
}
function testItem(ses, it) {
  const i = it.n, nx = i + 1; let revealed = false;
  const act = rating => { S.cards[nx] = C.rate(S.cards[nx], rating, TODAY); dayRec().t = (dayRec().t || 0) + 1; ses.rev++; ses.score = (ses.score || 0) + (rating === 'solid' ? 1 : 0); nextItem(ses); };
  function draw() {
    const stage = h('div', { class: 'stage' }, h('div', { class: 'prompt' }, h('b', {}, 'What comes next?'), h('span', { class: 'muted small' }, 'Read this ayah, then recite the one after it.')),
      qText(i, 'center'),
      revealed ? [h('p', { class: 'muted small', style: 'text-align:center' }, 'Next ayah'), qText(nx, 'center'), h('div', { class: 'playrow' }, playBtn(nx, { small: true }))] : h('div', { class: 'hidden-box' }, 'Recite the next ayah aloud'));
    overlay(sessionShell(ses, [stage, h('div', { class: 'actions' }, revealed ? rateButtons(act) : h('button', { class: 'btn wide', onclick: () => { revealed = true; draw(); } }, 'Reveal'))], [i]));
  }
  draw();
}
// Free recitation with the mic: any surah, a few ayat at a time, nothing is graded.
async function startFree(first) {
  if (!SR) { toast('This browser cannot listen. Try Chrome on Android.'); return; }
  if (S.settings.mic === false) { toast('Listening is turned off in Settings.'); return; }
  try { await loadSimple(); } catch (e) { toast('Connect to the internet once so listening can be set up.'); return; }
  const s = surahOf(first), list = []; for (let i = first; i < s.start + s.count; i++) list.push(i);
  runSession({ items: runs(list, blockSize()).map(ids => ({ type: 'free', ids })), idx: 0, newDone: [], rev: 0, kind: 'free', words: 0, mistakes: 0 });
}
function freeItem(ses, it) {
  let res = null;
  function draw() {
    let content, actions;
    if (!res) { const box = reciteBox(it.ids, r => { res = r; draw(); }); content = box.el; actions = [h('button', { class: 'btn ghost wide', onclick: () => { mic.stop(); res = box.result(); draw(); } }, 'Reveal')]; }
    else { content = passage(it.ids, { wcls: res.wcls }); actions = [h('button', { class: 'btn wide', onclick: () => { ses.words += res.words; ses.mistakes += res.mistakes; ses.idx++; runSession(ses); } }, ses.idx + 1 < ses.items.length ? 'Next ayat' : 'Finish'),
      ses.idx + 1 < ses.items.length ? h('button', { class: 'linkbtn', onclick: () => { ses.words += res.words; ses.mistakes += res.mistakes; ses.idx = ses.items.length; runSession(ses); } }, 'Stop here') : null]; }
    const stage = h('div', { class: 'stage' }, h('div', { class: 'prompt' }, h('b', {}, 'Recite'), h('span', { class: 'muted small' }, res ? (heardNote(res, true) || 'Here is the passage.') : 'Practice only. This does not change your reviews.')),
      res ? null : cueBefore(it.ids[0]), content);
    overlay(sessionShell(ses, [stage, h('div', { class: 'actions' }, actions)], it.ids));
  }
  draw();
}
function startTest() {
  const pool = [];
  for (const k in S.cards) { const i = +k; if (S.cards[i + 1] && Q.surah[i + 1] === Q.surah[i]) pool.push(i); }
  if (!pool.length) { toast('Memorize two ayat in a row first, then I can test you.'); return; }
  pool.sort(() => Math.random() - 0.5);
  S.lastTest = TODAY; save();
  runSession({ items: pool.slice(0, 10).map(n => ({ type: 'test', n })), idx: 0, newDone: [], rev: 0, kind: 'test' });
}
function finishSession(ses) {
  markDay();
  const g = goal(), st = C.streak(S.days, TODAY);
  const motes = h('div', { class: 'motes', 'aria-hidden': 'true' }, Array.from({ length: 14 }, (x, k) => h('i', { style: `left:${6 + k * 6.6}%;animation-delay:${(k % 5) * 0.12}s;bottom:${22 + (k * 37) % 30}%` })));
  const lines = [];
  if (ses.kind === 'test') lines.push(`${ses.score || 0} of ${ses.items.length} solid.`);
  if (ses.kind === 'free') lines.push(`${plural(ses.words, 'word')} recited` + (ses.mistakes ? `, ${plural(ses.mistakes, 'mistake')} heard.` : ', no mistakes heard.'));
  if (ses.newDone.length) lines.push(`${plural(ses.newDone.length, 'new ayah', 'new ayat')} memorized.`);
  if (ses.rev && ses.kind !== 'test') lines.push(`${plural(ses.rev, 'ayah', 'ayat')} reviewed.`);
  if (g.hasTarget) lines.push(g.finished ? 'Today’s goal is complete.' : `${fmt(g.done)} of ${fmt(g.target)} ${g.unit} today.`);
  const more = !g.finished && buildSession(false).length > 0;
  overlay(h('div', { class: 'sess' }, h('div', { class: 'done' }, motes, h('div', { class: 'seal' }, icon('check')),
    h('h1', {}, g.finished ? 'Today is complete' : 'Well done'),
    h('p', { class: 'muted' }, lines.join(' ')),
    h('div', { class: 'chip gold' }, icon('flame'), `${plural(st.n, 'day')} streak`)),
  h('div', { class: 'actions' },
    more ? h('button', { class: 'btn wide', onclick: () => startSession(false) }, 'Continue') : null,
    h('button', { class: 'btn wide ' + (more ? 'ghost' : ''), onclick: closeOverlay }, more ? 'Enough for now' : 'Done'),
    !more && g.finished ? h('button', { class: 'linkbtn', onclick: () => startSession(true) }, 'Keep going') : null)));
}

/* ================= saved ================= */
function saveSheet(i, after) {
  const cur = S.saved.find(x => x.n === i); const sel = new Set(cur ? cur.labels : []);
  const chips = h('div', { class: 'row wrap' });
  const drawChips = () => chips.replaceChildren(...S.labels.map(l => h('button', { class: 'chip' + (sel.has(l) ? ' sel' : ''), 'aria-pressed': String(sel.has(l)), onclick: () => { sel.has(l) ? sel.delete(l) : sel.add(l); drawChips(); } }, l)));
  drawChips();
  const inp = h('input', { type: 'text', id: 'new-label', placeholder: 'New label, such as hope', maxlength: '24' });
  const note = h('input', { type: 'text', id: 'save-note', placeholder: 'When I want to remember this', maxlength: '120', value: cur ? cur.note || '' : '' });
  const add = () => { const v = inp.value.trim().toLowerCase(); if (!v) return; if (!S.labels.includes(v)) S.labels.push(v); sel.add(v); inp.value = ''; drawChips(); };
  inp.onkeydown = e => { if (e.key === 'Enter') add(); };
  const done = () => { closeSheet(); save(); after ? after() : render(); };
  openSheet(h('h2', {}, ref(i)), qText(i, 'sm'),
    h('div', { class: 'field' }, h('span', { class: 'lab' }, 'Labels'), chips),
    h('div', { class: 'row' }, h('div', { class: 'grow' }, inp), h('button', { class: 'btn ghost', onclick: add }, 'Add')),
    h('div', { class: 'field' }, h('label', { for: 'save-note' }, 'Note'), note),
    h('div', { class: 'row' }, cur ? h('button', { class: 'btn line', onclick: () => { S.saved = S.saved.filter(x => x.n !== i); done(); } }, 'Remove') : null,
      h('button', { class: 'btn grow', onclick: () => { add(); const rec = { n: i, labels: [...sel], note: note.value.trim(), at: cur ? cur.at : Date.now() }; S.saved = S.saved.filter(x => x.n !== i).concat(rec); done(); toast('Saved'); } }, 'Save')));
}

/* ================= views ================= */
let tab = 'today', mapMode = 'surah', calMonth = null, savedFilter = null;
function header(title, sub, right) { return h('div', { class: 'top' }, h('div', {}, h('h1', {}, title), sub ? h('div', { class: 'date' }, sub) : null), right || null); }
function dateLine() {
  const d = new Date(); let hij = '';
  try { hij = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' }).format(d); } catch (e) { hij = ''; }
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) + (hij ? ' · ' + hij : '');
}
function pageRange(list) { if (!list.length) return ''; const a = Q.page[list[0]], b = Q.page[list[list.length - 1]]; return a === b ? `Page ${a}` : `Pages ${a}–${b}`; }

function viewToday() {
  const g = goal(), st = C.streak(S.days, TODAY), d = S.days[TODAY] || {}, total = Object.keys(S.cards).length;
  const used = C.freezesUsed(S.days, TODAY.slice(0, 7));
  const out = [header('Wird', dateLine(), h('button', { class: 'iconbtn', 'aria-label': 'Settings', onclick: settingsSheet }, icon('gear')))];

  if (st.broken) out.push(h('div', { class: 'card' }, h('h2', {}, 'Welcome back'),
    h('p', {}, `You have memorized ${plural(total, 'ayah', 'ayat')}, about ${fmt(g.pages)} pages. All of it is still yours.`),
    h('button', { class: 'btn', onclick: () => startSession(false) }, 'Start again today')));
  else out.push(h('div', { class: 'card' }, h('div', { class: 'streak' },
    h('div', { class: 'flame' + (st.activeToday ? '' : ' off') }, icon('flame')),
    h('div', { class: 'grow' }, h('div', { class: 'n' }, st.n), h('div', { class: 'muted small' }, st.n === 1 ? 'day streak' : 'day streak')),
    h('div', { style: 'text-align:end' }, h('div', { class: 'freezes', title: 'Streak freezes left this month' }, [0, 1].map(k => h('span', { class: k < 2 - used ? '' : 'used' }, icon('snow')))), h('div', { class: 'muted small' }, `${2 - used} freeze${2 - used === 1 ? '' : 's'} left`))),
    h('p', { class: 'small muted' }, st.activeToday ? 'Streak kept for today.' : 'One new ayah or one review keeps your streak.',
      freezeNote ? ` ${plural(freezeNote, 'missed day')} covered by a freeze.` : '')));

  // plan / goal card
  const p = g.p;
  if (g.mode === 'deadline' && p.phase === 'recite') {
    const rd = C.reciteDay(TODAY, cfg());
    out.push(h('div', { class: 'card plan' }, h('div', { class: 'muted small' }, `Recitation · day ${rd.day} of ${rd.days}`), h('div', { class: 'big' }, `Juz ${rd.juz.join(' and ')}`),
      rd.juz.map(j => h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'rec-' + j, checked: !!S.recite[j], onchange: e => { if (e.target.checked) S.recite[j] = TODAY; else delete S.recite[j]; markDay(); render(); } }), `I recited Juz ${j}`)),
      p.left > 0.05 ? h('p', { class: 'small muted' }, `${fmt(p.left)} pages are still to memorize. Start below continues them.`) : null));
  } else if (g.mode === 'deadline') {
    const prog = g.hasTarget ? Math.min(1, g.done / Math.max(g.target, 1e-9)) : 0;
    let title, sub;
    if (p.phase === 'before') { title = 'Your plan starts ' + (diffDays(TODAY, cfg().start) === 1 ? 'tomorrow' : 'on 13 December'); sub = 'Anything you memorize today is a head start.'; }
    else if (p.phase === 'after') { title = 'Plan dates have passed'; sub = `${fmt(p.left)} pages left. Keep going at your pace.`; }
    else if (p.rest) { title = 'Friday: review only'; sub = g.rl.total ? `${plural(g.rl.total, 'ayah', 'ayat')} due for review.` : 'Nothing is due. Rest, or read what you know.'; }
    else if (g.finished) { title = 'Today is complete'; sub = `${fmt(g.done)} pages memorized today.`; }
    else { title = pageRange(g.newToday) || 'Today'; sub = `${fmt(g.done)} of ${fmt(g.target)} pages today`; }
    const status = Math.abs(p.delta) < 0.05 ? h('span', { class: 'chip good' }, 'On track') : p.delta > 0 ? h('span', { class: 'chip good' }, `${fmt(p.delta)} pages ahead`) : h('span', { class: 'chip gold' }, `${fmt(-p.delta)} pages behind`);
    out.push(h('div', { class: 'card plan' },
      h('div', { class: 'row between' }, h('span', { class: 'muted small' }, p.phase === 'learn' ? `Day ${p.dayNo} of ${p.dayCount}${p.ramadan ? ' · Ramadan' : ''}` : 'Deadline plan'), p.phase === 'learn' || p.phase === 'before' ? status : null),
      h('div', { class: 'big' }, title), h('div', { class: 'muted' }, sub),
      g.hasTarget ? h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(prog * 100)}%` })) : null,
      p.phase === 'learn' && p.wToday > 0 && p.delta < -0.05 ? h('p', { class: 'small muted' }, `Today is ${fmt(p.planned, 2)} planned + ${fmt(Math.max(0, p.catchUp), 2)} catch-up. The missed pages are spread over the ${p.daysLeft} study days left.`) : null,
      p.phase === 'learn' && p.wToday > 0 && p.delta > 0.05 && p.catchUp < -0.05 ? h('p', { class: 'small muted' }, `You are ahead, so today is lighter: ${fmt(p.target)} instead of ${fmt(p.planned)} pages.`) : null,
      h('p', { class: 'small muted' }, `${fmt(g.pages)} of 604 pages memorized · finish by 10 May, recite 11–25 May`)));
  } else {
    const prog = Math.min(1, g.done / Math.max(g.target, 1e-9));
    out.push(h('div', { class: 'card plan' }, h('span', { class: 'muted small' }, 'Daily goal'), h('div', { class: 'big' }, g.finished ? 'Today is complete' : `${fmt(g.done)} of ${fmt(g.target)} ${g.unit}`),
      h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(prog * 100)}%` }))));
  }

  // start
  const revNow = Math.min(REV_CHUNK, g.rl.list.length), newNow = g.rl.list.length <= REV_CHUNK && g.newToday.length ? nextBlock().length : 0;
  let subl;
  if (revNow && newNow) subl = `${plural(revNow, 'ayah', 'ayat')} to review, then ${newNow} new`;
  else if (revNow) subl = `${plural(revNow, 'ayah', 'ayat')} to review${g.rl.total > revNow ? ` of ${g.rl.total} due` : ''}`;
  else if (newNow) subl = `${plural(newNow, 'new ayah', 'new ayat')} together`;
  else subl = g.finished ? 'Learn ahead' : 'A new passage';
  out.push(h('button', { class: 'start', id: 'start', onclick: () => startSession(g.finished) }, C.isActive(d) ? (g.finished && !revNow ? 'Keep going' : 'Continue') : 'Start', h('small', {}, subl)));
  if (g.hasTarget && !g.finished && g.newToday.length) out.push(h('p', { class: 'small muted', style: 'text-align:center' }, `${plural(g.newToday.length, 'ayah', 'ayat')} left for today’s goal, in passages of up to ${blockSize()}.`));

  const sinceTest = S.lastTest ? diffDays(S.lastTest, TODAY) : 99;
  out.push(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('div', { class: 'grow' }, h('h2', {}, 'Test me'), h('p', { class: 'small muted' }, sinceTest >= 7 ? 'Your weekly test is ready: I show an ayah, you recite the next.' : `Last test ${sinceTest === 0 ? 'today' : plural(sinceTest, 'day') + ' ago'}.`)),
    h('button', { class: 'btn ' + (sinceTest >= 7 ? '' : 'ghost'), onclick: startTest }, 'Test'))));
  if (!navigator.onLine) out.push(h('p', { class: 'small muted', style: 'text-align:center' }, 'Offline. Text works; audio plays for ayat already downloaded.'));
  prefetch([...g.rl.list.slice(0, REV_CHUNK), ...g.newToday.slice(0, 40)]);
  return out;
}

function levelOf(start, count) { let sum = 0, mem = 0; for (let i = start; i < start + count; i++) { const c = S.cards[i]; if (c) { mem++; sum += C.strength(c, TODAY); } } return { mem, lv: mem ? Math.max(1, Math.round(sum / mem)) : 0, pct: mem / count }; }
// A cell is filled as far as the surah is memorized, in the color of its strength.
const fill = v => { const pc = v.mem ? Math.max(8, Math.round(v.pct * 100)) : 0; return `background:linear-gradient(90deg,var(--s${v.lv}) ${pc}%,var(--s0) ${pc}%)`; };
function viewMap() {
  const seg = h('div', { class: 'seg' }, [['surah', '114 surahs'], ['juz', '30 juz']].map(([k, l]) => h('button', { 'aria-pressed': String(mapMode === k), onclick: () => { mapMode = k; render(); } }, l)));
  const legend = h('div', { class: 'legend' }, ['Not started', 'New', 'Settling', 'Good', 'Strong'].map((l, k) => h('span', {}, h('i', { class: 'lv' + k }), l)));
  let grid;
  if (mapMode === 'surah') grid = h('div', { class: 'grid' }, Q.surahs.map(s => { const v = levelOf(s.start, s.count);
    return h('button', { class: 'cell' + (S.known[s.n] ? ' known' : ''), style: fill(v), onclick: () => surahSheet(s) }, h('span', { class: 'no' }, s.n), h('span', { class: 'en' }, s.en), h('span', { class: 'aname', lang: 'ar' }, s.name), h('span', { class: 'pc' }, v.mem ? `${Math.round(v.pct * 100)}%` : `${s.count} ayat`)); }));
  else grid = h('div', { class: 'grid' }, Array.from({ length: 30 }, (x, k) => { const j = k + 1, v = levelOf(Q.juzStart[j], Q.juzCount[j]);
    return h('button', { class: 'cell', style: fill(v), onclick: () => juzSheet(j) }, h('span', { class: 'no' }, 'Juz'), h('span', { class: 'en', style: 'font-size:1.2rem' }, j), h('span', { class: 'pc' }, `${Math.round(v.pct * 100)}%`)); }));
  return [header('Map', `${plural(Object.keys(S.cards).length, 'ayah', 'ayat')} of 6236 memorized`), seg, legend, grid];
}
function surahSheet(s) {
  const v = levelOf(s.start, s.count), p1 = Q.page[s.start], p2 = Q.page[s.start + s.count - 1];
  openSheet(h('div', { class: 'row between' }, h('h2', {}, `${s.n}. ${s.en}`), h('span', { class: 'aname', lang: 'ar' }, s.name)),
    h('p', { class: 'muted small' }, `${s.tr} · ${s.count} ayat · ${p1 === p2 ? 'page ' + p1 : `pages ${p1}–${p2}`} · ${s.type}`),
    h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(v.pct * 100)}%` })),
    h('p', { class: 'small' }, `${v.mem} of ${s.count} memorized` + (v.mem ? ` · ${['', 'new', 'settling', 'good', 'strong'][v.lv]}` : '')),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'known-' + s.n, checked: !!S.known[s.n], onchange: e => { setKnown(s.n, e.target.checked); closeSheet(); render(); toast(e.target.checked ? 'Added to review, spread over two weeks.' : 'Removed from known surahs.'); } }), 'I already know this surah'),
    h('button', { class: 'btn wide', onclick: () => { closeSheet(); reader(s.n); } }, 'Read'),
    SR ? h('button', { class: 'btn ghost wide', onclick: () => { closeSheet(); startFree(s.start); } }, icon('mic'), 'Recite with the mic') : null);
}
function juzSheet(j) {
  const a = Q.juzStart[j], n = Q.juzCount[j], v = levelOf(a, n);
  openSheet(h('h2', {}, `Juz ${j}`), h('p', { class: 'muted small' }, `Pages ${Q.page[a]}–${Q.page[a + n - 1]} · begins at ${ref(a)}`),
    h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(v.pct * 100)}%` })), h('p', { class: 'small' }, `${v.mem} of ${n} ayat memorized`),
    h('button', { class: 'btn wide', onclick: () => { closeSheet(); reader(Q.surah[a], a); } }, 'Read from here'));
}
function reader(sn, focus) {
  const s = Q.surahs[sn - 1]; const body = h('div', { class: 'reader stage' }); let block = null, lastPage = -1, target = null;
  if (Q.bas[sn]) body.append(h('div', { class: 'basmala', lang: 'ar', dir: 'rtl' }, Q.bas[sn]));
  for (let i = s.start; i < s.start + s.count; i++) {
    if (Q.page[i] !== lastPage) { lastPage = Q.page[i]; body.append(h('div', { class: 'pagebreak' }, where(i))); block = h('div', { class: 'q', lang: 'ar', dir: 'rtl' }); body.append(block); }
    const sp = h('span', { class: 'ay', tabindex: '0', role: 'button', onclick: () => ayahSheet(i) }, Q.text[i], ' ', h('span', { class: 'end' }, endMark(Q.num[i])), ' ');
    if (i === focus) target = sp; block.append(sp);
  }
  overlay(h('div', { class: 'sess' }, h('div', { class: 'sess-head' }, h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: closeOverlay }, icon('x')),
    h('div', { class: 'grow' }, h('h2', {}, `${s.n}. ${s.en}`), h('div', { class: 'muted small' }, 'Tap an ayah to listen, save or practice'))), body));
  if (target) target.scrollIntoView({ block: 'center' });
}
function ayahSheet(i) {
  const c = S.cards[i];
  openSheet(h('div', { class: 'row between' }, h('h2', {}, ref(i)), h('span', { class: 'muted small' }, where(i))), qText(i, 'sm'),
    h('p', { class: 'small muted' }, c ? `Memorized · ${['', 'new', 'settling', 'good', 'strong'][C.strength(c, TODAY)]} · next review ${c.d <= TODAY ? 'today' : 'in ' + plural(diffDays(TODAY, c.d), 'day')}` : 'Not memorized yet'),
    h('div', { class: 'row' }, playBtn(i, { small: true }), h('button', { class: 'btn ghost grow', onclick: () => { player.stop(); saveSheet(i, () => {}); } }, S.saved.some(x => x.n === i) ? 'Edit saved' : 'Save'),
      h('button', { class: 'btn grow', onclick: () => { closeSheet(); runSession({ items: [{ type: 'learn', ids: [i] }], idx: 0, newDone: [], rev: 0, kind: 'practice' }); } }, 'Practice')),
    SR ? h('button', { class: 'btn ghost wide', onclick: () => { closeSheet(); startFree(i); } }, icon('mic'), 'Recite from here with the mic') : null);
}

function viewProgress() {
  const total = Object.keys(S.cards).length, pages = pagesNow(), st = C.streak(S.days, TODAY);
  calMonth = calMonth || TODAY.slice(0, 7);
  const [y, m] = calMonth.split('-').map(Number), first = new Date(y, m - 1, 1), nDays = new Date(y, m, 0).getDate();
  const cal = h('div', { class: 'cal' }, ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => h('div', { class: 'dn' }, x)), Array.from({ length: first.getDay() }, () => h('div', {})),
    Array.from({ length: nDays }, (x, k) => { const key = `${y}-${pad(m)}-${pad(k + 1)}`, d = S.days[key];
      const cls = d && d.fin ? ' fin' : C.isActive(d) ? ' act' : d && d.fz ? ' fz' : '';
      return h('div', { class: 'd' + cls + (key === TODAY ? ' today' : ''), title: d && d.fz ? 'Freeze used' : C.isActive(d) ? `${d.n || 0} new, ${(d.r || 0) + (d.t || 0)} reviews` : '' }, k + 1); }));
  const shift = n => { const d = new Date(y, m - 1 + n, 1); calMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; render(); };
  const weak = Object.keys(S.cards).map(Number).filter(i => { const c = S.cards[i]; return c.l > 0 || c.r === 'shaky' || c.r === 'forgot'; })
    .sort((a, b) => (S.cards[b].l - S.cards[a].l) || (S.cards[a].e - S.cards[b].e) || (S.cards[a].i - S.cards[b].i)).slice(0, 8);
  const out = [header('Progress'),
    h('div', { class: 'stats' }, h('div', { class: 'stat' }, h('b', {}, total), h('span', {}, 'ayat memorized')), h('div', { class: 'stat' }, h('b', {}, fmt(pages)), h('span', {}, 'of 604 pages')), h('div', { class: 'stat' }, h('b', {}, Math.max(S.best, st.n)), h('span', {}, 'best streak')))];
  if (S.settings.mode === 'deadline') { const p = goal().p; if (p.phase === 'learn' || p.phase === 'before') out.push(h('div', { class: 'card' }, h('h2', {}, 'Deadline'),
    h('div', { class: 'bar' }, h('i', { style: `width:${Math.min(100, pages / 6.04)}%` })),
    h('p', { class: 'small muted' }, `Plan expects ${fmt(p.expected)} pages by this morning; you had ${fmt(S.ds.done)}. ${p.daysLeft} study days left, ${fmt(p.left)} pages to go.`))); }
  out.push(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('button', { class: 'iconbtn', 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('left')),
    h('h2', {}, first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })), h('button', { class: 'iconbtn', 'aria-label': 'Next month', onclick: () => shift(1) }, icon('right'))), cal,
    h('div', { class: 'legend' }, h('span', {}, h('i', { style: 'background:var(--primary)' }), 'Goal complete'), h('span', {}, h('i', { style: 'background:var(--primary-soft)' }), 'Active'), h('span', {}, h('i', { style: 'border:1.5px dashed var(--primary)' }), 'Freeze'))));
  out.push(h('h2', {}, 'Weakest ayat'));
  out.push(weak.length ? h('div', { class: 'list' }, weak.map(i => h('button', { class: 'item', onclick: () => ayahSheet(i) }, h('div', { class: 'meta' }, h('span', {}, ref(i)), h('span', {}, S.cards[i].l ? `forgotten ${S.cards[i].l}×` : 'shaky')), qText(i, 'sm'))))
    : h('p', { class: 'muted small' }, 'Ayat you rate shaky or forgot will be listed here so you can practice them.'));
  return out;
}

function viewSaved() {
  const labels = [...new Set(S.saved.flatMap(x => x.labels))];
  if (savedFilter && !labels.includes(savedFilter)) savedFilter = null;
  const list = S.saved.filter(x => !savedFilter || x.labels.includes(savedFilter)).sort((a, b) => b.at - a.at);
  const out = [header('Saved', 'Ayat to recall when you need them')];
  if (labels.length) out.push(h('div', { class: 'row wrap' }, h('button', { class: 'chip' + (!savedFilter ? ' sel' : ''), onclick: () => { savedFilter = null; render(); } }, 'All'), labels.map(l => h('button', { class: 'chip' + (savedFilter === l ? ' sel' : ''), onclick: () => { savedFilter = l; render(); } }, l))));
  if (!list.length) out.push(h('div', { class: 'card' }, h('p', {}, 'Nothing saved yet.'), h('p', { class: 'muted small' }, 'Tap the bookmark during a lesson, or any ayah in the Map reader, and label it: patience, worry, gratitude, or your own words.')));
  else out.push(h('div', { class: 'list' }, list.map(x => h('div', { class: 'item' }, h('div', { class: 'meta' }, h('span', {}, ref(x.n)), h('span', {}, where(x.n))), qText(x.n, 'sm'),
    x.note ? h('p', { class: 'small' }, x.note) : null,
    h('div', { class: 'row wrap' }, x.labels.map(l => h('span', { class: 'chip gold' }, l)), h('span', { class: 'grow' }), playBtn(x.n, { small: true }), h('button', { class: 'btn ghost', onclick: () => saveSheet(x.n) }, 'Edit'))))));
  return out;
}

/* ================= settings, backup ================= */
function knownPicker(onDone, first) {
  const sel = new Set(Object.keys(S.known).map(Number)); if (first) sel.add(1);
  const list = h('div', {});
  const draw = () => list.replaceChildren(...Q.surahs.map(s => h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'k' + s.n, checked: sel.has(s.n), onchange: e => { e.target.checked ? sel.add(s.n) : sel.delete(s.n); } }),
    h('span', { class: 'grow' }, `${s.n}. ${s.en}`), h('span', { class: 'aname muted', lang: 'ar' }, s.name))));
  draw();
  const apply = () => { for (const s of Q.surahs) { const want = sel.has(s.n); if (want !== !!S.known[s.n]) setKnown(s.n, want); } S.setup = true; save(true); onDone(); };
  overlay(h('div', { class: 'sess' }, first ? h('div', {}, h('h1', {}, 'Assalamu alaikum'), h('p', { class: 'muted' }, 'Tick the surahs you already know. They go straight into review, and new lessons begin at Al-Baqarah. You can change this later in the Map.'))
    : h('div', { class: 'sess-head' }, h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: () => { $('#overlay').hidden = true; render(); } }, icon('x')), h('h2', {}, 'Surahs I already know')),
  h('div', { class: 'row wrap' }, h('button', { class: 'chip', onclick: () => { for (let n = 78; n <= 114; n++) sel.add(n); draw(); } }, 'Select Juz 30'), h('button', { class: 'chip', onclick: () => { sel.clear(); draw(); } }, 'Clear all')),
  h('div', { class: 'stage' }, list), h('div', { class: 'actions' }, h('button', { class: 'btn wide', onclick: apply }, first ? 'Begin' : 'Save'))));
}
function applyTheme() { const t = S.settings.theme; if (t === 'system') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; }
function settingsSheet() {
  const st = S.settings;
  const sel = (id, label, opts, val, on) => h('div', { class: 'field' }, h('label', { for: id }, label), h('select', { id, onchange: e => { on(e.target.value); save(); render(); } }, opts.map(([v, l]) => h('option', { value: v, selected: String(v) === String(val) }, l))));
  const fileIn = h('input', { type: 'file', id: 'import-file', accept: 'application/json,.json', hidden: true, onchange: e => importFile(e.target.files[0]) });
  openSheet(h('div', { class: 'row between' }, h('h2', {}, 'Settings'), h('button', { class: 'iconbtn', 'aria-label': 'Close', onclick: closeSheet }, icon('x'))),
    sel('set-theme', 'Appearance', [['system', 'Match my phone'], ['light', 'Light'], ['dark', 'Dark']], st.theme, v => { st.theme = v; applyTheme(); }),
    sel('set-reciter', 'Reciter', Object.entries(RECITERS).map(([k, r]) => [k, r.name]), st.reciter, v => { st.reciter = v; }),
    sel('set-mode', 'Daily goal', [['deadline', 'Deadline plan: 604 pages by 10 May 2027'], ['manual', 'My own daily goal']], st.mode, v => { st.mode = v; settingsSheet(); }),
    st.mode === 'manual' ? h('div', { class: 'row' }, h('div', { class: 'field grow' }, h('label', { for: 'set-goaln' }, 'Amount'), h('input', { type: 'number', id: 'set-goaln', min: '1', max: '60', value: st.goalN, onchange: e => { st.goalN = Math.max(1, Math.min(60, +e.target.value || 1)); save(); render(); } })),
      h('div', { class: 'grow' }, sel('set-unit', 'Unit', [['ayahs', 'ayat'], ['pages', 'pages']], st.goalUnit, v => { st.goalUnit = v; })))
      : sel('set-ram', 'In Ramadan (8 Feb to 9 Mar)', [[1.25, 'A quarter more each day'], [1.5, 'Half as much again'], [2, 'Double']], st.ramFactor, v => { st.ramFactor = +v; }),
    sel('set-block', 'Ayat per lesson', [[1, '1 (ayah by ayah)'], [3, '3'], [5, '5'], [10, '10'], [15, '15'], [20, '20']], st.block, v => { st.block = +v; }),
    sel('set-cap', 'Most reviews in a day', [[30, '30'], [60, '60'], [100, '100'], [200, '200']], st.reviewCap, v => { st.reviewCap = +v; }),
    SR ? h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'set-mic', checked: st.mic !== false, onchange: e => { st.mic = e.target.checked; save(); if (st.mic) loadSimple().catch(() => {}); } }), 'Listen while I recite (microphone)')
      : h('p', { class: 'small muted' }, 'Listening while you recite is not available in this browser. It works in Chrome on Android.'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'set-prefetch', checked: st.prefetch, onchange: e => { st.prefetch = e.target.checked; save(); } }), 'Download today’s audio in advance'),
    h('button', { class: 'btn ghost wide', onclick: () => { closeSheet(); knownPicker(() => { $('#overlay').hidden = true; render(); }); } }, 'Surahs I already know'),
    h('h2', {}, 'Backup'), h('p', { class: 'small muted' }, 'Progress is stored on this device only. Export a backup now and then.'),
    h('div', { class: 'row' }, h('button', { class: 'btn ghost grow', onclick: exportBackup }, 'Export'), h('button', { class: 'btn ghost grow', onclick: () => fileIn.click() }, 'Import'), fileIn),
    h('h2', {}, 'Text and audio'),
    h('p', { class: 'small muted' }, `Uthmani text from api.alquran.cloud (edition ${Q.edition}, Tanzil), stored on this device on ${new Date(Q.fetchedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. ` +
      (textVerified === true ? 'It matches the reference copy exactly.' : textVerified === false ? 'It differs from the reference copy this app was built with. Download it again, and compare with a printed mushaf if it still differs.' : '') + ' Audio: everyayah.com. For listening, a plain-spelling copy from the same source (quran-simple-clean) is compared with what your phone hears. It is never shown.'),
    h('button', { class: 'btn line wide', onclick: async () => { try { await idb.set('quran', null); await idb.set('simple', null); } catch (e) { /* ignore */ } location.reload(); } }, 'Download the text again'));
}
function exportBackup() {
  const data = JSON.stringify({ app: 'wird', v: 1, exported: new Date().toISOString(), state: S });
  const name = `wird-backup-${TODAY}.json`;
  try {
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Backup saved as ' + name);
  } catch (e) { toast('Could not create the file on this device.'); }
}
async function importFile(file) {
  if (!file) return;
  try {
    const obj = JSON.parse(await file.text());
    if (obj.app !== 'wird' || !obj.state || typeof obj.state.cards !== 'object') throw new Error('not a backup');
    const n = Object.keys(obj.state.cards).length;
    openSheet(h('h2', {}, 'Replace current progress?'), h('p', {}, `This backup from ${new Date(obj.exported).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} has ${plural(n, 'memorized ayah', 'memorized ayat')}. It will replace what is on this device.`),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost grow', onclick: closeSheet }, 'Cancel'), h('button', { class: 'btn grow', onclick: () => { S = migrate(obj.state); S.setup = true; applyTheme(); startDay(); save(true); closeSheet(); render(); toast('Backup restored'); } }, 'Replace')));
  } catch (e) { toast('That file is not a Wird backup.'); }
}

/* ================= shell ================= */
const TABS = [['today', 'Today', 'home'], ['map', 'Map', 'map'], ['progress', 'Progress', 'chart'], ['saved', 'Saved', 'bookmark']];
function render() {
  if (!Q || !S) return;
  const now = dkey(new Date()); if (now !== TODAY) startDay();
  const view = { today: viewToday, map: viewMap, progress: viewProgress, saved: viewSaved }[tab] || viewToday;
  $('#app').replaceChildren(...view().flat().filter(Boolean));
  const nav = $('#tabs'); nav.hidden = false;
  nav.replaceChildren(...TABS.map(([k, l, ic]) => h('button', { 'aria-current': tab === k ? 'page' : null, onclick: () => { location.hash = k; } }, icon(ic), l)));
}
function route() { const k = location.hash.slice(1); tab = TABS.some(t => t[0] === k) ? k : 'today'; render(); window.scrollTo(0, 0); }

async function boot() {
  const app = $('#app');
  S = await loadState(); applyTheme();
  const status = h('p', {}, 'Opening…'), bar = h('i', {});
  const tryLoad = async () => {
    app.replaceChildren(h('div', { class: 'boot' }, h('div', { class: 'boot-mark' }), status, h('div', { class: 'bar', style: 'width:200px' }, bar)));
    try {
      Q = await loadQuran(got => { status.textContent = `Downloading the Quran text… ${(got / 1048576).toFixed(1)} MB`; bar.style.width = Math.min(96, got / 21500) + '%'; });
    } catch (e) {
      app.replaceChildren(h('div', { class: 'boot' }, h('div', { class: 'boot-mark' }), h('p', {}, 'The Quran text could not be downloaded.'), h('p', { class: 'small' }, navigator.onLine ? String(e.message || e) : 'You are offline. Connect once and it stays on this device.'), h('button', { class: 'btn', onclick: tryLoad }, 'Try again')));
      return;
    }
    if (!Q.pageStart) C.indexQuran(Q);
    ORDER = C.learnOrder(Q); verifyText();
    if (micWanted()) loadSimple().catch(() => {});
    startDay();
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    window.addEventListener('hashchange', route);
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); else if ($('#overlay').hidden) render(); });
    window.addEventListener('online', () => $('#overlay').hidden && render()); window.addEventListener('offline', () => $('#overlay').hidden && render());
    if (!S.setup) knownPicker(() => { $('#overlay').hidden = true; route(); }, true); else route();
  };
  await tryLoad();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
