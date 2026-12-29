// BALLOP API, shared by the local server (serve.js) and the Vercel function (api/[...path].js).
//   GET  /api/<public collection>                products, events, gallery, posts (+ ?all=1 for staff)
//   GET  /api/content, /api/settings             landing copy + site settings (public)
//   POST /api/login {username, password}          GET /api/me          POST /api/password {current, next}
//   GET|PUT /api/<collection>                     staff, checked against the user's roles (MODULES)
//   POST /api/import {kind, rows}                 merge marketplace orders / settlements (dedupe by key)
//   GET|PUT /api/users                            admin only
//   POST /api/upload-url, /api/upload             any staff;  GET /api/backup, POST /api/restore  admin
const crypto = require('crypto');
const store = require('./store');
const { monthlyRoute } = require('./monthly');
const { KEYS: DIV_KEYS, cleanTable: cleanDivision, divisionRoute } = require('./division');
const { allYears: journalYears, cleanYear, journalRoute, key: journalKey } = require('./journal');
const { ratesRoute } = require('./rates');
const { finRoute, PARTS: FIN_PARTS, key: finKey } = require('./fin');
const { BOARDS: DAILY, dailyRoute, cleanAll: cleanDaily } = require('./daily');

const { chatRoute, MAX_FILE: CHAT_FILE } = require('./chat');

const DEFAULT_PASSWORD = process.env.BALLOP_ADMIN_PASSWORD || 'ballop123';
const TOKEN_TTL = 12 * 60 * 60 * 1000;
const MAX_UPLOAD = 25 * 1024 * 1024;
// signs login tokens so any serverless instance can verify them without shared memory
const SECRET = process.env.SESSION_SECRET || crypto.createHash('sha256').update(`ballop:${process.env.SUPABASE_SERVICE_ROLE_KEY || DEFAULT_PASSWORD}`).digest('hex');

// ---------- roles + permissions ----------
const ROLES = ['admin', 'ecommerce', 'cs', 'offline', 'gudang', 'creative', 'marketing', 'finance', 'viewer'];
const SIGNUP_ROLES = ['ecommerce', 'cs', 'offline', 'gudang', 'creative', 'marketing', 'finance']; // what a person may ask for; the admin decides
// viewer: sees only the Ringkasan dashboard, changes nothing (the server rejects all writes)
const readOnly = (user) => !!user && user.roles.includes('viewer') && !user.roles.includes('admin');
// module -> roles that may use it (admin always may)
const MODULES = {
  dashboard: ['finance', 'ecommerce', 'marketing', 'offline'],
  online: ['ecommerce', 'finance'],
  offline: ['offline', 'finance'],
  ads: ['marketing', 'ecommerce'],
  stock3pl: ['gudang', 'ecommerce'],
  cs: ['cs', 'ecommerce'],
  mutasi: ['gudang'],
  kol: ['creative', 'marketing'],
  content: ['creative', 'marketing'],
  finance: ['finance'],
  monthly: ['ecommerce', 'finance'],
  products: ['ecommerce', 'creative', 'gudang'],
  website: ['creative'],
  users: [],
  settings: [],
};
// collection -> module that may write it; read also allowed for `alsoRead` modules
const COLLECTION_MODULE = {
  sales: 'online', orders: 'online', settlements: 'online', live: 'online', offline: 'offline', consign: 'offline', ads: 'ads', adbudget: 'ads',
  stock3pl: 'stock3pl', stockdaily: 'stock3pl', stockhist: 'stock3pl', csdaily: 'cs', flashsale: 'cs', stock: 'mutasi', kol: 'kol', contents: 'content', contentplans: 'content', cashflow: 'finance', expenses: 'finance',
  products: 'products', listings: 'products', events: 'website', gallery: 'website', posts: 'website',
};
const DASHBOARD_READS = ['sales', 'orders', 'settlements', 'live', 'offline', 'consign', 'ads', 'adbudget', 'stock', 'stock3pl', 'expenses', 'cashflow', 'kol', 'contents'];
const can = (user, mod) => !!user && (user.roles.includes('admin') || (MODULES[mod] || []).some((r) => user.roles.includes(r)) || (readOnly(user) && mod === 'dashboard'));
const canRead = (user, coll) => can(user, COLLECTION_MODULE[coll]) || (DASHBOARD_READS.includes(coll) && can(user, 'dashboard'));
const modulesOf = (user) => Object.keys(MODULES).filter((m) => can(user, m));

const send = (res, code, body, type = 'application/json; charset=utf-8', extra = {}) => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

// Vercel may have parsed the body already; locally we read the stream
function readBody(req, limit) {
  if (req.body !== undefined && req.body !== null) {
    const b = req.body;
    const buf = Buffer.isBuffer(b) ? b : Buffer.from(typeof b === 'string' ? b : JSON.stringify(b));
    if (buf.length > limit) return Promise.reject(new Error('too large'));
    return Promise.resolve(buf);
  }
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const readJsonBody = async (req, limit) => {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  return JSON.parse((await readBody(req, limit)).toString() || 'null');
};

// ---------- tokens, users, passwords ----------
// The owner account ("admin" + BALLOP_ADMIN_PASSWORD, or the hash in kv `auth`) always exists so nobody
// gets locked out; staff accounts live in kv `users` with scrypt hashes.
const OWNER = '__owner';
const OWNER_USER = { id: OWNER, username: 'admin', name: 'Admin', roles: ['admin'], owner: true };
const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
const makeToken = (uid) => { const p = `${Date.now() + TOKEN_TTL}.${Buffer.from(uid).toString('base64url')}`; return `${p}.${sign(p)}`; };
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

async function ownerPasswordOk(pw) {
  const auth = await store.get('auth', null);
  return auth ? same(hashPw(pw, auth.salt), auth.hash) : same(pw, DEFAULT_PASSWORD);
}
// a small JPEG as data URL, checked by its first bytes
const avatarOk = (s) => s.length <= 60000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s) && Buffer.from(s.slice(23, 31), 'base64').subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
const publicUser = (u) => ({ id: u.id, username: u.username, name: u.name, roles: u.roles, active: u.active !== false });

async function currentUser(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  const [exp, uid64, sig] = h.slice(7).split('.');
  if (!exp || !uid64 || !sig || Number(exp) < Date.now() || !same(sig, sign(`${exp}.${uid64}`))) return null;
  const uid = Buffer.from(uid64, 'base64url').toString();
  if (uid === OWNER) return { ...OWNER_USER };
  const list = req.staff = await store.get('users', []); // kept for this request, the chat needs it too
  const u = list.find((x) => x.id === uid);
  return u && u.active !== false ? publicUser(u) : null; // deactivated users lose access immediately
}

