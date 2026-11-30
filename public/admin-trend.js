// Monthly sales + ads per marketplace: the three cards of the yearly report deck. Used by Ringkasan and the sales PDF.
// Net sales = order value without cancelled and returned orders (April and October 2026 Shopee equal the deck: 41.9 / 163.6 jt).
// Estimates are only made while the selected month is the current one, and are never part of a total.
(function (root) {
  const CH = ['shopee', 'tiktok', 'tokopedia'];
  const START = '2026-04'; // first month of the deck
  const MIN_DAYS = 7; // fewer days than this is too little for an estimate
  const GROWTH = 1.1; // next month, same assumption as the deck
  const shift = (ym, k) => { const i = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + k; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`; };
  const daysIn = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();

  function model({ orders, ads, ym, today }) {
    const months = [];
    for (let m = ym; months.length < 9 && (m >= START || !months.length); m = shift(m, -1)) months.unshift(m);
    const cur = ym === today.slice(0, 7), full = daysIn(ym);
    const ok = orders.filter((o) => CH.includes(o.channel) && o.state !== 'cancelled' && o.state !== 'returned' && months.includes((o.date || '').slice(0, 7)));
    const lastDay = cur ? Number(ok.reduce((a, o) => (o.date.startsWith(ym) && o.date > a ? o.date : a), '').slice(8, 10)) || 0 : full;
    // data usually runs until yesterday, so one missing day still counts as a whole month
    const partial = cur && lastDay < full - 1, guess = cur && lastDay >= MIN_DAYS;
    const sum = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const count = (rows) => new Set(rows.map((r) => r.orderId)).size;

    const list = CH.map((ch) => {
      const mine = ok.filter((o) => o.channel === ch);
      const pts = months.map((m) => ({ m, v: sum(mine.filter((o) => o.date.startsWith(m)), 'net') }));
      const est = [];
      if (guess) {
        const end = partial ? (pts[pts.length - 1].v / lastDay) * full : pts[pts.length - 1].v;
        if (partial) est.push({ m: ym, v: end });
        est.push({ m: shift(ym, 1), v: end * GROWTH });
      }
      const closed = partial ? pts.slice(0, -1) : pts;
      // TikTok: GMV Max only, reach and video view campaigns have no sales to compare with
      const rows = ads.filter((a) => a.channel === ch && months.includes((a.date || '').slice(0, 7)) && (ch !== 'tiktok' || /GMV Max/i.test(a.campaign || '')));
      const adSum = (r) => {
        const seen = r.filter((a) => a.impressions > 0), clicks = sum(seen, 'clicks'), imp = sum(seen, 'impressions'), spend = sum(r, 'spend'), gmv = sum(r, 'revenue'), n = sum(r, 'orders');
        return { spend, gmv, n, roas: spend ? gmv / spend : null, ctr: imp ? clicks / imp : null, cpc: clicks ? sum(seen, 'spend') / clicks : null };
      };
      return { ch, pts, est, total: sum(mine, 'net'), n: count(mine), first: closed[0], last: closed[closed.length - 1],
        now: { v: pts[pts.length - 1].v, n: count(mine.filter((o) => o.date.startsWith(ym))), prev: pts.length > 1 ? pts[pts.length - 2].v : null }, ads: ((r) => (r.length ? adSum(r) : null))(rows.filter((a) => a.date.startsWith(ym))) };
    });
    return { ym, months, partial, guess, lastDay, short: cur && lastDay < full, list, now: list.reduce((a, x) => a + x.now.v, 0) };
  }

  const TXT = {
    id: { mon: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'], orders: 'pesanan', spend: 'Biaya iklan', gmv: 'Penjualan dari iklan', roas: 'ROAS iklan', adn: 'Pesanan dari iklan', cnt: 'Pesanan', avg: 'Rata-rata per pesanan', net: 'Penjualan bersih', vs: 'Dibanding', only: 'Angka', budget: 'Budget iklan', shared: 'Gabung GMV Max', share: 'Porsi penjualan online', none: 'Belum ada data', via: 'lewat TikTok Shop', ops: 'Kegiatan',
      op: { shopee: 'Iklan Produk, Iklan Toko, Banner, dan Meta CPAS', tiktok: 'Product & LIVE GMV Max, affiliate, dan LIVE harian', tokopedia: 'Produk terhubung dengan TikTok Shop; pembeli datang dari GMV Max dan konten TikTok' },
      note: 'Angka grafik = penjualan bersih dalam juta rupiah (jt): tanpa pesanan batal dan retur, sebelum potongan marketplace.', ads: 'Penjualan dari iklan = data dashboard iklan, bisa termasuk pesanan yang kemudian batal. CTR dan CPC hanya dari iklan yang punya data tayangan. TikTok hanya GMV Max.',
      est: (p, d) => `Garis putus-putus (*) = perkiraan${p ? `: bulan ini dihitung dari rata-rata harian sampai tanggal ${d},` : ':'} bulan depan +10%. Perkiraan tidak masuk total.`, early: (d) => `Bulan ini baru sampai tanggal ${d}.` },
    en: { mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], orders: 'orders', spend: 'Ads spending', gmv: 'Sales from ads', roas: 'Ads ROAS', adn: 'Orders from ads', cnt: 'Orders', avg: 'Average order value', net: 'Net sales', vs: 'Compared with', only: 'Numbers for', budget: 'Ads budget', shared: 'Shared with GMV Max', share: 'Share of online sales', none: 'No data yet', via: 'via TikTok Shop', ops: 'Activities',
      op: { shopee: 'Product Ads, Shop Ads, Banner and Meta CPAS', tiktok: 'Product & LIVE GMV Max, affiliates and daily LIVE', tokopedia: 'Products are linked with TikTok Shop; buyers come from GMV Max and TikTok content' },
      note: 'Chart numbers = net sales in million rupiah (jt): without cancelled and returned orders, before marketplace fees.', ads: 'Sales from ads come from the ads dashboards and may include orders cancelled later. CTR and CPC only use ads with impression data. TikTok is GMV Max only.',
      est: (p, d) => `Dashed line (*) = estimate${p ? `: this month uses the daily average up to day ${d},` : ':'} next month +10%. Estimates are not in the totals.`, early: (d) => `This month only has data up to day ${d}.` },
  };
  const NAME = { shopee: 'Shopee', tiktok: 'TikTok Shop', tokopedia: 'Tokopedia' };
  const jt = (v) => (v / 1e6).toFixed(1), rpJt = (v) => `Rp ${jt(v)}jt`, x = (v) => (v === null ? '–' : `${v.toFixed(1)}x`);

  function chart(c, t, en) {
    const W = 380, H = 150, L = 20, R = 20, top = 30, base = 120;
    const labels = [...c.pts.map((p) => p.m), ...c.est.map((e) => e.m).filter((m) => !c.pts.some((p) => p.m === m))];
    const max = Math.max(1, ...c.pts.map((p) => p.v), ...c.est.map((e) => e.v));
    const px = (m) => (labels.length < 2 ? W / 2 : L + (labels.indexOf(m) * (W - L - R)) / (labels.length - 1)), py = (v) => base - (v / max) * (base - top);
    // while the month is running its point is the estimate, so the solid line stops one month earlier
    const real = c.pts.filter((p) => !c.est.some((e) => e.m === p.m)), dash = c.est.length ? [...real.slice(-1), ...c.est] : [];
    const line = (a) => a.map((p) => `${px(p.m).toFixed(1)},${py(p.v).toFixed(1)}`).join(' ');
    const val = (p, e) => `<text x="${px(p.m).toFixed(1)}" y="${(py(p.v) - 10).toFixed(1)}" text-anchor="middle" class="${e ? 'ct-e' : 'ct-v'}">${e ? `±${Math.round(p.v / 1e6)}` : jt(p.v)}</text>`;
    const alt = [...real.map((p) => `${t.mon[Number(p.m.slice(5)) - 1]} ${jt(p.v)}`), ...c.est.map((p) => `${t.mon[Number(p.m.slice(5)) - 1]} ±${jt(p.v)}`)].join(', ');
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${NAME[c.ch]}, ${en ? 'net sales per month in million rupiah' : 'penjualan bersih per bulan dalam juta rupiah'}: ${alt}">
      <line x1="4" x2="${W - 4}" y1="${base}" y2="${base}" class="ct-axis"/>
      ${dash.length > 1 ? `<polyline points="${line(dash)}" class="ct-dash"/>` : ''}<polyline points="${line(real)}" class="ct-line"/>
      ${real.map((p) => `<path d="M${px(p.m).toFixed(1)} ${(py(p.v) - 4.5).toFixed(1)}l4.5 4.5-4.5 4.5-4.5-4.5z" class="ct-dot"/>${val(p)}`).join('')}
      ${c.est.map((p) => `<rect x="${(px(p.m) - 4).toFixed(1)}" y="${(py(p.v) - 4).toFixed(1)}" width="8" height="8" class="ct-sq"/>${val(p, true)}`).join('')}
      ${labels.map((m) => `<text x="${px(m).toFixed(1)}" y="${base + 19}" text-anchor="middle" class="ct-m">${t.mon[Number(m.slice(5)) - 1]}${c.est.some((e) => e.m === m) ? '*' : ''}</text>`).join('')}</svg>`;
  }

  function html(M, lang, solid = '') {
    const t = TXT[lang], mon = (m) => t.mon[Number(m.slice(5)) - 1], span = (a, b) => (a === b ? mon(a) : `${mon(a)}–${mon(b)}`);
    const num = (v) => Math.round(v).toLocaleString(lang === 'en' ? 'en-US' : 'id-ID');
    const card = (c) => {
      const grow = c.first && c.last && c.first !== c.last && c.first.v > 0 ? c.last.v / c.first.v : null;
      const trend = grow === null ? '' : grow > 10 ? ` · ${jt(c.first.v)}jt → ${jt(c.last.v)}jt` : ` · ${span(c.first.m, c.last.m)} ${grow >= 1 ? '+' : '−'}${Math.abs(Math.round((grow - 1) * 100))}%`;
      const a = c.ads, max = c.ch === 'tiktok' ? 'GMV Max · ' : '';
      const rows = c.ch === 'tokopedia' ? [
        [t.net, rpJt(c.now.v)], [t.cnt, num(c.now.n)], [t.avg, c.now.n ? `Rp ${(c.now.v / c.now.n / 1e6).toFixed(2)}jt` : '–'],
        [`${t.vs} ${M.months.length > 1 ? mon(M.months[M.months.length - 2]) : '–'}`, c.now.prev ? `${c.now.v >= c.now.prev ? '+' : '−'}${Math.abs(Math.round((c.now.v / c.now.prev - 1) * 100))}%` : '–'],
        [t.budget, t.shared], [t.share, M.now ? `${Math.round((c.now.v / M.now) * 100)}%` : '–'],
      ] : a ? [
        [`${max}${t.spend}`, rpJt(a.spend)], [`${max}${t.gmv}`, rpJt(a.gmv)], [t.roas, x(a.roas)],
        ['CTR', a.ctr === null ? '–' : `${(a.ctr * 100).toFixed(2)}%`], ['CPC', a.cpc === null ? '–' : `Rp ${num(a.cpc)}`], [t.adn, num(a.n)],
      ] : [[t.spend, t.none]];
      return `<section class="ct-card ${solid}"><h3>${NAME[c.ch]}</h3><b class="ct-total">${rpJt(c.total)}</b><p class="ct-sub">${num(c.n)} ${t.orders}${c.ch === 'tokopedia' ? ` · ${t.via}` : trend}</p>
        ${chart(c, t, lang === 'en')}<p class="ct-only">${t.only} ${mon(M.ym)} ${M.ym.slice(0, 4)}</p><dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><p class="ct-op">${t.ops}: ${t.op[c.ch]}</p></section>`;
    };
    return `<div class="ct-grid">${M.list.map(card).join('')}</div><p class="ct-note">${t.note} ${t.ads} ${M.guess ? t.est(M.partial, M.lastDay) : ''} ${M.short && !(M.guess && M.partial) ? t.early(M.lastDay) : ''}</p>`;
  }

  const period = (M, lang) => { const f = (m) => `${TXT[lang].mon[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`; return M.months[0] === M.ym ? f(M.ym) : `${f(M.months[0])} – ${f(M.ym)}`; };
  const api = { model, html, period };
  if (typeof module !== 'undefined') module.exports = api; else root.ChannelTrend = api;
})(typeof window !== 'undefined' ? window : globalThis);
