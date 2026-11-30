// BALLOP ERP page (/erp). Every list is described in F (its fields); the input table, edit form, Excel template,
// upload and export are all built from that. Formulas live in erp-calc.js, rules are enforced in lib/erp.js.
(() => {
  const C = window.ErpCalc, MI = window.MarketImport, t = window.erpT;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // Jakarta
  const LS = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
  const SS = { get() { try { return sessionStorage.getItem('ballop-admin') || ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem('ballop-admin', v) : sessionStorage.removeItem('ballop-admin'); } catch { /* private mode */ } } };
  const NAMES = ['warehouses', 'products', 'channels', 'banks', 'categories', 'sales', 'incomes', 'deposits', 'expenses', 'trades', 'moves', 'closings', 'settings'];

  let token = SS.get(), me = null, db = {}, view = 'dash', busy = false;
  let cur = LS.get('erpCur') === 'KRW' ? 'KRW' : 'IDR';
  const tab = { sales: 'recap', entry: 'Produk', stock: 'now', master: 'products' };
  const flt = {}; // filters per ledger
  const drafts = {}; // unsaved input rows per table
  let range = { from: `${today().slice(0, 7)}-01`, to: today(), id: 'month' };

  const conf = () => db.settings[0] || {};
  const num = (v) => Math.round(C.n(v)).toLocaleString('id-ID');
  const rp = (v) => {
    const x = C.n(v), k = cur === 'KRW' && C.n(conf().krw) > 0;
    const y = Math.round(k ? x * conf().krw / 100 : x);
    return `${y < 0 ? '−' : ''}${k ? '₩' : 'Rp'}${Math.abs(y).toLocaleString('id-ID')}`;
  };
  const pct = (a, b) => (b ? `${(a / b * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` : '–');
  const isAdmin = () => !!me && me.user.roles.includes('admin');

  function toast(msg, err) {
    const el = $('#toast');
    el.textContent = msg; el.className = `toast on${err ? ' err' : ''}`;
    clearTimeout(toast.id); toast.id = setTimeout(() => { el.className = 'toast'; }, err ? 7000 : 2800);
  }
  async function api(path, opts = {}) {
    const res = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` } });
    const body = await res.json().catch(() => ({}));
    if (res.status === 401) { logout(); throw new Error(t('Sesi habis, login lagi')); }
    if (!res.ok) throw new Error(body.error || `Error ${res.status}`);
    return body;
  }
  const post = (path, data) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const pull = async (...names) => { const got = await Promise.all(names.map((c) => api(`/api/erp?c=${c}`))); names.forEach((c, i) => { db[c] = got[i]; }); };
  async function save(c, rows, del = [], why = '') {
    const r = await post('/api/erp', { c, rows, del: del.map((x) => ({ id: x.id, rev: x.rev })), why });
    const m = new Map(db[c].map((x) => [x.id, x]));
    r.rows.forEach((x) => m.set(x.id, x));
    r.deleted.forEach((id) => m.delete(id));
    db[c] = [...m.values()];
    if (c === 'products') fillSkus();
    return r;
  }
  // one action at a time, so a double click cannot save twice
  async function run(fn) {
    if (busy) return;
    busy = true; document.body.style.cursor = 'progress';
    try { await fn(); } catch (e) { toast(e.message, true); } finally { busy = false; document.body.style.cursor = ''; }
  }

  // ---------- fields ----------
  const names = (c, f = 'name') => () => db[c].map((x) => x[f]);
  const GROUPS = ['Pemasaran / Iklan', 'Logistik & Bea Cukai', 'Pajak & Perizinan', 'Gaji & SDM', 'Operasional Umum'];
  const DEPOSIT = ['Pencairan Marketplace', 'Pembayaran Mitra B2B / Toko', 'Penerimaan Ekspor', 'Kiriman Dana dari HQ Korea', 'Lainnya'];
  const REASONS = ['Stok opname', 'Barang rusak', 'Salah input', 'Sampel / KOL / Gift', 'Barang ditemukan', 'Lainnya'];
  const f = (k, l, type = 'text', o = {}) => ({ k, l, type, ...o });
  const FILES = f('files', 'Lampiran (gambar / PDF)', 'files', { wide: 1 });
  const F = {
    warehouses: [f('name', 'Nama gudang / toko', 'text', { req: 1 }), f('type', 'Tipe', 'select', { opts: ['Gudang', 'Toko Offline'] }), f('note', 'Catatan')],
    products: [f('sku', 'Kode SKU', 'text', { req: 1 }), f('name', 'Nama produk', 'text', { req: 1, w: 240 }), f('nameKr', 'Nama produk (Korea)'), f('color', 'Warna'), f('size', 'Ukuran KR'), f('sizeEu', 'Ukuran EU'),
      f('hpp', 'HPP per pcs', 'money', { blank: 1 }), f('price', 'Harga jual', 'money', { blank: 1 }), f('safe', 'Batas stok aman', 'num')],
    channels: [f('name', 'Nama kanal', 'text', { req: 1 }), f('cat', 'Kategori', 'select', { opts: ['ONLINE', 'OFFLINE', 'EKSPOR'] }), f('market', 'Kode marketplace', 'select', { opts: ['', 'shopee', 'tiktok', 'tokopedia', 'lazada', 'blibli'] }),
      f('feePct', 'Estimasi MP fee (%)', 'num'), f('days', 'Estimasi cair (hari)', 'num')],
    banks: [f('name', 'Nama rekening', 'text', { req: 1 }), f('openDate', 'Tanggal saldo awal', 'date', { req: 1 }), f('opening', 'Saldo awal', 'money', { req: 1 }), f('note', 'Catatan')],
    categories: [f('name', 'Nama kategori', 'text', { req: 1 }), f('group', 'Kelompok', 'select', { opts: GROUPS })],
    sales: [f('date', 'Tanggal order', 'date', { req: 1 }), f('orderId', 'No. pesanan', 'text', { w: 180 }), f('channel', 'Kanal', 'select', { opts: names('channels'), req: 1 }), f('wh', 'Gudang', 'select', { opts: () => ['', ...names('warehouses')()] }),
      f('sku', 'Kode SKU', 'sku', { w: 170 }), f('name', 'Nama produk', 'text', { w: 220 }), f('color', 'Warna'), f('size', 'Ukuran'),
      f('qty', 'Qty', 'num', { req: 1 }), f('price', 'Harga setelah diskon', 'money', { req: 1 }), f('refund', 'Qty refund', 'num'), f('shipping', 'Pendapatan ongkir', 'money'),
      f('status', 'Status', 'select', { opts: ['Perlu Dikirim', 'Dikirim', 'Selesai', 'Retur', 'Batal'] }), f('deduct', 'Potong stok', 'check'), f('restock', 'Refund masuk stok lagi', 'check'), f('note', 'Catatan')],
    incomes: [f('date', 'Tanggal cair', 'date', { req: 1 }), f('orderDate', 'Tanggal order', 'date'), f('orderId', 'No. pesanan', 'text', { req: 1, w: 180 }), f('channel', 'Kanal', 'select', { opts: names('channels'), req: 1 }),
      f('gmv', 'GMV', 'money', { req: 1, cls: 'c-gmv' }), f('fee', 'MP fee (total)', 'money', { req: 1, cls: 'c-fee' }), f('note', 'Catatan')],
    adjust: [f('date', 'Tanggal', 'date', { req: 1 }), f('orderId', 'No. referensi', 'text', { w: 180 }), f('channel', 'Kanal', 'select', { opts: names('channels'), req: 1 }), f('amount', 'Nominal (minus = potongan)', 'money', { req: 1, neg: 1 }), f('note', 'Keterangan', 'text', { req: 1, w: 260 })],
    deposits: [f('date', 'Tanggal masuk', 'date', { req: 1 }), f('kind', 'Jenis setoran', 'select', { opts: DEPOSIT }), f('bank', 'Rekening tujuan', 'select', { opts: names('banks'), req: 1 }), f('sender', 'Pengirim / platform'),
      f('amount', 'Jumlah masuk', 'money', { req: 1 }), f('desc', 'Keterangan / periode settlement', 'text', { w: 220 }), f('ref', 'No. referensi bank'), FILES],
    expenses: [f('date', 'Tanggal', 'date', { req: 1 }), f('vendor', 'Vendor / penerima'), f('category', 'Kategori', 'select', { opts: names('categories'), req: 1 }), f('desc', 'Rincian', 'text', { w: 220 }), f('amount', 'Nominal biaya', 'money', { req: 1 }),
      f('status', 'Status bayar', 'select', { opts: ['Belum Dibayar', 'Lunas'] }), f('bank', 'Rekening sumber', 'select', { opts: () => ['', ...names('banks')()] }), f('payDate', 'Tanggal bayar', 'date'), f('due', 'Jatuh tempo', 'date'),
      f('fixed', 'Biaya tetap bulanan', 'check'), f('invoice', 'No. faktur'), FILES],
    trades: [f('date', 'Tanggal PIB / PEB', 'date', { req: 1 }), f('kind', 'Jenis', 'select', { opts: ['IMPORT', 'EXPORT'] }), f('country', 'Negara mitra'), f('incoterms', 'Incoterms', 'select', { opts: ['CIF', 'FOB', 'EXW', 'DDP'] }),
      f('party', 'Eksportir / importir'), f('invoice', 'No. invoice / B/L'), f('goods', 'Nilai barang', 'money', { req: 1 }), f('duty', 'Bea masuk & pajak', 'money'), f('cargo', 'Kargo & forwarding', 'money'), f('note', 'Catatan'), FILES],
    inbound: [f('date', 'Tanggal masuk', 'date', { req: 1 }), f('wh', 'Gudang', 'select', { opts: names('warehouses'), req: 1 }), f('sku', 'Kode SKU', 'sku', { req: 1, w: 170 }), f('qty', 'Stok masuk', 'num', { req: 1 }),
      f('lot', 'No. B/L / LOT'), f('supplier', 'Pemasok'), f('note', 'Catatan'), FILES],
    transfer: [f('date', 'Tanggal', 'date', { req: 1 }), f('sku', 'Kode SKU', 'sku', { req: 1, w: 170 }), f('wh', 'Dari gudang', 'select', { opts: names('warehouses'), req: 1 }), f('toWh', 'Ke gudang', 'select', { opts: names('warehouses'), req: 1 }), f('qty', 'Qty', 'num', { req: 1 }), f('note', 'Catatan')],
  };
  F.live = [F.sales[0], f('orderId', 'No. referensi', 'text', { w: 160 }), F.sales[2], f('host', 'Nama host live'), f('liveGmv', 'GMV live', 'money', { req: 1 }), f('pct', 'Komisi (%)', 'num', { req: 1 }), F.sales[12], f('note', 'Catatan')];
  // table id -> where its rows are stored
  const COLL = { adjust: 'incomes', inbound: 'moves', transfer: 'moves', live: 'sales', export: 'sales' };
  F.export = F.sales;
  const coll = (g) => COLL[g] || g;
  const BASE = {
    sales: () => ({ type: 'Produk', status: 'Selesai', qty: 1, refund: 0 }), export: () => ({ type: 'Ekspor', status: 'Selesai', qty: 1, refund: 0 }), live: () => ({ type: 'Komisi Live', status: 'Selesai' }),
    incomes: () => ({ kind: 'Order' }), adjust: () => ({ kind: 'Penyesuaian' }), inbound: () => ({ type: 'Barang Masuk' }), transfer: () => ({ type: 'Mutasi' }),
  };
  const CALC = {
    sales: [['Stok', (r) => (r.sku && r.wh ? num(stockNow().get(C.stockKey(r.sku, r.wh)) || 0) : '–')], ['GMV', (r) => rp(C.sale(r).gmv), 'c-gmv']],
    live: [['Komisi', (r) => rp(C.sale({ ...r, type: 'Komisi Live' }).gmv), 'c-gmv']],
    incomes: [['Fee %', (r) => pct(C.n(r.fee), C.n(r.gmv))], ['Revenue settle', (r) => rp(C.n(r.gmv) - C.n(r.fee)), 'c-rev']],
    trades: [['Total', (r) => rp(C.n(r.goods) + C.n(r.duty) + C.n(r.cargo))]],
    inbound: [['Produk', (r) => esc(label(r.sku))]],
    transfer: [['Produk', (r) => esc(label(r.sku))], ['Stok asal', (r) => num(stockNow().get(C.stockKey(r.sku, r.wh)) || 0)]],
  };
  CALC.export = CALC.sales;
  const product = (sku) => db.products.find((p) => p.sku === sku);
  const label = (sku) => { const p = product(sku); return p ? `${p.name} · ${[p.color, p.size].filter(Boolean).join(' / ')}` : sku ? t('SKU tidak terdaftar') : ''; };
  const stockNow = () => C.stock(db);
  const fillSkus = () => { $('#skus').innerHTML = db.products.map((p) => `<option value="${esc(p.sku)}">${esc(label(p.sku))}${p.sizeEu ? ` (EU ${esc(p.sizeEu)})` : ''}</option>`).join(''); };
  // 1.250.000 / 1,250,000 / Rp 1250000 are all the same amount; only percentages read 19.875 as a decimal
  const amount = (v, dec) => { const x = C.parseAmount(v, dec); return Number.isNaN(x) ? 0 : x; };
  const DEC = ['pct', 'feePct'];
  const idNum = (v) => C.n(amount(v)).toLocaleString('id-ID', { maximumFractionDigits: 2 });
  const blankRow = (g) => {
    const last = (drafts[g] || []).slice(-1)[0] || {};
    const r = { ...(BASE[g] ? BASE[g]() : {}) };
    F[g].forEach((x) => {
      if (r[x.k] !== undefined) return;
      const opts = x.type === 'select' ? (typeof x.opts === 'function' ? x.opts() : x.opts) : null;
      r[x.k] = x.type === 'date' ? (x.req ? last[x.k] || today() : '') : x.type === 'check' ? false : x.type === 'files' ? [] : opts ? last[x.k] || (x.opts.length === 0 && x.req && opts.length > 1 ? '' : opts[0] || '') : '';
    });
    return r;
  };
  const touched = (g, r) => F[g].some((x) => !['date', 'select', 'check', 'files'].includes(x.type) && !(x.k in (BASE[g] ? BASE[g]() : {})) && String(r[x.k] ?? '') !== '');
  function fromSku(r, g) {
    const p = product(r.sku);
    if (!p || !['sales', 'export'].includes(g)) return;
    r.name = p.name; r.color = p.color; r.size = p.size;
    if (r.price === '' && p.price !== null) r.price = p.price;
  }
  // typed row -> stored row, with a readable error
  function ready(g, r) {
    const out = { ...(BASE[g] ? BASE[g]() : {}), ...r };
    F[g].forEach((x) => {
      if (x.type === 'money' || x.type === 'num') {
        const raw = String(out[x.k] ?? '').trim();
        if (x.req && raw === '') throw new Error(`${t(x.l)}: ${t('wajib diisi')}`);
        if (raw && Number.isNaN(C.parseAmount(out[x.k], DEC.includes(x.k)))) throw new Error(`${t(x.l)}: "${raw}" ${t('bukan angka')}`);
        out[x.k] = x.blank && raw === '' ? null : amount(out[x.k], DEC.includes(x.k));
      } else if (x.req && !String(out[x.k] ?? '').trim()) throw new Error(`${t(x.l)}: ${t('wajib diisi')}`);
    });
    const c = coll(g);
    if (out.sku && c !== 'products' && !product(out.sku)) throw new Error(`${out.sku}: ${t('SKU tidak terdaftar')}`);
    [['channel', 'channels'], ['wh', 'warehouses'], ['toWh', 'warehouses'], ['bank', 'banks'], ['category', 'categories']].forEach(([k, m]) => {
      if (out[k] && c !== m && SCHEMA_HAS(g, k) && !db[m].some((x) => x.name === out[k])) throw new Error(`${out[k]}: ${t('belum ada di Pengaturan')}`);
    });
    // the same order line or payout typed twice is refused by the server
    if (c === 'sales' && out.orderId && (!out.key || out.key.startsWith('m:'))) out.key = `m:${out.channel}|${out.orderId}|${out.type === 'Komisi Live' ? 'live' : out.sku || `${out.name}|${out.size}`}`;
    if (c === 'incomes' && out.orderId && (!out.key || out.key.startsWith('m:'))) out.key = `m:${out.kind}|${out.channel}|${out.orderId}|${out.date}`;
    return out;
  }
  const SCHEMA_HAS = (g, k) => F[g].some((x) => x.k === k);
  // an order that already came in from the marketplace must not be typed in again
  function clash(c, r) {
    if (!r.orderId || r.id) return false;
    if (c === 'sales') return db.sales.some((x) => C.orderKey(x) === C.orderKey(r) && (x.key.startsWith('o:') || x.key === r.key));
    if (c === 'incomes') return db.incomes.some((x) => C.orderKey(x) === C.orderKey(r) && x.kind === r.kind && (x.key.startsWith('s:') || x.key === r.key));
    return false;
  }

  // ---------- input table ----------
  function control(x, v, attrs) {
    const a = `${attrs} data-k="${x.k}" aria-label="${esc(t(x.l))}"`;
    if (x.type === 'select') {
      const o = typeof x.opts === 'function' ? x.opts() : x.opts;
      const all = v && !o.includes(v) ? [v, ...o] : o.includes(v) || (v === '' && o.includes('')) ? o : ['', ...o];
      return `<select ${a}>${all.map((y) => `<option value="${esc(y)}"${y === v ? ' selected' : ''}>${y === '' ? '–' : esc(t(y))}</option>`).join('')}</select>`;
    }
    if (x.type === 'check') return `<input type="checkbox" ${a}${v ? ' checked' : ''}>`;
    if (x.type === 'date') return `<input type="date" ${a} value="${esc(v)}">`;
    if (x.type === 'sku') return `<input list="skus" ${a} value="${esc(v)}" placeholder="GBI-SPRT-…" autocomplete="off">`;
    if (x.type === 'money' || x.type === 'num') return `<input class="num" inputmode="decimal" ${a} value="${esc(v === '' || v === null || v === undefined ? '' : x.type === 'money' ? idNum(v) : v)}">`;
    return `<input ${a} value="${esc(v ?? '')}">`;
  }
  const gridCols = (g) => F[g].filter((x) => x.type !== 'files');
  function grid(g, title, help = '') {
    if (!drafts[g] || !drafts[g].length) { drafts[g] = []; for (let i = 0; i < 3; i++) drafts[g].push(blankRow(g)); }
    const all = gridCols(g), calc = CALC[g] || [];
    // the note goes last, so the calculated result sits next to its numbers
    const cols = all.filter((x) => x.k !== 'note'), tail = calc.length ? all.filter((x) => x.k === 'note') : [];
    if (!calc.length) cols.push(...all.filter((x) => x.k === 'note'));
    const th = (x) => `<th class="${x.cls || ''}${x.req ? ' req' : ''}" style="min-width:${x.w || (x.type === 'num' || x.type === 'check' ? 80 : 118)}px">${t(x.l)}</th>`;
    return `<section class="panel"><div class="head"><h2>${t(title)}</h2>
      <button class="btn" data-act="tpl" data-g="${g}">${t('Unduh template Excel')}</button><button class="btn" data-act="upload" data-g="${g}">${t('Upload Excel')}</button></div>
      <p class="mut small">${help ? `${t(help)} ` : ''}${t('Bisa diketik langsung atau copy-paste dari Excel (Ctrl+V). Kolom bertanda * wajib diisi.')}</p>
      <div class="scroll"><table class="grid" data-grid="${g}"><thead><tr><th>#</th>${cols.map(th).join('')}${calc.map((c) => `<th class="r ${c[2] || ''}">${t(c[0])}</th>`).join('')}${tail.map(th).join('')}<th></th></tr></thead>
      <tbody>${drafts[g].map((r, i) => `<tr data-i="${i}"><td class="calc">${i + 1}</td>${cols.map((x) => `<td class="${x.cls || ''}${x.type === 'check' ? ' mid' : ''}">${control(x, r[x.k], '')}</td>`).join('')}${calc.map((c, j) => `<td class="calc ${c[2] || ''}" data-c="${j}">${c[1](numeric(g, r))}</td>`).join('')}${tail.map((x) => `<td>${control(x, r[x.k], '')}</td>`).join('')}<td class="mid"><button class="btn sm" data-act="rmrow" data-g="${g}" data-i="${i}" aria-label="${t('Hapus baris')}">✕</button></td></tr>`).join('')}</tbody></table></div>
      <div class="head" style="margin:12px 0 0"><button class="btn" data-act="addrow" data-g="${g}" data-n="1">+ ${t('Baris')}</button><button class="btn" data-act="addrow" data-g="${g}" data-n="5">+ 5 ${t('Baris')}</button><button class="btn" data-act="resetgrid" data-g="${g}">${t('Reset')}</button>
      <button class="btn pri" style="margin-left:auto" data-act="savegrid" data-g="${g}">${t('Simpan')}</button></div></section>`;
  }
  const numeric = (g, r) => { const o = { ...r }; F[g].forEach((x) => { if (x.type === 'money' || x.type === 'num') o[x.k] = amount(o[x.k], DEC.includes(x.k)); }); return o; };
  function recalc(tr, g, r) { (CALC[g] || []).forEach((c, j) => { const td = $(`[data-c="${j}"]`, tr); if (td) td.innerHTML = c[1](numeric(g, r)); }); }
  async function saveGrid(g) {
    const rows = drafts[g].filter((r) => touched(g, r));
    if (!rows.length) throw new Error(t('Belum ada baris yang diisi'));
    const out = rows.map((r) => { try { return ready(g, r); } catch (e) { throw new Error(`${t('Baris')} ${drafts[g].indexOf(r) + 1}: ${e.message}`); } });
    const hit = out.find((r) => clash(coll(g), r));
    if (hit) throw new Error(`${hit.orderId}: ${t('sudah ada, jadi tidak disimpan dobel')}`);
    checkStock(out);
    await save(coll(g), out);
    drafts[g] = [];
    render(); toast(`${out.length} ${t('baris tersimpan')}`);
  }
  // selling or moving more than there is
  function checkStock(rows, old) {
    const st = C.stock(old ? { ...db, sales: db.sales.filter((x) => x.id !== old.id), moves: db.moves.filter((x) => x.id !== old.id) } : db);
    const need = {};
    rows.forEach((r) => {
      const q = r.type === 'Mutasi' ? r.qty : r.deduct && r.status !== 'Batal' ? r.qty - (r.restock ? C.n(r.refund) : 0) : 0;
      if (q) need[C.stockKey(r.sku, r.wh)] = (need[C.stockKey(r.sku, r.wh)] || 0) + q;
    });
    Object.entries(need).forEach(([k, q]) => { if (q > (st.get(k) || 0)) { const [sku, wh] = k.split('|'); throw new Error(`${t('Stok tidak cukup')}: ${sku}, ${wh} (${t('ada')} ${num(st.get(k) || 0)}, ${t('butuh')} ${num(q)})`); } });
  }

  // ---------- Excel ----------
  async function sheet(name, head, rows, textCols = []) {
    const X = await MI.loadXlsx();
    const ws = X.utils.aoa_to_sheet([head, ...rows]);
    // order numbers are text: Excel would round 18 digits
    rows.forEach((_, i) => textCols.forEach((j) => { const cell = ws[X.utils.encode_cell({ r: i + 1, c: j })]; if (cell) { cell.t = 's'; cell.v = String(cell.v ?? ''); cell.z = '@'; } }));
    ws['!cols'] = head.map((h) => ({ wch: Math.max(14, String(h).length + 2) }));
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, 'Data');
    X.writeFile(wb, `${name}.xlsx`);
  }
  const textCol = (x) => ['text', 'sku', 'date'].includes(x.type);
  const tplHead = (x) => t(x.l, 'id') + (x.req ? '*' : '');
  async function template(g) {
    const cols = gridCols(g);
    const ex = cols.map((x, i) => {
      const v = x.type === 'date' ? today() : x.type === 'select' ? (typeof x.opts === 'function' ? x.opts() : x.opts).find(Boolean) || '' : x.type === 'money' ? (x.k === 'fee' ? 100000 : 500000) : x.type === 'num' ? 1 : x.type === 'check' ? 'TIDAK' : x.type === 'sku' ? (db.products[0] || {}).sku || '' : '';
      return i ? v : `[CONTOH-HAPUS] ${v}`;
    });
    const blank = Array.from({ length: 300 }, () => cols.map(() => ''));
    await sheet(`Template-ERP-${g}`, cols.map(tplHead), [ex, ...blank], cols.map((x, i) => (textCol(x) ? i : -1)).filter((i) => i >= 0));
  }
  const truthy = (v) => v === true || /^(ya|yes|true|1|x|✓)$/i.test(String(v).trim());
  function cell(x, v) {
    if (x.type === 'date') return String(v ?? '').trim() === '' ? '' : MI.toDate(v) || String(v);
    if (x.type === 'check') return truthy(v);
    if (x.type === 'money' || x.type === 'num') return v;
    if (typeof v === 'number' && Math.abs(v) > 999999999999999) throw new Error(`${t(x.l)}: ${t('format sel harus Teks, angkanya sudah dibulatkan Excel')}`);
    return String(v ?? '').trim();
  }
  function pickFile(accept, multiple, fn) {
    const el = document.createElement('input');
    el.type = 'file'; el.accept = accept; el.multiple = multiple; el.hidden = true; el.id = 'filepick';
    $('#filepick')?.remove();
    el.addEventListener('change', () => { const fs = [...el.files]; el.remove(); if (fs.length) run(() => fn(fs)); });
    document.body.append(el); el.click();
  }
  async function readUpload(g, file) {
    const X = await MI.loadXlsx();
    const buf = await file.arrayBuffer();
    const wb = /\.csv$/i.test(file.name) ? X.read(new TextDecoder().decode(buf).replace(/^﻿/, ''), { type: 'string', raw: true }) : X.read(buf, { type: 'array', cellDates: true });
    const aoa = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
    const cols = gridCols(g);
    const head = (aoa[0] || []).map((h) => String(h).trim().toLowerCase());
    const at = cols.map((x) => head.indexOf(tplHead(x).toLowerCase()));
    const miss = cols.filter((x, i) => x.req && at[i] < 0);
    if (miss.length) throw new Error(`${t('Kolom tidak ditemukan')}: ${miss.map((x) => t(x.l)).join(', ')}. ${t('Pakai template dari halaman ini.')}`);
    const good = [], errors = [], skipped = [];
    const sig = (r) => JSON.stringify(cols.map((x) => r[x.k] ?? ''));
    const have = new Set(db[coll(g)].map(sig));
    const keys = new Set();
    aoa.slice(1).forEach((row, i) => {
      if (!row.some((v) => String(v).trim()) || String(row[0]).startsWith('[CONTOH')) return;
      try {
        const raw = blankRow(g);
        cols.forEach((x, j) => { if (at[j] >= 0) { const v = cell(x, row[at[j]]); if (v !== '' || !(x.type === 'select')) raw[x.k] = v; } });
        if (raw.sku) { const typed = raw.price; fromSku(raw, g); if (typed !== '') raw.price = typed; }
        const r = ready(g, raw);
        if (clash(coll(g), r) || (r.key && keys.has(r.key)) || (['products', 'warehouses', 'channels', 'banks', 'categories'].includes(g) && db[g].some((y) => (y.sku || y.name) === (r.sku || r.name))) || have.has(sig(r))) { skipped.push(i + 2); return; }
        if (r.key) keys.add(r.key);
        good.push(r);
      } catch (e) { errors.push(`${t('Baris')} ${i + 2}: ${e.message}`); }
    });
    return { good, errors, skipped, cols };
  }
  async function upload(g, file) {
    const { good, errors, skipped, cols } = await readUpload(g, file);
    modal(`<h2>${t('Cek sebelum disimpan')}</h2><p>${esc(file.name)}: <b class="good">${good.length} ${t('baris siap')}</b> · ${skipped.length} ${t('sudah ada, dilewati')} · <b class="${errors.length ? 'bad' : ''}">${errors.length} ${t('salah')}</b></p>
      ${errors.length ? `<div class="note warn">${errors.slice(0, 12).map(esc).join('<br>')}${errors.length > 12 ? '<br>…' : ''}<br><b>${t('Perbaiki semua baris yang salah dulu, lalu upload ulang. Belum ada yang disimpan.')}</b></div>` : ''}
      <div class="scroll tall"><table><thead><tr>${cols.map((x) => `<th>${t(x.l)}</th>`).join('')}</tr></thead><tbody>${good.slice(0, 50).map((r) => `<tr>${cols.map((x) => `<td class="${x.type === 'money' || x.type === 'num' ? 'r' : ''}">${show(x, r[x.k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${good.length > 50 ? `<p class="mut small">${t('Menampilkan 50 baris pertama')}</p>` : ''}
      <div class="foot"><button class="btn" data-act="close">${t('Batal')}</button><button class="btn pri" id="okup"${good.length && !errors.length ? '' : ' disabled'}>${t('Simpan')} ${good.length} ${t('baris')}</button></div>`, true);
    $('#okup').addEventListener('click', () => run(async () => {
      checkStock(good);
      await save(coll(g), good, [], `Upload ${file.name}`);
      closeModal(); render(); toast(`${good.length} ${t('baris tersimpan')}`);
    }));
  }
  const show = (x, v) => (x.type === 'money' ? (v === null || v === '' || v === undefined ? `<span class="warnc">${t('kosong')}</span>` : rp(v)) : x.type === 'num' ? Number(C.n(v)).toLocaleString('id-ID') : x.type === 'check' ? (v ? '✓' : '–')
    : x.type === 'files' ? (v || []).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">${t('File')} ${i + 1}</a>`).join(' ') || '–' : x.type === 'select' ? esc(t(v || '–')) : esc(v || '–'));

  // ---------- ledger ----------
  const RANGES = [['today', 'Hari ini'], ['7', '7 hari'], ['month', 'Bulan ini'], ['30', '30 hari'], ['90', '3 bulan'], ['all', 'Semua']];
  function setRange(id) {
    const d = today();
    range = { id, to: id === 'all' ? '' : d, from: id === 'all' ? '' : id === 'today' ? d : id === 'month' ? `${d.slice(0, 7)}-01` : C.addDays(d, 1 - Number(id)) };
  }
  const rangeBar = () => `<div class="filters"><input type="date" data-range="from" value="${range.from}" aria-label="${t('Dari tanggal')}"> – <input type="date" data-range="to" value="${range.to}" aria-label="${t('Sampai tanggal')}">
    ${RANGES.map(([id, l]) => `<button class="btn sm${range.id === id ? ' pri' : ''}" data-act="range" data-id="${id}">${t(l)}</button>`).join('')}</div>`;
  // cols: [label, html(row), class, value(row) for Excel, total(rows)]
  function ledger(id, title, rows, cols, o = {}) {
    const s = (flt[id] = flt[id] || { q: '', ch: '', st: '', page: 0 });
    const chans = o.channel ? [...new Set(rows.map((r) => r.channel))].filter(Boolean).sort() : [];
    const sts = o.status ? [...new Set(rows.map(o.status))].filter(Boolean) : [];
    const q = s.q.toLowerCase();
    const list = rows.filter((r) => (!s.ch || r.channel === s.ch) && (!s.st || o.status(r) === s.st) && (!q || JSON.stringify(r).toLowerCase().includes(q)));
    const size = 100, pages = Math.max(1, Math.ceil(list.length / size));
    s.page = Math.min(s.page, pages - 1);
    ledger.last = ledger.last || {};
    ledger.last[id] = { list, cols, title };
    const part = list.slice(s.page * size, (s.page + 1) * size);
    const totals = cols.some((c) => c[4]);
    return `<section class="panel"><div class="head"><h2>${t(title)} <span class="mut">(${num(list.length)})</span></h2><button class="btn" data-act="xls" data-id="${id}">${t('Unduh Excel')}</button></div>
      ${o.dated ? rangeBar() : ''}
      <div class="filters"><input data-q="${id}" value="${esc(s.q)}" placeholder="${t('Cari no. pesanan, SKU, nama…')}" aria-label="${t('Cari')}" style="width:270px">
      ${chans.length ? `<select data-f="ch" data-id="${id}" aria-label="${t('Kanal')}"><option value="">${t('Semua kanal')}</option>${chans.map((c) => `<option${c === s.ch ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>` : ''}
      ${sts.length ? `<select data-f="st" data-id="${id}" aria-label="${t('Status')}"><option value="">${t('Semua status')}</option>${sts.map((c) => `<option value="${esc(c)}"${c === s.st ? ' selected' : ''}>${esc(t(c))}</option>`).join('')}</select>` : ''}</div>
      <div class="scroll tall"><table><thead><tr>${cols.map((c) => `<th class="${c[2] || ''}">${t(c[0])}</th>`).join('')}</tr></thead>
      <tbody>${part.map((r) => `<tr>${cols.map((c) => `<td class="${c[2] || ''}">${c[1](r)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="empty">${t('Belum ada data di periode atau filter ini.')}</td></tr>`}</tbody>
      ${totals && list.length ? `<tfoot><tr>${cols.map((c, i) => `<td class="${c[2] || ''}">${c[4] ? c[4](list) : i === 0 ? t('Total') : ''}</td>`).join('')}</tr></tfoot>` : ''}</table></div>
      ${pages > 1 ? `<div class="filters" style="margin:10px 0 0"><button class="btn sm" data-act="page" data-id="${id}" data-n="-1"${s.page ? '' : ' disabled'}>←</button> ${s.page + 1} / ${pages} <button class="btn sm" data-act="page" data-id="${id}" data-n="1"${s.page < pages - 1 ? '' : ' disabled'}>→</button></div>` : ''}</section>`;
  }
  const sum = (fn) => (rows) => rows.reduce((a, r) => a + C.n(fn(r)), 0);
  const cText = (l, k, cls = '') => [l, (r) => esc(r[k] || '–'), cls, (r) => r[k] ?? ''];
  const cMoney = (l, fn, cls = '', total = true) => [l, (r) => rp(fn(r)), `r ${cls}`, (r) => Math.round(C.n(fn(r))), total ? (rows) => rp(sum(fn)(rows)) : null];
  const cNum = (l, fn, total = true) => [l, (r) => num(fn(r)), 'r', (r) => C.n(fn(r)), total ? (rows) => num(sum(fn)(rows)) : null];
  const cField = (x) => (x.type === 'money' ? [x.l, (r) => show(x, r[x.k]), `r ${x.cls || ''}`, (r) => r[x.k] ?? ''] : [x.l, (r) => show(x, r[x.k]), x.type === 'num' ? 'r' : x.type === 'date' ? 'nw' : '', (r) => (Array.isArray(r[x.k]) ? r[x.k].join(' ') : typeof r[x.k] === 'boolean' ? (r[x.k] ? 'YA' : 'TIDAK') : r[x.k] ?? '')]);
  const cEdit = (g) => ['', (r) => (typeof g === 'function' ? g(r) : g) ? `<button class="btn sm" data-act="edit" data-g="${typeof g === 'function' ? g(r) : g}" data-id="${esc(r.id)}">${t('Edit')}</button>` : '', 'nw', null];
  const inR = (rows, k = 'date') => rows.filter((r) => C.inRange(r[k], range.from, range.to)).sort((a, b) => b[k].localeCompare(a[k]));
  const CHIP = { Selesai: 'g', Lunas: 'g', Disetujui: 'g', 'Sudah cair': 'g', Dikirim: 'b', 'Perlu Dikirim': 'y', 'Belum Dibayar': 'y', Menunggu: 'y', 'Belum cair': 'y', Retur: 'r', Batal: 'r', Ditolak: 'r' };
  const chip = (s) => `<span class="chip ${CHIP[s] || ''}">${esc(t(s))}</span>`;
  const cStatus = (l, fn) => [l, (r) => chip(fn(r)), '', fn];

  // ---------- modal + edit form ----------
  let opener = null;
  function modal(html, big) {
    opener = opener || document.activeElement;
    $('#modal').innerHTML = `<div class="box${big ? ' big' : ''}" role="dialog" aria-modal="true">${html}</div>`;
    $('#modal').hidden = false;
    $('#modal input, #modal select, #modal button')?.focus();
  }
  function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; opener?.focus?.(); opener = null; }
  const fileList = (urls) => urls.map((u, i) => `<span class="chip"><a href="${esc(u)}" target="_blank" rel="noopener">${t('File')} ${i + 1}</a> <button type="button" class="btn sm" data-rmfile="${i}" aria-label="${t('Hapus')}">✕</button></span>`).join(' ');
  async function sendFiles(files) {
    const urls = [];
    for (const file of files) {
      const target = await post('/api/upload-url', { type: file.type });
      if (target.mode === 'signed') {
        const res = await fetch(target.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type, 'x-upsert': 'false' }, body: file });
        if (!res.ok) throw new Error(`Upload gagal (${res.status})`);
        urls.push(target.publicUrl);
      } else urls.push((await api('/api/upload', { method: 'POST', headers: { 'Content-Type': file.type }, body: file })).url);
    }
    return urls;
  }
  function editForm(g, old) {
    const r = old ? { ...old, files: [...(old.files || [])] } : blankRow(g);
    const hasFiles = F[g].some((x) => x.type === 'files');
    const calc = () => (CALC[g] || []).map((c) => `<div class="card ${c[2] || ''}"><small>${t(c[0])}</small><b>${c[1](numeric(g, r))}</b></div>`).join('');
    modal(`<h2>${t(old ? 'Edit data' : 'Tambah data')}</h2>${old && old.by ? `<p class="mut small">${t('Dibuat')} ${esc(old.by)}${old.editBy ? ` · ${t('Terakhir diedit')} ${esc(old.editBy)}, ${new Date(old.editAt).toLocaleString('id-ID')}` : ''}</p>` : ''}
      <form class="form" id="ef" style="margin-top:12px">${F[g].map((x) => (x.type === 'files' ? `<div class="wide"><b class="small">${t(x.l)}</b><button type="button" class="drop" id="addf" style="width:100%;margin:5px 0">${t('Klik untuk pilih file, atau tempel gambar dengan Ctrl+V')}</button><div id="fl">${fileList(r.files)}</div><p class="warnc small">${t('Siapa pun yang punya link file bisa membukanya. Jangan upload KTP, kartu bank, atau dokumen rahasia.')}</p></div>`
      : `<label class="${x.type === 'check' ? 'ck' : ''}">${x.type === 'check' ? `${control(x, r[x.k], '')}<span>${t(x.l)}</span>` : `<span class="${x.req ? 'req' : ''}">${t(x.l)}</span>${control(x, r[x.k], '')}`}</label>`)).join('')}
      ${old ? `<label class="wide">${t('Alasan perubahan (masuk ke riwayat)')}<input id="why"></label>` : ''}
      <div class="cards wide" id="ec" style="margin:0">${calc()}</div></form>
      <div class="foot">${old ? `<button class="btn red" id="delrow">${t('Hapus')}</button>` : ''}<button class="btn" data-act="close">${t('Batal')}</button><button class="btn pri" id="saverow">${t('Simpan')}</button></div>`);
    const form = $('#ef');
    const read = (e) => {
      const k = e.target.dataset.k; if (!k) return;
      r[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      if (k === 'sku' && e.type === 'change' && product(r.sku)) { fromSku(r, g); ['name', 'color', 'size', 'price'].forEach((n) => { const el = $(`[data-k="${n}"]`, form); if (el) el.value = n === 'price' && r[n] !== '' ? idNum(r[n]) : r[n]; }); }
      $('#ec').innerHTML = calc();
    };
    form.addEventListener('input', read); form.addEventListener('change', read);
    form.addEventListener('submit', (e) => e.preventDefault());
    if (hasFiles) {
      const add = (files) => run(async () => { r.files.push(...await sendFiles(files)); $('#fl').innerHTML = fileList(r.files); toast(t('File terupload. Klik Simpan.')); });
      $('#addf').addEventListener('click', () => pickFile('image/*,application/pdf', true, async (fs) => { r.files.push(...await sendFiles(fs)); $('#fl').innerHTML = fileList(r.files); }));
      $('#fl').addEventListener('click', (e) => { const b = e.target.closest('[data-rmfile]'); if (b) { r.files.splice(Number(b.dataset.rmfile), 1); $('#fl').innerHTML = fileList(r.files); } });
      form.addEventListener('paste', (e) => { const fs = [...e.clipboardData.files]; if (fs.length) { e.preventDefault(); add(fs); } });
    }
    $('#saverow').addEventListener('click', () => run(async () => {
      const row = ready(g, r);
      if (clash(coll(g), row)) throw new Error(`${row.orderId}: ${t('sudah ada, jadi tidak disimpan dobel')}`);
      if (old && 'edited' in old) row.edited = true;
      checkStock([row], old);
      await save(coll(g), [row], [], old ? $('#why').value : '');
      closeModal(); render(); toast(t('Tersimpan'));
    }));
    $('#delrow')?.addEventListener('click', (e) => {
      // second click on the same button confirms
      if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = t('Yakin hapus? Klik sekali lagi'); return; }
      run(async () => { await save(coll(g), [], [old], $('#why').value); closeModal(); render(); toast(t('Dihapus. Isinya tetap ada di Riwayat Perubahan.')); });
    });
  }

  // ---------- marketplace data -> ERP ----------
  // Known rows are updated, new ones added. What a person edited (SKU, warehouse, price) is kept; only status and refund follow the marketplace.
  function plan(orders, settlements, start, wh) {
    const chan = (m) => (db.channels.find((c) => c.market === m) || {}).name;
    const paid = new Set(settlements.filter((s) => s.type !== 'Penyesuaian' && (s.releaseDate || s.date) >= start).map((s) => `${s.channel}|${s.orderId}`));
    const skip = new Set(), out = { sales: [], incomes: [], newS: 0, upS: 0, newI: 0, upI: 0, manual: 0, nosku: 0, noStock: 0, deduct: 0 };
    const sKey = new Map(db.sales.map((r) => [r.key, r])), iKey = new Map(db.incomes.map((r) => [r.key, r]));
    const manS = new Set(db.sales.filter((r) => r.orderId && !r.key.startsWith('o:')).map(C.orderKey));
    const manI = new Set(db.incomes.filter((r) => r.orderId && !r.key.startsWith('s:')).map((r) => `${r.kind}|${C.orderKey(r)}`));
    const adj = (r) => `${r.channel}|${r.orderId}|${r.date}|${Math.round(r.amount)}`;
    const adjs = new Set(db.incomes.filter((r) => r.kind === 'Penyesuaian').map(adj));
    const left = stockNow();
    const from = conf().stockFrom;
    const same = (a, b) => Object.keys(b).every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
    const seen = new Set();
    orders.filter((o) => o.date >= start || paid.has(`${o.channel}|${o.orderId}`)).forEach((o) => {
      const ch = chan(o.channel);
      if (!ch) { skip.add(o.channel); return; }
      const { pending, ...r } = C.fromOrder(o, ch, db.products, from);
      if (seen.has(r.key)) return;
      seen.add(r.key);
      const old = sKey.get(r.key);
      if (old) {
        const next = old.edited ? { ...old, status: r.status, refund: Math.min(old.qty, r.refund) } : { ...old, ...r, sku: old.sku || r.sku, wh: old.wh, deduct: old.deduct, restock: old.restock };
        if (!same(old, next)) { out.sales.push(next); out.upS++; }
        return;
      }
      if (manS.has(C.orderKey(r))) { out.manual++; return; }
      if (!r.sku) out.nosku++;
      if (pending && wh && r.sku && r.status !== 'Batal') {
        const k = C.stockKey(r.sku, wh);
        if ((left.get(k) || 0) >= r.qty) { r.wh = wh; r.deduct = true; left.set(k, left.get(k) - r.qty); out.deduct++; } else { r.note = `${t('Stok belum dipotong: stok tidak cukup', 'id')} (${wh})`; out.noStock++; }
      } else if (pending && r.status !== 'Batal' && !r.sku) out.noStock++;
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
  async function syncModal(files) {
    let orders = [], settlements = [], source = t('Data Ballop (admin)');
    if (files) {
      const { found, unknown } = await MI.readFiles(files);
      found.forEach((x) => { const k = MI.KINDS[x.kind].target; if (k === 'orders') orders.push(...x.rows); if (k === 'settlements') settlements.push(...x.rows); });
      source = files.map((x) => x.name).join(', ');
      if (!orders.length && !settlements.length) throw new Error(`${t('File ini bukan export order atau income Shopee/TikTok')}: ${unknown.join(', ') || source}`);
    } else [orders, settlements] = await Promise.all([api('/api/orders'), api('/api/settlements')]);
    await pull('sales', 'incomes', 'moves', 'products');
    let p;
    modal(`<h2>${t('Ambil order & income')}</h2><p class="mut">${t('Sumber')}: ${esc(source)}</p>
      <div class="form"><label>${t('Mulai tanggal')}<input type="date" id="sy1" value="2026-11-01"></label>
      <label>${t('Potong stok dari gudang')}<select id="sy2"><option value="">${t('Jangan potong stok')}</option>${db.warehouses.map((w) => `<option>${esc(w.name)}</option>`).join('')}</select></label></div>
      <p class="note" style="margin-top:12px">${t('Stok hanya dipotong untuk order baru mulai')} <b>${esc(conf().stockFrom || '–')}</b>. ${t('Order sebelum tanggal itu tidak memotong stok, supaya stok awal tidak terpotong dua kali.')}</p>
      <div id="sy3"></div><div class="foot"><button class="btn" data-act="close">${t('Batal')}</button><button class="btn pri" id="sy4">${t('Simpan')}</button></div>`);
    const draw = () => {
      p = plan(orders, settlements, $('#sy1').value || '2026-11-01', $('#sy2').value);
      $('#sy3').innerHTML = `<table><tbody><tr><td>${t('Order baru (baris)')}</td><td class="r">${num(p.newS)}</td></tr><tr><td>${t('Order diperbarui')}</td><td class="r">${num(p.upS)}</td></tr><tr><td>${t('Income baru')}</td><td class="r">${num(p.newI)}</td></tr><tr><td>${t('Income diperbarui')}</td><td class="r">${num(p.upI)}</td></tr>
        <tr><td>${t('Order yang memotong stok')}</td><td class="r">${num(p.deduct)}</td></tr><tr><td>${t('SKU belum cocok, pilih manual lewat Edit')}</td><td class="r ${p.nosku ? 'warnc' : ''}">${num(p.nosku)}</td></tr>
        <tr><td>${t('Stok belum dipotong, cek manual')}</td><td class="r ${p.noStock ? 'bad' : ''}">${num(p.noStock)}</td></tr><tr><td>${t('Sudah diinput manual, dilewati')}</td><td class="r">${num(p.manual)}</td></tr></tbody></table>
        ${p.skip.length ? `<p class="bad">${t('Kanal belum ada di Pengaturan, jadi datanya dilewati')}: ${esc(p.skip.join(', '))}</p>` : ''}`;
      $('#sy4').disabled = !p.sales.length && !p.incomes.length;
    };
    draw();
    $('#sy1').addEventListener('change', draw); $('#sy2').addEventListener('change', draw);
    $('#sy4').addEventListener('click', () => run(async () => {
      const why = `${t('Ambil data', 'id')}: ${source}`;
      for (const [c, rows] of [['sales', p.sales], ['incomes', p.incomes]]) for (let i = 0; i < rows.length; i += 1500) await save(c, rows.slice(i, i + 1500), [], why);
      closeModal(); render(); toast(`${num(p.sales.length)} order, ${num(p.incomes.length)} income ${t('tersimpan')}`);
    }));
  }

  // ---------- views ----------
  const card = (l, v, s = '', cls = '') => `<div class="card ${cls}"><small>${t(l)}</small><b>${v}</b><small>${s}</small></div>`;
  const flow = (x) => `<div class="flow">${card('GMV', rp(x.gmv), t('harga setelah diskon, dikurangi refund'), 'c-gmv')}<span class="op">−</span>${card('MP fee (total)', rp(x.fee), `${pct(x.fee, x.gmv)} ${t('dari GMV')}`, 'c-fee')}<span class="op">=</span>${card('Revenue settle', rp(x.revenue), `${pct(x.revenue, x.gmv)} ${t('dari GMV')}`, 'c-rev')}</div>`;
  const bars = (list) => { const mx = Math.max(1, ...list.map((x) => Math.abs(x[1]))); return list.map(([l, v, cls]) => `<div class="bar"><span>${esc(t(l))}</span><i class="${cls || ''}" style="width:${Math.abs(v) / mx * 100}%"></i><b>${rp(v)}</b></div>`).join(''); };
  const tabs = (key, list) => `<div class="tabs">${list.map(([id, l]) => `<button class="btn${tab[key] === id ? ' on' : ''}" data-act="tab" data-key="${key}" data-id="${id}">${t(l)}</button>`).join('')}</div>`;
  const tbl = (head, rows) => `<div class="scroll"><table><thead><tr>${head.map((h, i) => `<th class="${i ? 'r' : ''}">${t(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td class="${i ? 'r' : ''}">${v}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}" class="empty">${t('Belum ada data.')}</td></tr>`}</tbody></table></div>`;

  const VIEWS = {
    dash() {
      const s = C.summary(db, range.from, range.to, today());
      const k = s.cash, floor = C.n(conf().cashFloor);
      const todo = [];
      if (!db.banks.length) todo.push([t('Isi rekening bank dan saldo awal'), 'master', 'banks']);
      const noHpp = db.products.filter((p) => p.hpp === null).length;
      if (noHpp) todo.push([`${num(noHpp)} ${t('SKU belum ada HPP, jadi laba belum bisa dihitung')}`, 'master', 'products']);
      const noSku = db.sales.filter((r) => r.type !== 'Komisi Live' && r.status !== 'Batal' && !r.sku).length;
      if (noSku) todo.push([`${num(noSku)} ${t('baris order belum cocok dengan SKU gudang')}`, 'sales', 'orders']);
      if (s.waiting) todo.push([`${num(s.waiting)} ${t('koreksi stok menunggu admin')}`, 'stock', 'fix']);
      if (s.inv.negative.length) todo.push([`${num(s.inv.negative.length)} ${t('stok minus, cek riwayat mutasi')}`, 'stock', 'now']);
      const noCut = db.sales.filter((r) => conf().stockFrom && r.date >= conf().stockFrom && r.type !== 'Komisi Live' && r.status !== 'Batal' && !r.deduct).length;
      if (noCut) todo.push([`${num(noCut)} ${t('order baru belum memotong stok')}`, 'sales', 'orders']);
      const lost = `<span class="warnc">${t('Belum lengkap')}</span>`;
      return `<section class="panel">${rangeBar()}<p class="mut small" style="margin:0">${t('Order dihitung dari tanggal order. GMV, MP fee dan revenue settle dihitung dari tanggal cair.')}</p></section>
        ${todo.length ? `<div class="note warn"><b>${t('Perlu dicek')}</b><ul class="steps">${todo.map((x) => `<li>${esc(x[0])} <button class="btn sm" data-act="go" data-v="${x[1]}" data-tab="${x[2]}">${t('Buka')}</button></li>`).join('')}</ul></div>` : ''}
        <h2 class="sect">1. ${t('Uang cair (settlement)')}</h2>${flow(s)}
        <div class="cards">${card('Revenue dari order lama (carry over)', rp(s.carryIn), t('order sebelum periode, cair di periode ini'))}${card('Penyesuaian (iklan, dll.)', rp(s.adjust), t('tidak masuk MP fee'))}${card('Uang bersih', rp(s.netCash), t('revenue settle + penyesuaian'), 'hero')}</div>
        <h2 class="sect">2. ${t('Order')}</h2>
        <div class="cards">${card('GMV order', rp(s.gross), `${num(s.orders)} ${t('pesanan')} · ${num(s.qty)} pcs`)}${card('Refund', rp(-s.refund), '')}${card('GMV order bersih', rp(s.gmvOrder), `${t('ongkir')} ${rp(s.shipping)}`, 'c-gmv')}${card('Belum cair (carry out)', rp(s.carryOut), `${num(s.carryOutCount)} ${t('pesanan')} · ${t('sebelum MP fee')}`)}${card('Pesanan batal', num(s.cancelled), t('tidak masuk GMV'))}</div>
        <h2 class="sect">3. ${t('Laba rugi (dari uang yang cair)')}</h2>
        <div class="cards">${card('HPP', s.costComplete ? rp(s.cogs) : lost, s.costComplete ? '' : `${num(s.cogsMissing)} ${t('pcs tanpa HPP')} · ${num(s.unlinked)} ${t('income tanpa data order')}`)}${card('Laba kotor', s.costComplete ? rp(s.grossProfit) : lost, t('uang bersih − HPP'))}${card('Biaya operasional', rp(s.opex), `${t('biaya tetap')} ${rp(s.fixed)}`)}${card('Laba / rugi usaha', s.costComplete ? rp(s.profit) : lost, s.costComplete ? `Margin ${pct(s.profit, s.netCash)}` : t('lengkapi HPP dulu'), 'hero')}</div>
        <p class="mut small">${t('Iklan yang sudah dipotong marketplace (Penyesuaian) jangan dicatat lagi di Pengeluaran, supaya tidak terhitung dua kali.')}</p>
        <h2 class="sect">4. ${t('Kas & stok saat ini')}</h2>
        <div class="cards">${card('Saldo bank', db.banks.length ? rp(k.bank) : lost, db.banks.length ? t('saldo awal + setoran − biaya lunas') : t('rekening belum diisi'))}${card('Estimasi dana belum cair', rp(k.openNet), `${num(k.openCount)} ${t('pesanan')} · ${t('setelah estimasi fee')}`)}${card('Proyeksi kas 30 hari', db.banks.length ? rp(k.projection) : lost, `+${rp(k.in30)} / −${rp(k.out30)}`, db.banks.length && floor && k.projection < floor ? 'c-fee' : '')}${card('Stok', `${num(s.inv.qty)} pcs`, s.inv.missing ? `${t('Nilai stok belum lengkap')}: ${num(s.inv.missing)} ${t('pcs tanpa HPP')}` : `${t('Nilai')} ${rp(s.inv.value)}`)}</div>
        ${db.banks.length && floor && k.projection < floor ? `<p class="note warn">${t('Proyeksi kas 30 hari di bawah batas aman')} (${rp(floor)}).</p>` : ''}
        <div class="two"><section class="panel"><h3>${t('Alur laba rugi')}</h3>${bars([['GMV', s.gmv], ['MP fee (total)', -s.fee, 'neg'], ['Penyesuaian', s.adjust, 'neg'], ...(s.costComplete ? [['HPP', -s.cogs, 'neg']] : []), ['Biaya operasional', -s.opex, 'neg'], ...(s.costComplete ? [['Laba / rugi usaha', s.profit, 'pos']] : [])])}</section>
        <section class="panel"><h3>${t('Pengeluaran per kategori')}</h3>${s.categories.length ? bars(s.categories) : `<p class="empty">${t('Belum ada data.')}</p>`}</section></div>
        <section class="panel"><h3>${t('Penjualan per kanal')}</h3>${tbl(['Kanal', 'Pesanan', 'GMV order bersih', 'GMV cair', 'MP fee (total)', 'Fee %', 'Revenue settle', 'Penyesuaian'], s.channels.map((c) => [esc(c.name), num(c.orders), rp(c.gmvOrder), rp(c.gmv), rp(c.fee), pct(c.fee, c.gmv), `<b>${rp(c.revenue)}</b>`, rp(c.adjust)]))}</section>
        <div class="two"><section class="panel"><h3>${t('Saldo rekening bank')}</h3>${tbl(['Rekening', 'Saldo awal', 'Masuk', 'Keluar', 'Saldo akhir'], k.banks.map((b) => [esc(b.name), rp(b.opening), rp(b.into), rp(b.out), `<b>${rp(b.balance)}</b>`]))}</section>
        <section class="panel"><h3>${t('Stok di bawah batas aman')} (${num(s.inv.low.length)})</h3>${tbl(['Produk', 'Stok', 'Batas stok aman'], s.inv.low.slice(0, 15).map((x) => [`${esc(label(x.sku))}<br><span class="mut small">${esc(x.wh)}</span>`, num(x.qty), num(x.safe)]))}</section></div>`;
    },

    sales() {
      const actions = `<section class="panel"><div class="head" style="margin:0"><h2>${t('Ambil order & income otomatis')}</h2><button class="btn pri" data-act="sync">${t('Ambil dari data Ballop')}</button><button class="btn" data-act="raw">${t('Upload file asli Shopee / TikTok')}</button></div><p class="mut small" style="margin:6px 0 0">${t('Ada pratinjau sebelum disimpan. Data yang sudah ada tidak akan dobel.')}</p></section>`;
      const top = tabs('sales', [['recap', 'Rekap per order'], ['orders', 'Order'], ['incomes', 'Income (settlement)'], ['adjust', 'Penyesuaian']]);
      if (tab.sales === 'recap') {
        const s = C.summary(db, range.from, range.to, today());
        const st = (o) => (o.cancelled ? 'Batal' : o.paid ? 'Sudah cair' : 'Belum cair');
        const rows = C.orders(db).filter((o) => C.inRange(o.paid ? o.payDate : o.date, range.from, range.to) || C.inRange(o.date, range.from, range.to));
        return `${actions}${top}${flow(s)}<p class="note">${t('Rumus: GMV − MP fee = revenue settle. Angka besar di atas memakai tanggal cair. Tabel di bawah berisi order yang dibuat atau cair di periode ini, jadi totalnya bisa berbeda.')}</p>
          ${ledger('recap', 'Rekap per order', rows, [
            cText('Tanggal order', 'date', 'nw'), cText('Tanggal cair', 'payDate', 'nw'), cText('No. pesanan', 'orderId', 'nw'), cText('Kanal', 'channel'), cStatus('Status', st),
            ['Produk', (o) => esc(o.lines.map((l) => `${l.name} ${l.size} ×${l.qty}`).join(', ') || t('Belum ada data order')), '', (o) => o.lines.map((l) => `${l.name} ${l.size} x${l.qty}`).join(', ')],
            cMoney('GMV order', (o) => o.gmvOrder), cMoney('GMV cair', (o) => o.gmv, 'c-gmv'), cMoney('MP fee (total)', (o) => o.fee, 'c-fee'), ['Fee %', (o) => pct(o.fee, o.gmv), 'r', (o) => (o.gmv ? o.fee / o.gmv : '')], cMoney('Revenue settle', (o) => o.revenue, 'c-rev'),
          ], { dated: 1, channel: 1, status: st })}`;
      }
      if (tab.sales === 'orders') {
        const g = { Produk: 'sales', 'Komisi Live': 'live', Ekspor: 'export' }[tab.entry];
        return `${actions}${top}${tabs('entry', [['Produk', 'Penjualan produk'], ['Komisi Live', 'Komisi live'], ['Ekspor', 'Penjualan ekspor']])}
          ${grid(g, g === 'live' ? 'Input komisi live' : g === 'export' ? 'Input penjualan ekspor' : 'Input order', g === 'live' ? 'Komisi = GMV live × persen komisi.' : 'GMV = (qty − qty refund) × harga setelah diskon. Centang Potong stok kalau order ini mengurangi stok sekarang.')}
          ${ledger('orders', 'Daftar order', inR(db.sales), [
            cText('Tanggal order', 'date', 'nw'), cText('No. pesanan', 'orderId', 'nw'), cText('Kanal', 'channel'), cStatus('Status', (r) => r.status), ['Tipe', (r) => esc(t(r.type)), '', (r) => r.type],
            ['Kode SKU', (r) => (r.sku ? esc(r.sku) : r.type === 'Komisi Live' ? '–' : `<span class="chip y">${t('Pilih SKU')}</span>`), 'nw', (r) => r.sku], ['Produk', (r) => esc(r.type === 'Komisi Live' ? r.host : [r.name, r.color, r.size].filter(Boolean).join(' · ')), '', (r) => r.name],
            cText('Gudang', 'wh'), cNum('Qty', (r) => r.qty), cNum('Qty refund', (r) => r.refund), cMoney('Harga setelah diskon', (r) => r.price, '', false), cMoney('Pendapatan ongkir', (r) => C.sale(r).shipping), cMoney('GMV', (r) => C.sale(r).gmv, 'c-gmv'),
            ['Potong stok', (r) => (r.deduct ? '✓' : '–'), 'r', (r) => (r.deduct ? 'YA' : 'TIDAK')], cText('Catatan', 'note'), cEdit((r) => (r.type === 'Komisi Live' ? 'live' : 'sales')),
          ], { dated: 1, channel: 1, status: (r) => r.status })}`;
      }
      if (tab.sales === 'incomes') {
        return `${actions}${top}${grid('incomes', 'Input income', 'Isi GMV dan total semua fee marketplace dalam satu angka. Revenue settle dihitung otomatis. GMV = harga setelah diskon, dikurangi refund.')}
          ${ledger('incomes', 'Daftar income', inR(db.incomes.filter((r) => r.kind === 'Order')), [
            cText('Tanggal cair', 'date', 'nw'), cText('Tanggal order', 'orderDate', 'nw'), cText('No. pesanan', 'orderId', 'nw'), cText('Kanal', 'channel'),
            cMoney('GMV', (r) => r.gmv, 'c-gmv'), cMoney('MP fee (total)', (r) => r.fee, 'c-fee'), ['Fee %', (r) => pct(r.fee, r.gmv), 'r', (r) => (r.gmv ? r.fee / r.gmv : ''), (rows) => pct(sum((r) => r.fee)(rows), sum((r) => r.gmv)(rows))], cMoney('Revenue settle', (r) => r.gmv - r.fee, 'c-rev'), cText('Catatan', 'note'), cEdit('incomes'),
          ], { dated: 1, channel: 1 })}`;
      }
      return `${actions}${top}${grid('adjust', 'Input penyesuaian', 'Untuk potongan saldo iklan, kompensasi dan koreksi dari marketplace. Pakai minus kalau uangnya dipotong.')}
        ${ledger('adjust', 'Daftar penyesuaian', inR(db.incomes.filter((r) => r.kind === 'Penyesuaian')), [cText('Tanggal', 'date', 'nw'), cText('No. referensi', 'orderId', 'nw'), cText('Kanal', 'channel'), cText('Keterangan', 'note'), cMoney('Nominal', (r) => r.amount), cEdit('adjust')], { dated: 1, channel: 1 })}`;
    },

    deposits: () => simple('deposits', 'Input setoran bank', 'Catat uang yang benar-benar masuk ke rekening. Saldo bank otomatis bertambah.', 'Daftar setoran', 'amount'),
    expenses: () => simple('expenses', 'Input pengeluaran', 'Status Lunas mengurangi saldo bank. Belum Dibayar masuk ke proyeksi kas.', 'Daftar pengeluaran', 'amount', (r) => r.status),
    trades: () => simple('trades', 'Input impor & ekspor', 'Catatan ini tidak mengubah saldo bank, stok atau laba. Pembayarannya dicatat di Pengeluaran, barangnya di Barang Masuk.', 'Daftar impor & ekspor', 'goods', (r) => r.kind),

    stock() {
      const top = tabs('stock', [['now', 'Stok saat ini'], ['in', 'Barang masuk'], ['move', 'Mutasi antar gudang'], ['fix', 'Koreksi stok'], ['hist', 'Riwayat mutasi']]);
      const st = stockNow();
      const q = (sku, wh) => st.get(C.stockKey(sku, wh)) || 0;
      if (tab.stock === 'now') {
        const whs = db.warehouses.map((w) => w.name);
        const rows = db.products.map((p) => ({ ...p, total: whs.reduce((a, w) => a + q(p.sku, w), 0) })).sort((a, b) => a.name.localeCompare(b.name) || a.color.localeCompare(b.color) || a.size.localeCompare(b.size));
        const state = (r) => (r.total < 0 || whs.some((w) => q(r.sku, w) < 0) ? 'Minus' : r.total === 0 ? 'Habis' : r.safe && r.total < r.safe ? 'Menipis' : 'Aman');
        return `${top}<p class="note">${t('Stok = saldo awal + barang masuk ± mutasi ± koreksi − penjualan yang memotong stok. Klik Edit untuk mengubah jumlah, HPP, harga atau nama. Perubahan jumlah tercatat sebagai koreksi.')}</p>
          <div class="cards">${whs.map((w) => card(w, `${num(db.products.reduce((a, p) => a + q(p.sku, w), 0))} pcs`)).join('')}${card('Total', `${num([...st.values()].reduce((a, b) => a + b, 0))} pcs`, `${num(rows.length)} SKU`, 'hero')}</div>
          ${ledger('stock', 'Stok per SKU', rows, [
            cText('Kode SKU', 'sku', 'nw'), cText('Nama produk', 'name'), cText('Warna', 'color'), cText('Ukuran KR', 'size'), cText('Ukuran EU', 'sizeEu'), ...whs.map((w) => cNum(w, (r) => q(r.sku, w))), cNum('Total', (r) => r.total),
            cField(F.products[6]), cField(F.products[7]), ['Nilai stok', (r) => (r.hpp === null ? '–' : rp(r.hpp * r.total)), 'r', (r) => (r.hpp === null ? '' : r.hpp * r.total)],
            [t('Status'), (r) => `<span class="chip ${{ Aman: 'g', Menipis: 'y', Habis: '', Minus: 'r' }[state(r)]}">${t(state(r))}</span>`, '', state], ['', (r) => `<button class="btn sm" data-act="editstock" data-id="${esc(r.id)}">${t('Edit')}</button>`, 'nw', null],
          ], { status: state })}`;
      }
      if (tab.stock === 'in') {
        return `${top}${grid('inbound', 'Input barang masuk', 'Barang masuk menambah stok. Untuk SKU baru, daftarkan dulu di Pengaturan > Produk / SKU.')}
          ${ledger('inbound', 'Daftar barang masuk & saldo awal', inR(db.moves.filter((r) => ['Barang Masuk', 'Saldo Awal'].includes(r.type))), [cText('Tanggal', 'date', 'nw'), ['Jenis', (r) => t(r.type), '', (r) => r.type], cText('Gudang', 'wh'), cText('Kode SKU', 'sku', 'nw'), ['Produk', (r) => esc(label(r.sku)), '', (r) => label(r.sku)], cNum('Qty', (r) => r.qty), cText('No. B/L / LOT', 'lot'), cText('Pemasok', 'supplier'), cText('Catatan', 'note'), cField(FILES), cEdit((r) => (isAdmin() && r.type === 'Barang Masuk' ? 'inbound' : ''))], { dated: 1 })}`;
      }
      if (tab.stock === 'move') {
        return `${top}${grid('transfer', 'Input mutasi antar gudang')}
          ${ledger('transfer', 'Daftar mutasi', inR(db.moves.filter((r) => r.type === 'Mutasi')), [cText('Tanggal', 'date', 'nw'), cText('Kode SKU', 'sku', 'nw'), ['Produk', (r) => esc(label(r.sku)), '', (r) => label(r.sku)], cText('Dari gudang', 'wh'), cText('Ke gudang', 'toWh'), cNum('Qty', (r) => r.qty), cText('Catatan', 'note'), cEdit(() => (isAdmin() ? 'transfer' : ''))], { dated: 1 })}`;
      }
      if (tab.stock === 'fix') {
        return `${top}<section class="panel"><h2>${t('Koreksi stok')}</h2><p class="mut">${t(isAdmin() ? 'Sebagai admin, kamu bisa langsung menyimpan koreksi atau mengajukannya dulu.' : 'Stok baru berubah setelah disetujui admin.')}</p>
          <form class="form" id="fixf"><label><span class="req">${t('Gudang')}</span><select id="fx1">${db.warehouses.map((w) => `<option>${esc(w.name)}</option>`).join('')}</select></label><label><span class="req">${t('Kode SKU')}</span><input id="fx2" list="skus" autocomplete="off"></label>
          <label><span class="req">${t('Jumlah fisik sebenarnya')}</span><input id="fx3" inputmode="numeric"></label><label><span class="req">${t('Alasan')}</span><select id="fx4">${REASONS.map((r) => `<option value="${esc(r)}">${t(r)}</option>`).join('')}</select></label>
          <label class="wide">${t('Penjelasan')}<input id="fx5"></label><div class="wide"><button type="button" class="drop" id="fx6" style="width:100%">${t('Lampiran (gambar / PDF)')}</button><div id="fx7"></div><p class="warnc small">${t('Siapa pun yang punya link file bisa membukanya. Jangan upload KTP, kartu bank, atau dokumen rahasia.')}</p></div><p class="wide" id="fxi" style="margin:0"></p></form>
          <div class="head" style="margin:12px 0 0">${isAdmin() ? `<button class="btn pri" data-act="fix" data-st="Disetujui">${t('Simpan langsung')}</button>` : ''}<button class="btn" data-act="fix" data-st="Menunggu">${t('Ajukan ke admin')}</button></div></section>
          ${ledger('fix', 'Daftar koreksi', inR(db.moves.filter((r) => r.type === 'Koreksi')), [cText('Tanggal', 'date', 'nw'), cText('Gudang', 'wh'), cText('Kode SKU', 'sku', 'nw'), ['Produk', (r) => esc(label(r.sku)), '', (r) => label(r.sku)], cNum('Perubahan', (r) => r.qty, false), ['Alasan', (r) => esc([t(r.reason), r.note].filter(Boolean).join(': ')), '', (r) => r.reason], cField(FILES), cStatus('Status', (r) => r.status), cText('Diajukan oleh', 'by'), cText('Diputuskan oleh', 'decidedBy'),
            ['', (r) => (isAdmin() && r.status === 'Menunggu' ? `<button class="btn sm pri" data-act="decide" data-id="${r.id}" data-st="Disetujui">${t('Setujui')}</button> <button class="btn sm red" data-act="decide" data-id="${r.id}" data-st="Ditolak">${t('Tolak')}</button>` : ''), 'nw', null]], { dated: 1, status: (r) => r.status })}`;
      }
      return `${top}${ledger('hist', 'Riwayat mutasi', inR(C.history(db)), [cText('Tanggal', 'date', 'nw'), ['Jenis', (r) => t(r.type), '', (r) => r.type], cText('Gudang', 'wh'), cText('Kode SKU', 'sku', 'nw'), ['Produk', (r) => esc(label(r.sku)), '', (r) => label(r.sku)], ['Perubahan', (r) => `<b class="${r.qty < 0 ? 'bad' : 'good'}">${r.qty > 0 ? '+' : ''}${num(r.qty)}</b>`, 'r', (r) => r.qty], cStatus('Status', (r) => r.status), cText('Referensi', 'ref'), cText('Diinput oleh', 'by')], { dated: 1, status: (r) => r.type })}`;
    },

    closing() {
      const d = VIEWS.closing.date || today();
      const s = closeNow(d), old = db.closings.find((c) => c.date === d);
      const box = (i, l, v) => `<div class="card"><small>${i + 1}. ${t(l)}</small><b>${v}</b><label class="small"><input type="checkbox" class="cl"> ${t('Sudah dicek')}</label></div>`;
      const changed = (c) => { const n = closeNow(c.date); return ['sales', 'revenue', 'deposits', 'expenses', 'stock', 'bankSystem'].some((k) => Math.round(n[k]) !== Math.round(c[k])); };
      return `<section class="panel"><div class="head"><h2>${t('Tutup buku harian')}</h2><label>${t('Tanggal')} <input type="date" id="cld" value="${d}"></label></div>
        <p class="note">${t('Tutup buku disimpan di ERP ini. Belum terkirim otomatis ke ERP HQ.')}</p>
        ${old ? `<p class="note warn">${t('Tanggal ini sudah ditutup. Kalau disimpan lagi, data tutup bukunya diperbarui dan perubahannya masuk riwayat.')}</p>` : ''}
        <div class="cards">${box(0, 'GMV order hari ini', rp(s.sales))}${box(1, 'Setoran bank', rp(s.deposits))}${box(2, 'Pengeluaran lunas', rp(s.expenses))}${box(3, 'Stok akhir', `${num(s.stock)} pcs`)}</div>
        <div class="cards">${card('Revenue settle hari ini', rp(s.revenue))}${card('Saldo bank menurut sistem', db.banks.length ? rp(s.bankSystem) : t('rekening belum diisi'))}<div class="card"><small class="req">${t('Saldo bank asli (lihat di aplikasi bank)')}</small><input id="cla" inputmode="numeric" style="width:100%;margin-top:6px" aria-label="${t('Saldo bank asli (lihat di aplikasi bank)')}"><small id="cldiff"></small></div></div>
        <label>${t('Catatan untuk HQ')}<textarea id="cln" rows="3" style="width:100%">${esc(old ? old.note : '')}</textarea></label>
        <div class="head" style="margin:12px 0 0"><button class="btn pri" data-act="closeday">${t('Simpan tutup buku')}</button></div></section>
        ${ledger('closings', 'Riwayat tutup buku', [...db.closings].sort((a, b) => b.date.localeCompare(a.date)), [cText('Tanggal', 'date', 'nw'), cMoney('GMV order', (r) => r.sales, '', false), cMoney('Revenue settle', (r) => r.revenue, '', false), cMoney('Setoran', (r) => r.deposits, '', false), cMoney('Pengeluaran', (r) => r.expenses, '', false), cNum('Stok', (r) => r.stock, false), cMoney('Saldo sistem', (r) => r.bankSystem, '', false), cMoney('Saldo asli', (r) => r.bankActual, '', false), cMoney('Selisih', (r) => r.bankActual - r.bankSystem, '', false),
          ['Cek', (r) => (changed(r) ? `<span class="chip r">${t('Data berubah setelah ditutup')}</span>` : `<span class="chip g">${t('Sama')}</span>`), '', (r) => (changed(r) ? 'Berubah' : 'Sama')], cText('Catatan', 'note'), cText('Diinput oleh', 'by')])}`;
    },

    master() {
      const top = tabs('master', [['products', 'Produk / SKU'], ['warehouses', 'Gudang / toko'], ['channels', 'Kanal penjualan'], ['banks', 'Rekening bank'], ['categories', 'Kategori biaya'], ['settings', 'Kurs & aturan']]);
      const g = tab.master;
      if (g === 'settings') {
        const s = conf();
        return `${top}<section class="panel"><h2>${t('Kurs & aturan')}</h2><div class="form" style="margin:12px 0"><label>${t('Potong stok untuk order mulai tanggal')}<input type="date" id="se1" value="${esc(s.stockFrom || '')}"></label><label>${t('Batas kas aman')} (Rp)<input id="se2" inputmode="numeric" value="${esc(s.cashFloor ? C.n(s.cashFloor).toLocaleString('id-ID') : '')}"></label>
          <label>${t('Kurs: 100 IDR = … KRW')}<input id="se3" inputmode="decimal" value="${esc(s.krw || '')}"></label><label>${t('Tanggal kurs')}<input type="date" id="se4" value="${esc(s.krwDate || '')}"></label></div>
          <p class="mut small">${t('Semua data disimpan dalam rupiah. KRW cuma untuk tampilan, dan satu kurs dipakai untuk semua tanggal.')}</p>
          <button class="btn" data-act="rate">${t('Ambil kurs terbaru')}</button> <button class="btn pri" data-act="saveset">${t('Simpan')}</button></section>`;
      }
      const help = { channels: 'Fee dan hari cair di sini cuma estimasi untuk order yang belum cair. MP fee asli tetap dari income.', banks: 'Saldo awal = saldo sebelum transaksi pertama pada tanggal itu. Jangan isi nomor rekening lengkap atau PIN.', products: 'HPP kosong berarti belum diisi, bukan Rp0.' }[g] || '';
      return `${top}${grid(g, 'Tambah data', help)}${ledger(g, 'Daftar', db[g], [...F[g].map(cField), cEdit(g)])}`;
    },

    log() {
      const L = { sales: 'Order', incomes: 'Income', moves: 'Stok', products: 'Produk / SKU', deposits: 'Setoran bank', expenses: 'Pengeluaran', trades: 'Impor & ekspor', closings: 'Tutup buku', warehouses: 'Gudang / toko', channels: 'Kanal penjualan', banks: 'Rekening bank', categories: 'Kategori biaya', settings: 'Kurs & aturan' };
      const names2 = Object.fromEntries(Object.values(F).flat().map((x) => [x.k, x.l]));
      const val = (v) => (v === null || v === '' ? t('kosong') : v === true ? '✓' : v === false ? '–' : typeof v === 'object' ? JSON.stringify(v) : v);
      return `<p class="note">${t('Setiap tambah, edit dan hapus tercatat di sini: siapa, kapan, dan nilai sebelum & sesudah. Yang ditampilkan 500 perubahan terakhir.')}</p>${ledger('log', 'Riwayat perubahan', db.log || [], [
        ['Waktu', (r) => new Date(r.at).toLocaleString('id-ID'), 'nw', (r) => r.at], ['Oleh', (r) => esc(r.by), '', (r) => r.by], ['Data', (r) => t(L[r.c] || r.c), '', (r) => L[r.c] || r.c], ['Aksi', (r) => `<span class="chip ${{ Tambah: 'g', Edit: 'b', Hapus: 'r' }[r.act]}">${t(r.act)}</span>`, '', (r) => r.act], cText('Nama / nomor', 'label'),
        ['Perubahan', (r) => r.diff.filter((x) => !['key', 'edited'].includes(x[0])).map(([k, a, b]) => `${esc(t(names2[k] || k))}: ${esc(val(a))}${r.act === 'Edit' ? ` → <b>${esc(val(b))}</b>` : ''}`).join('<br>') || '–', '', (r) => JSON.stringify(r.diff)], cText('Alasan', 'why'),
      ], { status: (r) => r.act })}`;
    },
  };
  function simple(g, title, help, listTitle, total, status) {
    const cols = F[g].map((x) => (x.k === total ? cMoney(x.l, (r) => r[x.k]) : x.k === 'status' ? cStatus(x.l, (r) => r.status) : cField(x)));
    const none = (g === 'deposits' || g === 'expenses') && !db.banks.length ? `<p class="note warn">${t('Isi rekening bank dan saldo awal dulu.')} <button class="btn sm" data-act="go" data-v="master" data-tab="banks">${t('Buka')}</button></p>` : '';
    return `${none}${grid(g, title, `${help}`)}<p class="mut small">${t('Untuk menambah lampiran, simpan dulu lalu klik Edit di daftar.')}</p>${ledger(g, listTitle, inR(db[g]), [...cols, cEdit(g)], { dated: 1, status })}`;
  }
  function closeNow(d) {
    const day = (rows, k = 'date') => rows.filter((r) => r[k] === d);
    return {
      date: d, sales: day(db.sales).reduce((a, r) => a + C.sale(r).gmv, 0), revenue: day(db.incomes).reduce((a, r) => a + C.income(r).revenue, 0),
      deposits: day(db.deposits).reduce((a, r) => a + r.amount, 0), expenses: day(db.expenses.filter((r) => r.status === 'Lunas'), 'payDate').reduce((a, r) => a + r.amount, 0),
      stock: [...C.stock(db, d).values()].reduce((a, b) => a + b, 0), bankSystem: C.banks(db, d).reduce((a, b) => a + b.balance, 0),
    };
  }

  // edit one SKU: its details plus the real quantity in each warehouse
  function stockForm(p) {
    const st = stockNow(), whs = db.warehouses.map((w) => w.name);
    const before = Object.fromEntries(whs.map((w) => [w, st.get(C.stockKey(p.sku, w)) || 0]));
    const r = { ...p };
    modal(`<h2>${t('Edit stok & produk')}</h2><p class="mut">${esc(p.sku)}</p><form class="form" id="sf">${F.products.slice(1).map((x) => `<label><span class="${x.req ? 'req' : ''}">${t(x.l)}</span>${control(x, r[x.k], '')}</label>`).join('')}
      <h3 class="wide" style="margin:8px 0 0">${t('Jumlah fisik sebenarnya')}</h3>${whs.map((w, i) => `<label>${esc(w)}<input data-wh="${i}" inputmode="numeric" value="${before[w]}"><span class="mut small">${t('Sekarang')}: ${num(before[w])}</span></label>`).join('')}
      <label>${t('Alasan kalau jumlah diubah')}<select id="sr"><option value="">–</option>${REASONS.map((x) => `<option value="${esc(x)}">${t(x)}</option>`).join('')}</select></label><label>${t('Catatan')}<input id="sn"></label></form>
      ${isAdmin() ? '' : `<p class="note warn" style="margin-top:12px">${t('Stok baru berubah setelah disetujui admin.')}</p>`}
      <div class="foot"><button class="btn" data-act="close">${t('Batal')}</button><button class="btn pri" id="ss">${t('Simpan')}</button></div>`);
    $('#sf').addEventListener('submit', (e) => e.preventDefault());
    $('#sf').addEventListener('input', (e) => { if (e.target.dataset.k) r[e.target.dataset.k] = e.target.value; });
    $('#ss').addEventListener('click', () => run(async () => {
      const row = ready('products', r);
      const want = whs.map((w, i) => [w, $(`[data-wh="${i}"]`).value.trim()]);
      if (want.some((x) => !/^\d+$/.test(x[1]))) throw new Error(t('Jumlah stok harus angka bulat, minimal 0'));
      const diff = want.filter(([w, v]) => Number(v) !== before[w]);
      if (diff.length && !$('#sr').value) throw new Error(t('Pilih alasan karena jumlah stok diubah'));
      if (diff.length) {
        // somebody may have sold a pair while this form was open
        await pull('moves', 'sales');
        const fresh = stockNow();
        if (whs.some((w) => (fresh.get(C.stockKey(p.sku, w)) || 0) !== before[w])) { closeModal(); render(); throw new Error(t('Stok SKU ini baru berubah. Buka lagi dan cek jumlahnya.')); }
      }
      await save('products', [row], [], $('#sn').value);
      if (diff.length) await save('moves', diff.map(([w, v]) => ({ type: 'Koreksi', date: today(), sku: p.sku, wh: w, qty: Number(v) - before[w], reason: $('#sr').value, note: $('#sn').value, status: 'Disetujui' })), [], $('#sr').value);
      closeModal(); render(); toast(t(diff.length && !isAdmin() ? 'Koreksi diajukan ke admin' : 'Tersimpan'));
    }));
  }

  // ---------- frame ----------
  const MENU = [['Akuntansi & arus kas', [['dash', 'Dasbor'], ['sales', 'Penjualan & income'], ['deposits', 'Setoran bank'], ['expenses', 'Pengeluaran & faktur']]], ['Logistik & tutup buku', [['trades', 'Impor & ekspor'], ['stock', 'Stok & gudang'], ['closing', 'Tutup buku harian']]], ['Pengaturan', [['master', 'Pengaturan data'], ['log', 'Riwayat perubahan']]]];
  let fixFiles = [];
  function render() {
    const y = scrollY, boxes = $$('#main .scroll').map((x) => [x.scrollLeft, x.scrollTop]);
    document.documentElement.lang = window.erpLang();
    const title = MENU.flatMap((m) => m[1]).find((m) => m[0] === view)[1];
    $('#side').innerHTML = `<img class="logo" src="/img/ballop-logo-white.png" alt="BALLOP"><div class="sub">ERP · Finance & Stock</div><div class="who"><b>${esc(me.user.name)}</b>${esc(me.user.roles.join(', '))}<br>Ballop Indonesia</div>
      <nav>${MENU.map(([g, items]) => `<div class="grp">${t(g)}</div>${items.map(([id, l]) => `<button data-act="go" data-v="${id}" class="${view === id ? 'on' : ''}"${view === id ? ' aria-current="page"' : ''}>${t(l)}</button>`).join('')}`).join('')}</nav><button class="out" data-act="logout">${t('Keluar')}</button>`;
    $('#top').innerHTML = `<h1>${t(title)}</h1>${cur === 'KRW' ? `<span class="tag">100 IDR = ${conf().krw} KRW (${esc(conf().krwDate || '–')})</span>` : ''}<button class="btn" data-act="cur">${cur === 'KRW' ? '₩ KRW' : 'Rp IDR'}</button>
      <select id="lang" aria-label="Language">${[['id', 'Bahasa Indonesia'], ['ko', '한국어'], ['en', 'English'], ['vi', 'Tiếng Việt']].map(([v, l]) => `<option value="${v}"${window.erpLang() === v ? ' selected' : ''}>${l}</option>`).join('')}</select><button class="btn" data-act="reload">↻ ${t('Muat ulang')}</button>`;
    $('#main').innerHTML = VIEWS[view]();
    if (!(view === 'stock' && tab.stock === 'fix')) fixFiles = [];
    else $('#fx7').innerHTML = fileList(fixFiles);
    $$('#main .scroll').forEach((x, i) => { if (boxes[i] && render.same === `${view}${JSON.stringify(tab)}`) [x.scrollLeft, x.scrollTop] = boxes[i]; });
    scrollTo(0, render.same === `${view}${JSON.stringify(tab)}` ? y : 0);
    render.same = `${view}${JSON.stringify(tab)}`;
  }
  const dirty = () => Object.entries(drafts).some(([g, rows]) => rows.some((r) => touched(g, r)));
  addEventListener('beforeunload', (e) => { if (me && dirty()) e.preventDefault(); });

  const ACT = {
    go: async (b) => { view = b.dataset.v; if (b.dataset.tab) tab[view] = b.dataset.tab; if (view === 'log') db.log = await api('/api/erp?c=log'); render(); },
    tab: (b) => { tab[b.dataset.key] = b.dataset.id; render(); },
    range: (b) => { setRange(b.dataset.id); render(); },
    page: (b) => { flt[b.dataset.id].page += Number(b.dataset.n); render(); },
    cur: () => { if (cur === 'IDR' && !C.n(conf().krw)) throw new Error(t('Isi kurs dulu di Pengaturan data > Kurs & aturan')); cur = cur === 'IDR' ? 'KRW' : 'IDR'; LS.set('erpCur', cur); render(); },
    reload: async () => { await pull(...NAMES); if (view === 'log') db.log = await api('/api/erp?c=log'); fillSkus(); render(); toast(t('Data terbaru sudah dimuat')); },
    logout: () => logout(),
    close: () => closeModal(),
    addrow: (b) => { for (let i = 0; i < Number(b.dataset.n); i++) drafts[b.dataset.g].push(blankRow(b.dataset.g)); render(); },
    rmrow: (b) => { drafts[b.dataset.g].splice(Number(b.dataset.i), 1); render(); },
    resetgrid: (b) => { drafts[b.dataset.g] = []; render(); },
    savegrid: (b) => saveGrid(b.dataset.g),
    tpl: (b) => template(b.dataset.g),
    xls: (b) => {
      const { list, cols, title } = ledger.last[b.dataset.id];
      const use = cols.filter((c) => c[3]);
      const rows = list.map((r) => use.map((c) => c[3](r)));
      return sheet(`ERP-${title}-${today()}`, use.map((c) => t(c[0])), rows, use.map((c, i) => (/No\.|SKU|Nama \/ nomor/.test(c[0]) ? i : -1)).filter((i) => i >= 0));
    },
    edit: (b) => editForm(b.dataset.g, db[coll(b.dataset.g)].find((r) => r.id === b.dataset.id)),
    editstock: (b) => stockForm(db.products.find((r) => r.id === b.dataset.id)),
    sync: () => syncModal(),
    fix: async (b) => {
      const wh = $('#fx1').value, sku = $('#fx2').value.trim(), v = $('#fx3').value.trim();
      if (!product(sku)) throw new Error(t('SKU tidak terdaftar'));
      if (!/^\d+$/.test(v)) throw new Error(t('Jumlah stok harus angka bulat, minimal 0'));
      const form = { reason: $('#fx4').value, note: $('#fx5').value };
      await pull('moves', 'sales');
      const now = stockNow().get(C.stockKey(sku, wh)) || 0;
      if (Number(v) === now) throw new Error(t('Jumlahnya sama dengan stok sistem'));
      await save('moves', [{ type: 'Koreksi', date: today(), sku, wh, qty: Number(v) - now, ...form, status: b.dataset.st, files: fixFiles }], [], form.reason);
      fixFiles = []; render(); toast(t(b.dataset.st === 'Menunggu' || !isAdmin() ? 'Koreksi diajukan ke admin' : 'Tersimpan'));
    },
    decide: async (b) => {
      const m = db.moves.find((r) => r.id === b.dataset.id);
      if (b.dataset.st === 'Disetujui' && (stockNow().get(C.stockKey(m.sku, m.wh)) || 0) + m.qty < 0) throw new Error(t('Kalau disetujui, stoknya jadi minus. Cek jumlahnya lagi.'));
      await save('moves', [{ ...m, status: b.dataset.st }], [], b.dataset.st); render(); toast(t('Tersimpan'));
    },
    closeday: async () => {
      const checks = $$('.cl').map((x) => x.checked), v = $('#cla').value.trim(), note = $('#cln').value;
      if (!db.banks.length) throw new Error(t('Isi rekening bank dan saldo awal dulu.'));
      if (checks.includes(false)) throw new Error(t('Centang keempat pengecekan dulu'));
      if (!/\d/.test(v) || Number.isNaN(C.parseAmount(v))) throw new Error(t('Isi saldo bank asli dulu'));
      const d = VIEWS.closing.date || today();
      const old = db.closings.find((c) => c.date === d);
      await save('closings', [{ ...(old || {}), ...closeNow(d), bankActual: amount(v), checks, note }]);
      render(); toast(t('Tersimpan'));
    },
    rate: async () => {
      const r = await fetch('https://api.frankfurter.dev/v1/latest?base=IDR&symbols=KRW').then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (!r || !r.rates || !r.rates.KRW) throw new Error(t('Kurs tidak bisa diambil. Isi manual saja.'));
      // the API rounds the tiny IDR rate, so turn it around for more digits
      const k = await fetch('https://api.frankfurter.dev/v1/latest?base=KRW&symbols=IDR').then((x) => x.json()).catch(() => null);
      $('#se3').value = Number((k && k.rates && k.rates.IDR ? 100 / k.rates.IDR : r.rates.KRW * 100).toFixed(3)); $('#se4').value = r.date;
      toast(t('Cek kursnya, lalu klik Simpan'));
    },
    saveset: async () => { if (Number.isNaN(C.parseAmount($('#se2').value || 0))) throw new Error(t('Batas kas aman bukan angka')); await save('settings', [{ ...conf(), stockFrom: $('#se1').value, cashFloor: amount($('#se2').value), krw: Number($('#se3').value.replace(',', '.')) || 0, krwDate: $('#se4').value }]); render(); toast(t('Tersimpan')); },
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (e.target.id === 'fx6') { pickFile('image/*,application/pdf', true, async (fs) => { fixFiles.push(...await sendFiles(fs)); $('#fx7').innerHTML = fileList(fixFiles); }); return; }
    const rm = e.target.closest('#fx7 [data-rmfile]');
    if (rm) { e.preventDefault(); fixFiles.splice(Number(rm.dataset.rmfile), 1); $('#fx7').innerHTML = fileList(fixFiles); return; }
    if (!b) return;
    e.preventDefault();
    // file pickers must open straight from the click
    if (b.dataset.act === 'upload') { pickFile('.xlsx,.csv', false, (fs) => upload(b.dataset.g, fs[0])); return; }
    if (b.dataset.act === 'raw') { pickFile('.xlsx,.csv', true, (fs) => syncModal(fs)); return; }
    run(async () => ACT[b.dataset.act](b));
  });
  document.addEventListener('keydown', (e) => {
    if ($('#modal').hidden) return;
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') { // keep the focus inside the dialog
      const els = $$('#modal button:not(:disabled), #modal input, #modal select, #modal a[href]'), a = els[0], z = els[els.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  });
  const gridCell = (el) => { const tb = el.closest('[data-grid]'); return tb && el.dataset.k ? { g: tb.dataset.grid, tr: el.closest('tr'), i: Number(el.closest('tr').dataset.i), k: el.dataset.k } : null; };
  let typing;
  document.addEventListener('input', (e) => {
    const c = gridCell(e.target);
    if (c && e.target.type !== 'checkbox') { const r = drafts[c.g][c.i]; r[c.k] = e.target.value; recalc(c.tr, c.g, r); }
    if (e.target.dataset.q) {
      const id = e.target.dataset.q;
      flt[id].q = e.target.value; flt[id].page = 0;
      clearTimeout(typing);
      typing = setTimeout(() => { const at = e.target.selectionStart; render(); const el = $(`[data-q="${id}"]`); if (el) { el.focus(); el.setSelectionRange(at, at); } }, 300);
    }
    if (e.target.id === 'cla') { const d = amount(e.target.value) - closeNow(VIEWS.closing.date || today()).bankSystem; $('#cldiff').textContent = /\d/.test(e.target.value) ? `${t('Selisih')}: ${rp(d)}` : ''; }
    if (['fx1', 'fx2', 'fx3'].includes(e.target.id)) {
      const now = stockNow().get(C.stockKey($('#fx2').value.trim(), $('#fx1').value)) || 0, v = $('#fx3').value.trim();
      $('#fxi').textContent = product($('#fx2').value.trim()) ? `${label($('#fx2').value.trim())} · ${t('Stok sistem')}: ${num(now)}${/^\d+$/.test(v) ? ` · ${t('Perubahan')}: ${v - now > 0 ? '+' : ''}${num(v - now)}` : ''}` : '';
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target, c = gridCell(el);
    if (c) {
      const r = drafts[c.g][c.i], x = F[c.g].find((y) => y.k === c.k);
      r[c.k] = el.type === 'checkbox' ? el.checked : el.value;
      if (c.k === 'sku') { fromSku(r, c.g); ['name', 'color', 'size', 'price'].forEach((k) => { const n = $(`[data-k="${k}"]`, c.tr); if (n && r[k] !== undefined) n.value = k === 'price' && r[k] !== '' ? idNum(r[k]) : r[k]; }); }
      if (x.type === 'money' && /\d/.test(el.value) && !Number.isNaN(C.parseAmount(el.value))) el.value = idNum(el.value);
      recalc(c.tr, c.g, r);
    }
    if (el.id === 'lang') { window.erpSetLang(el.value); render(); }
    if (el.dataset.range) { range[el.dataset.range] = el.value; range.id = ''; render(); }
    if (el.dataset.f) { flt[el.dataset.id][el.dataset.f] = el.value; flt[el.dataset.id].page = 0; render(); }
    if (el.id === 'cld') { VIEWS.closing.date = el.value || today(); render(); }
  });
  // paste a block of cells from Excel, starting at the focused cell
  document.addEventListener('paste', (e) => {
    const c = gridCell(e.target);
    const text = c && e.clipboardData.getData('text');
    if (!text || !/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return;
    e.preventDefault();
    const cols = gridCols(c.g), at = cols.findIndex((x) => x.k === c.k), bad = [];
    text.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, n) => {
      if (!drafts[c.g][c.i + n]) drafts[c.g].push(blankRow(c.g));
      const r = drafts[c.g][c.i + n];
      line.split('\t').forEach((v, j) => {
        const x = cols[at + j];
        if (!x) return;
        if (x.type === 'text' && /^\d([.,]\d+)?E\+\d+$/i.test(v.trim())) bad.push(v.trim()); // an order number Excel already rounded
        if (x.type === 'select') { const o = typeof x.opts === 'function' ? x.opts() : x.opts; r[x.k] = o.find((y) => y.toLowerCase() === v.trim().toLowerCase()) ?? v.trim(); } else r[x.k] = cell(x, v);
      });
      if (r.sku) { const typed = r.price; fromSku(r, c.g); if (typed !== '' && typed !== undefined) r.price = typed; }
    });
    render();
    if (bad.length) toast(`${t('Nomor ini sudah dibulatkan Excel, ubah format selnya ke Teks')}: ${bad[0]}`, true);
  });

  // ---------- login ----------
  function logout() { token = ''; me = null; SS.set(''); Object.keys(drafts).forEach((k) => delete drafts[k]); db = {}; closeModal(); $('#main').innerHTML = ''; $('#app').hidden = true; $('#login').hidden = false; }
  async function boot() {
    if (!token) { $('#login').hidden = false; return; }
    try {
      me = await api('/api/me');
      if (!me.modules.includes('erp')) { logout(); throw new Error('Akun ini tidak punya akses ERP'); }
      await pull(...NAMES);
      if (cur === 'KRW' && !C.n(conf().krw)) cur = 'IDR';
      fillSkus();
      $('#login').hidden = true; $('#app').hidden = false;
      render();
    } catch (e) { $('#login').hidden = false; $('#le').textContent = e.message; }
  }
  $('#login').addEventListener('submit', async (e) => {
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
