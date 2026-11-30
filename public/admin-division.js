// Business Development + Content Creator reports and the online event page.
// The same HTML is used on the page and in the PDF (class prefix dv-, English), so they always show the same numbers.
// Sales, receivables and stock come from the admin data; everything else comes from the tables in lib/division.js.
(() => {
  const { $, $$, api, json, toast } = window.A;
  const B = window.Biz;
  const { esc, today } = B;
  const P = window.PdfReport;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = (m) => MON[Number(String(m).slice(5, 7)) - 1] || '–';
  const monY = (m) => `${mon(m)} ${String(m).slice(0, 4)}`;
  const n = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v) ? '–' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d }));
  const rp = (v) => (v === null || v === undefined ? '–' : `Rp ${n(v)}`);
  const jt = (v) => `Rp ${n(v / 1e6, 1)} jt`; // from rupiah
  const jtp = (v) => `Rp ${n(v, 1)} jt`; // already in million rupiah
  const pct = (a, b, d = 1) => (b ? `${((a / b) * 100).toFixed(d)}%` : '–');
  const sum = (rows, f) => rows.reduce((a, r) => a + (Number(typeof f === 'function' ? f(r) : r[f]) || 0), 0);
  const day = (d) => `${Number(d.slice(8))} ${mon(d)}`;
  const span = (a, b) => (!b || b === a ? day(a) : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}–${day(b)}` : `${day(a)} – ${day(b)}`);
  const months = (y) => MON.map((_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);

  // ---------- data ----------
  let T = null, owner = '', loading = null;
  const rows = (name) => (T && T[name] ? T[name].rows : []);
  function load() {
    const me = window.A.me?.user.id;
    if (loading && loading.me === me) return loading;
    const p = api('/api/division').then((t) => { if (window.A.me?.user.id === me) { T = t; owner = me; } }).finally(() => { if (loading === p) loading = null; });
    p.me = me; loading = p;
    return p;
  }
  const ready = () => !!T && owner === window.A.me?.user.id && B.loaded;
  document.addEventListener('admin:ready', () => { T = null; owner = ''; loading = null; kpi = null; $$('.dv-pop').forEach((x) => x.remove()); $$('.dv-host').forEach((x) => { x.innerHTML = ''; }); });

  // ---------- small building blocks ----------
  const css = `
  .dv { font-size: 13.5px; color: #15171c; line-height: 1.45; }
  .dv * { box-sizing: border-box; }
  .dv p { margin: 0; }
  .dv-sec { margin: 0 0 1.6em; padding: 1.5em; border-radius: 1.6em; background: rgba(255,255,255,.86); }
  .dv-h { display: flex; align-items: flex-end; gap: 1em; margin: 0 0 1em; }
  .dv-h div { flex: 1; } .dv-h h2 { margin: 0; padding: 0; border: 0; display: block; font-size: 1.6em; letter-spacing: -.02em; color: #15171c; } .dv-h p { color: #555b65; font-size: .92em; }
  .dv-k { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .7em; margin: 0 0 .8em; }
  .dv-k.k5 { grid-template-columns: repeat(5, minmax(0, 1fr)); } .dv-k.k3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .dv-k > div { padding: .75em .9em; background: #f3f3f4; border-left: 3px solid #c8102e; border-radius: .5em; min-width: 0; break-inside: avoid; }
  .dv-k > .dark { background: #15171c; color: #fff; } .dv-k > .dark span, .dv-k > .dark small { color: #d5d8de; }
  .dv-k span, .dv-k small { display: block; color: #555b65; font-size: .82em; } .dv-k b { display: block; font-size: 1.45em; letter-spacing: -.02em; line-height: 1.25; } .dv-k b.r { color: #c8102e; }
  .dv-g { display: grid; gap: .8em; margin: 0 0 .8em; } .dv-g.c2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .dv-g.c3 { grid-template-columns: repeat(3, minmax(0, 1fr)); } .dv-g.c4 { grid-template-columns: repeat(4, minmax(0, 1fr)); } .dv-g.w { grid-template-columns: minmax(0, 1fr) minmax(0, 1.9fr); }
  .dv-c { padding: 1em; background: #f3f3f4; border-radius: .7em; min-width: 0; break-inside: avoid; }
  .dv-c h3 { margin: 0 0 .5em; font-size: 1.08em; } .dv-c h3 i { font-style: normal; color: #c8102e; margin-right: .5em; }
  .dv-c .big { display: block; font-size: 1.75em; font-weight: 800; letter-spacing: -.03em; color: #c8102e; line-height: 1.2; } .dv-c .sub { color: #555b65; font-size: .88em; margin-bottom: .6em; }
  .dv-l { display: flex; justify-content: space-between; gap: .8em; padding: .3em 0; font-size: .92em; border-bottom: 1px solid #dddfe3; } .dv-l span { color: #555b65; } .dv-l b { text-align: right; }
  .dv-b { margin: .55em 0; font-size: .9em; } .dv-b div { display: flex; justify-content: space-between; gap: .6em; } .dv-b i { display: block; height: .55em; margin-top: .25em; background: #d7d9de; border-radius: 1em; overflow: hidden; } .dv-b u { display: block; height: 100%; background: #15171c; border-radius: 1em; } .dv-b.r u { background: #c8102e; }
  .dv svg { display: block; width: 100%; height: auto; } .dv svg text { font: 600 11px Inter, system-ui, sans-serif; fill: #15171c; } .dv svg text.m { fill: #555b65; font-weight: 500; } .dv svg text.r { fill: #c8102e; }
  .dv-note { margin: 0 0 .7em; padding: .75em 1em; border-left: 3px solid #c8102e; border-radius: .4em; background: #fdebee; font-size: .93em; break-inside: avoid; } .dv-note b { margin-right: .5em; }
  .dv-src { color: #555b65; font-size: .82em; }
  .dv-ev { overflow: hidden; padding: 0; border-top: 3px solid #c8102e; } .dv-ev img, .dv-ph { display: block; width: 100%; aspect-ratio: 2.7; object-fit: cover; background: #dfe1e6; } .dv-ev > div { padding: .7em .8em .8em; } .dv-ev em { font-style: normal; font-weight: 700; color: #c8102e; font-size: .85em; } .dv-ev h3 { margin: .1em 0; line-height: 1.25; } .dv-ev .sub { margin-bottom: .3em; }
  .dv-img { display: block; width: 100%; border-radius: .5em; object-fit: contain; background: #fff; }
  .dv-t { width: 100%; overflow-x: auto; margin: 0 0 .8em; } .dv-t table { width: 100%; border-collapse: collapse; font-size: .9em; font-variant-numeric: tabular-nums; }
  .dv-t th { background: #15171c; color: #fff; padding: .5em .55em; text-align: left; font-size: .9em; text-transform: none; letter-spacing: 0; border: 0; } .dv-t td { padding: .45em .55em; border-bottom: 1px solid #e1e3e8; vertical-align: top; } .dv-t .n { text-align: right; white-space: nowrap; } .dv-t tr.tot td { font-weight: 800; background: #f3f3f4; } .dv-t tr.net td { font-weight: 800; background: #fdebee; } .dv-t td.neg { color: #c8102e; }
  .dv-wide { min-width: 62em; } .pdf .dv-wide { min-width: 0; } .pdf .dv-wide table { font-size: .8em; } .pdf .dv-wide th, .pdf .dv-wide td { padding: .5em .25em; }
  .dv-road td, .dv-road th { text-align: center; } .dv-road td { background: #f3f3f4; border: 1px solid #fff; font-size: .9em; overflow-wrap: anywhere; } .dv-road td:first-child { text-align: left; font-weight: 800; width: 11%; } .dv-road table { table-layout: fixed; } .dv-road td.k { background: #c8102e; color: #fff; font-weight: 700; } .dv-road td.e { background: #fff; }
  .dv-chip { display: inline-block; padding: .12em .6em; border-radius: 1em; background: #e3e5ea; font-size: .82em; font-weight: 700; } .dv-chip.ok { background: #d8f3e4; color: #0b6a41; } .dv-chip.r { background: #fbdde2; color: #a50d26; }
  .dv-split { display: flex; height: 1em; margin: .5em 0 .3em; border-radius: 1em; overflow: hidden; } .dv-split i { display: block; background: #15171c; } .dv-split i + i { background: #c8102e; } .dv-split i + i + i { background: #a5a8ae; }
  .dv-x table { min-width: 70em; } .pdf .dv-x table { min-width: 0; font-size: .84em; } .dv-x th { background: #1f3864; text-align: center; border: 1px solid #fff; } .dv-x td { border: 1px solid #d5d8df; vertical-align: middle; } .dv-x td.p { font-weight: 800; background: #eef2f9; width: 8em; } .dv-x td small { display: block; color: #555b65; font-size: .85em; }
  .dv-x td.in { background: #fff9e5; color: #0000d0; } .dv-x td.au { background: #f0f0f0; font-weight: 700; } .dv-x td.lo { color: #c00000; } .dv-x th.cur { background: #c8102e; }
  .dv-x input { width: 100%; min-width: 7em; padding: .35em .4em; border: 1px solid transparent; border-radius: .3em; background: transparent; color: inherit; font: inherit; text-align: right; } .dv-x input:hover, .dv-x input:focus { border-color: #1f3864; background: #fff; } .dv-x td.ed { padding: .15em; }
  .dv-leg { display: flex; flex-wrap: wrap; gap: .4em 1.2em; margin: 0 0 .6em; font-size: .85em; } .dv-leg i { display: inline-block; width: 1.2em; height: .9em; margin-right: .4em; vertical-align: -.1em; border: 1px solid #c5c9d1; }
  .dv-ov .dv-c > * { margin-top: 0; margin-bottom: .6em; } .dv-ov hr { border: 0; border-top: 1px solid #d5d8de; } .dv-ov h4 { margin: .9em 0 .5em; font-size: .95em; color: #c8102e; } .dv .r { color: #c8102e; }
  .dv-ov .hero { display: flex; align-items: center; gap: .6em; } .dv-ov .hero b { font-size: 1.7em; letter-spacing: -.03em; line-height: 1.15; white-space: nowrap; } .dv-ov .hero span { font-size: .82em; line-height: 1.3; color: #555b65; } .dv-ov .hero span.r { color: #c8102e; }
  .dv-ov .box, .dv-ov .two > div { background: #fff; border-radius: .4em; padding: .6em .6em; min-width: 0; } .dv-ov .box .sub { margin: .4em 0 0; } .dv-ov .two, .dv-ov .three { display: grid; gap: .5em; grid-template-columns: repeat(2, minmax(0, 1fr)); } .dv-ov .three { grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: end; text-align: center; }
  .dv-ov .two b, .dv-ov .three b { display: block; font-size: 1.15em; letter-spacing: -.02em; } .dv-ov .two span, .dv-ov .three span { display: block; font-size: .8em; line-height: 1.25; color: #555b65; } .dv-ov .two.plain > div { background: none; padding: 0; } .dv-ov .two > .tag { display: grid; place-items: center; text-align: center; font-size: .8em; font-weight: 700; }
  .dv-ov .dv-b { margin: .75em 0; } .dv-ov .dv-b.r { color: inherit; } .dv-ov .dv-b.r b { color: #c8102e; } .dv-ov .dv-b u { background: #7d8187; } .dv-ov .dv-b.r u { background: #c8102e; } .dv-ov .dv-b i { height: .7em; } .dv-ov .dv-b i, .dv-ov .dv-b u, .dv-ov .dv-split { border-radius: 0; }
  .dv-edit { margin: 0 0 .9em; display: flex; flex-wrap: wrap; gap: .5em; }
  @media screen and (max-width: 1100px) { .dv:not(.pdf) .dv-g.c4 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .dv:not(.pdf) .dv-g.c3, .dv:not(.pdf) .dv-g.w { grid-template-columns: minmax(0, 1fr); } .dv:not(.pdf) .dv-k, .dv:not(.pdf) .dv-k.k5, .dv:not(.pdf) .dv-k.k3 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media screen and (max-width: 640px) { .dv:not(.pdf) .dv-g.c4, .dv:not(.pdf) .dv-g.c2 { grid-template-columns: minmax(0, 1fr); } .dv:not(.pdf) .dv-sec { padding: 1em; } .dv:not(.pdf) .dv-k b { font-size: 1.2em; } }
  .dv.pdf { font-size: 10.6px; } .dv h3 { margin: 1em 0 .5em; font-size: 1.1em; } .dv.pdf.s-events { font-size: 9.2px; } .dv.pdf.s-payroll, .dv.pdf.s-recon, .dv.pdf.s-balance { font-size: 9.4px; } .dv.pdf.s-community, .dv.pdf.s-pnl, .dv.pdf.s-kpi { font-size: 9.6px; } .dv.pdf.s-overview { font-size: 9.4px; } .dv.pdf .dv-ov .dv-c { padding: .9em .8em; } .dv.pdf .dv-sec { padding: 0; margin: 0; background: none; border-radius: 0; } .dv.pdf .dv-t { overflow: visible; }`;
  const st = document.createElement('style');
  st.textContent = `${css}
  .dv-editor { width: min(1180px, 96vw); } .dv-editor .raw-body { overflow: auto; } .dv-editor table { border-collapse: collapse; } .dv-editor th { text-align: left; font-size: 12px; padding: 6px; white-space: nowrap; } .dv-editor td { padding: 4px; vertical-align: top; }
  .dv-editor input:not([type=file]), .dv-editor select, .dv-editor textarea { min-width: 140px; width: 100%; padding: 9px 10px; border-radius: 10px; border: 1px solid rgba(10,35,50,.22); background: #fff; font-size: 13px; } .dv-editor textarea { min-width: 340px; min-height: 64px; } .dv-editor input.num { text-align: right; }
  .dv-editor img { display: block; width: 130px; border-radius: 8px; margin-bottom: 4px; } .dv-editor input[type=file] { width: 190px; font-size: 12px; }`;
  document.head.append(st);

  const K = (l, v, s = '', c = '') => `<div class="${c === 'dark' ? 'dark' : ''}"><span>${l}</span><b class="${c === 'r' ? 'r' : ''}">${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
  const L = (a, b) => `<div class="dv-l"><span>${a}</span><b>${b}</b></div>`;
  const Bar = (l, v, share, r) => `<div class="dv-b${r ? ' r' : ''}"><div><span>${l}</span><b>${v}</b></div><i><u style="width:${Math.max(0, Math.min(100, (share || 0) * 100))}%"></u></i></div>`;
  const Tbl = (head, list, cls = '', foot = null) => `<div class="dv-t ${cls}"><table><thead><tr>${head.map(([h, r]) => `<th class="${r ? 'n' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${list.length ? list.map((r) => `<tr>${r.map((c, i) => `<td class="${head[i][1] ? 'n' : ''}">${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}">No data yet.</td></tr>`}${foot ? `<tr class="tot">${foot.map((c, i) => `<td class="${head[i][1] ? 'n' : ''}">${c}</td>`).join('')}</tr>` : ''}</tbody></table></div>`;
  // bars: series = [[name, colour, values]], null = nothing recorded
  function Bars(labels, series, fmt = (v) => n(v), stack = false, hi = null) {
    const W = 480, H = 170, base = 140, top = 24, slot = W / Math.max(1, labels.length);
    const tot = labels.map((_, i) => (stack ? sum(series, (s) => s[2][i]) : Math.max(0, ...series.map((s) => s[2][i] || 0))));
    const max = Math.max(1e-9, ...tot), h = (v) => (v / max) * (base - top), bw = Math.min(34, (slot * 0.66) / (stack ? 1 : series.length));
    const body = labels.map((l, i) => {
      const cx = slot * (i + 0.5);
      let y = base, out = '';
      series.forEach(([, color, vals], s) => {
        const v = vals[i];
        if (v === null || v === undefined || Number.isNaN(v)) return;
        const x = stack ? cx - bw / 2 : cx - (bw * series.length) / 2 + s * bw;
        if (stack) y -= h(v); else y = base - h(v);
        out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 1.5).toFixed(1)}" height="${h(v).toFixed(1)}" fill="${hi && hi(v) ? '#c8102e' : color}"/>`;
        if (!stack && v) out += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle"${series.length > 1 && labels.length > 6 ? ' style="font-size:8px"' : ''}>${fmt(v)}</text>`;
      });
      if (stack && tot[i]) out += `<text x="${cx.toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle">${fmt(tot[i])}</text>`;
      return `${out}<text class="m" x="${cx.toFixed(1)}" y="${base + 17}" text-anchor="middle">${l}</text>`;
    }).join('');
    const leg = series.length > 1 ? `<p class="dv-leg">${series.map(([s, c]) => `<span><i style="background:${c};border:0"></i>${s}</span>`).join('')}</p>` : '';
    return `${leg}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(([s, , v]) => `${s}: ${labels.map((l, i) => `${l} ${v[i] === null || v[i] === undefined ? '–' : fmt(v[i])}`).join(', ')}`).join('; '))}"><line x1="0" x2="${W}" y1="${base}" y2="${base}" stroke="#a5a7ac"/>${body}</svg>`;
  }
  const Notes = (section) => rows('bd_text').filter((t) => t.section === section && (t.title || t.text)).map((t) => `<p class="dv-note"><b>${esc(t.title)}</b>${esc(t.text)}</p>`).join('');

  // ---------- business development ----------
  // offline sales up to the report date, same rules as the Penjualan offline page
  function offline(y, to) {
    const list = B.data.offline.filter((x) => x.status === 'completed' && x.date.startsWith(y) && x.date <= to).map((x) => ({ ...x, v: x.qty * x.price - (x.discount || 0) }));
    const retail = list.filter((x) => x.type === 'distributor' || x.type === 'toko');
    const deals = rows('bd_partners'), key = (s) => String(s || '').trim().toLowerCase();
    const by = new Map();
    retail.forEach((x) => { const k = key(x.outlet), g = by.get(k) || { name: x.outlet, v: 0, qty: 0 }; g.v += x.v; g.qty += x.qty; by.set(k, g); });
    const partners = [...by].map(([k, g]) => { const d = deals.find((p) => key(p.outlet) === k); return { ...g, name: d?.name || g.name, deal: d?.deal || '–' }; }).sort((a, b) => b.v - a.v);
    return { list, retail, partners, total: sum(list, 'v'), qty: sum(list, 'qty'), rv: sum(retail, 'v'), rq: sum(retail, 'qty'), unpaid: list.filter((x) => x.payment !== 'lunas'), mtd: list.filter((x) => x.date.startsWith(to.slice(0, 7))) };
  }
  const events = (y, to) => rows('bd_events').filter((e) => e.date.startsWith(y) && e.date <= to).sort((a, b) => a.date.localeCompare(b.date));
  function stock() {
    if (!B.data.stock3pl.length) return null;
    const g = new Map();
    B.data.stock3pl.forEach((r) => {
      const name = String(r.product || r.name || r.sku || ''), k = `${name}|${r.color || ''}`, x = g.get(k) || { name, color: r.color || '', good: 0, sizes: 0, out: [] };
      const a = r.available || 0;
      x.good += a; x.sizes++;
      if (a <= 0) x.out.push(r.size || r.sizeKr || '–');
      g.set(k, x);
    });
    const all = [...g.values()].sort((a, b) => a.name.localeCompare(b.name) || a.color.localeCompare(b.color));
    const padel = all.filter((x) => /padel pulse/i.test(x.name)), slip = all.filter((x) => /slipper/i.test(x.name));
    return { all, padel, slip, good: sum(all, 'good'), damaged: sum(B.data.stock3pl, 'damaged'), skus: B.data.stock3pl.length, empty: all.filter((x) => x.out.length === x.sizes), gaps: all.filter((x) => x.out.length && x.out.length < x.sizes), asOf: B.data.stock3pl.map((r) => r.date || '').sort().pop() || '' };
  }
  const planYear = (y) => { const has = (v) => rows('bd_plan').some((r) => r.month.startsWith(v)); const next = String(Number(y) + 1); return has(next) && !has(y) ? next : y; };

  function bdSections(to) {
    const y = to.slice(0, 4), O = offline(y, to), E = events(y, to), S = stock(), py = planYear(y);
    const ms = months(y).filter((m) => m <= to.slice(0, 7));
    const onSite = sum(E, 'sales'), pairs = sum(E, 'pairs');
    const evCount = ms.map((m) => E.filter((e) => e.date.startsWith(m)).length), peak = Math.max(0, ...evCount);
    const firstSale = O.list.map((x) => x.date.slice(0, 7)).sort()[0], sm = ms.filter((m) => firstSale && m >= firstSale);
    const mv = sm.map((m) => sum(O.list.filter((x) => x.date.startsWith(m)), 'v')), best = mv.length ? mv.indexOf(Math.max(...mv)) : -1;
    const C = rows('bd_community'), CO = rows('bd_cobrand'), SP = rows('bd_sponsor');
    const members = sum(C, 'members'), acts = sum(C, 'activities'), counted = C.filter((c) => c.members !== null).length;
    const top3 = O.partners.slice(0, 3), rest = O.partners.slice(3);
    const plan = months(py).map((m) => rows('bd_plan').find((r) => r.month === m) || { month: m }), ps = (k) => sum(plan, k);
    const rev = (r) => (r.online || 0) + (r.offline || 0) + (r.cobrand || 0), mk = (r) => (r.ads || 0) + (r.event || 0) + (r.content || 0);
    const mix = rows('bd_mix').filter((r) => r.year === py), ad = mix.filter((r) => r.group !== 'Content'), ct = mix.filter((r) => r.group === 'Content');
    const adT = sum(ad, 'amount'), adRev = sum(ad, (r) => r.amount * (r.roas || 0)), roas = adT ? adRev / adT : 0, shop = sum(ad.filter((r) => r.group === 'Shopee'), 'amount');
    const planned = plan.some((r) => rev(r) || mk(r));
    const none = '<p class="dv-src">No data yet.</p>';
    const evBars = ms.map((m, i) => [m, evCount[i]]).filter(([, v]) => v);
    const padelQ = S ? sum(S.padel, 'good') : 0, slipQ = S ? sum(S.slip, 'good') : 0, focus = padelQ + slipQ;
    const gapSizes = S ? sum([...S.padel, ...S.slip], (x) => x.out.length) : 0;
    // every other product is counted in exactly one group
    const left = S ? S.all.filter((x) => !S.padel.includes(x) && !S.slip.includes(x)) : [];
    const groupOf = (x) => (/flex\s*gel/i.test(x.name) ? 'Flex Gel' : /tivat/i.test(x.name) ? 'Tivat' : /rora/i.test(x.name) ? 'Rora' : 'Others');
    const others = ['Flex Gel', 'Tivat', 'Rora', 'Others'].map((l) => [l, sum(left.filter((x) => groupOf(x) === l), 'good')]);
    const out = [];
    const add = (key, title, about, body, tables = [], extra = {}) => out.push({ key, title, about, body, tables, period: extra.period || `${y} · up to ${day(to)}`, color: extra.color || '#15171c', ...extra });

    add('overview', 'Offline Progress', 'Events, retail sales, partners and stock', `
      <div class="dv-g c4 dv-ov">
        <div class="dv-c"><h3><i>01</i>Offline events</h3><p class="hero"><b>${n(E.length)}</b><span>events<br>in ${y}</span></p><hr>
          <div class="two"><div><b class="r">${jt(onSite)}</b><span>on-site sales</span></div><div><b>${n(pairs)} pairs</b><span>sponsored shoes</span></div></div>
          <p><b>${n(E.filter((e) => e.pairs > 0).length)} events supported with shoes</b></p>
          <h4>Events per month</h4>${evBars.length ? Bars(evBars.map(([m]) => mon(m)), [['Events', '#a5a8ae', evBars.map(([, v]) => v)]], (v) => n(v), false, (v) => v === peak) : none}${peak ? `<p class="sub">Busiest: ${ms.filter((_, i) => evCount[i] === peak).map(mon).join(', ')} · ${peak} events</p>` : ''}</div>
        <div class="dv-c"><h3><i>02</i>Shop-in-shop</h3><span class="big">${jt(O.rv)}</span><p class="sub">shop-in-shop / retail sales</p>
          <div class="box"><p class="hero"><b class="r">${pct(O.rv, O.total)}</b><span><strong>of all offline sales</strong><br>${jt(O.total)}</span></p><p class="sub">${n(O.partners.length)} partners · ${n(O.rq)} items sold</p></div>
          <h4>Sales share by partner</h4>${top3.map((p, i) => Bar(esc(p.name), pct(p.v, O.rv), p.v / O.rv, !i)).join('')}${rest.length ? Bar(`${rest.length} other ${rest.length === 1 ? 'partner' : 'partners'}`, pct(sum(rest, 'v'), O.rv), sum(rest, 'v') / O.rv) : ''}${top3.length ? `<p class="sub">${esc(top3[0].name)} has the biggest share: ${pct(top3[0].v, O.rv)} of retail sales.</p>` : none}</div>
        <div class="dv-c"><h3><i>03</i>Collaboration</h3>${SP.map((s) => `<h4>${esc(s.name)} · ${esc(s.status)}</h4><p class="hero"><b>${s.monthly !== null && s.months !== null ? jt(s.monthly * s.months) : '–'}</b><span><strong>${n(s.months)} months</strong><br>${s.monthly === null ? '–' : jt(s.monthly)} / month</span></p>`).join('') || none}<hr>
          <p><b>${n(C.length)} communities</b></p><p class="sub">${n(members)} members* · ${n(acts)} activities*</p><hr>
          <h4>Co-brand proposals</h4><p><b>${n(CO.length)} partner proposals</b></p><div class="two">${CO.map((c) => `<div class="tag">${esc(c.name)}</div>`).join('')}</div>
          ${CO.length ? '<h4>Proposed deal options</h4><div class="two"><div class="tag">A Wholesale</div><div class="tag">B Consignment</div></div><p class="sub">The terms are still a proposal and depend on a signed contract.</p>' : ''}${counted < C.length ? `<p class="dv-src">*Numbers are available for ${counted} of ${C.length} communities.</p>` : ''}</div>
        <div class="dv-c"><h3><i>04</i>Warehouse stock</h3>${S ? `<span class="big">${n(S.good)} pcs</span><p class="sub">good stock · all warehouses</p><hr>
          <div class="three"><div><span>Damaged</span><b>${n(S.damaged)}</b></div><div><span>Offline sales, ${mon(to)}</span><b>${n(sum(O.mtd, 'qty'))}</b></div><div><span>Models sold out</span><b>${n(S.empty.length)}</b></div></div><hr>
          <h4>Padel & slipper focus</h4><p class="hero"><b>${n(focus)} pcs</b><span class="r"><strong>${n(gapSizes)} empty sizes</strong></span></p>
          <div class="dv-split"><i style="width:${focus ? (padelQ / focus) * 100 : 0}%;background:#c8102e"></i><i style="width:${focus ? (slipQ / focus) * 100 : 0}%;background:#a5a8ae"></i></div>
          <div class="two plain"><div><span>Padel Pulse · ${pct(padelQ, focus)}</span><b>${n(padelQ)} pcs</b></div><div><span>Slippers · ${pct(slipQ, focus)}</span><b>${n(slipQ)} pcs</b></div></div>
          <p class="r"><b>${n(S.gaps.length)} models have size gaps</b></p><hr>
          <h4>Other products · ${pct(S.good - focus, S.good, 0)} of stock</h4><p class="hero"><b>${n(S.good - focus)} pcs</b></p><p class="sub">${others.map(([l, v]) => `${l} ${n(v)}`).join(' · ')}</p><p class="dv-src">Stock as of ${esc(day(S.asOf))} ${S.asOf.slice(0, 4)}</p>` : none}</div>
      </div>${Notes('overview')}`, ['bd_text']);

    const known = E.filter((e) => e.cost !== null);
    add('events', `Offline Events ${y}`, 'Schedule, visitors, sales and cost', `
      <div class="dv-k">${K('Total events', n(E.length), '', 'r')}${K('On-site sales', jt(onSite))}${K('Sponsored shoes', `${n(pairs)} pairs`)}${K('Event cost', jt(sum(known, 'cost')), known.length < E.length ? `${known.length} of ${E.length} events recorded` : '')}</div>
      <div class="dv-g c3">${E.map((e) => `<div class="dv-c dv-ev">${e.photo ? `<img src="${e.photo}" alt="${esc(e.name)}">` : '<div class="dv-ph"></div>'}<div><em>${span(e.date, e.end)}</em><h3>${esc(e.name)}</h3><p class="sub">${esc(e.org)}</p>${e.visitors ? L('Visitors', esc(e.visitors)) : ''}${e.result ? L('Result', esc(e.result)) : ''}${e.sales !== null ? L('Sales', rp(e.sales)) : ''}${e.pairs !== null ? L('Sponsored', `${n(e.pairs)} ${e.pairs === 1 ? 'pair' : 'pairs'}`) : ''}${L('Cost', rp(e.cost))}</div></div>`).join('') || none}</div>
      ${Notes('events')}<p class="dv-src">Sales = sold at the event. Sponsored = shoes given. – = not recorded.</p>`, ['bd_events', 'bd_text']);

    add('retail', 'Shop-in-Shop & Offline Sales', 'Monthly sales and results per partner', `
      <div class="dv-k">${K('Total offline sales', jt(O.total), `${n(O.list.length)} transactions · ${n(O.qty)} items`)}${K('Shop-in-shop / retail', jt(O.rv), `${n(O.partners.length)} partners`, 'r')}${K('Share of offline sales', pct(O.rv, O.total), '', 'r')}${K('Sold by partners', `${n(O.rq)} items`, `${pct(O.rq, O.qty)} of offline items`)}</div>
      <div class="dv-g w"><div class="dv-c"><h3>Monthly offline sales</h3><p class="sub">in million rupiah (jt)</p>${sm.length ? Bars(sm.map(mon), [['Sales', '#15171c', mv.map((v) => v / 1e6)]], (v) => n(v, 1)) : none}${best >= 0 ? `<p><b>Best month: ${mon(sm[best])} · ${jt(mv[best])}</b></p>` : ''}</div>
        <div class="dv-c"><h3>Retail contribution</h3><div class="dv-split"><i style="width:${O.total ? (O.rv / O.total) * 100 : 0}%;background:#c8102e"></i><i style="width:${O.total ? 100 - (O.rv / O.total) * 100 : 0}%;background:#a5a8ae"></i></div>${L('Shop-in-shop / retail', pct(O.rv, O.total))}${L('Other offline (resellers, events)', pct(O.total - O.rv, O.total))}${L('Unpaid sales (receivables)', `${rp(sum(O.unpaid, 'v'))}${O.unpaid.length ? ` · ${O.unpaid.length} transactions` : ''}`)}</div></div>
      ${Tbl([['Partner'], ['Deal'], ['Sales', 1], ['Items', 1], ['Share', 1]], O.partners.map((p) => [`<b>${esc(p.name)}</b>`, esc(p.deal), rp(p.v), n(p.qty), pct(p.v, O.rv)]), '', ['Total', '', rp(O.rv), n(O.rq), O.rv ? '100%' : '–'])}
      ${Notes('retail')}<p class="dv-src">From completed transactions in Offline sales (Penjualan offline). Retail = distributors and stores.</p>`, ['bd_partners', 'bd_text']);

    add('community', 'Sponsorship, Community & Co-brand', 'Contracts, communities and proposals', `
      ${SP.map((s) => `<div class="dv-g c2">${s.photo ? `<div class="dv-c"><img class="dv-img" src="${s.photo}" alt="${esc(s.name)}"></div>` : ''}<div class="dv-c"><h3>${esc(s.name)} <span class="dv-chip ok">${esc(s.status)}</span></h3><p class="sub">${esc(s.title)}${s.signed ? ` · ${day(s.signed)} ${s.signed.slice(0, 4)}` : ''}</p>${L('Per month', rp(s.monthly))}${L('Contract value', s.monthly !== null && s.months !== null ? `${rp(s.monthly * s.months)} · ${n(s.months)} months` : '–')}${[['Payment', s.payment], ['Branding', s.branding], ['Support', s.support], ['Exclusivity', s.exclusive]].filter(([, v]) => v).map(([a, b]) => `<p style="margin-top:.5em"><b>${a}:</b> ${esc(b)}</p>`).join('')}</div></div>`).join('')}
      <div class="dv-k k3">${K('Communities', n(C.length), '', 'r')}${K('Members', n(members), `from ${counted} communities`)}${K('Activities', n(acts), `from ${C.filter((c) => c.activities !== null).length} communities`)}</div>
      ${Tbl([['Community'], ['Account / area'], ['Members', 1], ['Activities', 1], ['Next step / deliverable'], ['Status']], C.map((c) => [`<b>${esc(c.name)}</b>`, esc(c.info || '–'), n(c.members), n(c.activities), esc(c.next || '–'), `<span class="dv-chip ${/deliver/i.test(c.status) ? 'ok' : /end|wait/i.test(c.status) ? 'r' : ''}">${esc(c.status || '–')}</span>`]))}
      <div class="dv-c" style="margin-bottom:.8em"><h3>Co-brand proposals</h3><div class="dv-g c4" style="margin:0">${CO.map((c) => `<div>${c.photo ? `<img class="dv-img" src="${c.photo}" alt="${esc(c.name)}" style="aspect-ratio:1.5">` : ''}<p style="margin-top:.4em"><b>${esc(c.name)}</b></p><p class="sub">${esc(c.colour)}</p><span class="dv-chip">${esc(c.status)}</span></div>`).join('') || none}</div></div>${Notes('community')}`, ['bd_sponsor', 'bd_community', 'bd_cobrand', 'bd_text']);

    if (S) {
      const table = (list) => Tbl([['Model · colour'], ['Pcs', 1], ['Sizes', 1], ['Size status']], list.map((x) => [`<b>${esc(x.name)}</b> · ${esc(x.color)}`, n(x.good), n(x.sizes), x.out.length ? `<span class="dv-chip r">Out of stock: ${esc(x.out.join(' / '))}</span>` : '<span class="dv-chip ok">All sizes available</span>']), '', ['Total', n(sum(list, 'good')), '', `${list.filter((x) => x.out.length).length} of ${list.length} have size gaps`]);
      add('stock', 'Padel & Slipper Stock', 'Key products and empty sizes', `
        <div class="dv-k k5">${K('Good stock', `${n(S.good)} pcs`, `${n(S.skus)} SKUs · ${n(S.all.length)} models`, 'r')}${K('Damaged', `${n(S.damaged)} pcs`, `${pct(S.damaged, S.good + S.damaged)} of all stock`)}${K('Offline sales this month', `${n(sum(O.mtd, 'qty'))} pcs`, mon(to))}${K('Models out of stock', n(S.empty.length), 'every size empty')}${K('Models with size gaps', n(S.gaps.length), 'some sizes empty')}</div>
        <div class="dv-c" style="background:none;padding:0"><h3><i>01</i>Padel Pulse</h3>${table(S.padel)}</div><div class="dv-c" style="background:none;padding:0"><h3><i>02</i>Slippers</h3>${table(S.slip)}</div>${Notes('stock')}<p class="dv-src">From the latest warehouse data. The numbers at the top cover all products.</p>`, ['bd_text'], { period: `as of ${day(S.asOf)} ${S.asOf.slice(0, 4)}`, color: '#0e7a4b' });
    }

    const PL = rows('bd_pnl').filter((r) => r.month.startsWith(py)), COST = T?.bd_pnl ? T.bd_pnl.fields.filter((f) => f.type === 'num') : [];
    const costOf = (r) => sum(COST, (f) => r[f.key]);
    const planNet = PL.length ? ps(rev) - sum(PL, costOf) : null;
    const pillar = (no, title, v, sub, body, note) => { const t = rows('bd_text').find((x) => x.section === 'plan' && x.title === note); return `<div class="dv-c"><h3><i>${no}</i>${title}</h3><span class="big">${v}</span><p class="sub">${sub}</p>${body}${t ? `<p style="margin-top:.7em">${esc(t.text)}</p>` : ''}</div>`; };
    const PILL = ['Online growth', 'Offline expansion', 'Content'];
    add('plan', `${py} Business Plan`, 'Targets, priorities and milestones', planned ? `
      <div class="dv-k k3">${K(`${py} sales target`, jtp(ps(rev)), `Online ${n(ps('online'))} · Offline ${n(ps('offline'))} · Co-brand ${n(ps('cobrand'))}`, 'r')}${K('Base marketing budget', jtp(ps(mk)), `Online ${n(ps('ads'))} · Events ${n(ps('event'))} · Content ${n(ps('content'))}`)}${K('Co-brand target', jtp(ps('cobrand')), `${pct(ps('cobrand'), ps(rev))} of sales`, 'dark')}</div>
      <div class="dv-g c3">
        ${pillar('01', 'Online growth', jtp(ps('online')), 'sales target', `${L('Ads & promo budget', jtp(ps('ads')))}${L('Target ROAS', roas ? `${n(roas, 1)}x or more` : '–')}${L('Sales from ads', jtp(adRev))}${L('Organic sales', adRev ? jtp(ps('online') - adRev) : '–')}`, PILL[0])}
        ${pillar('02', 'Offline expansion', jtp(ps('offline') + ps('cobrand')), 'direct sales + co-brand', `${L('Direct offline sales', jtp(ps('offline')))}${L('Co-brand', jtp(ps('cobrand')))}${L('Event budget', jtp(ps('event')))}`, PILL[1])}
        ${pillar('03', 'Content', jtp(ps('content')), 'yearly budget', ct.map((r, i) => Bar(esc(r.name), jtp(r.amount), r.amount / (sum(ct, 'amount') || 1), !i)).join(''), PILL[2])}
      </div>
      <div class="dv-g c4">${rows('bd_miles').filter((r) => r.from.startsWith(py)).map((r) => `<div class="dv-c"><p style="color:#c8102e"><b>${mon(r.from)}${r.to && r.to !== r.from ? `–${mon(r.to)}` : ''}</b></p><h3>${esc(r.title)}</h3><p class="sub">${esc(r.text)}</p></div>`).join('')}</div>
      ${rows('bd_text').filter((t) => t.section === 'plan' && !PILL.includes(t.title)).map((t) => `<p class="dv-note"><b>${esc(t.title)}</b>${esc(t.text)}</p>`).join('')}<p class="dv-src">1 jt = 1 million rupiah.</p>` : none, ['bd_plan', 'bd_mix', 'bd_miles', 'bd_text'], { period: py, color: '#c8102e' });

    const pm = months(py), R = rows('bd_road').filter((r) => r.from.slice(0, 4) <= py && (r.to || r.from).slice(0, 4) >= py);
    const road = [...new Set(R.map((r) => r.program))].map((p) => {
      // overlapping activities go to an extra line
      const lanes = [];
      R.filter((r) => r.program === p).sort((a, b) => a.from.localeCompare(b.from)).forEach((r) => {
        const a = Math.max(0, pm.indexOf(r.from)), e = r.to && r.to > r.from ? r.to : r.from, b = e > pm[11] ? 11 : pm.indexOf(e);
        let l = lanes.find((x) => x[x.length - 1].b < a);
        if (!l) lanes.push((l = []));
        l.push({ a, b, r });
      });
      return lanes.map((l, i) => { let at = 0, h = ''; l.forEach(({ a, b, r }) => { if (a > at) h += `<td class="e" colspan="${a - at}"></td>`; h += `<td class="${r.key ? 'k' : ''}" colspan="${b - a + 1}">${esc(r.text)}</td>`; at = b + 1; }); if (at < 12) h += `<td class="e" colspan="${12 - at}"></td>`; return `<tr><td>${i ? '' : esc(p)}</td>${h}</tr>`; }).join('');
    }).join('');
    const line = (l, f, cls = '') => `<tr class="${cls}"><td>${l}</td>${plan.map((r) => `<td class="n">${f(r) ? n(f(r), 1) : '–'}</td>`).join('')}<td class="n"><b>${n(sum(plan, f), 1)}</b></td></tr>`;
    const mh = `<th></th>${MON.map((m) => `<th class="n">${m}</th>`).join('')}<th class="n">${py}</th>`;
    add('roadmap', `${py} Roadmap & Budget`, 'Activities and marketing budget per month', `
      <div class="dv-t dv-road dv-wide"><table><thead><tr><th style="width:11%">Program</th>${MON.map((m) => `<th>${m}</th>`).join('')}</tr></thead><tbody>${road || '<tr><td colspan="13">No data yet.</td></tr>'}</tbody></table></div>
      <div class="dv-t dv-wide"><table><thead><tr>${mh}</tr></thead><tbody>${line('Online ads & promo', (r) => r.ads)}${line('Offline events', (r) => r.event)}${line('Content', (r) => r.content)}${line('Total marketing', mk, 'tot')}${line('Co-brand target', (r) => r.cobrand, 'net')}</tbody></table></div>${Notes('roadmap')}<p class="dv-src">Budget in million rupiah (jt).</p>`, ['bd_road', 'bd_plan', 'bd_text'], { period: py, color: '#c8102e' });

    add('online', `${py} Online Growth & Online Events`, 'Sales target, ads budget and promotion calendar', `
      <div class="dv-k k5">${K('Online sales target', jtp(ps('online')), '', 'r')}${K('Ads & promo', jtp(ps('ads')), `${pct(ps('ads'), ps('online'))} of online sales`)}${K('Target ROAS', roas ? `${n(roas, 1)}x+` : '–', `${jtp(adRev)} from ads`)}${K('Organic sales', adRev ? jtp(ps('online') - adRev) : '–', adRev ? `${pct(ps('online') - adRev, ps('online'))} of online sales` : '')}${K('Shopee / TikTok', adT ? `${pct(shop, adT, 0)} / ${pct(adT - shop, adT, 0)}` : '–', 'of the ads budget', 'dark')}</div>
      <div class="dv-g c2"><div class="dv-c"><h3>Online sales and ads per month</h3><p class="sub">in million rupiah (jt)</p>${Bars(MON, [['Sales target', '#15171c', plan.map((r) => r.online)], ['Ads & promo', '#c8102e', plan.map((r) => r.ads)]], (v) => n(v, 1))}</div>
      <div class="dv-c"><h3>Ads budget split</h3><div class="dv-split"><i style="width:${adT ? (shop / adT) * 100 : 0}%"></i><i style="width:${adT ? 100 - (shop / adT) * 100 : 0}%"></i></div>${L('Shopee', jtp(shop))}${L('TikTok', jtp(adT - shop))}${ad.map((r) => Bar(esc(r.name), `${jtp(r.amount)} · ${pct(r.amount, adT, 0)}`, r.amount / (adT || 1), r.group === 'TikTok')).join('')}</div></div>
      ${onlineHtml(py)}${Notes('online')}`, ['on_events', 'on_rules', 'bd_plan', 'bd_mix', 'bd_text'], { period: py, color: '#0b6f96' });

    if (T?.bd_pnl) {
      const pl = pm.map((m) => PL.find((r) => r.month === m)), by = (f) => pm.map((_, i) => f(plan[i], pl[i] || {}));
      const tr = (l, f, cls = '') => { const v = by(f); return `<tr class="${cls}"><td>${l}</td>${v.map((x) => `<td class="n${x < 0 ? ' neg' : ''}">${x ? n(x, 1) : '–'}</td>`).join('')}<td class="n">${n(sum(v, (x) => x), 1)}</td></tr>`; };
      const net = by((r, c) => rev(r) - costOf(c)), q = [0, 1, 2, 3].map((i) => sum(net.slice(i * 3, i * 3 + 3), (x) => x)), gross = ps(rev) - sum(PL, 'cogs');
      add('pnl', `${py} Profit & Loss Forecast`, 'Confidential: includes salary and profit', PL.length ? `
        <div class="dv-k">${K('Total sales', jtp(ps(rev)), '', 'r')}${K('Gross profit', jtp(gross), `${pct(gross, ps(rev))} gross margin`)}${K('Net profit', jtp(planNet), `${pct(planNet, ps(rev))} net margin`)}${K('Co-brand sales', jtp(ps('cobrand')), `${pct(ps('cobrand'), ps(rev))} of sales`, 'dark')}</div>
        <div class="dv-g c2"><div class="dv-c"><h3>Sales per month (jt)</h3>${Bars(MON, [['Online', '#15171c', plan.map((r) => r.online)], ['Offline', '#c8102e', plan.map((r) => r.offline)], ['Co-brand', '#a5a8ae', plan.map((r) => r.cobrand)]], (v) => n(v), true)}</div>
        <div class="dv-c"><h3>Sales mix and net profit</h3><div class="dv-split"><i style="width:${(ps('online') / ps(rev)) * 100 || 0}%"></i><i style="width:${(ps('offline') / ps(rev)) * 100 || 0}%"></i><i style="width:${(ps('cobrand') / ps(rev)) * 100 || 0}%"></i></div>${L('Online', pct(ps('online'), ps(rev)))}${L('Offline', pct(ps('offline'), ps(rev)))}${L('Co-brand', pct(ps('cobrand'), ps(rev)))}${q.map((v, i) => L(`Net profit Q${i + 1}`, jtp(v))).join('')}</div></div>
        <div class="dv-t dv-wide"><table><thead><tr>${mh}</tr></thead><tbody>${tr('Sales', rev, 'tot')}${tr('Online', (r) => r.online || 0)}${tr('Offline', (r) => r.offline || 0)}${tr('Co-brand', (r) => r.cobrand || 0)}${tr('Cost of goods', (r, c) => -(c.cogs || 0))}${tr('Gross profit', (r, c) => rev(r) - (c.cogs || 0), 'tot')}${[['mpfee', 'Marketplace fee'], ['logistics', 'Logistics'], ['salary', 'Salary, BPJS & THR'], ['tax', 'Tax'], ['rent', 'Office rent'], ['office', 'Office & general'], ['promo', 'Promo & ads'], ['kol', 'KOL samples'], ['affiliate', 'Affiliate samples'], ['live', 'LIVE host & operations'], ['video', 'Video'], ['event', 'Offline events']].map(([k, l]) => tr(l, (r, c) => -(c[k] || 0))).join('')}${tr('Net profit', (r, c) => rev(r) - costOf(c), 'net')}
        <tr><td>Net margin</td>${net.map((v, i) => `<td class="n">${pct(v, rev(plan[i]), 0)}</td>`).join('')}<td class="n"><b>${pct(planNet, ps(rev))}</b></td></tr></tbody></table></div><p class="dv-src">In million rupiah (jt). Net margin = net profit ÷ sales.</p>` : none, ['bd_pnl', 'bd_plan'], { period: py, color: '#5b21a6', secret: true });
    }
    return out;
  }

  // ---------- online events ----------
  const orderSales = (e) => {
    const to = e.end && e.end > e.date ? e.end : e.date;
    if (e.date > today() || e.status === 'Cancelled' || !B.data.orders.length) return null;
    const ch = { Shopee: 'shopee', 'TikTok Shop': 'tiktok', Tokopedia: 'tokopedia' }[e.channel];
    const first = B.data.orders.reduce((a, o) => (o.date < a ? o.date : a), '9999');
    if (e.date < first) return null;
    return sum(B.data.orders.filter((o) => o.date >= e.date && o.date <= to && o.state !== 'cancelled' && o.state !== 'returned' && (ch ? o.channel === ch : ['shopee', 'tiktok', 'tokopedia'].includes(o.channel))), 'net');
  };
  function onlineHtml(y) {
    const E = rows('on_events').filter((e) => e.date.startsWith(y)).sort((a, b) => a.date.localeCompare(b.date));
    const theme = E.filter((e) => e.type === 'Monthly theme'), other = E.filter((e) => e.type !== 'Monthly theme');
    const chip = (s) => `<span class="dv-chip ${s === 'Done' ? 'ok' : s === 'Cancelled' ? 'r' : ''}">${esc(s)}</span>`;
    const sold = E.map((e) => [e, orderSales(e)]);
    const detail = sold.filter(([e, v]) => other.includes(e) || v !== null || e.target !== null || e.note);
    return `${theme.length ? `<div class="dv-c" style="margin-bottom:.8em"><h3>Promotion calendar ${y}</h3><div class="dv-g c4" style="margin:0">${theme.map((e) => `<div class="dv-c" style="background:#fff"><p style="color:#c8102e"><b>${mon(e.date)}</b> ${chip(e.status)}</p><p><b>${esc(e.name)}</b></p>${e.promo ? `<p class="sub" style="margin:0">${esc(e.promo)}</p>` : ''}</div>`).join('')}</div></div>` : ''}
      ${detail.length ? Tbl([['Date'], ['Event'], ['Channel'], ['Promotion'], ['Target', 1], ['Sales*', 1], ['Status']], detail.map(([e, v]) => [span(e.date, e.end), `<b>${esc(e.name)}</b>${e.note ? `<br>${esc(e.note)}` : ''}`, esc(e.channel), esc(e.promo || '–'), rp(e.target), `${rp(v)}${v !== null && e.target ? ` (${pct(v, e.target, 0)})` : ''}`, chip(e.status)])) : ''}
      ${rows('on_rules').length ? `<div class="dv-g c4">${rows('on_rules').map((r) => `<div class="dv-c"><h3>${esc(r.title)}</h3><p>${esc(r.text)}</p></div>`).join('')}</div>` : ''}${!E.length ? '<p class="dv-src">No online events for this year yet.</p>' : ''}${detail.length ? '<p class="dv-src">*All store sales on the event dates, without cancelled and returned orders. They are not only sales caused by the event. Overlapping events count the same orders.</p>' : ''}`;
  }

  // ---------- content creator (layout of the monthly KPI sheet) ----------
  // [group, label, field or function, kind, unit, note]; kind: in = typed, au = calculated
  const ratio = (a, b) => (r) => (r[a] === null || r[a] === undefined || !r[b] ? null : r[a] / r[b]);
  const KPI = [
    ['Content & social', 'Video upload target', 'videoTarget', 'in', 'videos', '90 per month (3 per day) from 1 September'],
    ['Content & social', 'Videos uploaded', 'video', 'in', 'videos', ''],
    ['Content & social', 'Video upload achievement', ratio('video', 'videoTarget'), 'au', '%', ''],
    ['Content & social', 'Sales from videos (GMV)', 'gmv', 'in', 'IDR', 'Product links per video in TikTok Analytics'],
    ['Content & social', 'Target sales from videos (GMV)', 'gmvTarget', 'in', 'IDR', ''],
    ['Content & social', 'Boosted videos (top 10%)', 'boost', 'in', 'videos', 'Boosted with GMV Max'],
    ['Content & social', 'Threads / X post target', 'postTarget', 'in', 'posts', '2–3 creators, 60 posts per month'],
    ['Content & social', 'Threads / X posts', 'post', 'in', 'posts', ''],
    ['Content & social', 'Threads / X engagement', 'engage', 'in', 'actions', ''],
    ['Live team', 'Live hours target', 'liveTarget', 'in', 'hours', '240 hours per month (8 per day)'],
    ['Live team', 'Live hours', 'liveHours', 'in', 'hours', ''],
    ['Live team', 'Live hours achievement', ratio('liveHours', 'liveTarget'), 'au', '%', ''],
    ['Live team', 'Live sales (GMV)', 'liveGmv', 'in', 'IDR', 'Live dashboard'],
    ['Live team', 'Target live sales (GMV)', 'liveGmvTarget', 'in', 'IDR', ''],
    ['Live team', 'Sales per live hour', ratio('liveGmv', 'liveHours'), 'au', 'IDR', 'Target: Rp 300,000 in Sep to Rp 1,200,000 in Feb'],
    ['Live team', 'LIVE Ads spending', 'liveAds', 'in', 'IDR', ''],
    ['Live team', 'New followers from live', 'followers', 'in', 'people', ''],
  ];
  let kpi = null; // unsaved planner: { rows, rev }
  const kpiRows = () => [...(kpi ? kpi.rows : rows('cc_kpi'))].sort((a, b) => a.month.localeCompare(b.month));
  function planner(all, cur, edit) {
    // 8 months like the sheet, always with the report month in view
    const i = all.findIndex((r) => r.month >= cur), at = i < 0 ? all.length - 1 : i, from = Math.max(0, Math.min(at - 4, all.length - 8)), list = edit ? all : all.slice(from, from + 8);
    const cell = (r, [, label, f, kind, unit]) => {
      if (kind === 'in' && edit) return `<td class="in ed"><input inputmode="decimal" data-m="${r.month}" data-f="${f}" value="${r[f] === null || r[f] === undefined ? '' : r[f]}" aria-label="${esc(label)} ${monY(r.month)}"></td>`;
      const v = typeof f === 'function' ? f(r) : r[f];
      return `<td class="n ${kind}${unit === '%' && v !== null && v < 1 ? ' lo' : ''}"${typeof f === 'function' ? ` data-auto="${r.month}|${KPI.findIndex((k) => k[2] === f)}"` : ''}>${unit === '%' ? (v === null ? '–' : `${(v * 100).toFixed(1)}%`) : n(v, unit === 'IDR' ? 0 : 1)}</td>`;
    };
    return `<p class="dv-leg"><span><i style="background:#fff9e5"></i>Entered data</span><span><i style="background:#f0f0f0"></i>Calculated automatically</span></p>
      <div class="dv-t dv-x"><table><thead><tr><th>Team</th><th>KPI</th>${list.map((r) => `<th class="${r.month === cur ? 'cur' : ''}">${monY(r.month)}</th>`).join('')}<th>Unit</th></tr></thead><tbody>
      ${KPI.map((k, j) => `<tr>${!j || KPI[j - 1][0] !== k[0] ? `<td class="p" rowspan="${KPI.filter((x) => x[0] === k[0]).length}">${k[0]}</td>` : ''}<td><b>${k[1]}</b>${k[5] ? `<small>${k[5]}</small>` : ''}</td>${list.map((r) => cell(r, k)).join('')}<td>${k[4]}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function ccSections(to, edit = false) {
    const all = kpiRows(), cur = to.slice(0, 7), r = all.find((x) => x.month === cur) || {}, past = all.filter((x) => x.month <= cur).slice(-8), lab = past.map((x) => mon(x.month));
    const ach = (a, b) => (r[a] === null || r[a] === undefined ? 'not filled in yet' : r[b] ? `${pct(r[a], r[b])} of target ${n(r[b])}` : 'no target');
    const val = (k, f = (v) => n(v, 1)) => (r[k] === null || r[k] === undefined ? '–' : f(r[k]));
    const rpj = (v) => jt(v), V = (k, d = 1) => past.map((x) => (x[k] === null || x[k] === undefined ? null : x[k] / d));
    const period = monY(cur);
    return [
      { key: 'summary', title: 'Content & Live Summary', about: 'Main results of the month and the monthly trend', period, color: '#1f3864', tables: [], body: `
        <div class="dv-k">${K('Videos uploaded', val('video'), ach('video', 'videoTarget'), 'r')}${K('Sales from videos', val('gmv', rpj), ach('gmv', 'gmvTarget'))}${K('Live hours', val('liveHours'), ach('liveHours', 'liveTarget'))}${K('Live sales', val('liveGmv', rpj), ach('liveGmv', 'liveGmvTarget'), 'dark')}</div>
        ${past.length ? `<div class="dv-g c2"><div class="dv-c"><h3>Videos per month</h3>${Bars(lab, [['Target', '#a5a8ae', V('videoTarget')], ['Uploaded', '#c8102e', V('video')]])}</div><div class="dv-c"><h3>Sales from videos (jt)</h3>${Bars(lab, [['Target', '#a5a8ae', V('gmvTarget', 1e6)], ['Actual', '#1f3864', V('gmv', 1e6)]], (v) => n(v, 1))}</div>
        <div class="dv-c"><h3>Live hours per month</h3>${Bars(lab, [['Target', '#a5a8ae', V('liveTarget')], ['Actual', '#c8102e', V('liveHours')]])}</div><div class="dv-c"><h3>Live sales (jt)</h3>${Bars(lab, [['Target', '#a5a8ae', V('liveGmvTarget', 1e6)], ['Actual', '#1f3864', V('liveGmv', 1e6)]], (v) => n(v, 1))}</div></div>` : ''}<p class="dv-src">A missing bar or – means the data is not filled in yet. 1 jt = 1 million rupiah.</p>` },
      { key: 'kpi', title: 'Monthly KPI', about: 'Targets, results and achievement', period, color: '#c8102e', tables: ['cc_kpi'], planner: true, body: all.length ? planner(all, cur, edit) : '<p class="dv-src">No data yet.</p>' },
    ];
  }

  // ---------- table editor ----------
  const shrink = (file) => new Promise((ok, bad) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(u);
      let w = 720, q = 0.72, s = '';
      do { // stay below the server limit
        const k = Math.min(1, w / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
        s = c.toDataURL('image/jpeg', q); w = Math.round(w * 0.8); q = Math.max(0.5, q - 0.05);
      } while (s.length > 95e3 && w > 120);
      ok(s);
    };
    im.onerror = () => { URL.revokeObjectURL(u); bad(new Error('Foto tidak bisa dibaca')); };
    im.src = u;
  });
  // 1.234.567 / 1,234,567 / 12,5 / 12.5
  function parseNum(v) {
    let s = String(v).replace(/rp|\s/gi, '');
    if (!s) return null;
    if (/^-?\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
    else if (s.includes('.') && s.includes(',')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else s = s.replace(',', '.');
    return s !== '' && Number.isFinite(Number(s)) ? Number(s) : NaN;
  }
  async function save(table, list, rev) {
    const saved = await api('/api/division', json('POST', { table, rev, rows: list }));
    if (T?.[table]) Object.assign(T[table], saved);
    toast('Tersimpan');
  }
  // `only` = month: a long table is edited one month at a time, the other months stay as they are
  function edit(name, done, only = '') {
    const t = T[name], inMonth = (r) => !only || !t.monthly || String(r.date || r.month || '').startsWith(only);
    const other = t.rows.filter((r) => !inMonth(r)), list = JSON.parse(JSON.stringify(t.rows.filter(inMonth))), rev = t.rev, opener = document.activeElement;
    const box = document.createElement('div');
    let dirty = false, busy = 0;
    box.className = 'raw-pop dv-pop';
    const shut = () => { box.remove(); document.removeEventListener('keydown', key); opener?.focus?.(); };
    const close = () => { if (!dirty || confirm('Perubahan belum disimpan. Tutup?')) shut(); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    const field = (f, r) => {
      const a = `data-f="${f.key}" aria-label="${esc(f.label)}"`, v = r[f.key];
      if (f.type === 'sel') return `<select ${a}>${f.options.map((o) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${esc(o || '–')}</option>`).join('')}</select>`;
      if (f.type === 'long') return `<textarea ${a} maxlength="1500">${esc(v || '')}</textarea>`;
      if (f.type === 'img') return `${v ? `<img src="${v}" alt=""><button type="button" class="btn sm" data-noimg="${f.key}">Hapus foto</button>` : ''}<input type="file" accept="image/*" ${a}>`;
      if (f.type === 'num') return `<input class="num" inputmode="decimal" ${a} value="${v === null || v === undefined ? '' : esc(v)}">`;
      return `<input type="${f.type === 'date' || f.type === 'month' ? f.type : 'text'}" ${a} maxlength="400" value="${esc(v || '')}">`;
    };
    const draw = () => {
      const keep = $('.raw-body', box), pos = keep ? [keep.scrollLeft, keep.scrollTop] : [0, 0];
      box.innerHTML = `<div class="raw-card dv-editor" role="dialog" aria-modal="true" aria-label="${esc(t.label)}"><header><div><span class="muted small">Edit data</span><h2>${esc(t.label)}${only && t.monthly ? ` · ${monY(only)}` : ''}</h2></div><button class="btn sm" type="button" data-close aria-label="Tutup">✕</button></header>
        <div class="raw-body"><table><thead><tr><th></th>${t.fields.map((f) => `<th>${esc(f.label)}${f.req ? ' *' : ''}</th>`).join('')}</tr></thead><tbody>${list.map((r, i) => `<tr data-i="${i}"><td><button type="button" class="icon-btn" data-rm aria-label="Hapus baris ${i + 1}">✕</button></td>${t.fields.map((f) => `<td>${field(f, r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <footer><button class="btn sm" type="button" data-add>+ Tambah baris</button><span class="spacer"></span><span class="muted small">${t.at ? `Terakhir diubah ${esc(t.by)} · ${esc(B.fmtDate(t.at.slice(0, 10)))}` : ''}</span><button class="btn sm" type="button" data-close>Batal</button><button class="btn sm primary" type="button" data-save>Simpan</button></footer></div>`;
      const b = $('.raw-body', box); [b.scrollLeft, b.scrollTop] = pos;
    };
    draw();
    document.body.append(box);
    document.addEventListener('keydown', key);
    $('button', box).focus();
    const set = async (e) => {
      const tr = e.target.closest('[data-i]'), k = e.target.dataset.f;
      if (!tr || !k) return;
      const row = list[Number(tr.dataset.i)], f = t.fields.find((x) => x.key === k);
      dirty = true;
      if (f.type === 'img') {
        if (e.type !== 'change' || !e.target.files[0]) return;
        busy++;
        try { row[k] = await shrink(e.target.files[0]); } catch (err) { toast(err.message, true); } finally { busy--; }
        if (box.isConnected) draw();
      } else row[k] = e.target.value;
    };
    box.addEventListener('input', set);
    box.addEventListener('change', set);
    box.addEventListener('click', async (e) => {
      if (e.target === box || e.target.closest('[data-close]')) { close(); return; }
      const i = Number(e.target.closest('[data-i]')?.dataset.i);
      if (e.target.matches('[data-rm]')) { list.splice(i, 1); dirty = true; draw(); }
      if (e.target.dataset.noimg) { list[i][e.target.dataset.noimg] = ''; dirty = true; draw(); }
      if (e.target.matches('[data-add]')) { list.push(Object.fromEntries(t.fields.map((f) => [f.key, f.type === 'num' ? null : f.type === 'sel' ? f.options[0] : f.type === 'month' && only && t.monthly ? only : '']))); dirty = true; draw(); const b = $('.raw-body', box); b.scrollTop = b.scrollHeight; b.scrollLeft = 0; }
      if (e.target.matches('[data-save]')) {
        if (busy) { toast('Foto masih diproses', true); return; }
        const out = list.map((r) => ({ ...r }));
        for (let x = 0; x < out.length; x++) for (const f of t.fields) {
          if (f.type === 'num') { const v = out[x][f.key] === null || out[x][f.key] === undefined ? null : parseNum(out[x][f.key]); if (Number.isNaN(v)) { toast(`Baris ${x + 1}: ${f.label} harus angka`, true); return; } out[x][f.key] = v; }
          if (f.req && !String(out[x][f.key] || '').trim()) { toast(`Baris ${x + 1}: ${f.label} wajib diisi`, true); return; }
          const end = out[x].end ?? out[x].to, start = out[x].date ?? out[x].from;
          if ((f.key === 'end' || f.key === 'to') && end && start && end < start) { toast(`Baris ${x + 1}: tanggal selesai lebih awal dari tanggal mulai`, true); return; }
        }
        e.target.disabled = true;
        try { await save(name, [...other, ...out], rev); shut(); done(); } catch (err) { toast(err.message, true); e.target.disabled = false; }
      }
    });
  }

  // ---------- on the page ----------
  const kinds = {}; // reports added by other files: { sections(to), ready(), load() }
  const wait = (host, again, more) => {
    host.innerHTML = '<p class="muted">Memuat…</p>';
    Promise.all([load(), more ? more() : null]).then(() => { if (host.isConnected && ready()) again(); }).catch((e) => { host.innerHTML = `<section class="panel solid"><p class="v3-neg">${esc(e.message)}</p><button class="btn sm" type="button" data-again>Coba lagi</button></section>`; $('[data-again]', host).addEventListener('click', () => wait(host, again, more)); });
  };
  const editBtns = (tables) => { const l = tables.filter((x) => T[x]?.write && !window.A.me?.readOnly); return l.length ? `<div class="dv-edit">${l.map((x) => `<button class="btn sm" type="button" data-edit="${x}">✎ ${esc(T[x].label)}</button>`).join('')}</div>` : ''; };
  const secHtml = (s, extra = '') => `<section class="dv-sec" id="dv-${s.key}"><div class="dv-h"><div><h2>${s.title}</h2><p>${s.about}</p></div><b>${esc(s.period)}</b></div>${extra}${s.body}</section>`;

  function mount(host, kind, to) {
    const own = kinds[kind];
    if (!ready() || (own && !own.ready())) { wait(host, () => mount(host, kind, to), own?.load); return; }
    const again = () => mount(host, kind, to);
    if (kind === 'bd' || own) {
      host.innerHTML = `<div class="dv">${(own ? own.sections(to) : bdSections(to)).map((s) => secHtml(s, editBtns(s.tables))).join('')}</div>`;
    } else {
      const can = T.cc_kpi?.write && !window.A.me?.readOnly;
      host.innerHTML = `<div class="dv">${ccSections(to, can).map((s) => secHtml(s, s.planner && can ? `<div class="dv-edit"><button class="btn sm primary" type="button" data-ksave${kpi ? '' : ' disabled'}>Simpan KPI</button><button class="btn sm" type="button" data-kadd>+ Tambah bulan</button><button class="btn sm" type="button" data-kundo${kpi ? '' : ' hidden'}>Batalkan perubahan</button><span class="muted small" role="status">${kpi ? 'Ada perubahan yang belum disimpan' : 'Isi kolom kuning, lalu klik Simpan KPI'}</span></div>` : '')).join('')}</div>`;
      const start = () => { if (!kpi) kpi = { rows: JSON.parse(JSON.stringify(rows('cc_kpi'))), rev: T.cc_kpi.rev }; };
      const mark = () => { $('[data-ksave]', host).disabled = false; $('[data-kundo]', host).hidden = false; $('.dv-edit [role=status]', host).textContent = 'Ada perubahan yang belum disimpan'; };
      $$('[data-m]', host).forEach((el) => el.addEventListener('input', () => {
        start();
        const r = kpi.rows.find((x) => x.month === el.dataset.m), v = parseNum(el.value);
        el.setAttribute('aria-invalid', String(Number.isNaN(v))); el.style.outline = Number.isNaN(v) ? '2px solid #c00000' : '';
        r[el.dataset.f] = v;
        $$('[data-auto]', host).filter((c) => c.dataset.auto.startsWith(`${el.dataset.m}|`)).forEach((c) => { const k = KPI[Number(c.dataset.auto.split('|')[1])], x = k[2](r); c.textContent = x === null || Number.isNaN(x) ? '–' : k[4] === '%' ? `${(x * 100).toFixed(1)}%` : n(x, k[4] === 'IDR' ? 0 : 1); c.classList.toggle('lo', k[4] === '%' && x !== null && x < 1); });
        mark();
      }));
      $('[data-kadd]', host)?.addEventListener('click', () => {
        start();
        const l = kpiRows().pop(), d = l ? new Date(Number(l.month.slice(0, 4)), Number(l.month.slice(5)), 1) : new Date(`${to.slice(0, 7)}-01T00:00`);
        const m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        // targets that stay the same every month are copied, results and sales targets stay empty
        kpi.rows.push({ ...Object.fromEntries(T.cc_kpi.fields.map((f) => [f.key, null])), month: m, videoTarget: l?.videoTarget ?? null, postTarget: l?.postTarget ?? null, liveTarget: l?.liveTarget ?? null });
        again();
      });
      $('[data-kundo]', host)?.addEventListener('click', () => { kpi = null; again(); });
      $('[data-ksave]', host)?.addEventListener('click', async (e) => {
        if (kpi.rows.some((r) => Object.values(r).some((v) => Number.isNaN(v)))) { toast('Ada isian yang bukan angka (kotak merah)', true); return; }
        e.target.disabled = true;
        const sent = kpi;
        try { await save('cc_kpi', [...sent.rows].sort((a, b) => a.month.localeCompare(b.month)), sent.rev); if (kpi === sent) kpi = null; again(); } catch (err) { toast(err.message, true); e.target.disabled = false; }
      });
    }
    $$('[data-edit]', host).forEach((b) => b.addEventListener('click', () => edit(b.dataset.edit, again, to.slice(0, 7))));
  }
  addEventListener('beforeunload', (e) => { if (kpi) e.preventDefault(); });

  // ---------- PDF ----------
  function pdf(kind, { to, by, job, tasks, multi, secret }) {
    const own = kinds[kind];
    if (!ready() || (own && !own.ready())) { toast('Data report masih dimuat, coba lagi sebentar', true); return; }
    if (kind === 'cc' && kpi) { toast('Simpan atau batalkan perubahan KPI dulu sebelum export', true); return; }
    const secs = (own ? own.sections(to) : kind === 'bd' ? bdSections(to) : ccSections(to)).filter((s) => !s.secret || secret);
    const list = [...(tasks ? [{ key: 'task', title: multi ? 'Completed Tasks' : 'Daily Task', about: multi ? 'Daily, weekly and monthly tasks' : 'Tasks completed on this date', period: P.longDate(to), color: '#15171c', body: tasks, plain: true }] : []), ...secs];
    const name = `${job} Report`;
    const toc = `<div class="toc">${list.map((s, i) => `<a href="#part-${s.key}" style="--c:${s.color}"><b>${i + 1}</b><span><strong>${s.title}</strong><small>${s.about}</small></span><em>${esc(s.period)}</em></a>`).join('')}</div>`;
    P.open({ title: name, period: P.longDate(to), meta: [['Report date', P.longDate(to)], ['Position', job], ['Prepared by', esc(by || '–')]], fileName: `BALLOP ${name} ${to}`,
      body: `<style>${css}</style>${P.h2('What is in this report')}${toc}<div class="access"><span>All data can be accessed at</span><a href="https://ballop.web.id/admin">ballop.web.id/admin</a></div>
        ${list.map((s, i) => `<section class="part${s.plain && multi ? ' multi' : ''}" id="part-${s.key}" style="--c:${s.color}"><div class="part-head"><b>${i + 1}</b><div><h1>${s.title}</h1><p>${s.about}</p></div><span>${esc(s.period)}</span></div>${s.plain ? s.body : `<div class="dv pdf s-${s.key}"><div class="dv-sec">${s.body}</div></div>`}</section>`).join('')}`,
      note: 'All data can be accessed at <a href="https://ballop.web.id/admin">ballop.web.id/admin</a>.' });
  }

  // ---------- online event page ----------
  let oy = '';
  function onlinePage() {
    const v = $('#view-onevents');
    if (!window.A.me) return;
    if (!ready()) { wait(v, onlinePage); return; }
    const years = [...new Set([today().slice(0, 4), ...rows('on_events').map((e) => e.date.slice(0, 4))])].sort();
    if (!years.includes(oy)) oy = rows('on_events').some((e) => e.date.startsWith(today().slice(0, 4))) ? today().slice(0, 4) : years[years.length - 1];
    v.innerHTML = `<header class="bar"><div><h1>Event online</h1><p class="muted">Kalender promo dan campaign marketplace. Data ini juga masuk ke report BD.</p></div><select id="oyear" class="field" aria-label="Tahun">${years.map((y) => `<option${y === oy ? ' selected' : ''}>${y}</option>`).join('')}</select></header>
      ${editBtns(['on_events', 'on_rules'])}<div class="dv"><section class="dv-sec">${onlineHtml(oy)}</section></div>`;
    $('#oyear').addEventListener('change', (e) => { oy = e.target.value; onlinePage(); });
    $$('[data-edit]', v).forEach((b) => b.addEventListener('click', () => edit(b.dataset.edit, onlinePage)));
  }
  B.registerView('onevents', onlinePage);
  // other people edit these tables too: fetch them again when one of the pages is opened
  document.addEventListener('admin:view', (e) => {
    if (!['onevents', 'dailytask_bd', 'dailytask_cc', 'dailytask_fin'].includes(e.detail) || !ready() || kpi || $('.dv-pop')) return;
    Promise.all([load(), e.detail === 'dailytask_fin' ? kinds.fin?.load() : null]).then(() => { if (kpi || $('.dv-pop')) return; if (e.detail === 'onevents') onlinePage(); else document.dispatchEvent(new CustomEvent('division:fresh', { detail: e.detail })); }).catch(() => {});
  });

  window.Division = { mount, pdf, add: (kind, def) => { kinds[kind] = def; }, kit: { K, L, Tbl, Bar, Bars, rows, n, rp, pct, day, monY, sum, parseNum, ready, load, wait, edit, editBtns } };
})();
