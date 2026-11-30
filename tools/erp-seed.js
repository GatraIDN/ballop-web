// First fill of the ERP (/erp): warehouses, channels, categories, all SKUs and the opening stock. HPP stays empty.
// Refuses to run when the ERP already has products. Dry run by default; add --write to save.
//   node --env-file=.env tools/erp-seed.js <seed.json> [--write]
// seed.json = {date, products: [{sku, name, color, size, sizeEu, price}], stock: [{sku, wh, qty}]}
const fs = require('fs');
const { store } = require('../lib/api');
const { save } = require('../lib/erp');
const { stock } = require('../public/erp-calc');

(async () => {
  const seed = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  if ((await store.get('erp_products', [])).length || (await store.get('erp_moves', [])).length) { console.log('ERP sudah berisi data, tidak ada yang diubah.'); process.exitCode = 1; return; }
  const whs = [...new Set(seed.stock.map((s) => s.wh))];
  const next = new Date(Date.parse(seed.date) + 864e5).toISOString().slice(0, 10);
  const total = seed.stock.reduce((a, s) => a + s.qty, 0);
  console.log(`${store.name}: ${seed.products.length} SKU, ${seed.stock.length} baris stok, ${total} pcs, tanggal ${seed.date}, potong stok mulai ${next}`);
  if (!process.argv.includes('--write')) { console.log('Dry run. Tambah --write untuk menyimpan.'); return; }
  const user = { name: 'Data awal', roles: ['admin'] };
  const put = (c, rows) => save(store, user, { c, rows, why: 'Data awal ERP' });
  await put('warehouses', whs.map((name) => ({ name, type: 'Gudang' })));
  await put('channels', [
    { name: 'Shopee', market: 'shopee', cat: 'ONLINE', feePct: 19.8, days: 5 },
    { name: 'TikTok Shop', market: 'tiktok', cat: 'ONLINE', feePct: 30.2, days: 10 },
    { name: 'Tokopedia', market: 'tokopedia', cat: 'ONLINE', feePct: 30.9, days: 8 },
    { name: 'Offline', market: '', cat: 'OFFLINE', feePct: 0, days: 0 },
  ]);
  await put('categories', [
    ['Iklan & promosi toko online', 'Pemasaran / Iklan'], ['KOL, seeding & live', 'Pemasaran / Iklan'],
    ['Ongkir lokal & penukaran', 'Logistik & Bea Cukai'], ['Bea masuk & forwarding', 'Logistik & Bea Cukai'], ['Perlengkapan gudang & kemasan', 'Logistik & Bea Cukai'],
    ['Pajak, PPN & jasa akuntansi', 'Pajak & Perizinan'], ['Gaji & BPJS', 'Gaji & SDM'], ['Listrik, internet & kantor', 'Operasional Umum'],
  ].map(([name, group]) => ({ name, group })));
  await put('settings', [{ stockFrom: next, krw: 0, krwDate: '', cashFloor: 0 }]);
  await put('products', seed.products.map((p) => ({ ...p, hpp: null, safe: 20 })));
  await put('moves', seed.stock.map((s) => ({ ...s, type: 'Saldo Awal', date: seed.date, lot: `OPENING-${seed.date}`, note: 'Saldo stok awal' })));
  const st = stock({ moves: await store.get('erp_moves', []), sales: [] });
  console.log(`tersimpan: ${[...st.values()].reduce((a, b) => a + b, 0)} pcs`, whs.map((w) => `${w} ${[...st].filter(([k]) => k.endsWith(`|${w}`)).reduce((a, [, q]) => a + q, 0)}`).join(', '));
})();
