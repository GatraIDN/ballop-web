// Monthly GMV and NMV (two charts). Used by Ringkasan, its PDF and the daily report. Months are order months.
//   GMV = every order, cancelled and returned ones too, nothing deducted (price after the seller's own discount)
//   NMV = GMV − cancelled − returns/refunds − all marketplace fees ± order adjustments − ad SPENDING
// Ads: only the spending in the ads data is used. Ad money taken from payouts (one order or the balance) is left out,
// otherwise ads would be deducted twice. Fees come from admin-v3.js; unpaid orders use an estimated fee, shown apart.
// The dashed line is an estimate and only exists for the running month and the month after it.
(function (root) {
  const CH = ['shopee', 'tiktok', 'tokopedia'];
  const START = '2026-04', MIN_DAYS = 7, GROWTH = 1.1;
  const shift = (ym, k) => { const i = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + k; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`; };
  const daysIn = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
  const ADS_KEYS = ['shopee', 'tiktok'];
  const blank = () => ({ n: 0, gmv: 0, cancelledN: 0, cancelled: 0, returns: 0, platform: 0, shipping: 0, affiliate: 0, subsidy: 0, estN: 0, est: 0, other: 0, base: 0, fees: 0 });
  const FIELDS = Object.keys(blank());
  const plus = (a, b) => { FIELDS.forEach((k) => { a[k] += b[k]; }); return a; };
  // what is left before ads
  const left = (x) => x.gmv - x.cancelled - x.returns - x.platform - x.shipping - x.affiliate + x.subsidy - x.est + x.other;

  function model({ orders, settlements, ads, ym, today, V3, feeGroup }) {
    const months = [];
    for (let m = ym; months.length < 9 && (m >= START || !months.length); m = shift(m, -1)) months.unshift(m);
    const om = V3.orders(orders), paid = new Map(), cell = {}, wait = [];
    const at = (m, ch) => (cell[`${m}|${ch}`] = cell[`${m}|${ch}`] || blank());
    settlements.forEach((s) => { if (!V3.isAdj(s)) paid.set(s.orderId, [...(paid.get(s.orderId) || []), V3.income(s, feeGroup)]); });
    om.forEach((o) => {
      const m = o.date.slice(0, 7), x = at(m, o.ch), pays = paid.get(o.id);
      x.n++; x.gmv += o.gmv;
      if (o.cancelled) {
        x.cancelledN++; x.cancelled += o.gmv;
        if (pays) x.other += pays.reduce((a, p) => a + p.income + p.ads, 0);
      } else if (pays) {
        let price = 0;
        pays.forEach((p) => {
          price += p.gmv + p.refund;
          x.returns += p.refund; x.platform += p.platform - p.ads; x.shipping += p.ongkir; x.affiliate += p.affiliate; x.subsidy += p.subsidi;
          x.base += p.gmv; x.fees += p.gmv - p.income - p.ads;
        });
        x.other += price - o.gmv; // the payout file has another price than the order file
      } else if (o.back) x.returns += o.gmv;
      else wait.push({ m, ch: o.ch, gmv: o.gmv });
    });
    settlements.filter(V3.isAdj).forEach((s) => {
      const o = om.get(s.orderId), a = V3.adjustments([s])[0];
      if (!a || a.ads) return; // ad payments are replaced by the spending
      const x = at((o ? o.date : a.date).slice(0, 7), s.channel);
      if (a.type === 'Refund setelah dana cair') x.returns -= a.v;
      else if (/\bfee\b|biaya/i.test(a.name)) x.platform -= a.v;
      else x.other += a.v;
    });
    // fee rate of the paid orders: same month and channel, otherwise all months of that channel up to then
    const rate = (m, ch) => {
      const x = at(m, ch);
      if (x.base > 0) return x.fees / x.base;
      const all = Object.entries(cell).filter(([k]) => k.endsWith(`|${ch}`) && k.slice(0, 7) <= m).reduce((a, [, v]) => ({ base: a.base + v.base, fees: a.fees + v.fees }), { base: 0, fees: 0 });
      return all.base > 0 ? all.fees / all.base : null;
    };
    let unknown = 0;
    wait.forEach((w) => {
      const r = rate(w.m, w.ch), x = at(w.m, w.ch);
      if (r !== null) { x.estN++; x.est += w.gmv * r; } else if (w.m === ym) unknown++;
    });

    const list = months.map((m) => {
      const rows = ads.filter((a) => (a.date || '').startsWith(m)), ad = { shopee: 0, tiktok: 0, other: 0 };
      rows.forEach((a) => { ad[ADS_KEYS.includes(a.channel) ? a.channel : 'other'] += Number(a.spend) || 0; });
      ad.total = ad.shopee + ad.tiktok + ad.other;
      const ch = Object.fromEntries(CH.map((c) => [c, at(m, c)])), t = CH.reduce((a, c) => plus(a, ch[c]), blank());
      return { m, ch, t, ad, gmv: t.gmv, nmv: left(t) - ad.total, has: new Set(rows.map((a) => a.channel)) };
    });
    const now = list[list.length - 1], prev = list.length > 1 ? list[list.length - 2] : null;
    const cur = ym === today.slice(0, 7), full = daysIn(ym);
    const lastDay = cur ? Number([...om.values()].reduce((a, o) => (o.date.startsWith(ym) && o.date > a ? o.date : a), '').slice(8, 10)) || 0 : full;
    // data usually runs until yesterday, so one missing day still counts as a whole month
    const partial = cur && lastDay < full - 1, guess = cur && lastDay >= MIN_DAYS;
    const estimate = (v) => {
      if (!guess || v <= 0) return [];
      const end = partial ? (v / lastDay) * full : v;
      return [...(partial ? [{ m: ym, v: end }] : []), { m: shift(ym, 1), v: end * GROWTH }];
    };
    // months with sales but no ad spending recorded: NMV can be too high there
    const missing = (key, chs) => list.filter((x) => chs.some((c) => x.ch[c].n) && !x.has.has(key)).map((x) => x.m);
    return { ym, months, list, now, prev, partial, guess, lastDay, unknown, short: cur && lastDay < full,
      noAds: { Shopee: missing('shopee', ['shopee']), TikTok: missing('tiktok', ['tiktok', 'tokopedia']) }, est: { gmv: estimate(now.gmv), nmv: estimate(now.nmv) } };
  }

  const TXT = {
    id: { mon: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'], orders: 'pesanan', vs: 'dibanding', only: 'Angka', of: 'dari GMV',
      gmvS: 'Sebelum potongan, termasuk batal & retur', nmvS: 'Setelah batal, retur, semua fee, dan iklan', all: 'Semua pesanan', cancelled: 'Termasuk pesanan batal', returns: 'Termasuk retur & refund',
      dCancel: 'Pesanan batal', dReturn: 'Retur & refund', platform: 'Fee platform & transaksi', shipping: 'Ongkir', affiliate: 'Fee affiliate', subsidy: 'Subsidi', est: (n) => `Perkiraan fee, ${n} pesanan belum cair`, other: 'Penyesuaian lain', ads: { shopee: 'Spending iklan Shopee', tiktok: 'Spending iklan TikTok', other: 'Spending iklan lain (Meta)' },
      note: 'Grafik dalam juta rupiah (jt) per bulan pesanan. GMV = harga setelah diskon seller, termasuk pesanan batal dan retur. NMV = GMV − pesanan batal − retur & refund − semua fee + subsidi ± penyesuaian − spending iklan. Iklan memakai spending asli, bukan potongan iklan dari dana yang cair, supaya tidak dobel.',
      estNote: (n) => `Fee ${n} pesanan yang belum cair memakai persentase fee pesanan yang sudah cair. Pesanan itu masih bisa batal atau diretur.`, unknown: (n) => `Fee ${n} pesanan belum bisa dihitung, jadi NMV masih terlalu tinggi.`,
      noAds: (c, m) => `Data iklan ${c} tidak ada untuk ${m}, jadi NMV bulan itu bisa terlalu tinggi.`,
      dash: (p, d) => `Garis putus-putus (*) = perkiraan${p ? `: bulan ini dari rata-rata harian sampai tanggal ${d},` : ':'} bulan depan +10%.`, early: (d) => `Data pesanan bulan ini baru sampai tanggal ${d}.` },
    en: { mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], orders: 'orders', vs: 'vs', only: 'Numbers for', of: 'of GMV',
      gmvS: 'Before deductions, with cancelled & returned orders', nmvS: 'After cancellations, returns, all fees and ads', all: 'All orders', cancelled: 'Cancelled orders (included)', returns: 'Returns & refunds (included)',
      dCancel: 'Cancelled orders', dReturn: 'Returns & refunds', platform: 'Platform & transaction fees', shipping: 'Shipping', affiliate: 'Affiliate fees', subsidy: 'Subsidy', est: (n) => `Estimated fees, ${n} unpaid orders`, other: 'Other adjustments', ads: { shopee: 'Shopee ads spending', tiktok: 'TikTok ads spending', other: 'Other ads spending (Meta)' },
      note: 'Charts are in million rupiah (jt) by order month. GMV = price after seller discount, with cancelled and returned orders. NMV = GMV − cancelled orders − returns & refunds − all fees + subsidy ± adjustments − ads spending. Ads use the real spending, not ad money taken from payouts, so ads are not deducted twice.',
      estNote: (n) => `Fees of ${n} unpaid orders use the fee rate of paid orders. These orders can still be cancelled or returned.`, unknown: (n) => `The fees of ${n} orders are not known yet, so NMV is still too high.`,
      noAds: (c, m) => `There is no ${c} ads data for ${m}, so NMV can be too high in those months.`,
      dash: (p, d) => `Dashed line (*) = estimate${p ? `: this month uses the daily average up to day ${d},` : ':'} next month +10%.`, early: (d) => `Order data for this month only runs up to day ${d}.` },
  };
  const NAME = { shopee: 'Shopee', tiktok: 'TikTok Shop', tokopedia: 'Tokopedia' };
  const jt = (v) => { const s = (v / 1e6).toFixed(1); return s === '-0.0' ? '0.0' : s; };
  const rpJt = (v) => (jt(v).startsWith('-') ? `−Rp ${jt(v).slice(1)}jt` : `Rp ${jt(v)}jt`);

  function chart(title, pts, est, t, en) {
    const W = 560, H = 190, L = 28, R = 28, top = 34, base = 156;
    // while the month is running its point is the estimate, so the solid line stops one month earlier
    const real = pts.filter((p) => !est.some((e) => e.m === p.m)), dash = est.length ? [...real.slice(-1), ...est] : [];
    const labels = [...new Set([...pts.map((p) => p.m), ...est.map((e) => e.m)])], vals = [...real, ...est].map((p) => p.v);
    const max = Math.max(1, ...vals), min = Math.min(0, ...vals);
    const px = (m) => (labels.length < 2 ? W / 2 : L + (labels.indexOf(m) * (W - L - R)) / (labels.length - 1)), py = (v) => base - ((v - min) / (max - min)) * (base - top);
    const mon = (m) => t.mon[Number(m.slice(5)) - 1], line = (a) => a.map((p) => `${px(p.m).toFixed(1)},${py(p.v).toFixed(1)}`).join(' ');
    const val = (p, e) => `<text x="${px(p.m).toFixed(1)}" y="${(py(p.v) - 11).toFixed(1)}" text-anchor="middle" class="${e ? 'ct-e' : 'ct-v'}">${e ? `±${Math.round(p.v / 1e6)}` : jt(p.v)}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}, ${en ? 'million rupiah per month' : 'juta rupiah per bulan'}: ${[...real.map((p) => `${mon(p.m)} ${jt(p.v)}`), ...est.map((p) => `${mon(p.m)} ±${jt(p.v)}`)].join(', ')}">
      <line x1="4" x2="${W - 4}" y1="${py(0).toFixed(1)}" y2="${py(0).toFixed(1)}" class="ct-axis"/>
      ${dash.length > 1 ? `<polyline points="${line(dash)}" class="ct-dash"/>` : ''}<polyline points="${line(real)}" class="ct-line"/>
      ${real.map((p) => `<path d="M${px(p.m).toFixed(1)} ${(py(p.v) - 5).toFixed(1)}l5 5-5 5-5-5z" class="ct-dot"/>${val(p)}`).join('')}
      ${est.map((p) => `<rect x="${(px(p.m) - 4.5).toFixed(1)}" y="${(py(p.v) - 4.5).toFixed(1)}" width="9" height="9" class="ct-sq"/>${val(p, true)}`).join('')}
      ${labels.map((m) => `<text x="${px(m).toFixed(1)}" y="${H - 10}" text-anchor="middle" class="ct-m">${mon(m)}${est.some((e) => e.m === m) ? '*' : ''}</text>`).join('')}</svg>`;
  }

  function html(M, lang, solid = '') {
    const t = TXT[lang], en = lang === 'en', { now, prev, ym } = M, x = now.t;
    const mon = (m) => t.mon[Number(m.slice(5)) - 1], num = (v) => Math.round(v).toLocaleString(en ? 'en-US' : 'id-ID');
    // a running month is not compared with a whole month
    const diff = (k) => (prev && prev[k] > 0 && !M.partial ? ` · ${now[k] >= prev[k] ? '+' : '−'}${Math.abs(Math.round((now[k] / prev[k] - 1) * 100))}% ${t.vs} ${mon(prev.m)}` : '');
    const row = ([k, v, cls]) => `<div${cls ? ` class="${cls}"` : ''}><dt>${k}</dt><dd>${v}</dd></div>`;
    const card = (title, sub, k, info, rows) => `<section class="ct-card ${solid}"><h3>${title}</h3><p class="ct-sub">${sub}</p><b class="ct-total">${rpJt(now[k])}</b><p class="ct-sub">${mon(ym)} ${ym.slice(0, 4)} · ${info}${diff(k)}</p>
      ${chart(title, M.list.map((p) => ({ m: p.m, v: p[k] })), M.est[k], t, en)}<p class="ct-only">${t.only} ${mon(ym)} ${ym.slice(0, 4)}</p><dl>${rows.map(row).join('')}</dl></section>`;
    const gmvRows = [...CH.map((c) => [NAME[c], rpJt(now.ch[c].gmv)]), ['GMV', rpJt(now.gmv), 'sum'], [t.all, num(x.n)], [t.cancelled, `${rpJt(x.cancelled)} · ${num(x.cancelledN)} ${t.orders}`], [t.returns, rpJt(x.returns)]];
    const nmvRows = [['GMV', rpJt(now.gmv)], [t.dCancel, rpJt(-x.cancelled)], [t.dReturn, rpJt(-x.returns)], [t.platform, rpJt(-x.platform)], [t.shipping, rpJt(-x.shipping)], [t.affiliate, rpJt(-x.affiliate)],
      ...(x.subsidy ? [[t.subsidy, `+${rpJt(x.subsidy)}`]] : []), ...(x.estN ? [[t.est(num(x.estN)), rpJt(-x.est)]] : []), ...(Math.abs(x.other) >= 1 ? [[t.other, `${x.other > 0 ? '+' : ''}${rpJt(x.other)}`]] : []),
      [t.ads.shopee, now.has.has('shopee') ? rpJt(-now.ad.shopee) : '–'], [t.ads.tiktok, now.has.has('tiktok') ? rpJt(-now.ad.tiktok) : '–'], ...(now.ad.other ? [[t.ads.other, rpJt(-now.ad.other)]] : []), ['NMV', rpJt(now.nmv), 'sum']];
    const notes = [t.note, x.estN ? t.estNote(num(x.estN)) : '', M.unknown ? t.unknown(num(M.unknown)) : '', ...Object.entries(M.noAds).filter(([, m]) => m.length).map(([c, m]) => t.noAds(c, m.map(mon).join(', '))),
      M.est.gmv.length || M.est.nmv.length ? t.dash(M.partial, M.lastDay) : '', M.short && !(M.guess && M.partial) ? t.early(M.lastDay) : ''];
    return `<div class="ct-grid">${card('GMV', t.gmvS, 'gmv', `${num(x.n)} ${t.orders}`, gmvRows)}${card('NMV', t.nmvS, 'nmv', now.gmv ? `${((now.nmv / now.gmv) * 100).toFixed(1)}% ${t.of}` : '–', nmvRows)}</div><p class="ct-note">${notes.filter(Boolean).join(' ')}</p>`;
  }

  const period = (M, lang) => { const f = (m) => `${TXT[lang].mon[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`; return M.months[0] === M.ym ? f(M.ym) : `${f(M.months[0])} – ${f(M.ym)}`; };
  const api = { model, html, period };
  if (typeof module !== 'undefined') module.exports = api; else root.ChannelTrend = api;
})(typeof window !== 'undefined' ? window : globalThis);
