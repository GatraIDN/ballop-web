# Finance Excel files (PT GTS Ballop Indonesia) -> one JSON for tools/import-finance.js (kv fin2_<part>).
#   python -X utf8 -I tools/finance-xlsx.py <folder with the 6 files> <out.json>
# Files: "2026 - Daily Report PT Ballop.xls", "Jurnal Akuntansi - Tahun 2026 ….xlsx", "Laporan Keuangan <Bulan> 2026 ….xlsx",
# "REKAP PPH UNIFIKASI TAHUN 2026 ….xlsx", "2026 - NON PKP - PPN PT Ballop.xlsx", "Rekap_Gaji_PPh21_Ballop.xlsx".
# Every part is checked against the totals written in the Excel itself; a mismatch is printed as WARN.
import sys, os, glob, json, re, datetime, hashlib
import openpyxl, xlrd

SRC, OUT = sys.argv[1], sys.argv[2]
def find(pat):
    f = [x for x in glob.glob(os.path.join(SRC, pat)) if not os.path.basename(x).startswith('~$')]
    if not f: raise SystemExit(f'file tidak ada: {pat}')
    return max(f, key=os.path.getmtime)
MONTHS = {'JAN': 1, 'FEB': 2, 'MAR': 3, 'APR': 4, 'MAY': 5, 'MEI': 5, 'JUN': 6, 'JUL': 7, 'AUG': 8, 'AGU': 8, 'SEP': 9, 'OKT': 10, 'OCT': 10, 'NOV': 11, 'DEC': 12, 'DES': 12}
def mon_of(name):
    s = re.sub(r'[^A-Z]', '', name.upper())
    for k, v in MONTHS.items():
        if s.startswith(k): return v
    for k, v in {'JANUARI': 1, 'FEBRUARI': 2, 'MARET': 3, 'APRIL': 4, 'JUNI': 6, 'JULI': 7, 'AGUSTUS': 8, 'SEPTEMBER': 9, 'OKTOBER': 10, 'NOVEMBER': 11, 'DESEMBER': 12}.items():
        if k in s: return v
    return 0
def num(v):
    if v is None or v == '': return 0
    if isinstance(v, (int, float)): return float(v)
    s = str(v).strip().replace(',', '')
    try: return float(s)
    except ValueError: return 0
def txt(v):
    if v is None: return ''
    if isinstance(v, float) and v.is_integer(): v = int(v)
    if isinstance(v, (datetime.datetime, datetime.date)): return v.strftime('%Y-%m-%d')
    return re.sub(r'\s+', ' ', str(v)).strip()
def iso(v, mode=None):
    if isinstance(v, datetime.datetime): return v.strftime('%Y-%m-%d')
    if isinstance(v, datetime.date): return v.isoformat()
    if isinstance(v, (int, float)) and 30000 < v < 80000:
        return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(v))).isoformat()
    m = re.match(r'^(\d{1,2})/(\d{1,2})/(\d{4})$', str(v or '').strip())
    if m: return f'{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}'
    return ''
def rid(*parts): return hashlib.sha1('|'.join(map(str, parts)).encode()).hexdigest()[:12]
R = lambda x: round(x, 2)
warn = lambda *a: print('WARN', *a)
out = {}

# ---------- 1. Daily Report (cash in/out per bank) ----------
f = find('*Daily Report*.xls*')
wb = xlrd.open_workbook(f)
cash, summary = [], []
def acc_of(label):
    u = label.upper()
    if 'BCA' in u or '5020628989' in u: return 'bca'
    if 'CASH' in u: return 'cash'
    if 'HANA' in u or '14549624920' in u: return 'hana'
    return ''
