// Finance: the report of the "Daily task Finance" page and the journal page.
// Cash comes from Keuangan (cashflow); the profit & loss and balance sheet only come from the journal.
(() => {
  const { $, $$, api, json, toast } = window.A;
  const B = window.Biz, C = window.FinCalc, D = window.Division;
  const { esc, today, fmtDate } = B;
  const { K, L, Tbl, Bars, rows, n, rp, day, monY, sum, parseNum } = D.kit;
  const KINDS = ['Umum', 'Kas & bank', 'Payroll', 'Penyesuaian', 'Saldo awal', 'Penutup'];

  // ---------- journal data ----------
  let J = null, owner = '', loading = null;
  const all = () => Object.values(J || {}).flat();
  const ready = () => !!J && owner === window.A.me?.user.id;
  function load() {
    const me = window.A.me?.user.id;
    if (loading && loading.me === me) return loading;
    const p = (async () => {
      const { years } = await api('/api/journal');
      const got = await Promise.all(years.map(async (y) => [y, (await api(`/api/journal?year=${y}`)).entries]));
      if (window.A.me?.user.id === me) { J = Object.fromEntries(got); owner = me; }
    })().finally(() => { if (loading === p) loading = null; });
    p.me = me; loading = p;
    return p;
  }
  const send = async (body) => { const r = await api('/api/journal', json('POST', body)); if (J) Object.assign(J, r.changed); };
  document.addEventListener('admin:ready', () => { J = null; owner = ''; loading = null; $$('.fin-pop').forEach((x) => x.remove()); const v = $('#view-journal'); if (v) v.innerHTML = ''; });

  const accounts = () => [...rows('fin_accounts')].sort((a, b) => a.code.localeCompare(b.code));
  const accName = (c) => { const a = accounts().find((x) => x.code === c); return a ? `${a.code} · ${a.name}` : c || '–'; };
  const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
  const mapped = (kind, name) => { const c = rows('fin_map').find((m) => m.kind === kind && same(m.name, name))?.acc || ''; return accounts().some((a) => a.code === c) ? c : ''; };
  const closed = (m) => rows('fin_close').some((r) => r.month === m && r.status === 'Ditutup');
  const lastDay = (m) => `${m}-${String(new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate()).padStart(2, '0')}`;
  const posted = () => new Set(all().map((e) => e.source).filter(Boolean));
  const cashOf = (from, to) => B.data.cashflow.filter((x) => x.date >= from && x.date <= to);
  const total = (e) => sum(e.lines, 'debit');
  const bookOn = (code, to) => C.net(all(), '0000', to)[code] || 0;

  // ---------- report (English, also used in the PDF) ----------
  const TYPE = { Pendapatan: 'Revenue', HPP: 'Cost of goods sold', Beban: 'Operating expenses', 'Pendapatan lain': 'Other income', 'Beban lain': 'Other expenses' };
  const chip = (t, ok) => `<span class="dv-chip ${ok === true ? 'ok' : ok === false ? 'r' : ''}">${esc(t)}</span>`;
  const none = (t) => `<p class="dv-src">${t}</p>`;
  function sections(to) {
    const m = to.slice(0, 7), from = `${m}-01`, inM = (d) => (d || '') >= from && (d || '') <= to, period = `${day(from)} – ${day(to)} ${to.slice(0, 4)}`;
    const out = [], add = (key, title, about, body, tables = [], extra = {}) => out.push({ key, title, about, body, tables, period, color: '#1f3864', ...extra });

    const cash = cashOf(from, to), cin = cash.filter((x) => x.type === 'in'), cout = cash.filter((x) => x.type === 'out'), now = cash.filter((x) => x.date === to);
    const names = [...new Set(cash.map((x) => x.account || 'No account'))].sort();
    const cats = [...new Set(cash.map((x) => x.category))].map((c) => [c, sum(cin.filter((x) => x.category === c), 'amount'), sum(cout.filter((x) => x.category === c), 'amount')]).sort((a, b) => b[1] + b[2] - a[1] - a[2]);
    add('cash', 'Cash & Bank', 'Money in and money out', `
      <div class="dv-k">${K('Money in', cash.length ? rp(sum(cin, 'amount')) : '–', `${n(cin.length)} transactions`)}${K('Money out', cash.length ? rp(sum(cout, 'amount')) : '–', `${n(cout.length)} transactions`, 'r')}${K('Net movement', cash.length ? rp(sum(cin, 'amount') - sum(cout, 'amount')) : '–', 'not the bank balance')}${K(`Transactions on ${day(to)}`, n(now.length), !now.length ? 'nothing recorded' : `In ${rp(sum(now.filter((x) => x.type === 'in'), 'amount'))} · Out ${rp(sum(now.filter((x) => x.type === 'out'), 'amount'))}`, 'dark')}</div>
      ${cash.length ? `${Tbl([['Bank / cash account'], ['Money in', 1], ['Money out', 1], ['Net', 1]], names.map((a) => { const f = (l) => sum(l.filter((x) => (x.account || 'No account') === a), 'amount'); return [`<b>${esc(a)}</b>`, rp(f(cin)), rp(f(cout)), rp(f(cin) - f(cout))]; }), '', ['Total', rp(sum(cin, 'amount')), rp(sum(cout, 'amount')), rp(sum(cin, 'amount') - sum(cout, 'amount'))])}
      ${Tbl([['Category'], ['Money in', 1], ['Money out', 1]], cats.map(([c, i, o]) => [esc(c), i ? rp(i) : '–', o ? rp(o) : '–']))}` : none('No cash transactions recorded in this period.')}
      <p class="dv-src">From Keuangan. Transfers between own accounts are included in money in and money out.</p>`);

    const je = all().filter((e) => inM(e.date)), used = posted(), open = cash.filter((x) => !used.has(`cash:${x.id}`)), docs = rows('fin_docs').filter((r) => inM(r.date));
    const okDocs = docs.filter((r) => r.status === 'Valid'), badDocs = docs.filter((r) => r.status !== 'Valid');
    add('books', 'Bookkeeping & Documents', 'Journal, missing entries and transaction proof', `
      <div class="dv-k">${K('Journal entries', n(je.length), rp(sum(je, total)))}${K('Cash not in the journal', n(open.length), rp(sum(open, 'amount')), open.length ? 'r' : '')}${K('Valid documents', `${n(okDocs.length)} of ${n(docs.length)}`, docs.length ? `${n(badDocs.length)} still to check or complete` : 'no documents recorded')}${K('Month status', closed(m) ? 'Closed' : 'Open', monY(m), 'dark')}</div>
      ${open.length ? `<h3>Cash transactions not in the journal yet</h3>${Tbl([['Date'], ['Account'], ['Category'], ['Amount', 1]], open.slice(0, 15).map((x) => [day(x.date), esc(x.account || '–'), esc(x.category), `${x.type === 'out' ? '−' : ''}${rp(x.amount)}`]))}${open.length > 15 ? none(`and ${open.length - 15} more.`) : ''}` : ''}
      ${badDocs.length ? `<h3>Documents to complete</h3>${Tbl([['Date'], ['Document'], ['Number'], ['Company / person'], ['Amount', 1], ['Status']], badDocs.slice(0, 20).map((r) => [day(r.date), esc(DOC[r.type] || r.type), esc(r.number || '–'), esc(r.party || '–'), rp(r.amount), chip(STAT[r.status] || r.status, false)]))}${badDocs.length > 20 ? none(`and ${badDocs.length - 20} more.`) : ''}` : ''}`, ['fin_docs', 'fin_close']);

    const rc = rows('fin_recon').filter((r) => inM(r.date)).sort((a, b) => a.date.localeCompare(b.date)), hasJ = all().length > 0;
    const done = rc.map((r) => ({ ...r, ok: accounts().some((a) => a.code === r.acc), book: bookOn(r.acc, r.date) })).map((r) => ({ ...r, ...C.recon(r, r.book) }));
    const good = (r) => hasJ && r.ok && r.statement !== null && Math.abs(r.diff) < 0.01;
    add('recon', 'Bank Reconciliation', 'Bank statement compared with the books', done.length ? `
      <div class="dv-k k3">${K('Reconciliations', n(done.length))}${K('Matched', n(done.filter(good).length))}${K('Not matched', n(done.filter((r) => !good(r)).length), '', done.some((r) => !good(r)) ? 'r' : '')}</div>
      ${Tbl([['Date'], ['Account'], ['Bank statement', 1], ['+ On the way', 1], ['− Not paid yet', 1], ['Books', 1], ['Difference', 1], ['Result']], done.map((r) => [day(r.date), `<b>${esc(accName(r.acc))}</b>${r.note ? `<br>${esc(r.note)}` : ''}`, rp(r.statement), rp(r.transit), rp(r.unpaid), hasJ ? rp(r.book) : '–', hasJ && r.statement !== null ? rp(r.diff) : '–', good(r) ? chip('Matched', true) : chip(!hasJ || r.statement === null ? 'Incomplete' : 'Check', false)]))}<p class="dv-src">Difference = bank statement + money on the way − payments not yet processed by the bank − books.</p>` : none('No reconciliation in this period yet.'), ['fin_recon', 'fin_accounts']);

    const P = rows('fin_payroll').filter((r) => r.month === m).map((r) => ({ ...r, ...C.pay(r) })), noTax = P.filter((p) => !p.known);
    const att = rows('fin_staff').filter((r) => inM(r.date));
    add('payroll', 'Payroll', 'Confidential: salary per employee', `${P.length ? `
      <div class="dv-k">${K('Employees', n(P.length), monY(m))}${K('Gross salary', rp(sum(P, 'gross')))}${K('Take-home pay', rp(sum(P, 'net')), noTax.length ? 'PPh 21 is not complete' : '', 'r')}${K('Company cost', rp(sum(P, 'cost')), 'including company BPJS', 'dark')}</div>
      ${Tbl([['Employee'], ['Salary', 1], ['Allowance', 1], ['Bonus / THR', 1], ['BPJS', 1], ['PPh 21', 1], ['Other', 1], ['Take-home', 1]], P.map((p) => [`<b>${esc(p.name)}</b>`, n(p.basic), n(p.allowance), n(p.bonus), n(p.bpjs), p.known ? n(p.tax) : '–', n(p.other), `<b>${n(p.net)}</b>`]), '', ['Total', ...['basic', 'allowance', 'bonus', 'bpjs', 'tax', 'other', 'net'].map((k) => n(sum(P, k)))])}<p class="dv-src">In rupiah. Take-home = salary + allowance + bonus − BPJS − PPh 21 − other deductions.</p>` : none('No payroll for this month yet.')}
      ${att.length ? `<h3>Attendance and employee changes</h3>${Tbl([['Date'], ['Employee'], ['Type'], ['Details'], ['Status']], att.map((r) => [day(r.date), esc(r.name), esc(CHG[r.type] || r.type), esc(r.note || '–'), chip(r.status === 'Selesai' ? 'Done' : 'To check', r.status === 'Selesai')]))}` : ''}`, ['fin_payroll', 'fin_staff'], { secret: true, color: '#5b21a6', period: monY(m) });

    const p23 = rows('fin_pph23').filter((r) => inM(r.date)), ppn = rows('fin_ppn').filter((r) => r.month === m), vat = (t) => sum(ppn.filter((r) => r.type === t), 'ppn');
    const tx = rows('fin_tax').filter((r) => r.month === m || (!r.reported && r.month < m)).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
    const bal = vat('Keluaran') - vat('Masukan');
    add('tax', 'Tax', 'PPh 21, PPh 23 and VAT (PPN)', `
      <div class="dv-k">${K('PPh 21', P.length && !noTax.length ? rp(sum(P, 'tax')) : '–', !P.length ? 'no payroll yet' : noTax.length ? `${noTax.length} employees have no rate yet` : monY(m))}${K('PPh 23', p23.length ? (p23.some((r) => C.pph23(r) === null) ? '–' : rp(sum(p23, C.pph23))) : '–', p23.length ? `${n(p23.length)} transactions${p23.some((r) => C.pph23(r) === null) ? ', not complete' : ''}` : 'no transactions recorded')}${K('VAT out − VAT in', ppn.length ? rp(bal) : '–', ppn.length ? (ppn.some((r) => r.ppn === null) ? 'not complete' : bal > 0 ? 'more VAT out' : bal < 0 ? 'more VAT in' : 'equal') : 'no tax invoices recorded', 'r')}${K('Taxes not reported', n(tx.filter((r) => !r.reported).length), 'up to this month', 'dark')}</div>
      ${tx.length ? Tbl([['Period'], ['Tax'], ['Amount', 1], ['Due date'], ['Paid'], ['Reported']], tx.map((r) => [monY(r.month), `<b>${esc(r.type === 'PPN' ? 'VAT (PPN)' : r.type === 'Lainnya' ? 'Other' : r.type)}</b>${r.note ? `<br>${esc(r.note)}` : ''}`, rp(r.amount), r.due ? `${day(r.due)} ${r.due < to && !r.reported ? chip('Late', false) : ''}` : '–', r.paid ? chip(day(r.paid), true) : chip('Not yet'), r.reported ? chip(day(r.reported), true) : chip('Not yet')])) : ''}
      ${p23.length ? `<h3>PPh 23</h3>${Tbl([['Date'], ['Vendor'], ['Service'], ['Tax base', 1], ['Rate', 1], ['PPh 23', 1], ['Withholding slip']], p23.map((r) => [day(r.date), esc(r.vendor), esc(r.service || '–'), rp(r.dpp), r.rate === null ? '–' : `${n(r.rate, 2)}%`, rp(C.pph23(r)), esc(r.slip || '–')]))}` : ''}
      ${ppn.length ? `<h3>VAT (PPN)</h3>${Tbl([['Type'], ['Invoices', 1], ['Tax base', 1], ['VAT', 1]], [['Keluaran', 'VAT out (sales)'], ['Masukan', 'VAT in (can be credited)'], ['Masukan tidak dikreditkan', 'VAT in (not credited)']].map(([k, l]) => { const x = ppn.filter((r) => r.type === k); return [l, n(x.length), rp(sum(x, 'dpp')), rp(sum(x, 'ppn'))]; }))}` : ''}
      <p class="dv-src">Calculated from the data and rates entered by Finance. VAT from earlier months (overpaid) is not included. Check with the official tax system before paying or reporting.</p>`, ['fin_tax', 'fin_pph23', 'fin_ppn']);

    const A = accounts(), y0 = `${to.slice(0, 4)}-01-01`, yj = all().filter((e) => e.date >= y0 && e.date <= to && e.kind !== 'Saldo awal' && e.kind !== 'Penutup');
    const late = cashOf('0000', to).filter((x) => !used.has(`cash:${x.id}`)).length; // earlier months count too
    const draft = late ? `<p class="dv-note"><b>Draft</b>${late} cash transactions up to this date are not in the journal yet, so these numbers are not complete.</p>` : closed(m) ? '' : '<p class="dv-note"><b>Draft</b>This month is not closed yet, so these numbers can still change.</p>';
    if (yj.length) {
      const pm = C.profit(all(), A, from, to), py = C.profit(all(), A, y0, to), tr = (l, a, b, cls = '') => `<tr class="${cls}"><td>${l}</td><td class="n">${rp(mv(a))}</td><td class="n">${rp(b)}</td></tr>`;
      const grp = (t) => { const codes = [...new Set([...pm.groups[t], ...py.groups[t]].map((x) => x.code))].sort(); const v = (p, c) => p.groups[t].find((x) => x.code === c)?.v || 0; return codes.length ? `<tr class="tot"><td colspan="3">${TYPE[t]}</td></tr>${codes.map((c) => tr(esc(accName(c)), v(pm, c), v(py, c))).join('')}${tr(`Total ${TYPE[t].toLowerCase()}`, pm.total[t], py.total[t], 'tot')}` : ''; };
      const has = yj.some((e) => e.date >= from), mv = (v) => (has ? v : null);
      add('profit', 'Profit & Loss', 'This month and this year so far', `${draft}${has ? '' : `<p class="dv-note"><b>${monY(m)}</b>There are no journal entries for this month yet.</p>`}
        <div class="dv-k">${K('Revenue', rp(mv(pm.total.Pendapatan)), monY(m))}${K('Gross profit', rp(mv(pm.gross)))}${K('Operating profit', rp(mv(pm.operating)))}${K('Net profit', rp(mv(pm.net)), monY(m), 'dark')}</div>
        <div class="dv-t"><table><thead><tr><th>Account</th><th class="n">${monY(m)}</th><th class="n">${to.slice(0, 4)} so far</th></tr></thead><tbody>${grp('Pendapatan')}${grp('HPP')}${tr('Gross profit', pm.gross, py.gross, 'net')}${grp('Beban')}${tr('Operating profit', pm.operating, py.operating, 'net')}${grp('Pendapatan lain')}${grp('Beban lain')}${tr('Net profit', pm.net, py.net, 'net')}</tbody></table></div><p class="dv-src">Only from journal entries. Year-end closing entries are not included here.</p>`, ['fin_accounts'], { color: '#c8102e', period: `up to ${day(to)} ${to.slice(0, 4)}` });
    } else add('profit', 'Profit & Loss', 'This month and this year so far', none('There are no journal entries for this year yet, so the profit and loss is not available.'), ['fin_accounts'], { color: '#c8102e', period: monY(m) });

    if (all().some((e) => e.date <= to)) {
      const b = C.balance(all(), A, to), begin = all().some((e) => e.kind === 'Saldo awal' && e.date <= to), li = (x) => `<tr><td>${esc(accName(x.code))}</td><td class="n">${rp(x.v)}</td></tr>`, t2 = (l, v, c = 'tot') => `<tr class="${c}"><td>${l}</td><td class="n">${rp(v)}</td></tr>`;
      add('balance', 'Balance Sheet', 'What the company owns and owes', `${begin ? '' : '<p class="dv-note"><b>Not complete</b>The opening balances are not in the journal yet.</p>'}${draft}
        <div class="dv-k">${K('Assets', rp(b.totalAssets))}${K('Liabilities', rp(b.totalDebt))}${K('Equity', rp(b.totalEquity))}${K('Balance check', b.diff === 0 ? 'Balanced' : rp(b.diff), b.diff === 0 ? 'assets = liabilities + equity' : 'difference to check', b.diff === 0 ? 'dark' : 'r')}</div>
        <div class="dv-g c2"><div class="dv-t"><table><thead><tr><th>Assets</th><th class="n">Amount</th></tr></thead><tbody>${b.assets.map(li).join('')}${t2('Total assets', b.totalAssets, 'net')}</tbody></table></div>
        <div class="dv-t"><table><thead><tr><th>Liabilities & equity</th><th class="n">Amount</th></tr></thead><tbody>${b.debts.map(li).join('')}${t2('Total liabilities', b.totalDebt)}${b.equity.map(li).join('')}${b.prev ? t2('Profit of earlier years', b.prev, '') : ''}${t2('Profit of this year', b.current, '')}${t2('Total equity', b.totalEquity)}${t2('Total liabilities + equity', C.round(b.totalDebt + b.totalEquity), 'net')}</tbody></table></div></div>`, ['fin_accounts'], { color: '#0e7a4b', period: `as of ${day(to)} ${to.slice(0, 4)}` });
    } else add('balance', 'Balance Sheet', 'What the company owns and owes', none('There are no journal entries yet, so the balance sheet is not available.'), ['fin_accounts'], { color: '#0e7a4b', period: `as of ${day(to)} ${to.slice(0, 4)}` });
    return out;
  }
  const DOC = { Invoice: 'Invoice', 'Bukti transfer': 'Transfer proof', 'Bukti pembayaran': 'Payment proof', Kuitansi: 'Receipt', 'Faktur pajak': 'Tax invoice', Lainnya: 'Other' };
  const STAT = { 'Belum dicek': 'Not checked', 'Kurang lengkap': 'Incomplete', 'Tidak cocok': 'Does not match' };
  const CHG = { Absensi: 'Attendance', Cuti: 'Leave', Lembur: 'Overtime', 'Karyawan baru': 'New employee', Keluar: 'Left the company', 'Perubahan gaji': 'Salary change', Lainnya: 'Other' };
  D.add('fin', { sections, ready, load });

  // ---------- journal page ----------
  const st = { m: '', tab: 'entry', acc: '', q: '' };
  const canEdit = () => !window.A.me?.readOnly;
  const accOptions = (v) => `<option value="">Pilih akun</option>${accounts().map((a) => `<option value="${esc(a.code)}"${a.code === v ? ' selected' : ''}>${esc(a.code)} · ${esc(a.name)}</option>`).join('')}`;

  function popup(label, inner) {
    const box = document.createElement('div'), opener = document.activeElement;
    box.className = 'raw-pop fin-pop dv-pop';
    const pop = { box, dirty: false, shut: () => { box.remove(); document.removeEventListener('keydown', key); opener?.focus?.(); } };
    const close = () => { if (!pop.dirty || confirm('Perubahan belum disimpan. Tutup?')) pop.shut(); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    box.innerHTML = `<div class="raw-card dv-editor" role="dialog" aria-modal="true" aria-label="${esc(label)}"><header><div><span class="muted small">Jurnal</span><h2>${esc(label)}</h2></div><button class="btn sm" type="button" data-close aria-label="Tutup">✕</button></header>${inner}</div>`;
    box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) close(); });
    document.body.append(box);
    document.addEventListener('keydown', key);
    return pop;
  }

  function entryForm(e) {
    const lines = e ? e.lines.map((l) => ({ ...l })) : [{ acc: '', debit: '', credit: '' }, { acc: '', debit: '', credit: '' }];
    const lock = e && closed(e.date.slice(0, 7)), ro = lock || !canEdit();
    const d0 = st.m === today().slice(0, 7) ? today() : `${st.m}-01`;
    const pop = popup(e ? 'Detail jurnal' : 'Jurnal baru', `<div class="raw-body">${lock ? '<p class="v3-neg">Bulan ini sudah ditutup, jadi jurnal tidak bisa diubah.</p>' : ''}
      <div class="row"><label>Tanggal<input type="date" data-h="date" value="${e?.date || d0}"></label><label>No. bukti<input data-h="ref" maxlength="60" value="${esc(e?.ref || '')}"></label><label>Jenis<select data-h="kind">${KINDS.map((k) => `<option${k === (e?.kind || 'Umum') ? ' selected' : ''}>${k}</option>`).join('')}</select></label></div>
      <label>Keterangan<input data-h="desc" maxlength="300" value="${esc(e?.desc || '')}"></label>
      <table class="fin-lines"><thead><tr><th>Akun</th><th>Debit</th><th>Kredit</th><th></th></tr></thead><tbody></tbody></table>
      ${ro ? '' : '<button class="btn sm" type="button" data-line>+ Tambah baris</button>'}<p data-sum role="status"></p>${e ? `<p class="muted small">Terakhir diubah ${esc(e.by)} · ${esc(fmtDate(e.at.slice(0, 10)))}</p>` : ''}</div>
      <footer>${e && !ro ? '<button class="btn sm" type="button" data-del>Hapus jurnal</button>' : ''}<span class="spacer"></span><button class="btn sm" type="button" data-close>${ro ? 'Tutup' : 'Batal'}</button>${ro ? '' : '<button class="btn sm primary" type="button" data-ok>Simpan</button>'}</footer>`);
    const { box } = pop, val = (v) => (v === '' || v === null || v === undefined ? 0 : parseNum(v));
    const check = () => {
      const d = sum(lines, (l) => val(l.debit)), c = sum(lines, (l) => val(l.credit)), bad = lines.some((l) => Number.isNaN(val(l.debit)) || Number.isNaN(val(l.credit)));
      const el = $('[data-sum]', box), ok = !bad && d > 0 && Math.abs(d - c) < 0.005;
      el.innerHTML = bad ? 'Ada nominal yang bukan angka' : `Debit <b>${rp(d)}</b> · Kredit <b>${rp(c)}</b> · ${ok ? 'Seimbang ✓' : `Selisih ${rp(Math.abs(d - c))}`}`;
      el.className = ok ? '' : 'v3-neg';
    };
    const draw = () => {
      $('tbody', box).innerHTML = lines.map((l, i) => `<tr data-i="${i}"><td><select data-l="acc" aria-label="Akun baris ${i + 1}">${accOptions(l.acc)}</select></td><td><input class="num" inputmode="decimal" data-l="debit" aria-label="Debit baris ${i + 1}" value="${l.debit || ''}"></td><td><input class="num" inputmode="decimal" data-l="credit" aria-label="Kredit baris ${i + 1}" value="${l.credit || ''}"></td><td>${lines.length > 2 && !ro ? `<button type="button" class="icon-btn" data-rm aria-label="Hapus baris ${i + 1}">✕</button>` : ''}</td></tr>`).join('');
      if (ro) $$('input, select', box).forEach((x) => { x.disabled = true; });
      check();
    };
    draw();
    const set = (ev) => { pop.dirty = true; const i = ev.target.closest('[data-i]')?.dataset.i; if (i !== undefined && ev.target.dataset.l) { lines[i][ev.target.dataset.l] = ev.target.value; check(); } };
    box.addEventListener('input', set);
    box.addEventListener('change', set);
    box.addEventListener('click', async (ev) => {
      const t = ev.target;
      if (t.matches('[data-line]')) { lines.push({ acc: '', debit: '', credit: '' }); draw(); }
      if (t.matches('[data-rm]')) { lines.splice(Number(t.closest('[data-i]').dataset.i), 1); pop.dirty = true; draw(); }
      if (t.matches('[data-del]') && confirm(`Hapus jurnal "${e.desc}"? Ini tidak bisa dibatalkan.`)) {
        t.disabled = true;
        try { await send({ action: 'delete', id: e.id, rev: e.rev }); pop.shut(); toast('Jurnal dihapus'); page(); } catch (err) { toast(err.message, true); t.disabled = false; }
      }
      if (t.matches('[data-ok]')) {
        const h = Object.fromEntries($$('[data-h]', box).map((x) => [x.dataset.h, x.value]));
        const list = lines.map((l) => ({ acc: l.acc, debit: val(l.debit), credit: val(l.credit) }));
        if (list.some((l) => Number.isNaN(l.debit) || Number.isNaN(l.credit))) { toast('Ada nominal yang bukan angka', true); return; }
        t.disabled = true;
        try { await send({ action: 'save', entry: { ...(e ? { id: e.id, rev: e.rev } : {}), ...h, lines: list } }); pop.shut(); st.m = h.date.slice(0, 7); toast('Jurnal tersimpan'); page(); } catch (err) { toast(err.message, true); t.disabled = false; }
      }
    });
  }

  // cash transactions -> journal; nothing is saved before the list is checked
  function importCash() {
    const used = posted(), from = `${st.m}-01`, list = cashOf(from, lastDay(st.m)).filter((x) => !used.has(`cash:${x.id}`)).sort((a, b) => a.date.localeCompare(b.date))
      .map((x) => ({ x, bank: mapped('Rekening', x.account), other: mapped('Kategori', x.category), on: true }));
    if (!list.length) { toast('Semua transaksi kas bulan ini sudah dijurnal'); return; }
    const pop = popup('Jurnal dari Keuangan', `<div class="raw-body"><p class="muted small" style="margin-top:0">Cek akun tiap transaksi. Yang akunnya belum dipilih tidak ikut disimpan. Transfer antar rekening sendiri sebaiknya dijurnal manual dalam satu jurnal: debit rekening tujuan, kredit rekening asal.</p>
      <table><thead><tr><th></th><th>Tanggal</th><th>Transaksi</th><th>Nominal</th><th>Akun kas / bank</th><th>Akun lawan</th></tr></thead><tbody>${list.map((r, i) => `<tr data-i="${i}"><td><input type="checkbox" data-c="on" checked aria-label="Ikutkan transaksi ${i + 1}"></td><td>${esc(fmtDate(r.x.date))}</td><td>${esc(r.x.category)}<br><span class="muted small">${esc([r.x.account, r.x.note].filter(Boolean).join(' · '))}</span></td><td class="num">${r.x.type === 'in' ? 'Masuk' : 'Keluar'}<br><b>${rp(r.x.amount)}</b></td><td><select data-c="bank" aria-label="Akun kas transaksi ${i + 1}">${accOptions(r.bank)}</select></td><td><select data-c="other" aria-label="Akun lawan transaksi ${i + 1}">${accOptions(r.other)}</select></td></tr>`).join('')}</tbody></table></div>
      <footer><span data-sum role="status"></span><span class="spacer"></span><button class="btn sm" type="button" data-close>Batal</button><button class="btn sm primary" type="button" data-ok>Simpan jurnal</button></footer>`);
    const { box } = pop, good = () => list.filter((r) => r.on && r.bank && r.other && r.bank !== r.other && r.x.amount > 0);
    const show = () => { $('[data-sum]', box).textContent = `${good().length} dari ${list.length} transaksi siap dijurnal`; $('[data-ok]', box).disabled = !good().length; };
    show();
    box.addEventListener('change', (e) => { const i = e.target.closest('[data-i]')?.dataset.i; if (i === undefined) return; const r = list[i]; r[e.target.dataset.c] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; pop.dirty = true; show(); });
    box.addEventListener('click', async (e) => {
      if (!e.target.matches('[data-ok]')) return;
      const entries = good().map(({ x, bank, other }) => ({ date: x.date, ref: x.ref || '', desc: [x.category, x.note].filter(Boolean).join(' · ').slice(0, 300), kind: 'Kas & bank', source: `cash:${x.id}`, lines: x.type === 'in' ? [{ acc: bank, debit: x.amount, credit: 0 }, { acc: other, debit: 0, credit: x.amount }] : [{ acc: other, debit: x.amount, credit: 0 }, { acc: bank, debit: 0, credit: x.amount }] }));
      e.target.disabled = true;
      try { for (let i = 0; i < entries.length; i += 500) await send({ action: 'import', entries: entries.slice(i, i + 500) }); pop.shut(); toast(`${entries.length} jurnal tersimpan`); page(); } catch (err) { toast(err.message, true); e.target.disabled = false; }
    });
  }

  function importPayroll() {
    const list = rows('fin_payroll').filter((r) => r.month === st.m), src = `payroll:${st.m}`;
    if (!list.length) { toast('Data payroll bulan ini belum diisi', true); return; }
    if (posted().has(src)) { toast('Payroll bulan ini sudah dijurnal. Edit atau hapus jurnalnya kalau ada perubahan.', true); return; }
    const noTax = list.filter((p) => !C.pay(p).known);
    if (noTax.length) { toast(`PPh 21 belum diisi: ${noTax.map((p) => p.name).join(', ')}. Isi 0 kalau memang tidak ada pajak.`, true); return; }
    if (list.some((p) => C.pay(p).net < 0)) { toast('Ada gaji bersih yang minus. Cek lagi potongannya.', true); return; }
    const r = C.payrollLines(list, (x) => mapped('Payroll', x));
    if (r.missing.length) { toast(`Pilih akun untuk: ${r.missing.join(', ')} (tombol Hubungan akun)`, true); return; }
    const pop = popup(`Jurnal payroll ${monY(st.m)}`, `<div class="raw-body"><table><thead><tr><th>Akun</th><th>Debit</th><th>Kredit</th></tr></thead><tbody>${r.lines.map((l) => `<tr><td>${esc(accName(l.acc))}</td><td class="num">${l.debit ? rp(l.debit) : '–'}</td><td class="num">${l.credit ? rp(l.credit) : '–'}</td></tr>`).join('')}</tbody></table><p class="muted small">Tanggal jurnal: ${esc(fmtDate(lastDay(st.m)))}. Saat gaji dibayar, akun lawannya Utang gaji, supaya beban gaji tidak dobel.</p></div><footer><span class="spacer"></span><button class="btn sm" type="button" data-close>Batal</button><button class="btn sm primary" type="button" data-ok>Simpan jurnal</button></footer>`);
    pop.box.addEventListener('click', async (e) => {
      if (!e.target.matches('[data-ok]')) return;
      e.target.disabled = true;
      try { await send({ action: 'import', entries: [{ date: lastDay(st.m), desc: `Payroll ${st.m}`, kind: 'Payroll', source: src, lines: r.lines.map(({ acc, debit, credit }) => ({ acc, debit, credit })) }] }); pop.shut(); toast('Jurnal payroll tersimpan'); page(); } catch (err) { toast(err.message, true); e.target.disabled = false; }
    });
  }

  function page() {
    const v = $('#view-journal');
    if (!window.A.me) return;
    if (!D.kit.ready() || !ready()) { D.kit.wait(v, page, load); return; }
    if (!st.m) st.m = today().slice(0, 7);
    const from = `${st.m}-01`, to = lastDay(st.m), list = all().filter((e) => e.date >= from && e.date <= to).sort((a, b) => b.date.localeCompare(a.date));
    const q = st.q.toLowerCase(), shown = list.filter((e) => !q || `${e.desc} ${e.ref} ${e.kind} ${e.lines.map((l) => accName(l.acc)).join(' ')}`.toLowerCase().includes(q));
    const open = cashOf(from, to).filter((x) => !posted().has(`cash:${x.id}`)).length, A = accounts(), shut = closed(st.m);
    let body = '';
    if (st.tab === 'entry') {
      body = `<div class="filters-row"><input type="search" id="jq" placeholder="Cari keterangan / akun…" aria-label="Cari jurnal" value="${esc(st.q)}"></div><div class="table-wrap"><table class="data"><thead><tr><th>Tanggal</th><th>Keterangan</th><th>Akun</th><th class="num">Debit</th><th class="num">Kredit</th><th></th></tr></thead><tbody>${shown.map((e) => `<tr><td>${esc(fmtDate(e.date))}<br><span class="badge">${esc(e.kind)}</span></td><td><b>${esc(e.desc)}</b>${e.ref ? `<br><span class="muted small">${esc(e.ref)}</span>` : ''}</td><td>${e.lines.map((l) => esc(accName(l.acc))).join('<br>')}</td><td class="num">${e.lines.map((l) => (l.debit ? rp(l.debit) : '&nbsp;')).join('<br>')}</td><td class="num">${e.lines.map((l) => (l.credit ? rp(l.credit) : '&nbsp;')).join('<br>')}</td><td><button class="btn sm" type="button" data-e="${esc(e.id)}">${shut || !canEdit() ? 'Lihat' : 'Edit'}</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Belum ada jurnal.</td></tr>'}</tbody></table></div>`;
    } else if (st.tab === 'ledger') {
      if (!A.some((a) => a.code === st.acc)) st.acc = A[0]?.code || '';
      const sign = C.DEBIT.includes(A.find((a) => a.code === st.acc)?.type) ? 1 : -1, before = sign * (C.net(all(), '0000', `${st.m}-00`)[st.acc] || 0);
      let run = before;
      const mv = [...list].reverse().flatMap((e) => e.lines.filter((l) => l.acc === st.acc).map((l) => { run = C.round(run + sign * (l.debit - l.credit)); return `<tr><td>${esc(fmtDate(e.date))}</td><td>${esc(e.desc)}</td><td class="num">${l.debit ? rp(l.debit) : '–'}</td><td class="num">${l.credit ? rp(l.credit) : '–'}</td><td class="num">${rp(run)}</td></tr>`; }));
      body = `<div class="filters-row"><select id="jacc" aria-label="Akun">${A.map((a) => `<option value="${esc(a.code)}"${a.code === st.acc ? ' selected' : ''}>${esc(a.code)} · ${esc(a.name)}</option>`).join('')}</select></div><div class="table-wrap"><table class="data"><thead><tr><th>Tanggal</th><th>Keterangan</th><th class="num">Debit</th><th class="num">Kredit</th><th class="num">Saldo</th></tr></thead><tbody><tr><td></td><td><b>Saldo sebelum bulan ini</b></td><td></td><td></td><td class="num">${rp(before)}</td></tr>${mv.join('')}</tbody><tfoot><tr><td colspan="4">Saldo akhir</td><td class="num">${rp(run)}</td></tr></tfoot></table></div>`;
    } else {
      const bal = C.net(all(), '0000', to), used = A.filter((a) => bal[a.code]), d = sum(used, (a) => Math.max(0, bal[a.code])), c = sum(used, (a) => Math.max(0, -bal[a.code]));
      body = `<p class="muted small">Saldo semua akun sampai ${esc(fmtDate(to))}.</p><div class="table-wrap"><table class="data"><thead><tr><th>Akun</th><th>Tipe</th><th class="num">Debit</th><th class="num">Kredit</th></tr></thead><tbody>${used.map((a) => `<tr><td>${esc(accName(a.code))}</td><td>${esc(a.type)}</td><td class="num">${bal[a.code] > 0 ? rp(bal[a.code]) : '–'}</td><td class="num">${bal[a.code] < 0 ? rp(-bal[a.code]) : '–'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Belum ada saldo.</td></tr>'}</tbody><tfoot><tr><td colspan="2">TOTAL</td><td class="num">${rp(d)}</td><td class="num">${rp(c)}</td></tr></tfoot></table></div>`;
    }
    v.innerHTML = `<header class="bar"><div><h1>Jurnal</h1><p class="muted">Jurnal umum, buku besar, dan neraca saldo. Laba rugi dan neraca di report Finance dihitung dari sini.</p></div>${canEdit() && !shut ? '<button class="btn primary" type="button" id="jnew">+ Jurnal baru</button>' : ''}</header>
      ${A.length ? '' : '<p class="v3-neg">Daftar akun masih kosong. Isi dulu lewat tombol Daftar akun.</p>'}
      <div class="toolbar dt-tabs"><input type="month" class="field" id="jm" value="${st.m}" aria-label="Bulan jurnal"><span class="badge ${shut ? 'up' : 'warn'}">${shut ? 'Sudah ditutup' : 'Belum ditutup'}</span>${canEdit() && !shut ? `<button class="btn sm" type="button" id="jcash">Ambil dari Keuangan${open ? ` (${open})` : ''}</button><button class="btn sm" type="button" id="jpay">Buat jurnal payroll</button>` : ''}${D.kit.editBtns(['fin_accounts', 'fin_map', 'fin_close'])}</div>
      <section class="panel solid"><div class="filters-row"><div class="seg glass">${[['entry', `Jurnal (${list.length})`], ['ledger', 'Buku besar'], ['trial', 'Neraca saldo']].map(([k, l]) => `<button type="button" data-jt="${k}" class="${st.tab === k ? 'on' : ''}" aria-pressed="${st.tab === k}">${l}</button>`).join('')}</div></div>${body}</section>`;
    $('#jm').addEventListener('change', (e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { st.m = e.target.value; page(); } });
    $('#jnew')?.addEventListener('click', () => entryForm(null));
    $('#jcash')?.addEventListener('click', importCash);
    $('#jpay')?.addEventListener('click', importPayroll);
    $('#jacc')?.addEventListener('change', (e) => { st.acc = e.target.value; page(); });
    $('#jq')?.addEventListener('input', (e) => { st.q = e.target.value; const at = e.target.selectionStart; page(); const x = $('#jq'); x.focus(); x.setSelectionRange(at, at); });
    $$('[data-jt]', v).forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.jt; page(); }));
    $$('[data-e]', v).forEach((b) => b.addEventListener('click', () => entryForm(all().find((e) => e.id === b.dataset.e))));
    $$('[data-edit]', v).forEach((b) => b.addEventListener('click', () => D.kit.edit(b.dataset.edit, page)));
  }
  B.registerView('journal', page);
  document.addEventListener('admin:view', (e) => { if (e.detail === 'journal' && ready() && !$('.dv-pop')) Promise.all([load(), D.kit.load()]).then(() => { if (!$('.dv-pop')) page(); }).catch(() => {}); });
})();
