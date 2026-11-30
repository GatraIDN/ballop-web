// Tables behind the Business Development, Content Creator and online event reports (public/admin-division.js).
// Each table is its own kv `div_<name>` = { rows, rev, by, at }, so saving one never touches another.
//   GET  /api/division                     every table this account may read: { name: { label, fields, write, rows, rev } }
//   POST /api/division {table, rev, rows}  replace one table; 409 when someone saved it in the meantime
// Money in the 2027 plan and P&L is in million rupiah (jt), everything else in rupiah.
const { accountProblem } = require('./journal');

const F = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });
const num = (key, label) => F(key, label, 'num');
const month = F('month', 'Bulan', 'month', { req: true });

const TABLES = {
  bd_events: { label: 'Event offline', write: 'offline', fields: [F('date', 'Mulai', 'date', { req: true }), F('end', 'Selesai', 'date'), F('name', 'Nama event'), F('org', 'Penyelenggara / komunitas'), F('visitors', 'Pengunjung'), num('sales', 'Penjualan di lokasi (Rp)'), num('pairs', 'Sepatu sponsor (pasang)'), num('cost', 'Biaya (Rp)'), F('result', 'Hasil lain'), F('photo', 'Foto', 'img')] },
  bd_partners: { label: 'Kerja sama partner retail', write: 'offline', fields: [F('outlet', 'Nama outlet (sama dengan Penjualan offline)', 'text', { req: true }), F('name', 'Nama di report'), F('deal', 'Bentuk kerja sama')] },
  bd_sponsor: { label: 'Sponsorship', write: 'offline', fields: [F('name', 'Partner', 'text', { req: true }), F('title', 'Jenis'), F('signed', 'Tanggal kontrak', 'date'), num('monthly', 'Biaya per bulan (Rp)'), num('months', 'Durasi (bulan)'), F('payment', 'Pembayaran'), F('branding', 'Branding'), F('support', 'Dukungan'), F('exclusive', 'Eksklusivitas'), F('status', 'Status'), F('photo', 'Foto', 'img')] },
  bd_community: { label: 'Komunitas', write: 'offline', fields: [F('name', 'Komunitas', 'text', { req: true }), F('info', 'Akun / lokasi'), num('members', 'Anggota'), num('activities', 'Aktivitas'), F('next', 'Langkah berikutnya / hasil'), F('status', 'Status')] },
  bd_cobrand: { label: 'Co-brand', write: 'offline', fields: [F('name', 'Brand', 'text', { req: true }), F('colour', 'Warna'), F('status', 'Status'), F('photo', 'Foto', 'img')] },
  bd_text: { label: 'Catatan report', write: 'offline', fields: [F('section', 'Bagian', 'sel', { options: ['overview', 'events', 'retail', 'community', 'stock', 'plan', 'roadmap', 'online'] }), F('title', 'Judul'), F('text', 'Isi', 'long')] },
  bd_plan: { unique: true, label: 'Target & budget per bulan (juta Rp)', write: 'offline', fields: [month, num('online', 'Target online'), num('offline', 'Target offline'), num('cobrand', 'Target co-brand'), num('ads', 'Iklan & promo online'), num('event', 'Event offline'), num('content', 'Konten')] },
  bd_mix: { label: 'Pembagian budget (juta Rp)', write: 'offline', fields: [F('year', 'Tahun', 'text', { req: true }), F('group', 'Kelompok', 'sel', { options: ['Shopee', 'TikTok', 'Content'] }), F('name', 'Nama'), num('amount', 'Budget'), num('roas', 'Target ROAS (isi di baris iklan)')] },
  bd_miles: { label: 'Milestone', write: 'offline', fields: [F('from', 'Dari', 'month', { req: true }), F('to', 'Sampai', 'month'), F('title', 'Judul'), F('text', 'Keterangan')] },
  bd_road: { label: 'Roadmap', write: 'offline', fields: [F('program', 'Program', 'text', { req: true }), F('from', 'Dari', 'month', { req: true }), F('to', 'Sampai', 'month'), F('text', 'Kegiatan'), F('key', 'Penting', 'sel', { options: ['', 'ya'] })] },
  bd_pnl: { unique: true, label: 'Laba rugi (biaya, juta Rp)', write: 'finance', read: ['finance'], fields: [month, num('cogs', 'HPP'), num('mpfee', 'Fee marketplace'), num('logistics', 'Logistik'), num('salary', 'Gaji, BPJS & THR'), num('tax', 'Pajak'), num('rent', 'Sewa'), num('office', 'Kantor & umum'), num('promo', 'Promo & iklan'), num('kol', 'Sampel KOL'), num('affiliate', 'Sampel affiliate'), num('live', 'LIVE'), num('video', 'Video'), num('event', 'Event offline')] },
  on_events: { label: 'Event online', write: 'online', read: ['online', 'offline'], fields: [F('date', 'Mulai', 'date', { req: true }), F('end', 'Selesai', 'date'), F('name', 'Nama event', 'text', { req: true }), F('type', 'Jenis', 'sel', { options: ['Monthly theme', 'Double day', 'Payday', 'Launch', 'Flash sale', 'Other'] }), F('channel', 'Channel', 'sel', { options: ['All', 'Shopee', 'TikTok Shop', 'Tokopedia'] }), F('promo', 'Promo / mekanisme'), F('status', 'Status', 'sel', { options: ['Planned', 'Running', 'Done', 'Cancelled'] }), num('target', 'Target penjualan (Rp)'), F('note', 'Catatan / hasil')] },
  on_rules: { label: 'Aturan promo online', write: 'online', read: ['online', 'offline'], fields: [F('title', 'Judul', 'text', { req: true }), F('text', 'Isi', 'long')] },
  // the live* and followers fields are no longer shown; they stay here so saving the KPI keeps the old numbers
  cc_kpi: { unique: true, label: 'KPI konten', write: 'content', fields: [month, num('videoTarget', 'Target video'), num('video', 'Video diupload'), num('gmv', 'GMV dari video (Rp)'), num('gmvTarget', 'Target GMV video (Rp)'), num('boost', 'Materi di-boost'), num('postTarget', 'Target post Threads/X'), num('post', 'Post Threads/X'), num('engage', 'Engagement Threads/X'), num('liveTarget', 'Target jam live'), num('liveHours', 'Jam live'), num('liveGmv', 'GMV live (Rp)'), num('liveGmvTarget', 'Target GMV live (Rp)'), num('liveAds', 'Biaya LIVE Ads (Rp)'), num('followers', 'Follower baru dari live')] },
  // customer service; no customer names or contacts, the order number is enough. `open`: cases of earlier months that
  // are not solved yet are edited together with this month
  cs_cases: { label: 'Kasus customer', write: 'cs', max: 5000, monthly: true, open: true, fields: [F('date', 'Tanggal', 'date', { req: true }), F('channel', 'Channel', 'sel', { options: ['Shopee', 'TikTok Shop', 'Tokopedia', 'Shopee Global', 'Lainnya'] }), F('order', 'No. pesanan (tanpa nama / no. HP customer)'), F('type', 'Jenis kasus', 'sel', { options: ['Tukar ukuran', 'Komplain produk', 'Retur / refund', 'Salah / kurang barang', 'Pengiriman', 'Pembatalan', 'Lainnya'] }), F('product', 'Produk & warna'), F('size', 'Ukuran sekarang'), F('sizeTo', 'Ditukar ke ukuran'), F('issue', 'Masalah / alasan customer', 'long'), F('action', 'Solusi / tindakan CS', 'long'), F('warehouse', 'Cek gudang', 'sel', { options: ['-', 'Stok tersedia', 'Stok kosong', 'Barang diterima', 'Sudah dikirim'] }), F('check', 'Hasil cek barang retur', 'long'), F('informed', 'Info ke tim e-commerce (Galih)', 'sel', { options: ['-', 'Belum', 'Sudah'] }), F('status', 'Status', 'sel', { options: ['Baru', 'Diproses', 'Menunggu gudang', 'Menunggu customer', 'Selesai'] }), F('done', 'Tanggal selesai', 'date'), F('src', 'Sumber', 'sel', { options: ['CS', 'Data order'] })] },
  cs_reviews: { label: 'Ulasan customer', write: 'cs', max: 3000, monthly: true, fields: [F('date', 'Tanggal', 'date', { req: true }), F('channel', 'Channel', 'sel', { options: ['Shopee', 'TikTok Shop', 'Tokopedia', 'Shopee Global', 'Lainnya'] }), num('good', 'Ulasan baik (bintang 4–5)'), num('bad', 'Ulasan buruk (bintang 1–3)'), num('replied', 'Ulasan dibalas'), F('topic', 'Isi masukan utama', 'long')] },
  cs_topics: { label: 'Pertanyaan customer', write: 'cs', max: 5000, monthly: true, fields: [F('date', 'Tanggal', 'date', { req: true }), F('channel', 'Channel', 'sel', { options: ['Shopee', 'TikTok Shop', 'Tokopedia', 'Shopee Global', 'Lainnya'] }), F('topic', 'Topik', 'sel', { options: ['Saran ukuran / panjang kaki', 'Toko offline & tempat beli', 'Fungsi & manfaat produk', 'Stok & warna', 'Pengiriman & pesanan', 'Harga & promo', 'Lainnya'] }), num('count', 'Jumlah customer')] },
  cs_text: { label: 'Kendala & rencana CS', write: 'cs', max: 1000, monthly: true, fields: [F('date', 'Tanggal', 'date', { req: true }), F('kind', 'Jenis', 'sel', { options: ['Kendala', 'Saran', 'Rencana berikutnya'] }), F('text', 'Isi', 'long')] },
  // finance (journal entries themselves are in lib/journal.js); `monthly` tables are edited one month at a time
  fin_accounts: { label: 'Daftar akun', write: 'finance', max: 300, fields: [F('code', 'Kode', 'text', { req: true }), F('name', 'Nama akun', 'text', { req: true }), F('type', 'Tipe', 'sel', { options: ['Aset', 'Kewajiban', 'Ekuitas', 'Pendapatan', 'HPP', 'Beban', 'Pendapatan lain', 'Beban lain'] })] },
  fin_map: { label: 'Hubungan akun', write: 'finance', fields: [F('kind', 'Jenis', 'sel', { options: ['Kategori', 'Rekening', 'Payroll'] }), F('name', 'Nama (sama dengan di Keuangan)', 'text', { req: true }), F('acc', 'Kode akun')] },
  fin_close: { label: 'Tutup buku', write: 'finance', unique: true, fields: [month, F('status', 'Status', 'sel', { options: ['Ditutup', 'Dibuka'] }), F('note', 'Catatan')] },
  fin_docs: { label: 'Arsip bukti transaksi', write: 'finance', max: 5000, monthly: true, fields: [F('date', 'Tanggal', 'date', { req: true }), F('type', 'Jenis', 'sel', { options: ['Invoice', 'Bukti transfer', 'Bukti pembayaran', 'Kuitansi', 'Faktur pajak', 'Lainnya'] }), F('number', 'Nomor'), F('party', 'Pihak'), num('amount', 'Nominal (Rp)'), F('status', 'Pengecekan', 'sel', { options: ['Belum dicek', 'Valid', 'Kurang lengkap', 'Tidak cocok'] }), F('link', 'Link file / lokasi arsip'), F('note', 'Catatan')] },
  fin_recon: { label: 'Rekonsiliasi bank', write: 'finance', max: 3000, monthly: true, fields: [F('date', 'Tanggal', 'date', { req: true }), F('acc', 'Kode akun bank', 'text', { req: true }), num('statement', 'Saldo rekening koran (Rp)'), num('transit', 'Uang masuk belum tercatat bank (Rp)'), num('unpaid', 'Pembayaran belum diproses bank (Rp)'), F('note', 'Catatan')] },
  fin_payroll: { label: 'Payroll karyawan', write: 'finance', max: 3000, monthly: true, fields: [month, F('name', 'Karyawan', 'text', { req: true }), num('basic', 'Gaji pokok (Rp)'), num('allowance', 'Tunjangan (Rp)'), num('bonus', 'Bonus / THR / lembur (Rp)'), num('bpjs', 'Potongan BPJS karyawan (Rp)'), num('other', 'Potongan lain (Rp)'), num('company', 'BPJS dibayar perusahaan (Rp)'), num('taxable', 'Premi perusahaan yang kena PPh 21 (Rp)'), num('ter', 'Tarif PPh 21 / TER (%)'), num('pph21', 'PPh 21 manual (Rp, mengganti tarif)'), F('note', 'Catatan')] },
  fin_staff: { label: 'Absensi & perubahan karyawan', write: 'finance', max: 3000, monthly: true, fields: [F('date', 'Tanggal', 'date', { req: true }), F('name', 'Karyawan', 'text', { req: true }), F('type', 'Jenis', 'sel', { options: ['Absensi', 'Cuti', 'Lembur', 'Karyawan baru', 'Keluar', 'Perubahan gaji', 'Lainnya'] }), F('note', 'Rincian'), F('status', 'Status', 'sel', { options: ['Belum dicek', 'Selesai'] })] },
  fin_pph23: { label: 'PPh 23', write: 'finance', max: 3000, monthly: true, fields: [F('date', 'Tanggal', 'date', { req: true }), F('vendor', 'Vendor', 'text', { req: true }), F('service', 'Jenis jasa'), num('dpp', 'DPP (Rp)'), num('rate', 'Tarif (%)'), F('slip', 'No. bukti potong'), F('note', 'Catatan')] },
  fin_ppn: { label: 'PPN', write: 'finance', max: 5000, monthly: true, fields: [F('month', 'Masa pajak', 'month', { req: true }), F('type', 'Jenis', 'sel', { options: ['Keluaran', 'Masukan', 'Masukan tidak dikreditkan'] }), F('party', 'Pihak'), F('number', 'No. faktur'), num('dpp', 'DPP (Rp)'), num('ppn', 'PPN (Rp)'), F('note', 'Catatan')] },
  fin_tax: { label: 'Bayar & lapor pajak', write: 'finance', max: 1000, fields: [F('month', 'Masa pajak', 'month', { req: true }), F('type', 'Pajak', 'sel', { options: ['PPh 21', 'PPh 23', 'PPN', 'Lainnya'] }), num('amount', 'Jumlah (Rp)'), F('due', 'Batas waktu', 'date'), F('paid', 'Tanggal bayar', 'date'), F('reported', 'Tanggal lapor', 'date'), F('note', 'Catatan')] },
};

