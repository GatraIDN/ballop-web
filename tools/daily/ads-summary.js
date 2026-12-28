// Values for the Google Sheet "BALLOP Work Plan" > "Ads Summary", read from the DB (import orders + ads first).
//   node --env-file=.env tools/daily/ads-summary.js 2026-12-22 2026-12-28
// Prints one array per sheet row (columns = days). Ads rows 8-11, QTY/GMV rows 22, 23, 28, 29.
const { store } = require('../../lib/api');

(async () => {
  const [from, to] = process.argv.slice(2);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || '') || !/^\d{4}-\d{2}-\d{2}$/.test(to || '')) throw new Error('usage: ads-summary.js YYYY-MM-DD YYYY-MM-DD');
  const days = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) days.push(d.toISOString().slice(0, 10));
  const [ads, orders] = [await store.get('ads', []), await store.get('orders', [])];
  const sum = (l, f) => l.reduce((a, x) => a + (f(x) || 0), 0);
  const ad = (title) => days.map((d) => sum(ads.filter((x) => x.date === d && String(x.campaign).endsWith(title)), (x) => x.spend));
  const ord = (ch, f) => days.map((d) => sum(orders.filter((x) => x.channel === ch && x.date === d && x.state !== 'cancelled'), f));
  const out = { 8: ad('Semua Iklan Produk'), 9: ad('Semua Iklan Toko'), 10: ad('GMV Max Tiktok · Product'), 11: ad('GMV Max Tiktok · LIVE'),
    22: ord('shopee', (x) => x.qty), 23: ord('shopee', (x) => x.net + (x.platformDiscount || 0)),
    28: ord('tiktok', (x) => x.qty), 29: ord('tiktok', (x) => x.net) };
  console.log(days.join(' '));
  for (const [r, v] of Object.entries(out)) console.log(r, JSON.stringify(v));
  process.exit();
})();
