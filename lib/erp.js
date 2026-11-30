// BALLOP ERP (/erp): data API. Kept apart from the admin collections; every list is one kv value `erp_<name>`.
//   GET  /api/erp                      index of collections;  GET /api/erp?c=<name>   one collection
//   POST /api/erp {c, rows, del, why}  save (by id) and delete rows of one collection, all or nothing
// Every row has a `rev`: saving an old copy is refused (409) so two people cannot silently overwrite each other.
// Stock is never stored, it is added up from `moves` and `sales` (public/erp-calc.js).
const crypto = require('crypto');

const S = (n = 200) => (v) => String(v ?? '').trim().slice(0, n);
const N = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const Q = (v) => Math.max(0, Math.round(N(v)));
const I = (v) => Math.round(N(v));
const B = (v) => v === true;
const NUL = (v) => (v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.max(0, Number(v))); // blank is not 0
const D = (v) => {
  const s = String(v ?? '');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s ? s : '';
};
const E = (...o) => (v) => (o.includes(v) ? v : o[0]);
const FILES = (v) => (Array.isArray(v) ? v : []).map(S(400)).filter((x) => /^(\/uploads\/|https:\/\/)/.test(x)).slice(0, 10);

const SCHEMA = {
  warehouses: { name: S(80), type: E('MAIN_WAREHOUSE', 'OFFLINE_STORE', 'THIRD_PARTY', 'DEFECTIVE'), code: S(40), address: S(), note: S() },
  products: { sku: S(60), name: S(120), nameKr: S(120), color: S(60), size: S(30), sizeEu: S(20), hpp: NUL, price: NUL, safe: Q },
  channels: { name: S(60), market: S(20), cat: E('ONLINE', 'OFFLINE', 'EKSPOR'), feePct: N, days: Q },
  banks: { name: S(80), bank: S(60), number: S(40), openDate: D, opening: N, note: S() },
  categories: { name: S(80), group: S(60), fixed: B },
  sales: {
    key: S(160), type: E('Produk', 'Komisi Live', 'Ekspor'), date: D, orderId: S(60), channel: S(60), wh: S(80), sku: S(60), name: S(200), color: S(60), size: S(30),
    qty: Q, refund: Q, price: N, shipping: N, host: S(80), liveGmv: N, pct: N, status: E('Perlu Dikirim', 'Dikirim', 'Selesai', 'Retur', 'Batal'),
    estDate: D, deduct: B, restock: B, note: S(300), edited: B,
  },
  incomes: { key: S(160), kind: E('Order', 'Penyesuaian'), date: D, orderDate: D, orderId: S(60), channel: S(60), gmv: N, fee: N, amount: N, note: S(300), edited: B },
  deposits: { date: D, kind: S(60), bank: S(80), sender: S(120), amount: N, desc: S(), ref: S(80), files: FILES },
  expenses: { voucher: S(40), date: D, bank: S(80), vendor: S(120), status: E('Lunas', 'Belum Dibayar'), payDate: D, due: D, fixed: B, category: S(80), desc: S(), amount: N, invoice: S(100), files: FILES },
  trades: { date: D, kind: E('IMPORT', 'EXPORT'), country: S(40), incoterms: E('CIF', 'FOB', 'EXW', 'DDP'), party: S(120), invoice: S(100), goods: N, duty: N, cargo: N, note: S(), files: FILES },
  moves: {
    key: S(200), type: E('Barang Masuk', 'Saldo Awal', 'Mutasi', 'Koreksi'), date: D, sku: S(60), wh: S(80), toWh: S(80), qty: I, lot: S(80), supplier: S(120),
    reason: S(80), note: S(300), status: E('Disetujui', 'Menunggu', 'Ditolak'), decidedBy: S(60), files: FILES,
  },
  closings: { date: D, sales: N, revenue: N, deposits: N, expenses: N, stock: I, bankSystem: N, bankActual: NUL, checks: (v) => [0, 1, 2, 3].map((i) => !!(Array.isArray(v) && v[i])), note: S(1000) },
  settings: { stockFrom: D, krw: N, krwDate: D, cashFloor: N },
};
const NAMES = Object.keys(SCHEMA);
const DATED = ['sales', 'incomes', 'deposits', 'expenses', 'trades', 'moves', 'closings'];
const UNIQUE = { warehouses: 'name', products: 'sku', channels: 'name', banks: 'name', categories: 'name', closings: 'date', sales: 'key', incomes: 'key', moves: 'key' };
// master names used by other rows: a used one cannot be renamed or deleted, or its history would come loose
const USED_BY = {
  warehouses: ['name', [['sales', 'wh'], ['moves', 'wh'], ['moves', 'toWh']]],
  products: ['sku', [['sales', 'sku'], ['moves', 'sku']]],
  channels: ['name', [['sales', 'channel'], ['incomes', 'channel']]],
  banks: ['name', [['deposits', 'bank'], ['expenses', 'bank']]],
  categories: ['name', [['expenses', 'category']]],
};
const bad = (msg, code = 400) => Object.assign(new Error(msg), { code });