const MAX_ROWS = 400, MAX_IMG = 160 * 1024;
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const okMonth = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

function cleanRow(row, fields) {
  const out = {};
  for (const f of fields) {
    const v = row ? row[f.key] : null;
    if (f.type === 'num') out[f.key] = v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); // empty is not 0
    else {
      const s = String(v ?? '').trim();
      if (f.type === 'date') out[f.key] = okDate(s) ? s : '';
      else if (f.type === 'month') out[f.key] = okMonth(s) ? s : '';
      else if (f.type === 'sel') out[f.key] = f.options.includes(s) ? s : f.options[0];
      else if (f.type === 'img') out[f.key] = s.length <= MAX_IMG && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : '';
      else out[f.key] = s.slice(0, f.type === 'long' ? 1500 : 400);
    }
  }
  return out;
}
const cleanRows = (name, rows) => {
  const { fields, max = MAX_ROWS } = TABLES[name];
  return (Array.isArray(rows) ? rows : []).slice(0, max).map((r) => cleanRow(r, fields)).filter((r) => fields.every((f) => !f.req || r[f.key]));
};
const cleanTable = (name, t) => ({ rows: cleanRows(name, t && t.rows), rev: Math.max(1, Math.round(Number(t && t.rev)) || 1), by: String((t && t.by) || '').slice(0, 60), at: String((t && t.at) || '').slice(0, 30) });
const KEYS = Object.keys(TABLES).map((n) => `div_${n}`);

