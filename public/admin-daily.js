// BALLOP admin: daily task checklist + PDF. The combined PDF puts the daily task, sales, ads and warehouse reports in
// one file; each part comes from the same function as its own PDF, so the numbers are always equal.
// The page is in Indonesian, the PDF in simple English like the other reports.
(() => {
  const { $$, api, json, toast } = window.A;
  const B = window.Biz;
  const { esc, num, fmtDate, today, addDays } = B;
  const SITE = 'ballop.web.id/admin';

  const T = (id, name, en, check = '') => ({ id, name, en, check });
  const DEFAULT = [
    T('stock', 'Stock checking dan update e-commerce dengan gudang', 'Check stock and match e-commerce with the warehouse', 'stock'),
    T('adset', 'Ads and keyword setting e-commerce', 'Set up e-commerce ads and keywords'),
    T('order', 'Recap order data into dashboard', 'Update order data in the dashboard', 'orders'),
    T('income', 'Recap income data into dashboard', 'Update income data in the dashboard', 'income'),
    T('live', 'Recap live data into dashboard', 'Update live data in the dashboard', 'live'),
    T('adspend', 'Recap ads spending data into dashboard', 'Update ads spending data in the dashboard', 'ads'),
    T('campaign', 'Input campaign Shopee & TikTok', 'Register Shopee and TikTok campaigns'),
    T('report', 'Daily report into group', 'Send the daily report to the group'),
    T('balance', 'Cek dan update saldo iklan', 'Check and update the ads balance', 'budget'),
    T('ship', 'Cek pesanan yang belum dikirim dan yang batal', 'Check unshipped and cancelled orders'),
    T('return', 'Cek retur, refund, dan komplain', 'Check returns, refunds and complaints'),
    T('price', 'Cek harga, voucher, dan promo yang aktif', 'Check prices, vouchers and active promotions'),
    T('health', 'Cek kesehatan toko (poin penalti, produk diblokir)', 'Check store health (penalty points, blocked products)'),
  ];
  const STATUS = { todo: ['Belum', 'To do', ''], progress: ['Proses', 'In progress', 'warn'], done: ['Selesai', 'Done', 'ok'], na: ['Tidak ada', 'Not needed', ''] };
  // newest date of the data a task is about, so it is clear whether the recap really went in
  const last = (rows, day) => rows.reduce((a, r) => { const d = day(r) || ''; return d > a ? d : a; }, '');
  const CHECK = {
    stock: ['Stok', 'stock3pl', () => last(B.data.stock3pl, (r) => r.date)], ads: ['Iklan', 'ads', () => last(B.data.ads, (r) => r.date)],
    orders: ['Order', 'online', () => last(B.data.orders, (r) => r.date)], income: ['Income', 'income', () => last(B.data.settlements, (r) => r.releaseDate || r.date)],
    live: ['Live', 'live', () => last(B.data.live, (r) => r.date)], budget: ['Saldo iklan', 'adbudget', () => last(B.data.adbudget, (r) => r.date)],
  };
  const MOD = { stock: 'stock3pl', ads: 'ads', orders: 'online', income: 'online', live: 'online', budget: 'ads' };
  const newest = (c) => (CHECK[c] && window.A.can(MOD[c]) ? CHECK[c][2]() : '');

  // one entry per daily task page. `shared`: everyone with access works on the same list, so the owner sees the team's work.
  const CC = ['Take content', 'Editing content', 'Posting content', 'Search content reference (TikTok)'].map((n, i) => T(`cc${i + 1}`, n, n));
  const BD = [
    ['Partnership & distribution', ['Business Partnership Development', 'B2B Partnership & Client Acquisition', 'Strategic Partnership Negotiation', 'Wholesale & Consignment Management', 'Retail Store Development', 'Offline Market Expansion', 'Brand Collaboration & Sponsorship', 'Sports Community Engagement', 'Padel Club & Venue Partnership', 'Corporate & Institutional Networking']],
    ['Research, sales & strategy', ['Business Opportunity Research', 'Market Research & Competitor Analysis', 'Sales Strategy Development', 'Revenue & Business Growth Strategy', 'Distribution Channel Development', 'Partnership Proposal & Presentation Development', 'Commercial Agreement & Contract Negotiation', 'Partner Relationship Management', 'Offline Sales Performance Monitoring']],
    ['Marketing & event', ['Brand Awareness & Market Penetration', 'Retail Activation & Promotion', 'Marketing Campaign Collaboration', 'Event & Tournament Planning', 'Sponsorship Proposal Development', 'Event Logistics & Operational Management']],
    ['KOL & PR', ['KOL & Influencer Sourcing', 'KOL & Influencer Relationship Management', 'KOL Collaboration & Campaign Coordination', 'Product Seeding & Gifting Management', 'PR Package Development & Distribution', 'KOL Shipment & Logistics Coordination', 'Product Distribution & Delivery Management']],
    ['Merchandise & production', ['Merchandise Development & Planning', 'Jersey & Apparel Development', 'Merchandise Vendor & Supplier Sourcing', 'Vendor Negotiation & Management', 'Merchandise Design & Production Coordination', 'Product Sampling & Quality Control', 'Merchandise Costing & Budget Management', 'Production Timeline Monitoring', 'Merchandise Procurement & Inventory Management', 'Packaging & Promotional Merchandise Development', 'Marketing Material & Promotional Merchandise Distribution']],
    ['Stock, shipping & reporting', ['Inventory & Stock Coordination', 'Shipping & Logistics Management', 'Business Performance Monitoring & Reporting']],
  ];
  const BD_TASKS = BD.flatMap(([, l]) => l).map((n, i) => T(`bd${i + 1}`, n, n));
  const BD_GROUP = new Map(BD.flatMap(([g, l]) => l.map(() => g)).map((g, i) => [`bd${i + 1}`, g]));
  const BOARDS = [
    { id: 'dailytask', title: 'Daily task', sub: 'Checklist harian e-commerce.', tasks: DEFAULT, full: true, note: 'Daily e-commerce tasks.' },
    { id: 'dailytask_cc', title: 'Daily task Content Creator', sub: 'Checklist harian Sam.', tasks: CC, shared: true, by: 'Sam', report: 'cc', job: 'Content Creator', note: 'Daily content creator tasks.' },
    { id: 'dailytask_bd', title: 'Daily task BD', sub: 'Checklist harian Business Development.', tasks: BD_TASKS, group: (id) => BD_GROUP.get(id) || 'Tugas lain', shared: true, by: '', report: 'bd', job: 'Business Development', note: 'Daily business development tasks.' },
  ];

  function board(cfg) {
  const view = () => document.getElementById(`view-${cfg.id}`);
  const $ = (s, root = view()) => window.A.$(s, root); // the pages share element ids, so look only inside this one
  const st = { tab: 'report', secret: false, date: today(), ads: 'mtd', me: null, day: null, owner: '', state: '', loading: false };
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const tasks = () => (st.me.tasks && st.me.tasks.length ? st.me.tasks : cfg.tasks);
  const fresh = () => ({ items: tasks().map((t) => ({ ...t, status: 'todo', note: '', at: '' })), note: '', rev: 0, savedAt: '' });
  const pick = (d) => { st.date = d; st.day = st.me.days[d] ? copy(st.me.days[d]) : fresh(); };
  const stats = (items) => {
    const need = items.filter((t) => t.status !== 'na'), done = need.filter((t) => t.status === 'done').length;
    return { total: need.length, done, progress: need.filter((t) => t.status === 'progress').length, todo: need.filter((t) => t.status === 'todo').length, pct: need.length ? done / need.length : 1 };
  };
  const byName = () => st.me.by || (cfg.shared ? cfg.by : window.A.me?.user.name) || '';

  // ---------- saving: automatic, one request at a time ----------
  let timer = 0, dirty = false, sending = null, withTasks = false;
  const label = () => { const el = $('#dtState'); if (el) { el.textContent = st.state; el.classList.toggle('v3-neg', st.state.startsWith('Gagal')); } };
  function change() { dirty = true; st.state = 'Menyimpan…'; label(); clearTimeout(timer); timer = setTimeout(flush, 600); }
  function flush() {
    clearTimeout(timer);
    if (sending) return sending.then((ok) => (ok && dirty ? flush() : ok));
    if (!dirty) return Promise.resolve(true);
    dirty = false;
    const { date, day, me, owner } = st, body = { date, rev: day.rev, items: day.items, note: day.note, by: me.by, ...(withTasks ? { tasks: me.tasks } : {}) };
    sending = api(`/api/${cfg.id}`, json('POST', body)).then((saved) => {
      if (st.owner !== owner) return true; // signed out meanwhile
      withTasks = false;
      day.rev = saved.rev; day.savedAt = saved.savedAt;
      me.days[date] = { ...copy(saved) };
      const t = new Date();
      st.state = dirty ? 'Menyimpan…' : `Tersimpan ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      return true;
    }).catch((e) => { if (st.owner === owner) { dirty = true; st.state = `Gagal menyimpan: ${e.message}`; toast(e.message, true); } return false; })
      .finally(() => { sending = null; label(); });
    return sending.then((ok) => (ok && dirty ? flush() : ok));
  }
  addEventListener('beforeunload', (e) => { if (dirty || sending) e.preventDefault(); });
  async function load() {
    if (st.loading) return;
    st.loading = true;
    const owner = window.A.me.user.id;
    try {
      const me = await api(`/api/${cfg.id}`);
      if (window.A.me?.user.id !== owner || dirty || sending) return; // never replace what was just changed here
      st.me = me; st.owner = owner; pick(st.date);
      st.state = st.day.rev ? 'Tersimpan' : 'Belum diisi';
    } catch (e) { view().innerHTML = `<section class="panel solid"><p class="v3-neg">${esc(e.message)}</p><button class="btn sm" type="button" id="dtRetry">Coba lagi</button></section>`; $('#dtRetry').addEventListener('click', () => { load().then(render); }); } finally { st.loading = false; }
  }
  // nothing of the previous account may stay in this tab
  document.addEventListener('admin:ready', () => { clearTimeout(timer); dirty = false; withTasks = false; Object.assign(st, { tab: 'report', secret: false, me: null, day: null, owner: '', state: '', date: today() }); });

  // ---------- PDF ----------
  const adsRange = () => (st.ads === 'day' ? [st.date, st.date] : st.ads === 'yday' ? [addDays(st.date, -1), addDays(st.date, -1)] : [`${st.date.slice(0, 7)}-01`, st.date]);
  // only ticked tasks go into the report; the notes column only shows when there is a note
  function taskBody() {
    const R = window.PdfReport, done = st.day.items.filter((t) => t.status === 'done'), notes = done.some((t) => t.note);
    return `${R.h2('Completed tasks', `${done.length} tasks`)}
      ${R.table([['No'], ['Task'], ['Status'], ...(notes ? [['Notes']] : [])], done.map((t, i) => [`${i + 1}`, `<b>${esc(t.en || t.name)}</b>`, `<span class="chip ok">${STATUS.done[1]}</span>`, ...(notes ? [esc(t.note || '').replace(/\n/g, '<br>')] : [])]), null, 'No completed tasks on this date.')}
      ${st.day.note ? `${R.h2('Additional notes')}<div class="box"><p>${esc(st.day.note).replace(/\n/g, '<br>')}</p></div>` : ''}`;
  }
  const access = () => `<div class="access"><span>All data can be accessed at</span><a href="https://${SITE}">${SITE}</a></div>`;
  const metaBy = () => [['Report date', window.PdfReport.longDate(st.date)], ...(cfg.job ? [['Position', cfg.job]] : []), ['Prepared by', esc(byName() || '–')]];
  function taskPdf() {
    if (cfg.report) {
      const done = st.day.items.some((t) => t.status === 'done') || st.day.note;
      window.Division.pdf(cfg.report, { to: st.date, by: byName(), job: cfg.job, tasks: done ? taskBody() : '', secret: st.secret });
      return;
    }
    const R = window.PdfReport;
    R.open({ title: 'Daily Task Report', period: R.longDate(st.date), meta: metaBy(), body: `${taskBody()}${access()}`, fileName: `BALLOP Daily Task ${cfg.job || 'E-Commerce'} ${st.date}`, note: cfg.note });
  }
  // the parts this account may see
  function parts() {
    const [af, at] = adsRange(), R = window.PdfReport;
    return [
      { key: 'task', title: 'Daily Task', color: '#15171c', about: 'Tasks completed on this date', make: () => ({ body: taskBody(), period: R.longDate(st.date), note: '' }) },
      window.A.can('dashboard') && { key: 'sales', title: 'Sales Summary', color: '#0b6f96', about: 'Income, orders, GMV, cancellations and returns', make: () => B.salesReport(st.date.slice(0, 7)) },
      window.A.can('ads') && { key: 'ads', title: 'Ads Performance', color: '#c2491d', about: 'Ad spending, sales from ads and ROAS', make: () => window.AdsCal.report(af, at) },
      window.A.can('stock3pl') && { key: 'stock', title: 'Warehouse Stock', color: '#0e7a4b', about: 'Stock on hand, low stock and empty sizes', make: () => window.StockReport.report() },
    ].filter(Boolean);
  }
  function allPdf() {
    const R = window.PdfReport, list = parts().map((p) => ({ ...p, r: p.make() })), s = stats(st.day.items);
    const of = (k) => list.find((p) => p.key === k)?.r;
    const sales = of('sales'), ads = of('ads'), stock = of('stock');
    const tiles = [R.tile('Daily task', `${R.num(s.done)} done`, 'tasks completed', true),
      ...(sales ? [R.tile('Income + carry over', R.rp(sales.key.income), sales.period), R.tile('GMV', R.rp(sales.key.gmv), `${R.num(sales.key.orders)} orders`)] : []),
      ...(ads ? [R.tile('Ads spending', R.rp(ads.key.spend), ads.period), R.tile('ROAS', ads.key.roas, 'sales from ads ÷ spending')] : []),
      ...(stock ? [R.tile('Good stock', `${R.num(stock.key.good)} pcs`, `${stock.period} · ${R.num(stock.key.damaged)} damaged`)] : [])];
    const body = `
      ${R.h2('Today at a glance')}
      ${R.tiles(tiles, 3)}
      ${R.h2('What is in this report')}
      <div class="toc">${list.map((p, i) => `<a href="#part-${p.key}" style="--c:${p.color}"><b>${i + 1}</b><span><strong>${p.title}</strong><small>${p.about}</small></span><em>${esc(p.r.period)}</em></a>`).join('')}</div>
      ${access()}
      ${list.map((p, i) => `<section class="part" id="part-${p.key}" style="--c:${p.color}"><div class="part-head"><b>${i + 1}</b><div><h1>${p.title}</h1><p>${p.about}</p></div><span>${esc(p.r.period)}</span></div>${p.r.body}${p.r.note ? `<p class="part-note">${p.r.note}</p>` : ''}</section>`).join('')}`;
    R.open({ title: 'Daily E-Commerce Report', period: R.longDate(st.date), meta: metaBy(), body, fileName: `BALLOP Daily Report ${st.date}`,
      note: `All data can be accessed at <a href="https://${SITE}">${SITE}</a>. Sales and stock use the latest data imported into the dashboard.` });
  }
  // a report must never be built from a half-loaded page; a failed save is shown but does not stop it
  const exportNow = (fn) => { if (!st.day) return; try { fn(); } catch (e) { toast(`PDF gagal dibuat: ${e.message}`, true); } if (dirty) flush(); };

  // ---------- task list editor ----------
  function editor() {
    const list = copy(tasks());
    const box = document.createElement('div');
    box.className = 'raw-pop';
    const opener = document.activeElement;
    const close = () => { box.remove(); document.removeEventListener('keydown', key); opener?.focus?.(); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    const draw = () => {
      box.innerHTML = `<div class="raw-card dt-pop" role="dialog" aria-modal="true" aria-label="Atur daftar tugas"><header><div><span class="muted small">Daily task</span><h2>Atur daftar tugas</h2></div><button class="btn sm" type="button" data-close aria-label="Tutup">✕</button></header>
        <div class="raw-body"><p class="muted small" style="margin-top:0">Berlaku untuk tanggal yang sedang dibuka dan hari yang belum diisi. Hari lain yang sudah tersimpan tidak berubah.</p>
        ${list.map((t, i) => `<div class="dt-edit" data-i="${i}"><b>${i + 1}</b><div><input data-f="name" value="${esc(t.name)}" maxlength="160" placeholder="Nama tugas" aria-label="Nama tugas ${i + 1}"><input data-f="en" value="${esc(t.en)}" maxlength="160" placeholder="Nama di PDF (bahasa Inggris, opsional)" aria-label="Nama di PDF ${i + 1}"></div>
          <span><button type="button" class="icon-btn" data-mv="-1" aria-label="Naikkan"${i ? '' : ' disabled'}>↑</button><button type="button" class="icon-btn" data-mv="1" aria-label="Turunkan"${i < list.length - 1 ? '' : ' disabled'}>↓</button><button type="button" class="icon-btn" data-rm aria-label="Hapus"${list.length > 1 ? '' : ' disabled'}>✕</button></span></div>`).join('')}
        <button class="btn sm" type="button" id="dtAdd">+ Tambah tugas</button></div>
        <footer><span class="spacer"></span><button class="btn sm" type="button" data-close>Batal</button><button class="btn sm primary" type="button" id="dtSave">Simpan daftar</button></footer></div>`;
    };
    draw();
    document.body.append(box);
    document.addEventListener('keydown', key);
    $('input', box).focus();
    box.addEventListener('input', (e) => { const r = e.target.closest('[data-i]'); if (r) list[r.dataset.i][e.target.dataset.f] = e.target.value; });
    box.addEventListener('click', (e) => {
      if (e.target === box || e.target.closest('[data-close]')) { close(); return; }
      const row = e.target.closest('[data-i]'), i = row ? Number(row.dataset.i) : -1;
      if (e.target.matches('[data-mv]')) { const j = i + Number(e.target.dataset.mv); [list[i], list[j]] = [list[j], list[i]]; draw(); }
      if (e.target.matches('[data-rm]')) { list.splice(i, 1); draw(); }
      if (e.target.id === 'dtAdd') { if (list.length >= 60) { toast('Maksimal 60 tugas', true); return; } list.push(T(`t${Date.now().toString(36)}${list.length}`, '', '')); draw(); $$('[data-f=name]', box).pop().focus(); }
      if (e.target.id === 'dtSave') {
        if (list.some((t) => !t.name.trim())) { toast('Nama tugas tidak boleh kosong', true); return; }
        const old = new Map(st.day.items.map((t) => [t.id, t]));
        st.me.tasks = list.map((t) => ({ ...t, name: t.name.trim(), en: t.en.trim() }));
        st.day.items = st.me.tasks.map((t) => ({ status: 'todo', note: '', at: '', ...old.get(t.id), ...t }));
        withTasks = true;
        close(); change(); render();
      }
    });
  }

  // ---------- page ----------
  function summaryHtml() {
    const s = stats(st.day.items), L = 2 * Math.PI * 52;
    return `<div class="dt-ring"><svg viewBox="0 0 130 130" role="img" aria-label="${Math.round(s.pct * 100)}% selesai"><circle cx="65" cy="65" r="52"/><circle class="v" cx="65" cy="65" r="52" style="stroke-dasharray:${s.pct * L} ${L}"/></svg><div><b>${Math.round(s.pct * 100)}%</b><small>selesai</small></div></div>
      <div class="dt-sum"><h2>${s.done} dari ${s.total} tugas selesai</h2><p class="muted">${s.progress} sedang proses · ${s.todo} belum dikerjakan</p></div>`;
  }
  function render() {
    const v = view();
    if (!B.loaded || !window.A.me) return;
    if (!st.me || st.owner !== window.A.me.user.id) { v.innerHTML = '<p class="muted">Memuat…</p>'; load().then(() => { if (st.me && !v.hidden) { render(); document.dispatchEvent(new CustomEvent('admin:loaded', { detail: cfg.id })); } }); return; }
    const week = [...Array(14)].map((_, i) => addDays(today(), i - 13));
    const inc = cfg.full ? parts().map((p) => p.title).join(' + ') : '';
    v.innerHTML = `
      <header class="bar"><div><h1>${cfg.title}</h1><p class="muted">${cfg.sub} Perubahan tersimpan otomatis. <span id="dtState" role="status"></span></p></div>
        <button class="btn sm" type="button" id="dtTasks"${cfg.report && st.tab === 'report' ? ' hidden' : ''}>✎ Atur tugas</button>${cfg.report ? '<button class="btn primary" type="button" id="dtTop">⬇ Export PDF</button>' : ''}</header>
      ${cfg.report ? `<div class="toolbar dt-tabs"><div class="seg glass"><button type="button" data-tab="report" class="${st.tab === 'report' ? 'on' : ''}" aria-pressed="${st.tab === 'report'}">Report</button><button type="button" data-tab="task" class="${st.tab === 'task' ? 'on' : ''}" aria-pressed="${st.tab === 'task'}">Daily task</button></div>
        <label class="dt-date">Tanggal report <input class="field" type="date" data-rdate value="${st.date}" max="${today()}"></label>${cfg.report === 'bd' && window.A.can('finance') ? `<label class="dt-secret"><input type="checkbox" id="dtSecret"${st.secret ? ' checked' : ''}> Masukkan laba rugi ke PDF (ada gaji dan laba)</label>` : ''}</div>
      <div class="dv-host"${st.tab === 'report' ? '' : ' hidden'}></div>` : ''}
      <div class="dt-pane"${cfg.report && st.tab === 'report' ? ' hidden' : ''}>
      <div class="dt-top">
        <section class="panel solid dt-prog" id="dtProg">${summaryHtml()}</section>
        <section class="panel solid dt-export"><div class="panel-head"><div><h2>Export untuk grup</h2><p class="muted small">${cfg.full ? `1 file berisi: ${esc(inc)}` : 'PDF berisi report divisi dan tugas yang selesai'}</p></div></div>
          <div class="row"><label>Nama pembuat report<input id="dtBy" maxlength="60" value="${esc(byName())}"></label>
          ${cfg.full && window.A.can('ads') ? `<label>Periode iklan di report<select id="dtAds"><option value="mtd">Awal bulan sampai tanggal report</option><option value="day">Tanggal report saja</option><option value="yday">Sehari sebelumnya</option></select></label>` : ''}</div>
          <div class="dt-btns">${cfg.full ? '<button class="btn primary" type="button" id="dtAll">⬇ Export semua (1 PDF)</button>' : ''}<button class="btn${cfg.full ? '' : ' primary'}" type="button" id="dtPdf">⬇ ${cfg.full ? 'PDF daily task saja' : 'Export PDF'}</button></div></section>
      </div>
      <section class="panel solid"><div class="panel-head"><div><h2>${fmtDate(st.date)}</h2><p class="muted small">14 hari terakhir, klik tanggal untuk membuka</p></div>
          <span class="v3-month"><button class="btn sm" type="button" data-dd="-1" aria-label="Hari sebelumnya">‹</button><input class="field" type="date" id="dtDate" value="${st.date}" max="${today()}" aria-label="Pilih tanggal"><button class="btn sm" type="button" data-dd="1" aria-label="Hari berikutnya"${st.date >= today() ? ' disabled' : ''}>›</button></span></div>
        <div class="dt-days">${week.map((d) => { const x = st.me.days[d], p = x ? Math.round(stats(x.items).pct * 100) : null; return `<button type="button" data-day="${d}" class="${d === st.date ? 'on' : ''}" aria-pressed="${d === st.date}"><b>${Number(d.slice(8))}</b><i><u style="height:${p || 0}%"></u></i><small>${p === null ? '–' : `${p}%`}</small></button>`; }).join('')}</div></section>
      <div class="toolbar dt-all"><button class="btn sm" type="button" id="dtCheck"></button></div>
      <div class="dt-list">${st.day.items.map((t, i) => { const c = CHECK[t.check], can = c && window.A.can(MOD[t.check]), d = can ? newest(t.check) : '', g = cfg.group?.(t.id); return `${g && (!i || g !== cfg.group(st.day.items[i - 1].id)) ? `<h2 class="dt-group">${esc(g)}</h2>` : ''}<article class="panel solid dt-item s-${t.status}" data-t="${i}">
        <button type="button" class="dt-tick" data-tick aria-pressed="${t.status === 'done'}" aria-label="Tandai selesai: ${esc(t.name)}">✓</button>
        <div class="dt-main"><h3><span>${i + 1}.</span> ${esc(t.name)}</h3>
          <p class="muted small">${can ? `Data ${c[0]} terakhir: <b>${d ? fmtDate(d) : 'belum ada'}</b> <button type="button" class="v3-id" data-go="${c[1]}">Buka</button>` : ''}<span data-at>${t.status === 'done' && t.at ? `Selesai jam ${t.at}` : ''}</span></p></div>
        <select data-st aria-label="Status ${esc(t.name)}">${Object.entries(STATUS).map(([k, s]) => `<option value="${k}"${t.status === k ? ' selected' : ''}>${s[0]}</option>`).join('')}</select>
        <textarea data-note rows="1" maxlength="500" placeholder="Catatan (masuk PDF kalau tugas selesai)" aria-label="Catatan ${esc(t.name)}">${esc(t.note)}</textarea></article>`; }).join('')}</div>
      <section class="panel solid"><label>Catatan tambahan untuk report<textarea id="dtNote" rows="3" maxlength="2000" placeholder="Misalnya kendala atau rencana besok. Catatan ini ikut di PDF apa adanya.">${esc(st.day.note)}</textarea></label></section></div>`;
    label();
    if ($('#dtAds')) $('#dtAds').value = st.ads;
    if (cfg.report) {
      window.Division.mount($('.dv-host'), cfg.report, st.date);
      $('#dtTop').addEventListener('click', () => exportNow(taskPdf));
      $$('[data-tab]', v).forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.tab; render(); }));
      $('[data-rdate]').addEventListener('change', (e) => go(e.target.value));
      $('#dtSecret')?.addEventListener('change', (e) => { st.secret = e.target.checked; });
    }

    // unsaved changes go first, so switching days never loses anything
    const go = async (d) => {
      if (!d || d > today() || d === st.date) return;
      if (!(await flush())) { $$('#dtDate, [data-rdate]', v).forEach((x) => { x.value = st.date; }); return; }
      pick(d); st.state = st.day.rev ? 'Tersimpan' : 'Belum diisi';
      render();
      document.dispatchEvent(new CustomEvent('admin:loaded', { detail: cfg.id }));
    };
    $$('[data-day]', v).forEach((b) => b.addEventListener('click', () => go(b.dataset.day)));
    $$('[data-dd]', v).forEach((b) => b.addEventListener('click', () => go(addDays(st.date, Number(b.dataset.dd)))));
    $('#dtDate').addEventListener('change', (e) => go(e.target.value));
    $('#dtTasks').addEventListener('click', editor);
    $('#dtBy').addEventListener('input', (e) => { st.me.by = e.target.value; change(); });
    $('#dtAds')?.addEventListener('change', (e) => { st.ads = e.target.value; });
    $('#dtAll')?.addEventListener('click', () => exportNow(allPdf));
    $('#dtPdf').addEventListener('click', () => exportNow(taskPdf));
    $('#dtNote').addEventListener('input', (e) => { st.day.note = e.target.value; change(); });
    $$('[data-go]', v).forEach((b) => b.addEventListener('click', () => window.A.showView(b.dataset.go)));
    // "Tidak ada" tasks are left alone
    const open = () => st.day.items.filter((t) => t.status !== 'na' && t.status !== 'done').length;
    const allLabel = () => { $('#dtCheck').textContent = open() ? `✓ Ceklis semua (${open()})` : 'Batalkan semua ceklis'; };
    const setters = [];
    $('#dtCheck').addEventListener('click', () => { const s = open() ? 'done' : 'todo'; setters.forEach(([t, set]) => { if (t.status !== 'na') set(s); }); });
    $$('[data-t]', v).forEach((row) => {
      const t = st.day.items[Number(row.dataset.t)];
      const set = (s) => {
        const now = new Date();
        if (s === 'done' && t.status !== 'done') t.at = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        if (s !== 'done') t.at = '';
        t.status = s;
        row.className = `panel solid dt-item s-${s}`;
        $('[data-st]', row).value = s;
        $('[data-tick]', row).setAttribute('aria-pressed', String(s === 'done'));
        $('[data-at]', row).textContent = t.at ? `Selesai jam ${t.at}` : '';
        $('#dtProg').innerHTML = summaryHtml();
        allLabel();
        change();
      };
      setters.push([t, set]);
      $('[data-tick]', row).addEventListener('click', () => set(t.status === 'done' ? 'todo' : 'done'));
      $('[data-st]', row).addEventListener('change', (e) => set(e.target.value));
      $('[data-note]', row).addEventListener('input', (e) => { t.note = e.target.value; change(); });
    });
    allLabel();
  }
  B.registerView(cfg.id, render);
  if (cfg.report) document.addEventListener('division:fresh', (e) => { const h = $('.dv-host'); if (e.detail === cfg.id && h && st.day) window.Division.mount(h, cfg.report, st.date); });
  // a shared list may have changed on someone else's screen: fetch it again when the page is opened
  if (cfg.shared) document.addEventListener('admin:view', (e) => { if (e.detail === cfg.id && st.me && st.owner === window.A.me?.user.id && !dirty && !sending) load().then(() => { if (st.me && !dirty) render(); }); });
  }
  BOARDS.forEach(board);
})();
