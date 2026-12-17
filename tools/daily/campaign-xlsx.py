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
ws = wb.active; ws.title = 'Log Submit'
sheet(ws, 'LOG SUBMIT CAMPAIGN SHOPEE', 'PT Ballop Indonesia  |  Toko Shopee: ballopindonesia',
  ['No', 'Tanggal', 'Campaign', 'Sesi', 'Periode Tayang', 'Nama Produk', 'ID Produk', 'Varian', 'Stok Dashboard', 'Stok Shopee', 'Batas Harga Campaign', 'Net Price',
   'Rekomendasi Shopee', 'Harga Submit', 'Stok Submit', 'Status', 'Keterangan', 'Link Takedown'],
  [8, 14, 25, 36, 24, 48, 17, 12, 16, 14, 17, 15, 19, 15, 14, 20, 36, 17],
  {'D3': '="Disetujui: "&COUNTIF(P5:P1000,"DISETUJUI")&" varian"', 'F3': '="Dilewati: "&COUNTIF(P5:P1000,"DILEWATI")&"   |   Belum disubmit: "&COUNTIF(P5:P1000,"BELUM DISUBMIT")',
   'N3': 'Total stok submit', 'P3': '=SUMIF(P5:P1000,"DISETUJUI",O5:O1000)'})
ws['P3'].number_format = '0" pcs"'; ws['P3'].alignment = Alignment('center', 'center')
for i, r in enumerate(d['rows'], 1):
    s = S[r['sesi']]; row = i + 4
    put(ws, row, [i, day(r['tanggal']), s['campaign'], s['nama'], s['tayang'], r['produk'], (f"https://seller.shopee.co.id/portal/product/{r['id_produk']}", str(r['id_produk'])),
        r['varian'], r['stok_dashboard'], r['stok_shopee'], r['harga_campaign'], r['net_price'], r['rekomendasi'], r.get('harga_submit') or '-', r.get('stok_submit') or '-',
        r['status'], r['ket'], (s['link'], 'Buka sesi')], 'ccllllcccCrrrrcclc'.lower(), 32)
    ws.cell(row, 2).number_format = 'dd/mm/yyyy'; ws.cell(row, 16).font = F(bold=True, size=9); ws.cell(row, 15).font = F(bold=True)
    for c in range(11, 15): ws.cell(row, c).number_format = '"Rp"#,##0'
for st, bg, fg in (('DISETUJUI', 'D9F2E3', '0E7A4B'), ('TERSUBMIT', 'DCE8FD', '1D4ED8'), ('DILEWATI', 'FCE1DC', 'B3261E'), ('DITOLAK', 'FCE1DC', 'B3261E'), ('BELUM DISUBMIT', 'FFF1CC', '8A5A00'), ('DITAKEDOWN', 'E3E5E9', '4B5563')):
    ws.conditional_formatting.add('P5:P1000', FormulaRule(formula=[f'$P5="{st}"'], fill=PatternFill(bgColor=bg, fill_type='solid'), font=Font(color=fg)))
dv = DataValidation(type='list', formula1='"DISETUJUI,TERSUBMIT,DILEWATI,DITOLAK,BELUM DISUBMIT,DITAKEDOWN"', allow_blank=True); ws.add_data_validation(dv); dv.add('P5:P1000')
ws.auto_filter.ref = f"A4:R{len(d['rows']) + 4}"
w2 = wb.create_sheet('Campaign & Syarat')
sheet(w2, 'CAMPAIGN & SYARAT KETENTUAN', 'PT Ballop Indonesia  |  Toko Shopee: ballopindonesia',
  ['No', 'Campaign', 'Sesi', 'Periode Nominasi', 'Periode Tayang', 'Min. Stok Promo', 'Keputusan', 'Kriteria Toko', 'Kriteria Produk', 'Rincian & Syarat Ketentuan', 'Link Campaign', 'Tanggal Dicek'],
  [6, 22, 30, 24, 22, 12, 24, 38, 34, 88, 16, 14], {'D3': '="Sesi tercatat: "&COUNT(A5:A1000)'})
for i, s in enumerate(d['sessions'], 1):
    put(w2, i + 4, [i, s['campaign'], s['nama'], s['nominasi'], s['tayang'], s['min_stok'], s['keputusan'], s['kriteria_toko'], s['kriteria_produk'], s['syarat'], (s['link'], 'Buka sesi'), day(s['dicek'])], 'clllcclLllcc'.lower(), 205)
    w2.cell(i + 4, 12).number_format = 'dd/mm/yyyy'
wb.save(sys.argv[2]); print('ok', sys.argv[2])
