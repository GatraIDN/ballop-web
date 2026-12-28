# Workflow Ballop (untuk Claude)

Catatan kerja dari user (GatraIDN). Berlaku di akun Claude mana pun, jadi tidak perlu dijelaskan ulang.

## ▶ DAILY ROUTINE BALLOP ("kerjakan daily routine ballop")
Kalau user bilang **"kerjakan daily routine ballop"** (atau "daily routine", "update harian ballop"), jalankan
semua langkah di bawah **berurutan tanpa bertanya lagi**. Detail tiap langkah ada di bagian-bagian di bawahnya.
Semua yang dipakai adalah **file atau data terbaru yang di-download/diambil langsung hari itu**, bukan file lama.

**Aturan umum**
- **SUPER HEMAT TOKEN (permintaan user, wajib):** jangan screenshot kecuali benar-benar perlu (tidak bisa dibaca lewat
  teks). Gabungkan langkah (`browser_batch`), output tool sependek mungkin, cetak hanya yang berubah/beda, jangan cek
  ulang hal yang sudah pasti. Validasi sebelum menyimpan data/stok tetap wajib.
- **MODE DIAM (permintaan user 2026-12-10, wajib):** jangan screenshot apa pun, jangan tanya-tanya, jangan ketik
  penjelasan/update progres di tengah jalan. Kerjakan semua langkah langsung, balas hanya sekali saat selesai
  (tabel ringkasan singkat). Ini menggantikan aturan "update singkat tiap langkah" di bawah.
- **SKIP (permintaan user 2026-12-01), jangan dibuka atau ditanyakan lagi:** Iklan Eksternal Shopee
  (`web-shopping-ads`: spending tipe E dan saldo `shopeeExt`), `ads.tiktok.com` / TikTok Business Center, dan saldo
  `tiktok` (top up otomatis). Spending GMV Max dari `seller-id.tokopedia.com` tetap diambil. Catatan di bawah tentang
  bagian ini hanya arsip. Angka saldo yang disalin otomatis bukan saldo terbaru, jadi jangan dilaporkan sebagai saldo hari ini.
- Browser: Brave + Claude in Chrome. Mulai dengan `tabs_context_mcp {createIfEmpty:true}` dan kerjakan di tab group
  sendiri. Shopee Seller Centre dan TikTok/Tokopedia Seller Centre sudah login. Tab group bisa hilang di tengah jalan;
  kalau tool bilang tab tidak ada di group, panggil `tabs_context_mcp {createIfEmpty:true}` lagi.
  Bisa ada beberapa browser terhubung (Chrome + Brave) dan namanya ("Browser 1/2") bisa tertukar: cek dengan
  `list_connected_browsers`, pilih satu, lalu pastikan `!!navigator.brave === true` di tab sebelum mengubah apa pun.
- Download dari JS (blob) di seller-id.tokopedia.com bisa diblokir Brave. Untuk data kecil (mis. baris iklan TikTok)
  cetak ringkas per potongan dari `javascript_tool`, lalu tulis JSON-nya di scratchpad.
- Periode harian = **tanggal 1 bulan berjalan sampai hari ini** (LIVE: sampai kemarin). Diulang setiap hari; semua
  importer upsert/replace sehingga tidak dobel.
- File hasil download masuk ke `C:\Users\danan\Downloads`. Ambil yang paling baru (`Get-ChildItem … | Sort LastWriteTime`).
- Setiap import: **dry run dulu**, cek angkanya masuk akal, baru `--write`. DB = production.
- Ada **password atau verifikasi 2 langkah**? Lewati langkah itu, lanjutkan langkah lain, dan laporkan di akhir. Claude
  tidak mengetik password atau kode verifikasi, dan juga tidak memakai autofill browser untuk login/verifikasi.
  Password Shopee sudah tersimpan di browser user: begitu popup muncul, **langsung kasih tahu user** (jangan tunggu
  akhir) supaya user klik kolom password → autofill → Verifikasi sendiri, lalu Claude lanjutkan langkah itu.
- Kasih update singkat ke user di tiap langkah. Di akhir, laporkan dalam satu tabel ringkasan (langkah, hasil, angka utama, yang dilewati).
- Kalau ada **kode yang berubah**: commit + push langsung (author `GatraIDN <areloa.official@gmail.com>`).
  Import data saja tidak perlu commit.

**Urutan langkah**
1. **Stok gudang → dashboard.** Pakai file stok gudang hari ini (`Stock DD.MM.xlsx` terbaru di Downloads). Kalau file
   hari ini belum ada, minta user mengirim filenya, atau minta link dashboard gudang lalu catat di sini. Import:
   `import-stock-file.js --date=<hari ini>` (lihat "Excel harian").
2. **Stok Shopee & TikTok = singkron manual pakai pensil** (permintaan user 2026-12-15). User kirim Excel stok gudang
   (Pickpack `stock_balance_ (N).xlsx`) tiap hari. Ikuti **`singkron-stok-ballop.md`**: bandingkan, buat Excel selisih,
   edit manual di Shopee & TikTok sampai sama, laporkan yang gagal (promo terkunci / stok dialokasikan).
