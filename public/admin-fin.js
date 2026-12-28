// BALLOP admin: Finance. One page with tabs that follow the finance Excel files of PT GTS Ballop Indonesia:
//   Ringkasan · Kas harian (Daily Report) · Jurnal (+ neraca saldo) · Laporan keuangan · PPh Unifikasi · PPN · Gaji & PPh 21
// Data: GET /api/fin, saved per part with PUT /api/fin?part=… (lib/fin.js, kv fin2_<part>). Filled first from the Excel
// files by tools/finance-xlsx.py + tools/import-finance.js; after that Finance updates everything here every day.
(() => {
  const { $, $$, api, json, toast } = window.A;
  const B = window.Biz;
  const { esc, today } = B;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MONL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const rp = (n) => (n < 0 ? '−' : '') + Math.round(Math.abs(n || 0)).toLocaleString('id-ID');
  const rpS = (n) => { const a = Math.abs(n || 0), s = n < 0 ? '−' : ''; return a >= 1e9 ? `${s}${(a / 1e9).toFixed(2)} M` : a >= 1e6 ? `${s}${(a / 1e6).toFixed(1)} jt` : rp(n); };
  const ymLabel = (ym) => (ym ? `${MONL[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}` : '–');
  const dLabel = (d) => (d ? `${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '');
  const sum = (a, f) => a.reduce((t, x) => t + (Number(f(x)) || 0), 0);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random())).replace(/-/g, '').slice(0, 12);
  const eom = (ym) => `${ym}-${String(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate()).padStart(2, '0')}`;
  const addMonth = (ym, k) => { const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

  let P = null, loading = null;
  const st = { tab: 'sum', ym: today().slice(0, 7), day: '', q: '', acc: 'all', jview: 'list', lk: 'is' };
  // the selected period: the whole month, or one date when a day is picked
  const inP = (d) => !!d && d.slice(0, 7) === st.ym && (!st.day || d === st.day);
  const perLabel = () => (st.day ? dLabel(st.day) : ymLabel(st.ym));
  const perKey = () => st.day || st.ym;
  const TABS = [['sum', 'Ringkasan'], ['cash', 'Kas harian'], ['journal', 'Jurnal'], ['lk', 'Laporan keuangan'], ['pph', 'PPh Unifikasi'], ['ppn', 'PPN'], ['pay', 'Gaji & PPh 21']];

  async function load(force) {
    if (P && !force) return P;
    if (!loading) loading = api('/api/fin').then((r) => { P = r.parts; return P; }).finally(() => { loading = null; });
    return loading;
  }
  async function save(part) {
    const { rev, at, by, ...doc } = P[part];
    try {
      const r = await api(`/api/fin?part=${part}`, json('PUT', { rev: rev || 0, doc }));
      P[part].rev = r.rev; toast('Tersimpan');
    } catch (e) { toast(e.message || 'Gagal menyimpan'); await load(true); }
    draw();
  }
  document.addEventListener('admin:ready', () => { P = null; });

  // ---------- popup form ----------
  // fields: [key, label, type ('text'|'num'|'date'|'month'|'select'|'area'), options]
  function form(title, fields, row, onSave, onDelete) {
    $$('.fin-pop').forEach((x) => x.remove());
    const el = document.createElement('div');
    el.className = 'fin-pop';
    const input = ([k, l, t, o]) => {
      const v = row[k] ?? '';
      const f = t === 'select' ? `<select name="${k}">${o.map((x) => `<option${String(x) === String(v) ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`
        : t === 'area' ? `<textarea name="${k}" rows="2">${esc(v)}</textarea>`
          : `<input name="${k}" type="${t === 'num' ? 'number' : t === 'date' ? 'date' : t === 'month' ? 'month' : 'text'}"${t === 'num' ? ' step="any"' : ''} value="${esc(v)}"${o && t !== 'select' ? ` list="fl-${k}"` : ''}>${o && t !== 'select' ? `<datalist id="fl-${k}">${o.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`;
      return `<label class="${t === 'area' ? 'wide' : ''}"><span>${l}</span>${f}</label>`;
    };
    el.innerHTML = `<form class="fin-card"><header><h2>${esc(title)}</h2><button type="button" class="btn sm" data-x>✕</button></header>
      <div class="fin-grid">${fields.map(input).join('')}</div>
      <footer>${onDelete ? '<button type="button" class="btn danger" data-del>Hapus</button>' : ''}<span style="flex:1"></span><button type="button" class="btn" data-x>Batal</button><button class="btn primary">Simpan</button></footer></form>`;
    document.body.appendChild(el);
    const close = () => el.remove();
    $$('[data-x]', el).forEach((b) => b.addEventListener('click', close));
    el.addEventListener('click', (e) => { if (e.target === el) close(); });
    $('[data-del]', el)?.addEventListener('click', () => { if (confirm('Hapus baris ini?')) { close(); onDelete(); } });
    $('form', el).addEventListener('submit', (e) => {
      e.preventDefault();
      const out = { ...row };
      fields.forEach(([k, , t]) => { const v = e.target.elements[k].value; out[k] = t === 'num' ? (v === '' ? 0 : Number(v)) : v.trim(); });
      const bad = onSave(out);
      if (bad) return toast(bad);
      close();
    });
    $('input,select,textarea', el)?.focus();
  }
  // edit or add a row of a part, then save the part
  function editRow(part, title, fields, row, check) {
    const list = P[part].rows, i = list.findIndex((x) => x.id === row.id);
    form(title, fields, row, (out) => {
      const bad = check && check(out); if (bad) return bad;
      if (i >= 0) list[i] = out; else list.push({ ...out, id: out.id || uid() });
      save(part);
      return '';
    }, i >= 0 ? () => { list.splice(i, 1); save(part); } : null);
  }
  const csv = (name, head, rows) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`﻿${B.toCsv([head, ...rows])}`], { type: 'text/csv' }));
    a.download = `${name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const monthSel = (months) => {
    const list = [...new Set([...months, st.ym])].filter(Boolean).sort().reverse();
    return `<select id="finYm" aria-label="Bulan">${list.map((m) => `<option value="${m}"${m === st.ym ? ' selected' : ''}>${ymLabel(m)}</option>`).join('')}</select>`;
  };
  const panel = (title, right, body) => `<section class="panel solid fin-sec"><div class="panel-head"><h2>${title}</h2>${right || ''}</div>${body}</section>`;
  const kpi = (label, value, sub, cls = '') => `<div class="kpi solid ${cls}"><div class="k-label">${label}</div><div class="k-value">${value}</div>${sub ? `<div class="k-delta">${sub}</div>` : ''}</div>`;

  // ---------- cash (Daily Report) ----------
  const banks = () => P.cash.banks || [{ id: 'hana', name: 'Bank Hana IDR' }, { id: 'bca', name: 'Bank BCA IDR' }, { id: 'cash', name: 'Cash box' }];
  const bankName = (id) => (banks().find((b) => b.id === id) || { name: id }).name;
  const opening = (acc, before) => (P.cash.opening?.[acc] || 0) + sum(P.cash.rows.filter((r) => r.acc === acc && r.date < before), (r) => r.in - r.out);
  function cashSummary(ym, day, end) {
    const from = day || `${ym}-01`, to = end || day || eom(ym);
    return banks().map((b) => {
      const rows = P.cash.rows.filter((r) => r.acc === b.id && r.date >= from && r.date <= to);
      const o = opening(b.id, from), i = sum(rows, (r) => r.in), x = sum(rows, (r) => r.out);
      return { ...b, open: o, in: i, out: x, close: o + i - x, rows };
    });
  }
  const CASH_F = () => [['date', 'Tanggal', 'date'], ['acc', 'Rekening', 'select', banks().map((b) => b.id)], ['in', 'Masuk (Rp)', 'num'], ['out', 'Keluar (Rp)', 'num'],
    ['desc', 'Keterangan', 'area'], ['voucher', 'No. voucher / bukti', 'text'], ['note', 'Catatan', 'text']];
  const cashCheck = (r) => (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) ? 'Tanggal wajib diisi' : !r.desc ? 'Keterangan wajib diisi' : (r.in > 0) === (r.out > 0) ? 'Isi Masuk atau Keluar, salah satu saja' : '');
  function tabCash() {
    const S = cashSummary(st.ym, st.day), tot = { open: sum(S, (x) => x.open), in: sum(S, (x) => x.in), out: sum(S, (x) => x.out), close: sum(S, (x) => x.close) };
    const q = st.q.toLowerCase();
    const sections = S.filter((b) => st.acc === 'all' || st.acc === b.id).map((b) => {
      let run = b.open;
      const rows = [...b.rows].sort((x, y) => x.date.localeCompare(y.date)).map((r) => ({ ...r, bal: (run += r.in - r.out) })).filter((r) => !q || `${r.desc} ${r.voucher} ${r.note}`.toLowerCase().includes(q));
      return panel(esc(b.name) + (b.no ? ` <span class="muted small">${esc(b.no)}</span>` : ''), `<span class="muted small">${rows.length} transaksi</span>`,
        rows.length ? `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Tanggal</th><th>Keterangan</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Saldo</th><th>Voucher</th></tr></thead><tbody>
        <tr class="muted"><td></td><td><i>Saldo awal</i></td><td></td><td></td><td class="num">${rp(b.open)}</td><td></td></tr>
        ${rows.map((r) => `<tr class="click" data-cash="${r.id}"><td>${dLabel(r.date)}</td><td class="wrap">${esc(r.desc)}${r.note ? `<br><span class="muted small">${esc(r.note)}</span>` : ''}</td><td class="num pos">${r.in ? rp(r.in) : ''}</td><td class="num neg">${r.out ? rp(r.out) : ''}</td><td class="num">${rp(r.bal)}</td><td class="small">${esc(r.voucher)}</td></tr>`).join('')}
        </tbody><tfoot><tr><td></td><td>Total</td><td class="num">${rp(b.in)}</td><td class="num">${rp(b.out)}</td><td class="num">${rp(b.close)}</td><td></td></tr></tfoot></table></div>` : '<p class="muted">Belum ada transaksi di ${perLabel()}.</p>');
    }).join('');
    return `${panel('A. Cash Summary', `<span class="muted small">${st.day ? dLabel(st.day) : `per ${dLabel(eom(st.ym) > today() ? today() : eom(st.ym))}`}</span>`,
      `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Rekening</th><th class="num">Saldo awal</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Saldo akhir</th></tr></thead><tbody>
      ${S.map((b) => `<tr><td><b>${esc(b.name)}</b> <span class="muted small">${esc(b.no || '')}</span></td><td class="num">${rp(b.open)}</td><td class="num pos">${rp(b.in)}</td><td class="num neg">${rp(b.out)}</td><td class="num"><b>${rp(b.close)}</b></td></tr>`).join('')}
      </tbody><tfoot><tr><td>Total IDR</td><td class="num">${rp(tot.open)}</td><td class="num">${rp(tot.in)}</td><td class="num">${rp(tot.out)}</td><td class="num">${rp(tot.close)}</td></tr></tfoot></table></div>`)}
      <div class="fin-tools"><select id="finAcc"><option value="all">Semua rekening</option>${banks().map((b) => `<option value="${b.id}"${st.acc === b.id ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
        <input type="search" id="finQ" placeholder="Cari keterangan / voucher" value="${esc(st.q)}"><span style="flex:1"></span>
        <button class="btn sm" id="finCsv" type="button">CSV</button><button class="btn sm primary" id="finAdd" type="button">+ Transaksi</button></div>
      <h3 class="fin-h3">B. Cash In / Out Details</h3>${sections}`;
  }

  // ---------- journal ----------
  const coa = () => [...(P.coa.rows || [])].sort((a, b) => a.code.localeCompare(b.code));
  const accName = (c) => (coa().find((a) => a.code === c) || {}).name || '';
  const accType = (c) => ({ 1: 'Aset', 2: 'Kewajiban', 3: 'Ekuitas', 4: 'Pendapatan', 5: 'HPP' }[c[0]] || 'Beban');
  function entries(ym, day) {
    const m = new Map();
    P.journal.rows.filter((r) => (!ym || r.date.slice(0, 7) === ym) && (!day || r.date === day)).forEach((r) => { const k = `${r.date.slice(0, 7)}|${r.no}`; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.values()].sort((a, b) => a[0].date.localeCompare(b[0].date) || a[0].no.localeCompare(b[0].no));
  }
  function entryForm(lines) {
    const ym = st.ym, isNew = !lines;
    const first = lines ? lines[0] : { date: today().slice(0, 7) === ym ? today() : `${ym}-01`, desc: '', sec: 'MEMORIAL' };
    const rows = lines ? lines.map((l) => ({ ...l })) : [{ acc: '', dr: 0, cr: 0 }, { acc: '', dr: 0, cr: 0 }];
    $$('.fin-pop').forEach((x) => x.remove());
    const el = document.createElement('div'); el.className = 'fin-pop';
    const opts = (v) => `<option value="">– akun –</option>${coa().map((a) => `<option value="${a.code}"${a.code === v ? ' selected' : ''}>${a.code} · ${esc(a.name)}</option>`).join('')}`;
    const lineRow = (l) => `<tr><td><select class="jl-acc">${opts(l.acc)}</select></td><td><input class="jl-dr" type="number" step="any" value="${l.dr || ''}"></td><td><input class="jl-cr" type="number" step="any" value="${l.cr || ''}"></td><td><button type="button" class="btn sm" data-rm>✕</button></td></tr>`;
    el.innerHTML = `<form class="fin-card wide"><header><h2>${isNew ? 'Jurnal baru' : `Jurnal ${esc(first.no)}`}</h2><button type="button" class="btn sm" data-x>✕</button></header>
      <div class="fin-grid"><label><span>Tanggal</span><input name="date" type="date" value="${first.date}"></label><label><span>Kelompok</span><input name="sec" list="fl-sec" value="${esc(first.sec || '')}"><datalist id="fl-sec"><option value="BANK HANA"><option value="BANK BCA"><option value="MEMORIAL"></datalist></label>
      <label class="wide"><span>Keterangan</span><input name="desc" value="${esc(first.desc)}"></label></div>
      <table class="data fin-jl"><thead><tr><th>Akun</th><th>Debit</th><th>Kredit</th><th></th></tr></thead><tbody>${rows.map(lineRow).join('')}</tbody>
      <tfoot><tr><td><button type="button" class="btn sm" data-line>+ Baris</button> <span class="jl-bal small"></span></td><td class="num jl-td"></td><td class="num jl-tc"></td><td></td></tr></tfoot></table>
      <footer>${isNew ? '' : '<button type="button" class="btn danger" data-del>Hapus</button>'}<span style="flex:1"></span><button type="button" class="btn" data-x>Batal</button><button class="btn primary">Simpan</button></footer></form>`;
    document.body.appendChild(el);
    const tb = $('tbody', el);
    const recalc = () => {
      const d = sum($$('.jl-dr', el), (x) => x.value), c = sum($$('.jl-cr', el), (x) => x.value);
      $('.jl-td', el).textContent = rp(d); $('.jl-tc', el).textContent = rp(c);
      $('.jl-bal', el).textContent = Math.round(d * 100) === Math.round(c * 100) ? '✓ seimbang' : `selisih ${rp(d - c)}`;
    };
    el.addEventListener('input', recalc); recalc();
    el.addEventListener('click', (e) => { if (e.target.matches('[data-rm]')) { e.target.closest('tr').remove(); recalc(); } if (e.target === el) el.remove(); });
    $('[data-line]', el).addEventListener('click', () => { tb.insertAdjacentHTML('beforeend', lineRow({ acc: '' })); });
    $$('[data-x]', el).forEach((b) => b.addEventListener('click', () => el.remove()));
    const ids = new Set((lines || []).map((l) => l.id));
    const drop = () => { P.journal.rows = P.journal.rows.filter((r) => !ids.has(r.id)); };
    $('[data-del]', el)?.addEventListener('click', () => { if (confirm('Hapus jurnal ini?')) { drop(); el.remove(); save('journal'); } });
    $('form', el).addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target.elements, date = f.date.value, desc = f.desc.value.trim();
      const ls = $$('tbody tr', el).map((tr) => ({ acc: $('.jl-acc', tr).value, dr: Number($('.jl-dr', tr).value) || 0, cr: Number($('.jl-cr', tr).value) || 0 })).filter((l) => l.acc || l.dr || l.cr);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return toast('Tanggal wajib diisi');
      if (!desc) return toast('Keterangan wajib diisi');
      if (ls.length < 2) return toast('Minimal 2 baris');
      if (ls.some((l) => !l.acc || (l.dr > 0) === (l.cr > 0))) return toast('Tiap baris: pilih akun dan isi debit ATAU kredit');
      if (Math.round(sum(ls, (l) => l.dr) * 100) !== Math.round(sum(ls, (l) => l.cr) * 100)) return toast('Debit dan kredit belum seimbang');
      let no = first.no;
      if (isNew || date.slice(0, 7) !== first.date.slice(0, 7)) {
        const mm = date.slice(5, 7), max = Math.max(0, ...P.journal.rows.filter((r) => r.date.slice(0, 7) === date.slice(0, 7)).map((r) => +String(r.no).split('-')[1] || 0));
        no = `${mm}-${String(max + 1).padStart(4, '0')}`;
      }
      drop();
      ls.forEach((l) => P.journal.rows.push({ id: uid(), date, no, desc, acc: l.acc, name: accName(l.acc), dr: l.dr, cr: l.cr, sec: f.sec.value.trim() }));
      el.remove(); save('journal');
    });
  }
  // trial balance up to the end of the month: balance per account (debit positive)
  function trial(ym) {
    const to = eom(ym), from = `${ym}-01`, m = new Map();
    P.journal.rows.filter((r) => r.date <= to).forEach((r) => {
      const x = m.get(r.acc) || { acc: r.acc, open: 0, dr: 0, cr: 0 };
      if (r.date < from) x.open += r.dr - r.cr; else { x.dr += r.dr; x.cr += r.cr; }
      m.set(r.acc, x);
    });
    return [...m.values()].sort((a, b) => a.acc.localeCompare(b.acc));
  }
  function tabJournal() {
    const tools = `<div class="fin-tools"><div class="fin-seg"><button type="button" data-jv="list" class="${st.jview === 'list' ? 'on' : ''}">Jurnal umum</button><button type="button" data-jv="tb" class="${st.jview === 'tb' ? 'on' : ''}">Neraca saldo</button><button type="button" data-jv="coa" class="${st.jview === 'coa' ? 'on' : ''}">Daftar akun</button></div>
      ${st.jview === 'list' ? `<input type="search" id="finQ" placeholder="Cari keterangan / akun" value="${esc(st.q)}">` : ''}<span style="flex:1"></span>
      <button class="btn sm" id="finCsv" type="button">CSV</button>${st.jview === 'list' ? '<button class="btn sm primary" id="finAddJ" type="button">+ Jurnal</button>' : st.jview === 'coa' ? '<button class="btn sm primary" id="finAddA" type="button">+ Akun</button>' : ''}</div>`;
    if (st.jview === 'coa') {
      return tools + panel('Daftar akun (COA)', `<span class="muted small">${coa().length} akun</span>`, `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Kode</th><th>Nama akun</th><th>Jenis</th><th class="num">Dipakai</th></tr></thead><tbody>
        ${coa().map((a) => `<tr class="click" data-acc="${esc(a.code)}"><td>${esc(a.code)}</td><td>${esc(a.name)}</td><td>${accType(a.code)}</td><td class="num">${P.journal.rows.filter((r) => r.acc === a.code).length}</td></tr>`).join('')}</tbody></table></div>`);
    }
    if (st.jview === 'tb') {
      const T = trial(st.ym);
      const end = (x) => x.open + x.dr - x.cr;
      return tools + panel(`Neraca saldo ${ymLabel(st.ym)}`, '<span class="muted small">dari jurnal, saldo debit (+) / kredit (−)</span>', `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Akun</th><th>Jenis</th><th class="num">Saldo awal</th><th class="num">Debit</th><th class="num">Kredit</th><th class="num">Saldo akhir</th></tr></thead><tbody>
        ${T.map((x) => `<tr><td>${esc(x.acc)} · ${esc(accName(x.acc))}</td><td>${accType(x.acc)}</td><td class="num">${rp(x.open)}</td><td class="num">${x.dr ? rp(x.dr) : ''}</td><td class="num">${x.cr ? rp(x.cr) : ''}</td><td class="num"><b>${rp(end(x))}</b></td></tr>`).join('')}
        </tbody><tfoot><tr><td>Total</td><td></td><td class="num">${rp(sum(T, (x) => x.open))}</td><td class="num">${rp(sum(T, (x) => x.dr))}</td><td class="num">${rp(sum(T, (x) => x.cr))}</td><td class="num">${rp(sum(T, end))}</td></tr></tfoot></table></div>`);
    }
    const q = st.q.toLowerCase();
    const E = entries(st.ym, st.day).filter((ls) => !q || ls.some((l) => `${l.desc} ${l.acc} ${l.name} ${l.no}`.toLowerCase().includes(q)));
    const all = E.flat(), d = sum(all, (l) => l.dr), c = sum(all, (l) => l.cr);
    return tools + panel(`Jurnal ${perLabel()}`, `<span class="muted small">${E.length} jurnal · ${Math.round(d) === Math.round(c) ? '<b class="pos">seimbang</b>' : `<b class="neg">selisih ${rp(d - c)}</b>`}</span>`,
      E.length ? `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Tanggal</th><th>No</th><th>Keterangan</th><th>Akun</th><th class="num">Debit</th><th class="num">Kredit</th></tr></thead><tbody>
      ${E.map((ls) => ls.map((l, i) => `<tr class="click${i === 0 ? ' fin-first' : ''}" data-je="${esc(`${l.date.slice(0, 7)}|${l.no}`)}"><td>${i ? '' : dLabel(l.date)}</td><td class="small">${i ? '' : esc(l.no)}</td><td class="wrap">${i ? '' : esc(l.desc)}</td><td class="${l.cr ? 'fin-cr' : ''}">${esc(l.acc)} · ${esc(l.name || accName(l.acc))}</td><td class="num">${l.dr ? rp(l.dr) : ''}</td><td class="num">${l.cr ? rp(l.cr) : ''}</td></tr>`).join('')).join('')}
      </tbody><tfoot><tr><td></td><td></td><td>Total</td><td></td><td class="num">${rp(d)}</td><td class="num">${rp(c)}</td></tr></tfoot></table></div>` : `<p class="muted">Belum ada jurnal di ${perLabel()}.</p>`);
  }

  // ---------- Laporan keuangan ----------
  const LK = () => P.lk.lk || P.lk;
  const isHead = (r) => /^[IVX]+\.|^(AKTIVA|PASIVA|KEWAJIBAN|EKUITAS|TOTAL|JUMLAH|LABA|RUGI)/i.test(r.name) || r.name === r.name.toUpperCase();
  function stmt(rows, key) {
    return `<div class="table-wrap"><table class="data fin-t fin-lk"><thead><tr><th>Nama akun</th>${MON.map((m) => `<th class="num">${m}</th>`).join('')}</tr></thead><tbody>
      ${rows.map((r, i) => `<tr class="${isHead(r) ? 'fin-head' : ''}"><td title="${esc(r.en)}">${esc(r.name)}</td>${r.v.map((v, m) => `<td class="num" data-cell="${key}|${i}|${m}">${v ? rpS(v) : '<span class="muted">–</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function plainTable(t) {
    if (!t || !t.cols) return '<p class="muted">Belum ada data.</p>';
    return `<div class="table-wrap"><table class="data fin-t"><thead><tr>${t.cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>
      ${t.rows.map((r) => `<tr>${r.map((c) => (typeof c === 'number' ? `<td class="num">${Math.abs(c) >= 1000 ? rp(c) : c}</td>` : `<td class="wrap">${esc(String(c).replace(/ 00:00:00$/, ''))}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function tabLk() {
    const L = LK();
    const seg = [['is', 'Laba rugi'], ['bs', 'Neraca'], ['fa', 'Aset tetap'], ['online', 'Sales online'], ['offline', 'Sales offline']];
    let body;
    if (st.lk === 'is') body = panel('Income Statement 2026', '<span class="muted small">klik angka untuk mengubah</span>', stmt(L.is || [], 'is'));
    else if (st.lk === 'bs') body = panel('Balance Sheet 2026', '<span class="muted small">klik angka untuk mengubah</span>', stmt(L.bs || [], 'bs'));
    else if (st.lk === 'fa') {
      const fa = L.fa || [];
      body = panel('Aktiva tetap', '<button class="btn sm primary" id="finAddFa" type="button">+ Aset</button>', `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Kelompok</th><th>Jenis aktiva</th><th>Tgl perolehan</th><th class="num">Qty</th><th class="num">Harga perolehan</th><th class="num">Umur (th)</th><th class="num">Penyusutan/bln</th><th class="num">Akum. s/d ${MON[+st.ym.slice(5) - 1]}</th><th class="num">Nilai buku</th></tr></thead><tbody>
        ${fa.map((a) => { const per = a.cost / Math.max(1, a.life * 12), months = Math.max(0, (Number(st.ym.slice(0, 4)) - Number(a.date.slice(0, 4))) * 12 + Number(st.ym.slice(5)) - Number(a.date.slice(5, 7)) + 1), acc = Math.min(a.cost, per * months);
          return `<tr class="click" data-fa="${a.id}"><td>${esc(a.group)}</td><td>${esc(a.name)}</td><td>${dLabel(a.date)}</td><td class="num">${a.qty}</td><td class="num">${rp(a.cost)}</td><td class="num">${a.life}</td><td class="num">${rp(per)}</td><td class="num">${rp(acc)}</td><td class="num"><b>${rp(a.cost - acc)}</b></td></tr>`; }).join('')}</tbody></table></div>`);
    } else body = panel(st.lk === 'online' ? 'Sales online store' : 'Sales offline store', '', plainTable(L[st.lk]));
    return `<div class="fin-tools"><div class="fin-seg">${seg.map(([k, l]) => `<button type="button" data-lk="${k}" class="${st.lk === k ? 'on' : ''}">${l}</button>`).join('')}</div><span style="flex:1"></span><span class="muted small">${esc(L.asOf ? `Laporan per ${L.asOf}` : '')}</span></div>${body}`;
  }

  // ---------- PPh Unifikasi ----------
  // per masa pajak; with a day picked, only the invoices dated or paid that day
  const pphRows = () => P.pph.rows.filter((r) => r.month === st.ym && (!st.day || r.date === st.day || r.paid === st.day));
  const ppnRows = () => P.ppn.rows.filter((r) => r.month === st.ym && (!st.day || r.date === st.day || r.paid === st.day));
  const PPH_F = [['month', 'Masa pajak', 'month'], ['kind', 'Jenis', 'select', ['PPh 23', 'Pasal 4 ayat 2']], ['date', 'Tanggal invoice', 'date'], ['vendor', 'Nama penjual / vendor', 'text'],
    ['desc', 'Keterangan', 'text'], ['npwp', 'NPWP penjual', 'text'], ['faktur', 'No. faktur pajak / invoice', 'text'], ['kode', 'Kode objek pajak', 'text', ['24-104-03', '24-104-27', '24-104-33', '24-104-40', '28-403-02']],
    ['dpp', 'DPP / harga jual (Rp)', 'num'], ['pph', 'PPh dipotong (Rp)', 'num'], ['bupot', 'No. bukti potong', 'text'], ['paid', 'Tanggal invoice dibayar', 'date'], ['status', 'Status', 'select', ['Belum', 'Lapor']]];
  function tabPph() {
    const rows = pphRows();
    const block = (kind) => {
      const list = rows.filter((r) => r.kind === kind);
      return panel(kind === 'PPh 23' ? 'PPh 23' : 'PPh Pasal 4 ayat 2 (final)', `<span class="muted small">${list.length} bukti potong</span>`, list.length ? `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Tanggal</th><th>Vendor</th><th>Keterangan</th><th>NPWP</th><th>Kode</th><th class="num">DPP</th><th class="num">PPh</th><th>No. bupot</th><th>Dibayar</th><th>Status</th></tr></thead><tbody>
        ${list.map((r) => `<tr class="click" data-pph="${r.id}"><td>${dLabel(r.date)}</td><td class="wrap">${esc(r.vendor)}</td><td class="wrap small">${esc(r.desc)}</td><td class="small">${esc(r.npwp)}</td><td class="small">${esc(r.kode)}</td><td class="num">${rp(r.dpp)}</td><td class="num"><b>${rp(r.pph)}</b></td><td class="small">${esc(r.bupot)}</td><td class="small">${dLabel(r.paid) || esc(r.paid)}</td><td><span class="fin-tag ${r.status === 'Lapor' ? 'ok' : 'wait'}">${esc(r.status)}</span></td></tr>`).join('')}
        </tbody><tfoot><tr><td></td><td>Total</td><td></td><td></td><td></td><td class="num">${rp(sum(list, (r) => r.dpp))}</td><td class="num">${rp(sum(list, (r) => r.pph))}</td><td colspan="3"></td></tr></tfoot></table></div>` : '<p class="muted">Tidak ada.</p>');
    };
    return `<div class="kpis">${kpi('PPh 23', rp(sum(rows.filter((r) => r.kind === 'PPh 23'), (r) => r.pph)))}${kpi('PPh 4 ayat 2', rp(sum(rows.filter((r) => r.kind !== 'PPh 23'), (r) => r.pph)))}${kpi('Total PPh Unifikasi', rp(sum(rows, (r) => r.pph)), `masa ${ymLabel(st.ym)}`, 'hero')}${kpi('Belum ada bupot', String(rows.filter((r) => r.status !== 'Lapor').length), 'bukti potong')}</div>
      <div class="fin-tools"><span style="flex:1"></span><button class="btn sm" id="finCsv" type="button">CSV</button><button class="btn sm primary" id="finAdd" type="button">+ Bukti potong</button></div>${block('PPh 23')}${block('Pasal 4 ayat 2')}`;
  }

  // ---------- PPN ----------
  const PPN_KINDS = ['Keluaran', 'Masukan', 'Masukan tidak dikreditkan', 'Impor BKP'];
  const PPN_F = [['month', 'Masa pajak', 'month'], ['kind', 'Jenis faktur', 'select', PPN_KINDS], ['npwp', 'NPWP', 'text'], ['name', 'Nama perusahaan', 'text'], ['invoice', 'No. invoice', 'text'], ['date', 'Tanggal', 'date'],
    ['faktur', 'No. faktur pajak', 'text'], ['dpp', 'DPP (Rp)', 'num'], ['dppLain', 'DPP nilai lain (Rp)', 'num'], ['ppn', 'PPN (Rp)', 'num'], ['bupot', 'No. bupot', 'text'], ['paid', 'Invoice dibayar', 'date']];
  function tabPpn() {
    const rows = ppnRows(), t = (k) => sum(rows.filter((r) => r.kind === k), (r) => r.ppn);
    const kb = t('Keluaran') - t('Masukan') - t('Impor BKP');
    return `<div class="kpis">${kpi('PPN keluaran', rp(t('Keluaran')))}${kpi('PPN masukan dikreditkan', rp(t('Masukan') + t('Impor BKP')))}${kpi(kb >= 0 ? 'PPN kurang bayar' : 'PPN lebih bayar', rp(Math.abs(kb)), `masa ${ymLabel(st.ym)} · status NON PKP`, 'hero')}${kpi('Faktur', String(rows.length))}</div>
      <div class="fin-tools"><span style="flex:1"></span><button class="btn sm" id="finCsv" type="button">CSV</button><button class="btn sm primary" id="finAdd" type="button">+ Faktur</button></div>
      ${PPN_KINDS.map((k) => { const list = rows.filter((r) => r.kind === k); if (!list.length && k !== 'Keluaran' && k !== 'Masukan') return '';
        return panel(`Faktur pajak ${k.toLowerCase()}`, `<span class="muted small">${list.length} faktur</span>`, list.length ? `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>NPWP</th><th>Nama perusahaan</th><th>No. invoice</th><th>Tanggal</th><th>No. faktur</th><th class="num">DPP</th><th class="num">DPP nilai lain</th><th class="num">PPN</th></tr></thead><tbody>
        ${list.map((r) => `<tr class="click" data-ppn="${r.id}"><td class="small">${esc(r.npwp)}</td><td class="wrap">${esc(r.name)}</td><td class="small">${esc(r.invoice)}</td><td>${dLabel(r.date)}</td><td class="small">${esc(r.faktur)}</td><td class="num">${rp(r.dpp)}</td><td class="num">${rp(r.dppLain)}</td><td class="num"><b>${rp(r.ppn)}</b></td></tr>`).join('')}
        </tbody><tfoot><tr><td></td><td>Total</td><td></td><td></td><td></td><td class="num">${rp(sum(list, (r) => r.dpp))}</td><td class="num">${rp(sum(list, (r) => r.dppLain))}</td><td class="num">${rp(sum(list, (r) => r.ppn))}</td></tr></tfoot></table></div>` : '<p class="muted">Tidak ada.</p>'); }).join('')}`;
  }

  // ---------- Gaji & PPh 21 (same formulas as Rekap_Gaji_PPh21_Ballop.xlsx) ----------
  const PAR = () => P.payroll.param || {};
  const staffOf = (name) => (P.payroll.staff || []).find((s) => s.name === name) || {};
  function workdays(from, to) { let n = 0; for (let d = new Date(`${from}T00:00:00`), e = new Date(`${to}T00:00:00`); d <= e; d.setDate(d.getDate() + 1)) if (d.getDay() % 6) n++; return n; }
  function calc(r) {
    const p = PAR(), s = staffOf(r.name), R = Math.round;
    const days = r.start || r.end ? workdays(r.start || `${r.month}-01`, r.end || eom(r.month)) : null;
    const f = days === null ? 1 : Math.min(1, days / (p.divisor || 21));
    const paid = days === null ? r.base + r.allow : R(r.base * f) + R(r.allow * f);
    const jkk = R(r.tkBase * p.jkk), jkm = R(r.tkBase * p.jkm), kes = R(r.kesBase * p.kesCo);
    const bruto = paid + r.ot + r.thr + r.taxAllow + jkk + jkm + kes;
    const ptkp = r.ptkp || s.ptkp || 'TK0', cat = (p.ptkp?.[ptkp] || {}).cat || 'A';
    let rate = 0; if (s.tax !== 'Tidak dipotong') for (const [from, t] of (p.ter?.[cat] || [])) if (bruto >= from) rate = t;
    const manual = r.pphManual !== '' && r.pphManual !== null && r.pphManual !== undefined;
    const pph = manual ? Number(r.pphManual) : R(bruto * rate);
    const cut = r.bpjsCut === 'Ya', jht = cut ? R(r.tkBase * p.jht) : 0, jp = cut && s.wna !== 'Y' ? R(r.tkBase * p.jp) : 0, kesE = cut ? R(r.kesBase * p.kesEmp) : 0;
    const thp = paid + r.ot + r.thr + r.taxAllow - pph - jht - jp - kesE - r.deduct;
    return { days, paid, jkk, jkm, kes, bruto, cat, rate: manual ? null : rate, pph, jht, jp, kesE, thp };
  }
  const PAY_F = () => [['name', 'Nama', 'text', (P.payroll.staff || []).map((s) => s.name)], ['role', 'Jabatan', 'text'], ['status', 'Status kerja', 'select', ['Aktif', 'Resign']], ['start', 'Mulai kerja (bila masuk bulan ini)', 'date'], ['end', 'Akhir kerja (bila resign bulan ini)', 'date'],
    ['base', 'Gaji pokok sebulan', 'num'], ['ot', 'Lembur', 'num'], ['allow', 'Tunjangan lain', 'num'], ['thr', 'THR / bonus', 'num'], ['taxAllow', 'Tunjangan PPh 21', 'num'], ['deduct', 'Potongan lain (pinjaman dll)', 'num'],
    ['tkBase', 'Dasar BPJS TK (0 = tidak ikut)', 'num'], ['kesBase', 'Dasar BPJS Kesehatan (0 = tidak ikut)', 'num'], ['bpjsCut', 'Potong iuran BPJS karyawan?', 'select', ['Ya', 'Tidak']],
    ['ptkp', 'Status PTKP', 'select', Object.keys(PAR().ptkp || { TK0: 1 })], ['pphManual', 'PPh 21 manual (kosong = otomatis TER)', 'text'], ['note', 'Catatan', 'area']];
  const STAFF_F = [['name', 'Nama', 'text'], ['role', 'Jabatan', 'text'], ['taxId', 'NIK / NPWP / paspor', 'text'], ['ptkp', 'Status PTKP', 'select', ['TK0', 'TK1', 'TK2', 'TK3', 'K0', 'K1', 'K2', 'K3']], ['wna', 'WNA? (Y/T)', 'select', ['T', 'Y']],
    ['tax', 'Pajak', 'select', ['PPh 21 TER', 'Tidak dipotong']], ['status', 'Status kerja', 'select', ['Aktif', 'Resign']], ['resign', 'Keterangan resign', 'text'], ['note', 'Catatan', 'text']];
  function tabPay() {
    const rows = P.payroll.rows.filter((r) => r.month === st.ym).map((r) => ({ r, c: calc(r) }));
    const T = (f) => sum(rows, f);
    const has = rows.length, months = [...new Set(P.payroll.rows.map((r) => r.month))].sort();
    const prev = months.filter((m) => m < st.ym).pop();
    const year = st.ym.slice(0, 4), ytd = P.payroll.rows.filter((r) => r.month.slice(0, 4) === year && r.month <= st.ym).map(calc);
    return `<div class="kpis">${kpi('Gaji & tunjangan dibayar', rp(T((x) => x.c.paid + x.r.ot + x.r.thr)))}${kpi('Penghasilan bruto', rp(T((x) => x.c.bruto)))}${kpi('PPh 21', rp(T((x) => x.c.pph)), `YTD ${year}: ${rp(sum(ytd, (c) => c.pph))}`)}${kpi('Take home pay', rp(T((x) => x.c.thp)), `${rows.length} karyawan`, 'hero')}</div>
      <div class="fin-tools">${!has && prev ? `<button class="btn sm blue" id="finCopyPay" type="button">Buat ${ymLabel(st.ym)} dari ${ymLabel(prev)}</button>` : ''}<span style="flex:1"></span><button class="btn sm" id="finStaff" type="button">Master karyawan</button><button class="btn sm" id="finCsv" type="button">CSV</button><button class="btn sm primary" id="finAdd" type="button">+ Karyawan bulan ini</button></div>
      ${panel(`Rekap gaji ${ymLabel(st.ym)}`, '<span class="muted small">rumus sama dengan Excel: TER bulanan, BPJS, pro-rata hari kerja</span>', has ? `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Nama</th><th>Jabatan</th><th>Status</th><th class="num">Hari</th><th class="num">Gaji pokok</th><th class="num">Dibayar</th><th class="num">Lembur+THR+Tunj.</th><th class="num">BPJS prsh</th><th class="num">Bruto</th><th>PTKP/TER</th><th class="num">Tarif</th><th class="num">PPh 21</th><th class="num">BPJS kary.</th><th class="num">Potongan</th><th class="num">THP</th></tr></thead><tbody>
        ${rows.map(({ r, c }) => `<tr class="click" data-pay="${r.id}"><td><b>${esc(r.name)}</b>${r.note ? `<br><span class="muted small">${esc(r.note)}</span>` : ''}</td><td class="small">${esc(r.role)}</td><td><span class="fin-tag ${r.status === 'Resign' ? 'wait' : 'ok'}">${esc(r.status)}</span></td><td class="num">${c.days ?? 'penuh'}</td><td class="num">${rp(r.base)}</td><td class="num">${rp(c.paid)}</td><td class="num">${rp(r.ot + r.thr + r.taxAllow)}</td><td class="num">${rp(c.jkk + c.jkm + c.kes)}</td><td class="num">${rp(c.bruto)}</td><td class="small">${esc(r.ptkp || staffOf(r.name).ptkp || '')} / ${c.cat}</td><td class="num">${c.rate === null ? 'manual' : `${(c.rate * 100).toFixed(2).replace(/\.?0+$/, '')}%`}</td><td class="num"><b>${rp(c.pph)}</b></td><td class="num">${rp(c.jht + c.jp + c.kesE)}</td><td class="num">${rp(r.deduct)}</td><td class="num"><b>${rp(c.thp)}</b></td></tr>`).join('')}
        </tbody><tfoot><tr><td>TOTAL</td><td></td><td></td><td></td><td class="num">${rp(T((x) => x.r.base))}</td><td class="num">${rp(T((x) => x.c.paid))}</td><td class="num">${rp(T((x) => x.r.ot + x.r.thr + x.r.taxAllow))}</td><td class="num">${rp(T((x) => x.c.jkk + x.c.jkm + x.c.kes))}</td><td class="num">${rp(T((x) => x.c.bruto))}</td><td></td><td></td><td class="num">${rp(T((x) => x.c.pph))}</td><td class="num">${rp(T((x) => x.c.jht + x.c.jp + x.c.kesE))}</td><td class="num">${rp(T((x) => x.r.deduct))}</td><td class="num">${rp(T((x) => x.c.thp))}</td></tr></tfoot></table></div>` : '<p class="muted">Belum ada rekap gaji bulan ini.</p>')}
      ${panel(`Rekap tahunan ${year}`, '', `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Bulan</th><th class="num">Karyawan</th><th class="num">Bruto</th><th class="num">PPh 21</th><th class="num">BPJS perusahaan</th><th class="num">Take home pay</th></tr></thead><tbody>
        ${months.filter((m) => m.slice(0, 4) === year).map((m) => { const cs = P.payroll.rows.filter((r) => r.month === m).map(calc); return `<tr class="click" data-ym="${m}"><td>${ymLabel(m)}</td><td class="num">${cs.length}</td><td class="num">${rp(sum(cs, (c) => c.bruto))}</td><td class="num">${rp(sum(cs, (c) => c.pph))}</td><td class="num">${rp(sum(cs, (c) => c.jkk + c.jkm + c.kes))}</td><td class="num">${rp(sum(cs, (c) => c.thp))}</td></tr>`; }).join('')}</tbody></table></div>`)}`;
  }
  function staffList() {
    $$('.fin-pop').forEach((x) => x.remove());
    const el = document.createElement('div'); el.className = 'fin-pop';
    const S = P.payroll.staff || (P.payroll.staff = []);
    el.innerHTML = `<div class="fin-card wide"><header><h2>Master karyawan</h2><button type="button" class="btn sm" data-x>✕</button></header>
      <div class="table-wrap"><table class="data fin-t"><thead><tr><th>Nama</th><th>Jabatan</th><th>PTKP</th><th>WNA</th><th>Pajak</th><th>Status</th></tr></thead><tbody>
      ${S.map((s) => `<tr class="click" data-st="${s.id}"><td>${esc(s.name)}</td><td>${esc(s.role)}</td><td>${esc(s.ptkp)}</td><td>${esc(s.wna)}</td><td>${esc(s.tax)}</td><td>${esc(s.status)}</td></tr>`).join('')}</tbody></table></div>
      <footer><span style="flex:1"></span><button type="button" class="btn primary" data-new>+ Karyawan</button></footer></div>`;
    document.body.appendChild(el);
    const edit = (s) => form('Karyawan', STAFF_F, s, (o) => { if (!o.name) return 'Nama wajib diisi'; const i = S.findIndex((x) => x.id === o.id); if (i >= 0) S[i] = o; else S.push({ ...o, id: uid() }); save('payroll'); return ''; },
      S.some((x) => x.id === s.id) ? () => { S.splice(S.findIndex((x) => x.id === s.id), 1); save('payroll'); } : null);
    el.addEventListener('click', (e) => { if (e.target === el || e.target.matches('[data-x]')) el.remove(); const tr = e.target.closest('[data-st]'); if (tr) edit(S.find((s) => s.id === tr.dataset.st)); if (e.target.matches('[data-new]')) edit({ ptkp: 'TK0', wna: 'T', tax: 'PPh 21 TER', status: 'Aktif' }); });
  }

  // ---------- Ringkasan ----------
  function bars(series, labels, fmt) {
    const W = 900, H = 210, base = 176, top = 20, n = labels.length, max = Math.max(1, ...series.flatMap((s) => s.v.map(Math.abs)));
    const step = (W - 20) / n, bw = Math.min(26, (step * 0.7) / series.length), y = (v) => base - (Math.abs(v) / max) * (base - top);
    return `<svg viewBox="0 0 ${W} ${H}" class="fin-chart" role="img"><line x1="0" x2="${W}" y1="${base}" y2="${base}" class="ct-axis"/>
      ${labels.map((l, i) => { const cx = 10 + step * i + step / 2, x0 = cx - (bw * series.length) / 2;
        const tip = `${l}: ${series.map((s) => `${s.name} ${fmt(s.v[i])}`).join(' · ')}`;
        return `<g>${series.map((s, k) => `<rect x="${(x0 + bw * k).toFixed(1)}" y="${y(s.v[i]).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${(base - y(s.v[i])).toFixed(1)}" rx="3" class="${s.cls}"/>`).join('')}
          <text x="${cx}" y="${H - 12}" text-anchor="middle" class="pp-m">${l}</text><rect x="${(10 + step * i).toFixed(1)}" y="0" width="${step.toFixed(1)}" height="${H}" class="ct-hit" data-tip="${esc(tip)}"><title>${esc(tip)}</title></rect></g>`; }).join('')}</svg>
      <p class="muted small">${series.map((s) => `<span class="fin-key ${s.cls}"></span> ${s.name}`).join(' &nbsp; ')}</p>`;
  }
  function tabSum() {
    const ym = st.ym, S = cashSummary(ym, st.day), y = ym.slice(0, 4), mi = +ym.slice(5) - 1;
    const IS = LK().is || [], find = (re) => IS.find((r) => re.test(r.name));
    const rev = find(/^I\. PENDAPATAN/i), net = [...IS].reverse().find((r) => /LABA|RUGI/i.test(r.name) && /BERSIH|SETELAH/i.test(r.name)) || IS.at(-1);
    const pph = sum(P.pph.rows.filter((r) => r.month === ym), (r) => r.pph), pay = P.payroll.rows.filter((r) => r.month === ym).map(calc);
    const ppnIn = sum(P.ppn.rows.filter((r) => r.month === ym && r.kind === 'Masukan'), (r) => r.ppn);
    const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= today().slice(0, 7));
    const per = months.map((m) => { const s = cashSummary(m); return { m, in: sum(s, (x) => x.in), out: sum(s, (x) => x.out), close: sum(s, (x) => x.close) }; });
    const lastCash = P.cash.rows.reduce((a, r) => (r.date > a ? r.date : a), ''), lastJ = P.journal.rows.reduce((a, r) => (r.date > a ? r.date : a), '');
    const unj = P.cash.rows.filter((r) => r.date.slice(0, 7) === ym).length, jn = entries(ym).length;
    const pphOpen = P.pph.rows.filter((r) => r.status !== 'Lapor').length;
    const payMonths = new Set(P.payroll.rows.map((r) => r.month));
    const lkMonth = (rev?.v || []).reduce((a, v, i) => (v ? i : a), -1);
    const todo = [
      [lastCash >= today() || lastCash >= B.addDays(today(), -1), 'Input kas harian (Daily Report)', `transaksi terakhir ${dLabel(lastCash) || '–'}`, 'cash'],
      [lastJ >= B.addDays(today(), -3), 'Jurnal transaksi kas & bank', `jurnal terakhir ${dLabel(lastJ) || '–'} · bulan ini ${jn} jurnal dari ${unj} transaksi kas`, 'journal'],
      [pphOpen === 0, 'Bukti potong PPh Unifikasi', pphOpen ? `${pphOpen} belum ada no. bupot` : 'semua sudah lapor', 'pph'],
      [P.ppn.rows.some((r) => r.month === addMonth(today().slice(0, 7), -1)), 'Rekap PPN bulan lalu', `masa ${ymLabel(addMonth(today().slice(0, 7), -1))}`, 'ppn'],
      [payMonths.has(addMonth(today().slice(0, 7), -1)), 'Rekap gaji & PPh 21 bulan lalu', `masa ${ymLabel(addMonth(today().slice(0, 7), -1))}`, 'pay'],
      [lkMonth >= new Date().getMonth() - 1, 'Laporan keuangan bulanan', `terisi sampai ${lkMonth >= 0 ? MONL[lkMonth] : '–'} ${y}`, 'lk'],
    ];
    return `<div class="kpis">${S.map((b) => kpi(esc(b.name), rpS(b.close), `masuk ${rpS(b.in)} · keluar ${rpS(b.out)}`)).join('')}${kpi('Total kas & bank', rpS(sum(S, (b) => b.close)), `akhir ${perLabel()}`, 'hero')}</div>
      <div class="kpis fin-k2">${kpi('Pendapatan (LK)', rev?.v[mi] ? rpS(rev.v[mi]) : '<span class="muted">belum ada</span>', ymLabel(ym))}${kpi(esc(net ? 'Laba (rugi) bersih' : 'Laba bersih'), net?.v[mi] ? rpS(net.v[mi]) : '<span class="muted">belum ada</span>', 'dari laporan keuangan')}${kpi('Pajak dipotong', rpS(pph + sum(pay, (c) => c.pph)), `PPh Unifikasi ${rpS(pph)} · PPh 21 ${rpS(sum(pay, (c) => c.pph))}`)}${kpi('Gaji (THP)', rpS(sum(pay, (c) => c.thp)), `PPN masukan ${rpS(ppnIn)}`)}</div>
      <div class="fin-2">${panel('Tugas Finance', `<span class="muted small">${todo.filter((t) => t[0]).length}/${todo.length} beres</span>`, `<ul class="fin-todo">${todo.map(([ok, t, s, tab]) => `<li class="${ok ? 'ok' : ''}" data-go="${tab}"><i>${ok ? '✓' : '!'}</i><div><b>${t}</b><span class="muted small">${esc(s)}</span></div></li>`).join('')}</ul>`)}
        ${panel(`Saldo kas akhir bulan ${y}`, '', bars([{ name: 'Saldo akhir', cls: 'fk-bal', v: per.map((x) => x.close) }], per.map((x) => MON[+x.m.slice(5) - 1]), rpS))}</div>
      ${panel(`Kas masuk & keluar ${y}`, '', bars([{ name: 'Masuk', cls: 'fk-in', v: per.map((x) => x.in) }, { name: 'Keluar', cls: 'fk-out', v: per.map((x) => x.out) }], per.map((x) => MON[+x.m.slice(5) - 1]), rpS))}
      ${rev ? panel(`Pendapatan vs laba ${y} (laporan keuangan)`, '', bars([{ name: 'Pendapatan', cls: 'fk-in', v: rev.v.slice(0, months.length) }, { name: 'Laba (rugi) bersih', cls: 'fk-bal', v: (net?.v || []).slice(0, months.length) }], months.map((m) => MON[+m.slice(5) - 1]), rpS)) : ''}`;
  }

  // ---------- Daily task Finance (kv fin2_tasks: list = tasks, rows = one record per date) ----------
  const TASKS0 = [
    ['hana', 'Cek mutasi & saldo Bank Hana, input ke Kas harian'], ['bca', 'Cek mutasi & saldo Bank BCA, input ke Kas harian'],
    ['cashbox', 'Catat pengeluaran cash box / petty cash'], ['voucher', 'Arsipkan bukti transaksi & nomor voucher'],
    ['journal', 'Jurnal semua transaksi kas & bank hari ini'], ['recon', 'Rekonsiliasi: saldo web = saldo rekening koran'],
    ['mp', 'Cek pencairan Shopee / TikTok / Tokopedia masuk ke bank'], ['tax', 'Invoice vendor baru: catat PPh 23 / 4(2) dan faktur PPN masukan'],
    ['report', 'Kirim Daily Report Finance (PDF) ke atasan'],
  ];
  const taskList = () => (P.tasks.list && P.tasks.list.length ? P.tasks.list : TASKS0.map(([id, label]) => ({ id, label })));
  const taskDay = () => st.day || (st.ym === today().slice(0, 7) ? today() : eom(st.ym));
  const taskRec = (d) => (P.tasks.rows || []).find((r) => r.date === d) || { date: d, done: [], note: {}, rec: {} };
  // what the data already says about each task on that date
  function taskHint(id, d) {
    const cash = P.cash.rows.filter((r) => r.date === d), n = (a) => cash.filter((r) => r.acc === a).length;
    if (id === 'hana' || id === 'bca') return `${n(id)} transaksi tercatat`;
    if (id === 'cashbox') return `${n('cash')} transaksi tercatat`;
    if (id === 'voucher') { const no = cash.filter((r) => r.out && !r.voucher && !/charge|adm|fee/i.test(r.desc)).length; return no ? `${no} pengeluaran belum ada voucher` : 'semua ada voucher'; }
    if (id === 'journal') return `${entries(d.slice(0, 7), d).length} jurnal · ${cash.length} transaksi kas`;
    if (id === 'mp') return `${cash.filter((r) => r.in && /shopee|tokopedia|tiktok|airpay/i.test(r.desc)).length} pencairan tercatat`;
    if (id === 'tax') return `${P.pph.rows.filter((r) => r.date === d || r.paid === d).length} PPh · ${P.ppn.rows.filter((r) => r.date === d).length} faktur PPN`;
    return '';
  }
  function tabTask() {
    const d = taskDay(), rec = taskRec(d), L = taskList(), S = cashSummary(d.slice(0, 7), d);
    const close = Object.fromEntries(banks().map((b) => [b.id, opening(b.id, d) + sum(P.cash.rows.filter((r) => r.acc === b.id && r.date === d), (r) => r.in - r.out)]));
    const done = L.filter((t) => rec.done.includes(t.id)).length;
    return `<div class="kpis">${kpi('Tugas selesai', `${done}/${L.length}`, dLabel(d), done === L.length ? 'hero' : '')}${S.map((b) => kpi(esc(b.name), rpS(b.close), `masuk ${rpS(b.in)} · keluar ${rpS(b.out)}`)).join('')}</div>
      <div class="fin-2">${panel(`Daily task ${dLabel(d)}`, `<span class="muted small">${rec.by ? `diisi ${esc(rec.by)}` : 'centang yang sudah dikerjakan'}</span><button class="btn sm" id="finTaskList" type="button">Atur daftar</button>`,
        `<ul class="fin-todo fin-task">${L.map((t) => { const ok = rec.done.includes(t.id), h = taskHint(t.id, d);
          return `<li class="${ok ? 'ok' : ''}"><label><input type="checkbox" data-task="${esc(t.id)}"${ok ? ' checked' : ''}><i>${ok ? '✓' : ''}</i></label><div><b>${esc(t.label)}</b>${h ? `<span class="muted small">${esc(h)}</span>` : ''}
            <input class="fin-tnote" data-tnote="${esc(t.id)}" placeholder="catatan…" value="${esc(rec.note?.[t.id] || '')}"></div></li>`; }).join('')}</ul>
        <p style="margin:12px 0 0;text-align:right"><button class="btn primary" id="finTaskSave" type="button">Simpan daily task</button></p>`)}
      ${panel('Rekonsiliasi saldo', '<span class="muted small">isi saldo dari rekening koran / internet banking</span>', `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Rekening</th><th class="num">Saldo di web</th><th class="num">Saldo bank</th><th class="num">Selisih</th></tr></thead><tbody>
        ${banks().map((b) => { const bank = rec.rec?.[b.id]; const diff = bank === undefined || bank === '' ? null : Number(bank) - close[b.id];
          return `<tr><td><b>${esc(b.name)}</b></td><td class="num">${rp(close[b.id])}</td><td class="num"><input class="fin-rec" type="number" step="any" data-rec="${b.id}" value="${bank ?? ''}" placeholder="–"></td><td class="num ${diff ? 'neg' : 'pos'}">${diff === null ? '–' : diff ? rp(diff) : '✓ cocok'}</td></tr>`; }).join('')}</tbody></table></div>`)}</div>`;
  }
  function saveTask() {
    const v = $('#view-fin'), d = taskDay(), rows = P.tasks.rows || (P.tasks.rows = []);
    const rec = { id: d, date: d, done: $$('[data-task]', v).filter((x) => x.checked).map((x) => x.dataset.task),
      note: Object.fromEntries($$('[data-tnote]', v).filter((x) => x.value.trim()).map((x) => [x.dataset.tnote, x.value.trim()])),
      rec: Object.fromEntries($$('[data-rec]', v).filter((x) => x.value !== '').map((x) => [x.dataset.rec, Number(x.value)])), by: window.A.me?.user?.name || '' };
    const i = rows.findIndex((r) => r.date === d); if (i >= 0) rows[i] = rec; else rows.push(rec);
    save('tasks');
  }

  // ---------- PDF (shared A4 template, public/pdf-report.js) ----------
  function cashHtml(S, per) {
    const R = window.PdfReport, E = R.esc, M = (n) => R.rp(n);
    const tot = (k) => sum(S, (x) => x[k]);
    let out = R.h2('A. Cash Summary', E(per)) + R.table([['Rekening'], ['Saldo awal', 1], ['Masuk', 1], ['Keluar', 1], ['Saldo akhir', 1]],
      S.map((b) => [`<b>${E(b.name)}</b> ${E(b.no || '')}`, M(b.open), M(b.in), M(b.out), `<b>${M(b.close)}</b>`]), ['Total IDR', M(tot('open')), M(tot('in')), M(tot('out')), M(tot('close'))]);
    out += R.h2('B. Cash In / Out Details');
    S.forEach((b) => { let run = b.open; const rows = [...b.rows].sort((x, y) => x.date.localeCompare(y.date)).map((r) => [dLabel(r.date), E(r.desc) + (r.note ? `<br><small>${E(r.note)}</small>` : ''), r.in ? M(r.in) : '', r.out ? M(r.out) : '', M((run += r.in - r.out)), E(r.voucher)]);
      if (rows.length) out += `<h3 style="margin:10px 0 4px;font-size:11px">${E(b.name)}</h3>` + R.table([['Tanggal'], ['Keterangan'], ['Masuk', 1], ['Keluar', 1], ['Saldo', 1], ['Voucher']], rows, ['', 'Total', M(b.in), M(b.out), M(b.close), '']); });
    return out;
  }
  function pdf() {
    const R = window.PdfReport; if (!R) return toast('Template PDF belum termuat');
    const E = R.esc, M = (n) => R.rp(n), per = perLabel(), meta = [['Perusahaan', 'PT GTS Ballop Indonesia'], ['Periode', E(per)]];
    const cashPart = () => cashHtml(cashSummary(st.ym, st.day), per);
    const taskPart = () => {
      const d = taskDay(), rec = taskRec(d);
      return R.h2('Daily task Finance', dLabel(d)) + R.table([['Status'], ['Tugas'], ['Data'], ['Catatan']], taskList().map((t) => [rec.done.includes(t.id) ? '<b style="color:#0f7b3f">✓ Selesai</b>' : '<span style="color:#b45309">Belum</span>', E(t.label), E(taskHint(t.id, d)), E(rec.note?.[t.id] || '')]))
        + (Object.keys(rec.rec || {}).length ? R.table([['Rekening'], ['Saldo web', 1], ['Saldo bank', 1], ['Selisih', 1]], banks().filter((b) => rec.rec[b.id] !== undefined).map((b) => { const w = opening(b.id, d) + sum(P.cash.rows.filter((r) => r.acc === b.id && r.date === d), (r) => r.in - r.out); return [E(b.name), M(w), M(rec.rec[b.id]), rec.rec[b.id] - w ? M(rec.rec[b.id] - w) : '✓ cocok']; })) : '');
    };
    let title = 'Finance Daily Report', body = '';
    if (st.tab === 'sum' || st.tab === 'cash' || st.tab === 'task') {
      const S = cashSummary(st.ym, st.day);
      body = R.tiles([...S.map((b) => R.tile(E(b.name), M(b.close), `in ${R.num(b.in)} · out ${R.num(b.out)}`)), R.tile('Total kas & bank', M(sum(S, (b) => b.close)), E(per), true)], S.length + 1) + cashPart();
      if (st.tab === 'task' || st.day) body += taskPart();
      if (st.tab === 'sum') { const J = entries(st.ym, st.day); body += R.h2('Ringkasan lain', E(per)) + R.table([['Item'], ['Nilai', 1]], [['Jurnal dibuat', R.num(J.length)], ['PPh Unifikasi dipotong', M(sum(pphRows(), (r) => r.pph))], ['PPN masukan', M(sum(ppnRows().filter((r) => r.kind === 'Masukan'), (r) => r.ppn))]]); }
    } else if (st.tab === 'journal') {
      title = 'Jurnal Umum';
      const J = entries(st.ym, st.day), all = J.flat();
      body = R.table([['Tanggal'], ['No'], ['Keterangan'], ['Akun'], ['Debit', 1], ['Kredit', 1]], J.flatMap((ls) => ls.map((l, i) => [i ? '' : dLabel(l.date), i ? '' : E(l.no), i ? '' : E(l.desc), `${E(l.acc)} · ${E(l.name || accName(l.acc))}`, l.dr ? M(l.dr) : '', l.cr ? M(l.cr) : ''])), ['', '', 'Total', '', M(sum(all, (l) => l.dr)), M(sum(all, (l) => l.cr))]);
    } else if (st.tab === 'lk') {
      title = 'Laporan Keuangan'; const L = LK(), n = Math.max(1, +st.ym.slice(5)), cols = [['Akun'], ...MON.slice(0, n).map((m) => [m, 1])];
      const t = (rows) => R.table(cols, rows.map((r) => [isHead(r) ? `<b>${E(r.name)}</b>` : E(r.name), ...r.v.slice(0, n).map((v) => (v ? R.num(v) : '–'))]));
      body = R.h2('Laba rugi') + t(L.is || []) + R.h2('Neraca') + t(L.bs || []);
    } else if (st.tab === 'pph') {
      title = 'Rekap PPh Unifikasi'; const rows = pphRows();
      body = ['PPh 23', 'Pasal 4 ayat 2'].map((k) => { const l = rows.filter((r) => r.kind === k); return R.h2(k) + R.table([['Tanggal'], ['Vendor'], ['NPWP'], ['Kode'], ['DPP', 1], ['PPh', 1], ['No. bupot']], l.map((r) => [dLabel(r.date), E(r.vendor) + (r.desc ? `<br><small>${E(r.desc)}</small>` : ''), E(r.npwp), E(r.kode), M(r.dpp), M(r.pph), E(r.bupot)]), ['', 'Total', '', '', M(sum(l, (r) => r.dpp)), M(sum(l, (r) => r.pph)), '']); }).join('');
    } else if (st.tab === 'ppn') {
      title = 'Rekap PPN'; const rows = ppnRows();
      body = PPN_KINDS.map((k) => { const l = rows.filter((r) => r.kind === k); return l.length ? R.h2(`Faktur pajak ${k.toLowerCase()}`) + R.table([['Nama'], ['No. invoice'], ['Tanggal'], ['No. faktur'], ['DPP', 1], ['DPP nilai lain', 1], ['PPN', 1]], l.map((r) => [E(r.name), E(r.invoice), dLabel(r.date), E(r.faktur), M(r.dpp), M(r.dppLain), M(r.ppn)]), ['Total', '', '', '', M(sum(l, (r) => r.dpp)), M(sum(l, (r) => r.dppLain)), M(sum(l, (r) => r.ppn))]) : ''; }).join('') || '<p>Tidak ada faktur.</p>';
    } else if (st.tab === 'pay') {
      title = 'Rekap Gaji & PPh 21'; meta[1] = ['Periode', E(ymLabel(st.ym))];
      const rows = P.payroll.rows.filter((r) => r.month === st.ym).map((r) => ({ r, c: calc(r) })), T = (f) => M(sum(rows, f));
      body = R.table([['Nama'], ['Jabatan'], ['Dibayar', 1], ['Bruto', 1], ['PPh 21', 1], ['BPJS kary.', 1], ['Potongan', 1], ['THP', 1]], rows.map(({ r, c }) => [`<b>${E(r.name)}</b>`, E(r.role), M(c.paid + r.ot + r.thr), M(c.bruto), M(c.pph), M(c.jht + c.jp + c.kesE), M(r.deduct), `<b>${M(c.thp)}</b>`]),
        ['TOTAL', '', T((x) => x.c.paid + x.r.ot + x.r.thr), T((x) => x.c.bruto), T((x) => x.c.pph), T((x) => x.c.jht + x.c.jp + x.c.kesE), T((x) => x.r.deduct), T((x) => x.c.thp)]);
    }
    R.open({ title, period: st.tab === 'pay' ? ymLabel(st.ym) : per, meta, body, sign: ['Dibuat oleh (Finance)', 'Diperiksa', 'Disetujui'], note: 'Sumber: Dashboard Finance BALLOP', fileName: `Finance ${title} ${st.tab === 'pay' ? st.ym : perKey()}` });
  }

  // ---------- send the daily report to the chat (/reporting) ----------
  async function sendChat() {
    const v = $('#view-fin'), d = taskDay(), rec = taskRec(d), ticked = $$('[data-task]', v).filter((x) => x.checked).map((x) => x.dataset.task);
    const typed = $$('[data-tnote]', v).some((x) => x.value.trim() !== (rec.note?.[x.dataset.tnote] || '')) || $$('[data-rec]', v).some((x) => x.value !== String(rec.rec?.[x.dataset.rec] ?? ''));
    if (typed || ticked.sort().join() !== [...rec.done].sort().join()) { toast('Simpan daily task dulu sebelum dikirim', true); return; }
    const day = st.day, R = window.PdfReport;
    let report, S;
    st.day = d; // the report is about this one date
    try { report = R.capture(pdf); S = cashSummary(d.slice(0, 7), d); } finally { st.day = day; }
    if (!report) return;
    const L = taskList().filter((t) => t.id !== 'report'), row = (t, i) => `${i + 1}. ${t.label}${rec.note?.[t.id] ? ` (${rec.note[t.id]})` : ''}`; // `report` is this message
    const ok = L.filter((t) => rec.done.includes(t.id)), no = L.filter((t) => !rec.done.includes(t.id));
    const text = [`*Daily report Finance · ${dLabel(d)}*`, `Dibuat oleh: ${(rec.by === 'Owner' ? 'Admin' : rec.by) || window.A.me?.user?.name || '–'}`, '', '*Kas & bank*', ...S.map((b) => `${b.name}: ${R.rp(b.close)} (masuk ${R.rp(b.in)}, keluar ${R.rp(b.out)})`), `Total: ${R.rp(sum(S, (b) => b.close))}`,
      ...(ok.length ? ['', `*Tugas selesai (${ok.length} dari ${L.length})*`, ...ok.map(row)] : []), ...(no.length ? ['', '*Belum dikerjakan*', ...no.map(row)] : [])].join('\n');
    await window.ChatShare.open({ board: 'dailytask_fin', text, report, onSent: () => {
      const box = $('[data-task="report"]', $('#view-fin'));
      if (st.tab === 'task' && taskDay() === d && box && !box.checked) { box.checked = true; saveTask(); }
    } });
  }

  // cash and tasks of any period, for the report pop-up of /reporting (admin-report.js); call load() first
  function spanReport(from, to, by) {
    const R = window.PdfReport, E = R.esc, M = (n) => R.rp(n), S = cashSummary('', from, to), one = from === to, per = one ? dLabel(from) : `${dLabel(from)} – ${dLabel(to)}`;
    const days = (P.tasks.rows || []).filter((r) => r.date >= from && r.date <= to), L = taskList().map((t) => ({ label: t.label, id: t.id, done: days.filter((d) => d.done.includes(t.id)).length, notes: days.filter((d) => d.note?.[t.id]).map((d) => (one ? '' : `${dLabel(d.date)}: `) + d.note[t.id]) }));
    const body = R.tiles([...S.map((b) => R.tile(E(b.name), M(b.close), `in ${R.num(b.in)} · out ${R.num(b.out)}`)), R.tile('Total kas & bank', M(sum(S, (b) => b.close)), E(per), true)], S.length + 1) + cashHtml(S, per)
      + R.h2('Daily task Finance', `${days.length} hari terisi`) + R.table([['Tugas'], ['Selesai', 1], ['Catatan']], L.map((t) => [E(t.label), `${t.done} dari ${days.length} hari`, t.notes.map(E).join('<br>')]));
    R.open({ title: 'Finance Report', period: per, meta: [['Perusahaan', 'PT GTS Ballop Indonesia'], ['Periode', E(per)], ['Dibuat oleh', E(by)]], body, sign: ['Dibuat oleh (Finance)', 'Diperiksa', 'Disetujui'], note: 'Sumber: Dashboard Finance BALLOP' });
    return { cash: S.map((b) => ({ name: b.name, in: b.in, out: b.out, close: b.close })), tasks: L, days: days.length, last: P.cash.rows.reduce((a, r) => (r.date > a ? r.date : a), '') };
  }

  // ---------- page ----------
  const monthsOf = { sum: () => P.cash.rows.map((r) => r.date.slice(0, 7)), cash: () => P.cash.rows.map((r) => r.date.slice(0, 7)), journal: () => P.journal.rows.map((r) => r.date.slice(0, 7)),
    lk: () => [], task: () => P.cash.rows.map((r) => r.date.slice(0, 7)), pph: () => P.pph.rows.map((r) => r.month), ppn: () => P.ppn.rows.map((r) => r.month), pay: () => P.payroll.rows.map((r) => r.month) };
  function draw() {
    const v = $('#view-fin'); if (!v || !P) return;
    const body = { sum: tabSum, task: tabTask, cash: tabCash, journal: tabJournal, lk: tabLk, pph: tabPph, ppn: tabPpn, pay: tabPay }[st.tab]();
    const upd = (p) => (P[p]?.at ? `${p}: ${new Date(P[p].at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} (${esc(P[p].by || '')})` : '');
    const part = { sum: 'cash', task: 'tasks', cash: 'cash', journal: 'journal', lk: 'lk', pph: 'pph', ppn: 'ppn', pay: 'payroll' }[st.tab];
    v.innerHTML = `<header class="bar"><div><h1>Finance</h1><p class="muted small">PT GTS Ballop Indonesia · update terakhir ${upd(part) || '–'}</p></div><div class="fin-head">${st.tab === 'lk' ? '' : monthSel(monthsOf[st.tab]())}${['lk', 'pay'].includes(st.tab) ? '' : `<input type="date" id="finDay" aria-label="Tanggal" value="${st.day}" min="${st.ym}-01" max="${eom(st.ym)}">${st.day ? '<button class="btn sm" id="finDayX" type="button" title="Semua tanggal">✕ Semua tanggal</button>' : ''}`}
      <button class="btn sm${st.tab === 'task' ? ' primary' : ''}" id="finTask" type="button">✓ Daily task</button><button class="btn sm btn-export" id="finPdf" type="button">PDF</button><button class="btn sm" id="finChat" type="button">Kirim daily report</button></div></header>
      <nav class="fin-tabs">${TABS.map(([k, l]) => `<button type="button" data-tab="${k}" class="${st.tab === k ? 'on' : ''}">${l}</button>`).join('')}</nav>${body}`;
    bind(v);
  }
  function bind(v) {
    const on = (sel, ev, fn) => $(sel, v)?.addEventListener(ev, fn);
    $$('[data-tab]', v).forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.tab; st.q = ''; draw(); }));
    $$('[data-go]', v).forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.go; draw(); }));
    on('#finYm', 'change', (e) => { st.ym = e.target.value; if (st.day && st.day.slice(0, 7) !== st.ym) st.day = ''; draw(); });
    on('#finDay', 'change', (e) => { st.day = e.target.value; if (st.day) st.ym = st.day.slice(0, 7); draw(); });
    on('#finDayX', 'click', () => { st.day = ''; draw(); });
    on('#finTask', 'click', () => { st.tab = 'task'; if (!st.day && st.ym === today().slice(0, 7)) st.day = today(); draw(); });
    on('#finPdf', 'click', pdf);
    // always in the header: from another tab it opens today's daily task first, so what is sent is what is on screen
    on('#finChat', 'click', () => {
      if (st.tab !== 'task') { st.tab = 'task'; if (st.ym !== today().slice(0, 7)) st.ym = today().slice(0, 7); st.day = today(); draw(); }
      sendChat().catch((e) => toast(e.message, true));
    });
    if (st.tab === 'task') {
      on('#finTaskSave', 'click', saveTask);
      $$('[data-task]', v).forEach((x) => x.addEventListener('change', () => { x.closest('li').classList.toggle('ok', x.checked); x.nextElementSibling.textContent = x.checked ? '✓' : ''; }));
      on('#finTaskList', 'click', () => form('Daftar daily task', [['list', 'Satu tugas per baris', 'area']], { list: taskList().map((t) => t.label).join('\n') }, (o) => {
        const lines = o.list.split('\n').map((x) => x.trim()).filter(Boolean); if (!lines.length) return 'Minimal 1 tugas';
        const old = taskList(); P.tasks.list = lines.map((label) => ({ id: (old.find((t) => t.label === label) || {}).id || uid(), label })); save('tasks'); return '';
      }));
    }
    on('#finAcc', 'change', (e) => { st.acc = e.target.value; draw(); });
    let t; on('#finQ', 'input', (e) => { clearTimeout(t); t = setTimeout(() => { st.q = e.target.value; draw(); const q = $('#finQ'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }, 300); });
    $$('[data-jv]', v).forEach((b) => b.addEventListener('click', () => { st.jview = b.dataset.jv; draw(); }));
    $$('[data-lk]', v).forEach((b) => b.addEventListener('click', () => { st.lk = b.dataset.lk; draw(); }));
    $$('[data-ym]', v).forEach((b) => b.addEventListener('click', () => { st.ym = b.dataset.ym; draw(); }));
    const defDate = () => st.day || (today().slice(0, 7) === st.ym ? today() : `${st.ym}-01`);
    if (st.tab === 'cash') {
      on('#finAdd', 'click', () => editRow('cash', 'Transaksi kas', CASH_F(), { date: defDate(), acc: st.acc === 'all' ? 'hana' : st.acc, in: 0, out: 0 }, cashCheck));
      $$('[data-cash]', v).forEach((tr) => tr.addEventListener('click', () => editRow('cash', 'Transaksi kas', CASH_F(), P.cash.rows.find((r) => r.id === tr.dataset.cash), cashCheck)));
      on('#finCsv', 'click', () => csv(`kas-${perKey()}`, ['Tanggal', 'Rekening', 'Masuk', 'Keluar', 'Keterangan', 'Voucher', 'Catatan'], P.cash.rows.filter((r) => inP(r.date)).map((r) => [r.date, bankName(r.acc), r.in, r.out, r.desc, r.voucher, r.note])));
    }
    if (st.tab === 'journal') {
      on('#finAddJ', 'click', () => entryForm(null));
      $$('[data-je]', v).forEach((tr) => tr.addEventListener('click', () => entryForm(entries(st.ym, st.day).find((ls) => `${ls[0].date.slice(0, 7)}|${ls[0].no}` === tr.dataset.je))));
      const accF = [['code', 'Kode akun', 'text'], ['name', 'Nama akun', 'text']];
      const accEdit = (a) => form('Akun', accF, a, (o) => {
        if (!/^\d{3,10}$/.test(o.code) || !o.name) return 'Kode (angka) dan nama wajib diisi';
        const L = P.coa.rows, i = L.findIndex((x) => x.code === a.code);
        if (L.some((x) => x.code === o.code && x !== L[i])) return 'Kode sudah ada';
        if (i >= 0 && a.code !== o.code && P.journal.rows.some((r) => r.acc === a.code)) return 'Kode sudah dipakai di jurnal, tidak bisa diubah';
        if (i >= 0) L[i] = o; else L.push(o); save('coa'); return '';
      }, a.code && !P.journal.rows.some((r) => r.acc === a.code) ? () => { P.coa.rows = P.coa.rows.filter((x) => x.code !== a.code); save('coa'); } : null);
      on('#finAddA', 'click', () => accEdit({}));
      $$('[data-acc]', v).forEach((tr) => tr.addEventListener('click', () => accEdit({ ...P.coa.rows.find((a) => a.code === tr.dataset.acc) })));
      on('#finCsv', 'click', () => (st.jview === 'tb' ? csv(`neraca-saldo-${st.ym}`, ['Akun', 'Nama', 'Saldo awal', 'Debit', 'Kredit', 'Saldo akhir'], trial(st.ym).map((x) => [x.acc, accName(x.acc), x.open, x.dr, x.cr, x.open + x.dr - x.cr]))
        : st.jview === 'coa' ? csv('daftar-akun', ['Kode', 'Nama'], coa().map((a) => [a.code, a.name]))
          : csv(`jurnal-${perKey()}`, ['Tanggal', 'No', 'Keterangan', 'Akun', 'Nama akun', 'Debit', 'Kredit', 'Kelompok'], entries(st.ym, st.day).flat().map((l) => [l.date, l.no, l.desc, l.acc, l.name, l.dr, l.cr, l.sec]))));
    }
    if (st.tab === 'lk') {
      $$('[data-cell]', v).forEach((td) => td.addEventListener('click', () => {
        const [k, i, m] = td.dataset.cell.split('|'), row = LK()[k][+i];
        const val = prompt(`${row.name} · ${MONL[+m]} (Rp)`, row.v[+m] || 0);
        if (val === null) return;
        const n = Number(String(val).replace(/[^\d.-]/g, '')); if (!Number.isFinite(n)) return toast('Angka tidak valid');
        row.v[+m] = n; save('lk');
      }));
      const FA_F = [['group', 'Kelompok', 'text', ['INVENTARIS KANTOR', 'KENDARAAN', 'BANGUNAN']], ['name', 'Jenis aktiva', 'text'], ['date', 'Tanggal perolehan', 'date'], ['qty', 'Qty', 'num'], ['unit', 'Satuan', 'text'], ['cost', 'Harga perolehan (Rp)', 'num'], ['life', 'Umur (tahun)', 'num'], ['rate', 'Tarif penyusutan', 'num']];
      const faEdit = (a) => { const L = LK().fa || (LK().fa = []), i = L.findIndex((x) => x.id === a.id);
        form('Aktiva tetap', FA_F, a, (o) => { if (!o.name || !o.date || !o.cost || !o.life) return 'Nama, tanggal, harga, dan umur wajib diisi'; if (i >= 0) L[i] = o; else L.push({ ...o, id: uid() }); save('lk'); return ''; }, i >= 0 ? () => { L.splice(i, 1); save('lk'); } : null); };
      on('#finAddFa', 'click', () => faEdit({ group: 'INVENTARIS KANTOR', qty: 1, unit: 'Unit', life: 4, rate: 0.25 }));
      $$('[data-fa]', v).forEach((tr) => tr.addEventListener('click', () => faEdit({ ...(LK().fa || []).find((a) => a.id === tr.dataset.fa) })));
    }
    if (st.tab === 'pph') {
      const chk = (r) => (!r.vendor ? 'Nama vendor wajib diisi' : !/^\d{4}-\d{2}$/.test(r.month) ? 'Masa pajak wajib diisi' : '');
      on('#finAdd', 'click', () => editRow('pph', 'Bukti potong PPh Unifikasi', PPH_F, { month: st.ym, kind: 'PPh 23', status: 'Belum', dpp: 0, pph: 0 }, chk));
      $$('[data-pph]', v).forEach((tr) => tr.addEventListener('click', () => editRow('pph', 'Bukti potong PPh Unifikasi', PPH_F, P.pph.rows.find((r) => r.id === tr.dataset.pph), chk)));
      on('#finCsv', 'click', () => csv(`pph-unifikasi-${st.ym}`, PPH_F.map((f) => f[1]), pphRows().map((r) => PPH_F.map(([k]) => r[k]))));
    }
    if (st.tab === 'ppn') {
      const chk = (r) => (!r.name ? 'Nama perusahaan wajib diisi' : !/^\d{4}-\d{2}$/.test(r.month) ? 'Masa pajak wajib diisi' : '');
      on('#finAdd', 'click', () => editRow('ppn', 'Faktur pajak', PPN_F, { month: st.ym, kind: 'Masukan', dpp: 0, dppLain: 0, ppn: 0 }, chk));
      $$('[data-ppn]', v).forEach((tr) => tr.addEventListener('click', () => editRow('ppn', 'Faktur pajak', PPN_F, P.ppn.rows.find((r) => r.id === tr.dataset.ppn), chk)));
      on('#finCsv', 'click', () => csv(`ppn-${st.ym}`, PPN_F.map((f) => f[1]), ppnRows().map((r) => PPN_F.map(([k]) => r[k]))));
    }
    if (st.tab === 'pay') {
      const chk = (r) => { if (!r.name) return 'Nama wajib diisi'; if (r.pphManual !== '' && !Number.isFinite(Number(r.pphManual))) return 'PPh manual harus angka'; r.pphManual = r.pphManual === '' ? '' : Number(r.pphManual); return ''; };
      on('#finAdd', 'click', () => editRow('payroll', 'Gaji karyawan', PAY_F(), { month: st.ym, status: 'Aktif', base: 0, ot: 0, allow: 0, thr: 0, taxAllow: 0, deduct: 0, tkBase: 0, kesBase: 0, bpjsCut: 'Ya', pphManual: '', ptkp: 'TK0' }, chk));
      $$('[data-pay]', v).forEach((tr) => tr.addEventListener('click', () => editRow('payroll', 'Gaji karyawan', PAY_F(), P.payroll.rows.find((r) => r.id === tr.dataset.pay), chk)));
      on('#finStaff', 'click', staffList);
      on('#finCopyPay', 'click', () => {
        const prev = [...new Set(P.payroll.rows.map((r) => r.month))].filter((m) => m < st.ym).sort().pop();
        P.payroll.rows.filter((r) => r.month === prev && r.status !== 'Resign').forEach((r) => P.payroll.rows.push({ ...r, id: uid(), month: st.ym, start: '', end: '', ot: 0, thr: 0, pphManual: '', note: '', x: undefined }));
        save('payroll');
      });
      on('#finCsv', 'click', () => csv(`gaji-${st.ym}`, ['Nama', 'Jabatan', 'Status', 'Gaji pokok', 'Dibayar', 'Lembur', 'THR', 'Bruto', 'PPh 21', 'BPJS karyawan', 'Potongan', 'THP'],
        P.payroll.rows.filter((r) => r.month === st.ym).map((r) => { const c = calc(r); return [r.name, r.role, r.status, r.base, c.paid, r.ot, r.thr, c.bruto, c.pph, c.jht + c.jp + c.kesE, r.deduct, c.thp]; })));
    }
  }
  async function render() {
    const v = $('#view-fin');
    if (!P) { v.innerHTML = '<p class="muted">Memuat data finance…</p>'; try { await load(); } catch (e) { v.innerHTML = `<p class="muted">Gagal memuat: ${esc(e.message)}</p>`; return; } }
    const last = P.cash.rows.reduce((a, r) => (r.date > a ? r.date : a), '');
    if (last && !P.cash.rows.some((r) => r.date.slice(0, 7) === st.ym) && st.ym === today().slice(0, 7) && !render.done) st.ym = last.slice(0, 7);
    render.done = true;
    draw();
  }
  window.FinDash = { spanReport, calc, load: () => load(true), show(tab, ym, day = '') { st.tab = tab; if (ym) st.ym = ym; st.day = day; draw(); }, pdf: () => pdf(), get data() { return P; } };
  B.registerView('fin', render);
})();
