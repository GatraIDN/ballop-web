// Team chat (/reporting). Same accounts and roles as the admin; data in lib/chat-store.js.
//   GET  /api/chat?a=boot                         people + rooms with unread counts
//   GET  /api/chat?a=sync&room=&since=            what changed (polled by the page)
//   GET  /api/chat?a=list|files&room= [&before=]  messages / files of a room
//   GET  /api/chat?a=find&q=   ?a=file&id= [&dl=1]
//   POST /api/chat {a: send|edit|delete|pin|read|upload|dm|room|leave|archive, ...}
// Rooms: public = everyone, division = the roles in `roles` + admin + added members, private and dm = members only (admins too).
const crypto = require('crypto');

const MAX_FILE = 50 * 1024 * 1024, PAGE = 50, MAX_TEXT = 8000;
const S = (v, n) => String(v ?? '').trim().slice(0, n);
const DEFAULTS = [
  { id: 'umum', kind: 'public', name: 'Umum', about: 'Info untuk semua tim', roles: [] },
  { id: 'div-ecommerce', kind: 'division', name: 'E-Commerce', about: 'Daily report dan koordinasi e-commerce', roles: ['ecommerce'] },
  { id: 'div-cs', kind: 'division', name: 'Customer Service', about: 'Daily report dan koordinasi CS', roles: ['cs'] },
  { id: 'div-content', kind: 'division', name: 'Content Creator', about: 'Daily report dan koordinasi konten', roles: ['creative', 'marketing'] },
  { id: 'div-bd', kind: 'division', name: 'Business Development', about: 'Daily report dan koordinasi BD', roles: ['offline'] },
  { id: 'div-finance', kind: 'division', name: 'Finance', about: 'Daily report dan koordinasi finance', roles: ['finance'] },
];
const EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'application/pdf': '.pdf' };
const isAdmin = (u) => u.roles.includes('admin');
const isViewer = (u) => u.roles.includes('viewer') && !isAdmin(u);
const inRoom = (u, r) => !r.archived && (r.kind === 'public' || r.members.includes(u.id) || (r.kind === 'division' && (isAdmin(u) || r.roles.some((x) => u.roles.includes(x)))));
// who may rename, change members, archive: the maker, or an admin who can see the room. Default rooms belong to the admins.
const manages = (u, r) => r.kind !== 'dm' && inRoom(u, r) && (isAdmin(u) || r.created_by === u.id);

const fail = (code, error) => Object.assign(new Error(error), { code });
const viewMsg = (m) => ({
  id: m.id, room: m.room_id, uid: m.user_id, by: m.user_name, text: m.deleted ? '' : m.text, file: m.deleted || !m.file ? null : { name: m.file.name, type: m.file.type, size: m.file.size },
  replyTo: m.reply_to, mentions: m.mentions, edited: m.edited, deleted: m.deleted, at: m.created_at,
});

