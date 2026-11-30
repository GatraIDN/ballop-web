// BALLOP admin: Sales summary from the income data (payout release date): GMV − total fee = revenue.
// Money taken from the balance for ads is left out everywhere; it gets its own section later.
(() => {
  // Shopee auto top-up of the ad balance, TikTok GMV payment / GMV Max ads
  const ADS = /^Biaya Isi Saldo Otomatis|^GMV payment for TikTok Ads$|^Pembayaran GMV untuk Iklan TikTok$|^GMV Max ad fee$/i;
  const LATE_REFUND = /setelah Dana Dilepaskan/i; // Shopee refund after the payout, booked as an adjustment

  // GMV = price after discount − refunds; revenue = settlement without ad deductions; fee = everything in between
  function salesSummary(rows, feeGroup) {
    const t = { price: 0, refund: 0, ads: 0, payout: 0, orders: 0 };
    rows.forEach((s) => {
      const adj = s.type === 'Penyesuaian', detail = Object.entries(s.detail || {});
      t.payout += s.payout || 0;
      if (!adj) { t.price += s.productPrice || 0; t.orders++; }
      detail.forEach(([k, v]) => {
        if (ADS.test(k)) t.ads -= v;
        else if (adj ? LATE_REFUND.test(k) : feeGroup(k) === 'Pengembalian dana') t.refund -= v;
      });
      if (!detail.length && !adj) t.refund += Math.abs(s.refund || 0); // rows without the column breakdown
    });
    t.gmv = t.price - t.refund;
    t.revenue = t.payout + t.ads;
    t.fee = t.gmv - t.revenue;
    return t;
  }
  if (typeof module !== 'undefined') { module.exports = { salesSummary }; return; }

  const B = window.Biz;
  const { num, money, pct, SALES_CH } = B;
  const st = { range: 'mtd', from: '', to: '' };
  const SECTIONS = [
    { title: 'Gabungan', sub: 'Shopee + TikTok Shop + Tokopedia', color: 'var(--ink)', ch: ['shopee', 'tiktok', 'tokopedia'] },
    { title: 'Shopee', sub: '', color: SALES_CH.shopee.color, ch: ['shopee'] },
    { title: 'TikTok Shop', sub: 'termasuk Tokopedia (satu Seller Centre)', color: SALES_CH.tiktok.color, ch: ['tiktok', 'tokopedia'] },
  ];
  const card = (label, value, sub, cls = '') => `<div class="sum-card solid ${cls}"><div class="k-label">${label}</div><div class="k-value">${value}</div><div class="k-sub">${sub}</div></div>`;

  function section(c, rows) {
    const t = salesSummary(rows.filter((s) => c.ch.includes(s.channel)), window.MarketImport.feeGroup);
    const share = (x) => (t.gmv > 0 ? pct(x / t.gmv) : '–');
    return `<section class="panel solid sl-sec" style="--sl:${c.color}">
      <div class="panel-head"><h2>${c.title}</h2><span class="muted small">${c.sub ? `${c.sub} · ` : ''}${num(t.orders)} pesanan cair</span></div>
      <div class="sl-row">
        ${card('GMV', money(t.gmv), `harga setelah diskon${t.refund ? ` ${money(t.price)} − refund ${money(t.refund)}` : ''}`)}
        <span class="sl-op">−</span>
        ${card('Fee total', money(t.fee), `${share(t.fee)} dari GMV`, 'neg')}
        <span class="sl-op">=</span>
        ${card('Revenue', money(t.revenue), `settlement · ${share(t.revenue)} dari GMV`, 'hero')}
      </div></section>`;
  }

  function render() {
    const v = document.querySelector('#view-salesum');
    const r = B.periodOf(st);
    const rows = B.data.settlements.filter((s) => { const d = s.releaseDate || s.date || ''; return st.range === 'all' || (d >= r.from && d <= r.to); });
    v.innerHTML = `
      <header class="bar"><div><h1>Sales</h1><p class="muted">Ringkasan dari Income data. Tanggal = tanggal dana dilepaskan. Potongan saldo untuk iklan Shopee & TikTok tidak dihitung di sini.</p></div></header>
      <div style="margin-top:16px">${B.rangeBar(st)}</div>
      ${SECTIONS.map((c) => section(c, rows)).join('')}
      <p class="muted small">GMV = harga produk setelah diskon − refund. Fee total = semua fee marketplace, komisi affiliate, voucher & subsidi, ongkir, pajak, dan penyesuaian non-iklan. Revenue = dana yang cair, sebelum dipotong iklan.</p>`;
    B.bindRangeBar(v, st, render);
  }
  B.registerView('salesum', render);
})();
