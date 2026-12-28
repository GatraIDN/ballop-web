// Reports for any period, asked for by the "Kirim report" pop-up of /reporting. That page opens the admin in a hidden frame and calls
// window.ReportKit, so every number comes from the same code and the same access rights as the dashboard.
(() => {
  const { api, can } = window.A;
  const B = window.Biz, { esc, fmtDate } = B;
  const R = () => window.PdfReport;
  // board = its daily task list, home = the topic it normally goes to
  const LIST = [
    { key: 'all', name: 'Semua divisi', mod: 'users', home: '' }, // admin only
    { key: 'ecom', name: 'E-Commerce lengkap', mod: 'online', board: 'dailytask', home: 'div-ecommerce' },
    { key: 'cs', name: 'Customer Service', mod: 'cs', board: 'dailytask_cs', home: 'div-cs' },
    { key: 'cc', name: 'Content Creator', mod: 'content', board: 'dailytask_cc', home: 'div-content' },
    { key: 'bd', name: 'Business Development', mod: 'offline', board: 'dailytask_bd', home: 'div-bd' },
    { key: 'fin', name: 'Finance', mod: 'finance', home: 'div-finance' },
    { key: 'sales', name: 'Sales', mod: 'dashboard', home: 'div-ecommerce' },
    { key: 'ads', name: 'Iklan', mod: 'ads', home: 'div-ecommerce' },
    { key: 'stock', name: 'Stok gudang (data terakhir)', mod: 'stock3pl', home: 'div-ecommerce' },
  ];
  const span = (a, b) => (a === b ? fmtDate(a) : `${fmtDate(a)} – ${fmtDate(b)}`);
  const eom = (d) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).toISOString().slice(0, 10);
  const sales = (from, to) => { const ym = from.slice(0, 7), whole = from === `${ym}-01` && to.slice(0, 7) === ym && (to === eom(from) || to === B.today()); return B.salesReport(ym, false, whole ? undefined : { from, to }); };

  // ---------- daily tasks of a period: on how many of the filled days each task was done ----------
  function tasksOf(set, from, to) {
    const days = Object.entries(set.days || {}).filter(([d]) => d >= from && d <= to).sort(([a], [b]) => a.localeCompare(b)), m = new Map();
    days.forEach(([d, x]) => x.items.filter((t) => t.id !== 'report').forEach((t) => { // `report` is the sending itself
      const r = m.get(t.id) || { name: t.name, en: t.en || t.name, done: 0, progress: 0, need: 0, notes: [] };
      if (t.status !== 'na') r.need++;
      if (t.status === 'done') r.done++;
      if (t.status === 'progress') r.progress++;
      if (t.note) r.notes.push((from === to ? '' : `${fmtDate(d)}: `) + t.note);
      m.set(t.id, r);
    }));
    return { one: from === to, n: days.length, list: [...m.values()].filter((r) => r.need), notes: days.filter(([, x]) => x.note).map(([d, x]) => (from === to ? '' : `${fmtDate(d)}: `) + x.note) };
  }
  function taskHtml(t) {
    const P = R(), done = t.list.filter((r) => r.done), br = (s) => esc(s).replace(/\n/g, '<br>');
    return `${P.h2('Completed tasks', t.one ? `${done.length} tasks` : `${t.n} days filled in`)}${P.table([['No'], ['Task'], [t.one ? 'Status' : 'Days done'], ['Notes']], done.map((r, i) => [`${i + 1}`, `<b>${esc(r.en)}</b>`, `<span class="chip ok">${t.one ? 'Done' : `${r.done}/${r.need} days`}</span>`, r.notes.map(br).join('<br>')]), null, 'No completed tasks in this period.')}
      ${t.notes.length ? `${P.h2('Additional notes')}<div class="box">${t.notes.map((x) => `<p>${br(x)}</p>`).join('')}</div>` : ''}`;
  }
  function taskText(t) {
    if (!t.n) return ['', 'Daily task belum diisi di periode ini.'];
    const L = [], put = (h, rows, line) => { if (rows.length) L.push('', `*${h}*`, ...rows.map((r, i) => `${i + 1}. ${line(r)}`)); };
    const note = (r) => (r.notes.length ? ` (${r.notes.join('; ').replace(/\s+/g, ' ')})` : ''), done = t.list.filter((r) => r.done);
    if (t.one) {
      put(`Tugas selesai (${done.length} dari ${t.list.length})`, done, (r) => r.name + note(r));
      put('Sedang proses', t.list.filter((r) => r.progress), (r) => r.name + note(r));
      put('Belum dikerjakan', t.list.filter((r) => !r.done && !r.progress), (r) => r.name + note(r));
    } else {
      put(`Daily task (${t.n} hari terisi)`, done, (r) => `${r.name}: ${r.done} dari ${r.need} hari`);
      put('Belum dikerjakan sama sekali', t.list.filter((r) => !r.done), (r) => r.name + note(r));
    }
    if (t.notes.length) L.push('', '*Catatan*', ...t.notes);
    return L;
  }

  // ---------- numbers ----------
  const lastOf = (rows, f) => rows.reduce((a, r) => { const d = f(r) || ''; return d > a ? d : a; }, '');
  // an import that has not come in yet must not look like a day without sales
  const late = (name, d, to) => (!d ? [`Data ${name}: belum ada`] : d < to ? [`Data ${name} baru sampai ${fmtDate(d)}`] : []);
  const text = {
    sales: (r, to) => ['', '*Sales*', `Income: ${R().rp(r.key.income)}`, `GMV: ${R().rp(r.key.gmv)}, ${R().num(r.key.orders)} order`, `Batal: ${R().num(r.key.cancelled)} order, retur: ${R().num(r.key.returned)} order`,
      ...late('order', lastOf(B.data.orders, (x) => x.date), to), ...late('income', lastOf(B.data.settlements, (x) => x.releaseDate || x.date), to)],
    ads: (r, to) => ['', '*Iklan*', `Biaya iklan: ${R().rp(r.key.spend)}`, `Penjualan dari iklan: ${R().rp(r.key.revenue)}`, `ROAS: ${r.key.roas}`, ...late('iklan', lastOf(B.data.ads, (x) => x.date), to)],
    stock: (r) => { const d = lastOf(B.data.stock3pl, (x) => x.date); return ['', `*Stok gudang${d ? ` per ${fmtDate(d)}` : ''}*`, ...(d ? [`Bagus: ${R().num(r.key.good)} pcs, rusak: ${R().num(r.key.damaged)} pcs`] : ['Data stok: belum ada'])]; },
  };
  const PART = {
    sales: { mod: 'dashboard', title: 'Sales Summary', about: 'Income, orders, GMV, cancellations and returns', color: '#0b6f96', get: sales },
    ads: { mod: 'ads', title: 'Ads Performance', about: 'Ad spending, sales from ads and ROAS', color: '#c2491d', get: (a, b) => window.AdsCal.report(a, b) },
    stock: { mod: 'stock3pl', title: 'Warehouse Stock', about: 'Latest stock on hand, low stock and empty sizes', color: '#0e7a4b', get: () => window.StockReport.report() },
  };

  // every division in one: a short message, and one PDF with the complete report of each division
  const ALL = ['ecom', 'cs', 'cc', 'bd', 'fin'];
  async function makeAll(from, to) {
    const by = window.A.me.user.name || window.A.me.user.username, L = [`*Report semua divisi · ${span(from, to)}*`, `Dibuat oleh: ${by}`], html = [];
    for (const k of ALL) {
      const r = await make(k, from, to), t = r.tasks;
      html.push(r.html);
      L.push('', `*${LIST.find((x) => x.key === k).name.replace(/ lengkap$/, '').toUpperCase()}*`, ...r.facts.filter((x) => x).map((x) => x.replace(/^\*(.*)\*$/, '$1:')),
        !t.n ? 'Daily task: belum diisi' : t.one ? `Daily task: ${t.done} dari ${t.of} selesai` : `Daily task: ${t.n} hari terisi, ${t.done} dari ${t.of} tugas dikerjakan`);
    }
    return { text: L.join('\n').slice(0, 8000), html, name: `BALLOP Semua divisi ${from === to ? from : `${from} sd ${to}`}`, home: '' };
  }

  async function make(key, from, to) {
    const def = LIST.find((x) => x.key === key && can(x.mod)), P = R();
    if (!def) throw new Error('Akun ini tidak punya akses ke report itu');
    if (!/^\d{4}-\d\d-\d\d$/.test(from) || !/^\d{4}-\d\d-\d\d$/.test(to) || from > to) throw new Error('Tanggal awal harus sebelum tanggal akhir');
    if (key === 'all') return makeAll(from, to);
    const by = window.A.me.user.name || window.A.me.user.username, per = P.period(from, to), when = span(from, to);
    const set = def.board ? await api(`/api/${def.board}`) : null, t = set && tasksOf(set, from, to);
    const L = [`*Report ${def.name.replace(/ (lengkap|\(.*)$/, '')} · ${key === 'stock' ? 'data terakhir' : when}*`, `Dibuat oleh: ${by}`];
    const meta = [['Period', per], ['Prepared by', esc(by)]], site = 'All data can be accessed at <a href="https://ballop.web.id/admin">ballop.web.id/admin</a>.';
    let report, facts = 0, tasks = null; // facts: where the lines with numbers end
    if (PART[key]) {
      const r = PART[key].get(from, to);
      report = P.capture(() => P.open(r)); L.push(...text[key](r, to));
    } else if (key === 'ecom') {
      const list = [{ title: 'Daily Task', about: 'Tasks completed in this period', color: '#15171c', r: { body: taskHtml(t), period: per } }];
      ['sales', 'ads', 'stock'].filter((k) => can(PART[k].mod)).forEach((k) => { const r = PART[k].get(from, to); list.push({ ...PART[k], r }); L.push(...text[k](r, to)); });
      facts = L.length;
      L.push(...taskText(t));
      const toc = `${P.h2('What is in this report')}<div class="toc">${list.map((p, i) => `<a href="#part-${i}" style="--c:${p.color}"><b>${i + 1}</b><span><strong>${p.title}</strong><small>${p.about}</small></span><em>${esc(p.r.period)}</em></a>`).join('')}</div>`;
      report = P.capture(() => P.open({ title: 'E-Commerce Report', period: per, meta, note: site, body: `${toc}${list.map((p, i) => `<section class="part" id="part-${i}" style="--c:${p.color}"><div class="part-head"><b>${i + 1}</b><div><h1>${p.title}</h1><p>${p.about}</p></div><span>${esc(p.r.period)}</span></div>${p.r.body}${p.r.note ? `<p class="part-note">${p.r.note}</p>` : ''}</section>`).join('')}` }));
    } else if (key === 'fin') {
      let f;
      await window.FinDash.load();
      report = P.capture(() => { f = window.FinDash.spanReport(from, to, by); });
      L.push('', '*Kas & bank*', ...f.cash.map((b) => `${b.name}: ${P.rp(b.close)} (masuk ${P.rp(b.in)}, keluar ${P.rp(b.out)})`), `Total saldo: ${P.rp(f.cash.reduce((a, b) => a + b.close, 0))}`, ...late('kas', f.last, to));
      const one = from === to, tl = f.tasks.filter((x) => x.id !== 'report'), ok = tl.filter((x) => x.done), no = tl.filter((x) => !x.done);
      facts = L.length; tasks = { n: f.days, one, done: ok.length, of: tl.length };
      if (!f.days) L.push('', 'Daily task belum diisi di periode ini.');
      else {
        if (ok.length) L.push('', one ? `*Tugas selesai (${ok.length} dari ${tl.length})*` : `*Daily task (${f.days} hari terisi)*`, ...ok.map((x, i) => `${i + 1}. ${x.label}${one ? '' : `: ${x.done} dari ${f.days} hari`}`));
        if (no.length) L.push('', '*Belum dikerjakan*', ...no.map((x, i) => `${i + 1}. ${x.label}`));
      }
    } else {
      await window.Division.kit.load();
      report = P.capture(() => window.Division.pdf(key, { from, to, by, job: def.name, tasks: `<div>${taskHtml(t)}</div>`, days: set.days, span: per }));
      if (key === 'cs') {
        const all = window.Division.kit.rows('cs_cases'), c = all.filter((r) => r.date >= from && r.date <= to), open = all.filter((r) => r.date <= to && r.status !== 'Selesai').length;
        L.push('', '*Kasus customer*', `Kasus di periode ini: ${c.length}, selesai ${c.filter((r) => r.status === 'Selesai').length}`, `Masih terbuka: ${open}`);
      }
      facts = L.length;
      L.push(...taskText(t));
    }
    if (t) tasks = { n: t.n, one: t.one, done: t.list.filter((x) => x.done).length, of: t.list.length };
    if (!report) throw new Error('Data report belum siap, coba lagi');
    return { text: L.join('\n').slice(0, 8000), html: report.html, name: `BALLOP ${def.name.replace(/ \(.*$/, '')} ${key === 'stock' ? B.today() : from === to ? from : `${from} sd ${to}`}`, home: def.home, facts: L.slice(2, facts), tasks };
  }
  window.ReportKit = { get ready() { return !!window.A.me && B.loaded; }, list: () => LIST.filter((x) => can(x.mod)).map(({ key, name, home }) => ({ key, name, home })), make };
})();