async function divisionRoute({ req, res, user, store, send, readJsonBody, can }) {
  if (req.method === 'GET') {
    const names = Object.keys(TABLES).filter((n) => can(user, TABLES[n].write) || (TABLES[n].read || []).some((m) => can(user, m)));
    if (!names.length) return send(res, 403, { error: 'Tidak punya akses' });
    const got = await Promise.all(names.map((n) => store.get(`div_${n}`, { rows: [], rev: 0 })));
    return send(res, 200, Object.fromEntries(names.map((n, i) => [n, { label: TABLES[n].label, fields: TABLES[n].fields, monthly: !!TABLES[n].monthly, open: !!TABLES[n].open, write: can(user, TABLES[n].write), ...got[i] }])));
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const b = (await readJsonBody(req, 4 * 1024 * 1024)) || {};
  if (!Object.hasOwn(TABLES, b.table || '')) return send(res, 400, { error: 'Tabel tidak dikenal' });
  if (!can(user, TABLES[b.table].write)) return send(res, 403, { error: 'Tidak punya akses' });
  const max = TABLES[b.table].max || MAX_ROWS;
  if (!Array.isArray(b.rows) || b.rows.length > max) return send(res, 400, { error: `Maksimal ${max} baris` });
  const rows = cleanRows(b.table, b.rows);
  if (rows.length !== b.rows.length) return send(res, 400, { error: 'Ada baris yang kolom wajibnya kosong atau salah' });
  if (TABLES[b.table].unique && new Set(rows.map((r) => r.month)).size !== rows.length) return send(res, 400, { error: 'Ada bulan yang dobel' });
  const bad = b.table === 'fin_accounts' ? await accountProblem(store, rows) : '';
  if (bad) return send(res, 400, { error: bad });
  const key = `div_${b.table}`, old = await store.get(key, { rows: [], rev: 0 });
  if (old.rev !== (Number(b.rev) || 0)) return send(res, 409, { error: 'Data ini sudah diubah orang lain. Tutup form lalu muat ulang halaman, supaya perubahan mereka tidak tertimpa.' });
  const saved = { rows, rev: old.rev + 1, by: String(user.name || '').slice(0, 60), at: new Date().toISOString() };
  await store.set(key, saved);
  return send(res, 200, saved);
}

module.exports = { TABLES, KEYS, cleanTable, cleanRows, divisionRoute };
