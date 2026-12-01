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

  function draw(rows) {
    const v = $('#view-monthly');
    const seen = new Set();
    v.innerHTML = `
      <header class="bar"><div><h1>Monthly Report</h1><p class="muted">Arsip laporan bulanan BALLOP. File privat, hanya untuk akun yang punya akses.</p></div></header>
      <section class="panel solid" style="margin-bottom:16px"><div class="panel-head"><div><h2>Upload report</h2><p class="muted small">PPTX atau PDF, maksimal 45MB. Versi lama tetap tersimpan.</p></div></div>
        <form id="mrForm" class="filters-row">
          <input type="month" name="month" aria-label="Bulan laporan" required>
          <input type="file" name="file" accept=".pptx,.pdf" aria-label="File report" required>
          <button class="btn sm primary" type="submit">Upload</button>
        </form></section>
      <section class="panel solid"><div class="panel-head"><h2>Semua report</h2><span class="muted small">${rows.length} file</span></div>
        ${rows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Bulan</th><th>File</th><th>Ukuran</th><th>Diupload</th><th></th></tr></thead><tbody>
          ${rows.map((r) => { const newest = !seen.has(r.month); seen.add(r.month); return `<tr><td><b>${label(r.month)}</b></td><td>${esc(r.name)} ${newest ? '<span class="badge live">Terbaru</span>' : '<span class="badge">Versi lama</span>'}</td><td>${size(r.size)}</td><td>${fmtDate(localDay(r.at))}${r.by ? ` · ${esc(r.by)}` : ''}</td><td><button class="btn sm" type="button" data-mr="${esc(r.id)}" aria-label="Download ${esc(r.name)}">⬇ Download</button></td></tr>`; }).join('')}
        </tbody></table></div>` : '<p class="muted">Belum ada report.</p>'}</section>`;
    $$('[data-mr]', v).forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true;
      try { location.assign((await api(`/api/monthly?file=${encodeURIComponent(b.dataset.mr)}`)).url); } catch (e) { toast(e.message, true); }
      b.disabled = false;
    }));
    $('#mrForm', v).addEventListener('submit', upload);
  }

  async function upload(e) {
    e.preventDefault();
    if (busy) return;
    const f = e.target, file = f.file.files[0], month = f.month.value, btn = $('button', f);
    if (!/^20\d{2}-\d{2}$/.test(month)) return toast('Isi bulan dengan format YYYY-MM', true);
    busy = true; btn.disabled = true; btn.textContent = 'Mengupload…';
    try {
      const t = await api('/api/monthly', json('POST', { action: 'start', name: file.name, size: file.size }));
      const res = await fetch(t.uploadUrl, { method: 'PUT', headers: { 'Content-Type': t.type, 'x-upsert': 'false' }, body: file });
      if (!res.ok) throw new Error(`Upload gagal (${res.status})`);
      draw(await api('/api/monthly', json('POST', { action: 'save', path: t.path, month, name: file.name })));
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
