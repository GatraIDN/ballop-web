// Customer service report: the "Report" tab of Daily task CS and its 16:9 slide PDF. CS side only, no sales numbers.
// Cases, reviews, questions and notes come from the cs_* tables (lib/division.js); chat numbers from the daily CS report.
// A case is kept without the customer's name or contact: the order number is enough to find it.
(() => {
  const B = window.Biz, D = window.Division;
  const { esc, addDays } = B;
  const { K, L, Tbl, Bar, Bars, rows, n, pct, day, sum } = D.kit;
  const P = window.PdfReport;
  const TYPE = { 'Tukar ukuran': 'Size exchange', 'Komplain produk': 'Product complaint', 'Retur / refund': 'Return / refund', 'Salah / kurang barang': 'Wrong / missing item', Pengiriman: 'Delivery', Pembatalan: 'Cancellation', Lainnya: 'Other' };
  const STATUS = { Baru: 'New', Diproses: 'In progress', 'Menunggu gudang': 'Waiting for warehouse', 'Menunggu customer': 'Waiting for customer', Selesai: 'Solved' };
  const WH = { 'Stok tersedia': 'Stock available', 'Stok kosong': 'Out of stock', 'Barang diterima': 'Item received', 'Sudah dikirim': 'Sent to customer' };
  const CHANNEL = { Lainnya: 'Other' };
  const TOPIC = { 'Saran ukuran / panjang kaki': 'Size advice / foot length', 'Toko offline & tempat beli': 'Offline stores & where to buy', 'Fungsi & manfaat produk': 'Product function & benefits', 'Stok & warna': 'Stock & colour', 'Pengiriman & pesanan': 'Delivery & order', 'Harga & promo': 'Price & promotion', Lainnya: 'Other' };
  const KIND = { Kendala: 'Problem', Saran: 'Suggestion', 'Rencana berikutnya': 'Next step' };
  const ch = (c) => CHANNEL[c] || c;
  const text = (s) => (s ? esc(s).replace(/\n/g, '<br>') : '–');
  const chip = (s) => `<span class="dv-chip ${s === 'Selesai' ? 'ok' : 'r'}">${STATUS[s] || esc(s)}</span>`;
  const none = (t) => `<p class="cs-none">${t}</p>`;
  const age = (a, b) => Math.max(0, Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5));

  const PERIODS = { mtd: 'Awal bulan sampai tanggal report', week: '7 hari terakhir', day: 'Tanggal report saja' };
  const fromOf = (to, per) => (per === 'day' ? to : per === 'week' ? addDays(to, -6) : `${to.slice(0, 7)}-01`);

  function sections(to, per = 'mtd', from = fromOf(to, per)) {
    const inP = (r) => r.date >= from && r.date <= to, newest = (a, b) => b.date.localeCompare(a.date);
    const all = rows('cs_cases').filter((r) => r.date <= to), C = all.filter(inP).sort(newest);
    const solved = (l) => l.filter((r) => r.status === 'Selesai'), open = (l) => l.filter((r) => r.status !== 'Selesai');
    const of = (t) => C.filter((r) => r.type === t), num = (l) => (C.length ? n(l.length) : '–');
    const timed = solved(C).filter((r) => r.done && r.done >= r.date), avg = timed.length ? sum(timed, (r) => age(r.date, r.done)) / timed.length : null;
    const late = open(all).sort((a, b) => a.date.localeCompare(b.date));
    const period = P.period(from, to), out = [];
    const add = (key, title, about, body, tables = []) => out.push({ key, title, about, body, tables, period });
    const item = (r) => `<b>${esc(r.product || '–')}</b>${r.size ? `<br>Size ${esc(r.size)}` : ''}`;
    const ref = (r) => `${esc(ch(r.channel))}${r.order ? `<br>${esc(r.order)}` : ''}`;
    const head = (l, third) => `<div class="dv-k k3 once">${K('Cases', C.length ? n(l.length) : '–', C.length ? '' : 'no cases recorded yet', 'r')}${K('Solved', num(solved(l)), l.length ? pct(solved(l).length, l.length, 0) : '')}${third || K('Still open', num(open(l)), '', 'dark')}</div>`;

    const chat = window.CsStats ? window.CsStats.CHS.map((k) => [k, window.CsStats.totals(window.CsStats.rows(k, from, to))]) : [];
    const chatAll = window.CsStats ? window.CsStats.totals(window.CsStats.rows('all', from, to)) : null;
    const rate = (v) => (Number.isFinite(v) ? `${n(v, 1)}%` : '–');

    add('summary', 'CS Summary', 'All customer cases at a glance', `
      <div class="dv-k k5">${K('Customer cases', C.length ? n(C.length) : '–', C.length ? '' : 'no cases recorded yet', 'r')}${K('Solved', num(solved(C)), C.length ? pct(solved(C).length, C.length, 0) : '')}${K('Still open', num(open(C)), 'from this period')}${K('Average time to solve', avg === null ? '–' : `${n(avg, 1)} days`, timed.length ? `${n(timed.length)} cases with a solved date` : '')}${K('Chats received', chatAll?.days ? n(chatAll.chats) : '–', chatAll?.days ? `${n(chatAll.days)} days reported` : 'no chat report', 'dark')}</div>
      <div class="dv-g c2"><div class="dv-c"><h3>Cases by type</h3>${C.length ? Object.entries(TYPE).map(([t, l], i) => Bar(l, `${n(of(t).length)} · ${n(open(of(t)).length)} open`, of(t).length / C.length, !i)).join('') : none('No customer cases recorded in this period.')}</div>
      <div class="dv-c"><h3>Cases by status</h3>${C.length ? Object.entries(STATUS).map(([s, l]) => L(l, n(C.filter((r) => r.status === s).length))).join('') : none('No customer cases recorded in this period.')}<h3>Cases by channel</h3>${C.length ? [...new Set(C.map((r) => r.channel))].map((c) => L(esc(ch(c)), n(C.filter((r) => r.channel === c).length))).join('') : none('–')}</div></div>`, ['cs_cases']);

    const SZ = of('Tukar ukuran'), wait = SZ.filter((r) => r.status === 'Menunggu gudang');
    const way = SZ.reduce((a, r) => { const x = parseFloat(String(r.size).replace(',', '.')), y = parseFloat(String(r.sizeTo).replace(',', '.')); if (x && y) a[y > x ? 'up' : y < x ? 'down' : 'same']++; return a; }, { up: 0, down: 0, same: 0 });
    add('size', 'Size Exchange', 'Requests, stock check and result', `${head(SZ, K('Needs a bigger / smaller size', SZ.length ? `${n(way.up)} / ${n(way.down)}` : '–', `${num(wait)} waiting for warehouse`, 'dark'))}
      ${SZ.length ? Tbl([['Date'], ['Channel / order'], ['Product'], ['Size'], ['Reason'], ['Action'], ['Warehouse'], ['Status']], SZ.map((r) => [day(r.date), ref(r), `<b>${esc(r.product || '–')}</b>`, `${esc(r.size || '–')} → <b>${esc(r.sizeTo || '–')}</b>`, text(r.issue), text(r.action), WH[r.warehouse] || '–', chip(r.status)]), 'flow') : none('No size exchange recorded in this period.')}`, ['cs_cases']);

    const PC = of('Komplain produk');
    add('complaint', 'Product Complaints', 'Condition or quality of the product', `${head(PC)}
      ${PC.length ? Tbl([['Date'], ['Channel / order'], ['Product'], ['Complaint'], ['Solution'], ['Status']], PC.map((r) => [day(r.date), ref(r), item(r), text(r.issue), text(r.action), chip(r.status)]), 'flow') : none('No product complaint recorded in this period.')}`, ['cs_cases']);

    const RT = of('Retur / refund'), told = RT.filter((r) => r.informed === 'Sudah');
    add('return', 'Returns & Refunds', 'Item check and information to the e-commerce team', `${head(RT, K('Reported to e-commerce', RT.some((r) => r.informed !== '-') ? n(told.length) : '–', RT.length ? `${n(RT.filter((r) => r.informed === 'Belum').length)} not reported · ${n(RT.filter((r) => r.informed === '-').length)} not filled in` : '', 'dark'))}
      ${RT.length ? Tbl([['Date'], ['Channel / order'], ['Product'], ['Reason'], ['Item check result'], ['Action'], ['Reported'], ['Status']], RT.map((r) => [day(r.date), ref(r), item(r), text(r.issue), text(r.check), text(r.action), r.informed === 'Sudah' ? 'Yes' : r.informed === 'Belum' ? 'Not yet' : '–', chip(r.status)]), 'flow') : none('No return or refund recorded in this period.')}`, ['cs_cases']);

    const OT = C.filter((r) => !['Tukar ukuran', 'Komplain produk', 'Retur / refund'].includes(r.type));
    add('other', 'Other Cases', 'Cancellations, delivery, wrong or missing items and others', `${head(OT)}
      ${OT.length ? Tbl([['Date'], ['Type'], ['Channel / order'], ['Product'], ['Case'], ['Action'], ['Status']], OT.map((r) => [day(r.date), TYPE[r.type] || esc(r.type), ref(r), item(r), text(r.issue), text(r.action), chip(r.status)]), 'flow') : none('No other case recorded in this period.')}`, ['cs_cases']);

    add('open', 'Open Cases', 'Everything that still needs action, oldest first', late.length ? `
      <div class="dv-k k3 once">${K('Open cases', n(late.length), 'older periods included', 'r')}${K('Open for more than 1 day', n(late.filter((r) => age(r.date, to) > 1).length))}${K('Waiting for warehouse', n(late.filter((r) => r.status === 'Menunggu gudang').length), '', 'dark')}</div>
      ${Tbl([['Date'], ['Open for', 1], ['Type'], ['Channel / order'], ['Product'], ['Case'], ['Last action'], ['Status']], late.map((r) => [day(r.date), `${n(age(r.date, to))} days`, TYPE[r.type] || esc(r.type), ref(r), item(r), text(r.issue), text(r.action), chip(r.status)]), 'flow')}` : none(all.length ? 'No open cases.' : 'No customer cases recorded yet.'), ['cs_cases']);

    const days = [];
    for (let d = from; d <= to && days.length < 31; d = addDays(d, 1)) days.push(d);
    const chats = days.map((d) => { const l = window.CsStats ? window.CsStats.rows('all', d, d) : []; return l.length ? sum(l, 'chats') : null; });
    add('chat', 'Chat Service', 'Chats, response rate and customer satisfaction', chatAll?.days ? `
      <div class="dv-k">${K('Chats received', n(chatAll.chats), `${n(chatAll.days)} days reported`, 'r')}${K('Response rate', rate(chatAll.rate))}${K('Average response time', window.CsStats.minutes(chatAll.responseTime))}${K('Customer satisfaction', rate(chatAll.csat), '', 'dark')}</div>
      <div class="dv-g c2"><div class="dv-c"><h3>By channel</h3>${Tbl([['Channel'], ['Chats', 1], ['Response rate', 1], ['Avg time', 1], ['CSAT', 1]], chat.map(([k, t]) => [`<b>${esc(window.CsStats.CH[k].label)}</b>`, t.days ? n(t.chats) : '–', t.chats ? rate(t.rate) : '–', t.chats ? window.CsStats.minutes(t.responseTime) : '–', t.chats ? rate(t.csat) : '–']))}</div>
      <div class="dv-c"><h3>Chats per day</h3>${Bars(days.map((d, i) => (days.length <= 10 || !(i % 5) || i === days.length - 1 ? String(Number(d.slice(8))) : '')), [['Chats', '#c8102e', chats]], (v) => (days.length <= 16 ? n(v) : ''))}</div></div>
      <p class="dv-src">Response rate: Shopee = chats replied, TikTok Shop = replied within 12 hours. Averages are weighted by chats. From the daily CS report.</p>` : none('No chat report filled in for this period.'));

    const RV = rows('cs_reviews').filter(inP).sort(newest), good = sum(RV, 'good'), bad = sum(RV, 'bad'), rep = sum(RV, 'replied'), topics = RV.filter((r) => r.topic);
    add('review', 'Customer Reviews', 'Marketplace reviews and replies', RV.length ? `
      <div class="dv-k once">${K('Reviews', n(good + bad), '', 'r')}${K('Good (4–5 stars)', n(good), pct(good, good + bad, 0))}${K('Bad (1–3 stars)', n(bad), pct(bad, good + bad, 0))}${K('Replied', n(rep), pct(rep, good + bad, 0), 'dark')}</div>
      ${Tbl([['Date'], ['Channel'], ['Good', 1], ['Bad', 1], ['Replied', 1], ['Main feedback']], (topics.length ? topics : RV).map((r) => [day(r.date), esc(ch(r.channel)), n(r.good), n(r.bad), n(r.replied), text(r.topic)]), 'flow')}${topics.length && topics.length < RV.length ? '<p class="dv-src">The table only shows days with feedback. The numbers above cover all days.</p>' : ''}` : none('No reviews recorded in this period.'), ['cs_reviews']);

    const TP = rows('cs_topics').filter(inP), asked = sum(TP, 'count'), byT = Object.keys(TOPIC).map((t) => [t, sum(TP.filter((r) => r.topic === t), 'count')]).sort((a, b) => b[1] - a[1]), tch = [...new Set(TP.map((r) => r.channel))];
    add('question', 'Customer Questions', 'What customers ask most', TP.length && asked ? `
      <div class="dv-g c2"><div class="dv-c"><h3>Questions by topic · ${n(asked)}</h3>${byT.map(([t, v], i) => Bar(TOPIC[t], `${n(v)} · ${pct(v, asked, 0)}`, v / asked, !i)).join('')}</div>
      <div class="dv-c"><h3>By channel</h3>${Tbl([['Topic'], ...tch.map((c) => [esc(ch(c)), 1])], byT.filter(([, v]) => v).map(([t]) => [TOPIC[t], ...tch.map((c) => n(sum(TP.filter((r) => r.topic === t && r.channel === c), 'count')))]))}</div></div>` : none('No customer questions recorded in this period.'), ['cs_topics']);

    const NT = rows('cs_text').filter((r) => inP(r) && r.text).sort((a, b) => Object.keys(KIND).indexOf(a.kind) - Object.keys(KIND).indexOf(b.kind) || newest(a, b));
    add('notes', 'Problems & Next Steps', 'What CS needs help with and what comes next', NT.length ? Tbl([['Type'], ['Date'], ['Details']], NT.map((r) => [`<span class="dv-chip ${r.kind === 'Kendala' ? 'r' : ''}">${KIND[r.kind] || esc(r.kind)}</span>`, day(r.date), text(r.text)]), 'flow') : none('No problems or next steps written for this period.'), ['cs_text']);
    return out;
  }

  // ---------- slides ----------
  // At most 4 slides (1280 × 720): summary, chats, cases, feedback. Long texts are cut and cases that do not fit are counted in a "more" line, so nothing
  // is dropped silently; the full list is in the Report tab. Fitting is done in the opened page, after the fonts load.
  const CSS = `
  @page { size: 1280px 720px; margin: 0; }
  * { box-sizing: border-box; } body { margin: 0; background: #d9dce2; font-family: Inter, system-ui, sans-serif; color: #15171c; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .bar { position: sticky; top: 0; z-index: 5; display: flex; gap: 12px; justify-content: center; align-items: center; padding: 12px; background: #15171c; color: #d5d8de; font-size: 13px; } .bar button { padding: 10px 18px; border: 0; border-radius: 9px; background: #fff; font: 700 14px Inter, sans-serif; cursor: pointer; }
  .slide { position: relative; width: 1280px; height: 720px; margin: 20px auto; padding: 44px 56px 56px; background: #fff; overflow: hidden; display: flex; flex-direction: column; break-after: page; break-inside: avoid; }
  .slide:last-of-type { break-after: auto; }
  .top { display: flex; align-items: flex-start; gap: 24px; margin-bottom: 20px; } .top div { flex: 1; } .top em { font-style: normal; font-weight: 800; font-size: 15px; color: #c8102e; } .top h1 { margin: 2px 0 0; font-size: 34px; line-height: 1.15; letter-spacing: -.03em; } .top p { margin: 3px 0 0; font-size: 15px; color: #555b65; } .top img { height: 34px; }
  .area { flex: 1; min-height: 0; overflow: hidden; }
  .foot { position: absolute; left: 56px; right: 56px; bottom: 20px; display: flex; justify-content: space-between; font-size: 12px; color: #6b7079; } .foot b { color: #c8102e; }
  .slide .dv.pdf { font-size: 15px; } .slide .dv-sec { background: none; } .slide .dv-c { padding: 1em 1.1em; } .slide .dv-c h3 { margin: 0 0 .6em; font-size: 1.15em; } .slide .dv-k { margin-bottom: 1em; } .slide .dv-k b { font-size: 1.7em; } .slide[data-key="cases"] .dv-k > div { padding: .45em .9em; } .slide .dv-b { margin: .5em 0; } .slide .dv-g { margin: 0; }
  .slide .dv-c .dv-t { margin: 0; } .slide .dv-c .dv-t table { font-size: 13px; }
  .g-chat { grid-template-columns: 2fr 1fr; } .slide[data-key="chat"] .dv svg { max-height: 138px; } .slide[data-key="chat"] .dv-leg { margin: 0; }
  .g-main { grid-template-columns: 1fr 1.15fr 1.45fr !important; } .tasks { margin: 0; padding: 0; list-style: none; font-size: 12.5px; line-height: 1.25; } .tasks li { display: flex; gap: 10px; padding: 4px 0; border-bottom: 1px solid #dddfe3; } .tasks span { flex: 1; } .tasks b { white-space: nowrap; color: #0b6a41; }
  .slide .flow { margin: 0; } .slide .flow table { font-size: 12.5px; line-height: 1.3; } .slide .flow th { white-space: nowrap; } .slide .flow td { overflow-wrap: anywhere; min-width: 84px; padding: 4px 7px; } .slide .flow td:nth-child(2) { min-width: 120px; } .slide .flow td:nth-child(3) { min-width: 172px; } .slide .flow td:nth-child(4) { min-width: 150px; } .slide .flow td:nth-child(5) { min-width: 220px; } .slide .flow td:nth-child(6) { min-width: 270px; } .slide .flow td:first-child { min-width: 0; white-space: nowrap; } .slide .dv-chip { white-space: nowrap; }
  .more { margin: 10px 0 0; font-size: 14px; font-weight: 700; color: #c8102e; } .more:empty { display: none; }
  .pts p { padding: 7px 0; border-bottom: 1px solid #dddfe3; font-size: 14px; overflow-wrap: anywhere; } .pts .dv-chip { margin-right: 8px; }
  .cs-none { margin: 0; padding: 28px; border-radius: 12px; background: #f3f3f4; color: #555b65; }
  @media print { body { background: #fff; } .bar { display: none; } .slide { margin: 0; } }`;
  function fit() {
    const s = document.querySelector('[data-key="cases"]'), body = s && s.querySelector('.flow tbody');
    if (body) {
      const area = s.querySelector('.area'), more = s.querySelector('.more'), total = Number(more.dataset.total);
      const say = () => { const left = total - body.rows.length; more.textContent = left ? `+${left} more ${left === 1 ? 'case' : 'cases'}. See the full list at ballop.web.id/admin` : ''; };
      say();
      while (body.rows.length > 1 && area.scrollHeight > area.clientHeight + 1) { body.deleteRow(-1); say(); }
    }
    document.body.dataset.ready = '1';
  }
  const clip = (s, len) => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x ? esc(x.length > len ? `${x.slice(0, len - 1).trim()}…` : x) : ''; };

  // what was ticked in Daily task CS: on how many of the checked days each task was done
  function doneTasks(days, from, to) {
    const list = Object.entries(days || {}).filter(([d]) => d >= from && d <= to), m = new Map();
    list.forEach(([, x]) => x.items.forEach((t) => {
      const r = m.get(t.id) || { name: t.en || t.name, done: 0, need: 0 };
      if (t.status !== 'na') r.need++;
      if (t.status === 'done') r.done++;
      m.set(t.id, r);
    }));
    return { done: [...m.values()].filter((r) => r.done), notes: list.filter(([, x]) => x.note).sort((a, b) => b[0].localeCompare(a[0])).map(([d, x]) => ({ date: d, kind: 'Note', text: x.note })) };
  }

  function slides(from, to, days) {
    const inP = (r) => r.date >= from && r.date <= to, newest = (a, b) => b.date.localeCompare(a.date), one = from === to;
    const all = rows('cs_cases').filter((r) => r.date <= to), C = all.filter(inP), isOpen = (r) => r.status !== 'Selesai';
    const old = all.filter((r) => r.date < from && isOpen(r)), solved = C.filter((r) => !isOpen(r)), late = all.filter(isOpen);
    const S = window.CsStats, chat = S.CHS.map((k) => [k, S.totals(S.rows(k, from, to))]), ct = S.totals(S.rows('all', from, to));
    const rate = (v) => (Number.isFinite(v) ? `${n(v, 1)}%` : '–'), W = doneTasks(days, from, to);
    const timed = solved.filter((r) => r.done && r.done >= r.date), avg = timed.length ? sum(timed, (r) => age(r.date, r.done)) / timed.length : null;
    const num = (v) => (C.length ? n(v) : '–'), out = [], closedOrders = solved.filter((r) => r.src === 'Data order').length;
    const why = Object.entries(C.filter((r) => r.type === 'Pembatalan' && r.issue).reduce((a, r) => { a[r.issue] = (a[r.issue] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);

    out.push({ key: 'summary', title: 'Customer Service Report', about: 'Customer cases, chats and daily work', body: `
      <div class="dv-k k5">${K('Customer cases', num(C.length), C.length ? '' : 'no cases recorded yet', 'r')}${K('Solved / closed', num(solved.length), closedOrders ? `${n(closedOrders)} closed in the order data` : C.length ? pct(solved.length, C.length, 0) : '')}${K('Open now', all.length ? n(late.length) : '–', old.length ? `${n(old.length)} from earlier` : '')}${K('Average time to solve', avg === null ? '–' : `${n(avg, 1)} days`, timed.length ? `${n(timed.length)} cases` : '')}${K('Chats received', ct.days ? n(ct.chats) : '–', ct.days ? `${rate(ct.rate)} response rate` : 'no chat report', 'dark')}</div>
      <div class="dv-g c3 g-main"><div class="dv-c"><h3>Cases by type</h3>${C.length ? Object.entries(TYPE).map(([k, l]) => [l, C.filter((r) => r.type === k)]).filter(([, x]) => x.length).map(([l, x], i) => Bar(l, `${n(x.length)} · ${n(x.filter(isOpen).length)} open`, x.length / C.length, !i)).join('') : none('No customer cases recorded in this period.')}${why.length ? `<h3 style="margin-top:1em">Top cancellation reasons</h3>${why.slice(0, 5).map(([l, v]) => L(clip(l, 44), n(v))).join('')}` : ''}</div>
      <div class="dv-c"><h3>Chat service</h3>${ct.days ? `${Tbl([['Channel'], ['Chats', 1], ['Response', 1], ['CSAT', 1]], chat.map(([k, x]) => [`<b>${esc(S.CH[k].label)}</b>`, x.days ? n(x.chats) : '–', x.chats ? rate(x.rate) : '–', x.chats ? rate(x.csat) : '–']))}<div style="margin-top:1em">${L('Average response time', S.minutes(ct.responseTime))}${L('Customer satisfaction (CSAT)', rate(ct.csat))}${L('Days reported', n(ct.days))}</div><p class="dv-src" style="margin-top:.8em">Response: Shopee = chats replied, TikTok Shop = replied within 12 hours.</p>` : none('No chat report filled in for this period.')}</div>
      <div class="dv-c"><h3>Completed daily tasks</h3>${W.done.length ? `<ul class="tasks">${W.done.slice(0, 10).map((x) => `<li><span>${clip(x.name, 100)}</span><b>${one ? 'Done' : `${n(x.done)}/${n(x.need)} days`}</b></li>`).join('')}</ul>${W.done.length > 10 ? `<p class="more">+${W.done.length - 10} more tasks</p>` : ''}` : none('No completed tasks saved in this period.')}</div></div>` });

    // the chat numbers of the daily CS report, without its sales numbers. Shopee and TikTok do not report the same
    // things: what a channel does not have is "–", not 0
    if (ct.days) {
      const cr = (k) => S.rows(k, from, to), shop = [...cr('shopee'), ...cr('shopeeglobal')], tt = cr('tiktok'), has = tt.some((r) => r.chats || r.sessions);
      const days = [];
      for (let d = from; d <= to && days.length < 31; d = addDays(d, 1)) days.push(d);
      const perDay = (k) => days.map((d) => { const l = S.rows(k, d, d); return l.length ? sum(l, 'chats') : null; });
      const shopCell = (k, l, f) => (k === 'tiktok' || !l.days ? '–' : n(l[f]));
      out.push({ key: 'chat', title: 'Chat Performance', about: 'Chats, response and customer satisfaction', body: `
        <div class="dv-k k5">${K('Total chats', n(ct.chats), `${n(ct.days)} days reported`, 'r')}${K('Response rate', rate(ct.rate), 'weighted by chats')}${K('Average response time', S.minutes(ct.responseTime), 'weighted by chats')}${K('Customer satisfaction', rate(ct.csat), 'CSAT, days with a score')}${K('Store visitors', shop.length ? n(sum(shop, 'visitors')) : '–', 'Shopee only', 'dark')}</div>
        <div style="margin-bottom:1em">${Tbl([['Channel'], ['Visitors', 1], ['Chats', 1], ['Replied', 1], ['Not replied', 1], ['Response rate', 1], ['Avg response time', 1], ['CSAT', 1]], chat.map(([k, x]) => [`<b>${esc(S.CH[k].label)}</b>`, shopCell(k, x, 'visitors'), x.days ? n(x.chats) : '–', shopCell(k, x, 'replied'), shopCell(k, x, 'unreplied'), x.chats ? rate(x.rate) : '–', x.chats ? S.minutes(x.responseTime) : '–', x.chats ? rate(x.csat) : '–']))}</div>
        <div class="dv-g g-chat"><div class="dv-c"><h3>Chats per day</h3>${Bars(days.map((d, i) => (days.length <= 10 || !(i % 5) || i === days.length - 1 ? String(Number(d.slice(8))) : '')), [['Shopee', '#c8102e', perDay('shopee').map((v, i) => { const g = perDay('shopeeglobal')[i]; return v === null && g === null ? null : (v || 0) + (g || 0); })], ['TikTok Shop', '#15171c', perDay('tiktok')]], (v) => n(v), true)}</div>
        <div class="dv-c"><h3>TikTok Shop chats</h3>${has ? `${L('Sessions', n(sum(tt, 'sessions')))}${L('Answered by AI only', n(sum(tt, 'chatAI')))}${L('Answered by CS only', n(sum(tt, 'chatAgent')))}${L('AI first, then CS', n(sum(tt, 'chatAIAgent')))}${L('Risky chat sessions', n(sum(tt, 'riskSessions')))}` : none('No TikTok Shop chats in this period.')}</div></div>
        <p class="dv-src" style="margin-top:.7em">Response rate: Shopee = chats replied, TikTok Shop = replied within 12 hours. – = not available.</p>` });
    }

    // open cases first (oldest first), then the solved ones (returns, complaints and exchanges before cancellations)
    const main = ['Tukar ukuran', 'Komplain produk', 'Retur / refund'];
    const weight = (r) => (r.type === 'Pembatalan' ? 2 : main.includes(r.type) ? 0 : 1), fromOrders = C.filter((r) => r.src === 'Data order').length;
    const list = [...late.sort((a, b) => a.date.localeCompare(b.date)), ...solved.sort((a, b) => weight(a) - weight(b) || newest(a, b))];
    const byCs = C.some((r) => r.src !== 'Data order');
    const cnt = (k, own) => { const x = C.filter((r) => k(r.type)); return own && !byCs ? ['–', 'not recorded by CS yet'] : [num(x.length), C.length ? `${n(x.filter(isOpen).length)} open` : '']; };
    const result = (r) => [clip(r.action, 95), r.warehouse && r.warehouse !== '-' ? `Warehouse: ${WH[r.warehouse]}` : '', r.check ? `Item check: ${clip(r.check, 60)}` : '', r.type === 'Retur / refund' && r.informed !== '-' ? `E-commerce team: ${r.informed === 'Sudah' ? 'informed' : 'not informed yet'}` : ''].filter(Boolean).join(' · ') || '–';
    out.push({ key: 'cases', title: 'Customer Cases', about: 'Open cases first, then solved cases', body: `
      <div class="dv-k k5">${K('Size exchange', ...cnt((x) => x === main[0], true), 'r')}${K('Product complaints', ...cnt((x) => x === main[1], true))}${K('Returns / refunds', ...cnt((x) => x === main[2]))}${K('Cancellations', ...cnt((x) => x === 'Pembatalan'))}${K('Delivery & other', ...cnt((x) => !main.includes(x) && x !== 'Pembatalan'), 'dark')}</div>${fromOrders ? `<p class="dv-src" style="margin:-.3em 0 .7em">${n(fromOrders)} ${fromOrders === 1 ? 'case comes' : 'cases come'} from the order data: the date is the order date, and only reasons in the order files are shown. Unpaid orders are not included.</p>` : ''}
      ${list.length ? `${Tbl([['Date'], ['Type'], ['Channel / order'], ['Product'], ['Case'], ['Action / result'], ['Status']], list.slice(0, 30).map((r) => [day(r.date), TYPE[r.type] || esc(r.type), `${esc(ch(r.channel))}${r.order ? `<br>${clip(r.order, 24)}` : ''}`, `<b>${clip(r.product, 40) || '–'}</b>${r.size || r.sizeTo ? `<br>${clip(r.size, 12) || '–'}${r.sizeTo ? ` → <b>${clip(r.sizeTo, 12)}</b>` : ''}` : ''}`, clip(r.issue, 110) || '–', result(r), `${chip(r.status)}${isOpen(r) ? `<br><small>${n(age(r.date, to))} days open</small>` : ''}`]), 'flow')}<p class="more" data-total="${list.length}"></p>` : none('No customer cases recorded yet.')}` });

    const RV = rows('cs_reviews').filter(inP), good = sum(RV, 'good'), bad = sum(RV, 'bad'), rep = sum(RV, 'replied'), TP = rows('cs_topics').filter(inP), asked = sum(TP, 'count');
    const fb = RV.filter((x) => x.topic).sort(newest), order = Object.keys(KIND);
    const NT = [...rows('cs_text').filter((x) => inP(x) && x.text).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || newest(a, b)), ...W.notes];
    const more = (l, max, w) => (l.length > max ? `<p class="more">+${l.length - max} more ${w}</p>` : '');
    if (RV.length || asked || NT.length) out.push({ key: 'voice', title: 'Customer Feedback & Next Steps', about: 'Reviews, common questions, problems and plans', body: `
      <div class="dv-g c3"><div class="dv-c"><h3>Customer reviews</h3>${RV.length ? `${L('Reviews', n(good + bad))}${L('Good (4–5 stars)', `${n(good)} · ${pct(good, good + bad, 0)}`)}${L('Bad (1–3 stars)', `${n(bad)} · ${pct(bad, good + bad, 0)}`)}${L('Replied', `${n(rep)} · ${pct(rep, good + bad, 0)}`)}<div class="pts" style="margin-top:.6em">${fb.slice(0, 3).map((x) => `<p><b>${day(x.date)}</b> · ${clip(x.topic, 110)}</p>`).join('')}</div>${more(fb, 3, 'feedback notes')}` : none('No reviews recorded in this period.')}</div>
      <div class="dv-c"><h3>Common questions${asked ? ` · ${n(asked)}` : ''}</h3>${asked ? Object.keys(TOPIC).map((k) => [k, sum(TP.filter((x) => x.topic === k), 'count')]).sort((a, b) => b[1] - a[1]).filter(([, v]) => v).map(([k, v], i) => Bar(TOPIC[k], `${n(v)} · ${pct(v, asked, 0)}`, v / asked, !i)).join('') : none('No customer questions recorded in this period.')}</div>
      <div class="dv-c"><h3>Problems & next steps</h3>${NT.length ? `<div class="pts">${NT.slice(0, 5).map((x) => `<p><span class="dv-chip ${x.kind === 'Kendala' ? 'r' : ''}">${KIND[x.kind] || esc(x.kind)}</span>${clip(x.text, 120)}</p>`).join('')}</div>${more(NT, 5, 'notes')}` : none('No problems or next steps written for this period.')}</div></div>` });
    return out;
  }

  function pdf({ to, per = 'mtd', from = fromOf(to, per), by = '', days = {} }) {
    const period = P.period(from, to), logo = `${location.origin}/img/ballop-wordmark-dark.png`, title = `BALLOP Customer Service Report ${from === to ? to : `${from} - ${to}`}`;
    const list = slides(from, to, days);
    const body = list.map((s, i) => `<section class="slide" data-key="${s.key}"><div class="top"><div><em>CUSTOMER SERVICE · ${esc(period)}${i ? '' : ` · Prepared by ${esc(by || '–')}`}</em><h1>${s.title}</h1><p>${s.about}</p></div><img src="${logo}" alt="BALLOP"></div><div class="area"><div class="dv pdf"><div class="dv-sec">${s.body}</div></div></div><div class="foot"><span>All data can be accessed at ballop.web.id/admin</span><b>${i + 1} / ${list.length}</b></div></section>`).join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=1280"><title>${esc(title)}</title>
      <link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800;900&display=swap" rel="stylesheet"><style>${D.kit.css}${CSS}</style></head><body>
      <div class="bar"><button onclick="window.print()">⬇ Save PDF / Print</button><span>Choose "Save as PDF". Each slide is one page.</span></div>
      ${body}<script>const fit = ${fit.toString()}; (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(fit));</script></body></html>`;
    if (P.take(html, title)) return;
    const w = window.open('', '_blank');
    if (!w) { window.A.toast('Pop-up diblokir. Izinkan pop-up untuk membuka PDF.', true); return; }
    w.document.write(html);
    w.document.close();
  }

  D.add('cs', { sections, periods: PERIODS, pdf, ready: () => true, load: () => Promise.resolve() });
  // used by the Customer service page; the daily tasks of the shared checklist are added when they can be read
  window.CsReport = {
    open: async (from, to) => {
      if (!D.kit.ready()) { try { await D.kit.load(); } catch (e) { window.A.toast(e.message, true); return; } }
      let set = { by: '', days: {} };
      try { set = await window.A.api('/api/dailytask_cs'); } catch (e) { window.A.toast(e.message, true); return; }
      pdf({ from, to, by: set.by || 'Mercy', days: set.days });
    },
  };
})();