3. **Order Shopee + TikTok** (export 1–hari ini) → `import-market-file.js`.
4. **Income Shopee + TikTok** (export 1–hari ini) → `import-market-file.js`.
5. **Spending iklan** Shopee (Produk, Toko, Banner, Live) + TikTok (Product & LIVE GMV Max), per hari
   1–hari ini → `tools/daily/ads.js` → `import-ads-json.js`.
6. **Saldo iklan** (Shopee, Meta Billing) → `tools/daily/save-adbudget.js`.
7. **Data LIVE TikTok** (export bulan berjalan, sampai kemarin) → `import-market-file.js`.
7b. **Riwayat gudang (Pickpack) → dashboard.** User kirim Excel `stock_histories_….xlsx` (Pickpack › Stock › Histories ›
   Export) tiap hari; kalau belum ada, minta. `python -X utf8 -I tools/daily/pickpack-xlsx.py "<xlsx>" <scratchpad>/ppmoves.json`
   → `node --env-file=.env tools/import-pickpack.js <scratchpad>/ppmoves.json` dry run → `--write`. Menu Riwayat gudang
   membaca kv `ppmoves` (user tidak perlu upload).
7c. **Google Sheet "BALLOP Work Plan" › tab `Ads Summary`** (wajib tiap hari, permintaan user 2026-12-28). Ikuti
   "Update Ads Summary harian" di bawah. Jalankan setelah langkah 3 dan 5, karena angkanya diambil dari DB.
8. **Laporan akhir** ke user: tabel per langkah, angka (order baru, omzet, spend, saldo, SKU stok yang berubah),
   dan daftar yang dilewati atau perlu dicek.

## Google Sheet utama = "BALLOP Work Plan" (database daily work Ballop, permintaan user 2026-12-28)
https://docs.google.com/spreadsheets/d/1HLvts7vcQRgEWT0jN-3vou1QxZdr30kGvedqqyWpVNM/edit
Semua catatan kerja harian Ballop yang perlu Google Sheet masuk ke sini, jangan bikin sheet baru. Tab yang diisi Claude:
`Ads Summary` (gid 139861599, tiap hari) dan `Campaign` (gid 1880852009, tiap submit campaign). Tab lain
(Overview, Work Plan, Timeline, Decisions, Data Check, Budget, January Calendar, Content Plan, Price) hanya diubah kalau user minta.
Tulis lewat konektor Google Sheets (`update_values`), tanpa browser.

## Update Ads Summary harian
Kolom C = tanggal 1, D = tanggal 2, dst (tanggal 28 = AD). Isi mulai **hari terakhir yang sudah terisi** (biasanya baru
sebagian hari, jadi ditimpa) sampai hari ini. Hari yang lebih lama jangan diubah.
- **Baris 8-11 (spending, sampai hari ini)** dan **22, 23, 28, 29 (QTY & GMV, sampai kemarin)**:
  `node --env-file=.env tools/daily/ads-summary.js <dari> <sampai>` mencetak isi per baris. QTY/GMV = order tanpa yang batal per tanggal
  order; Shopee = net + diskon Shopee; TikTok tanpa order Tokopedia.
- **Baris 18-21 (Shopee, sampai kemarin)**, dari tab `seller.shopee.co.id/datacenter/overview`: fetch
  `/api/mydata/v3/dashboard/key-metrics/?start_time=<unix 00:00 WIB>&end_time=<+86400>&period=day&fetag=fetag` per hari (URL harus string).
  Visitor = `hybrid_uv`, Click = `product_clicks`, CTR = `product_clicks / shop_pv`, Conversion = `shop_uv_to_confirmed_buyers_rate`.
  B20 dan B21 = rumus yang sama dengan `period=month`, tanggal 1 sampai kemarin.
- **Baris 24-27 (TikTok, sampai kemarin)**, dari `seller-id.tokopedia.com/compass/data-overview?shop_region=ID&platform_data_source=shop`:
  bungkus fetch/XHR, pilih tanggal 1 sampai kemarin di Metrik utama, baca respons `us_overview_day_trend` (`data[0].intervals[].rows[0].values`).
  Visitor = 6071, Click = 8018, CTR = 8018 / 8016, Conversion = 6073. B26 = total 8018 / total 8016.
- CTR dan conversion ditulis sebagai pecahan (0,0456 = 4,56%). **Jangan timpa rumus**: kolom B selain B20, B21, B26, dan baris 12.
- Setelah menulis, baca ulang kolomnya dan cocokkan. ID metrik bisa berubah: cek dulu dengan hari yang sudah terisi.
- Ganti bulan: tab ini khusus Desember 2026. Awal bulan duplikat tab-nya jadi `Ads Summary <Bulan YYYY>`, kosongkan angkanya, ganti
  judul, tanggal, hari, minggu, dan kategori, lalu catat gid barunya di sini. Tab bulan lama jangan dihapus.

## Submit campaign Shopee
Kalau user minta submit campaign/promo Shopee: ikuti **`campaign-shopee-ballop.md`**.
Ringkas: stok dashboard > 15, rekomendasi Shopee >= net price (kolom K sheet harga), stok promo = minimal sesi (maks. 10),
yang disubmit dicatat di "BALLOP Work Plan" tab `Campaign`, yang dilewati di "Ballop - Log Campaign Shopee" tab `Skip`. Hemat token: tanpa screenshot.