async function chatRoute({ req, res, url, user, people, db, send, readJsonBody }) {
  const byId = new Map(people.map((p) => [p.id, p]));
  let all = await db.rooms();
  if (DEFAULTS.some((d) => !all.some((r) => r.id === d.id))) { await db.addRooms(DEFAULTS.map((d) => ({ ...d, members: [], created_by: '' }))); all = await db.rooms(); }
  const mine = () => all.filter((r) => inRoom(user, r));
  const room = (id) => { const r = all.find((x) => x.id === id); if (!r || !inRoom(user, r)) throw fail(404, 'Topik tidak ditemukan'); return r; };
  const message = async (v) => { const n = Number(v), m = Number.isSafeInteger(n) && n > 0 ? await db.message(n) : null; if (!m) throw fail(404, 'Pesan tidak ditemukan'); room(m.room_id); return m; };
  const viewRoom = (r) => ({ id: r.id, kind: r.kind, name: r.name, about: r.about, pinned: r.pinned, manage: manages(user, r), canLeave: r.kind === 'private', members: r.members, people: people.filter((p) => inRoom(p, r)).map((p) => p.id) });
  const rooms = async () => {
    const list = mine(), state = new Map((list.length ? await db.state(user.id, list.map((r) => r.id)) : []).map((s) => [s.room_id, s]));
    return list.map((r) => { const s = state.get(r.id) || {}; return { ...viewRoom(r), lastId: s.last_id || 0, lastAt: s.last_at || null, lastBy: s.last_by || '', lastText: s.last_text || '', lastFile: s.last_file || '', unread: Number(s.unread) || 0, mentions: Number(s.mentions) || 0 }; });
  };
  const pinnedOf = async (r) => { const m = r.pinned ? await db.message(r.pinned) : null; return m && !m.deleted ? viewMsg(m) : null; };

  if (req.method === 'GET') {
    const q = url.searchParams, a = q.get('a');
    // 10 seconds of overlap: servers' clocks differ a little, the page ignores what it already has
    const now = new Date(Date.now() - 10000).toISOString();
    if (a === 'boot') return send(res, 200, { me: user, readOnly: isViewer(user), maxFile: MAX_FILE, people, rooms: await rooms(), now });
    if (a === 'sync') {
      const r = q.get('room') ? all.find((x) => x.id === q.get('room') && inRoom(user, x)) : null, since = q.get('since') || '';
      if (!Number.isFinite(Date.parse(since))) throw fail(400, 'Waktu tidak benar');
      const [list, msgs, reads, pinned] = await Promise.all([rooms(), r ? db.changed(r.id, new Date(since).toISOString()) : [], r ? db.reads(r.id) : [], r ? pinnedOf(r) : null]);
      return send(res, 200, { now, people, rooms: list, messages: msgs.map(viewMsg), reads, pinned });
    }
    if (a === 'list') {
      const r = room(q.get('room')), before = Number(q.get('before')) || 0;
      if (!Number.isSafeInteger(before) || before < 0) throw fail(400, 'Posisi tidak benar');
      const [rows, reads, pinned] = await Promise.all([db.list(r.id, before, PAGE + 1), db.reads(r.id), pinnedOf(r)]);
      const more = rows.length > PAGE, msgs = more ? rows.slice(1) : rows;
      return send(res, 200, { messages: msgs.map(viewMsg), more, reads, pinned, now });
    }
    if (a === 'files') return send(res, 200, (await db.files(room(q.get('room')).id)).map(viewMsg));
    if (a === 'find') {
      const s = S(q.get('q'), 80), ids = mine().map((r) => r.id);
      return send(res, 200, s.length > 1 && ids.length ? (await db.find(ids, s)).map(viewMsg) : []);
    }
    if (a === 'file') {
      const m = await message(q.get('id'));
      if (m.deleted || !m.file) throw fail(404, 'File sudah dihapus');
      // only pictures and PDFs open in the browser, everything else is always a download
      return send(res, 200, { url: await db.link(m.file.path, q.get('dl') === '1' || !EXT[m.file.type] ? m.file.name : '') });
    }
    throw fail(404, 'Not found');
  }
  if (req.method !== 'POST') throw fail(405, 'Method not allowed');

  const b = (await readJsonBody(req, 64 * 1024)) || {};
  if (b.a === 'read') {
    const r = room(b.room), id = Number(b.id);
    if (!Number.isSafeInteger(id) || id < 1) throw fail(400, 'Pesan tidak benar');
    const m = await db.message(id); // never past a message that really is in this room
    if (!m || m.room_id !== r.id) throw fail(400, 'Pesan tidak benar');
    const old = (await db.reads(r.id)).find((x) => x.user_id === user.id);
    if (!old || old.last_id < id) await db.setRead(r.id, user.id, id);
    return send(res, 200, { ok: true });
  }
  if (isViewer(user)) throw fail(403, 'Akun ini hanya bisa melihat');

  const mentions = (list, r) => [...new Set(Array.isArray(list) ? list : [])].filter((x) => x === 'all' || (byId.has(x) && inRoom(byId.get(x), r))).slice(0, 50);
  const members = (list) => [...new Set((Array.isArray(list) ? list : []).filter((x) => byId.has(x)))].slice(0, 200);

  if (b.a === 'send') {
    const r = room(b.room), text = S(b.text, MAX_TEXT);
    let file = null;
    if (b.file) {
      const p = String(b.file.path || ''), type = EXT[b.file.type] ? b.file.type : 'application/octet-stream';
      if (!p.startsWith(`${r.id}/${user.id}/`) || !/^[\w-]+\/[\w-]+\/[\w-]+(\.\w{1,5})?$/.test(p)) throw fail(400, 'File tidak benar');
      const size = await db.size(p);
      if (!size) throw fail(400, 'File belum selesai diupload');
      file = { path: p, name: S(b.file.name, 160).replace(/[\\/\x00-\x1f"<>|:*?]/g, ' ') || 'file', type, size };
    }
    if (!text && !file) throw fail(400, 'Pesan masih kosong');
    let reply = null;
    if (b.replyTo) { const m = await message(b.replyTo); if (m.room_id !== r.id) throw fail(400, 'Balasan beda topik'); reply = m.id; }
    const m = await db.add({ room_id: r.id, user_id: user.id, user_name: S(user.name || user.username, 60), text, file, reply_to: reply, mentions: mentions(b.mentions, r) });
    await db.setRead(r.id, user.id, m.id);
    return send(res, 200, viewMsg(m));
  }
  if (b.a === 'edit') {
    const m = await message(b.id), text = S(b.text, MAX_TEXT);
    if (m.user_id !== user.id || m.deleted) throw fail(403, 'Hanya bisa mengedit pesan sendiri');
    if (!text && !m.file) throw fail(400, 'Pesan masih kosong');
    return send(res, 200, viewMsg(await db.set(m.id, { text, edited: true, mentions: mentions(b.mentions, room(m.room_id)) })));
  }
  if (b.a === 'delete') {
    const m = await message(b.id);
    if (m.user_id !== user.id && !manages(user, room(m.room_id))) throw fail(403, 'Tidak bisa menghapus pesan orang lain');
    const out = await db.set(m.id, { text: '', file: null, mentions: [], deleted: true });
    if (m.file) await db.remove(m.file.path);
    return send(res, 200, viewMsg(out));
  }
  if (b.a === 'pin') {
    const r = room(b.room);
    if (r.kind !== 'dm' && !manages(user, r)) throw fail(403, 'Hanya admin topik yang bisa menyematkan');
    let id = null;
    if (b.id) { const m = await message(b.id); if (m.room_id !== r.id || m.deleted) throw fail(400, 'Pesan tidak benar'); id = m.id; }
    await db.setRoom(r.id, { pinned: id });
    return send(res, 200, { ok: true });
  }
  if (b.a === 'upload') {
    const r = room(b.room), size = Number(b.size);
    if (!(size > 0)) throw fail(400, 'File kosong');
    if (size > MAX_FILE) throw fail(413, 'File maksimal 50 MB');
    const p = `${r.id}/${user.id}/${crypto.randomUUID()}${EXT[b.type] || ''}`;
    return send(res, 200, { path: p, uploadUrl: await db.uploadUrl(p) });
  }
  if (b.a === 'dm') {
    const ids = [...new Set([user.id, ...members(b.members)])].sort();
    if (ids.length < 2 || ids.length > 10) throw fail(400, 'Pilih 1 sampai 9 orang');
    const id = `dm-${crypto.createHash('sha256').update(ids.join('\n')).digest('hex').slice(0, 32)}`; // same people = same chat
    await db.addRooms([{ id, kind: 'dm', name: '', about: '', roles: [], members: ids, created_by: user.id }]);
    return send(res, 200, { id });
  }
  if (b.a === 'room') {
    const name = S(b.name, 60), about = S(b.about, 200);
    if (!name) throw fail(400, 'Nama topik masih kosong');
    if (b.id) {
      const r = room(b.id);
      if (!manages(user, r)) throw fail(403, 'Hanya admin topik yang bisa mengubah');
      const list = members(b.members);
      if (r.kind === 'private' && !list.includes(user.id)) list.push(user.id);
      await db.setRoom(r.id, { name, about, ...(r.kind === 'public' ? {} : { members: list }) });
      return send(res, 200, { id: r.id });
    }
    const id = `t-${crypto.randomUUID()}`, kind = b.kind === 'private' ? 'private' : 'public';
    await db.addRooms([{ id, kind, name, about, roles: [], members: [...new Set([user.id, ...(kind === 'private' ? members(b.members) : [])])], created_by: user.id }]);
    return send(res, 200, { id });
  }
  if (b.a === 'leave') {
    const r = room(b.room);
    if (r.kind !== 'private') throw fail(400, 'Hanya topik privat yang bisa ditinggalkan');
    const rest = r.members.filter((x) => x !== user.id);
    // the topic always keeps someone who can manage it
    await db.setRoom(r.id, { members: rest, ...(rest.length ? {} : { archived: true }), ...(r.created_by === user.id && rest.length ? { created_by: rest[0] } : {}) });
    return send(res, 200, { ok: true });
  }
  if (b.a === 'archive') {
    const r = room(b.room);
    if (!manages(user, r) || DEFAULTS.some((d) => d.id === r.id)) throw fail(403, 'Topik ini tidak bisa diarsipkan');
    await db.setRoom(r.id, { archived: true });
    return send(res, 200, { ok: true });
  }
  throw fail(404, 'Not found');
}

module.exports = { chatRoute, MAX_FILE };
