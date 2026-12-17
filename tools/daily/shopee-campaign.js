// Nominasi campaign Shopee. Paste di halaman sesi: seller.shopee.co.id/portal/marketing/cmt-product/campaign/<cid>/session/<sid>
// Draf ("Menunggu Didaftarkan") tersimpan di server. Selalu reload + __state() sebelum submit. Alur: campaign-shopee-ballop.md
(() => {
  const z = (ms) => new Promise((r) => setTimeout(r, ms));
  const vis = (e) => e.getClientRects().length;
  const btn = (root, t) => [...root.querySelectorAll('button')].find((b) => vis(b) && b.innerText.trim() === t);
  const vars = () => [...document.querySelectorAll('tr')].filter((r) => /^\s*Kode: /.test(r.innerText) && !r.querySelector('table'));
  const prods = () => [...document.querySelectorAll('tr')].filter((r) => /^\s*BALLOP/.test(r.innerText) && !r.querySelector('table') && /\d{10,}/.test(r.innerText));
  const count = () => +document.body.innerText.match(/Menunggu Didaftarkan \((\d+)\)/)[1];
  const put = (i, v) => { i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })); };
  window.__tab = async (name) => { [...document.querySelectorAll('[role=tab],[class*=tabs-tab]')].find((e) => e.innerText.trim().startsWith(name))?.click(); await z(3000); document.querySelectorAll('.eds-react-table-row-expand-icon-collapsed').forEach((x) => x.click()); await z(1500); };
  // [{kode, varian, stok, harga:[sebelum diskon, saat ini, rekomendasi, net penjual, subsidi], input:[harga, diskon, stok promo]}]
  window.__state = () => ({ draf: count(), rows: vars().map((r) => { const t = r.innerText.replace(/\s+/g, ' ').trim(); return { kode: t.match(/Kode: (\d+)/)[1], varian: t.match(/Kode: \d+ (.*?) Rp/)[1], harga: [...t.matchAll(/Rp([\d.]+)/g)].map((m) => +m[1].replace(/\./g, '')), input: [...r.querySelectorAll('input')].filter((i) => i.type !== 'checkbox').map((i) => i.value) }; }) });
  // tambah produk ke draf berdasarkan ID produk (semua variannya)
  window.__add = async (ids) => {
    btn(document, 'Tambah Produk').click(); await z(5000);
    const m = document.querySelector('.eds-react-modal'); const left = new Set(ids.map(String));
    for (let p = 1; left.size; p++) {
      for (const r of m.querySelectorAll('tr')) { const c = r.querySelectorAll('input[type=checkbox]'); const id = (r.innerText.match(/\d{10,}/) || [])[0]; if (c.length === 1 && left.has(id)) { if (!c[0].checked) c[0].click(); left.delete(id); await z(200); } }
      const nx = [...m.querySelectorAll('[class*=pagination] *')].find((e) => !e.children.length && e.textContent.trim() === String(p + 1)); if (!nx) break; nx.click(); await z(2500);
    }
    btn(m, 'Konfirmasi').click(); await z(9000); return { draf: count(), tidakAda: [...left] };
  };
  // hapus produk dari draf kecuali keepIds; maks n per panggilan (hindari timeout)
  window.__keep = async (keepIds, n = 15) => {
    for (let i = 0; i < n; i++) { const r = prods().find((x) => !keepIds.some((id) => x.innerText.includes(String(id)))); if (!r) break; const c = count(); btn(r, 'Hapus').click(); for (let k = 0; k < 20 && count() === c; k++) await z(250); await z(500); }
    return count();
  };
  window.__dropVar = async (kode) => { const r = vars().find((x) => x.innerText.includes(String(kode))); btn(r, 'Hapus').click(); await z(1500); return __state(); };
  // isi stok promo n di semua varian yang tampil
  window.__stok = async (n) => {
    const q = (i) => [...vars()[i].querySelectorAll('input')].filter((x) => x.type !== 'checkbox');
    for (let i = 0; i < vars().length; i++) for (let t = 0; t < 3 && q(i)[2]?.value !== String(n); t++) {
      if (q(i).length < 3) { vars()[i].querySelector('.trigger').click(); await z(800); [...document.querySelectorAll('.eds-react-select-option')].find((e) => vis(e) && e.innerText.trim() === 'Atur Batas')?.click(); await z(800); }
      if (!q(i)[2]) continue; put(q(i)[2], String(n)); await z(200); q(i)[2]?.blur(); await z(1500);
    }
    return __state();
  };
  // submit hanya kalau isi draf persis = expect {kode: [harga, stok]}
  window.__submit = async (expect) => {
    const s = __state(); const bad = s.rows.filter((r) => !expect[r.kode] || +r.input[0] !== expect[r.kode][0] || +r.input[2] !== expect[r.kode][1]);
    if (bad.length || s.rows.length !== Object.keys(expect).length) return { batal: true, bad, s };
    btn(document, 'Masukkan').click(); await z(7000);
    return { pesan: (document.body.innerText.match(/\d+ variasi telah dinominasikan/) || ['cek manual'])[0] };
  };
})();
'campaign ready';
