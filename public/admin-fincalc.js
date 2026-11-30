// Formulas of the finance pages. No DOM here, so they can be tested on their own.
(function (root) {
  const sum = (l, f) => l.reduce((a, x) => a + (Number(typeof f === 'function' ? f(x) : x[f]) || 0), 0);
  const round = (v) => Math.round(v * 100) / 100 || 0; // never -0
  const PL = ['Pendapatan', 'HPP', 'Beban', 'Pendapatan lain', 'Beban lain'];
  const DEBIT = ['Aset', 'HPP', 'Beban', 'Beban lain']; // accounts that grow on the debit side

  // account code -> debit − credit, for entries between two dates
  function net(entries, from, to, skip = () => false) {
    const m = {};
    entries.forEach((e) => { if (e.date >= from && e.date <= to && !skip(e)) e.lines.forEach((l) => { m[l.acc] = round((m[l.acc] || 0) + (l.debit || 0) - (l.credit || 0)); }); });
    return m;
  }
  // profit and loss. The year-end closing entries ("Penutup") only move the result to equity, so they are left out
  function profit(entries, accounts, from, to) {
    const m = net(entries, from, to, (e) => e.kind === 'Penutup');
    const g = Object.fromEntries(PL.map((t) => [t, accounts.filter((a) => a.type === t && m[a.code]).map((a) => ({ ...a, v: DEBIT.includes(t) ? m[a.code] : -m[a.code] }))]));
    const t = Object.fromEntries(PL.map((k) => [k, round(sum(g[k], 'v'))]));
    const gross = round(t.Pendapatan - t.HPP), operating = round(gross - t.Beban);
    return { groups: g, total: t, gross, operating, net: round(operating + t['Pendapatan lain'] - t['Beban lain']) };
  }
  // balance sheet on a date. Results that were not moved to equity yet are shown as their own line
  function balance(entries, accounts, to) {
    const m = net(entries, '0000', to), y0 = `${to.slice(0, 4)}-01-01`;
    const pick = (type) => accounts.filter((a) => a.type === type && m[a.code]).map((a) => ({ ...a, v: type === 'Aset' ? m[a.code] : -m[a.code] }));
    const types = Object.fromEntries(accounts.map((a) => [a.code, a.type]));
    const open = -sum(Object.entries(m).filter(([c]) => PL.includes(types[c])), (x) => x[1]);
    const before = net(entries, '0000', `${Number(to.slice(0, 4)) - 1}-12-31`);
    const prev = round(-sum(Object.entries(before).filter(([c]) => PL.includes(types[c])), (x) => x[1]));
    const a = pick('Aset'), l = pick('Kewajiban'), e = pick('Ekuitas');
    const assets = round(sum(a, 'v')), debt = round(sum(l, 'v')), equity = round(sum(e, 'v') + open);
    return { assets: a, debts: l, equity: e, prev, current: round(open - prev), totalAssets: assets, totalDebt: debt, totalEquity: equity, diff: round(assets - debt - equity), from: y0 };
  }
  // one employee: gross is taxed; a typed PPh 21 amount wins (December, annual calculation)
  function pay(p) {
    const n = (k) => Number(p[k]) || 0;
    const gross = n('basic') + n('allowance') + n('bonus');
    const base = gross + n('taxable'); // plus premiums paid by the company that count as income
    const typed = p.pph21 !== null && p.pph21 !== undefined && p.pph21 !== '';
    const known = typed || (p.ter !== null && p.ter !== undefined && p.ter !== '');
    const tax = typed ? n('pph21') : Math.floor(base * (n('ter') / 100));
    return { gross, base, tax, known, net: gross - tax - n('bpjs') - n('other'), cost: gross + n('company') };
  }
  const ROLES = ['Beban gaji', 'Beban BPJS perusahaan', 'Utang gaji', 'Utang PPh 21', 'Utang BPJS', 'Potongan lain'];
  // payroll of one month -> journal lines; role = account per ROLES name
  function payrollLines(list, role) {
    const c = list.map((p) => ({ ...pay(p), bpjs: Number(p.bpjs) || 0, other: Number(p.other) || 0, company: Number(p.company) || 0 }));
    const lines = [['Beban gaji', sum(c, 'gross'), 0], ['Beban BPJS perusahaan', sum(c, 'company'), 0], ['Utang gaji', 0, sum(c, 'net')], ['Utang PPh 21', 0, sum(c, 'tax')], ['Utang BPJS', 0, sum(c, 'bpjs') + sum(c, 'company')], ['Potongan lain', 0, sum(c, 'other')]].filter(([, d, k]) => d || k);
    return { lines: lines.map(([r, debit, credit]) => ({ role: r, acc: role(r), debit: round(debit), credit: round(credit) })), missing: lines.filter(([r]) => !role(r)).map(([r]) => r) };
  }
  // bank statement against the books: money on the way is added, unpaid payments are taken off
  const recon = (r, book) => { const adjusted = round((Number(r.statement) || 0) + (Number(r.transit) || 0) - (Number(r.unpaid) || 0)); return { adjusted, diff: round(adjusted - book) }; };
  const pph23 = (r) => (r.dpp === null || r.rate === null ? null : Math.floor((Number(r.dpp) * Number(r.rate)) / 100));

  const api = { PL, DEBIT, ROLES, sum, round, net, profit, balance, pay, payrollLines, recon, pph23 };
  if (typeof module !== 'undefined') module.exports = api; else root.FinCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
