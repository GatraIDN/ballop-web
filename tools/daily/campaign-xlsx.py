"""Template profesional log campaign (logo + warna Ballop) dari data/campaign-log.json -> xlsx untuk diimpor ke Google Sheets.
   python -X utf8 tools/daily/campaign-xlsx.py data/campaign-log.json data/campaign/log-campaign-shopee.xlsx
   Urutan kolom sama dengan campaign-sheet.py, jadi baris baru tetap bisa ditempel dengan --baru."""
import sys, json, datetime as dt
from openpyxl import Workbook
from openpyxl.drawing.image import Image
from openpyxl.drawing.spreadsheet_drawing import OneCellAnchor, AnchorMarker
from openpyxl.drawing.xdr import XDRPositiveSize2D
from openpyxl.utils.units import pixels_to_EMU as px
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.formatting.rule import FormulaRule
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter as L
d = json.load(open(sys.argv[1], encoding='utf8'))
INK, OR, GR, LINE = '111318', 'E8552B', '6B7280', 'E3E5E9'
fill = lambda c: PatternFill('solid', start_color=c, end_color=c)
F = lambda **k: Font(name='Arial', **{'size': 10, **k})
thin = Side(style='thin', color=LINE)
wb = Workbook()
def sheet(ws, title, sub, heads, widths, kpis):
    n = len(heads); ws.sheet_view.showGridLines = False
    for r, h in ((1, 34), (2, 26), (3, 24), (4, 42)): ws.row_dimensions[r].height = h
    for c in range(1, n + 1):
        for r in (1, 2): ws.cell(r, c).fill = fill(INK)
        ws.cell(3, c).fill = fill('F5F6F8')
        x = ws.cell(4, c, heads[c-1]); x.fill = fill(OR); x.font = F(bold=True, color='FFFFFF')
        x.alignment = Alignment('center', 'center', wrap_text=True); x.border = Border(left=Side(style='thin', color='FFFFFF'), right=Side(style='thin', color='FFFFFF'))
        ws.column_dimensions[L(c)].width = widths[c-1]
    ws['D1'] = title; ws['D1'].font = F(size=16, bold=True, color='FFFFFF'); ws['D1'].alignment = Alignment(vertical='bottom')
    ws['D2'] = sub; ws['D2'].font = F(color='B8BCC4'); ws['D2'].alignment = Alignment(vertical='center')
    for c, v in kpis.items():
        ws[c] = v; ws[c].font = F(bold=True, color=INK); ws[c].alignment = Alignment(vertical='center')
    im = Image('public/img/ballop-logo-white.png'); im.width, im.height = 118, 54
    im.anchor = OneCellAnchor(_from=AnchorMarker(col=0, colOff=px(14), row=0, rowOff=px(13)), ext=XDRPositiveSize2D(px(118), px(54)))
    ws.add_image(im); ws.freeze_panes = 'A5'
def put(ws, r, vals, al, h):
    ws.row_dimensions[r].height = h
    for c, v in enumerate(vals, 1):
        x = ws.cell(r, c); link = None
        if isinstance(v, tuple): link, v = v
        x.value = v; x.font = F(color='1D4ED8', underline='single') if link else F(color=INK)
        if link: x.hyperlink = link; x.font = F(color='1D4ED8', underline='single')
        x.alignment = Alignment({'c': 'center', 'l': 'left', 'r': 'right'}[al[c-1]], 'center', wrap_text=True)
        x.border = Border(bottom=thin)
day = lambda s: dt.date.fromisoformat(s)
S = {s['id']: s for s in d['sessions']}
HEADS = ['No', 'Tanggal', 'Campaign', 'Sesi', 'Periode Tayang', 'Nama Produk', 'ID Produk', 'Varian', 'Stok Dashboard', 'Stok Shopee', 'Batas Harga Campaign', 'Net Price',
   'Rekomendasi Shopee', 'Harga Submit', 'Stok Submit', 'Status', 'Keterangan', 'Link Takedown']
WID = [8, 14, 25, 36, 24, 48, 17, 12, 16, 14, 17, 15, 19, 15, 14, 20, 36, 17]
SUBMIT = ('DISETUJUI', 'TERSUBMIT', 'DITOLAK', 'DITAKEDOWN')   # status lain masuk tab Skip
COLOR = {'DISETUJUI': ('D9F2E3', '0E7A4B'), 'TERSUBMIT': ('DCE8FD', '1D4ED8'), 'DITOLAK': ('FCE1DC', 'B3261E'), 'DITAKEDOWN': ('E3E5E9', '4B5563'),
   'DILEWATI': ('FCE1DC', 'B3261E'), 'BELUM DISUBMIT': ('FFF1CC', '8A5A00')}