function clean(c, raw) {
  const out = {};
  Object.entries(SCHEMA[c]).forEach(([k, f]) => { out[k] = f(raw[k]); });
  if (DATED.includes(c) && !out.date) throw bad('Tanggal wajib diisi dengan format YYYY-MM-DD');
  const u = UNIQUE[c];
  if (u && u !== 'key' && !out[u]) throw bad(`Kolom ${u === 'sku' ? 'Kode SKU' : 'Nama'} wajib diisi`);
  if (c === 'products' && !out.name) throw bad(`Nama produk ${out.sku} wajib diisi`);
  if (c === 'sales') {
    if (!out.channel) throw bad('Kanal wajib diisi');
    if (out.type === 'Komisi Live') Object.assign(out, { sku: '', wh: '', qty: 0, refund: 0, deduct: false });
    else {
      if (!out.qty) throw bad('Qty harus lebih dari 0');
      if (out.refund > out.qty) throw bad('Qty refund tidak boleh lebih dari qty terjual');
      if (out.price < 0) throw bad('Harga tidak boleh minus');
      if (out.deduct && (!out.sku || !out.wh)) throw bad(`Pilih SKU dan gudang dulu untuk memotong stok (${out.orderId || out.date})`);
    }
  }
  if (c === 'incomes' && !out.channel) throw bad('Kanal wajib diisi');
  if (c === 'incomes' && out.kind === 'Order' && !out.orderId) throw bad('No. pesanan wajib diisi');
  if (c === 'deposits' && (!out.bank || out.amount <= 0)) throw bad('Rekening dan jumlah setoran wajib diisi');
  if (c === 'expenses') {
    if (out.amount <= 0) throw bad('Nominal biaya wajib diisi');
    if (out.status === 'Lunas') { out.payDate = out.payDate || out.date; } else out.payDate = '';
  }
  if (c === 'moves') {
    if (!out.sku || !out.wh || (!out.qty && out.type !== 'Saldo Awal')) throw bad('SKU, gudang dan jumlah wajib diisi');
    if (out.type !== 'Koreksi') { out.status = 'Disetujui'; if (out.qty < 0) throw bad('Jumlah tidak boleh minus'); }
    if (out.type === 'Koreksi' && !out.reason) throw bad('Alasan koreksi wajib diisi');
    if (out.type === 'Mutasi' ? !out.toWh || out.toWh === out.wh : false) throw bad('Gudang asal dan tujuan harus berbeda');
    if (out.type !== 'Mutasi') out.toWh = '';
    out.key = out.type === 'Saldo Awal' ? `open:${out.wh}:${out.sku}` : ''; // one opening balance per SKU per warehouse
  }
  if (c === 'closings' && (out.bankActual === null || out.checks.includes(false))) throw bad('Isi saldo bank asli dan centang semua pengecekan');
  return out;
}

const idOf = (v) => (/^[\w-]{8,80}$/.test(v || '') ? v : crypto.randomUUID());
const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

