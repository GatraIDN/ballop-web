// BALLOP ERP texts. Indonesian is the key; text without a translation stays Indonesian.
// One line per text: Indonesian | Korean | English | Vietnamese
(() => {
  const TEXT = `
Dasbor|대시보드|Dashboard|Tổng quan
Penjualan & income|매출 및 정산|Sales & income|Bán hàng & thu nhập
Setoran bank|은행 입금|Bank deposits|Tiền gửi ngân hàng
Pengeluaran & faktur|지출 및 증빙|Expenses & invoices|Chi phí & hóa đơn
Impor & ekspor|수입 및 수출|Import & export|Nhập khẩu & xuất khẩu
Stok & gudang|재고 및 창고|Stock & warehouses|Tồn kho & kho hàng
Tutup buku harian|일일 마감|Daily closing|Chốt sổ hằng ngày
Pengaturan data|기초 데이터 설정|Data settings|Cài đặt dữ liệu
Pengaturan|설정|Settings|Cài đặt
Riwayat perubahan|변경 이력|Change history|Lịch sử thay đổi
Akuntansi & arus kas|회계 및 자금|Accounting & cash flow|Kế toán & dòng tiền
Logistik & tutup buku|물류 및 마감|Logistics & closing|Kho vận & chốt sổ
Keluar|로그아웃|Log out|Đăng xuất
Muat ulang|새로고침|Reload|Tải lại
Simpan|저장|Save|Lưu
Batal|취소|Cancelled|Hủy
Hapus|삭제|Delete|Xóa
Edit|수정|Edit|Sửa
Tambah|추가|Add|Thêm
Buka|열기|Open|Mở
Reset|초기화|Reset|Đặt lại
Baris|행|Row|Dòng
baris|행|rows|dòng
Total|합계|Total|Tổng
Cari|검색|Search|Tìm kiếm
Status|상태|Status|Trạng thái
Tanggal|날짜|Date|Ngày
Catatan|비고|Note|Ghi chú
Gudang|창고|Warehouse|Kho
Toko Offline|오프라인 매장|Offline store|Cửa hàng
Kanal|채널|Channel|Kênh
Produk|상품|Product|Sản phẩm
Warna|색상|Color|Màu
Ukuran|사이즈|Size|Kích cỡ
Ukuran KR|사이즈 (KR)|Size (KR)|Cỡ (KR)
Ukuran EU|사이즈 (EU)|Size (EU)|Cỡ (EU)
Kode SKU|SKU 코드|SKU code|Mã SKU
Nama produk|상품명|Product name|Tên sản phẩm
Nama produk (Korea)|상품명 (한국어)|Product name (Korean)|Tên sản phẩm (tiếng Hàn)
HPP|매출원가|COGS|Giá vốn
HPP per pcs|개당 원가|Cost per unit|Giá vốn mỗi đôi
Harga jual|판매가|Selling price|Giá bán
Batas stok aman|안전재고|Safety stock|Tồn kho an toàn
Nilai stok|재고 금액|Stock value|Giá trị tồn kho
Stok|재고|Stock|Tồn kho
Qty|수량|Qty|SL
Qty refund|환불 수량|Refund qty|SL hoàn
Harga setelah diskon|할인 후 단가|Price after discount|Giá sau giảm
Pendapatan ongkir|배송비 수입|Shipping income|Thu phí vận chuyển
Potong stok|재고 차감|Deduct stock|Trừ tồn kho
Refund masuk stok lagi|환불품 재입고|Restock refund|Nhập lại hàng hoàn
Tanggal order|주문일|Order date|Ngày đặt
Tanggal cair|정산일|Settlement date|Ngày quyết toán
No. pesanan|주문번호|Order no.|Mã đơn
No. referensi|참조번호|Reference no.|Số tham chiếu
MP fee (total)|마켓플레이스 수수료 (합계)|Marketplace fee (total)|Phí sàn (tổng)
Revenue settle|정산 매출|Settled revenue|Doanh thu quyết toán
Fee %|수수료율|Fee %|Phí %
GMV cair|정산 GMV|Settled GMV|GMV đã quyết toán
GMV order|주문 GMV|Order GMV|GMV đơn hàng
GMV order bersih|순주문 GMV|Net order GMV|GMV đơn hàng thuần
dari GMV|GMV 대비|of GMV|của GMV
harga setelah diskon, dikurangi refund|할인 후 금액에서 환불 차감|price after discount, less refunds|giá sau giảm, trừ hoàn tiền
Penyesuaian|조정|Adjustments|Điều chỉnh
Penyesuaian (iklan, dll.)|조정 (광고비 등)|Adjustments (ads etc.)|Điều chỉnh (quảng cáo...)
tidak masuk MP fee|마켓플레이스 수수료에 미포함|not part of the marketplace fee|không tính vào phí sàn
Uang bersih|순현금|Net cash|Tiền thuần
revenue settle + penyesuaian|정산 매출 + 조정|settled revenue + adjustments|doanh thu quyết toán + điều chỉnh
Revenue dari order lama (carry over)|이월 주문 정산 매출|Revenue from earlier orders (carry over)|Doanh thu từ đơn cũ
order sebelum periode, cair di periode ini|이전 기간 주문, 이번 기간 정산|ordered before, settled in this period|đặt trước kỳ, quyết toán trong kỳ
Belum cair (carry out)|미정산 (차기 이월)|Not settled yet (carry out)|Chưa quyết toán
sebelum MP fee|수수료 차감 전|before marketplace fee|trước phí sàn
Pesanan batal|취소 주문|Cancelled orders|Đơn đã hủy
tidak masuk GMV|GMV에 미포함|not in GMV|không tính vào GMV
Uang cair (settlement)|정산 금액|Settled money|Tiền đã quyết toán
Order|주문|Orders|Đơn hàng
pesanan|건|orders|đơn
Pesanan|주문 수|Orders|Số đơn
ongkir|배송비|shipping|vận chuyển
Refund|환불|Refund|Hoàn tiền
Laba rugi (dari uang yang cair)|손익 (정산 기준)|Profit & loss (settled basis)|Lãi lỗ (theo quyết toán)
Laba kotor|매출총이익|Gross profit|Lợi nhuận gộp
uang bersih − HPP|순현금 − 원가|net cash − COGS|tiền thuần − giá vốn
Biaya operasional|운영비|Operating expenses|Chi phí hoạt động
biaya tetap|고정비|fixed costs|chi phí cố định
Laba / rugi usaha|영업손익|Operating profit / loss|Lãi / lỗ kinh doanh
Belum lengkap|미완료|Incomplete|Chưa đủ
lengkapi HPP dulu|원가를 먼저 입력하세요|fill in the costs first|hãy nhập giá vốn trước
pcs tanpa HPP|개 원가 미입력|pcs without cost|đôi chưa có giá vốn
income tanpa data order|건 주문 데이터 없음|payouts without order data|khoản thiếu dữ liệu đơn
Kas & stok saat ini|현재 자금 및 재고|Cash & stock now|Tiền & tồn kho hiện tại
Saldo bank|은행 잔액|Bank balance|Số dư ngân hàng
rekening belum diisi|계좌 미등록|no bank account yet|chưa có tài khoản
saldo awal + setoran − biaya lunas|기초잔액 + 입금 − 지급 완료 비용|opening + deposits − paid expenses|số dư đầu + tiền gửi − chi phí đã trả
Estimasi dana belum cair|미정산 예상 금액|Estimated unsettled money|Tiền chưa quyết toán (ước tính)
setelah estimasi fee|예상 수수료 차감 후|after estimated fees|sau phí ước tính
Proyeksi kas 30 hari|30일 자금 예측|30-day cash projection|Dự báo tiền 30 ngày
Nilai stok belum lengkap|재고 금액 미완료|Stock value incomplete|Giá trị tồn kho chưa đủ
Nilai|금액|Value|Giá trị
Alur laba rugi|손익 구조|Profit & loss flow|Cấu trúc lãi lỗ
Pengeluaran per kategori|카테고리별 지출|Expenses by category|Chi phí theo loại
Penjualan per kanal|채널별 매출|Sales by channel|Bán hàng theo kênh
Saldo rekening bank|계좌별 잔액|Bank accounts|Tài khoản ngân hàng
Stok di bawah batas aman|안전재고 미달|Below safety stock|Dưới mức an toàn
Rekening|계좌|Account|Tài khoản
Masuk|입금|In|Vào
Keluar|출금|Out|Ra
Saldo akhir|기말잔액|Closing balance|Số dư cuối
Perlu dicek|확인 필요|Needs attention|Cần kiểm tra
Isi rekening bank dan saldo awal|은행 계좌와 기초잔액을 입력하세요|Add bank accounts and opening balances|Nhập tài khoản và số dư đầu
Isi rekening bank dan saldo awal dulu.|은행 계좌와 기초잔액을 먼저 입력하세요.|Add bank accounts and opening balances first.|Hãy nhập tài khoản và số dư đầu trước.
SKU belum ada HPP, jadi laba belum bisa dihitung|개 SKU 원가 미입력, 손익 계산 불가|SKUs have no cost, so profit cannot be calculated yet|SKU chưa có giá vốn nên chưa tính được lãi
baris order belum cocok dengan SKU gudang|개 주문 행이 창고 SKU와 미매칭|order lines not matched to a warehouse SKU|dòng đơn chưa khớp SKU kho
koreksi stok menunggu admin|건 재고 조정 승인 대기|stock corrections waiting for admin|điều chỉnh kho chờ duyệt
stok minus, cek riwayat mutasi|건 마이너스 재고, 이력 확인|negative stock, check the history|tồn kho âm, kiểm tra lịch sử
order baru belum memotong stok|건 신규 주문 재고 미차감|new orders have not deducted stock|đơn mới chưa trừ kho
Order dihitung dari tanggal order. GMV, MP fee dan revenue settle dihitung dari tanggal cair.|주문은 주문일 기준이며, 정산 GMV·수수료·정산 매출은 정산일 기준입니다.|Orders use the order date. GMV, marketplace fee and settled revenue use the settlement date.|Đơn hàng tính theo ngày đặt. GMV, phí sàn và doanh thu tính theo ngày quyết toán.
Iklan yang sudah dipotong marketplace (Penyesuaian) jangan dicatat lagi di Pengeluaran, supaya tidak terhitung dua kali.|마켓플레이스에서 차감된 광고비(조정)는 중복 계산되지 않도록 지출에 다시 입력하지 마세요.|Ads already deducted by the marketplace (Adjustments) must not be entered again as expenses.|Không nhập lại quảng cáo đã bị sàn trừ (Điều chỉnh) vào Chi phí.
Hari ini|오늘|Today|Hôm nay
7 hari|7일|7 days|7 ngày
Bulan ini|이번 달|This month|Tháng này
30 hari|30일|30 days|30 ngày
3 bulan|3개월|3 months|3 tháng
Semua|전체|All|Tất cả
Semua kanal|전체 채널|All channels|Tất cả kênh
Semua status|전체 상태|All statuses|Tất cả trạng thái
Cari no. pesanan, SKU, nama…|주문번호, SKU, 이름 검색…|Search order no., SKU, name…|Tìm mã đơn, SKU, tên…
Unduh Excel|엑셀 다운로드|Download Excel|Tải Excel
Unduh template Excel|엑셀 양식 다운로드|Download Excel template|Tải mẫu Excel
Upload Excel|엑셀 업로드|Upload Excel|Tải lên Excel
Belum ada data.|데이터가 없습니다.|No data yet.|Chưa có dữ liệu.
Belum ada data di periode atau filter ini.|해당 기간/필터에 데이터가 없습니다.|No data for this period or filter.|Không có dữ liệu cho kỳ hoặc bộ lọc này.
Bisa diketik langsung atau copy-paste dari Excel (Ctrl+V). Kolom bertanda * wajib diisi.|직접 입력하거나 엑셀에서 복사해 붙여넣기(Ctrl+V)하세요. * 표시는 필수입니다.|Type here or paste from Excel (Ctrl+V). Columns with * are required.|Nhập trực tiếp hoặc dán từ Excel (Ctrl+V). Cột có * là bắt buộc.
Ambil order & income otomatis|주문·정산 자동 가져오기|Import orders & income|Tự động lấy đơn & thu nhập
Ambil order & income|주문·정산 가져오기|Import orders & income|Lấy đơn & thu nhập
Ambil dari data Ballop|발롭 데이터에서 가져오기|Import from Ballop data|Lấy từ dữ liệu Ballop
Upload file asli Shopee / TikTok|Shopee / TikTok 원본 파일 업로드|Upload Shopee / TikTok export|Tải lên file gốc Shopee / TikTok
Ada pratinjau sebelum disimpan. Data yang sudah ada tidak akan dobel.|저장 전 미리보기가 표시되며 기존 데이터는 중복되지 않습니다.|You get a preview before saving. Existing data is not duplicated.|Có xem trước khi lưu. Dữ liệu có sẵn không bị trùng.
Rekap per order|주문별 요약|Summary per order|Tổng hợp theo đơn
Income (settlement)|정산 내역|Income (settlement)|Thu nhập (quyết toán)
Penjualan produk|상품 판매|Product sales|Bán sản phẩm
Komisi live|라이브 수수료|Live commission|Hoa hồng live
Komisi Live|라이브 수수료|Live commission|Hoa hồng live
Komisi|수수료|Commission|Hoa hồng
Komisi (%)|수수료율 (%)|Commission (%)|Hoa hồng (%)
GMV live|라이브 GMV|Live GMV|GMV live
Nama host live|라이브 진행자|Live host|Người live
Penjualan ekspor|수출 판매|Export sales|Bán xuất khẩu
Ekspor|수출|Export|Xuất khẩu
Input order|주문 입력|Enter orders|Nhập đơn hàng
Input income|정산 입력|Enter income|Nhập thu nhập
Input penyesuaian|조정 입력|Enter adjustments|Nhập điều chỉnh
Input komisi live|라이브 수수료 입력|Enter live commission|Nhập hoa hồng live
Input penjualan ekspor|수출 판매 입력|Enter export sales|Nhập bán xuất khẩu
Daftar order|주문 목록|Order list|Danh sách đơn
Daftar income|정산 목록|Income list|Danh sách thu nhập
Daftar penyesuaian|조정 목록|Adjustment list|Danh sách điều chỉnh
Rumus: GMV − MP fee = revenue settle. Angka besar di atas memakai tanggal cair. Tabel di bawah berisi order yang dibuat atau cair di periode ini, jadi totalnya bisa berbeda.|공식: GMV − 수수료 = 정산 매출. 상단은 정산일 기준이고, 아래 표는 이 기간에 주문 또는 정산된 건이므로 합계가 다를 수 있습니다.|Formula: GMV − marketplace fee = settled revenue. The figures above use the settlement date. The table lists orders created or settled in this period, so totals can differ.|Công thức: GMV − phí sàn = doanh thu quyết toán. Số phía trên theo ngày quyết toán; bảng gồm đơn được đặt hoặc quyết toán trong kỳ nên tổng có thể khác.
GMV = (qty − qty refund) × harga setelah diskon. Centang Potong stok kalau order ini mengurangi stok sekarang.|GMV = (수량 − 환불 수량) × 할인 후 단가. 현재 재고에서 차감할 주문만 재고 차감을 선택하세요.|GMV = (qty − refund qty) × price after discount. Tick Deduct stock if this order reduces stock now.|GMV = (SL − SL hoàn) × giá sau giảm. Chọn Trừ tồn kho nếu đơn này giảm tồn kho hiện tại.
Isi GMV dan total semua fee marketplace dalam satu angka. Revenue settle dihitung otomatis. GMV = harga setelah diskon, dikurangi refund.|GMV와 수수료 합계를 입력하면 정산 매출이 자동 계산됩니다. GMV = 할인 후 금액 − 환불.|Enter GMV and all marketplace fees as one total. Settled revenue is calculated. GMV = price after discount, less refunds.|Nhập GMV và tổng phí sàn. Doanh thu được tính tự động. GMV = giá sau giảm trừ hoàn tiền.
Untuk potongan saldo iklan, kompensasi dan koreksi dari marketplace. Pakai minus kalau uangnya dipotong.|광고비 차감, 보상, 마켓플레이스 조정용입니다. 차감은 마이너스로 입력하세요.|For ad deductions, compensation and marketplace corrections. Use a minus for deductions.|Dùng cho trừ tiền quảng cáo, bồi thường và điều chỉnh. Nhập số âm nếu bị trừ.
Nominal|금액|Amount|Số tiền
Nominal (minus = potongan)|금액 (마이너스 = 차감)|Amount (minus = deduction)|Số tiền (âm = bị trừ)
Keterangan|설명|Description|Mô tả
Tipe|유형|Type|Loại
Jenis|유형|Type|Loại
Perlu Dikirim|발송 대기|To ship|Chờ gửi
Dikirim|배송 중|Shipped|Đã gửi
Selesai|완료|Completed|Hoàn tất
Retur|반품|Returned|Trả hàng
Sudah cair|정산 완료|Settled|Đã quyết toán
Belum cair|미정산|Not settled|Chưa quyết toán
Lunas|지급 완료|Paid|Đã trả
Belum Dibayar|미지급|Unpaid|Chưa trả
Disetujui|승인|Approved|Đã duyệt
Menunggu|승인 대기|Waiting|Chờ duyệt
Ditolak|반려|Rejected|Từ chối
Aman|정상|OK|Ổn
Menipis|부족|Low|Sắp hết
Habis|품절|Out of stock|Hết hàng
Minus|마이너스|Negative|Âm
Pilih SKU|SKU 선택|Choose SKU|Chọn SKU
kosong|미입력|empty|trống
Input setoran bank|은행 입금 입력|Enter bank deposits|Nhập tiền gửi
Daftar setoran|입금 목록|Deposit list|Danh sách tiền gửi
Catat uang yang benar-benar masuk ke rekening. Saldo bank otomatis bertambah.|실제 입금된 금액을 입력하면 잔액이 자동으로 증가합니다.|Record money that really arrived. The bank balance goes up automatically.|Ghi tiền thực nhận. Số dư tự động tăng.
Tanggal masuk|입금/입고일|Date received|Ngày nhận
Jenis setoran|입금 유형|Deposit type|Loại tiền gửi
Rekening tujuan|입금 계좌|To account|Tài khoản nhận
Pengirim / platform|입금자 / 플랫폼|Sender / platform|Người gửi / sàn
Jumlah masuk|입금액|Amount received|Số tiền nhận
Keterangan / periode settlement|내용 / 정산 기간|Description / settlement period|Mô tả / kỳ quyết toán
No. referensi bank|은행 참조번호|Bank reference|Số tham chiếu ngân hàng
Pencairan Marketplace|마켓플레이스 정산|Marketplace payout|Quyết toán từ sàn
Pembayaran Mitra B2B / Toko|B2B / 매장 결제|B2B / store payment|Thanh toán B2B / cửa hàng
Penerimaan Ekspor|수출 대금|Export payment|Tiền xuất khẩu
Kiriman Dana dari HQ Korea|한국 본사 송금|Funds from HQ Korea|Tiền từ HQ Hàn Quốc
Lainnya|기타|Other|Khác
Input pengeluaran|지출 입력|Enter expenses|Nhập chi phí
Daftar pengeluaran|지출 목록|Expense list|Danh sách chi phí
Status Lunas mengurangi saldo bank. Belum Dibayar masuk ke proyeksi kas.|지급 완료는 잔액에서 차감되고, 미지급은 자금 예측에 반영됩니다.|Paid reduces the bank balance. Unpaid goes into the cash projection.|Đã trả làm giảm số dư. Chưa trả được tính vào dự báo tiền.
Vendor / penerima|거래처 / 수취인|Vendor / payee|Nhà cung cấp / người nhận
Kategori|카테고리|Category|Loại
Rincian|상세 내용|Details|Chi tiết
Nominal biaya|비용 금액|Amount|Số tiền
Status bayar|지급 상태|Payment status|Trạng thái trả
Rekening sumber|출금 계좌|From account|Tài khoản chi
Tanggal bayar|지급일|Payment date|Ngày trả
Jatuh tempo|만기일|Due date|Hạn trả
Biaya tetap bulanan|월 고정비|Monthly fixed cost|Chi phí cố định
No. faktur|세금계산서 번호|Invoice no.|Số hóa đơn
Lampiran (gambar / PDF)|첨부 (이미지 / PDF)|Attachments (image / PDF)|Đính kèm (ảnh / PDF)
Untuk menambah lampiran, simpan dulu lalu klik Edit di daftar.|첨부하려면 먼저 저장한 뒤 목록에서 수정을 클릭하세요.|To add attachments, save first, then click Edit in the list.|Để đính kèm, hãy lưu trước rồi bấm Sửa trong danh sách.
Siapa pun yang punya link file bisa membukanya. Jangan upload KTP, kartu bank, atau dokumen rahasia.|파일 링크가 있는 사람은 누구나 열 수 있습니다. 신분증, 은행 카드, 기밀 문서는 업로드하지 마세요.|Anyone with the file link can open it. Do not upload ID cards, bank cards or confidential documents.|Ai có liên kết đều mở được tệp. Không tải lên giấy tờ tùy thân, thẻ ngân hàng hoặc tài liệu mật.
Input impor & ekspor|수입·수출 입력|Enter import & export|Nhập xuất nhập khẩu
Daftar impor & ekspor|수입·수출 목록|Import & export list|Danh sách xuất nhập khẩu
Catatan ini tidak mengubah saldo bank, stok atau laba. Pembayarannya dicatat di Pengeluaran, barangnya di Barang Masuk.|이 기록은 잔액·재고·손익에 반영되지 않습니다. 대금은 지출에, 상품은 입고에 입력하세요.|This record does not change bank, stock or profit. Enter payments in Expenses and goods in Inbound.|Ghi chép này không đổi số dư, tồn kho hay lãi. Nhập thanh toán ở Chi phí và hàng ở Nhập kho.
Tanggal PIB / PEB|통관일|Customs date|Ngày hải quan
Negara mitra|상대국|Partner country|Nước đối tác
Eksportir / importir|수출자 / 수입자|Exporter / importer|Bên xuất / nhập khẩu
No. invoice / B/L|인보이스 / B/L 번호|Invoice / B/L no.|Số invoice / B/L
Nilai barang|물품 금액|Goods value|Giá trị hàng
Bea masuk & pajak|관세 및 세금|Duty & tax|Thuế nhập khẩu & thuế
Kargo & forwarding|운송 및 포워딩|Cargo & forwarding|Vận chuyển & giao nhận
Stok saat ini|현재 재고|Current stock|Tồn kho hiện tại
Barang masuk|입고|Inbound|Nhập kho
Barang Masuk|입고|Inbound|Nhập kho
Saldo Awal|기초재고|Opening stock|Tồn đầu kỳ
Saldo awal|기초잔액|Opening balance|Số dư đầu
Mutasi antar gudang|창고 간 이동|Transfers|Chuyển kho
Mutasi keluar|이동 출고|Transfer out|Chuyển đi
Mutasi masuk|이동 입고|Transfer in|Chuyển đến
Penjualan|판매|Sale|Bán hàng
Koreksi|재고 조정|Correction|Điều chỉnh
Koreksi stok|재고 조정|Stock correction|Điều chỉnh tồn kho
Riwayat mutasi|재고 이력|Stock history|Lịch sử kho
Stok per SKU|SKU별 재고|Stock per SKU|Tồn kho theo SKU
Stok = saldo awal + barang masuk ± mutasi ± koreksi − penjualan yang memotong stok. Klik Edit untuk mengubah jumlah, HPP, harga atau nama. Perubahan jumlah tercatat sebagai koreksi.|재고 = 기초재고 + 입고 ± 이동 ± 조정 − 재고 차감 판매. 수정에서 수량·원가·가격·상품명을 변경할 수 있으며, 수량 변경은 조정으로 기록됩니다.|Stock = opening + inbound ± transfers ± corrections − sales that deduct stock. Click Edit to change quantity, cost, price or name. Quantity changes are logged as corrections.|Tồn kho = tồn đầu + nhập ± chuyển ± điều chỉnh − bán có trừ kho. Bấm Sửa để đổi số lượng, giá vốn, giá hoặc tên. Thay đổi số lượng được ghi là điều chỉnh.
Input barang masuk|입고 입력|Enter inbound goods|Nhập hàng vào kho
Barang masuk menambah stok. Untuk SKU baru, daftarkan dulu di Pengaturan > Produk / SKU.|입고 시 재고가 증가합니다. 신규 SKU는 설정 > 상품 / SKU에서 먼저 등록하세요.|Inbound adds stock. Register new SKUs first under Settings > Products / SKU.|Nhập kho làm tăng tồn. Đăng ký SKU mới trước ở Cài đặt > Sản phẩm / SKU.
Daftar barang masuk & saldo awal|입고 및 기초재고 목록|Inbound & opening stock|Danh sách nhập kho & tồn đầu
Stok masuk|입고 수량|Inbound qty|SL nhập
No. B/L / LOT|B/L / LOT 번호|B/L / LOT no.|Số B/L / LOT
Pemasok|공급처|Supplier|Nhà cung cấp
Input mutasi antar gudang|창고 이동 입력|Enter transfers|Nhập chuyển kho
Daftar mutasi|이동 목록|Transfer list|Danh sách chuyển kho
Dari gudang|출고 창고|From|Từ kho
Ke gudang|입고 창고|To|Đến kho
Stok asal|출고지 재고|Stock at origin|Tồn kho nguồn
Jumlah fisik sebenarnya|실제 수량|Actual quantity|Số lượng thực tế
Alasan|사유|Reason|Lý do
Penjelasan|상세 설명|Explanation|Giải thích
Stok opname|재고 실사|Stock count|Kiểm kê
Barang rusak|파손|Damaged|Hàng hỏng
Salah input|입력 오류|Input error|Nhập sai
Sampel / KOL / Gift|샘플 / KOL / 증정|Sample / KOL / gift|Mẫu / KOL / quà tặng
Barang ditemukan|재고 발견|Item found|Tìm thấy hàng
Sebagai admin, kamu bisa langsung menyimpan koreksi atau mengajukannya dulu.|관리자는 바로 저장하거나 먼저 승인을 요청할 수 있습니다.|As admin you can save directly or submit a request first.|Quản trị viên có thể lưu ngay hoặc gửi yêu cầu trước.
Stok baru berubah setelah disetujui admin.|관리자 승인 후 재고가 변경됩니다.|Stock changes only after admin approval.|Tồn kho chỉ đổi sau khi quản trị viên duyệt.
Simpan langsung|바로 저장|Save now|Lưu ngay
Ajukan ke admin|관리자 승인 요청|Submit to admin|Gửi quản trị viên
Setujui|승인|Approve|Duyệt
Tolak|반려|Reject|Từ chối
Daftar koreksi|조정 목록|Correction list|Danh sách điều chỉnh
Perubahan|변경|Change|Thay đổi
Diajukan oleh|요청자|Requested by|Người yêu cầu
Diputuskan oleh|처리자|Decided by|Người quyết định
Diinput oleh|입력자|Entered by|Người nhập
Referensi|참조|Reference|Tham chiếu
Edit stok & produk|재고 및 상품 수정|Edit stock & product|Sửa tồn kho & sản phẩm
Sekarang|현재|Now|Hiện tại
Stok sistem|시스템 재고|System stock|Tồn hệ thống
Alasan kalau jumlah diubah|수량 변경 사유|Reason if quantity changes|Lý do nếu đổi số lượng
Edit data|데이터 수정|Edit|Sửa dữ liệu
Tambah data|데이터 추가|Add data|Thêm dữ liệu
Alasan perubahan (masuk ke riwayat)|변경 사유 (이력에 저장)|Reason for the change (logged)|Lý do thay đổi (được ghi lại)
Tutup buku disimpan di ERP ini. Belum terkirim otomatis ke ERP HQ.|마감은 이 ERP에 저장되며 본사 ERP로 자동 전송되지 않습니다.|The closing is saved in this ERP. It is not sent to the HQ ERP automatically.|Chốt sổ được lưu trong ERP này, chưa tự động gửi đến ERP của HQ.
GMV order hari ini|당일 주문 GMV|Order GMV today|GMV đơn hàng trong ngày
Revenue settle hari ini|당일 정산 매출|Settled revenue today|Doanh thu quyết toán trong ngày
Pengeluaran lunas|지급 완료 지출|Paid expenses|Chi phí đã trả
Stok akhir|기말재고|Closing stock|Tồn cuối
Sudah dicek|확인 완료|Checked|Đã kiểm tra
Saldo bank menurut sistem|시스템 은행 잔액|Bank balance (system)|Số dư theo hệ thống
Saldo bank asli (lihat di aplikasi bank)|실제 은행 잔액 (은행 앱 확인)|Real bank balance (from the bank app)|Số dư thực tế (xem ứng dụng ngân hàng)
Catatan untuk HQ|본사 전달 메모|Note for HQ|Ghi chú cho HQ
Simpan tutup buku|마감 저장|Save closing|Lưu chốt sổ
Riwayat tutup buku|마감 이력|Closing history|Lịch sử chốt sổ
Setoran|입금|Deposits|Tiền gửi
Pengeluaran|지출|Expenses|Chi phí
Saldo sistem|시스템 잔액|System balance|Số dư hệ thống
Saldo asli|실제 잔액|Real balance|Số dư thực
Selisih|차이|Difference|Chênh lệch
Cek|확인|Check|Kiểm tra
Sama|일치|Match|Khớp
Data berubah setelah ditutup|마감 후 데이터 변경됨|Data changed after closing|Dữ liệu đổi sau chốt sổ
Produk / SKU|상품 / SKU|Products / SKU|Sản phẩm / SKU
Gudang / toko|창고 / 매장|Warehouses / stores|Kho / cửa hàng
Kanal penjualan|판매 채널|Sales channels|Kênh bán
Rekening bank|은행 계좌|Bank accounts|Tài khoản ngân hàng
Kategori biaya|비용 카테고리|Expense categories|Loại chi phí
Kurs & aturan|환율 및 규칙|Rates & rules|Tỷ giá & quy tắc
Daftar|목록|List|Danh sách
Nama gudang / toko|창고 / 매장명|Warehouse / store name|Tên kho / cửa hàng
Nama kanal|채널명|Channel name|Tên kênh
Nama rekening|계좌명|Account name|Tên tài khoản
Nama kategori|카테고리명|Category name|Tên loại
Kelompok|그룹|Group|Nhóm
Kode marketplace|마켓플레이스 코드|Marketplace code|Mã sàn
Estimasi MP fee (%)|예상 수수료 (%)|Estimated fee (%)|Phí ước tính (%)
Estimasi cair (hari)|예상 정산일수|Estimated days to settle|Số ngày quyết toán ước tính
Tanggal saldo awal|기초잔액 기준일|Opening balance date|Ngày số dư đầu
HPP kosong berarti belum diisi, bukan Rp0.|원가 공란은 미입력이며 0이 아닙니다.|An empty cost means not filled in, not zero.|Giá vốn trống nghĩa là chưa nhập, không phải 0.
Potong stok untuk order mulai tanggal|재고 차감 시작 주문일|Deduct stock for orders from|Trừ kho cho đơn từ ngày
Batas kas aman|최소 안전 자금|Minimum safe cash|Mức tiền an toàn
Kurs: 100 IDR = … KRW|환율: 100 IDR = … KRW|Rate: 100 IDR = … KRW|Tỷ giá: 100 IDR = … KRW
Tanggal kurs|환율 기준일|Rate date|Ngày tỷ giá
Ambil kurs terbaru|최신 환율 가져오기|Get latest rate|Lấy tỷ giá mới nhất
Semua data disimpan dalam rupiah. KRW cuma untuk tampilan, dan satu kurs dipakai untuk semua tanggal.|모든 데이터는 루피아로 저장됩니다. KRW는 표시용이며 모든 날짜에 동일한 환율이 적용됩니다.|All data is stored in rupiah. KRW is display only, with one rate for every date.|Mọi dữ liệu lưu bằng rupiah. KRW chỉ để hiển thị, dùng một tỷ giá cho mọi ngày.
Waktu|시간|Time|Thời gian
Oleh|작업자|By|Bởi
Data|데이터|Data|Dữ liệu
Aksi|작업|Action|Hành động
Nama / nomor|이름 / 번호|Name / number|Tên / số
Setiap tambah, edit dan hapus tercatat di sini: siapa, kapan, dan nilai sebelum & sesudah. Yang ditampilkan 500 perubahan terakhir.|추가·수정·삭제마다 작업자, 시간, 변경 전후 값이 기록됩니다. 최근 500건이 표시됩니다.|Every add, edit and delete is logged: who, when, and the values before and after. The latest 500 are shown.|Mọi thao tác thêm, sửa, xóa đều được ghi: ai, khi nào, giá trị trước và sau. Hiển thị 500 thay đổi mới nhất.
Tersimpan|저장되었습니다|Saved|Đã lưu
baris tersimpan|행 저장됨|rows saved|dòng đã lưu
wajib diisi|필수 항목입니다|is required|là bắt buộc
Cek sebelum disimpan|저장 전 확인|Check before saving|Kiểm tra trước khi lưu
Sumber|출처|Source|Nguồn
Mulai tanggal|시작일|From date|Từ ngày
Potong stok dari gudang|재고 차감 창고|Deduct stock from|Trừ kho từ
Jangan potong stok|재고 차감 안 함|Do not deduct stock|Không trừ kho
Stok tidak cukup|재고 부족|Not enough stock|Không đủ tồn kho
`;
  const LANGS = ['id', 'ko', 'en', 'vi'];
  const map = new Map();
  TEXT.trim().split('\n').forEach((line) => { const p = line.split('|'); if (!map.has(p[0])) map.set(p[0], p); });
  let lang = 'id';
  try { if (LANGS.includes(localStorage.getItem('erpLang'))) lang = localStorage.getItem('erpLang'); } catch { /* private mode */ }
  window.erpLang = () => lang;
  window.erpSetLang = (l) => { lang = LANGS.includes(l) ? l : 'id'; try { localStorage.setItem('erpLang', lang); } catch { /* private mode */ } };
  window.erpT = (s, force) => { const p = map.get(s); return (p && p[LANGS.indexOf(force || lang)]) || s; };
})();
