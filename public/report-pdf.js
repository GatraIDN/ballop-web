// Turns a report page (the HTML made by pdf-report.js or admin-csreport.js) into a real PDF file in the browser, so it can be sent to the chat.
// Same design as "Save as PDF", but the pages are pictures: text in them cannot be selected.
(() => {
  // kept on our own site (html2canvas 1.4.1, jsPDF 2.5.1, both MIT) so a slow CDN cannot stop a report
  const LIBS = [['html2canvas', '/vendor/html2canvas.min.js'], ['jspdf', '/vendor/jspdf.umd.min.js']];
  const lib = ([name, src]) => window[name] || new Promise((ok, no) => {
    const s = document.createElement('script');
    Object.assign(s, { src, onload: ok, onerror: () => { s.remove(); no(new Error('Pembuat PDF tidak bisa dimuat, coba lagi')); } });
    document.head.append(s);
  });
  const MM = 96 / 25.4, W = Math.round(186 * MM), H = Math.floor(271 * MM); // A4 minus the 12/14 mm print margins
  // things that must not be cut in half by a page end
  const WHOLE = 'tr, h1, h2, h3, p, li, img, svg, .tile, .box, .toc a, .access, .part-head, .lead, .note, .sign, .dv-k > div, .dv-c, .dv-note, .ct-card, .ct-title';

  function cuts(doc, page) {
    const top = page.getBoundingClientRect().top, total = Math.ceil(page.scrollHeight);
    const box = (el, extra = 0) => { const r = el.getBoundingClientRect(); return [r.top - top, r.bottom - top + extra]; };
    // a heading stays with the first lines under it
    const items = [...page.querySelectorAll(WHOLE)].map((el) => box(el, /^H[123]$/.test(el.tagName) || el.matches('.part-head, .ct-title') ? 60 : 0)).filter(([a, b]) => b > a && b - a < H * 0.9);
    const forced = [...page.querySelectorAll('.part')].map((el) => box(el)[0]);
    const out = [];
    for (let y = 0; y < total - 2;) {
      let end = Math.min(y + H, total);
      const f = forced.find((p) => p > y + 2 && p < end); if (f) end = f;
      else if (end < total) for (let moved = true; moved;) { moved = false; for (const [a, b] of items) if (a < end - 0.5 && b > end + 0.5 && a > y + 40) { end = a; moved = true; } }
      out.push([y, Math.max(1, end - y)]);
      y = end;
    }
    return out;
  }

  // html: one report, or a list of reports that become one file
  async function make(html) {
    await Promise.all(LIBS.map(lib));
    let pdf = null;
    for (const h of [].concat(html)) pdf = await add(pdf, h);
    return pdf.output('blob');
  }
  async function add(pdf, html) {
    const slides = html.includes('class="slide"'), frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
    frame.style.cssText = `position:fixed;left:-10000px;top:0;border:0;visibility:visible;width:${slides ? 1280 : W}px;height:${slides ? 720 : H}px`;
    try {
      await new Promise((ok) => { frame.onload = ok; frame.srcdoc = html; document.body.append(frame); });
      const doc = frame.contentDocument, css = doc.createElement('style');
      css.textContent = `.bar{display:none!important} html,body{background:#fff!important;margin:0!important;padding:0!important} ${slides ? '.slide{margin:0!important;box-shadow:none!important}' : `.page{width:${W}px!important;margin:0!important;padding:0!important;min-height:0!important;box-shadow:none!important} .part{margin-top:0!important}`}`;
      doc.head.append(css);
      await doc.fonts.ready;
      await Promise.all([...doc.images].map((i) => i.decode().catch(() => {})));
      await new Promise((r) => setTimeout(r, 150)); // the slides fit themselves after the fonts are in
      const opt = { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false };
      const shot = (el, o = {}) => window.html2canvas(el, { ...opt, ...o });
      const { jsPDF } = window.jspdf;
      if (slides) {
        const mm = 25.4 / 96, page = [1280 * mm, 720 * mm], fresh = !pdf;
        if (fresh) pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: page, compress: true });
        const list = [...doc.querySelectorAll('.slide')];
        for (let i = 0; i < list.length; i++) { if (i || !fresh) pdf.addPage(page, 'landscape'); pdf.addImage((await shot(list[i])).toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, ...page); }
      } else {
        const fresh = !pdf;
        if (fresh) pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
        const page = doc.querySelector('.page');
        frame.style.height = `${Math.ceil(page.scrollHeight)}px`;
        const list = cuts(doc, page);
        // several pages per shot (each shot copies the whole report, which is slow), below the size limit of a canvas
        for (let i = 0; i < list.length;) {
          let n = i + 1; while (n < list.length && list[n][0] + list[n][1] - list[i][0] < 7000) n++;
          const y0 = list[i][0], big = await shot(page, { y: y0, height: list[n - 1][0] + list[n - 1][1] - y0, width: W, windowWidth: W });
          for (; i < n; i++) {
            const [y, h] = list[i], c = document.createElement('canvas');
            c.width = big.width; c.height = Math.round(h * 2);
            const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(big, 0, -Math.round((y - y0) * 2));
            if (i || !fresh) pdf.addPage('a4', 'portrait');
            pdf.addImage(c.toDataURL('image/jpeg', 0.88), 'JPEG', 12, 12, 186, h / MM);
          }
        }
      }
      return pdf;
    } finally { frame.remove(); }
  }
  window.ReportPdf = { make };
})();
