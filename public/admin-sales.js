// BALLOP admin: Sales summary from the income data (payout release date), with the rules of admin-v3.js:
// GMV − total fee = revenue. Ad costs taken from an order count as fee; adjustments are left out (see Income data).
(() => {
  const B = window.Biz, V3 = window.SalesV3;
  const { num, money, pct, SALES_CH } = B;
  const st = { range: 'mtd', from: '', to: '' };
  const SECTIONS = [
    { title: 'Gabungan', sub: 'Shopee + TikTok Shop + Tokopedia', color: 'var(--ink)', ch: ['shopee', 'tiktok', 'tokopedia'] },
    { title: 'Shopee', sub: '', color: SALES_CH.shopee.color, ch: ['shopee'] },
    { title: 'TikTok Shop', sub: 'termasuk Tokopedia (satu Seller Centre)', color: SALES_CH.tiktok.color, ch: ['tiktok', 'tokopedia'] },
  ];
  const card = (label, value, sub, cls = '') => `<div class="sum-card solid ${cls}"><div class="k-label">${label}</div><div class="k-value">${value}</div><div class="k-sub">${sub}</div></div>`;

  function section(c, all) {
    const t = V3.total(all.filter((r) => c.ch.includes(r.ch)));
    const fee = t.gmv - t.income, share = (x) => (t.gmv > 0 ? pct(x / t.gmv) : '–');
    return `<section class="panel solid sl-sec" style="--sl:${c.color}">
      <div class="panel-head"><h2>${c.title}</h2><span class="muted small">${c.sub ? `${c.sub} · ` : ''}${num(t.n)} pesanan cair</span></div>
      <div class="sl-row">
        ${card('GMV', money(t.gmv), 'harga setelah diskon − refund')}
        <span class="sl-op">−</span>
        ${card('Fee total', money(fee), `${share(fee)} dari GMV`, 'neg')}
        <span class="sl-op">=</span>
        ${card('Revenue', money(t.income), `settlement · ${share(t.income)} dari GMV`, 'hero')}
      </div></section>`;
  }

  function render() {
    const v = document.querySelector('#view-salesum');
    const r = B.periodOf(st), whole = st.range === 'all';
    const rows = V3.incomes(B.data.settlements, V3.orders(B.data.orders), window.MarketImport.feeGroup, whole ? '' : r.from, whole ? '' : r.to);
    v.innerHTML = `
      <header class="bar"><div><h1>Sales</h1><p class="muted">Ringkasan dana cair, termasuk carry over. Tanggal = tanggal dana dilepaskan.</p></div></header>
      <div style="margin-top:16px">${B.rangeBar(st)}</div>
      ${SECTIONS.map((c) => section(c, rows)).join('')}
      <p class="muted small">Fee total = Platform Fee + Ongkir + Affiliate − Subsidi. Potongan iklan per pesanan masuk Platform Fee. Penyesuaian tidak dihitung, lihat Income data.</p>`;
    B.bindRangeBar(v, st, render);
  }
  B.registerView('salesum', render);
})();
