"""Build 'Sales <Bulan> Ballop.xlsx' per month from the Ballop database dump (db.json).
usage: python monthly.py db.json template.xlsx outdir"""
import json, sys, os, collections
from copy import copy
import openpyxl
from openpyxl.styles import PatternFill, Font, Alignment, Border

DB, TPL, OUT = sys.argv[1:4]
d = json.load(open(DB, encoding='utf-8'))
S, O, A = d['s'], d['o'], d['a']
os.makedirs(OUT, exist_ok=True)
BULAN = ['', 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
PN = {'shopee': 'Shopee', 'tiktok': 'Tiktok', 'tokopedia': 'Tokopedia'}
CANCEL = {'Batal', 'Canceled', 'Dibatalkan', 'Belum dibayar'}

def is_ongkir(k):
    kl = k.lower()
    if kl.startswith('biaya gratis ongkir xtra'):
        return False
    return any(w in kl for w in ('ongkir', 'ongkos', 'shipping', 'logistic', 'biaya kirim', 'return to seller'))

def is_pph(k):
    return 'pph' in k.lower() or 'article 22' in k.lower()

lines = collections.defaultdict(list)
for o in O:
    lines[o['orderId']].append(o)

def srow(x):
    det = x.get('detail') or {}
    ong = sum(v for k, v in det.items() if is_ongkir(k))
    pph = sum(v for k, v in det.items() if is_pph(k))
    gmv = (x['productPrice'] or 0) + (x['refund'] or 0)
    inc = x['payout'] or 0
    fee = gmv - inc + ong + pph  # everything else the MP took (incl. voucher, affiliate, ads cut) net of subsidi
    ls = lines.get(x['orderId'], [])
    qty = sum(l['qty'] or 0 for l in ls) or len(x.get('items') or []) or 1
    name = (x.get('items') or [{}])[0].get('name') or (ls[0]['productName'] if ls else '')
    return [x['orderId'], x['date'], x['releaseDate'], PN[x['channel']], name, qty, gmv, fee, -ong, -pph, inc,
            'ya' if (x['refund'] or 0) != 0 else 'tidak']

def ads_type(a):
    c = (a.get('campaign') or '').split('·')[0].strip()
    if a['channel'] == 'shopee' and c in ('Iklan Produk', 'Iklan Toko+', 'Iklan Banner'):
        return 'Shopee', c
    if a['channel'] == 'tiktok' and c.startswith('GMV Max'):
        return 'Tiktok', 'GMV Max LIVE' if 'live' in c.lower() else 'GMV Max'
    return None

months = sorted({x['releaseDate'][:7] for x in S if x.get('releaseDate')} | {o['date'][:7] for o in O})

tplwb = openpyxl.load_workbook(TPL)
T = tplwb['Ringkasan']
ci, gc = openpyxl.utils.column_index_from_string, openpyxl.utils.get_column_letter

def grab(col):
    c0 = ci(col)
    return [[T.cell(6 + i, c0 + j) for j in range(3)] for i in range(8)]
TN, TD = grab('B'), grab('J')
H = [T.row_dimensions[6 + i].height for i in range(11)]
HDR = T['A1']

def style_head(ws, ncol, widths):
    for j in range(ncol):
        c = ws.cell(1, j + 1)
        c.font = Font(b=True, color='FFFFFFFF'); c.fill = PatternFill('solid', fgColor='FF1F3864')
        c.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        ws.column_dimensions[gc(j + 1)].width = widths[j]
    ws.row_dimensions[1].height = 30
    ws.freeze_panes = 'A2'
    ws.auto_filter.ref = f'A1:{gc(ncol)}{max(ws.max_row, 2)}'

NUM = '#,##0;(#,##0);"-"'
for ym in months:
    y, m = int(ym[:4]), int(ym[5:])
    nama = BULAN[m]
    wb = openpyxl.load_workbook(TPL)
    for n in wb.sheetnames:
        if n != 'Ringkasan':
            del wb[n]
    R = wb['Ringkasan']
    rel = [x for x in S if (x.get('releaseDate') or '')[:7] == ym]
    sales = sorted([srow(x) for x in rel if x['type'] != 'Penyesuaian' and x['date'][:7] == ym], key=lambda r: (r[2], r[0]))
    carry = sorted([srow(x) for x in rel if x['type'] != 'Penyesuaian' and x['date'][:7] < ym], key=lambda r: (r[2], r[0]))
    adj = sorted([x for x in rel if x['type'] == 'Penyesuaian'], key=lambda x: x['releaseDate'])
    orders = sorted([o for o in O if o['date'][:7] == ym], key=lambda o: (o['date'], o['orderId']))
    ads = collections.defaultdict(int)
    for a in A:
        if a['date'][:7] == ym:
            t = ads_type(a)
            if t: ads[t] += a['spend'] or 0

    SH = ['Order Number', 'Tanggal Order', 'Tanggal Cair', 'Platform', 'Produk', 'Qty', 'GMV', 'MP Fee', 'Ongkir', 'PPh 22', 'Income', 'Retur/Refund']
    W = [22, 13, 13, 11, 50, 7, 14, 14, 12, 12, 14, 12]
    for name, rows in (('Sales', sales), ('Carry Over', carry)):
        ws = wb.create_sheet(name)
        ws.append(SH)
        for r in rows:
            ws.append(r)
        for row in ws.iter_rows(min_row=2, min_col=7, max_col=11):
            for c in row: c.number_format = NUM
        style_head(ws, len(SH), W)
    ws = wb.create_sheet('Order')
    OH = ['Order Number', 'Tanggal Order', 'Platform', 'Produk', 'SKU', 'Variasi', 'Qty', 'Qty Retur', 'Status', 'Batal']
    ws.append(OH)
    for o in orders:
        ws.append([o['orderId'], o['date'], PN[o['channel']], o['productName'], o['sku'], o.get('variation'), o['qty'] or 0,
                   o.get('returnedQty') or 0, o['status'], 'ya' if o['status'] in CANCEL else 'tidak'])
    style_head(ws, len(OH), [22, 13, 11, 50, 26, 12, 7, 9, 22, 8])
    ws = wb.create_sheet('Ads')
    ws.append(['Platform', 'Jenis Iklan', 'Spend (Rp)'])
    for k in [('Shopee', 'Iklan Produk'), ('Shopee', 'Iklan Toko+'), ('Shopee', 'Iklan Banner'), ('Tiktok', 'GMV Max'), ('Tiktok', 'GMV Max LIVE')]:
        ws.append([k[0], k[1], ads.get(k, 0)])
    ws.append([None, 'TOTAL', '=SUM(C2:C6)'])
    ws['B7'].font = ws['C7'].font = Font(b=True)
    for r in range(2, 8): ws[f'C{r}'].number_format = NUM
    ws['A9'] = 'Sumber: database dashboard Ballop. Tanpa Iklan Eksternal (Meta CPAS) dan iklan reach/video view.' + (
        '' if any(ads.values()) else ' Data iklan bulan ini belum ada di database.')
    ws['A9'].font = Font(i=True, sz=9, color='FF6B7280')
    style_head(ws, 3, [12, 22, 16])
    ws.auto_filter.ref = None
    ws = wb.create_sheet('Penyesuaian')
    ws.append(['Platform', 'Tanggal Cair', 'ID', 'Keterangan', 'Nominal'])
    for x in adj:
        ws.append([PN[x['channel']], x['releaseDate'], x['orderId'], '; '.join(f'{k} {v:,}' for k, v in (x.get('detail') or {}).items())[:250], x['payout']])
        ws.cell(ws.max_row, 5).number_format = NUM
    style_head(ws, 5, [11, 13, 24, 70, 15])

    # ---------- Ringkasan cards ----------
    for mr in [mr for mr in R.merged_cells.ranges if mr.min_row >= 5]:
        R.unmerge_cells(str(mr))
    for row in R.iter_rows(min_row=5, max_row=130):
        for c in row:
            c.value = None; c.fill = copy(T['A6'].fill); c.font = Font(); c.border = Border(); c.number_format = 'General'
    R['D2'] = f'Sales Dashboard · {nama} {y}'
    R['D3'] = 'Income = dana cair bulan ini · GMV = harga produk setelah refund · Income = GMV − MP Fee − Ongkir − PPh 22'
    n1, c1 = len(sales) + 1, len(carry) + 1
    no = len(orders) + 1
    def SS(col, which, p=None):
        parts = []
        for sh, last in (('Sales', n1), ("'Carry Over'", c1)):
            if (sh == 'Sales' and 'n' in which) or (sh != 'Sales' and 'c' in which):
                rng = f'{sh}!${col}$2:${col}${max(last,2)}'
                parts.append(f'SUMIFS({rng},{sh}!$D$2:$D${max(last,2)},"{p}")' if p else f'SUM({rng})')
        return '=' + '+'.join(parts)
    def OQ(p=None, batal='tidak', col='G'):
        cond = f',Order!$C$2:$C${max(no,2)},"{p}"' if p else ''
        return f'=SUMIFS(Order!${col}$2:${col}${max(no,2)},Order!$J$2:$J${max(no,2)},"{batal}"{cond})'
    def AD(p=None):
        return f'=SUMIFS(Ads!$C$2:$C$6,Ads!$A$2:$A$6,"{p}")' if p else '=SUM(Ads!$C$2:$C$6)'
    prev = BULAN[m - 1] if m > 1 else 'Desember'
    RP, Q = '"Rp "#,##0', '#,##0'
    G_, B_, R_, O_, P_, T_ = 'FF0E8A4F', 'FF2563EB', 'FFD93A3E', 'FFD97706', 'FF7C3AED', 'FF0D9488'
    PL = ['Shopee', 'Tiktok', 'Tokopedia']
    cards = [
        (f'1. INCOME {nama.upper()}', 'K', 'n', f'{n1-1} pesanan · order & cair {nama}', G_, False, RP),
        (f'2. INCOME CARRY OVER', 'K', 'c', f'{c1-1} pesanan · order bulan lalu, cair {nama}', B_, False, RP),
        ('3. INCOME OVERALL', 'K', 'nc', f'Total dana cair {nama} (tanpa penyesuaian)', G_, True, RP),
        (f'4. GMV {nama.upper()}', 'G', 'n', f'Order {nama} yang cair', G_, False, RP),
        ('5. GMV CARRY OVER', 'G', 'c', 'Order bulan lalu yang cair bulan ini', B_, False, RP),
        ('6. GMV OVERALL', 'G', 'nc', 'GMV bulan ini + GMV Carry Over', G_, True, RP),
        (f'7. MP FEE {nama.upper()}', 'H', 'n', 'Admin, layanan, voucher, affiliate, dll · net subsidi', R_, False, RP),
        ('8. MP FEE CARRY OVER', 'H', 'c', 'Potongan MP untuk order bulan lalu', R_, False, RP),
        ('9. MP FEE OVERALL', 'H', 'nc', 'MP Fee bulan ini + MP Fee Carry Over', R_, True, RP),
        ('10. ONGKIR', 'I', 'nc', 'Selisih ongkir ditanggung penjual (overall)', O_, False, RP),
        ('11. QTY TERJUAL', 'Q1', None, f'Pcs order {nama} · tanpa batal', P_, False, Q),
        ('12. QTY BATAL', 'Q2', None, f'Pcs order {nama} yang dibatalkan', R_, False, Q),
        ('13. QTY RETUR', 'Q3', None, f'Pcs order {nama} yang retur', R_, False, Q),
        ('14. PPh 22', 'J', 'nc', 'Pajak dipotong platform (overall)', T_, False, RP),
        (f'15. ADS SPENDING {nama.upper()}', 'AD', None, 'Shopee produk+toko+banner · TikTok GMV Max', T_, True, RP),
    ]
    for k, (title, col, which, sub, color, dark, fmt) in enumerate(cards):
        top = 6 + 11 * (k // 3)
        c0 = ci('BFJ'[k % 3])
        tp = TD if dark else TN
        for i in range(8):
            for j in range(3):
                s, dd = tp[i][j], R.cell(top + i, c0 + j)
                dd.fill, dd.font, dd.border, dd.alignment, dd.number_format = copy(s.fill), copy(s.font), copy(s.border), copy(s.alignment), s.number_format
        for i in range(11):
            R.row_dimensions[top + i].height = H[i]
        L = [gc(c0 + j) for j in range(3)]
        for j in range(3):
            R[f'{L[j]}{top}'].fill = PatternFill('solid', fgColor=color)
        for i in (1, 2, 3):
            R.merge_cells(f'{L[0]}{top+i}:{L[2]}{top+i}')
        t = R[f'{L[0]}{top+1}']; t.value = title
        if not dark: t.font = Font(name=t.font.name, sz=11, b=True, color=color)
        if col == 'Q1': f = lambda p: OQ(p)
        elif col == 'Q2': f = lambda p: OQ(p, 'ya')
        elif col == 'Q3': f = lambda p: OQ(p, 'tidak', 'H')
        elif col == 'AD': f = AD
        else: f = lambda p, col=col, which=which: SS(col, which, p)
        R[f'{L[0]}{top+2}'] = f(None); R[f'{L[0]}{top+2}'].number_format = fmt
        R[f'{L[0]}{top+3}'] = sub
        for j, lab in enumerate(['Shopee', 'TikTok', 'Tokopedia']):
            R[f'{L[j]}{top+5}'] = lab
            R[f'{L[j]}{top+6}'] = f(PL[j]); R[f'{L[j]}{top+6}'].number_format = '#,##0'
    cr = 61
    R.merge_cells(f'B{cr}:L{cr}')
    R[f'B{cr}'] = ('="Cek: GMV − MP Fee − Ongkir − PPh 22 − Income = "&ROUND(J19-J30-B41-F52-J8,0)'
                   '&"   ·   Penyesuaian (di luar income): "&ROUND(SUM(Penyesuaian!E2:E500),0)')
    R[f'B{cr}'].font = Font(sz=9, i=True, color='FF6B7280')
    R.row_dimensions[cr].height = 18
    fn = os.path.join(OUT, f'Sales {nama} Ballop.xlsx' if y == 2026 else f'Sales {nama} {y} Ballop.xlsx')
    wb.save(fn)
    print(ym, os.path.basename(fn), 'sales', len(sales), 'carry', len(carry), 'orders', len(orders), 'adj', len(adj), 'ads', sum(ads.values()))
