// Language (Indonesian, English, Korean) and currency (IDR, USD, KRW) buttons for every page except the ERP, which has its own.
// The pages stay as they are: this only changes what is SHOWN, in the page itself. Nothing is sent to a translation service.
//   Texts: window.BALLOP_DICT = [[source, English, Korean], …] (i18n-site.js, i18n-admin.js). An empty English text means
//          the source is already English. "ID" shows the page as written. Numbers, months and money in a text are written
//          as # ({1}, {2} … when the order changes); * stands for any other words, such as a name.
//   Money: "Rp 1.234" / "Rp 4,5jt" in a text, and elements with data-idr="<rupiah>" (chart labels without Rp).
// Form values, saved data, Excel files and PDFs are never changed: they stay in rupiah and in their own language.
(() => {
  const LANGS = { id: ['ID', 'Indonesia'], en: ['EN', 'English'], ko: ['KO', '한국어'] };
  const CURS = { IDR: ['Rp', 'Rupiah'], USD: ['$', 'US Dollar'], KRW: ['₩', 'Korean Won'] };
  const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
  let lang = LANGS[read('ballopLang')] ? read('ballopLang') : 'id';
  let cur = CURS[read('ballopCur')] ? read('ballopCur') : 'IDR';
  let fx = null; // { date, usd, krw } = rupiah for 1 dollar / 1 won
  const okFx = (x) => x && x.usd > 0 && x.krw > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.date);
  try { const x = JSON.parse(read('ballopFx')); if (okFx(x)) fx = x; } catch { /* nothing saved yet */ }
  const foreign = () => cur !== 'IDR' && !!fx;
  const active = () => lang !== 'id' || foreign();

  // ---------- numbers, dates and money ----------
  const MONTHS = [['Jan', 'Januari', 'January'], ['Feb', 'Februari', 'February'], ['Mar', 'Maret', 'March'], ['Apr', 'April'], ['Mei', 'May'], ['Jun', 'Juni', 'June'], ['Jul', 'Juli', 'July'], ['Agu', 'Agt', 'Aug', 'Agustus', 'August'], ['Sep', 'Sept', 'September'], ['Okt', 'Oct', 'Oktober', 'October'], ['Nov', 'November'], ['Des', 'Dec', 'Desember', 'December']];
  const EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthNo = (s) => MONTHS.findIndex((l) => l.some((x) => x.toLowerCase() === s.toLowerCase()));
  const MON = MONTHS.flat().sort((a, b) => b.length - a.length).flatMap((m) => [m, m.toUpperCase()]).join('|');
  const TOKEN = new RegExp(`(?<money>[-−+±]?\\s?\\bRp\\.?\\s?[-−]?\\d(?:[\\d.,]*\\d)?(?:\\s?(?:jt|juta|rb|ribu|miliar|M|K)(?![A-Za-z]))?)|(?<date>\\b(?:(\\d{1,2})\\s)?(${MON})(?:\\s(\\d{4}))?(?![A-Za-z]))|(?<num>\\d(?:[\\d.,:]*\\d)?(?:\\s?(?:jt|rb)(?![A-Za-z]))?)`, 'g');
  const UNIT = { jt: 1e6, juta: 1e6, rb: 1e3, ribu: 1e3, miliar: 1e9, M: 1e9, K: 1e3 };
  const EN_UNIT = { jt: 'M', juta: 'M', rb: 'K', ribu: 'K', miliar: 'B', M: 'B', K: 'K' };
  // "1.234.567", "1,234,567", "421.7" and "4,5" are all used on the pages
  function toNumber(s) {
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ''));
    const at = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    return at < 0 ? Number(s) : Number(`${s.slice(0, at).replace(/[.,]/g, '')}.${s.slice(at + 1)}`);
  }
  const local = (s) => (lang === 'id' ? s : /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) ? s.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.')) : s.replace(/^(\d+),(\d{1,2})$/, '$1.$2'));
  function cash(idr, short) {
    const sign = idr < 0 ? '−' : '', a = Math.abs(idr) / (cur === 'USD' ? fx.usd : fx.krw), mark = CURS[cur][0];
    if (short) {
      if (cur === 'KRW' && lang === 'ko') return `${sign}₩${a >= 1e8 ? `${(a / 1e8).toFixed(1)}억` : a >= 1e4 ? `${Math.round(a / 1e4).toLocaleString('en-US')}만` : Math.round(a).toLocaleString('en-US')}`;
      for (const [v, u] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (a >= v) return `${sign}${mark}${(a / v).toFixed(1)}${u}`;
    }
    return `${sign}${mark}${a.toLocaleString('en-US', cur === 'USD' ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
  }
  function token(m, g) {
    if (g.money) {
      const p = m.match(/^([-−+±]?)(\s?)Rp\.?\s?([-−]?)(\d(?:[\d.,]*\d)?)(\s?)([A-Za-z]+)?$/);
      if (!p) return m;
      const [, sign, gap, minus, n, sp, unit] = p;
      if (foreign()) return `${sign}${gap}${cash((minus ? -1 : 1) * toNumber(n) * (UNIT[unit] || 1), !!unit)}`;
      return lang === 'id' ? m : `${sign}${gap}Rp ${minus}${local(n)}${unit ? `${sp}${EN_UNIT[unit]}` : ''}`;
    }
    if (g.date) {
      const p = m.match(/^(?:(\d{1,2})\s)?([A-Za-z]+)(?:\s(\d{4}))?$/), i = p ? monthNo(p[2]) : -1;
      if (lang === 'id' || i < 0) return m;
      if (lang === 'ko') return [p[3] && `${p[3]}년`, `${i + 1}월`, p[1] && `${p[1]}일`].filter(Boolean).join(' ');
      const name = p[2].length <= 4 && !/^(juni|juli)$/i.test(p[2]) ? EN[i].slice(0, 3) : EN[i];
      return [p[1], p[2] === p[2].toUpperCase() ? name.toUpperCase() : name, p[3]].filter(Boolean).join(' ');
    }
    if (lang === 'id') return m;
    const p = m.match(/^([\d.,:]+)(\s?)(jt|rb)?$/);
    return p ? `${local(p[1])}${p[3] ? `${p[2]}${EN_UNIT[p[3]]}` : ''}` : m;
  }
  // text -> key with #, and the tokens in the language and currency that is shown
  function cut(s) {
    const list = [];
    const key = s.replace(TOKEN, (...a) => { list.push(token(a[0], a[a.length - 1])); return '#'; });
    return { key, list };
  }
  const fill = (s, list) => { let i = 0; return s.replace(/\{(\d)\}|#/g, (m, n) => (n ? list[n - 1] : list[i++]) ?? ''); };

  // ---------- dictionary ----------
  const tidy = (s) => s.replace(/\s+/g, ' ').trim();
  let dict = null, wild = [];
  function build() {
    dict = new Map(); wild = [];
    (window.BALLOP_DICT || []).forEach(([src, en, ko]) => {
      const row = { en: en || src, ko: ko || en || src };
      if (src.includes('*')) { wild.push([new RegExp(`^${src.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`), row]); return; }
      const key = tidy(src).replace(TOKEN, '#');
      dict.set(key, row);
      if (!dict.has(key.toLowerCase())) dict.set(key.toLowerCase(), row);
    });
  }
  const missing = new Set(); // what has no translation, for checking (I18N.missing())
  const SEPS = [/(\s*[\n·|•→]\s*)/, /(\s+[–—]\s+)/, /(\s*[()]\s*)/, /((?<=[a-z0-9#])[.!?]\s+(?=[A-Z0-9#]))/, /(:\s+)/, /(\s+\/\s+|\s+\+\s+|;\s+)/, /(,\s+)/];
  // key -> translated key; null when nothing in it is known
  function look(key, deep = 0) {
    if (!/[A-Za-z]{2}/.test(key.replace(/#/g, ''))) return key;
    const hit = dict.get(key) || dict.get(key.toLowerCase());
    if (hit) return hit[lang];
    const edge = key.match(/^([^A-Za-z0-9#(]*)(.*?)([^A-Za-z0-9#)%]*)$/);
    if (edge && (edge[1] || edge[3]) && edge[2]) { const x = look(edge[2], deep + 1); return x === null ? null : edge[1] + x + edge[3]; }
    for (const [re, row] of wild) { const m = key.match(re); if (m) { let i = 1; return row[lang].replace(/\*/g, () => { const part = m[i++]; return look(part, deep + 1) ?? part; }); } }
    if (deep < 7) for (const sep of SEPS) {
      const parts = key.split(sep);
      if (parts.length < 3) continue;
      const done = parts.map((p, i) => (i % 2 || !p ? p : look(p, deep + 1)));
      const known = done.filter((x, i) => !(i % 2) && x && /[A-Za-z]{2}/.test(parts[i])).length;
      if (known && (sep !== SEPS[6] || done.every((x) => x !== null)) && !parts.some((p, i) => !(i % 2) && /\{\d\}/.test(done[i] || ''))) return done.map((x, i) => x ?? parts[i]).join('');
    }
    return null;
  }
  const cache = new Map();
  function tr(text) {
    if (!active() || !/[A-Za-z0-9]/.test(text)) return text;
    const old = cache.get(text);
    if (old !== undefined) return old;
    const [, a, body, b] = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const { key, list } = cut(body);
    let out = key;
    if (lang !== 'id') {
      const x = look(tidy(key));
      if (x === null) missing.add(tidy(key)); else out = x;
    }
    out = a + fill(out, list) + b;
    if (cache.size > 20000) cache.clear();
    cache.set(text, out);
    return out;
  }

  // ---------- the page ----------
  const nodes = new WeakMap(), attrs = new WeakMap(), ATTR = ['placeholder', 'title', 'aria-label', 'alt'];
  const SKIP = 'script, style, textarea, code, pre, noscript, [data-noi18n], [contenteditable="true"]';
  function text(node) {
    const p = node.parentElement;
    if (!p || !node.data.trim()) return;
    const rec = nodes.get(node);
    if ((!rec && !active()) || p.closest(SKIP)) return;
    const src = rec && rec.out === node.data ? rec.src : node.data;
    const idr = p.getAttribute('data-idr');
    const out = !active() ? src : idr && foreign() ? cash(Number(idr) || 0, true) : tr(src);
    // the text of an option without a value is what gets saved, so that value is kept first
    if (p.tagName === 'OPTION' && !p.hasAttribute('value') && out !== src) p.setAttribute('value', tidy(src));
    nodes.set(node, { src, out });
    if (out !== node.data) node.data = out;
  }
  function attr(el, name) {
    const v = el.getAttribute(name);
    let rec = attrs.get(el);
    if (!v || (!rec && !active()) || el.closest('script, style, [data-noi18n]')) return;
    if (!rec) attrs.set(el, (rec = {}));
    const src = rec[name] && rec[name].out === v ? rec[name].src : v, out = active() ? tr(src) : src;
    rec[name] = { src, out };
    if (out !== v) el.setAttribute(name, out);
  }
  function walk(root) {
    if (root.nodeType === 3) { text(root); return; }
    if (root.nodeType !== 1) return;
    ATTR.forEach((a) => { if (root.hasAttribute(a)) attr(root, a); });
    root.querySelectorAll(ATTR.map((a) => `[${a}]`).join()).forEach((el) => ATTR.forEach((a) => { if (el.hasAttribute(a)) attr(el, a); }));
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = [];
    while (it.nextNode()) list.push(it.currentNode);
    list.forEach(text);
  }
  let watching = false, title = null;
  const watcher = new MutationObserver((list) => list.forEach((m) => {
    if (m.type === 'characterData') text(m.target);
    else if (m.type === 'attributes') { if (m.attributeName === 'data-idr') walk(m.target); else attr(m.target, m.attributeName); } else m.addedNodes.forEach(walk);
  }));
  function apply() {
    // count-up numbers write their last value first, otherwise they could stop halfway
    document.dispatchEvent(new CustomEvent('i18n:before'));
    cache.clear(); missing.clear();
    if (!dict) build();
    document.documentElement.lang = lang;
    if (!watching && active()) { watching = true; watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTR, 'data-idr'] }); }
    walk(document.body);
    if (title === null || document.title !== title.out) title = { src: document.title };
    title.out = active() ? tr(title.src) : title.src;
    document.title = title.out;
    draw();
    document.dispatchEvent(new CustomEvent('i18n:change', { detail: { lang, cur } }));
  }
  ['alert', 'confirm', 'prompt'].forEach((f) => { const old = window[f].bind(window); window[f] = (m, ...rest) => old(m === undefined ? m : tr(String(m)), ...rest); });

  // ---------- exchange rate ----------
  let asking = null;
  function rates() {
    if (!asking) asking = fetch('/api/rates').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((x) => {
      asking = null;
      if (okFx(x)) { const changed = !fx || fx.date !== x.date || fx.usd !== x.usd || fx.krw !== x.krw; fx = { date: x.date, usd: x.usd, krw: x.krw }; write('ballopFx', JSON.stringify(fx)); return changed; }
      return false;
    });
    return asking;
  }

  // ---------- buttons ----------
  const UI = {
    id: { lang: 'Bahasa', cur: 'Mata uang', wait: 'Mengambil kurs…', none: 'Kurs belum bisa diambil. Coba lagi nanti.', note: 'Nilai perkiraan dengan kurs ini. Pembayaran, isian form, PDF, dan Excel tetap Rupiah.', rate: 'Kurs' },
    en: { lang: 'Language', cur: 'Currency', wait: 'Getting the exchange rate…', none: 'The exchange rate is not available. Please try again later.', note: 'Estimates at this rate. Payments, form inputs, PDF and Excel files stay in Rupiah.', rate: 'Rate' },
    ko: { lang: '언어', cur: '통화', wait: '환율을 가져오는 중…', none: '환율을 가져올 수 없습니다. 나중에 다시 시도해 주세요.', note: '이 환율로 계산한 예상 금액입니다. 결제, 입력값, PDF, 엑셀은 루피아로 유지됩니다.', rate: '환율' },
  };
  const bars = [];
  let message = '';
  function draw() {
    const u = UI[lang];
    const rate = fx ? `${u.rate} ${fx.date}: $1 = Rp ${Math.round(fx.usd).toLocaleString('en-US')} · ₩1 = Rp ${fx.krw.toFixed(2)}` : '';
    const menu = (kind, all, on) => Object.entries(all).map(([k, [a, b]]) => `<button type="button" role="menuitemradio" aria-checked="${k === on}" data-${kind}="${k}"><b>${a}</b><span>${b}</span><i>${k === on ? '✓' : ''}</i></button>`).join('');
    bars.forEach((el) => {
      const open = el.querySelector('[aria-expanded="true"]')?.dataset.open, focus = el.contains(document.activeElement) ? open : '';
      el.innerHTML = `<div><button type="button" class="i18n-b" data-open="lang" aria-haspopup="menu" aria-expanded="${open === 'lang'}" aria-label="${u.lang}: ${LANGS[lang][1]}" title="${u.lang}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>${LANGS[lang][0]}</button><div class="i18n-m" role="menu" aria-label="${u.lang}"${open === 'lang' ? '' : ' hidden'}>${menu('lang', LANGS, lang)}</div></div>
        <div><button type="button" class="i18n-b" data-open="cur" aria-haspopup="menu" aria-expanded="${open === 'cur'}" aria-label="${u.cur}: ${cur}" title="${u.cur}">${cur}</button><div class="i18n-m" role="menu" aria-label="${u.cur}"${open === 'cur' ? '' : ' hidden'}>${menu('cur', CURS, cur)}<p role="status">${message || [rate, u.note].filter(Boolean).join('<br>')}</p></div></div>`;
      if (focus) el.querySelector(`[data-open="${focus}"]`).focus();
    });
  }
  const shut = (not) => bars.forEach((el) => el.querySelectorAll('[data-open]').forEach((b) => { if (b !== not) { b.setAttribute('aria-expanded', 'false'); b.nextElementSibling.hidden = true; } }));
  async function pickCur(v) {
    if (v !== 'IDR' && !fx) { message = UI[lang].wait; draw(); await rates(); }
    message = v !== 'IDR' && !fx ? UI[lang].none : '';
    if (message) { draw(); return; }
    cur = v; write('ballopCur', cur); shut(); apply();
  }
  function bar(place) {
    const el = document.createElement('div');
    el.className = 'i18n'; el.setAttribute('data-noi18n', '');
    place(el);
    if (!el.isConnected) return;
    bars.push(el);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.open) {
        const on = b.getAttribute('aria-expanded') !== 'true', m = b.nextElementSibling;
        shut();
        message = '';
        b.setAttribute('aria-expanded', String(on)); m.hidden = !on;
        if (on) { m.style.right = '0'; m.style.left = 'auto'; const x = m.getBoundingClientRect().left; if (x < 8) m.style.right = `${x - 8}px`; }
        if (on && b.dataset.open === 'cur' && !fx) rates().then((c) => c && draw());
      } else if (b.dataset.lang) { lang = b.dataset.lang; write('ballopLang', lang); write('erpLang', lang); shut(); apply(); } else if (b.dataset.cur) pickCur(b.dataset.cur);
    });
  }
  document.addEventListener('click', () => shut());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(); });
  const css = document.createElement('style');
  css.textContent = `.i18n{display:flex;align-items:center;gap:6px;flex:none}.i18n>div{position:relative}
  .i18n .i18n-b{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:0 12px;border:1px solid rgba(120,135,150,.45);border-radius:999px;background:rgba(255,255,255,.92);color:#10151a;font:700 13px/1 Inter,system-ui,sans-serif;letter-spacing:0;cursor:pointer;white-space:nowrap}
  .i18n .i18n-b:hover{background:#fff}.i18n button:focus-visible{outline:2px solid #0c8fc0;outline-offset:2px}.i18n svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8}
  .i18n .i18n-m{position:absolute;top:calc(100% + 8px);right:0;z-index:999;width:236px;padding:6px;border-radius:16px;background:#fff;color:#10151a;box-shadow:0 16px 40px rgba(8,25,40,.28);text-align:left}.i18n .i18n-m[hidden]{display:none}
  .i18n .i18n-m button{display:flex;align-items:center;gap:10px;width:100%;min-height:42px;padding:8px 10px;border:0;border-radius:11px;background:none;color:inherit;font:600 14px/1.2 Inter,system-ui,sans-serif;letter-spacing:0;text-transform:none;text-align:left;cursor:pointer}
  .i18n .i18n-m button:hover,.i18n .i18n-m [aria-checked=true]{background:#eef4f8}.i18n .i18n-m b{width:26px}.i18n .i18n-m span{flex:1}.i18n .i18n-m i{font-style:normal;color:#0b7a4b}
  .i18n .i18n-m p{margin:6px 10px 8px;font:500 11.5px/1.45 Inter,system-ui,sans-serif;letter-spacing:0;text-transform:none;color:#56616c}
  .i18n-float{position:fixed;top:14px;right:14px;z-index:998}
  @media(max-width:640px){.i18n{gap:4px}.i18n .i18n-b{min-height:36px;padding:0 9px;font-size:12px}.i18n .i18n-b svg{display:none}}`;
  document.head.append(css);

  function start() {
    const $ = (s) => document.querySelector(s);
    const before = (s) => { const t = $(s); if (t) bar((el) => t.before(el)); return !!t; };
    // admin: the top bar, the phone bar and the login page; website: next to the cart / menu button
    if ($('#tintBtn')) {
      before('#tintBtn');
      if ($('.mobile-bar')) bar((el) => $('.mobile-bar').append(el));
      const login = $('#login');
      if (login) bar((el) => { el.classList.add('i18n-float'); login.append(el); });
    } else if (!before('#cart') && !before('#burger')) {
      const head = $('header');
      bar((el) => { if (head) { el.style.marginLeft = 'auto'; head.append(el); } else { el.classList.add('i18n-float'); document.body.append(el); } });
    }
    apply();
    if (cur !== 'IDR') rates().then((changed) => { if (changed) apply(); else if (!fx) { cur = 'IDR'; apply(); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // source(el): the text as written, for code that uses a label as a key
  window.I18N = { active, tr, lang: () => lang, cur: () => cur, missing: () => [...missing], source: (el) => [...el.childNodes].map((x) => (x.nodeType === 3 ? (nodes.get(x)?.out === x.data ? nodes.get(x).src : x.data) : x.textContent)).join('') };
})();
