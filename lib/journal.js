// General journal of the finance pages (public/admin-finance.js). One kv per year: `fin_journal_<year>` = [entry];
// `fin_journal_years` lists the years. Unlike the division tables, one request changes one entry (or adds a batch),
// so two people can work at the same time.
//   entry = { id, date, ref, desc, kind, source, lines: [{ acc, debit, credit }], rev, by, at }
//   GET  /api/journal            { years }        GET /api/journal?year=2026   { entries }
//   POST /api/journal {action: 'save', entry} | {action: 'delete', id, year, rev} | {action: 'import', entries}
// Rules: every entry balances, uses existing accounts, and a closed month (table fin_close) can not be changed.
// `source` (cash:<id>, payroll:<month>) can be used once, so nothing is journalled twice.
const crypto = require('crypto');
const KINDS = ['Umum', 'Kas & bank', 'Payroll', 'Penyesuaian', 'Saldo awal', 'Penutup'];
const S = (v, n) => String(v ?? '').trim().slice(0, n);
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const cents = (v) => { const x = Number(v || 0); return Number.isFinite(x) && x >= 0 && x < 1e13 ? Math.round(x * 100) : NaN; };
const key = (y) => `fin_journal_${y}`;
const MAX_YEAR = 8000; // entries per year

function cleanEntry(e) {
  const lines = (Array.isArray(e && e.lines) ? e.lines : []).slice(0, 60).map((l) => ({ acc: S(l && l.acc, 20), debit: cents(l && l.debit) / 100, credit: cents(l && l.credit) / 100 }));
  return { id: /^[\w-]{6,60}$/.test((e && e.id) || '') ? e.id : crypto.randomUUID(), date: S(e && e.date, 10), ref: S(e && e.ref, 60), desc: S(e && e.desc, 300), kind: KINDS.includes(e && e.kind) ? e.kind : 'Umum', source: S(e && e.source, 100), lines };
}
// '' when the entry is right, otherwise what is wrong
function problem(e, accounts) {
  if (!okDate(e.date) || e.date < '2000-01-01' || e.date > '2099-12-31') return 'Tanggal tidak benar';
  if (!e.desc) return 'Keterangan wajib diisi';
  if (e.lines.length < 2) return 'Minimal ada 2 baris';
  let d = 0, c = 0;
  for (const l of e.lines) {
    if (accounts && !accounts.has(l.acc)) return `Akun ${l.acc || '(kosong)'} tidak ada di daftar akun`;
    if (Number.isNaN(l.debit) || Number.isNaN(l.credit)) return 'Nominal tidak benar';
    if ((l.debit > 0) === (l.credit > 0)) return 'Tiap baris diisi debit atau kredit, salah satu saja';
    d += Math.round(l.debit * 100); c += Math.round(l.credit * 100);
  }
  return d === c ? '' : 'Total debit dan kredit tidak sama';
}
const cleanYear = (list) => (Array.isArray(list) ? list : []).map((e) => ({ ...cleanEntry(e), rev: Math.max(1, Math.round(Number(e && e.rev)) || 1), by: S(e && e.by, 60), at: S(e && e.at, 30) })).filter((e) => !problem(e, null));

async function allYears(store) {
  const years = await store.get('fin_journal_years', []);
  return Object.fromEntries(await Promise.all(years.map(async (y) => [y, await store.get(key(y), [])])));
}
// the account list may change, but a used account has to stay
async function accountProblem(store, rows) {
  const codes = new Set(rows.map((r) => r.code));
  if (codes.size !== rows.length) return 'Ada kode akun yang dobel';
  for (const list of Object.values(await allYears(store))) for (const e of list) for (const l of e.lines) if (!codes.has(l.acc)) return `Akun ${l.acc} sudah dipakai di jurnal, jadi kodenya tidak bisa diubah atau dihapus`;
  return '';
}

