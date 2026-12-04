// Pickpack stock card -> kv `ppmoves` (admin: Gudang > Riwayat gudang). The JSON comes from
// C:/Claude/gudang-ballop/to-web.py (after extract.js pulled Pickpack). The whole card is replaced each time.
//   node --env-file=.env tools/import-pickpack.js <ppmoves.json> [--write]
const fs = require('fs');
const { store } = require('../lib/api');

(async () => {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file) throw new Error('pakai: import-pickpack.js <ppmoves.json> [--write]');
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = (doc.rows || []).filter((r) => r && r.id && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(+r.qty));
  if (!rows.length) throw new Error('tidak ada baris');
  const old = await store.get('ppmoves', { rows: [] });
  const ids = new Set((old.rows || []).map((r) => r.id));
  const out = rows.reduce((a, r) => a + (r.qty < 0 ? -r.qty : 0), 0), inn = rows.reduce((a, r) => a + (r.qty > 0 ? r.qty : 0), 0);
  console.log(`${rows.length} mutasi (${rows[0].date} s/d ${rows[rows.length - 1].date}), baru ${rows.filter((r) => !ids.has(r.id)).length}, lama ${(old.rows || []).length}`);
  console.log(`masuk ${inn} pcs, keluar ${out} pcs, net ${inn - out} pcs (termasuk transfer antar gudang)`);
  if (!process.argv.includes('--write')) return console.log('Dry run. Tambah --write untuk menyimpan.');
  await store.set('ppmoves', { pulledAt: doc.pulledAt || new Date().toISOString(), rows });
  console.log('tersimpan');
})().catch((e) => { console.error(e.message); process.exit(1); });
