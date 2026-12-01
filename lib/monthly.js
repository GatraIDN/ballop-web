// Monthly Report: PowerPoint / PDF files in the PRIVATE Storage bucket `reports` (never the public `uploads` bucket),
// with their list in kv `monthly_reports`. Files are only reachable through short-lived signed links.
//   GET  /api/monthly            list
//   GET  /api/monthly?file=<id>  { url } download link, valid for 60 seconds
//   GET  /api/monthly?view=<id>  { url } opens the PDF (the file itself, or the PDF preview of a PPTX), same 60 seconds
//   POST /api/monthly {action:'start', name, size}        -> { uploadUrl, path, type }
//   POST /api/monthly {action:'save', path, month, name, preview?}  -> the new list (older versions of a month are kept)
//   POST /api/monthly {action:'delete', id}               admin only: removes the file for good -> the new list
const crypto = require('crypto');
const KEY = 'monthly_reports', MAX = 45 * 1024 * 1024;
const TYPES = { pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', pdf: 'application/pdf' };
const extOf = (name) => (String(name).toLowerCase().match(/\.(pptx|pdf)$/) || [])[1];
const newPath = (ext) => `${Date.now().toString(36)}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
const PATH_RE = /^[a-z0-9]+-[a-f0-9]{16}\.(pptx|pdf)$/;
const viewPath = (r) => (r.path.endsWith('.pdf') ? r.path : r.preview || '');
const monthOk = (m) => /^20\d{2}-(0[1-9]|1[0-2])$/.test(m || '');

// add one uploaded file to the list; the size comes from Storage, so a missing file is never listed
async function addReport(store, { path, month, name, by, preview }) {
  if (preview && !(await store.reports.info(preview)).size) throw new Error('PDF untuk Lihat kosong');
  const info = await store.reports.info(path);
  if (!info.size || info.size > MAX) throw new Error('File kosong atau lebih dari 45MB');
  const all = await store.get(KEY, []);
  if (all.some((r) => r.path === path)) return all;
  all.push({ id: crypto.randomUUID(), month, name: String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').slice(0, 160), path, preview: preview || '', size: info.size, by: String(by || '').slice(0, 60), at: new Date().toISOString() });
  all.sort((a, b) => b.month.localeCompare(a.month) || b.at.localeCompare(a.at));
  await store.set(KEY, all);
  return all;
}

async function monthlyRoute({ req, res, url, user, store, send, readJsonBody }) {
  const view = (all) => all.map(({ path, preview, ...r }) => ({ ...r, canView: !!viewPath({ path, preview }) }));
  if (req.method === 'GET') {
    const all = await store.get(KEY, []), look = url.searchParams.get('view'), id = look || url.searchParams.get('file');
    if (!id) return send(res, 200, view(all));
    const r = all.find((x) => x.id === id);
    if (!r) return send(res, 404, { error: 'File tidak ditemukan' });
    if (!store.reports) return send(res, 501, { error: 'Perlu koneksi Supabase' });
    if (look && !viewPath(r)) return send(res, 404, { error: 'Report ini belum punya PDF untuk dilihat' });
    return send(res, 200, { url: look ? await store.reports.link(viewPath(r)) : await store.reports.link(r.path, r.name) });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'Metode tidak didukung' });
  if (!store.reports) return send(res, 501, { error: 'Perlu koneksi Supabase' });
  const b = (await readJsonBody(req, 4096)) || {}, ext = extOf(b.name);
  if (b.action === 'delete') {
    if (!user.roles.includes('admin')) return send(res, 403, { error: 'Hanya admin yang bisa menghapus report' });
    const r = (await store.get(KEY, [])).find((x) => x.id === b.id);
    if (!r) return send(res, 404, { error: 'Report tidak ditemukan' });
    await store.reports.remove([r.path, r.preview].filter(Boolean)); // if this fails the report stays listed and can be deleted again
    const left = (await store.get(KEY, [])).filter((x) => x.id !== r.id);
    await store.set(KEY, left);
    return send(res, 200, view(left));
  }
  if (!ext) return send(res, 415, { error: 'Hanya file PPTX atau PDF' });
  if (b.action === 'start') {
    if (!(Number(b.size) > 0 && Number(b.size) <= MAX)) return send(res, 413, { error: 'Ukuran file maksimal 45MB' });
    const path = newPath(ext);
    return send(res, 200, { path, type: TYPES[ext], uploadUrl: await store.reports.uploadUrl(path) });
  }
  if (b.action === 'save') {
    if (!monthOk(b.month) || !PATH_RE.test(b.path || '') || extOf(b.path) !== ext || (b.preview && (!PATH_RE.test(b.preview) || extOf(b.preview) !== 'pdf'))) return send(res, 400, { error: 'Data report salah' });
    return send(res, 200, view(await addReport(store, { ...b, by: user.name || user.username })));
  }
  return send(res, 400, { error: 'Aksi tidak dikenal' });
}
module.exports = { monthlyRoute, addReport, newPath, extOf, monthOk, TYPES, MAX };
