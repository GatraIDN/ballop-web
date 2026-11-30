// BALLOP ERP: every formula in one place, shared by the page and the tests. No DOM, no storage.
(function (root) {
  const n = (v) => Number(v) || 0;
  // text -> number, NaN when it is not clearly a number. "98,000" and "98.000" are 98000 unless `dec` is set.
  function parseAmount(v, dec) {
    if (typeof v === 'number') return v;
    let s = String(v ?? '').trim().replace(/[−–]/g, '-').replace(/rp\.?|\s/gi, '');
    if (s === '' || s === '-') return 0;
    const neg = /^\(.*\)$/.test(s);
    if (neg) s = `-${s.slice(1, -1)}`;
    if (!/^-?\d[\d.,]*$/.test(s)) return NaN;
    if (/[.]/.test(s) && /,/.test(s)) {
      const d = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',', th = d === '.' ? ',' : '.';
      const [a, b, more] = s.split(d);
      if (more !== undefined || !/^-?\d{1,3}$/.test(a.split(th)[0]) || a.split(th).slice(1).some((x) => x.length !== 3)) return NaN;
      return Number(`${a.split(th).join('')}.${b}`);
    }
    if (!dec && /^-?\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ''));
    return Number(s.replace(',', '.'));
  }
  // same rule as HQ: 0 = out of stock, up to the safety stock = low
  const stockState = (q, safe) => (q < 0 ? 'Minus' : q === 0 ? 'Habis' : q <= n(safe) ? 'Stok Menipis' : 'Normal');
  const inRange = (d, f, t) => (!f || d >= f) && (!t || d <= t);
  const addDays = (d, k) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
  const orderKey = (r) => `${r.channel}|${r.orderId}`;

  // one order line: gross before refund, refund, net GMV. Cancelled = 0.
  function sale(r) {
    if (r.status === 'Batal') return { gross: 0, refund: 0, gmv: 0, qty: 0, shipping: 0 };
    if (r.type === 'Komisi Live') { const g = Math.round(n(r.liveGmv) * n(r.pct) / 100); return { gross: g, refund: 0, gmv: g, qty: 0, shipping: 0 }; }
    const gross = n(r.qty) * n(r.price);
    const refund = n(r.refund) * n(r.price);
    return { gross, refund, gmv: gross - refund, qty: n(r.qty) - n(r.refund), shipping: n(r.shipping) };
  }
  // GMV - MP fee = revenue settle. Adjustments (ads, compensation) stay out of revenue.
  const income = (r) => (r.kind === 'Penyesuaian' ? { gmv: 0, fee: 0, revenue: 0, adjust: n(r.amount) } : { gmv: n(r.gmv), fee: n(r.fee), revenue: n(r.gmv) - n(r.fee), adjust: 0 });

  // stock per sku and warehouse; `date` gives the stock at the end of that day
  const stockKey = (sku, wh) => `${sku}|${wh}`;
  function stock(db, date) {
    const m = new Map();
    const add = (sku, wh, q) => { const k = stockKey(sku, wh); m.set(k, (m.get(k) || 0) + q); };
    db.moves.forEach((r) => {
      if (r.status !== 'Disetujui' || (date && r.date > date)) return;
      if (r.type === 'Mutasi') { add(r.sku, r.wh, -r.qty); add(r.sku, r.toWh, r.qty); } else add(r.sku, r.wh, r.qty);
    });
    db.sales.forEach((r) => {
      if (!r.deduct || r.status === 'Batal' || r.type === 'Komisi Live' || (date && r.date > date)) return;
      add(r.sku, r.wh, -(n(r.qty) - (r.restock ? n(r.refund) : 0)));
    });
    return m;
  }
  // every movement, newest first, for the history tab
  function history(db) {
    const out = [];
    db.moves.forEach((r) => {
      const base = { date: r.date, at: r.at, sku: r.sku, ref: [r.lot, r.reason, r.note].filter(Boolean).join(' · '), by: r.by, status: r.status, src: r };
      if (r.type === 'Mutasi') { out.push({ ...base, type: 'Mutasi keluar', wh: r.wh, qty: -r.qty }, { ...base, type: 'Mutasi masuk', wh: r.toWh, qty: r.qty }); } else out.push({ ...base, type: r.type, wh: r.wh, qty: r.qty });
    });
    db.sales.forEach((r) => {
      if (!r.deduct || r.status === 'Batal' || r.type === 'Komisi Live') return;
      out.push({ date: r.date, at: r.at, sku: r.sku, wh: r.wh, type: 'Penjualan', qty: -(r.qty - (r.restock ? r.refund : 0)), ref: `${r.channel} ${r.orderId}`, by: r.by, status: 'Disetujui' });
    });
    return out.sort((a, b) => b.date.localeCompare(a.date) || String(b.at).localeCompare(String(a.at)));
  }

  function banks(db, date) {
    return db.banks.map((b) => {
      const ok = (d) => (!b.openDate || d >= b.openDate) && (!date || d <= date);
      const into = db.deposits.filter((x) => x.bank === b.name && ok(x.date)).reduce((s, x) => s + n(x.amount), 0);
      const out = db.expenses.filter((x) => x.bank === b.name && x.status === 'Lunas' && ok(x.payDate)).reduce((s, x) => s + n(x.amount), 0);
      // before its opening date an account has no balance yet
      const opening = !date || !b.openDate || b.openDate <= date ? n(b.opening) : 0;
      return { name: b.name, opening, into, out, balance: opening + into - out };
    });
  }

  // one row per order: what was ordered, what was paid out, what is still open
  function orders(db) {
    const m = new Map();
    const get = (r) => {
      const k = r.orderId ? orderKey(r) : `row|${r.id}`;
      if (!m.has(k)) m.set(k, { k, orderId: r.orderId, channel: r.channel, date: '', lines: [], gmvOrder: 0, gross: 0, refund: 0, qty: 0, cancelled: false, paid: false, payDate: '', gmv: 0, fee: 0, revenue: 0 });
      return m.get(k);
    };
    db.sales.forEach((r) => {
      const o = get(r), s = sale(r);
      o.lines.push(r); o.date = o.date && o.date < r.date ? o.date : r.date;
      o.gross += s.gross; o.refund += s.refund; o.gmvOrder += s.gmv + s.shipping; o.qty += s.qty;
    });
    db.incomes.forEach((r) => {
      if (r.kind === 'Penyesuaian') return;
      const o = get(r), s = income(r);
      o.paid = true; o.date = o.date || r.orderDate; o.payDate = o.payDate > r.date ? o.payDate : r.date;
      o.gmv += s.gmv; o.fee += s.fee; o.revenue += s.revenue;
    });
    const ch = new Map(db.channels.map((c) => [c.name, c]));
    m.forEach((o) => {
      o.cancelled = o.lines.length > 0 && o.lines.every((l) => l.status === 'Batal');
      const c = ch.get(o.channel) || {};
      o.open = !o.paid && !o.cancelled && o.gmvOrder > 0;
      o.estFee = o.open ? Math.round(o.gmvOrder * n(c.feePct) / 100) : 0;
      o.estDate = o.lines.map((l) => l.estDate || '').sort().pop() || (o.date ? addDays(o.date, n(c.days)) : '');
    });
    return [...m.values()].sort((a, b) => b.date.localeCompare(a.date));
  }

  function summary(db, from, to, today) {
    const prod = new Map(db.products.map((p) => [p.sku, p]));
    const ch = {};
    const C = (name) => (ch[name] = ch[name] || { name, orders: 0, qty: 0, gmvOrder: 0, gmv: 0, fee: 0, revenue: 0, adjust: 0 });
    const t = { gross: 0, refund: 0, gmvOrder: 0, shipping: 0, live: 0, salesCogs: 0, salesCogsMissing: 0, orders: 0, qty: 0, cancelled: 0, gmv: 0, fee: 0, revenue: 0, adjust: 0, carryIn: 0, cogs: 0, cogsMissing: 0, unlinked: 0 };
    const seen = new Set();
    const dead = new Set();
    db.sales.forEach((r) => {
      if (!inRange(r.date, from, to)) return;
      const k = r.orderId ? orderKey(r) : r.id;
      if (r.status === 'Batal') { dead.add(k); return; }
      const s = sale(r), c = C(r.channel);
      t.gross += s.gross; t.refund += s.refund; t.gmvOrder += s.gmv; t.shipping += s.shipping; t.qty += r.type === 'Komisi Live' ? 0 : n(r.qty);
      c.gmvOrder += s.gmv + s.shipping; c.qty += s.qty;
      if (r.type === 'Komisi Live') t.live += s.gmv;
      else {
        const p = prod.get(r.sku), q = n(r.qty) - (r.restock || !r.deduct ? n(r.refund) : 0);
        if (q && (!p || p.hpp === null || p.hpp === undefined)) t.salesCogsMissing += q; else if (q) t.salesCogs += q * p.hpp;
      }
      if (!seen.has(k)) { seen.add(k); t.orders++; c.orders++; }
    });
    t.cancelled = [...dead].filter((k) => !seen.has(k)).length;
    const all = orders(db);
    const byKey = new Map(all.map((o) => [o.k, o]));
    const costed = new Set();
    db.incomes.forEach((r) => {
      if (!inRange(r.date, from, to)) return;
      const s = income(r), c = C(r.channel);
      t.gmv += s.gmv; t.fee += s.fee; t.revenue += s.revenue; t.adjust += s.adjust;
      c.gmv += s.gmv; c.fee += s.fee; c.revenue += s.revenue; c.adjust += s.adjust;
      if (r.kind === 'Penyesuaian') return;
      const o = byKey.get(orderKey(r));
      const od = r.orderDate || (o && o.date) || '';
      if (od && from && od < from) t.carryIn += s.revenue;
      // cost of goods is booked once, with the order's first payout
      if (costed.has(orderKey(r))) return;
      costed.add(orderKey(r));
      const first = db.incomes.filter((x) => x.kind === 'Order' && orderKey(x) === orderKey(r)).map((x) => x.date).sort()[0];
      if (first !== r.date) return;
      const lines = o ? o.lines.filter((l) => l.status !== 'Batal') : [];
      if (!lines.length) { if (s.gmv) t.unlinked++; return; }
      lines.forEach((l) => {
        if (l.type === 'Komisi Live') return;
        // fully refunded and not paid for: no cost unless the goods did not come back
        const q = n(l.qty) - (l.restock || !l.deduct ? n(l.refund) : 0);
        const p = prod.get(l.sku);
        if (!q) return;
        if (!p || p.hpp === null || p.hpp === undefined) t.cogsMissing += q; else t.cogs += q * p.hpp;
      });
    });
    const exp = db.expenses.filter((x) => inRange(x.date, from, to));
    t.opex = exp.reduce((s, x) => s + n(x.amount), 0);
    t.fixed = exp.filter((x) => x.fixed).reduce((s, x) => s + n(x.amount), 0);
    const cats = {};
    exp.forEach((x) => { const k = x.category || 'Lainnya'; cats[k] = (cats[k] || 0) + n(x.amount); });
    t.netCash = t.revenue + t.adjust;
    t.costComplete = !t.cogsMissing && !t.unlinked;
    t.grossProfit = t.netCash - t.cogs;
    t.profit = t.grossProfit - t.opex;

    // money position is always "now", not the chosen period
    const bk = banks(db, today);
    const until = addDays(today, 30);
    const open = all.filter((o) => o.open);
    const openNet = (o) => o.gmvOrder - o.estFee;
    const unpaid = db.expenses.filter((x) => x.status !== 'Lunas');
    const cash = {
      banks: bk, bank: bk.reduce((s, b) => s + b.balance, 0), openCount: open.length,
      openGmv: open.reduce((s, o) => s + o.gmvOrder, 0), openNet: open.reduce((s, o) => s + openNet(o), 0),
      in30: open.filter((o) => o.estDate <= until).reduce((s, o) => s + openNet(o), 0),
      out30: unpaid.filter((x) => (x.due || x.date) <= until).reduce((s, x) => s + n(x.amount), 0),
    };
    cash.projection = cash.bank + cash.in30 - cash.out30;
    const st = stock(db);
    const inv = { qty: 0, value: 0, missing: 0, negative: [], low: [] };
    st.forEach((q, k) => {
      const [sku, wh] = k.split('|'), p = prod.get(sku) || {};
      inv.qty += q;
      if (q < 0) inv.negative.push({ sku, wh, qty: q });
      if (p.hpp === null || p.hpp === undefined) inv.missing += Math.max(0, q); else inv.value += q * p.hpp;
      if (stockState(q, p.safe) === 'Stok Menipis') inv.low.push({ sku, wh, qty: q, safe: p.safe });
    });
    inv.low.sort((a, b) => a.qty - b.qty);
    const carryOut = all.filter((o) => !o.cancelled && o.lines.length && inRange(o.date, from, to) && o.gmvOrder > 0 && (!o.paid || (to && o.payDate > to)));
    return { ...t, carryOut: carryOut.reduce((s, o) => s + o.gmvOrder, 0), carryOutCount: carryOut.length,
      channels: Object.values(ch).sort((a, b) => b.gmvOrder - a.gmvOrder), categories: Object.entries(cats).sort((a, b) => b[1] - a[1]), cash, inv,
      waiting: db.moves.filter((m) => m.status === 'Menunggu').length };
  }

  // ---------- marketplace product title -> warehouse SKU ----------
  // [pattern in the title, product name in the master]; the colour and EU size must also match exactly one SKU
  const ALIAS = [
    [/padel pulse/, 'PADEL PULSE'], [/flex ?gell?/, 'FLEXGEL'], [/stemina/, 'BEDKING STEMINA'], [/bed ?king/, 'BEDKING DIET'],
    [/chiropra(c)?tic/, 'CHIROPRACTIC'], [/cal+or+ing diet/, 'CALORING DIET SLIPPERS'], [/mary jane/, 'MARY JANE'], [/veloster wave/, 'BALOSTER WAVE'], [/veloster/, 'BALLOSTER'],
    [/gradient/, 'GRADIENT 2.0'], [/lac?eless|laseless/, 'LASELESS'], [/attivo/, 'ATTIVO'], [/protect/, 'PROTECT'], [/tivat 2\.0/, 'TIVAT 2.0+'], [/tivat 1\.0/, 'TIVAT 1.0'],
    [/ready walk/, 'READY WALK'], [/thunder r2/, 'THUNDER R2'], [/carbon bolt/, 'CARBON BOLT'], [/wayden s200|wydn s200/, 'S200'], [/one more/, 'ONE MORE'],
  ];
  const COLORS = ['all black', 'off white', 'aqua blue', 'black', 'white', 'blue', 'pink', 'navy', 'gray', 'grey', 'ivory', 'beige', 'khaki', 'charcoal', 'violet', 'silver', 'green', 'red', 'orange', 'multi', 'yellow', 'neon'];
  const flat = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9.+ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const colorIn = (s) => COLORS.find((c) => new RegExp(`(^| )${c}( |$)`).test(s)) || '';
  const sameColor = (a, b) => { const x = (c) => flat(c).replace('grey', 'gray'); return x(a) === x(b) || (x(a) === 'black' && x(b) === 'all black') || (x(a) === 'all black' && x(b) === 'black'); };
  function matchSku(products, o) {
    const title = flat(o.productName);
    if (/\b(set|bundle|paket)\b/.test(title)) return null; // a bundle is more than one SKU
    const alias = ALIAS.find(([re]) => re.test(title));
    const size = String(o.size || '').replace(',', '.').trim();
    if (!alias || !size) return null;
    const color = colorIn(title) || colorIn(flat(o.variation)) || colorIn(flat(o.sku));
    const hits = products.filter((p) => p.name.toUpperCase().includes(alias[1]) && String(p.sizeEu).split('~').includes(size) && (!color || sameColor(color, p.color)));
    const exact = hits.filter((p) => flat(p.color) === color);
    if (exact.length === 1) return exact[0];
    return hits.length === 1 ? hits[0] : null; // unsure: leave it for a person
  }

  const MARKET_STATE = { completed: 'Selesai', pending: 'Perlu Dikirim', cancelled: 'Batal', returned: 'Retur' };
  // admin order line -> ERP sale
  function fromOrder(o, channel, products, stockFrom) {
    const qty = Math.max(1, n(o.qty));
    const p = matchSku(products, o);
    let status = MARKET_STATE[o.state] || 'Selesai';
    if (status === 'Perlu Dikirim' && /dikirim|transit|shipped|diterima|pengiriman/i.test(o.status) && !/perlu|belum|menunggu|to ship|awaiting/i.test(o.status)) status = 'Dikirim';
    return {
      key: `o:${o.key}`, type: 'Produk', date: o.date, orderId: o.orderId, channel, wh: '', sku: p ? p.sku : '', name: p ? p.name : o.productName,
      color: p ? p.color : '', size: p ? p.size : o.size, qty, refund: Math.min(qty, n(o.returnedQty)), price: n(o.net) / qty, shipping: 0, status,
      deduct: false, restock: false, host: '', liveGmv: 0, pct: 0, note: p ? '' : `SKU belum cocok: ${o.variation || o.sku || ''}`, edited: false,
      pending: !!stockFrom && o.date >= stockFrom,
    };
  }
  // admin settlement -> ERP income. GMV = price after discount - refund; everything up to the payout is MP fee.
  function fromSettlement(s, channel) {
    const base = { key: `s:${s.key}`, date: s.releaseDate || s.date, orderDate: s.date, orderId: s.orderId, channel, edited: false };
    if (s.type === 'Penyesuaian') return { ...base, kind: 'Penyesuaian', orderDate: '', gmv: 0, fee: 0, amount: n(s.payout), note: Object.keys(s.detail || {})[0] || 'Penyesuaian' };
    const gmv = n(s.productPrice) - Math.abs(n(s.refund));
    return { ...base, kind: 'Order', gmv, fee: gmv - n(s.payout), amount: 0, note: '' };
  }

  const api = { n, parseAmount, stockState, inRange, addDays, orderKey, sale, income, stockKey, stock, history, banks, orders, summary, matchSku, fromOrder, fromSettlement };
  if (typeof module !== 'undefined') module.exports = api; else root.ErpCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
