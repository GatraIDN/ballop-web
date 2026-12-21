// Set the stock left at each partner store from a count file (sheet "Detail per Ukuran": Store, Warna, 38 ... 45, Total).
// The difference with sent − returned − sold is saved as `opname` rows, so sales and payments stay as they are.
// Only Ballop Padel Pulse is in the file; other products and stores that are not in the file are kept.
//   node --env-file=.env tools/consign-opname.js <file.xlsx> <yyyy-mm-dd> [--write]
const fs = require('fs');
const path = require('path');
const { readXlsx } = require('./import-market-file');
const { store, CLEAN } = require('../lib/api');

const PRODUCT = 'Ballop Padel Pulse';
const SIGN = { kirim: 1, retur: -1, jual: -1 };
const sizeOf = (v) => String(v ?? '').replace(',', '.').trim();

(async () => {
  const [file, date] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!file || !/^\d{4}-\d\d-\d\d$/.test(date || '')) throw new Error('Pakai: consign-opname.js <file.xlsx> <yyyy-mm-dd> [--write]');
  const sheet = readXlsx(file).find((s) => /^detail per ukuran/i.test(s.name));
  if (!sheet) throw new Error('Sheet "Detail per Ukuran" tidak ada');
  const [head, ...body] = sheet.rows.filter((r) => r && r.some((c) => c !== '' && c != null));
  const sizes = head.map((h, i) => [i, sizeOf(h)]).filter(([, s]) => /^\d+(\.5)?$/.test(s));
  const all = await store.get('consign', []);
  const lines = body.filter((r) => r[0] && r[1] && !/^total/i.test(r[0]));
  const names = new Set(lines.map((r) => String(r[0]).trim()));
  const kept = all.filter((r) => !(r.type === 'opname' && names.has(r.partner)));
  const add = [];
  for (const r of lines) {
    const partner = String(r[0]).trim(), color = String(r[1]).trim();
    const rows = kept.filter((x) => x.partner === partner && x.product === PRODUCT && x.color === color && SIGN[x.type]);
    const price = rows.filter((x) => x.type === 'kirim').sort((a, b) => b.date.localeCompare(a.date))[0]?.price || 0;
    const want = Object.fromEntries(sizes.map(([i, s]) => [s, Number(r[i]) || 0]));
    for (const size of new Set([...Object.keys(want), ...rows.map((x) => x.size)])) {
      const now = rows.filter((x) => x.size === size).reduce((t, x) => t + SIGN[x.type] * x.qty, 0);
      const qty = (want[size] || 0) - now;
      if (qty) add.push(CLEAN.consign({ partner, type: 'opname', date, product: PRODUCT, color, size, qty, price, note: `Penyesuaian stok: ${path.basename(file)}` }));
    }
  }
  const out = [...kept, ...add];
  for (const n of names) {
    const left = (pulse) => out.filter((x) => x.partner === n && (!pulse || x.product === PRODUCT)).reduce((t, x) => t + (x.type === 'opname' ? x.qty : (SIGN[x.type] || 0) * x.qty), 0);
    const want = lines.filter((r) => String(r[0]).trim() === n).reduce((t, r) => t + sizes.reduce((u, [i]) => u + (Number(r[i]) || 0), 0), 0);
    if (left(true) !== want) throw new Error(`${n}: hasil ${left(true)} tidak sama dengan file ${want}`);
    console.log(`${n.padEnd(24)} Pulse ${want} · semua produk ${left(false)} · penyesuaian ${add.filter((x) => x.partner === n).map((x) => `${x.color} ${x.size}: ${x.qty > 0 ? '+' : ''}${x.qty}`).join(', ').slice(0, 260) || '–'}`);
  }
  if (!process.argv.includes('--write')) { console.log('Dry run. Tambah --write untuk menyimpan.'); return; }
  fs.writeFileSync(path.join(__dirname, '..', 'data', `backup-consign-before-opname-${date}-${Date.now()}.json`), JSON.stringify(all));
  await store.set('consign', out);
  console.log(`tersimpan. ${add.length} baris penyesuaian, total ${out.length} baris`);
})().catch((e) => { console.error(e.message); process.exit(1); });
