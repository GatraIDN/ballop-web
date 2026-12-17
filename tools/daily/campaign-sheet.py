"""Ubah data/campaign-log.json jadi 3 tabel HTML (submit, skip, syarat) berformat untuk di-paste (Ctrl+A, Ctrl+C) ke Google Sheets.
   python -X utf8 -I tools/daily/campaign-sheet.py data/campaign-log.json <folder_out> [--baru=YYYY-MM-DD]
   --baru: hanya baris tanggal itu, tanpa judul/header (untuk ditempel di bawah baris terakhir)."""
import sys, json, html
src, out = sys.argv[1], sys.argv[2]
only = next((a[7:] for a in sys.argv if a.startswith('--baru=')), None)
d = json.load(open(src, encoding='utf8'))
e = lambda s: html.escape(str(s)).replace('\n', '<br>')
rp = lambda n: 'Rp{:,}'.format(n).replace(',', '.')
B = "border:1px solid #BFBFBF;font-family:Arial;font-size:10pt;vertical-align:middle;"
def td(v, al='left', bg='', extra=''):
    return f'<td style="{B}text-align:{al};{"background-color:"+bg+";" if bg else ""}{extra}">{v}</td>'
def a(u, t): return f'<a href="{html.escape(u)}">{e(t)}</a>'
COL = {'DISETUJUI': '#C6EFCE', 'TERSUBMIT': '#C6EFCE', 'DILEWATI': '#F8CBAD', 'BELUM DISUBMIT': '#FFF2CC', 'DITAKEDOWN': '#D9D9D9'}
def page(name, title, heads, rows):
    n = len(heads)
    top = '' if only else (
        f'<tr><td colspan="{n}" style="font-family:Arial;font-size:14pt;font-weight:bold;color:#1F3864">{e(title)}</td></tr>'
        f'<tr><td colspan="{n}" style="font-family:Arial;font-size:10pt;color:#595959">PT Ballop Indonesia | Shopee: ballopindonesia</td></tr>'
        f'<tr><td colspan="{n}"></td></tr><tr>' + ''.join(
            f'<td style="{B}background-color:#1F3864;color:#FFFFFF;font-weight:bold;text-align:center">{e(h)}</td>' for h in heads) + '</tr>')
    open(f'{out}/{name}.html', 'w', encoding='utf8').write(
        f'<!doctype html><meta charset="utf-8"><title>{name}</title><table style="border-collapse:collapse">{top}{"".join(rows)}</table>')
S = {s['id']: s for s in d['sessions']}
HEADS = ['No', 'Tanggal', 'Campaign', 'Sesi', 'Periode Tayang', 'Nama Produk', 'ID Produk', 'Varian', 'Stok Dashboard',
     'Stok Shopee', 'Batas Harga Campaign', 'Net Price', 'Rekomendasi Shopee', 'Harga Submit', 'Stok Submit', 'Status', 'Keterangan', 'Link Takedown']
SUBMIT = ('DISETUJUI', 'TERSUBMIT', 'DITOLAK', 'DITAKEDOWN')
for name, title, sub in (('submit', 'PRODUK TERSUBMIT CAMPAIGN SHOPEE', True), ('skip', 'PRODUK TIDAK DISUBMIT (SKIP)', False)):
    keep = lambda a: a if sub else a[:13] + a[15:]   # tab Skip tanpa Harga Submit & Stok Submit
    rows = []
    for i, r in enumerate([x for x in d['rows'] if (x['status'] in SUBMIT) == sub], 1):
        if only and r['tanggal'] != only: continue
        s = S[r['sesi']]
        rows.append('<tr>' + ''.join(keep([td(i, 'center'), td(r['tanggal'], 'center'), td(e(s['campaign'])), td(e(s['nama'])), td(e(s['tayang'])),
            td(e(r['produk'])), td(a(f"https://seller.shopee.co.id/portal/product/{r['id_produk']}", r['id_produk']), 'center'),
            td(e(r['varian']), 'center'), td(r['stok_dashboard'], 'center'), td(r['stok_shopee'], 'center'),
            td(rp(r['harga_campaign']), 'right'), td(rp(r['net_price']), 'right'), td(rp(r['rekomendasi']), 'right'),
            td(rp(r['harga_submit']) if r.get('harga_submit') else '-', 'right'), td(r.get('stok_submit') or '-', 'center', '', 'font-weight:bold;'),
            td(e(r['status']), 'center', '', 'font-weight:bold;'), td(e(r['ket'])), td(a(s['link'], 'Buka sesi'), 'center')])) + '</tr>')
    page(name, title, keep(HEADS), rows)
rows = []
for i, s in enumerate(d['sessions'], 1):
    if only and s['dicek'] != only: continue
    rows.append('<tr>' + td(i, 'center') + td(e(s['campaign'])) + td(e(s['nama'])) + td(e(s['nominasi']), 'center') + td(e(s['tayang']), 'center')
        + td(s['min_stok'], 'center') + td(e(s['keputusan'])) + td(e(s['kriteria_toko'])) + td(e(s['kriteria_produk'])) + td(e(s['syarat']))
        + td(a(s['link'], s['link'])) + td(s['dicek'], 'center') + '</tr>')
page('syarat', 'CAMPAIGN & SYARAT KETENTUAN', ['No', 'Campaign', 'Sesi', 'Periode Nominasi', 'Periode Tayang', 'Min. Stok Promo', 'Keputusan', 'Kriteria Toko',
     'Kriteria Produk', 'Rincian & Syarat Ketentuan', 'Link Campaign', 'Tanggal Dicek'], rows)
print(len(d['rows']), 'baris,', len(d['sessions']), 'sesi')
