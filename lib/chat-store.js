// Where the chat (/reporting) keeps its data: Supabase tables (supabase/chat.sql) or, locally, data/chat.json + data/chat-files/.
// Messages have their own rows instead of one list in `kv`, so people writing at the same time never overwrite each other.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LINK_TTL = 3600; // seconds a file link works

// ---------- local ----------
// every function reads, changes and writes without waiting in between, so two requests cannot mix
function local(root) {
  const FILE = path.join(root, 'data', 'chat.json'), DIR = path.join(root, 'data', 'chat-files');
  const secret = crypto.randomBytes(32);
  const read = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; return { seq: 0, rooms: [], messages: [], reads: {} }; } };
  const write = (db) => { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(db)); fs.renameSync(`${FILE}.tmp`, FILE); };
  const now = () => new Date().toISOString();
  const sig = (s) => crypto.createHmac('sha256', secret).update(s).digest('hex');
  const disk = (p) => path.join(DIR, crypto.createHash('sha256').update(p).digest('hex'));
  const link = (op, p, extra = {}) => { const exp = String(Date.now() + LINK_TTL * 1000), name = extra.name || ''; return `/api/chatfile?${new URLSearchParams({ op, p, exp, name, sig: sig([op, p, exp, name].join('\n')) })}`; };
  return {
    async rooms() { return read().rooms; },
    async addRooms(rows) { const db = read(); rows.forEach((r) => { if (!db.rooms.some((x) => x.id === r.id)) db.rooms.push({ about: '', roles: [], members: [], pinned: null, archived: false, created_at: now(), ...r }); }); write(db); },
    async setRoom(id, patch) { const db = read(); Object.assign(db.rooms.find((r) => r.id === id) || {}, patch); write(db); },
    async message(id) { return read().messages.find((m) => m.id === id) || null; },
    async list(room, before, limit) { return read().messages.filter((m) => m.room_id === room && !m.deleted && (!before || m.id < before)).slice(-limit); },
    async changed(room, since) { return read().messages.filter((m) => m.room_id === room && !m.deleted && m.updated_at > since); },
    async removeRoom(id) { const db = read(); db.messages.filter((m) => m.room_id === id && m.file).forEach((m) => { try { fs.unlinkSync(disk(m.file.path)); } catch { /* already gone */ } }); db.messages = db.messages.filter((m) => m.room_id !== id); db.rooms = db.rooms.filter((r) => r.id !== id); delete db.reads[id]; write(db); },
    async ids(room, first) { return read().messages.filter((m) => m.room_id === room && !m.deleted && m.id >= first).map((m) => m.id).slice(-1000).reverse(); },
    async erase(room, id) { const db = read(); db.messages = db.messages.filter((m) => m.id !== id && !(m.room_id === room && m.deleted)); db.messages.forEach((m) => { if (m.reply_to === id) Object.assign(m, { reply_to: null, updated_at: now() }); }); write(db); },
    async find(rooms, q) { const s = q.toLowerCase(); return read().messages.filter((m) => rooms.includes(m.room_id) && !m.deleted && `${m.text}\n${m.file ? m.file.name : ''}`.toLowerCase().includes(s)).slice(-50).reverse(); },
    async files(room) { return read().messages.filter((m) => m.room_id === room && m.file && !m.deleted).slice(-100).reverse(); },
    async add(m) { const db = read(), at = now(), row = { reply_to: null, file: null, mentions: [], edited: false, deleted: false, ...m, id: ++db.seq, created_at: at, updated_at: at }; db.messages.push(row); write(db); return row; },
    async set(id, patch) { const db = read(), m = db.messages.find((x) => x.id === id); Object.assign(m, patch, { updated_at: now() }); write(db); return m; },
    async reads(room) { return Object.entries(read().reads[room] || {}).map(([user_id, last_id]) => ({ user_id, last_id })); },
    async setRead(room, user, id) { const db = read(); (db.reads[room] ||= {})[user] = Math.max(db.reads[room][user] || 0, id); write(db); },
    async state(uid, rooms) {
      const db = read();
      return rooms.map((id) => {
        const all = db.messages.filter((m) => m.room_id === id && !m.deleted), l = all[all.length - 1], seen = (db.reads[id] || {})[uid] || 0;
        const un = all.filter((m) => m.id > seen && m.user_id !== uid);
        return { room_id: id, last_id: l ? l.id : null, last_at: l ? l.created_at : null, last_by: l ? l.user_name : null, last_text: l ? l.text.slice(0, 120) : null, last_file: l && l.file ? l.file.name : null, unread: un.length, mentions: un.filter((m) => m.mentions.includes(uid) || m.mentions.includes('all')).length };
      });
    },
    async uploadUrl(p) { return link('put', p); },
    async size(p) { try { return fs.statSync(disk(p)).size; } catch { return 0; } },
    async link(p, name) { return link('get', p, { name }); },
    async remove(p) { try { fs.unlinkSync(disk(p)); } catch { /* already gone */ } },
    // serves the links made above; they carry their own signature instead of a login
    async serve({ req, res, url, send, readBody, max }) {
      const [op, p, exp, name, s] = ['op', 'p', 'exp', 'name', 'sig'].map((k) => url.searchParams.get(k) || '');
      const good = sig([op, p, exp, name].join('\n'));
      if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good)) || Number(exp) < Date.now()) return send(res, 403, { error: 'Link file sudah tidak berlaku' });
      if (op === 'put' && req.method === 'PUT') {
        const buf = await readBody(req, max);
        fs.mkdirSync(DIR, { recursive: true });
        fs.writeFileSync(disk(p), buf, { flag: 'wx' });
        return send(res, 200, { ok: true });
      }
      if (op !== 'get' || req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
      const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' }[path.extname(p)] || 'application/octet-stream';
      let buf; try { buf = fs.readFileSync(disk(p)); } catch { return send(res, 404, { error: 'File tidak ditemukan' }); }
      return send(res, 200, buf, type, { 'X-Content-Type-Options': 'nosniff', ...(name || type === 'application/octet-stream' ? { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name || 'file')}` } : {}) });
    },
  };
}

// ---------- Supabase ----------
function supabase({ SB_URL, sbFetch, sbHeaders }) {
  const rest = `${SB_URL}/rest/v1`, st = `${SB_URL}/storage/v1`, E = encodeURIComponent;
  const get = async (q) => (await sbFetch(`${rest}/${q}`, { headers: sbHeaders() })).json();
  const send = (method, q, body, prefer = 'return=minimal') => sbFetch(`${rest}/${q}`, { method, headers: sbHeaders({ 'Content-Type': 'application/json', Prefer: prefer }), body: JSON.stringify(body) });
  const post = (u, body) => sbFetch(u, { method: 'POST', headers: sbHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
  const M = 'chat_messages', inRooms = (ids) => `room_id=in.(${ids.map((x) => E(`"${x}"`)).join(',')})`;
  return {
    rooms: () => get('chat_rooms?select=*'),
    addRooms: (rows) => send('POST', 'chat_rooms?on_conflict=id', rows, 'resolution=ignore-duplicates,return=minimal'),
    setRoom: (id, patch) => send('PATCH', `chat_rooms?id=eq.${E(id)}`, patch),
    message: async (id) => (await get(`${M}?id=eq.${id}`))[0] || null,
    list: async (room, before, limit) => (await get(`${M}?room_id=eq.${E(room)}&deleted=is.false${before ? `&id=lt.${before}` : ''}&order=id.desc&limit=${limit}`)).reverse(),
    changed: (room, since) => get(`${M}?room_id=eq.${E(room)}&deleted=is.false&updated_at=gt.${E(since)}&order=id&limit=500`),
    async removeRoom(id) {
      for (let last = 0; ;) {
        const rows = await get(`${M}?room_id=eq.${E(id)}&file=not.is.null&id=gt.${last}&select=id,file&order=id&limit=500`);
        if (!rows.length) break;
        await sbFetch(`${st}/object/chat`, { method: 'DELETE', headers: sbHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ prefixes: rows.map((m) => m.file.path) }) });
        last = rows[rows.length - 1].id;
      }
      await sbFetch(`${rest}/chat_rooms?id=eq.${E(id)}`, { method: 'DELETE', headers: sbHeaders({ Prefer: 'return=minimal' }) }); // messages and reads go with it (cascade)
    },
    ids: async (room, first) => (await get(`${M}?room_id=eq.${E(room)}&deleted=is.false&id=gte.${first}&select=id&order=id.desc&limit=1000`)).map((m) => m.id),
    // the row itself goes, with the empty rows that earlier versions left behind in this room; replies lose their quote
    async erase(room, id) {
      await send('PATCH', `${M}?reply_to=eq.${id}`, { reply_to: null, updated_at: new Date().toISOString() });
      await sbFetch(`${rest}/${M}?room_id=eq.${E(room)}&or=(id.eq.${id},deleted.is.true)`, { method: 'DELETE', headers: sbHeaders({ Prefer: 'return=minimal' }) });
    },
    async find(rooms, q) {
      const like = E(`*${q.replace(/[*%_\\]/g, ' ')}*`), base = `${M}?${inRooms(rooms)}&deleted=is.false&order=id.desc&limit=50`;
      const [a, b] = await Promise.all([get(`${base}&text=ilike.${like}`), get(`${base}&file->>name=ilike.${like}`)]);
      return [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => y.id - x.id).slice(0, 50);
    },
    files: (room) => get(`${M}?room_id=eq.${E(room)}&file=not.is.null&deleted=is.false&order=id.desc&limit=100`),
    add: async (m) => (await (await send('POST', M, m, 'return=representation')).json())[0],
    set: async (id, patch) => (await (await send('PATCH', `${M}?id=eq.${id}`, { ...patch, updated_at: new Date().toISOString() }, 'return=representation')).json())[0],
    reads: (room) => get(`chat_reads?room_id=eq.${E(room)}&select=user_id,last_id`),
    setRead: (room, user, id) => send('POST', 'chat_reads?on_conflict=room_id,user_id', { room_id: room, user_id: user, last_id: id }, 'resolution=merge-duplicates,return=minimal'),
    state: async (uid, rooms) => (await post(`${rest}/rpc/chat_state`, { uid, room_ids: rooms })).json(),
    uploadUrl: async (p) => `${st}${(await (await post(`${st}/object/upload/sign/chat/${p}`, {})).json()).url}`,
    async size(p) {
      const res = await fetch(`${st}/object/authenticated/chat/${p}`, { method: 'HEAD', headers: sbHeaders() });
      return res.ok ? Number(res.headers.get('content-length')) || 0 : 0;
    },
    link: async (p, name) => `${st}${(await (await post(`${st}/object/sign/chat/${p}`, { expiresIn: LINK_TTL })).json()).signedURL}${name ? `&download=${E(name)}` : ''}`,
    remove: (p) => sbFetch(`${st}/object/chat`, { method: 'DELETE', headers: sbHeaders({ 'Content-Type': 'application/json' }), body: JSON.stringify({ prefixes: [p] }) }),
    serve: null,
  };
}

module.exports = { local, supabase };
