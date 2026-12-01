// BALLOP admin: Monthly Report archive. Files live in a private bucket, see lib/monthly.js.
(() => {
  const { $, $$, api, json, toast } = window.A;
  const B = window.Biz;
  const { esc, fmtDate } = B;
  const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const label = (m) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
  const size = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
  const localDay = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let busy = false;
  const isAdmin = () => !!(window.A.me && window.A.me.roles && window.A.me.roles.includes('admin'));

  function draw(rows) {
    const v = $('#view-monthly');
    const seen = new Set();
    v.innerHTML = `
      <header class="bar"><div><h1>Monthly Report</h1><p class="muted">Arsip laporan bulanan BALLOP. File privat, hanya untuk akun yang punya akses.</p></div></header>
      <section class="panel solid" style="margin-bottom:16px"><div class="panel-head"><div><h2>Upload report</h2><p class="muted small">PPTX atau PDF, maksimal 45MB. Untuk PPTX, tambahkan versi PDF-nya supaya bisa dilihat langsung di browser.</p></div></div>
        <form id="mrForm" class="filters-row">
          <input type="month" name="month" aria-label="Bulan laporan" required>
          <label class="small">File report <input type="file" name="file" accept=".pptx,.pdf" required></label>
          <label class="small">PDF untuk Lihat (opsional) <input type="file" name="preview" accept=".pdf"></label>
          <button class="btn sm primary" type="submit">Upload</button>
        </form></section>
      <section class="panel solid"><div class="panel-head"><h2>Semua report</h2><span class="muted small">${rows.length} file</span></div>
        ${rows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Bulan</th><th>Versi</th><th>Ukuran</th><th>Diupload</th><th></th></tr></thead><tbody>
          ${rows.map((r) => { const newest = !seen.has(r.month); seen.add(r.month); return `<tr><td><b>${label(r.month)}</b></td><td>${newest ? '<span class="badge live">Terbaru</span>' : '<span class="badge">Versi lama</span>'}</td><td>${size(r.size)}</td><td>${fmtDate(localDay(r.at))}${r.by ? ` · ${esc(r.by)}` : ''}</td><td><div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end"><button class="btn sm" type="button" data-see="${esc(r.id)}" aria-label="Lihat report ${label(r.month)}"${r.canView ? '' : ' disabled title="Belum ada PDF untuk dilihat"'}>Lihat</button><button class="btn sm" type="button" data-mr="${esc(r.id)}" aria-label="Download report ${label(r.month)}">Download</button>${isAdmin() ? `<button class="btn sm danger" type="button" data-del="${esc(r.id)}" aria-label="Hapus report ${label(r.month)}">Hapus</button>` : ''}</div></td></tr>`; }).join('')}
        </tbody></table></div>` : '<p class="muted">Belum ada report.</p>'}</section>`;
    $$('[data-mr]', v).forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { location.assign((await api(`/api/monthly?file=${encodeURIComponent(b.dataset.mr)}`)).url); } catch (e) { toast(e.message, true); }
      b.disabled = false;
    }));
    $$('[data-see]', v).forEach((b) => b.addEventListener('click', async () => {
      const tab = window.open('', '_blank'); // opened before the request, otherwise the browser blocks it
      if (!tab) return toast('Izinkan pop-up untuk melihat report', true);
      tab.opener = null;
      try { tab.location.replace((await api(`/api/monthly?view=${encodeURIComponent(b.dataset.see)}`)).url); } catch (e) { tab.close(); toast(e.message, true); }
    }));
    $$('[data-del]', v).forEach((b) => b.addEventListener('click', async () => {
      const r = rows.find((x) => x.id === b.dataset.del);
      if (busy || !confirm(`Hapus report ${label(r.month)} (upload ${new Date(r.at).toLocaleString('id-ID')})? File hilang permanen dan tidak bisa dikembalikan.`)) return;
      busy = true; b.disabled = true;
      try { draw(await api('/api/monthly', json('POST', { action: 'delete', id: r.id }))); toast('Report dihapus'); } catch (e) { toast(e.message, true); b.disabled = false; }
      busy = false;
    }));
    $('#mrForm', v).addEventListener('submit', upload);
  }

  async function send(file) {
    const t = await api('/api/monthly', json('POST', { action: 'start', name: file.name, size: file.size }));
    const res = await fetch(t.uploadUrl, { method: 'PUT', headers: { 'Content-Type': t.type, 'x-upsert': 'false' }, body: file });
    if (!res.ok) throw new Error(`Upload gagal (${res.status})`);
    return t.path;
  }

  async function upload(e) {
    e.preventDefault();
    if (busy) return;
    const f = e.target, file = f.file.files[0], month = f.month.value, btn = $('button', f);
    if (!/^20\d{2}-\d{2}$/.test(month)) return toast('Isi bulan dengan format YYYY-MM', true);
    busy = true; btn.disabled = true; btn.textContent = 'Mengupload…';
    try {
      const pdf = f.preview.files[0];
      if (pdf && !/\.pdf$/i.test(pdf.name)) throw new Error('File untuk Lihat harus PDF');
      const preview = pdf && !/\.pdf$/i.test(file.name) ? await send(pdf) : '';
      draw(await api('/api/monthly', json('POST', { action: 'save', path: await send(file), preview, month, name: file.name })));
      toast('Report tersimpan');
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = 'Upload'; }
    busy = false;
  }

  async function render() {
    if (busy) return;
    const v = $('#view-monthly');
    if (!v.innerHTML) v.innerHTML = '<p class="muted">Memuat…</p>';
    try { draw(await api('/api/monthly')); } catch (e) { v.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  B.registerView('monthly', render);
})();