## Repo & deploy
- Repo `D:\Claude\ballop-web` → GitHub `GatraIDN/ballop-web`, branch `main`, auto-deploy Vercel ke **ballop.web.id**.
- **Setiap perubahan kode langsung commit + push** ke `main` tanpa tanya (git user.name `GatraIDN`). Jangan pernah commit `.env`.
- `.env` lokal menunjuk ke **Supabase production** yang sama dengan situs live. Edit di admin lokal = mengubah data asli.
- Jalankan lokal: launch config `ballop-web` di `D:\Claude\.claude\launch.json` (port 4321).
- `gh` CLI ada di `"C:\Program Files\GitHub CLI\gh.exe"` (tidak ada di PATH), login sebagai GatraIDN.

## Excel harian dari user → import ke DB
User mengirim Excel harian di `Downloads`. Update data ke kode/DB lalu commit + push otomatis (kalau ada kode yang berubah).
- **Stok 3PL** (`Stock DD.MM.xlsx`, kolom Customer/Item/UoM/W/H/Opening/…/Ending):
  ```
  cd D:/Claude/ballop-web; node --env-file=.env tools/import-stock-file.js "<file>" --date=YYYY-MM-DD
  ```
  Itu dry run. Ulangi dengan `--write` untuk menyimpan. Script menulis `stock3pl` + `stockhist` dan backup di `data/`
  (`data/` di-gitignore, jadi import data saja tidak perlu commit).
- Format lain: cek dulu `tools/` (`import-market-file.js`, `import-ads-json.js`, `import-consign.js`, `ops-to-json.py`,
  `stocktaking-to-json.py`, `apply-bundle.js`, `split-tokopedia.js`) sebelum membuat importer baru.

## Sinkron stok via BigSeller (TIDAK DIPAKAI sejak 2026-12-15)
**Rule "STOK PUSH" DIMATIKAN 2026-12-15 atas permintaan user.** Stok sekarang lewat `singkron-stok-ballop.md`
(edit manual pensil). Jangan nyalakan lagi kecuali user minta. Catatan lama di bawah hanya referensi.
Rule "STOK PUSH" dinyalakan lagi atas permintaan user. Sebelum rule yang pernah mati dinyalakan, samakan dulu On Hand
dengan gudang (Stock Count), karena push menimpa stok toko. Sesudah Stock Count, cocokkan On Hand per SKU dengan file,
cek Push Record, dan kalau belum ter-push klik Push Now di baris rule. Jangan campur dengan edit manual di toko.
File import ditaruh di `data/bs/` (folder sesi, di-gitignore) supaya bisa di-upload.

BigSeller (bigseller.com, login di Brave profil ballop) terhubung ke Shopee "Ballop Official Store" dan TikTok
"Ballop Tiktok". Setup yang sudah dibuat:
- **Merchant SKU** = kode Pickpack `GBI-SPRT-xxxxxx` (347 item gudang), judul `BALLOP <nama item gudang>`.
  Kode diambil dari `D:\Claude\gudang-ballop\Gudang-Ballop.xlsx` sheet Master SKU. SKU lama `A0001`–`A0034` bukan
  milik gudang, jangan dipakai.
- **Mapping**: 362 varian Shopee + 353 varian TikTok sudah di-mapping ke Merchant SKU (pencocokan `match.js`).
  Listing bundle/set (Play & Recover, Match Set, Flex Set, Complete Set, Recovery Set, + Gift) dan Add-On Gift
  sengaja TIDAK di-mapping, jadi stoknya tidak disentuh BigSeller. Ukuran yang tidak ada di gudang juga tidak di-mapping.
- **Push rule** "STOK PUSH" (free plan: 1 rule, maks 500 SKU) = semua Merchant SKU yang ter-mapping, Default
  Warehouse, 100% available, status ON (auto push).
- Harga tidak pernah diubah lewat BigSeller.

**Update kalau ada file stok gudang baru:**
1. `cd D:/Claude/ballop-web; python -I tools/daily/bigseller-stock.py "<Stock file>" <scratchpad>/bs`
   → `bs-count-skus.xlsx`, `bs-count-results.xlsx` (+ `bs-new-skus.xlsx` kalau ada item gudang baru).
2. BigSeller › Inventory › Warehouse › **Stock Count** › Add Count Task › By Merchant SKU › Import & Update
   (`bs-count-skus.xlsx`) › Generate Task › Start Counting.
3. Di task Counting: Import & Export › Import Counting (`bs-count-results.xlsx`) › Continue › **Finish Counting**.
   On Hand BigSeller menjadi = gudang, dan rule otomatis push ke Shopee & TikTok.
4. Cek Push Inventory › **Push Record** › filter Failed. "Too many requests" (rate limit TikTok) → tunggu ±1 menit,
   centang semua → Push Again. "participated in a promotion ... reserved" = stok promo Shopee lebih besar dari stok
   gudang; laporkan ke user (harus dikurangi di Seller Centre), jangan diubah sendiri.
