// TikTok stock edit, one product per page (?search_content=<product_id>). Run detached and poll window.__r:
//   window.__r=null; __ttEdit(pid,{'42':16}).then(r=>window.__r=r)
// Only ONE plain click opens the popover: pointer/mouse event bursts + focus() freeze the tab (seen 2026-12-24).
window.__ttEdit = async (pid, targets) => {
  const sl = (ms) => new Promise((r) => setTimeout(r, ms));
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  const vis = () => [...document.querySelectorAll('.core-popover-inner-content, .p-popover-inner-content')].filter((e) => e.offsetParent && /Total sto/.test(e.innerText));
  const lab = (r) => r.innerText.split('\n').map((s) => s.trim()).filter(Boolean)[0];
  for (let i = 0; i < 40 && !/ID:\d+/.test(document.querySelector('tbody')?.innerText || ''); i++) await sl(500);
  const body = document.querySelector('tbody')?.innerText || '';
  if (!body.includes('ID:' + pid)) return 'wrong page';
  if ((body.match(/ID:\d+/g) || []).length !== 1) return 'not single product';
  [...document.querySelectorAll('tr *')].filter((e) => !e.children.length && /^(Expand|Buka)$/.test((e.textContent || '').trim())).slice(0, 1).forEach((e) => e.click());
  await sl(3000);
  const log = [];
  for (const [size, want] of Object.entries(targets)) {
    const find = () => [...document.querySelectorAll('tbody tr')].filter((r) => r.offsetParent && r.querySelectorAll('input').length >= 2 && lab(r) === size);
    let trs = find();
    for (let i = 0; i < 16 && !trs.length; i++) {
      const box = document.querySelector('[class*=_skuContainer]'); if (box) box.scrollTop += 200;
      await sl(500); trs = find();
    }
    if (trs.length !== 1) { log.push(`${size}:rows${trs.length}`); continue; }
    if (vis().length) { log.push(`${size}:STOP popover still open`); break; }
    const inp = trs[0].querySelector('input');
    inp.scrollIntoView({ block: 'center' }); await sl(500);
    inp.click();
    let p, ti; for (let i = 0; i < 30; i++) { await sl(250); p = vis()[0]; ti = p && p.querySelector('input'); if (ti && ti.value !== '') break; }
    if (!ti) { log.push(`${size}:STOP nopop`); break; }
    await sl(600);
    const tot = +ti.value;
    // the list shows AVAILABLE stock; only the popover shows the total
    if (tot === want) { log.push(`${size}:same`); [...p.querySelectorAll('button')].find((b) => /^(Cancel|Batalkan|Batal)$/.test(b.innerText.trim()))?.click(); await sl(1000); continue; }
    ti.focus(); setter.call(ti, String(want)); ti.dispatchEvent(new Event('input', { bubbles: true })); await sl(500);
    const sb = [...p.querySelectorAll('button')].find((b) => /^(Save|Simpan)$/.test(b.innerText.trim()));
    if (!sb || sb.disabled) {
      log.push(`${size}:savedisabled ${tot}>${want} ${p.innerText.replace(/\s+/g, ' ').slice(0, 150)}`);
      [...p.querySelectorAll('button')].find((b) => /^(Cancel|Batalkan|Batal)$/.test(b.innerText.trim()))?.click(); await sl(1000); continue;
    }
    sb.click(); for (let i = 0; i < 20 && p.offsetParent; i++) await sl(250);
    await sl(800);
    log.push(`${size}:${tot}>${want}${p.offsetParent ? ' STILLOPEN ' + p.innerText.replace(/\s+/g, ' ').slice(0, 120) : ''}`);
  }
  return log.join(', ') + ' || ' + [...document.querySelectorAll('tbody tr')].filter((r) => r.offsetParent && r.querySelectorAll('input').length >= 2).map((r) => lab(r) + ':' + r.querySelector('input').value).join(' ');
};
