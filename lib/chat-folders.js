// Folders above the chat topics. One value in kv `chat_folders`: { folders: [{id, name}], rooms: {roomId: folderId} }.
// The first list below is made once, when that value does not exist yet; after that everything is changed in /reporting.
// access: undefined = everyone, otherwise the roles that may open the topic (admins always; [] = admins only)
const SALES = ['ecommerce', 'marketing'], FIN = ['finance'];
const START = [
  ['00', '00. Pengumuman & Operasional', [['umum'], ['pengumuman', 'Pengumuman Perusahaan'], ['aturan', 'Peraturan & Panduan Kerja'], ['rapat', 'Notulen & Jadwal Rapat'], ['permintaan', 'Permintaan & Koordinasi Kerja']]],
  ['01', '01. Tim & SDM', [['struktur', 'Struktur Tim & Pembagian Tugas'], ['absensi', 'Absensi & Cuti'], ['karyawan', 'Data Karyawan', []], ['kpi', 'KPI & Evaluasi Kinerja', []]]],
  ['02', '02. Divisi', [['div-ecommerce'], ['div-cs'], ['div-content'], ['div-bd'], ['div-finance']]],
  ['03', '03. Operasional Penjualan', [['toko', 'Toko Online & Promo', SALES], ['live', 'Live Commerce', [...SALES, 'creative']], ['kol', 'KOL & Affiliate', ['creative', 'marketing', 'ecommerce']], ['stok', 'Stok & Pengiriman', ['gudang', 'ecommerce', 'cs', 'offline']], ['retur', 'Retur & Komplain', ['cs', 'ecommerce', 'gudang']]]],
  ['04', '04. Partner & Proyek', [['partner', 'Partner & Distributor', ['offline']], ['event', 'Event & Komunitas', ['offline', 'creative', 'marketing']], ['campaign', 'Campaign & Kolaborasi', ['ecommerce', 'creative', 'marketing', 'offline']], ['produk', 'Produk Baru', ['ecommerce', 'creative', 'marketing', 'gudang', 'offline']]]],
  ['05', '05. Kontrak & Keuangan', [['kontrak', 'Perjanjian Kerja Sama', [...FIN, 'offline']], ['invoice', 'Invoice & Faktur Pajak', FIN], ['labarugi', 'Pendapatan & Laba Rugi', FIN], ['piutang', 'Piutang & Pembayaran Masuk', FIN], ['biaya', 'Biaya & Pengeluaran', FIN]]],
  ['06', '06. Laporan & Strategi', [['mingguan', 'Laporan Mingguan', ['ecommerce', 'marketing', 'offline', 'finance']], ['bulanan', 'Laporan Bulanan', ['ecommerce', 'marketing', 'offline', 'finance']], ['gmv', 'GMV & Performa Iklan', SALES], ['rencana', 'Rencana Bisnis 2027', []]]],
  ['07', '07. Dokumen & Template', [['brand', 'Logo & Materi Brand'], ['template', 'Template Dokumen'], ['sop', 'SOP & Materi Pelatihan'], ['referensi', 'Referensi Marketing & Konten']]],
  ['99', '99. Arsip', [['selesai', 'Proyek & Campaign Selesai'], ['lama', 'Kontrak & Laporan Lama', FIN]]],
];
const topicId = (k) => (k === 'umum' || k.startsWith('div-') ? k : `f-${k}`);
const first = () => ({
  topics: START.flatMap(([, , list]) => list.filter((t) => t[1]).map(([k, name, access]) => ({ id: topicId(k), kind: access ? 'division' : 'public', name, about: '', roles: access || [], members: [], created_by: '' }))),
  doc: { folders: START.map(([id, name]) => ({ id: `s${id}`, name })), rooms: Object.fromEntries(START.flatMap(([id, , list]) => list.map((t) => [topicId(t[0]), `s${id}`]))) },
});
module.exports = { first };
