// BALLOP admin: "Kirim daily report" sends the daily task report (text and PDF) to a topic in /reporting, after a preview.
(() => {
  const { $, api, json, toast } = window.A;
  const { esc } = window.Biz;
  const HOME = { dailytask: 'div-ecommerce', dailytask_cs: 'div-cs', dailytask_cc: 'div-content', dailytask_bd: 'div-bd', dailytask_fin: 'div-finance' };
  const post = (body) => api('/api/chat', json('POST', body));

  // report: { html, name } from PdfReport.capture; onSent runs after the message is in the chat
  async function open({ board, text, report, onSent }) {
    const { rooms, people, me, readOnly, maxFile } = await api('/api/chat?a=boot');
    if (readOnly) { toast('Akun ini hanya bisa melihat', true); return; }
    const name = (r) => (r.kind !== 'dm' ? r.name : r.members.filter((x) => x !== me.id).map((x) => people.find((p) => p.id === x)?.name || '–').join(', '));
    const box = document.createElement('div'), back = document.activeElement;
    let pdf = null, busy = false;
    box.className = 'raw-pop';
    box.innerHTML = `<form class="raw-card dt-pop chat-pop" role="dialog" aria-modal="true" aria-label="Kirim daily report"><header><div><h2>Kirim daily report</h2></div><button class="btn sm" type="button" data-close aria-label="Tutup">✕</button></header>
      <div class="raw-body"><label>Kirim ke<select id="csRoom">${rooms.map((r) => `<option value="${esc(r.id)}"${r.id === HOME[board] ? ' selected' : ''}>${esc(name(r))} (${r.people.length} orang)</option>`).join('')}</select></label>
        <label>Isi pesan<textarea id="csText" maxlength="8000">${esc(text)}</textarea></label>
        <div class="ck"><input type="checkbox" id="csPdf" checked><label for="csPdf">Lampirkan PDF</label><button class="btn sm" type="button" id="csSee">Lihat PDF</button></div>
        <p class="muted small" id="csSay" role="status" style="margin:0"></p></div>
      <footer><span class="spacer"></span><button class="btn sm" type="button" data-close>Batal</button><button class="btn sm primary" id="csSend">Kirim</button></footer></form>`;
    const say = (t) => { $('#csSay', box).textContent = t; };
    const close = () => { if (busy) return; box.remove(); document.removeEventListener('keydown', key); back?.focus?.(); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    const file = async () => { if (!pdf) { say('Membuat PDF…'); pdf = await window.ReportPdf.make(report.html); say(''); } return pdf; };
    const lock = (on) => { busy = on; box.querySelectorAll('button, select, textarea, input').forEach((x) => { x.disabled = on; }); };
    document.body.append(box); document.addEventListener('keydown', key);
    $('#csRoom', box).focus();
    box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-close]')) close(); });
    $('#csSee', box).addEventListener('click', async () => {
      const tab = window.open('', '_blank'); // opened first, otherwise the browser blocks it
      lock(true);
      try { const u = URL.createObjectURL(await file()); if (tab) tab.location = u; setTimeout(() => URL.revokeObjectURL(u), 600000); } catch (e) { tab?.close(); say(''); toast(e.message, true); } finally { lock(false); }
    });
    $('form', box).addEventListener('submit', async (e) => {
      e.preventDefault();
      const room = $('#csRoom', box).value, body = $('#csText', box).value.trim(), withPdf = $('#csPdf', box).checked;
      if (!body && !withPdf) { toast('Isi pesan atau lampirkan PDF', true); return; }
      lock(true);
      try {
        let f;
        if (withPdf) {
          const blob = await file(), type = 'application/pdf';
          if (blob.size > maxFile) throw new Error('PDF lebih dari 50 MB');
          say('Mengirim PDF…');
          const to = await post({ a: 'upload', room, type, size: blob.size });
          const up = await fetch(to.uploadUrl, { method: 'PUT', headers: { 'Content-Type': type, 'x-upsert': 'false' }, body: blob });
          if (!up.ok) throw new Error(`PDF gagal diupload (${up.status})`);
          f = { path: to.path, name: `${report.name}.pdf`, type };
        }
        say('Mengirim pesan…');
        await post({ a: 'send', room, text: body, file: f });
        busy = false; close(); toast('Daily report terkirim'); onSent?.();
      } catch (err) { lock(false); say(''); toast(err.message, true); }
    });
  }
  window.ChatShare = { open };
})();