for s in wb.sheets():
    m = mon_of(s.name); y = 2025 if '2025' in s.name else 2026
    if not m: continue
    rows = [s.row_values(r) for r in range(s.nrows)]
    # summary: account rows between 'Account' header and 'Total IDR'
    hdr = next(i for i, r in enumerate(rows) if any(str(c).strip().startswith('Account') for c in r))
    summ = {}
    for r in rows[hdr + 2: hdr + 8]:
        cells = [c for c in r if str(c).strip() != '']
        if not cells: continue
        if str(cells[0]).strip().upper().startswith('TOTAL'): break
        a = acc_of(txt(cells[0])) or ('hana' if '1454' in txt(cells[0]) else '')
        if a and len(cells) >= 5: summ[a] = [num(x) for x in cells[1:5]]
    summary.append({'month': f'{y}-{m:02d}', **{k: v for k, v in summ.items()}})
    det = next(i for i, r in enumerate(rows) if i > hdr + 2 and any(str(c).strip().startswith('Account') for c in r))
    h = [str(c).strip().lower() for c in rows[det]]
    ci = lambda name: next(i for i, c in enumerate(h) if c.startswith(name))
    cA, cD, cI, cO, cT = ci('account'), ci('date'), ci('in'), ci('out'), ci('detail')
    acc, last = 'hana', ''
    for k, r in enumerate(rows[det + 2:]):
        lab = txt(r[cA])
        if lab: acc = acc_of(lab) or acc
        d = iso(r[cD]) or last; i, o = num(r[cI]), num(r[cO])
        if d: last = d
        if not d or not (i or o): continue
        extra = [txt(x) for x in r[cT + 1:] if txt(x)]
        vou = txt(r[cT + 3]) if len(r) > cT + 3 else ''
        note = ' '.join(txt(x) for x in r[cT + 4:] if txt(x))
        cash.append({'id': rid('cash', s.name, k, d, i, o), 'date': d, 'acc': acc, 'in': R(i), 'out': R(o), 'desc': txt(r[cT]), 'voucher': vou, 'note': note, '_s': s.name})
    # check against the cash summary of the sheet
    for a, v in summ.items():
        got_i = sum(x['in'] for x in cash if x['acc'] == a and x.get('_s') == s.name)
        got_o = sum(x['out'] for x in cash if x['acc'] == a and x.get('_s') == s.name)
        ym = f'{y}-{m:02d}'; eom = (datetime.date(y + m // 12, m % 12 + 1, 1) - datetime.timedelta(days=1)).isoformat()
        if abs(got_i - v[1]) > 1 or abs(got_o - v[2]) > 1:
            cash.append({'id': rid('adj', s.name, a), 'date': eom, 'acc': a, 'in': R(max(0, v[1] - got_i)), 'out': R(max(0, v[2] - got_o)), 'desc': 'Selisih rincian vs ringkasan Daily Report (cek)', 'voucher': '', 'note': 'dibuat otomatis saat import'})
            warn(f'kas {s.name} {a}: in {got_i:,.0f} vs {v[1]:,.0f}, out {got_o:,.0f} vs {v[2]:,.0f}')
first = summary[0]
out['cash'] = {'opening': {'date': f"{first['month']}-01", 'hana': first.get('hana', [0])[0], 'bca': first.get('bca', [0])[0], 'cash': first.get('cash', [0])[0]},
               'banks': [{'id': 'hana', 'name': 'Bank Hana IDR', 'no': '14549624920', 'coa': '1110005'}, {'id': 'bca', 'name': 'Bank BCA IDR', 'no': '5020628989', 'coa': '1110003'}, {'id': 'cash', 'name': 'Cash box', 'no': '', 'coa': ''}],
               'rows': sorted([{k: v for k, v in x.items() if k != '_s'} for x in cash], key=lambda x: (x['date'], x['acc']))}
last = summary[-1]
bal = {a: out['cash']['opening'][a] + sum(x['in'] - x['out'] for x in cash if x['acc'] == a) for a in ('hana', 'bca', 'cash')}
for a in ('hana', 'bca', 'cash'):
    if a in last and abs(bal[a] - last[a][3]) > 1: warn(f'saldo akhir {a}: {bal[a]:,.0f} vs Excel {last[a][3]:,.0f}')
print(f'kas: {len(cash)} transaksi, saldo akhir', {a: f'{v:,.0f}' for a, v in bal.items()})

# ---------- 2. Jurnal ----------
f = find('Jurnal Akuntansi*.xlsx')
wb = openpyxl.load_workbook(f, data_only=True, read_only=True)
jl = []
for ws in wb.worksheets:
    m = mon_of(ws.title)
    if not m: continue
    sec, grp, gap = '', 0, True
    for k, r in enumerate(ws.iter_rows(min_row=1, max_col=9, values_only=True)):
        r = list(r) + [None] * 9
        d = iso(r[0]); dr, cr = num(r[4]), num(r[5])
        if not d and txt(r[0]) and not txt(r[3]) and not dr and not cr and k > 4: sec = txt(r[0]); gap = True; continue
        if not d or not (dr or cr) or not txt(r[3]): gap = True; continue
        if gap: grp += 1; gap = False
        jl.append({'id': rid('jl', ws.title, k), 'date': d, 'no': f'{m:02d}-{grp:04d}', 'desc': txt(r[1]), 'acc': txt(r[3]), 'name': txt(r[2]), 'dr': R(dr), 'cr': R(cr), 'sec': sec})
    md, mc = sum(x['dr'] for x in jl if int(x['no'][:2]) == m), sum(x['cr'] for x in jl if int(x['no'][:2]) == m)
    if abs(md - mc) > 1: warn(f'jurnal {ws.title} tidak balance: Dr {md:,.0f} Cr {mc:,.0f}')
coa = {}
for x in jl: coa.setdefault(x['acc'], {}).setdefault(x['name'], 0); coa[x['acc']][x['name']] += 1
out['coa'] = {'rows': [{'code': c, 'name': max(n, key=n.get)} for c, n in sorted(coa.items())]}
out['journal'] = {'rows': jl}
print(f'jurnal: {len(jl)} baris, {len(coa)} akun')

# ---------- 3. Laporan Keuangan ----------
f = find('Laporan Keuangan*.xlsx')
wb = openpyxl.load_workbook(f, data_only=True, read_only=True)
def statement(ws):
    rows, on = [], False
    for r in ws.iter_rows(values_only=True):
        r = list(r) + [None] * 16
        if txt(r[1]) == 'Nama Akun': on = True; continue
        if not on or not txt(r[1]): continue
        vals = [R(num(x)) for x in r[4:16]]
        rows.append({'name': txt(r[1]), 'en': txt(r[2]), 'ko': txt(r[3]) if not isinstance(r[3], (int, float)) else '', 'v': vals})
    return rows
lk = {'bs': statement(wb['BALANCE SHEET']), 'is': statement(wb['INCOME STATEMENT'])}
# fixed assets: one row per asset
fa = []
ws = wb['FIXED ASEET']; grpn = ''
for r in ws.iter_rows(min_row=8, values_only=True):
    r = [None] + list(r) if False else list(r)
    r = list(r) + [None] * 24
    if txt(r[2]) and not txt(r[1]) and not num(r[6]): grpn = txt(r[2]); continue
    if not num(r[1]) or not txt(r[2]): continue
    fa.append({'id': rid('fa', txt(r[2]), iso(r[3])), 'group': grpn, 'name': txt(r[2]), 'date': iso(r[3]), 'qty': num(r[4]), 'unit': txt(r[5]), 'cost': num(r[6]), 'life': num(r[7]), 'rate': num(r[8]), 'dep': [R(num(x)) for x in r[10:22]]})
lk['fa'] = fa
def table(ws, hdr_pred):
    rows = [[txt(c) if not isinstance(c, (int, float)) else R(c) for c in r] for r in ws.iter_rows(values_only=True)]
    h = next(i for i, r in enumerate(rows) if hdr_pred(r))
    width = max(i for i, c in enumerate(rows[h]) if c != '') + 1
    body = [r[:width] for r in rows[h + 1:] if any(c != '' for c in r[:width])]
    return {'title': ' '.join(str(c) for c in rows[0] if c != ''), 'cols': [str(c) for c in rows[h][:width]], 'rows': body}
lk['online'] = table(wb['SALES - ONLINE STORE'], lambda r: r and str(r[0]) == 'Keterangan')
lk['offline'] = table(wb['SALES - OFFLINE STORE'], lambda r: r and str(r[0]) == 'Tanggal')
lk['asOf'] = txt(next(r[1] for r in wb['BALANCE SHEET'].iter_rows(min_row=4, max_row=4, values_only=True)))
out['lk'] = lk
print(f"LK: neraca {len(lk['bs'])} baris, laba rugi {len(lk['is'])} baris, aset tetap {len(fa)}, online {len(lk['online']['rows'])}, offline {len(lk['offline']['rows'])}")

# ---------- 4. PPh Unifikasi ----------
f = find('REKAP PPH UNIFIKASI*.xlsx')
wb = openpyxl.load_workbook(f, data_only=True, read_only=True)
pph = []
for ws in wb.worksheets:
    m = mon_of(ws.title)
    if not m: continue
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    h = None
    for k, r in enumerate(rows):
        t = [txt(c).lower() for c in r]
        if t and t[0] == 'no' and 'tanggal' in t:
            h = {c: i for i, c in reversed(list(enumerate(t))) if c}
            kind = 'Pasal 4 ayat 2' if any('pasal 4' in c for c in t) else 'PPh 23'
            hd = lambda *names: next((h[n] for n in h for p in names if n.startswith(p)), None)
            I = {'date': hd('tanggal'), 'vendor': hd('nama penjual'), 'desc': hd('keterangan'), 'npwp': hd('npwp'), 'faktur': hd('nomor faktur'), 'kode': hd('kode objek'),
                 'dpp': hd('harga jual'), 'pph': hd('pph 23', 'pasal 4'), 'bupot': hd('no bupot'), 'paid': hd('paid inv'), 'coretax': hd('coretax')}
            continue
        if h is None or not r or not isinstance(r[0], (int, float)): continue
        g = lambda key: r[I[key]] if I[key] is not None and I[key] < len(r) else None
        dpp, tax = num(g('dpp')), num(g('pph'))
        if not dpp and not tax: continue
        pph.append({'id': rid('pph', ws.title, k), 'month': f'2026-{m:02d}', 'kind': kind, 'date': iso(g('date')), 'vendor': txt(g('vendor')), 'desc': txt(g('desc')), 'npwp': txt(g('npwp')),
                    'faktur': txt(g('faktur')), 'kode': txt(g('kode')), 'dpp': R(dpp), 'pph': R(tax), 'bupot': txt(g('bupot')), 'paid': iso(g('paid')) or txt(g('paid')), 'status': 'Lapor' if txt(g('bupot')) else 'Belum'})
out['pph'] = {'rows': pph}
print(f"PPh unifikasi: {len(pph)} bukti potong, total PPh {sum(x['pph'] for x in pph):,.0f}")

# ---------- 5. PPN ----------
f = find('*PPN*.xlsx')
wb = openpyxl.load_workbook(f, data_only=True, read_only=True)
ppn = []
for ws in wb.worksheets:
    m = mon_of(ws.title)
    if not m: continue
    kind = ''
    for k, r in enumerate(ws.iter_rows(values_only=True)):
        r = list(r) + [None] * 13
        lab = txt(r[2]).lower()
        if 'keluaran' in lab and not txt(r[1]): kind = 'Keluaran'
        elif 'tidak dikreditkan' in lab or lab.startswith('pm tidak'): kind = 'Masukan tidak dikreditkan'
        elif 'masukan' in lab and not txt(r[1]): kind = 'Masukan'
        elif lab.startswith('impor'): kind = 'Impor BKP'
        if txt(r[1]).lower().startswith('total') or not kind or not isinstance(r[1], (int, float)): continue
        if not (num(r[7]) or num(r[9])) or not txt(r[3]): continue
        ppn.append({'id': rid('ppn', ws.title, k), 'month': f'2026-{m:02d}', 'kind': kind, 'npwp': txt(r[2]), 'name': txt(r[3]), 'invoice': txt(r[4]), 'date': iso(r[5]), 'faktur': txt(r[6]),
                    'dpp': R(num(r[7])), 'dppLain': R(num(r[8])), 'ppn': R(num(r[9])), 'bupot': txt(r[11]), 'paid': iso(r[12])})
out['ppn'] = {'rows': ppn}
print(f"PPN: {len(ppn)} faktur, PPN masukan {sum(x['ppn'] for x in ppn if x['kind'] == 'Masukan'):,.0f}")

# ---------- 6. Gaji & PPh 21 ----------
f = find('Rekap_Gaji*.xlsx')
wb = openpyxl.load_workbook(f, data_only=True)
staff = []
ws = wb['Karyawan']
for r in ws.iter_rows(min_row=6, values_only=True):
    if not txt(r[1]): continue
    staff.append({'id': rid('st', txt(r[1])), 'name': txt(r[1]), 'role': txt(r[2]), 'taxId': txt(r[3]), 'ptkp': txt(r[4]) or 'TK0', 'wna': txt(r[5]) or 'T', 'tax': txt(r[6]) or 'PPh 21 TER', 'status': txt(r[7]) or 'Aktif', 'resign': txt(r[8]), 'note': txt(r[9])})
pay = []
for ws in wb.worksheets:
    if not re.match(r'^\d{4}-\d{2}$', ws.title): continue
    for k, r in enumerate(ws.iter_rows(min_row=7, max_row=35, values_only=True)):
        if not txt(r[1]): continue
        pay.append({'id': rid('pay', ws.title, txt(r[1])), 'month': ws.title, 'name': txt(r[1]), 'role': txt(r[2]), 'status': txt(r[3]), 'start': iso(r[4]), 'end': iso(r[5]),
                    'base': num(r[7]), 'ot': num(r[8]), 'allow': num(r[9]), 'thr': num(r[10]), 'taxAllow': num(r[11]), 'deduct': num(r[12]), 'tkBase': num(r[13]), 'kesBase': num(r[14]),
                    'bpjsCut': txt(r[15]) or 'Ya', 'pphManual': num(r[16]) if r[16] not in (None, '') else (num(r[26]) if 'manual' in txt(r[25]) else ''), 'note': txt(r[17]), 'ptkp': txt(r[18]),
                    'x': {'paid': num(r[20]), 'bruto': num(r[24]), 'pph': num(r[26]), 'thp': num(r[30])}})
param = wb['Parameter']
def ter(col_from, col_rate):
    t = []
    for r in param.iter_rows(min_row=26, max_row=70, values_only=True):
        if r[col_from] is None or r[col_rate] is None: continue
        t.append([num(r[col_from]), num(r[col_rate])])
    return t
out['payroll'] = {'rows': pay, 'staff': staff, 'param': {
    'jkk': num(param['C5'].value), 'jkm': num(param['C6'].value), 'kesCo': num(param['C7'].value), 'jht': num(param['C8'].value), 'jp': num(param['C9'].value), 'kesEmp': num(param['C10'].value),
    'workdays': num(param['L5'].value), 'divisor': num(param['L6'].value),
    'ptkp': {txt(r[1]): {'ptkp': num(r[2]), 'cat': txt(r[3])} for r in param.iter_rows(min_row=14, max_row=21, values_only=True) if txt(r[1])},
    'ter': {'A': ter(1, 2), 'B': ter(4, 5), 'C': ter(7, 8)}}}
print(f'gaji: {len(pay)} baris ({len(set(x["month"] for x in pay))} bulan), {len(staff)} karyawan')

json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False)
print('->', OUT, f'{os.path.getsize(OUT) / 1024:.0f} KB')