// ---------- field cleaners ----------
const str = (v, n) => String(v ?? '').slice(0, n);
const num = (v, min = 0) => Math.max(min, Number(v) || 0);
const anyNum = (v) => Number(v) || 0;
const int = (v, min = 0) => Math.max(min, Math.round(Number(v) || 0));
const httpUrl = (v) => (/^https?:\/\//.test(v || '') ? str(v, 400) : '');
const isImg = (v) => /^(\/|https:\/\/)/.test(String(v || ''));
const img = (v) => (isImg(v) ? str(v, 400) : '');
const imgs = (v, n) => (Array.isArray(v) ? v : []).map((x) => str(x, 400)).filter(isImg).slice(0, n);
const isoDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : new Date().toISOString().slice(0, 10));
const optDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : d);
const list = (v, n, len) => (Array.isArray(v) ? v : []).map((x) => str(x, len)).filter(Boolean).slice(0, n);
const id = (v) => str(v, 80) || crypto.randomUUID();
const oneOf = (v, opts) => (opts.includes(v) ? v : opts[0]);
const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);

const SALES_CHANNELS = ['shopee', 'tiktok', 'tokopedia', 'lazada', 'blibli', 'website', 'offline', 'other'];
const MARKETS = ['shopee', 'tiktok', 'tokopedia', 'lazada', 'blibli'];
const AD_CHANNELS = ['other', 'shopee', 'tiktok', 'lazada', 'blibli', 'google', 'meta']; // first = fallback; meta = old rows only, see hiddenAd
// Meta Ads is no longer tracked: the old rows stay stored but never reach the web, and no new ones are saved
const hiddenAd = (a) => a.channel === 'meta';

// rows as [[column, value], ...] (jsonb would reorder object keys): only short scalar cells are kept
// TikTok names the same adjustment differently per export language and that name is part of the key: when the
// same ID, date and amount is already stored, reuse its key so the row is updated instead of added twice
function adoptAdjustKeys(rows, all) {
  const sig = (r) => (r && r.type === 'Penyesuaian' && /^tiktok:\d+:/.test(r.key) ? [r.key.split(':')[1], r.releaseDate, Math.round(Number(r.payout))].join('|') : '');
  const keys = new Set(all.map((r) => r.key));
  const known = new Map(all.filter(sig).map((r) => [sig(r), r.key]));
  rows.forEach((r) => {
    const s = sig(r);
    if (!s || keys.has(r.key)) return;
    if (known.has(s)) r.key = known.get(s); else known.set(s, r.key);
  });
}
const cleanRaw = (raw) => (Array.isArray(raw) ? raw : [raw]).slice(0, 30).map((row) => (Array.isArray(row) ? row : Object.entries(row && typeof row === 'object' ? row : {}))
  .slice(0, 150).map(([k, v]) => [str(k, 100), typeof v === 'number' ? v : str(v, 500)]).filter(([k, v]) => k && v !== ''));