def log(ws, title, rows, sub):
    drop = () if sub else (13, 14)   # tab Skip tanpa Harga Submit & Stok Submit
    keep = lambda a: [v for i, v in enumerate(a) if i not in drop]
    heads = keep(HEADS)
    if not sub: heads[-1] = 'Link Campaign'
    sc = L(len(heads) - 2); rg = f'{sc}5:{sc}1000'; cnt = lambda t: f'COUNTIF({rg},"{t}")'
    k = {'D3': f'="Disetujui: "&{cnt("DISETUJUI")}&" varian"', 'F3': f'="Ditolak: "&{cnt("DITOLAK")}&"   |   Ditakedown: "&{cnt("DITAKEDOWN")}', 'N3': 'Total stok submit',
         'P3': '=SUMIF(P5:P1000,"DISETUJUI",O5:O1000)'} if sub else {'D3': f'="Dilewati: "&{cnt("DILEWATI")}&" varian"', 'F3': f'="Belum disubmit: "&{cnt("BELUM DISUBMIT")}&" varian"'}
    sheet(ws, title, 'PT Ballop Indonesia  |  Toko Shopee: ballopindonesia', heads, keep(WID), k)
    if sub: ws['P3'].number_format = '0" pcs"'; ws['P3'].alignment = Alignment('center', 'center')
    for i, r in enumerate(rows, 1):
        s = S[r['sesi']]; row = i + 4
        put(ws, row, keep([i, day(r['tanggal']), s['campaign'], s['nama'], s['tayang'], r['produk'], (f"https://seller.shopee.co.id/portal/product/{r['id_produk']}", str(r['id_produk'])),
            r['varian'], r['stok_dashboard'], r['stok_shopee'], r['harga_campaign'], r['net_price'], r['rekomendasi'], r.get('harga_submit') or '-', r.get('stok_submit') or '-',
            r['status'], r['ket'], (s['link'], 'Buka sesi')]), keep('ccllllccccrrrrcclc'), 32)
        ws.cell(row, 2).number_format = 'dd/mm/yyyy'; ws.cell(row, len(heads) - 2).font = F(bold=True, size=9)
        for c in range(11, 15 if sub else 14): ws.cell(row, c).number_format = '"Rp"#,##0'
        if sub: ws.cell(row, 15).font = F(bold=True)
    st = [x for x in COLOR if (x in SUBMIT) == sub]
    for t in st:
        bg, fg = COLOR[t]
        ws.conditional_formatting.add(rg, FormulaRule(formula=[f'${sc}5="{t}"'], fill=PatternFill(bgColor=bg, fill_type='solid'), font=Font(color=fg)))
    dv = DataValidation(type='list', formula1='"' + ','.join(st) + '"', allow_blank=True); ws.add_data_validation(dv); dv.add(rg)
    ws.auto_filter.ref = f'A4:{L(len(heads))}{max(len(rows), 1) + 4}'
ws = wb.active; ws.title = 'Submit'
log(ws, 'PRODUK TERSUBMIT CAMPAIGN SHOPEE', [r for r in d['rows'] if r['status'] in SUBMIT], True)
log(wb.create_sheet('Skip'), 'PRODUK TIDAK DISUBMIT (SKIP)', [r for r in d['rows'] if r['status'] not in SUBMIT], False)
w2 = wb.create_sheet('Campaign & Syarat')
sheet(w2, 'CAMPAIGN & SYARAT KETENTUAN', 'PT Ballop Indonesia  |  Toko Shopee: ballopindonesia',
  ['No', 'Campaign', 'Sesi', 'Periode Nominasi', 'Periode Tayang', 'Min. Stok Promo', 'Keputusan', 'Kriteria Toko', 'Kriteria Produk', 'Rincian & Syarat Ketentuan', 'Link Campaign', 'Tanggal Dicek'],
  [6, 22, 30, 24, 22, 12, 24, 38, 34, 88, 16, 14], {'D3': '="Sesi tercatat: "&COUNT(A5:A1000)', 'G3': '="Diikuti: "&COUNTIF(G5:G1000,"Diikuti*")&" sesi"'})
w2.auto_filter.ref = f"A4:L{len(d['sessions']) + 4}"
lines = lambda t, w: sum(-(-max(len(x), 1) // w) for x in str(t).split('\n'))
for i, s in enumerate(d['sessions'], 1):
    h = min(400, max(60, 13.5 * max(lines(s['syarat'], 84), lines(s['kriteria_produk'], 32), lines(s['kriteria_toko'], 36)) + 12))
    put(w2, i + 4, [i, s['campaign'], s['nama'], s['nominasi'], s['tayang'], s['min_stok'], s['keputusan'], s['kriteria_toko'], s['kriteria_produk'], s['syarat'], (s['link'], 'Buka sesi'), day(s['dicek'])], 'clllcclLllcc'.lower(), h)
    w2.cell(i + 4, 12).number_format = 'dd/mm/yyyy'
wb.save(sys.argv[2]); print('ok', sys.argv[2])
