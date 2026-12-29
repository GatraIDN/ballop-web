# Submit campaign Shopee Ballop (trigger: "submit campaign shopee" / "submit promo ballop")

Permintaan user 2026-12-17. Hemat token: tanpa screenshot, baca lewat `javascript_tool` / `get_page_text`.

**Log submit = Google Sheet "BALLOP Work Plan" tab `Campaign`** (gid 1880852009, permintaan user 2026-12-28):
https://docs.google.com/spreadsheets/d/1HLvts7vcQRgEWT0jN-3vou1QxZdr30kGvedqqyWpVNM/edit
Semua yang disubmit (DISETUJUI, TERSUBMIT, DITOLAK, DITAKEDOWN) masuk ke sini. Header di baris 4, kolom A-Q, **tanpa kolom Tanggal**:
No, Campaign, Sesi, Periode Tayang, Nama Produk, ID Produk, Varian, Stok Dashboard, Stok Shopee, Batas Harga Campaign, Net Price,
Rekomendasi Shopee, Harga Submit, Stok Submit, Status, Keterangan, Link Takedown. Tulis baris baru di bawah baris terakhir (No
dilanjutkan) lewat konektor Google Sheets, samakan format dengan baris di atasnya, lalu baca ulang. Baris 1-3 judul dan ringkasan, jangan ditimpa.

Yang dilewati dan syarat sesi tetap di "Ballop - Log Campaign Shopee"
https://docs.google.com/spreadsheets/d/1wCwJ2BYtIAcJI30NzEV628bk1d26gby3KELzPx0GoRA/edit tab `Skip` (gid 554789191: DILEWATI, BELUM
DISUBMIT) dan `Campaign & Syarat` (gid 130010910). Tab `Submit` di sana tidak dipakai lagi. Produk Skip yang akhirnya disubmit:
pindahkan ke tab `Campaign`. Sumber data semuanya `data/campaign-log.json`.

## Aturan
1. **Stok** dari dashboard (kv `stock3pl`, `available`, tanggal hari ini). Hanya varian dengan stok **> 15**.
2. **Harga** dari sheet "Ballop Price and Plan" `1eQqciC1mufOdQVPA3v5xsSCZ3xN1M34Z8PiFZSCa_Q0` gid 1130427173
   (CSV: `/gviz/tq?tqx=out:csv&headers=0&gid=1130427173`): I = maks. diskon campaign %, J = harga campaign, **K = net price**.
   Rekomendasi Shopee **< net price → jangan submit**, tetap dicatat: status DILEWATI, "Harga di bawah net price".
   Lolos → submit di harga rekomendasi.
3. **Min. stok promo** di "Kriteria Toko & Produk" ("Min Item Level Promo Stock"): submit angka **terkecil** yang
   diizinkan per varian (min 5 → 5). Min **> 10 → lewati sesi**, catat alasannya. Kriteria tidak tercantum → catat, tanya user.
4. Catat semua: produk, ID, varian, harga, stok submit, status, link sesi (untuk takedown), syarat & ketentuan.

## Langkah
1. `seller.shopee.co.id/portal/marketing/cmt/campaign` (2 halaman) → Nominasikan Sekarang → daftar sesi → Nominasi Produk.
   Hanya sesi tipe Produk. Buka "Lainnya" di Rincian Sesi dan Kriteria, baca dengan `get_page_text`.
2. Paste `tools/daily/shopee-campaign.js`. `await __add([id produk])` → `__state()` (harga[2] = rekomendasi).
3. Buang yang tidak lolos: `__keep([id])` (produk), `__dropVar(kode)` (varian). Draf tersimpan di server.
4. Reload, paste lagi, `__tab('Menunggu Didaftarkan')`, `__stok(5)`, lalu `__submit({kode:[harga,stok]})` (batal sendiri kalau isi draf beda).
5. Cek `__tab('Dinominasikan')`: stok promo dan Status Nominasi (Disetujui / ditinjau / Ditolak).
6. Tambah ke `data/campaign-log.json`, lalu `python -X utf8 -I tools/daily/campaign-sheet.py data/campaign-log.json <folder> --baru=YYYY-MM-DD`,
   tulis yang disubmit ke tab `Campaign` (lihat Log submit di atas; submit.html masih punya kolom Tanggal, jadi jangan ditempel mentah).
   skip.html dan syarat.html: sajikan lewat `python -m http.server`, Ctrl+A, Ctrl+C, tempel di baris kosong pertama tab masing-masing.

## Catatan
- Tampilan sheet (logo + warna Ballop, dropdown status) dibuat `tools/daily/campaign-xlsx.py` → File › Impor › "Ganti spreadsheet".
  Itu MENIMPA semua isi dan mengubah gid, jadi hanya untuk ganti desain. Update harian: tempel baris baru (langkah 6).
  Status yang diubah user di Sheet harus disalin dulu ke `data/campaign-log.json` sebelum impor ulang.
- Stok Shopee bisa lebih kecil dari dashboard karena terkunci promo lain.
- Takedown: buka Link Takedown → tab Dinominasikan. Ubah status jadi DITAKEDOWN di log.
- Jangan klik "Aktifkan" iklan di popup sukses.
- Sudah dites: langkah dites 2026-12-17 (Serbu Rabu 23 Des, 1 produk 3 varian). Helper `shopee-campaign.js` dirapikan dari
  perintah tes itu dan belum pernah dijalankan utuh; cek hasil tiap fungsi pada pemakaian pertama.

