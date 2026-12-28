// Team chat (/reporting). Same accounts and roles as the admin; data in lib/chat-store.js.
//   GET  /api/chat?a=boot                         people + rooms with unread counts
//   GET  /api/chat?a=sync&room=&since=            what changed (polled by the page)
//   GET  /api/chat?a=list|files&room= [&before=]  messages / files of a room
//   GET  /api/chat?a=find&q=   ?a=file&id= [&dl=1]
//   POST /api/chat {a: send|edit|delete|pin|read|upload|dm|room|leave|remove|folder|unfolder|move, ...}
// Rooms: public = everyone, division = the roles in `roles` + admin + added members, private and dm = members only (admins too).
const crypto = require('crypto');
const { first: firstFolders } = require('./chat-folders');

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
// who may rename, change members, delete: the maker, or an admin who can see the room. Default rooms belong to the admins.
const manages = (u, r) => r.kind !== 'dm' && inRoom(u, r) && (isAdmin(u) || r.created_by === u.id);

const fail = (code, error) => Object.assign(new Error(error), { code });
// the built-in admin was called "Owner" before; messages keep the name they were sent with
const sender = (n) => (n === 'Owner' ? 'Admin' : n);
const viewMsg = (m) => ({
  id: m.id, room: m.room_id, uid: m.user_id, by: sender(m.user_name), text: m.deleted ? '' : m.text, file: m.deleted || !m.file ? null : { name: m.file.name, type: m.file.type, size: m.file.size },
  replyTo: m.reply_to, mentions: m.mentions, edited: m.edited, deleted: m.deleted, at: m.created_at,
});

