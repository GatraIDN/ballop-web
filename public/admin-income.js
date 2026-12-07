// BALLOP admin: Income data, one channel at a time. Shows how GMV becomes Income, every deduction with a short
// explanation, the adjustments (kept out of Income) and the income of each order. Rules: admin-v3.js.
(() => {
  const { $, $$ } = window.A;
  const B = window.Biz, V3 = window.SalesV3, MI = window.MarketImport;
  const { esc, num, money, pct, fmtDate, today, toCsv, SALES_CH } = B;

  const CHANNELS = ['shopee', 'tiktok', 'tokopedia', 'all'];
  const chLabel = (c) => (c === 'all' ? 'Semua channel' : SALES_CH[c].label);
  const st = { ch: 'shopee', range: 'mtd', from: '', to: '', q: '', kind: '', limit: 100, open: '' };

  // column name in the export -> [name shown, what it is]
  const INFO = {
    'Biaya Administrasi (termasuk PPN 11%)': ['Biaya administrasi', 'Komisi penjualan Shopee, sudah termasuk PPN 11%'],
    'Biaya Proses Pesanan': ['Biaya proses pesanan', 'Biaya memproses pesanan'],
    'Biaya Pembayaran': ['Biaya pembayaran', 'Biaya layanan pembayaran'],
    'Biaya Transaksi': ['Biaya transaksi', 'Biaya transaksi dari Shopee'],
    'Biaya Layanan Promo XTRA': ['Promo XTRA', 'Biaya ikut program Promo XTRA'],
    'Biaya Layanan Shopee Video XTRA': ['Shopee Video XTRA', 'Biaya ikut program Shopee Video XTRA'],
    'Biaya Layanan Shopee Live XTRA': ['Shopee Live XTRA', 'Biaya ikut program Shopee Live XTRA'],
    'Biaya Kampanye': ['Biaya kampanye', 'Biaya ikut kampanye Shopee'],
    'Biaya Isi Saldo Otomatis (dari Penghasilan)': ['Isi saldo iklan otomatis', 'Sebagian penghasilan pesanan dipakai untuk mengisi saldo iklan Shopee'],
    'Voucher disponsor oleh Penjual': ['Voucher penjual', 'Voucher yang ditanggung toko'],
    'Cashback Koin disponsori Penjual': ['Cashback koin penjual', 'Koin pembeli yang ditanggung toko'],
    'Diskon Produk dari Shopee': ['Diskon produk dari Shopee', 'Diskon yang ditanggung Shopee dan menambah income'],
    'Biaya Komisi AMS': ['Komisi AMS', 'Komisi affiliate Shopee'],
    'Ongkir Dibayar Pembeli': ['Ongkir dibayar pembeli', 'Ongkir dari pembeli'],
    'Ongkos Kirim yang Dibayarkan ke Jasa Kirim': ['Ongkir ke jasa kirim', 'Ongkir yang dibayarkan ke kurir'],
    'Gratis Ongkir dari Shopee': ['Gratis ongkir dari Shopee', 'Ongkir yang ditanggung Shopee'],
    'Ongkos Kirim Pengembalian Barang': ['Ongkir retur', 'Ongkir pengembalian barang'],
    'Platform commission fee': ['Komisi platform', 'Komisi penjualan TikTok Shop / Tokopedia'],
    'Dynamic commission': ['Komisi dinamis', 'Komisi tambahan dari platform'],
    'Mall service fee': ['Biaya layanan Mall', 'Biaya layanan toko Mall'],
    'Order processing fee': ['Biaya pemrosesan pesanan', 'Biaya memproses pesanan'],
    'Growth Xtra Program service fee': ['Growth Xtra', 'Biaya ikut program Growth Xtra'],
    'Growth Xtra Program Super service fee': ['Growth Xtra Program Super', 'Biaya ikut Growth Xtra Program Super'],
    'Article 22 Income Tax withheld': ['PPh Pasal 22', 'Pajak yang dipungut marketplace'],
    'GMV Max coupon': ['Voucher GMV Max', 'Voucher dari iklan GMV Max yang dipotong dari pesanan'],
    'Affiliate Commission': ['Komisi affiliate', 'Komisi kreator affiliate'],
    'Affiliate Shop Ads commission': ['Komisi iklan toko affiliate', 'Komisi affiliate dari pesanan lewat iklan toko'],
    'Logistics service fee': ['Biaya layanan logistik', 'Biaya layanan pengiriman'],
    'Shipping cost borne by the platform': ['Ongkir ditanggung platform', 'Ongkir yang ditanggung TikTok / Tokopedia'],
    'Shipping costs passed on to the logistics provider': ['Ongkir ke jasa kirim', 'Ongkir yang dibayarkan ke kurir'],
    'Shipping cost paid by the customer': ['Ongkir dibayar pembeli', 'Ongkir dari pembeli'],
    'Refunded shipping cost paid by the customer': ['Refund ongkir pembeli', 'Ongkir yang dikembalikan ke pembeli'],
    'Exchange shipping fee (passed on to the customer)': ['Ongkir penukaran', 'Ongkir penukaran barang'],
    'Return shipping costs (passed on to the customer)': ['Ongkir retur', 'Ongkir pengembalian barang'],
  };
  const info = (k) => (/^Biaya Gratis Ongkir XTRA/i.test(k) ? [`Gratis Ongkir XTRA${(k.match(/Kategori \w+/) || [''])[0].replace(/^(?=.)/, ' · ')}`, 'Biaya ikut program Gratis Ongkir XTRA'] : INFO[k] || [k, 'Sesuai nama kolom di file income']);
  const PARTS = [
    ['platform', 'Platform Fee', 'Semua potongan marketplace, termasuk iklan dan voucher per pesanan', -1],
    ['ongkir', 'Ongkir', 'Selisih ongkir. Minus memotong income, plus mengurangi potongan', -1],
    ['affiliate', 'Affiliate', 'Komisi affiliate', -1],
    ['subsidi', 'Subsidi', 'Tambahan dari marketplace', 1],
  ];
  const signed = (v) => `<span class="${v < 0 ? 'v3-neg' : v > 0 ? 'v3-pos' : ''}">${v > 0 ? '+' : ''}${money(v)}</span>`;
  // totals per export column: [{key, part, v, n, ads}]
  function lineTotals(rows) {
    const m = new Map();
    rows.forEach((r) => r.list.forEach((x) => { const y = m.get(x.key) || { ...x, v: 0, n: 0 }; y.v += x.v; y.n++; m.set(x.key, y); }));
    return [...m.values()].sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  }
  const flowCard = (label, value, sub, cls = '') => `<div class="sum-card solid ${cls}"><div class="k-label">${label}</div><div class="k-value">${value}</div><div class="k-sub">${sub}</div></div>`;

  function render() {
    const v = $('#view-income');
    const r = B.periodOf(st), whole = st.range === 'all';
    const from = whole ? '' : r.from, to = whole ? '' : r.to;
    const every = V3.incomes(B.data.settlements, V3.orders(B.data.orders), MI.feeGroup, from, to);
    const all = every.filter((x) => st.ch === 'all' || x.ch === st.ch);
    const adj = V3.adjustments(B.data.settlements, from, to).filter((x) => st.ch === 'all' || x.ch === st.ch);
    const over = all.filter((x) => from && x.date && x.date < from), now = all.filter((x) => !over.includes(x));
    const t = V3.total(all), L = lineTotals(all);
    const share = (x) => (t.gmv > 0 ? pct(x / t.gmv) : '–');
    const ads = all.reduce((a, x) => a + x.ads, 0);
    const adjSum = adj.reduce((a, x) => a + x.v, 0), adjAds = adj.filter((x) => x.ads).reduce((a, x) => a + x.v, 0);
    const q = st.q.toLowerCase();
    const rows = all.filter((x) => (!st.kind || (st.kind === 'over') === over.includes(x)) && (!q || `${x.id} ${x.product}`.toLowerCase().includes(q))).reverse();
    const price = t.gmv + all.reduce((a, x) => a + x.refund, 0);
    const partTable = ([key, title, note, sign]) => {
      const list = L.filter((x) => x.part === key), sum = t[key] * sign;
      return `<section class="panel solid"><div class="panel-head"><div><h2>${title}</h2><p class="muted small">${note}</p></div><b class="v3-sum">${signed(sum)}</b></div>
        <div class="table-wrap"><table class="data"><thead><tr><th>Potongan</th><th class="num">Pesanan</th><th class="num">Jumlah</th><th class="num">% GMV</th></tr></thead><tbody>
        ${list.map((x) => { const [name, why] = info(x.key); return `<tr><td class="v3-line"><b>${esc(name)}</b>${x.ads ? ' <span class="badge warn">iklan</span>' : ''}<small>${esc(why)}</small></td><td class="num">${num(x.n)}</td><td class="num">${signed(x.v)}</td><td class="num">${share(Math.abs(x.v))}</td></tr>`; }).join('') || '<tr><td colspan="4" class="muted">Tidak ada di periode ini.</td></tr>'}</tbody>
        ${list.length ? `<tfoot><tr><td>Total ${title}</td><td></td><td class="num">${signed(sum)}</td><td class="num">${share(Math.abs(sum))}</td></tr></tfoot>` : ''}</table></div></section>`;
    };
    const sumRow = (label, list, cls = '') => { const x = V3.total(list); return `<tr class="${cls}"><td>${label}</td><td class="num">${num(x.n)}</td><td class="num">${money(x.gmv)}</td><td class="num">${money(x.platform)}</td><td class="num">${money(x.ongkir)}</td><td class="num">${money(x.affiliate)}</td><td class="num">${money(x.subsidi)}</td><td class="num"><b>${money(x.income)}</b></td></tr>`; };

    v.innerHTML = `
      <header class="bar"><div><h1>Income data · ${chLabel(st.ch)}</h1><p class="muted">Dana pesanan yang sudah cair. Tanggal = tanggal dana dilepaskan.</p></div>
        <span class="dh-actions"><button class="btn sm" type="button" id="incExport">⬇ CSV</button><button class="btn sm btn-export" type="button" id="incPdf">⬇ PDF</button></span></header>
      <div class="seg glass v3-chs">${CHANNELS.map((c) => `<button type="button" data-ch="${c}" class="${st.ch === c ? 'on' : ''}" aria-pressed="${st.ch === c}">${chLabel(c)} (${num(every.filter((x) => c === 'all' || x.ch === c).length)})</button>`).join('')}</div>
      ${B.rangeBar(st)}
      <div class="v3-flow">
        ${flowCard('GMV', money(t.gmv), `${num(t.n)} pesanan · harga setelah diskon ${money(price)} − refund ${money(price - t.gmv)}`)}<span class="sl-op">−</span>
        ${flowCard('Platform Fee', money(t.platform), `${share(t.platform)} dari GMV · termasuk iklan ${money(ads)}`, 'neg')}<span class="sl-op">−</span>
        ${flowCard('Ongkir', money(t.ongkir), `${share(t.ongkir)} dari GMV`, 'neg')}<span class="sl-op">−</span>
        ${flowCard('Affiliate', money(t.affiliate), `${share(t.affiliate)} dari GMV`, 'neg')}<span class="sl-op">+</span>
        ${flowCard('Subsidi', money(t.subsidi), `${share(t.subsidi)} dari GMV`)}<span class="sl-op">=</span>
        ${flowCard('Income', money(t.income), `${share(t.income)} dari GMV`, 'hero')}
      </div>
      <section class="panel solid"><div class="panel-head"><h2>Income & carry over</h2><span class="muted small">carry over = order sebelum periode ini, cair di periode ini</span></div>
        <div class="table-wrap"><table class="data"><thead><tr><th>Jenis</th><th class="num">Pesanan</th><th class="num">GMV</th><th class="num">Platform Fee</th><th class="num">Ongkir</th><th class="num">Affiliate</th><th class="num">Subsidi</th><th class="num">Income</th></tr></thead>
        <tbody>${sumRow('Order di periode ini', now)}${sumRow('Carry over', over)}</tbody><tfoot>${sumRow('Total', all)}</tfoot></table></div></section>
      <section class="panel solid v3-adj"><div class="panel-head"><div><h2>Penyesuaian (tidak masuk Income)</h2><p class="muted small">Potongan atau tambahan saldo di luar pencairan pesanan</p></div><b class="v3-sum">${signed(adjSum)}</b></div>
        <div class="table-wrap"><table class="data"><thead><tr><th>Tanggal</th><th>Platform</th><th>No. Pesanan / ID</th><th>Jenis Penyesuaian</th><th>Keterangan</th><th class="num">Nominal</th></tr></thead><tbody>
        ${adj.map((x) => `<tr><td>${fmtDate(x.date)}</td><td>${esc(SALES_CH[x.ch].label)}</td><td><button type="button" class="v3-id" data-raw="settlements" data-key="${esc(x.key)}" title="Lihat data asli">${esc(x.id || '–')}</button></td><td>${esc(x.type)}${x.ads ? ' <span class="badge warn">iklan</span>' : ''}</td><td>${esc(x.why)}</td><td class="num"><b>${signed(x.v)}</b></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Tidak ada penyesuaian di periode ini.</td></tr>'}</tbody>
        ${adj.length ? `<tfoot><tr><td colspan="5">Iklan ${money(adjAds)} · lainnya ${money(adjSum - adjAds)}</td><td class="num">${signed(adjSum)}</td></tr></tfoot>` : ''}</table></div>
        <div class="v3-cash"><span>Income <b>${money(t.income)}</b></span><i>${adjSum < 0 ? '−' : '+'}</i><span>Penyesuaian <b>${money(Math.abs(adjSum))}</b></span><i>=</i><span>Dana bersih yang diterima <b>${money(t.income + adjSum)}</b></span></div></section>
      <div class="v3-parts">${PARTS.map(partTable).join('')}</div>
      <section class="panel solid"><div class="panel-head"><h2>Income per pesanan</h2><span class="muted small">${num(rows.length)} pesanan · klik ▸ untuk melihat potongannya</span></div>
        <div class="filters-row"><select data-i="kind" aria-label="Jenis"><option value="">Semua</option><option value="now"${st.kind === 'now' ? ' selected' : ''}>Order di periode ini</option><option value="over"${st.kind === 'over' ? ' selected' : ''}>Carry over</option></select>
          <input type="search" data-i="q" placeholder="Cari no. pesanan / produk…" aria-label="Cari no. pesanan atau produk" value="${esc(st.q)}"></div>
        <div class="table-wrap v3-wrap"><table class="data v3-table"><thead><tr><th></th><th>Order Number</th><th>Order Create Date</th><th>Settlement Date</th>${st.ch === 'all' ? '<th>Platform</th>' : ''}<th>Product Name</th><th class="num">QTY</th><th class="num">GMV</th><th class="num">Platform Fee</th><th class="num">Ongkir</th><th class="num">Affiliate</th><th class="num">Subsidi</th><th class="num">Income</th><th>retur/refund</th></tr></thead>
        <tbody>${rows.slice(0, st.limit).map((x) => { const open = st.open === x.key; return `<tr><td><button type="button" class="v3-open" data-open-row="${esc(x.key)}" aria-expanded="${open}" aria-label="Rincian ${esc(x.id)}">${open ? '▾' : '▸'}</button></td><td><button type="button" class="v3-id" data-raw="settlements" data-key="${esc(x.key)}" title="Lihat data asli">${esc(x.id)}</button>${over.includes(x) ? ' <span class="badge">carry over</span>' : ''}</td><td>${x.date ? fmtDate(x.date) : '–'}</td><td>${fmtDate(x.paid)}</td>${st.ch === 'all' ? `<td>${esc(SALES_CH[x.ch].label)}</td>` : ''}<td class="v3-prod" title="${esc(x.product)}">${esc(x.product || '–')}</td><td class="num">${num(x.qty)}</td><td class="num">${money(x.gmv)}</td><td class="num">${money(x.platform)}</td><td class="num">${money(x.ongkir)}</td><td class="num">${money(x.affiliate)}</td><td class="num">${money(x.subsidi)}</td><td class="num"><b>${money(x.income)}</b></td><td><span class="badge${x.back ? ' bad' : ''}">${x.back ? 'ya' : 'tidak'}</span></td></tr>
          ${open ? `<tr class="v3-detail"><td colspan="${st.ch === 'all' ? 14 : 13}"><div><p>Harga setelah diskon ${money(x.gmv + x.refund)}${x.refund ? ` − refund ${money(x.refund)}` : ''} = GMV <b>${money(x.gmv)}</b></p>${PARTS.map(([k, title]) => { const l = x.list.filter((y) => y.part === k); return l.length ? `<section><b>${title}</b>${l.map((y) => `<span>${esc(info(y.key)[0])}${y.ads ? ' <em class="badge warn">iklan</em>' : ''}<i>${signed(y.v)}</i></span>`).join('')}</section>` : ''; }).join('')}</div></td></tr>` : ''}`; }).join('') || `<tr><td colspan="14" class="muted" style="text-align:center;padding:28px">Tidak ada income ${chLabel(st.ch)} di periode ini.</td></tr>`}</tbody></table></div>
        ${rows.length > st.limit ? `<p style="text-align:center;margin:14px 0 0"><button class="btn sm" type="button" id="incMore">Tampilkan semua (${num(rows.length)})</button></p>` : ''}
      </section>
      ${B.manualBox('settlements')}`;

    $$('[data-ch]', v).forEach((b) => b.addEventListener('click', () => { Object.assign(st, { ch: b.dataset.ch, limit: 100, open: '' }); render(); $(`[data-ch="${st.ch}"]`, v).focus({ preventScroll: true }); document.dispatchEvent(new CustomEvent('admin:loaded', { detail: 'income' })); }));
    $$('[data-i]', v).forEach((el) => el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => {
      st[el.dataset.i] = el.value; st.limit = 100;
      if (el.tagName !== 'INPUT') { render(); return; }
      clearTimeout(st.t);
      st.t = setTimeout(() => { if (v.hidden) return; render(); const n = $('input[data-i=q]', v); n.focus({ preventScroll: true }); n.setSelectionRange(st.q.length, st.q.length); }, 300);
    }));
    B.bindRangeBar(v, st, render);
    window.RawPopup.bind(v);
    $$('[data-open-row]', v).forEach((b) => b.addEventListener('click', () => { st.open = st.open === b.dataset.openRow ? '' : b.dataset.openRow; render(); [...$$('[data-open-row]', v)].find((x) => x.dataset.openRow === b.dataset.openRow)?.focus({ preventScroll: true }); }));
    $('#incMore')?.addEventListener('click', () => { st.limit = Infinity; render(); });
    B.manualForm(v, render);
    $('#incExport').addEventListener('click', () => {
      const cols = L.filter((x) => x.part !== 'refund').map((x) => x.key);
      const head = ['Order Number', 'Order Create Date', 'Settlement Date', 'Jenis', 'Platform', 'Product Name', 'QTY', 'GMV', 'Platform Fee', 'Ongkir', 'Affiliate', 'Subsidi', 'Income', 'retur/refund', ...cols];
      const body = rows.map((x) => [x.id, x.date, x.paid, over.includes(x) ? 'Carry over' : 'Order periode ini', SALES_CH[x.ch].label, x.product, x.qty, x.gmv, x.platform, x.ongkir, x.affiliate, x.subsidi, x.income, x.back ? 'ya' : 'tidak', ...cols.map((k) => x.list.find((y) => y.key === k)?.v || 0)]);
      window.A.download(`ballop-income-${st.ch}-${from || 'semua'}_${to || today()}-${today()}.csv`, new Blob([`﻿${toCsv([head, ...body])}`], { type: 'text/csv' }));
    });
    $('#incPdf').addEventListener('click', () => {
      const R = window.PdfReport, line = (label, list) => { const x = V3.total(list); return [label, R.num(x.n), R.rp(x.gmv), R.rp(x.platform), R.rp(x.ongkir), R.rp(x.affiliate), R.rp(x.subsidi), `<b>${R.rp(x.income)}</b>`]; };
      const head = [['Jenis'], ['Pesanan', 1], ['GMV', 1], ['Platform Fee', 1], ['Ongkir', 1], ['Affiliate', 1], ['Subsidi', 1], ['Income', 1]];
      R.open({ title: `Income Report · ${chLabel(st.ch)}`, period: whole ? 'Semua data' : R.period(from, to), meta: [['Periode', whole ? 'Semua data' : R.period(from, to)], ['Channel', chLabel(st.ch)]],
        body: `${R.tiles([R.tile('GMV', R.rp(t.gmv), `${R.num(t.n)} pesanan`), R.tile('Platform Fee', R.rp(t.platform), `${share(t.platform)} dari GMV`), R.tile('Ongkir', R.rp(t.ongkir)), R.tile('Affiliate', R.rp(t.affiliate)), R.tile('Subsidi', R.rp(t.subsidi)), R.tile('Income', R.rp(t.income), `${share(t.income)} dari GMV`, true)], 3)}
          ${R.h2('Income & carry over')}${R.table(head, [line('Order di periode ini', now), line('Carry over', over)], line('Total', all))}
          ${PARTS.map(([k, title, , sign]) => { const list = L.filter((x) => x.part === k); return list.length ? `${R.h2(title)}${R.table([['Potongan'], ['Penjelasan'], ['Jumlah', 1], ['% GMV', 1]], list.map((x) => [`${esc(info(x.key)[0])}${x.ads ? ' (iklan)' : ''}`, esc(info(x.key)[1]), R.rp(x.v), share(Math.abs(x.v))]), [`Total ${title}`, '', R.rp(t[k] * sign), share(Math.abs(t[k]))])}` : ''; }).join('')}
          ${adj.length ? `${R.h2('Penyesuaian', 'tidak masuk Income')}${R.table([['Tanggal'], ['Channel'], ['ID'], ['Jenis'], ['Nominal', 1]], adj.map((x) => [fmtDate(x.date), SALES_CH[x.ch].label, esc(x.id), esc(x.type), R.rp(x.v)]), ['Total', '', '', '', R.rp(adjSum)])}` : ''}`,
        note: 'Income = GMV − Platform Fee − Ongkir − Affiliate + Subsidi. Potongan iklan per pesanan masuk Platform Fee. Penyesuaian tidak masuk Income.' });
    });
  }

  // popup with every column of the original export row(s) behind an order / income line
  const KIND_LABEL = { orders: 'Order', settlements: 'Income', live: 'Live' };
  let cache = {};
  async function openRaw(kind, key) {
    const box = document.createElement('div');
    box.className = 'raw-pop';
    box.innerHTML = '<div class="raw-card"><p class="muted">Memuat…</p></div>';
    document.body.appendChild(box);
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) close(); });
    try {
      const ck = `${kind}|${key}`;
      if (!(ck in cache)) cache[ck] = (await window.A.api(`/api/raw?kind=${kind}&key=${encodeURIComponent(key)}`))[key];
      const rows = cache[ck];
      const rec = (B.data[kind] || []).find((r) => r.key === key) || {};
      const title = rec.orderId || rec.roomId || key;
      const section = (pairs, i) => {
        const row = Object.fromEntries(pairs);
        const by = row['Lihat berdasarkan'];
        const head = rows.length > 1 ? `<h3>${by ? `${esc(by)}${row['Nama Produk'] && row['Nama Produk'] !== '-' ? ` · ${esc(row['Nama Produk'])}` : ''}` : `Baris ${i + 1}`}</h3>` : '';
        return `${head}<table class="raw-table">${pairs.map(([k, val]) => `<tr><th>${esc(k)}</th><td>${typeof val === 'number' ? num(val) : esc(val)}</td></tr>`).join('')}</table>`;
      };
      box.querySelector('.raw-card').innerHTML = `
        <header><div><span class="muted small">${KIND_LABEL[kind]} · ${esc(SALES_CH[rec.channel]?.label || rec.channel || '')}</span><h2>${esc(title)}</h2></div>
          <input type="search" placeholder="Cari kolom…" data-rawq><button class="btn sm" type="button" data-close>✕</button></header>
        <div class="raw-body">${rows && rows.length ? rows.map(section).join('') : '<p class="muted">Data asli Excel untuk baris ini belum tersimpan. Import ulang file-nya untuk melihat semua kolom.</p>'}</div>`;
      const q = box.querySelector('[data-rawq]');
      q.focus();
      q.addEventListener('input', () => { const t = q.value.toLowerCase(); box.querySelectorAll('.raw-table tr').forEach((tr) => { tr.hidden = !!t && !tr.textContent.toLowerCase().includes(t); }); });
    } catch (e) { box.querySelector('.raw-card').innerHTML = `<p class="muted">${esc(e.message)}</p><button class="btn sm" type="button" data-close>Tutup</button>`; }
  }
  window.RawPopup = {
    open: openRaw,
    bind(root) { root.querySelectorAll('[data-raw]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); openRaw(b.dataset.raw, b.dataset.key); })); },
    reset() { cache = {}; },
  };

  B.registerView('income', render);
})();
