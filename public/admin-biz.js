// BALLOP admin, business side: sales / stock / ads / expenses ledgers and the reporting dashboard.
// Every ledger is a flat list of rows saved whole to /api/<name>; all numbers are derived on the fly.
(() => {
  const { $, $$, api, json, toast } = window.A;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => window.A.money(Math.round(n || 0));
  const num = (n) => Math.round(n || 0).toLocaleString('id-ID');
  const dash = (n) => (n ? num(n) : '–'); // counts an ad platform may not report
  const pct = (n) => (Number.isFinite(n) ? `${(n * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` : '–');
  const ratio = (n) => (Number.isFinite(n) && n > 0 ? `${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })}×` : '–');
  const compact = (n) => {
    const a = Math.abs(n);
    if (a >= 1e9) return `${(n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })}M`;
    if (a >= 1e6) return `${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })}jt`;
    if (a >= 1e3) return `${(n / 1e3).toLocaleString('id-ID', { maximumFractionDigits: 0 })}rb`;
    return String(Math.round(n));
  };

  // channel identity colours are fixed per entity (never by rank)
  const SALES_CH = {
    shopee: { label: 'Shopee', color: '#eb6834' },
    tiktok: { label: 'TikTok Shop', color: '#2a78d6' },
    tokopedia: { label: 'Tokopedia', color: '#008300' },
    lazada: { label: 'Lazada', color: '#e87ba4' },
    blibli: { label: 'Blibli', color: '#eda100' },
    website: { label: 'Website / WA', color: '#1baf7a' },
    offline: { label: 'Offline / Event', color: '#6250d6' },
    other: { label: 'Lainnya', color: '#8a8f99' },
  };
  const ADS_CH = {
    meta: { label: 'Meta Ads', color: '#6250d6' },
    shopee: { label: 'Shopee Ads', color: '#eb6834' },
    tiktok: { label: 'TikTok Ads', color: '#2a78d6' },
    lazada: { label: 'Lazada Ads', color: '#e87ba4' },
    blibli: { label: 'Blibli Ads', color: '#eda100' },
    google: { label: 'Google Ads', color: '#1baf7a' },
    other: { label: 'Lainnya', color: '#8a8f99' },
  };
  const isGmvMax = (c) => /gmv\s*max/i.test(c || '');
  const ADS_CAMPAIGNS = ['Product Ads Shopee', 'Shop Ads Shopee', 'Banner Ads Shopee', 'CPAS Shopee', 'GMV Max Tiktok', 'Manual Campaign Tiktok', 'Live Ads Tiktok', 'Meta Ads'];
  const STATUS = { completed: 'Selesai', returned: 'Retur', cancelled: 'Batal' };
  const EXP_CATS = ['Gaji', 'Packaging', 'Ongkir', 'Sewa', 'Event', 'Konten / KOL', 'Operasional', 'Lainnya'];
  const DEMO = '[DEMO]';
  const MOVE = { in: 'Masuk', out: 'Keluar', adjust: 'Penyesuaian' };
  const OFF_TYPES = { toko: 'Toko', distributor: 'Distributor', reseller: 'Reseller', event: 'Event / bazar' };
  const PAY = { lunas: 'Lunas', tempo: 'Tempo', belum: 'Belum bayar' };
  const PLATFORM = { instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', other: 'Lainnya' };
  const SHIP = { siap: 'Siap kirim', dikirim: 'Dikirim', diterima: 'Diterima', batal: 'Batal' };
  const CONTENT = { menunggu: 'Menunggu', brief: 'Brief dikirim', draft: 'Draft', revisi: 'Revisi', posted: 'Sudah posting', tidak: 'Tidak posting' };
  const CASH_CATS = ['Penjualan offline', 'Penghasilan marketplace', 'Modal', 'Pembelian stok', 'Iklan', 'Gaji', 'Ongkir', 'Packaging', 'KOL / endorse', 'Event', 'Sewa', 'Pajak', 'Lainnya'];

  const COLLS = ['sales', 'stock', 'ads', 'adbudget', 'consign', 'expenses', 'orders', 'settlements', 'live', 'stockdaily', 'csdaily', 'flashsale', 'listings', 'offline', 'stock3pl', 'stockhist', 'kol', 'cashflow', 'contents', 'contentplans'];
  const extraViews = {}; // views added by other admin modules (admin-konten.js)
  const data = Object.fromEntries(COLLS.map((c) => [c, []]));
  let loaded = false;

  // ---------- dates ----------
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5) + 1;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const fmtDay = (s) => { const d = parse(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const fmtDate = (s) => { const d = parse(s); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };

  const RANGES = [
    ['today', 'Hari ini'], ['yday', 'Kemarin'], ['7d', '7 hari'], ['30d', '30 hari'], ['90d', '90 hari'], ['mtd', 'Bulan ini'], ['lastm', 'Bulan lalu'], ['ytd', 'Tahun ini'], ['all', 'Semua'],
  ];
  let range = { key: 'mtd', from: '', to: '' };
  function resolveRange(key) {
    const t = today();
    const d = parse(t);
    switch (key) {
      case 'today': return { from: t, to: t };
      case 'yday': return { from: addDays(t, -1), to: addDays(t, -1) };
      case '7d': return { from: addDays(t, -6), to: t };
      case '30d': return { from: addDays(t, -29), to: t };
      case '90d': return { from: addDays(t, -89), to: t };
      case 'mtd': return { from: iso(new Date(d.getFullYear(), d.getMonth(), 1)), to: t };
      case 'lastm': return { from: iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), to: iso(new Date(d.getFullYear(), d.getMonth(), 0)) };
      case 'ytd': return { from: iso(new Date(d.getFullYear(), 0, 1)), to: t };
      case 'all': {
        const dates = [...data.sales, ...data.orders, ...data.settlements, ...data.offline, ...data.ads, ...data.expenses].map((r) => r.date).filter(Boolean).sort();
        return { from: dates[0] || addDays(t, -29), to: dates.length && dates[dates.length - 1] > t ? dates[dates.length - 1] : t };
      }
      default: return { from: range.from || addDays(t, -29), to: range.to || t };
    }
  }
  function setRange(key, from, to) {
    range = key === 'custom' ? { key, from, to } : { key, ...resolveRange(key) };
  }
  // same period bar as the dashboard, for any page: st holds {range, from, to}
  const periodOf = (st) => (st.range === 'custom' ? { from: st.from, to: st.to } : resolveRange(st.range));
  function rangeBar(st) {
    const r = periodOf(st);
    return `<div class="toolbar"><div class="seg glass">${RANGES.map(([k, l]) => `<button type="button" data-pr="${k}" class="${st.range === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <span class="range-custom">dari <input type="date" data-pf="from" value="${r.from}"> s/d <input type="date" data-pf="to" value="${r.to}"></span></div>`;
  }
  function bindRangeBar(root, st, rerender) {
    root.querySelectorAll('[data-pr]').forEach((b) => b.addEventListener('click', () => { st.range = b.dataset.pr; st.limit = 150; rerender(); }));
    root.querySelectorAll('[data-pf]').forEach((el) => el.addEventListener('change', () => {
      const f = root.querySelector('[data-pf="from"]').value, t = root.querySelector('[data-pf="to"]').value;
      if (f && t && f <= t) { Object.assign(st, { range: 'custom', from: f, to: t, limit: 150 }); rerender(); }
    }));
  }

  // ---------- products / cost / stock ----------
  const product = (id) => window.A.products.find((p) => p.id === id);
  const productBySku = (sku) => {
    if (!sku) return null;
    const s = String(sku).toLowerCase();
    return window.A.products.find((p) => (p.sku && p.sku.toLowerCase() === s) || (p.variants || []).some((v) => v.sku && v.sku.toLowerCase() === s));
  };
  // product keys are a product id, or "n:<marketplace name>" for imported lines with no matching SKU
  const pname = (id) => {
    if (String(id).startsWith('n:')) return id.slice(2);
    const p = product(id);
    return p ? `${p.name} ${p.series}`.trim() : '(produk dihapus)';
  };
  // weighted average purchase cost from restocks, falling back to the product's HPP
  function unitCost(id) {
    let q = 0, c = 0;
    data.stock.forEach((s) => { if (s.productId === id && s.type === 'in' && s.cost > 0 && s.qty > 0) { q += s.qty; c += s.qty * s.cost; } });
    return q ? c / q : (product(id)?.cost || 0);
  }
  function stockLevels() {
    const lv = {}; // productId -> size -> {in, sold}
    const cell = (p, s) => { lv[p] = lv[p] || {}; lv[p][s] = lv[p][s] || { in: 0, sold: 0 }; return lv[p][s]; };
    // own warehouse: inbound + adjustments − outbound − manual & offline sales (marketplace orders ship from 3PL)
    data.stock.forEach((r) => { cell(r.productId, r.size || '').in += r.type === 'out' ? -Math.abs(r.qty) : r.qty; });
    data.sales.forEach((r) => { if (r.status === 'completed') cell(r.productId, r.size || '').sold += r.qty; });
    data.offline.forEach((r) => { if (r.status === 'completed') cell(r.productId, r.size || '').sold += r.qty; });
    return lv;
  }
  const cogsRate = () => (window.A.settings.cogsRate ?? 0.35);
  const lowLimit = (p) => p.lowStock || window.A.settings.lowStock || 5;

  // ---------- metrics ----------
  const lineGross = (r) => r.qty * r.price;
  const lineNet = (r) => lineGross(r) - r.discount;
  // every sale source (manual, imported marketplace orders, offline) as one shape:
  // { date, channel, orderKey, pkey, qty, gross, discount, net, fee, shipping, cost, state }
  function saleLines(from, to) {
    const inR = (r) => r.date >= from && r.date <= to;
    const lines = [];
    data.sales.filter(inR).forEach((r) => lines.push({
      date: r.date, channel: r.channel, orderKey: r.orderId ? `${r.channel}:${r.orderId}` : r.id, pkey: r.productId,
      qty: r.qty, gross: lineGross(r), discount: r.discount, net: lineNet(r), fee: r.fee, shipping: r.shipping,
      cost: r.qty * unitCost(r.productId), state: r.status,
    }));
    data.offline.filter(inR).forEach((r) => lines.push({
      date: r.date, channel: 'offline', orderKey: r.invoice ? `off:${r.invoice}` : r.id, pkey: r.productId,
      qty: r.qty, gross: r.qty * r.price, discount: r.discount, net: r.qty * r.price - r.discount, fee: 0, shipping: 0,
      cost: unitCost(r.productId) ? r.qty * unitCost(r.productId) : (r.qty * r.price - r.discount) * cogsRate(), state: r.status,
    }));
    // marketplace orders only; fees and payouts belong to the income section (computeIncome)
    data.orders.filter(inR).forEach((o) => {
      const p = productBySku(o.sku);
      const ok = `${o.channel}:${o.orderId}`;
      const fee = 0;
      const state = o.state === 'pending' ? 'completed' : o.state; // paid & in process counts as sold
      lines.push({
        date: o.date, channel: o.channel, orderKey: ok, pkey: p ? p.id : `n:${o.productName}${o.variation ? ` (${o.variation.replace(/,\s*[^,]*$/, '')})` : ''}`,
        qty: o.qty, gross: o.gross, discount: o.sellerDiscount, net: o.net, fee, shipping: 0,
        cost: p && unitCost(p.id) ? o.qty * unitCost(p.id) : o.net * cogsRate(), estCost: !(p && unitCost(p.id)), state,
      });
    });
    return lines;
  }

  function compute(from, to) {
    const inR = (r) => r.date >= from && r.date <= to;
    const lines = saleLines(from, to).filter((r) => r.channel !== 'offline');
    const done = lines.filter((r) => r.state === 'completed');
    const ads = data.ads.filter(inR);
    const exp = data.expenses.filter(inR);
    const m = {
      gross: 0, discount: 0, revenue: 0, fees: 0, shipping: 0, cogs: 0, units: 0, orders: 0, unknownCost: 0,
      returns: 0, returnValue: 0, cancelled: 0, adSpend: 0, adRevenue: 0, expenses: 0, payout: 0,

      byCh: {}, byAd: {}, byCamp: {}, byProduct: {}, byExp: {},
    };
    const orderKeys = new Set();
    done.forEach((r) => {
      m.gross += r.gross; m.discount += r.discount; m.revenue += r.net; m.fees += r.fee; m.shipping += r.shipping;
      m.units += r.qty; m.cogs += r.cost; if (r.estCost) m.unknownCost += r.qty;
      orderKeys.add(r.orderKey);
      const c = m.byCh[r.channel] = m.byCh[r.channel] || { revenue: 0, units: 0, orders: new Set(), fees: 0 };
      c.revenue += r.net; c.units += r.qty; c.fees += r.fee; c.orders.add(r.orderKey);
      if (!r.pkey) return;
      const p = m.byProduct[r.pkey] = m.byProduct[r.pkey] || { revenue: 0, units: 0, ch: {} };
      p.revenue += r.net; p.units += r.qty; p.ch[r.channel] = (p.ch[r.channel] || 0) + r.qty;
    });
    lines.filter((r) => r.state === 'returned').forEach((r) => { m.returns += r.qty; m.returnValue += r.net; });
    m.cancelled = new Set(lines.filter((r) => r.state === 'cancelled').map((r) => r.orderKey)).size;
    // every order that came in, by final state, so cancels/returns can be tracked per channel
    m.cancelValue = 0; m.allOrders = 0; m.returnOrders = 0;
    m.byState = {};
    const seen = new Map();
    lines.forEach((r) => {
      if (r.state === 'cancelled') m.cancelValue += r.net;
      const s = m.byState[r.channel] = m.byState[r.channel] || { all: new Set(), completed: new Set(), cancelled: new Set(), returned: new Set(), cancelValue: 0, returnValue: 0 };
      s.all.add(r.orderKey); s[r.state]?.add(r.orderKey);
      if (r.state === 'cancelled') s.cancelValue += r.net;
      if (r.state === 'returned') s.returnValue += r.net;
      seen.set(r.orderKey, r.state);
    });
    m.allOrders = seen.size;
    m.returnOrders = new Set(lines.filter((r) => r.state === 'returned').map((r) => r.orderKey)).size;
    Object.values(m.byState).forEach((s) => { ['all', 'completed', 'cancelled', 'returned'].forEach((k) => { s[k] = s[k].size; }); });
    data.settlements.forEach((s) => { const d = s.releaseDate || s.date; if (d >= from && d <= to) m.payout += s.payout; });
    m.orders = orderKeys.size;
    Object.values(m.byCh).forEach((c) => { c.orders = c.orders.size; });
    // ratios only over rows that report the input (GMV Max has no impressions/clicks), so they don't get skewed
    const newAd = (channel) => ({ channel, spend: 0, impressions: 0, clicks: 0, orders: 0, revenue: 0, spendClicked: 0, spendOrdered: 0, revenueOrdered: 0, clickOrders: 0, impClicks: 0 });
    const addAd = (t, a) => {
      t.spend += a.spend; t.impressions += a.impressions; t.clicks += a.clicks; t.orders += a.orders; t.revenue += a.revenue;
      if (a.clicks) { t.spendClicked += a.spend; t.clickOrders += a.orders; }
      if (a.orders) { t.spendOrdered += a.spend; t.revenueOrdered += a.revenue; }
      if (a.impressions) t.impClicks += a.clicks;
    };
    m.adTot = newAd('');
    ads.forEach((a) => {
      m.adSpend += a.spend; m.adRevenue += a.revenue;
      addAd(m.adTot, a);
      addAd(m.byAd[a.channel] = m.byAd[a.channel] || newAd(a.channel), a);
      const ck = `${a.channel}:${a.campaign || '(tanpa nama)'}`;
      addAd(m.byCamp[ck] = m.byCamp[ck] || { ...newAd(a.channel), name: a.campaign || '(tanpa nama)' }, a);
    });
    m.adRoas = m.adSpend ? m.adRevenue / m.adSpend : NaN;
    exp.forEach((x) => { m.expenses += x.amount; m.byExp[x.category] = (m.byExp[x.category] || 0) + x.amount; });
    m.grossProfit = m.revenue - m.fees - m.shipping - m.cogs;
    m.netProfit = m.grossProfit - m.adSpend - m.expenses;
    m.aov = m.orders ? m.revenue / m.orders : 0;
    m.roas = m.adSpend ? m.revenue / m.adSpend : NaN;
    m.cpa = m.orders ? m.adSpend / m.orders : NaN;
    m.margin = m.revenue ? m.netProfit / m.revenue : NaN;
    m.salesRows = done;
    m.adRows = ads;
    return m;
  }

  // income = finished orders whose money reached the wallet, dated by release date; never mixed with orders
  const payDay = (s) => s.releaseDate || s.date || '';
  const TOPUP = 'Biaya Isi Saldo Otomatis (dari Penghasilan)';
  // the payout is already net of the ad top-up; when that channel's ad spend is also in the Iklan menu, add the
  // top-up back so the same money is not counted twice (once inside the payout, once as ad spend)
  const topupBack = (inc, m) => Object.entries(inc.byCh).reduce((s, [k, c]) => s + (m.byAd[k]?.spend ? -c.topup : 0), 0);
  function computeIncome(from, to) {
    const MI = window.MarketImport;
    const rows = data.settlements.filter((s) => payDay(s) >= from && payDay(s) <= to);
    const t = { rows, payout: 0, price: 0, fees: 0, orders: 0, topup: 0, groups: {}, byCh: {} };
    rows.forEach((s) => {
      const c = t.byCh[s.channel] = t.byCh[s.channel] || { payout: 0, price: 0, fees: 0, orders: 0, topup: 0 };
      t.payout += s.payout; c.payout += s.payout;
      if (s.type !== 'Penyesuaian') { t.price += s.productPrice || 0; c.price += s.productPrice || 0; t.orders++; c.orders++; }
      const detail = s.detail && Object.keys(s.detail).length ? s.detail : { 'Biaya marketplace': -Math.abs(s.fees || 0), ...(s.shipping ? { Ongkir: s.shipping } : {}) };
      Object.entries(detail).forEach(([k, v]) => {
        // Shopee ad-balance top-up taken from earnings is ad spend, not a marketplace fee
        if (k === TOPUP) { t.topup += v; c.topup += v; t.groups['Top-up saldo iklan'] = (t.groups['Top-up saldo iklan'] || 0) + v; return; }
        const g = s.type === 'Penyesuaian' ? 'Penyesuaian' : MI.feeGroup(k);
        t.groups[g] = (t.groups[g] || 0) + v;
        if (!MI.NOT_FEES.includes(g)) { t.fees += v; c.fees += v; }
      });
    });
    t.cogs = t.price * cogsRate();
    return t;
  }

  // pending income = marketplace orders created in the range (not cancelled/returned) with no income row yet;
  // estimate = order value × payout/product-price ratio of what was already paid out
  function pendingIncome(from, to) {
    const paid = new Set(data.settlements.filter((s) => s.orderId && s.type !== 'Penyesuaian').map((s) => `${s.channel}:${s.orderId}`));
    const t = { value: 0, orders: new Set(), byCh: {} };
    data.orders.filter((o) => o.date >= from && o.date <= to && (o.state === 'completed' || o.state === 'pending')).forEach((o) => {
      const k = `${o.channel}:${o.orderId}`;
      if (paid.has(k)) return;
      const c = t.byCh[o.channel] = t.byCh[o.channel] || { value: 0, orders: new Set() };
      t.value += o.net; c.value += o.net; t.orders.add(k); c.orders.add(k);
    });
    const all = data.settlements.filter((s) => s.type !== 'Penyesuaian');
    const pr = all.reduce((s, x) => s + (x.productPrice || 0), 0);
    t.rate = pr ? all.reduce((s, x) => s + x.payout, 0) / pr : NaN;
    t.est = Number.isFinite(t.rate) ? t.value * t.rate : NaN;
    t.orders = t.orders.size;
    Object.values(t.byCh).forEach((c) => { c.orders = c.orders.size; c.est = Number.isFinite(t.rate) ? c.value * t.rate : NaN; });
    return t;
  }
  function computeLive(from, to) {
    const rows = (data.live || []).filter((l) => l.date >= from && l.date <= to);
    const t = { rows, sessions: rows.length, minutes: 0, gmv: 0, orders: 0, items: 0, views: 0, impressions: 0, pImp: 0, pClicks: 0, followers: 0, likes: 0, comments: 0, shares: 0, watch: 0 };
    rows.forEach((l) => {
      t.minutes += l.minutes; t.gmv += l.gmv; t.orders += l.orders; t.items += l.items; t.views += l.views; t.impressions += l.impressions;
      t.pImp += l.productImpressions; t.pClicks += l.productClicks; t.followers += l.followers; t.likes += l.likes; t.comments += l.comments; t.shares += l.shares;
      t.watch += l.avgWatch * l.views;
    });
    t.gmvHour = t.minutes ? t.gmv / (t.minutes / 60) : 0;
    t.avgWatch = t.views ? t.watch / t.views : 0;
    return t;
  }

  // group a date range into day / week / month buckets
  function buckets(from, to) {
    const n = daysBetween(from, to);
    const unit = n <= 45 ? 'day' : n <= 200 ? 'week' : 'month';
    const out = [];
    let cur = from;
    if (unit === 'week') { const d = parse(from); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); cur = iso(d); }
    if (unit === 'month') { const d = parse(from); cur = iso(new Date(d.getFullYear(), d.getMonth(), 1)); }
    while (cur <= to) {
      let next;
      if (unit === 'day') next = addDays(cur, 1);
      else if (unit === 'week') next = addDays(cur, 7);
      else { const d = parse(cur); next = iso(new Date(d.getFullYear(), d.getMonth() + 1, 1)); }
      const end = addDays(next, -1);
      const label = unit === 'month' ? `${MONTHS[parse(cur).getMonth()]} ${String(parse(cur).getFullYear()).slice(2)}` : fmtDay(cur < from ? from : cur);
      out.push({ from: cur < from ? from : cur, to: end > to ? to : end, label, unit });
      cur = next;
    }
    return out;
  }

  // ---------- charts (stacked bars, one axis, hover tooltip) ----------
  function stackedBars(el, bks, series, value, fmt) {
    const W = Math.max(280, el.clientWidth || 600), H = 240, padL = 46, padR = 8, padT = 10, padB = 26;
    const totals = bks.map((b) => series.reduce((s, sr) => s + value(b, sr.key), 0));
    const max = Math.max(1, ...totals);
    const step = Math.pow(10, Math.floor(Math.log10(max)));
    const top = Math.ceil(max / step / 2) * step * 2 || 1;
    const ih = H - padT - padB, iw = W - padL - padR;
    const bw = iw / bks.length;
    const gap = Math.min(6, bw * 0.25);
    const y = (v) => padT + ih - (v / top) * ih;
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik"><g class="grid">`;
    for (let i = 0; i <= 4; i++) {
      const v = (top / 4) * i;
      svg += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}"/>`;
    }
    svg += '</g><g class="axis">';
    for (let i = 0; i <= 4; i++) { const v = (top / 4) * i; svg += `<text x="${padL - 8}" y="${y(v) + 3}" text-anchor="end"${fmt === money ? ` data-idr="${v}"` : ''}>${compact(v)}</text>`; }
    const every = Math.ceil(bks.length / Math.max(1, Math.floor(iw / 70)));
    bks.forEach((b, i) => { if (i % every === 0) svg += `<text x="${padL + bw * i + bw / 2}" y="${H - 8}" text-anchor="middle">${esc(b.label)}</text>`; });
    svg += '</g>';
    bks.forEach((b, i) => {
      let acc = 0;
      const x = padL + bw * i + gap / 2;
      const w = Math.max(1, bw - gap);
      const segs = series.map((sr) => ({ sr, v: value(b, sr.key) })).filter((s) => s.v > 0);
      segs.forEach((s, k) => {
        const y0 = y(acc), y1 = y(acc + s.v);
        const h = Math.max(0, y0 - y1 - (k ? 2 : 0)); // 2px surface gap between stacked segments
        const isTop = k === segs.length - 1;
        const r = isTop ? Math.min(4, w / 2, h) : 0;
        // rounded data-end on the top segment only, flat at the baseline
        svg += r
          ? `<path class="bar" data-i="${i}" fill="${s.sr.color}" d="M${x},${y1 + h} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y1 + h} Z"/>`
          : `<rect class="bar" data-i="${i}" fill="${s.sr.color}" x="${x}" y="${y1}" width="${w}" height="${h}"/>`;
        acc += s.v;
      });
      svg += `<rect class="hit" data-i="${i}" x="${padL + bw * i}" y="${padT}" width="${bw}" height="${ih}" fill="transparent"/>`;
    });
    svg += '</svg>';
    el.innerHTML = `${svg}<div class="tip"></div>`;
    const tip = $('.tip', el);
    $$('.hit', el).forEach((h) => {
      h.addEventListener('mouseenter', () => {
        const i = Number(h.dataset.i);
        const b = bks[i];
        $$('.bar', el).forEach((n) => n.classList.toggle('hot', Number(n.dataset.i) === i));
        el.querySelector('svg').style.setProperty('--dim', 1);
        const rows = series.map((sr) => ({ sr, v: value(b, sr.key) })).filter((s) => s.v > 0);
        tip.innerHTML = `<b>${esc(b.from === b.to ? fmtDate(b.from) : `${fmtDay(b.from)} – ${fmtDate(b.to)}`)}</b>${rows.map((s) => `<div><span><i style="background:${s.sr.color}"></i>${esc(s.sr.label)}</span><strong>${fmt(s.v)}</strong></div>`).join('')}<div><span>Total</span><strong>${fmt(totals[i])}</strong></div>`;
        const box = el.getBoundingClientRect();
        const hb = h.getBoundingClientRect();
        let left = hb.left - box.left + hb.width / 2 + 12;
        if (left + 190 > box.width) left = hb.left - box.left - 200;
        tip.style.left = `${Math.max(0, left)}px`;
        tip.style.top = '10px';
        tip.classList.add('show');
      });
      h.addEventListener('mouseleave', () => { tip.classList.remove('show'); $$('.bar', el).forEach((n) => n.classList.remove('hot')); });
    });
  }
  const legend = (series) => `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`;

  // ---------- month calendars (omzet / ad GMV / ad spend per day) ----------
  // shown month follows the end of the selected range; ‹ › moves it without touching the range
  let calShift = 0;
  const calMonth = () => { const d = parse(range.to); return new Date(d.getFullYear(), d.getMonth() + calShift, 1); };
  const calMoney = (n) => (n >= 1e6 ? `Rp${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 2 })}jt` : n >= 1e3 ? `Rp${Math.round(n / 1e3)}rb` : `Rp${Math.round(n)}`);
  const niceStep = (n) => { if (!n) return 0; const p = Math.pow(10, Math.floor(Math.log10(n))); return Math.max(1, Math.round(n / p)) * p; };

  // ---------- top of the dashboard ----------
  const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  // one bar per period in one colour; the newest one with sales is darker and labelled
  function mainChart(el, bks, value, label) {
    stackedBars(el, bks, [{ key: 'all', label, color: '#5dbfe3' }], (b) => value(b), money);
    const last = $$('.bar', el).pop();
    if (!last) return;
    last.setAttribute('fill', '#0c8fc0');
    const box = last.getBBox(), w = el.querySelector('svg').viewBox.baseVal.width;
    el.querySelector('svg').insertAdjacentHTML('beforeend', `<text class="gx-val" data-idr="${value(bks[last.dataset.i])}" x="${Math.min(w - 34, box.x + box.width / 2)}" y="${Math.max(10, box.y - 6)}">${compact(value(bks[last.dataset.i]))}</text>`);
  }
  function donut(list, total, label) {
    const rows = list.filter((x) => x.v > 0), sum = rows.reduce((a, x) => a + x.v, 0);
    if (!sum) return '<p class="muted">Belum ada income di bulan ini.</p>';
    const L = 2 * Math.PI * 62, gap = rows.length > 1 ? 3 : 0;
    let at = 0;
    const arcs = rows.map((x) => { const len = (x.v / sum) * L, a = `<circle cx="80" cy="80" r="62" stroke="${x.color}" stroke-dasharray="${Math.max(1, len - gap)} ${L}" stroke-dashoffset="${-at}"/>`; at += len; return a; }).join('');
    return `<div class="gd-donut"><div class="gd-ring"><svg viewBox="0 0 160 160" role="img" aria-label="Income per channel">${arcs}</svg><div><b data-idr="${total}">${compact(total)}</b><small>${label}</small></div></div>
      <div class="gd-leg">${rows.map((x) => `<span title="${money(x.v)}"><i style="background:${x.color}"></i>${esc(x.label)}<b>${pct(x.v / sum)}</b></span>`).join('')}</div></div>`;
  }

  // ---------- dashboard ----------
  // comparison period = the same dates one month earlier (1–9 Nov → 1–9 Okt; a whole month → the whole previous month).
  // Ranges longer than a month fall back to the same number of days right before.
  const shiftMonth = (s, k) => { const d = parse(s); const last = new Date(d.getFullYear(), d.getMonth() + k + 1, 0).getDate(); return iso(new Date(d.getFullYear(), d.getMonth() + k, Math.min(d.getDate(), last))); };
  const isMonthEnd = (s) => { const d = parse(s); return d.getDate() === new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
  function prevRange(from, to) {
    const len = daysBetween(from, to);
    if (len > 31) return { from: addDays(from, -len), to: addDays(from, -1) };
    const f = shiftMonth(from, -1);
    let t = shiftMonth(to, -1);
    if (parse(from).getDate() === 1 && isMonthEnd(to)) { const d = parse(t); t = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
    return { from: f, to: t < f ? f : t };
  }
  const rangeLabel = (r) => (r.from === r.to ? fmtDay(r.from) : `${fmtDay(r.from)} – ${fmtDay(r.to)}`);
  let cmpLabel = 'periode lalu';
  function delta(cur, prev, invert = false, neutral = false) {
    if (!prev || !Number.isFinite(prev) || !Number.isFinite(cur)) return `<div class="k-delta">— vs ${cmpLabel}</div>`;
    const d = (cur - prev) / Math.abs(prev);
    const good = invert ? d < 0 : d > 0;
    return `<div class="k-delta ${d === 0 || neutral ? '' : good ? 'up' : 'down'}" title="sekarang ${money(cur)} · ${cmpLabel} ${money(prev)}">${d >= 0 ? '▲' : '▼'} ${pct(Math.abs(d))} vs ${cmpLabel}</div>`;
  }

  // ---------- Ringkasan: the "Sales v3" workbook for one month ----------
  // rules live in admin-v3.js; nothing is calculated twice
  const rk = { ym: '', tab: 'sales', ch: '', q: '', limit: 100 };
  const V3 = window.SalesV3;
  const monthName = (ym, k = 0) => MONTHS_LONG[(Number(ym.slice(5, 7)) - 1 + k + 12) % 12];
  const shiftYm = (ym, k) => { const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const V3_INCOME = ['Order Number', 'Order Create Date', 'Settlement Date', 'Periode', 'Status', 'Platform', 'Product Name', 'QTY', 'GMV', 'Platform Fee', 'Ongkir', 'Affiliate', 'Subsidi', 'Income', 'retur/refund'];
  const V3_ORDER = ['Order Number', 'Order Create Date', 'Settlement Date', 'Periode', 'Status', 'Platform', 'Product Name', 'QTY', 'GMV', 'retur/refund', 'Status Order'];
  const chName = (k) => V3.CH.find((c) => c[0] === k)[1];
  const shortMonth = (d) => (d ? `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : '–');
  // plain cells in the column order of the workbook (used for the Excel file)
  const v3Cells = (r, income) => [r.id, r.date, r.paid || '', r.date ? r.date.slice(0, 7) : '', r.status, chName(r.ch), r.product, r.qty, r.gmv,
    ...(income ? [r.platform, r.ongkir, r.affiliate, r.subsidi, r.income, r.back ? 'ya' : 'tidak'] : [r.back ? 'ya' : 'tidak', r.state])];
  function v3Table(rows, income, limit = 100) {
    const t = V3.total(rows), head = income ? V3_INCOME : V3_ORDER;
    const numeric = ['QTY', 'GMV', 'Platform Fee', 'Ongkir', 'Affiliate', 'Subsidi', 'Income'];
    const yes = (r) => `<span class="badge${r.back ? ' bad' : ''}">${r.back ? 'ya' : 'tidak'}</span>`;
    return `<div class="table-wrap v3-wrap"><table class="data v3-table"><thead><tr>${head.map((h) => `<th class="${numeric.includes(h) ? 'num' : ''}">${h}</th>`).join('')}</tr></thead>
      <tbody>${rows.slice(0, limit).map((r) => `<tr><td><button type="button" class="v3-id" data-raw="${income ? 'settlements' : 'orders'}" data-key="${esc(r.key)}" title="Lihat data asli">${esc(r.id)}</button></td><td>${r.date ? fmtDate(r.date) : '–'}</td><td>${r.paid ? fmtDate(r.paid) : '–'}</td><td>${shortMonth(r.date)}</td>
        <td><span class="badge ${r.status === 'Sudah Masuk' ? 'up' : 'warn'}">${r.status}</span></td><td><span class="ch"><i style="background:${SALES_CH[r.ch].color}"></i>${chName(r.ch)}</span></td><td class="v3-prod" title="${esc(r.product)}">${esc(r.product || '–')}</td><td class="num">${num(r.qty)}</td><td class="num">${money(r.gmv)}</td>
        ${income ? `<td class="num">${money(r.platform)}</td><td class="num">${money(r.ongkir)}</td><td class="num">${money(r.affiliate)}</td><td class="num">${money(r.subsidi)}</td><td class="num"><b>${money(r.income)}</b></td><td>${yes(r)}</td>` : `<td>${yes(r)}</td><td>${esc(r.state)}</td>`}</tr>`).join('') || `<tr><td colspan="${head.length}" class="muted" style="text-align:center;padding:28px">Tidak ada data.</td></tr>`}</tbody>
      ${rows.length ? `<tfoot><tr><td colspan="7">TOTAL · ${num(rows.length)} pesanan</td><td class="num">${num(t.qty)}</td><td class="num">${money(t.gmv)}</td>${income ? `<td class="num">${money(t.platform)}</td><td class="num">${money(t.ongkir)}</td><td class="num">${money(t.affiliate)}</td><td class="num">${money(t.subsidi)}</td><td class="num">${money(t.income)}</td><td></td>` : '<td></td><td></td>'}</tr></tfoot>` : ''}</table></div>
      ${rows.length > limit ? `<p style="text-align:center;margin:14px 0 0"><button class="btn sm" type="button" data-more>Tampilkan semua (${num(rows.length)})</button></p>` : ''}`;
  }
  // the 9 cards, in the order of the workbook: [title, value, note, value per channel]
  function v3Cards(M) {
    const T = V3.total, mo = monthName(M.ym), up = mo.toUpperCase();
    const inc = (r) => T(r).income, gm = (r) => T(r).gmv;
    const older = M.carryOver.some((r) => r.date < `${shiftYm(M.ym, -1)}-01`);
    const prev = `${monthName(M.ym, -1)}${older ? ' & sebelumnya' : ''}`, next = monthName(M.ym, 1);
    const c = (title, rows, fn, fmt, note) => ({ title, value: fmt(fn(rows)), note, ch: V3.byCh(rows, (r) => fmt(fn(r))) });
    return [
      c(`1. INCOME ${up}`, M.sales, inc, money, `${num(M.sales.length)} pesanan · order & cair di ${mo}`),
      c(`2. CARRY OVER ${prev.toUpperCase()}`, M.carryOver, inc, money, `${num(M.carryOver.length)} pesanan · order ${prev}, cair ${mo}`),
      { ...c('3. TOTAL INCOME + CARRY OVER', M.income, inc, money, `${num(M.income.length)} pesanan cair di ${mo}`), hero: true },
      c(`4. CARRY OUT ${next.toUpperCase()}`, M.carryOut, gm, money, `${num(M.carryOut.length)} pesanan belum cair ${M.to < today() ? `sampai akhir ${mo}` : 'sampai data terakhir'} · nilai GMV sebelum fee`),
      c(`5. PESANAN MASUK ${up}`, M.gmv, (r) => r.length, num, 'Termasuk belum cair & retur · tanpa batal'),
      c(`6. QTY TERJUAL ${up}`, M.gmv, (r) => T(r).qty, num, 'Pcs · termasuk belum cair & retur, tanpa batal'),
      c(`7. GMV ${up}`, M.gmv, gm, money, 'Setelah diskon · termasuk belum cair & retur'),
      c(`8. CANCEL ${up}`, M.cancelled, gm, money, `${num(M.cancelled.length)} pesanan batal · tidak masuk GMV`),
      c(`9. RETUR / REFUND ${up}`, M.returned, gm, money, `${num(M.returned.length)} pesanan · nilai GMV, sudah termasuk di kartu 7`),
    ];
  }
  const v3Tabs = (M) => ({
    sales: { label: 'Sales', rows: M.sales, income: true, note: `Order & cair di ${monthName(M.ym)}` },
    over: { label: `Carry Over ${monthName(M.ym, -1)}`, rows: M.carryOver, income: true, note: `Order sebelum ${monthName(M.ym)}, cair di ${monthName(M.ym)}` },
    out: { label: `Carry Out ${monthName(M.ym, 1)}`, rows: M.carryOut, income: false, note: `Order ${monthName(M.ym)} yang belum cair sampai akhir bulan` },
    gmv: { label: 'GMV', rows: M.gmv, income: false, note: `Semua order ${monthName(M.ym)}, tanpa batal` },
  });
  const v3Month = (ym) => V3.month(ym, data.orders, data.settlements, window.MarketImport.feeGroup);

  async function exportV3(M) {
    const X = await window.MarketImport.loadXlsx();
    const wb = X.utils.book_new();
    const add = (name, rows, widths, textCol) => {
      const ws = X.utils.aoa_to_sheet(rows);
      ws['!cols'] = widths.map((wch) => ({ wch }));
      Object.keys(ws).filter((k) => k[0] !== '!').forEach((k) => {
        const at = X.utils.decode_cell(k);
        if (textCol && at.c === 0) { ws[k].t = 's'; ws[k].v = String(ws[k].v); ws[k].z = '@'; } // 18-digit order numbers stay text
        else if (ws[k].t === 'n') ws[k].z = '#,##0';
      });
      X.utils.book_append_sheet(wb, ws, name.slice(0, 31));
    };
    const raw = (s) => Number(String(s).replace(/[^\d-]/g, '')) || 0;
    add('Ringkasan', [[`Sales Dashboard · ${monthName(M.ym)} ${M.ym.slice(0, 4)}`], ['Income = settlement (dana cair) · GMV = harga setelah diskon'], [], ['Kartu', 'Total', 'Shopee', 'TikTok', 'Tokopedia', 'Keterangan'],
      ...v3Cards(M).map((c) => [c.title, raw(c.value), raw(c.ch.shopee), raw(c.ch.tiktok), raw(c.ch.tokopedia), c.note])], [36, 18, 18, 18, 18, 60]);
    Object.values(v3Tabs(M)).forEach((s) => {
      const t = V3.total(s.rows);
      add(s.label, [s.income ? V3_INCOME : V3_ORDER, ...s.rows.map((r) => v3Cells(r, s.income)), ['TOTAL', '', '', '', '', '', '', t.qty, t.gmv, ...(s.income ? [t.platform, t.ongkir, t.affiliate, t.subsidi, t.income] : [])]],
        [22, 16, 16, 10, 14, 12, 60, 8, 15, 15, 12, 13, 12, 15, 12], true);
    });
    X.writeFile(wb, `Sales Ballop ${monthName(M.ym)} ${M.ym.slice(0, 4)}.xlsx`);
  }
  const trendOf = (ym) => window.ChannelTrend.model({ orders: data.orders, settlements: data.settlements, ads: data.ads, ym, today: today(), V3, feeGroup: window.MarketImport.feeGroup });
  // daily = true adds the ads table per day (summary PDF only, not the combined daily report)
  // span = { from, to }: any period instead of the whole month, without the charts per day of the month
  function salesReport(ym, daily, span) {
    const R = window.PdfReport, T = V3.total, M = span ? V3.range(span.from, span.to, data.orders, data.settlements, window.MarketImport.feeGroup) : v3Month(ym);
    const label = (k) => { const [y, m] = shiftYm(ym, k).split('-'); return R.longDate(`${y}-${m}-01`).replace(/^1 /, ''); };
    const ads = daily ? data.ads.filter((a) => a.date >= M.from && a.date <= M.to) : [];
    const mo = span ? R.period(M.from, M.to) : label(0), older = M.carryOver.some((r) => r.date < `${shiftYm(ym, -1)}-01`);
    const prev = span ? 'earlier dates' : `${label(-1)}${older ? ' and earlier' : ''}`, n = (rows) => R.num(rows.length);
    const inc = (r) => T(r).income, gm = (r) => T(r).gmv, pcs = (x) => `${R.num(x)} pcs`;
    const cards = [
      ['Income', M.sales, inc, R.rp, `${n(M.sales)} orders made and paid out in ${mo}`],
      ['Carry over', M.carryOver, inc, R.rp, `${n(M.carryOver)} orders from ${prev}, paid out in ${mo}`],
      ['Total income + carry over', M.income, inc, R.rp, `${n(M.income)} orders paid out`, true],
      ['Carry out', M.carryOut, gm, R.rp, `${n(M.carryOut)} orders not paid out yet, GMV before fees`],
      ['Orders', M.gmv, (r) => r.length, R.num, 'unpaid and returned included, cancelled excluded'],
      ['Items sold', M.gmv, (r) => T(r).qty, pcs, 'unpaid and returned included, cancelled excluded'],
      ['GMV', M.gmv, gm, R.rp, 'after seller discount, cancelled excluded'],
      ['Cancelled', M.cancelled, gm, R.rp, `${n(M.cancelled)} orders, not in GMV`],
      ['Returned / refunded', M.returned, gm, R.rp, `${n(M.returned)} orders, already in GMV`],
    ];
    const part = (title, sub, rows) => {
      const t = T(rows), per = V3.byCh(rows, T), line = (x) => [R.num(x.n), R.rp(x.gmv), R.rp(x.platform), R.rp(x.ongkir), R.rp(x.affiliate), R.rp(x.subsidi), `<b>${R.rp(x.income)}</b>`];
      return `${R.h2(title, sub)}${R.table([['Channel'], ['Orders', 1], ['GMV', 1], ['Platform fee', 1], ['Shipping', 1], ['Affiliate', 1], ['Subsidy', 1], ['Income', 1]],
        V3.CH.map(([k]) => [`${R.dot(SALES_CH[k].color)}${SALES_CH[k].label}`, ...line(per[k])]), ['Total', ...line(t)])}`;
    };
    return { key: { income: inc(M.income), gmv: gm(M.gmv), orders: M.gmv.length, cancelled: M.cancelled.length, returned: M.returned.length }, title: 'Sales Report', period: mo, meta: [['Period', R.period(M.from, M.to)], ['Channels', 'Shopee, TikTok Shop, Tokopedia']],
      body: `<div class="sales-page"><style>.sales-page td { padding-top: 3px; padding-bottom: 3px; } .part-head + .sales-page > h2:first-of-type { display: none; }</style>${R.h2('Sales summary', mo)}${R.tiles(cards.map(([title, rows, fn, fmt, sub, hero]) => R.tile(title, fmt(fn(rows)), sub, hero)), 3)}
        <div class="avoid">${R.h2('By channel', mo)}${R.table([['Summary'], ...V3.CH.map(([k]) => [SALES_CH[k].label, 1]), ['Total', 1]], cards.map(([title, rows, fn, fmt]) => { const per = V3.byCh(rows, fn); return [title, ...V3.CH.map(([k]) => fmt(per[k])), `<b>${fmt(fn(rows))}</b>`]; }))}</div>
        ${part('Income details', `made and paid out in ${mo}`, M.sales)}${part('Carry over details', `earlier orders paid out in ${mo}`, M.carryOver)}
        ${span ? '' : ((m) => `<div class="avoid">${R.h2('GMV, NMV and NMV after ads per day', window.ChannelTrend.period(m, 'en'))}${window.ChannelTrend.html(m, 'en')}</div>`)(trendOf(ym))}
        ${ads.length ? window.AdsCal.byDate(ads, 'Ads by date') : ''}</div>`,
      note: 'Income = GMV − platform fee − shipping − affiliate + subsidy. On paid orders, GMV is after refunds. Ad costs taken from an order are in the platform fee. Balance adjustments are not included.' };
  }

  function renderDashboard() {
    const v = $('#view-dashboard');
    if (!loaded) { v.innerHTML = '<p class="muted">Memuat…</p>'; return; }
    const t = today(), td = parse(t);
    if (!rk.ym) rk.ym = t.slice(0, 7);
    const M = v3Month(rk.ym), cards = v3Cards(M), tabs = v3Tabs(M), tab = tabs[rk.tab];

    // monthly target card in the sidebar + reminders for the bell
    const mRev = compute(`${t.slice(0, 7)}-01`, t).revenue;
    const target = window.A.settings.monthlyTarget || 0;
    const yday = addDays(t, -1), todo = [];
    coverage({ channels: [], inc: { byCh: {} } }).forEach((c) => {
      if (c.lastOrder && c.lastOrder < yday) todo.push({ mod: 'online', view: 'online', text: `File order ${c.label} terakhir ${fmtDate(c.lastOrder)}` });
      if (c.lastIncome && c.lastIncome < yday) todo.push({ mod: 'online', view: 'income', text: `File income ${c.label} terakhir ${fmtDate(c.lastIncome)}` });
    });
    if (budgetLast() && budgetLast().date < yday) todo.push({ mod: 'ads', view: 'adbudget', text: `Saldo iklan terakhir diisi ${fmtDate(budgetLast().date)}` });
    const lv = stockLevels();
    let low = 0;
    window.A.products.forEach((pr) => (pr.sizes.length ? pr.sizes : ['']).forEach((s) => { const c = lv[pr.id]?.[s]; if (c && c.in - c.sold <= lowLimit(pr)) low++; }));
    if (low) todo.push({ mod: 'mutasi', view: 'stock', text: `${num(low)} ukuran stoknya menipis atau habis` });
    const late = data.offline.filter((x) => x.status === 'completed' && x.payment !== 'lunas' && x.dueDate && x.dueDate < t).length;
    if (late) todo.push({ mod: 'offline', view: 'offline', text: `${num(late)} piutang lewat jatuh tempo` });
    for (let i = todo.length - 1; i >= 0; i--) if (!window.A.can(todo[i].mod)) todo.splice(i, 1);

    const q = rk.q.toLowerCase();
    const rows = tab.rows.filter((r) => (!rk.ch || r.ch === rk.ch) && (!q || `${r.id} ${r.product}`.toLowerCase().includes(q)));
    const days = buckets(M.from, M.to);
    const trend = trendOf(rk.ym);
    const total = V3.total(M.income).income, per = V3.byCh(M.income, (r) => V3.total(r).income);

    v.innerHTML = `
      <header class="gd-head">
        <div><h1>Ballop Summary Report</h1><p>${DAYS[td.getDay()]}, ${td.getDate()} ${MONTHS_LONG[td.getMonth()]} ${td.getFullYear()} · ${todo.length ? `${num(todo.length)} hal perlu dicek` : 'semua data aman'}</p></div>
        <span class="dh-actions"><button class="btn" id="reportCopy" type="button">⧉ Copy teks report</button><button class="btn icon-only" id="reportEdit" type="button" title="Atur tanggal, saldo & penutup teks report" aria-label="Atur teks report">✎</button><button class="btn" id="v3Pdf" type="button">⬇ PDF</button><button class="btn btn-export" id="v3Xls" type="button">⬇ Excel</button></span>
      </header>
      <div class="toolbar v3-bar">
        <h2>Sales Dashboard · ${monthName(rk.ym)} ${rk.ym.slice(0, 4)}</h2>
        <span class="v3-month"><button class="btn sm" type="button" data-ym="-1" aria-label="Bulan sebelumnya">‹</button><input class="field" type="month" id="v3Ym" value="${rk.ym}" max="${t.slice(0, 7)}" aria-label="Pilih bulan"><button class="btn sm" type="button" data-ym="1" aria-label="Bulan berikutnya"${rk.ym >= t.slice(0, 7) ? ' disabled' : ''}>›</button></span>
      </div>
      <div class="gd-top">
        <section class="panel solid"><div class="panel-head"><div><h2>Income per hari</h2><p>${money(total)} dari ${num(M.income.length)} pesanan cair · ${fmtDate(M.from)} – ${fmtDate(M.to)} · termasuk carry over</p></div>${window.A.can('online') && !window.A.me?.readOnly ? '<button class="btn sm primary" type="button" data-go="online">+ Import income</button>' : ''}</div><div class="chart" id="chMain"></div></section>
        <section class="panel solid"><div class="panel-head"><div><h2>Income per channel</h2><p>Income + carry over</p></div></div>${donut(V3.CH.map(([k]) => ({ label: SALES_CH[k].label, color: SALES_CH[k].color, v: per[k] })), total, 'income + carry over')}</section>
      </div>
      <div class="toolbar ct-head"><h2>GMV, NMV & NMV setelah iklan per tanggal</h2><span class="muted small">${window.ChannelTrend.period(trend, 'id')}</span></div>
      ${window.ChannelTrend.html(trend, 'id', 'panel solid')}
      <div class="v3-cards">${cards.map((c) => `<section class="kpi solid v3-card${c.hero ? ' hero' : ''}"><div class="k-label">${c.title}</div><div class="k-value">${c.value}</div><div class="k-src">${c.note}</div>
        <div class="v3-split">${V3.CH.map(([k, l]) => `<span><small><i style="background:${SALES_CH[k].color}"></i>${l === 'Tiktok' ? 'TikTok' : l}</small><b>${c.ch[k]}</b></span>`).join('')}</div></section>`).join('')}</div>
      <div class="sec-body"><section class="panel solid" style="margin-top:16px">
        <div class="filters-row"><div class="seg glass">${Object.entries(tabs).map(([k, s]) => `<button type="button" data-v3tab="${k}" class="${rk.tab === k ? 'on' : ''}" aria-pressed="${rk.tab === k}">${s.label} (${num(s.rows.length)})</button>`).join('')}</div><span class="spacer"></span>
          <select id="v3Ch" aria-label="Channel"><option value="">Semua channel</option>${V3.CH.map(([k]) => `<option value="${k}"${rk.ch === k ? ' selected' : ''}>${SALES_CH[k].label}</option>`).join('')}</select>
          <input type="search" id="v3Q" placeholder="Cari no. pesanan / produk…" aria-label="Cari no. pesanan atau produk" value="${esc(rk.q)}"></div>
        <p class="muted small" style="margin:0 0 10px">${tab.note}.${tab.income ? ' Income = GMV − Platform Fee − Ongkir − Affiliate + Subsidi. Potongan iklan per pesanan sudah masuk Platform Fee.' : ''}</p>
        ${v3Table(rows, tab.income, rk.limit)}
      </section>
      <p class="muted small v3-foot">Penyesuaian (iklan yang dipotong dari saldo, refund setelah dana cair) tidak dihitung di halaman ini. ${window.A.can('online') ? '<button class="btn sm" type="button" data-go="income">Lihat di Income data →</button>' : ''}</p></div>`;

    document.dispatchEvent(new CustomEvent('admin:status', { detail: { todo, rev: mRev, target, month: MONTHS_LONG[td.getMonth()] } }));
    mainChart($('#chMain'), days, (b) => M.income.reduce((a, r) => (r.paid >= b.from && r.paid <= b.to ? a + r.income : a), 0), 'Income');
    window.RawPopup?.bind(v);
    const again = (anim) => { renderDashboard(); if (anim) document.dispatchEvent(new CustomEvent(anim)); };
    const go = (ym) => { if (!/^\d{4}-\d{2}$/.test(ym) || ym > t.slice(0, 7)) return; Object.assign(rk, { ym, limit: 100 }); renderDashboard(); document.dispatchEvent(new CustomEvent('admin:loaded', { detail: 'dashboard' })); };
    $$('[data-ym]', v).forEach((b) => b.addEventListener('click', () => go(shiftYm(rk.ym, Number(b.dataset.ym)))));
    $('#v3Ym').addEventListener('change', (e) => go(e.target.value));
    $$('[data-v3tab]', v).forEach((b) => b.addEventListener('click', () => { Object.assign(rk, { tab: b.dataset.v3tab, limit: 100 }); again('admin:tab'); $(`[data-v3tab="${rk.tab}"]`, v).focus({ preventScroll: true }); }));
    $('#v3Ch').addEventListener('change', (e) => { Object.assign(rk, { ch: e.target.value, limit: 100 }); again(); $('#v3Ch').focus({ preventScroll: true }); });
    $('#v3Q').addEventListener('input', (e) => { Object.assign(rk, { q: e.target.value, limit: 100 }); clearTimeout(rk.t); rk.t = setTimeout(() => { if ($('#view-dashboard').hidden) return; renderDashboard(); const el = $('#v3Q'); el.focus({ preventScroll: true }); el.setSelectionRange(rk.q.length, rk.q.length); }, 300); });
    $('[data-more]', v)?.addEventListener('click', () => { rk.limit = Infinity; again(); });
    $$('[data-go]', v).forEach((b) => b.addEventListener('click', () => window.A.showView(b.dataset.go)));
    $('#v3Pdf').addEventListener('click', () => window.PdfReport.open(salesReport(rk.ym, true)));
    $('#v3Xls').addEventListener('click', () => exportV3(M).catch((e) => toast(e.message, true)));
    bindReport();
  }

  // ---------- ads budget: saldo per ad account, typed from each platform ----------
  const BUDGET = [['shopee', 'Shopee Ads', 'Saldo Iklan di Shopee Seller Centre'], ['shopeeExt', 'Shopee External Ads (Iklan Meta)', 'Meta Saldo Iklan di menu Iklan Meta Shopee'],
    ['tiktok', 'TikTok Ads', 'Available cash balance di Payment Portfolio'], ['metaCampaign', 'Meta Ads · saldo campaign', 'Akun "Campaign Ads" di Meta Billing'], ['metaCpas', 'Meta Ads · saldo CPAS', 'Akun "CPAS Shopee" di Meta Billing']];
  const budgetLast = () => [...(data.adbudget || [])].sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
  function budgetTab() {
    const list = [...(data.adbudget || [])].sort((a, b) => b.date.localeCompare(a.date));
    const L = list[0], prev = list[1];
    const tot = (x) => (x ? BUDGET.reduce((t, [k]) => t + (x[k] || 0), 0) : 0);
    const canW = window.A.can('ads') && !window.A.me?.readOnly;
    const card = ([k, l, src]) => `<div class="kpi solid"><div class="k-label">${esc(l)}</div><div class="k-value">${L ? money(L[k] || 0) : '–'}</div>${prev ? `<div class="k-delta">${fmtDate(prev.date)}: ${money(prev[k] || 0)}</div>` : ''}<div class="k-src">${esc(src)}</div></div>`;
    return `
      <div class="sec-head" style="--sec:#c2410c"><div><h2>Ads budget</h2><p>Sisa saldo tiap akun iklan, diisi dari dashboard masing-masing platform. ${L ? `Update terakhir ${fmtDate(L.date)}${L.updatedBy ? ` oleh ${esc(L.updatedBy)}` : ''}.` : 'Belum ada data.'}</p></div>${canW ? '<button class="btn sm btn-export" type="button" id="budgetAdd">+ Update saldo</button>' : ''}</div>
      <div class="kpis">
        <div class="kpi solid hero"><div class="k-label">Total saldo iklan</div><div class="k-value">${money(tot(L))}</div>${prev ? `<div class="k-delta">${fmtDate(prev.date)}: ${money(tot(prev))}</div>` : ''}</div>
        ${BUDGET.slice(0, 3).map(card).join('')}
        <div class="kpi solid"><div class="k-label">Meta Ads (total 2 saldo)</div><div class="k-value">${L ? money((L.metaCampaign || 0) + (L.metaCpas || 0)) : '–'}</div><div class="k-delta">campaign ${L ? money(L.metaCampaign || 0) : '–'} · CPAS ${L ? money(L.metaCpas || 0) : '–'}</div><div class="k-src">Meta Billing › Akun iklan</div></div>
        ${BUDGET.slice(3).map(card).join('')}
      </div>
      <section class="panel solid">
        <div class="panel-head"><h2>Riwayat saldo</h2><span class="muted small">${canW ? 'klik baris untuk ubah' : ''}</span></div>
        <div class="table-wrap"><table class="data">
          <thead><tr><th>Tanggal</th>${BUDGET.map(([, l]) => `<th class="num">${esc(l.replace(' (Iklan Meta)', ''))}</th>`).join('')}<th class="num">Total</th><th>Catatan</th></tr></thead>
          <tbody>${list.map((x) => `<tr ${canW ? `data-budget="${x.id}" style="cursor:pointer"` : ''}><td>${fmtDate(x.date)}</td>${BUDGET.map(([k]) => `<td class="num">${money(x[k] || 0)}</td>`).join('')}<td class="num"><b>${money(tot(x))}</b></td><td>${esc(x.note || '')}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Belum ada data saldo.</td></tr>'}</tbody>
        </table></div>
      </section>`;
  }
  // own sidebar page "Sisa saldo iklan": same content as the dashboard tab
  function renderBudgetPage() {
    const v = $('#view-adbudget');
    if (!v) return;
    v.innerHTML = budgetTab();
    $('#budgetAdd', v)?.addEventListener('click', () => budgetPopup());
    $$('[data-budget]', v).forEach((b) => b.addEventListener('click', () => budgetPopup(data.adbudget.find((x) => x.id === b.dataset.budget))));
  }
  function budgetPopup(rec) {
    const B0 = budgetLast();
    const r = rec || { date: today(), ...(B0 ? Object.fromEntries(BUDGET.map(([k]) => [k, B0[k] || 0])) : {}) };
    const box = document.createElement('div');
    box.className = 'raw-pop';
    box.innerHTML = `<div class="raw-card rep-pop bg-pop">
      <header><div><span class="muted small">Ads budget</span><h2>${rec ? 'Ubah' : 'Update'} saldo iklan</h2></div><button class="btn sm" type="button" data-close>✕</button></header>
      <div class="raw-body">
        <div class="bg-form">
          <label class="bg-field bg-wide"><span class="bg-label">Tanggal saldo</span><input type="date" id="bgDate" value="${esc(r.date)}"></label>
          ${BUDGET.map(([k, l, src]) => `<label class="bg-field"><span class="bg-label">${esc(l)}</span><span class="bg-money"><i>Rp</i><input type="text" inputmode="numeric" data-bg="${k}" value="${((n) => (n ? Math.round(n).toLocaleString('id-ID') : ''))(r[k])}" placeholder="0"></span><small>${esc(src)}</small></label>`).join('')}
          <div class="bg-field bg-total"><span class="bg-label">Total saldo</span><b id="bgTotal">–</b></div>
          <label class="bg-field bg-wide"><span class="bg-label">Catatan <em>(opsional)</em></span><input type="text" id="bgNote" value="${esc(r.note || '')}" placeholder="mis. setelah top up Shopee"></label>
        </div>
      </div>
      <footer>${rec ? '<button class="btn sm danger" type="button" id="bgDel">Hapus</button>' : ''}<span class="spacer"></span><button class="btn sm" type="button" data-close>Batal</button><button class="btn sm btn-export" type="button" id="bgSave">Simpan</button></footer>
    </div>`;
    document.body.appendChild(box);
    const close = () => box.remove();
    box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) close(); });
    const fmtIn = (el) => { const n = Number(el.value.replace(/[^0-9]/g, '')) || 0; el.value = n ? n.toLocaleString('id-ID') : ''; };
    const sumIn = () => { $('#bgTotal', box).textContent = money($$('[data-bg]', box).reduce((t, el) => t + (Number(el.value.replace(/[^0-9]/g, '')) || 0), 0)); };
    $$('[data-bg]', box).forEach((el) => el.addEventListener('input', () => { fmtIn(el); sumIn(); }));
    sumIn();
    const put = async (list) => { data.adbudget = await api('/api/adbudget', json('PUT', list)); close(); if (!$('#view-adbudget')?.hidden) renderBudgetPage(); else renderDashboard(); };
    $('#bgSave', box).addEventListener('click', async () => {
      const d = $('#bgDate', box).value; if (!d) { toast('Isi tanggal', true); return; }
      const x = { id: rec?.id || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())), date: d, note: $('#bgNote', box).value,
        updatedBy: window.A.me?.user?.name || window.A.me?.user?.username || '', updatedAt: new Date().toISOString().slice(0, 16) };
      $$('[data-bg]', box).forEach((el) => { x[el.dataset.bg] = Number(el.value.replace(/[^0-9]/g, '')) || 0; });
      // one record per date: saving a date that already exists replaces it
      const rest = (data.adbudget || []).filter((y) => y.id !== x.id && y.date !== d);
      try { await put([...rest, x]); toast('Saldo iklan disimpan'); } catch (e) { toast(e.message, true); }
    });
    $('#bgDel', box)?.addEventListener('click', async () => { if (!confirm('Hapus data saldo tanggal ini?')) return; try { await put(data.adbudget.filter((y) => y.id !== rec.id)); } catch (e) { toast(e.message, true); } });
  }

  // ---------- ringkasan: one summary of every source, used by the dashboard and the PDF report ----------
  const MARKET_CH = ['shopee', 'tiktok', 'tokopedia', 'lazada', 'blibli'];
  const offlineOf = (a, b) => {
    const rows = data.offline.filter((x) => x.date >= a && x.date <= b && x.status === 'completed');
    const t = { omzet: 0, units: 0, trx: new Set(), byType: {} };
    rows.forEach((x) => { t.omzet += x.qty * x.price - x.discount; t.units += x.qty; t.trx.add(x.invoice || x.id); t.byType[x.type || 'lainnya'] = (t.byType[x.type || 'lainnya'] || 0) + x.qty; });
    t.trx = t.trx.size;
    return t;
  };
  // period rows for trend tables: months for long ranges, weeks for mid, days for short
  function periodRows(from, to) {
    const out = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return out;
    const n = daysBetween(from, to);
    if (n > 62) {
      let d = parse(from); d = new Date(d.getFullYear(), d.getMonth(), 1);
      while (iso(d) <= to) {
        const end = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
        out.push({ from: iso(d) < from ? from : iso(d), to: end > to ? to : end, label: `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}` });
        d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      }
    } else {
      const step = n > 14 ? 7 : 1;
      for (let c = from; c <= to; c = addDays(c, step)) {
        const end = addDays(c, step - 1) > to ? to : addDays(c, step - 1);
        out.push({ from: c, to: end, label: step === 1 ? fmtDate(c) : `${fmtDay(c)} – ${fmtDay(end)}` });
      }
    }
    return out;
  }
  function summary(from, to) {
    const m = compute(from, to);
    const inc = computeIncome(from, to);
    const live = computeLive(from, to);
    const off = offlineOf(from, to);
    const allOrders = Object.values(m.byState).reduce((s, x) => s + x.all, 0);
    const channels = [...MARKET_CH, 'website', 'offline', 'other'].map((k) => {
      const o = m.byCh[k], s = m.byState[k], i = inc.byCh[k], a = m.byAd[k];
      if (!o && !s && !i && !a) return null;
      const c = { key: k, label: SALES_CH[k]?.label || k, color: SALES_CH[k]?.color || '#888', omzet: o?.revenue || 0, units: o?.units || 0, orders: o?.orders || 0,
        all: s?.all || 0, cancelled: s?.cancelled || 0, cancelValue: s?.cancelValue || 0, returned: s?.returned || 0, gmv: i?.price || 0, net: i?.payout || 0, fees: Math.abs(i?.fees || 0),
        adSpend: a?.spend || 0, adRevenue: a?.revenue || 0, topup: Math.abs(i?.topup || 0) };
      // contribution margin: money in (payout, or omzet for channels without a payout file) − HPP − ad spend
      const base = k === 'offline' || !i ? c.omzet : c.net + (c.adSpend ? c.topup : 0);
      c.base = base; c.hpp = (k === 'offline' || !i ? c.omzet : c.gmv) * cogsRate();
      c.margin = base - c.hpp - c.adSpend;
      return c;
    }).filter(Boolean);
    const adOnly = Object.entries(m.byAd).filter(([k]) => !channels.some((c) => c.key === k)).map(([k, a]) => ({ key: k, label: ADS_CH[k]?.label || k, spend: a.spend, revenue: a.revenue }));
    const trend = periodRows(from, to).map((b) => {
      const x = compute(b.from, b.to), y = computeIncome(b.from, b.to), l = computeLive(b.from, b.to);
      return { ...b, byCh: Object.fromEntries(Object.entries(x.byCh).map(([k, c]) => [k, c.revenue])), omzet: x.revenue, orders: x.orders, units: x.units, gmv: y.price, net: y.payout, fees: Math.abs(y.fees), ads: x.adSpend, adRev: x.adRevenue, live: l.gmv, offline: offlineOf(b.from, b.to).omzet };
    });
    // product groups: catalog name, or the listing name without its size suffix
    const prod = {};
    Object.entries(m.byProduct).forEach(([id, x]) => {
      const pr = product(id), name = pr ? pr.name : pname(id).replace(/\s*\((?:EU\s*)?\d+(?:[.,]\d+)?\)\s*$/i, '').replace(/\s+[–-]\s+Sepatu.*$/i, '').trim();
      const g = prod[name] = prod[name] || { name, revenue: 0, units: 0, color: pr?.color };
      g.revenue += x.revenue; g.units += x.units;
    });
    const products = Object.values(prod).sort((a, b) => b.units - a.units || b.revenue - a.revenue);
    const hpp = inc.price * cogsRate();
    const td = parse(today()), mStart = iso(new Date(td.getFullYear(), td.getMonth(), 1)), mDays = new Date(td.getFullYear(), td.getMonth() + 1, 0).getDate();
    const mtd = compute(mStart, today()), mtdOff = offlineOf(mStart, today()).omzet;
    const st = window.A.settings || {};
    const targets = [['shopee', st.targetShopee], ['tiktok', st.targetTiktok], ['tokopedia', st.targetTokopedia], ['offline', st.targetOffline]].filter(([, t]) => t > 0)
      .map(([k, t]) => { const v = k === 'offline' ? mtdOff : (mtd.byCh[k]?.revenue || 0); return { key: k, label: SALES_CH[k]?.label || k, color: SALES_CH[k]?.color || '#888', target: t, value: v, pct: v / t, projected: (v / td.getDate()) * mDays }; });
    const targetMonth = `${MONTHS_LONG[td.getMonth()]} ${td.getFullYear()}`, dayPct = td.getDate() / mDays;
    const back = topupBack(inc, m);
    const profit = inc.payout + back - hpp - m.adSpend - m.expenses;
    return { from, to, m, inc, live, off, allOrders, channels, adOnly, trend, products, hpp, profit, back, targets, targetMonth, dayPct,
      allFees: inc.price - inc.payout, allFeeRate: inc.price ? (inc.price - inc.payout) / inc.price : NaN,
      cancelRate: allOrders ? (m.cancelled + m.returnOrders) / allOrders : NaN, feeRate: inc.price ? Math.abs(inc.fees) / inc.price : NaN };
  }

  // where each number comes from, and how far each channel's files reach
  const SRC = {
    omzet: 'Export order marketplace · status selesai + diproses · tanggal pesanan dibuat',
    gmv: 'Export income (dana dilepas) · harga produk pesanan yang dananya sudah masuk',
    net: 'Export income · total penghasilan per pesanan setelah semua potongan · tanggal dana dilepas',
    fee: 'Export income · jumlah potongan biaya marketplace (admin, layanan, program, transaksi)',
    orders: 'Export order · pesanan selesai + diproses · unit = jumlah pasang',
    aov: 'Omzet pesanan ÷ jumlah pesanan',
    ads: 'Seller Centre Shopee & TikTok (GMV Max) + input manual Meta, CPAS, TikTok Ads Manager',
    ratio: 'Penghasilan bersih ÷ GMV kotor (keduanya dari export income)',
    offline: 'Menu Penjualan offline · transaksi selesai · qty keluar',
  };
  function coverage(S) {
    const last = (rows, ch, day) => rows.filter((r) => r.channel === ch).map(day).filter(Boolean).sort().pop() || '';
    return MARKET_CH.map((k) => {
      const lo = last(data.orders, k, (r) => r.date), li = last(data.settlements, k, payDay);
      if (!lo && !li) return null;
      const c = S.channels.find((x) => x.key === k) || {};
      return { key: k, label: SALES_CH[k]?.label || k, color: SALES_CH[k]?.color || '#888', lastOrder: lo, lastIncome: li, orders: c.orders || 0, incOrders: S.inc.byCh[k]?.orders || 0 };
    }).filter(Boolean);
  }
  // [regex, type, English explanation, Indonesian explanation]
  const FEE_INFO = [
    [/^Biaya Administrasi/i, 'fee', 'Shopee admin fee per sold item (incl. 11% VAT)', 'Biaya admin Shopee per produk terjual (termasuk PPN 11%)'],
    [/Gratis Ongkir XTRA/i, 'fee', 'Free Shipping XTRA program fee', 'Biaya program Gratis Ongkir XTRA'],
    [/Layanan Promo XTRA/i, 'fee', 'Promo XTRA program fee (cashback program)', 'Biaya program Promo XTRA (cashback)'],
    [/Shopee Video XTRA/i, 'fee', 'Shopee Video XTRA program fee', 'Biaya program Shopee Video XTRA'],
    [/Komisi AMS/i, 'fee', 'Shopee affiliate (AMS) commission', 'Komisi affiliate Shopee (AMS)'],
    [/^Biaya Pembayaran/i, 'fee', 'Payment processing fee', 'Biaya pembayaran'],
    [/^Biaya Transaksi/i, 'fee', 'Transaction fee', 'Biaya transaksi'],
    [/Proses Pesanan|Order processing fee/i, 'fee', 'Order processing fee per order', 'Biaya proses per pesanan'],
    [/Platform commission/i, 'fee', 'TikTok/Tokopedia platform commission', 'Komisi platform TikTok/Tokopedia'],
    [/Dynamic commission/i, 'fee', 'Dynamic commission (category-based)', 'Komisi dinamis (sesuai kategori)'],
    [/Mall service fee/i, 'fee', 'Mall (official store) service fee', 'Biaya layanan Mall'],
    [/Growth Xtra Program Super/i, 'fee', 'Growth Xtra Super program fee', 'Biaya program Growth Xtra Super'],
    [/Growth Xtra Program/i, 'fee', 'Growth Xtra program fee', 'Biaya program Growth Xtra'],
    [/Additional marketing benefits/i, 'fee', 'Additional marketing benefits package', 'Biaya paket benefit marketing tambahan'],
    [/Affiliate Shop Ads/i, 'fee', 'Affiliate Shop Ads commission', 'Komisi affiliate Shop Ads'],
    [/Affiliate Commission/i, 'fee', 'Affiliate (creator) commission', 'Komisi affiliate (kreator)'],
    [/Logistics service fee/i, 'fee', 'Logistics service fee', 'Biaya layanan logistik'],
    [/Income Tax|Pajak/i, 'tax', 'Income tax (PPh 22) withheld by the platform', 'PPh 22 yang dipotong platform'],
    [/Isi Saldo Otomatis|GMV payment for TikTok Ads/i, 'ads', 'Ad spend paid automatically from earnings', 'Biaya iklan yang dipotong otomatis dari penghasilan'],
    [/Voucher/i, 'voucher', 'Vouchers funded by the seller', 'Voucher yang ditanggung penjual'],
    [/Refund|Pengembalian/i, 'refund', 'Refunds to buyers (returns / cancellations after payout)', 'Pengembalian dana ke pembeli'],
    [/Ongkos Kirim|Ongkir|Shipping|Logistics reimbursement|Gratis Ongkir dari Shopee/i, 'shipping', 'Shipping paid by buyer / platform minus what the courier charged', 'Ongkir dari pembeli/platform dikurangi biaya kurir'],
    [/Diskon Produk dari Shopee/i, 'subsidy', 'Product discount funded by Shopee (added back)', 'Diskon produk yang ditanggung Shopee (dikembalikan)'],
  ];
  const FEE_TYPE = { fee: ['Marketplace fee', 'Fee marketplace'], ads: ['Ads (auto-deducted)', 'Iklan (potong otomatis)'], voucher: ['Seller voucher', 'Voucher penjual'], refund: ['Refund', 'Refund'], shipping: ['Shipping (net)', 'Ongkir (netto)'], tax: ['Tax', 'Pajak'], subsidy: ['Platform subsidy', 'Subsidi platform'], other: ['Other', 'Lainnya'] };
  const feeInfo = (k) => FEE_INFO.find(([re]) => re.test(k)) || [null, 'other', '', ''];


  // ---------- daily report text (WhatsApp) ----------
  // ad saldo and the closing line are typed by hand and remembered in this browser only (never in the code)
  const SALDO = [['shopee', 'Sisa saldo iklan shopee'], ['tiktok', 'Sisa saldo iklan tiktok'], ['cpas', 'Sisa saldo iklan CPAS shopee']];
  const FOOTER = 'Semua data tersebut bisa diakses dan dilihat melalui : https://ballop.web.id/admin menggunakan user name : ballop dan password : ';
  const repGet = () => { try { return JSON.parse(localStorage.getItem('ballopReport') || '{}'); } catch { return {}; } };
  const longDate = (s) => { const d = parse(s); return `${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`; };
  // the report uses comma thousands (Rp 2,576,481) and a dot for decimals, unlike the rest of the admin
  const repMoney = (n) => `Rp ${Math.round(n || 0).toLocaleString('en-US')}`;
  const repRatio = (n) => (Number.isFinite(n) && n > 0 ? `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}×` : '–');
  // "1500000" or "1.500.000" -> "Rp 1,500,000"; anything else is kept as typed
  const saldoText = (v) => { const n = Number(String(v).replace(/[^0-9]/g, '')); return /^[\s\d.,rpRP]*$/.test(v) && n ? repMoney(n) : v; };
  // the report date is the end of the selected range; totals are month-to-date up to that date
  // WhatsApp report = the Ringkasan numbers for the selected period, online channels only (offline left out)
  function reportText() {
    const r = repGet();
    const S = summary(range.from, range.to);
    const on = (X) => {
      const chs = X.channels.filter((c) => c.key !== 'offline');
      const t = chs.reduce((o, c) => { ['omzet', 'orders', 'units', 'all', 'cancelled', 'returned', 'gmv', 'net', 'fees', 'adSpend', 'adRevenue', 'margin'].forEach((k) => { o[k] += c[k] || 0; }); return o; },
        { omzet: 0, orders: 0, units: 0, all: 0, cancelled: 0, returned: 0, gmv: 0, net: 0, fees: 0, adSpend: 0, adRevenue: 0, margin: 0 });
      // ads that belong to no sales channel (Meta, Google) still count as online ad spend
      X.adOnly.forEach((x) => { t.adSpend += x.spend; t.adRevenue += x.revenue; t.margin -= x.spend; });
      t.chs = chs; t.profit = t.margin - X.m.expenses;
      return t;
    };
    const c = on(S);
    // numbered like the original daily report, full rupiah amounts, short enough for one WhatsApp message
    const pc = (x) => (Number.isFinite(x) ? `${(x * 100).toLocaleString('en-US', { maximumFractionDigits: 1 })}%` : '–');
    const period = range.from === range.to ? longDate(range.from) : `${longDate(range.from)} – ${longDate(range.to)}`;
    const top = S.products.slice(0, 3);
    let n = 0;
    const L = (txt) => `${++n}. ${txt}`;
    return [
      `Selamat pagi mister, berikut report Ballop E-Commerce periode ${period} :`, '',
      '*Ringkasan online (Shopee, TikTok Shop, Tokopedia)*',
      L(`Order value : ${repMoney(c.omzet)}`),
      L(`Jumlah pesanan : ${num(c.orders)} pesanan (${num(c.units)} pasang)`),
      L(`AOV : ${c.orders ? repMoney(c.omzet / c.orders) : '-'}`),
      L(`Pesanan batal : ${num(c.cancelled)} pesanan (${repMoney(S.m.cancelValue)})`),
      L(`Income value : ${repMoney(c.net)}`),
      L(`Biaya iklan : ${repMoney(c.adSpend)}`),
      L(`GMV iklan : ${repMoney(c.adRevenue)}`),
      L(`ROAS iklan : ${repRatio(c.adSpend ? c.adRevenue / c.adSpend : NaN)}`),
      ...(S.live.sessions ? [L(`TikTok LIVE : ${repMoney(S.live.gmv)} (${num(S.live.sessions)} sesi)`)] : []),
      ...SALDO.map(([k, l]) => { const b = budgetLast(), bk = { shopee: 'shopee', tiktok: 'tiktok', cpas: 'metaCpas' }[k]; return L(`${l} : ${saldoText(r[k] || '') || (b && b[bk] ? repMoney(b[bk]) : '-')}`); }),
      ...(top.length ? ['', '*Produk terlaris*', ...top.map((x, i) => `${i + 1}. ${x.name} : ${num(x.units)} pasang`)] : []),
    ].join('\n');
  }
  const copyReport = async () => { try { await navigator.clipboard.writeText(reportText()); toast('Teks report disalin'); } catch { toast('Tidak bisa menyalin', true); } };
  // saldo iklan + closing line live in a small popup instead of a panel on the page
  function reportPopup() {
    const r = repGet();
    const box = document.createElement('div');
    box.className = 'raw-pop';
    box.innerHTML = `<div class="raw-card rep-pop">
      <header><div><span class="muted small">Teks daily report</span><h2>Atur saldo & penutup</h2></div><button class="btn sm" type="button" data-close>✕</button></header>
      <div class="raw-body">
        <p class="muted small" style="margin-top:0">Hanya channel online (offline tidak ikut). Angka teks ini memakai hitungan daily report, bukan format Sales v3.</p>
        <div class="row"><label>Dari tanggal<input type="date" data-repday="from" value="${range.from}"></label><label>Sampai tanggal<input type="date" data-repday="to" value="${range.to}"></label></div>
        <div class="row three">${SALDO.map(([k, l]) => `<label>${l}<input type="text" inputmode="numeric" data-rep="${k}" value="${esc(r[k] || '')}" placeholder="mis. 1500000"></label>`).join('')}</div>
        <pre class="report-text" id="reportText"></pre>
      </div>
      <footer><span class="spacer"></span><button class="btn sm" type="button" data-close>Tutup</button><button class="btn sm btn-export" type="button" id="repCopy2">⧉ Copy teks report</button></footer>
    </div>`;
    document.body.appendChild(box);
    const show = () => { $('#reportText', box).textContent = reportText(); };
    show();
    $$('[data-rep]', box).forEach((el) => el.addEventListener('input', () => {
      const x = repGet(); x[el.dataset.rep] = el.value;
      try { localStorage.setItem('ballopReport', JSON.stringify(x)); } catch {}
      show();
    }));
    $$('[data-repday]', box).forEach((el) => el.addEventListener('change', () => {
      const f = $('[data-repday=from]', box).value, to = $('[data-repday=to]', box).value;
      if (f && to && f <= to) { setRange('custom', f, to); show(); }
    }));
    $('#repCopy2', box).addEventListener('click', copyReport);
    box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) box.remove(); });
  }
  function bindReport() {
    $('#reportCopy').addEventListener('click', copyReport);
    $('#reportEdit').addEventListener('click', reportPopup);
  }


  // ---------- CSV ----------
  const csvCell = (v) => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const toCsv = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\n');
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', q = false;
    const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim()));
  }
  const findProduct = (v) => {
    const s = String(v || '').trim().toLowerCase();
    return window.A.products.find((p) => p.id.toLowerCase() === s || (p.sku || '').toLowerCase() === s || `${p.name} ${p.series}`.toLowerCase() === s);
  };
  const normChannel = (v, map) => {
    const s = String(v || '').toLowerCase();
    if (map === ADS_CH && /(meta|facebook|fb|instagram|ig)/.test(s)) return 'meta';
    if (/shopee/.test(s)) return 'shopee';
    if (/tiktok|tik tok/.test(s)) return 'tiktok';
    if (/lazada/.test(s)) return 'lazada';
    if (/blibli/.test(s)) return 'blibli';
    if (map === SALES_CH && /tokopedia|tokped/.test(s)) return 'tokopedia';
    if (map === ADS_CH && /google/.test(s)) return 'google';
    if (map === SALES_CH && /(web|wa|whatsapp)/.test(s)) return 'website';
    if (map === SALES_CH && /(offline|event|toko)/.test(s)) return 'offline';
    return 'other';
  };
  const toNum = (v) => Number(String(v ?? '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;
  const toIso = (v) => {
    const s = String(v || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : today();
  };

  // ---------- ledger configs ----------
  const productOptions = () => window.A.products.map((p) => [p.id, `${p.sku ? `${p.sku} · ` : ''}${p.name} ${p.series}`]);
  const sizeOptions = (pid) => { const p = product(pid); return (p && p.sizes.length ? p.sizes : ['']).map((s) => [s, s || '—']); };
  const chBadge = (map, k) => `<span class="ch"><i style="background:${(map[k] || map.other).color}"></i>${(map[k] || map.other).label}</span>`;

  const LEDGERS = {
    sales: {
      title: 'Penjualan', sub: 'Catat order dari Shopee, TikTok Shop, website, dan offline. Satu baris = satu produk dalam order.',
      add: '+ Catat penjualan', map: SALES_CH,
      fields: [
        { k: 'date', label: 'Tanggal', type: 'date', half: 1 },
        { k: 'channel', label: 'Channel', type: 'select', options: () => Object.entries(SALES_CH).map(([k, c]) => [k, c.label]), half: 1 },
        { k: 'orderId', label: 'No. order (opsional)', half: 1 },
        { k: 'status', label: 'Status', type: 'select', options: () => Object.entries(STATUS), half: 1 },
        { k: 'qty', label: 'Jumlah (pasang)', type: 'number', min: 1, def: 1, half: 1 },
        { k: 'price', label: 'Harga satuan', type: 'number', step: 1000, half: 1 },
        { k: 'discount', label: 'Diskon / voucher (total)', type: 'number', step: 1000, half: 1 },
        { k: 'fee', label: 'Fee marketplace (total)', type: 'number', step: 100, half: 1 },
        { k: 'shipping', label: 'Ongkir ditanggung toko', type: 'number', step: 1000, half: 1 },
        { k: 'note', label: 'Catatan' },
      ],
      onChange(f, k) {
        if (k === 'productId') {
          const p = product(f.productId.value);
          fillSelect(f.size, sizeOptions(f.productId.value));
          if (p) f.price.value = p.price;
        }
      },
      summary: (f) => {
        const net = (Number(f.qty.value) || 0) * (Number(f.price.value) || 0) - (Number(f.discount.value) || 0);
        const fee = Number(f.fee.value) || 0;
        return `Omzet ${money(net)} · bersih setelah fee ${money(net - fee - (Number(f.shipping.value) || 0))}`;
      },
      columns: [
        { label: 'Tanggal', get: (r) => fmtDate(r.date) },
        { label: 'Channel', get: (r) => chBadge(SALES_CH, r.channel) },
        { label: 'Order', get: (r) => esc(r.orderId || '–') },
        { label: 'Produk', get: (r) => esc(pname(r.productId)) },
        { label: 'Ukuran', get: (r) => esc(r.size || '–') },
        { label: 'Qty', num: true, get: (r) => num(r.qty), sum: (r) => r.qty },
        { label: 'Omzet', num: true, get: (r) => money(lineNet(r)), sum: (r) => lineNet(r), fmt: money },
        { label: 'Fee', num: true, get: (r) => money(r.fee), sum: (r) => r.fee, fmt: money },
        { label: 'Status', get: (r) => `<span class="badge ${r.status === 'completed' ? 'live' : r.status === 'returned' ? 'warn' : 'bad'}">${STATUS[r.status]}</span>` },
      ],
      filters: ['channel', 'product', 'status'],
      csv: ['date', 'channel', 'orderId', 'sku', 'size', 'qty', 'price', 'discount', 'fee', 'shipping', 'status', 'note'],
    },
    ads: {
      title: 'Iklan', sub: 'Catat spending iklan harian per channel. Isi order & revenue dari dashboard iklan (atribusi platform).',
      add: '+ Catat iklan', map: ADS_CH,
      fields: [
        { k: 'date', label: 'Tanggal', type: 'date', half: 1 },
        { k: 'channel', label: 'Channel', type: 'select', options: () => Object.entries(ADS_CH).map(([k, c]) => [k, c.label]), half: 1 },
        { k: 'campaign', label: 'Nama campaign', type: 'select', options: (f, row) => [...new Set([...ADS_CAMPAIGNS, row?.campaign].filter(Boolean))].map((c) => [c, c]) },
        { k: 'spend', label: 'Spending (cost)', type: 'number', step: 1000, half: 1 },
        { k: 'orders', label: 'Order (atribusi / SKU order)', type: 'number', half: 1 },
        { k: 'revenue', label: 'Revenue (atribusi / gross revenue)', type: 'number', step: 1000 },
        { k: 'impressions', label: 'Impresi', type: 'number', half: 1 },
        { k: 'clicks', label: 'Klik', type: 'number', half: 1 },
        { k: 'note', label: 'Catatan' },
      ],
      // GMV Max only reports cost, orders and revenue: hide impressions/clicks for it
      sync: (f) => {
        const gmv = isGmvMax(f.campaign.value);
        f.impressions.closest('.row').hidden = gmv;
        if (gmv) { f.impressions.value = ''; f.clicks.value = ''; if (f.channel.value !== 'tiktok' && ADS_CH.tiktok) f.channel.value = 'tiktok'; }
      },
      summary: (f) => {
        const sp = Number(f.spend.value) || 0, cl = Number(f.clicks.value) || 0, im = Number(f.impressions.value) || 0, rv = Number(f.revenue.value) || 0, od = Number(f.orders.value) || 0;
        if (isGmvMax(f.campaign.value)) return `Cost per order ${od ? money(sp / od) : '–'} · ROI ${ratio(sp ? rv / sp : NaN)}`;
        return `CTR ${pct(im ? cl / im : NaN)} · CPC ${cl ? money(sp / cl) : '–'} · ROAS ${ratio(sp ? rv / sp : NaN)}`;
      },
      columns: [
        { label: 'Tanggal', get: (r) => fmtDate(r.date) },
        { label: 'Channel', get: (r) => chBadge(ADS_CH, r.channel) },
        { label: 'Campaign', get: (r) => esc(r.campaign || '–') },
        { label: 'Spend', num: true, get: (r) => money(r.spend), sum: (r) => r.spend, fmt: money },
        { label: 'Impresi', num: true, get: (r) => num(r.impressions), sum: (r) => r.impressions },
        { label: 'Klik', num: true, get: (r) => num(r.clicks), sum: (r) => r.clicks },
        { label: 'CTR', num: true, get: (r) => pct(r.impressions ? r.clicks / r.impressions : NaN) },
        { label: 'Order', num: true, get: (r) => num(r.orders), sum: (r) => r.orders },
        { label: 'Revenue', num: true, get: (r) => money(r.revenue), sum: (r) => r.revenue, fmt: money },
        { label: 'ROAS', num: true, get: (r) => ratio(r.spend ? r.revenue / r.spend : NaN) },
      ],
      filters: ['channel'],
      csv: ['date', 'channel', 'campaign', 'spend', 'impressions', 'clicks', 'orders', 'revenue', 'note'],
    },
    expenses: {
      title: 'Biaya operasional', sub: 'Biaya di luar iklan: gaji, packaging, sewa, event, KOL. Masuk ke laba rugi.',
      add: '+ Catat biaya',
      fields: [
        { k: 'date', label: 'Tanggal', type: 'date', half: 1 },
        { k: 'category', label: 'Kategori', type: 'select', options: () => EXP_CATS.map((c) => [c, c]), half: 1 },
        { k: 'amount', label: 'Jumlah', type: 'number', step: 1000 },
        { k: 'note', label: 'Keterangan' },
      ],
      columns: [
        { label: 'Tanggal', get: (r) => fmtDate(r.date) },
        { label: 'Kategori', get: (r) => esc(r.category) },
        { label: 'Keterangan', get: (r) => esc(r.note || '–') },
        { label: 'Jumlah', num: true, get: (r) => money(r.amount), sum: (r) => r.amount, fmt: money },
      ],
      filters: ['category'],
      csv: ['date', 'category', 'amount', 'note'],
    },
    stock: {
      title: 'Riwayat barang masuk & keluar', add: '+ Catat barang',
      fields: [
        { k: 'date', label: 'Tanggal', type: 'date', half: 1 },
        { k: 'type', label: 'Jenis', type: 'select', options: () => Object.entries(MOVE), half: 1 },
        { k: 'warehouse', label: 'Gudang / lokasi', half: 1, list: () => warehouses() },
        { k: 'ref', label: 'No. dokumen (PO / DO / surat jalan)', half: 1 },
        { k: 'productId', label: 'Produk', type: 'select', options: productOptions },
        { k: 'size', label: 'Ukuran', type: 'select', options: (f) => [['*', 'Semua ukuran (jumlah per ukuran)'], ...sizeOptions(f.productId.value)], half: 1 },
        { k: 'qty', label: 'Jumlah (penyesuaian boleh minus)', type: 'number', step: 1, def: 1, half: 1, allowNeg: true },
        { k: 'party', label: 'Supplier / tujuan', half: 1 },
        { k: 'cost', label: 'Harga modal per pasang', type: 'number', step: 1000, half: 1 },
        { k: 'note', label: 'Catatan' },
      ],
      onChange(f, k) {
        if (k === 'productId') {
          fillSelect(f.size, [['*', 'Semua ukuran (jumlah per ukuran)'], ...sizeOptions(f.productId.value)]);
          const p = product(f.productId.value);
          if (p && !Number(f.cost.value)) f.cost.value = p.cost || '';
        }
      },
      columns: [
        { label: 'Tanggal', get: (r) => fmtDate(r.date) },
        { label: 'Jenis', get: (r) => `<span class="badge ${r.type === 'in' ? 'live' : r.type === 'out' ? 'bad' : 'warn'}">${MOVE[r.type]}</span>` },
        { label: 'Gudang', get: (r) => esc(r.warehouse || '–') },
        { label: 'Dokumen', get: (r) => esc(r.ref || '–') },
        { label: 'Produk', get: (r) => esc(pname(r.productId)) },
        { label: 'Ukuran', get: (r) => esc(r.size || '–') },
        { label: 'Qty', num: true, get: (r) => { const q = r.type === 'out' ? -Math.abs(r.qty) : r.qty; return q > 0 ? `+${num(q)}` : num(q); }, sum: (r) => (r.type === 'out' ? -Math.abs(r.qty) : r.qty) },
        { label: 'Supplier / tujuan', get: (r) => esc(r.party || '') },
        { label: 'Modal / pasang', num: true, get: (r) => (r.cost ? money(r.cost) : '–') },
        { label: 'Catatan', get: (r) => esc(r.note || '') },
      ],
      filters: ['product', { k: 'type', label: 'Semua jenis', options: () => Object.entries(MOVE) }],
      csv: ['date', 'type', 'warehouse', 'ref', 'sku', 'size', 'qty', 'party', 'cost', 'note'],
    },

    offline: {
      title: 'Penjualan offline', sub: 'Toko, distributor, reseller, dan event. Stok gudang sendiri otomatis berkurang.',
      add: '+ Catat penjualan offline',
      fields: [
        { k: 'date', label: 'Tanggal', type: 'date', half: 1 },
        { k: 'type', label: 'Jenis', type: 'select', options: () => Object.entries(OFF_TYPES), half: 1 },
        { k: 'outlet', label: 'Nama toko / distributor', half: 1, list: () => [...new Set(data.offline.map((r) => r.outlet).filter(Boolean))] },
        { k: 'invoice', label: 'No. invoice / nota', half: 1 },
        { k: 'qty', label: 'Jumlah (pasang)', type: 'number', min: 1, def: 1, half: 1 },
        { k: 'price', label: 'Harga satuan', type: 'number', step: 1000, half: 1 },
        { k: 'discount', label: 'Diskon (total)', type: 'number', step: 1000, half: 1 },
        { k: 'payment', label: 'Pembayaran', type: 'select', options: () => Object.entries(PAY), half: 1 },
        { k: 'dueDate', label: 'Jatuh tempo (kalau tempo)', type: 'date', optional: 1, half: 1 },
        { k: 'status', label: 'Status', type: 'select', options: () => Object.entries(STATUS) },
        { k: 'note', label: 'Catatan' },
      ],
      summary: (f) => `Total ${money((Number(f.qty.value) || 0) * (Number(f.price.value) || 0) - (Number(f.discount.value) || 0))}`,
      columns: [
        { label: 'Tanggal', get: (r) => fmtDate(r.date) },
        { label: 'Jenis', get: (r) => OFF_TYPES[r.type] },
        { label: 'Toko / distributor', get: (r) => esc(r.outlet || '–') },
        { label: 'Invoice', get: (r) => esc(r.invoice || '–') },
        { label: 'Qty', num: true, get: (r) => num(r.qty), sum: (r) => r.qty },
        { label: 'Total', num: true, get: (r) => money(r.qty * r.price - r.discount), sum: (r) => r.qty * r.price - r.discount, fmt: money },
        { label: 'Bayar', get: (r) => `<span class="badge ${r.payment === 'lunas' ? 'live' : r.payment === 'tempo' ? 'warn' : 'bad'}">${PAY[r.payment]}${r.payment === 'tempo' && r.dueDate ? ` · ${fmtDay(r.dueDate)}` : ''}</span>` },
        { label: 'Status', get: (r) => `<span class="badge ${r.status === 'completed' ? 'live' : 'warn'}">${STATUS[r.status]}</span>` },
      ],
      filters: ['status', { k: 'type', label: 'Semua jenis', options: () => Object.entries(OFF_TYPES) }, { k: 'payment', label: 'Semua pembayaran', options: () => Object.entries(PAY) }],
      csv: ['date', 'type', 'outlet', 'invoice', 'qty', 'price', 'discount', 'payment', 'dueDate', 'status', 'note'],
    },

    stock3pl: {
      title: 'Riwayat laporan stok 3PL', add: '+ Input stok 3PL',
      fields: [
        { k: 'date', label: 'Tanggal laporan', type: 'date', half: 1 },
        { k: 'warehouse', label: 'Nama gudang 3PL', half: 1, list: () => warehouses() },
        { k: 'productId', label: 'Produk', type: 'select', options: () => [['', '— pakai SKU / nama di bawah —'], ...productOptions()] },
        { k: 'sku', label: 'SKU', half: 1 },
        { k: 'size', label: 'Ukuran', half: 1 },
        { k: 'name', label: 'Nama barang (kalau tidak ada di daftar produk)' },
        { k: 'available', label: 'Tersedia', type: 'number', half: 1 },
        { k: 'reserved', label: 'Dipesan / reserved', type: 'number', half: 1 },
        { k: 'damaged', label: 'Rusak', type: 'number', half: 1 },
        { k: 'note', label: 'Catatan', half: 1 },
      ],
      onChange(f, k) { if (k === 'productId') { const p = product(f.productId.value); if (p) { f.sku.value = p.sku || ''; f.name.value = `${p.name} ${p.series}`; } } },
      columns: [
        { label: 'Tanggal', get: (r) => fmtDate(r.date) },
        { label: 'Gudang', get: (r) => esc(r.warehouse) },
        { label: 'SKU', get: (r) => esc(r.sku || '–') },
        { label: 'Barang', get: (r) => esc(itemName(r)) },
        { label: 'Ukuran', get: (r) => esc(r.size || '–') },
        { label: 'Tersedia', num: true, get: (r) => num(r.available), sum: (r) => r.available },
        { label: 'Reserved', num: true, get: (r) => num(r.reserved), sum: (r) => r.reserved },
        { label: 'Rusak', num: true, get: (r) => num(r.damaged), sum: (r) => r.damaged },
      ],
      filters: [{ k: 'warehouse', label: 'Semua gudang', options: () => warehouses().map((w) => [w, w]) }],
      csv: ['date', 'warehouse', 'sku', 'name', 'size', 'available', 'reserved', 'damaged', 'note'],
    },

    kol: {
      title: 'KOL seeding', sub: 'Pengiriman produk ke KOL, progres konten, dan hasil posting.',
      add: '+ Tambah KOL',
      fields: [
        { k: 'date', label: 'Tanggal kirim', type: 'date', half: 1 },
        { k: 'platform', label: 'Platform', type: 'select', options: () => Object.entries(PLATFORM), half: 1 },
        { k: 'name', label: 'Nama KOL', half: 1 },
        { k: 'handle', label: 'Username (@)', half: 1 },
        { k: 'followers', label: 'Followers', type: 'number', half: 1 },
        { k: 'cost', label: 'Fee / biaya (0 kalau barter)', type: 'number', step: 1000, half: 1 },
        { k: 'productId', label: 'Produk dikirim', type: 'select', options: productOptions },
        { k: 'size', label: 'Ukuran', type: 'select', options: (f) => sizeOptions(f.productId.value), half: 1 },
        { k: 'qty', label: 'Jumlah', type: 'number', min: 1, def: 1, half: 1 },
        { k: 'shipStatus', label: 'Status kirim', type: 'select', options: () => Object.entries(SHIP), half: 1 },
        { k: 'resi', label: 'No. resi', half: 1 },
        { k: 'contentStatus', label: 'Status konten', type: 'select', options: () => Object.entries(CONTENT), half: 1 },
        { k: 'dueDate', label: 'Deadline posting', type: 'date', optional: 1, half: 1 },
        { k: 'postDate', label: 'Tanggal posting', type: 'date', optional: 1, half: 1 },
        { k: 'postUrl', label: 'Link postingan', half: 1 },
        { k: 'views', label: 'Views', type: 'number', half: 1 },
        { k: 'likes', label: 'Likes', type: 'number', half: 1 },
        { k: 'comments', label: 'Komentar', type: 'number', half: 1 },
        { k: 'shares', label: 'Share / save', type: 'number', half: 1 },
        { k: 'note', label: 'Catatan' },
      ],
      summary: (f) => { const v = Number(f.views.value) || 0, e = (Number(f.likes.value) || 0) + (Number(f.comments.value) || 0) + (Number(f.shares.value) || 0), fo = Number(f.followers.value) || 0; return `Engagement ${num(e)} · ER ${pct(fo ? e / fo : NaN)} · biaya per 1.000 views ${v ? money((Number(f.cost.value) || 0) / v * 1000) : '–'}`; },
      columns: [
        { label: 'Kirim', get: (r) => fmtDate(r.date) },
        { label: 'KOL', get: (r) => `<b>${esc(r.name)}</b><br><span class="muted small">${PLATFORM[r.platform]} · @${esc(r.handle.replace(/^@/, ''))} · ${compact(r.followers)}</span>` },
        { label: 'Produk', get: (r) => `${esc(pname(r.productId))}${r.size ? ` · ${esc(r.size)}` : ''}` },
        { label: 'Kirim', get: (r) => `<span class="badge ${r.shipStatus === 'diterima' ? 'live' : r.shipStatus === 'batal' ? 'bad' : 'warn'}">${SHIP[r.shipStatus]}</span>` },
        { label: 'Konten', get: (r) => `<span class="badge ${r.contentStatus === 'posted' ? 'live' : r.contentStatus === 'tidak' ? 'bad' : late(r) ? 'bad' : 'warn'}">${CONTENT[r.contentStatus]}${late(r) ? ' · telat' : ''}</span>` },
        { label: 'Posting', get: (r) => (r.postUrl ? `<a href="${esc(r.postUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${r.postDate ? fmtDay(r.postDate) : 'lihat'} ↗</a>` : r.dueDate ? `deadline ${fmtDay(r.dueDate)}` : '–') },
        { label: 'Views', num: true, get: (r) => num(r.views), sum: (r) => r.views },
        { label: 'Engagement', num: true, get: (r) => num(r.likes + r.comments + r.shares), sum: (r) => r.likes + r.comments + r.shares },
        { label: 'Biaya', num: true, get: (r) => money(r.cost), sum: (r) => r.cost, fmt: money },
      ],
      filters: [{ k: 'platform', label: 'Semua platform', options: () => Object.entries(PLATFORM) }, { k: 'shipStatus', label: 'Semua status kirim', options: () => Object.entries(SHIP) }, { k: 'contentStatus', label: 'Semua status konten', options: () => Object.entries(CONTENT) }],
      csv: ['date', 'name', 'handle', 'platform', 'followers', 'sku', 'size', 'qty', 'resi', 'shipStatus', 'contentStatus', 'dueDate', 'postDate', 'postUrl', 'views', 'likes', 'comments', 'shares', 'cost', 'note'],
    },

    cashflow: {
      title: 'Keuangan', sub: 'Uang masuk dan keluar. Penghasilan marketplace dari file income ikut dihitung di ringkasan.',
      add: '+ Catat transaksi',
      fields: [
        { k: 'date', label: 'Tanggal', type: 'date', half: 1 },
        { k: 'type', label: 'Jenis', type: 'select', options: () => [['in', 'Uang masuk'], ['out', 'Uang keluar']], half: 1 },
        { k: 'category', label: 'Kategori', half: 1, list: () => CASH_CATS },
        { k: 'account', label: 'Rekening / kas', half: 1, list: () => [...new Set(['BCA', 'Mandiri', 'Kas kecil', 'Saldo Shopee', 'Saldo TikTok', ...data.cashflow.map((r) => r.account)].filter(Boolean))] },
        { k: 'amount', label: 'Jumlah', type: 'number', step: 1000, half: 1 },
        { k: 'ref', label: 'No. referensi', half: 1 },
        { k: 'note', label: 'Keterangan' },
      ],
      columns: [
        { label: 'Tanggal', get: (r) => fmtDate(r.date) },
        { label: 'Jenis', get: (r) => `<span class="badge ${r.type === 'in' ? 'live' : 'bad'}">${r.type === 'in' ? 'Masuk' : 'Keluar'}</span>` },
        { label: 'Kategori', get: (r) => esc(r.category) },
        { label: 'Rekening', get: (r) => esc(r.account || '–') },
        { label: 'Keterangan', get: (r) => esc(r.note || r.ref || '–') },
        { label: 'Masuk', num: true, get: (r) => (r.type === 'in' ? money(r.amount) : ''), sum: (r) => (r.type === 'in' ? r.amount : 0), fmt: money },
        { label: 'Keluar', num: true, get: (r) => (r.type === 'out' ? money(r.amount) : ''), sum: (r) => (r.type === 'out' ? r.amount : 0), fmt: money },
      ],
      filters: [{ k: 'type', label: 'Masuk & keluar', options: () => [['in', 'Masuk'], ['out', 'Keluar']] }, { k: 'account', label: 'Semua rekening', options: () => [...new Set(data.cashflow.map((r) => r.account).filter(Boolean))].map((a) => [a, a]) }],
      csv: ['date', 'type', 'category', 'account', 'amount', 'ref', 'note'],
    },
  };
  const itemName = (r) => r.name || (r.productId ? pname(r.productId) : '') || r.sku;
  const late = (r) => r.dueDate && r.contentStatus !== 'posted' && r.contentStatus !== 'tidak' && r.dueDate < today();
  function warehouses() { return [...new Set([...data.stock3pl.map((r) => r.warehouse), ...data.stock.map((r) => r.warehouse)].filter(Boolean))]; }

  function fillSelect(sel, opts) {
    const keep = sel.value;
    sel.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    if (opts.some(([v]) => v === keep)) sel.value = keep;
  }

  // ---------- ledger views ----------
  const lstate = {};
  function renderLedger(name, targetSel, opts = {}) {
    const cfg = LEDGERS[name];
    const st = lstate[name] = lstate[name] || { range: 'mtd', channel: '', product: '', status: '', category: '', q: '', limit: 100 };
    const root = $(targetSel);
    const r = st.range === 'all' ? { from: '0000-00-00', to: '9999-12-31' } : resolveRange(st.range);
    let rows = data[name].filter((x) => x.date >= r.from && x.date <= r.to);
    if (st.channel) rows = rows.filter((x) => x.channel === st.channel);
    if (st.product) rows = rows.filter((x) => x.productId === st.product);
    if (st.status) rows = rows.filter((x) => x.status === st.status);
    if (st.category) rows = rows.filter((x) => x.category === st.category);
    (cfg.filters || []).filter((f) => typeof f === 'object').forEach((f) => { if (st[f.k]) rows = rows.filter((x) => x[f.k] === st[f.k]); });
    if (st.q) { const q = st.q.toLowerCase(); rows = rows.filter((x) => JSON.stringify(x).toLowerCase().includes(q) || pname(x.productId || '').toLowerCase().includes(q)); }
    rows = rows.map((x) => ({ x, i: data[name].indexOf(x) })).sort((a, b) => b.x.date.localeCompare(a.x.date) || b.i - a.i);

    const filt = [];
    filt.push(`<select data-f="range">${[['7d', '7 hari'], ['30d', '30 hari'], ['90d', '90 hari'], ['mtd', 'Bulan ini'], ['lastm', 'Bulan lalu'], ['ytd', 'Tahun ini'], ['all', 'Semua']].map(([k, l]) => `<option value="${k}"${st.range === k ? ' selected' : ''}>${l}</option>`).join('')}</select>`);
    if (cfg.filters.includes('channel')) filt.push(`<select data-f="channel"><option value="">Semua channel</option>${Object.entries(cfg.map).map(([k, c]) => `<option value="${k}"${st.channel === k ? ' selected' : ''}>${c.label}</option>`).join('')}</select>`);
    if (cfg.filters.includes('product')) filt.push(`<select data-f="product"><option value="">Semua produk</option>${productOptions().map(([k, l]) => `<option value="${esc(k)}"${st.product === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`);
    if (cfg.filters.includes('status')) filt.push(`<select data-f="status"><option value="">Semua status</option>${Object.entries(STATUS).map(([k, l]) => `<option value="${k}"${st.status === k ? ' selected' : ''}>${l}</option>`).join('')}</select>`);
    if (cfg.filters.includes('category')) filt.push(`<select data-f="category"><option value="">Semua kategori</option>${EXP_CATS.map((c) => `<option${st.category === c ? ' selected' : ''}>${c}</option>`).join('')}</select>`);
    (cfg.filters || []).filter((f) => typeof f === 'object').forEach((f) => {
      filt.push(`<select data-f="${f.k}"><option value="">${f.label}</option>${f.options().map(([v, l]) => `<option value="${esc(v)}"${st[f.k] === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`);
    });
    filt.push(`<input type="search" data-f="q" placeholder="Cari…" value="${esc(st.q)}">`);

    const shown = rows.slice(0, st.limit);
    const totals = cfg.columns.map((c) => (c.sum ? rows.reduce((s, { x }) => s + c.sum(x), 0) : null));
    root.innerHTML = `
      ${opts.header === false ? `<div class="panel-head"><h2>${cfg.title}</h2></div>` : `<header class="bar"><div><h1>${cfg.title}</h1><p class="muted">${cfg.sub}</p></div></header>`}
      <div class="filters-row">
        ${filt.join('')}
        <span class="spacer"></span>
        <button class="btn sm" type="button" data-act="tpl">Template CSV</button>
        <label class="btn sm">⬆ Import CSV<input type="file" accept=".csv,text/csv" data-act="import" hidden></label>
        <button class="btn sm" type="button" data-act="export">⬇ Export</button>
        <button class="btn sm primary" type="button" data-act="add">${cfg.add}</button>
      </div>
      ${opts.before || ''}
      ${opts.byDate ? byDateTable(cfg, rows, st) : `<div class="table-wrap solid"><table class="data">
        <thead><tr>${cfg.columns.map((c) => `<th class="${c.num ? 'num' : ''}">${c.label}</th>`).join('')}</tr></thead>
        <tbody>${shown.map(({ x, i }) => `<tr class="click" data-i="${i}">${cfg.columns.map((c) => `<td class="${c.num ? 'num' : ''}">${c.get(x)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cfg.columns.length}" class="muted" style="text-align:center;padding:30px">Belum ada data di filter ini.</td></tr>`}</tbody>
        ${rows.length ? `<tfoot><tr>${cfg.columns.map((c, k) => `<td class="${c.num ? 'num' : ''}">${k === 0 ? `${num(rows.length)} baris` : totals[k] != null ? (c.fmt || num)(totals[k]) : ''}</td>`).join('')}</tr></tfoot>` : ''}
      </table></div>
      ${rows.length > st.limit ? `<p style="text-align:center"><button class="btn sm" type="button" data-act="more">Tampilkan lebih banyak (${num(rows.length - st.limit)} lagi)</button></p>` : ''}`}`;

    $$('[data-f]', root).forEach((el) => el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => {
      st[el.dataset.f] = el.value;
      st.limit = 100;
      if (el.tagName === 'INPUT') { clearTimeout(st.t); st.t = setTimeout(() => rerender(name), 250); } else rerender(name);
    }));
    $$('tr.click', root).forEach((tr) => tr.addEventListener('click', () => openRecord(name, Number(tr.dataset.i))));
    $$('[data-day]', root).forEach((tr) => tr.addEventListener('click', () => { const o = st.open = st.open || {}; o[tr.dataset.day] = !o[tr.dataset.day]; rerender(name); }));
    $('[data-act=hide]', root)?.addEventListener('click', () => { st.hidden = !st.hidden; try { localStorage.setItem(`ballopHide_${name}`, st.hidden ? '1' : '0'); } catch {} rerender(name); });
    $('[data-act=add]', root).addEventListener('click', () => openRecord(name, -1));
    $('[data-act=more]', root)?.addEventListener('click', () => { st.limit += 200; rerender(name); });
    $('[data-act=export]', root).addEventListener('click', () => exportLedger(name, rows.map((r) => r.x)));
    $('[data-act=tpl]', root).addEventListener('click', () => template(name));
    $('[data-act=import]', root).addEventListener('change', (e) => { importLedger(name, e.target.files[0]); e.target.value = ''; });
  }

  function byDateTable(cfg, rows, st) {
    if (st.hidden === undefined) { try { st.hidden = localStorage.getItem('ballopHide_ads') === '1'; } catch { st.hidden = false; } }
    const days = {};
    rows.forEach((r) => { (days[r.x.date] = days[r.x.date] || []).push(r); });
    const list = Object.entries(days).sort((a, b) => b[0].localeCompare(a[0]));
    const sum = (rs, k) => rs.reduce((t, { x }) => t + (x[k] || 0), 0);
    const open = st.open || {};
    const head = `<div class="panel-head" style="margin:6px 0 8px"><h2>Rincian iklan per tanggal</h2><span class="muted small">${num(list.length)} hari · ${num(rows.length)} campaign · klik tanggal untuk detail</span><button class="btn sm" type="button" data-act="hide">${st.hidden ? '▾ Tampilkan rincian' : '▴ Sembunyikan rincian'}</button></div>`;
    if (st.hidden) return head;
    return `${head}<div class="table-wrap solid"><table class="data ads-days">
      <thead><tr><th style="width:28px"></th><th>Tanggal</th><th>Channel</th><th class="num">Campaign</th><th class="num">Spend</th><th class="num">Impresi</th><th class="num">Klik</th><th class="num">CTR</th><th class="num">Order</th><th class="num">Revenue</th><th class="num">ROAS</th></tr></thead>
      <tbody>${list.slice(0, 60).map(([d, rs]) => {
        const sp = sum(rs, 'spend'), rv = sum(rs, 'revenue'), im = sum(rs, 'impressions'), cl = sum(rs, 'clicks');
        const chs = [...new Set(rs.map(({ x }) => x.channel))];
        return `<tr class="ad-day${open[d] ? ' on' : ''}" data-day="${d}"><td>${open[d] ? '▾' : '▸'}</td><td><b>${fmtDate(d)}</b></td><td>${chs.map((c) => `<span class="ch"><i style="background:${(ADS_CH[c] || ADS_CH.other).color}"></i>${esc((ADS_CH[c] || ADS_CH.other).label)}</span>`).join(' ')}</td><td class="num">${num(rs.length)}</td><td class="num"><b>${money(sp)}</b></td><td class="num">${num(im)}</td><td class="num">${num(cl)}</td><td class="num">${im ? pct(cl / im) : '–'}</td><td class="num">${num(sum(rs, 'orders'))}</td><td class="num">${money(rv)}</td><td class="num">${ratio(sp ? rv / sp : NaN)}</td></tr>`
          + (open[d] ? rs.sort((a, b) => b.x.spend - a.x.spend).map(({ x, i }) => `<tr class="click ad-sub" data-i="${i}"><td></td><td colspan="2"><span class="ch"><i style="background:${(ADS_CH[x.channel] || ADS_CH.other).color}"></i>${esc(x.campaign || '(tanpa nama)')}</span></td><td></td><td class="num">${money(x.spend)}</td><td class="num">${num(x.impressions)}</td><td class="num">${num(x.clicks)}</td><td class="num">${x.impressions ? pct(x.clicks / x.impressions) : '–'}</td><td class="num">${num(x.orders)}</td><td class="num">${money(x.revenue)}</td><td class="num">${ratio(x.spend ? x.revenue / x.spend : NaN)}</td></tr>`).join('') : '');
      }).join('') || '<tr><td colspan="11" class="muted" style="text-align:center;padding:30px">Belum ada data di filter ini.</td></tr>'}</tbody>
      ${rows.length ? `<tfoot><tr><td></td><td>Total</td><td></td><td class="num">${num(rows.length)}</td><td class="num">${money(sum(rows, 'spend'))}</td><td class="num">${num(sum(rows, 'impressions'))}</td><td class="num">${num(sum(rows, 'clicks'))}</td><td></td><td class="num">${num(sum(rows, 'orders'))}</td><td class="num">${money(sum(rows, 'revenue'))}</td><td class="num">${ratio(sum(rows, 'spend') ? sum(rows, 'revenue') / sum(rows, 'spend') : NaN)}</td></tr></tfoot>` : ''}
    </table></div>`;
  }
  function rerender(name) {
    const views = { stock: renderStock, stock3pl: () => extraViews.stock3pl?.(), offline: renderOffline, kol: renderKol, cashflow: renderFinance, sales: renderSales, ads: renderAds };
    if (views[name]) views[name]();
    else if (LEDGERS[name]?.ownView) refresh();
    else renderLedger(name, `#view-${name}`);
  }

  function rowToCsv(name, r) {
    return LEDGERS[name].csv.map((k) => (k === 'sku' ? (product(r.productId)?.sku || r.productId) : r[k]));
  }
  function exportLedger(name, rows) {
    const cfg = LEDGERS[name];
    const csv = toCsv([cfg.csv, ...rows.map((r) => rowToCsv(name, r))]);
    window.A.download(`ballop-${name}-${today()}.csv`, new Blob([`﻿${csv}`], { type: 'text/csv' }));
  }
  function template(name) {
    const p = window.A.products[0] || { sku: 'PP-01', sizes: ['42'], price: 1499000 };
    const ex = {
      sales: [today(), 'shopee', 'INV123', p.sku, p.sizes[0] || '', 1, p.price, 0, 0, 0, 'completed', ''],
      ads: [today(), 'meta', 'Prospecting', 250000, 40000, 900, 4, 5996000, ''],
      expenses: [today(), 'Packaging', 150000, 'Box + tissue'],
      stock: [today(), 'in', p.sku, p.sizes[0] || '', 20, p.cost || 650000, 'Restock'],
    }[name];
    window.A.download(`template-${name}.csv`, new Blob([`﻿${toCsv([LEDGERS[name].csv, ex])}`], { type: 'text/csv' }));
  }
  async function importLedger(name, file) {
    if (!file) return;
    const rows = parseCsv((await file.text()).replace(/^﻿/, ''));
    if (rows.length < 2) { toast('CSV kosong', true); return; }
    const head = rows[0].map((h) => h.trim().toLowerCase());
    const col = (row, k) => { const i = head.indexOf(k.toLowerCase()); return i >= 0 ? row[i] : ''; };
    let ok = 0, skipped = 0;
    const out = [];
    rows.slice(1).forEach((row) => {
      const r = { id: '' };
      LEDGERS[name].csv.forEach((k) => {
        const v = col(row, k);
        if (k === 'sku') { const p = findProduct(v || col(row, 'product') || col(row, 'produk')); r.productId = p ? p.id : ''; }
        else if (k === 'date') r.date = toIso(v);
        else if (k === 'dueDate' || k === 'postDate') r[k] = v ? toIso(v) : '';
        else if (k === 'channel') r.channel = normChannel(v, name === 'ads' ? ADS_CH : SALES_CH);
        else if (k === 'status') r.status = /retur|return/i.test(v) ? 'returned' : /batal|cancel/i.test(v) ? 'cancelled' : 'completed';
        else if (k === 'type' && name === 'cashflow') r.type = /out|keluar/i.test(v) ? 'out' : 'in';
        else if (k === 'type' && name === 'stock') r.type = /adj|sesuai|opname/i.test(v) ? 'adjust' : /out|keluar/i.test(v) ? 'out' : 'in';
        else if (['qty', 'price', 'discount', 'fee', 'shipping', 'spend', 'impressions', 'clicks', 'orders', 'revenue', 'amount', 'cost', 'available', 'reserved', 'damaged', 'followers', 'views', 'likes', 'comments', 'shares'].includes(k)) r[k] = toNum(v);
        else r[k] = String(v || '').trim();
      });
      if (name === 'stock3pl' && !r.productId) r.productId = '';
      if (['sales', 'stock'].includes(name) && !r.productId) { skipped++; return; }
      out.push(r); ok++;
    });
    if (!ok) { toast(`Tidak ada baris valid (${skipped} dilewati: produk/SKU tidak dikenal)`, true); return; }
    data[name].push(...out);
    await save(name, `${ok} baris diimport${skipped ? `, ${skipped} dilewati` : ''}`);
  }

  async function save(name, msg) {
    try {
      data[name] = await api(`/api/${name}`, json('PUT', data[name]));
      refresh();
      if (msg) toast(msg);
    } catch (e) { toast(e.message, true); }
  }

  // ---------- record drawer ----------
  const rec = { name: '', index: -1 };
  const form = $('#recEditor');
  function openRecord(name, index) {
    const cfg = LEDGERS[name];
    if (['sales', 'stock', 'offline', 'kol'].includes(name) && !window.A.products.length) { toast('Tambah produk dulu di menu Produk', true); return; }
    rec.name = name; rec.index = index;
    const row = index >= 0 ? data[name][index] : null;
    $('#recTitle').textContent = `${index >= 0 ? 'Edit' : 'Catat'} ${cfg.title.toLowerCase().replace('riwayat ', '')}`;
    $('#recDelete').hidden = index < 0;
    $('#recAgain').hidden = index >= 0;
    // fields: pair the "half" ones into rows
    const html = [];
    let pend = [];
    const fieldHtml = (fd) => {
      const id = `rf-${fd.k}`;
      if (fd.type === 'select') return `<label for="${id}">${fd.label}<select id="${id}" name="${fd.k}"></select></label>`;
      if (fd.type === 'area') return `<label for="${id}">${fd.label}<textarea id="${id}" name="${fd.k}" rows="${fd.rows || 3}" maxlength="2000"></textarea></label>`;
      const attrs = fd.type === 'number' ? `type="number" step="${fd.step > 1 ? 'any' : fd.step || 1}"${fd.allowNeg ? '' : `min="${fd.min ?? 0}"`}` : fd.type === 'date' ? `type="date"${fd.optional ? '' : ' required'}` : `type="text" maxlength="200"${fd.list ? ` list="${id}-list"` : ''}`;
      const dl = fd.list ? `<datalist id="${id}-list">${fd.list().map((v) => `<option value="${esc(v)}">`).join('')}</datalist>` : '';
      return `<label for="${id}">${fd.label}<input id="${id}" name="${fd.k}" ${attrs}>${dl}</label>`;
    };
    cfg.fields.forEach((fd) => {
      if (fd.half) { pend.push(fieldHtml(fd)); if (pend.length === 2) { html.push(`<div class="row">${pend.join('')}</div>`); pend = []; } }
      else { if (pend.length) { html.push(`<div class="row">${pend.join('')}</div>`); pend = []; } html.push(fieldHtml(fd)); }
    });
    if (pend.length) html.push(`<div class="row">${pend.join('')}</div>`);
    if (cfg.summary) html.push('<p class="demo-note glass" id="recSummary"></p>');
    $('#recFields').innerHTML = html.join('');
    const f = form.elements;
    // order matters: product before size
    cfg.fields.forEach((fd) => { if (fd.type === 'select') fillSelect(f[fd.k], fd.options(f, row)); });
    const last = lstate[name] || {};
    cfg.fields.forEach((fd) => {
      const el = f[fd.k];
      if (row) el.value = row[fd.k] ?? '';
      else if (fd.k === 'date') el.value = today();
      else if (fd.k === 'channel' && last.channel) el.value = last.channel;
      else if (fd.def != null) el.value = fd.def;
      if (fd.type === 'select' && fd.k === 'productId') {
        cfg.onChange?.(f, 'productId');
        // editing: refill dependent fields from the saved row, not from the product defaults
        if (row) {
          const sizeField = cfg.fields.find((x) => x.k === 'size');
          if (sizeField?.options) fillSelect(f.size, sizeField.options(f));
          ['size', 'price', 'cost', 'sku', 'name'].forEach((k) => { if (f[k] && row[k] !== undefined) f[k].value = row[k] || ''; });
        }
      }
    });
    const upd = () => { cfg.sync?.(f); if (cfg.summary) $('#recSummary').textContent = cfg.summary(f); };
    $('#recFields').oninput = upd;
    $('#recFields').onchange = (e) => { cfg.onChange?.(f, e.target.name); upd(); };
    upd();
    window.A.openScrim();
    $('#recDrawer').classList.add('open');
    $('#recDrawer').setAttribute('aria-hidden', 'false');
    setTimeout(() => f[cfg.fields[0].k].focus(), 300);
  }
  function closeRecord() {
    $('#recDrawer').classList.remove('open');
    $('#recDrawer').setAttribute('aria-hidden', 'true');
    window.A.closeScrim();
    rec.name = '';
  }
  $$('[data-rec-close]').forEach((b) => b.addEventListener('click', closeRecord));
  $('#scrim').addEventListener('click', () => { if (rec.name) closeRecord(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && rec.name) closeRecord(); });

  function readForm() {
    const f = form.elements;
    const r = {};
    LEDGERS[rec.name].fields.forEach((fd) => {
      r[fd.k] = fd.type === 'number' ? Number(f[fd.k].value) || 0 : f[fd.k].value;
    });
    return r;
  }
  async function submitRecord(again) {
    if (!form.reportValidity()) return;
    const name = rec.name;
    const r = readForm();
    if (name === 'sales' && r.qty < 1) { toast('Jumlah minimal 1', true); return; }
    if (name === 'stock' && !r.qty) { toast('Jumlah tidak boleh 0', true); return; }
    if (rec.index >= 0) {
      data[name][rec.index] = { ...data[name][rec.index], ...r };
    } else if (name === 'stock' && r.size === '*') {
      const p = product(r.productId);
      (p && p.sizes.length ? p.sizes : ['']).forEach((s) => data.stock.push({ ...r, size: s, id: '' }));
    } else {
      data[name].push({ ...r, id: '' });
    }
    await save(name, rec.index >= 0 ? 'Tersimpan' : 'Dicatat');
    if (again) {
      const keep = { date: r.date, channel: r.channel, orderId: r.orderId };
      openRecord(name, -1);
      const f = form.elements;
      Object.entries(keep).forEach(([k, v]) => { if (f[k] && v) f[k].value = v; });
    } else closeRecord();
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); submitRecord(false); });
  $('#recAgain').addEventListener('click', () => submitRecord(true));
  $('#recDelete').addEventListener('click', async () => {
    if (rec.index < 0 || !confirm('Hapus catatan ini?')) return;
    const name = rec.name;
    data[name].splice(rec.index, 1);
    closeRecord();
    await save(name, 'Dihapus');
  });

  // ---------- stock view ----------
  function renderStock() {
    const v = $('#view-stock');
    const lv = stockLevels();
    let totalLeft = 0, totalValue = 0, low = 0, out = 0;
    const rows = window.A.products.map((p) => {
      const sizes = p.sizes.length ? p.sizes : [''];
      const extra = Object.keys(lv[p.id] || {}).filter((s) => !sizes.includes(s));
      let pin = 0, psold = 0;
      const chips = [...sizes, ...extra].map((s) => {
        const c = lv[p.id]?.[s] || { in: 0, sold: 0 };
        const left = c.in - c.sold;
        pin += c.in; psold += c.sold;
        const cls = left <= 0 ? 'zero' : left <= lowLimit(p) ? 'low' : '';
        if (c.in || c.sold) { if (left <= 0) out++; else if (left <= lowLimit(p)) low++; }
        return `<span class="${cls}" title="Ukuran ${esc(s || '–')}: masuk ${c.in}, terjual ${c.sold}">${esc(s || '–')}: ${left}</span>`;
      }).join('');
      const left = pin - psold;
      const value = Math.max(0, left) * unitCost(p.id);
      totalLeft += left; totalValue += value;
      return `<tr><td><b>${esc(p.name)} ${esc(p.series)}</b><br><span class="muted small">${esc(p.sku || '')}</span></td><td><div class="sizes-mini">${chips}</div></td><td class="num">${num(pin)}</td><td class="num">${num(psold)}</td><td class="num"><b>${num(left)}</b></td><td class="num">${money(value)}</td><td><button class="btn sm" type="button" data-restock="${esc(p.id)}">+ Restock</button></td></tr>`;
    }).join('');
    v.innerHTML = `
      <header class="bar"><div><h1>Barang masuk & keluar</h1><p class="muted">Stok gudang sendiri = masuk + penyesuaian − keluar − terjual (manual & offline). Pesanan marketplace dikirim dari 3PL, lihat Stok 3PL.</p></div></header>
      <div class="sum-cards">
        <div class="sum-card solid"><div class="k-label">Total sisa</div><div class="k-value">${num(totalLeft)} pasang</div></div>
        <div class="sum-card solid"><div class="k-label">Nilai stok (modal)</div><div class="k-value">${money(totalValue)}</div></div>
        <div class="sum-card solid"><div class="k-label">Ukuran stok rendah</div><div class="k-value" style="color:var(--warn)">${num(low)}</div><div class="k-sub">batas default ${window.A.settings.lowStock || 5} pasang</div></div>
        <div class="sum-card solid"><div class="k-label">Ukuran habis</div><div class="k-value" style="color:var(--danger)">${num(out)}</div></div>
      </div>
      <section class="panel solid" style="margin-bottom:16px">
        <div class="panel-head"><h2>Stok per produk</h2><button class="btn sm primary" type="button" id="restockAll">+ Restock</button></div>
        <div class="table-wrap"><table class="data">
          <thead><tr><th>Produk</th><th>Sisa per ukuran</th><th class="num">Masuk</th><th class="num">Terjual</th><th class="num">Sisa</th><th class="num">Nilai</th><th></th></tr></thead>
          <tbody>${rows || '<tr><td colspan="7" class="muted">Belum ada produk.</td></tr>'}</tbody>
        </table></div>
      </section>
      <section class="panel solid" id="stockLedger"></section>`;
    renderLedger('stock', '#stockLedger', { header: false });
    $('#restockAll').addEventListener('click', () => openRecord('stock', -1));
    $$('[data-restock]', v).forEach((b) => b.addEventListener('click', () => {
      openRecord('stock', -1);
      const f = form.elements;
      f.productId.value = b.dataset.restock;
      LEDGERS.stock.onChange(f, 'productId');
      f.size.value = '*';
    }));
  }

  // ---------- ads summary on top of the ads ledger ----------
  function renderAds() {
    const st = lstate.ads = lstate.ads || { range: 'mtd', channel: '', q: '', limit: 100 };
    const r = st.range === 'all' ? { from: '0000-00-00', to: '9999-12-31' } : resolveRange(st.range);
    const m = compute(r.from, r.to);
    const cards = Object.entries(ADS_CH).filter(([k]) => m.byAd[k]).map(([k, c]) => {
      const x = m.byAd[k];
      return `<div class="sum-card solid"><div class="k-label"><i style="width:8px;height:8px;border-radius:50%;background:${c.color};display:inline-block"></i>${c.label}</div><div class="k-value">${money(x.spend)}</div><div class="k-sub">ROAS ${ratio(x.revenue / x.spend)} · CPC ${x.clicks ? money(x.spend / x.clicks) : '–'}</div></div>`;
    }).join('');
    renderLedger('ads', '#view-ads', { byDate: true, before: `${cards ? `<div class="sum-cards">${cards}</div>` : ''}<div id="adCal"></div>` });
    window.AdsCal?.mount('#adCal');
  }
  function renderSales() {
    const st = lstate.sales = lstate.sales || { range: 'mtd', channel: '', product: '', status: '', q: '', limit: 100 };
    const r = st.range === 'all' ? { from: '0000-00-00', to: '9999-12-31' } : resolveRange(st.range);
    const m = compute(r.from, r.to);
    const cards = Object.entries(SALES_CH).filter(([k]) => m.byCh[k]).map(([k, c]) => {
      const x = m.byCh[k];
      return `<div class="sum-card solid"><div class="k-label"><i style="width:8px;height:8px;border-radius:50%;background:${c.color};display:inline-block"></i>${c.label}</div><div class="k-value">${money(x.revenue)}</div><div class="k-sub">${num(x.units)} pasang · ${num(x.orders)} pesanan</div></div>`;
    }).join('');
    renderLedger('sales', '#view-sales', { before: cards ? `<div class="sum-cards">${cards}</div>` : '' });
  }

  // ---------- demo data ----------
  async function fillDemo() {
    const prods = window.A.products;
    if (!prods.length) { toast('Tambah produk dulu', true); return; }
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
    const t = today();
    const start = addDays(t, -75);
    prods.forEach((p) => (p.sizes.length ? p.sizes : ['']).forEach((s) => data.stock.push({ id: '', date: start, type: 'in', productId: p.id, size: s, qty: 12 + Math.floor(rnd() * 10), cost: p.cost || 650000, note: `${DEMO} stok awal` })));
    let inv = 1000;
    for (let d = 0; d <= 75; d++) {
      const date = addDays(start, d);
      const boost = 1 + d / 75; // business growing
      [['shopee', 2.2, 0.08], ['tiktok', 1.6, 0.06], ['website', 0.5, 0], ['offline', 0.15, 0]].forEach(([ch, rate, feeRate]) => {
        const n = Math.floor(rate * boost * (0.4 + rnd() * 1.2));
        for (let k = 0; k < n; k++) {
          const p = pick(prods);
          const price = ch === 'offline' ? p.price : Math.round(p.price * (0.85 + rnd() * 0.1) / 1000) * 1000;
          const disc = rnd() < 0.3 ? 50000 : 0;
          data.sales.push({ id: '', date, channel: ch, orderId: `D${inv++}`, productId: p.id, size: pick(p.sizes.length ? p.sizes : ['']), qty: rnd() < 0.1 ? 2 : 1, price, discount: disc, fee: Math.round(price * feeRate), shipping: ch === 'website' ? 15000 : 0, status: rnd() < 0.04 ? 'returned' : 'completed', note: DEMO });
        }
      });
      [['meta', 180000, 1.4], ['shopee', 120000, 3.2], ['tiktok', 150000, 2.6]].forEach(([ch, base, roas]) => {
        const spend = Math.round(base * boost * (0.7 + rnd() * 0.6) / 1000) * 1000;
        const impressions = Math.round(spend / (ch === 'meta' ? 25 : 18));
        const clicks = Math.round(impressions * (0.009 + rnd() * 0.012));
        const revenue = Math.round(spend * roas * (0.6 + rnd() * 0.8) / 1000) * 1000;
        data.ads.push({ id: '', date, channel: ch, campaign: ch === 'meta' ? 'Prospecting Padel' : ch === 'shopee' ? 'Iklan Pencarian' : 'Live + Video Shopping', spend, impressions, clicks, orders: Math.round(revenue / 1350000), revenue, note: DEMO });
      });
      if (d % 15 === 0) data.expenses.push({ id: '', date, category: pick(['Packaging', 'Konten / KOL', 'Event', 'Operasional']), amount: Math.round((300000 + rnd() * 1500000) / 1000) * 1000, note: DEMO });
    }
    await Promise.all(['sales', 'stock', 'ads', 'expenses'].map((n) => api(`/api/${n}`, json('PUT', data[n])).then((r) => { data[n] = r; })));
    refresh();
    toast('Data contoh dibuat');
  }
  async function clearDemo() {
    if (!confirm('Hapus semua data contoh? Data asli yang kamu catat tidak ikut terhapus.')) return;
    for (const n of ['sales', 'stock', 'ads', 'expenses']) {
      const keep = data[n].filter((r) => !(r.note || '').startsWith(DEMO));
      if (keep.length !== data[n].length) data[n] = await api(`/api/${n}`, json('PUT', keep));
    }
    refresh();
    toast('Data contoh dihapus');
  }

  // ---------- online sales (imported marketplace exports) ----------
  const ORDER_STATE = { completed: 'Selesai', pending: 'Diproses', cancelled: 'Batal', returned: 'Retur' };
  const ost = { range: 'mtd', channel: '', state: '', q: '', limit: 150 };
  let pending = null; // parsed files waiting for the Import button
  const R_period = (r) => (window.PdfReport ? window.PdfReport.period(r.from, r.to) : `${r.from} – ${r.to}`);
  function renderOnline() {
    const v = $('#view-online');
    const r = periodOf(ost);
    const inR = (x) => x.date >= r.from && x.date <= r.to;
    let rows = data.orders.filter(inR);
    if (ost.channel) rows = rows.filter((x) => x.channel === ost.channel);
    if (ost.state) rows = rows.filter((x) => x.state === ost.state);
    if (ost.q) { const q = ost.q.toLowerCase(); rows = rows.filter((x) => `${x.orderId} ${x.productName} ${x.variation} ${x.sku} ${x.city}`.toLowerCase().includes(q)); }
    rows.sort((a, b) => b.date.localeCompare(a.date));
    const live = rows.filter((x) => x.state === 'completed' || x.state === 'pending');
    // RRP = price before any discount, ASP = price after discount (what the buyer pays for the item, platform subsidy included)
    const T = live.reduce((t, x) => ({ rrp: t.rrp + (x.gross || x.unitPrice * x.qty || x.net), asp: t.asp + x.net, qty: t.qty + x.qty }), { rrp: 0, asp: 0, qty: 0 });
    const rrpOf = (x) => x.gross || x.unitPrice * x.qty || x.net;
    const orders = new Set(live.map((x) => `${x.channel}:${x.orderId}`));
    const byProd = {};
    live.forEach((x) => { const k = x.productName; const p = byProd[k] = byProd[k] || { units: 0, revenue: 0, sizes: {} }; p.units += x.qty; p.revenue += x.net; if (x.size) p.sizes[x.size] = (p.sizes[x.size] || 0) + x.qty; });
    const top = Object.entries(byProd).sort((a, b) => b[1].revenue - a[1].revenue).slice(0, 12);
    const maxTop = Math.max(1, ...top.map(([, x]) => x.revenue));
    const byCity = {};
    live.forEach((x) => { if (x.province) byCity[x.province] = (byCity[x.province] || 0) + x.qty; });
    const cities = Object.entries(byCity).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const cnt = (st) => new Set(rows.filter((x) => x.state === st).map((x) => `${x.channel}:${x.orderId}`)).size;

    v.innerHTML = `
      <header class="bar"><div><h1>Order data</h1><p class="muted">Import file export Shopee, TikTok Shop, dan Lazada (Tokopedia & Blibli lewat rekap / input manual). Order yang sama di-import ulang akan di-update, tidak dobel.</p></div></header>
      <section class="panel solid import-panel">
        <div class="panel-head"><h2>Import file marketplace</h2><button class="btn sm" type="button" id="impTpl">⬇ Template 4 sheet</button></div>
        <label class="drop" id="impDrop">
          <input type="file" id="impFiles" accept=".xlsx,.xls,.csv" multiple hidden>
          <b>Pilih / seret file export (.xlsx / .csv)</b>
          <span>Order & Income Shopee / TikTok Shop, Order Lazada. Boleh 1 file berisi beberapa sheet, atau beberapa file sekaligus.</span>
        </label>
        <div id="impPreview"></div>
      </section>
      <div style="margin-top:16px">${rangeBar(ost)}</div>
      <div class="filters-row">
        <select data-o="channel"><option value="">Semua marketplace</option>${['shopee', 'tiktok', 'tokopedia', 'lazada', 'blibli'].map((k) => `<option value="${k}"${ost.channel === k ? ' selected' : ''}>${SALES_CH[k].label}</option>`).join('')}</select>
        <select data-o="state"><option value="">Semua status</option>${Object.entries(ORDER_STATE).map(([k, l]) => `<option value="${k}"${ost.state === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
        <input type="search" data-o="q" placeholder="Cari order / produk / kota…" value="${esc(ost.q)}">
        <span class="spacer"></span>
        ${manualBtn('orders')}<button class="btn sm btn-export" type="button" id="ordPdf">⬇ Export PDF</button><button class="btn sm" type="button" id="ordExport">CSV</button>
      </div>
      ${(() => { const miss = ['shopee', 'tiktok', 'tokopedia', 'lazada'].filter((k) => (!ost.channel || ost.channel === k) && !data.orders.some((x) => x.channel === k && inR(x)) && data.settlements.some((s) => s.channel === k && (s.releaseDate || s.date) >= r.from && (s.releaseDate || s.date) <= r.to));
        return miss.length ? `<div class="demo-note glass"><span class="badge warn">Data order belum lengkap</span> Ada income ${miss.map((k) => SALES_CH[k].label).join(', ')} di periode ini tapi file order-nya belum di-import, jadi pesanan & omzet tampil 0. Import file export order (Pesanan Saya › Export) untuk ${esc(R_period(r))} di kotak import di atas.</div>` : ''; })()}
      <div class="sum-cards">
        <div class="sum-card solid"><div class="k-label">Pesanan masuk</div><div class="k-value">${num(orders.size)}</div><div class="k-sub">selesai + diproses</div></div>
        <div class="sum-card solid"><div class="k-label">RRP · harga sebelum diskon</div><div class="k-value">${money(T.rrp)}</div><div class="k-sub">rata-rata ${T.qty ? money(T.rrp / T.qty) : '–'} / pasang</div></div>
        <div class="sum-card solid"><div class="k-label">ASP · harga setelah diskon</div><div class="k-value">${money(T.asp)}</div><div class="k-sub">rata-rata ${T.qty ? money(T.asp / T.qty) : '–'} / pasang · diskon ${T.rrp ? pct(1 - T.asp / T.rrp) : '–'}</div></div>
        <div class="sum-card solid"><div class="k-label">QTY</div><div class="k-value">${num(T.qty)} pasang</div><div class="k-sub">pasang terjual</div></div>
        <div class="sum-card solid"><div class="k-label">Batal · retur</div><div class="k-value">${num(cnt('cancelled'))} · ${num(cnt('returned'))}</div><div class="k-sub">pesanan</div></div>
      </div>
      <div class="grid-3" style="margin-top:0">
        <section class="panel solid"><div class="panel-head"><h2>Produk terlaris</h2><span class="muted small">omzet · pasang</span></div>
          <div class="hbar">${top.map(([n, x]) => `<div class="hbar-row"><span class="hb-name" title="${esc(n)}">${esc(n)}</span><span class="hb-track"><i style="width:${(x.revenue / maxTop) * 100}%;background:#2a78d6"></i></span><span class="hb-val"><span data-idr="${x.revenue}">${compact(x.revenue)}</span> · ${num(x.units)}</span></div>`).join('') || '<p class="muted">Belum ada data. Import file dulu.</p>'}</div>
        </section>
        <section class="panel solid"><div class="panel-head"><h2>Provinsi teratas</h2><span class="muted small">pasang</span></div>
          <div class="alert-list">${cities.map(([c, q]) => `<div><span>${esc(c)}</span><b>${num(q)}</b></div>`).join('') || '<p class="muted">–</p>'}</div>
        </section>
      </div>
      <section class="panel solid" style="margin-top:14px">
        <div class="panel-head"><h2>Daftar pesanan</h2><span class="muted small">${num(rows.length)} baris</span></div>
        <div class="table-wrap"><table class="data">
          <thead><tr><th>Tanggal</th><th>Channel</th><th>No. pesanan</th><th>Produk</th><th>Variasi</th><th class="num">QTY</th><th class="num">RRP</th><th class="num">ASP</th><th>Status</th></tr></thead>
          <tbody>${rows.slice(0, ost.limit).map((x) => { return `<tr><td>${fmtDate(x.date)}</td><td>${chBadge(SALES_CH, x.channel)}</td><td><button class="raw-link" type="button" data-raw="orders" data-key="${esc(x.key)}">${esc(x.orderId)}</button></td><td title="${esc(x.productName)}">${esc(x.productName.length > 42 ? `${x.productName.slice(0, 40)}…` : x.productName)}</td><td>${esc(x.variation)}</td><td class="num">${num(x.qty)}</td><td class="num muted">${money(rrpOf(x))}</td><td class="num"><b>${money(x.net)}</b></td><td><span class="badge ${x.state === 'completed' ? 'live' : x.state === 'pending' ? '' : x.state === 'returned' ? 'warn' : 'bad'}" title="${esc(x.status)}">${ORDER_STATE[x.state]}</span></td></tr>`; }).join('') || '<tr><td colspan="9" class="muted" style="text-align:center;padding:30px">Belum ada pesanan di filter ini.</td></tr>'}</tbody>
        </table></div>
        ${rows.length > ost.limit ? `<p style="text-align:center"><button class="btn sm" type="button" id="ordMore">Tampilkan lebih banyak</button></p>` : ''}
      </section>`;

    $$('[data-o]', v).forEach((el) => el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => {
      ost[el.dataset.o] = el.value; ost.limit = 150;
      if (el.tagName === 'INPUT') { clearTimeout(ost.t); ost.t = setTimeout(renderOnline, 250); } else renderOnline();
    }));
    bindRangeBar(v, ost, renderOnline);
    window.RawPopup.bind(v);
    $('#ordMore')?.addEventListener('click', () => { ost.limit += 300; renderOnline(); });
    $('#ordPdf').addEventListener('click', () => {
      const R = window.PdfReport;
      const omzet = live.reduce((s, x) => s + x.net, 0);
      const byCh = {};
      rows.forEach((x) => { const c = byCh[x.channel] = byCh[x.channel] || { all: new Set(), done: new Set(), cancelled: new Set(), returned: new Set(), omzet: 0, units: 0, rrp: 0 };
        c.all.add(x.orderId); if (x.state === 'completed' || x.state === 'pending') { c.done.add(x.orderId); c.omzet += x.net; c.units += x.qty; c.rrp += rrpOf(x); } if (x.state === 'cancelled') c.cancelled.add(x.orderId); if (x.state === 'returned') c.returned.add(x.orderId); });
      const chs = Object.entries(byCh).sort((a, b) => b[1].omzet - a[1].omzet);
      const filt = [ost.channel ? SALES_CH[ost.channel].label : 'All marketplaces', ost.state ? ORDER_STATE[ost.state] : 'All statuses', ost.q ? `search "${esc(ost.q)}"` : ''].filter(Boolean).join(' · ');
      const dayMap = {};
      rows.forEach((x) => { const c = dayMap[x.date] = dayMap[x.date] || { all: new Set(), done: new Set(), cancelled: new Set(), returned: new Set(), omzet: 0, units: 0, rrp: 0 }; const k = `${x.channel}:${x.orderId}`;
        c.all.add(k); if (x.state === 'completed' || x.state === 'pending') { c.done.add(k); c.omzet += x.net; c.units += x.qty; c.rrp += rrpOf(x); } if (x.state === 'cancelled') c.cancelled.add(k); if (x.state === 'returned') c.returned.add(k); });
      const perDay = Object.entries(dayMap).sort((a, b) => a[0].localeCompare(b[0]));
      const body = `
        ${R.h2('Order summary')}
        ${R.tiles([
          R.tile('Orders', R.num(orders.size), 'completed + in process'),
          R.tile('RRP · before discount', R.rp(T.rrp), `avg ${T.qty ? R.rp(T.rrp / T.qty) : '–'} / pair`),
          R.tile('ASP · after discount', R.rp(T.asp), `avg ${T.qty ? R.rp(T.asp / T.qty) : '–'} / pair · discount ${T.rrp ? R.pct(1 - T.asp / T.rrp) : '–'}`, true),
          R.tile('QTY', `${R.num(T.qty)} pairs`, 'pairs sold'),
          R.tile('Cancelled · returned', `${R.num(cnt('cancelled'))} · ${R.num(cnt('returned'))}`, 'orders'),
        ], 5)}
        ${R.h2('By channel')}
        ${R.table([['Channel'], ['QTY', 1], ['RRP', 1], ['ASP', 1], ['Discount', 1], ['ASP / pair', 1], ['Share ASP', 1]],
          chs.map(([k, c]) => [`${R.dot(SALES_CH[k]?.color || '#888')}${esc(SALES_CH[k]?.label || k)}`, R.num(c.units), R.rp(c.rrp), `<b>${R.rp(c.omzet)}</b>`, c.rrp ? R.pct(1 - c.omzet / c.rrp) : '–', c.units ? R.rp(c.omzet / c.units) : '–', R.pct(omzet ? c.omzet / omzet : NaN)]),
          ['Total', R.num(T.qty), R.rp(T.rrp), R.rp(T.asp), T.rrp ? R.pct(1 - T.asp / T.rrp) : '–', T.qty ? R.rp(T.asp / T.qty) : '–', '100%'])}
        <div class="two">
          <div>${R.h2('Best sellers', 'QTY · ASP')}${R.table([['Product'], ['QTY', 1], ['ASP', 1]], top.slice(0, 10).map(([n, x], i) => [`<span class="rank">${i + 1}</span>${esc(n)}`, R.num(x.units), R.rp(x.revenue)]))}</div>
          <div>${R.h2('Top provinces', 'pairs')}${R.table([['Province'], ['Pairs', 1]], cities.map(([c, q]) => [esc(c), R.num(q)]))}</div>
        </div>
        ${R.h2('Orders by date', 'totals per order created date')}
        ${R.table([['Date'], ['QTY', 1], ['RRP', 1], ['ASP', 1], ['Discount', 1]],
          perDay.map(([d, x]) => [R.longDate(d), R.num(x.units), R.rp(x.rrp), `<b>${R.rp(x.omzet)}</b>`, x.rrp ? R.pct(1 - x.omzet / x.rrp) : '–']),
          ['Total', R.num(T.qty), R.rp(T.rrp), R.rp(T.asp), T.rrp ? R.pct(1 - T.asp / T.rrp) : '–'])}`;
      R.open({ title: 'Order Report', period: R.period(r.from, r.to), meta: [['Period', R.period(r.from, r.to)], ['Filter', filt]], body,
        note: 'Completed + in-process orders (cancelled &amp; returned excluded). Date = order created date. RRP = price before discount; ASP = price after discount, before marketplace fees.' });
    });
    $('#ordExport').addEventListener('click', () => {
      const head = ['date', 'channel', 'orderId', 'status', 'sku', 'productName', 'variation', 'size', 'qty', 'unitPrice', 'sellerDiscount', 'platformDiscount', 'net', 'province', 'city', 'courier'];
      window.A.download(`ballop-penjualan-online-${today()}.csv`, new Blob([`﻿${toCsv([head, ...rows.map((x) => head.map((k) => x[k]))])}`], { type: 'text/csv' }));
    });
    $('#impTpl').addEventListener('click', () => window.MarketImport.template().catch((e) => toast(e.message, true)));
    $('#impFiles').addEventListener('change', (e) => { readImport(e.target.files); e.target.value = ''; });
    window.A.dropZone($('#impDrop'), readImport);
    showPreview();
    manualForm(v, renderOnline);
  }

  // manual entry for one order line / one income line, saved through the same /api/import upsert
  const MAN_FIELDS = {
    orders: [['channel', 'Channel', 'ch'], ['orderId', 'No. pesanan', 'text', 1], ['date', 'Tanggal order', 'date', 1], ['state', 'Status', 'state'],
      ['productName', 'Nama produk', 'text', 1], ['variation', 'Variasi (warna, size)', 'text'], ['sku', 'SKU', 'text'], ['qty', 'Qty', 'number', 1],
      ['unitPrice', 'Harga awal / pcs', 'number'], ['sellerDiscount', 'Diskon penjual', 'number'], ['platformDiscount', 'Diskon platform', 'number'],
      ['net', 'Total setelah diskon', 'number', 1], ['province', 'Provinsi', 'text'], ['city', 'Kota', 'text'], ['note', 'Catatan', 'text']],
    settlements: [['channel', 'Channel', 'ch'], ['orderId', 'No. pesanan', 'text', 1], ['date', 'Tanggal order', 'date'], ['releaseDate', 'Tanggal dana cair', 'date', 1],
      ['productPrice', 'Harga produk', 'number'], ['adminFee', 'Biaya admin', 'number'], ['serviceFee', 'Biaya layanan', 'number'], ['affiliateFee', 'Komisi affiliate', 'number'],
      ['shipping', 'Ongkir', 'number'], ['refund', 'Refund', 'number'], ['payout', 'Total penghasilan (cair)', 'number', 1], ['note', 'Catatan', 'text']],
  };
  // "+ Input manual" button next to Export PDF; opens a pop-up with the form (kind = orders | settlements)
  const manualBtn = (kind) => `<button class="btn sm" type="button" data-manual="${kind}">+ Input manual</button>`;
  function manualForm(root, after) {
    $$('[data-manual]', root).forEach((b) => b.addEventListener('click', () => manualPop(b.dataset.manual, after)));
  }
  function manualPop(kind, after) {
    const box = document.createElement('div'), opener = document.activeElement;
    box.className = 'raw-pop fin-pop dv-pop';
    const key = (e) => { if (e.key === 'Escape') shut(); };
    const shut = () => { box.remove(); document.removeEventListener('keydown', key); opener?.focus?.(); };
    box.innerHTML = `<div class="raw-card dv-editor" role="dialog" aria-modal="true" aria-label="Input manual"><header><div><span class="muted small">Input manual</span><h2>${kind === 'orders' ? 'Order' : 'Income'}</h2></div><button class="btn sm" type="button" data-close aria-label="Tutup">✕</button></header>
      <div class="raw-body"><form class="filters-row man-form" style="flex-wrap:wrap;gap:8px"></form>
      <p class="muted" style="font-size:12px;margin:6px 0 0">No. pesanan${kind === 'orders' ? ' + SKU' : ''} yang sama = data lama di-update, tidak dobel.</p></div></div>`;
    box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) shut(); });
    document.body.append(box);
    document.addEventListener('keydown', key);
    const form = $('.man-form', box), sel = { value: kind };
    if (!form) return;
    const draw = () => {
      const opt = { ch: Object.entries(SALES_CH).map(([k, c]) => [k, c.label]), state: [['completed', 'Selesai'], ['pending', 'Diproses'], ['cancelled', 'Batal'], ['returned', 'Retur']] };
      form.innerHTML = MAN_FIELDS[sel.value].map(([k, l, t, req]) => `<label style="display:flex;flex-direction:column;font-size:12px;min-width:150px">${l}${req ? ' *' : ''}${opt[t]
        ? `<select name="${k}">${opt[t].map(([v, n]) => `<option value="${v}">${esc(n)}</option>`).join('')}</select>`
        : `<input name="${k}" type="${t}"${t === 'number' ? ' step="any"' : ''}${req ? ' required' : ''}${t === 'date' ? ` value="${today()}"` : ''}>`}</label>`).join('')
        + '<span class="spacer"></span><button class="btn sm primary" type="submit">Simpan</button>';
    };
    draw();
    $('input', form)?.focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const kind = sel.value, f = Object.fromEntries(new FormData(form));
      MAN_FIELDS[kind].forEach(([k, , t]) => { if (t === 'number') f[k] = Number(f[k]) || 0; });
      if (kind === 'orders') { f.status = f.state; f.gross = f.unitPrice * f.qty; }
      else { f.type = 'Order'; f.fees = -(Math.abs(f.adminFee) + Math.abs(f.serviceFee) + Math.abs(f.affiliateFee)); }
      f.key = `manual:${kind}:${f.channel}:${f.orderId.trim()}${kind === 'orders' ? `:${(f.sku || f.productName).trim()}:${f.variation.trim()}` : ''}`;
      const btn = $('button[type=submit]', form);
      btn.disabled = true;
      try {
        const res = await api('/api/import', json('POST', { kind, rows: [f] }));
        data[kind] = await api(`/api/${kind}`);
        toast(res.added ? 'Data tersimpan' : 'Data diperbarui');
        shut();
        after();
      } catch (err) { toast(err.message, true); btn.disabled = false; }
    });
  }

  async function readImport(files) {
    const drop = $('#impDrop');
    drop.classList.add('busy');
    try {
      pending = await window.MarketImport.readFiles([...files]);
      showPreview();
    } catch (e) { toast(e.message, true); }
    drop.classList.remove('busy');
  }
  function showPreview() {
    const box = $('#impPreview');
    if (!box) return;
    if (!pending) { box.innerHTML = ''; return; }
    const { found, unknown } = pending;
    const range = (rows) => { const d = rows.map((x) => x.date).filter(Boolean).sort(); return d.length ? `${fmtDay(d[0])} – ${fmtDate(d[d.length - 1])}` : ''; };
    box.innerHTML = `
      <div class="table-wrap" style="margin-top:12px"><table class="data">
        <thead><tr><th>File / sheet</th><th>Terbaca sebagai</th><th class="num">Baris</th><th>Periode</th></tr></thead>
        <tbody>${found.map((f) => `<tr><td>${esc(f.file)}${f.sheet ? ` › ${esc(f.sheet)}` : ''}</td><td><span class="badge live">${window.MarketImport.KINDS[f.kind].label}</span></td><td class="num">${num(f.rows.length)}</td><td>${range(f.rows)}</td></tr>`).join('')}
        ${unknown.map((u) => `<tr><td>${esc(u)}</td><td colspan="3"><span class="badge bad">Format tidak dikenali, dilewati</span></td></tr>`).join('')}</tbody>
      </table></div>
      <div class="filters-row" style="margin-top:12px"><span class="spacer"></span>
        <button class="btn sm" type="button" id="impCancel">Batal</button>
        <button class="btn sm primary" type="button" id="impGo"${found.length ? '' : ' disabled'}>Import ${num(found.reduce((s, f) => s + f.rows.length, 0))} baris</button></div>`;
    $('#impCancel').addEventListener('click', () => { pending = null; showPreview(); });
    $('#impGo').addEventListener('click', doImport);
  }
  async function doImport() {
    const btn = $('#impGo');
    btn.disabled = true;
    let added = 0, updated = 0;
    try {
      for (const target of ['orders', 'settlements', 'live']) {
        const rows = pending.found.filter((f) => window.MarketImport.KINDS[f.kind].target === target).flatMap((f) => f.rows);
        for (let i = 0; i < rows.length; i += 400) {
          btn.textContent = `Mengimport ${num(i)} / ${num(rows.length)}…`;
          const res = await api('/api/import', json('POST', { kind: target, rows: rows.slice(i, i + 400) }));
          added += res.added; updated += res.updated;
        }
      }
      [data.orders, data.settlements, data.live] = await Promise.all([api('/api/orders'), api('/api/settlements'), api('/api/live')]);
      pending = null;
      window.RawPopup?.reset();
      toast(`Import selesai: ${num(added)} baru, ${num(updated)} diperbarui`);
      renderOnline();
    } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'Coba lagi'; }
  }

  // ---------- offline / 3PL / KOL / finance ----------
  const rangeOf = (name) => { const st = lstate[name] || { range: 'mtd' }; return st.range === 'all' ? { from: '0000-00-00', to: '9999-12-31' } : resolveRange(st.range || '30d'); };
  function renderOffline() {
    lstate.offline = lstate.offline || { range: 'mtd', limit: 100 };
    const r = rangeOf('offline');
    const rows = data.offline.filter((x) => x.date >= r.from && x.date <= r.to && x.status === 'completed');
    const total = rows.reduce((s, x) => s + x.qty * x.price - x.discount, 0);
    const unpaid = data.offline.filter((x) => x.status === 'completed' && x.payment !== 'lunas');
    const overdue = unpaid.filter((x) => x.dueDate && x.dueDate < today());
    const byOutlet = {};
    rows.forEach((x) => { byOutlet[x.outlet || '(tanpa nama)'] = (byOutlet[x.outlet || '(tanpa nama)'] || 0) + x.qty * x.price - x.discount; });
    const topOutlet = Object.entries(byOutlet).sort((a, b) => b[1] - a[1])[0];
    renderLedger('offline', '#view-offline', { before: `<div class="sum-cards">
      <div class="sum-card solid"><div class="k-label">Omzet offline</div><div class="k-value">${money(total)}</div><div class="k-sub">${num(rows.reduce((s, x) => s + x.qty, 0))} pasang</div></div>
      <div class="sum-card solid"><div class="k-label">Piutang (belum lunas)</div><div class="k-value" style="color:var(--warn)">${money(unpaid.reduce((s, x) => s + x.qty * x.price - x.discount, 0))}</div><div class="k-sub">${num(unpaid.length)} transaksi${overdue.length ? ` · <b style="color:var(--danger)">${overdue.length} lewat jatuh tempo</b>` : ''}</div></div>
      <div class="sum-card solid"><div class="k-label">Toko / distributor terbesar</div><div class="k-value" style="font-size:16px">${topOutlet ? esc(topOutlet[0]) : '–'}</div><div class="k-sub">${topOutlet ? money(topOutlet[1]) : ''}</div></div>
      <div style="display:flex;align-items:center"><button class="btn btn-export" type="button" id="offPdf">⬇ Export PDF</button></div>
    </div>` });
    $('#offPdf')?.addEventListener('click', () => offlinePdf(r));
  }
  function offlinePdf(r) {
    const R = window.PdfReport;
    const all = data.offline.filter((x) => x.date >= r.from && x.date <= r.to);
    const done = all.filter((x) => x.status === 'completed');
    const val = (x) => x.qty * x.price - x.discount;
    const total = done.reduce((s, x) => s + val(x), 0), units = done.reduce((s, x) => s + x.qty, 0);
    const unpaidP = done.filter((x) => x.payment !== 'lunas');
    const unpaidAll = data.offline.filter((x) => x.status === 'completed' && x.payment !== 'lunas');
    const group = (key) => { const g = {}; done.forEach((x) => { const k = key(x); const o = g[k] = g[k] || { v: 0, q: 0, n: 0, unpaid: 0, type: x.type }; o.v += val(x); o.q += x.qty; o.n++; if (x.payment !== 'lunas') o.unpaid += val(x); }); return Object.entries(g).sort((a, b) => b[1].v - a[1].v); };
    const outlets = group((x) => x.outlet || '(no name)');
    const TYPE_EN = { toko: 'Store', distributor: 'Distributor', reseller: 'Reseller', event: 'Event / bazaar' };
    const types = group((x) => TYPE_EN[x.type] || x.type);
    const days = group((x) => x.date).sort((a, b) => a[0].localeCompare(b[0]));
    const body = `
      ${R.h2('Offline sales summary')}
      ${R.tiles([
        R.tile('Offline revenue', R.rp(total), `${R.num(done.length)} transactions`, true),
        R.tile('Pairs sold (stock out)', R.num(units), `avg ${done.length ? R.rp(total / done.length) : '–'} / transaction`),
        R.tile('Receivables this period', R.rp(unpaidP.reduce((s, x) => s + val(x), 0)), `${R.num(unpaidP.length)} unpaid transactions`),
        R.tile('Total outstanding receivables', R.rp(unpaidAll.reduce((s, x) => s + val(x), 0)), `${R.num(unpaidAll.filter((x) => x.dueDate && x.dueDate < today()).length)} overdue`),
      ])}
      <div class="two">
        <div>${R.h2('By store / distributor', 'revenue')}${R.table([['Store / distributor'], ['Type'], ['Trx', 1], ['Pairs', 1], ['Revenue', 1]], outlets.map(([n, x], i) => [`<span class="rank">${i + 1}</span>${esc(n)}`, esc(TYPE_EN[x.type] || x.type || ''), R.num(x.n), R.num(x.q), `<b>${R.rp(x.v)}</b>`]), null, 'No offline sales yet.')}</div>
        <div>${R.h2('By type')}${R.table([['Type'], ['Trx', 1], ['Pairs', 1], ['Revenue', 1], ['Share', 1]], types.map(([n, x]) => [esc(n), R.num(x.n), R.num(x.q), R.rp(x.v), R.pct(total ? x.v / total : NaN)]))}</div>
      </div>
      ${R.h2('Sales by date', 'daily totals')}
      ${R.table([['Date'], ['Transactions', 1], ['Pairs', 1], ['Unpaid', 1], ['Revenue', 1]], days.map(([d, x]) => [R.longDate(d), R.num(x.n), R.num(x.q), x.unpaid ? R.rp(x.unpaid) : '–', `<b>${R.rp(x.v)}</b>`]), ['Total', R.num(done.length), R.num(units), R.rp(unpaidP.reduce((s, x) => s + val(x), 0)), R.rp(total)])}
      ${unpaidAll.length ? `${R.h2('Outstanding receivables', `${R.num(unpaidAll.length)} transactions`)}${R.table([['Date'], ['Store / distributor'], ['Invoice'], ['Amount', 1], ['Due date'], ['Status']], unpaidAll.sort((a, b) => (a.dueDate || '9').localeCompare(b.dueDate || '9')).map((x) => [R.longDate(x.date), esc(x.outlet), esc(x.invoice || '–'), R.rp(val(x)), x.dueDate ? R.longDate(x.dueDate) : '–', x.dueDate && x.dueDate < today() ? '<span class="chip bad">Overdue</span>' : `<span class="chip warn">${({ tempo: 'Credit terms', belum: 'Unpaid', dp: 'Down payment' })[x.payment] || PAY[x.payment]}</span>`]))}` : ''}`;
    R.open({ title: 'Offline Sales Report', period: R.period(r.from, r.to), meta: [['Period', R.period(r.from, r.to)], ['Scope', 'Store, distributor, reseller, event']], body,
      note: 'Completed transactions only. Receivables = credit-term / unpaid sales.', sign: ['Prepared by', 'Approved by'] });
  }

  // latest report per warehouse + item + size
  function latest3pl() {
    const map = new Map();
    data.stock3pl.forEach((r) => {
      const k = `${r.warehouse}|${r.productId || r.sku || r.name}|${r.size}`;
      const cur = map.get(k);
      if (!cur || r.date >= cur.date) map.set(k, r);
    });
    return [...map.values()];
  }
  function renderStock3pl() {
    const v = $('#view-stock3pl');
    const now = latest3pl().sort((a, b) => a.warehouse.localeCompare(b.warehouse) || itemName(a).localeCompare(itemName(b)) || a.size.localeCompare(b.size));
    const limit = window.A.settings.lowStock || 5;
    const tot = now.reduce((s, x) => s + x.available, 0);
    v.innerHTML = `
      <header class="bar"><div><h1>Stok 3PL</h1><p class="muted">Stok terakhir di gudang 3PL. Input manual atau import CSV laporan gudang; yang ditampilkan adalah laporan terbaru per barang.</p></div></header>
      <div class="sum-cards">
        <div class="sum-card solid"><div class="k-label">Total tersedia</div><div class="k-value">${num(tot)} pasang</div><div class="k-sub">${num(new Set(now.map((x) => x.warehouse)).size)} gudang</div></div>
        <div class="sum-card solid"><div class="k-label">Reserved</div><div class="k-value">${num(now.reduce((s, x) => s + x.reserved, 0))}</div></div>
        <div class="sum-card solid"><div class="k-label">Stok rendah (≤ ${limit})</div><div class="k-value" style="color:var(--warn)">${num(now.filter((x) => x.available > 0 && x.available <= limit).length)}</div></div>
        <div class="sum-card solid"><div class="k-label">Habis</div><div class="k-value" style="color:var(--danger)">${num(now.filter((x) => x.available <= 0).length)}</div></div>
      </div>
      <section class="panel solid" style="margin-bottom:16px">
        <div class="panel-head"><h2>Stok sekarang</h2></div>
        <div class="table-wrap"><table class="data">
          <thead><tr><th>Gudang</th><th>SKU</th><th>Barang</th><th>Ukuran</th><th class="num">Tersedia</th><th class="num">Reserved</th><th class="num">Rusak</th><th>Update</th></tr></thead>
          <tbody>${now.map((x) => `<tr><td>${esc(x.warehouse)}</td><td>${esc(x.sku || '–')}</td><td>${esc(itemName(x))}</td><td>${esc(x.size || '–')}</td><td class="num"><span class="badge ${x.available <= 0 ? 'bad' : x.available <= limit ? 'warn' : 'live'}">${num(x.available)}</span></td><td class="num">${num(x.reserved)}</td><td class="num">${num(x.damaged)}</td><td>${fmtDate(x.date)}</td></tr>`).join('') || '<tr><td colspan="8" class="muted" style="text-align:center;padding:30px">Belum ada laporan stok 3PL.</td></tr>'}</tbody>
        </table></div>
      </section>
      <section class="panel solid" id="stock3plLedger"></section>`;
    renderLedger('stock3pl', '#stock3plLedger', { header: false });
  }

  function renderKol() {
    lstate.kol = lstate.kol || { range: 'all', limit: 100 };
    const r = rangeOf('kol');
    const rows = data.kol.filter((x) => x.date >= r.from && x.date <= r.to);
    const posted = rows.filter((x) => x.contentStatus === 'posted');
    const views = posted.reduce((s, x) => s + x.views, 0);
    const cost = rows.reduce((s, x) => s + x.cost, 0);
    const units = rows.filter((x) => x.shipStatus !== 'batal').reduce((s, x) => s + x.qty, 0);
    const seedValue = rows.filter((x) => x.shipStatus !== 'batal').reduce((s, x) => s + x.qty * unitCost(x.productId), 0);
    const lateN = rows.filter(late).length;
    renderLedger('kol', '#view-kol', { before: `<div class="sum-cards">
      <div class="sum-card solid"><div class="k-label">KOL</div><div class="k-value">${num(rows.length)}</div><div class="k-sub">${num(rows.filter((x) => x.shipStatus === 'diterima').length)} sudah terima barang</div></div>
      <div class="sum-card solid"><div class="k-label">Sudah posting</div><div class="k-value">${num(posted.length)} / ${num(rows.length)}</div><div class="k-sub">${pct(rows.length ? posted.length / rows.length : NaN)}${lateN ? ` · <b style="color:var(--danger)">${lateN} telat</b>` : ''}</div></div>
      <div class="sum-card solid"><div class="k-label">Total views</div><div class="k-value">${compact(views)}</div><div class="k-sub">engagement ${compact(posted.reduce((s, x) => s + x.likes + x.comments + x.shares, 0))}</div></div>
      <div class="sum-card solid"><div class="k-label">Biaya seeding</div><div class="k-value">${money(cost + seedValue)}</div><div class="k-sub">fee <span data-idr="${cost}">${compact(cost)}</span> + barang ${num(units)} psg (<span data-idr="${seedValue}">${compact(seedValue)}</span>)</div></div>
      <div class="sum-card solid"><div class="k-label">Biaya per 1.000 views</div><div class="k-value">${views ? money(((cost + seedValue) / views) * 1000) : '–'}</div></div>
    </div>` });
  }

  function renderFinance() {
    lstate.cashflow = lstate.cashflow || { range: 'mtd', limit: 100 };
    const r = rangeOf('cashflow');
    const rows = data.cashflow.filter((x) => x.date >= r.from && x.date <= r.to);
    const cin = rows.filter((x) => x.type === 'in').reduce((s, x) => s + x.amount, 0);
    const cout = rows.filter((x) => x.type === 'out').reduce((s, x) => s + x.amount, 0);
    const payout = data.settlements.filter((s) => { const d = s.releaseDate || s.date; return d >= r.from && d <= r.to; }).reduce((s, x) => s + x.payout, 0);
    const ads = data.ads.filter((x) => x.date >= r.from && x.date <= r.to).reduce((s, x) => s + x.spend, 0);
    const byCat = {};
    rows.filter((x) => x.type === 'out').forEach((x) => { byCat[x.category] = (byCat[x.category] || 0) + x.amount; });
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const maxCat = Math.max(1, ...cats.map(([, x]) => x));
    renderLedger('cashflow', '#view-finance', { before: `<div class="sum-cards">
      <div class="sum-card solid"><div class="k-label">Uang masuk</div><div class="k-value" style="color:var(--good)">${money(cin)}</div></div>
      <div class="sum-card solid"><div class="k-label">Uang keluar</div><div class="k-value" style="color:var(--danger)">${money(cout)}</div></div>
      <div class="sum-card solid"><div class="k-label">Arus kas bersih</div><div class="k-value">${money(cin - cout)}</div></div>
      <div class="sum-card solid"><div class="k-label">Penghasilan marketplace</div><div class="k-value">${money(payout)}</div><div class="k-sub">dari file income (info)</div></div>
      <div class="sum-card solid"><div class="k-label">Spending iklan tercatat</div><div class="k-value">${money(ads)}</div><div class="k-sub">dari menu Iklan (info)</div></div>
    </div>${cats.length ? `<section class="panel solid" style="margin-bottom:14px"><div class="panel-head"><h2>Pengeluaran terbesar</h2></div><div class="hbar">${cats.map(([c, x]) => `<div class="hbar-row"><span class="hb-name">${esc(c)}</span><span class="hb-track"><i style="width:${(x / maxCat) * 100}%;background:#e34948"></i></span><span class="hb-val">${money(x)}</span></div>`).join('')}</div></section>` : ''}` });
  }

  // ---------- wiring ----------
  let current = 'dashboard';
  function refresh() {
    const views = {
      dashboard: renderDashboard, sales: renderSales, ads: renderAds, stock: renderStock, online: renderOnline,
      offline: renderOffline, kol: renderKol, finance: renderFinance, adbudget: renderBudgetPage,
      expenses: () => renderLedger('expenses', '#view-expenses'),
    };
    const fn = views[current] || extraViews[current];
    if (fn && !$(`#view-${current}`).hidden) fn();
  }
  document.addEventListener('admin:ready', async () => {
    setRange('mtd');
    renderDashboard();
    // each user only receives the collections their roles allow; the rest stay empty
    const got = await Promise.all(COLLS.map((n) => api(`/api/${n}`).catch(() => [])));
    COLLS.forEach((n, i) => { data[n] = Array.isArray(got[i]) ? got[i] : []; });
    loaded = true;
    refresh();
    document.dispatchEvent(new CustomEvent('admin:loaded', { detail: current }));
  });
  document.addEventListener('admin:view', (e) => { current = e.detail; if (loaded) refresh(); });
  document.addEventListener('admin:settings', () => { if (loaded) refresh(); });
  document.addEventListener('admin:products', () => { if (loaded) refresh(); });
  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (current === 'dashboard' && loaded) renderDashboard(); }, 200); });

  // shared with other admin modules
  window.Biz = {
    manualBtn, manualForm,
    data, LEDGERS, openRecord, save, renderLedger, fillSelect, refresh, productOptions, pname, chBadge, SALES_CH, ADS_CH, ADS_CAMPAIGNS,
    fmtDate, fmtDay, money, num, compact, pct, esc, today, addDays, toCsv, prevRange, rangeBar, bindRangeBar, periodOf, summary, computeLive, buckets, mainChart, salesReport,
    deltaVs(a, b, prev) { cmpLabel = rangeLabel(prev); return delta(a, b); },
    get loaded() { return loaded; },
    registerView(name, fn) { extraViews[name] = fn; },
    renderBudgetPage,
  };
})();
