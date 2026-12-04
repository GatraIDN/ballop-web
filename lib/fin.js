// Finance dashboard (admin > Finance, public/admin-fin.js). Same layout as the finance Excel files of PT GTS Ballop
// Indonesia: Daily Report (cash), Jurnal, Laporan Keuangan, PPh Unifikasi, PPN, Gaji & PPh 21.
// One kv per part: `fin2_<part>` = { rev, at, by, rows, ...extra }. A save replaces the part and must send the rev it read.
//   GET /api/fin               { parts: { cash: {...}, journal: {...}, ... } }
//   PUT /api/fin?part=<part>   { rev, doc }  -> { rev }
// Filled first by tools/finance-xlsx.py + tools/import-finance.js. Only the `finance` module.
const PARTS = ['cash', 'coa', 'journal', 'lk', 'pph', 'ppn', 'payroll', 'tasks'];
const key = (p) => `fin2_${p}`;
const MAX_ROWS = 30000;

// scalars, arrays and small objects only; strings are cut to 400 chars
function clean(v, depth = 0) {
  if (depth > 6) return null;
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string') return v.slice(0, 400);
  if (Array.isArray(v)) return v.slice(0, MAX_ROWS).map((x) => clean(x, depth + 1));
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v).slice(0, 80)) if (/^[\w-]{1,40}$/.test(k) && k !== 'rev') o[k] = clean(x, depth + 1);
    return o;
  }
  return null;
}

async function finRoute({ req, res, url, user, store, send, readJsonBody }) {
  if (req.method === 'GET') {
    const docs = await Promise.all(PARTS.map((p) => store.get(key(p), null)));
    return send(res, 200, { parts: Object.fromEntries(PARTS.map((p, i) => [p, docs[i] || { rev: 0, rows: [] }])) });
  }
  if (req.method !== 'PUT') return send(res, 405, { error: 'Method not allowed' });
  const part = url.searchParams.get('part');
  if (!PARTS.includes(part)) return send(res, 400, { error: 'Bagian tidak dikenal' });
  const b = (await readJsonBody(req, 4 * 1024 * 1024)) || {};
  const doc = clean(b.doc);
  if (!doc || !Array.isArray(doc.rows)) return send(res, 400, { error: 'Data tidak valid' });
  const old = (await store.get(key(part), null)) || { rev: 0 };
  if (Number(b.rev) !== (old.rev || 0)) return send(res, 409, { error: 'Data ini sudah diubah orang lain. Muat ulang halaman dulu.' });
  const rev = (old.rev || 0) + 1;
  await store.set(key(part), { ...doc, rev, at: new Date().toISOString(), by: String(user.name || '').slice(0, 60) });
  return send(res, 200, { rev });
}

module.exports = { PARTS, key, clean, finRoute };