const CLEAN = {
  products: (p, i) => ({
    id: id(p.id), sku: str(p.sku, 40), name: str(p.name, 80) || 'Untitled', series: str(p.series, 80), category: str(p.category, 40),
    price: num(p.price), oldPrice: num(p.oldPrice), cost: num(p.cost),
    color: hex(p.color, '#5b9bd5'), accent: hex(p.accent, '#e8552b'), hue: Math.round(Number(p.hue) || 0) % 360,
    description: str(p.description, 1200), features: list(p.features, 8, 40), sizes: list(p.sizes, 20, 8),
    images: imgs(p.images, 12), buyUrl: httpUrl(p.buyUrl), lowStock: int(p.lowStock), visible: p.visible !== false, order: i,
    // per-size codes (warehouse / marketplace SKU), e.g. { size: '40', sizeKr: '250', sku: 'GBI-SPRT-000581' }
    variants: (Array.isArray(p.variants) ? p.variants : []).slice(0, 40).map((v) => ({ size: str(v.size, 12), sizeKr: str(v.sizeKr, 12), sku: str(v.sku, 60) })),
  }),
  events: (e) => ({
    id: id(e.id), title: str(e.title, 120) || 'Untitled event', date: isoDate(e.date), time: str(e.time, 40),
    venue: str(e.venue, 120), address: str(e.address, 240), city: str(e.city, 60), summary: str(e.summary, 240),
    description: str(e.description, 4000), highlights: list(e.highlights, 12, 80), cover: img(e.cover),
    photos: imgs(e.photos, 60), link: httpUrl(e.link), visible: e.visible !== false,
  }),
  gallery: (g) => ({ id: id(g.id), image: img(g.image), caption: str(g.caption, 160), eventId: str(g.eventId, 80), wide: !!g.wide, visible: g.visible !== false }),
  posts: (p) => ({
    id: id(p.id), slug: slugify(p.slug || p.title) || crypto.randomUUID().slice(0, 8), title: str(p.title, 160) || 'Untitled',
    excerpt: str(p.excerpt, 320), cover: img(p.cover), body: str(p.body, 60000), tags: list(p.tags, 8, 30),
    author: str(p.author, 60), date: isoDate(p.date), published: !!p.published, featured: !!p.featured,
  }),
  sales: (s) => ({
    id: id(s.id), date: isoDate(s.date), channel: oneOf(s.channel, SALES_CHANNELS), orderId: str(s.orderId, 60),
    productId: str(s.productId, 80), size: str(s.size, 8), qty: int(s.qty, 1), price: num(s.price),
    discount: num(s.discount), fee: num(s.fee), shipping: num(s.shipping),
    status: oneOf(s.status, ['completed', 'returned', 'cancelled']), note: str(s.note, 200),
  }),
  // inbound / outbound / adjustment of goods
  stock: (s) => ({
    id: id(s.id), date: isoDate(s.date), type: oneOf(s.type, ['in', 'out', 'adjust']), warehouse: str(s.warehouse, 60),
    productId: str(s.productId, 80), size: str(s.size, 8), qty: Math.round(Number(s.qty) || 0), cost: num(s.cost),
    ref: str(s.ref, 60), party: str(s.party, 80), note: str(s.note, 200),
  }),
  ads: (a) => ({
    id: id(a.id), date: isoDate(a.date), channel: oneOf(a.channel, AD_CHANNELS), campaign: str(a.campaign, 120),
    spend: num(a.spend), impressions: int(a.impressions), clicks: int(a.clicks), orders: int(a.orders), revenue: num(a.revenue), note: str(a.note, 200),
  }),
  expenses: (x) => ({ id: id(x.id), date: isoDate(x.date), category: str(x.category, 40) || 'Lainnya', amount: num(x.amount), note: str(x.note, 200) }),
  // marketplace order lines (imported from Shopee / TikTok exports)
  orders: (o) => ({
    id: id(o.id), key: str(o.key, 160), channel: oneOf(o.channel, MARKETS), orderId: str(o.orderId, 60),
    status: str(o.status, 60), state: oneOf(o.state, ['completed', 'pending', 'cancelled', 'returned']), date: isoDate(o.date),
    sku: str(o.sku, 60), productName: str(o.productName, 200), variation: str(o.variation, 80), size: str(o.size, 12),
    qty: int(o.qty), returnedQty: int(o.returnedQty), unitPrice: num(o.unitPrice), gross: num(o.gross),
    sellerDiscount: num(o.sellerDiscount), platformDiscount: num(o.platformDiscount), net: num(o.net), note: str(o.note, 120),
    buyerPaid: num(o.buyerPaid), province: str(o.province, 60), city: str(o.city, 80), courier: str(o.courier, 60), payment: str(o.payment, 40),
  }),
  // what the marketplace actually paid out per order (income / settlement exports)
  settlements: (s) => ({
    id: id(s.id), key: str(s.key, 160), channel: oneOf(s.channel, MARKETS), orderId: str(s.orderId, 60),
    type: str(s.type, 40), date: optDate(s.date), releaseDate: optDate(s.releaseDate), productPrice: anyNum(s.productPrice),
    payout: anyNum(s.payout), fees: anyNum(s.fees), adminFee: anyNum(s.adminFee), serviceFee: anyNum(s.serviceFee),
    affiliateFee: anyNum(s.affiliateFee), shipping: anyNum(s.shipping), refund: anyNum(s.refund), sellerDiscount: anyNum(s.sellerDiscount),
    // every fee / shipping / voucher column of the export, {column name: amount}
    detail: Object.fromEntries(Object.entries(s.detail && typeof s.detail === 'object' ? s.detail : {}).slice(0, 60)
      .map(([k, v]) => [str(k, 100), anyNum(v)]).filter(([k, v]) => k && v)),
    items: (Array.isArray(s.items) ? s.items : []).slice(0, 30).map((x) => ({ name: str(x?.name, 200), productId: str(x?.productId, 40), price: anyNum(x?.price) })),
    buyerPaid: anyNum(s.buyerPaid), courier: str(s.courier, 60), payment: str(s.payment, 40), note: str(s.note, 200),
  }),
  // TikTok LIVE sessions (Creator Live Performance export)
  live: (l) => ({
    id: id(l.id), key: str(l.key, 120), channel: oneOf(l.channel, MARKETS), roomId: str(l.roomId, 40), title: str(l.title, 160),
    date: isoDate(l.date), start: str(l.start, 20), end: str(l.end, 20), minutes: int(l.minutes), gmv: num(l.gmv), items: int(l.items),
    orders: int(l.orders), customers: int(l.customers), views: int(l.views), impressions: int(l.impressions),
    productImpressions: int(l.productImpressions), productClicks: int(l.productClicks), avgWatch: num(l.avgWatch),
    followers: int(l.followers), comments: int(l.comments), shares: int(l.shares), likes: int(l.likes),
  }),
  offline: (s) => ({
    id: id(s.id), date: isoDate(s.date), outlet: str(s.outlet, 80), type: oneOf(s.type, ['toko', 'distributor', 'event', 'reseller']),
    invoice: str(s.invoice, 60), productId: str(s.productId, 80), size: str(s.size, 8), qty: int(s.qty, 1), price: num(s.price),
    discount: num(s.discount), payment: oneOf(s.payment, ['lunas', 'tempo', 'belum']), dueDate: optDate(s.dueDate),
    status: oneOf(s.status, ['completed', 'returned', 'cancelled']), note: str(s.note, 200),
  }),
  // consignment movements per partner store: kirim (sent), retur, jual (sold by the store), sample (display), sponsor (coach),
  // opname (signed difference so the stock left matches a count)
  consign: (c) => ({
    id: id(c.id), partner: str(c.partner, 80), type: oneOf(c.type, ['kirim', 'retur', 'jual', 'sample', 'sponsor', 'opname']), date: isoDate(c.date),
    ref: str(c.ref, 60), sku: str(c.sku, 40), product: str(c.product, 80), color: str(c.color, 40), size: str(c.size, 12),
    qty: int(c.qty, c.type === 'opname' ? -Infinity : 1), price: num(c.price), retail: num(c.retail), payment: oneOf(c.payment, ['', 'lunas', 'belum']), paidDate: optDate(c.paidDate), note: str(c.note, 200),
  }),
  stock3pl: (s) => ({
    id: id(s.id), date: isoDate(s.date), warehouse: str(s.warehouse, 60) || '3PL', sku: str(s.sku, 60), productId: str(s.productId, 80),
    name: str(s.name, 160), size: str(s.size, 12), available: int(s.available), reserved: int(s.reserved), damaged: int(s.damaged), note: str(s.note, 200),
    // stock-taking columns: product / colour / Korean size / category, out this month per channel, last edit
    product: str(s.product, 120), color: str(s.color, 60), sizeKr: str(s.sizeKr, 12), category: str(s.category, 40),
    order: int(s.order), // row position in the STOK TERKINI sheet
    // stock balance per warehouse (3PL export): opening + in − out = ending
    whs: (Array.isArray(s.whs) ? s.whs : []).slice(0, 10).map((w) => ({ wh: str(w?.wh, 60), opening: anyNum(w?.opening), stockIn: anyNum(w?.stockIn), otherIn: anyNum(w?.otherIn), orderOut: anyNum(w?.orderOut), otherOut: anyNum(w?.otherOut), ending: anyNum(w?.ending) })),
    uom: str(s.uom, 10),
    outShopee: int(s.outShopee), outTiktok: int(s.outTiktok), outOffline: int(s.outOffline), updatedAt: str(s.updatedAt, 30), updatedBy: str(s.updatedBy, 60),
  }),
  // daily warehouse movement of one SKU (STOCK-mm.yy sheet flow): out per channel, returns, moved to damaged
  // daily stock snapshot from the 3PL stock balance import: items = [[item, good, damaged, stockIn+otherIn, orderOut+otherOut], …]
  stockhist: (h) => ({
    id: id(h.id), date: isoDate(h.date), source: str(h.source, 120), updatedAt: str(h.updatedAt, 30), updatedBy: str(h.updatedBy, 60),
    items: (Array.isArray(h.items) ? h.items : []).slice(0, 3000).map((x) => [str(x?.[0], 200), anyNum(x?.[1]), anyNum(x?.[2]), anyNum(x?.[3]), anyNum(x?.[4])]),
  }),
  stockdaily: (d) => ({
    id: id(d.id), date: isoDate(d.date), ref: str(d.ref, 80), key: str(d.key, 200), shopee: int(d.shopee), tiktok: int(d.tiktok),
    b2b: int(d.b2b), ret: int(d.ret), damaged: int(d.damaged), note: str(d.note, 200), updatedAt: str(d.updatedAt, 30), updatedBy: str(d.updatedBy, 60),
  }),
  // customer service daily report, one per channel per day
  // ad account balance snapshot (one record per date): saldo per account, typed from each ad platform
  adbudget: (b) => ({
    id: id(b.id), date: isoDate(b.date),
    shopee: num(b.shopee), shopeeExt: num(b.shopeeExt), tiktok: num(b.tiktok), metaCampaign: num(b.metaCampaign), metaCpas: num(b.metaCpas),
    note: str(b.note, 300), updatedBy: str(b.updatedBy, 60), updatedAt: str(b.updatedAt, 20),
  }),
  csdaily: (c) => ({
    id: id(c.id), date: isoDate(c.date), channel: oneOf(c.channel, ['shopee', 'shopeeglobal', 'tiktok']), chats: int(c.chats), replied: int(c.replied),
    responseRate: num(c.responseRate), responseTime: num(c.responseTime), complaints: int(c.complaints), complaintsDone: int(c.complaintsDone),
    returns: int(c.returns), returnsDone: int(c.returnsDone), reviews: int(c.reviews), badReviews: int(c.badReviews), cancels: int(c.cancels),
    lateOrders: int(c.lateOrders), score: str(c.score, 30), tasks: (Array.isArray(c.tasks) ? c.tasks : []).slice(0, 30).map((t) => str(t, 40)),
    note: str(c.note, 1000), updatedAt: str(c.updatedAt, 30), updatedBy: str(c.updatedBy, 60),
    // chat analytics copied from Shopee Layanan > Chat and TikTok/Tokopedia Analitik layanan
    ...Object.fromEntries(['visitors', 'askers', 'unreplied', 'buyers', 'orders', 'products', 'sessions', 'agentsOnline', 'agentsActive', 'chatAI', 'chatAgent', 'chatAIAgent', 'riskSessions', 'riskAgents', 'fsOrders', 'fsBuyers', 'fsViews'].map((k) => [k, int(c[k])])),
    ...Object.fromEntries(['askRate', 'csat', 'respConv', 'chatConv', 'resp12h', 'riskPct', 'sales', 'fsSales', 'fsClick'].map((k) => [k, num(c[k])])),
  }),
  // Shopee shop flash sale: products submitted per day and session
  flashsale: (x) => ({
    id: id(x.id), date: isoDate(x.date), session: str(x.session, 20), product: str(x.product, 160), variant: str(x.variant, 80),
    normalPrice: num(x.normalPrice), price: num(x.price), stock: int(x.stock), sold: int(x.sold),
    status: oneOf(x.status, ['diajukan', 'disetujui', 'ditolak', 'live', 'selesai']), note: str(x.note, 300), updatedAt: str(x.updatedAt, 30), updatedBy: str(x.updatedBy, 60),
  }),
  // one marketplace listing (product page) with its SKUs; productId links it to the website catalog
  listings: (l) => ({
    id: id(l.id), key: str(l.key, 120), channel: oneOf(l.channel, MARKETS), listingId: str(l.listingId, 60), productId: str(l.productId, 80),
    name: str(l.name, 255), parentSku: str(l.parentSku, 120), status: str(l.status, 60), promo: str(l.promo, 120), url: httpUrl(l.url),
    variants: (Array.isArray(l.variants) ? l.variants : []).slice(0, 80).map((v) => ({ id: str(v?.id, 60), sku: str(v?.sku, 120), size: str(v?.size, 20),
      price: num(v?.price), oldPrice: num(v?.oldPrice), stock: int(v?.stock), sold: int(v?.sold), location: str(v?.location, 60) })),
    updatedAt: str(l.updatedAt, 30), updatedBy: str(l.updatedBy, 60),
  }),
  kol: (k) => ({
    id: id(k.id), date: isoDate(k.date), name: str(k.name, 80), handle: str(k.handle, 60), platform: oneOf(k.platform, ['instagram', 'tiktok', 'youtube', 'other']),
    followers: int(k.followers), productId: str(k.productId, 80), size: str(k.size, 8), qty: int(k.qty, 1), resi: str(k.resi, 60),
    shipStatus: oneOf(k.shipStatus, ['siap', 'dikirim', 'diterima', 'batal']),
    contentStatus: oneOf(k.contentStatus, ['menunggu', 'brief', 'draft', 'revisi', 'posted', 'tidak']),
    dueDate: optDate(k.dueDate), postDate: optDate(k.postDate), postUrl: httpUrl(k.postUrl),
    type: str(k.type, 40), gmv: num(k.gmv), orders: int(k.orders), sold: int(k.sold),
    views: int(k.views), likes: int(k.likes), comments: int(k.comments), shares: int(k.shares), cost: num(k.cost), note: str(k.note, 300),
  }),
  // content pipeline: idea -> brief -> production -> review -> scheduled -> posted
  contents: (c) => ({
    id: id(c.id), date: isoDate(c.date), title: str(c.title, 160) || 'Konten tanpa judul', pillar: str(c.pillar, 40), format: str(c.format, 40),
    platform: oneOf(c.platform, ['instagram', 'tiktok', 'youtube', 'shopee', 'facebook', 'website', 'other']),
    status: oneOf(c.status, ['ide', 'brief', 'produksi', 'editing', 'review', 'terjadwal', 'posted', 'batal']),
    pic: str(c.pic, 60), creator: str(c.creator, 80), productId: str(c.productId, 80), dueDate: optDate(c.dueDate), postDate: optDate(c.postDate),
    postUrl: httpUrl(c.postUrl), assetUrl: httpUrl(c.assetUrl), hook: str(c.hook, 300), brief: str(c.brief, 2000), planId: str(c.planId, 80),
    views: int(c.views), reach: int(c.reach), likes: int(c.likes), comments: int(c.comments), shares: int(c.shares), saves: int(c.saves),
    cost: num(c.cost), note: str(c.note, 300),
  }),
  // monthly content plan documents (PDF) + target
  contentplans: (p) => ({
    id: id(p.id), month: /^\d{4}-\d{2}$/.test(p.month || '') ? p.month : new Date().toISOString().slice(0, 7), title: str(p.title, 120),
    file: isImg(p.file) ? str(p.file, 400) : '', fileName: str(p.fileName, 160), target: int(p.target), note: str(p.note, 500),
    uploadedBy: str(p.uploadedBy, 60), date: isoDate(p.date),
  }),
  cashflow: (c) => ({
    id: id(c.id), date: isoDate(c.date), type: oneOf(c.type, ['in', 'out']), category: str(c.category, 40) || 'Lainnya',
    account: str(c.account, 40), amount: num(c.amount), ref: str(c.ref, 60), note: str(c.note, 200),
  }),
};
// which collections the public may read, and how they are filtered
// the landing page sells what is on Shopee: catalog products linked to a Shopee listing, priced from Shopee
function shopeeCatalog(products, listings) {
  const shopee = listings.filter((l) => l.channel === 'shopee' && l.productId);
  if (!shopee.length) return PUBLIC.products(products); // nothing linked yet: keep the old behaviour
  return PUBLIC.products(products).flatMap((p) => {
    const vs = shopee.filter((l) => l.productId === p.id).flatMap((l) => l.variants);
    if (!vs.length) return [];
    const live = vs.filter((v) => v.price > 0);
    const cheapest = live.sort((a, b) => a.price - b.price)[0];
    return [{ ...p, price: cheapest ? cheapest.price : p.price, oldPrice: cheapest && cheapest.oldPrice > cheapest.price ? cheapest.oldPrice : 0 }];
  });
}
const PUBLIC = {
  products: (all) => all.filter((p) => p.visible !== false),
  events: (all) => all.filter((e) => e.visible !== false).sort((a, b) => b.date.localeCompare(a.date)),
  gallery: (all) => all.filter((g) => g.visible !== false && g.image),
  posts: (all) => all.filter((p) => p.published).sort((a, b) => b.date.localeCompare(a.date)),
};

