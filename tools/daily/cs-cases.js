// CS cases from the order data: returns / refunds, cancellations with a reason and failed deliveries of one month.
//   node --env-file=.env tools/daily/cs-cases.js 2026-11 reasons.json [--write]      (reasons: cs-reasons.py)
// An order number that already has a case is skipped, so nothing is doubled and the work of CS is never overwritten.
// Orders cancelled because they were not paid are not CS cases. What the files do not say stays empty.
const fs = require('fs');
const { store } = require('../../lib/api');
const { cleanRows } = require('../../lib/division');
const V3 = require('../../public/admin-v3.js');

const CH = { shopee: 'Shopee', tiktok: 'TikTok Shop', tokopedia: 'Tokopedia' };
const UNPAID = /belum dibayar|terlambat membayar/i;
const EN = [[/warna atau ukuran/i, 'Needs a different colour or size'], [/lebih (terjangkau|murah|baik)/i, 'Found a better price'], [/tidak perlu lagi|tidak ingin membeli/i, 'No longer needed'],
  [/metode pembayaran tidak/i, 'Payment method is not available'], [/metode pembayaran/i, 'Needs a different payment method'], [/alamat|delivery address/i, 'Needs to change the delivery address'],
  [/voucher/i, 'Needs to change or add a voucher'], [/ubah pesanan/i, 'Needs to change the order'], [/tidak sengaja/i, 'Ordered by mistake'], [/ongkir/i, 'Shipping is too expensive'],
  [/informasi pengiriman salah/i, 'Wrong delivery information'], [/penjual meminta/i, 'Seller asked to cancel'], [/pengiriman paket gagal/i, 'Package delivery failed'],
  [/batas waktu pick ?up/i, 'Cancelled automatically: pick-up deadline passed'], [/lainnya/i, 'Other reason (no details)']];
const rp = (v) => `Rp ${Math.round(v).toLocaleString('en-US')}`;
const dayOf = (d) => `${Number(d.slice(8))} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(d.slice(5, 7)) - 1]}`;
const short = (name) => name.split(/\s[–-]\s|\sSepatu\b/)[0].replace(/^BALLOP\s+/i, '').replace(/\s+Shoes$/i, '').trim();

function build(ym, orders, settlements, reasons, have) {
  const lines = new Map(), pay = new Map(), out = [], skipped = { unpaid: 0, noReason: 0, exists: 0 };
  orders.forEach((o) => lines.set(o.orderId, [...(lines.get(o.orderId) || []), o]));
  settlements.forEach((s) => pay.set(s.orderId, [...(pay.get(s.orderId) || []), s]));
  for (const [id, o] of V3.orders(orders)) {
    if (!o.date.startsWith(ym)) continue;
    const l = lines.get(id), ps = pay.get(id) || [], paid = ps.filter((s) => !V3.isAdj(s));
    const late = ps.length ? V3.adjustments(ps).filter((a) => a.type === 'Refund setelah dana cair') : [];
    const refund = paid.reduce((a, s) => a + Math.abs(s.refund || 0), 0), why = reasons[id] || '';
    const back = !o.cancelled && (l.some((x) => x.state === 'returned') || refund > 0 || late.length > 0);
    if (!back && !o.cancelled) continue;
    if (!back && !why) { skipped.noReason++; continue; }
    if (!back && UNPAID.test(why)) { skipped.unpaid++; continue; }
    if (have.has(id)) { skipped.exists++; continue; }
    const reason = (EN.find(([re]) => re.test(why)) || [])[1] || why;
    const day = paid.map((s) => V3.paidOn(s)).filter(Boolean).sort().pop() || '';
    const money = late.length ? `Refunded after the payout: ${rp(-late.reduce((a, x) => a + x.v, 0))} taken from the balance (${dayOf(late[late.length - 1].date)})` : refund > 0 ? `Refund of ${rp(refund)} in the payout data${day ? ` (${dayOf(day)})` : ''}` : '';
    out.push({
      date: o.date, channel: CH[o.ch], order: id, type: back ? 'Retur / refund' : /delivery failed|pick-up/.test(reason) ? 'Pengiriman' : 'Pembatalan',
      product: [...new Set(l.map((x) => short(x.productName)))].join(', '), size: [...new Set(l.map((x) => x.size).filter(Boolean))].join(', '), sizeTo: '',
      issue: back ? 'Return / refund. The customer reason is not in the order data.' : reason,
      action: back ? money || 'Return recorded in the order data' : ['Order cancelled', money].filter(Boolean).join('. '),
      warehouse: '-', check: '', informed: '-', status: back && !money ? 'Diproses' : 'Selesai', done: '', src: 'Data order',
    });
  }
  return { out: out.sort((a, b) => a.date.localeCompare(b.date)), skipped };
}

async function main() {
  const [ym, file] = process.argv.slice(2), write = process.argv.includes('--write');
  if (!/^\d{4}-\d{2}$/.test(ym || '') || !file) throw new Error('Pakai: cs-cases.js YYYY-MM reasons.json [--write]');
  const [orders, settlements, old] = await Promise.all([store.get('orders', []), store.get('settlements', []), store.get('div_cs_cases', { rows: [], rev: 0 })]);
  const { out, skipped } = build(ym, orders, settlements, JSON.parse(fs.readFileSync(file, 'utf8')), new Set(old.rows.map((r) => r.order)));
  const count = (k) => out.reduce((a, r) => { a[r[k]] = (a[r[k]] || 0) + 1; return a; }, {});
  console.log(`${out.length} kasus baru`, count('type'), count('status'), count('channel'), 'dilewati', skipped);
  console.log(count('issue'));
  const rows = cleanRows('cs_cases', [...old.rows, ...out]);
  if (rows.length !== old.rows.length + out.length) throw new Error('Ada baris yang tidak valid');
  if (!write) { console.log('Dry run. Tambah --write untuk menyimpan.'); return; }
  if (!out.length) return;
  const now = await store.get('div_cs_cases', { rows: [], rev: 0 });
  if (now.rev !== old.rev) throw new Error('Data kasus baru saja berubah, jalankan ulang');
  await store.set('div_cs_cases', { rows, rev: old.rev + 1, by: 'Data order', at: new Date().toISOString() });
  console.log('Tersimpan', rows.length, 'kasus');
}
module.exports = { build };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
