// Upload a monthly report to admin > Monthly Report (private bucket `reports`, created on the first --write).
//   node --env-file=.env tools/upload-monthly.js 2026-11 "<file.pptx|pdf>" [--write]
const fs = require('fs');
const path = require('path');
const { store } = require('../lib/api');
const { addReport, newPath, extOf, monthOk, TYPES, MAX } = require('../lib/monthly');

(async () => {
  const [month, file] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const name = path.basename(file || ''), ext = extOf(name);
  if (!monthOk(month) || !ext) throw new Error('Pakai: upload-monthly.js YYYY-MM "<file.pptx|pdf>" [--write]');
  if (!store.reports) throw new Error('Perlu Supabase (.env)');
  const buf = fs.readFileSync(file);
  if (!buf.length || buf.length > MAX) throw new Error('File kosong atau lebih dari 45MB');
  const old = (await store.get('monthly_reports', [])).filter((r) => r.month === month);
  console.log(`${month} · ${name} · ${buf.length} byte · sudah ada ${old.length} versi`);
  if (!process.argv.includes('--write')) { console.log('Dry run. Tambah --write untuk menyimpan.'); return; }
  await store.reports.ensure(MAX, Object.values(TYPES));
  const p = newPath(ext);
  const res = await fetch(await store.reports.uploadUrl(p), { method: 'PUT', headers: { 'Content-Type': TYPES[ext], 'x-upsert': 'false' }, body: buf });
  if (!res.ok) throw new Error(`Upload gagal (${res.status}) ${(await res.text()).slice(0, 200)}`);
  const all = await addReport(store, { path: p, month, name, by: 'Claude' });
  console.log(`tersimpan. total ${all.length} file`);
})().catch((e) => { console.error(e.message); process.exit(1); });
