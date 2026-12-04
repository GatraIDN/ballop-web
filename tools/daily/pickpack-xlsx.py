"""Pickpack Stock > Histories > Export (stock_histories_*.xlsx) -> ppmoves.json for tools/import-pickpack.js.
Same mapping as the Excel fallback in public/admin-pickpack.js. No buyer data is in the export.
Run: python -X utf8 -I tools/daily/pickpack-xlsx.py "<stock_histories_....xlsx>" <out.json>"""
import json, re, sys
from collections import defaultdict
from datetime import datetime
import openpyxl

src, out = sys.argv[1], sys.argv[2]
ws = openpyxl.load_workbook(src, read_only=True).active
it = ws.iter_rows(values_only=True)
h = [str(x or "").strip().lower() for x in next(it)]
c = h.index
I = dict(id=c("id"), d=c("posting date"), t=c("posting time"), item=c("item"), wh=c("warehouse"), q=c("qty"),
         bal=c("balance"), rt=c("ref type"), rid=c("ref id"))


def wh_name(w):
    return re.sub(r"^W/?H\s*-\s*", "", str(w or ""), flags=re.I).title()


raw = []
for r in it:
    if r[I["d"]] in (None, "") or r[I["q"]] in (None, ""): continue
    d = r[I["d"]]
    d = d.strftime("%Y-%m-%d") if isinstance(d, datetime) else str(d)[:10]
    p = [x.strip() for x in str(r[I["item"]] or "").split(" - ")]
    raw.append(dict(item=str(r[I["item"]] or "").strip(), id=int(r[I["id"]] or 0), date=d, time=str(r[I["t"]] or "")[:5], product=re.sub(r"^BALLOP ", "", p[0]),
                    color=p[1] if len(p) > 1 else "", size=" - ".join(p[2:]), wh=wh_name(r[I["wh"]]),
                    qty=int(r[I["q"]] or 0), after=int(r[I["bal"]] or 0), rt=str(r[I["rt"]] or ""), rid=r[I["rid"]]))

se = defaultdict(list)
for r in raw:
    if r["rt"] == "Stock Entry": se[r["rid"]].append(r)

rows = []
for r in raw:
    why, ch, dest, ref, rt, q = r["rt"], "", "", f"#{r['rid']}", r["rt"], r["qty"]
    if rt == "Order": why, ch, ref = "Order marketplace", "Marketplace", f"ORD#{r['rid']}"
    elif rt == "Order Return": why, dest, ref = "Retur dari customer", "Customer", f"RET#{r['rid']}"
    elif rt == "Stock In": why, dest, ref = "Barang datang (stock in)", "Supplier", f"IN#{r['rid']}"
    elif rt == "Stock Audit": why, dest, ref = ("Opname: lebih" if q > 0 else "Opname: kurang"), "Opname", f"AUD#{r['rid']}"
    elif rt == "Stock Entry":
        ref = f"SE#{r['rid']}"
        other = next((x for x in se[r["rid"]] if x["wh"] != r["wh"] and (x["qty"] > 0) != (q > 0)), None)
        if other: why, dest = ("Transfer keluar" if q < 0 else "Transfer masuk"), other["wh"]
        else: why, dest = ("Stock entry keluar (sample/KOL/event)" if q < 0 else "Stock entry masuk (barang balik)"), "Stock entry"
    rows.append(dict(item=r["item"], id=r["id"], date=r["date"], time=r["time"], sku="", product=r["product"], color=r["color"], size=r["size"],
                     wh=r["wh"], qty=q, after=r["after"], why=why, ch=ch, dest=dest, ref=ref))
rows.sort(key=lambda x: (x["date"] + x["time"], x["id"]))
json.dump({"pulledAt": datetime.now().astimezone().isoformat(), "rows": rows}, open(out, "w", encoding="utf8"),
          ensure_ascii=False, separators=(",", ":"))
print(f"{len(rows)} mutasi, {rows[0]['date']} s/d {rows[-1]['date']}, net {sum(x['qty'] for x in rows)} -> {out}")
