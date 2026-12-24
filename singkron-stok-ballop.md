# Singkron stok Ballop (manual pensil) — dipakai di daily routine

Permintaan user 2026-12-15: tiap hari user kirim Excel stok gudang (Pickpack `stock_balance_ (N).xlsx` di
`Downloads/Ballop Order Data/`, kolom Customer/Item/UoM/W/H/Opening/…/Ending). Claude bandingkan dengan stok Shopee &
TikTok, buat Excel selisih, lalu **edit manual lewat ikon pensil** sampai sama dengan gudang. Tanpa tanya ulang.

Stok gudang = jumlah `Ending` W/H NORMAL (Bintaro + Gunung Sindur). DAMAGED tidak dihitung. Gudang negatif → 0.
Browser: Claude in Chrome, Brave profil **ballop** (deviceId 09cc1cd7…, bisa tampil sebagai "Browser 1").
Helper ada di `tools/daily/sync/` (+ `tools/daily/match.js`, `shopee-stock.js`, `wh-map.py`). `S` = scratchpad.

## Langkah
1. **Map gudang**: `python -I tools/daily/wh-map.py "<file>" $S/wh.json`, lalu buat `$S/wh0.json` (nilai < 0 → 0).
2. **Receiver lokal** (background): `python -I tools/daily/sync/recv.py $S` → port 8765. POST `/<nama>` menyimpan
   `$S/<nama>.json`; GET `/<file>` menyajikan file dari `$S`. Output javascript_tool terpotong ±1.500 karakter dan
   teks ber-`=`/`&` diblok, jadi data besar selalu lewat receiver. Pakai `fetch` (XHR POST gagal di TikTok).
   Siapkan `$S/inj-shopee.js` = `window.__WH=<wh0.json>;` + `match.js` + `shopee-stock.js`; salin `sync/tt-edit.js` ke `$S`.
3. **Shopee** `seller.shopee.co.id/portal/product/list/live/all?page=1&size=48` (param `page` diabaikan; pindah halaman
   pakai `.eds-pager__button-next`, ±50 produk = 2 halaman). Per halaman: `eval(inj-shopee.js)`, `await __shopeeScan()`
   (expand + extract), simpan produk mentah (`localStorage.__sp`, format `[{name,parent,id,vars:[{v,stock}]}]`) lalu
   POST ke `/shopee`.
4. **TikTok** `seller-id.tokopedia.com/product/manage?tab=active`. Daftar produk dari API
   `/api/v1/product/local/products/list` (page_size 50) — tangkap URL bertanda tangan dengan membungkus `window.fetch`
   lalu klik tab "Aktif" pakai klik asli (ref dari `find`; `.click()` JS tidak memicu). Respons list hanya berisi 1 SKU
   per produk: untuk semua SKU bungkus fetch untuk `skus/list`, klik semua "Buka" + scroll sampai semua produk
   tertangkap, gabung jadi `{product_id: respons}` → POST `/ttskus`; list → POST `/tiktok`. URL tidak bisa diubah
   (tanda tangan, code 10000). Stok TikTok = jumlah `quantities[].total_quantity`.
5. **Bandingkan**: `cd $S; node D:/Claude/ballop-web/tools/daily/sync/cmp.js` → `rows.json` (pakai `match.js`).
   Excel: `python -I tools/daily/sync/excel.py $S/rows.json data/selisih-stok-YYYY-MM-DD.xlsx "<file>"`.
6. **Edit Shopee** (pensil "Atur Stok"): di tiap halaman `__shopeeScan()` → `__shopeeApply()` (jalankan di background,
   cek `window.__ap` tiap 40 dtk). Popup yang tertahan ("STILL OPEN") = stok **dikunci promosi** lebih besar dari
   gudang: tutup popup, apply produk lain satu per satu (`__shopeeDiffs={[id]:...}`), laporkan ke user. Selesai:
   reload + scan ulang, diff harus `{}` kecuali yang terkunci.
7. **Edit TikTok** (popover "Total stok" di kolom stok): per produk buka
   `product/manage?tab=active&search_content=<product_id>` (hasil 1 produk), lalu
   `eval(tt-edit.js); await __ttEdit(pid,{"<ukuran>":target})`. Script cek ID produk & 1 hasil, cocokkan baris SKU dari
   label ukuran, simpan lewat tombol Simpan. Aman diulang ("same"). Batch ±6 produk per `browser_batch` (lebih banyak
   bisa timeout). `savedisabled … dialokasikan, yaitu 1` = ada pesanan berjalan, tidak bisa < 1: laporkan.
   **Jangan** pakai `tiktok-stock.js` lama (bisa salah produk).
8. Isi kolom "Status edit" di Excel, kirim xlsx (SendUserFile), matikan receiver, laporkan singkat: jumlah SKU selisih
   per channel + yang gagal (promo terkunci / stok dialokasikan).

## Catatan
- Lewati listing arsip/delist dan bundle/set (regex BUNDLE di `cmp.js`).
- Rule BigSeller "STOK PUSH" sudah OFF (2026-12-15) supaya tidak menimpa edit manual. Jangan dinyalakan lagi.
- **Stok terkunci promosi:** cek juga **Flash Sale Toko** (`/portal/marketing/shop-flash-sale/list`), tidak tercatat di sheet campaign.
  Kunci = 1 pcs per sesi aktif/akan datang. Sesi "Akan Datang": Ubah › Ubah Flash Sale Toko › matikan switch varian itu saja › Konfirmasi.
  Sesi yang sedang berjalan tidak punya tombol Ubah. (24 Des 2026, Padel Pulse Blue EU 43)