## Pengetahuan dari tes 2026-12-17
- Arti harga di log: **Batas Harga Campaign** = kolom J (rencana harga campaign), **Harga Submit** = harga yang dipasang
  (ikut rekomendasi Shopee), **Net Price** = kolom K, batas paling bawah. Rekomendasi boleh di bawah J asal >= K
  (sudah ditanyakan ke user, belum ada perubahan; patokan skip tetap net price).
- Minimal stok 6-10: submit angka minimalnya. Stok promo diisi per varian (5 x 3 varian = 15 pcs terkunci).
- Sesi Serbu Rabu 23 Des: Padel Pulse semua warna dilewati (rekomendasi 862.505-870.595 < net 910.860). Chiropractic Black
  EU 36/37/38 disetujui di 426.550. Lolos tapi belum disubmit: Chiropractic Pink, Stemina Black, Caloring Black EU 36.
- Setelah `__add` / hapus draf, penghitung "dipilih" bisa basi: reload dulu. Konfirmasi produk kadang lambat (>10 detik);
  cek jumlah draf sebelum klik ulang. Nominasi bisa langsung berstatus Disetujui.
- Impor desain: input file ada di iframe picker (File > Impor > Upload), jadi upload ke input sementara di halaman lalu
  pindahkan ke input picker lewat `DataTransfer`.
- Takedown belum pernah dites.

## Submit massal 2026-12-17 ("submit semua campaign yang ready")
- 71 sesi produk terbuka -> 10 diikuti, 47 nominasi / 260 pcs, semua Disetujui. 27 sesi dilewati karena min. stok > 10.
- **Batas stok:** sesi diurutkan dari tanggal terdekat; varian berhenti disubmit begitu stok tersedia di Shopee <= 15
  (stok promo langsung terpotong dari stok jual begitu disetujui). Selisih sisa dipakai sesi berikutnya.
- **Harga:** rekomendasi; kalau rekomendasi lebih tinggi dari harga jual sekarang, pakai kolom J (Batas Harga Campaign).
- Min. stok = angka terbesar antara kriteria sesi dan teks S&K kategori non-elektronik (mis. Mall Monday: kriteria 5, S&K 20/100 -> dilewati).
  Kriteria tidak mencantumkan stok -> submit 5.
- Cuci Gudang mensyaratkan tidak ada penjualan 30 hari; hanya Chiropractic Black yang memenuhi saat itu.
- **API halaman** (POST, body JSON, base URL dari `performance` entry `/api/mkt/cmt`): `commonscene/get_session_list`
  {campaign_id, view_type:0, session_type:0, mechanic_label_ids:[]}; `session/get_session_detail_for_sc` {session_id, campaign_scene:
  "CAMPAIGN_SCENE_PRODUCT_PROMOTION_CAMPAIGN"} (kriteria); `product/online/selector/verify` {session_id, item_ids} (kelayakan);
  `preview/add` (draf + fill_recommend_price), `preview/preview_list` (rekomendasi, stok), `preview/delete`;
  `nominated/nominated_entity_list` {session_id, entity_type:[2], entity_tab:0, page_num, page_size} (nominate_status 30 = Disetujui).
- Runner per sesi: `tools/daily/shopee-campaign-run.js` (`__auto()`, lalu baca `__pr`). Net price dan ID produk di `__NP` ditulis tetap:
  **perbarui dari sheet harga sebelum dipakai lagi**; pengecualian indeks [9,11] khusus hari itu. Panggilan JS > 45 detik timeout, jadi jalankan
  di background lalu poll. Tab bisa macet: simpan progres ke receiver, lanjut di tab baru.
- Hapus draf sisa (`preview/delete`) setelah selesai membaca harga.

## Submit 2026-12-22 (22 varian / 140 pcs, 9 sesi)
- Sheet yang dipakai user sekarang: "BALLOP Work Plan" `1HLvts7vcQRgEWT0jN-3vou1QxZdr30kGvedqqyWpVNM` gid 1880852009 (tanpa kolom Tanggal,
  kolom A-Q). Tempel baris baru di baris kosong pertama. Bedking Stemina tidak disubmit lagi (listing mau diarsipkan).
- `nominate_status`: 10 = Menunggu Konfirmasi Shopee (TERSUBMIT), 30 = Disetujui, 40 di Program VIP = tampil "Ditolak" tapi aktif.
  Program VIP yang sudah aktif tidak punya tombol take down.
- Draf bisa dirapikan lewat `preview/delete` dan `preview/edit` {campaign_stock}; harga di `preview/edit` diabaikan, jadi ubah harga lewat UI.
- `get_session_list`: sesi Mall Monday dan sebagian 1.1 ada di `data.list`, bukan `general.product_session`.

## Cek 2026-12-29 (tidak ada yang disubmit)
- Jangan panggil `product/online/selector/verify` langsung: memicu captcha Shopee. Cek kelayakan lewat tombol Tambah Produk (`__add`).
- Kolom stok di draf adalah stok tersedia toko, sama di dua sesi yang dicek (30 Des dan 15 Jan). Kalau semua varian <= 15 di satu sesi, sesi lain tidak perlu dibuka.
- `__keep([])` lambat: hapus maksimal 3 produk per panggilan.
- Tab `Campaign` sekarang kolom A-P (Stok Dashboard sudah tidak ada).