const cleanSettings = (s) => ({
  brand: str(s.brand || 'BALLOP', 40),
  currency: str(s.currency || 'Rp', 6),
  whatsapp: String(s.whatsapp || '').replace(/[^0-9]/g, '').slice(0, 20),
  instagram: String(s.instagram || '').replace(/[^a-zA-Z0-9._]/g, '').slice(0, 40),
  tiktok: String(s.tiktok || '').replace(/[^a-zA-Z0-9._]/g, '').slice(0, 40),
  shopee: httpUrl(s.shopee),
  tokopedia: httpUrl(s.tokopedia),
  tiktokShop: httpUrl(s.tiktokShop),
  email: str(s.email, 80),
  monthlyTarget: num(s.monthlyTarget),
  // monthly omzet target per channel (order date basis)
  targetShopee: num(s.targetShopee),
  targetTiktok: num(s.targetTiktok),
  targetTokopedia: num(s.targetTokopedia),
  targetOffline: num(s.targetOffline),
  lowStock: int(s.lowStock) || 5,
  // share of net sales used as HPP when a line has no known product cost (0.35 = 35%)
  cogsRate: Math.min(1, num(s.cogsRate ?? 0.35)),
});
// landing copy: any JSON object of strings / numbers / arrays, size-capped
function cleanContent(c, depth = 0) {
  if (depth > 5) return null;
  if (Array.isArray(c)) return c.slice(0, 40).map((x) => cleanContent(x, depth + 1));
  if (c && typeof c === 'object') {
    const out = {};
    Object.keys(c).slice(0, 80).forEach((k) => { out[str(k, 40)] = cleanContent(c[k], depth + 1); });
    return out;
  }
  if (typeof c === 'number' || typeof c === 'boolean') return c;
  return str(c, 4000);
}

