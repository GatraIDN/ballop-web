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
  const st = { tab: 'sum', ym: today().slice(0, 7), day: '', q: '', acc: 'all', f: 'all', jview: 'list', lk: 'is', lkv: 'one' };
  // the selected period: the whole month, or one date when a day is picked
  const inP = (d) => !!d && d.slice(0, 7) === st.ym && (!st.day || d === st.day);
  const perLabel = () => (st.day ? dLabel(st.day) : ymLabel(st.ym));
  const perKey = () => st.day || st.ym;

  const csv = (name, head, rows) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`﻿${B.toCsv([head, ...rows])}`], { type: 'text/csv' }));
    a.download = `${name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const monthSel = (months) => {
    const list = [...new Set([...months, st.ym])].filter(Boolean).sort().reverse();
    return `<select id="finYm" aria-label="Bulan">${list.map((m) => `<option value="${m}"${m === st.ym ? ' selected' : ''}>${ymLabel(m)}</option>`).join('')}</select>`;
  };
  // ---------- saving: every change is saved by itself, one request at a time per part, and can be undone ----------
  const keyOf = (part, r) => (part === 'coa' ? r.code : r.id);
  const META = ['rev', 'at', 'by', 'rows'];
  const snap = (part, doc = P[part]) => ({ rows: new Map((doc.rows || []).map((r, i) => [keyOf(part, r), { s: JSON.stringify(r), i }])),
    extra: Object.fromEntries(Object.entries(doc).filter(([k]) => !META.includes(k)).map(([k, v]) => [k, JSON.stringify(v)])) });
  // what changed between two snapshots: rows {k, a: before, b: after, i: old place} and other keys {k, a, b}
  function diff(A, Z) {
    const rows = [], extra = [];
    A.rows.forEach((x, k) => { const y = Z.rows.get(k); if (!y || y.s !== x.s) rows.push({ k, a: x.s, b: y?.s, i: x.i }); });
    Z.rows.forEach((y, k) => { if (!A.rows.has(k)) rows.push({ k, b: y.s, i: y.i }); });
    new Set([...Object.keys(A.extra), ...Object.keys(Z.extra)]).forEach((k) => { if (A.extra[k] !== Z.extra[k]) extra.push({ k, a: A.extra[k], b: Z.extra[k] }); });
    return { rows, extra };
  }
  function put(part, doc, list) {
    const removed = list.filter((x) => !x.to).map((x) => x.k);
    if (removed.length) { const s = new Set(removed); doc.rows = doc.rows.filter((r) => !s.has(keyOf(part, r))); }
    list.filter((x) => x.to).sort((x, y) => x.i - y.i).forEach((x) => {
      const at = doc.rows.findIndex((r) => keyOf(part, r) === x.k), row = JSON.parse(x.to);
      if (at >= 0) doc.rows[at] = row; else doc.rows.splice(Math.min(x.i, doc.rows.length), 0, row);
    });
  }
  let seen = {}, srv = {}, undo = [], busy = {}, again = {}, failed = '', savedAt = '';
  const remember = () => { seen = {}; srv = {}; undo = []; failed = ''; Object.keys(P).forEach((p) => { P[p].rows ||= []; if (p === 'lk') addYears(P.lk); seen[p] = snap(p); srv[p] = seen[p]; }); };
  async function load(force) {
    if (P && !force) return P;
    if (!loading) loading = api('/api/fin').then((r) => { P = r.parts; remember(); return P; }).finally(() => { loading = null; });
    return loading;
  }
  function save(part) {
    const now = snap(part), d = diff(seen[part], now);
    if (d.rows.length || d.extra.length) { undo.push({ part, d }); if (undo.length > 50) undo.shift(); seen[part] = now; flush(part); }
    draw();
  }
  function undoLast() {
    const u = undo.pop(); if (!u) return;
    const doc = P[u.part];
    put(u.part, doc, u.d.rows.map((x) => ({ k: x.k, to: x.a, i: x.i })));
    u.d.extra.forEach((x) => { if (x.a === undefined) delete doc[x.k]; else doc[x.k] = JSON.parse(x.a); });
    seen[u.part] = snap(u.part); draw(); flush(u.part); toast('Perubahan terakhir dibatalkan');
  }
  // somebody else saved first: take their version and put only our own changes on top of it
  async function merge(part) {
    const fresh = (await api('/api/fin')).parts[part]; if (part === 'lk') addYears(fresh);
    const theirs = snap(part, fresh), mine = diff(srv[part], snap(part)), lost = [];
    if (part === 'journal') { // two people can have given the same number to a new entry
      const same = (r) => `${r.date.slice(0, 7)}|${r.no}`, taken = new Set(fresh.rows.map(same)), first = new Set([...srv[part].rows.values()].map((x) => same(JSON.parse(x.s)))), names = {};
      mine.rows.filter((x) => !x.a && x.b).forEach((x) => { const r = JSON.parse(x.b), k = same(r); if (!taken.has(k) || first.has(k)) return; names[k] ||= nextNo(r.date.slice(0, 7), [...fresh.rows, ...P.journal.rows]); r.no = names[k]; x.b = JSON.stringify(r); });
    }
    put(part, fresh, mine.rows.map((x) => ({ k: x.k, to: x.b, i: x.i })));
    mine.extra.forEach((x) => { if (theirs.extra[x.k] !== srv[part].extra[x.k]) lost.push(x.k); else if (x.b === undefined) delete fresh[x.k]; else fresh[x.k] = JSON.parse(x.b); });
    P[part] = fresh; srv[part] = theirs; seen[part] = snap(part); draw();
    if (lost.length) toast('Bagian ini baru diubah orang lain. Cek lagi angka yang barusan diisi.', true);
  }
  async function flush(part) {
    if (busy[part]) { again[part] = true; return; }
    busy[part] = true; failed = ''; status();
    try {
      for (let tries = 0; ;) {
        again[part] = false;
        const { rev, at, by, ...doc } = P[part], sent = snap(part);
        try {
          const r = await api(`/api/fin?part=${part}`, json('PUT', { rev: rev || 0, doc }));
          srv[part] = sent; Object.assign(P[part], { rev: r.rev, at: new Date().toISOString(), by: window.A.me?.user?.name || '' });
          savedAt = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
          if (!again[part]) break;
        } catch (e) {
          if (!/diubah orang lain/.test(e.message) || ++tries > 3) throw e;
          await merge(part);
        }
      }
    } catch (e) { failed = part; toast(`Belum tersimpan: ${e.message}`, true); }
    busy[part] = false; status();
  }
  const saving = () => Object.values(busy).some(Boolean);
  function status() {
    const el = $('#finSave'); if (!el) return;
    el.className = `fx-save${failed ? ' bad' : saving() ? ' wait' : ''}`;
    el.innerHTML = failed ? 'Belum tersimpan <button type="button" class="btn sm" data-act="retry">Coba lagi</button>' : saving() ? 'Menyimpan…' : savedAt ? `Tersimpan ${savedAt}` : 'Perubahan tersimpan otomatis';
    const u = $('#finUndo'); if (u) u.disabled = !undo.length;
  }
  addEventListener('beforeunload', (e) => { if (saving() || failed) e.preventDefault(); });
  document.addEventListener('admin:ready', () => { P = null; undo = []; failed = ''; });

  // ---------- numbers as Indonesians write them: 1.250.000,50 ----------
  const num = (n) => (Number(n) ? Number(n).toLocaleString('id-ID', { maximumFractionDigits: 2 }) : '');
  const unNum = (s) => { const n = Number(String(s).replace(/[^\d,-]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
  // pasted text can come from Excel or a bank page: 1,250,000.00 · Rp 1.250.000 · 1250000.5
  function anyNum(s) {
    const t = String(s).replace(/[−–]/g, '-').replace(/[^\d.,()-]/g, ''), neg = /^\(|-/.test(t), a = t.replace(/[()-]/g, '');
    const last = Math.max(a.lastIndexOf('.'), a.lastIndexOf(',')), sep = a[last], both = a.includes('.') && a.includes(',');
    const dec = last >= 0 && (both ? a.split(sep).length === 2 : a.split(sep).length === 2 && a.length - last - 1 !== 3);
    const n = Number(dec ? `${a.slice(0, last).replace(/[.,]/g, '')}.${a.slice(last + 1)}` : a.replace(/[.,]/g, ''));
    return neg ? -n : n;
  }
  function money(x) {
    if (x.dataset.money) return; x.dataset.money = 1; x.inputMode = 'decimal'; x.autocomplete = 'off';
    x.addEventListener('input', () => {
      const right = x.value.slice(x.selectionEnd).replace(/[^\d,]/g, '').length, neg = /^\s*[-−]/.test(x.value) ? '-' : '';
      const [a, ...b] = x.value.replace(/[^\d,]/g, '').split(',');
      x.value = neg + a.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+$)/g, '.') + (b.length ? `,${b.join('').slice(0, 2)}` : '');
      let i = x.value.length, n = right; while (i > 0 && n > 0) { i--; if (/[\d,]/.test(x.value[i])) n--; }
      x.setSelectionRange(i, i);
    });
    x.addEventListener('paste', (e) => { const n = anyNum(e.clipboardData.getData('text')); if (!Number.isFinite(n)) return; e.preventDefault(); x.value = num(n); x.dispatchEvent(new Event('input', { bubbles: true })); });
  }

  // ---------- rules per part: check(row) -> [field, message] or null ----------
  const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ''), isYm = (d) => /^\d{4}-\d{2}$/.test(d || '');
  const CHECK = {
    cash: (r) => (!isDate(r.date) ? ['date', 'Tanggal wajib diisi'] : !r.desc ? ['desc', 'Keterangan wajib diisi'] : r.in < 0 || r.out < 0 ? ['amt', 'Jumlah tidak boleh minus'] : (r.in > 0) === (r.out > 0) ? ['amt', 'Isi jumlah masuk atau keluar'] : null),
    pph: (r) => (!r.vendor ? ['vendor', 'Nama vendor wajib diisi'] : !isYm(r.month) ? ['month', 'Masa pajak wajib diisi'] : null),
    ppn: (r) => (!r.name ? ['name', 'Nama perusahaan wajib diisi'] : !isYm(r.month) ? ['month', 'Masa pajak wajib diisi'] : null),
    payroll: (r) => (!r.name ? ['name', 'Nama wajib diisi'] : !isYm(r.month) ? ['month', 'Bulan wajib diisi'] : null),
    coa: (r) => (!r.name ? ['name', 'Nama akun wajib diisi'] : null),
    journal: (r) => (!r.desc ? ['desc', 'Keterangan wajib diisi'] : null),
    fa: (r) => (!r.name ? ['name', 'Nama aset wajib diisi'] : !isDate(r.date) ? ['date', 'Tanggal wajib diisi'] : !(r.cost > 0) ? ['cost', 'Harga perolehan wajib diisi'] : !(r.life > 0) ? ['life', 'Umur wajib diisi'] : null),
  };
  // tax amounts that follow from the invoice value; used by the forms and when DPP is edited in the table
  const AUTO = {
    pph: { pph: (r) => Math.round((r.dpp || 0) * (r.kind === 'PPh 23' ? 0.02 : 0.1)) },
    ppn: { dppLain: (r) => Math.round((r.dpp || 0) * 11 / 12), ppn: (r) => Math.round((r.dppLain || 0) * 0.12) },
  };
  const near = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) <= 1;

  // ---------- editing inside the tables ----------
  const PEN = '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>', DUP = '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5h10"/></svg>',
    BIN = '<svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>', CHEV = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
  const cell = (id, key, type, html, cls = '') => `<td class="fx-e ${cls}" tabindex="0" data-ed="${esc(id)}|${key}" data-t="${type}">${html || html === 0 ? html : '<span class="fx-ph">isi</span>'}</td>`;
  const mcell = (id, key, v, cls = '') => cell(id, key, 'num', v ? rp(v) : '', `num ${cls}`);
  const acts = (kind, id) => `<td class="fx-acts"><button type="button" data-act="edit" data-k="${kind}" data-id="${esc(id)}" title="Buka form" aria-label="Buka form">${PEN}</button><button type="button" data-act="dup" data-k="${kind}" data-id="${esc(id)}" title="Duplikat" aria-label="Duplikat">${DUP}</button><button type="button" data-act="del" data-k="${kind}" data-id="${esc(id)}" title="Hapus" aria-label="Hapus">${BIN}</button></td>`;
  const pick = (list, v) => { const L = list.map((x) => (Array.isArray(x) ? x : [x, x])); if (!L.some(([k]) => String(k) === String(v ?? ''))) L.unshift([v ?? '', v || '–']); return L.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join(''); };
  const OPT = { status: () => ['Belum', 'Lapor'], work: () => ['Aktif', 'Resign'], acc: () => banks().map((b) => [b.id, b.name]) };
  // where a cell lives: part, the row and the key to change ("lk" cells: statement.row|month)
  function spot(ed) {
    const [id, key] = ed.split('|'), [part, a, b] = id.split('~');
    if (part !== 'lk') return { part, kind: part, row: P[part].rows.find((r) => keyOf(part, r) === a), key };
    if (a === 'fa') return { part, kind: 'fa', row: (LK0().fa || []).find((r) => r.id === b), key };
    if (a === 'is' || a === 'bs') return { part, kind: 'stmt', st: a, i: +b, row: LK()[a][+b].v, key: +key };
    return { part, kind: 'sales', st: a, row: LK()[a].rows[+b], key: +key };
  }
  function apply(ed, v) {
    const s = spot(ed); if (!s.row) return 'Baris ini sudah tidak ada';
    const old = s.row[s.key];
    if (s.kind === 'stmt') { s.row[s.key] = v; recalc(s.key); save('lk'); return ''; }
    if (s.kind === 'sales') { s.row[s.key] = v; salesTotals(s.st, s.row, s.key, old); save('lk'); return ''; }
    const next = { ...s.row, [s.key]: v };
    if (s.kind === 'cash' && v > 0 && (s.key === 'in' || s.key === 'out')) next[s.key === 'in' ? 'out' : 'in'] = 0;
    const auto = AUTO[s.kind];
    if (auto && s.key !== 'pph' && s.key !== 'ppn') { const was = { ...s.row }; Object.entries(auto).forEach(([k, f]) => { if (k !== s.key && near(was[k], f(was))) next[k] = f(next); }); }
    if (s.kind === 'journal' && s.key === 'acc') next.name = accName(v);
    const bad = CHECK[s.kind]?.(next); if (bad && !CHECK[s.kind](s.row)) return bad[1];
    if (s.kind === 'journal' && s.key === 'desc') P.journal.rows.forEach((r) => { if (r.no === s.row.no && r.date.slice(0, 7) === s.row.date.slice(0, 7)) r.desc = v; });
    Object.assign(s.row, next);
    if (s.kind === 'cash' && s.key === 'date' && !inP(v)) toast(`Dipindah ke ${dLabel(v)}`);
    save(s.part); return '';
  }
  let ed = null, ptr = false, stale = false; // ed: the open cell; ptr: mouse is down, so the page must not be redrawn under it
  const settle = () => { if (stale && !ed && !ptr) paint(); };
  addEventListener('pointerdown', () => { ptr = true; }, true);
  ['pointerup', 'pointercancel'].forEach((t) => addEventListener(t, () => { ptr = false; setTimeout(settle); }, true));
  const cellOf = (k) => $$('#view-fin [data-ed]').find((x) => x.dataset.ed === k);
  function openCell(td, typed = '') {
    const k = td.dataset.ed; if (ed) { if (ed.k === k) return; ed.close(true); }
    if (stale) { ptr = false; paint(); td = cellOf(k); if (!td) return; }
    const s = spot(k), t = td.dataset.t, raw = s.row?.[s.key] ?? '', html = td.innerHTML;
    if (!s.row) return;
    td.innerHTML = t.startsWith('sel-') ? `<select>${pick(OPT[t.slice(4)](), raw)}</select>` : t === 'area' ? `<textarea rows="3">${esc(raw)}</textarea>`
      : `<input type="${t === 'date' ? 'date' : 'text'}" value="${esc(t === 'num' ? num(raw) : t === 'coa' ? `${raw} · ${accName(raw)}` : raw)}"${t === 'coa' ? ' list="fxCoa"' : ''}>`;
    td.classList.add('on');
    const x = td.firstElementChild, first = x.value;
    if (t === 'num') money(x);
    x.focus(); if (typed) { x.value = typed; x.dispatchEvent(new Event('input')); } else if (t !== 'date' && !t.startsWith('sel-')) x.select();
    ed = { k, close(ok, move) {
      if (ed?.k !== k) return; ed = null;
      let v = x.value.trim(), err = '';
      if (ok && x.value !== first) {
        if (t === 'num') { v = v === '' ? 0 : unNum(v); if (Number.isNaN(v)) err = 'Angka tidak valid'; }
        if (t === 'coa') { v = codeOf(v); if (!v) err = 'Akun tidak ditemukan di daftar akun'; }
        if (t === 'date' && !v && s.key === 'date') err = 'Tanggal wajib diisi';
        if (!err) err = apply(k, v);
        if (err) toast(err, true);
      }
      if (td.isConnected) { td.innerHTML = html; td.classList.remove('on'); }
      if (move) { if (stale) { ptr = false; paint(); } step(k, move); }
    } };
    x.addEventListener('blur', () => ed?.k === k && ed.close(true));
    if (t.startsWith('sel-')) x.addEventListener('change', () => ed?.k === k && ed.close(true, 'stay'));
    x.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); ed.close(false, 'stay'); }
      else if (e.key === 'Enter' && !(t === 'area' && e.shiftKey)) { e.preventDefault(); ed.close(true, e.shiftKey ? 'up' : 'down'); }
      else if (e.key === 'Tab') { e.preventDefault(); ed.close(true, e.shiftKey ? 'prev' : 'next'); }
    });
  }
  // after a cell: Enter goes to the cell below, Tab to the next one
  function step(k, move) {
    const td = cellOf(k); if (!td) return;
    if (move === 'stay') return td.focus();
    if (move === 'next' || move === 'prev') { const all = $$('[data-ed]', td.closest('table')), to = all[all.indexOf(td) + (move === 'next' ? 1 : -1)]; return to ? openCell(to) : td.focus(); }
    let tr = td.parentElement; const i = td.cellIndex;
    do tr = move === 'down' ? tr.nextElementSibling : tr.previousElementSibling; while (tr && !tr.cells[i]?.dataset.ed);
    (tr ? tr.cells[i] : td).focus();
  }

  // ---------- form ----------
  // fields: 'Heading' or [key, label, type, options, {hint, ph, wide, fill}]
  // type: text num blank (number that may stay empty) dec date month select seg area · o: { sub, auto, live, del, again, wide, map }
  const cols = (F) => F.filter(Array.isArray);
  function form(title, F, row, onSave, o = {}) {
    $$('.fin-pop.fx').forEach((x) => x.remove());
    const el = document.createElement('div'), L = cols(F), auto = o.auto || {};
    el.className = 'fin-pop fx';
    const input = ([k, l, t, opt, x = {}]) => {
      const v = row[k] ?? '', id = `fx-${k}`, ph = x.ph ? ` placeholder="${esc(x.ph)}"` : '';
      const f = t === 'select' ? `<select id="${id}" name="${k}">${pick(opt, v)}</select>` : t === 'area' ? `<textarea id="${id}" name="${k}" rows="2"${ph}>${esc(v)}</textarea>`
        : t === 'seg' ? `<div class="seg" role="radiogroup">${opt.map(([a, b]) => `<label><input type="radio" name="${k}" value="${a}"${a === v ? ' checked' : ''}><span>${b}</span></label>`).join('')}</div>`
          : `<${['num', 'blank'].includes(t) ? 'div class="fx-rp"><i>Rp</i' : 'span class="fx-in"'}><input id="${id}" name="${k}" autocomplete="off" type="${t === 'date' || t === 'month' ? t : t === 'dec' ? 'number' : 'text'}"${t === 'dec' ? ' step="any"' : ''}${ph} value="${esc(t === 'num' || t === 'blank' ? (t === 'blank' && v === 0 ? '0' : num(v)) : v)}"${opt ? ` list="fl-${k}"` : ''}></${['num', 'blank'].includes(t) ? 'div' : 'span'}>${opt ? `<datalist id="fl-${k}">${opt.map((y) => `<option value="${esc(y)}">`).join('')}</datalist>` : ''}`;
      return `<div class="fx-f${t === 'area' || t === 'seg' || x.wide ? ' wide' : ''}"><div class="fx-l"><label for="${id}">${l}</label>${auto[k] ? `<button type="button" data-auto="${k}">Hitung otomatis</button>` : ''}</div>${f}${x.hint ? `<small>${x.hint}</small>` : ''}</div>`;
    };
    el.innerHTML = `<form class="fin-card${o.wide ? ' wide' : ''}" novalidate><header><div><h2>${esc(title)}</h2>${o.sub ? `<p>${esc(o.sub)}</p>` : ''}</div><button type="button" class="icon-btn" data-x aria-label="Tutup">✕</button></header>
      <div class="fx-body"><div class="fin-grid">${F.map((f) => (Array.isArray(f) ? input(f) : `<h3 class="wide">${esc(f)}</h3>`)).join('')}</div><div class="fx-live"></div></div>
      <p class="fx-err" role="alert"></p>
      <footer>${o.del ? '<button type="button" class="btn danger" data-del>Hapus</button>' : ''}<span style="flex:1"></span><button type="button" class="btn" data-x>Batal</button>${o.again ? '<button type="submit" class="btn" value="again">Simpan & tambah lagi</button>' : ''}<button type="submit" class="btn primary">Simpan</button></footer></form>`;
    document.body.appendChild(el);
    const E = $('form', el).elements; let dirty = false;
    const read = () => { const out = { ...row }; L.forEach(([k, , t]) => { const v = E[k].value; out[k] = t === 'num' ? (v === '' ? 0 : unNum(v)) : t === 'blank' ? (v === '' ? '' : unNum(v)) : t === 'dec' ? Number(v) || 0 : v.trim(); }); return out; };
    L.forEach(([k, , t]) => { if (t === 'num' || t === 'blank') money(E[k]); });
    const manual = new Set(Object.keys(auto).filter((k) => (row.id || row[k]) && !near(row[k], auto[k](row))));
    const live = () => {
      Object.entries(auto).forEach(([k, f]) => { if (!manual.has(k)) E[k].value = num(f(read())); $(`[data-auto="${k}"]`, el).hidden = !manual.has(k); });
      if (o.live) $('.fx-live', el).innerHTML = o.live(read());
    };
    live();
    el.addEventListener('input', (e) => {
      dirty = true; $('.fx-err', el).textContent = '';
      if (auto[e.target.name]) manual.add(e.target.name);
      const fill = L.find((f) => f[0] === e.target.name)?.[4]?.fill, from = fill && !row.id && fill(e.target.value.trim());
      if (from) L.forEach(([k, , t]) => { if (k !== e.target.name && from[k] && (!E[k].value || (t === 'select' && E[k].value !== from[k]))) E[k].value = t === 'num' ? num(from[k]) : from[k]; });
      live();
    });
    const close = (sure) => { if (!sure && dirty && !confirm('Tutup tanpa menyimpan?')) return; el.remove(); };
    el.addEventListener('mousedown', (e) => { if (e.target === el) close(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-x]')) close();
      const a = e.target.closest('[data-auto]'); if (a) { manual.delete(a.dataset.auto); dirty = true; live(); }
      if (e.target.closest('[data-del]') && confirm('Hapus data ini?')) { close(true); o.del(); }
    });
    $('form', el).addEventListener('submit', (e) => {
      e.preventDefault();
      const out = read(), nan = L.find(([k]) => Number.isNaN(out[k])), bad = nan ? [nan[0], `${nan[1]}: angka tidak valid`] : onSave(out);
      if (bad) { $('.fx-err', el).textContent = bad[1]; const x = E[bad[0]]; (x instanceof RadioNodeList ? x[0] : x)?.focus(); return; }
      close(true);
      if (e.submitter?.value === 'again') o.again(out);
    });
    const x = E[o.focus] || $('input:not([type=radio]),select,textarea', el); x?.focus();
  }

  // sections with a key can be closed; remembered in this browser
  const shut = new Set((() => { try { return JSON.parse(localStorage.getItem('ballopFinShut')) || []; } catch { return []; } })());
  const panel = (title, right, body, key) => `<section class="panel solid fin-sec fx-p${key && shut.has(key) ? ' shut' : ''}"${key ? ` data-pk="${esc(key)}"` : ''}><div class="panel-head">${key ? `<button type="button" class="fx-h" data-act="shut" aria-expanded="${!shut.has(key)}">${CHEV}<h2>${title}</h2></button>` : `<h2>${title}</h2>`}${right || ''}</div><div class="fx-c">${body}</div></section>`;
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
  const noVoucher = (r) => r.out > 0 && !r.voucher && !/charge|adm|fee/i.test(r.desc);
  const defDate = () => st.day || (today().slice(0, 7) === st.ym ? today() : `${st.ym}-01`);
  const lastFrom = (rows, key) => (v) => [...rows].reverse().find((r) => r[key] === v);
  const uniq = (rows, key) => [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort();
  // save the result of a form as a row of a part (new or changed)
  function upsert(part, out) {
    const bad = CHECK[part](out); if (bad) return bad;
    const L = P[part].rows, i = out.id ? L.findIndex((r) => r.id === out.id) : -1;
    if (i >= 0) L[i] = out; else L.push({ ...out, id: uid() });
    save(part); return null;
  }
  const drop = (part, id) => { P[part].rows = P[part].rows.filter((r) => keyOf(part, r) !== id); save(part); toast('Dihapus. Klik Urungkan untuk mengembalikan.'); };
  function cashForm(r = {}) {
    const row = { date: defDate(), acc: st.acc === 'all' ? banks()[0].id : st.acc, desc: '', voucher: '', note: '', ...r, dir: r.in > 0 ? 'in' : 'out', amt: r.in || r.out || 0 };
    form(r.id ? 'Ubah transaksi kas' : 'Transaksi kas baru', [['dir', 'Jenis', 'seg', [['out', 'Uang keluar'], ['in', 'Uang masuk']]], ['amt', 'Jumlah', 'num', null, { ph: '0' }], ['date', 'Tanggal', 'date'], ['acc', 'Rekening', 'select', OPT.acc()], ['voucher', 'No. voucher / bukti', 'text', null, { ph: 'boleh dikosongkan' }],
      ['desc', 'Keterangan', 'area', null, { ph: 'contoh: Bayar sewa gudang Desember' }], ['note', 'Catatan', 'area', null, { ph: 'boleh dikosongkan' }]], row, ({ dir, amt, ...o }) => upsert('cash', { ...o, in: dir === 'in' ? amt : 0, out: dir === 'out' ? amt : 0 }),
    { focus: 'amt', del: r.id && (() => drop('cash', r.id)), again: !r.id && ((o) => cashForm({ date: o.date, acc: o.acc, [o.dir]: 0 })),
      live: (o) => { const s = opening(o.acc, '9999') - (r.id && r.acc === o.acc ? r.in - r.out : 0); return `<div><span>Saldo ${esc(bankName(o.acc))} setelah transaksi ini</span><b>${rp(s + (o.dir === 'in' ? 1 : -1) * (o.amt || 0))}</b></div>`; } });
  }
  function bankForm(id) {
    const b = banks().find((x) => x.id === id);
    form(b ? `Atur ${b.name}` : 'Rekening baru', [['name', 'Nama rekening', 'text'], ['no', 'No. rekening', 'text'], ['open', 'Saldo awal pembukuan', 'num', null, { wide: 1, hint: 'Saldo sebelum transaksi pertama di web. Mengubahnya menggeser semua saldo rekening ini.' }]], { name: b?.name || '', no: b?.no || '', open: P.cash.opening?.[id] || 0 }, (o) => {
      if (!o.name) return ['name', 'Nama rekening wajib diisi'];
      const L = banks(), k = b?.id || uid(), n = { ...(b || { id: k, coa: '' }), name: o.name, no: o.no };
      P.cash.banks = b ? L.map((x) => (x.id === k ? n : x)) : [...L, n]; P.cash.opening = { ...(P.cash.opening || {}), [k]: o.open }; save('cash'); return null;
    });
  }
  function tabCash() {
    const S = cashSummary(st.ym, st.day), t = (k) => sum(S, (x) => x[k]), q = st.q.toLowerCase();
    const F = { all: () => true, in: (r) => r.in > 0, out: (r) => r.out > 0, nov: noVoucher }, f = F[st.f] || F.all;
    const card = (id, name, no, x) => `<button type="button" class="fx-acc${st.acc === id ? ' on' : ''}" data-act="acc" data-id="${id}" aria-pressed="${st.acc === id}"><span>${esc(name)}</span><b>${rp(x.close)}</b><small>awal ${rpS(x.open)}</small><small><i class="pos">+${rpS(x.in)}</i> <i class="neg">−${rpS(x.out)}</i></small></button>`;
    const sections = S.filter((b) => st.acc === 'all' || st.acc === b.id).map((b) => {
      let run = b.open;
      const rows = [...b.rows].sort((x, y) => x.date.localeCompare(y.date)).map((r) => ({ ...r, bal: (run += r.in - r.out) })).filter((r) => f(r) && (!q || `${r.desc} ${r.voucher} ${r.note}`.toLowerCase().includes(q)));
      const N = (k, type, ph, cls = '') => `<input data-new="${k}" data-keep="${b.id}-${k}" type="${type}" placeholder="${ph}" aria-label="${ph}" class="${cls}"${type === 'date' ? ` value="${defDate()}"` : ' autocomplete="off"'}>`;
      return panel(esc(b.name) + (b.no ? ` <span class="muted small">${esc(b.no)}</span>` : ''), `<span class="muted small">${rows.length} transaksi</span><button type="button" class="btn sm" data-act="bank" data-id="${b.id}">Atur rekening</button>`,
        `<div class="table-wrap" data-sc="${b.id}"><table class="data fin-t"><thead><tr><th>Tanggal</th><th>Keterangan</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Saldo</th><th>Voucher</th><th>Catatan</th><th></th></tr></thead><tbody>
        <tr class="fx-new" data-acc="${b.id}"><td>${N('date', 'date', 'Tanggal')}</td><td>${N('desc', 'text', 'Tambah transaksi: ketik keterangan')}</td><td>${N('in', 'text', 'Masuk', 'rp')}</td><td>${N('out', 'text', 'Keluar', 'rp')}</td><td></td><td>${N('voucher', 'text', 'Voucher')}</td><td>${N('note', 'text', 'Catatan')}</td><td><button type="button" class="btn sm primary" data-act="quick">Tambah</button></td></tr>
        <tr class="fx-open"><td></td><td>Saldo awal</td><td></td><td></td><td class="num">${rp(b.open)}</td><td></td><td></td><td></td></tr>
        ${rows.map((r) => { const id = `cash~${r.id}`; return `<tr>${cell(id, 'date', 'date', dLabel(r.date))}${cell(id, 'desc', 'area', esc(r.desc), 'wrap')}${mcell(id, 'in', r.in, 'pos')}${mcell(id, 'out', r.out, 'neg')}<td class="num">${rp(r.bal)}</td>${cell(id, 'voucher', 'text', esc(r.voucher), 'small')}${cell(id, 'note', 'area', esc(r.note), 'small wrap2')}${acts('cash', r.id)}</tr>`; }).join('')}
        </tbody><tfoot><tr><td></td><td>Total ${rows.length === b.rows.length ? '' : 'yang tampil'}</td><td class="num">${rp(sum(rows, (r) => r.in))}</td><td class="num">${rp(sum(rows, (r) => r.out))}</td><td class="num">${rp(b.close)}</td><td></td><td></td><td></td></tr></tfoot></table></div>`, `cash-${b.id}`);
    }).join('');
    return `<div class="fx-accs">${card('all', 'Semua rekening', '', { open: t('open'), in: t('in'), out: t('out'), close: t('close') })}${S.map((b) => card(b.id, b.name, b.no, b)).join('')}<button type="button" class="fx-acc add" data-act="bank">+ Rekening</button></div>
      ${chips([['all', 'Semua'], ['in', 'Uang masuk'], ['out', 'Uang keluar'], ['nov', `Belum ada voucher (${sum(S, (b) => b.rows.filter(noVoucher).length)})`]])}${sections}`;
  }
  function quickAdd(tr) {
    const g = (k) => $(`[data-new="${k}"]`, tr), i = unNum(g('in').value), o = unNum(g('out').value), acc = tr.dataset.acc;
    const row = { date: g('date').value, acc, in: i || 0, out: o || 0, desc: g('desc').value.trim(), voucher: g('voucher').value.trim(), note: g('note').value.trim() };
    const bad = CHECK.cash(row);
    if (bad) { toast(bad[1], true); (g(bad[0]) || g('out')).focus(); return; }
    ['desc', 'in', 'out', 'voucher', 'note'].forEach((k) => { g(k).value = ''; });
    upsert('cash', row); if (!inP(row.date)) toast(`Tersimpan di ${dLabel(row.date)}`);
    $(`tr[data-acc="${acc}"] [data-new="desc"]`)?.focus();
  }

  // ---------- journal ----------
  const coa = () => [...(P.coa.rows || [])].sort((a, b) => a.code.localeCompare(b.code));
  const accName = (c) => (P.coa.rows.find((a) => a.code === c) || {}).name || '';
  const accType = (c) => ({ 1: 'Aset', 2: 'Kewajiban', 3: 'Ekuitas', 4: 'Pendapatan', 5: 'HPP' }[c[0]] || 'Beban');
  // what was typed in an account field ("1101 · Kas", "1101" or the name) -> code
  const codeOf = (s) => { const t = s.trim().toLowerCase(), c = t.match(/^\d+/)?.[0], L = P.coa.rows; return (L.find((a) => a.code === c) || L.find((a) => a.name.toLowerCase() === t) || {}).code || ''; };
  const coaList = () => `<datalist id="fxCoa">${coa().map((a) => `<option value="${esc(a.code)} · ${esc(a.name)}">`).join('')}</datalist>`;
  function entries(ym, day) {
    const m = new Map();
    P.journal.rows.filter((r) => (!ym || r.date.slice(0, 7) === ym) && (!day || r.date === day)).forEach((r) => { const k = `${r.date.slice(0, 7)}|${r.no}`; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.values()].sort((a, b) => a[0].date.localeCompare(b[0].date) || a[0].no.localeCompare(b[0].no));
  }
  const entryOf = (id) => { const r = P.journal.rows.find((x) => x.id === id); return r && P.journal.rows.filter((x) => x.no === r.no && x.date.slice(0, 7) === r.date.slice(0, 7)); };
  const nextNo = (ym, rows = P.journal.rows) => `${ym.slice(5, 7)}-${String(Math.max(0, ...rows.filter((r) => r.date.slice(0, 7) === ym).map((r) => +String(r.no).split('-')[1] || 0)) + 1).padStart(4, '0')}`;
  function entryForm(lines, copy) {
    const isNew = !lines || copy, first = lines ? { ...lines[0], ...(copy ? { date: defDate() } : {}) } : { date: defDate(), desc: '', sec: 'MEMORIAL' };
    const rows = lines ? lines : [{ acc: '', dr: 0, cr: 0 }, { acc: '', dr: 0, cr: 0 }];
    $$('.fin-pop.fx').forEach((x) => x.remove());
    const el = document.createElement('div'); el.className = 'fin-pop fx';
    const lineRow = (l) => `<tr><td><input class="jl-acc" list="fxCoa2" placeholder="Ketik kode atau nama akun" aria-label="Akun" value="${l.acc ? `${esc(l.acc)} · ${esc(accName(l.acc) || l.name)}` : ''}"></td><td><input class="jl-dr" aria-label="Debit" placeholder="0" value="${num(l.dr)}"></td><td><input class="jl-cr" aria-label="Kredit" placeholder="0" value="${num(l.cr)}"></td><td><button type="button" class="icon-btn" data-rm aria-label="Hapus baris">✕</button></td></tr>`;
    el.innerHTML = `<form class="fin-card wide" novalidate><header><div><h2>${isNew ? 'Jurnal baru' : `Ubah jurnal ${esc(first.no)}`}</h2><p>Total debit dan kredit harus sama.</p></div><button type="button" class="icon-btn" data-x aria-label="Tutup">✕</button></header>
      <div class="fx-body"><div class="fin-grid"><div class="fx-f"><div class="fx-l"><label for="fx-date">Tanggal</label></div><input id="fx-date" name="date" type="date" value="${first.date}"></div><div class="fx-f"><div class="fx-l"><label for="fx-sec">Kelompok</label></div><input id="fx-sec" name="sec" list="fl-sec" value="${esc(first.sec || '')}"><datalist id="fl-sec">${[...new Set(['BANK HANA', 'BANK BCA', 'MEMORIAL', ...uniq(P.journal.rows, 'sec')])].map((x) => `<option value="${esc(x)}">`).join('')}</datalist></div>
      <div class="fx-f wide"><div class="fx-l"><label for="fx-desc">Keterangan</label></div><input id="fx-desc" name="desc" value="${esc(first.desc)}"></div></div>${coaList().replace('fxCoa', 'fxCoa2')}
      <table class="fin-jl"><thead><tr><th>Akun</th><th>Debit (Rp)</th><th>Kredit (Rp)</th><th></th></tr></thead><tbody>${rows.map(lineRow).join('')}</tbody>
      <tfoot><tr><td><button type="button" class="btn sm" data-line>+ Baris</button></td><td class="jl-td"></td><td class="jl-tc"></td><td></td></tr></tfoot></table><div class="fx-live"></div></div><p class="fx-err" role="alert"></p>
      <footer>${isNew ? '' : '<button type="button" class="btn danger" data-del>Hapus</button>'}<span style="flex:1"></span><button type="button" class="btn" data-x>Batal</button><button class="btn primary">Simpan</button></footer></form>`;
    document.body.appendChild(el);
    const tb = $('tbody', el), wire = () => $$('.jl-dr, .jl-cr', el).forEach(money); let dirty = false; wire();
    const tot = () => [sum($$('.jl-dr', el), (x) => unNum(x.value)), sum($$('.jl-cr', el), (x) => unNum(x.value))];
    const recalcJ = () => {
      const [d, c] = tot(), gap = Math.round((d - c) * 100) / 100;
      $('.jl-td', el).textContent = rp(d); $('.jl-tc', el).textContent = rp(c);
      $('.fx-live', el).innerHTML = gap ? `<div class="bad"><span>Selisih, ${gap > 0 ? 'kredit' : 'debit'} masih kurang</span><b>${rp(Math.abs(gap))}</b></div>` : `<div><span>${d ? 'Debit dan kredit seimbang' : 'Isi debit dan kredit'}</span><b>${d ? '✓' : ''}</b></div>`;
    };
    recalcJ(); $('#fx-desc', el).focus();
    const close = (sure) => { if (!sure && dirty && !confirm('Tutup tanpa menyimpan?')) return; el.remove(); };
    const err = (t, x) => { $('.fx-err', el).textContent = t; x?.focus(); };
    el.addEventListener('input', (e) => { dirty = true; err(''); if (e.target.matches('.jl-dr, .jl-cr') && e.target.value) $(e.target.matches('.jl-dr') ? '.jl-cr' : '.jl-dr', e.target.closest('tr')).value = ''; recalcJ(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } });
    el.addEventListener('mousedown', (e) => { if (e.target === el) close(); });
    const ids = new Set(isNew ? [] : lines.map((l) => l.id)), out = () => { P.journal.rows = P.journal.rows.filter((r) => !ids.has(r.id)); };
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-x]')) close();
      if (e.target.closest('[data-rm]')) { e.target.closest('tr').remove(); dirty = true; recalcJ(); }
      if (e.target.closest('[data-line]')) { // the new line starts with the amount that is still missing
        const [d, c] = tot(), gap = d - c; tb.insertAdjacentHTML('beforeend', lineRow({ acc: '', dr: gap < 0 ? -gap : 0, cr: gap > 0 ? gap : 0 })); wire(); recalcJ(); $('.jl-acc', tb.lastElementChild).focus();
      }
      if (e.target.closest('[data-del]') && confirm('Hapus jurnal ini?')) { out(); close(true); save('journal'); toast('Dihapus. Klik Urungkan untuk mengembalikan.'); }
    });
    $('form', el).addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.target.elements, date = f.date.value, desc = f.desc.value.trim(), ls = [];
      if (!isDate(date)) return err('Tanggal wajib diisi', f.date);
      if (!desc) return err('Keterangan wajib diisi', f.desc);
      for (const tr of $$('tr', tb)) {
        const a = $('.jl-acc', tr), dr = unNum($('.jl-dr', tr).value) || 0, cr = unNum($('.jl-cr', tr).value) || 0;
        if (!a.value.trim() && !dr && !cr) continue;
        const acc = codeOf(a.value); if (!acc) return err('Pilih akun dari daftar', a);
        if ((dr > 0) === (cr > 0)) return err('Tiap baris: isi debit atau kredit, salah satu', $('.jl-dr', tr));
        ls.push({ acc, dr, cr });
      }
      if (ls.length < 2) return err('Minimal 2 baris', $('.jl-acc', tb));
      if (Math.round(sum(ls, (l) => l.dr) * 100) !== Math.round(sum(ls, (l) => l.cr) * 100)) return err('Debit dan kredit belum seimbang');
      const no = isNew || date.slice(0, 7) !== first.date.slice(0, 7) ? nextNo(date.slice(0, 7)) : first.no, keep = isNew ? [] : [...ids];
      out();
      ls.forEach((l, i) => P.journal.rows.push({ id: keep[i] || uid(), date, no, desc, acc: l.acc, name: accName(l.acc), dr: l.dr, cr: l.cr, sec: f.sec.value.trim() }));
      close(true); save('journal'); if (!inP(date)) toast(`Tersimpan di ${dLabel(date)}`);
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
  function coaForm(a = {}) {
    const used = a.code && P.journal.rows.some((r) => r.acc === a.code);
    form(a.code ? 'Ubah akun' : 'Akun baru', [['code', 'Kode akun', 'text', null, { hint: used ? 'Sudah dipakai di jurnal, kodenya tidak bisa diubah.' : 'Angka depan menentukan jenis: 1 aset, 2 kewajiban, 3 ekuitas, 4 pendapatan, 5 HPP, lainnya beban.' }], ['name', 'Nama akun', 'text']], a, (o) => {
      if (!/^\d{3,10}$/.test(o.code)) return ['code', 'Kode harus 3 sampai 10 angka'];
      if (!o.name) return ['name', 'Nama akun wajib diisi'];
      const L = P.coa.rows, i = L.findIndex((x) => x.code === a.code);
      if (L.some((x, j) => x.code === o.code && j !== i)) return ['code', 'Kode sudah ada'];
      if (used && a.code !== o.code) return ['code', 'Kode sudah dipakai di jurnal, tidak bisa diubah'];
      if (i >= 0) L[i] = o; else L.push(o); save('coa'); return null;
    }, { del: a.code && !used && (() => drop('coa', a.code)) });
  }
  function tabJournal() {
    const seg = `<div class="fx-sub">${segs('jview', [['list', 'Jurnal umum'], ['tb', 'Neraca saldo'], ['coa', 'Daftar akun']])}</div>`, q = st.q.toLowerCase();
    if (st.jview === 'coa') {
      const use = {}; P.journal.rows.forEach((r) => { use[r.acc] = (use[r.acc] || 0) + 1; });
      const L = coa().filter((a) => !q || `${a.code} ${a.name}`.toLowerCase().includes(q));
      return `${seg}${['Aset', 'Kewajiban', 'Ekuitas', 'Pendapatan', 'HPP', 'Beban'].map((t) => { const l = L.filter((a) => accType(a.code) === t); return l.length ? panel(t, `<span class="muted small">${l.length} akun</span>`, `<div class="table-wrap"><table class="data fin-t"><thead><tr><th style="width:120px">Kode</th><th>Nama akun</th><th class="num">Dipakai</th><th></th></tr></thead><tbody>
        ${l.map((a) => `<tr><td>${esc(a.code)}</td>${cell(`coa~${a.code}`, 'name', 'text', esc(a.name))}<td class="num">${use[a.code] || 0} baris</td><td class="fx-acts"><button type="button" data-act="edit" data-k="coa" data-id="${esc(a.code)}" title="Buka form" aria-label="Buka form">${PEN}</button></td></tr>`).join('')}</tbody></table></div>`, `coa-${t}`) : ''; }).join('') || none('Akun tidak ditemukan.')}`;
    }
    if (st.jview === 'tb') {
      const T = trial(st.ym), end = (x) => x.open + x.dr - x.cr;
      return seg + panel(`Neraca saldo ${ymLabel(st.ym)}`, '<span class="muted small">dihitung dari jurnal · saldo debit (+), kredit (−)</span>', T.length ? `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Akun</th><th>Jenis</th><th class="num">Saldo awal</th><th class="num">Debit</th><th class="num">Kredit</th><th class="num">Saldo akhir</th></tr></thead><tbody>
        ${T.map((x) => `<tr><td>${esc(x.acc)} · ${esc(accName(x.acc))}</td><td>${accType(x.acc)}</td><td class="num">${rp(x.open)}</td><td class="num">${x.dr ? rp(x.dr) : ''}</td><td class="num">${x.cr ? rp(x.cr) : ''}</td><td class="num"><b>${rp(end(x))}</b></td></tr>`).join('')}
        </tbody><tfoot><tr><td>Total</td><td></td><td class="num">${rp(sum(T, (x) => x.open))}</td><td class="num">${rp(sum(T, (x) => x.dr))}</td><td class="num">${rp(sum(T, (x) => x.cr))}</td><td class="num">${rp(sum(T, end))}</td></tr></tfoot></table></div>` : none('Belum ada jurnal.'));
    }
    const E = entries(st.ym, st.day).filter((ls) => !q || ls.some((l) => `${l.desc} ${l.acc} ${l.name} ${l.no}`.toLowerCase().includes(q)));
    const all = E.flat(), d = sum(all, (l) => l.dr), c = sum(all, (l) => l.cr);
    return seg + coaList() + panel(`Jurnal ${perLabel()}`, `<span class="muted small">${E.length} jurnal · ${Math.round(d) === Math.round(c) ? '<b class="pos">seimbang</b>' : `<b class="neg">selisih ${rp(d - c)}</b>`}</span>`,
      E.length ? `<div class="table-wrap" data-sc="j"><table class="data fin-t fx-j"><thead><tr><th>Tanggal</th><th>No</th><th>Keterangan</th><th>Akun</th><th class="num">Debit</th><th class="num">Kredit</th><th></th></tr></thead><tbody>
      ${E.map((ls) => ls.map((l, i) => `<tr class="${i === 0 ? 'fin-first' : ''}"><td>${i ? '' : dLabel(l.date)}</td><td class="small">${i ? '' : esc(l.no)}</td>${i ? '<td></td>' : cell(`journal~${l.id}`, 'desc', 'area', esc(l.desc), 'wrap')}${cell(`journal~${l.id}`, 'acc', 'coa', `${esc(l.acc)} · ${esc(l.name || accName(l.acc))}`, l.cr ? 'fin-cr' : '')}<td class="num">${l.dr ? rp(l.dr) : ''}</td><td class="num">${l.cr ? rp(l.cr) : ''}</td>${i ? '<td></td>' : acts('journal', l.id)}</tr>`).join('')).join('')}
      </tbody><tfoot><tr><td></td><td></td><td>Total</td><td></td><td class="num">${rp(d)}</td><td class="num">${rp(c)}</td><td></td></tr></tfoot></table></div><p class="fx-note">Keterangan dan akun bisa diubah di tabel. Tanggal dan nominal lewat tombol pensil, supaya debit dan kredit tetap seimbang.</p>` : none(q ? 'Tidak ada jurnal yang cocok.' : `Belum ada jurnal di ${perLabel()}.`, 'journal', '+ Jurnal'));
  }

  // ---------- Laporan keuangan ----------
  // the first year lies in the document itself, every later year under y<year>; assets are one list for all years
  const LK0 = (doc = P.lk) => doc.lk || doc;
  const LKY0 = (doc) => String(LK0(doc).asOf || '').match(/20\d\d/)?.[0] || '2026';
  const lkYears = () => [LKY0(), ...Object.keys(LK0()).filter((k) => /^y20\d\d$/.test(k)).map((k) => k.slice(1)).sort()];
  const LKY = () => { const y = st.ym.slice(0, 4); return lkYears().includes(y) ? y : LKY0(); };
  const lkOf = (y) => (y === LKY0() ? LK0() : LK0()[`y${y}`]);
  const LK = () => lkOf(LKY());
  // adds the years up to 2027 or the current one: same accounts, no amounts. Saved with the first change of the statements
  function addYears(doc) {
    const L = LK0(doc), first = +LKY0(doc);
    if (!L.is?.length || !L.bs?.length) return;
    const zero = (rows) => rows.map((x) => ({ ...x, v: Array(12).fill(0) }));
    for (let y = first + 1; y <= Math.max(2027, +today().slice(0, 4)); y++) {
      if (L[`y${y}`]) continue;
      const Y = L[`y${y}`] = { is: zero(L.is), bs: zero(L.bs) };
      if (L.online?.cols) Y.online = { cols: [L.online.cols[0], ...MONL, `Total ${y}`], rows: L.online.rows.filter((x) => String(x[0]).length <= 80 && !/sheet/i.test(x[0])).map((x) => [x[0], ...Array(13).fill(x.slice(1).some((c) => typeof c === 'number') ? 0 : '')]) };
      if (L.offline?.cols) Y.offline = { cols: [...L.offline.cols], rows: [L.offline.cols.map((_, i) => (i === 0 ? 'TOTAL' : i >= 4 && i <= 9 ? 0 : ''))] };
    }
  }
  const isHead = (r) => /^[IVX]+\.|^(AKTIVA|PASIVA|KEWAJIBAN|EKUITAS|TOTAL|JUMLAH|LABA|RUGI)/i.test(r.name) || r.name === r.name.toUpperCase();
  // totals of the statements, same formulas as the Excel file: row -> [row, sign]; in the order they must be counted
  const rg = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => [a + i, 1]);
  const TOTALS = {
    is: [[0, rg(1, 4)], [9, rg(7, 8)], [6, [[9, 1], [10, -1]]], [5, [[6, 1]]], [11, [[0, 1], [5, -1]]], [12, rg(13, 37)], [38, [[11, 1], [12, -1]]], [39, rg(40, 41)], [42, [[43, 1]]], [44, [[38, 1], [39, 1], [42, -1]]], [46, [[44, 1], [45, -1]]]],
    bs: [[1, rg(2, 3)], [4, rg(5, 8)], [0, [[1, 1], [4, 1]]], [10, rg(11, 12)], [13, [[14, 1]]], [15, rg(16, 20)], [9, [[10, 1], [13, 1], [15, 1]]], [21, rg(22, 23)], [24, [[25, 1]]], [26, [[0, 1], [9, 1], [21, 1], [24, 1]]], [29, rg(30, 33)], [34, rg(35, 38)], [39, rg(40, 43)], [28, [[29, 1], [34, 1], [39, 1]]], [27, [[28, 1]]], [45, rg(46, 47)], [44, [[45, 1], [48, 1], [49, 1]]], [50, [[27, 1], [44, 1]]]],
  };
  // only when the rows are the ones the formulas were made for
  const stmtOk = () => { const { is = [], bs = [] } = LK(); return is.length === 47 && /^X\. /.test(is[46].name) && /^IV\./.test(is[12].name) && bs.length === 51 && /^JUMLAH AKTIVA/.test(bs[26].name) && /Berjalan/.test(bs[49].name) && /^JUMLAH HUTANG/.test(bs[50].name); };
  const isAuto = (k, i) => stmtOk() && (TOTALS[k].some(([t]) => t === i) || (k === 'bs' && i === 49));
  function recalc(from) { // from: the month that changed; profit of the year runs on into the later months
    if (!stmtOk()) return;
    const L = LK(), run = (k, m) => TOTALS[k].forEach(([t, parts]) => { L[k][t].v[m] = Math.round(sum(parts, ([j, s]) => s * L[k][j].v[m]) * 100) / 100; });
    run('is', from);
    for (let m = from; m < 12; m++) { L.bs[49].v[m] = Math.round(sum(L.is[46].v.slice(0, m + 1), (v) => v) * 100) / 100; run('bs', m); }
  }
  function salesTotals(k, row, c, old) {
    const n = (x) => Number(x) || 0, T = LK()[k];
    if (k === 'online' && c > 0) { const e = T.cols.length - 1, before = sum(row.slice(1, e), n) - n(row[c]) + n(old); if (c < e && near(before, row[e])) row[e] = sum(row.slice(1, e), n); }
    if (k === 'offline') { if (c === 7 || c === 8) row[9] = n(row[7]) - n(row[8]); offTotal(); }
  }
  const offRows = () => { const R = LK().offline?.rows || [], t = R.findIndex((r) => r[0] === 'TOTAL'); return { R, t }; };
  const offTotal = () => { const { R, t } = offRows(); if (t >= 0) [4, 5, 6, 7, 8, 9].forEach((c) => { R[t][c] = sum(R.slice(0, t), (r) => r[c]); }); };
  function stmt(k) {
    const rows = LK()[k] || [], y = LKY(), mi = +st.ym.slice(5) - 1, v1 = (x) => (x ? rp(x) : '–');
    const before = mi ? rows : lkOf(String(y - 1))?.[k], pm = (mi + 11) % 12, was = (i) => before?.[i]?.v[pm] || 0;
    const one = (r, i, m, f) => (isAuto(k, i) ? `<td class="num">${f(r.v[m])}</td>` : cell(`lk~${k}~${i}`, m, 'num', f(r.v[m]), 'num'));
    const name = (r, i) => `<td title="${esc(r.en)}">${esc(r.name)}${isAuto(k, i) && !isHead(r) ? ' <span class="fx-auto">otomatis</span>' : ''}</td>`;
    if (st.lkv === 'year') return `<div class="table-wrap" data-sc="lk"><table class="data fin-t fin-lk"><thead><tr><th>Nama akun</th>${MON.map((m) => `<th class="num">${m}</th>`).join('')}</tr></thead><tbody>
      ${rows.map((r, i) => `<tr class="${isHead(r) ? 'fin-head' : ''}">${name(r, i)}${r.v.map((_, m) => one(r, i, m, (v) => (v ? rpS(v) : '–'))).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<div class="table-wrap" data-sc="lk"><table class="data fin-t fin-lk fx-one"><thead><tr><th>Nama akun</th><th class="num">${before ? `${MONL[pm]}${mi ? '' : ` ${y - 1}`}` : ''}</th><th class="num">${MONL[mi]}</th><th class="num">${before ? 'Selisih' : ''}</th></tr></thead><tbody>
      ${rows.map((r, i) => { const d = before ? r.v[mi] - was(i) : 0; return `<tr class="${isHead(r) ? 'fin-head' : ''}">${name(r, i)}<td class="num muted">${before ? v1(was(i)) : ''}</td>${one(r, i, mi, v1)}<td class="num muted">${d ? `${d > 0 ? '+' : ''}${rp(d)}` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  function salesTable(k) {
    const T = LK()[k]; if (!T?.cols) return none('Belum ada data.');
    const { t } = offRows(), off = k === 'offline', stop = off && t >= 0 ? t + 1 : T.rows.length, last = T.cols.length - 1;
    const text = (c) => esc(String(c ?? '').replace(/ 00:00:00$/, ''));
    return `<div class="table-wrap" data-sc="lk"><table class="data fin-t${off ? '' : ' fin-lk'}"><thead><tr>${T.cols.map((c, i) => `<th class="${T.rows.some((r) => typeof r[i] === 'number') ? 'num' : ''}">${esc(c)}</th>`).join('')}${off ? '<th></th>' : ''}</tr></thead><tbody>
      ${T.rows.slice(0, stop).map((r, i) => {
        const total = off && i === t, head = !off && r.slice(1).every((c) => typeof c !== 'number') && r[0] === String(r[0]).toUpperCase();
        if (!off && String(r[0]).length > 80) return `<tr><td colspan="${last + 1}" class="muted small wrap">${text(r[0])}</td></tr>`;
        return `<tr class="${total || head ? 'fin-head' : ''}">${r.map((c, j) => {
          const n = typeof c === 'number' || (off && j >= 4 && j <= 9), show = n ? (Number(c) ? rp(c) : '–') : text(c), cls = n ? 'num' : j ? '' : 'wrap';
          if (total || head || (!off && (j === 0 || j === last)) || (off && j === 9)) return `<td class="${cls}">${show}</td>`;
          const date = off && (j === 0 || j === 11) && (!c || /^\d{4}-\d{2}-\d{2}/.test(c));
          return cell(`lk~${k}~${i}`, j, n ? 'num' : date && j === 0 ? 'date' : 'text', date && c ? dLabel(String(c).slice(0, 10)) : show, cls);
        }).join('')}${off ? (total ? '<td></td>' : acts('offline', i)) : ''}</tr>`; }).join('')}</tbody></table></div>`;
  }
  function offForm(i, copy) {
    const { R, t } = offRows(), r = i === undefined ? null : R[i], K = LK().offline.cols, NUMS = [4, 5, 6, 7, 8];
    const row = Object.fromEntries(K.map((_, j) => [`c${j}`, r ? (j === 0 ? String(r[0]).slice(0, 10) : r[j]) : j === 4 ? 1 : ''])); if (!r) row.c0 = defDate().slice(0, 4) === LKY() ? defDate() : `${LKY()}-01-01`;
    form(r && !copy ? 'Ubah sales offline' : 'Sales offline baru', K.map((c, j) => (j === 9 ? null : [`c${j}`, c.replace(' (Rp)', ''), j === 0 ? 'date' : j >= 7 && j <= 8 ? 'num' : NUMS.includes(j) ? 'dec' : 'text', j === 3 || j === 10 ? [...new Set(lkYears().flatMap((y) => lkOf(y).offline?.rows || []).filter((x) => x[0] !== 'TOTAL').map((x) => x[j]).filter(Boolean))] : null, j === 12 ? { wide: 1 } : {}])).filter(Boolean), row, (o) => {
      if (!isDate(o.c0)) return ['c0', 'Tanggal wajib diisi']; if (o.c0.slice(0, 4) !== LKY()) return ['c0', `Tanggal harus di tahun ${LKY()}. Untuk tahun lain, ganti tahunnya dulu.`]; if (!o.c2) return ['c2', 'Nama pembeli wajib diisi'];
      const n = K.map((_, j) => (j === 9 ? o.c7 - o.c8 : o[`c${j}`]));
      if (r && !copy) R[i] = n; else R.splice(t < 0 ? R.length : t, 0, n);
      offTotal(); save('lk'); return null;
    }, { wide: 1, del: r && !copy && (() => offDel(i)), live: (o) => `<div><span>Laba kotor</span><b>${rp((o.c7 || 0) - (o.c8 || 0))}</b></div>` });
  }
  const offDel = (i) => { offRows().R.splice(i, 1); offTotal(); save('lk'); toast('Dihapus. Klik Urungkan untuk mengembalikan.'); };
  function faForm(a = {}) {
    form(a.id ? 'Ubah aset tetap' : 'Aset tetap baru', [['name', 'Jenis aktiva', 'text', null, { wide: 1, ph: 'contoh: Laptop Lenovo' }], ['group', 'Kelompok', 'text', ['INVENTARIS KANTOR', 'KENDARAAN', 'BANGUNAN']], ['date', 'Tanggal perolehan', 'date'], ['qty', 'Qty', 'dec'], ['unit', 'Satuan', 'text'], ['cost', 'Harga perolehan', 'num'], ['life', 'Umur (tahun)', 'dec'], ['rate', 'Tarif penyusutan', 'dec', null, { hint: '0.25 berarti 25% per tahun' }]],
      { group: 'INVENTARIS KANTOR', qty: 1, unit: 'Unit', life: 4, rate: 0.25, ...a }, (o) => { const bad = CHECK.fa(o); if (bad) return bad; const L = LK0().fa || (LK0().fa = []), i = L.findIndex((x) => x.id === a.id); if (a.id && i >= 0) L[i] = o; else L.push({ ...o, id: uid() }); save('lk'); return null; },
      { del: a.id && (() => faDel(a.id)), live: (o) => `<div><span>Penyusutan per bulan</span><b>${rp(o.life > 0 ? o.cost / (o.life * 12) : 0)}</b></div>` });
  }
  const faDel = (id) => { LK0().fa = LK0().fa.filter((x) => x.id !== id); save('lk'); toast('Dihapus. Klik Urungkan untuk mengembalikan.'); };
  function tabLk() {
    const L = LK(), y = LKY(), two = st.lk === 'is' || st.lk === 'bs', mi = +st.ym.slice(5) - 1;
    const months = `<div class="fx-sub">${segs('lkv', [['one', 'Per bulan'], ['year', 'Setahun']])}${st.lkv === 'one' ? `<div class="fx-mon" role="group" aria-label="Bulan">${MON.map((m, i) => `<button type="button" data-act="mon" data-id="${y}-${String(i + 1).padStart(2, '0')}" class="${i === mi ? 'on' : ''}">${m}</button>`).join('')}</div>` : ''}</div>`;
    let body;
    if (two) {
      const gap = st.lk === 'bs' && stmtOk() ? Math.round(L.bs[26].v[mi] - L.bs[50].v[mi]) : null;
      body = months + panel(st.lk === 'is' ? `Laba rugi ${y}` : `Neraca ${y}`, gap === null || st.lkv === 'year' ? '' : `<span class="small">${gap ? `<b class="neg">Aktiva dan hutang + modal selisih ${rp(gap)}</b>` : '<b class="pos">Aktiva = hutang + modal</b>'}</span>`, `${stmt(st.lk)}<p class="fx-note">${stmtOk() ? 'Baris total dihitung otomatis. Laba bersih di laba rugi ikut mengubah laba berjalan di neraca.' : 'Baris total tidak dihitung otomatis karena susunan akunnya berbeda dari Excel.'}</p>`);
    } else if (st.lk === 'fa') {
      const fa = LK0().fa || [];
      body = panel('Aset tetap', `<span class="muted small">${fa.length} aset</span>`, fa.length ? `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Jenis aktiva</th><th>Kelompok</th><th>Tgl perolehan</th><th class="num">Qty</th><th class="num">Harga perolehan</th><th class="num">Umur (th)</th><th class="num">Penyusutan/bln</th><th class="num">Akum. s/d ${MON[mi]}</th><th class="num">Nilai buku</th><th></th></tr></thead><tbody>
        ${fa.map((a) => { const id = `lk~fa~${a.id}`, per = a.cost / Math.max(1, a.life * 12), months2 = Math.max(0, (Number(st.ym.slice(0, 4)) - Number(a.date.slice(0, 4))) * 12 + Number(st.ym.slice(5)) - Number(a.date.slice(5, 7)) + 1), acc = Math.min(a.cost, per * months2);
          return `<tr>${cell(id, 'name', 'text', `<b>${esc(a.name)}</b>`)}${cell(id, 'group', 'text', esc(a.group))}${cell(id, 'date', 'date', dLabel(a.date))}${cell(id, 'qty', 'num', a.qty, 'num')}${mcell(id, 'cost', a.cost)}${cell(id, 'life', 'num', a.life, 'num')}<td class="num">${rp(per)}</td><td class="num">${rp(acc)}</td><td class="num"><b>${rp(a.cost - acc)}</b></td>${acts('fa', a.id)}</tr>`; }).join('')}</tbody></table></div>` : none('Belum ada aset.', 'fa', '+ Aset'));
    } else body = panel(st.lk === 'online' ? 'Sales toko online' : 'Sales offline', '', `${salesTable(st.lk)}<p class="fx-note">${st.lk === 'online' ? 'Kolom total per baris ikut terhitung. Baris total dan OVERALL tidak, jadi ubah juga kalau angkanya berubah.' : 'Laba kotor dan baris TOTAL dihitung otomatis.'}</p>`);
    return `<div class="fx-sub">${segs('lk', [['is', 'Laba rugi'], ['bs', 'Neraca'], ['fa', 'Aset tetap'], ['online', 'Sales online'], ['offline', 'Sales offline']])}<div class="seg" role="group" aria-label="Tahun">${lkYears().map((x) => `<button type="button" data-act="lkYear" data-id="${x}" class="${x === y ? 'on' : ''}" aria-pressed="${x === y}">${x}</button>`).join('')}</div><span class="muted small">${esc(L.asOf ? `Laporan per ${L.asOf}` : '')}</span></div>${body}`;
  }

  // ---------- PPh Unifikasi ----------
  // per masa pajak; with a day picked, only the invoices dated or paid that day
  const pphRows = () => P.pph.rows.filter((r) => r.month === st.ym && (!st.day || r.date === st.day || r.paid === st.day));
  const ppnRows = () => P.ppn.rows.filter((r) => r.month === st.ym && (!st.day || r.date === st.day || r.paid === st.day));
  const hit = (r, keys) => !st.q || keys.map((k) => r[k]).join(' ').toLowerCase().includes(st.q.toLowerCase());
  const dl = (d) => (isDate(d) ? dLabel(d) : esc(d));
  const PPH_F = () => ['Invoice', ['vendor', 'Nama penjual / vendor', 'text', uniq(P.pph.rows, 'vendor'), { wide: 1, hint: 'Vendor yang pernah dicatat: NPWP dan kode objek terisi sendiri.', fill: (v) => { const x = lastFrom(P.pph.rows, 'vendor')(v); return x && { npwp: x.npwp, kode: x.kode, kind: x.kind }; } }], ['npwp', 'NPWP penjual', 'text'], ['faktur', 'No. faktur pajak / invoice', 'text'], ['date', 'Tanggal invoice', 'date'], ['paid', 'Tanggal dibayar', 'date'], ['desc', 'Keterangan', 'text', null, { wide: 1 }],
    'Pajak', ['kind', 'Jenis', 'select', ['PPh 23', 'Pasal 4 ayat 2']], ['kode', 'Kode objek pajak', 'text', uniq([...['24-104-03', '24-104-27', '24-104-33', '24-104-40', '28-403-02'].map((kode) => ({ kode })), ...P.pph.rows], 'kode')], ['dpp', 'DPP / harga jual', 'num'], ['pph', 'PPh dipotong', 'num', null, { hint: 'PPh 23: 2% · Pasal 4 ayat 2: 10% dari DPP. Bisa diganti.' }],
    'Pelaporan', ['month', 'Masa pajak', 'month'], ['status', 'Status', 'select', ['Belum', 'Lapor']], ['bupot', 'No. bukti potong', 'text', null, { wide: 1 }]];
  const pphForm = (r = {}) => form(r.id ? 'Ubah bukti potong' : 'Bukti potong baru', PPH_F(), { month: st.ym, date: st.day, kind: 'PPh 23', status: 'Belum', dpp: 0, pph: 0, ...r }, (o) => upsert('pph', o), { sub: 'PPh Unifikasi', auto: AUTO.pph, del: r.id && (() => drop('pph', r.id)), again: !r.id && (() => pphForm()) });
  function tabPph() {
    const rows = pphRows(), open = rows.filter((r) => r.status !== 'Lapor').length;
    const block = (kind) => {
      const list = rows.filter((r) => r.kind === kind && (st.f !== 'open' || r.status !== 'Lapor') && hit(r, ['vendor', 'desc', 'npwp', 'kode', 'bupot', 'faktur']));
      return panel(kind === 'PPh 23' ? 'PPh 23' : 'PPh Pasal 4 ayat 2 (final)', `<span class="muted small">${list.length} bukti potong</span>`, list.length ? `<div class="table-wrap" data-sc="${kind}"><table class="data fin-t"><thead><tr><th>Vendor</th><th>Keterangan</th><th>Tanggal</th><th class="num">DPP</th><th class="num">PPh</th><th>Status</th><th>No. bupot</th><th>Dibayar</th><th>Kode</th><th>NPWP</th><th></th></tr></thead><tbody>
        ${list.map((r) => { const id = `pph~${r.id}`; return `<tr>${cell(id, 'vendor', 'text', `<b>${esc(r.vendor)}</b>`, 'wrap')}${cell(id, 'desc', 'area', esc(r.desc), 'wrap small')}${cell(id, 'date', 'date', dl(r.date))}${mcell(id, 'dpp', r.dpp)}${mcell(id, 'pph', r.pph, 'strong')}${cell(id, 'status', 'sel-status', `<span class="fin-tag ${r.status === 'Lapor' ? 'ok' : 'wait'}">${esc(r.status)}</span>`)}${cell(id, 'bupot', 'text', esc(r.bupot), 'small')}${cell(id, 'paid', 'date', dl(r.paid), 'small')}${cell(id, 'kode', 'text', esc(r.kode), 'small')}${cell(id, 'npwp', 'text', esc(r.npwp), 'small')}${acts('pph', r.id)}</tr>`; }).join('')}
        </tbody><tfoot><tr><td>Total</td><td></td><td></td><td class="num">${rp(sum(list, (r) => r.dpp))}</td><td class="num">${rp(sum(list, (r) => r.pph))}</td><td colspan="6"></td></tr></tfoot></table></div>` : none(st.q || st.f === 'open' ? 'Tidak ada yang cocok.' : `Belum ada di ${perLabel()}.`), `pph-${kind}`);
    };
    return `<div class="kpis">${kpi('Total PPh Unifikasi', rp(sum(rows, (r) => r.pph)), `masa ${ymLabel(st.ym)}`, 'hero')}${kpi('PPh 23', rp(sum(rows.filter((r) => r.kind === 'PPh 23'), (r) => r.pph)))}${kpi('PPh 4 ayat 2', rp(sum(rows.filter((r) => r.kind !== 'PPh 23'), (r) => r.pph)))}${kpi('Belum lapor', String(open), 'bukti potong')}</div>
      ${chips([['all', `Semua (${rows.length})`], ['open', `Belum lapor (${open})`]])}${block('PPh 23')}${block('Pasal 4 ayat 2')}`;
  }

  // ---------- PPN ----------
  const PPN_KINDS = ['Keluaran', 'Masukan', 'Masukan tidak dikreditkan', 'Impor BKP'];
  const PPN_F = () => ['Faktur', ['kind', 'Jenis faktur', 'select', PPN_KINDS], ['month', 'Masa pajak', 'month'], ['name', 'Nama perusahaan', 'text', uniq(P.ppn.rows, 'name'), { wide: 1, hint: 'Perusahaan yang pernah dicatat: NPWP terisi sendiri.', fill: (v) => { const x = lastFrom(P.ppn.rows, 'name')(v); return x && { npwp: x.npwp }; } }], ['npwp', 'NPWP', 'text'], ['date', 'Tanggal', 'date'], ['invoice', 'No. invoice', 'text'], ['faktur', 'No. faktur pajak', 'text'],
    'Nilai', ['dpp', 'DPP', 'num'], ['dppLain', 'DPP nilai lain', 'num', null, { hint: '11/12 dari DPP. Bisa diganti.' }], ['ppn', 'PPN', 'num', null, { hint: '12% dari DPP nilai lain. Bisa diganti, misalnya tarif 1,1%.' }],
    'Pembayaran', ['paid', 'Invoice dibayar', 'date'], ['bupot', 'No. bupot', 'text']];
  const ppnForm = (r = {}) => form(r.id ? 'Ubah faktur pajak' : 'Faktur pajak baru', PPN_F(), { month: st.ym, date: st.day, kind: 'Masukan', dpp: 0, dppLain: 0, ppn: 0, ...r }, (o) => upsert('ppn', o), { auto: AUTO.ppn, focus: 'name', del: r.id && (() => drop('ppn', r.id)), again: !r.id && ((o) => ppnForm({ kind: o.kind })) });
  function tabPpn() {
    const rows = ppnRows(), t = (k) => sum(rows.filter((r) => r.kind === k), (r) => r.ppn);
    const kb = t('Keluaran') - t('Masukan') - t('Impor BKP');
    return `<div class="kpis">${kpi(kb >= 0 ? 'PPN kurang bayar' : 'PPN lebih bayar', rp(Math.abs(kb)), `masa ${ymLabel(st.ym)} · status NON PKP`, 'hero')}${kpi('PPN keluaran', rp(t('Keluaran')))}${kpi('PPN masukan dikreditkan', rp(t('Masukan') + t('Impor BKP')))}${kpi('Faktur', String(rows.length))}</div>
      ${PPN_KINDS.map((k) => { const all = rows.filter((r) => r.kind === k), list = all.filter((r) => hit(r, ['name', 'npwp', 'invoice', 'faktur', 'bupot'])); if (!all.length && k !== 'Keluaran' && k !== 'Masukan') return '';
        return panel(`Faktur pajak ${k.toLowerCase()}`, `<span class="muted small">${list.length} faktur</span>`, list.length ? `<div class="table-wrap" data-sc="${k}"><table class="data fin-t"><thead><tr><th>Nama perusahaan</th><th>Tanggal</th><th>No. invoice</th><th>No. faktur</th><th class="num">DPP</th><th class="num">DPP nilai lain</th><th class="num">PPN</th><th>Dibayar</th><th>NPWP</th><th></th></tr></thead><tbody>
        ${list.map((r) => { const id = `ppn~${r.id}`; return `<tr>${cell(id, 'name', 'text', `<b>${esc(r.name)}</b>`, 'wrap')}${cell(id, 'date', 'date', dl(r.date))}${cell(id, 'invoice', 'text', esc(r.invoice), 'small')}${cell(id, 'faktur', 'text', esc(r.faktur), 'small')}${mcell(id, 'dpp', r.dpp)}${mcell(id, 'dppLain', r.dppLain)}${mcell(id, 'ppn', r.ppn, 'strong')}${cell(id, 'paid', 'date', dl(r.paid), 'small')}${cell(id, 'npwp', 'text', esc(r.npwp), 'small')}${acts('ppn', r.id)}</tr>`; }).join('')}
        </tbody><tfoot><tr><td>Total</td><td></td><td></td><td></td><td class="num">${rp(sum(list, (r) => r.dpp))}</td><td class="num">${rp(sum(list, (r) => r.dppLain))}</td><td class="num">${rp(sum(list, (r) => r.ppn))}</td><td colspan="3"></td></tr></tfoot></table></div>` : none(st.q ? 'Tidak ada yang cocok.' : `Belum ada di ${perLabel()}.`), `ppn-${k}`); }).join('')}`;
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
  const PAY_F = () => ['Karyawan', ['name', 'Nama', 'text', uniq(P.payroll.staff || [], 'name'), { hint: 'Karyawan lama: gaji dan BPJS diisi dari bulan terakhir.', fill: (v) => { const s = staffOf(v), x = lastFrom([...P.payroll.rows].sort((a, b) => a.month.localeCompare(b.month)), 'name')(v); return x ? { role: x.role, ptkp: x.ptkp, base: x.base, allow: x.allow, tkBase: x.tkBase, kesBase: x.kesBase, bpjsCut: x.bpjsCut } : s.name && { role: s.role, ptkp: s.ptkp }; } }], ['role', 'Jabatan', 'text'], ['status', 'Status kerja', 'select', ['Aktif', 'Resign']], ['ptkp', 'Status PTKP', 'select', Object.keys(PAR().ptkp || { TK0: 1 })],
    ['start', 'Mulai kerja', 'date', null, { hint: 'Isi hanya kalau masuk bulan ini.' }], ['end', 'Akhir kerja', 'date', null, { hint: 'Isi hanya kalau resign bulan ini.' }],
    'Penghasilan', ['base', 'Gaji pokok sebulan', 'num'], ['allow', 'Tunjangan lain', 'num'], ['ot', 'Lembur', 'num'], ['thr', 'THR / bonus', 'num'], ['taxAllow', 'Tunjangan PPh 21', 'num'],
    'Potongan & BPJS', ['deduct', 'Potongan lain', 'num', null, { hint: 'Pinjaman dan sejenisnya.' }], ['bpjsCut', 'Potong iuran BPJS karyawan?', 'select', ['Ya', 'Tidak']], ['tkBase', 'Dasar BPJS Ketenagakerjaan', 'num', null, { hint: 'Kosong berarti tidak ikut.' }], ['kesBase', 'Dasar BPJS Kesehatan', 'num', null, { hint: 'Kosong berarti tidak ikut.' }],
    ['pphManual', 'PPh 21 manual', 'blank', null, { hint: 'Kosong berarti dihitung otomatis (TER).' }], ['note', 'Catatan', 'area']];
  const payForm = (r = {}) => form(r.id ? `Gaji ${r.name}` : 'Tambah karyawan bulan ini', PAY_F(), { month: st.ym, status: 'Aktif', base: 0, ot: 0, allow: 0, thr: 0, taxAllow: 0, deduct: 0, tkBase: 0, kesBase: 0, bpjsCut: 'Ya', pphManual: '', ptkp: 'TK0', start: '', end: '', ...r }, (o) => (o.start && o.end && o.start > o.end ? ['end', 'Akhir kerja lebih awal dari mulai kerja'] : upsert('payroll', o)),
    { sub: ymLabel(r.month || st.ym), wide: 1, del: r.id && (() => drop('payroll', r.id)), live: (o) => { const c = calc(o); return `<div><span>Bruto</span><b>${rp(c.bruto)}</b></div><div><span>PPh 21${c.rate === null ? ' manual' : ''}</span><b>${rp(c.pph)}</b></div><div><span>BPJS karyawan</span><b>${rp(c.jht + c.jp + c.kesE)}</b></div><div class="main"><span>Take home pay</span><b>${rp(c.thp)}</b></div>`; } });
  const staffForm = (s = {}, back = staffList) => { const S = P.payroll.staff || (P.payroll.staff = []); form(s.id ? 'Ubah karyawan' : 'Karyawan baru', [['name', 'Nama', 'text'], ['role', 'Jabatan', 'text'], ['taxId', 'NIK / NPWP / paspor', 'text'], ['ptkp', 'Status PTKP', 'select', ['TK0', 'TK1', 'TK2', 'TK3', 'K0', 'K1', 'K2', 'K3']], ['wna', 'Kewarganegaraan', 'select', [['T', 'WNI'], ['Y', 'WNA']]], ['tax', 'Pajak', 'select', ['PPh 21 TER', 'Tidak dipotong']], ['status', 'Status kerja', 'select', ['Aktif', 'Resign']], ['resign', 'Keterangan resign', 'text'], ['note', 'Catatan', 'area']],
    { ptkp: 'TK0', wna: 'T', tax: 'PPh 21 TER', status: 'Aktif', ...s }, (o) => { if (!o.name) return ['name', 'Nama wajib diisi']; const i = S.findIndex((x) => x.id === o.id); if (o.id && i >= 0) S[i] = o; else S.push({ ...o, id: uid() }); save('payroll'); setTimeout(back); return null; }, { del: s.id && (() => { S.splice(S.findIndex((x) => x.id === s.id), 1); save('payroll'); back(); }) }); };
  function staffList() {
    $$('.fin-pop.fx').forEach((x) => x.remove());
    const el = document.createElement('div'); el.className = 'fin-pop fx';
    const S = P.payroll.staff || [];
    el.innerHTML = `<div class="fin-card wide"><header><div><h2>Data karyawan</h2><p>PTKP dan pajak di sini dipakai untuk menghitung PPh 21.</p></div><button type="button" class="icon-btn" data-x aria-label="Tutup">✕</button></header>
      <div class="fx-body"><div class="table-wrap"><table class="data fin-t"><thead><tr><th>Nama</th><th>Jabatan</th><th>PTKP</th><th>Warga</th><th>Pajak</th><th>Status</th><th></th></tr></thead><tbody>
      ${S.map((s) => `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.role)}</td><td>${esc(s.ptkp)}</td><td>${s.wna === 'Y' ? 'WNA' : 'WNI'}</td><td>${esc(s.tax)}</td><td><span class="fin-tag ${s.status === 'Resign' ? 'wait' : 'ok'}">${esc(s.status)}</span></td><td class="fx-acts"><button type="button" data-st="${esc(s.id)}" title="Ubah" aria-label="Ubah ${esc(s.name)}">${PEN}</button></td></tr>`).join('')}</tbody></table></div></div>
      <footer><span style="flex:1"></span><button type="button" class="btn primary" data-new>+ Karyawan</button></footer></div>`;
    document.body.appendChild(el);
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-x]')) return el.remove(); const b = e.target.closest('[data-st]'); if (b) staffForm(S.find((s) => s.id === b.dataset.st)); else if (e.target.closest('[data-new]')) staffForm(); });
  }
  function tabPay() {
    const all = P.payroll.rows.filter((r) => r.month === st.ym), rows = all.filter((r) => hit(r, ['name', 'role', 'note'])).map((r) => ({ r, c: calc(r) }));
    const T = (f) => sum(rows, f), months = [...new Set(P.payroll.rows.map((r) => r.month))].sort(), prev = months.filter((m) => m < st.ym).pop();
    const year = st.ym.slice(0, 4), ytd = P.payroll.rows.filter((r) => r.month.slice(0, 4) === year && r.month <= st.ym).map(calc);
    return `<div class="kpis">${kpi('Take home pay', rp(T((x) => x.c.thp)), `${rows.length} karyawan`, 'hero')}${kpi('Gaji & tunjangan dibayar', rp(T((x) => x.c.paid + x.r.ot + x.r.thr)))}${kpi('Penghasilan bruto', rp(T((x) => x.c.bruto)))}${kpi('PPh 21', rp(T((x) => x.c.pph)), `sejak Januari ${year}: ${rp(sum(ytd, (c) => c.pph))}`)}</div>
      ${panel(`Rekap gaji ${ymLabel(st.ym)}`, '<button class="btn sm" type="button" data-act="staff">Data karyawan</button>', rows.length ? `<div class="table-wrap" data-sc="pay"><table class="data fin-t fx-pay"><thead><tr><th>Nama</th><th class="num">Take home pay</th><th>Status</th><th class="num">Gaji pokok</th><th class="num">Tunjangan</th><th class="num">Lembur</th><th class="num">THR / bonus</th><th class="num">Potongan</th><th class="num">Bruto</th><th class="num">PPh 21</th><th class="num">BPJS karyawan</th><th></th></tr></thead><tbody>
        ${rows.map(({ r, c }) => { const id = `payroll~${r.id}`; return `<tr><td><b>${esc(r.name)}</b><br><span class="muted small">${esc(r.role)}${c.days === null ? '' : ` · ${c.days} hari kerja`}${r.note ? ` · ${esc(r.note)}` : ''}</span></td><td class="num"><b>${rp(c.thp)}</b></td>${cell(id, 'status', 'sel-work', `<span class="fin-tag ${r.status === 'Resign' ? 'wait' : 'ok'}">${esc(r.status)}</span>`)}${mcell(id, 'base', r.base)}${mcell(id, 'allow', r.allow)}${mcell(id, 'ot', r.ot)}${mcell(id, 'thr', r.thr)}${mcell(id, 'deduct', r.deduct)}<td class="num">${rp(c.bruto)}</td><td class="num" title="PTKP ${esc(r.ptkp || staffOf(r.name).ptkp || '')} · TER ${c.cat}">${rp(c.pph)}<br><span class="muted small">${c.rate === null ? 'manual' : `${(c.rate * 100).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}%`}</span></td><td class="num">${rp(c.jht + c.jp + c.kesE)}</td>${acts('payroll', r.id)}</tr>`; }).join('')}
        </tbody><tfoot><tr><td>Total</td><td class="num">${rp(T((x) => x.c.thp))}</td><td></td><td class="num">${rp(T((x) => x.r.base))}</td><td class="num">${rp(T((x) => x.r.allow))}</td><td class="num">${rp(T((x) => x.r.ot))}</td><td class="num">${rp(T((x) => x.r.thr))}</td><td class="num">${rp(T((x) => x.r.deduct))}</td><td class="num">${rp(T((x) => x.c.bruto))}</td><td class="num">${rp(T((x) => x.c.pph))}</td><td class="num">${rp(T((x) => x.c.jht + x.c.jp + x.c.kesE))}</td><td></td></tr></tfoot></table></div><p class="fx-note">Bruto, PPh 21 (TER), BPJS, dan THP dihitung otomatis dengan rumus Excel. BPJS, PTKP, dan tanggal masuk atau resign ada di tombol pensil.</p>`
        : `<div class="fx-none"><p>${all.length ? 'Tidak ada yang cocok.' : `Belum ada gaji di ${ymLabel(st.ym)}.`}</p>${!all.length && prev ? `<button class="btn primary" type="button" data-act="copypay">Salin dari ${ymLabel(prev)}</button>` : ''}</div>`)}
      ${panel(`Rekap tahunan ${year}`, '', `<div class="table-wrap"><table class="data fin-t"><thead><tr><th>Bulan</th><th class="num">Karyawan</th><th class="num">Bruto</th><th class="num">PPh 21</th><th class="num">BPJS perusahaan</th><th class="num">Take home pay</th></tr></thead><tbody>
        ${months.filter((m) => m.slice(0, 4) === year).map((m) => { const cs = P.payroll.rows.filter((r) => r.month === m).map(calc); return `<tr class="click${m === st.ym ? ' on' : ''}" data-act="mon" data-id="${m}"><td>${ymLabel(m)}</td><td class="num">${cs.length}</td><td class="num">${rp(sum(cs, (c) => c.bruto))}</td><td class="num">${rp(sum(cs, (c) => c.pph))}</td><td class="num">${rp(sum(cs, (c) => c.jkk + c.jkm + c.kes))}</td><td class="num">${rp(sum(cs, (c) => c.thp))}</td></tr>`; }).join('')}</tbody></table></div>`, 'pay-year')}`;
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
    const IS = lkOf(y)?.is || [], find = (re) => IS.find((r) => re.test(r.name));
    const rev = find(/^I\. PENDAPATAN/i), net = [...IS].reverse().find((r) => /LABA|RUGI/i.test(r.name) && /BERSIH|SETELAH/i.test(r.name)) || IS.at(-1);
    const pph = sum(P.pph.rows.filter((r) => r.month === ym), (r) => r.pph), pay = P.payroll.rows.filter((r) => r.month === ym).map(calc);
    const ppnIn = sum(P.ppn.rows.filter((r) => r.month === ym && r.kind === 'Masukan'), (r) => r.ppn);
    const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`).filter((m) => m <= today().slice(0, 7));
    const per = months.map((m) => { const s = cashSummary(m); return { m, in: sum(s, (x) => x.in), out: sum(s, (x) => x.out), close: sum(s, (x) => x.close) }; });
    const lastCash = P.cash.rows.reduce((a, r) => (r.date > a ? r.date : a), ''), lastJ = P.journal.rows.reduce((a, r) => (r.date > a ? r.date : a), '');
    const unj = P.cash.rows.filter((r) => r.date.slice(0, 7) === ym).length, jn = entries(ym).length;
    const pphOpen = P.pph.rows.filter((r) => r.status !== 'Lapor').length;
    const payMonths = new Set(P.payroll.rows.map((r) => r.month));
    const lm = addMonth(today().slice(0, 7), -1), lkDone = !!lkOf(lm.slice(0, 4))?.is?.some((r) => /^I\. PENDAPATAN/i.test(r.name) && r.v[+lm.slice(5) - 1]);
    const todo = [
      [lastCash >= today() || lastCash >= B.addDays(today(), -1), 'Input kas harian (Daily Report)', `transaksi terakhir ${dLabel(lastCash) || '–'}`, 'cash'],
      [lastJ >= B.addDays(today(), -3), 'Jurnal transaksi kas & bank', `jurnal terakhir ${dLabel(lastJ) || '–'} · bulan ini ${jn} jurnal dari ${unj} transaksi kas`, 'journal'],
      [pphOpen === 0, 'Bukti potong PPh Unifikasi', pphOpen ? `${pphOpen} belum ada no. bupot` : 'semua sudah lapor', 'pph'],
      [P.ppn.rows.some((r) => r.month === addMonth(today().slice(0, 7), -1)), 'Rekap PPN bulan lalu', `masa ${ymLabel(addMonth(today().slice(0, 7), -1))}`, 'ppn'],
      [payMonths.has(addMonth(today().slice(0, 7), -1)), 'Rekap gaji & PPh 21 bulan lalu', `masa ${ymLabel(addMonth(today().slice(0, 7), -1))}`, 'pay'],
      [lkDone, 'Laporan keuangan bulan lalu', `${ymLabel(lm)} ${lkDone ? 'sudah terisi' : 'belum diisi'}`, 'lk'],
    ];
    const quick = [['cash', '+ Transaksi kas'], ['journal', '+ Jurnal'], ['pph', '+ Bukti potong PPh'], ['ppn', '+ Faktur PPN']];
    return `<div class="fx-sub">${quick.map(([k, l]) => `<button type="button" class="btn" data-act="add" data-k="${k}">${l}</button>`).join('')}</div>
      <div class="kpis">${kpi('Total kas & bank', rpS(sum(S, (b) => b.close)), `akhir ${perLabel()}`, 'hero')}${S.map((b) => kpi(esc(b.name), rpS(b.close), `masuk ${rpS(b.in)} · keluar ${rpS(b.out)}`)).join('')}</div>
      <div class="fx-task"><div>${panel('Yang perlu dikerjakan', `<span class="muted small">${todo.filter((t) => t[0]).length} dari ${todo.length} beres</span>`, `<ul class="fx-todo">${todo.map(([ok, t, s, tab]) => `<li class="${ok ? 'ok' : ''}"><button type="button" data-go="${tab}"><i>${ok ? '✓' : '!'}</i><span><b>${t}</b><small>${esc(s)}</small></span></button></li>`).join('')}</ul>`)}</div>
      <div>${panel(`Keuangan ${ymLabel(ym)}`, '', `<dl class="fx-dl">${[['Pendapatan', rev?.v[mi] ? rp(rev.v[mi]) : 'belum diisi', 'laporan keuangan'], ['Laba (rugi) bersih', net?.v[mi] ? rp(net.v[mi]) : 'belum diisi', 'laporan keuangan'], ['PPh Unifikasi', rp(pph), 'dipotong'], ['PPh 21', rp(sum(pay, (c) => c.pph)), 'dari gaji'], ['PPN masukan', rp(ppnIn), ''], ['Gaji dibayar (THP)', rp(sum(pay, (c) => c.thp)), `${pay.length} karyawan`]].map(([k, v, h]) => `<div><dt>${k}${h ? `<small>${h}</small>` : ''}</dt><dd>${v}</dd></div>`).join('')}</dl>`)}</div></div>
      ${panel(`Kas masuk & keluar ${y}`, '', bars([{ name: 'Masuk', cls: 'fk-in', v: per.map((x) => x.in) }, { name: 'Keluar', cls: 'fk-out', v: per.map((x) => x.out) }], per.map((x) => MON[+x.m.slice(5) - 1]), rpS), 'sum-flow')}
      ${panel(`Saldo kas akhir bulan ${y}`, '', bars([{ name: 'Saldo akhir', cls: 'fk-bal', v: per.map((x) => x.close) }], per.map((x) => MON[+x.m.slice(5) - 1]), rpS), 'sum-bal')}
      ${rev ? panel(`Pendapatan dan laba ${y}`, '', bars([{ name: 'Pendapatan', cls: 'fk-in', v: rev.v.slice(0, months.length) }, { name: 'Laba (rugi) bersih', cls: 'fk-bal', v: (net?.v || []).slice(0, months.length) }], months.map((m) => MON[+m.slice(5) - 1]), rpS), 'sum-lk') : ''}`;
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
    const d = taskDay(), rec = taskRec(d), L = taskList(), S = cashSummary(d.slice(0, 7), d), done = L.filter((t) => rec.done.includes(t.id)).length, all = done === L.length;
    const GO = { hana: 'cash', bca: 'cash', cashbox: 'cash', voucher: 'cash', mp: 'cash', journal: 'journal', tax: 'pph' }, by = rec.by === 'Owner' ? 'Admin' : rec.by;
    return `<div class="fx-task"><div>${panel(d === today() ? 'Tugas hari ini' : `Tugas ${dLabel(d)}`, `<button class="btn sm${all ? '' : ' primary'}" type="button" data-act="allTask">${all ? 'Kosongkan semua' : 'Ceklis semua'}</button><button class="btn sm" type="button" data-act="taskList">Atur daftar</button>`,
      `<div class="fx-prog"><div><b>${done} dari ${L.length} selesai</b><span class="muted small">${by ? `diisi ${esc(by)}` : 'belum diisi'}</span></div><progress max="${L.length}" value="${done}"></progress></div>
      <ul class="fx-tasks">${L.map((t) => { const ok = rec.done.includes(t.id), h = taskHint(t.id, d);
        return `<li class="${ok ? 'ok' : ''}"><label><input type="checkbox" data-task="${esc(t.id)}" data-keep="t-${esc(t.id)}"${ok ? ' checked' : ''}><span><b>${esc(t.label)}</b>${h ? `<small>${esc(h)}</small>` : ''}</span></label>${GO[t.id] ? `<button type="button" class="btn sm" data-act="goDay" data-id="${GO[t.id]}" data-acc="${{ hana: 'hana', bca: 'bca', cashbox: 'cash' }[t.id] || 'all'}">Buka</button>` : ''}
          <input class="fx-tnote" data-tnote="${esc(t.id)}" aria-label="Catatan" placeholder="Tambah catatan" value="${esc(rec.note?.[t.id] || '')}"></li>`; }).join('')}</ul>`)}</div>
      <div>${panel('Cocokkan saldo', '', `<p class="fx-note top">Isi saldo dari rekening koran atau internet banking.</p>${S.map((b) => { const bank = rec.rec?.[b.id], diff = bank === undefined || bank === '' ? null : Number(bank) - b.close;
        return `<div class="fx-recon"><div><b>${esc(b.name)}</b><span class="muted small">masuk ${rpS(b.in)} · keluar ${rpS(b.out)}</span></div><dl><dt>Saldo di web</dt><dd>${rp(b.close)}</dd><dt>Saldo bank</dt><dd><div class="fx-rp"><i>Rp</i><input data-rec="${esc(b.id)}" aria-label="Saldo bank ${esc(b.name)}" placeholder="isi saldo" value="${bank === undefined ? '' : num(bank) || '0'}"></div></dd><dt>Selisih</dt><dd>${diff === null ? '<span class="muted">belum diisi</span>' : diff ? `<b class="neg">${rp(diff)}</b>` : '<b class="pos">Cocok</b>'}</dd></dl></div>`; }).join('')}`)}</div></div>`;
  }
  // the daily task is saved at every tick, note or balance
  function setTask(change) {
    const d = taskDay(), rows = P.tasks.rows, old = taskRec(d), rec = { done: [...old.done], note: { ...(old.note || {}) }, rec: { ...(old.rec || {}) } };
    change(rec);
    const i = rows.findIndex((r) => r.date === d), n = { id: d, date: d, ...rec, by: window.A.me?.user?.name || '' };
    if (i >= 0) rows[i] = n; else rows.push(n);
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
    const d = taskDay(), rec = taskRec(d), day = st.day, R = window.PdfReport;
    let report, S;
    st.day = d; // the report is about this one date
    try { report = R.capture(pdf); S = cashSummary(d.slice(0, 7), d); } finally { st.day = day; }
    if (!report) return;
    const L = taskList().filter((t) => t.id !== 'report'), row = (t, i) => `${i + 1}. ${t.label}${rec.note?.[t.id] ? ` (${rec.note[t.id]})` : ''}`; // `report` is this message
    const ok = L.filter((t) => rec.done.includes(t.id)), no = L.filter((t) => !rec.done.includes(t.id));
    const text = [`*Daily report Finance · ${dLabel(d)}*`, `Dibuat oleh: ${(rec.by === 'Owner' ? 'Admin' : rec.by) || window.A.me?.user?.name || '–'}`, '', '*Kas & bank*', ...S.map((b) => `${b.name}: ${R.rp(b.close)} (masuk ${R.rp(b.in)}, keluar ${R.rp(b.out)})`), `Total: ${R.rp(sum(S, (b) => b.close))}`,
      ...(ok.length ? ['', `*Tugas selesai (${ok.length} dari ${L.length})*`, ...ok.map(row)] : []), ...(no.length ? ['', '*Belum dikerjakan*', ...no.map(row)] : [])].join('\n');
    await window.ChatShare.open({ board: 'dailytask_fin', text, report, onSent: () => {
      if (st.tab === 'task' && taskDay() === d && taskList().some((t) => t.id === 'report') && !taskRec(d).done.includes('report')) setTask((r) => r.done.push('report'));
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
  const none = (text, kind, label) => `<div class="fx-none"><p>${text}</p>${kind ? `<button type="button" class="btn primary" data-act="add" data-k="${kind}">${label}</button>` : ''}</div>`;
  const segs = (key, list) => `<div class="seg">${list.map(([k, l]) => `<button type="button" data-act="set" data-key="${key}" data-id="${k}" class="${st[key] === k ? 'on' : ''}" aria-pressed="${st[key] === k}">${l}</button>`).join('')}</div>`;
  const chips = (list) => `<div class="fx-sub">${segs('f', list)}</div>`;
  const GROUPS = [['Harian', [['sum', 'Ringkasan'], ['task', 'Daily task'], ['cash', 'Kas harian']]], ['Pembukuan', [['journal', 'Jurnal'], ['lk', 'Laporan keuangan']]], ['Pajak', [['pph', 'PPh Unifikasi'], ['ppn', 'PPN']]], ['Karyawan', [['pay', 'Gaji & PPh 21']]]];
  const monthsOf = { cash: () => P.cash.rows.map((r) => r.date.slice(0, 7)), journal: () => P.journal.rows.map((r) => r.date.slice(0, 7)), pph: () => P.pph.rows.map((r) => r.month), ppn: () => P.ppn.rows.map((r) => r.month), pay: () => P.payroll.rows.map((r) => r.month) };
  const FORMS = { cash: [cashForm, (id) => P.cash.rows.find((r) => r.id === id)], pph: [pphForm, (id) => P.pph.rows.find((r) => r.id === id)], ppn: [ppnForm, (id) => P.ppn.rows.find((r) => r.id === id)], payroll: [payForm, (id) => P.payroll.rows.find((r) => r.id === id)], coa: [coaForm, (id) => P.coa.rows.find((r) => r.code === id)], fa: [faForm, (id) => LK0().fa.find((r) => r.id === id)] };
  const SEARCH = { cash: 'Cari keterangan atau voucher', journal: 'Cari keterangan atau akun', pph: 'Cari vendor atau bupot', ppn: 'Cari perusahaan atau faktur', pay: 'Cari karyawan' };
  function adder() { // the main button of the tab
    if (st.tab === 'cash') return ['cash', '+ Transaksi']; if (st.tab === 'pph') return ['pph', '+ Bukti potong']; if (st.tab === 'ppn') return ['ppn', '+ Faktur']; if (st.tab === 'pay') return ['payroll', '+ Karyawan'];
    if (st.tab === 'journal') return st.jview === 'list' ? ['journal', '+ Jurnal'] : st.jview === 'coa' ? ['coa', '+ Akun'] : null;
    if (st.tab === 'lk') return st.lk === 'fa' ? ['fa', '+ Aset'] : st.lk === 'offline' && LK().offline?.cols ? ['offline', '+ Sales offline'] : null;
    return null;
  }
  function bar() {
    if (st.tab === 'lk') { const a = adder(); return a ? `<div class="fx-bar"><span style="flex:1"></span><button type="button" class="btn primary" data-act="add" data-k="${a[0]}">${a[1]}</button></div>` : ''; }
    const arrow = (n, l) => `<button type="button" class="fx-ar${n > 0 ? ' r' : ''}" data-act="${st.tab === 'task' ? 'day' : 'month'}" data-id="${n}" aria-label="${l}">${CHEV}</button>`, a = adder(), has = SEARCH[st.tab] && !(st.tab === 'journal' && st.jview === 'tb');
    const left = st.tab === 'task' ? `<div class="fx-per">${arrow(-1, 'Hari sebelumnya')}<input type="date" id="finDay" aria-label="Tanggal" value="${taskDay()}">${arrow(1, 'Hari berikutnya')}</div>${taskDay() === today() ? '' : '<button type="button" class="btn sm" data-act="today">Hari ini</button>'}`
      : `<div class="fx-per">${arrow(-1, 'Bulan sebelumnya')}${monthSel((monthsOf[st.tab] || monthsOf.cash)())}${arrow(1, 'Bulan berikutnya')}</div>${st.tab === 'pay' || (st.tab === 'journal' && st.jview !== 'list') ? '' : `<label class="fx-day"><span>Tanggal</span><input type="date" id="finDay" value="${st.day}" min="${st.ym}-01" max="${eom(st.ym)}"></label>${st.day ? '<button class="btn sm" type="button" data-act="allDays">Sebulan penuh</button>' : ''}`}`;
    return `<div class="fx-bar">${left}<span style="flex:1"></span>${has ? `<input type="search" id="finQ" aria-label="Cari" placeholder="${SEARCH[st.tab]}" value="${esc(st.q)}">` : ''}${monthsOf[st.tab] ? '<button class="btn" type="button" data-act="csv">CSV</button>' : ''}${a ? `<button type="button" class="btn primary" data-act="add" data-k="${a[0]}">${a[1]}</button>` : ''}</div>`;
  }
  function draw() { if (ed || ptr) { stale = true; return; } paint(); }
  function paint() {
    stale = false;
    const v = $('#view-fin'); if (!v || !P) return;
    const body = { sum: tabSum, task: tabTask, cash: tabCash, journal: tabJournal, lk: tabLk, pph: tabPph, ppn: tabPpn, pay: tabPay }[st.tab]();
    // keep what is typed, the focus and the scroll position
    const f = document.activeElement, fk = v.contains(f) && ['data-ed', 'data-keep', 'data-tnote', 'data-rec', 'data-act'].map((a) => (f.hasAttribute(a) ? `[${a}="${CSS.escape(f.getAttribute(a))}"]${f.dataset.id ? `[data-id="${CSS.escape(f.dataset.id)}"]` : ''}` : '')).find(Boolean), same = paint.tab === st.tab;
    const keep = same ? Object.fromEntries($$('.fx-new [data-keep]', v).filter((x) => x.type !== 'date' && x.value).map((x) => [x.dataset.keep, x.value])) : {}, sc = same ? Object.fromEntries($$('[data-sc]', v).map((x) => [x.dataset.sc, [x.scrollLeft, x.scrollTop]])) : {};
    v.style.minHeight = same ? `${v.offsetHeight}px` : '';
    const open = P.pph.rows.filter((r) => r.status !== 'Lapor').length;
    v.innerHTML = `<header class="fx-top"><div><h1>Finance</h1><p class="muted small">PT GTS Ballop Indonesia</p></div><div class="fx-side"><span id="finSave" role="status"></span><button class="btn sm" id="finUndo" type="button" data-act="undo">Urungkan</button><button class="btn sm" type="button" data-act="pdf">PDF</button><button class="btn sm primary" id="finChat" type="button" data-act="chat">Kirim daily report</button></div></header>
      <nav class="fx-nav" aria-label="Bagian finance">${GROUPS.map(([g, L]) => `<div><small>${g}</small><p>${L.map(([k, l]) => `<button type="button" data-tab="${k}" class="${st.tab === k ? 'on' : ''}"${st.tab === k ? ' aria-current="page"' : ''}>${l}${k === 'pph' && open ? ` <i title="Belum lapor">${open}</i>` : ''}</button>`).join('')}</p></div>`).join('')}</nav>${bar()}${body}`;
    $$('.fx-new .rp, [data-rec]', v).forEach(money);
    $$('.fx-new [data-keep]', v).forEach((x) => { if (keep[x.dataset.keep]) x.value = keep[x.dataset.keep]; });
    $$('[data-sc]', v).forEach((x) => { if (sc[x.dataset.sc]) [x.scrollLeft, x.scrollTop] = sc[x.dataset.sc]; });
    v.style.minHeight = ''; paint.tab = st.tab; status();
    if (fk) $(fk, v)?.focus({ preventScroll: true });
  }
  const go = (tab) => { st.tab = tab; st.q = ''; st.f = 'all'; draw(); };
  const shiftDay = (d, n) => B.addDays(d, n);
  const ACT = {
    retry: () => flush(failed), undo: undoLast, pdf: () => pdf(),
    // from another tab it opens today's daily task first, so what is sent is what is on screen
    chat: () => { if (st.tab !== 'task') { st.ym = today().slice(0, 7); st.day = today(); go('task'); } sendChat().catch((e) => toast(e.message, true)); },
    set: (b) => { st[b.dataset.key] = b.dataset.id; if (b.dataset.key !== 'f') { st.q = ''; st.f = 'all'; } draw(); },
    // the current month, or the last month of that year with income, or January
    lkYear: (b) => { const y = b.dataset.id, v = lkOf(y).is?.[0]?.v || [], last = v.reduce((a, x, i) => (x ? i : a), 0); st.ym = y === today().slice(0, 4) && !last ? today().slice(0, 7) : `${y}-${String(last + 1).padStart(2, '0')}`; st.day = ''; draw(); },
    mon: (b) => { st.ym = b.dataset.id; st.day = ''; draw(); }, month: (b) => { st.ym = addMonth(st.ym, +b.dataset.id); st.day = ''; draw(); },
    day: (b) => { st.day = shiftDay(taskDay(), +b.dataset.id); st.ym = st.day.slice(0, 7); draw(); }, today: () => { st.day = today(); st.ym = st.day.slice(0, 7); draw(); }, allDays: () => { st.day = ''; draw(); },
    acc: (b) => { st.acc = b.dataset.id; draw(); }, bank: (b) => bankForm(b.dataset.id), quick: (b) => quickAdd(b.closest('tr')), staff: () => staffList(), csv: () => exportCsv(),
    shut: (b) => { const p = b.closest('[data-pk]'), on = p.classList.toggle('shut'); b.setAttribute('aria-expanded', !on); if (on) shut.add(p.dataset.pk); else shut.delete(p.dataset.pk); try { localStorage.setItem('ballopFinShut', JSON.stringify([...shut])); } catch { /* private mode */ } },
    add: (b) => { const k = b.dataset.k; if (k === 'journal') entryForm(); else if (k === 'offline') offForm(); else FORMS[k][0](); },
    edit: (b) => { const { k, id } = b.dataset; if (k === 'journal') entryForm(entryOf(id)); else if (k === 'offline') offForm(+id); else FORMS[k][0]({ ...FORMS[k][1](id) }); },
    dup: (b) => { const { k, id } = b.dataset; if (k === 'journal') return entryForm(entryOf(id), true); if (k === 'offline') return offForm(+id, true); const { id: _, ...r } = FORMS[k][1](id); FORMS[k][0](k === 'cash' ? { ...r, date: defDate() } : k === 'pph' ? { ...r, status: 'Belum', bupot: '' } : r); },
    del: (b) => {
      const { k, id } = b.dataset; if (!confirm(k === 'journal' ? 'Hapus jurnal ini beserta semua barisnya?' : 'Hapus baris ini?')) return;
      if (k === 'journal') { const s = new Set(entryOf(id).map((r) => r.id)); P.journal.rows = P.journal.rows.filter((r) => !s.has(r.id)); save('journal'); toast('Dihapus. Klik Urungkan untuk mengembalikan.'); }
      else if (k === 'offline') offDel(+id); else if (k === 'fa') faDel(id); else drop(k, id);
    },
    copypay: () => {
      const prev = [...new Set(P.payroll.rows.map((r) => r.month))].filter((m) => m < st.ym).sort().pop();
      P.payroll.rows.filter((r) => r.month === prev && r.status !== 'Resign').forEach((r) => P.payroll.rows.push({ ...r, id: uid(), month: st.ym, start: '', end: '', ot: 0, thr: 0, pphManual: '', note: '', x: undefined }));
      save('payroll');
    },
    allTask: () => { const L = taskList(), all = L.every((t) => taskRec(taskDay()).done.includes(t.id)); setTask((r) => { r.done = all ? [] : L.map((t) => t.id); }); },
    goDay: (b) => { const d = taskDay(); st.day = d; st.ym = d.slice(0, 7); st.acc = b.dataset.acc; if (b.dataset.id === 'journal') st.jview = 'list'; go(b.dataset.id); },
    taskList: () => form('Daftar daily task', [['list', 'Satu tugas per baris', 'area']], { list: taskList().map((t) => t.label).join('\n') }, (o) => {
      const lines = o.list.split('\n').map((x) => x.trim()).filter(Boolean); if (!lines.length) return ['list', 'Minimal 1 tugas'];
      const old = taskList(); P.tasks.list = lines.map((label) => ({ id: (old.find((t) => t.label === label) || {}).id || uid(), label })); save('tasks'); return null;
    }),
  };
  function exportCsv() {
    const fields = (F, rows) => [cols(F).map((f) => f[1]), rows.map((r) => cols(F).map(([k]) => r[k]))];
    if (st.tab === 'cash') return csv(`kas-${perKey()}`, ['Tanggal', 'Rekening', 'Masuk', 'Keluar', 'Keterangan', 'Voucher', 'Catatan'], P.cash.rows.filter((r) => inP(r.date)).map((r) => [r.date, bankName(r.acc), r.in, r.out, r.desc, r.voucher, r.note]));
    if (st.tab === 'journal') return st.jview === 'tb' ? csv(`neraca-saldo-${st.ym}`, ['Akun', 'Nama', 'Saldo awal', 'Debit', 'Kredit', 'Saldo akhir'], trial(st.ym).map((x) => [x.acc, accName(x.acc), x.open, x.dr, x.cr, x.open + x.dr - x.cr]))
      : st.jview === 'coa' ? csv('daftar-akun', ['Kode', 'Nama'], coa().map((a) => [a.code, a.name])) : csv(`jurnal-${perKey()}`, ['Tanggal', 'No', 'Keterangan', 'Akun', 'Nama akun', 'Debit', 'Kredit', 'Kelompok'], entries(st.ym, st.day).flat().map((l) => [l.date, l.no, l.desc, l.acc, l.name, l.dr, l.cr, l.sec]));
    if (st.tab === 'pph') return csv(`pph-unifikasi-${st.ym}`, ...fields(PPH_F(), pphRows()));
    if (st.tab === 'ppn') return csv(`ppn-${st.ym}`, ...fields(PPN_F(), ppnRows()));
    return csv(`gaji-${st.ym}`, ['Nama', 'Jabatan', 'Status', 'Gaji pokok', 'Dibayar', 'Lembur', 'THR', 'Bruto', 'PPh 21', 'BPJS karyawan', 'Potongan', 'THP'],
      P.payroll.rows.filter((r) => r.month === st.ym).map((r) => { const c = calc(r); return [r.name, r.role, r.status, r.base, c.paid, r.ot, r.thr, c.bruto, c.pph, c.jht + c.jp + c.kesE, r.deduct, c.thp]; }));
  }
  // one set of listeners on the view; it stays while the content is redrawn
  function listen(v) {
    if (listen.done) return; listen.done = true;
    v.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-tab]'); if (tab) { if (tab.dataset.tab === 'task' && !st.day) { st.day = today(); st.ym = st.day.slice(0, 7); } return go(tab.dataset.tab); }
      const b = e.target.closest('[data-act]'); if (b) return ACT[b.dataset.act](b);
      const td = e.target.closest('[data-ed]'); if (td && !td.classList.contains('on')) return openCell(td);
      const to = e.target.closest('[data-go]'); if (to) go(to.dataset.go);
    });
    v.addEventListener('keydown', (e) => {
      const td = e.target;
      if (td.matches('[data-ed]')) {
        if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); openCell(td); }
        else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && !td.dataset.t.startsWith('sel-') && td.dataset.t !== 'date' && (td.dataset.t !== 'num' || /[\d-]/.test(e.key))) { e.preventDefault(); openCell(td, e.key); }
      } else if (e.key === 'Enter' && td.closest('.fx-new') && td.matches('input')) { e.preventDefault(); quickAdd(td.closest('tr')); }
      else if (e.key === 'Enter' && td.matches('[data-tnote], [data-rec]')) td.blur();
    });
    let t;
    v.addEventListener('input', (e) => {
      const x = e.target;
      if (x.id === 'finQ') { clearTimeout(t); t = setTimeout(() => { st.q = x.value; draw(); const q = $('#finQ'); q?.focus(); q?.setSelectionRange(q.value.length, q.value.length); }, 300); }
      if (x.matches('.fx-new [data-new="in"], .fx-new [data-new="out"]') && x.value) $(`[data-new="${x.dataset.new === 'in' ? 'out' : 'in'}"]`, x.closest('tr')).value = '';
    });
    v.addEventListener('change', (e) => {
      const x = e.target;
      if (x.id === 'finYm') { st.ym = x.value; st.day = ''; draw(); }
      if (x.id === 'finDay' && (!x.value || x.value >= '2000')) { st.day = x.value; if (st.day) st.ym = st.day.slice(0, 7); draw(); }
      if (x.dataset.task) setTask((r) => { r.done = x.checked ? [...r.done, x.dataset.task] : r.done.filter((k) => k !== x.dataset.task); });
      if (x.dataset.tnote) setTask((r) => { if (x.value.trim()) r.note[x.dataset.tnote] = x.value.trim(); else delete r.note[x.dataset.tnote]; });
      if (x.dataset.rec) { const n = unNum(x.value); if (x.value && Number.isNaN(n)) return toast('Angka tidak valid', true); setTask((r) => { if (x.value === '') delete r.rec[x.dataset.rec]; else r.rec[x.dataset.rec] = n; }); }
    });
  }
  async function render() {
    const v = $('#view-fin'); listen(v);
    if (!P) { v.innerHTML = '<p class="muted">Memuat data finance…</p>'; try { await load(); } catch (e) { v.innerHTML = `<p class="muted">Gagal memuat: ${esc(e.message)}</p>`; return; } }
    const last = P.cash.rows.reduce((a, r) => (r.date > a ? r.date : a), '');
    if (last && !P.cash.rows.some((r) => r.date.slice(0, 7) === st.ym) && st.ym === today().slice(0, 7) && !render.done) st.ym = last.slice(0, 7);
    render.done = true;
    draw();
  }
  window.FinDash = { spanReport, calc, load: () => load(true), show(tab, ym, day = '') { st.tab = tab; if (ym) st.ym = ym; st.day = day; draw(); }, pdf: () => pdf(), get data() { return P; } };
  B.registerView('fin', render);
})();