5. Cek task di tab Completed. Kalau statusnya "Partially Successful", buka Details › Count Failed (mis. "count qty is
   less than allocated stock + reserved inventory"). SKU yang gagal itu **langsung edit manual** di Shopee & TikTok
   Seller Centre (lihat "Sinkron stok Shopee & TikTok dari data gudang") ke angka gudang, tanpa tanya user dulu, lalu laporkan.
- Ada produk/varian baru di toko: Sync Product di BigSeller, lalu mapping varian baru ke Merchant SKU-nya
  (SKU Mapping › Map Merchant SKU › Import to Edit Mapping: export "No Merchant SKU Mapped", isi kolom Merchant SKU,
  import). Item gudang baru: buat Merchant SKU dulu (Merchant SKU › Import & Export › Create Merchant SKU) lalu tambahkan
  ke rule STOK PUSH. Kalau ragu cocoknya, jangan di-mapping; laporkan.
- Download dari bigseller.com di Brave harus diizinkan (multiple downloads); sudah diizinkan user 2026-11-23.

## Riwayat gudang (Pickpack) di admin (4 Des 2026)
- Menu Gudang › **Riwayat gudang (Pickpack)** (`public/admin-pickpack.js`, API `GET /api/pickpack`, kv `ppmoves`, hanya baca; akses modul stock3pl/mutasi). Pilih tanggal, lihat barang keluar/masuk, sebab, channel, tujuan/asal, per produk, per tanggal, dan download CSV. Transfer antar gudang disembunyikan kecuali dicentang.
- Update data: tarik Pickpack dengan `D:\Claude\gudang-ballop\extract.js` (lihat `gudang-ballop/CLAUDE.md`), lalu
  `python -X utf8 -I D:/Claude/gudang-ballop/to-web.py` → `cd D:/Claude/ballop-web; node --env-file=.env tools/import-pickpack.js D:/Claude/gudang-ballop/data/web/ppmoves.json` (dry run) → `--write`. Isi kv diganti seluruhnya. Cek: net semua mutasi = stok gudang sekarang.
- Tidak menyimpan nama, alamat, atau telepon pembeli. "Tujuan" = channel untuk order marketplace; untuk B2B/event/receipt diambil dari customer dan memo Pickpack. Pickpack tidak menyimpan kota tujuan.

## Sinkron stok Shopee & TikTok dari data gudang (cadangan, hanya kalau BigSeller gagal)
Permintaan rutin: "update stock di tiktok & shopee pake data gudang terbaru".
- Sumber angka: file stok gudang terbaru. **Stok = jumlah `Ending` gudang NORMAL** (Bintaro + Gunung Sindur);
  gudang DAMAGED tidak dihitung.
- Browser: Brave + ekstensi Claude in Chrome. Buat tab group baru (`tabs_context_mcp` createIfEmpty). Kedua seller
  center sudah login di Brave.
- **Edit dari daftar produk saja, jangan buka produk satu per satu:**
  - Shopee: `seller.shopee.co.id/portal/product/list/all?page=1&size=48`. Klik "Lihat Semua (n SKU Produk)" untuk
    membuka semua varian. Ikon pensil (`.quick-edit-icon`) di kolom Stok membuka popup "Atur Stok" berisi semua
    varian satu produk → isi angka → klik **Update**.
  - TikTok/Tokopedia: `seller-id.tokopedia.com/product/manage?tab=active`. Klik "Expand" per produk. Klik kolom stok
    SKU → popover "Total stock" → isi → **Save**. Bandingkan dengan **Total stock** di popover, bukan angka di list
    (angka list = available, tanpa reserved/committed). List-nya lazy-load, jadi scroll ke bawah untuk memuat produk berikutnya.
- **Lewati** listing yang **diarsipkan / delist / deactivated** (permintaan user), dan listing **bundle/set**
  (Complete Set, Match Set, Flex Set, Play & Recover, Recovery Set). Laporkan saja, jangan diubah.
- Pencocokan: nama produk + warna + ukuran EU. Nama di gudang bisa beda dari nama di marketplace:
  Wayden = WYDN S200, Veloster = BALLOSTER, Speedster "neon" = TURBO SPEEDSTER R4 NEON, Rora Mary Jane = VELCRO RORA
  MARY/MERY JANE, Bed King Acupressure (EU 39/40/42/43) = BEDKING DIET SLIPPERS, warna Black di Attivo/Ready Walk =
  ALL BLACK, Gradient White = OFF WHITE. Ukuran gudang seperti `235~240 (EU 36.5~37)` = Shopee `EU 36.5/37`.
  Kalau ragu, jangan diubah; laporkan ke user.
- Shopee punya "Stok Dikunci untuk Promosi". Total stok tetap di-set sama dengan angka gudang. Kalau angka gudang di
  bawah stok terkunci, Shopee menolak dan SEMUA perubahan di popup itu batal: keluarkan varian itu, simpan varian
  lain, lalu laporkan. Popup yang tertahan juga membuat produk berikutnya di `__shopeeApply()` terlewat ("nochange").
  Pakai `/portal/product/list/live/all?page=1&size=48`, pindah halaman lewat tombol next, dan muat ulang sebelum cek.
- TikTok bisa memunculkan CAPTCHA kalau produk dibuka terlalu cepat. Berhenti, biarkan tab terbuka, minta user menyelesaikannya.
- Helper siap pakai di `tools/daily/`: `wh-map.py` (stok gudang → wh.json), `match.js` (pencocokan nama/warna/size),
  `shopee-stock.js` (`__shopeeScan()` lalu `__shopeeApply()` per halaman), `tiktok-stock.js` (**JANGAN DIPAKAI**: bisa salah produk karena baris tabel dipakai ulang saat scroll; cara pakai ada di komentar
  file: state disimpan di localStorage karena halaman sering reload; jalankan per 30 detik sampai `complete`, scroll
  ke bawah untuk memuat produk lain). Output tool terpotong ±1.500 karakter, jadi ambil hasilnya sepotong-sepotong.

## Update order & income harian (Shopee + TikTok)
Setiap hari export **dari tanggal 1 bulan berjalan sampai hari ini** (mis. tgl 11 → 1–11, besok 1–12). Import
upsert berdasarkan key, jadi data yang diulang tidak dobel. Buka di tab baru (Brave, Claude in Chrome).
1. **Shopee order**: `seller.shopee.co.id/portal/sale/order` → Export → periode 01–hari ini → Export → Download
   (`Order.all.YYYYMMDD_YYYYMMDD.xlsx`).
2. **Shopee income**: `seller.shopee.co.id/portal/finance/income` → tab "Sudah Dilepas" → periode "Dalam bulan ini"
   → Export → ikon daftar laporan → Download (`Income.sudah dilepas.id.….xlsx`).
3. **TikTok order**: `seller-id.tokopedia.com/order` → tab All → Filter → Time created "Current month" → Apply →
   Export → format Excel → Export → Download (`All order-YYYY-MM-DD-HH_MM.xlsx`). UI Indonesia (2026-11-23):
   Filter → Waktu dibuat → "Bulan ini" → Terapkan → Ekspor → Excel → Unduh → Unduh di riwayat
   (`Semua pesanan-YYYY-MM-DD-HH_MM.xlsx`).
4. **TikTok income**: `seller-id.tokopedia.com/finance/bills` → Statements → View by statements → Export → "This month"
   → OK → Export → Export history → Download (`income_<timestamp>(UTC+7).xlsx`). UI baru (2026-11-23): halaman
   Keuangan › Transaksi tab "Selesai" → Unduh → "Bulan ini" → OK → Ekspor → Riwayat ekspor → Unduh. Datanya di sheet
   "Detail pesanan" (sheet lain dilewati importer, itu normal).
5. Import tiap file (dry run dulu, lalu `--write`):
   `cd D:/Claude/ballop-web; node --env-file=.env tools/import-market-file.js "<file>" --write`
   Order Tokopedia otomatis dipisah dari export TikTok (kolom Purchase Channel / Order source).
- Kalau halaman meminta password, minta user yang memasukkannya. Claude tidak mengetik atau mengisi password.

## Update spending iklan harian (Shopee + TikTok)
Sama seperti order/income: tiap hari tarik **tanggal 1 sampai hari ini**, data **per hari**. Import mengganti
baris iklan Shopee & GMV Max di rentang tanggal itu, jadi tidak dobel. Ambil lewat API internal halaman (fetch dari
tab yang sudah login), bukan download file:
- **Shopee Iklan Shopee** (`seller.shopee.co.id/portal/marketing/pas/index`): tangkap URL + body request
  `POST /api/pas/v1/report/get_time_graph/` (hook XHR, lalu klik tab Iklan Produk). Kirim ulang dengan
  `start_time`/`end_time` (unix, WIB 00:00 tgl 1 sampai 23:59:59 hari ini), `agg_interval: 96` (= per hari; 24 = per 6 jam),
  `campaign_type` + `filter_params.campaign_type`:
  `product_homepage_v2` (Iklan Produk → tipe P), `shop_homepage` (Iklan Toko → S), `search_brand_homepage` (Banner → B),
  `live_stream_homepage` (Live → L). Metrics: `cost`, `broad_gmv` (keduanya **dibagi 100000**), `broad_order`,
  `impression`, `click`. Jangan pakai `new_cpc_homepage` (gabungan produk + toko).
- **Shopee Iklan Eksternal** (`seller.shopee.co.id/portal/web-shopping-ads/dashboard`): tangkap URL
  `GET /api/selleradmin/v1/report/account/list`, ganti `channel_type=102` (Iklan Meta/CPAS; 104 = eksternal lain),
  `data_group_by_type=2` (per hari), `start_time`/`end_time` unix. `adv_list` berisi expense_local/impressions/clicks,
  `sale_list` berisi gmv_local/orders → tipe E.
- **TikTok GMV Max** (`seller-id.tokopedia.com/ads-creation/dashboard`): tangkap URL + body
  `POST /oec_ads/shopping/v1/oec/stat/post_overview_stat` (ubah tanggal di dashboard). Kirim per hari
  (`start_time` = `end_time` = `YYYY-MM-DD`, `campaign_shop_automation_type: 2`) dengan `external_type_list: ["304"]`
  = **Product GMV Max** (tipe G) dan `["305"]` = **LIVE GMV Max** (tipe GL). Metrics: `cost`,
  `onsite_roi2_shopping_value` (gross revenue), `onsite_roi2_shopping_sku` (order).
- Helper siap pakai: `tools/daily/ads.js` (paste ke tab, ikuti komentar di file: hook → klik/ubah tanggal → panggil fungsi).
- Simpan baris `[tanggal, tipe, judul, spend, gmv, order, impresi, klik]` ke `shopee.json` / `tiktok.json` (scratchpad),
  lalu: `cd D:/Claude/ballop-web; node --env-file=.env tools/import-ads-json.js shopee.json tiktok.json` (dry run) → `--write`.
- Cek silang: total spend per hari harus sama dengan angka di dashboard Seller Centre.

## Update data LIVE harian (TikTok)
- `seller-id.tokopedia.com/compass/live-analysis/live-details` (Analytics › LIVE & video › LIVE › Details).
  Date picker → mode **Month** → bulan berjalan. Hasilnya tanggal 1 sampai **kemarin**, karena data hari ini belum
  tersedia → **Export** → ikon daftar export → Download (`Live Analysis<timestamp>.xlsx`).
- Import: `node --env-file=.env tools/import-market-file.js "<file>"` (dry run) → `--write`. Satu baris per sesi LIVE,
  key = tanggal + jam mulai. Sesi lama yang sudah punya Room ID dicocokkan lewat tanggal + jam mulai, jadi tidak dobel.

## Update saldo iklan harian (menu "Sisa saldo iklan", data `adbudget`)
Satu record per tanggal: `shopee`, `shopeeExt`, `tiktok`, `metaCampaign`, `metaCpas`. Kalau tanggalnya sama, record lama diganti.
- `shopee`: angka "Saldo Iklan" pertama di `seller.shopee.co.id/portal/marketing/pas/index`.
- `shopeeExt`: "Meta Saldo Iklan" di `seller.shopee.co.id/portal/web-shopping-ads/dashboard`.
- `tiktok`: "Available cash balance" di Payment Portfolio TikTok Business Center (BC "BALLOP INDONESIA").
  Business Center sering minta **verifikasi 2 langkah**. User yang harus menyelesaikannya.
- `metaCampaign` / `metaCpas`: Meta Billing › akun "Campaign Ads" dan "CPAS Shopee".
- Simpan: `node --env-file=.env tools/daily/save-adbudget.js YYYY-MM-DD shopee=… shopeeExt=… [tiktok=…] [metaCampaign=…] [metaCpas=…]`
  (dry run) → tambah `--write`. Saldo yang tidak diisi otomatis disalin dari record terakhir dan dicatat di `note`.

## Laporan penjualan Weekly Eagle (bulanan)
Baca dulu `D:\Claude\data\sales\tools\TUTORIAL-weekly-eagle.md` (script `calc.py`, `ttread.py`, `build2.ps1`,
template 3 channel). Raw data di `D:\Claude\data\sales\<YYYY-MM>\`. Channel: Shopee, TikTok, Tokopedia (Tokopedia
dipisah dari export TikTok lewat kolom `Purchase Channel`). Minggu mulai Senin, minggu parsial di ujung bulan
digabung, item "TIDAK UNTUK DI JUAL" dikecualikan, bulan sebelumnya dihitung ulang dari raw data.

## Merapikan file stok untuk dibaca
Kalau user minta "rapihin data stock": buat salinan `<nama> - Rapi.xlsx` di Downloads dengan sheet Ringkasan Produk
(stok akhir per gudang + total), Stok per Size (pivot gudang jadi kolom) dan Data Lengkap (nama item dipecah jadi
Produk/Warna/Size/EU, ditambah kolom cek). File asli jangan diubah.

# ERP (/erp)
- Halaman `ballop.web.id/erp`: `public/erp.html`, `erp.js` (tampilan), `erp-calc.js` (semua rumus), `erp-i18n.js` (ID/KO/EN/VI), API + aturan di `lib/erp.js`.
- Data terpisah dari admin (kv `erp_*`). Login sama dengan admin; akses: admin, ecommerce, finance.
- Rumus: GMV (setelah diskon − refund) − MP fee (digabung) = revenue settle. Iklan & penyesuaian terpisah.
- Stok tidak disimpan, tapi dihitung dari `erp_moves` + penjualan yang dicentang "Potong stok". Stok awal 30 Nov 2026 = 2.095 pcs; potong stok baru mulai order 1 Des 2026.
- HPP kosong = belum diisi (bukan 0), jadi laba tampil "Belum lengkap". Jangan mengarang HPP.
- `tools/erp-seed.js` hanya untuk isi awal dan menolak jalan kalau ERP sudah ada isinya.
- **UI wajib sama persis dengan ERP HQ** (permintaan user 30 Nov 2026): `erp.css` = stylesheet HQ (tambahan cuma di bagian bawah), susunan & teks ikut HQ. Tambahan hanya fitur fee (tab "Income & MP Fee", rincian fee di form, kolom MP Fee & Revenue Settle, bagian fee di dasbor) dan link Edit.
- Template Excel penjualan & stok pakai nama kolom HQ. Batas stok aman default 20; stok 1–20 = Stok Menipis. Batas kas aman Rp412.467.518 = angka yang tampil di ERP HQ.
- Data November 2026 sudah masuk (549 baris order, 349 income); order itu tidak memotong stok. Tombol Sinkron AI dan kirim tutup buku belum terhubung ke HQ.

# Tema admin (glass, 30 Nov 2026)
- `/admin` memakai tema glass dari video user: `public/admin-glass.css` (dimuat setelah `admin.css`) dan `public/admin-glass.js` (ikon, search menu, pengingat, warna background, animasi). `admin.css` tetap dipakai untuk struktur komponen.
- Blur hanya untuk sidebar, topbar, dan pop-up. Jangan beri `backdrop-filter`/`transform` permanen ke `.stage` atau kartu (berat dan merusak pop-up `position: fixed`).
- Tema lama: git tag `admin-tema-lama-2026-11-30` dan `D:\Claude\backups\ballop-admin-tema-lama-2026-11-30\`.

# Monthly Report (laporan bulanan PPTX)
- Kalau user minta **monthly report Ballop**, baca dulu `D:\Claude\data\sales\tools\monthly-report\FORMAT-monthly-report.md`
  (format baku, sumber data, skrip). Revisi = ubah file yang sama.
- Setelah jadi, upload ke admin › Monthly Report: `node --env-file=.env tools/upload-monthly.js YYYY-MM "<file.pptx>"` → `--write`.
  Sertakan PDF hasil ekspor PPTX (argumen ke-3) untuk tombol **Lihat**. Jangan tampilkan nama Claude sebagai pengupload.
  Upload baru jadi versi terbaru, versi lama tetap ada. Tombol **Hapus** khusus admin dan permanen: jangan menghapus tanpa konfirmasi user.
  Jangan pakai Office/Google viewer karena file akan dikirim ke pihak luar.
- Akses: admin, ecommerce, finance. Filenya di bucket **privat** `reports` (`lib/monthly.js`), daftarnya di kv `monthly_reports`.
  **Repo GitHub private (dikonfirmasi user 4 Des 2026), tapi tetap jangan commit PPTX, data laporan, atau data keuangan/karyawan; jangan pakai bucket `uploads` (publik).** Backup admin cuma menyimpan daftar, bukan filenya.

# Ringkasan, Sales & Income = format Excel "Sales v3" (30 Nov 2026)
- Semua rumus ada di `public/admin-v3.js` (763 baris November sudah dicocokkan per pesanan dengan v3). Jangan bikin hitungan kedua.
- Income = GMV − Platform Fee − Ongkir − Affiliate + Subsidi. Potongan iklan per pesanan masuk Platform Fee. Penyesuaian (iklan dari saldo, refund setelah cair) tidak masuk Ringkasan/Sales; dijelaskan di Income data per channel.
- Carry over = order bulan sebelumnya yang cair bulan ini. Carry out = order bulan ini yang belum cair di akhir bulan (GMV, sebelum fee).
- Ringkasan per bulan: grafik income per hari cair + 9 kartu v3 + tabel Sales / Carry Over / Carry Out / GMV. Jangan tambahkan lagi kartu order/iklan/offline. Data live ada di menu Live (`admin-live.js`).
- Tiga section, GMV, NMV, dan NMV setelah iklan, masing-masing 3 kartu (Shopee, TikTok Shop, Tokopedia; `public/admin-trend.js`) dipakai di Ringkasan, PDF Ringkasan, dan Daily Report (permintaan user): **GMV** = order tanpa yang batal dan tanpa retur/refund, sebelum potongan fee (harga setelah diskon seller; permintaan user 4 Des 2026); **NMV** = GMV − semua fee + subsidi ± penyesuaian, **tanpa iklan**; **NMV setelah iklan** = NMV − spending iklan, plus grafik batang spending iklan per tanggal. Grafik = per tanggal order di bulan yang dipilih (4 Des 2026, permintaan user), angka kartu = total bulan.
- Iklan di NMV setelah iklan memakai data spending (`ads`, semua campaign). Potongan iklan dari order dan saldo tidak dihitung supaya tidak dobel. Meta CPAS masuk Shopee; iklan TikTok hanya dipotong di TikTok (dipakai bersama Tokopedia); Meta awareness hanya di total. Order yang belum cair memakai perkiraan fee dengan label sendiri.
- "Copy teks report" tetap memakai hitungan daily report lama; tanggalnya diatur lewat tombol ✎.

# Report divisi BD & Content Creator (30 Nov 2026)
- `public/admin-division.js` + `lib/division.js` (kv `div_<tabel>`, cek `rev` per tabel). Halaman `dailytask_bd` dan `dailytask_cc` dibuka di tab Report; HTML yang sama dipakai di PDF (bahasa Inggris). BD mengikuti PPTX "경영성과 및 2027 운영계획", CC mengikuti Excel KPI bulanan, tetapi tanpa bagian Live team (permintaan user; kolom live di `cc_kpi` hanya disimpan, jangan ditampilkan lagi).
- Penjualan offline, piutang, dan stok di report BD dihitung dari data admin, jangan diketik manual. Sisanya dari tabel yang diedit lewat tombol ✎. Angka kosong = belum diisi, bukan 0.
- Report BD hanya sampai bagian Padel & Slipper Stock (permintaan user). Rencana 2027, roadmap, online growth, dan laba rugi 2027 jangan ditampilkan lagi; datanya (`bd_plan`, `bd_mix`, `bd_miles`, `bd_road`, `bd_pnl`) tetap tersimpan. `bd_pnl` hanya untuk modul `finance`.
- Event online (`on_events`, `on_rules`): menu E-commerce > Event online. Event internal, tidak tampil di website publik.
- Foto disimpan sebagai data URL di kv (privat, dikompres di browser), bukan di folder public.

# Customer service (30 Nov 2026)
- Daily task CS (`dailytask_cs`, 10 tugas, modul `cs`) + report `public/admin-csreport.js` (tabel `cs_cases`, `cs_reviews`, `cs_topics`, `cs_text`; angka chat dari `csdaily`). Permintaan Mister Lee: report CS hanya sisi CS (komplain, tukar ukuran, retur, dll.), **tanpa angka penjualan**.
- PDF CS = slide 16:9 (1280×720), **maksimal 4 slide** (permintaan user): ringkasan, Chat Performance (angka chat dari `csdaily`, tanpa penjualan), kasus customer, ulasan/pertanyaan/rencana (slide terakhir hilang kalau kosong). Kasus yang tidak muat ditulis jumlahnya; detail lengkap ada di tab Report. Tombol PDF di menu Customer service memakai slide yang sama.
- Kasus customer tidak menyimpan nama atau kontak, cukup nomor pesanan. Kasus lama yang belum selesai ikut terbuka di form bulan berjalan. Jangan mengarang kasus; data kosong = belum dicatat.
- Kasus dari data order (permintaan user): setelah import order + income, jalankan `python -I tools/daily/cs-reasons.py <out.json> "<file order Shopee>" "<file order TikTok>"`, lalu `node --env-file=.env tools/daily/cs-cases.js YYYY-MM <out.json>` (dry run), lalu `--write`. Nomor pesanan yang sudah ada dilewati, jadi isian CS tidak tertimpa. Alasan retur tidak ada di file export; jangan diisi sendiri.

# Finance = Dashboard Finance (4 Des 2026, menggantikan menu finance lama)
- Menu Finance sekarang hanya **Dashboard Finance** (`public/admin-fin.js`, API `lib/fin.js` `GET/PUT /api/fin`, kv `fin2_<part>`:
  cash, coa, journal, lk, pph, ppn, payroll; cek `rev` per part; modul `finance`). Menu lama (Daily task Finance, Jurnal,
  Keuangan, Biaya operasional) dilepas dari admin atas permintaan user; datanya tidak dihapus.
- Patokan = 6 Excel finance: Daily Report (kas Hana/BCA/Cash box), Jurnal Akuntansi, Laporan Keuangan, Rekap PPh Unifikasi,
  Rekap PPN (NON PKP), Rekap Gaji & PPh 21 (TER). Tab: Ringkasan, Kas harian, Jurnal (+ neraca saldo, daftar akun), Laporan keuangan, PPh, PPN, Gaji.
- Filter bulan + per tanggal (kosong = sebulan). Tombol **✓ Daily task** (kv `fin2_tasks`: daftar tugas bisa diatur, centang + catatan + rekonsiliasi saldo bank per tanggal) dan **PDF** (template `pdf-report.js`, isi mengikuti tab & periode; Daily Report = cash summary + rincian + daily task + kolom tanda tangan).
- Finance menginput harian di halaman itu. Rumus gaji = rumus Excel (pro-rata /21, BPJS, TER A/B/C, PPh manual).
- Import ulang dari Excel (menimpa part): `python -X utf8 -I tools/finance-xlsx.py "<folder>" <scratchpad>/fin.json`
  → `node --env-file=.env tools/import-finance.js <fin.json>` (dry run) → `--write [--only=cash,pph]`. Menimpa input Finance di web.

# Daily task & PDF gabungan (30 Nov 2026)
- Tiga halaman dari kode yang sama (`BOARDS` di `admin-daily.js` dan `lib/daily.js`): `dailytask` (E-commerce, per akun), `dailytask_cc` (Creative, Sam, modul `content`), `dailytask_bd` (Offline, 46 tugas, modul `offline`). CC dan BD memakai satu checklist bersama untuk semua akun yang punya akses.
- Halaman `public/admin-daily.js`, API `lib/daily.js` (kv `dailytask`). Daftar tugas dan isinya milik tiap akun, disimpan per tanggal dengan cek `rev`. Akses: modul `online`. Status hanya diubah user; jangan ditandai selesai otomatis.
- "Export semua (1 PDF)" = Daily Task + Sales Summary + Ads Performance + Warehouse Stock. Isinya dari fungsi yang sama dengan PDF masing-masing (`Biz.salesReport(ym)`, `AdsCal.report(from,to,list)`, `StockReport.report()`), jadi jangan bikin hitungan kedua. Bagian yang tidak boleh dilihat akun itu tidak ikut.
- Teks semua PDF ini memakai bahasa Inggris sederhana. Stok selalu data terbaru, bukan stok pada tanggal report. Daily task di PDF hanya yang dicentang selesai, tanpa jam dan tanpa latest data (permintaan user).
