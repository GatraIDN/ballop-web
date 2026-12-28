// Daily task checklists. `dailytask` (e-commerce) is personal: every account has its own list and days.
// `dailytask_cc` (content creator) `dailytask_bd` (business development) and `dailytask_fin|finw|finm` (finance per day / week / month, saved on
// the Monday or the 1st) have one list for everyone with access,
// stored the same way under the key `shared`.
// kv `dailytask` = { <user id>: { by, tasks: [...], days: { 'YYYY-MM-DD': { items, note, rev, savedAt } } } }
//   GET  /api/dailytask                         own list and days
//   POST /api/dailytask {date, rev, items, note, by, tasks?}   save one day (and the task list when sent)
// `rev` guards against two open tabs overwriting each other (409).
const S = (v, n) => String(v ?? '').trim().slice(0, n);
const STATUS = ['todo', 'progress', 'done', 'na'];
const CHECKS = ['', 'stock', 'ads', 'orders', 'income', 'live', 'budget'];
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
const BOARDS = { dailytask: 'online', dailytask_cc: 'content', dailytask_bd: 'offline', dailytask_cs: 'cs', dailytask_fin: 'finance', dailytask_finw: 'finance', dailytask_finm: 'finance' }; // kv name -> module
const KEEP = 400; // days per account

const task = (t) => ({ id: S(t && t.id, 40), name: S(t && t.name, 160), en: S(t && t.en, 160), check: CHECKS.includes(t && t.check) ? t.check : '' });
const item = (t) => ({ ...task(t), status: STATUS.includes(t && t.status) ? t.status : 'todo', note: S(t && t.note, 500), at: /^\d{2}:\d{2}$/.test((t && t.at) || '') ? t.at : '' });
const list = (v, fn) => {
  const seen = new Set();
  return (Array.isArray(v) ? v : []).slice(0, 60).map(fn).filter((t) => t.id && t.name && !seen.has(t.id) && seen.add(t.id));
};
const blank = () => ({ by: '', tasks: null, days: {} });

function cleanAll(v) {
  const out = {};
  Object.entries(v && typeof v === 'object' ? v : {}).forEach(([uid, u]) => {
    if (!/^[\w-]{1,80}$/.test(uid) || uid === '__proto__' || !u || typeof u !== 'object') return;
    const days = {};
    Object.entries(u.days || {}).filter(([d]) => okDate(d)).forEach(([d, x]) => { days[d] = { items: list(x && x.items, item), note: S(x && x.note, 2000), rev: Math.max(1, Math.round(Number(x && x.rev)) || 1), savedAt: S(x && x.savedAt, 30) }; });
    out[uid] = { by: S(u.by, 60), tasks: Array.isArray(u.tasks) ? list(u.tasks, task) : null, days };
  });
  return out;
}

async function dailyRoute({ name, req, res, user, store, send, readJsonBody }) {
  const owner = name === 'dailytask' ? user.id : 'shared';
  if (req.method === 'GET') {
    const doc = (await store.get(name, {}))[owner] || blank();
    return send(res, 200, doc.by === 'Owner' ? { ...doc, by: 'Admin' } : doc); // the built-in admin was called "Owner" before
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  const b = (await readJsonBody(req, 256 * 1024)) || {};
  if (!okDate(b.date)) return send(res, 400, { error: 'Tanggal tidak benar' });
  const items = list(b.items, item);
  if (!items.length) return send(res, 400, { error: 'Minimal ada 1 tugas' });
  const all = await store.get(name, {});
  const me = Object.prototype.hasOwnProperty.call(all, owner) ? all[owner] : blank();
  const old = me.days[b.date];
  if ((old ? old.rev : 0) !== (Number(b.rev) || 0)) return send(res, 409, { error: 'Daily task tanggal ini sudah diubah di tab atau perangkat lain. Muat ulang halaman dulu.' });
  me.by = S(b.by, 60);
  if (Array.isArray(b.tasks)) {
    const tasks = list(b.tasks, task);
    if (!tasks.length) return send(res, 400, { error: 'Minimal ada 1 tugas' });
    me.tasks = tasks;
  }
  me.days[b.date] = { items, note: S(b.note, 2000), rev: (old ? old.rev : 0) + 1, savedAt: new Date().toISOString() };
  Object.keys(me.days).sort().slice(0, -KEEP).forEach((d) => { delete me.days[d]; });
  all[owner] = me;
  await store.set(name, all);
  return send(res, 200, me.days[b.date]);
}

module.exports = { BOARDS, dailyRoute, cleanAll };
