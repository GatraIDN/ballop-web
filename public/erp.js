// GTS Global ERP, Ballop version (/erp). Markup, classes and texts follow the HQ ERP one to one (erp.css = HQ stylesheet).
// Added: the marketplace fee (GMV - MP fee = revenue settle) and an Edit link on saved rows.
// Formulas: erp-calc.js. Rules and change log: lib/erp.js.
(() => {
  const C = window.ErpCalc, MI = window.MarketImport, t = window.erpT;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // translated text with numbers filled in: tf('Produk: {0}', 5)
  const tf = (s, ...a) => a.reduce((x, v, i) => x.replace(`{${i}}`, v), t(s));
  const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // Jakarta
  const SS = { get() { try { return sessionStorage.getItem('ballop-admin') || ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem('ballop-admin', v) : sessionStorage.removeItem('ballop-admin'); } catch { /* private mode */ } } };
  const NAMES = ['warehouses', 'products', 'channels', 'banks', 'categories', 'sales', 'incomes', 'deposits', 'expenses', 'trades', 'moves', 'closings', 'settings'];
  const ENTITY = 'PT GTS Global Indonesia';

  let token = SS.get(), me = null, db = {}, view = 'dash', busy = false;
  let cur = window.erpLang() === 'ko' ? 'KRW' : 'IDR';
  let fx = { asked: today(), date: '', rate: 0, usd: 0 }; // rate = KRW for 100 IDR, usd = IDR for 1 USD
  let range = { from: `${today().slice(0, 7)}-01`, to: today() };
  const ui = { sale: 'Produk', stock: 'now', filter: '', whFilter: '', mode: 'split', pct: 58, creator: '', bulk: '', closing: today() };
  const form = {}; // what is typed in each page's form, kept while the page is redrawn
  let files = []; // attachments of the open form

  const conf = () => db.settings[0] || {};
  const num = (v) => Math.round(C.n(v)).toLocaleString('en-US');
  const idr = (v) => { const y = Math.round(C.n(v)); return `${y < 0 ? '-' : ''}Rp ${Math.abs(y).toLocaleString('en-US')}`; };
  const krw = (v) => { const y = Math.round(C.n(v) * fx.rate / 100); return fx.rate ? `${y < 0 ? '-' : ''}₩${Math.abs(y).toLocaleString('en-US')}` : '₩–'; };
  const usd = (v) => { const y = C.n(v) / fx.usd; return `${y < 0 ? '-' : ''}$${Math.abs(y).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
  const won = () => (cur === 'KRW' && fx.rate > 0) || (cur === 'USD' && fx.usd > 0); // another currency is shown
  const rp = (v) => (!won() ? idr(v) : cur === 'USD' ? usd(v) : krw(v));
  const amt = (v, sign = '') => `<span class="amt-primary">${sign}${rp(v)}</span>${won() ? `<div class="amt-orig">(${sign}${idr(v)})</div>` : ''}`;
  const pct = (a, b) => `${(b ? a / b * 100 : 0).toFixed(1)}%`;
  const isAdmin = () => !!me && me.user.roles.includes('admin');
  const inR = (d) => C.inRange(d, range.from, range.to);

  function toast(msg, err) {
    const el = $('#toast');
    el.textContent = msg; el.className = `toast on${err ? ' err' : ''}`;
    clearTimeout(toast.id); toast.id = setTimeout(() => { el.className = 'toast'; }, err ? 7000 : 4000);
  }
  async function api(path, opts = {}) {
    const res = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` } });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) { logout(); throw new Error(t('Sesi habis, login lagi')); }
    if (!res.ok) throw new Error(body.error || `Error ${res.status}`);
    return body;
  }
  const post = (path, data) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const pull = async (...n) => { const got = await Promise.all(n.map((c) => api(`/api/erp?c=${c}`))); n.forEach((c, i) => { db[c] = got[i]; }); };
  async function save(c, rows, del = [], why = '') {
    const r = await post('/api/erp', { c, rows, del: del.map((x) => ({ id: x.id, rev: x.rev })), why });
    const m = new Map(db[c].map((x) => [x.id, x]));
    r.rows.forEach((x) => m.set(x.id, x));
    r.deleted.forEach((id) => m.delete(id));
    db[c] = [...m.values()];
    return r;
  }
  // one action at a time, so a double click cannot save twice
  async function run(fn) {
    if (busy) return;
    busy = true; document.body.style.cursor = 'progress';
    try { await fn(); } catch (e) { toast(e.message, true); } finally { busy = false; document.body.style.cursor = ''; }
  }
  async function loadFx(date) {
    fx.asked = date;
    // the KRW->IDR rate has more digits than IDR->KRW, so it is turned around
    const r = await fetch(`https://api.frankfurter.dev/v1/${date}?base=KRW&symbols=IDR,USD`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r && r.rates && r.rates.IDR) fx = { asked: date, date: r.date, rate: 100 / r.rates.IDR, usd: r.rates.USD ? r.rates.IDR / r.rates.USD : 0 };
    else { fx = { asked: date, date: conf().krwDate || '', rate: C.n(conf().krw), usd: 0 }; throw new Error(t('Kurs tanggal ini tidak bisa diambil.')); }
  }

  // ---------- small helpers ----------
  const product = (sku) => db.products.find((p) => p.sku === sku);
  const variant = (p) => [p.color, p.size].filter(Boolean).join('/');
  const label = (sku) => { const p = product(sku); return p ? `${p.name} · ${variant(p)}` : ''; };
  const stockNow = () => C.stock(db);
  const amount = (v) => { const x = C.parseAmount(v); return Number.isNaN(x) ? 0 : x; };
  const need = (ok, msg) => { if (!ok) throw new Error(t(msg)); };
  const number = (v, l, min = 0) => { const x = C.parseAmount(v); if (Number.isNaN(x) || x < min) throw new Error(`${t(l)}: ${t('angkanya tidak benar')}`); return x; };
  const whType = (w) => ({ OFFLINE_STORE: 'OFFLINE_STORE', THIRD_PARTY: 'THIRD_PARTY', DEFECTIVE: 'DEFECTIVE' }[w.type] || (w.type === 'Toko Offline' ? 'OFFLINE_STORE' : 'MAIN_WAREHOUSE'));
  const isStore = (w) => whType(w) === 'OFFLINE_STORE';
  const whTag = (w) => ({ MAIN_WAREHOUSE: t('Gudang Utama'), OFFLINE_STORE: t('Toko Offline'), THIRD_PARTY: '3PL', DEFECTIVE: t('Gudang Retur/Rusak') }[whType(w)]);
  const whList = () => [...db.warehouses].sort((a, b) => a.name.localeCompare(b.name));
  const skuList = () => [...db.products].sort((a, b) => a.sku.localeCompare(b.sku));
  // rows with money or stock that would go below zero are refused
  function checkStock(rows, oldIds = []) {
    const st = C.stock({ ...db, sales: db.sales.filter((x) => !oldIds.includes(x.id)), moves: db.moves.filter((x) => !oldIds.includes(x.id)) });
    const want = {};
    rows.forEach((r) => {
      const q = r.type === 'Mutasi' ? r.qty : r.deduct && r.status !== 'Batal' ? r.qty - (r.restock ? C.n(r.refund) : 0) : 0;
      if (q) want[C.stockKey(r.sku, r.wh)] = (want[C.stockKey(r.sku, r.wh)] || 0) + q;
    });
    Object.entries(want).forEach(([k, q]) => { if (q > (st.get(k) || 0)) { const [sku, wh] = k.split('|'); throw new Error(`${t('Stok tidak cukup')}: ${sku}, ${wh} (${num(st.get(k) || 0)} < ${num(q)})`); } });
  }
  // an order or payout that is already stored must not be entered a second time
  const saleClash = (r) => r.orderId && db.sales.some((x) => C.orderKey(x) === C.orderKey(r) && (x.key.startsWith('o:') || x.key === r.key));
  const incClash = (r) => r.orderId && db.incomes.some((x) => C.orderKey(x) === C.orderKey(r) && x.kind === r.kind && (x.key.startsWith('s:') || x.key === r.key));
  const saleKey = (r) => `m:${r.channel}|${r.orderId}|${r.type === 'Komisi Live' ? 'live' : r.sku || `${r.name}|${r.size}`}`;
  const incKey = (r) => `m:${r.kind}|${r.channel}|${r.orderId}|${r.date}`;
  const autoNo = (p, d) => `${p}-${d.slice(2).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

  // ---------- HTML pieces (same structure as HQ) ----------
  const opt = (v, l, sel) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(l)}</option>`;
  let uid = 0;
  const field = (l, html, cls = '', style = '') => { const own = (html.match(/^<[^>]* id="([^"]+)"/) || [])[1], id = own || `f${++uid}`; return `<div class="field ${cls}"${style ? ` style="${style}"` : ''}><label for="${id}">${t(l)}</label>${own ? html : html.replace(/^<(input|select|textarea)/, `<$1 id="${id}"`)}</div>`; };
  const linkField = (l, link, act, html, extra = '') => { const id = `f${++uid}`; return `<div class="field col-span-2"><label for="${id}"><span>${t(l)}</span><span>${extra}<button type="button" class="btn-link" data-act="creator" data-id="${act}">${t(link)}</button></span></label>${html.replace(/^<select/, `<select id="${id}"`)}</div>`; };
  const val = (k, d = '') => { const f = (form[view] = form[view] || {}); if (f[k] === undefined) f[k] = d; return f[k]; };
  const inp = (k, type, d = '', ph = '') => `<input type="${type}" data-k="${k}" value="${esc(val(k, d))}"${ph ? ` placeholder="${esc(t(ph))}"` : ''}${type === 'number' ? ' step="any"' : ''}>`;
  const sel = (k, options, d) => { let v = val(k, d ?? (options[0] || [''])[0]); if (!options.some((o) => String(o[0]) === String(v))) { v = (options[0] || [''])[0]; form[view][k] = v; } return `<select data-k="${k}">${options.map((o) => opt(o[0], o[1], v)).join('')}</select>`; };
  const kpi = (l, v, sub = '', cls = '') => `<div class="kpi-card ${cls}"><div class="kpi-label">${l}</div><div class="kpi-val">${v}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ''}</div>`;
  const badge = (s, c) => `<span class="badge badge-${c}">${esc(s)}</span>`;
  const editBtn = (c, id) => `<button type="button" class="btn-link edit-link" data-act="edit" data-c="${c}" data-id="${esc(id)}">${t('Edit')}</button>`;
  const PRESET = [['Hari Ini', () => today()], ['7 Hari', () => C.addDays(today(), -6)], ['Bulan Ini', () => `${today().slice(0, 7)}-01`], ['30 Hari', () => C.addDays(today(), -29)], ['3 Bulan', () => C.addDays(today(), -89)], ['Semua', () => '']];
  function periodBar() {
    const on = (i) => { const a = PRESET[i][1](); return range.from === a && range.to === (a ? today() : ''); };
    return `<div class="period-filter-bar"><div class="period-filter-left"><span class="period-filter-label">${t('📅 Periode Tanggal')}</span><input type="date" class="period-date-input" data-range="from" value="${range.from}" aria-label="${t('Dari tanggal')}"><span style="color:#64748b;font-weight:700;">~</span><input type="date" class="period-date-input" data-range="to" value="${range.to}" aria-label="${t('Sampai tanggal')}"></div>
      <div class="period-filter-presets">${PRESET.map((p, i) => `<button type="button" class="btn btn-xs${on(i) ? ' btn-primary' : ''}" data-act="preset" data-i="${i}">${t(p[0])}</button>`).join('')}</div></div>`;
  }
  const periodText = () => `(${range.from || '–'} ~ ${range.to || '–'})`;
  // HQ ledger: rows, a subtotal per day, a grand total. cols: [label, cls, html(row), csv(row), total(rows) | null]
  let csv = null;
  function ledger(o) {
    const { title, rows, cols, empty, dated = true, act = true, word = 'Subtotal Harian' } = o;
    if (act) csv = { title, rows, cols };
    const firstSum = Math.max(1, cols.findIndex((c) => c[4]));
    const total = (list, cls, text) => `<tr class="${cls}"><td colspan="${firstSum}">${text}</td>${cols.slice(firstSum).map((c) => `<td class="${c[1]}">${c[4] ? c[4](list) : ''}</td>`).join('')}</tr>`;
    let body = '';
    if (dated && cols.some((c) => c[4])) {
      const days = new Map();
      rows.forEach((r) => { if (!days.has(r.date)) days.set(r.date, []); days.get(r.date).push(r); });
      days.forEach((list, d) => { body += list.map((r) => `<tr>${cols.map((c) => `<td class="${c[1]}">${c[2](r)}</td>`).join('')}</tr>`).join('') + total(list, 'ledger-subtotal-row', `📅 ${d} ${t(word)} (${num(list.length)} trx${o.note ? ` · ${o.note(list)}` : ''})`); });
    } else body = rows.map((r) => `<tr>${cols.map((c) => `<td class="${c[1]}">${c[2](r)}</td>`).join('')}</tr>`).join('');
    return `<div class="panel"><div class="panel-head"><h3 class="panel-title">${t(title)} (${num(rows.length)})</h3>${act ? `<button type="button" class="btn btn-sm" data-act="csv">${t('📥 Unduh CSV (Excel)')}</button>` : ''}</div>${dated ? periodBar() : ''}
      <div class="table-wrap"><table class="data-table"><thead><tr>${cols.map((c) => `<th class="${c[1]}">${t(c[0])}</th>`).join('')}</tr></thead><tbody>${body || `<tr><td colspan="${cols.length}" style="text-align:center;color:#64748b;padding:22px;">${t(empty)}</td></tr>`}</tbody>
      ${dated && rows.length && cols.some((c) => c[4]) ? `<tfoot>${total(rows, 'ledger-grandtotal-row', `∑ ${t(o.grand || 'Total Periode')} (${range.from || '–'} ~ ${range.to || '–'} · ${num(rows.length)} trx${o.note ? ` · ${o.note(rows)}` : ''})`)}</tfoot>` : ''}</table></div></div>`;
  }
  const sumBy = (fn) => (rows) => rows.reduce((a, r) => a + C.n(fn(r)), 0);
  const money = (l, fn, cls = '', show = null) => [l, `num ${cls}`, (r) => (show && show(r)) || amt(fn(r)), (r) => Math.round(C.n(fn(r))), (rows) => `<strong>${rp(sumBy(fn)(rows))}</strong>`];
  const text = (l, fn, html) => [l, '', html || ((r) => esc(fn(r))), fn, null];
  const noCell = (r, no) => `<strong>${esc(r.date)}</strong><div style="font-size:11px;color:#64748b;">${esc(no)}</div>`;
  const fileLinks = (list) => (list && list.length ? list.map((u, i) => `<a class="badge badge-info" href="${esc(u)}" target="_blank" rel="noopener">📎 ${i + 1}</a>`).join(' ') : badge('-', 'neutral'));

  function split(left, right, count) {
    const tabs = [['split', '◫ Layar Terpisah (Geser Batas Lebar)'], ['form', '✏️ Fokus Form Input (Layar Penuh)'], ['ledger', '📋 Fokus Buku Besar (Layar Penuh)']];
    return `<div class="layout-mode-bar"><div class="layout-tabs">${tabs.map(([id, l]) => `<button type="button" class="layout-tab${ui.mode === id ? ' active' : ''}" data-act="mode" data-id="${id}">${t(l)}${id === 'ledger' ? ` (${num(count)})` : ''}</button>`).join('')}</div>
      ${ui.mode === 'split' ? `<div class="layout-bar-right"><span class="layout-hint">${t('↔ Geser garis tengah ke kiri/kanan untuk mengatur lebar form')}</span>${[38, 48, 58].map((p) => `<button type="button" class="btn btn-xs" data-act="ratio" data-p="${p}">${p}:${p === 48 ? 52 : 100 - p}</button>`).join('')}</div>` : ''}</div>
      ${ui.mode === 'form' ? `<div class="single-pane-full">${left}</div>` : ui.mode === 'ledger' ? `<div class="single-pane-full">${right}</div>`
      : `<div class="split-resizable" style="--left-pct: ${ui.pct}%;"><div class="split-pane-left">${left}</div><div class="split-resizer"><span class="resizer-grip">⋮</span></div><div class="split-pane-right">${right}</div></div>`}`;
  }
  const panel = (title, body) => `<div class="panel"><div class="panel-head"><h3 class="panel-title">${t(title)}</h3></div><div class="panel-body">${body}</div></div>`;
  function bulkBar(g) {
    const title = UP[g].title;
    if (ui.bulk !== g) return `<div class="bulk-launch-bar"><div class="bulk-launch-info"><strong>${t(title)}</strong><span>${t('Unduh template Excel (.xlsx) dalam Bahasa Indonesia untuk mengunggah data sekaligus.')}</span></div><div class="bulk-launch-btns"><button type="button" class="btn btn-sm" data-act="tpl" data-g="${g}">${t('📥 Unduh Excel Contoh (.xlsx)')}</button><button type="button" class="btn btn-sm btn-primary" data-act="bulk" data-g="${g}">${t('📤 Buka Upload Excel')}</button></div></div>`;
    const p = form.bulk;
    return `<div class="bulk-drawer-card"><div class="bulk-drawer-head"><div><div class="bulk-drawer-title">${t(title)} (IDR)</div><div class="bulk-drawer-sub">${t('① Klik [Unduh Template Excel] → ② Isi data di Excel → ③ Seret atau pilih file .xlsx/.csv di bawah (Kanal/Gudang/Rekening baru otomatis dibuat)')}</div></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn btn-sm" data-act="tpl" data-g="${g}">${t('📥 Unduh Template Excel (.xlsx)')}</button><button type="button" class="btn btn-sm" data-act="bulk" data-g="">${t('✕ Tutup')}</button></div></div>
      ${g === 'sales' ? `<label class="bulk-opt-check"><input type="checkbox" id="bulkcut"${ui.cut ? ' checked' : ''}><span>${t('Potong stok gudang saat ini juga (Tidak dicentang = hanya impor buku besar penjualan masa lalu tanpa mengurangi stok saat ini)')}</span></label>` : ''}
      <div class="bulk-dropzone" data-drop="bulk" data-g="${g}" role="button" tabindex="0"><div style="font-weight:800;font-size:13.5px;color:#0f172a;">${t('📄 Seret file Excel (.xlsx) atau .csv ke sini, atau klik untuk memilih file')}</div><div style="font-size:12px;color:#475569;margin-top:4px;">${t('Baris [CONTOH-HAPUS] akan dilewati secara otomatis.')}</div></div>
      ${p && p.g === g ? `<div class="bulk-preview-box"><div class="bulk-preview-summary"><span>📄 <strong>${esc(p.name)}</strong> · <strong>${num(p.rows.length)}</strong> ${t('baris terbaca')}${p.skipped ? ` · ${num(p.skipped)} ${t('sudah ada, dilewati')}` : ''}</span><span>${p.total === null ? '' : `Total: <strong>${idr(p.total)}</strong>`}</span></div>
        ${p.errors.length ? `<div class="banner banner-err" style="margin:10px 0 0;">${p.errors.slice(0, 8).map(esc).join('<br>')}${p.errors.length > 8 ? `<br>+${p.errors.length - 8}` : ''}</div>` : `<div class="table-wrap" style="max-height:180px;overflow:auto;margin:10px 0;"><table class="data-table"><thead><tr>${p.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${p.rows.slice(0, 6).map((r) => `<tr>${p.cells(r).map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;"><span style="font-size:12px;color:#64748b;">${p.rows.length > 6 ? `+${num(p.rows.length - 6)} ${t('baris lainnya')}` : ''}</span><div style="display:flex;gap:6px;"><button type="button" class="btn btn-sm" data-act="repick">${t('Pilih Ulang')}</button><button type="button" class="btn btn-sm btn-primary" data-act="bulksave"${p.rows.length && !p.errors.length ? '' : ' disabled'}>${t('✓ Konfirmasi & Simpan Manual ke DB')} (${num(p.rows.length)} ${t('baris')})</button></div></div></div>` : ''}</div>`;
  }
  const attItems = (list) => list.map((u, i) => `<div class="att-item">${/\.pdf($|\?)/i.test(u) ? '<div class="att-doc-box">PDF</div>' : `<img class="att-thumb" src="${esc(u)}" alt="">`}<button type="button" class="btn btn-xs" data-act="rmfile" data-i="${i}">✕ ${t('Hapus')}</button></div>`).join('') + (list.length ? `<div style="grid-column:1/-1;font-size:12px;color:#b45309;">${t('Siapa pun yang punya link file bisa membukanya. Jangan upload dokumen rahasia.')}</div>` : '');
  const attach = () => `<div class="field" style="margin-top:20px;"><label><span>${t('📎 Lampiran Faktur / Nota / Foto Bukti')} (<span id="attn">${files.length}</span>)</span></label>
      <div class="dropzone" data-drop="att" role="button" tabindex="0"><div class="dropzone-headline">${t('Lampirkan Faktur/Foto: Tempel Clipboard (Ctrl+V), Seret & Lepas (1 atau Banyak File), atau Klik Pilih')}</div><div class="dropzone-sub">${t('① Tempel tangkapan layar (Ctrl+V) | ② Seret & lepas 1 atau banyak file sekaligus | ③ Klik kotak ini untuk memilih file (Gambar, PDF)')}</div></div><div class="att-list" id="attl">${attItems(files)}</div></div>`;
  function drawFiles() { const n = $$('#attn').pop(), l = $$('#attl').pop(); if (n) n.textContent = files.length; if (l) l.innerHTML = attItems(files); }
  async function addFiles(list) {
    for (const file of list) {
      if (!/^(image\/(png|jpe?g|webp|gif|avif)|application\/pdf)$/.test(file.type)) throw new Error(t('Lampiran harus gambar atau PDF'));
      const target = await post('/api/upload-url', { type: file.type });
      if (target.mode === 'signed') {
        const res = await fetch(target.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type, 'x-upsert': 'false' }, body: file });
        if (!res.ok) throw new Error(`Upload gagal (${res.status})`);
        files.push(target.publicUrl);
      } else files.push((await api('/api/upload', { method: 'POST', headers: { 'Content-Type': file.type }, body: file })).url);
    }
    drawFiles();
  }

  // ---------- inline "add new" boxes ----------
  const creatorBox = (title, body, saveText, style = 'margin-bottom:12px;') => `<div class="inline-creator" style="${style}"><div style="font-weight:800;margin-bottom:8px;">${t(title)}</div><div class="form-grid">${body}</div><div style="margin-top:10px;display:flex;gap:8px;"><button type="button" class="btn btn-sm btn-primary" data-act="create">${t(saveText)}</button><button type="button" class="btn btn-sm" data-act="creator" data-id="">${t('Batal')}</button></div></div>`;
  const GROUPS = ['Logistik & Bea Cukai', 'Pemasaran / Iklan', 'Gaji & SDM', 'Sewa Gudang/Toko & Utilitas', 'Pembelian Barang', 'Pajak & Perizinan', 'Operasional Umum'];
  const CREATOR = {
    channel: () => creatorBox('+ Tambah Kanal Penjualan / Mitra Baru', field('Tipe Kanal', sel('nc1', [['ONLINE', t('ONLINE (Marketplace / Online)')], ['OFFLINE', t('OFFLINE (Toko Offline / Mitra B2B)')]])) + field('Nama Kanal / Perusahaan', inp('nc2', 'text', '', 'Lazada ID / Sogo Jakarta')) + field('Komisi Platform (%)', inp('nc3', 'number', 0)) + field('Siklus Cair (Hari)', inp('nc4', 'number', 7)), 'Simpan & Pilih Kanal'),
    bank: () => creatorBox('+ Tambah Rekening Bank Baru', field('Nama Rekening', inp('nb1', 'text', '', 'BCA Operational')) + field('Nama Bank', inp('nb2', 'text', '', 'BCA / Mandiri')) + field('Nomor Rekening', inp('nb3', 'text', '', '000-000-0000')) + field('Saldo Awal (IDR)', inp('nb4', 'number', 0)), 'Simpan Rekening'),
    category: () => creatorBox('+ Buat Kategori Biaya Baru (Tersimpan Permanen di Daftar)', field('Nama Kategori Biaya', inp('nk1', 'text', '', 'Contoh: Biaya Seeding KOL / Sewa Forklift')) + field('Kelompok Akun', sel('nk2', GROUPS.map((g) => [g, t(g)]))) + `<label style="display:flex;align-items:center;gap:6px;margin-top:8px;font-size:12px;cursor:pointer;"><input type="checkbox" data-k="nk3"${val('nk3', false) ? ' checked' : ''}>${t('Termasuk biaya tetap bulanan')}</label>`, 'Simpan & Pilih Kategori'),
    warehouse: () => `<div class="inline-creator" style="margin-bottom:14px;"><div style="font-weight:800;margin-bottom:8px;">${t('🏢 Tambah Gudang / Toko Offline Baru')}</div><div class="form-grid-3">${field('Tipe Lokasi', sel('nw1', ['MAIN_WAREHOUSE (Gudang Utama)', 'OFFLINE_STORE (Toko Offline / Pop-up)', 'THIRD_PARTY (3PL)', 'DEFECTIVE (Gudang Retur/Rusak)'].map((x) => [x.split(' ')[0], t(x)])))}${field('Kode Lokasi', inp('nw2', 'text', '', 'ID-STR-SBY01'))}${field('Nama Gudang / Toko', inp('nw3', 'text', '', 'Grand Indonesia / Sunter Warehouse'))}${field('Alamat Lengkap', inp('nw4', 'text', '', 'Jakarta Selatan'), 'col-span-2')}
      <div style="display:flex;gap:8px;align-items:end;"><button type="button" class="btn btn-primary" data-act="create">${t('Simpan')}</button><button type="button" class="btn" data-act="creator" data-id="">${t('Tutup')}</button></div></div></div>`,
    sku: () => `<div class="inline-creator" style="margin-bottom:18px;"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;"><div style="font-weight:800;">${t('👟 Tambah Master Produk (SKU) Baru')}</div><button type="button" class="btn btn-sm btn-emerald" data-act="stab" data-id="in">${t('📊 Buka Tabel Excel Input Massal →')}</button></div>
      <div class="form-grid">${field('Kode SKU', inp('np1', 'text', '', 'BLP-SNK-001'))}${field('Nama Produk (Lokal)', inp('np2', 'text', '', 'Sepatu Sneakers ...'))}${field('Nama Produk (Korea)', inp('np3', 'text', '', '밸롭 스니커즈 ...'))}${field('Warna (Color)', inp('np4', 'text', '', 'WHITE / BLACK / BEIGE'))}${field('Ukuran (Size)', inp('np5', 'text', '', '240 / 250 / M / L'))}${field('Harga Pokok (HPP) (IDR)', inp('np6', 'number'))}${field('Harga Jual Default (IDR)', inp('np7', 'number'))}${field('Stok Aman', inp('np8', 'number', 20))}</div>
      <div style="margin-top:14px;display:flex;gap:8px;"><button type="button" class="btn btn-primary" data-act="create">${t('Simpan SKU')}</button><button type="button" class="btn" data-act="creator" data-id="">${t('Tutup')}</button></div></div>`,
  };
  const orNull = (v) => (String(v ?? '').trim() === '' ? null : number(v, 'Harga'));
  async function create() {
    const f = form[view], id = ui.creator;
    if (id === 'channel') {
      need(f.nc2.trim(), 'Nama kanal wajib diisi');
      const r = (await save('channels', [{ name: f.nc2, cat: f.nc1, market: '', feePct: number(f.nc3, 'Komisi Platform (%)'), days: number(f.nc4, 'Siklus Cair (Hari)') }])).rows[0];
      f.channel = r.name; f.cat = '';
    } else if (id === 'bank') {
      need(f.nb1.trim(), 'Nama rekening wajib diisi');
      f.bank = (await save('banks', [{ name: f.nb1, bank: f.nb2, number: f.nb3, opening: number(f.nb4, 'Saldo Awal (IDR)', -Infinity), openDate: '' }])).rows[0].name;
    } else if (id === 'category') {
      need(f.nk1.trim(), 'Nama kategori wajib diisi');
      const r = (await save('categories', [{ name: f.nk1, group: f.nk2, fixed: f.nk3 === true }])).rows[0];
      f.items[f.items.length - 1].category = r.name; if (r.fixed) f.fixed = true;
    } else if (id === 'warehouse') {
      need(f.nw3.trim(), 'Nama gudang wajib diisi');
      await save('warehouses', [{ name: f.nw3, type: f.nw1, code: f.nw2, address: f.nw4 }]);
    } else if (id === 'sku') {
      need(f.np1.trim() && f.np2.trim(), 'Kode SKU dan nama produk wajib diisi');
      await save('products', [{ sku: f.np1, name: f.np2, nameKr: f.np3, color: f.np4, size: f.np5, hpp: orNull(f.np6), price: orNull(f.np7), safe: number(f.np8, 'Stok Aman') }]);
    }
    Object.keys(f).filter((k) => /^n[cbkwp]\d$/.test(k)).forEach((k) => delete f[k]);
    ui.creator = ''; render(); toast(t('Tersimpan'));
  }

  // ---------- sales ----------
  const KINDS = [['Produk', 'Penjualan Produk'], ['Komisi Live', 'Komisi Affiliate Live'], ['Ekspor', 'Penjualan Ekspor'], ['fee', '💰 Income & MP Fee']];
  const KIND_BADGE = { Produk: 'info', 'Komisi Live': 'purple', Ekspor: 'ok' };
  const chanOptions = (cat) => db.channels.filter((c) => !cat || (cat === 'ONLINE' ? c.cat === 'ONLINE' : c.cat !== 'ONLINE')).map((c) => [c.name, c.name]);
  const chanField = () => linkField('Pilih Kanal Penjualan / Mitra', '+ Tambah Kanal Baru', 'channel', sel('channel', chanOptions(val('cat')).length ? chanOptions(val('cat')) : [['', t('-- Tambahkan kanal penjualan terlebih dahulu --')]]), db.channels.some((c) => c.name === val('channel')) ? `<button type="button" class="btn-link" style="margin-right:10px" data-act="editchan">${t('Edit')}</button>` : '');
  const ready = (wh, st) => skuList().filter((p) => (st.get(C.stockKey(p.sku, wh)) || 0) > 0);
  const lineNew = (wh, st) => { const p = ready(wh, st)[0]; return { sku: p ? p.sku : '', qty: 1, refund: 0, price: p && p.price !== null ? p.price : 0 }; };
  function saleForm() {
    const st = stockNow();
    const head = `<div class="form-grid">${field('Tanggal Penjualan', inp('date', 'date', today()))}${field('Filter Kanal', sel('cat', [['', t('Semua Kanal')], ['ONLINE', 'ONLINE'], ['OFFLINE', 'OFFLINE']]))}${chanField()}</div>`;
    const memo = field('Catatan / Memo', inp('note', 'text', '', 'Catatan pesanan atau promo'), '', 'margin-top:10px;');
    const submit = `<button class="btn btn-primary" style="width:100%;margin-top:14px;padding:11px;font-size:13.5px;">${t('✓ Simpan Transaksi Penjualan (Otomatis Potong Stok Gudang)')}</button>`;
    if (ui.sale === 'Komisi Live') {
      return `<form data-form="sale">${head}<div class="panel" style="background:#f5f3ff;border-color:#c4b5fd;margin-top:12px;"><div class="panel-body"><div style="font-weight:800;color:#4c1d95;margin-bottom:10px;">${t('🎥 Input Pendapatan Komisi Siaran Affiliate Live')}</div><div class="form-grid">
        ${field('Nama Host / Kreator / Siaran Live', inp('host', 'text', '', 'Putri Glow TikTok Mega Live'), 'col-span-2')}${field('Total Nilai Transaksi (GMV) (IDR)', inp('liveGmv', 'number', 0))}${field('Persentase Komisi (%)', inp('pct', 'number', 10))}${field('Pendapatan Komisi Bersih (Otomatis / Manual) (IDR)', inp('commission', 'number', 0), 'col-span-2')}</div></div></div>${feeBox()}${memo}${submit}</form>`;
    }
    const whs = whList();
    const whSel = sel('wh', whs.length ? whs.map((w) => [w.name, `[${isStore(w) ? t('Toko Offline') : t('Gudang')}] ${w.name} (${tf('SKU Ready: {0}', ready(w.name, st).length)})`]) : [['', '-']]);
    const wh = val('wh');
    const f = form.sales;
    if (!f.lines || f.linesWh !== wh) { f.lines = [lineNew(wh, st)]; f.linesWh = wh; }
    const list = ready(wh, st);
    const rows = f.lines.map((l, i) => {
      const p = product(l.sku) || {}, q = st.get(C.stockKey(l.sku, wh)) || 0;
      return `<tr data-line="${i}"><td class="sheet-rownum">${i + 1}</td><td class="sheet-td"><select class="sheet-cell" data-l="sku" aria-label="SKU">${list.some((x) => x.sku === l.sku) ? '' : opt(l.sku, l.sku || '-', l.sku)}${list.map((x) => opt(x.sku, `[${x.sku}] ${x.name} · ${variant(x)} (${tf('Stok: {0}', num(st.get(C.stockKey(x.sku, wh))))})`, l.sku)).join('')}</select></td>
        <td class="sheet-ro">${esc(p.color || '-')}</td><td class="sheet-ro">${esc(p.size || '-')}</td><td class="sheet-ro num">${badge(num(q), q >= l.qty ? 'info' : 'err')}</td>
        ${['qty', 'refund', 'price'].map((k) => `<td class="sheet-td"><input class="sheet-cell num" type="number" min="0" step="any" data-l="${k}" value="${esc(l[k])}" aria-label="${k}"></td>`).join('')}
        <td class="sheet-ro num"><strong data-sub>${idr((C.n(l.qty) - C.n(l.refund)) * C.n(l.price))}</strong></td><td class="sheet-act">${f.lines.length > 1 ? `<button type="button" class="sheet-del-btn" data-act="rmline" data-i="${i}" aria-label="${t('Hapus')}">✕</button>` : '-'}</td></tr>`;
    }).join('');
    const c = db.channels.find((x) => x.name === val('channel'));
    return `<form data-form="sale">${head}<div class="doc-section">${field('📦 Pilih Gudang / Toko Pengiriman (Hanya produk berstok di gudang ini yang muncul)', whSel)}</div>
      <div class="doc-section"><div class="excel-toolbar"><div><div class="excel-toolbar-title">${t('📊 Tabel Produk Terjual — Berbasis Stok Gudang & Paste Ctrl+V')} (${f.lines.length})</div><div class="excel-toolbar-hint">${t('💡 Pilih dari stok tersedia, atau salin [SKU · Warna · Ukuran · Qty · Harga] dari Excel (Ctrl+C) lalu tekan Ctrl+V di dalam tabel.')}</div></div>
      <div class="excel-toolbar-btns"><button type="button" class="btn btn-sm btn-primary" data-act="addline" data-n="1">${t('+ Baris')}</button><button type="button" class="btn btn-sm" data-act="addline" data-n="5">${t('+ 5 Baris')}</button><button type="button" class="btn btn-sm" data-act="resetline">${t('↺ Reset')}</button></div></div>
      <div class="excel-sheet-wrap"><table class="excel-sheet" data-sheet="sale"><thead><tr><th style="width:38px;text-align:center;">#</th><th style="min-width:250px;">${t('Pilih Produk Berstok (SKU)')}</th><th style="min-width:76px;">${t('Warna')}</th><th style="min-width:68px;">${t('Ukuran')}</th><th class="num" style="min-width:78px;">${t('Stok')}</th><th class="num" style="min-width:88px;">${t('Terjual')}</th><th class="num" style="min-width:82px;">${t('Refund')}</th><th class="num" style="min-width:120px;">${t('Harga Jual (IDR)')}</th><th class="num" style="min-width:125px;">${t('Subtotal')}</th><th style="width:38px;text-align:center;">✕</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="draft-total-bar" id="saletotal"></div></div>
      ${feeBox()}
      <div class="doc-section form-grid">${field('🚚 Pendapatan Ongkir (IDR)', inp('shipping', 'number', 0))}${field('📅 Estimasi Tanggal Cair', inp('estDate', 'date', C.addDays(val('date'), c ? C.n(c.days) : 0)))}</div>${memo}${submit}</form>`;
  }
  // the one addition to the sales form: order number, marketplace fee, revenue
  function feeBox() {
    return `<div class="doc-section"><div class="fee-box"><div class="fee-box-title">💰 ${t('Rincian Fee Marketplace (GMV − MP Fee = Revenue Settle)')}</div><div class="form-grid">
      ${field('No. Pesanan', inp('orderId', 'text', '', 'Nomor pesanan Shopee / TikTok'))}${field('MP Fee Total (IDR), kosongkan kalau belum cair', inp('fee', 'number'))}${field('Tanggal Cair', inp('payDate', 'date', today()))}</div><div class="draft-total-bar" id="feetotal"></div></div></div>`;
  }
  const draftGmv = () => { const f = form.sales; return ui.sale === 'Komisi Live' ? C.n(f.commission) : f.lines.reduce((a, l) => a + (C.n(l.qty) - C.n(l.refund)) * C.n(l.price), 0); };
  function saleTotals() {
    if (view !== 'sales' || ui.sale === 'fee' || !form.sales) return;
    const f = form.sales, gmv = draftGmv();
    const a = $('#saletotal'), b = $('#feetotal');
    if (a) a.innerHTML = `${t('Disimpan di Server:')} <strong>${idr(gmv + C.n(f.shipping))}</strong> ${t('→ Estimasi KRW:')} <strong>${krw(gmv + C.n(f.shipping))}</strong>`;
    if (b) b.innerHTML = `GMV <strong>${idr(gmv)}</strong> − MP Fee <strong>${idr(f.fee)}</strong> (${pct(C.n(f.fee), gmv)}) = Revenue Settle <strong>${idr(gmv - C.n(f.fee))}</strong>`;
  }
  async function saveSale() {
    const f = form.sales;
    need(f.date, 'Tanggal wajib diisi'); need(f.channel, 'Tambahkan kanal penjualan terlebih dahulu');
    const base = { type: ui.sale, date: f.date, channel: f.channel, orderId: f.orderId.trim() || autoNo(ui.sale === 'Komisi Live' ? 'LIVE' : 'ORD', f.date), note: f.note, status: 'Selesai' };
    let rows;
    if (ui.sale === 'Komisi Live') {
      const g = number(f.liveGmv, 'GMV'), p = number(f.pct, 'Persentase Komisi (%)'), net = number(f.commission, 'Komisi');
      need(g > 0 && net > 0, 'GMV dan komisi wajib diisi');
      rows = [{ ...base, host: f.host, liveGmv: g, pct: Math.round(g * p / 100) === net ? p : net / g * 100 }];
    } else {
      need(f.wh, 'Pilih gudang dulu');
      rows = f.lines.map((l, i) => {
        const p = product(l.sku); need(p, 'Pilih produk di setiap baris');
        const qty = number(l.qty, 'Terjual', 1), refund = number(l.refund, 'Refund'), price = number(l.price, 'Harga');
        need(price > 0, 'Harga jual harus lebih dari 0'); need(refund <= qty, 'Refund tidak boleh lebih dari jumlah terjual');
        return { ...base, wh: f.wh, sku: p.sku, name: p.name, color: p.color, size: p.size, qty, refund, price, shipping: i ? 0 : number(f.shipping, 'Ongkir'), estDate: f.estDate, deduct: true, restock: false };
      });
      need(new Set(rows.map((r) => r.sku)).size === rows.length, 'SKU yang sama cukup satu baris, tambah qty-nya');
      checkStock(rows);
    }
    rows.forEach((r) => { r.key = saleKey(r); });
    need(!rows.some(saleClash), 'Nomor pesanan ini sudah ada, jadi tidak disimpan dobel');
    let pay = null;
    if (String(f.fee).trim() !== '') {
      need(f.payDate, 'Tanggal cair wajib diisi');
      pay = { kind: 'Order', date: f.payDate, orderDate: f.date, orderId: base.orderId, channel: f.channel, gmv: draftGmv() + (ui.sale === 'Komisi Live' ? 0 : C.n(f.shipping)), fee: number(f.fee, 'MP Fee', -Infinity), note: '' };
      pay.key = incKey(pay);
      need(!incClash(pay), 'Income pesanan ini sudah ada, jadi tidak disimpan dobel');
    }
    await save('sales', rows);
    if (pay) { try { await save('incomes', [pay]); } catch (e) { render(); throw new Error(`${t('Order sudah tersimpan, tapi fee-nya gagal. Isi lewat tab Income & MP Fee.')} ${e.message}`); } }
    form.sales = { date: f.date, channel: f.channel, cat: f.cat, wh: f.wh };
    render(); toast(t('Tersimpan'));
  }
  // ---------- income (fee) sheet ----------
  const incNew = () => ({ orderId: '', orderDate: '', gmv: '', fee: '' });
  function feeForm() {
    const f = (form.sales = form.sales || {});
    f.inc = f.inc || [incNew(), incNew(), incNew()];
    const adj = val('incKind', 'Order') === 'Penyesuaian';
    const cells = adj ? ['orderId', 'noteText', 'gmv'] : ['orderId', 'orderDate', 'gmv', 'fee'];
    const heads = adj ? ['No. Referensi', 'Keterangan', 'Nominal (minus = potongan)'] : ['No. Pesanan', 'Tanggal Order', 'GMV (IDR)', 'MP Fee (IDR)'];
    return `<div class="bulk-launch-bar"><div class="bulk-launch-info"><strong>🔄 ${t('Ambil Order & Income Otomatis')}</strong><span>${t('Ada pratinjau sebelum disimpan. Data yang sudah ada tidak dobel.')}</span></div><div class="bulk-launch-btns"><button type="button" class="btn btn-sm" data-act="raw">${t('File Asli Shopee / TikTok')}</button><button type="button" class="btn btn-sm btn-primary" data-act="sync">${t('Ambil dari Data Ballop')}</button></div></div>
      <form data-form="fee"><div class="form-grid">${field('Jenis', sel('incKind', [['Order', t('Income Pesanan')], ['Penyesuaian', t('Penyesuaian (Iklan, Kompensasi, dll.)')]]))}${field('Tanggal Cair', inp('incDate', 'date', today()))}${chanField()}</div>
      <div class="doc-section"><div class="excel-toolbar"><div><div class="excel-toolbar-title">📊 ${t(adj ? 'Tabel Penyesuaian' : 'Tabel Income: GMV − MP Fee = Revenue Settle')} (${f.inc.length})</div><div class="excel-toolbar-hint">💡 ${t(adj ? 'Penyesuaian tidak masuk MP fee. Pakai minus untuk potongan.' : 'Semua fee marketplace digabung jadi satu angka. GMV = harga setelah diskon, dikurangi refund. Bisa paste dari Excel (Ctrl+V).')}</div></div>
      <div class="excel-toolbar-btns"><button type="button" class="btn btn-sm btn-primary" data-act="addinc" data-n="1">${t('+ Baris')}</button><button type="button" class="btn btn-sm" data-act="addinc" data-n="5">${t('+ 5 Baris')}</button><button type="button" class="btn btn-sm" data-act="resetinc">${t('↺ Reset')}</button></div></div>
      <div class="excel-sheet-wrap"><table class="excel-sheet" data-sheet="inc" data-cells="${cells.join(',')}"><thead><tr><th style="width:38px;text-align:center;">#</th>${heads.map((h, i) => `<th class="${cells[i] === 'gmv' || cells[i] === 'fee' ? 'num' : ''}" style="min-width:${i ? 115 : 150}px;">${t(h)}</th>`).join('')}${adj ? '' : `<th class="num">${t('Fee %')}</th><th class="num" style="min-width:120px;">Revenue Settle</th>`}<th style="width:38px;text-align:center;">✕</th></tr></thead>
      <tbody>${f.inc.map((r, i) => `<tr data-line="${i}"><td class="sheet-rownum">${i + 1}</td>${cells.map((k) => `<td class="sheet-td ${k === 'fee' ? 'c-fee' : ''}"><input class="sheet-cell${k === 'gmv' || k === 'fee' ? ' num' : ''}" type="${k === 'gmv' || k === 'fee' ? 'number' : k === 'orderDate' ? 'date' : 'text'}" step="any" data-l="${k}" value="${esc(r[k] ?? '')}" aria-label="${k}"></td>`).join('')}${adj ? '' : `<td class="sheet-ro num" data-p>${pct(C.n(r.fee), C.n(r.gmv))}</td><td class="sheet-ro num c-rev"><strong data-sub>${idr(C.n(r.gmv) - C.n(r.fee))}</strong></td>`}<td class="sheet-act"><button type="button" class="sheet-del-btn" data-act="rminc" data-i="${i}" aria-label="${t('Hapus')}">✕</button></td></tr>`).join('')}</tbody></table></div>
      <div class="draft-total-bar" id="inctotal"></div></div><button class="btn btn-primary" style="width:100%;margin-top:14px;padding:11px;font-size:13.5px;">${t('✓ Simpan Income & MP Fee')}</button></form>`;
  }
  function incTotals() {
    const el = $('#inctotal'); if (!el) return;
    const g = sumBy((r) => r.gmv)(form.sales.inc), x = sumBy((r) => r.fee)(form.sales.inc);
    el.innerHTML = form.sales.incKind === 'Penyesuaian' ? `Total <strong>${idr(g)}</strong>` : `GMV <strong>${idr(g)}</strong> − MP Fee <strong>${idr(x)}</strong> (${pct(x, g)}) = Revenue Settle <strong>${idr(g - x)}</strong>`;
  }
  async function saveInc() {
    const f = form.sales, adj = f.incKind === 'Penyesuaian';
    need(f.incDate, 'Tanggal cair wajib diisi'); need(f.channel, 'Tambahkan kanal penjualan terlebih dahulu');
    const list = f.inc.filter((r) => [r.orderId, r.gmv, r.fee, r.noteText].some((v) => String(v ?? '').trim()));
    need(list.length, 'Belum ada baris yang diisi');
    const rows = list.map((r) => {
      const base = { kind: f.incKind, date: f.incDate, channel: f.channel, orderId: String(r.orderId).trim() };
      if (adj) { const x = number(r.gmv, 'Nominal', -Infinity); need(x && r.noteText, 'Nominal dan keterangan wajib diisi'); return { ...base, amount: x, note: r.noteText }; }
      need(base.orderId && String(r.gmv).trim() !== '' && String(r.fee).trim() !== '', 'No. pesanan, GMV dan MP fee wajib diisi');
      return { ...base, orderDate: r.orderDate, gmv: number(r.gmv, 'GMV', -Infinity), fee: number(r.fee, 'MP Fee', -Infinity), note: '' };
    });
    rows.forEach((r) => { if (r.orderId) r.key = incKey(r); });
    const hit = rows.find(incClash);
    if (hit) throw new Error(`${hit.orderId}: ${t('sudah ada, jadi tidak disimpan dobel')}`);
    await save('incomes', rows);
    delete f.inc; render(); toast(t('Tersimpan'));
  }

  // ---------- pages ----------
  const VIEWS = {
    dash() {
      const s = C.summary(db, range.from, range.to, today());
      const k = s.cash, floor = C.n(conf().cashFloor), low = k.projection < floor;
      const sales = s.gmvOrder + s.shipping, known = !s.salesCogsMissing, gross = sales - s.salesCogs, profit = gross - s.opex;
      const noHpp = `<span style="font-size:15px;color:#b45309;">${t('HPP belum lengkap')}</span>`;
      const into = k.banks.reduce((a, b) => a + b.into, 0), out = k.banks.reduce((a, b) => a + b.out, 0);
      const bar = (l, v, c, ok = true) => `<div class="viz-bar-row"><div class="viz-bar-meta"><span class="viz-bar-label">${t(l)}</span><span class="viz-bar-val num"><strong>${ok ? rp(v) : '-'}</strong> <span class="badge badge-neutral">${!ok ? '-' : l[0] === '①' && sales ? '100%' : pct(v, sales)}</span></span></div><div class="bar-track"><div class="bar-fill" style="width:${ok ? Math.min(100, Math.max(2, sales ? Math.abs(v) / sales * 100 : 0)).toFixed(1) : 2}%;background:${c};"></div></div></div>`;
      const st = stockNow();
      const alerts = [];
      db.products.forEach((p) => db.warehouses.forEach((w) => { const q = st.get(C.stockKey(p.sku, w.name)) || 0; if (C.stockState(q, p.safe) === 'Stok Menipis') alerts.push({ p, wh: w.name, q }); }));
      return `${low ? `<div class="banner banner-err"><span>${t('⚠️ [Peringatan Kas] Proyeksi saldo bank 30 hari ke depan berada di bawah batas kas aman. Periksa jadwal pencairan piutang & pengeluaran.')} (${rp(k.projection)})</span></div>` : ''}${periodBar()}
        <div class="dash-meta-bar"><span><strong>${ENTITY} (IDR)</strong> ${periodText()} — ${t('Seluruh transaksi disimpan dalam mata uang asli (IDR), dengan rekonsiliasi Laba Rugi & Saldo Bank secara real-time.')}</span></div>
        <div class="dash-section-head">${t('1. Ringkasan Laba Rugi Operasional')}</div>
        <div class="kpi-grid kpi-grid-spacious">${kpi(t('Total Penjualan Bersih'), amt(sales), tf('Produk: {0} · Ongkir: {1} · Live: {2}', rp(s.gmvOrder - s.live), rp(s.shipping), rp(s.live)))}${kpi(t('Laba Kotor (Gross Profit)'), known ? amt(gross) : noHpp, known ? `${tf('HPP: {0}', rp(s.salesCogs))} · <strong>${pct(gross, sales)}</strong>` : `${num(s.salesCogsMissing)} ${t('pcs tanpa HPP')}`)}${kpi(t('Total Biaya Operasional'), amt(s.opex), tf('Biaya Tetap Bulanan: {0}', rp(s.fixed)))}${kpi(t('Laba / Rugi Usaha'), known ? amt(profit) : noHpp, known ? `${t('Margin Usaha:')} <strong>${pct(profit, sales)}</strong> · ${t('belum dikurangi MP fee')}` : t('belum dikurangi MP fee'))}</div>
        <div class="dash-section-head">💰 ${t('Rincian Fee Marketplace (GMV − MP Fee = Revenue Settle)')}</div>
        <div class="fee-flow">${kpi(t('GMV yang Sudah Cair'), amt(s.gmv), t('Tanggal cair · setelah diskon dan refund'))}<span class="fee-op">−</span>${kpi(t('MP Fee Total'), amt(s.fee), `<strong>${pct(s.fee, s.gmv)}</strong> ${t('dari GMV')}`, 'crimson')}<span class="fee-op">=</span>${kpi('Revenue Settle', amt(s.revenue), `<strong>${pct(s.revenue, s.gmv)}</strong> ${t('dari GMV')}`)}</div>
        <div class="kpi-grid kpi-grid-spacious">${kpi(t('Carry Over (order sebelum periode)'), amt(s.carryIn), t('sudah termasuk di Revenue Settle'))}${kpi(t('Penyesuaian (iklan, dll.)'), amt(s.adjust), t('terpisah dari MP fee'), 'crimson')}${kpi(t('Uang Bersih'), amt(s.netCash), t('Revenue Settle + Penyesuaian'))}${kpi(t('Carry Out (belum cair)'), amt(s.carryOut), `${num(s.carryOutCount)} ${t('pesanan, sebelum MP fee')}`)}</div>
        <div class="panel"><div class="panel-head"><h3 class="panel-title">${t('MP Fee per Kanal')}</h3></div><div class="table-wrap"><table class="data-table"><thead><tr><th>${t('Kanal')}</th><th class="num">${t('GMV yang Sudah Cair')}</th><th class="num c-fee">${t('MP Fee Total')}</th><th class="num">${t('Fee %')}</th><th class="num c-rev">Revenue Settle</th><th class="num">${t('Penyesuaian')}</th></tr></thead><tbody>${s.channels.filter((c) => c.gmv || c.fee || c.adjust).map((c) => `<tr><td><strong>${esc(c.name)}</strong></td><td class="num">${rp(c.gmv)}</td><td class="num c-fee">${rp(c.fee)}</td><td class="num">${pct(c.fee, c.gmv)}</td><td class="num c-rev"><strong>${rp(c.revenue)}</strong></td><td class="num">${rp(c.adjust)}</td></tr>`).join('') || `<tr><td colspan="6">-</td></tr>`}</tbody></table></div></div>
        <div class="dash-section-head">${t('2. Saldo Kas Bank, Proyeksi 30 Hari & Nilai Stok')}</div>
        <div class="kpi-grid kpi-grid-spacious">${kpi(t('Total Saldo Rekening Saat Ini'), amt(k.bank), `+${rp(into)} / -${rp(out)}`)}${kpi(t('Estimasi Piutang Belum Cair'), amt(k.openNet), `${t('Menunggu pencairan platform/mitra')} · ${t('setelah estimasi fee')}`)}${kpi(t('Proyeksi Saldo Bank (30 Hari)'), amt(k.projection), `30D +${rp(k.in30)} / -${rp(k.out30)}`, low ? 'crimson' : '')}${kpi(t('Total Unit & Nilai Persediaan'), `${num(s.inv.qty)} pcs <span style="font-size:15px;font-weight:700;">(${s.inv.missing ? t('HPP belum lengkap') : rp(s.inv.value)})</span>`, tf('Stok Menipis: {0} · Menunggu Admin: {1}', num(alerts.length), num(s.waiting)))}</div>
        <div class="dash-section-head">${t('3. Visualisasi Laba Rugi, Arus Kas, Kanal & Biaya')}</div>
        <div class="viz-grid"><div class="panel viz-panel"><div class="panel-head"><h3 class="panel-title">${t('Struktur Laba Rugi (Penjualan → HPP → Biaya → Laba)')}</h3></div><div class="panel-body">${bar('① Penjualan Bersih', sales, '#0f172a')}${bar('② HPP / Harga Pokok (-)', s.salesCogs, '#94a3b8', known)}${bar('③ Laba Kotor', gross, '#334155', known)}${bar('④ Biaya Operasional (-)', s.opex, '#94a3b8')}${bar('⑤ Laba / Rugi Usaha', profit, '#1e3a8a', known)}</div></div>
        <div class="panel viz-panel"><div class="panel-head"><h3 class="panel-title">${t('Proyeksi Kas 30 Hari & Batas Kas Aman')}</h3></div><div class="panel-body"><div class="svg-chart-wrap"><div class="cash-guide-bar"><div><span class="cash-guide-dot"></span><strong>${tf('Batas Kas Aman: {0}', rp(floor))}</strong> <span class="cash-guide-sub">${t('— Saldo minimum yang wajib dipertahankan di rekening operasional')}</span></div>${low ? badge(t('Di Bawah Batas'), 'err') : badge(t('Aman'), 'ok')}</div>${cashChart(k, floor)}</div></div></div>
        <div class="panel viz-panel"><div class="panel-head"><h3 class="panel-title">${t('Komposisi Penjualan per Kanal (Online/Offline)')}</h3></div><div class="panel-body">${donut(s.channels.map((c) => [c.name, c.gmvOrder]), 'Belum ada data penjualan per kanal.')}</div></div>
        <div class="panel viz-panel"><div class="panel-head"><h3 class="panel-title">${t('Komposisi Pengeluaran per Kategori')}</h3></div><div class="panel-body">${donut(s.categories, 'Belum ada data pengeluaran per kategori.')}</div></div></div>
        <div class="dash-section-head">${t('4. Rincian Rekening Bank & Peringatan Stok')}</div>
        <div class="split-2"><div class="panel"><div class="panel-head"><h3 class="panel-title">${t('Saldo Rekening Bank Perusahaan')}</h3></div><div class="table-wrap"><table class="data-table"><thead><tr><th>${t('Nama Rekening / Bank')}</th>${['Saldo Awal', 'Total Masuk', 'Total Keluar', 'Saldo Akhir'].map((h) => `<th class="num">${t(h)}</th>`).join('')}</tr></thead><tbody>${k.banks.map((b) => { const x = db.banks.find((y) => y.name === b.name); return `<tr><td><strong>${esc(b.name)}</strong>${x.bank ? ` · ${esc(x.bank)}` : ''}${editBtn('banks', x.id)}</td><td class="num">${rp(b.opening)}</td><td class="num">${rp(b.into)}</td><td class="num">${rp(b.out)}</td><td class="num"><strong>${rp(b.balance)}</strong></td></tr>`; }).join('') || `<tr><td colspan="5">${t('Belum ada rekening bank terdaftar.')}</td></tr>`}</tbody></table></div></div>
        <div class="panel"><div class="panel-head"><h3 class="panel-title">${t('Peringatan Stok di Bawah Batas Aman')}</h3></div><div class="table-wrap"><table class="data-table"><thead><tr><th>${t('Gudang / Toko')}</th><th>SKU</th><th class="num">${t('Stok Saat Ini')}</th><th class="num">${t('Batas Aman')}</th></tr></thead><tbody>${alerts.map((a) => `<tr><td>${esc(a.wh)}</td><td><strong>${esc(a.p.sku)}</strong> (${esc(label(a.p.sku))})</td><td class="num" style="color:#b91c1c;font-weight:800;">${num(a.q)}</td><td class="num">${num(a.p.safe)}</td></tr>`).join('') || '<tr><td colspan="4">-</td></tr>'}</tbody></table></div></div></div>`;
    },

    sales() {
      const s = C.summary(db, range.from, range.to, today());
      const all = C.orders(db);
      const byKey = new Map(all.map((o) => [o.k, o]));
      let right, count;
      if (ui.sale === 'fee') {
        const rows = db.incomes.filter((r) => inR(r.date)).sort((a, b) => b.date.localeCompare(a.date));
        count = rows.length;
        right = ledger({ title: '💰 Buku Besar Income & MP Fee', rows, empty: 'Belum ada catatan income pada periode ini.', cols: [
          text('Tanggal Cair / No.', (r) => `${r.date} ${r.orderId}`, (r) => noCell(r, r.orderId)),
          text('Kanal', (r) => r.channel),
          money('GMV', (r) => C.income(r).gmv), money('MP Fee', (r) => C.income(r).fee, 'c-fee'),
          ['Fee %', 'num', (r) => (r.kind === 'Order' ? pct(r.fee, r.gmv) : '-'), (r) => (r.gmv ? (r.fee / r.gmv * 100).toFixed(1) : ''), (list) => pct(sumBy((r) => C.income(r).fee)(list), sumBy((r) => C.income(r).gmv)(list))],
          money('Revenue Settle', (r) => C.income(r).revenue, 'c-rev'), money('Penyesuaian', (r) => C.income(r).adjust),
          text('Dibuat Oleh', (r) => r.by, (r) => `${esc(r.by)}${r.kind === 'Penyesuaian' ? `<div style="font-size:11px;color:#64748b;">${esc(r.note)}</div>` : ''}${editBtn('incomes', r.id)}`),
        ] });
      } else {
        const rows = all.filter((o) => o.lines.length && inR(o.lines[0].date)).map((o) => ({ ...o, date: o.lines[0].date, sums: o.lines.reduce((a, l) => { const x = C.sale(l); return { gross: a.gross + x.gross, refund: a.refund + x.refund, ship: a.ship + x.shipping, net: a.net + x.gmv + x.shipping }; }, { gross: 0, refund: 0, ship: 0, net: 0 }) })).sort((a, b) => b.date.localeCompare(a.date));
        count = rows.length;
        const wait = (o) => (o.cancelled ? badge(t('Batal'), 'err') : o.paid ? '' : badge(t('Belum Cair'), 'warn'));
        right = ledger({ title: '📈 Buku Besar Penjualan', rows, empty: 'Belum ada catatan penjualan pada periode ini.', cols: [
          text('Tanggal / No.', (o) => `${o.date} ${o.orderId}`, (o) => noCell(o, o.orderId)),
          text('Tipe', (o) => o.lines[0].type, (o) => badge(t(KINDS.find((k) => k[0] === o.lines[0].type)[1]), KIND_BADGE[o.lines[0].type])),
          text('Kanal / Gudang', (o) => `${o.channel} ${o.lines[0].wh}`, (o) => `<strong>${esc(o.channel)}</strong><div style="font-size:11px;color:#64748b;">${esc(o.lines[0].wh || '-')}</div>`),
          text('Rincian Item / Live', (o) => o.lines.map((l) => `${l.sku || l.host || l.name} x${l.qty}`).join('; '), (o) => o.lines.map((l) => `<div>${l.type === 'Komisi Live' ? `${esc(l.host)} · GMV ${rp(l.liveGmv)} · ${C.n(l.pct).toFixed(1)}%` : `<strong>${esc(l.sku)}</strong>${l.sku ? '' : badge(t('Pilih SKU'), 'warn')} ${esc(l.name)} · ${esc([l.color, l.size].filter(Boolean).join('/'))} × ${num(l.qty)}`}${editBtn('sales', l.id)}</div>`).join('')),
          money('Penjualan Kotor', (o) => o.sums.gross), money('Refund', (o) => -o.sums.refund), money('Ongkir', (o) => o.sums.ship), money('Penjualan Bersih', (o) => o.sums.net),
          money('MP Fee', (o) => o.fee, 'c-fee', wait), money('Revenue Settle', (o) => o.revenue, 'c-rev', wait),
          text('Dibuat Oleh', (o) => o.lines[0].by),
        ] });
        void byKey;
      }
      const left = panel('📝 Input Penjualan Baru (IDR)', `${bulkBar(ui.sale === 'fee' ? 'incomes' : 'sales')}<div class="subtabs">${KINDS.map(([id, l]) => `<button type="button" class="subtab${ui.sale === id ? ' active' : ''}" data-act="kind" data-id="${id}">${t(l)}</button>`).join('')}</div>${ui.creator === 'channel' ? CREATOR.channel() : ''}${ui.sale === 'fee' ? feeForm() : saleForm()}`);
      return `<div class="kpi-grid">${kpi(`${t('Total Penjualan Bersih')} ${periodText()}`, amt(s.gmvOrder + s.shipping), '', 'emerald')}${kpi(t('Jumlah Transaksi'), num(s.orders))}${kpi(t('Total Retur / Refund'), `-${rp(s.refund)}`, '', 'crimson')}${kpi(t('Pendapatan Komisi Affiliate Live'), rp(s.live), '', 'purple')}</div>${split(left, right, count)}`;
    },

    deposits() {
      const rows = db.deposits.filter((r) => inR(r.date)).sort((a, b) => b.date.localeCompare(a.date));
      const left = panel('💰 Input Setoran Masuk Rekening Bank (IDR)', `${bulkBar('deposits')}${ui.creator === 'bank' ? CREATOR.bank() : ''}<form data-form="deposit"><div class="form-grid">${field('Tanggal Masuk', inp('date', 'date', today()))}${field('Jenis Setoran', sel('kind', DEPOSIT.map((x) => [x, t(x)])))}
        ${linkField('Rekening Bank Tujuan', '+ Tambah Rekening', 'bank', sel('bank', db.banks.length ? db.banks.map((b) => [b.name, b.bank ? `${b.name} (${b.bank})` : b.name]) : [['', t('-- Klik [+ Tambah Rekening] terlebih dahulu --')]]))}
        ${field('Nama Pengirim / Platform', inp('sender', 'text', '', 'PT Shopee Indonesia'))}${field('Jumlah Masuk Aktual (IDR)', inp('amount', 'number', '', '0'))}${field('Keterangan / Periode Settlement', inp('desc', 'text', '', 'Contoh: Pencairan Shopee Minggu ke-3 Nov'), 'col-span-2')}${field('No. Referensi Bank (Opsional)', inp('ref', 'text', '', 'BCA-REF-001'), 'col-span-2')}</div>
        <div class="doc-section">${attach()}</div><button class="btn btn-emerald" style="width:100%;margin-top:24px;padding:13px;font-size:14.5px;">${t('✓ Simpan Setoran Bank (Perbarui Saldo Rekening)')}</button></form>`);
      return split(left, ledger({ title: '🏦 Buku Besar Setoran Bank', rows, empty: 'Belum ada catatan setoran masuk pada periode ini.', cols: [
        text('Tanggal / No.', (r) => r.date, (r) => noCell(r, r.ref)), text('Rekening', (r) => r.bank), text('Tipe', (r) => r.kind, (r) => badge(t(r.kind), 'ok')),
        text('Pengirim & Keterangan', (r) => `${r.sender} ${r.desc}`, (r) => `<strong>${esc(r.sender)}</strong><div style="font-size:11px;color:#64748b;">${esc(r.desc)}</div>`),
        money('Jumlah Masuk', (r) => r.amount), text('Bukti', (r) => r.files.join(' '), (r) => fileLinks(r.files)), text('PIC', (r) => r.by, (r) => `${esc(r.by)}${editBtn('deposits', r.id)}`),
      ] }), rows.length);
    },

    expenses() {
      const inPeriod = db.expenses.filter((r) => inR(r.date));
      const groups = new Map();
      inPeriod.forEach((r) => { const k = r.voucher || r.id; if (!groups.has(k)) groups.set(k, { ...r, no: r.voucher, items: [] }); groups.get(k).items.push(r); });
      const rows = [...groups.values()].sort((a, b) => b.date.localeCompare(a.date));
      const total = (g) => sumBy((r) => r.amount)(g.items);
      const f = (form.expenses = form.expenses || {});
      const cats = db.categories.map((c) => [c.name, `[${t(c.group)}] ${t(c.name)}`]);
      f.items = f.items || [{ category: (cats[0] || [''])[0], desc: '', amount: '' }];
      const line = (x, i) => `<div class="line-item-card" data-line="${i}"><div class="line-item-card-head"><span class="line-badge">#${i + 1}</span>${f.items.length > 1 ? `<button type="button" class="btn btn-xs" data-act="rmexp" data-i="${i}">✕ ${t('Hapus')}</button>` : ''}</div><div class="line-item-nums exp-nums-grid">${field('Pilih Kategori Biaya', `<select data-e="category">${cats.map((c) => opt(c[0], c[1], x.category)).join('')}</select>`)}${field('Rincian / Deskripsi Item', `<input type="text" data-e="desc" value="${esc(x.desc)}" placeholder="${t('Tulis keterangan biaya')}">`)}${field('Nominal Biaya (IDR)', `<input type="number" step="any" data-e="amount" value="${esc(x.amount)}" placeholder="0">`)}</div></div>`;
      const left = panel('🧾 Input Bukti Pengeluaran & Lampiran Faktur (IDR)', `${bulkBar('expenses')}<form data-form="expense"><div class="form-grid">${field('Tanggal Pengeluaran', inp('date', 'date', today()))}${field('Rekening Sumber', sel('bank', [['', t('Kas Kecil / Belum Ditentukan')], ...db.banks.map((b) => [b.name, b.bank ? `${b.name} (${b.bank})` : b.name])]))}${field('Nama Vendor / Penerima', inp('vendor', 'text', '', 'PT J&T Express / TikTok Ads'))}${field('Status Pembayaran', sel('status', [['Lunas', t('Lunas (Potong Saldo Rekening)')], ['Belum Dibayar', t('Belum Dibayar / Terjadwal')]]))}${field('Jatuh Tempo', inp('due', 'date', today()))}
        <div class="field" style="justify-content:end;"><label style="display:flex;align-items:center;gap:6px;cursor:pointer;padding-bottom:6px;justify-content:flex-start;"><input type="checkbox" data-k="fixed"${val('fixed', false) ? ' checked' : ''}>${t('Biaya Tetap Bulanan (Sewa/Gaji)')}</label></div></div>
        <div class="doc-section"><div class="line-section-header"><span style="font-size:14px;font-weight:800;">${t('Rincian Item & Nominal Biaya')} (${f.items.length})</span><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;"><button type="button" class="btn-link" data-act="creator" data-id="category">${t('+ Buat Kategori Baru')}</button><button type="button" class="btn btn-sm btn-primary" data-act="addexp">${t('+ Tambah Baris Biaya')}</button></div></div>${ui.creator === 'category' ? CREATOR.category() : ''}${f.items.map(line).join('')}<div class="draft-total-bar" id="exptotal"></div></div>
        <div class="doc-section">${field('Catatan / No. Faktur Pajak', inp('invoice', 'text', '', 'Nomor Faktur Pajak atau catatan tambahan'))}${attach()}</div><button class="btn btn-primary" style="width:100%;margin-top:24px;padding:13px;font-size:14.5px;">${t('✓ Simpan Pengeluaran & Faktur')}</button></form>`);
      const part = (st) => sumBy((r) => r.amount)(inPeriod.filter((r) => r.status === st));
      return `<div class="kpi-grid">${kpi(`${t('Total Pengeluaran')} ${periodText()}`, amt(sumBy((r) => r.amount)(inPeriod)), '', 'crimson')}${kpi(t('Sudah Dibayar (Lunas)'), amt(part('Lunas')))}${kpi(t('Belum Dibayar (Terjadwal)'), amt(part('Belum Dibayar')), '', 'amber')}${kpi(t('Transaksi Tanpa Faktur'), num(rows.filter((g) => !g.files.length).length), '', 'purple')}</div>${split(left, ledger({ title: '📉 Buku Besar Pengeluaran & Faktur', rows, empty: 'Belum ada catatan pengeluaran pada periode ini.', cols: [
        text('Tanggal / No.', (g) => `${g.date} ${g.no}`, (g) => noCell(g, g.no)),
        text('Status / Rekening', (g) => `${g.status} ${g.bank}`, (g) => `${g.status === 'Lunas' ? badge(t('Lunas'), 'ok') : badge(t('Belum Dibayar'), 'warn')}<div style="font-size:11px;color:#64748b;">${esc(g.bank || t('Kas Kecil / Belum Ditentukan'))}${g.status === 'Lunas' ? '' : ` · ${esc(g.due)}`}</div>`),
        text('Vendor / Memo', (g) => `${g.vendor} ${g.invoice}`, (g) => `<strong>${esc(g.vendor)}</strong><div style="font-size:11px;color:#64748b;">${esc(g.invoice)}</div>`),
        text('Rincian Kategori & Nominal', (g) => g.items.map((r) => `${r.category} ${r.desc} ${r.amount}`).join('; '), (g) => g.items.map((r) => `<div>${esc(t(r.category))}${r.desc ? ` · ${esc(r.desc)}` : ''}: <strong>${rp(r.amount)}</strong>${editBtn('expenses', r.id)}</div>`).join('')),
        money('Total Pengeluaran', total), text('Faktur / Bukti', (g) => g.files.join(' '), (g) => fileLinks(g.files)), text('PIC', (g) => g.by),
      ] }), rows.length)}`;
    },

    trades() {
      const rows = db.trades.filter((r) => inR(r.date)).sort((a, b) => b.date.localeCompare(a.date));
      const left = panel('🚢 Input Data Impor / Ekspor & Bea Cukai (IDR)', `${bulkBar('trades')}<form data-form="trade"><div class="form-grid">${field('Tanggal PIB / PEB', inp('date', 'date', today()))}${field('Jenis Perdagangan', sel('kind', [['IMPORT', t('IMPORT (Impor Masuk)')], ['EXPORT', t('EXPORT (Ekspor Keluar)')]]))}${field('Kode Negara Mitra', inp('country', 'text', 'KR', 'KR / CN / ID / US'))}${field('Incoterms', sel('incoterms', ['CIF', 'FOB', 'EXW', 'DDP'].map((x) => [x, x])))}${field('Nama Eksportir / Importir', inp('party', 'text', '', 'GTS Global Korea HQ'), 'col-span-2')}${field('Commercial Invoice / B/L No.', inp('invoice', 'text', '', 'HDMU-ICNJKT-2611'), 'col-span-2')}${field('Nilai Barang (IDR)', inp('goods', 'number', 0))}${field('Bea Masuk & Pajak Impor (IDR)', inp('duty', 'number', 0))}${field('Biaya Kargo & Forwarding (IDR)', inp('cargo', 'number', 0), 'col-span-2')}${field('Catatan', inp('note', 'text', '', '20ft Container Customs Cleared'), 'col-span-2')}</div>
        <div class="doc-section">${attach()}</div><button class="btn btn-primary" style="width:100%;margin-top:24px;padding:13px;font-size:14.5px;">${t('✓ Simpan Data Impor/Ekspor')}</button></form>`);
      return split(left, ledger({ title: '🌏 Buku Besar Impor & Ekspor', rows, empty: 'Belum ada data impor/ekspor pada periode ini.', cols: [
        text('Tanggal / No.', (r) => r.date, (r) => noCell(r, r.incoterms)), text('Tipe', (r) => r.kind, (r) => badge(r.kind, r.kind === 'IMPORT' ? 'info' : 'ok')),
        text('Mitra & No. B/L', (r) => `${r.country} ${r.party} ${r.invoice}`, (r) => `<strong>${esc([r.country, r.party].filter(Boolean).join(' · '))}</strong><div style="font-size:11px;color:#64748b;">${esc(r.invoice)}</div>`),
        money('Nilai Barang', (r) => r.goods), money('Bea Cukai', (r) => r.duty), money('Ongkos Kirim', (r) => r.cargo), money('Total Biaya', (r) => r.goods + r.duty + r.cargo),
        text('Dokumen', (r) => r.files.join(' '), (r) => fileLinks(r.files)), text('Memo', (r) => r.note, (r) => `${esc(r.note)}${editBtn('trades', r.id)}`),
      ] }), rows.length);
    },

    stock() {
      const tabs = [['now', 'Stok Saat Ini'], ['in', '+ Barang Masuk & Tabel Produk (Excel)'], ['move', '⇄ Mutasi Antar Gudang/Toko'], ['fix', '🛠️ Minta Koreksi ke Admin'], ['hist', '📜 Riwayat Mutasi Stok']];
      const top = `<div class="banner banner-warn"><span>${t('🔒 Aturan Kontrol Internal: Stok tidak dapat dihapus atau dikurangi secara manual. Pengurangan stok hanya terjadi otomatis melalui Catatan Penjualan. Ajukan Permintaan Koreksi ke Admin bila ada selisih.')}</span><div style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn btn-sm" data-act="creator" data-id="warehouse">${t('+ Gudang/Toko Baru')}</button><button type="button" class="btn btn-sm" data-act="creator" data-id="sku">${t('+ Produk SKU Baru')}</button></div></div>${CREATOR[ui.creator] && ['warehouse', 'sku'].includes(ui.creator) ? CREATOR[ui.creator]() : ''}
        <div class="subtabs">${tabs.map(([id, l]) => `<button type="button" class="subtab${ui.stock === id ? ' active' : ''}" data-act="stab" data-id="${id}">${t(l)}</button>`).join('')}</div>${bulkBar('stock')}`;
      const st = stockNow();
      const whOpts = whList().map((w) => [w.name, `[${whTag(w)}] ${w.name}`]);
      const skuOpts = skuList().map((p) => [p.sku, `[${p.sku}] ${p.name} [${variant(p)}]`]);
      if (ui.stock === 'now') {
        const rows = [];
        whList().filter((w) => !ui.whFilter || w.name === ui.whFilter).forEach((w) => skuList().forEach((p) => rows.push({ w, p, q: st.get(C.stockKey(p.sku, w.name)) || 0 })));
        const state = (r) => C.stockState(r.q, r.p.safe);
        const cols = [
          text('Lokasi Gudang / Toko', (r) => r.w.name, (r) => `${badge(isStore(r.w) ? t('Toko Offline') : t('Gudang'), isStore(r.w) ? 'purple' : 'info')} <strong>${esc(r.w.name)}</strong>`), text('Kode SKU', (r) => r.p.sku, (r) => `<strong>${esc(r.p.sku)}</strong>`),
          text('Nama Produk', (r) => r.p.name, (r) => `${esc(r.p.name)}<div style="font-size:11px;color:#64748b;">${esc(r.p.nameKr)}</div>`), text('Warna', (r) => r.p.color, (r) => badge(r.p.color || '-', 'neutral')), text('Ukuran', (r) => r.p.size, (r) => `<strong>${esc(r.p.size || '-')}</strong>`),
          ['HPP Satuan', 'num', (r) => (r.p.hpp === null ? badge(t('Belum diisi'), 'warn') : rp(r.p.hpp)), (r) => r.p.hpp ?? ''], ['Stok Saat Ini', 'num', (r) => `<strong>${num(r.q)}</strong>`, (r) => r.q], ['Stok Aman', 'num', (r) => num(r.p.safe), (r) => r.p.safe],
          ['Nilai Persediaan', 'num', (r) => (r.p.hpp === null ? '-' : amt(r.p.hpp * r.q)), (r) => (r.p.hpp === null ? '' : r.p.hpp * r.q)],
          text('Status', state, (r) => { const s = state(r); return `${badge(s === 'Habis' ? `${t('Habis')} (0)` : t(s), { Normal: 'ok', 'Stok Menipis': 'warn', Habis: 'err', Minus: 'err' }[s])}${editBtn('stock', r.p.id)}`; }),
        ];
        csv = { title: 'Stok', rows, cols };
        return `${top}<div class="panel"><div class="panel-head"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;"><h3 class="panel-title">${t('📦 Stok Real-Time per Gudang & Toko Offline')}</h3><select style="width:auto;" id="whf" aria-label="${t('Gudang / Toko')}">${opt('', t('Semua Gudang & Toko Offline'), ui.whFilter)}${whList().map((w) => opt(w.name, `[${whType(w)}] ${w.name}`, ui.whFilter)).join('')}</select></div><button type="button" class="btn btn-sm" data-act="csv">${t('📥 Unduh CSV (Excel)')}</button></div>
          <div class="table-wrap"><table class="data-table"><thead><tr>${cols.map((c) => `<th class="${c[1]}">${t(c[0])}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${cols.map((c) => `<td class="${c[1]}">${c[2](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
      }
      if (ui.stock === 'in') {
        const f = (form.stock = form.stock || {});
        f.inb = f.inb || Array.from({ length: 5 }, inbNew);
        const ph = { sku: 'BLP-SNK-001', name: 'Nama Produk', color: 'WHITE', size: '240', qty: '0', hpp: '0', price: 'Opsional' };
        return `${top}${panel('📥 Registrasi Barang Masuk & Master Produk Gaya Excel (Dukung Paste Ctrl+V)', `<datalist id="skus">${skuList().map((p) => `<option value="${esc(p.sku)}">${esc(label(p.sku))}</option>`).join('')}</datalist><form data-form="inbound"><div class="form-grid">${field('🏢 Pilih Gudang / Toko Tujuan', sel('wh', whOpts.length ? whOpts : [['', '-']]))}${field('📄 B/L · PO · LOT No.', inp('lot', 'text', '', 'BL-ICNJKT-2611'))}${field('🚚 Pemasok / Pengirim', inp('supplier', 'text', '', 'GTS Global Korea HQ'))}${field('📝 Catatan Pemeriksaan', inp('note', 'text', '', 'Barang diterima lengkap & baik'))}</div>
          <div class="doc-section"><div class="excel-toolbar"><div><div class="excel-toolbar-title">${t('📊 Tabel Spreadsheet Produk Masuk (SKU / Nama / Warna / Ukuran / Stok / HPP)')}</div><div class="excel-toolbar-hint">${t('💡 Ketik langsung atau salin blok sel dari Excel (Ctrl+C) lalu klik sel mana saja dan tekan Ctrl+V! SKU/varian baru otomatis terdaftar ke DB.')}</div></div><div class="excel-toolbar-btns"><button type="button" class="btn btn-sm" data-act="sample">${t('📋 Isi Contoh')}</button><button type="button" class="btn btn-sm btn-primary" data-act="addinb" data-n="1">${t('+ Baris')}</button><button type="button" class="btn btn-sm" data-act="addinb" data-n="5">${t('+ 5 Baris')}</button><button type="button" class="btn btn-sm" data-act="resetinb">${t('↺ Reset')}</button></div></div>
          <div class="excel-sheet-wrap"><table class="excel-sheet" data-sheet="inb" data-cells="${INB.join(',')}"><thead><tr><th style="width:42px;text-align:center;">#</th>${[['Kode SKU', 140], ['Nama Produk', 200], ['Warna', 95], ['Ukuran', 85], ['Stok Masuk', 110, 1], ['Harga Pokok (IDR)', 125, 1], ['Harga Jual (IDR)', 125, 1]].map(([l, w, n]) => `<th class="${n ? 'num' : ''}" style="min-width:${w}px;">${t(l)}</th>`).join('')}<th style="width:42px;text-align:center;">✕</th></tr></thead>
          <tbody>${f.inb.map((r, i) => `<tr data-line="${i}"><td class="sheet-rownum">${i + 1}</td>${INB.map((k) => `<td class="sheet-td"><input class="sheet-cell${['qty', 'hpp', 'price'].includes(k) ? ' num' : ''}" type="${['qty', 'hpp', 'price'].includes(k) ? 'number' : 'text'}" step="any" data-l="${k}"${k === 'sku' ? ' list="skus"' : ''} value="${esc(r[k])}" placeholder="${esc(t(ph[k]))}" aria-label="${k}"></td>`).join('')}<td class="sheet-act"><button type="button" class="sheet-del-btn" data-act="rminb" data-i="${i}" aria-label="${t('Hapus')}">✕</button></td></tr>`).join('')}</tbody></table></div><div class="draft-total-bar" id="inbtotal"></div></div>
          <button class="btn btn-emerald" style="width:100%;margin-top:24px;padding:13px;font-size:14.5px;">${t('✓ Simpan Seluruh Baris & Tambahkan Stok Gudang (Otomatis Terjemahan AI)')}</button></form>`)}`;
      }
      if (ui.stock === 'move') {
        return `${top}${panel('🔄 Mutasi Stok Antar Gudang / Toko Offline', `<form data-form="transfer"><div class="form-grid-3">${field('Lokasi Asal (Keluar)', sel('from', whOpts))}${field('Lokasi Tujuan (Masuk)', sel('to', whOpts))}${field('Produk (SKU)', sel('sku', skuOpts))}${field('Jumlah Mutasi', inp('tqty', 'number', '', '20'))}${field('Alasan Mutasi', inp('reason', 'text', '', 'Restock display toko offline'))}<div style="display:flex;align-items:end;"><button class="btn btn-primary" style="width:100%;padding:10px;">${t('⇄ Jalankan Mutasi Stok')}</button></div></div></form>`)}`;
      }
      if (ui.stock === 'fix') {
        const rows = db.moves.filter((m) => m.type === 'Koreksi').sort((a, b) => b.at.localeCompare(a.at));
        const left = panel('🛠️ Ajukan Permintaan Koreksi Stok ke Admin', `<p style="margin-top:0;font-size:12.5px;color:#475569;">${t('Gunakan formulir ini bila ada barang rusak, selisih stok opname, atau salah input. Stok hanya berubah setelah disetujui Admin.')}</p><form data-form="fix"><div class="form-grid">${field('Gudang / Toko', sel('fwh', whOpts), 'col-span-2')}${field('Produk (SKU)', sel('fsku', skuOpts), 'col-span-2')}${field('Jumlah Fisik Sebenarnya', inp('fqty', 'number', '', '0'))}${field('Kode Alasan', sel('freason', REASONS.map((x) => [x, t(x)])))}${field('Penjelasan Detail', `<textarea data-k="fnote" placeholder="${esc(t('Jelaskan kronologi & bukti foto fisik.'))}">${esc(val('fnote'))}</textarea>`, 'col-span-2')}</div>${attach()}<button class="btn btn-purple" style="width:100%;margin-top:12px;padding:10px;">${t('📨 Kirim Permintaan Koreksi')}</button></form>`);
        const right = `<div class="panel"><div class="panel-head"><h3 class="panel-title">${t('📋 Status Permintaan Koreksi Stok')}</h3></div><div class="table-wrap"><table class="data-table"><thead><tr><th>${t('Waktu')}</th><th>${t('Gudang/Toko')}</th><th>SKU</th><th class="num">${t('Perubahan Qty')}</th><th>${t('Alasan')}</th><th>${t('Foto')}</th><th>${t('Status')}</th><th>${t('Pemohon / Catatan Admin')}</th></tr></thead><tbody>${rows.map((m) => `<tr><td>${esc(m.date)}</td><td>${esc(m.wh)}</td><td><strong>${esc(m.sku)}</strong></td><td class="num" style="color:${m.qty < 0 ? '#b91c1c' : '#047857'};font-weight:800;">${m.qty > 0 ? '+' : ''}${num(m.qty)}</td><td>${esc(t(m.reason))}<div style="font-size:11px;color:#64748b;">${esc(m.note)}</div></td><td>${fileLinks(m.files)}</td><td>${badge(t(m.status), { Disetujui: 'ok', Menunggu: 'warn', Ditolak: 'err' }[m.status])}</td><td>${esc(m.by)}${m.decidedBy ? ` / ${esc(m.decidedBy)}` : ''}${isAdmin() && m.status === 'Menunggu' ? `<div style="display:flex;gap:4px;margin-top:4px;"><button type="button" class="btn btn-xs btn-emerald" data-act="decide" data-id="${m.id}" data-st="Disetujui">${t('Setujui')}</button><button type="button" class="btn btn-xs btn-danger" data-act="decide" data-id="${m.id}" data-st="Ditolak">${t('Tolak')}</button></div>` : ''}</td></tr>`).join('') || `<tr><td colspan="8">${t('Belum ada permintaan koreksi stok.')}</td></tr>`}</tbody></table></div></div>`;
        return `${top}${split(left, right, rows.length)}`;
      }
      // running balance per SKU and warehouse, oldest first, then shown newest first
      const bal = {};
      const rows = C.history(db).filter((r) => r.status === 'Disetujui').reverse().map((r) => { const k = C.stockKey(r.sku, r.wh); const before = bal[k] || 0; bal[k] = before + r.qty; return { ...r, before, after: bal[k] }; }).reverse().filter((r) => inR(r.date));
      const dif = (list) => sumBy((r) => r.qty)(list);
      const plus = (x) => `${x > 0 ? '+' : ''}${num(x)}`;
      return `${top}${ledger({ title: '📜 Buku Besar Mutasi Stok (Jejak Audit Lengkap)', rows, act: false, word: 'Subtotal Mutasi Harian', grand: 'Total Mutasi Periode', empty: 'Belum ada mutasi stok pada periode ini.', note: (l) => `${t('Total Masuk')} +${num(sumBy((r) => Math.max(0, r.qty))(l))} / ${t('Total Keluar')} ${num(sumBy((r) => Math.max(0, -r.qty))(l))}`, cols: [
        text('Waktu', (r) => r.date, (r) => `${esc(r.date)} ${esc(new Date(r.at).toLocaleTimeString('en-GB'))}`), text('Jenis', (r) => r.type, (r) => badge(t(r.type === 'Saldo Awal' ? 'Barang Masuk' : r.type), r.qty < 0 ? 'err' : 'ok')), text('Gudang / Toko', (r) => r.wh, (r) => `<strong>${esc(r.wh)}</strong>`),
        text('SKU', (r) => r.sku, (r) => `<strong>${esc(r.sku)}</strong> (${esc((product(r.sku) || {}).name || '-')})`), ['Awal', 'num', (r) => num(r.before), (r) => r.before],
        ['Perubahan', 'num', (r) => `<span style="color:${r.qty < 0 ? '#b91c1c' : '#047857'};font-weight:800;">${plus(r.qty)}</span>`, (r) => r.qty, (l) => `<strong style="color:${dif(l) < 0 ? '#b91c1c' : '#047857'}">${plus(dif(l))}</strong>`], ['Akhir', 'num', (r) => `<strong>${num(r.after)}</strong>`, (r) => r.after],
        text('Ref. Bukti & Catatan', (r) => r.ref), text('PIC', (r) => r.by, (r) => `${esc(r.by)}${isAdmin() && r.src && ['Barang Masuk', 'Mutasi'].includes(r.src.type) && r.type !== 'Mutasi masuk' ? editBtn('moves', r.src.id) : ''}`),
      ] })}`;
    },

    closing() {
      const d = ui.closing, s = closeNow(d), old = db.closings.find((c) => c.date === d);
      const check = (i, l, mt = 12) => `<label style="display:flex;align-items:center;gap:6px;margin-top:${mt}px;font-weight:700;cursor:pointer;"><input type="checkbox" class="cl"${val('c', [])[i] ? ' checked' : ''}>${t(l)}</label>`;
      const card = (l, v, rest, cls) => `<div class="kpi-card ${cls}"><div class="kpi-label">${l}</div><div class="kpi-val">${v}</div>${rest}</div>`;
      return `<div class="panel"><div class="panel-head"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;"><h3 class="panel-title">${t('📅 Pilih Tanggal Tutup Buku:')}</h3><input type="date" id="cld" style="width:auto;font-weight:800;" value="${d}" aria-label="${t('📅 Pilih Tanggal Tutup Buku:')}">${badge(`${ENTITY} (IDR)`, 'neutral')}${old ? badge(`${t('Sudah disimpan')} · ${old.editBy || old.by}`, 'ok') : ''}</div></div><div class="panel-body">
        <div class="banner banner-warn"><span>${t('⏰ Sebelum akhir hari kerja, periksa 4 bagian [Penjualan · Setoran · Pengeluaran · Stok] serta saldo bank aktual, lalu kirim Tutup Buku Harian.')}</span></div>
        <form data-form="closing"><div class="kpi-grid kpi-grid-spacious">${card(`${t('1. Penjualan Hari Ini')} (${s.nSales})`, amt(s.sales), check(0, 'Penjualan & refund sudah diverifikasi'), 'emerald')}${card(`${t('2. Setoran Bank Hari Ini')} (${s.nDep})`, amt(s.deposits, '+'), check(1, 'Mutasi masuk bank sudah cocok'), '')}${card(`${t('3. Pengeluaran & Faktur')} (${s.nExp})`, amt(s.expenses, '-'), `<div style="margin-top:6px;">${s.noFile ? badge(`${s.noFile} ${t('Transaksi Tanpa Faktur')}`, 'err') : badge(t('✓ Semua Faktur Lengkap'), 'ok')}</div>${check(2, 'Pengeluaran & faktur lengkap', 10)}`, 'crimson')}${card(t('4. Stok Akhir Gudang & Toko'), `${num(s.stock)} pcs`, check(3, 'Stok fisik & sistem sesuai'), 'purple')}</div>
        <div class="panel" style="background:#f8fafc;"><div class="panel-body"><div class="form-grid">${field('🏦 Saldo Bank Menurut Sistem (IDR)', `<input type="text" style="background:#e2e8f0;font-weight:800;" value="${idr(s.bankSystem)}" readonly>`)}${field('📱 Saldo Aktual Aplikasi Bank (BCA/Mandiri) (IDR)', inp('actual', 'number'))}${field('📝 Catatan Penutupan Harian untuk HQ Korea', `<textarea data-k="cnote" placeholder="${esc(t('Tulis catatan rekonsiliasi atau alasan selisih.'))}">${esc(val('cnote', old ? old.note : ''))}</textarea>`, 'col-span-2')}</div>
        <div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;"><span style="font-size:12.5px;color:#475569;">${t('※ Centang keempat kotak verifikasi di atas lalu klik Simpan untuk mengirim ke HQ Korea.')}</span><button class="btn btn-primary" style="padding:11px 24px;font-size:13.5px;">${t('✓ Simpan & Kirim Tutup Buku ke HQ Korea')}</button></div></div></div></form></div></div>`;
    },
  };
  const DEPOSIT = ['Pencairan Marketplace (Shopee/TikTok)', 'Pembayaran Mitra B2B / Toko', 'Penerimaan Ekspor', 'Kiriman Dana dari HQ Korea', 'Lainnya / Bunga / Pajak'];
  const REASONS = ['DAMAGED (Rusak / Basah / Cacat)', 'COUNT_DIFF (Selisih Stok Opname)', 'INBOUND_TYPO (Salah Input Masuk)', 'SAMPLE_USE (Sampel Live / Marketing)'];
  const INB = ['sku', 'name', 'color', 'size', 'qty', 'hpp', 'price'];
  const inbNew = () => ({ sku: '', name: '', color: '', size: '', qty: '', hpp: '', price: '' });
  function closeNow(d) {
    const s = db.sales.filter((r) => r.date === d && r.status !== 'Batal'), dep = db.deposits.filter((r) => r.date === d), e = db.expenses.filter((r) => r.date === d);
    return {
      date: d, nSales: new Set(s.map((r) => r.orderId || r.id)).size, sales: s.reduce((a, r) => { const x = C.sale(r); return a + x.gmv + x.shipping; }, 0), revenue: db.incomes.filter((r) => r.date === d).reduce((a, r) => a + C.income(r).revenue, 0),
      nDep: dep.length, deposits: sumBy((r) => r.amount)(dep), nExp: new Set(e.map((r) => r.voucher || r.id)).size, expenses: sumBy((r) => r.amount)(e), noFile: new Set(e.filter((r) => !r.files.length).map((r) => r.voucher || r.id)).size,
      stock: [...C.stock(db, d).values()].reduce((a, b) => a + b, 0), bankSystem: C.banks(db, d).reduce((a, b) => a + b.balance, 0),
    };
  }
  function cashChart(k, floor) {
    const vals = [['Saldo Saat Ini', k.bank, '', '#334155'], ['+Est. Masuk 30H', k.in30, '+', '#64748b'], ['-Est. Keluar 30H', k.out30, '-', '#cbd5e1'], ['Proyeksi 30H', k.projection, '', k.projection < floor ? '#b91c1c' : '#047857']];
    const max = Math.max(floor * 1.2, ...vals.map((v) => Math.abs(v[1])), 1), y = (v) => 190 - Math.max(0, v) / max * 157, fy = y(floor);
    return `<svg class="cash-svg" viewBox="0 0 640 225" role="img" aria-label="${t('Proyeksi Kas 30 Hari & Batas Kas Aman')}"><line x1="37" y1="33" x2="457" y2="33" stroke="#f1f5f9"/><line x1="37" y1="112" x2="457" y2="112" stroke="#f1f5f9"/><line x1="37" y1="190" x2="457" y2="190" stroke="#cbd5e1" stroke-width="1.5"/>
      ${vals.map(([l, v, sign, color], i) => { const x = 52 + i * 105, h = Math.max(4, 190 - y(Math.abs(v))), last = i === 3; return `<rect x="${x}" y="${190 - h}" width="68" height="${h}" rx="3" fill="${color}"/><text x="${x + 34}" y="${Math.max(14, 182 - h)}" text-anchor="middle" font-size="12" font-weight="${last ? 800 : 700}" fill="${last ? color : '#334155'}">${sign}${rp(v)}</text><text x="${x + 34}" y="213" text-anchor="middle" font-size="12" font-weight="${last ? 800 : 600}" fill="${last ? '#0f172a' : '#475569'}">${t(l)}</text>`; }).join('')}
      <line x1="37" y1="${fy}" x2="457" y2="${fy}" stroke="#dc2626" stroke-width="2" stroke-dasharray="5 4"/><line x1="457" y1="${fy}" x2="466" y2="${fy}" stroke="#dc2626"/><circle cx="461" cy="${fy}" r="3.5" fill="#dc2626"/><rect x="467" y="${fy - 19}" width="151" height="38" rx="5" fill="#fef2f2" stroke="#fecaca"/><text x="542" y="${fy - 3}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#991b1b">${t('Batas Kas Aman')}</text><text x="542" y="${fy + 12}" text-anchor="middle" font-size="12" font-weight="800" fill="#b91c1c">${rp(floor)}</text></svg>`;
  }
  function donut(list, empty) {
    const data = list.filter((x) => x[1] > 0), sum = data.reduce((a, x) => a + x[1], 0);
    if (!sum) return `<div class="empty-viz">${t(empty)}</div>`;
    const colors = ['#0f172a', '#1d4ed8', '#64748b', '#94a3b8', '#1e3a8a', '#047857', '#b45309', '#6d28d9'], R = 52, L = 2 * Math.PI * R;
    let off = 0;
    const arcs = data.map(([, v], i) => { const len = v / sum * L, a = `<circle cx="72.5" cy="72.5" r="${R}" fill="none" stroke="${colors[i % 8]}" stroke-width="22" stroke-dasharray="${len} ${L - len}" stroke-dashoffset="${-off}" transform="rotate(-90 72.5 72.5)"/>`; off += len; return a; }).join('');
    return `<div class="donut-layout"><svg class="donut-svg" viewBox="0 0 145 145" aria-hidden="true">${arcs}</svg><div class="donut-legend">${data.map(([l, v], i) => `<div class="donut-legend-row"><span style="display:flex;align-items:center;gap:7px;"><span class="legend-dot" style="background:${colors[i % 8]}"></span><strong>${esc(t(l))}</strong></span><span class="num">${rp(v)} <span class="badge badge-neutral">${pct(v, sum)}</span></span></div>`).join('')}</div></div>`;
  }
  function draftTotals() {
    saleTotals(); incTotals();
    const e = $('#exptotal'), i = $('#inbtotal');
    if (e) { const s = sumBy((r) => r.amount)(form.expenses.items); e.innerHTML = `${t('Total Disimpan (IDR):')} <strong>${idr(s)}</strong> ${t('→ Konversi KRW:')} <strong>${krw(s)}</strong>`; }
    if (i) { const l = form.stock.inb.filter((r) => r.sku), v = sumBy((r) => C.n(r.qty) * C.n(r.hpp))(l); i.innerHTML = `${t('Baris Terisi:')} <strong>${l.length}</strong> | ${t('Total Qty Masuk:')} <strong>${num(sumBy((r) => r.qty)(l))} pcs</strong> | ${t('Total Nilai HPP:')} <strong>${idr(v)}</strong> (≈ <strong>${krw(v)}</strong>)`; }
  }

  const SUBMIT = {
    sale: saveSale, fee: saveInc,
    async deposit() {
      const f = form.deposits; need(f.bank, 'Klik [+ Tambah Rekening] dulu');
      await save('deposits', [{ date: f.date, kind: f.kind, bank: f.bank, sender: f.sender, amount: number(f.amount, 'Jumlah Masuk', 1), desc: f.desc, ref: f.ref, files }]);
      form.deposits = { bank: f.bank };
    },
    async expense() {
      const f = form.expenses, voucher = autoNo('EXP', f.date);
      need(!f.items.some((x) => !x.category), 'Pilih kategori biaya');
      await save('expenses', f.items.map((x) => ({ voucher, date: f.date, bank: f.bank, vendor: f.vendor, status: f.status, payDate: f.date, due: f.due, fixed: f.fixed === true, category: x.category, desc: x.desc, amount: number(x.amount, 'Nominal Biaya (IDR)', 1), invoice: f.invoice, files })));
      form.expenses = { bank: f.bank };
    },
    async trade() {
      const f = form.trades;
      await save('trades', [{ ...f, goods: number(f.goods, 'Nilai Barang (IDR)', 1), duty: number(f.duty, 'Bea'), cargo: number(f.cargo, 'Kargo'), files }]);
      form.trades = {};
    },
    async inbound() {
      const f = form.stock, rows = f.inb.filter((r) => Object.values(r).some((v) => String(v).trim()));
      need(f.wh, 'Pilih gudang dulu'); need(rows.length, 'Belum ada baris yang diisi');
      const add = [], moves = rows.map((r) => {
        const sku = r.sku.trim(); need(sku, 'Kode SKU wajib diisi');
        if (!product(sku) && !add.some((p) => p.sku === sku)) { need(r.name.trim(), 'Nama produk wajib diisi untuk SKU baru'); add.push({ sku, name: r.name, color: r.color, size: r.size, hpp: orNull(r.hpp), price: orNull(r.price), safe: 20 }); }
        return { type: 'Barang Masuk', date: today(), sku, wh: f.wh, qty: number(r.qty, 'Stok Masuk', 1), lot: f.lot, supplier: f.supplier, note: f.note };
      });
      if (add.length) await save('products', add);
      await save('moves', moves);
      form.stock = { wh: f.wh };
      return t('Tersimpan. Terjemahan AI belum aktif di versi ini.');
    },
    async transfer() {
      const f = form.stock, row = { type: 'Mutasi', date: today(), sku: f.sku, wh: f.from, toWh: f.to, qty: number(f.tqty, 'Jumlah Mutasi', 1), note: f.reason };
      need(f.from !== f.to, 'Gudang asal dan tujuan harus berbeda');
      await pull('moves', 'sales'); checkStock([row]);
      await save('moves', [row]); f.tqty = ''; f.reason = '';
    },
    async fix() {
      const f = form.stock; need(/^\d+$/.test(String(f.fqty).trim()), 'Jumlah fisik harus angka bulat, minimal 0');
      await pull('moves', 'sales');
      const now = stockNow().get(C.stockKey(f.fsku, f.fwh)) || 0, qty = Number(f.fqty) - now;
      need(qty, 'Jumlahnya sama dengan stok sistem');
      await save('moves', [{ type: 'Koreksi', date: today(), sku: f.fsku, wh: f.fwh, qty, reason: f.freason, note: f.fnote, status: 'Menunggu', files }]);
      f.fqty = ''; f.fnote = '';
      return t('Permintaan koreksi terkirim ke Admin');
    },
    async closing() {
      const f = form.closing, checks = [0, 1, 2, 3].map((i) => !!f.c[i]);
      need(db.banks.length, 'Tambahkan rekening bank dulu di Catatan Setoran Bank');
      need(!checks.includes(false), 'Centang keempat kotak verifikasi dulu');
      need(String(f.actual).trim() !== '', 'Isi saldo aktual dari aplikasi bank dulu');
      const old = db.closings.find((c) => c.date === ui.closing);
      await save('closings', [{ ...(old || {}), ...closeNow(ui.closing), bankActual: number(f.actual, 'Saldo Aktual'), checks, note: f.cnote }]);
      form.closing = {};
      return t('Tersimpan di ERP ini. Belum terkirim ke HQ Korea.');
    },
  };

  // ---------- edit a saved row ----------
  const E = (k, l, type = 'text', o) => ({ k, l, type, o });
  const names = (c) => () => db[c].map((x) => x.name);
  const EDIT = {
    sales: (r) => (r.type === 'Komisi Live' ? [E('date', 'Tanggal Penjualan', 'date'), E('orderId', 'No. Pesanan'), E('channel', 'Kanal', 'select', names('channels')), E('host', 'Nama Host / Kreator / Siaran Live'), E('liveGmv', 'Total Nilai Transaksi (GMV) (IDR)', 'number'), E('pct', 'Persentase Komisi (%)', 'number'), E('status', 'Status', 'select', STATUS), E('note', 'Catatan')]
      : [E('date', 'Tanggal Penjualan', 'date'), E('orderId', 'No. Pesanan'), E('channel', 'Kanal', 'select', names('channels')), E('wh', 'Gudang / Toko', 'select', () => ['', ...names('warehouses')()]), E('sku', 'Kode SKU', 'select', () => ['', ...skuList().map((p) => p.sku)]), E('qty', 'Terjual', 'number'), E('refund', 'Qty Refund', 'number'), E('price', 'Harga Jual (IDR)', 'number'), E('shipping', '🚚 Pendapatan Ongkir (IDR)', 'number'), E('estDate', '📅 Estimasi Tanggal Cair', 'date'), E('status', 'Status', 'select', STATUS), E('deduct', 'Potong stok gudang', 'checkbox'), E('restock', 'Barang refund masuk stok lagi', 'checkbox'), E('note', 'Catatan')]),
    incomes: (r) => (r.kind === 'Penyesuaian' ? [E('date', 'Tanggal Cair', 'date'), E('orderId', 'No. Referensi'), E('channel', 'Kanal', 'select', names('channels')), E('amount', 'Nominal (minus = potongan)', 'number'), E('note', 'Keterangan')]
      : [E('date', 'Tanggal Cair', 'date'), E('orderDate', 'Tanggal Order', 'date'), E('orderId', 'No. Pesanan'), E('channel', 'Kanal', 'select', names('channels')), E('gmv', 'GMV (IDR)', 'number'), E('fee', 'MP Fee (IDR)', 'number'), E('note', 'Catatan')]),
    deposits: () => [E('date', 'Tanggal Masuk', 'date'), E('kind', 'Jenis Setoran', 'select', () => DEPOSIT), E('bank', 'Rekening Bank Tujuan', 'select', names('banks')), E('sender', 'Nama Pengirim / Platform'), E('amount', 'Jumlah Masuk Aktual (IDR)', 'number'), E('desc', 'Keterangan / Periode Settlement'), E('ref', 'No. Referensi Bank (Opsional)'), E('files', '', 'files')],
    expenses: () => [E('date', 'Tanggal Pengeluaran', 'date'), E('bank', 'Rekening Sumber', 'select', () => ['', ...names('banks')()]), E('vendor', 'Nama Vendor / Penerima'), E('status', 'Status Pembayaran', 'select', () => ['Lunas', 'Belum Dibayar']), E('payDate', 'Tanggal Bayar', 'date'), E('due', 'Jatuh Tempo', 'date'), E('fixed', 'Biaya Tetap Bulanan (Sewa/Gaji)', 'checkbox'), E('category', 'Pilih Kategori Biaya', 'select', names('categories')), E('desc', 'Rincian / Deskripsi Item'), E('amount', 'Nominal Biaya (IDR)', 'number'), E('invoice', 'Catatan / No. Faktur Pajak'), E('files', '', 'files')],
    trades: () => [E('date', 'Tanggal PIB / PEB', 'date'), E('kind', 'Jenis Perdagangan', 'select', () => ['IMPORT', 'EXPORT']), E('country', 'Kode Negara Mitra'), E('incoterms', 'Incoterms', 'select', () => ['CIF', 'FOB', 'EXW', 'DDP']), E('party', 'Nama Eksportir / Importir'), E('invoice', 'Commercial Invoice / B/L No.'), E('goods', 'Nilai Barang (IDR)', 'number'), E('duty', 'Bea Masuk & Pajak Impor (IDR)', 'number'), E('cargo', 'Biaya Kargo & Forwarding (IDR)', 'number'), E('note', 'Catatan'), E('files', '', 'files')],
    banks: () => [E('name', 'Nama Rekening'), E('bank', 'Nama Bank'), E('number', 'Nomor Rekening'), E('opening', 'Saldo Awal (IDR)', 'number'), E('openDate', 'Saldo awal berlaku mulai (kosong = semua transaksi dihitung)', 'date')],
    channels: () => [E('name', 'Nama Kanal / Perusahaan'), E('cat', 'Tipe Kanal', 'select', () => ['ONLINE', 'OFFLINE', 'EKSPOR']), E('feePct', 'Komisi Platform (%)', 'number'), E('days', 'Siklus Cair (Hari)', 'number')],
    moves: (r) => [E('date', 'Tanggal', 'date'), E('wh', r.type === 'Mutasi' ? 'Lokasi Asal (Keluar)' : 'Gudang / Toko', 'select', names('warehouses')), ...(r.type === 'Mutasi' ? [E('toWh', 'Lokasi Tujuan (Masuk)', 'select', names('warehouses'))] : []), E('qty', 'Jumlah', 'number'), E('lot', '📄 B/L · PO · LOT No.'), E('supplier', '🚚 Pemasok / Pengirim'), E('note', 'Catatan')],
    stock: () => [E('name', 'Nama Produk (Lokal)'), E('nameKr', 'Nama Produk (Korea)'), E('color', 'Warna (Color)'), E('size', 'Ukuran (Size)'), E('sizeEu', 'Ukuran EU'), E('hpp', 'Harga Pokok (HPP) (IDR)', 'blank'), E('price', 'Harga Jual Default (IDR)', 'blank'), E('safe', 'Stok Aman', 'number')],
  };
  const STATUS = () => ['Perlu Dikirim', 'Dikirim', 'Selesai', 'Retur', 'Batal'];
  let opener = null, pageFiles = [];
  function modal(title, body, foot) {
    opener = document.activeElement;
    $('#modal').innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="panel-head"><h3 class="panel-title">${esc(title)}</h3><button type="button" class="btn btn-sm" data-act="close">${t('✕ Tutup')}</button></div><div class="panel-body">${body}<div class="modal-foot">${foot}</div></div></div>`;
    $('#modal').hidden = false;
    $('#modal input, #modal select')?.focus();
  }
  function closeModal() { if ($('#modal').hidden) return; $('#modal').hidden = true; $('#modal').innerHTML = ''; files = pageFiles; pageFiles = []; opener?.focus?.(); opener = null; }
  function editForm(c, id) {
    const coll = c === 'stock' ? 'products' : c;
    const old = db[coll].find((r) => r.id === id), r = { ...old }, fields = EDIT[c](old);
    pageFiles = files; files = [...(old.files || [])];
    const one = (x) => {
      if (x.type === 'files') return attach();
      if (x.type === 'checkbox') return `<label style="display:flex;align-items:center;gap:6px;font-weight:700;cursor:pointer;"><input type="checkbox" data-m="${x.k}"${r[x.k] ? ' checked' : ''}>${t(x.l)}</label>`;
      if (x.type === 'select') { const o = x.o(); return field(x.l, `<select data-m="${x.k}">${(o.includes(r[x.k]) ? o : [r[x.k] || '', ...o]).map((v) => opt(v, x.k === 'sku' && v ? `[${v}] ${label(v)}` : v ? t(v) : '-', r[x.k])).join('')}</select>`); }
      return field(x.l, `<input type="${x.type === 'blank' ? 'number' : x.type}" step="any" data-m="${x.k}" value="${esc(r[x.k] ?? '')}">`);
    };
    const whs = whList().map((w) => w.name), st = stockNow();
    const before = c === 'stock' ? whs.map((w) => st.get(C.stockKey(old.sku, w)) || 0) : [];
    const qty = c === 'stock' ? `<div class="doc-section form-grid"><strong>${t('Jumlah Fisik Sebenarnya')}</strong>${whs.map((w, i) => `<div class="field"><label>${esc(w)} (${t('sekarang')} ${num(before[i])})</label><input type="number" min="0" step="1" data-q="${i}" value="${before[i]}" aria-label="${esc(w)}"></div>`).join('')}${field('Kode Alasan', `<select id="mreason">${opt('', '-', '')}${REASONS.map((x) => opt(x, t(x), '')).join('')}</select>`)}${isAdmin() ? '' : `<div class="banner banner-warn">${t('Stok baru berubah setelah disetujui Admin.')}</div>`}</div>` : '';
    const canDelete = !['stock', 'channels'].includes(c);
    modal(`${t('Edit')} ${old.orderId || old.sku || old.name || old.date || ''}`, `<form id="mf"><div class="form-grid">${fields.map(one).join('')}${c === 'incomes' && old.kind === 'Order' ? '<div class="draft-total-bar" id="mfee"></div>' : ''}</div>${qty}<div class="doc-section">${field('Alasan Perubahan', '<input type="text" id="mwhy">')}<p style="font-size:12px;color:#64748b;">${t('Dibuat Oleh')}: ${esc(old.by)}${old.editBy ? ` · ${t('Terakhir diedit')}: ${esc(old.editBy)} ${esc(new Date(old.editAt).toLocaleString('id-ID'))}` : ''}</p></div></form>`,
      `${canDelete ? `<button type="button" class="btn btn-danger" id="mdel">${t('Hapus')}</button>` : ''}<button type="button" class="btn" data-act="close">${t('Batal')}</button><button type="button" class="btn btn-primary" id="msave">${t('Simpan')}</button>`);
    const feeLine = () => { const el = $('#mfee'); if (el) el.innerHTML = `GMV <strong>${idr(r.gmv)}</strong> − MP Fee <strong>${idr(r.fee)}</strong> (${pct(C.n(r.fee), C.n(r.gmv))}) = Revenue Settle <strong>${idr(C.n(r.gmv) - C.n(r.fee))}</strong>`; };
    feeLine();
    const read = (e) => { const k = e.target.dataset.m; if (k) { r[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; feeLine(); } };
    $('#mf').addEventListener('input', read); $('#mf').addEventListener('change', read);
    $('#mf').addEventListener('submit', (e) => { e.preventDefault(); $('#msave').click(); });
    $('#msave').addEventListener('click', () => run(async () => {
      fields.forEach((x) => { if (x.type === 'number') { need(String(r[x.k] ?? '').trim() !== '', 'Semua angka wajib diisi'); r[x.k] = number(r[x.k], x.l, -Infinity); } if (x.type === 'blank') r[x.k] = orNull(r[x.k]); });
      if (fields.some((x) => x.type === 'files')) r.files = files;
      if (c === 'sales') {
        const p = product(r.sku);
        if (p && r.sku !== old.sku) { r.name = p.name; r.color = p.color; r.size = p.size; }
        if (String(old.key).startsWith('m:')) r.key = saleKey(r);
        r.edited = true; checkStock([r], [old.id]);
      }
      if (c === 'incomes') { if (String(old.key).startsWith('m:')) r.key = r.orderId ? incKey(r) : ''; r.edited = true; }
      if (c === 'moves') checkStock([r], [old.id]);
      const why = $('#mwhy').value;
      let diff = [];
      if (c === 'stock') {
        const want = whs.map((w, i) => $(`[data-q="${i}"]`).value.trim());
        need(want.every((v) => /^\d+$/.test(v)), 'Jumlah stok harus angka bulat, minimal 0');
        diff = whs.map((w, i) => ({ w, d: Number(want[i]) - before[i] })).filter((x) => x.d);
        if (diff.length) {
          need($('#mreason').value, 'Pilih Kode Alasan karena jumlah stok diubah');
          await pull('moves', 'sales'); // somebody may have sold a pair meanwhile
          const fresh = stockNow();
          if (whs.some((w, i) => (fresh.get(C.stockKey(old.sku, w)) || 0) !== before[i])) { closeModal(); render(); throw new Error(t('Stok SKU ini baru berubah. Buka lagi dan cek jumlahnya.')); }
        }
      }
      const reason = diff.length ? $('#mreason').value : '';
      await save(coll, [r], [], why);
      if (diff.length) await save('moves', diff.map((x) => ({ type: 'Koreksi', date: today(), sku: old.sku, wh: x.w, qty: x.d, reason, note: why, status: 'Disetujui' })), [], why);
      closeModal(); render(); toast(t(diff.length && !isAdmin() ? 'Permintaan koreksi terkirim ke Admin' : 'Tersimpan'));
    }));
    $('#mdel')?.addEventListener('click', (e) => {
      if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = t('Yakin hapus? Klik sekali lagi'); return; }
      run(async () => {
        if (c === 'moves') { const left = C.stock({ ...db, moves: db.moves.filter((x) => x.id !== old.id) }); need(![...left.values()].some((q) => q < 0), 'Kalau dihapus, ada stok yang jadi minus'); }
        await save(coll, [], [old], $('#mwhy').value); closeModal(); render(); toast(t('Dihapus'));
      });
    });
  }

  // ---------- Excel templates and upload. Sales and stock use HQ's own column names, so one file fits both ERPs ----------
  const H = (h, k, type = 'text', req = false, ex = '') => ({ h, k, type, req, ex });
  const newNames = (rows, k, c) => [...new Set(rows.map((r) => r[k]).filter(Boolean))].filter((n) => !db[c].some((x) => x.name === n));
  async function makeMasters(rows) {
    const ch = newNames(rows, 'channel', 'channels'), wh = newNames(rows, 'wh', 'warehouses'), bk = newNames(rows, 'bank', 'banks'), ct = newNames(rows, 'category', 'categories');
    if (ch.length) await save('channels', ch.map((name) => ({ name, cat: /off/i.test((rows.find((r) => r.channel === name) || {}).cat) ? 'OFFLINE' : 'ONLINE', feePct: 0, days: 7 })));
    if (wh.length) await save('warehouses', wh.map((name) => ({ name, type: /toko/i.test((rows.find((r) => r.wh === name) || {}).whType) ? 'OFFLINE_STORE' : 'MAIN_WAREHOUSE' })));
    if (bk.length) await save('banks', bk.map((name) => ({ name, opening: 0 })));
    if (ct.length) await save('categories', ct.map((name) => ({ name, group: 'Operasional Umum' })));
    const skus = new Map();
    rows.forEach((r) => { if (r.sku && r.name && !product(r.sku) && !skus.has(r.sku)) skus.set(r.sku, { sku: r.sku, name: r.name, color: r.color, size: r.size, hpp: r.hpp ?? null, price: r.defPrice ?? null, safe: 20 }); });
    if (skus.size) await save('products', [...skus.values()]);
  }
  const UP = {
    sales: {
      title: '📂 Upload Massal Penjualan Historis', total: (r) => C.sale(r).gmv + C.sale(r).shipping,
      cols: [H('Tanggal_Penjualan', 'date', 'date', true, today()), H('No_Grup_Pesanan', 'orderId', 'text', false, 'ORD-001'), H('Tipe_Penjualan', 'kindText', 'text', false, 'Penjualan Produk'), H('Nama_Kanal', 'channel', 'text', true, 'Shopee'), H('Kategori_Kanal', 'cat', 'text', false, 'ONLINE'), H('Nama_Gudang', 'wh', 'text', false, 'Gudang Bintaro'), H('Kode_SKU', 'sku', 'text', false, 'BLP-SNK-001'), H('Nama_Produk', 'name', 'text', false, 'Sepatu Jalan Urban'), H('Warna', 'color', 'text', false, 'WHITE'), H('Ukuran', 'size', 'text', false, '250'), H('Qty_Terjual', 'qty', 'num', false, 1), H('Qty_Refund', 'refund', 'num', false, 0), H('Harga_Satuan(IDR)', 'price', 'num', false, 490000), H('Pendapatan_Ongkir(IDR)', 'shipping', 'num', false, 0), H('Nama_Host_Live', 'host'), H('GMV_Live(IDR)', 'liveGmv', 'num', false, 0), H('Komisi_Persen(%)', 'pct', 'dec', false, 0), H('Pendapatan_Komisi(IDR)', 'commission', 'num', false, 0), H('Tanggal_Estimasi_Cair', 'estDate', 'date', false, today()), H('Catatan', 'note')],
      make(r) {
        r.type = /live/i.test(r.kindText) ? 'Komisi Live' : /eks/i.test(r.kindText) ? 'Ekspor' : 'Produk';
        r.status = 'Selesai'; r.deduct = false;
        if (r.type === 'Komisi Live') { need(r.liveGmv > 0, 'GMV_Live(IDR) wajib diisi'); if (r.commission) r.pct = r.commission / r.liveGmv * 100; } else {
          need(r.qty > 0, 'Qty_Terjual wajib diisi'); need(r.price > 0, 'Harga_Satuan(IDR) wajib diisi'); need(r.refund <= r.qty, 'Qty_Refund lebih besar dari Qty_Terjual');
          if (r.sku && !product(r.sku)) need(r.name, 'SKU baru butuh Nama_Produk');
          const p = product(r.sku); if (p) { r.name = p.name; r.color = p.color; r.size = p.size; }
        }
        r.key = r.orderId ? saleKey(r) : '';
        return r;
      },
      clash: saleClash, coll: 'sales',
      before(rows) { if (ui.cut) { rows.forEach((r) => { if (r.type !== 'Komisi Live') { need(r.sku && r.wh, 'Untuk memotong stok, Kode_SKU dan Nama_Gudang wajib diisi'); r.deduct = true; } }); checkStock(rows); } else rows.forEach((r) => { r.deduct = false; }); },
    },
    incomes: {
      title: '📂 Upload Massal Income & MP Fee', total: (r) => r.gmv - r.fee, coll: 'incomes', clash: incClash,
      cols: [H('Tanggal_Cair', 'date', 'date', true, today()), H('Tanggal_Order', 'orderDate', 'date', false, today()), H('No_Pesanan', 'orderId', 'text', true, 'ORD-001'), H('Nama_Kanal', 'channel', 'text', true, 'Shopee'), H('GMV(IDR)', 'gmv', 'num', true, 490000), H('MP_Fee(IDR)', 'fee', 'num', true, 98000), H('Catatan', 'note')],
      make(r) { r.kind = 'Order'; r.key = incKey(r); return r; },
    },
    deposits: {
      title: '📂 Upload Massal Setoran Bank', total: (r) => r.amount, coll: 'deposits',
      cols: [H('Tanggal_Masuk', 'date', 'date', true, today()), H('Jenis_Setoran', 'kind', 'text', false, DEPOSIT[0]), H('Nama_Rekening', 'bank', 'text', true, 'BCA Operational'), H('Nama_Pengirim', 'sender', 'text', false, 'PT Shopee Indonesia'), H('Jumlah_Masuk(IDR)', 'amount', 'num', true, 1000000), H('Keterangan', 'desc'), H('No_Referensi', 'ref')],
      make(r) { r.kind = r.kind || DEPOSIT[0]; r.files = []; need(r.amount > 0, 'Jumlah harus lebih dari 0'); return r; },
    },
    expenses: {
      title: '📂 Upload Massal Pengeluaran', total: (r) => r.amount, coll: 'expenses',
      cols: [H('Tanggal_Pengeluaran', 'date', 'date', true, today()), H('Nama_Rekening', 'bank'), H('Nama_Vendor', 'vendor', 'text', false, 'PT J&T Express'), H('Status_Pembayaran', 'status', 'text', true, 'Lunas'), H('Jatuh_Tempo', 'due', 'date'), H('Biaya_Tetap(YA/TIDAK)', 'fixedText', 'text', false, 'TIDAK'), H('Kategori_Biaya', 'category', 'text', true, 'Ongkir lokal & penukaran'), H('Rincian', 'desc'), H('Nominal(IDR)', 'amount', 'num', true, 100000), H('No_Faktur', 'invoice')],
      make(r) { need(/^(lunas|belum)/i.test(r.status), 'Status_Pembayaran harus Lunas atau Belum Dibayar'); r.status = /^lunas/i.test(r.status) ? 'Lunas' : 'Belum Dibayar'; r.payDate = r.status === 'Lunas' ? r.date : ''; r.fixed = /^ya/i.test(r.fixedText); r.files = []; need(r.amount > 0, 'Nominal harus lebih dari 0'); return r; },
    },
    trades: {
      title: '📂 Upload Massal Impor/Ekspor', total: (r) => r.goods + r.duty + r.cargo, coll: 'trades',
      cols: [H('Tanggal_PIB_PEB', 'date', 'date', true, today()), H('Jenis(IMPORT/EXPORT)', 'kind', 'text', true, 'IMPORT'), H('Kode_Negara', 'country', 'text', false, 'KR'), H('Incoterms', 'incoterms', 'text', false, 'CIF'), H('Nama_Mitra', 'party'), H('No_Invoice_BL', 'invoice'), H('Nilai_Barang(IDR)', 'goods', 'num', true, 1000000), H('Bea_Pajak(IDR)', 'duty', 'num', false, 0), H('Kargo(IDR)', 'cargo', 'num', false, 0), H('Catatan', 'note')],
      make(r) { r.kind = r.kind.toUpperCase(); need(['IMPORT', 'EXPORT'].includes(r.kind), 'Jenis harus IMPORT atau EXPORT'); r.incoterms = r.incoterms || 'CIF'; r.files = []; return r; },
    },
    stock: {
      title: '📂 Upload Massal Master Produk & Stok Awal', total: (r) => C.n(r.qty) * C.n(r.hpp), coll: 'moves',
      cols: [H('Tanggal_Masuk', 'date', 'date', false, today()), H('Nama_Gudang', 'wh', 'text', true, 'Gudang Bintaro'), H('Tipe_Gudang', 'whType', 'text', false, 'Gudang'), H('Kode_SKU', 'sku', 'text', true, 'BLP-SNK-001'), H('Nama_Produk', 'name', 'text', true, 'Sepatu Jalan Urban'), H('Warna', 'color', 'text', false, 'WHITE'), H('Ukuran', 'size', 'text', false, '250'), H('Stok_Masuk', 'qty', 'num', true, 120), H('HPP_Satuan(IDR)', 'hpp', 'blank', false, 220000), H('Harga_Jual(IDR)', 'defPrice', 'blank', false, 490000), H('No_BL_LOT', 'lot', 'text', false, 'OPENING-2026'), H('Pemasok', 'supplier'), H('Catatan', 'note')],
      make(r) { r.date = r.date || today(); r.type = 'Barang Masuk'; need(Number.isInteger(r.qty) && r.qty >= 0, 'Stok_Masuk harus angka bulat'); return r; },
      // the same delivery uploaded twice must not add stock twice
      clash: (r) => db.moves.some((m) => ['Barang Masuk', 'Saldo Awal'].includes(m.type) && m.date === r.date && m.sku === r.sku && m.wh === r.wh && m.qty === r.qty && m.lot === r.lot),
      store: (rows) => rows.filter((r) => r.qty > 0),
    },
  };
  async function sheet(name, head, rows, textCols = []) {
    const X = await MI.loadXlsx();
    const ws = X.utils.aoa_to_sheet([head, ...rows]);
    // order numbers stay text: Excel would round 18 digits
    rows.forEach((_, i) => textCols.forEach((j) => { const c = ws[X.utils.encode_cell({ r: i + 1, c: j })]; if (c) { c.t = 's'; c.v = String(c.v ?? ''); c.z = '@'; } }));
    ws['!cols'] = head.map((h) => ({ wch: Math.max(14, String(h).length + 2) }));
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, 'Data');
    X.writeFile(wb, `${name}.xlsx`);
  }
  const template = (g) => {
    const cols = UP[g].cols;
    return sheet(`GTS_Template_${g}_ID`, cols.map((c) => c.h + (c.req ? '*' : '')), [cols.map((c, i) => (i ? c.ex : `[CONTOH-HAPUS] ${c.ex}`)), ...Array.from({ length: 300 }, () => cols.map(() => ''))], cols.map((c, i) => (['text', 'date'].includes(c.type) ? i : -1)).filter((i) => i >= 0));
  };
  async function readUpload(g, file) {
    const X = await MI.loadXlsx(), u = UP[g], buf = await file.arrayBuffer();
    const wb = /\.csv$/i.test(file.name) ? X.read(new TextDecoder().decode(buf).replace(/^\uFEFF/, ''), { type: 'string', raw: true }) : X.read(buf, { type: 'array', cellDates: true });
    const aoa = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    const bare = (h) => String(h).replace(/\*/g, '').trim().toLowerCase();
    const head = (aoa[0] || []).map(bare), at = u.cols.map((c) => head.indexOf(bare(c.h)));
    const miss = u.cols.filter((c, i) => c.req && at[i] < 0);
    if (miss.length) throw new Error(`${t('Kolom tidak ditemukan')}: ${miss.map((c) => c.h).join(', ')}`);
    await pull('sales', 'incomes', 'moves', 'products', 'deposits', 'expenses', 'trades');
    const rows = [], errors = [], keys = new Set();
    let skipped = 0;
    const fields = u.cols.map((c) => c.k).filter((k) => db[u.coll].some((x) => k in x));
    const sig = (r) => JSON.stringify(fields.map((k) => r[k] ?? ''));
    const have = u.clash ? null : new Set(db[u.coll].map(sig));
    aoa.slice(1).forEach((row, i) => {
      if (!row.some((v) => String(v).trim()) || String(row[0]).startsWith('[CONTOH')) return;
      try {
        const r = {};
        u.cols.forEach((c, j) => {
          const v = at[j] < 0 ? '' : row[at[j]], s = String(v ?? '').trim();
          if (c.req && s === '') throw new Error(`${c.h}: ${t('wajib diisi')}`);
          if (c.type === 'date') { r[c.k] = s ? MI.toDate(v) : ''; if (s && !r[c.k]) throw new Error(`${c.h}: ${t('tanggalnya tidak benar')}`); } else if (['num', 'dec', 'blank'].includes(c.type)) {
            const x = C.parseAmount(v, c.type === 'dec');
            if (Number.isNaN(x)) throw new Error(`${c.h}: "${s}" ${t('bukan angka')}`);
            r[c.k] = c.type === 'blank' && s === '' ? null : x;
          } else {
            if (typeof v === 'number' && Math.abs(v) > 999999999999999) throw new Error(`${c.h}: ${t('format sel harus Teks, angkanya sudah dibulatkan Excel')}`);
            r[c.k] = s;
          }
        });
        const x = u.make(r);
        if (u.clash ? u.clash(x) || (x.key && keys.has(x.key)) : have.has(sig(x))) { skipped++; return; }
        if (x.key) keys.add(x.key);
        rows.push(x);
      } catch (e) { errors.push(`${t('Baris')} ${i + 2}: ${e.message}`); }
    });
    const show = u.cols.filter((c) => c.req || ['orderId', 'qty', 'price', 'sku'].includes(c.k));
    form.bulk = { g, name: file.name, rows, errors, skipped, head: show.map((c) => c.h), cells: (r) => show.map((c) => (['num', 'blank'].includes(c.type) ? num(r[c.k]) : r[c.k])), total: rows.reduce((a, r) => a + u.total(r), 0) };
    render();
  }
  async function saveUpload() {
    const p = form.bulk, u = UP[p.g];
    if (u.before) u.before(p.rows);
    await makeMasters(p.rows);
    const rows = u.store ? u.store(p.rows) : p.rows;
    if (rows.length) await save(u.coll, rows, [], `Upload ${p.name}`);
    form.bulk = null; ui.bulk = ''; render(); toast(`${t('Upload massal berhasil')}: ${num(p.rows.length)} ${t('baris')}`);
  }
  let picking = null;
  function pickFile(accept, multiple, fn) {
    picking?.remove();
    const el = (picking = document.createElement('input'));
    el.type = 'file'; el.accept = accept; el.multiple = multiple; el.hidden = true; el.id = 'filepick';
    el.addEventListener('change', () => { const list = [...el.files]; el.remove(); if (list.length) run(() => fn(list)); });
    document.body.append(el); el.click();
  }
  const pickFor = (z) => (z.dataset.drop === 'att' ? pickFile('image/*,application/pdf', true, addFiles) : pickFile('.xlsx,.csv', false, (l) => readUpload(z.dataset.g, l[0])));

  // ---------- marketplace data -> ERP ----------
  // Known rows are updated, new ones added. What a person edited is kept; only status and refund follow the marketplace.
  function plan(orders, settlements, start, wh) {
    const chan = (m) => (db.channels.find((c) => c.market === m) || {}).name;
    const paid = new Set(settlements.filter((s) => s.type !== 'Penyesuaian' && (s.releaseDate || s.date) >= start).map((s) => `${s.channel}|${s.orderId}`));
    const skip = new Set(), out = { sales: [], incomes: [], newS: 0, upS: 0, newI: 0, upI: 0, manual: 0, nosku: 0, noStock: 0, deduct: 0 };
    const sKey = new Map(db.sales.map((r) => [r.key, r])), iKey = new Map(db.incomes.map((r) => [r.key, r]));
    const manS = new Set(db.sales.filter((r) => r.orderId && !r.key.startsWith('o:')).map(C.orderKey));
    const manI = new Set(db.incomes.filter((r) => r.orderId && !r.key.startsWith('s:')).map((r) => `${r.kind}|${C.orderKey(r)}`));
    const adj = (r) => `${r.channel}|${r.orderId}|${r.date}|${Math.round(r.amount)}`;
    const adjs = new Set(db.incomes.filter((r) => r.kind === 'Penyesuaian').map(adj));
    const left = stockNow(), from = conf().stockFrom, seen = new Set();
    const same = (a, b) => Object.keys(b).every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
    orders.filter((o) => o.date >= start || paid.has(`${o.channel}|${o.orderId}`)).forEach((o) => {
      const ch = chan(o.channel);
      if (!ch) { skip.add(o.channel); return; }
      const { pending, ...r } = C.fromOrder(o, ch, db.products, from);
      if (seen.has(r.key)) return;
      seen.add(r.key);
      const old = sKey.get(r.key);
      if (old) {
        const next = old.edited ? { ...old, status: r.status, refund: Math.min(old.qty, r.refund) } : { ...old, ...r, sku: old.sku || r.sku, wh: old.wh, deduct: old.deduct, restock: old.restock, note: old.note || r.note };
        if (!same(old, next)) { out.sales.push(next); out.upS++; }
        return;
      }
      if (manS.has(C.orderKey(r))) { out.manual++; return; }
      if (!r.sku) out.nosku++;
      if (pending && r.status !== 'Batal') {
        const k = C.stockKey(r.sku, wh);
        if (wh && r.sku && (left.get(k) || 0) >= r.qty) { r.wh = wh; r.deduct = true; left.set(k, left.get(k) - r.qty); out.deduct++; } else out.noStock++;
      }
      out.sales.push(r); out.newS++;
    });
    settlements.filter((s) => (s.releaseDate || s.date) >= start).forEach((s) => {
      const ch = chan(s.channel);
      if (!ch) { skip.add(s.channel); return; }
      const r = C.fromSettlement(s, ch);
      if (seen.has(r.key)) return;
      seen.add(r.key);
      const old = iKey.get(r.key);
      if (old) { if (!old.edited && !same(old, r)) { out.incomes.push({ ...old, ...r }); out.upI++; } return; }
      // TikTok names the same adjustment differently per export language
      if (r.kind === 'Penyesuaian') { if (adjs.has(adj(r))) return; adjs.add(adj(r)); }
      if (manI.has(`${r.kind}|${C.orderKey(r)}`)) { out.manual++; return; }
      out.incomes.push(r); out.newI++;
    });
    out.skip = [...skip];
    return out;
  }
  async function syncModal(list) {
    let orders = [], settlements = [], source = 'Data Ballop';
    if (list) {
      const { found, unknown } = await MI.readFiles(list);
      found.forEach((x) => { const k = MI.KINDS[x.kind].target; if (k === 'orders') orders.push(...x.rows); if (k === 'settlements') settlements.push(...x.rows); });
      source = list.map((x) => x.name).join(', ');
      if (!orders.length && !settlements.length) throw new Error(`${t('Ini bukan file order atau income Shopee/TikTok')}: ${unknown.join(', ') || source}`);
    } else [orders, settlements] = await Promise.all([api('/api/orders'), api('/api/settlements')]);
    await pull('sales', 'incomes', 'moves', 'products');
    let p;
    modal(t('Ambil Order & Income Otomatis'), `<p>${esc(source)}</p><div class="form-grid">${field('Mulai tanggal', `<input type="date" id="sy1" value="${today().slice(0, 7)}-01">`)}${field('Potong stok order baru dari gudang', `<select id="sy2">${opt('', t('Jangan potong stok'), '')}${whList().map((w) => opt(w.name, w.name, '')).join('')}</select>`)}</div>
      <div class="banner banner-info" style="margin:14px 0;">${tf('Stok hanya dipotong untuk order baru mulai {0}. Order sebelumnya tidak memotong stok.', conf().stockFrom || '-')}</div><div id="sy3"></div>`, `<button type="button" class="btn" data-act="close">${t('Batal')}</button><button type="button" class="btn btn-primary" id="sy4">${t('Simpan')}</button>`);
    const draw = () => {
      p = plan(orders, settlements, $('#sy1').value || `${today().slice(0, 7)}-01`, $('#sy2').value);
      $('#sy3').innerHTML = `<table class="data-table"><tbody>${[['Order baru (baris)', p.newS], ['Order diperbarui', p.upS], ['Income baru', p.newI], ['Income diperbarui', p.upI], ['Order yang memotong stok', p.deduct], ['Order baru yang belum memotong stok', p.noStock], ['SKU belum cocok (pilih lewat Edit)', p.nosku], ['Sudah diinput manual, dilewati', p.manual]].map(([l, v]) => `<tr><td>${t(l)}</td><td class="num"><strong>${num(v)}</strong></td></tr>`).join('')}</tbody></table>${p.skip.length ? `<div class="banner banner-err" style="margin-top:10px;">${t('Kanal belum terdaftar, jadi dilewati')}: ${esc(p.skip.join(', '))}</div>` : ''}`;
      $('#sy4').disabled = !p.sales.length && !p.incomes.length;
    };
    draw();
    $('#sy1').addEventListener('change', draw); $('#sy2').addEventListener('change', draw);
    $('#sy4').addEventListener('click', () => run(async () => {
      for (const [c, rows] of [['sales', p.sales], ['incomes', p.incomes]]) for (let i = 0; i < rows.length; i += 1500) await save(c, rows.slice(i, i + 1500), [], `Ambil data: ${source}`);
      closeModal(); render(); toast(`${num(p.sales.length)} order, ${num(p.incomes.length)} income`);
    }));
  }

  // ---------- frame ----------
  const MENU = [['Akuntansi & Arus Kas', [['dash', 'Dasbor (Laba Rugi & Kas)'], ['sales', 'Catatan Penjualan'], ['deposits', 'Catatan Setoran Bank'], ['expenses', 'Catatan Pengeluaran & Faktur']]], ['Logistik & Tutup Buku', [['trades', 'Catatan Impor & Ekspor'], ['stock', 'Manajemen Stok & Gudang'], ['closing', 'Tutup Buku Harian']]]];
  const LANGS = [['ko', '한국어 (KR)'], ['id', 'Bahasa Indonesia (ID)'], ['en', 'English (Global)'], ['vi', 'Tiếng Việt (VN)']];
  let last = '';
  function render() {
    uid = 0;
    const key = `${view}|${ui.sale}|${ui.stock}`, y = scrollY, wraps = key === last ? $$('.table-wrap, .excel-sheet-wrap').map((x) => [x.scrollLeft, x.scrollTop]) : [];
    document.documentElement.lang = window.erpLang();
    const title = MENU.flatMap((m) => m[1]).find((m) => m[0] === view)[1];
    $('#app').innerHTML = `<div class="app-shell"><aside class="sidebar"><div class="sidebar-brand"><div class="sidebar-brand-title">GTS GLOBAL ERP</div><div class="sidebar-brand-sub">Cross-Border Finance & Stock</div></div>
      <div class="sidebar-user"><div class="sidebar-user-name"><span>${esc(me.user.name)}</span><span class="badge badge-info">${t('Cabang Lokal')}</span></div><div class="sidebar-user-meta">${esc(me.user.roles.map((r) => ({ admin: 'Admin', ecommerce: 'Staff · E-Commerce', finance: 'Staff · Finance' }[r] || r)).join(', '))}</div><div class="sidebar-user-meta">${ENTITY}</div></div>
      <nav class="sidebar-nav">${MENU.map(([g, items]) => `<div class="nav-section-label">${t(g)}</div>${items.map(([id, l]) => `<button type="button" class="nav-btn${view === id ? ' active' : ''}" data-act="go" data-v="${id}"${view === id ? ' aria-current="page"' : ''}><span>${t(l)}</span></button>`).join('')}`).join('')}</nav>
      <div class="sidebar-footer"><button type="button" class="btn btn-sm" style="width:100%;" data-act="logout">${t('Keluar (Ganti Akun)')}</button></div></aside>
      <div class="main-area"><header class="topbar"><div class="topbar-left"><h2 class="page-title">${t(title)}</h2><span class="badge badge-info" style="font-size:13px;padding:5px 10px;">🏢 ${ENTITY} (IDR)</span></div>
      <div class="topbar-right"><div class="fx-control-strip"><span class="fx-strip-label">${t('📅 Tanggal Kurs')}</span><input type="date" class="fx-date-input" id="fxd" value="${fx.asked}" max="${today()}" aria-label="${t('📅 Tanggal Kurs')}"><span class="fx-rate-pill">📡 ${fx.date || '-'} · <strong>100 IDR = ${fx.rate ? fx.rate.toFixed(2) : '-'} ₩</strong></span><button type="button" class="btn btn-xs" data-act="fx">${t('🔄 Sinkron Kurs')}</button><select id="cur" style="width:auto;font-weight:700;" aria-label="Currency">${[['IDR', t('💱 Mata Uang Lokal (Rp)')], ['USD', '💱 US Dollar ($)'], ['KRW', t('💱 Won Korea (₩)')]].map(([v, l]) => opt(v, l, won() ? cur : 'IDR')).join('')}</select></div>
      <select id="lang" style="width:auto;font-weight:700;" aria-label="Language">${LANGS.map(([v, l]) => opt(v, l, window.erpLang())).join('')}</select><button type="button" class="btn btn-sm" data-act="ai">${t('🌐 Sinkron AI')}</button><button type="button" class="btn btn-sm" data-act="reload">${t('↻ Muat Ulang')}</button></div></header>
      <main class="content-wrap">${VIEWS[view]()}</main></div></div>`;
    draftTotals();
    $$('.table-wrap, .excel-sheet-wrap').forEach((x, i) => { if (wraps[i]) [x.scrollLeft, x.scrollTop] = wraps[i]; });
    scrollTo(0, key === last ? y : 0);
    last = key;
  }
  const lines = () => form.sales.lines;
  const ACT = {
    go: (b) => { if (view !== b.dataset.v) { files = []; ui.creator = ''; ui.bulk = ''; form.bulk = null; } view = b.dataset.v; render(); },
    logout: () => logout(), close: () => closeModal(),
    preset: (b) => { const a = PRESET[b.dataset.i][1](); range = { from: a, to: a ? today() : '' }; render(); },
    mode: (b) => { ui.mode = b.dataset.id; render(); }, ratio: (b) => { ui.pct = Number(b.dataset.p); render(); },
    kind: (b) => { ui.sale = b.dataset.id; ui.bulk = ''; form.bulk = null; render(); },
    stab: (b) => { if (ui.stock !== b.dataset.id) files = []; ui.stock = b.dataset.id; ui.creator = ''; render(); },
    creator: (b) => { ui.creator = ui.creator === b.dataset.id ? '' : b.dataset.id; render(); }, create: () => create(),
    bulk: (b) => { ui.bulk = b.dataset.g; form.bulk = null; render(); }, repick: () => { form.bulk = null; render(); }, bulksave: () => saveUpload(), tpl: (b) => template(b.dataset.g),
    addline: (b) => { for (let i = 0; i < Number(b.dataset.n); i++) lines().push(lineNew(form.sales.wh, stockNow())); render(); },
    rmline: (b) => { lines().splice(Number(b.dataset.i), 1); render(); }, resetline: () => { delete form.sales.lines; render(); },
    addinc: (b) => { for (let i = 0; i < Number(b.dataset.n); i++) form.sales.inc.push(incNew()); render(); },
    rminc: (b) => { form.sales.inc.splice(Number(b.dataset.i), 1); render(); }, resetinc: () => { delete form.sales.inc; render(); },
    addinb: (b) => { for (let i = 0; i < Number(b.dataset.n); i++) form.stock.inb.push(inbNew()); render(); },
    rminb: (b) => { form.stock.inb.splice(Number(b.dataset.i), 1); render(); }, resetinb: () => { delete form.stock.inb; render(); },
    sample: () => { form.stock.inb[0] = { sku: 'BLP-SNK-001', name: 'Sepatu Jalan Urban', color: 'WHITE', size: '250', qty: 120, hpp: 220000, price: 490000 }; render(); toast(t('Ini cuma contoh. Ganti atau hapus sebelum disimpan.')); },
    addexp: () => { form.expenses.items.push({ category: (db.categories[0] || {}).name || '', desc: '', amount: '' }); render(); },
    rmexp: (b) => { form.expenses.items.splice(Number(b.dataset.i), 1); render(); },
    rmfile: (b) => { files.splice(Number(b.dataset.i), 1); drawFiles(); },
    edit: (b) => editForm(b.dataset.c, b.dataset.id),
    editchan: () => editForm('channels', db.channels.find((c) => c.name === form.sales.channel).id),
    decide: async (b) => {
      const m = db.moves.find((r) => r.id === b.dataset.id);
      need(b.dataset.st !== 'Disetujui' || (stockNow().get(C.stockKey(m.sku, m.wh)) || 0) + m.qty >= 0, 'Kalau disetujui, stoknya jadi minus');
      await save('moves', [{ ...m, status: b.dataset.st }]); render(); toast(t('Tersimpan'));
    },
    csv: () => {
      const use = csv.cols.filter((c) => c[3]);
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/^([=+@]|-(?![\d.]+$))/, "'$1")}"`; // a cell must never run as a formula
      const body = [use.map((c) => q(t(c[0]))), ...csv.rows.map((r) => use.map((c) => q(c[3](r))))].map((r) => r.join(',')).join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([`\uFEFF${body}`], { type: 'text/csv' })); a.download = `GTS-ERP-${view}-${today()}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },
    sync: () => syncModal(),
    fx: async () => { try { await loadFx(fx.asked); toast(t('Kurs diperbarui')); } finally { render(); } },
    ai: () => toast(t('Sinkron AI belum aktif di versi ini.')),
    reload: async () => { await pull(...NAMES); render(); toast(t('Data terbaru sudah dimuat')); },
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) {
      if (b.tagName === 'BUTTON') e.preventDefault();
      if (b.dataset.act === 'raw') { pickFile('.xlsx,.csv', true, syncModal); return; } // file pickers must open straight from the click
      run(async () => ACT[b.dataset.act](b));
      return;
    }
    const z = e.target.closest('[data-drop]');
    if (z) pickFor(z);
  });
  document.addEventListener('submit', (e) => {
    const name = e.target.dataset.form;
    if (!name) return;
    e.preventDefault();
    run(async () => { const msg = await SUBMIT[name](); if (['sale', 'fee'].includes(name)) return; files = []; render(); toast(msg || t('Tersimpan')); });
  });
  const listOf = (el) => ({ sale: () => form.sales.lines, inc: () => form.sales.inc, inb: () => form.stock.inb }[el.closest('[data-sheet]').dataset.sheet]());
  document.addEventListener('input', (e) => {
    const el = e.target, d = el.dataset;
    if (d.k && el.type !== 'checkbox') {
      form[view][d.k] = el.value;
      if (view === 'sales' && ['liveGmv', 'pct'].includes(d.k)) { form.sales.commission = Math.round(C.n(form.sales.liveGmv) * C.n(form.sales.pct) / 100); const c = $('[data-k="commission"]'); if (c) c.value = form.sales.commission; }
    }
    if (d.l) {
      const tr = el.closest('[data-line]'), r = listOf(el)[tr.dataset.line], kind = el.closest('[data-sheet]').dataset.sheet;
      r[d.l] = el.value;
      const s = $('[data-sub]', tr), p = $('[data-p]', tr);
      if (s) s.textContent = idr(kind === 'sale' ? (C.n(r.qty) - C.n(r.refund)) * C.n(r.price) : C.n(r.gmv) - C.n(r.fee));
      if (p) p.textContent = pct(C.n(r.fee), C.n(r.gmv));
    }
    if (d.e) form.expenses.items[el.closest('[data-line]').dataset.line][d.e] = el.value;
    if (d.k || d.l || d.e) draftTotals();
  });
  document.addEventListener('change', (e) => {
    const el = e.target, d = el.dataset;
    if (d.k && el.type === 'checkbox') form[view][d.k] = el.checked;
    if (view === 'sales' && ['wh', 'cat', 'channel', 'incKind', 'date'].includes(d.k)) { if (['channel', 'date'].includes(d.k)) delete form.sales.estDate; render(); }
    if (d.l === 'sku' && el.closest('[data-sheet="sale"]')) { const r = listOf(el)[el.closest('[data-line]').dataset.line], p = product(r.sku); r.price = p && p.price !== null ? p.price : 0; render(); }
    if (d.l === 'sku' && el.closest('[data-sheet="inb"]')) { const r = listOf(el)[el.closest('[data-line]').dataset.line], p = product(r.sku); if (p) { Object.assign(r, { name: p.name, color: p.color, size: p.size, hpp: p.hpp ?? '', price: p.price ?? '' }); render(); } }
    if (d.range) { range[d.range] = el.value; render(); }
    if (el.id === 'whf') { ui.whFilter = el.value; render(); }
    if (el.id === 'bulkcut') ui.cut = el.checked;
    if (el.classList.contains('cl')) form.closing.c = $$('.cl').map((x) => x.checked);
    if (el.id === 'cld' && el.value) { ui.closing = el.value; form.closing = {}; render(); }
    if (el.id === 'cur') { const ok = el.value === 'IDR' || (el.value === 'USD' ? fx.usd : fx.rate) > 0; if (ok) cur = el.value; else toast(t('Kurs belum ada. Klik Sinkron Kurs dulu.'), true); render(); return; }
    if (el.id === 'lang') { window.erpSetLang(el.value); if (['id', 'en', 'ko'].includes(el.value)) try { localStorage.setItem('ballopLang', el.value); } catch { /* private mode */ } cur = el.value === 'ko' && fx.rate ? 'KRW' : 'IDR'; render(); }
    if (el.id === 'fxd' && el.value) run(async () => { try { await loadFx(el.value); } finally { render(); } });
  });
  document.addEventListener('paste', (e) => {
    const el = e.target, data = e.clipboardData, zone = $('#modal').hidden ? $('[data-drop="att"]') : $('#modal [data-drop="att"]');
    if (data.files.length && zone) { e.preventDefault(); run(() => addFiles([...data.files])); return; }
    const txt = data.getData('text');
    const sh = el.closest && el.closest('[data-sheet]');
    // "98.000" or "98,000" in a number box means 98000
    if (el.type === 'number' && !(sh && /[\t\n]/.test(txt.trim()))) { const x = C.parseAmount(txt, ['pct', 'nc3', 'feePct'].includes(el.dataset.k || el.dataset.m)); if (!Number.isNaN(x) && txt.trim()) { e.preventDefault(); el.value = x; el.dispatchEvent(new Event('input', { bubbles: true })); } return; }
    if (!sh || (!/[\t\n]/.test(txt.trim()) && sh.dataset.sheet !== 'sale')) return;
    e.preventDefault();
    run(async () => {
      const grid = txt.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((l) => l.split('\t').map((v) => v.trim()));
      const at = Number(el.closest('[data-line]')?.dataset.line || 0), list = listOf(el);
      const toNum = (v) => { const x = C.parseAmount(v); if (Number.isNaN(x)) throw new Error(`"${v}" ${t('bukan angka')}`); return x; };
      if (sh.dataset.sheet === 'sale') {
        // SKU, colour, size, qty, price  or  SKU, qty, price
        const rows = grid.map((c) => {
          const p = product(c[0]); if (!p) throw new Error(`${c[0]}: ${t('SKU tidak ditemukan')}`);
          const [q, price] = c.length >= 4 ? [c[3], c[4]] : [c[1], c[2]];
          return { sku: p.sku, qty: q ? toNum(q) : 1, refund: 0, price: price ? toNum(price) : p.price ?? 0 };
        });
        list.splice(at, rows.length, ...rows);
      } else {
        const cells = sh.dataset.cells.split(','), c0 = Math.max(0, cells.indexOf(el.dataset.l));
        const next = grid.map((c, n) => {
          const r = { ...(list[at + n] || (sh.dataset.sheet === 'inc' ? incNew() : inbNew())) };
          c.forEach((v, j) => {
            const k = cells[c0 + j]; if (!k) return;
            if (k === 'orderId' && /^\d([.,]\d+)?E\+\d+$/i.test(v)) throw new Error(`${v}: ${t('format sel harus Teks, angkanya sudah dibulatkan Excel')}`);
            r[k] = ['gmv', 'fee', 'qty', 'hpp', 'price'].includes(k) ? (v === '' ? '' : toNum(v)) : k === 'orderDate' ? MI.toDate(v) : v;
          });
          return r;
        });
        list.splice(at, next.length, ...next);
      }
      render();
    });
  });
  // drag and drop of files
  ['dragover', 'dragleave', 'drop'].forEach((type) => document.addEventListener(type, (e) => {
    const z = e.target.closest && e.target.closest('[data-drop]');
    if (type !== 'dragleave' && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); // a missed drop must not open the file
    if (!z) return;
    z.classList.toggle('drag-active', type === 'dragover');
    if (type === 'drop' && e.dataTransfer.files.length) { const l = [...e.dataTransfer.files]; run(() => (z.dataset.drop === 'att' ? addFiles(l) : readUpload(z.dataset.g, l[0]))); }
  }));
  // draggable divider between form and ledger
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.split-resizer')) return;
    e.preventDefault();
    const box = $('.split-resizable'), r = box.getBoundingClientRect();
    document.body.classList.add('resizing-split');
    const move = (ev) => { ui.pct = Math.round(Math.min(75, Math.max(25, (ev.clientX - r.left) / r.width * 100))); box.style.setProperty('--left-pct', `${ui.pct}%`); };
    const up = () => { document.body.classList.remove('resizing-split'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
  document.addEventListener('keydown', (e) => {
    const z = e.target.closest && e.target.closest('[data-drop]');
    if (z && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pickFor(z); }
    if ($('#modal').hidden) return;
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') { // keep the focus inside the dialog
      const els = $$('#modal button:not(:disabled), #modal input, #modal select, #modal [tabindex]'), a = els[0], b = els[els.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); b.focus(); } else if (!e.shiftKey && document.activeElement === b) { e.preventDefault(); a.focus(); }
    }
  });

  // ---------- login ----------
  function logout() { token = ''; me = null; SS.set(''); Object.keys(form).forEach((k) => delete form[k]); files = []; closeModal(); db = {}; $('#app').innerHTML = ''; $('#app').hidden = true; $('#login').hidden = false; }
  async function boot() {
    if (!token) { $('#login').hidden = false; return; }
    try {
      me = await api('/api/me');
      if (!me.modules.includes('erp')) { logout(); throw new Error('Akun ini tidak punya akses ERP'); }
      await pull(...NAMES);
      $('#login').hidden = true; $('#app').hidden = false;
      render();
      loadFx(today()).catch(() => {}).then(() => { if (me && $('#modal').hidden && !document.activeElement?.closest?.('form')) render(); });
    } catch (e) { $('#login').hidden = false; $('#le').textContent = e.message; }
  }
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#le').textContent = '';
    try {
      const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: $('#lu').value, password: $('#lp').value }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Gagal login');
      token = body.token; SS.set(token); $('#lp').value = '';
      await boot();
    } catch (err) { $('#le').textContent = err.message; }
  });
  boot();
})();
