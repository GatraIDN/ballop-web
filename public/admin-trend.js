// GMV, NMV and NMV after ads of the chosen month (three sections with a card per channel, charts per order day).
// Used by Ringkasan, its PDF and the daily report.
//   GMV = orders without cancelled ones and returns/refunds, before fees (price after the seller's own discount)
//   NMV = GMV − all marketplace fees ± order adjustments (no ads)
//   NMV after ads = NMV − ad SPENDING
// Ads: only the spending in the ads data is used. Ad money taken from payouts (one order or the balance) is left out,
// otherwise ads would be deducted twice. Fees come from admin-v3.js; unpaid orders use an estimated fee, shown apart.
(function (root) {
  const CH = ['shopee', 'tiktok', 'tokopedia'];
  const START = '2026-04', MIN_DAYS = 7, GROWTH = 1.1;
  const shift = (ym, k) => { const i = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1 + k; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`; };
  const daysIn = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
  const blank = () => ({ n: 0, gmv: 0, cancelledN: 0, cancelled: 0, returns: 0, platform: 0, shipping: 0, affiliate: 0, subsidy: 0, estN: 0, est: 0, other: 0, base: 0, fees: 0 });
  const FIELDS = Object.keys(blank());
  const plus = (a, b) => { FIELDS.forEach((k) => { a[k] += b[k]; }); return a; };
  // what is left before ads
  // GMV shown = orders without the cancelled and returned ones, before fees
  const net = (x) => x.gmv - x.cancelled - x.returns;
  const left = (x) => x.gmv - x.cancelled - x.returns - x.platform - x.shipping - x.affiliate + x.subsidy - x.est + x.other;

  function model({ orders, settlements, ads, ym, today, V3, feeGroup }) {
    const months = [];
    for (let m = ym; months.length < 9 && (m >= START || !months.length); m = shift(m, -1)) months.unshift(m);
    const om = V3.orders(orders), paid = new Map(), cell = {}, dcell = {}, wait = [];
    const at = (m, ch) => (cell[`${m}|${ch}`] = cell[`${m}|${ch}`] || blank());
    // the month cell, plus the day cell when the date is in the chosen month (the charts are per day)
    const both = (d, ch) => [at(d.slice(0, 7), ch), ...(d.startsWith(ym) ? [(dcell[`${d.slice(0, 10)}|${ch}`] = dcell[`${d.slice(0, 10)}|${ch}`] || blank())] : [])];
    settlements.forEach((s) => { if (!V3.isAdj(s)) paid.set(s.orderId, [...(paid.get(s.orderId) || []), V3.income(s, feeGroup)]); });
    om.forEach((o) => {
      const m = o.date.slice(0, 7), pays = paid.get(o.id);
      if (!o.cancelled && !pays && !o.back) wait.push({ m, d: o.date, ch: o.ch, gmv: o.gmv });
      both(o.date, o.ch).forEach((x) => {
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
      });
    });
    settlements.filter(V3.isAdj).forEach((s) => {
      const o = om.get(s.orderId), a = V3.adjustments([s])[0];
      if (!a || a.ads) return; // ad payments are replaced by the spending
      both(o ? o.date : a.date, s.channel).forEach((x) => {
        if (a.type === 'Refund setelah dana cair') x.returns -= a.v;
        else if (/\bfee\b|biaya/i.test(a.name)) x.platform -= a.v;
        else x.other += a.v;
      });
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
      const r = rate(w.m, w.ch);
      if (r !== null) both(w.d, w.ch).forEach((x) => { x.estN++; x.est += w.gmv * r; }); else if (w.m === ym) unknown++;
    });

    // ad spending per channel: Meta CPAS sells on Shopee; TikTok ads also bring Tokopedia sales but are one budget, so
    // they are only taken off TikTok; other ads (Meta awareness) belong to no channel and only count in the total
    const adKey = (a) => (a.channel === 'shopee' || a.channel === 'tiktok' ? a.channel : a.channel === 'meta' && /cpas/i.test(`${a.campaign} ${a.note}`) ? 'shopee' : 'other');
    const list = months.map((m) => {
      const rows = ads.filter((a) => (a.date || '').startsWith(m)), ad = { shopee: 0, tiktok: 0, tokopedia: 0, other: 0 };
      rows.forEach((a) => { ad[adKey(a)] += Number(a.spend) || 0; });
      ad.total = ad.shopee + ad.tiktok + ad.other;
      const ch = Object.fromEntries(CH.map((c) => { const x = at(m, c); return [c, { ...x, gross: x.gmv, gmv: net(x), nmv: left(x), nmva: left(x) - ad[c] }]; })), t = CH.reduce((a, c) => plus(a, at(m, c)), blank());
      return { m, ch, t, ad, gmv: net(t), nmv: left(t), nmva: left(t) - ad.total, has: new Set(rows.map(adKey)) };
    });
    const now = list[list.length - 1], prev = list.length > 1 ? list[list.length - 2] : null;
    const cur = ym === today.slice(0, 7), full = daysIn(ym);
    const lastDay = cur ? Number([...om.values()].reduce((a, o) => (o.date.startsWith(ym) && o.date > a ? o.date : a), '').slice(8, 10)) || 0 : full;
    // data usually runs until yesterday, so one missing day still counts as a whole month
    const partial = cur && lastDay < full - 1, guess = cur && lastDay >= MIN_DAYS;
    // the chosen month per day (order date), for the charts
    const days = [];
    // every day of the month is on the axis; days after today have no value yet (null)
    for (let i = 1; i <= full; i++) {
      const d = `${ym}-${String(i).padStart(2, '0')}`;
      if (d > today.slice(0, 10)) { days.push({ d, ch: Object.fromEntries(CH.map((c) => [c, { gmv: null, nmv: null, nmva: null, ad: null }])) }); continue; }
      const ad = { shopee: 0, tiktok: 0, tokopedia: 0, other: 0 };
      ads.filter((a) => (a.date || '').startsWith(d)).forEach((a) => { ad[adKey(a)] += Number(a.spend) || 0; });
      days.push({ d, ch: Object.fromEntries(CH.map((c) => { const x = dcell[`${d}|${c}`] || blank(); return [c, { gmv: net(x), nmv: left(x), nmva: left(x) - ad[c], ad: ad[c] }]; })) });
    }
    const estimate = (v) => {
      if (!guess || v <= 0) return [];
      const end = partial ? (v / lastDay) * full : v;
      return [...(partial ? [{ m: ym, v: end }] : []), { m: shift(ym, 1), v: end * GROWTH }];
    };
    // months with sales but no ad spending recorded: NMV can be too high there
    const missing = (key, chs) => list.filter((x) => chs.some((c) => x.ch[c].n) && !x.has.has(key)).map((x) => x.m);
    return { ym, months, list, days, now, prev, partial, guess, lastDay, unknown, short: cur && lastDay < full,
      noAds: { Shopee: missing('shopee', ['shopee']), TikTok: missing('tiktok', ['tiktok']) }, estimate };
  }

  const TXT = {
    id: { mon: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'], orders: 'pesanan', vs: 'dibanding', only: 'Angka', of: 'dari GMV',
      gmvS: 'Sebelum potongan fee, tanpa pesanan batal & retur', nmvS: 'GMV setelah semua fee (tanpa iklan)', nmvaS: 'NMV dikurangi spending iklan', nmva: 'NMV setelah iklan', adsDay: 'Spending iklan per tanggal', day: 'tgl', all: 'Pesanan dihitung', cancelled: 'Batal (tidak dihitung)', returns: 'Retur & refund (tidak dihitung)',
      dCancel: 'Pesanan batal', dReturn: 'Retur & refund', platform: 'Fee platform & transaksi', shipping: 'Ongkir', affiliate: 'Fee affiliate', subsidy: 'Subsidi', est: (n) => `Perkiraan fee (${n} belum cair)`, other: 'Penyesuaian lain', ads: 'Spending iklan', shared: 'Gabung di TikTok', total: 'Total 3 channel', avg: (n) => `Rata-rata per hari · ${n} hari`, share: 'Porsi GMV', otherAds: (v) => `Total NMV setelah iklan juga dipotong ${v} untuk iklan Meta awareness yang tidak terkait satu channel.`,
      note: 'Grafik dalam juta rupiah (jt) per tanggal pesanan di bulan yang dipilih. GMV = harga setelah diskon seller, tanpa pesanan batal dan retur & refund, sebelum potongan fee. NMV = GMV − semua fee + subsidi ± penyesuaian (tanpa iklan). NMV setelah iklan = NMV − spending iklan. Iklan memakai spending asli, bukan potongan iklan dari dana yang cair, supaya tidak dobel. Meta CPAS masuk Shopee. Iklan TikTok dipakai bersama Tokopedia dan hanya dipotong di TikTok, jadi NMV setelah iklan TikTok lebih rendah dan Tokopedia tidak dipotong iklan.',
      estNote: (n) => `Fee ${n} pesanan yang belum cair memakai persentase fee pesanan yang sudah cair. Pesanan itu masih bisa batal atau diretur.`, unknown: (n) => `Fee ${n} pesanan belum bisa dihitung, jadi NMV masih terlalu tinggi.`,
      noAds: (c, m) => `Data iklan ${c} tidak ada untuk ${m}, jadi NMV setelah iklan bulan itu bisa terlalu tinggi.`,
      dash: (p, d) => `Garis putus-putus (*) = perkiraan${p ? `: bulan ini dari rata-rata harian sampai tanggal ${d},` : ':'} bulan depan +10%.`, early: (d) => `Data pesanan bulan ini baru sampai tanggal ${d}.` },
    en: { mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], orders: 'orders', vs: 'vs', only: 'Numbers for', of: 'of GMV',
      gmvS: 'Before fees, without cancelled & returned orders', nmvS: 'GMV after all fees (no ads)', nmvaS: 'NMV minus ads spending', nmva: 'NMV after ads', adsDay: 'Ads spending per day', day: 'day', all: 'Orders counted', cancelled: 'Cancelled (not counted)', returns: 'Returns (not counted)',
      dCancel: 'Cancelled orders', dReturn: 'Returns & refunds', platform: 'Platform & transaction fees', shipping: 'Shipping', affiliate: 'Affiliate fees', subsidy: 'Subsidy', est: (n) => `Estimated fees (${n} unpaid)`, other: 'Other adjustments', ads: 'Ads spending', shared: 'Included in TikTok', total: 'Total of 3 channels', avg: (n) => `Average per day · ${n} days`, share: 'Share of GMV', otherAds: (v) => `Total NMV after ads also includes ${v} of Meta awareness ads that are not linked to one channel.`,
      note: 'Charts are in million rupiah (jt) by order day of the chosen month. GMV = price after seller discount, without cancelled orders and returns & refunds, before fees. NMV = GMV − all fees + subsidy ± adjustments (no ads). NMV after ads = NMV − ads spending. Ads use the real spending, not ad money taken from payouts, so ads are not deducted twice. Meta CPAS is part of Shopee. TikTok ads are shared with Tokopedia but only deducted from TikTok, so TikTok NMV after ads is lower and Tokopedia has no ads deducted.',
      estNote: (n) => `Fees of ${n} unpaid orders use the fee rate of paid orders. These orders can still be cancelled or returned.`, unknown: (n) => `The fees of ${n} orders are not known yet, so NMV is still too high.`,
      noAds: (c, m) => `There is no ${c} ads data for ${m}, so NMV after ads can be too high in those months.`,
      dash: (p, d) => `Dashed line (*) = estimate${p ? `: this month uses the daily average up to day ${d},` : ':'} next month +10%.`, early: (d) => `Order data for this month only runs up to day ${d}.` },
  };
  const NAME = { shopee: 'Shopee', tiktok: 'TikTok Shop', tokopedia: 'Tokopedia' };
  const jt = (v) => { const s = (v / 1e6).toFixed(1); return s === '-0.0' ? '0.0' : s; };
  const rpJt = (v) => (jt(v).startsWith('-') ? `−Rp ${jt(v).slice(1)}jt` : `Rp ${jt(v)}jt`);

  // one point per day of the chosen month; a value on every day
  function chart(title, pts, t, en, bars) {
    const W = 380, H = 160, L = 18, R = 18, top = 30, base = 128, n = pts.length;
    if (!n) return '';
    // days without a value yet (after today) keep their place on the axis but get no line, bar or number
    const has = pts.map((p, i) => [p, i]).filter(([p]) => p.v !== null && p.v !== undefined), vals = pts.map((p) => p.v || 0), max = Math.max(1, ...vals), min = Math.min(0, ...vals);
    const px = (i) => (n < 2 ? W / 2 : L + (i * (W - L - R)) / (n - 1)), py = (v) => base - ((v - min) / (max - min)) * (base - top);
    const day = (p) => Number(p.d.slice(8, 10)), bw = Math.max(2, Math.min(14, ((W - L - R) / n) * 0.6));
    // a number on every day; with many days the font is smaller and the numbers alternate in height so they do not touch
    const show = has.map(([, i]) => i), dense = n > 12, dy = (i) => (dense ? (i % 2 ? 6 : 15) : 9);
    const body = bars
      ? has.map(([p, i]) => `<rect x="${(px(i) - bw / 2).toFixed(1)}" y="${Math.min(py(p.v), py(0)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.abs(py(0) - py(p.v)).toFixed(1)}" class="ct-bar"/>`).join('')
      : `<polyline points="${has.map(([p, i]) => `${px(i).toFixed(1)},${py(p.v).toFixed(1)}`).join(' ')}" class="ct-line"/>${has.map(([p, i]) => `<circle cx="${px(i).toFixed(1)}" cy="${py(p.v).toFixed(1)}" r="2.6" class="ct-dot"/>`).join('')}`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}, ${en ? 'million rupiah per day' : 'juta rupiah per tanggal'}: ${has.map(([p]) => `${day(p)}: ${jt(p.v)}`).join(', ')}">
      <line x1="4" x2="${W - 4}" y1="${py(0).toFixed(1)}" y2="${py(0).toFixed(1)}" class="ct-axis"/>${body}
      ${has.map(([p, i]) => { const w = n < 2 ? W : (W - L - R) / (n - 1), tip = `${day(p)} ${t.mon[Number(p.d.slice(5, 7)) - 1]}: ${p.v < 0 ? '−' : ''}Rp ${Math.abs(Math.round(p.v)).toLocaleString(en ? 'en-US' : 'id-ID')}`; return `<rect x="${(px(i) - w / 2).toFixed(1)}" y="0" width="${w.toFixed(1)}" height="${H}" class="ct-hit" data-tip="${tip}"><title>${tip}</title></rect>`; }).join('')}
      ${show.map((i) => `<text x="${px(i).toFixed(1)}" y="${(Math.min(py(vals[i]), py(0)) - dy(i)).toFixed(1)}" text-anchor="middle" class="ct-v${dense ? ' ct-s' : ''}" data-idr="${vals[i]}">${jt(vals[i])}</text>`).join('')}
      ${pts.map((p, i) => (i === 0 || i === n - 1 || (day(p) % 5 === 0 && n - 1 - i > 1) ? `<text x="${px(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" class="ct-m">${day(p)}</text>` : '')).join('')}</svg>`;
  }

  function html(M, lang, solid = '') {
    const t = TXT[lang], en = lang === 'en', { now, prev, ym } = M, x = now.t;
    const mon = (m) => t.mon[Number(m.slice(5)) - 1], num = (v) => Math.round(v).toLocaleString(en ? 'en-US' : 'id-ID');
    // a running month is not compared with a whole month
    const diff = (a, b) => (b > 0 && a > 0 && !M.partial ? ` · ${a >= b ? '+' : '−'}${Math.abs(Math.round((a / b - 1) * 100))}% ${t.vs} ${mon(prev.m)}` : '');
    const row = ([k, v, cls]) => `<div${cls ? ` class="${cls}"` : ''}><dt>${k}</dt><dd>${v}</dd></div>`;
    const card = (c, k, info, rows) => `<section class="ct-card ${solid}"><h3>${NAME[c]}</h3><b class="ct-total">${rpJt(now.ch[c][k])}</b><p class="ct-sub">${mon(ym)} ${ym.slice(0, 4)} · ${info}${prev ? diff(now.ch[c][k], prev.ch[c][k]) : ''}</p>
      ${chart(`${NAME[c]} ${k === 'nmva' ? t.nmva : k.toUpperCase()}`, M.days.map((p) => ({ d: p.d, v: p.ch[c][k] })), t, en)}${k === 'nmva' && c !== 'tokopedia' ? `<p class="ct-only">${t.adsDay}</p>${chart(`${NAME[c]} ${t.ads}`, M.days.map((p) => ({ d: p.d, v: p.ch[c].ad })), t, en, true)}` : ''}<p class="ct-only">${t.only} ${mon(ym)} ${ym.slice(0, 4)}</p><dl>${rows.map(row).join('')}</dl></section>`;
    const gmvCard = (c) => { const y = now.ch[c]; return card(c, 'gmv', `${num(y.n - y.cancelledN)} ${t.orders}`, [[t.all, num(y.n - y.cancelledN)], [t.cancelled, `${rpJt(y.cancelled)} · ${num(y.cancelledN)}`], [t.returns, rpJt(y.returns)], [t.share, now.gmv ? `${((y.gmv / now.gmv) * 100).toFixed(1)}%` : '–']]); };
    // the same rows in all three cards, so they line up
    const nmvCard = (c) => {
      const y = now.ch[c], some = (k) => CH.some((z) => Math.abs(now.ch[z][k]) >= 1);
      return card(c, 'nmv', y.gmv ? `${((y.nmv / y.gmv) * 100).toFixed(1)}% ${t.of}` : '–', [['GMV', rpJt(y.gmv)], [t.platform, rpJt(-y.platform)], [t.shipping, rpJt(-y.shipping)], [t.affiliate, rpJt(-y.affiliate)],
        ...(some('subsidy') ? [[t.subsidy, `${y.subsidy > 0 ? '+' : ''}${rpJt(y.subsidy)}`]] : []), ...(some('estN') ? [[t.est(num(y.estN)), rpJt(-y.est)]] : []), ...(some('other') ? [[t.other, `${y.other > 0 ? '+' : ''}${rpJt(y.other)}`]] : []),
        ['NMV', rpJt(y.nmv), 'sum']]);
    };
    const nmvaCard = (c) => {
      const y = now.ch[c];
      return card(c, 'nmva', y.gmv ? `${((y.nmva / y.gmv) * 100).toFixed(1)}% ${t.of}` : '–', [['NMV', rpJt(y.nmv)], [t.ads, c === 'tokopedia' ? t.shared : now.has.has(c) ? rpJt(-now.ad[c]) : '–'], [t.nmva, rpJt(y.nmva), 'sum']]);
    };
    // days of the month so far (the whole month once it is over), for the average per day
    const nDays = M.days.filter((d) => d.ch.shopee.gmv !== null).length;
    const part = (no, k, title, sub, cards) => `<div class="ct-part ct-${k}"><div class="ct-title"><i>${no}</i><div><strong>${title}</strong><span>${sub}</span></div><p><span>${t.total} · ${mon(ym)} ${ym.slice(0, 4)}</span><b>${rpJt(now[k])}</b></p><p class="ct-avg"><span>${t.avg(nDays)}</span><b>${nDays ? rpJt(now[k] / nDays) : '–'}</b></p></div><div class="ct-grid">${cards.join('')}</div></div>`;
    const notes = [t.note, now.ad.other ? t.otherAds(rpJt(now.ad.other)) : '', x.estN ? t.estNote(num(x.estN)) : '', M.unknown ? t.unknown(num(M.unknown)) : '', ...Object.entries(M.noAds).filter(([, m]) => m.length).map(([c, m]) => t.noAds(c, m.map(mon).join(', '))),
      M.short ? t.early(M.lastDay) : ''];
    return `${part(1, 'gmv', 'GMV', t.gmvS, CH.map(gmvCard))}${part(2, 'nmv', 'NMV', t.nmvS, CH.map(nmvCard))}${part(3, 'nmva', t.nmva, t.nmvaS, CH.map(nmvaCard))}<p class="ct-note">${notes.filter(Boolean).join(' ')}</p>`;
  }

  const period = (M, lang) => { const f = (m) => `${TXT[lang].mon[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`; return M.months[0] === M.ym ? f(M.ym) : `${f(M.months[0])} – ${f(M.ym)}`; };
  // hover tooltip for the day columns (screen only; the <title> is the fallback)
  if (typeof document !== 'undefined' && !root.__ctTip) {
    root.__ctTip = true;
    let tip;
    document.addEventListener('mouseover', (e) => {
      const h = e.target.closest && e.target.closest('.ct-hit');
      document.querySelectorAll('.ct-hit.on').forEach((x) => x !== h && x.classList.remove('on'));
      if (!h) { if (tip) tip.hidden = true; return; }
      h.classList.add('on');
      if (!tip) { tip = document.createElement('div'); tip.className = 'ct-tip'; document.body.appendChild(tip); }
      tip.textContent = h.dataset.tip; tip.hidden = false;
      const r = h.getBoundingClientRect();
      tip.style.left = `${Math.min(innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2))}px`;
      tip.style.top = `${Math.max(8, r.top - tip.offsetHeight - 6)}px`;
    });
  }

  const api = { model, html, period };
  if (typeof module !== 'undefined') module.exports = api; else root.ChannelTrend = api;
})(typeof window !== 'undefined' ? window : globalThis);
