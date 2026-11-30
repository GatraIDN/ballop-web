# Reads only the order number and the cancel reason from the Shopee / TikTok order exports (never buyer data).
#   python -I tools/daily/cs-reasons.py out.json "<Order.all...xlsx>" "<Semua pesanan-...xlsx>"
import json
import sys
import warnings

import openpyxl

warnings.filterwarnings('ignore')
out = {}
for f in sys.argv[2:]:
    ws = openpyxl.load_workbook(f).active
    head = [str(c.value or '').strip() for c in ws[1]]
    shopee = 'No. Pesanan' in head
    cols = ['No. Pesanan', 'Alasan Pembatalan'] if shopee else ['Order ID', 'Cancel Reason']
    ix = [head.index(c) for c in cols]
    for row in ws.iter_rows(min_row=2, values_only=True):
        order, reason = [str(row[i] if row[i] is not None else '').strip() for i in ix]
        if not order or not reason or (not shopee and not order.isdigit()):
            continue
        out[order] = reason.split('Alasan:')[-1].strip()[:200]
json.dump(out, open(sys.argv[1], 'w', encoding='utf8'), ensure_ascii=False)
print(len(out), 'alasan')
