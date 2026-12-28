// Profile photos of the team, for the admin and /reporting. Small square pictures from GET /api/avatars (staff only).
//   Avatars.load(token)            fetch all photos; "avatars" on document when they changed (also from another tab)
//   Avatars.html(id, initials)     <img> when that person has a photo, else the initials
//   Avatars.choose(id, token)      pick a file, crop it, save it;  Avatars.remove(id, token)
window.Avatars = (() => {
  const SIDE = 192, VIEW = 264, esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let map = {}, key = '';
  const bus = 'BroadcastChannel' in window ? new BroadcastChannel('ballop-avatars') : null;
  const tell = () => document.dispatchEvent(new CustomEvent('avatars'));
  const call = async (token, body) => {
    const res = await fetch('/api/avatars', { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) });
    const b = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(b.error || `Error ${res.status}`);
    return b;
  };
  async function load(token) { key = token; try { const m = await call(token); if (key === token) { map = m; tell(); } } catch { /* initials stay */ } }
  if (bus) bus.onmessage = () => { if (key) load(key); };
  const set = async (id, image, token) => { await call(token, { id, image }); if (image) map[id] = image; else delete map[id]; tell(); bus?.postMessage(1); };

  // drag to move, slider or wheel to zoom; resolves with a small JPEG, or null when cancelled
  function crop(img) {
    return new Promise((done) => {
      const el = document.createElement('div'), before = document.activeElement; el.className = 'av-pop';
      el.innerHTML = `<div class="av-card" role="dialog" aria-modal="true" aria-label="Atur foto profil"><h2>Atur foto profil</h2><p>Geser foto supaya wajah pas di dalam bingkai.</p><canvas width="${VIEW * 2}" height="${VIEW * 2}"></canvas>
        <label>Perbesar<input type="range" min="1" max="4" step="0.01" value="1"></label><footer><button type="button" class="btn" data-no>Batal</button><button type="button" class="btn primary" data-ok>Pakai foto</button></footer></div>`;
      document.body.appendChild(el);
      const c = el.querySelector('canvas'), z = el.querySelector('input'), w = img.naturalWidth, h = img.naturalHeight, fit = VIEW / Math.min(w, h);
      let x = w / 2, y = h / 2; // the point of the photo in the middle of the frame
      const half = () => VIEW / (fit * z.value) / 2;
      const paint = (cv, side) => { const g = cv.getContext('2d'), r = half(); g.fillStyle = '#fff'; g.fillRect(0, 0, side, side); g.imageSmoothingQuality = 'high'; g.drawImage(img, x - r, y - r, r * 2, r * 2, 0, 0, side, side); };
      const draw = () => { const r = half(); x = Math.min(w - r, Math.max(r, x)); y = Math.min(h - r, Math.max(r, y)); paint(c, c.width); };
      const end = (v) => { el.remove(); before?.focus?.(); done(v); };
      z.addEventListener('input', draw);
      c.addEventListener('wheel', (e) => { e.preventDefault(); z.value = Number(z.value) - e.deltaY / 500; draw(); }, { passive: false });
      let p = null;
      c.addEventListener('pointerdown', (e) => { p = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); });
      c.addEventListener('pointermove', (e) => { if (!p) return; const k = half() * 2 / c.clientWidth; x -= (e.clientX - p[0]) * k; y -= (e.clientY - p[1]) * k; p = [e.clientX, e.clientY]; draw(); });
      ['pointerup', 'pointercancel'].forEach((t) => c.addEventListener(t, () => { p = null; }));
      el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(null); } });
      el.querySelector('[data-no]').onclick = () => end(null);
      el.querySelector('[data-ok]').onclick = () => { const o = document.createElement('canvas'); o.width = o.height = SIDE; paint(o, SIDE); end(o.toDataURL('image/jpeg', 0.85)); };
      draw(); z.focus();
    });
  }
  const file = () => new Promise((done) => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => done(i.files[0] || null); i.oncancel = () => done(null); i.click(); });
  async function read(f) {
    const img = new Image(), url = URL.createObjectURL(f);
    try { img.src = url; await img.decode(); return img; } catch { throw new Error('Foto tidak bisa dibuka. Pakai JPG atau PNG.'); } finally { URL.revokeObjectURL(url); }
  }
  async function choose(id, token) {
    const f = await file(); if (!f) return false;
    const image = await crop(await read(f)); if (!image) return false;
    await set(id, image, token); return true;
  }
  return { load, choose, crop, has: (id) => !!map[id], remove: (id, token) => set(id, '', token), html: (id, text) => (map[id] ? `<img src="${esc(map[id])}" alt="">` : esc(text)), clear: () => { map = {}; key = ''; } };
})();
