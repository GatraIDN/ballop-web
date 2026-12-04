// Finance Excel JSON (tools/finance-xlsx.py) -> kv fin2_<part> (admin > Finance). Replaces each part as a whole.
//   node --env-file=.env tools/import-finance.js <fin.json> [--write] [--only=cash,pph]
const fs = require('fs');
const { store } = require('../lib/api');
const { PARTS, key, clean } = require('../lib/fin');

(async () => {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file) throw new Error('pakai: import-finance.js <fin.json> [--write] [--only=a,b]');
  const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const p of PARTS) {
    if (!doc[p] || (only.length && !only.includes(p))) continue;
    const d = doc[p].rows ? doc[p] : { ...doc[p], rows: [] };
    const old = await store.get(key(p), null);
    console.log(`${p}: ${d.rows.length} baris (lama ${old ? (old.rows || []).length : 0}, rev ${old ? old.rev : 0})`);
    if (process.argv.includes('--write')) await store.set(key(p), { ...clean(d), rev: (old ? old.rev : 0) + 1, at: new Date().toISOString(), by: 'Import Excel' });
  }
  console.log(process.argv.includes('--write') ? 'tersimpan' : 'Dry run. Tambah --write untuk menyimpan.');
})().catch((e) => { console.error(e.message); process.exit(1); });
