// Sign up for a team account. It waits in `signups` until an admin approves it (Pengguna & akses).
(() => {
  const $ = (s) => document.querySelector(s), form = $('#form'), from = new URLSearchParams(location.search).get('from');
  if (['reporting', 'erp'].includes(from)) document.querySelectorAll('[data-back]').forEach((a) => { a.href = `/${from}`; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements, b = form.querySelector('button'), err = $('#err');
    err.textContent = '';
    if (f.password.value !== f.again.value) { err.textContent = 'Password tidak sama'; f.again.focus(); return; }
    b.disabled = true;
    try {
      const res = await fetch('/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: f.name.value, username: f.username.value, role: f.role.value, password: f.password.value }) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Gagal mendaftar, coba lagi');
      $('#who').textContent = out.username; form.hidden = true; $('#done').hidden = false; $('#done h1').focus();
    } catch (x) { err.textContent = x.message; b.disabled = false; }
  });
})();
