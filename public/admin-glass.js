// BALLOP admin "glass" theme: icons, top bar (menu search, background colour, reminders) and the opening animations.
// Presentation only: no data is changed here. Loads last, so every page is rendered before it is animated.
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const LS = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

  // ---------- menu icons (24px line icons) ----------
  const P = {
    dailytask_cs: 'M4 4h16v16H4zM8 12l3 3 5-6', journal: 'M5 3h14v18H5zM9 3v18M12 8h4M12 12h4', dailytask_fin: 'M4 4h16v16H4zM8 12l3 3 5-6', onevents: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3M14 14h2', dailytask: 'M4 4h16v16H4zM8 12l3 3 5-6', dailytask_cc: 'M4 4h16v16H4zM8 12l3 3 5-6', dailytask_bd: 'M4 4h16v16H4zM8 12l3 3 5-6',
    dashboard: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', salesum: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
    online: 'M6 8h12l1 12H5zM9 8a3 3 0 0 1 6 0', income: 'M3 7h18v12H3zM3 11h18M16 15h2', sales: 'M12 5v14M5 12h14',
    cs: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v5H5a1 1 0 0 1-1-1zM20 14h-3v5h2a1 1 0 0 0 1-1z', ads: 'M4 10v4h3l8 5V5l-8 5zM18 9a4 4 0 0 1 0 6',
    adbudget: 'M12 3a9 9 0 1 0 9 9h-9zM16 3.5A9 9 0 0 1 20.500 8H16z', products: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10',
    offline: 'M4 10v10h16V10M3 10l2-6h14l2 6zM9 20v-5h6v5', consign: 'M4 8h16M4 12h16M4 16h10', stockoff: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    stock3pl: 'M3 9l9-5 9 5v11H3zM8 20v-7h8v7M8 16h8', stock: 'M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3', pickpack: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5', konten: 'M4 5h16v14H4zM10 9l5 3-5 3z',
    kol: 'M12 4l2.400 5 5.600.700-4 3.800 1 5.500-5-2.700L7 19l1-5.500-4-3.800L9.600 9z', posts: 'M5 19l1-4L16 5l3 3L9 18z', events: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
    gallery: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.010', content: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', finance: 'M4 8h14l-3-3M20 16H6l3 3',
    expenses: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', fin: 'M3 3v18h18M7 15l4-4 3 3 6-7', users: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20a6 6 0 0 1 12 0M16 4.500a3.500 3.500 0 0 1 0 6M18 14a6 6 0 0 1 3 6',
    settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    web: 'M8 16L18 6M10 6h8v8', logout: 'M14 4H5v16h9M10 12h10M17 9l3 3-3 3', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4 4',
    palette: 'M12 3a9 9 0 1 0 0 18c2 0 1.500-2 1-3s.500-2 2-2h2a4 4 0 0 0 4-4c0-5-4-9-9-9zM8 10h.010M12 7h.010M16 10h.010', spark: 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z',
    chat: 'M4 5h16v11H9l-5 4z', bell: 'M6 17V11a6 6 0 0 1 12 0v6l2 1H4zM10 21h4', live: 'M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 7a7 7 0 0 0 0 10M17 7a7 7 0 0 1 0 10', target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k] || P.content}"/></svg>`;
  $$('.nav[data-view]').forEach((b) => { $('i', b).innerHTML = svg(b.dataset.view); });
  $('a.nav i').innerHTML = svg('web');
  $('#logout i').innerHTML = svg('logout');
  $$('[data-ic]').forEach((el) => { el.insertAdjacentHTML('afterbegin', svg(el.dataset.ic)); });

  // ---------- background colour ----------
  const TINTS = ['', 'ungu', 'hijau'];
  let tint = TINTS.includes(LS.get('ballopTint')) ? LS.get('ballopTint') : '';
  const paint = () => { document.documentElement.dataset.tint = tint; };
  paint();
  $('#tintBtn').addEventListener('click', () => { tint = TINTS[(TINTS.indexOf(tint) + 1) % TINTS.length]; LS.set('ballopTint', tint); paint(); });

  // ---------- menu search (Ctrl/⌘ + K) ----------
  const box = $('#menuSearch'), pop = $('#menuPop');
  let hit = 0;
  const menus = () => $$('.nav[data-view]').filter((b) => !b.hidden).map((b) => {
    let g = b.previousElementSibling;
    while (g && !g.classList.contains('nav-group')) g = g.previousElementSibling;
    return { view: b.dataset.view, label: b.lastChild.textContent.trim(), group: g ? g.textContent.trim() : '' };
  });
  function closeSearch() { pop.hidden = true; box.setAttribute('aria-expanded', 'false'); box.removeAttribute('aria-activedescendant'); }
  function mark() {
    $$('button', pop).forEach((b, i) => { b.classList.toggle('on', i === hit); b.setAttribute('aria-selected', String(i === hit)); if (i === hit) { box.setAttribute('aria-activedescendant', b.id); b.scrollIntoView({ block: 'nearest' }); } });
  }
  function find() {
    const q = box.value.trim().toLowerCase();
    const list = menus().filter((m) => `${m.label} ${m.group}`.toLowerCase().includes(q));
    hit = 0;
    pop.innerHTML = list.map((m, i) => `<button type="button" role="option" tabindex="-1" id="mf${i}" data-open="${m.view}"><span class="gx">${svg(m.view)}</span>${m.label.replace(/&/g, '&amp;')}<small>${m.group}</small></button>`).join('') || '<p>Menu tidak ditemukan.</p>';
    pop.hidden = false;
    box.setAttribute('aria-expanded', 'true');
    mark();
  }
  const open = (view) => { closeSearch(); $('#bellPop').hidden = true; $('#bellBtn').setAttribute('aria-expanded', 'false'); box.value = ''; box.blur(); window.A.showView(view); };
  box.addEventListener('focus', find);
  box.addEventListener('input', find);
  box.addEventListener('keydown', (e) => {
    const all = $$('button', pop);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (all.length) { hit = (hit + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length; mark(); } }
    if (e.key === 'Enter' && all[hit]) { e.preventDefault(); open(all[hit].dataset.open); }
    if (e.key === 'Escape') { closeSearch(); box.blur(); }
  });
  box.addEventListener('blur', () => setTimeout(closeSearch, 150));
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !$('#app').hidden && box.offsetParent) { e.preventDefault(); box.focus(); box.select(); }
    if (e.key === 'Escape') { if (!$('#bellPop').hidden) { closeBell(); $('#bellBtn').focus(); } document.body.classList.remove('side-open'); }
  });

  // ---------- reminders + monthly target (numbers come from admin-biz.js) ----------
  function closeBell() { $('#bellPop').hidden = true; $('#bellBtn').setAttribute('aria-expanded', 'false'); }
  $('#bellBtn').addEventListener('click', () => { const p = $('#bellPop'); p.hidden = !p.hidden; $('#bellBtn').setAttribute('aria-expanded', String(!p.hidden)); });
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-open]');
    if (go) { open(go.dataset.open); return; }
    if (!e.target.closest('#bellPop, #bellBtn')) closeBell();
    // a tap on the dark area beside the phone menu closes it
    if (document.body.classList.contains('side-open') && !e.target.closest('.side, #sideOpen')) document.body.classList.remove('side-open');
  });
  // nothing from the previous account may stay on screen
  function clearStatus() {
    $('#bellBtn .n').hidden = true;
    $('#bellBtn').setAttribute('aria-label', 'Pengingat');
    $('#bellPop').innerHTML = '<p>Pengingat muncul setelah Ringkasan dibuka.</p>';
    $('#plan').hidden = true;
    closeBell();
  }
  $('#logout').addEventListener('click', clearStatus);
  document.addEventListener('admin:status', ({ detail: s }) => {
    if (!window.A.can('dashboard')) return;
    const items = s.todo.filter((x) => window.A.can(x.mod));
    $('#bellBtn .n').hidden = !items.length;
    $('#bellBtn .n').textContent = items.length;
    $('#bellBtn').setAttribute('aria-label', items.length ? `Pengingat, ${items.length} hal` : 'Pengingat');
    const list = $('#bellPop');
    list.innerHTML = items.length ? '' : '<p>Semua aman, tidak ada yang perlu dicek.</p>';
    items.forEach((x) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.open = x.view; b.textContent = x.text; list.append(b); });
    $('#plan').hidden = !s.target;
    $('#plan em').textContent = s.target ? `${Math.round(s.rev / s.target * 100)}%` : '';
    $('#plan b').textContent = `Target ${s.month}`;
    $('#plan u').style.width = s.target ? `${Math.min(100, s.rev / s.target * 100)}%` : '0';
  });
  document.addEventListener('admin:ready', () => {
    clearStatus();
    const name = $('#meBox b').textContent.trim();
    $('#avatar').textContent = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'B';
    if (calm.matches) return;
    $$('#sideNav > *').filter((x) => !x.hidden && !x.classList.contains('folded')).forEach((x, i) => x.style.setProperty('--d', `${i * 22}ms`));
    $('#app').classList.add('gx-boot');
    setTimeout(() => $('#app').classList.remove('gx-boot'), 1800);
  });

  // ---------- opening animation ----------
  const CARDS = '.gd-head, .bar, .toolbar, .filters-row, .sec-head, .gd-top > *, .v3-flow > .sum-card, .v3-adj, .ov-card, .kpi, .sum-card, .st-card, .st-filters, .u-card, .d-step, .cs-ch, .ls-ch, .ls-card, .ss-kpis > div, .panel, .card, .target, .item, .gal-item, .k-col, .ce-nav, .ce-section, .grid-2 > *, .grid-3 > *, .table-wrap, .list > *';
  // numbers count up: "Rp 1.234.567", "330", "25,6%", "12 · 4,5 jt". Anything that cannot be written back exactly is left alone.
  const NUM = /\d[\d.]*(?:,\d+)?/g;
  function countUp(el, wait) {
    const end = el.textContent;
    if (window.I18N?.active()) return; // translated or converted numbers are shown at once
    if (el.children.length || !/\d/.test(end) || end.includes('/')) return;
    const parts = (end.match(NUM) || []).map((s) => {
      const dec = (s.split(',')[1] || '').length, v = Number(s.replace(/\./g, '').replace(',', '.'));
      const fmt = (x) => x.toLocaleString('id-ID', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      return { v, fmt, ok: fmt(v) === s };
    });
    if (!parts.length || parts.some((p) => !p.ok)) return;
    const draw = (k) => { let i = 0; return end.replace(NUM, () => { const p = parts[i++]; return p.fmt(p.v * k); }); };
    const t0 = performance.now() + wait;
    let shown = (el.textContent = draw(0));
    // a hidden tab pauses animation frames, so the real number is also set by a timer
    const finish = () => { if (el.textContent === shown) el.textContent = end; };
    const done = setTimeout(finish, wait + 1700);
    document.addEventListener('i18n:before', finish, { once: true });
    const step = (now) => {
      if (!el.isConnected || el.textContent !== shown) { clearTimeout(done); return; } // replaced by newer data
      const k = Math.min(1, Math.max(0, (now - t0) / 1300));
      if (k >= 1) { el.textContent = end; clearTimeout(done); return; }
      shown = el.textContent = draw(1 - (1 - k) ** 4);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  // cards further down come in when they are scrolled into view
  const seen = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    seen.unobserve(e.target);
    e.target.classList.remove('gx-wait');
    e.target.classList.add('gx-show');
    setTimeout(() => e.target.classList.remove('gx-show'), 900);
  }), { rootMargin: '0px 0px -40px' });
  function settle() { seen.disconnect(); $$('.gx-wait').forEach((x) => x.classList.remove('gx-wait')); }
  const rowsIn = (root, start) => $$('table.data tbody', root).slice(0, 3).forEach((b) => [...b.rows].slice(0, 14).forEach((tr, i) => { tr.classList.add('gx-row'); tr.style.setProperty('--d', `${start + i * 35}ms`); }));
  let timer = 0;
  function play(root, start = 170) {
    if (!root || root.hidden || calm.matches || document.hidden) return;
    $$('.gx-in').forEach((x) => x.classList.remove('gx-in'));
    $$('.gx-item').forEach((x) => x.classList.remove('gx-item'));
    settle();
    const screen = innerHeight * 1.3;
    // only what is on screen, and never a card inside another animated card
    const list = $$(CARDS, root).filter((x) => x.offsetParent && x.getBoundingClientRect().top < screen && !x.parentElement.closest('.gx-item') && (x.classList.add('gx-item'), true));
    $$(CARDS, root).filter((x) => x.offsetParent && x.getBoundingClientRect().top >= screen && !x.parentElement.closest('.gx-item, .gx-wait')).forEach((x) => { x.classList.add('gx-wait'); seen.observe(x); });
    rowsIn(root, start + 350);
    list.forEach((x, i) => {
      const d = start + Math.min(i, 16) * 65;
      x.style.setProperty('--d', `${d}ms`);
      [x, ...$$('.k-value, .ov-value, .gd-ring b, .st-card b', x)].filter((n) => n.matches('.k-value, .ov-value, .gd-ring b, .st-card b')).forEach((n) => countUp(n, d));
    });
    $$('.chart', root).forEach((c) => $$('.bar', c).forEach((b) => b.style.setProperty('--d', `${start + 260 + Math.min(Number(b.dataset.i) || 0, 30) * 45}ms`)));
    $$('.gd-ring circle', root).forEach((c, i) => c.style.setProperty('--d', `${start + 260 + i * 140}ms`));
    void root.offsetWidth; // restart the animation when the same page opens again
    root.classList.add('gx-in');
    clearTimeout(timer);
    timer = setTimeout(() => { root.classList.remove('gx-in'); $$('.gx-item').forEach((x) => x.classList.remove('gx-item')); $$('.gx-row').forEach((x) => x.classList.remove('gx-row')); }, 3600);
  }
  // a tab, chip or period was clicked: the redrawn part slides in quickly. Typing and +/− buttons stay still.
  const SWITCH = '.seg button, .chip, [data-ch], [data-pr], [data-tab], [data-mon], .cal-nav button, .st-chips button, .ce-nav button, [data-csmonth]';
  let clicked = 0;
  document.addEventListener('click', (e) => { clicked = e.target.closest('.stage') && e.target.closest(SWITCH) ? performance.now() : 0; }, true);
  document.addEventListener('change', (e) => { clicked = e.target.closest('.stage') && e.target.matches('.toolbar input, .filters-row select, .st-filters select') ? performance.now() : 0; }, true);
  function soft(root) {
    if (calm.matches || document.hidden || root.hidden || root.classList.contains('gx-in')) return;
    const list = $$(CARDS, root).filter((x) => x.offsetParent && !x.matches('.bar, .toolbar, .filters-row, .st-filters, .gd-head') && !x.parentElement.closest('.gx-soft') && x.getBoundingClientRect().top < innerHeight && x.getBoundingClientRect().bottom > 0 && (x.classList.add('gx-soft'), true));
    list.forEach((x, i) => x.style.setProperty('--d', `${Math.min(i, 12) * 35}ms`));
    $$('.chart', root).forEach((ch) => { ch.classList.add('gx-grow'); $$('.bar', ch).forEach((b) => b.style.setProperty('--d', `${Math.min(Number(b.dataset.i) || 0, 30) * 18}ms`)); });
    setTimeout(() => { list.forEach((x) => x.classList.remove('gx-soft')); $$('.gx-grow', root).forEach((x) => x.classList.remove('gx-grow')); }, 1500);
  }
  // every page title gets its menu icon and group; pages redraw their header, so it is put back each time
  function dress(view) {
    const h = $('.bar h1', view), nav = $(`.nav[data-view="${view.id.slice(5)}"]`);
    if (!h || !nav || h.closest('.bar').classList.contains('pg')) return;
    let g = nav.previousElementSibling;
    while (g && !g.classList.contains('nav-group')) g = g.previousElementSibling;
    const bar = h.closest('.bar'), ic = document.createElement('span'), eye = document.createElement('small');
    bar.classList.add('pg');
    ic.className = 'pg-ic gx'; ic.setAttribute('aria-hidden', 'true'); ic.innerHTML = svg(view.id.slice(5));
    eye.className = 'pg-eye'; eye.textContent = g ? g.textContent.trim() : 'Admin';
    h.before(eye);
    bar.prepend(ic);
  }
  $$('.view').forEach((view) => {
    dress(view);
    new MutationObserver((ms) => {
      dress(view);
      if (clicked && performance.now() - clicked < 600 && ms.some((m) => m.target === view || m.addedNodes.length > 1)) { clicked = 0; soft(view); }
    }).observe(view, { childList: true });
  });
  document.addEventListener('admin:view', (e) => { if (window.Biz.loaded) play($(`#view-${e.detail}`)); });
  document.addEventListener('admin:loaded', (e) => play($(`#view-${e.detail}`), 320));
  document.addEventListener('admin:tab', () => play($('#view-dashboard .sec-body'), 40));

  window.Glass = { svg };
})();