// ----- roulette (event offline): /roulette spins on the server so the odds and daily limits can't be gamed from the browser -----
const ROULETTE_DEFAULT = {
  title: 'Spin & Win BALLOP', subtitle: 'Putar rodanya, menangkan hadiahnya!', active: true,
  prizes: [
    { id: 'v50', name: 'Voucher Rp50.000', short: 'Voucher 50K', color: '#1c3f94', slices: 6, weight: 80, dailyLimit: 0, minSpins: 0 },
    { id: 'v100', name: 'Voucher Rp100.000', short: 'Voucher 100K', color: '#f2a516', slices: 4, weight: 15, dailyLimit: 0, minSpins: 0 },
    { id: 'shoe', name: 'Free 1 Sepatu BALLOP', short: 'Sepatu BALLOP', color: '#e0383e', slices: 1, weight: 0.3, dailyLimit: 1, minSpins: 30 },
    { id: 'recovery', name: 'Free 1 Recovery Shoes', short: 'Recovery Shoes', color: '#15936b', slices: 1, weight: 0.3, dailyLimit: 1, minSpins: 30 },
  ],
};
const cleanRoulette = (c) => ({
  title: str(c.title, 60) || ROULETTE_DEFAULT.title,
  subtitle: str(c.subtitle, 120),
  active: c.active !== false,
  prizes: (Array.isArray(c.prizes) ? c.prizes : []).slice(0, 12).map((p) => ({
    id: str(p.id, 40) || crypto.randomUUID().slice(0, 8), name: str(p.name, 60) || 'Hadiah', short: str(p.short, 20) || str(p.name, 20) || 'Hadiah',
    color: hex(p.color, '#1c3f94'), slices: Math.min(12, Math.max(1, int(p.slices))), weight: Math.min(100, num(p.weight)),
    dailyLimit: int(p.dailyLimit), minSpins: int(p.minSpins),
  })),
});
const jakartaDay = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const rouletteConfig = async () => { const c = await store.get('roulette', null); return c && c.prizes && c.prizes.length ? c : ROULETTE_DEFAULT; };
async function rouletteState() {
  const s = await store.get('rouletteState', null);
  const day = jakartaDay();
  const base = s && typeof s === 'object' ? s : { log: [] };
  return base.day === day ? base : { day, spins: 0, wins: {}, log: base.log || [] };
}
// chance of each prize for the next spin today: prizes past their daily limit or before their minimum spin count drop out
const rouletteOdds = (cfg, st) => {
  const w = cfg.prizes.map((p) => ((p.dailyLimit && (st.wins[p.id] || 0) >= p.dailyLimit) || st.spins < p.minSpins ? 0 : p.weight));
  const sum = w.reduce((a, b) => a + b, 0);
  return cfg.prizes.map((p, i) => ({ id: p.id, pct: sum ? (w[i] / sum) * 100 : 0 }));
};
const roulettePublic = (c) => ({ title: c.title, subtitle: c.subtitle, active: c.active, prizes: c.prizes.map(({ id, name, short, color, slices }) => ({ id, name, short, color, slices })) });

async function rouletteRoute(req, res, url, user) {
  const sub = url.searchParams.get('a') || url.pathname.split('/').filter(Boolean)[2] || ''; // ?a=: Vercel's [...path] only catches one segment
  const method = req.method;
  if (method === 'GET' && !sub) return send(res, 200, roulettePublic(await rouletteConfig()));
  if (method === 'POST' && sub === 'spin') {
    const cfg = await rouletteConfig();
    if (!cfg.active) return send(res, 403, { error: 'Roulette sedang ditutup' });
    const st = await rouletteState();
    const odds = rouletteOdds(cfg, st);
    let r = crypto.randomInt(0, 1e9) / 1e9 * 100, pick = odds.find((o) => o.pct > 0);
    if (!pick) return send(res, 409, { error: 'Semua hadiah hari ini sudah habis' });
    for (const o of odds) { if (o.pct > 0 && r < o.pct) { pick = o; break; } r -= o.pct; }
    const prize = cfg.prizes.find((p) => p.id === pick.id);
    st.spins += 1;
    st.wins[prize.id] = (st.wins[prize.id] || 0) + 1;
    st.log = [{ at: new Date().toISOString(), id: prize.id, name: prize.name }, ...st.log].slice(0, 300);
    await store.set('rouletteState', st);
    return send(res, 200, { prize: { id: prize.id, name: prize.name }, spin: st.spins });
  }
  if (!user) return send(res, 401, { error: 'Login dulu' });
  if (!(user.roles.includes('admin') || user.roles.includes('offline') || user.roles.includes('marketing'))) return send(res, 403, { error: 'Tidak punya akses' });
  if (method === 'GET' && sub === 'admin') {
    const cfg = await rouletteConfig(), st = await rouletteState();
    return send(res, 200, { config: cfg, state: st, odds: rouletteOdds(cfg, st) });
  }
  if (method === 'PUT' && !sub) {
    const clean = cleanRoulette((await readJsonBody(req, 64 * 1024)) || {});
    if (!clean.prizes.length) return send(res, 400, { error: 'Minimal 1 hadiah' });
    await store.set('roulette', clean);
    return send(res, 200, clean);
  }
  if (method === 'POST' && sub === 'reset') {
    await store.set('rouletteState', { day: jakartaDay(), spins: 0, wins: {}, log: [] });
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'Not found' });
}