async function chatRoute({ req, res, url, user, people, db, kv, send, readJsonBody }) {
  const byId = new Map(people.map((p) => [p.id, p]));
  let [all, tree] = await Promise.all([db.rooms(), kv.get('chat_folders', null)]);
  if (DEFAULTS.some((d) => !all.some((r) => r.id === d.id))) { await db.addRooms(DEFAULTS.map((d) => ({ ...d, members: [], created_by: '' }))); all = await db.rooms(); }
  if (!tree) {
    const f = firstFolders();
    await db.addRooms(f.topics); await kv.set('chat_folders', f.doc);
    tree = f.doc; all = await db.rooms();
  }
  const folderOf = (id) => { const f = Object.hasOwn(tree.rooms, id) ? tree.rooms[id] : ''; return tree.folders.some((x) => x.id === f) ? f : ''; };
  const place = async (id, folder) => { // read again first: someone else may have changed the list
    const doc = (await kv.get('chat_folders', null)) || tree;
    if (folder && !doc.folders.some((x) => x.id === folder)) throw fail(400, 'Folder tidak ditemukan');
    if ((doc.rooms[id] || '') === folder) return;
    if (folder) doc.rooms[id] = folder; else delete doc.rooms[id];
    await kv.set('chat_folders', doc);
  };
  const mine = () => all.filter((r) => inRoom(user, r));
  const room = (id) => { const r = all.find((x) => x.id === id); if (!r || !inRoom(user, r)) throw fail(404, 'Topik tidak ditemukan'); return r; };
  const message = async (v) => { const n = Number(v), m = Number.isSafeInteger(n) && n > 0 ? await db.message(n) : null; if (!m) throw fail(404, 'Pesan tidak ditemukan'); room(m.room_id); return m; };
  const viewRoom = (r) => ({ id: r.id, folder: folderOf(r.id), kind: r.kind, name: r.name, about: r.about, pinned: r.pinned, manage: manages(user, r), canLeave: r.kind === 'private', members: r.members, people: people.filter((p) => inRoom(p, r)).map((p) => p.id) });
  const rooms = async () => {
    const list = mine(), state = new Map((list.length ? await db.state(user.id, list.map((r) => r.id)) : []).map((s) => [s.room_id, s]));
    return list.map((r) => { const s = state.get(r.id) || {}; return { ...viewRoom(r), lastId: s.last_id || 0, lastAt: s.last_at || null, lastBy: sender(s.last_by || ''), lastText: s.last_text || '', lastFile: s.last_file || '', unread: Number(s.unread) || 0, mentions: Number(s.mentions) || 0 }; });
  };
  const pinnedOf = async (r) => { const m = r.pinned ? await db.message(r.pinned) : null; return m && !m.deleted ? viewMsg(m) : null; };

  if (req.method === 'GET') {
    const q = url.searchParams, a = q.get('a');
    // 10 seconds of overlap: servers' clocks differ a little, the page ignores what it already has
    const now = new Date(Date.now() - 10000).toISOString();
    if (a === 'boot') return send(res, 200, { me: user, readOnly: isViewer(user), maxFile: MAX_FILE, folders: tree.folders, people, rooms: await rooms(), now });
    if (a === 'sync') {
      const r = q.get('room') ? all.find((x) => x.id === q.get('room') && inRoom(user, x)) : null, since = q.get('since') || '', first = Number(q.get('first')) || 0;
      if (!Number.isFinite(Date.parse(since))) throw fail(400, 'Waktu tidak benar');
      // ids: the messages that still exist from the oldest one on screen, so the page can drop deleted ones
      const [list, msgs, reads, pinned, ids] = await Promise.all([rooms(), r ? db.changed(r.id, new Date(since).toISOString()) : [], r ? db.reads(r.id) : [], r ? pinnedOf(r) : null, r && Number.isSafeInteger(first) && first > 0 ? db.ids(r.id, first) : null]);
      return send(res, 200, { now, folders: tree.folders, people, rooms: list, messages: msgs.map(viewMsg), reads, pinned, ids });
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
    // gone for good: file, pin and the row itself. The file goes first, so a failure never leaves one behind that nobody can reach
    if (m.file) await db.remove(m.file.path);
    if (room(m.room_id).pinned === m.id) await db.setRoom(m.room_id, { pinned: null });
    await db.erase(m.room_id, m.id);
    return send(res, 200, { id: m.id, room: m.room_id, deleted: true });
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
      if (b.folder !== undefined) await place(r.id, S(b.folder, 40));
      return send(res, 200, { id: r.id });
    }
    const id = `t-${crypto.randomUUID()}`, kind = b.kind === 'private' ? 'private' : 'public';
    await db.addRooms([{ id, kind, name, about, roles: [], members: [...new Set([user.id, ...(kind === 'private' ? members(b.members) : [])])], created_by: user.id }]);
    if (b.folder) await place(id, S(b.folder, 40));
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
  if (b.a === 'remove') {
    const r = room(b.room);
    if (!manages(user, r) || DEFAULTS.some((d) => d.id === r.id)) throw fail(403, 'Topik ini tidak bisa dihapus');
    // hidden first, so nobody adds to it while its files go; then the room with every message in it
    await db.setRoom(r.id, { archived: true });
    await db.removeRoom(r.id);
    return send(res, 200, { ok: true });
  }
  // folders belong to the admins; a topic may be moved by whoever manages it
  if (b.a === 'move') {
    const r = room(b.room);
    if (!manages(user, r)) throw fail(403, 'Hanya admin topik yang bisa memindahkan');
    await place(r.id, S(b.folder, 40));
    return send(res, 200, { ok: true });
  }
  if (b.a === 'folder' || b.a === 'unfolder') {
    if (!isAdmin(user)) throw fail(403, 'Hanya admin yang bisa mengatur folder');
    const doc = (await kv.get('chat_folders', null)) || tree, f = doc.folders.find((x) => x.id === b.id);
    if (b.id && !f) throw fail(404, 'Folder tidak ditemukan');
    if (b.a === 'unfolder') {
      if (!f) throw fail(400, 'Folder tidak benar');
      doc.folders = doc.folders.filter((x) => x !== f); // its topics stay, without a folder
      Object.keys(doc.rooms).forEach((k) => { if (doc.rooms[k] === f.id) delete doc.rooms[k]; });
    } else {
      const name = S(b.name, 60);
      if (!name) throw fail(400, 'Nama folder masih kosong');
      if (doc.folders.some((x) => x !== f && x.name.toLowerCase() === name.toLowerCase())) throw fail(400, 'Nama folder sudah dipakai');
      if (f) f.name = name; else { if (doc.folders.length >= 60) throw fail(400, 'Folder terlalu banyak'); doc.folders.push({ id: `d-${crypto.randomUUID()}`, name }); }
    }
    await kv.set('chat_folders', doc);
    return send(res, 200, { ok: true });
  }
  throw fail(404, 'Not found');
}

module.exports = { chatRoute, MAX_FILE };
