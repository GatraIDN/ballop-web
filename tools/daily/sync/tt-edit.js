window.__ttEdit = async (pid, targets) => {
  const sl = (ms) => new Promise((r) => setTimeout(r, ms));
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  const vis = () => [...document.querySelectorAll('.core-popover-inner-content')].filter((e) => e.offsetParent && /Total sto/.test(e.innerText));
  const cancel = (p) => [...p.querySelectorAll('button')].find((b) => /^(Cancel|Batalkan|Batal)$/.test(b.innerText.trim()))?.click();
  const body = document.querySelector('tbody')?.innerText || '';
  if (!body.includes('ID:' + pid)) return 'wrong page';
  if ((body.match(/ID:\d+/g) || []).length !== 1) return 'not single product';
  [...document.querySelectorAll('tr *')].filter((e) => e.children.length <= 2 && /^(Expand|Buka)$/.test((e.innerText || '').trim())).forEach((e) => e.click());
  await sl(3000);
  const log = [];
  for (const [size, want] of Object.entries(targets)) {
    const find = () => [...document.querySelectorAll('tbody tr')].filter((r) => r.offsetParent && r.querySelectorAll('input').length >= 2 && (r.innerText.split('\n').map((s) => s.trim()).filter(Boolean)[0] === size));
    // rows are rendered only while in view: scroll the page and the SKU box until the size shows up
    let trs = find();
    for (let i = 0; i < 16 && !trs.length; i++) {
      const last = [...document.querySelectorAll('tbody tr')].pop();
      if (last) last.scrollIntoView({ block: i % 2 ? 'start' : 'center' });
      const box = document.querySelector('[class*=_skuContainer]'); if (box) box.scrollTop += 200;
      await sl(500); trs = find();
    }
    if (trs.length !== 1) { log.push(`${size}:rows${trs.length}`); continue; }
    const inp = trs[0].querySelector('input');
    for (const p of vis()) { cancel(p); await sl(200); }
    inp.scrollIntoView({ block: 'center' }); await sl(300);
    for (const ty of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) inp.dispatchEvent(new MouseEvent(ty, { bubbles: true }));
    inp.focus();
    let pop; for (let i = 0; i < 15 && !(pop = vis()[0]); i++) await sl(200);
    if (!pop) { log.push(`${size}:nopop`); continue; }
    const ti = pop.querySelector('input'); if (!ti) { cancel(pop); log.push(`${size}:noinput`); continue; }
    const tot = parseInt(ti.value, 10);
    if (tot === want) { cancel(pop); log.push(`${size}:same${tot}`); continue; }
    ti.focus(); setter.call(ti, String(want));
    ti.dispatchEvent(new Event('input', { bubbles: true })); ti.dispatchEvent(new Event('change', { bubbles: true }));
    await sl(400);
    const sb = [...pop.querySelectorAll('button')].find((b) => /^(Save|Simpan)$/.test(b.innerText.trim()));
    if (!sb || sb.disabled) { const err = pop.innerText.replace(/\s*\n\s*/g, ' ').slice(0, 120); cancel(pop); log.push(`${size}:savedisabled ${tot}>${want} ${err}`); continue; }
    sb.click(); for (let i = 0; i < 20; i++) { await sl(250); if (!pop.offsetParent) break; }
    await sl(600);
    log.push(`${size}:${tot}>${want}${pop.offsetParent ? ' STILLOPEN ' + pop.innerText.replace(/\s*\n\s*/g, ' ').slice(0, 120) : ''}`);
  }
  return log.join(', ');
};