async function journalRoute({ req, res, url, user, store, send, readJsonBody }) {
  if (req.method === 'GET') {
    const y = url.searchParams.get('year');
    if (!y) return send(res, 200, { years: await store.get('fin_journal_years', []) });
    return /^20\d{2}$/.test(y) ? send(res, 200, { entries: await store.get(key(y), []) }) : send(res, 400, { error: 'Tahun tidak benar' });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const b = (await readJsonBody(req, 3 * 1024 * 1024)) || {};
  const [acc, close, data] = await Promise.all([store.get('div_fin_accounts', { rows: [] }), store.get('div_fin_close', { rows: [] }), allYears(store)]);
  const accounts = new Set(acc.rows.map((r) => r.code)), closed = new Set(close.rows.filter((r) => r.status === 'Ditutup').map((r) => r.month));
  const lock = (d) => (closed.has(d.slice(0, 7)) ? `Bulan ${d.slice(0, 7)} sudah ditutup` : '');
  const touched = new Set(), find = (id) => { for (const [y, l] of Object.entries(data)) { const i = l.findIndex((e) => e.id === id); if (i >= 0) return { y, i, e: l[i] }; } return null; };
  const stamp = (e, rev) => ({ ...e, rev, by: S(user.name, 60), at: new Date().toISOString() });
  const put = (e) => { const y = e.date.slice(0, 4); (data[y] = data[y] || []).push(e); touched.add(y); };
  const drop = (f) => { data[f.y].splice(f.i, 1); touched.add(f.y); };
  const sources = () => new Set(Object.values(data).flat().map((e) => e.source).filter(Boolean));

  if (b.action === 'delete') {
    const old = find(S(b.id, 60));
    if (!old) return send(res, 404, { error: 'Jurnal tidak ditemukan' });
    if (lock(old.e.date)) return send(res, 400, { error: lock(old.e.date) });
    if (old.e.rev !== Number(b.rev)) return send(res, 409, { error: 'Jurnal ini sudah diubah orang lain. Muat ulang halaman dulu.' });
    drop(old);
  } else if (b.action === 'save' || b.action === 'import') {
    const list = b.action === 'save' ? [b.entry] : Array.isArray(b.entries) ? b.entries : [];
    if (!list.length || list.length > 500) return send(res, 400, { error: 'Isi 1 sampai 500 jurnal' });
    // everything is checked before anything is saved
    for (const raw of list) {
      const e = cleanEntry(raw), bad = problem(e, accounts) || lock(e.date), old = b.action === 'save' ? find(e.id) : null;
      if (bad) return send(res, 400, { error: `${e.desc ? `${e.desc}: ` : ''}${bad}` });
      if (b.action === 'import') e.id = crypto.randomUUID();
      if (raw.rev && !old && b.action === 'save') return send(res, 409, { error: 'Jurnal ini sudah dihapus orang lain. Muat ulang halaman dulu.' });
      if (old) {
        if (lock(old.e.date)) return send(res, 400, { error: lock(old.e.date) });
        if (old.e.rev !== Number(raw.rev)) return send(res, 409, { error: 'Jurnal ini sudah diubah orang lain. Muat ulang halaman dulu.' });
        e.source = old.e.source;
        drop(old);
      } else if (e.source && sources().has(e.source)) return send(res, 409, { error: `${e.desc}: sudah pernah dijurnal` });
      put(stamp(e, old ? old.e.rev + 1 : 1));
    }
  } else return send(res, 400, { error: 'Aksi tidak dikenal' });

  for (const y of touched) if (data[y].length > MAX_YEAR) return send(res, 400, { error: `Maksimal ${MAX_YEAR} jurnal per tahun` });
  const years = Object.keys(data).sort();
  await store.set('fin_journal_years', years);
  for (const y of touched) await store.set(key(y), data[y].sort((x, z) => x.date.localeCompare(z.date)));
  return send(res, 200, { changed: Object.fromEntries([...touched].map((y) => [y, data[y]])) });
}

module.exports = { KINDS, cleanEntry, problem, cleanYear, allYears, accountProblem, journalRoute, key };
