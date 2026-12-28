// BALLOP admin: floating chat. The round button opens /reporting in a panel on this page: no other tab, no second login (same session).
(() => {
  // not inside another page: /reporting itself opens the admin in a hidden frame to make reports
  if (window.top !== window) return;
  const { api } = window.A;
  const box = document.createElement('div');
  box.className = 'cb'; box.hidden = true;
  box.innerHTML = `<section class="cb-panel" id="cbPanel" role="dialog" aria-label="Chat tim" inert><header><b>Chat tim</b><a class="btn sm" href="/reporting" target="_blank" rel="opener">Buka penuh</a><button class="btn sm" type="button" data-cb-close>Tutup</button></header></section>
    <button class="cb-btn" type="button" aria-label="Chat tim" title="Chat tim" aria-expanded="false" aria-controls="cbPanel"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.500a7.500 7.500 0 0 1-11 6.600L4 20l1.700-4.600A7.500 7.500 0 1 1 20 11.500z"/></svg><i hidden></i></button>`;
  document.body.append(box);
  const panel = box.querySelector('.cb-panel'), btn = box.querySelector('.cb-btn'), badge = btn.querySelector('i');
  let frame = null, timer = 0;
  const count = (n) => { badge.hidden = !n; badge.textContent = n > 99 ? '99+' : n; btn.setAttribute('aria-label', n ? `Chat tim, ${n} belum dibaca` : 'Chat tim'); };
  // the chat counts for itself once it is loaded; before that only the number is asked for
  async function poll() {
    clearTimeout(timer);
    if (box.hidden || frame) return;
    if (!document.hidden) { try { const b = await api('/api/chat?a=boot'); if (!frame) count(b.rooms.reduce((t, r) => t + r.unread, 0)); } catch { /* next round tries again */ } }
    clearTimeout(timer); if (!frame && !box.hidden) timer = setTimeout(poll, 10000);
  }
  function toggle(on) {
    if (on && !frame) {
      frame = document.createElement('iframe');
      frame.id = 'chatFrame'; frame.title = 'Chat tim'; frame.src = '/reporting?panel=1';
      panel.append(frame);
    }
    box.classList.toggle('open', on); panel.inert = !on; btn.setAttribute('aria-expanded', on);
    if (on) { frame.contentDocument?.dispatchEvent(new Event('visibilitychange')); frame.focus(); } else btn.focus();
  }
  function reset() { clearTimeout(timer); frame?.remove(); frame = null; box.classList.remove('open'); panel.inert = true; btn.setAttribute('aria-expanded', false); count(0); }
  btn.addEventListener('click', () => toggle(!box.classList.contains('open')));
  box.querySelector('[data-cb-close]').addEventListener('click', () => toggle(false));
  addEventListener('message', (e) => { if (frame && e.source === frame.contentWindow && e.origin === location.origin && Number.isInteger(e.data?.ballopUnread)) count(e.data.ballopUnread); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  document.addEventListener('admin:ready', () => { reset(); box.hidden = false; poll(); });
  document.addEventListener('admin:logout', () => { reset(); box.hidden = true; });
})();
