// Sales report rules, the same as the "Sales Ballop – Rapi v3" workbook. Used by Ringkasan, Sales and Income. No DOM here.
//   Income = GMV − Platform Fee − Ongkir − Affiliate + Subsidi  (= the payout of the order)
//   GMV on an income row = price after the seller's discount − refund. Ad costs taken from one order are part of Platform Fee.
//   Adjustments (balance deductions for ads, refunds after payout, …) are never part of Income; they are listed on their own.
(function (root) {
  const CH = [['shopee', 'Shopee'], ['tiktok', 'Tiktok'], ['tokopedia', 'Tokopedia']];
  const KEYS = CH.map((c) => c[0]);
  const isAdj = (s) => s.type === 'Penyesuaian';
  const paidOn = (s) => s.releaseDate || s.date || '';
  const AFF = /affiliate|afiliasi|komisi ams/i;
  const SUBSIDY = /^Diskon Produk dari Shopee$|Horizon\+|Horison\+/i;
  const SHIP_HORIZON = /shipping|delivery|pengiriman/i; // the Horizon+ shipping line is shipping, not subsidy
  const ADS = /Isi Saldo Otomatis|GMV Max|GMV payment for TikTok Ads|Pembayaran GMV untuk Iklan TikTok/i;

  const LATE = /setelah Dana Dilepaskan/i; // refund taken from the balance after the order was paid out

  // which of the v3 columns one line of the income export belongs to
  function part(key, feeGroup) {
    const g = feeGroup(key);
    if (g === 'Pengembalian dana') return 'refund'; // already taken off GMV
    if (g === 'Biaya pengiriman') return 'ongkir';
    if (AFF.test(key)) return 'affiliate';
    if (SUBSIDY.test(key) && !SHIP_HORIZON.test(key)) return 'subsidi';
    return 'platform';
  }
  // older rows only have the summed fields
  function lines(s) {
    if (s.detail && Object.keys(s.detail).length) return s.detail;
    const d = {}, put = (k, v) => { if (v) d[k] = v; }, abs = (v) => Math.abs(v || 0);
    put('Biaya admin / komisi platform', -abs(s.adminFee));
    put('Biaya layanan', -abs(s.serviceFee));
    put('Komisi afiliasi', -abs(s.affiliateFee));
    put('Ongkir (netto)', s.shipping || 0);
    put('Pengembalian dana ke pembeli', -abs(s.refund));
    return d;
  }
  // one income row -> the v3 columns. `list` = [{key, part, v}] with v as in the export (− = deducted)
  function income(s, feeGroup) {
    const r = { gmv: 0, platform: 0, ongkir: 0, affiliate: 0, subsidi: 0, income: s.payout || 0, refund: Math.abs(s.refund || 0), ads: 0, list: [] };
    Object.entries(lines(s)).forEach(([key, v]) => {
      const p = part(key, feeGroup);
      r.list.push({ key, part: p, v, ads: p === 'platform' && ADS.test(key) });
      if (p === 'ongkir' || p === 'affiliate') r[p] -= v;
      else if (p === 'subsidi') r.subsidi += v;
      if (p === 'platform' && ADS.test(key)) r.ads -= v;
    });
    if (!r.refund) r.refund = r.list.filter((x) => x.part === 'refund').reduce((a, x) => a + Math.abs(x.v), 0);
    r.gmv = (s.productPrice || 0) - r.refund;
    // Platform Fee is whatever is left between GMV and the payout, so every row adds up to what was received
    r.platform = r.gmv - r.ongkir - r.affiliate + r.subsidi - r.income;
    const known = -r.list.filter((x) => x.part === 'platform').reduce((a, x) => a + x.v, 0);
    r.other = r.platform - known; // not explained by a column of the export
    if (Math.abs(r.other) >= 1) r.list.push({ key: 'Potongan lain (tidak dirinci di file)', part: 'platform', v: -r.other, ads: false });
    return r;
  }

  const FIELDS = ['qty', 'gmv', 'platform', 'ongkir', 'affiliate', 'subsidi', 'income'];
  const total = (rows) => { const t = { n: rows.length }; FIELDS.forEach((k) => { t[k] = rows.reduce((a, r) => a + (r[k] || 0), 0); }); return t; };
  const byCh = (rows, fn) => Object.fromEntries(KEYS.map((k) => [k, fn(rows.filter((r) => r.ch === k))]));

  // one row per order number
  function orders(list) {
    const m = new Map();
    list.filter((o) => KEYS.includes(o.channel)).forEach((o) => {
      const x = m.get(o.orderId) || { id: o.orderId, ch: o.channel, date: o.date, names: [], qty: 0, gmv: 0, states: [], back: false, key: o.key };
      x.names.push(o.productName); x.qty += o.qty || 0; x.gmv += o.net || 0; x.states.push(o.state);
      if (o.state === 'returned' || o.returnedQty > 0) x.back = true;
      if (o.date < x.date) x.date = o.date;
      m.set(o.orderId, x);
    });
    m.forEach((x) => {
      x.cancelled = x.states.every((s) => s === 'cancelled');
      x.product = [...new Set(x.names)].join(', ');
      x.state = x.cancelled ? 'Batal' : x.back ? 'Retur' : x.states.includes('pending') ? 'Diproses / dikirim' : 'Selesai';
    });
    return m;
  }

  // income rows released between from and to (either may be empty), with their order
  function incomes(settlements, om, feeGroup, from, to) {
    const late = new Set(settlements.filter((s) => isAdj(s) && LATE.test(Object.keys(s.detail || {})[0] || s.note || '')).map((s) => s.orderId));
    return settlements.filter((s) => KEYS.includes(s.channel) && !isAdj(s) && (!from || paidOn(s) >= from) && (!to || paidOn(s) <= to)).map((s) => {
      const o = om.get(s.orderId), r = income(s, feeGroup);
      return { ...r, id: s.orderId, ch: s.channel, key: s.key, date: s.date || (o && o.date) || '', paid: paidOn(s), status: 'Sudah Masuk', qty: o ? o.qty : 0, product: o ? o.product : (s.items || []).map((x) => x.name).join(', '), back: r.refund > 0 || late.has(s.orderId) };
    }).sort((a, b) => a.date.localeCompare(b.date) || a.paid.localeCompare(b.paid));
  }
  function adjustments(settlements, from, to) {
    return settlements.filter((s) => KEYS.includes(s.channel) && isAdj(s) && (!from || paidOn(s) >= from) && (!to || paidOn(s) <= to)).map((s) => {
      const name = Object.keys(s.detail || {})[0] || s.note || 'Penyesuaian';
      const late = LATE.test(name), ads = ADS.test(name);
      return { ch: s.channel, key: s.key, date: paidOn(s), id: /^[\w-]{6,}$/.test(s.orderId || '') ? s.orderId : String(s.key || '').split(':')[1] || '', name, ads, v: s.payout || 0,
        type: ads ? `Pembayaran iklan ${s.channel === 'shopee' ? 'Shopee' : 'TikTok'}` : late ? 'Refund setelah dana cair' : 'Penyesuaian lain',
        why: ads ? 'Biaya iklan dipotong otomatis dari saldo, bukan potongan satu pesanan' : late ? 'Dana dikembalikan ke pembeli setelah pesanan cair, dipotong dari saldo' : name };
    }).sort((a, b) => a.date.localeCompare(b.date));
  }

  // the whole workbook for one month ("2026-11")
  function month(ym, orderRows, settlements, feeGroup) {
    const [y, m] = ym.split('-').map(Number);
    return { ym, ...range(`${ym}-01`, `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`, orderRows, settlements, feeGroup) };
  }
  // the same rules for any period: "carry over" = ordered before it, paid out in it
  function range(from, to, orderRows, settlements, feeGroup) {
    const om = orders(orderRows);
    const paid = new Map(); // order -> first payout date, over all months
    settlements.forEach((s) => { if (!isAdj(s) && paidOn(s) && (!paid.has(s.orderId) || paidOn(s) < paid.get(s.orderId))) paid.set(s.orderId, paidOn(s)); });
    const inc = incomes(settlements, om, feeGroup, from, to);
    const sales = inc.filter((r) => !r.date || r.date >= from), carryOver = inc.filter((r) => r.date && r.date < from);
    const all = [...om.values()].filter((o) => o.date >= from && o.date <= to).sort((a, b) => a.date.localeCompare(b.date));
    const gmv = all.filter((o) => !o.cancelled).map((o) => ({ ...o, paid: paid.get(o.id) || '', status: paid.has(o.id) ? 'Sudah Masuk' : 'Belum Masuk' }));
    const cancelled = all.filter((o) => o.cancelled);
    const carryOut = gmv.filter((o) => !o.paid || o.paid > to);
    return { from, to, sales, carryOver, carryOut, gmv, cancelled, returned: gmv.filter((o) => o.back), income: inc, adjust: adjustments(settlements, from, to) };
  }

  const api = { CH, KEYS, isAdj, paidOn, part, income, total, byCh, orders, incomes, adjustments, month, range };
  if (typeof module !== 'undefined') module.exports = api; else root.SalesV3 = api;
})(typeof window !== 'undefined' ? window : globalThis);
