// BALLOP admin: Gudang > Riwayat gudang (Pickpack). Read-only stock card pulled from pickpack.zemnasolusi.com
// (from the Excel export of Stock › Histories, read in the browser). Pick a date range and see what left or came in, why,
// through which channel and to whom. Transfers between our own warehouses are hidden unless asked for.
(() => {
  const { $, $$, api } = window.A;
  const B = window.Biz;
  const { esc, fmtDate, today, addDays } = B;
  const num = (n) => Math.round(n || 0).toLocaleString('id-ID');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  let doc = null, limit = 300;
  const st = { from: '', to: '', dir: 'out', why: '', ch: '', wh: '', q: '', transfer: false };

  const monthStart = (d) => `${d.slice(0, 7)}-01`;
  const prevMonth = (d) => { const x = new Date(`${d.slice(0, 7)}-01T00:00:00`); x.setMonth(x.getMonth() - 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
  const lastDay = (ym) => `${ym}-${String(new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate()).padStart(2, '0')}`;
  const RANGES = [
    ['Hari ini', () => [today(), today()]], ['Kemarin', () => [addDays(today(), -1), addDays(today(), -1)]],
    ['7 hari', () => [addDays(today(), -6), today()]], ['Bulan ini', () => [monthStart(today()), today()]],
    ['Bulan lalu', () => { const m = prevMonth(today()); return [`${m}-01`, lastDay(m)]; }], ['Semua', () => [doc.rows[0]?.date || today(), today()]],
  ];
  const isTransfer = (r) => /^Transfer/.test(r.why);
  const item = (r) => [r.product, r.color, r.size].filter(Boolean).join(' · ');
  // where each move came from and went to, in plain words
  const wh = (w) => (w || '').replace(/ - Normal$/i, '');
  const fromOf = (r) => (r.qty < 0 ? wh(r.wh) : r.why === 'Retur dari customer' ? 'Retur pembeli' : /^Transfer/.test(r.why) ? wh(r.dest) : r.dest || r.why);
  const toOf = (r) => (r.qty > 0 ? wh(r.wh) : r.why === 'Order marketplace' ? `Pembeli ${r.ch}` : /^Transfer/.test(r.why) ? wh(r.dest) : r.dest || r.why);

  function filtered(anyDir) {
    const q = st.q.trim().toLowerCase();
    return doc.rows.filter((r) => r.date >= st.from && r.date <= st.to
      && (st.transfer || !isTransfer(r))
      && (anyDir || st.dir === 'all' || (st.dir === 'out' ? r.qty < 0 : r.qty > 0))
      && (!st.why || r.why === st.why) && (!st.ch || (r.ch || '–') === st.ch) && (!st.wh || r.wh === st.wh)
      && (!q || `${r.sku} ${item(r)} ${fromOf(r)} ${toOf(r)} ${r.ref} ${r.why}`.toLowerCase().includes(q)));
  }

  const group = (rows, key) => { const m = new Map(); rows.forEach((r) => { const k = key(r) || '–'; const x = m.get(k) || { k, q: 0, n: 0 }; x.q += Math.abs(r.qty); x.n++; m.set(k, x); }); return [...m.values()].sort((a, b) => b.q - a.q); };
  const bars = (title, list, top = 12) => {
    const max = Math.max(1, ...list.map((x) => x.q));
    return `<section class="panel solid"><div class="panel-head"><h2>${title}</h2><span class="muted small">${list.length} baris</span></div>
      ${list.length ? `<div class="hbar">${list.slice(0, top).map((x) => `<div class="hbar-row"><span class="hb-name" title="${esc(x.k)}">${esc(x.k)}</span><span class="hb-track"><i style="width:${((x.q / max) * 100).toFixed(1)}%"></i></span><b>${num(x.q)}</b></div>`).join('')}</div>${list.length > top ? `<p class="muted small">+${list.length - top} lainnya</p>` : ''}` : '<p class="muted">Tidak ada data.</p>'}</section>`;
  };

  // pcs out (and in) per day of the range, one bar pair per day
  function dayChart(rows) {
    const days = []; for (let d = st.from; d <= st.to && days.length < 400; d = addDays(d, 1)) days.push(d);
    const by = new Map(days.map((d) => [d, { o: 0, i: 0 }])); rows.forEach((r) => { const x = by.get(r.date); if (x) { if (r.qty < 0) x.o -= r.qty; else x.i += r.qty; } });
    const W = 900, H = 200, L = 10, base = 170, top = 24, n = days.length, max = Math.max(1, ...[...by.values()].map((x) => Math.max(x.o, x.i)));
    const step = (W - 2 * L) / Math.max(1, n), bw = Math.max(1.5, Math.min(16, step * 0.38)), y = (v) => base - (v / max) * (base - top);
    const lbl = (d) => `${Number(d.slice(8))} ${MON[Number(d.slice(5, 7)) - 1]}`;
    const every = Math.ceil(n / 12);
    return `<svg viewBox="0 0 ${W} ${H}" class="pp-chart" role="img" aria-label="Barang keluar dan masuk per tanggal">
      <line x1="0" x2="${W}" y1="${base}" y2="${base}" class="ct-axis"/>
      ${days.map((d, i) => { const x = by.get(d), cx = L + step * i + step / 2, tip = `${lbl(d)}: keluar ${num(x.o)} · masuk ${num(x.i)} pcs`;
        return `<g><rect x="${(cx - bw).toFixed(1)}" y="${y(x.o).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - y(x.o)).toFixed(1)}" class="pp-out"/><rect x="${cx.toFixed(1)}" y="${y(x.i).toFixed(1)}" width="${bw.toFixed(1)}" height="${(base - y(x.i)).toFixed(1)}" class="pp-in"/>
          ${n <= 31 && x.o ? `<text x="${(cx - bw / 2).toFixed(1)}" y="${(y(x.o) - 4).toFixed(1)}" text-anchor="middle" class="pp-v">${num(x.o)}</text>` : ''}
          ${i % every === 0 || i === n - 1 ? `<text x="${cx.toFixed(1)}" y="${H - 8}" text-anchor="middle" class="pp-m">${lbl(d)}</text>` : ''}
          <rect x="${(L + step * i).toFixed(1)}" y="0" width="${step.toFixed(1)}" height="${H}" class="ct-hit" data-tip="${tip}"><title>${tip}</title></rect></g>`; }).join('')}</svg>
      <p class="muted small"><span class="pp-key pp-out"></span> Keluar <span class="pp-key pp-in"></span> Masuk (pcs per tanggal)</p>`;
  }

  function draw() {
    const v = $('#view-pickpack');
    const rows = filtered();
    // the cards always show both directions of the other filters
    const both = filtered(true), out = both.filter((r) => r.qty < 0), inn = both.filter((r) => r.qty > 0);
    const sum = (a) => a.reduce((t, r) => t + Math.abs(r.qty), 0);
    const orders = new Set(out.filter((r) => r.why === 'Order marketplace').map((r) => r.ref)).size;
    const base = doc.rows.filter((r) => st.transfer || !isTransfer(r));
    const opts = (vals, cur, all) => `<option value="">${all}</option>${[...new Set(vals)].sort().map((x) => `<option${x === cur ? ' selected' : ''}>${esc(x)}</option>`).join('')}`;
    const pulled = doc.pulledAt ? new Date(doc.pulledAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '–';
    const show = [...rows].reverse().slice(0, limit);
    v.innerHTML = `
      <header class="bar"><div><h1>Riwayat gudang (Pickpack)</h1><p class="muted">Kartu stok dari Pickpack: barang keluar & masuk per tanggal, sebabnya, dan ke mana. Data ditarik ${esc(pulled)} · ${num(doc.rows.length)} mutasi sejak ${fmtDate(doc.rows[0]?.date)}.</p></div></header>
      <section class="panel solid" style="margin-bottom:16px">
        <div class="filters-row" style="flex-wrap:wrap;gap:8px">${RANGES.map(([k], i) => `<button class="btn sm" type="button" data-rg="${i}">${k}</button>`).join('')}
          <label class="small">Dari <input type="date" id="ppFrom" value="${st.from}"></label><label class="small">Sampai <input type="date" id="ppTo" value="${st.to}"></label></div>
        <div class="filters-row" style="flex-wrap:wrap;gap:8px;margin-top:10px">
          <select id="ppDir" aria-label="Arah"><option value="out"${st.dir === 'out' ? ' selected' : ''}>Barang keluar</option><option value="in"${st.dir === 'in' ? ' selected' : ''}>Barang masuk</option><option value="all"${st.dir === 'all' ? ' selected' : ''}>Keluar & masuk</option></select>
          <select id="ppWhy" aria-label="Sebab">${opts(base.map((r) => r.why), st.why, 'Semua sebab')}</select>
          <select id="ppCh" aria-label="Channel">${opts(base.map((r) => r.ch || '–'), st.ch, 'Semua channel')}</select>
          <select id="ppWh" aria-label="Gudang">${opts(base.map((r) => r.wh), st.wh, 'Semua gudang')}</select>
          <input type="search" id="ppQ" placeholder="Cari produk, SKU, tujuan, no. order" value="${esc(st.q)}" style="min-width:240px">
          <label class="small"><input type="checkbox" id="ppTr"${st.transfer ? ' checked' : ''}> Tampilkan transfer antar gudang</label>
          <button class="btn sm" type="button" id="ppCsv">Download CSV</button></div>
      </section>
      <div class="kpis" style="margin-bottom:16px">
        <div class="kpi solid"><div class="k-label">Barang keluar</div><div class="k-value">${num(sum(out))} pcs</div><div class="k-delta">${num(out.length)} mutasi</div></div>
        <div class="kpi solid"><div class="k-label">Barang masuk</div><div class="k-value">${num(sum(inn))} pcs</div><div class="k-delta">${num(inn.length)} mutasi</div></div>
        <div class="kpi solid"><div class="k-label">Selisih (masuk − keluar)</div><div class="k-value">${sum(inn) - sum(out) > 0 ? '+' : ''}${num(sum(inn) - sum(out))} pcs</div><div class="k-delta">${fmtDate(st.from)} – ${fmtDate(st.to)}</div></div>
        <div class="kpi solid"><div class="k-label">Order marketplace dikirim</div><div class="k-value">${num(orders)}</div><div class="k-delta">pesanan Shopee/TikTok/Blibli</div></div>
      </div>
      <section class="panel solid" style="margin-bottom:16px"><div class="panel-head"><h2>Per tanggal</h2></div>${dayChart(rows)}</section>
      <div class="pp-grid">
        ${bars({ in: 'Masuk per sebab', out: 'Keluar per sebab' }[st.dir] || 'Per sebab', group(rows, (r) => r.why))}
        ${bars('Per channel', group(rows, (r) => r.ch || r.why))}
        ${bars('Ke mana (tujuan barang keluar)', group(rows.filter((r) => r.qty < 0), toOf), 15)}
        ${bars('Dari mana (asal barang masuk)', group(rows.filter((r) => r.qty > 0), fromOf), 15)}
        ${bars('Alur barang (dari → ke)', group(rows, (r) => `${fromOf(r)} → ${toOf(r)}`), 20)}
        ${bars('Produk', group(rows, (r) => [r.product, r.color].filter(Boolean).join(' · ')), 15)}
      </div>
      <section class="panel solid" style="margin-top:16px"><div class="panel-head"><h2>Detail mutasi</h2><span class="muted small">${num(rows.length)} baris${rows.length > limit ? `, tampil ${num(limit)} terbaru` : ''}</span></div>
        ${rows.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Tanggal</th><th>Produk</th><th>SKU</th><th>Dari</th><th>Ke</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Saldo gudang</th><th>Sebab</th><th>Referensi</th></tr></thead><tbody>
          ${show.map((r) => `<tr><td>${fmtDate(r.date)} <span class="muted small">${esc(r.time)}</span></td><td>${esc(item(r))}</td><td class="small">${esc(r.sku)}</td><td class="small">${esc(fromOf(r))}</td><td class="small"><b>${esc(toOf(r))}</b></td><td class="num">${r.qty > 0 ? num(r.qty) : ''}</td><td class="num">${r.qty < 0 ? num(-r.qty) : ''}</td><td class="num">${num(r.after)}</td><td>${esc(r.why)}${r.ch ? ` <span class="muted small">${esc(r.ch)}</span>` : ''}</td><td class="small">${esc(r.ref)}</td></tr>`).join('')}
        </tbody></table></div>${rows.length > limit ? '<p style="text-align:center"><button class="btn sm" type="button" id="ppMore">Tampilkan lebih banyak</button></p>' : ''}` : '<p class="muted">Tidak ada mutasi di periode & filter ini.</p>'}</section>`;
    bind(v, rows);
  }

  function bind(v, rows) {
    const re = () => { limit = 300; draw(); };
    $$('[data-rg]', v).forEach((b) => b.addEventListener('click', () => { [st.from, st.to] = RANGES[+b.dataset.rg][1](); re(); }));
    $('#ppFrom', v).addEventListener('change', (e) => { st.from = e.target.value || st.from; if (st.from > st.to) st.to = st.from; re(); });
    $('#ppTo', v).addEventListener('change', (e) => { st.to = e.target.value || st.to; if (st.to < st.from) st.from = st.to; re(); });
    [['#ppDir', 'dir'], ['#ppWhy', 'why'], ['#ppCh', 'ch'], ['#ppWh', 'wh']].forEach(([id, k]) => $(id, v).addEventListener('change', (e) => { st[k] = e.target.value; re(); }));
    $('#ppTr', v).addEventListener('change', (e) => { st.transfer = e.target.checked; re(); });
    let t; $('#ppQ', v).addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value; re(); const q = $('#ppQ', v); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 300); });
    $('#ppMore', v)?.addEventListener('click', () => { limit += 500; draw(); });
    $('#ppCsv', v).addEventListener('click', () => {
      const csv = B.toCsv([['Tanggal', 'Jam', 'Produk', 'Warna', 'Size', 'SKU', 'Gudang', 'Dari', 'Ke', 'Masuk', 'Keluar', 'Saldo gudang', 'Sebab', 'Channel', 'Keterangan', 'Referensi'],
        ...rows.map((r) => [r.date, r.time, r.product, r.color, r.size, r.sku, r.wh, fromOf(r), toOf(r), r.qty > 0 ? r.qty : '', r.qty < 0 ? -r.qty : '', r.after, r.why, r.ch, r.dest, r.ref])]);
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv' })); a.download = `riwayat-gudang-${st.from}_${st.to}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }

  // Data comes only from the Excel exported at Pickpack › Stock › Histories › Export (read in the browser, kept in
  // localStorage on this device; nothing goes to the server).
  const KEY = 'ballop-pp-xlsx';
  const whName = (w) => String(w || '').replace(/^W\/?H\s*-\s*/i, '').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  function fromSheet(aoa) {
    const h = aoa[0].map((x) => String(x).trim().toLowerCase()), c = (n) => h.indexOf(n);
    const I = { id: c('id'), d: c('posting date'), t: c('posting time'), item: c('item'), wh: c('warehouse'), q: c('qty'), bal: c('balance'), rt: c('ref type'), rid: c('ref id') };
    if (I.d < 0 || I.q < 0 || I.rt < 0) throw new Error('Bukan file Export Histories Pickpack (kolom Posting Date/Qty/Ref Type tidak ada)');
    const raw = aoa.slice(1).filter((r) => r[I.d] !== '' && r[I.q] !== '').map((r) => {
      const d = r[I.d] instanceof Date ? r[I.d].toISOString().slice(0, 10) : String(r[I.d]).slice(0, 10);
      const p = String(r[I.item] || '').split(' - ').map((x) => x.trim());
      return { id: Number(r[I.id]) || 0, date: d, time: String(r[I.t] || '').slice(0, 5), product: (p[0] || '').replace(/^BALLOP /, ''), color: p[1] || '', size: p.slice(2).join(' - '), sku: '', wh: whName(r[I.wh]), qty: Number(r[I.q]) || 0, after: Number(r[I.bal]) || 0, rt: String(r[I.rt] || ''), rid: r[I.rid] };
    });
    // a Stock Entry that both adds and removes in different warehouses is a transfer between our warehouses
    const se = {};
    raw.filter((r) => r.rt === 'Stock Entry').forEach((r) => { (se[r.rid] = se[r.rid] || []).push(r); });
    const rows = raw.map((r) => {
      let why = r.rt, ch = '', dest = '', ref = `#${r.rid}`;
      if (r.rt === 'Order') { why = 'Order marketplace'; ch = 'Marketplace'; ref = `ORD#${r.rid}`; }
      else if (r.rt === 'Order Return') { why = 'Retur dari customer'; dest = 'Customer'; ref = `RET#${r.rid}`; }
      else if (r.rt === 'Stock In') { why = 'Barang datang (stock in)'; dest = 'Supplier'; ref = `IN#${r.rid}`; }
      else if (r.rt === 'Stock Audit') { why = r.qty > 0 ? 'Opname: lebih' : 'Opname: kurang'; dest = 'Opname'; ref = `AUD#${r.rid}`; }
      else if (r.rt === 'Stock Entry') {
        ref = `SE#${r.rid}`;
        const other = (se[r.rid] || []).find((x) => x.wh !== r.wh && Math.sign(x.qty) === -Math.sign(r.qty));
        if (other) { why = r.qty < 0 ? 'Transfer keluar' : 'Transfer masuk'; dest = other.wh; }
        else { why = r.qty < 0 ? 'Stock entry keluar (sample/KOL/event)' : 'Stock entry masuk (barang balik)'; dest = 'Stock entry'; }
      }
      return { id: r.id, date: r.date, time: r.time, sku: '', product: r.product, color: r.color, size: r.size, wh: r.wh, qty: r.qty, after: r.after, why, ch, dest, ref };
    }).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time) || x.id - y.id);
    return { pulledAt: new Date().toISOString(), rows };
  }
  async function readXlsx(file) {
    const X = await window.MarketImport.loadXlsx();
    const wb = X.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const d = fromSheet(X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }));
    d.file = file.name;
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* too big for this browser: keep for this visit */ }
    return d;
  }
  const picker = (msg) => `<header class="bar"><div><h1>Riwayat gudang (Pickpack)</h1><p class="muted">${msg}</p></div></header>
    <section class="panel solid"><p>Di Pickpack buka <b>Stock › Histories</b>, klik <b>Export</b>, lalu pilih file <code>stock_histories_….xlsx</code> di sini.</p>
    <input type="file" id="ppFile" accept=".xlsx,.xls,.csv"></section>`;
  function bindPick() {
    const f = $('#ppFile'); if (!f) return;
    f.addEventListener('change', async () => {
      const v = $('#view-pickpack'); if (!f.files[0]) return;
      v.innerHTML = '<p class="muted">Membaca Excel…</p>';
      try { doc = await readXlsx(f.files[0]); [st.from, st.to] = [monthStart(today()), today()]; draw(); addReload(); }
      catch (e) { v.innerHTML = picker(`File gagal dibaca: ${esc(e.message)}`); bindPick(); }
    });
  }
  // after each draw, offer to swap in a newer export
  function addReload() {
    const bar = $('#view-pickpack header.bar'); if (!bar || bar.querySelector('#ppNew')) return;
    bar.insertAdjacentHTML('beforeend', '<label class="btn sm" style="cursor:pointer">Ganti Excel<input type="file" id="ppNew" accept=".xlsx,.xls,.csv" hidden></label>');
    $('#ppNew').addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) { doc = await readXlsx(f); draw(); addReload(); } });
  }
  draw = ((d) => () => { d(); if (doc?.file) addReload(); })(draw);
  // Server copy (kv `ppmoves`, refreshed by the daily routine) first; the Excel export is only a fallback.
  let tried = false;
  async function render() {
    const v = $('#view-pickpack');
    if (!doc && !tried) {
      tried = true; v.innerHTML = '<p class="muted">Memuat riwayat gudang…</p>';
      try { const d = await api('/api/pickpack'); if (d.rows?.length) doc = d; } catch { /* fall back below */ }
      if (!doc) { try { doc = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { doc = null; } }
      if (doc) [st.from, st.to] = [monthStart(today()), today()];
    }
    if (!doc?.rows?.length) { doc = null; v.innerHTML = picker('Data server belum ada. Upload Excel export dari Pickpack.'); return bindPick(); }
    draw();
  }
  B.registerView('pickpack', render);
})();
