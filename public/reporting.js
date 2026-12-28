// BALLOP chat (/reporting). Accounts and roles are the admin's; the server side is lib/chat.js.
// The page asks for news every few seconds: often while someone is looking at it, rarely when the tab is hidden.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const IC = { fold: 'M3 7a1.500 1.500 0 0 1 1.500-1.500h4l2 2.500h9A1.500 1.500 0 0 1 21 9.500v8a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 17.500z', down: 'M6 9l6 6 6-6', dots: 'M12 5.500v.01M12 12v.01M12 18.500v.01', plus: 'M12 5v14M5 12h14', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', hash: 'M5 9h14M5 15h14M10 4L8 20M16 4l-2 16', clip: 'M20 11l-8.500 8.500a5 5 0 0 1-7-7L13 4a3.400 3.400 0 0 1 5 5l-8.500 8.500a1.700 1.700 0 0 1-2.500-2.500L14.500 7.500', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8v.01', back: 'M15 5l-7 7 7 7', x: 'M6 6l12 12M18 6L6 18', bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', out: 'M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9' };
  const SS = { get() { try { return sessionStorage.getItem('ballop-admin') || ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem('ballop-admin', v) : sessionStorage.removeItem('ballop-admin'); } catch { /* private mode */ } } };
  const LS = { get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
  const ROLE = { admin: 'Admin', ecommerce: 'E-Commerce', cs: 'Customer Service', offline: 'Business Development', gudang: 'Gudang', creative: 'Creative', marketing: 'Marketing', finance: 'Finance', viewer: 'Hanya lihat' };

  let token = SS.get(), S = null, room = '', msgs = new Map(), reads = [], pinned = null, more = false, since = '', gen = 0;
  let reply = null, edit = null, infoOpen = false, timer = 0, busySync = false, lastTouch = Date.now(), sending = false;
  const drafts = new Map(), old = new Map(), pics = new Map(); // unsent text per room; quoted messages that are not on screen; picture links

  // inside the floating panel of the dashboard (admin-bubble.js): away = the tab is hidden or the panel is closed
  const panel = window.frameElement?.id === 'chatFrame' ? window.frameElement : null;
  if (panel) document.documentElement.classList.add('panel');
  const away = () => document.hidden || (!!panel && getComputedStyle(panel).visibility === 'hidden');

  function toast(t, bad) { const el = $('#toast'); el.textContent = t; el.className = `toast on${bad ? ' err' : ''}`; clearTimeout(toast.t); toast.t = setTimeout(() => { el.className = 'toast'; }, bad ? 5000 : 2500); }
  async function api(q, body) {
    const mine = token;
    const res = await fetch(`/api/chat${body ? '' : `?${new URLSearchParams(q)}`}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${mine}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const out = await res.json().catch(() => ({}));
    if (res.status === 401) { if (mine === token) logout(); throw new Error('Sesi habis, login lagi'); }
    if (!res.ok) throw new Error(out.error || `Error ${res.status}`);
    return out;
  }
  const post = (body) => api(null, body);
  const tryDo = async (fn) => { try { return await fn(); } catch (e) { toast(e.message, true); return undefined; } };

  // ---------- login ----------
  function logout() {
    token = ''; SS.set(''); clearTimeout(timer); gen++;
    S = null; room = ''; msgs = new Map(); drafts.clear(); files.clear(); old.clear(); pics.clear(); reply = edit = pinned = null; infoOpen = false;
    ['#chat', '#rooms', '#info', '#meBox'].forEach((s) => { $(s).innerHTML = ''; });
    $$('dialog, .pop').forEach((d) => d.remove());
    $('#find').value = ''; $('#info').hidden = true; $('#app').className = 'app'; document.title = 'BALLOP Reporting';
    $('#app').hidden = true; $('#login').hidden = false; $('#lp').value = '';
  }
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault(); $('#le').textContent = '';
    try {
      const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: $('#lu').value, password: $('#lp').value }) });
      const b = await res.json();
      if (!res.ok) throw new Error(b.error || 'Gagal masuk');
      token = b.token; SS.set(token); await boot();
    } catch (err) { $('#le').textContent = err.message; }
  });
  document.addEventListener('avatars', () => { if (!S) return; drawMe(); if (!$('#find').value) drawRooms(); if (room) drawList(); if (infoOpen) drawInfo(); });
  async function boot() {
    S = await api({ a: 'boot' });
    $('#login').hidden = true; $('#app').hidden = false;
    $('#report').hidden = !canWrite();
    drawMe(); drawRooms(); drawChat(); window.Avatars.load(token);
    const want = decodeURIComponent(location.hash.slice(1));
    if (S.rooms.some((r) => r.id === want)) open(want);
    else if (innerWidth > 760) { const r = sorted().find((x) => x.unread) || S.rooms.find((x) => x.id === 'umum') || S.rooms[0]; if (r) open(r.id); }
    schedule();
  }

  // ---------- names and dates ----------
  const person = (id) => S.people.find((p) => p.id === id);
  const get = (id) => S.rooms.find((r) => r.id === id);
  const title = (r) => (r.kind !== 'dm' ? r.name : r.members.filter((x) => x !== S.me.id).map((x) => person(x)?.name || 'Mantan anggota').join(', '));
  const initials = (n) => n.split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();
  const roles = (p) => p.roles.map((x) => ROLE[x] || x).join(', ');
  const D = (s) => new Date(s), hm = (s) => D(s).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
  const dayKey = (s) => D(s).toDateString();
  const dayName = (s) => { const y = new Date(); if (dayKey(s) === y.toDateString()) return 'Hari ini'; y.setDate(y.getDate() - 1); return dayKey(s) === y.toDateString() ? 'Kemarin' : D(s).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
  const when = (s) => (!s ? '' : dayKey(s) === new Date().toDateString() ? hm(s) : D(s).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }));
  const size = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const sorted = () => [...S.rooms].sort((a, b) => String(b.lastAt || '').localeCompare(String(a.lastAt || '')));
  const canWrite = () => !S.readOnly;

  // ---------- left: rooms ----------
  function drawMe() {
    $('#meBox').innerHTML = `<div class="av">${window.Avatars.html(S.me.id, initials(S.me.name || S.me.username))}</div><div>${esc(S.me.name || S.me.username)}</div>
      <button class="ib${notifyOn() ? ' on' : ''}" id="bell" type="button" title="Notifikasi" aria-label="Notifikasi" aria-pressed="${notifyOn()}">${svg(IC.bell)}</button><button class="ib" id="logout" type="button" title="Keluar" aria-label="Keluar">${svg(IC.out)}</button>`;
    $('#logout').onclick = logout;
    $('#bell').onclick = async () => {
      if (!('Notification' in window)) { toast('Browser ini tidak mendukung notifikasi', true); return; }
      if (notifyOn()) LS.set('ballopChatNotify', '0');
      else if ((await Notification.requestPermission()) === 'granted') { LS.set('ballopChatNotify', '1'); toast('Notifikasi aktif selama halaman ini terbuka'); } else toast('Izin notifikasi ditolak di browser', true);
      if (S) drawMe();
    };
  }
  const notifyOn = () => 'Notification' in window && Notification.permission === 'granted' && LS.get('ballopChatNotify') === '1';
  const dots = (r) => canWrite() && (r.manage || r.canLeave);
  const roomBtn = (r) => `<div class="rw${dots(r) ? ' has' : ''}"><button type="button" class="room${r.id === room ? ' on' : ''}${r.unread ? ' un' : ''}" data-room="${esc(r.id)}"${r.id === room ? ' aria-current="true"' : ''}>
    <span class="av">${r.kind === 'dm' ? window.Avatars.html(r.members.length === 2 ? r.members.find((x) => x !== S.me.id) : '', initials(title(r))) : svg(r.kind === 'public' ? IC.hash : IC.lock)}</span><span><b>${esc(title(r))}</b><small>${r.lastAt ? `${esc(r.lastBy)}: ${esc(r.lastText || r.lastFile)}` : esc(r.about || 'Belum ada pesan')}</small></span>
    <span>${when(r.lastAt)}${r.unread ? `<i class="n" style="font-style:normal" aria-label="${r.unread} belum dibaca">${r.mentions ? '@' : ''}${r.unread > 99 ? '99+' : r.unread}</i>` : ''}</span></button>${dots(r) ? `<button type="button" class="ib dots${r.id === room ? ' on' : ''}" data-menu="${esc(r.id)}" aria-haspopup="menu" title="Menu topik" aria-label="Menu topik ${esc(title(r))}">${svg(IC.dots)}</button>` : ''}</div>`;
  const admin = () => canWrite() && S.me.roles.includes('admin');
  const folders = () => [...S.folders].sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }));
  // open or closed is remembered per browser; the folders everyone needs daily start open
  const foldKey = 'ballopChatFolders', foldSet = () => { try { return JSON.parse(LS.get(foldKey)) || {}; } catch { return {}; } };
  const isOpen = (id) => foldSet()[id] ?? ['s00', 's02', 'loose', 'dm'].includes(id);
  const setOpen = (id, on) => { LS.set(foldKey, JSON.stringify({ ...foldSet(), [id]: on })); drawRooms(); };
  function drawRooms() {
    if ($('#find').value.trim().length > 1) return;
    const plus = (k, t) => (canWrite() ? `<button class="ib" type="button" data-new="${k}" title="${t}" aria-label="${t}">${svg(IC.plus)}</button>` : '');
    const top = S.rooms.filter((r) => r.kind !== 'dm'), order = ['umum', 'div-ecommerce', 'div-cs', 'div-content', 'div-bd', 'div-finance'];
    const pos = (r) => { const i = order.indexOf(r.id); return i < 0 ? 99 : i; };
    top.sort((a, b) => pos(a) - pos(b) || a.name.localeCompare(b.name));
    const dms = sorted().filter((r) => r.kind === 'dm' && (r.lastAt || r.id === room));
    // one section: its header opens and closes it. more = the button at the right (menu or plus)
    const section = (f, list, empty, more = '') => {
      const shut = !isOpen(f.id), n = list.reduce((a, r) => a + r.unread, 0);
      return `<div class="rw fw${more ? ' has' : ''}"><button type="button" class="fold" data-fold="${esc(f.id)}" aria-expanded="${!shut}">${svg(IC.fold)}<b>${esc(f.name)}</b>${shut && n ? `<i class="n" aria-label="${n} belum dibaca">${n > 99 ? '99+' : n}</i>` : ''}${svg(IC.down)}</button>${more}</div>
        ${shut ? '' : `<div class="in">${list.map(roomBtn).join('') || `<p class="muted none">${empty}</p>`}</div>`}`;
    };
    const folderHtml = (f) => {
      const list = top.filter((r) => r.folder === f.id); if (!list.length && !admin()) return '';
      return section(f, list, 'Folder masih kosong', admin() ? `<button type="button" class="ib dots" data-fmenu="${esc(f.id)}" aria-haspopup="menu" title="Menu folder" aria-label="Menu folder ${esc(f.name)}">${svg(IC.dots)}</button>` : '');
    };
    const loose = top.filter((r) => !r.folder);
    const html = `<div class="grp"><span>Folder & topik</span>${admin() ? `<button class="ib" type="button" data-new="folder" title="Buat folder" aria-label="Buat folder">${svg(IC.fold)}</button>` : ''}${plus('room', 'Buat topik')}</div>${folders().map(folderHtml).join('')}${loose.length ? section({ id: 'loose', name: 'Tanpa folder' }, loose, '') : ''}${section({ id: 'dm', name: 'Chat pribadi' }, dms, 'Belum ada chat pribadi', plus('dm', 'Mulai chat').replace('class="ib"', 'class="ib dots add"'))}`;
    if (drawRooms.last !== html || !$('#rooms').children.length) { const y = $('#rooms').scrollTop; $('#rooms').innerHTML = html; $('#rooms').scrollTop = y; drawRooms.last = html; }
    const n = S.rooms.reduce((a, r) => a + r.unread, 0);
    if (panel) parent.postMessage({ ballopUnread: n }, location.origin);
    document.title = `${n ? `(${n}) ` : ''}BALLOP Reporting`;
  }
  $('#rooms').addEventListener('click', (e) => {
    const r = e.target.closest('[data-room]'), n = e.target.closest('[data-new]'), h = e.target.closest('[data-hit]'), k = e.target.closest('[data-menu]'), fo = e.target.closest('[data-fold]'), fm = e.target.closest('[data-fmenu]');
    if (fo) { const id = fo.dataset.fold; setOpen(id, !isOpen(id)); $(`[data-fold="${CSS.escape(id)}"]`)?.focus(); return; }
    if (fm) { folderMenu(fm.dataset.fmenu, fm); return; }
    if (k) { roomMenu(k.dataset.menu, k); return; }
    if (r) open(r.dataset.room);
    if (n) ({ dm: dmDialog, folder: folderDialog, room: roomDialog })[n.dataset.new]();
    if (h) { const id = Number(h.dataset.hit); $('#find').value = ''; drawRooms.last = ''; open(h.dataset.in, id); }
  });
  $('#find').addEventListener('input', () => {
    clearTimeout(drawRooms.t); const q = $('#find').value.trim();
    if (q.length < 2) { drawRooms.last = ''; drawRooms(); return; }
    drawRooms.t = setTimeout(() => tryDo(async () => {
      const hits = await api({ a: 'find', q });
      if (!S || $('#find').value.trim() !== q) return;
      $('#rooms').innerHTML = `<div class="grp">${hits.length} hasil</div>${hits.filter((m) => get(m.room)).map((m) => `<button type="button" class="hit" data-hit="${m.id}" data-in="${esc(m.room)}"><small>${esc(title(get(m.room)))} · ${esc(m.by)} · ${when(m.at)}</small><span>${esc(m.text || m.file?.name)}</span></button>`).join('') || '<p class="muted" style="padding:8px">Tidak ada pesan yang cocok.</p>'}`;
    }), 300);
  });

  // ---------- opening a room ----------
  async function open(id, jump) {
    const r = get(id); if (!r) return;
    keepDraft();
    const g = ++gen;
    if (r.folder && !isOpen(r.folder)) setOpen(r.folder, true);
    room = id; msgs = new Map(); reads = []; pinned = null; more = false; since = ''; reply = edit = null;
    history.replaceState(null, '', `#${encodeURIComponent(id)}`);
    $('#app').classList.add('open');
    drawRooms(); drawChat(); if (infoOpen) drawInfo();
    await tryDo(async () => {
      const b = await api({ a: 'list', room: id });
      if (g !== gen) return;
      b.messages.forEach((m) => msgs.set(m.id, m)); reads = b.reads; pinned = b.pinned; more = b.more; since = b.now;
      drawList(true); drawPin();
      if (jump) await goTo(jump); else markRead();
    });
  }
  async function older() {
    const g = gen, first = Math.min(...msgs.keys());
    const b = await api({ a: 'list', room, before: first });
    if (g !== gen) return false;
    b.messages.forEach((m) => msgs.set(m.id, m)); more = b.more;
    const l = $('#list'), from = l.scrollHeight - l.scrollTop;
    drawList(); l.scrollTop = l.scrollHeight - from;
    return true;
  }
  async function goTo(id) {
    for (let i = 0; !msgs.has(id) && more && i < 40; i++) if (!(await older())) return;
    const el = $(`#m${id}`);
    if (!el) { toast('Pesan tidak ditemukan', true); return; }
    el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600);
  }
  const atEnd = () => { const l = $('#list'); return !l || l.scrollHeight - l.scrollTop - l.clientHeight < 60; };
  // read = really on screen: the tab is visible and the list is at its end
  function markRead() {
    const r = S && get(room), last = Math.max(0, ...msgs.keys());
    if (!r || !last || away() || !atEnd() || (reads.find((x) => x.user_id === S.me.id)?.last_id || 0) >= last) return;
    reads = [...reads.filter((x) => x.user_id !== S.me.id), { user_id: S.me.id, last_id: last }];
    r.unread = r.mentions = 0; drawRooms();
    post({ a: 'read', room, id: last }).catch(() => {});
  }

  // ---------- middle: messages ----------
  function rich(m) {
    let t = esc(m.text);
    const names = m.mentions.map((x) => (x === 'all' ? ['semua', true] : [person(x)?.name, x === S.me.id])).filter(([n]) => n).sort((a, b) => b[0].length - a[0].length);
    // one pass, so a link or a name is never handled twice
    const at = names.map(([n]) => esc(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    t = t.replace(new RegExp(`(https?:\\/\\/[^\\s<]+)|\\*([^*\\n]+)\\*${at ? `|@(${at})` : ''}`, 'g'), (all, url, bold, name) => {
      if (url) { const end = url.match(/(?:&quot;|&#39;|&gt;|[.,!?)])+$/)?.[0] || '', u = url.slice(0, url.length - end.length); return `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>${end}`; }
      if (bold) return `<b>${bold}</b>`;
      return `<span class="at${names.find(([n]) => esc(n) === name)?.[1] ? ' me' : ''}">@${name}</span>`;
    });
    return t;
  }
  const isPic = (f) => /^image\//.test(f.type);
  const fileCard = (m) => `<button type="button" class="file" data-file="${m.id}" title="${esc(m.file.name)}"><i>${esc((m.file.name.match(/\.(\w{1,4})$/)?.[1] || 'file').toUpperCase())}</i><span><b>${esc(m.file.name)}</b><small>${size(m.file.size)}</small></span></button>`;
  const short = (m) => (m.deleted ? 'Pesan dihapus' : m.text || m.file?.name || '');
  function drawList(end) {
    const l = $('#list'); if (!l) return;
    const stay = end || atEnd(), top = l.scrollTop, list = [...msgs.values()].sort((a, b) => a.id - b.id);
    let prev = null;
    const r = get(room), lastMine = list.filter((m) => m.uid === S.me.id && !m.deleted).pop();
    const html = `${more ? '<button type="button" class="btn sm more" data-older>Pesan sebelumnya</button>' : ''}${list.map((m) => {
      const newDay = !prev || dayKey(prev.at) !== dayKey(m.at), first = newDay || prev.uid !== m.uid || m.replyTo || D(m.at) - D(prev.at) > 300000;
      prev = m;
      const q = m.replyTo && !m.deleted ? msgs.get(m.replyTo) || old.get(m.replyTo) : null, mine = m.uid === S.me.id;
      const acts = m.deleted || !canWrite() ? '' : `<div class="acts"><button type="button" data-act="reply">Balas</button>${mine ? '<button type="button" data-act="edit">Edit</button>' : ''}${r.manage || r.kind === 'dm' ? `<button type="button" data-act="pin">${pinned?.id === m.id ? 'Lepas sematan' : 'Sematkan'}</button>` : ''}${mine || r.manage ? '<button type="button" data-act="delete">Hapus</button>' : ''}</div>`;
      const seen = m === lastMine ? reads.filter((x) => x.user_id !== S.me.id && x.last_id >= m.id && person(x.user_id)).map((x) => person(x.user_id).name) : [];
      return `${newDay ? `<div class="day">${dayName(m.at)}</div>` : ''}<article class="msg${first ? ' first' : ''}${m.deleted ? ' gone' : ''}" id="m${m.id}" data-id="${m.id}" tabindex="-1">${first ? `<div class="av" aria-hidden="true">${window.Avatars.html(m.uid, initials(m.by))}</div>` : ''}<div class="body">
        ${first ? `<div class="who"><b>${esc(m.by)}</b><time datetime="${m.at}">${hm(m.at)}</time></div>` : ''}${m.replyTo && !m.deleted ? `<button type="button" class="quote" data-goto="${m.replyTo}">${q ? `${esc(q.by)}: ${esc(short(q))}` : 'Lihat pesan yang dibalas'}</button>` : ''}
        ${m.deleted ? '<div class="txt">Pesan dihapus</div>' : `${m.text ? `<div class="txt">${rich(m)}${m.edited ? ' <time>(diedit)</time>' : ''}</div>` : ''}${m.file ? (isPic(m.file) ? `<button type="button" class="pic" data-file="${m.id}" aria-label="Buka ${esc(m.file.name)}"><img data-pic="${m.id}" alt="${esc(m.file.name)}"></button>` : fileCard(m)) : ''}`}
        ${seen.length ? `<div class="seen" title="${esc(seen.join(', '))}">Dibaca ${esc(seen.length > 3 ? `${seen.length} orang` : seen.join(', '))}</div>` : ''}</div>${acts}</article>`;
    }).join('')}`;
    if (!list.length) l.innerHTML = `<div class="empty"><h2>Belum ada pesan</h2><p>${canWrite() ? 'Tulis pesan pertama atau kirim file di sini.' : 'Pesan baru akan muncul di sini.'}</p></div>`;
    else if (drawList.last !== html || !l.children.length) l.innerHTML = html;
    drawList.last = html;
    loadPics(l);
    l.scrollTop = stay ? l.scrollHeight : top;
    $('#down').hidden = atEnd();
  }
  // picture links last an hour; they are asked for only when the picture is on screen
  const seePic = new IntersectionObserver((list) => list.filter((x) => x.isIntersecting).forEach(async ({ target }) => {
    seePic.unobserve(target);
    const id = Number(target.dataset.pic);
    try {
      let p = pics.get(id);
      if (!p || Date.now() - p.at > 3000000) { p = { url: (await api({ a: 'file', id })).url, at: Date.now() }; pics.set(id, p); }
      showPic(target, p.url);
    } catch { target.alt = 'Gambar tidak bisa dimuat'; }
  }));
  function showPic(img, url) { const end = atEnd(); img.onload = () => { if (end && img.isConnected) { const l = $('#list'); l.scrollTop = l.scrollHeight; } }; img.src = url; }
  const loadPics = (l) => { $$('[data-pic]:not([src])', l).forEach((i) => { const p = pics.get(Number(i.dataset.pic)); if (p && Date.now() - p.at < 3000000) showPic(i, p.url); else seePic.observe(i); }); };

  function drawPin() {
    const el = $('#pin'); if (!el) return;
    el.hidden = !pinned;
    const r = get(room);
    el.innerHTML = pinned ? `<button type="button" data-goto="${pinned.id}"><b>Disematkan:</b> ${esc(short(pinned))}</button>${canWrite() && (r.manage || r.kind === 'dm') ? '<button type="button" class="btn sm" data-unpin>Lepas</button>' : ''}` : '';
  }
  const headText = (r) => (r.kind === 'dm' ? (r.members.length > 2 ? `Grup, ${r.members.length} orang` : roles(person(r.members.find((x) => x !== S.me.id)) || { roles: [] })) : `${r.kind === 'public' ? 'Publik' : r.kind === 'private' ? 'Privat' : 'Divisi'}, ${r.people.length} orang${r.about ? ` · ${r.about}` : ''}`);
  function drawChat() {
    const r = get(room), c = $('#chat');
    if (!r) { c.innerHTML = '<div class="empty"><h2>Pilih topik</h2><p>Topik dan chat pribadi ada di sebelah kiri.</p></div>'; return; }
    drawList.last = '';
    c.innerHTML = `<header class="top"><button class="ib back" type="button" id="back" aria-label="Kembali">${svg(IC.back)}</button><div><h1>${esc(title(r))}</h1><p>${esc(headText(r))}</p></div><button class="ib${infoOpen ? ' on' : ''}" type="button" id="infoBtn" title="Anggota dan file" aria-label="Anggota dan file">${svg(IC.info)}</button></header>
      <div class="pin" id="pin" hidden></div><div class="list" id="list" aria-live="polite"><div class="empty">Memuat…</div></div><button type="button" class="btn sm down" id="down" hidden>Ke pesan terbaru</button>
      ${canWrite() ? `<form class="write" id="write"><div class="menu" id="menu" hidden></div><div class="box"><div id="ctx"></div><div id="atts" class="atts"></div><textarea id="text" rows="1" maxlength="8000" placeholder="Tulis pesan ke ${esc(title(r))}" aria-label="Pesan"></textarea>
        <div class="row"><label class="ib" title="Lampirkan file" style="cursor:pointer">${svg(IC.clip)}<input type="file" id="file" multiple hidden aria-label="Lampirkan file"></label><span class="muted" id="up" style="font-size:12.5px" role="status"></span><button class="btn primary sm" id="send">Kirim</button></div></div></form>` : '<p class="muted" style="padding:14px 18px;border-top:1px solid var(--line)">Akun ini hanya bisa melihat.</p>'}`;
    $('#back').onclick = () => { keepDraft(); gen++; room = ''; history.replaceState(null, '', location.pathname); $('#app').classList.remove('open'); closeInfo(); drawRooms(); drawChat(); };
    $('#infoBtn').onclick = () => { infoOpen = !infoOpen; if (infoOpen) drawInfo(); else closeInfo(); $('#infoBtn').classList.toggle('on', infoOpen); };
    $('#down').onclick = () => { const l = $('#list'); l.scrollTop = l.scrollHeight; };
    $('#list').addEventListener('scroll', () => { $('#down').hidden = atEnd(); markRead(); });
    if (canWrite()) writer();
  }
  $('#chat').addEventListener('click', (e) => tryDo(async () => {
    const f = e.target.closest('[data-file]'), go = e.target.closest('[data-goto]'), act = e.target.closest('[data-act]'), art = e.target.closest('.msg');
    if (e.target.closest('[data-older]')) { await older(); return; }
    if (e.target.closest('[data-unpin]')) { await pin(null); return; }
    if (f) { await openFile(Number(f.dataset.file)); return; }
    if (go) { await goTo(Number(go.dataset.goto)); return; }
    if (!act) { $$('.msg.tap').forEach((x) => x !== art && x.classList.remove('tap')); if (art && !e.target.closest('a')) art.classList.toggle('tap'); return; }
    const m = msgs.get(Number(art.dataset.id));
    if (act.dataset.act === 'reply') { if (edit) $('#text').value = ''; reply = m; edit = null; drawCtx(); $('#text').focus(); }
    if (act.dataset.act === 'edit') { edit = m; reply = null; drawCtx(); $('#text').value = m.text; grow(); $('#text').focus(); }
    if (act.dataset.act === 'pin') await pin(pinned?.id === m.id ? null : m.id);
    if (act.dataset.act === 'delete' && await ask('Hapus pesan ini?', m.file ? 'Pesan dan filenya terhapus permanen untuk semua orang dan tidak bisa dikembalikan.' : 'Pesan terhapus permanen untuk semua orang dan tidak bisa dikembalikan.', 'Hapus')) put(await post({ a: 'delete', id: m.id }));
  }));
  async function pin(id) { const g = gen; await post({ a: 'pin', room, id }); if (g !== gen) return; pinned = id ? msgs.get(id) : null; drawPin(); drawList(); }
  // the tab opens before the request, otherwise the browser blocks it
  async function openFile(id) {
    const m = msgs.get(id) || old.get(id), show = m && (isPic(m.file) || m.file.type === 'application/pdf'), tab = show ? window.open('', '_blank') : null;
    try {
      const { url } = await api({ a: 'file', id });
      if (tab) { tab.opener = null; tab.location.replace(new URL(url, location.href).href); } else { const a = document.createElement('a'); a.href = url; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove(); }
    } catch (e) { tab?.close(); throw e; }
  }
  function put(m) { if (m.room !== room) return; if (m.deleted) drop([m.id]); else msgs.set(m.id, m); drawList(); }
  // messages that no longer exist leave no trace on the page either
  function drop(ids) {
    ids.forEach((id) => {
      msgs.delete(id); old.delete(id); pics.delete(id);
      msgs.forEach((m) => { if (m.replyTo === id) m.replyTo = null; });
      if (pinned?.id === id) { pinned = null; drawPin(); }
      if (reply?.id === id) { reply = null; drawCtx(); }
      if (edit?.id === id) { edit = null; $('#text').value = ''; drawCtx(); grow(); }
    });
    if (ids.length && infoOpen) drawInfo();
  }

  // ---------- writing ----------
  const grow = () => { const t = $('#text'); t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; };
  const keepDraft = () => { const t = $('#text'); if (t && room && !edit) { if (t.value.trim()) drafts.set(room, t.value); else drafts.delete(room); } };
  function drawCtx() {
    const x = edit || reply;
    $('#ctx').innerHTML = x ? `<div class="ctx"><span><b>${edit ? 'Edit pesan' : `Balas ${esc(x.by)}`}:</b> ${esc(short(x))}</span><button class="ib" type="button" style="width:24px;height:24px" aria-label="Batal">${svg(IC.x)}</button></div>` : '';
    $('#send').textContent = edit ? 'Simpan' : 'Kirim';
    const b = $('#ctx button'); if (b) b.onclick = () => { if (edit) $('#text').value = ''; edit = reply = null; drawCtx(); grow(); };
  }
  const mentionable = () => [{ id: 'all', name: 'semua' }, ...get(room).people.filter((x) => x !== S.me.id).map(person).filter(Boolean)];
  const mentionsIn = (t) => mentionable().filter((p) => t.toLowerCase().includes(`@${p.name.toLowerCase()}`)).map((p) => p.id);
  function writer() {
    const t = $('#text'), menu = $('#menu');
    t.value = drafts.get(room) || ''; grow(); drawFiles();
    if (innerWidth > 760) t.focus();
    let at = -1, pickI = 0, found = [];
    const close = () => { menu.hidden = true; at = -1; };
    const draw = () => { menu.innerHTML = found.map((p, i) => `<button type="button" data-i="${i}" class="${i === pickI ? 'on' : ''}">@${esc(p.name)}</button>`).join(''); };
    const choose = (i) => { const p = found[i], end = t.selectionStart; t.setRangeText(`@${p.name} `, at, end, 'end'); close(); t.focus(); grow(); };
    const look = () => {
      const m = t.value.slice(0, t.selectionStart).match(/(^|\s)@([^@\n]{0,30})$/);
      if (!m) { close(); return; }
      found = mentionable().filter((p) => p.name.toLowerCase().startsWith(m[2].toLowerCase())).slice(0, 8);
      if (!found.length) { close(); return; }
      at = t.selectionStart - m[2].length - 1; pickI = 0; menu.hidden = false; draw();
    };
    t.addEventListener('input', () => { grow(); look(); });
    menu.addEventListener('mousedown', (e) => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); choose(Number(b.dataset.i)); } });
    t.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (!menu.hidden) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); pickI = (pickI + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length; draw(); return; }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(pickI); return; }
        if (e.key === 'Escape') { close(); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); $('#write').requestSubmit(); }
    });
    t.addEventListener('blur', close);
    t.addEventListener('paste', (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); addFiles(f); } });
    $('#file').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); });
    $('#write').addEventListener('submit', (e) => {
      e.preventDefault(); close();
      const text = t.value.trim(), g = gen, id = room, was = edit, list = was ? [] : [...(files.get(id) || [])];
      if (sending || (!text && !list.length && !(was && was.file))) return;
      const say = (x) => { if (g === gen && $('#up')) $('#up').textContent = x; };
      sending = true; $('#send').disabled = true;
      tryDo(async () => {
        const to = reply?.id, asked = mentionsIn(text);
        // one message holds one file: the text goes with the first, more files follow as their own messages
        for (let i = 0; i < Math.max(1, list.length); i++) {
          const f = list[i], first = i === 0;
          if (f) say(list.length > 1 ? `Mengirim ${i + 1} dari ${list.length}…` : 'Mengirim…');
          const file = f && await upload(id, f);
          const m = await post(was ? { a: 'edit', id: was.id, text, mentions: asked } : { a: 'send', room: id, text: first ? text : '', file, replyTo: first ? to : undefined, mentions: first ? asked : [] });
          if (f) unfile(id, f);
          if (first && !was) drafts.delete(id);
          if (g !== gen) continue;
          // what was typed while sending stays
          if (first) { if (t.value.trim() === text) t.value = ''; edit = reply = null; drawCtx(); grow(); }
          put(m); if (!was) $('#list').scrollTop = $('#list').scrollHeight;
        }
      }).finally(() => { sending = false; say(''); if ($('#send')) $('#send').disabled = false; });
    });
  }
  // files wait in the message box until Kirim, per room
  const files = new Map();
  function addFiles(list) {
    if (!list.length || !canWrite() || !room) return;
    const big = list.filter((f) => f.size > S.maxFile), ok = list.filter((f) => f.size && f.size <= S.maxFile);
    if (big.length) tryDo(async () => { throw new Error(`${big[0].name}: file maksimal ${size(S.maxFile)}`); });
    if (edit) { edit = null; $('#text').value = drafts.get(room) || ''; drawCtx(); grow(); }
    files.set(room, [...(files.get(room) || []), ...ok]); drawFiles(); $('#text').focus();
  }
  function unfile(id, f) { const l = (files.get(id) || []).filter((x) => x !== f); if (l.length) files.set(id, l); else files.delete(id); if (room === id) drawFiles(); }
  function drawFiles() {
    const el = $('#atts'); if (!el) return;
    $$('img', el).forEach((i) => URL.revokeObjectURL(i.src));
    el.innerHTML = '';
    (files.get(room) || []).forEach((f) => {
      const x = document.createElement('div'), id = room; x.className = 'att';
      x.innerHTML = `${/^image\/(png|jpe?g|webp|gif|avif)$/.test(f.type) ? '<img alt="">' : `<i>${esc((f.name.match(/\.(\w{1,4})$/)?.[1] || 'file').toUpperCase())}</i>`}<span><b>${esc(f.name)}</b><small>${size(f.size)}</small></span><button type="button" class="ib" aria-label="Batal kirim ${esc(f.name)}" title="Batal kirim">${svg(IC.x)}</button>`;
      if ($('img', x)) $('img', x).src = URL.createObjectURL(f);
      $('button', x).onclick = () => { if (!sending) unfile(id, f); };
      el.append(x);
    });
  }
  async function upload(id, f) {
    const type = f.type || 'application/octet-stream', to = await post({ a: 'upload', room: id, type, size: f.size });
    const up = await fetch(to.uploadUrl, { method: 'PUT', headers: { 'Content-Type': type, 'x-upsert': 'false' }, body: f });
    if (!up.ok) throw new Error(`${f.name} gagal diupload (${up.status})`);
    return { path: to.path, name: f.name, type };
  }
  const C = $('#chat');
  C.addEventListener('dragover', (e) => { if (room && S && canWrite() && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); C.classList.add('drop'); } });
  C.addEventListener('dragleave', (e) => { if (!C.contains(e.relatedTarget)) C.classList.remove('drop'); });
  C.addEventListener('drop', (e) => { if (!C.classList.contains('drop')) return; e.preventDefault(); C.classList.remove('drop'); addFiles([...e.dataTransfer.files]); });

  // ---------- right: members and files ----------
  const closeInfo = () => { infoOpen = false; $('#info').hidden = true; $('#app').classList.remove('with-info'); $('#infoBtn')?.classList.remove('on'); };
  const personRow = (p) => `<div class="av">${window.Avatars.html(p.id, initials(p.name))}</div><span>${esc(p.name)}${p.id === S.me.id ? ' (saya)' : ''}<small>${esc(roles(p))}</small></span>`;
  async function drawInfo() {
    const r = get(room), el = $('#info'); if (!r) { closeInfo(); return; }
    $('#app').classList.add('with-info'); el.hidden = false;
    el.innerHTML = `<header><h2>${esc(title(r))}</h2><button class="ib" type="button" data-x aria-label="Tutup">${svg(IC.x)}</button></header>${r.about ? `<p class="muted">${esc(r.about)}</p>` : ''}
      ${canWrite() && (r.manage || r.canLeave) ? `<div class="btns">${r.manage ? '<button class="btn sm" type="button" data-edit>Ubah topik</button>' : ''}${r.canLeave ? '<button class="btn sm" type="button" data-leave>Keluar dari topik</button>' : ''}${r.manage && !core(r) ? '<button class="btn sm bad" type="button" data-del>Hapus topik</button>' : ''}</div>` : ''}
      <h3>File</h3><div id="files" class="muted">Memuat…</div><h3>${r.people.length} anggota</h3>${r.people.map(person).filter(Boolean).map((p) => (p.id === S.me.id || !canWrite() ? `<div class="person">${personRow(p)}</div>` : `<button class="person" type="button" data-dm="${esc(p.id)}" title="Chat pribadi">${personRow(p)}</button>`)).join('')}`;
    const g = gen;
    await tryDo(async () => {
      const list = await api({ a: 'files', room: r.id });
      if (g !== gen || !$('#files')) return;
      list.forEach((m) => old.set(m.id, m));
      $('#files').innerHTML = list.map(fileCard).join('') || 'Belum ada file.';
    });
  }
  $('#info').addEventListener('click', (e) => tryDo(async () => {
    const r = get(room), on = (s) => e.target.closest(s);
    if (on('[data-x]')) closeInfo();
    if (on('[data-file]')) await openFile(Number(on('[data-file]').dataset.file));
    if (on('[data-dm]')) await startDm([on('[data-dm]').dataset.dm]);
    if (on('[data-edit]')) roomDialog(r);
    if (on('[data-leave]')) await leave(r);
    if (on('[data-del]')) await removeRoom(r);
  }));
  // Umum and the divisions stay: daily reports are sent to them
  const core = (r) => r.id === 'umum' || r.id.startsWith('div-');
  const left = async (r) => { if (room === r.id) await gone(); else await refresh(); };
  async function leave(r) { if (await ask(`Keluar dari ${esc(title(r))}?`, 'Kamu tidak bisa membuka isinya lagi sampai diundang kembali.', 'Keluar')) { await post({ a: 'leave', room: r.id }); await left(r); } }
  async function removeRoom(r) { if (await ask(`Hapus topik ${esc(title(r))}?`, 'Semua pesan dan file di topik ini terhapus permanen untuk semua orang dan tidak bisa dikembalikan.', 'Hapus topik')) { await post({ a: 'remove', room: r.id }); await left(r); toast('Topik dihapus'); } }
  // the three dots next to a topic
  function menuAt(btn, items, pick) {
    const key = btn.dataset.menu || btn.dataset.fmenu, sel = btn.dataset.menu ? 'data-menu' : 'data-fmenu', was = $('.pop'); if (was) { was.remove(); if (was.dataset.for === key) return; }
    const el = document.createElement('div'), at = btn.getBoundingClientRect();
    el.className = 'pop'; el.dataset.for = key; el.setAttribute('role', 'menu');
    el.innerHTML = items.filter(Boolean).map(([k, t, bad]) => `<button type="button" role="menuitem" data-k="${k}"${bad ? ' class="bad"' : ''}>${t}</button>`).join('');
    document.body.append(el);
    el.style.left = `${Math.max(8, Math.min(at.right - el.offsetWidth, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${at.bottom + el.offsetHeight + 8 > innerHeight ? Math.max(8, at.top - el.offsetHeight - 4) : at.bottom + 4}px`;
    $('button', el).focus();
    const close = () => { el.remove(); document.removeEventListener('pointerdown', out, true); $(`[${sel}="${CSS.escape(key)}"]`)?.focus(); };
    const out = (e) => { if (!el.isConnected) document.removeEventListener('pointerdown', out, true); else if (!el.contains(e.target) && !e.target.closest('.dots')) close(); };
    document.addEventListener('pointerdown', out, true);
    el.addEventListener('keydown', (e) => {
      const list = $$('button', el), i = list.indexOf(document.activeElement);
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus(); }
    });
    el.addEventListener('click', (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (k) { close(); pick(k); } });
  }
  function roomMenu(id, btn) {
    const r = get(id);
    menuAt(btn, [r.manage && ['name', 'Ubah nama'], r.manage && ['about', 'Ubah keterangan'], r.manage && r.kind !== 'public' && ['members', 'Atur anggota'], r.manage && S.folders.length && ['folder', 'Pindah folder'], r.canLeave && ['leave', 'Keluar dari topik'], r.manage && !core(r) && ['remove', 'Hapus topik', true]], (k) => {
      const now = get(id); if (!now) return;
      if (k === 'leave') tryDo(() => leave(now)); else if (k === 'remove') tryDo(() => removeRoom(now));
      else { const d = roomDialog(now), f = k === 'members' ? $('.people input', d) : $(`[name=${k}]`, d); f?.focus(); f?.select?.(); }
    });
  }
  function folderMenu(id, btn) {
    menuAt(btn, [['room', 'Buat topik di sini'], ['name', 'Ubah nama'], ['remove', 'Hapus folder', true]], (k) => {
      const f = S.folders.find((x) => x.id === id); if (!f) return;
      if (k === 'room') roomDialog(null, id); else if (k === 'name') folderDialog(f);
      else tryDo(async () => { if (await ask(`Hapus folder ${esc(f.name)}?`, 'Topik di dalamnya tidak ikut terhapus, tapi pindah ke bagian Tanpa folder.', 'Hapus folder')) { await post({ a: 'unfolder', id }); await refresh(); } });
    });
  }
  const folderDialog = (f) => dialog(`<h2>${f ? 'Ubah nama folder' : 'Buat folder'}</h2><label>Nama folder<input name="name" maxlength="60" required value="${esc(f ? f.name : '')}"></label><p class="muted">Folder diurutkan menurut nama, jadi awali dengan angka untuk mengatur urutannya.</p>${foot(f ? 'Simpan' : 'Buat folder')}`, async (d) => { await post({ a: 'folder', id: f?.id, name: $('[name=name]', d).value }); await refresh(); });
  async function gone() { closeInfo(); gen++; room = ''; $('#app').classList.remove('open'); await refresh(); drawChat(); }
  async function refresh() { const b = await api({ a: 'boot' }); if (!S) return; S.rooms = b.rooms; S.people = b.people; S.folders = b.folders; drawRooms(); }

  // ---------- dialogs ----------
  function dialog(html, onOk) {
    const d = document.createElement('dialog'), back = document.activeElement;
    d.innerHTML = `<form>${html}</form>`;
    document.body.append(d); d.showModal();
    d.addEventListener('close', () => { d.remove(); back?.focus?.(); });
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-no]')) d.close(); });
    $('form', d).addEventListener('submit', async (e) => {
      e.preventDefault(); const b = $('.primary', d); b.disabled = true;
      try { await onOk(d); d.close(); } catch (err) { toast(err.message, true); $('.err', d).textContent = err.message; b.disabled = false; }
    });
    return d;
  }
  const foot = (ok) => `<div class="err" role="alert"></div><div class="foot"><button class="btn" type="button" data-no>Batal</button><button class="btn primary">${ok}</button></div>`;
  const ask = (h, p, ok) => new Promise((done) => { let yes = false; dialog(`<h2>${h}</h2><p class="muted">${p}</p>${foot(ok)}`, async () => { yes = true; }).addEventListener('close', () => done(yes)); });
  const pickList = (sel = []) => `<div class="people">${S.people.filter((p) => p.id !== S.me.id).map((p) => `<label class="person">${personRow(p)}<input type="checkbox" value="${esc(p.id)}"${sel.includes(p.id) ? ' checked' : ''}></label>`).join('') || '<p class="muted" style="padding:8px">Belum ada user lain. Tambah di dashboard, menu Pengguna & akses.</p>'}</div>`;
  const picked = (d) => $$('.people input:checked', d).map((x) => x.value);
  function roomDialog(r, folder = '') {
    if (r?.id) folder = r.folder;
    const ed = !!(r && r.id);
    const d = dialog(`<h2>${ed ? 'Ubah topik' : 'Buat topik'}</h2><label>Nama topik<input name="name" maxlength="60" required value="${esc(ed ? r.name : '')}"></label><label>Keterangan<input name="about" maxlength="200" value="${esc(ed ? r.about : '')}"></label>
      ${S.folders.length ? `<label>Folder<select name="folder"><option value="">Tanpa folder</option>${folders().map((x) => `<option value="${esc(x.id)}"${x.id === folder ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}
      ${ed ? '' : '<label>Jenis<select name="kind"><option value="public">Publik, semua tim bisa melihat</option><option value="private">Privat, hanya yang diundang</option></select></label>'}
      <div data-mem${(ed ? r.kind : 'public') === 'public' ? ' hidden' : ''}><p style="font-weight:600;font-size:13px;margin-bottom:5px">${ed && r.kind === 'division' ? 'Anggota tambahan di luar divisi' : 'Anggota'}</p>${pickList(ed ? r.members : [])}</div>${foot(ed ? 'Simpan' : 'Buat topik')}`, async (x) => {
      const f = $('form', x).elements, { id } = await post({ a: 'room', id: ed ? r.id : undefined, name: f.name.value, about: f.about.value, folder: f.folder?.value, kind: f.kind?.value, members: picked(x) });
      await refresh(); if (ed) { if (room === id) { const h = $('.top h1'), n = get(id); h.textContent = title(n); $('.top p').textContent = headText(n); } if (infoOpen) drawInfo(); } else open(id);
    });
    const k = $('[name=kind]', d); if (k) k.onchange = () => { $('[data-mem]', d).hidden = k.value === 'public'; };
    return d;
  }
  async function startDm(ids) { const { id } = await post({ a: 'dm', members: ids }); await refresh(); if (innerWidth <= 1080) closeInfo(); open(id); }
  const dmDialog = () => dialog(`<h2>Mulai chat</h2><p class="muted">Pilih satu orang, atau sampai 9 orang untuk grup kecil.</p>${pickList()}${foot('Mulai chat')}`, async (d) => { const ids = picked(d); if (!ids.length) throw new Error('Pilih minimal 1 orang'); await startDm(ids); });

  // ---------- send a report of the dashboard ----------
  // The admin runs in a hidden frame and makes the report (admin-report.js), so numbers and access rights are those of the dashboard.
  // The frame is new for every pop-up: a report always uses the latest data.
  function reportKit(d) {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1; frame.src = '/admin?report=1';
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1280px;height:800px;border:0';
    document.body.append(frame); d.addEventListener('close', () => frame.remove());
    return new Promise((ok, no) => {
      const t0 = Date.now(), look = () => {
        if (!frame.isConnected) return;
        const kit = frame.contentWindow?.ReportKit;
        if (kit?.ready) ok(kit); else if (Date.now() - t0 > 60000) no(new Error('Data dashboard tidak bisa dimuat. Tutup lalu coba lagi.')); else setTimeout(look, 150);
      };
      look();
    });
  }
  const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  function reportDialog() {
    const now = ymd(new Date()), P = [['day', 'Harian'], ['week', 'Mingguan'], ['month', 'Bulanan'], ['custom', 'Custom']];
    const here = room; let kit = null, made = null, pdf = null, busy = false, turn = 0, t = 0;
    const d = dialog(`<h2>Kirim report</h2><label>Report<select name="kind" disabled><option>Memuat…</option></select></label>
      <div class="segs" role="radiogroup" aria-label="Periode">${P.map(([k, l], i) => `<label><input type="radio" name="per" value="${k}"${i ? '' : ' checked'}><span>${l}</span></label>`).join('')}</div>
      <div data-dates></div>
      <label>Kirim ke<select name="to" required><option value="" data-none hidden>Pilih topik atau orang</option>${[...folders(), { id: '', name: 'Lainnya' }].map((x) => { const l = S.rooms.filter((r) => r.folder === x.id); return l.length ? `<optgroup label="${esc(x.name)}">${l.map((r) => `<option value="${esc(r.id)}">${esc(title(r))} (${r.people.length} orang)</option>`).join('')}</optgroup>` : ''; }).join('')}</select></label>
      <label>Isi pesan<textarea name="text" maxlength="8000" disabled></textarea></label>
      <div class="ck"><label><input type="checkbox" name="pdf" checked>Lampirkan PDF</label><button class="btn sm" type="button" data-see disabled>Lihat PDF</button></div>
      <p class="muted" data-say role="status">Memuat data dashboard…</p>${foot('Kirim')}`, async () => {
      const el = f(), to = el.to.value, text = el.text.value.trim(), withPdf = el.pdf.checked;
      if (!made) throw new Error('Report belum siap');
      if (!text && !withPdf) throw new Error('Isi pesan atau lampirkan PDF');
      lock(true);
      try {
        let file;
        if (withPdf) {
          const blob = await makePdf(), type = 'application/pdf';
          if (blob.size > S.maxFile) throw new Error(`PDF lebih dari ${size(S.maxFile)}`);
          say('Mengirim PDF…');
          const up = await post({ a: 'upload', room: to, type, size: blob.size });
          const res = await fetch(up.uploadUrl, { method: 'PUT', headers: { 'Content-Type': type, 'x-upsert': 'false' }, body: blob });
          if (!res.ok) throw new Error(`PDF gagal diupload (${res.status})`);
          file = { path: up.path, name: `${made.name}.pdf`, type };
        }
        say('Mengirim pesan…');
        await post({ a: 'send', room: to, text, file });
      } finally { lock(false); say(''); }
      toast('Report terkirim'); await tryDo(refresh);
      if (S) open(to);
    });
    d.classList.add('wide');
    const f = () => $('form', d).elements, go = $('.primary', d), see = $('[data-see]', d);
    const say = (x) => { $('[data-say]', d).textContent = x; };
    const lock = (on) => { busy = on; [...f()].forEach((x) => { x.disabled = on; }); };
    const makePdf = async () => { if (!pdf) { const m = made; say('Membuat PDF…'); const b = await window.ReportPdf.make(m.html); if (m === made) pdf = b; say(''); return b; } return pdf; };
    d.addEventListener('cancel', (e) => { if (busy) e.preventDefault(); });
    d.addEventListener('click', (e) => { if (busy) e.stopImmediatePropagation(); }, true);
    go.disabled = true;

    const drawDates = () => {
      const p = f().per.value, inp = (n, l, type, v) => `<label>${l}<input type="${type}" name="${n}" value="${v}" max="${type === 'month' ? now.slice(0, 7) : now}" required></label>`;
      $('[data-dates]', d).innerHTML = p === 'custom' ? `<div class="two">${inp('a', 'Dari tanggal', 'date', `${now.slice(0, 7)}-01`)}${inp('b', 'Sampai tanggal', 'date', now)}</div>`
        : p === 'month' ? inp('b', 'Bulan', 'month', now.slice(0, 7)) : inp('b', p === 'week' ? '7 hari sampai tanggal' : 'Tanggal', 'date', now);
    };
    const dates = () => {
      const p = f().per.value, b = f().b.value; if (!b) return null;
      if (p === 'custom') return f().a.value ? [f().a.value, b] : null;
      if (p === 'day') return [b, b];
      const [y, m, x] = b.split('-').map(Number);
      if (p === 'week') return [ymd(new Date(y, m - 1, x - 6)), b];
      const end = ymd(new Date(y, m, 0)); return [`${b}-01`, end > now ? now : end];
    };
    async function build() {
      const mine = ++turn, w = dates();
      made = pdf = null; go.disabled = see.disabled = f().text.disabled = true; $('.err', d).textContent = '';
      if (!kit) return;
      const fail = (x) => { f().text.value = ''; say(''); $('.err', d).textContent = x; };
      if (!w) { fail('Pilih tanggal dulu'); return; }
      if (w[0] > w[1]) { fail('Tanggal awal harus sebelum tanggal akhir'); return; }
      if (w[1] > now) { fail('Tanggal tidak boleh lewat dari hari ini'); return; }
      say('Menyiapkan report…');
      try {
        const m = await kit.make(f().kind.value, w[0], w[1]);
        if (mine !== turn || !d.isConnected) return;
        made = m; f().text.value = m.text; say(''); go.disabled = see.disabled = f().text.disabled = false;
      } catch (e) { if (mine === turn && d.isConnected) fail(e.message); }
    }
    const later = () => { turn++; made = pdf = null; go.disabled = see.disabled = true; clearTimeout(t); t = setTimeout(build, 250); };
    const home = () => {
      const h = kit.list().find((x) => x.key === f().kind.value)?.home, none = $('[data-none]', d);
      // the combined report holds the finance numbers too, so the place to send it is always chosen by hand
      none.hidden = !!h; f().to.value = h ? [h, here, 'umum'].find((x) => get(x)) || S.rooms[0]?.id : '';
    };
    drawDates();
    $('form', d).addEventListener('change', (e) => {
      const n = e.target.name;
      if (n === 'per') drawDates();
      if (n === 'kind') home();
      if (['per', 'kind', 'a', 'b'].includes(n)) later();
    });
    see.onclick = async () => {
      const tab = window.open('', '_blank'); // opened first, otherwise the browser blocks it
      lock(true);
      try { const u = URL.createObjectURL(await makePdf()); if (tab) tab.location = u; setTimeout(() => URL.revokeObjectURL(u), 600000); } catch (e) { tab?.close(); say(''); toast(e.message, true); } finally { lock(false); }
    };
    reportKit(d).then((k) => {
      const list = k.list(), sel = f().kind;
      if (!list.length) { say(''); sel.innerHTML = '<option>Tidak ada</option>'; $('.err', d).textContent = 'Akun ini belum punya akses ke report mana pun. Minta admin mengatur aksesnya di dashboard.'; return; }
      kit = k; sel.innerHTML = list.map((x) => `<option value="${x.key}">${esc(x.name)}</option>`).join(''); sel.disabled = false;
      const mineFirst = list.find((x) => x.home === here); if (mineFirst) sel.value = mineFirst.key;
      home(); build();
    }).catch((e) => { say(''); $('.err', d).textContent = e.message; });
  }
  $('#report').addEventListener('click', reportDialog);

  // ---------- news from the server ----------
  function schedule(ms) {
    clearTimeout(timer); if (!S) return;
    const idle = Date.now() - lastTouch;
    timer = setTimeout(sync, ms ?? (document.hidden ? 30000 : away() ? 10000 : idle > 300000 ? 20000 : idle > 60000 ? 8000 : 3000));
  }
  async function sync() {
    if (busySync || !S) return;
    busySync = true; const g = gen, id = room, me = token, shown = since ? [...msgs.keys()] : [];
    try {
      const b = await api({ a: 'sync', room: since ? id : '', since: since || new Date().toISOString(), first: shown.length ? Math.min(...shown) : 0 });
      if (!S || token !== me) return;
      const before = new Map(S.rooms.map((r) => [r.id, r.lastId]));
      S.rooms = b.rooms; S.people = b.people; S.folders = b.folders;
      if (id && !get(id) && room === id) { toast('Topik ini sudah tidak bisa dibuka'); gen++; room = ''; closeInfo(); $('#app').classList.remove('open'); drawChat(); }
      if (g === gen && since && id) {
        since = b.now;
        // only messages newer than the oldest one shown: older ones come with "Pesan sebelumnya"
        const first = msgs.size ? Math.min(...msgs.keys()) : 0;
        b.messages.filter((m) => !more || m.id >= first).forEach((m) => msgs.set(m.id, m));
        // a full answer (1000) says nothing about messages older than its last one
        if (b.ids) { const alive = new Set(b.ids), from = b.ids.length < 1000 ? 0 : b.ids[b.ids.length - 1]; drop(shown.filter((x) => x >= from && !alive.has(x))); }
        const mineRead = reads.find((x) => x.user_id === S.me.id); reads = b.reads;
        if (mineRead && !reads.some((x) => x.user_id === S.me.id && x.last_id >= mineRead.last_id)) reads = [...reads.filter((x) => x.user_id !== S.me.id), mineRead];
        if (JSON.stringify(pinned) !== JSON.stringify(b.pinned)) { pinned = b.pinned; drawPin(); }
        drawList(); markRead();
      }
      drawRooms();
      if (notifyOn() && (away() || !document.hasFocus())) {
        S.rooms.filter((r) => r.unread && r.lastId > (before.get(r.id) || 0)).slice(0, 3).forEach((r) => {
          const n = new Notification(title(r), { body: `${r.lastBy}: ${r.lastText || r.lastFile}`, tag: r.id, icon: '/img/ballop-mark-dark.png' });
          n.onclick = () => { window.focus(); if (S) open(r.id); n.close(); };
        });
      }
    } catch { /* offline for a moment: the next round tries again */ } finally { busySync = false; schedule(); }
  }
  ['pointerdown', 'keydown', 'focus'].forEach((x) => addEventListener(x, () => { const was = Date.now() - lastTouch > 60000; lastTouch = Date.now(); if (was) schedule(0); }));
  document.addEventListener('visibilitychange', () => { if (!away() && S) { lastTouch = Date.now(); schedule(0); markRead(); } });

  if (token) boot().catch((e) => { if (token) { $('#login').hidden = false; $('#le').textContent = e.message; } });
  else $('#login').hidden = false;
})();