async function route(req, res, url) {
  const name = url.pathname.split('/').filter(Boolean)[1];
  const method = req.method;

  // ----- public -----
  if (method === 'GET' && name === 'products' && url.searchParams.get('all') !== '1') return send(res, 200, shopeeCatalog(await store.get('products', []), await store.get('listings', [])));
  if (method === 'GET' && PUBLIC[name] && url.searchParams.get('all') !== '1') return send(res, 200, PUBLIC[name](await store.get(name, [])));
  if (method === 'GET' && name === 'rates') return ratesRoute({ res, store, send });
  if (method === 'GET' && (name === 'settings' || name === 'content')) return send(res, 200, await store.get(name, {}));

  if (method === 'POST' && name === 'login') {
    const { username = '', password = '' } = (await readJsonBody(req, 4096)) || {};
    const uname = String(username).trim().toLowerCase() || 'admin';
    const users = await store.get('users', []);
    const u = users.find((x) => x.username === uname);
    let uid = null;
    if (u && u.active !== false && same(hashPw(password, u.salt), u.hash)) uid = u.id;
    else if (!u && uname === 'admin' && (await ownerPasswordOk(password))) uid = OWNER;
    if (!uid) {
      const s = u ? null : (await store.get('signups', [])).find((x) => x.username === uname);
      if (s && same(hashPw(password, s.salt), s.hash)) return send(res, 403, { error: 'Akun masih menunggu persetujuan admin' });
      await new Promise((r) => setTimeout(r, 400)); // slow down guessing
      return send(res, 401, { error: 'Username atau password salah' });
    }
    return send(res, 200, { token: makeToken(uid) });
  }

  // sign up: waits in kv `signups` (not in `users`, which the admin page saves as a whole) and gives no access until an admin approves it
  if (method === 'POST' && name === 'register') {
    const b = (await readJsonBody(req, 4096)) || {};
    const username = String(b.username || '').trim().toLowerCase(), person = str(b.name, 60).trim(), password = String(b.password || '');
    if (!person) return send(res, 400, { error: 'Nama wajib diisi' });
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) return send(res, 400, { error: 'Username 3 sampai 32 karakter: huruf, angka, titik, strip, atau garis bawah' });
    if (password.length < 8 || password.length > 200) return send(res, 400, { error: 'Password minimal 8 karakter' });
    if (!SIGNUP_ROLES.includes(b.role)) return send(res, 400, { error: 'Pilih divisi' });
    const taken = { error: 'Username sudah dipakai' };
    if (username === 'admin' || (await store.get('users', [])).some((u) => u.username === username)) return send(res, 409, taken);
    const salt = crypto.randomBytes(16).toString('hex');
    const rec = { id: crypto.randomUUID(), username, name: person, role: b.role, salt, hash: hashPw(password, salt), at: new Date().toISOString() };
    // the list is one value: look again after saving, in case two people signed up at the same moment
    for (let i = 0; i < 4; i++) {
      const all = await store.get('signups', []);
      if (all.some((x) => x.id === rec.id)) return send(res, 200, { ok: true, username });
      if (all.some((x) => x.username === username)) return send(res, 409, taken);
      if (all.length >= 50) return send(res, 429, { error: 'Terlalu banyak pendaftaran yang menunggu. Hubungi admin.' });
      await store.set('signups', [...all, rec]);
      await new Promise((r) => setTimeout(r, 150 + Math.random() * 250));
    }
    if ((await store.get('signups', [])).some((x) => x.id === rec.id)) return send(res, 200, { ok: true, username });
    return send(res, 503, { error: 'Server sedang sibuk, coba lagi' });
  }

  if (name === 'chatfile' && store.chat.serve) return store.chat.serve({ req, res, url, send, readBody, max: CHAT_FILE }); // local files only

  if (name === 'roulette') return rouletteRoute(req, res, url, await currentUser(req));
  const user = await currentUser(req);
  if (!user) return send(res, 401, { error: 'Login dulu' });

  // ----- staff -----
  if (method === 'GET' && name === 'me') return send(res, 200, { user, modules: modulesOf(user), roles: ROLES, readOnly: readOnly(user) });

  // ----- team chat (/reporting), see lib/chat.js; before the read-only check because viewers mark messages as read -----
  if (name === 'chat') {
    const people = [OWNER_USER, ...(req.staff || await store.get('users', [])).filter((u) => u.active !== false).map(publicUser)].map(({ id: uid, name: n, username, roles }) => ({ id: uid, name: n || username, roles }));
    try { return await chatRoute({ req, res, url, user, people, db: store.chat, kv: store, send, readJsonBody }); } catch (e) { if (typeof e.code === 'number') return send(res, e.code, { error: e.message }); throw e; }
  }
  // ----- profile photos: kv `avatars` = { user id: small data URL }. Everybody their own, the admin all of them -----
  if (name === 'avatars') {
    if (method === 'GET') return send(res, 200, await store.get('avatars', {}));
    if (method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    const b = (await readJsonBody(req, 100 * 1024)) || {}, id = String(b.id || user.id), image = String(b.image || '');
    if (id !== user.id && !user.roles.includes('admin')) return send(res, 403, { error: 'Hanya bisa mengganti foto sendiri' });
    if (image && !avatarOk(image)) return send(res, 400, { error: 'Foto tidak valid' });
    const ids = new Set([OWNER, ...(await store.get('users', [])).map((u) => u.id)]);
    if (!ids.has(id)) return send(res, 404, { error: 'Pengguna tidak ditemukan' });
    // two people can save at the same moment: look again and repeat when ours got lost
    for (let i = 0; i < 4; i++) {
      const all = Object.fromEntries(Object.entries(await store.get('avatars', {})).filter(([k]) => ids.has(k)));
      if (i && (all[id] || '') === image) break;
      if (image) all[id] = image; else delete all[id];
      await store.set('avatars', all);
    }
    return send(res, 200, { ok: true });
  }
  if (readOnly(user) && method !== 'GET' && method !== 'HEAD') return send(res, 403, { error: 'Akun ini hanya bisa melihat data' });

  // ----- Pickpack stock card (Gudang > Riwayat gudang), written only by tools/import-pickpack.js -----
  if (name === 'pickpack') {
    if (!can(user, 'stock3pl') && !can(user, 'mutasi')) return send(res, 403, { error: 'Tidak punya akses' });
    if (method !== 'GET') return send(res, 405, { error: 'Hanya baca' });
    return send(res, 200, await store.get('ppmoves', { rows: [] }));
  }

  // ----- monthly report files, see lib/monthly.js -----
  if (name === 'monthly') {
    if (!can(user, 'monthly')) return send(res, 403, { error: 'Tidak punya akses' });
    return monthlyRoute({ req, res, url, user, store, send, readJsonBody });
  }

  // ----- division reports, see lib/division.js -----
  if (name === 'division') return divisionRoute({ req, res, user, store, send, readJsonBody, can });

  // ----- finance dashboard, see lib/fin.js -----
  if (name === 'fin') {
    if (!can(user, 'finance')) return send(res, 403, { error: 'Tidak punya akses' });
    return finRoute({ req, res, url, user, store, send, readJsonBody });
  }

  // ----- general journal, see lib/journal.js -----
  if (name === 'journal') {
    if (!can(user, 'finance')) return send(res, 403, { error: 'Tidak punya akses' });
    return journalRoute({ req, res, url, user, store, send, readJsonBody });
  }

  // ----- daily tasks, see lib/daily.js -----
  if (Object.hasOwn(DAILY, name)) {
    if (!can(user, DAILY[name])) return send(res, 403, { error: 'Tidak punya akses' });
    return dailyRoute({ name, req, res, user, store, send, readJsonBody });
  }

  if (CLEAN[name]) {
    if (method === 'GET') {
      if (!canRead(user, name) && !PUBLIC[name]) return send(res, 403, { error: 'Tidak punya akses' });
      const list = await store.get(name, []);
      return send(res, 200, name === 'ads' ? list.filter((a) => !hiddenAd(a)) : list);
    }
    if (method === 'PUT') {
      if (!can(user, COLLECTION_MODULE[name])) return send(res, 403, { error: 'Tidak punya akses untuk mengubah data ini' });
      const body = await readJsonBody(req, 4 * 1024 * 1024);
      if (!Array.isArray(body)) return send(res, 400, { error: 'Expected an array' });
      const clean = body.map(CLEAN[name]);
      if (name === 'posts') { // keep slugs unique
        const seen = new Set();
        clean.forEach((p) => { let s = p.slug, n = 2; while (seen.has(s)) s = `${p.slug}-${n++}`; p.slug = s; seen.add(s); });
      }
      if (name === 'ads') {
        const shown = clean.filter((a) => !hiddenAd(a));
        await store.set(name, [...shown, ...(await store.get(name, [])).filter(hiddenAd)]);
        return send(res, 200, shown);
      }
      await store.set(name, clean);
      return send(res, 200, clean);
    }
  }

  // one stock snapshot per date: re-importing the same date replaces it, other dates are left alone
  if (method === 'POST' && name === 'stockhist') {
    if (!can(user, 'stock3pl')) return send(res, 403, { error: 'Tidak punya akses' });
    const doc = CLEAN.stockhist((await readJsonBody(req, 2 * 1024 * 1024)) || {});
    const all = (await store.get('stockhist', [])).filter((h) => h.date !== doc.date);
    all.push(doc); all.sort((a, b) => a.date.localeCompare(b.date));
    await store.set('stockhist', all);
    return send(res, 200, all);
  }

  // merge imported marketplace rows: same key = replace (re-importing a newer export updates status)
  if (method === 'POST' && name === 'import') {
    if (!can(user, 'online')) return send(res, 403, { error: 'Tidak punya akses' });
    const { kind, rows } = (await readJsonBody(req, 4 * 1024 * 1024)) || {};
    if (!['orders', 'settlements', 'live'].includes(kind) || !Array.isArray(rows)) return send(res, 400, { error: 'Format import salah' });
    const all = await store.get(kind, []);
    if (kind === 'settlements') adoptAdjustKeys(rows, all);
    const byKey = new Map(all.map((r, i) => [r.key, i]));
    let added = 0, updated = 0;
    // the untouched spreadsheet rows live apart (raw_<kind>, {key: [row, ...]}) so the lists stay small
    const withRaw = rows.filter((r) => r && r.key && r.raw);
    if (withRaw.length) {
      const raw = await store.get(`raw_${kind}`, {});
      withRaw.forEach((r) => { raw[str(r.key, 160)] = cleanRaw(r.raw); });
      await store.set(`raw_${kind}`, raw);
    }
    rows.map(CLEAN[kind]).forEach((r) => {
      if (!r.key) return;
      if (byKey.has(r.key)) { const i = byKey.get(r.key); r.id = all[i].id; all[i] = r; updated++; } else { byKey.set(r.key, all.length); all.push(r); added++; }
    });
    await store.set(kind, all);
    return send(res, 200, { added, updated, total: all.length });
  }

  // every column of the original export row(s) behind one order / income line
  if (method === 'GET' && name === 'raw') {
    const kind = url.searchParams.get('kind');
    if (!['orders', 'settlements', 'live'].includes(kind) || !canRead(user, kind)) return send(res, 403, { error: 'Tidak punya akses' });
    const raw = await store.get(`raw_${kind}`, {});
    const keys = url.searchParams.getAll('key');
    return send(res, 200, Object.fromEntries(keys.map((k) => [k, raw[k] || null])));
  }

  if (method === 'POST' && name === 'password') {
    const { current, next } = (await readJsonBody(req, 4096)) || {};
    if (String(next || '').length < 8) return send(res, 400, { error: 'Password baru minimal 8 karakter' });
    const salt = crypto.randomBytes(16).toString('hex');
    if (user.owner) {
      if (!(await ownerPasswordOk(current || ''))) return send(res, 400, { error: 'Password lama salah' });
      await store.set('auth', { salt, hash: hashPw(next, salt) });
    } else {
      const users = await store.get('users', []);
      const u = users.find((x) => x.id === user.id);
      if (!u || !same(hashPw(current || '', u.salt), u.hash)) return send(res, 400, { error: 'Password lama salah' });
      Object.assign(u, { salt, hash: hashPw(next, salt) });
      await store.set('users', users);
    }
    return send(res, 200, { ok: true });
  }
  if (method === 'POST' && name === 'upload-url') {
    const { type } = (await readJsonBody(req, 4096)) || {};
    if (!store.IMAGE_EXT[type]) return send(res, 415, { error: 'Hanya gambar (png/jpg/webp/gif/avif) atau PDF' });
    return send(res, 200, await store.uploadTarget(type));
  }
  if (method === 'POST' && name === 'upload') {
    const type = (req.headers['content-type'] || '').split(';')[0].trim();
    if (!store.IMAGE_EXT[type]) return send(res, 415, { error: 'Hanya gambar (png/jpg/webp/gif/avif) atau PDF' });
    return send(res, 200, { url: await store.saveUpload(type, await readBody(req, MAX_UPLOAD)) });
  }

  // ----- admin only -----
  const admin = user.roles.includes('admin');
  // GET: who is waiting; POST {id, ok, roles}: approve with these roles, or reject
  if (name === 'signups') {
    if (!admin) return send(res, 403, { error: 'Khusus admin' });
    const all = await store.get('signups', []), view = (l) => l.map(({ id, username, name: n, role, at }) => ({ id, username, name: n, role, at }));
    if (method === 'GET') return send(res, 200, view(all));
    if (method === 'POST') {
      const b = (await readJsonBody(req, 4096)) || {}, s = all.find((x) => x.id === b.id);
      if (!s) return send(res, 404, { error: 'Pendaftaran ini sudah diproses' });
      const users = await store.get('users', []);
      if (b.ok === true) {
        const roles = list(b.roles, ROLES.length, 20).filter((r) => ROLES.includes(r));
        if (!roles.length) return send(res, 400, { error: 'Pilih minimal 1 role' });
        if (users.some((u) => u.username === s.username)) return send(res, 409, { error: `Username "${s.username}" sudah dipakai. Tolak pendaftaran ini dan minta daftar ulang.` });
        users.push({ id: s.id, username: s.username, name: s.name, roles, active: true, salt: s.salt, hash: s.hash });
        await store.set('users', users);
      }
      const rest = (await store.get('signups', [])).filter((x) => x.id !== s.id);
      await store.set('signups', rest);
      return send(res, 200, { users: users.map(publicUser), signups: view(rest) });
    }
  }
  if (name === 'users') {
    if (!admin) return send(res, 403, { error: 'Khusus admin' });
    if (method === 'GET') return send(res, 200, (await store.get('users', [])).map(publicUser));
    if (method === 'PUT') {
      const body = await readJsonBody(req, 256 * 1024);
      if (!Array.isArray(body)) return send(res, 400, { error: 'Expected an array' });
      const old = new Map((await store.get('users', [])).map((u) => [u.id, u]));
      const seen = new Set();
      const out = [];
      for (const b of body) {
        const username = String(b.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 32);
        if (!username || seen.has(username)) return send(res, 400, { error: `Username "${username || '(kosong)'}" kosong atau dobel` });
        if (username === 'admin' && !old.has(b.id) && !b.password) return send(res, 400, { error: 'Username admin butuh password' });
        seen.add(username);
        const prev = old.get(b.id) || {};
        const u = {
          id: prev.id || crypto.randomUUID(), username, name: str(b.name, 60) || username,
          roles: list(b.roles, ROLES.length, 20).filter((r) => ROLES.includes(r)), active: b.active !== false,
          salt: prev.salt, hash: prev.hash,
        };
        if (b.password) {
          if (String(b.password).length < 8) return send(res, 400, { error: `Password ${username} minimal 8 karakter` });
          u.salt = crypto.randomBytes(16).toString('hex');
          u.hash = hashPw(b.password, u.salt);
        }
        if (!u.hash) return send(res, 400, { error: `User baru ${username} butuh password` });
        out.push(u);
      }
      await store.set('users', out);
      return send(res, 200, out.map(publicUser));
    }
  }
  if (method === 'PUT' && name === 'settings') {
    if (!admin) return send(res, 403, { error: 'Khusus admin' });
    const clean = cleanSettings((await readJsonBody(req, 64 * 1024)) || {});
    await store.set('settings', clean);
    return send(res, 200, clean);
  }
  if (method === 'PUT' && name === 'content') {
    if (!can(user, 'website')) return send(res, 403, { error: 'Tidak punya akses' });
    const body = await readJsonBody(req, 512 * 1024);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { error: 'Expected an object' });
    const clean = cleanContent(body);
    await store.set('content', clean);
    return send(res, 200, clean);
  }
  if (method === 'GET' && name === 'backup') {
    if (!admin) return send(res, 403, { error: 'Khusus admin' });
    const all = {};
    for (const k of [...Object.keys(CLEAN), 'settings', 'content']) all[k] = await store.get(k, k === 'settings' || k === 'content' ? {} : []);
    for (const k of Object.keys(DAILY)) all[k] = await store.get(k, {});
    all.avatars = await store.get('avatars', {});
    all.monthly_reports = await store.get('monthly_reports', []); // list only, the files stay in Storage
    all.fin_journal = await journalYears(store);
    for (const p of FIN_PARTS) all[finKey(p)] = await store.get(finKey(p), null);
    for (const k of DIV_KEYS) all[k] = await store.get(k, { rows: [], rev: 0 });
    const stamp = new Date().toISOString().slice(0, 10);
    return send(res, 200, JSON.stringify({ app: 'ballop', version: 2, date: new Date().toISOString(), data: all }, null, 2),
      'application/json; charset=utf-8', { 'Content-Disposition': `attachment; filename="ballop-backup-${stamp}.json"` });
  }
  if (method === 'POST' && name === 'restore') {
    if (!admin) return send(res, 403, { error: 'Khusus admin' });
    const body = await readJsonBody(req, 32 * 1024 * 1024);
    const data = body && body.app === 'ballop' && body.data;
    if (!data) return send(res, 400, { error: 'File backup tidak valid' });
    for (const k of Object.keys(CLEAN)) if (Array.isArray(data[k])) await store.set(k, data[k].map(CLEAN[k]));
    if (data.avatars && typeof data.avatars === 'object') await store.set('avatars', Object.fromEntries(Object.entries(data.avatars).filter(([, v]) => typeof v === 'string' && avatarOk(v))));
    if (data.fin_journal && typeof data.fin_journal === 'object') {
      const years = Object.keys(data.fin_journal).filter((y) => /^20\d{2}$/.test(y)).sort();
      for (const y of years) await store.set(journalKey(y), cleanYear(data.fin_journal[y]));
      await store.set('fin_journal_years', years);
    }
    for (const p of FIN_PARTS) if (data[finKey(p)] && Array.isArray(data[finKey(p)].rows)) await store.set(finKey(p), data[finKey(p)]);
    for (const k of DIV_KEYS) if (data[k]) await store.set(k, cleanDivision(k.slice(4), data[k]));
    for (const k of Object.keys(DAILY)) if (data[k]) await store.set(k, cleanDaily(data[k]));
    if (data.settings) await store.set('settings', cleanSettings(data.settings));
    if (data.content) await store.set('content', cleanContent(data.content));
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: `Not found (${method} ${name || '-'})` });
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    await route(req, res, url);
  } catch (e) {
    const code = e.message === 'too large' ? 413 : e.message.startsWith('Supabase') ? 502 : 400;
    send(res, code, { error: code === 413 ? 'File/data terlalu besar' : e.message });
  }
}

module.exports = { handle, send, store, DEFAULT_PASSWORD, CLEAN, adoptAdjustKeys };
