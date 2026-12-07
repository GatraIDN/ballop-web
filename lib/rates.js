// Exchange rates for the currency button: GET /api/rates -> { date, usd, krw } = rupiah for 1 US dollar / 1 Korean won.
// From the European Central Bank (frankfurter.dev). The server asks at most every 6 hours and keeps the last good answer,
// so the page still works when the source is down. Only the currency names are sent.
const FRESH = 6 * 3600e3, RETRY = 10 * 60e3;
let failed = 0;
const ok = (x) => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x.date) && x.usd > 1000 && x.usd < 1e6 && x.krw > 0.5 && x.krw < 1000;

// the won rate comes from dollar -> won, which has more digits than won -> rupiah
function parse(j) {
  const idr = Number(j && j.rates && j.rates.IDR), won = Number(j && j.rates && j.rates.KRW);
  return { date: String((j && j.date) || ''), usd: idr, krw: idr / won };
}
async function ratesRoute({ res, store, send, now = Date.now(), get = fetch }) {
  const saved = await store.get('fx_rates', null);
  const good = ok(saved) ? { date: saved.date, usd: saved.usd, krw: saved.krw } : null;
  if (good && now - saved.at < FRESH) return send(res, 200, good);
  if (now - failed > RETRY) {
    try {
      const r = await get('https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR,KRW', { signal: AbortSignal.timeout(5000) });
      const x = r.ok ? parse(await r.json()) : null;
      if (!ok(x)) throw new Error('bad rate');
      await store.set('fx_rates', { ...x, at: now });
      return send(res, 200, x);
    } catch { failed = now; }
  }
  return good ? send(res, 200, good) : send(res, 503, { error: 'Kurs belum tersedia' });
}
module.exports = { ratesRoute, parse, ok };
