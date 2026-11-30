// BALLOP admin: TikTok LIVE sessions (Creator Live Performance export, imported in Order data).
// GMV here is TikTok's own attribution, not the settled income.
(() => {
  const { $, $$ } = window.A;
  const B = window.Biz;
  const { esc, num, money, compact, pct, fmtDate, today, toCsv } = B;
  const st = { range: 'mtd', from: '', to: '', sort: 'date', q: '', limit: 100 };
  const hours = (min) => `${Math.floor(min / 60)}j ${String(Math.round(min % 60)).padStart(2, '0')}m`;
  const SORT = { date: ['Terbaru', (a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`)], gmv: ['GMV tertinggi', (a, b) => b.gmv - a.gmv], orders: ['Order terbanyak', (a, b) => b.orders - a.orders], views: ['Views terbanyak', (a, b) => b.views - a.views] };

  function render() {
    const v = $('#view-live');
    const all = B.data.live || [];
    let { from, to } = B.periodOf(st);
    if (st.range === 'all') { from = all.reduce((a, x) => (x.date < a ? x.date : a), today()); to = all.reduce((a, x) => (x.date > a ? x.date : a), today()); }
    const prev = B.prevRange(from, to), L = B.computeLive(from, to), P = B.computeLive(prev.from, prev.to);
    const cmp = (a, b) => (st.range === 'all' ? '' : B.deltaVs(a, b, prev));
    const kpi = (label, value, d = '', hero = false) => `<div class="kpi solid${hero ? ' hero' : ''}"><div class="k-label">${label}</div><div class="k-value">${value}</div>${d}</div>`;
    const best = [...L.rows].sort(SORT.gmv[1])[0];
    const last = all.reduce((a, x) => (x.date > a ? x.date : a), '');
    const q = st.q.toLowerCase();
    const rows = L.rows.filter((x) => !q || `${x.title} ${x.date}`.toLowerCase().includes(q)).sort(SORT[st.sort][1]);
    v.innerHTML = `
      <header class="bar"><div><h1>Live</h1><p class="muted">Sesi TikTok LIVE · data terakhir ${last ? fmtDate(last) : '–'}. GMV adalah atribusi TikTok, bukan income yang cair.</p></div>
        <button class="btn sm" type="button" id="liveCsv">⬇ CSV</button><button class="btn sm primary" type="button" id="liveImport">+ Import live</button></header>
      ${B.rangeBar(st)}
      ${L.sessions ? `
      <section class="panel solid"><div class="panel-head"><div><h2>GMV live</h2><p class="muted small">${money(L.gmv)} dari ${num(L.sessions)} sesi · ${fmtDate(from)} – ${fmtDate(to)}</p></div>${best && best.gmv ? `<span class="muted small">Sesi terbaik: ${fmtDate(best.date)} ${esc(best.start)} · ${money(best.gmv)}</span>` : ''}</div>
        <div class="chart" id="chLivePage"></div></section>
      <div class="kpis" style="margin:16px 0">
        ${kpi('GMV live', money(L.gmv), cmp(L.gmv, P.gmv), true)}
        ${kpi('Sesi · durasi', `${num(L.sessions)} · ${hours(L.minutes)}`)}
        ${kpi('GMV per jam', money(L.gmvHour), cmp(L.gmvHour, P.gmvHour))}
        ${kpi('Order · item', `${num(L.orders)} · ${num(L.items)}`, cmp(L.orders, P.orders))}
        ${kpi('Views', num(L.views), cmp(L.views, P.views))}
        ${kpi('Rata-rata nonton', `${num(Math.round(L.avgWatch))} detik`)}
        ${kpi('CTR produk', L.pImp ? pct(L.pClicks / L.pImp) : '–', `<div class="k-delta">${num(L.pClicks)} klik dari ${compact(L.pImp)} impresi</div>`)}
        ${kpi('Follower baru', num(L.followers), cmp(L.followers, P.followers))}
      </div>
      <section class="panel solid"><div class="panel-head"><h2>Semua sesi</h2><span class="muted small">${num(rows.length)} sesi</span></div>
        <div class="filters-row"><select data-l="sort" aria-label="Urutkan">${Object.entries(SORT).map(([k, s]) => `<option value="${k}"${st.sort === k ? ' selected' : ''}>${s[0]}</option>`).join('')}</select>
          <input type="search" data-l="q" placeholder="Cari judul live…" aria-label="Cari judul live" value="${esc(st.q)}"></div>
        <div class="table-wrap v3-wrap"><table class="data v3-table">
          <thead><tr><th>Tanggal</th><th>Jam</th><th>Judul</th><th class="num">Durasi</th><th class="num">GMV</th><th class="num">Order</th><th class="num">Item</th><th class="num">Views</th><th class="num">Klik produk</th><th class="num">CTR</th><th class="num">Like</th><th class="num">Follower</th></tr></thead>
          <tbody>${rows.slice(0, st.limit).map((l) => `<tr><td>${fmtDate(l.date)}</td><td>${esc(l.start)}–${esc(l.end)}</td><td class="v3-prod" title="${esc(l.title)}">${esc(l.title || '–')}</td><td class="num">${hours(l.minutes)}</td><td class="num"><b>${l.gmv ? money(l.gmv) : '–'}</b></td><td class="num">${num(l.orders)}</td><td class="num">${num(l.items)}</td><td class="num">${num(l.views)}</td><td class="num">${num(l.productClicks)}</td><td class="num">${l.productImpressions ? pct(l.productClicks / l.productImpressions) : '–'}</td><td class="num">${num(l.likes)}</td><td class="num">${num(l.followers)}</td></tr>`).join('') || '<tr><td colspan="12" class="muted">Tidak ada sesi yang cocok.</td></tr>'}</tbody></table></div>
        ${rows.length > st.limit ? `<p style="text-align:center;margin:14px 0 0"><button class="btn sm" type="button" id="liveMore">Tampilkan semua (${num(rows.length)})</button></p>` : ''}
      </section>` : '<section class="panel solid"><p class="muted" style="text-align:center;padding:30px">Belum ada sesi live di periode ini. Pilih periode lain, atau klik Import live dan masukkan file Creator Live Performance.</p></section>'}`;

    const chart = $('#chLivePage');
    if (chart) B.mainChart(chart, B.buckets(from, to), (b) => L.rows.reduce((a, l) => (l.date >= b.from && l.date <= b.to ? a + l.gmv : a), 0), 'GMV live');
    B.bindRangeBar(v, st, render);
    $('#liveImport').addEventListener('click', () => window.A.showView('online'));
    $('#liveMore')?.addEventListener('click', () => { st.limit = Infinity; render(); });
    $('#liveCsv').addEventListener('click', () => {
      const head = ['Tanggal', 'Mulai', 'Selesai', 'Judul', 'Durasi (menit)', 'GMV', 'Order', 'Item', 'Views', 'Impresi produk', 'Klik produk', 'Like', 'Follower baru'];
      const body = rows.map((l) => [l.date, l.start, l.end, l.title, l.minutes, l.gmv, l.orders, l.items, l.views, l.productImpressions, l.productClicks, l.likes, l.followers]);
      window.A.download(`ballop-live-${from}_${to}.csv`, new Blob([`﻿${toCsv([head, ...body])}`], { type: 'text/csv' }));
    });
    $$('[data-l]', v).forEach((el) => el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => {
      st[el.dataset.l] = el.value; st.limit = 100;
      if (el.tagName !== 'INPUT') { render(); return; }
      clearTimeout(st.t);
      st.t = setTimeout(() => { if (v.hidden) return; render(); const n = $('input[data-l=q]', v); if (n) { n.focus({ preventScroll: true }); n.setSelectionRange(st.q.length, st.q.length); } }, 300);
    }));
  }
  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (B.loaded && !$('#view-live').hidden) render(); }, 200); });
  B.registerView('live', render);
})();
