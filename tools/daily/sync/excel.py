# rows.json (from cmp.js) -> selisih Excel.  python -I excel.py <rows.json> <out.xlsx> <nama file gudang>
import json,sys,openpyxl
from openpyxl.styles import Font,PatternFill
r=json.load(open(sys.argv[1],encoding='utf8'))
wb=openpyxl.Workbook();ws=wb.active;ws.title='Selisih'
h=['Channel','Produk marketplace','Varian','Item gudang (Pickpack)','Stok Pickpack','Stok marketplace','Selisih (MP - Pickpack)','Status edit']
d=sorted([x for x in r if x['wh'] is not None and x['wh']!=x['mp']],key=lambda x:(x['ch'],x['prod'],x['var']))
ws.append(h)
for x in d: ws.append([x['ch'],x['prod'],x['var'],x['key'],x['wh'],x['mp'],x['mp']-x['wh'],''])
ws2=wb.create_sheet('Semua');ws2.append(h[:7])
for x in sorted(r,key=lambda x:(x['ch'],x['prod'],x['var'])): ws2.append([x['ch'],x['prod'],x['var'],x['key'],x['wh'],x['mp'],None if x['wh'] is None else x['mp']-x['wh']])
for w in (ws,ws2):
  for c in w[1]: c.font=Font(bold=True,color='FFFFFF');c.fill=PatternFill('solid',fgColor='1F4E78')
  for col,wd in zip('ABCDEFGH',[9,60,10,45,13,15,20,50]): w.column_dimensions[col].width=wd
  w.freeze_panes='A2';w.auto_filter.ref=w.dimensions
s=wb.create_sheet('Ringkasan')
for ch in ['Shopee','TikTok']:
  dd=[x for x in d if x['ch']==ch];s.append([ch,'SKU selisih',len(dd)])
s.append(['Sumber gudang',sys.argv[3]])
wb.save(sys.argv[2]);print(len(d),'SKU selisih ->',sys.argv[2])
