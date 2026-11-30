// First fill of the division tables. Dry run by default; --write only fills tables that were never saved.
//   node --env-file=.env tools/division-seed.js data/division-seed.json [--write]
const fs = require('fs');
const { store } = require('../lib/api');
const { TABLES, cleanRows } = require('../lib/division');
(async () => {
  const seed = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), write = process.argv.includes('--write');
  for (const name of Object.keys(TABLES)) {
    if (!seed[name]) continue;
    const rows = cleanRows(name, seed[name]), old = await store.get(`div_${name}`, null);
    if (rows.length !== seed[name].length) throw new Error(`${name}: ada baris yang tidak valid`);
    if (old && old.rev) { console.log(`${name}: sudah ada (rev ${old.rev}), dilewati`); continue; }
    if (write) await store.set(`div_${name}`, { rows, rev: 1, by: 'Data awal', at: new Date().toISOString() });
    console.log(`${name}: ${rows.length} baris ${write ? 'disimpan' : '(dry run)'}`);
  }
})();
