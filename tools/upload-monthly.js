// Upload a monthly report to admin > Monthly Report (private bucket `reports`, created on the first --write).
//   node --env-file=.env tools/upload-monthly.js 2026-11 "<file.pptx|pdf>" ["<preview.pdf>"] [--write]
// The optional PDF is what the "Lihat" button opens for a PPTX.
const fs = require('fs');
const path = require('path');
const { store } = require('../lib/api');
const { addReport, newPath, extOf, monthOk, TYPES, MAX } = require('../lib/monthly');

(async () => {
  const [month, file, pdf] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const name = path.basename(file || ''), ext = extOf(name);
  if (!monthOk(month) || !ext) throw new Error('Pakai: upload-monthly.js YYYY-MM "<file.pptx|pdf>" [--write]');
  if (!store.reports) throw new Error('Perlu Supabase (.env)');
  const buf = fs.readFileSync(file);
  if (!buf.length || buf.length > MAX) throw new Error('File kosong atau lebih dari 45MB');
  if (pdf && (extOf(pdf) !== 'pdf' || !fs.statSync(pdf).size || fs.statSync(pdf).size > MAX)) throw new Error('Preview harus PDF, maksimal 45MB');
  const old = (await store.get('monthly_reports', [])).filter((r) => r.month === month);
  console.log(`${month} · ${name} · ${buf.length} byte · sudah ada ${old.length} versi`);
  if (!process.argv.includes('--write')) { console.log('Dry run. Tambah --write untuk menyimpan.'); return; }
  await store.reports.ensure(MAX, Object.values(TYPES));
  const put = async (type, body) => {
    const p = newPath(type);
    const res = await fetch(await store.reports.uploadUrl(p), { method: 'PUT', headers: { 'Content-Type': TYPES[type], 'x-upsert': 'false' }, body });
    if (!res.ok) throw new Error(`Upload gagal (${res.status}) ${(await res.text()).slice(0, 200)}`);
    return p;
  };
  const preview = pdf && ext !== 'pdf' ? await put('pdf', fs.readFileSync(pdf)) : '';
  const p = await put(ext, buf);
  const all = await addReport(store, { path: p, month, name, preview });
  console.log(`tersimpan. total ${all.length} file`);
})().catch((e) => { console.error(e.message); process.exit(1); });