async function save(store, user, { c, rows = [], del = [], why = '' }) {
  if (!SCHEMA[c]) throw bad('Data tidak dikenal');
  if (!Array.isArray(rows) || !Array.isArray(del) || rows.length > 3000) throw bad('Format data salah');
  const admin = user.roles.includes('admin');
  const all = await store.get(`erp_${c}`, []);
  const byId = new Map(all.map((r) => [r.id, r]));
  const u = UNIQUE[c];
  const byKey = new Map(u ? all.filter((r) => r[u]).map((r) => [r[u], r]) : []);
  const now = new Date().toISOString();
  const by = user.name || user.username;
  const log = [];
  const cache = {};
  const load = async (n) => { cache[n] = cache[n] || (await store.get(`erp_${n}`, [])); return cache[n]; };
  const assertUnused = async (value) => {
    const use = USED_BY[c];
    if (!use) return;
    for (const [n, f] of use[1]) if ((await load(n)).some((r) => r[f] === value)) throw bad(`"${value}" sudah dipakai di data lain, jadi tidak bisa dihapus atau diganti namanya`, 409);
  };
  const saved = [];

  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') throw bad('Format data salah');
    const next = clean(c, raw);
    let old = raw.id ? byId.get(raw.id) : null;
    if (raw.id && raw.rev && !old) throw bad('Data ini sudah dihapus orang lain. Muat ulang dulu.', 409);
    if (!old && c === 'settings') old = all[0] || null;
    const twin = u && next[u] ? byKey.get(next[u]) : null;
    if (twin && twin !== old) throw bad(c === 'moves' ? `Saldo awal ${next.sku} di ${next.wh} sudah ada. Edit yang lama, jangan dibuat lagi.` : `"${next[u]}" sudah ada, jadi tidak disimpan dobel`, 409);
    if (old && raw.rev !== old.rev) throw bad('Data ini baru diubah orang lain. Muat ulang dulu, lalu coba lagi.', 409);
    if (c === 'moves' && !admin) {
      if (old) throw bad('Hanya admin yang bisa mengubah riwayat stok', 403);
      if (next.type === 'Koreksi') next.status = 'Menunggu';
    }
    if (c === 'moves' && next.type === 'Koreksi') next.decidedBy = next.status === 'Menunggu' ? '' : old && old.status === next.status ? old.decidedBy : by;
    if (old && USED_BY[c] && old[USED_BY[c][0]] !== next[USED_BY[c][0]]) await assertUnused(old[USED_BY[c][0]]);
    const row = { ...next, id: old ? old.id : idOf(raw.id), rev: old ? old.rev + 1 : 1, at: old ? old.at : now, by: old ? old.by : by, editAt: old ? now : '', editBy: old ? by : '' };
    const label = row.orderId || row.sku || row.name || row.desc || row.vendor || row.sender || row.invoice || row.date || c;
    if (old) {
      const diff = Object.keys(SCHEMA[c]).filter((k) => !eq(old[k], row[k])).map((k) => [k, old[k] ?? null, row[k] ?? null]);
      if (!diff.length) { saved.push(old); continue; }
      log.push({ act: 'Edit', label, diff });
      if (u && old[u]) byKey.delete(old[u]);
      all[all.indexOf(old)] = row;
    } else {
      log.push({ act: 'Tambah', label, diff: [] });
      all.push(row);
    }
    byId.set(row.id, row);
    if (u && row[u]) byKey.set(row[u], row);
    saved.push(row);
  }

  for (const d of del) {
    const old = byId.get(d && d.id);
    if (!old) throw bad('Data sudah tidak ada. Muat ulang dulu.', 409);
    if (d.rev !== old.rev) throw bad('Data ini baru diubah orang lain. Muat ulang dulu.', 409);
    if (c === 'settings') throw bad('Pengaturan tidak bisa dihapus');
    if (c === 'moves' && !admin) throw bad('Hanya admin yang bisa menghapus riwayat stok', 403);
    if (USED_BY[c]) await assertUnused(old[USED_BY[c][0]]);
    all.splice(all.indexOf(old), 1);
    byId.delete(old.id);
    // the whole deleted row stays in the log, so it can be typed back in
    log.push({ act: 'Hapus', label: old.orderId || old.sku || old.name || old.date || c, diff: Object.keys(SCHEMA[c]).filter((k) => old[k] !== '' && old[k] !== null).map((k) => [k, old[k], null]) });
  }

  if (log.length) {
    await store.set(`erp_${c}`, all);
    const adds = log.filter((l) => l.act === 'Tambah');
    const entries = adds.length > 5 ? [...log.filter((l) => l.act !== 'Tambah'), { act: 'Tambah', label: `${adds.length} baris`, diff: [] }] : log;
    const old = await store.get('erp_log', []);
    await store.set('erp_log', [...entries.map((l) => ({ id: crypto.randomUUID(), at: now, by, c, why: S(200)(why), ...l })), ...old].slice(0, 5000));
  }
  return { rows: saved, deleted: del.map((d) => d.id) };
}

async function erpRoute({ req, res, url, user, store, send, readJsonBody }) {
  try {
    if (req.method === 'GET') {
      const c = url.searchParams.get('c');
      if (!c) return send(res, 200, { names: NAMES });
      if (c === 'log') return send(res, 200, (await store.get('erp_log', [])).slice(0, 500));
      if (!SCHEMA[c]) return send(res, 404, { error: 'Data tidak dikenal' });
      return send(res, 200, await store.get(`erp_${c}`, []));
    }
    if (req.method === 'POST') return send(res, 200, await save(store, user, (await readJsonBody(req, 4 * 1024 * 1024)) || {}));
    return send(res, 405, { error: 'Method not allowed' });
  } catch (e) {
    if (e.code >= 400 && e.code < 500) return send(res, e.code, { error: e.message });
    throw e;
  }
}

module.exports = { erpRoute, save, SCHEMA, NAMES };
