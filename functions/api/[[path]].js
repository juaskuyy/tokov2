// Backend toko: Cloudflare Pages Function + database D1.
// Semua endpoint ada di /api/*. Tabel dibuat otomatis saat pertama kali dipakai.
//
// Binding yang dibutuhkan (diatur di dashboard Cloudflare):
//   DB              -> database D1
//   ADMIN_PASSWORD  -> kata sandi admin (Secret)

const enc = new TextEncoder();
const HOLD_MS = 24 * 3600 * 1000; // pesanan "menunggu" otomatis batal setelah 24 jam, stok dikembalikan
const ORDER_LIMIT = { n: 8, windowMs: 10 * 60 * 1000 }; // maks 8 pesanan per IP per 10 menit
const LOGIN_LIMIT = { n: 6, windowMs: 15 * 60 * 1000 }; // maks 6 salah sandi per IP per 15 menit
const SESSION_MS = 7 * 24 * 3600 * 1000;

const json = (o, s = 200, h = {}) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h },
  });
const fail = (m, s = 400) => json({ error: m }, s);

/* ---------------- database ---------------- */
let ready = null;
function init(db) {
  if (!ready) {
    ready = (async () => {
      await db.batch([
        db.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)'),
        db.prepare(`CREATE TABLE IF NOT EXISTS products (
          id TEXT PRIMARY KEY, pos INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, cat TEXT NOT NULL,
          sub TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL, promo INTEGER NOT NULL DEFAULT 0,
          descr TEXT NOT NULL DEFAULT '', img TEXT NOT NULL DEFAULT '', info TEXT NOT NULL DEFAULT '',
          stock INTEGER, out INTEGER NOT NULL DEFAULT 0, demo INTEGER NOT NULL DEFAULT 0,
          variants TEXT NOT NULL DEFAULT '[]')`),
        db.prepare(`CREATE TABLE IF NOT EXISTS vouchers (
          code TEXT PRIMARY KEY, type TEXT NOT NULL, value INTEGER NOT NULL,
          min INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, demo INTEGER NOT NULL DEFAULT 0)`),
        db.prepare(`CREATE TABLE IF NOT EXISTS orders (
          id TEXT PRIMARY KEY, ref TEXT NOT NULL, ts INTEGER NOT NULL, name TEXT NOT NULL, pay TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL, voucher TEXT NOT NULL DEFAULT '', items TEXT NOT NULL, subtotal INTEGER NOT NULL,
          discount INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '',
          source TEXT NOT NULL DEFAULT 'web', fs TEXT NOT NULL DEFAULT 'baru')`),
        db.prepare('CREATE INDEX IF NOT EXISTS orders_ts ON orders (ts)'),
        db.prepare('CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL)'),
        db.prepare('CREATE TABLE IF NOT EXISTS rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, t INTEGER NOT NULL)'),
      ]);
      // Database lama: tambahkan kolom baru bila belum ada (error "duplicate column" diabaikan).
      for (const q of [
        "ALTER TABLE products ADD COLUMN variants TEXT NOT NULL DEFAULT '[]'",
        "ALTER TABLE orders ADD COLUMN fs TEXT NOT NULL DEFAULT 'baru'",
      ]) {
        try { await db.prepare(q).run(); } catch (e) {}
      }
      const seeded = await db.prepare("SELECT v FROM kv WHERE k='seeded'").first();
      if (!seeded) await seed(db);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

const DEFAULT_SETTINGS = {
  shop: 'Juastore',
  tagline: 'Makanan dan produk digital, pesan langsung lewat WhatsApp',
  wa: '',
  promo: 'Promo minggu ini: cek produk yang bertanda diskon.',
  subs: { food: ['Makanan', 'Minuman', 'Snack'], digital: ['Aplikasi Premium', 'Top Up Game'] },
  pay: [
    { id: 'qris', name: 'QRIS', detail: '', img: '' },
    { id: 'ewallet', name: 'E-Wallet', detail: '', img: '' },
    { id: 'mbank', name: 'Mobile banking', detail: '', img: '' },
  ],
};
const SEED_PRODUCTS = [
  ['Nasi Goreng Spesial', 'food', 'Makanan', 20000, 0, 'Nasi goreng dengan telur, ayam suwir, dan kerupuk.', '', 20],
  ['Ayam Geprek Sambal Bawang', 'food', 'Makanan', 18000, 15000, 'Ayam krispi digeprek dengan sambal bawang, nasi putih terpisah.', '', 15],
  ['Es Kopi Susu Gula Aren', 'food', 'Minuman', 16000, 0, 'Kopi susu dingin dengan gula aren, ukuran 350 ml.', '', 30],
  ['Brownies Panggang', 'food', 'Snack', 35000, 0, 'Brownies cokelat loyang kecil, potong 8.', '', 5],
  ['Netflix Premium 1 Bulan', 'digital', 'Aplikasi Premium', 45000, 39000, 'Akses premium selama 1 bulan. Garansi selama masa aktif.', 'Email akun Netflix', null],
  ['Canva Pro 1 Bulan', 'digital', 'Aplikasi Premium', 25000, 0, 'Fitur Pro untuk desain, template, dan hapus latar belakang.', 'Email akun Canva', null],
  ['Spotify Premium 1 Bulan', 'digital', 'Aplikasi Premium', 20000, 0, 'Musik tanpa iklan dan bisa diunduh untuk offline.', 'Email akun Spotify', null],
  ['Top Up Mobile Legends 86 Diamond', 'digital', 'Top Up Game', 22000, 0, 'Masuk ke akun dalam beberapa menit setelah pembayaran dicek.', 'ID Game + Server', null],
  ['Top Up Free Fire 70 Diamond', 'digital', 'Top Up Game', 10000, 0, 'Top up langsung ke ID Free Fire kamu.', 'ID Game Free Fire', null],
];
async function seed(db) {
  const st = [db.prepare("INSERT OR REPLACE INTO kv (k,v) VALUES ('settings',?)").bind(JSON.stringify(DEFAULT_SETTINGS))];
  SEED_PRODUCTS.forEach((p, i) =>
    st.push(
      db
        .prepare('INSERT INTO products (id,pos,name,cat,sub,price,promo,descr,info,stock,demo) VALUES (?,?,?,?,?,?,?,?,?,?,1)')
        .bind('s' + (i + 1), i + 1, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7])
    )
  );
  st.push(
    db
      .prepare("UPDATE products SET variants=? WHERE id='s3'")
      .bind(JSON.stringify([
        { name: 'Ukuran', opts: [{ l: 'Reguler', add: 0 }, { l: 'Large', add: 4000 }] },
        { name: 'Suhu', opts: [{ l: 'Es', add: 0 }, { l: 'Panas', add: 0 }] },
      ]))
  );
  st.push(
    db.prepare("INSERT OR IGNORE INTO vouchers (code,type,value,min,active,demo) VALUES ('PROMO10','pct',10,50000,0,1)")
  );
  st.push(db.prepare("INSERT OR REPLACE INTO kv (k,v) VALUES ('seeded','1')"));
  await db.batch(st);
}

async function getSettings(db) {
  const r = await db.prepare("SELECT v FROM kv WHERE k='settings'").first();
  let s = {};
  try {
    s = JSON.parse((r && r.v) || '{}');
  } catch (e) {}
  return { ...DEFAULT_SETTINGS, ...s, subs: { ...DEFAULT_SETTINGS.subs, ...(s.subs || {}) } };
}
function parseVariants(v) {
  try {
    const a = typeof v === 'string' ? JSON.parse(v || '[]') : v;
    return cleanVariants(a);
  } catch (e) {
    return [];
  }
}
// Rapikan varian: maksimal 3 grup, 12 pilihan per grup, tambahan harga >= 0.
function cleanVariants(a) {
  if (!Array.isArray(a)) return [];
  const out = [];
  for (const g of a.slice(0, 3)) {
    const name = str(g && g.name, 30);
    const opts = [];
    for (const o of Array.isArray(g && g.opts) ? g.opts.slice(0, 12) : []) {
      const l = str(o && o.l, 40);
      if (l) opts.push({ l, add: int(o.add, 0, 1e8) || 0 });
    }
    if (name && opts.length) out.push({ name, opts });
  }
  return out;
}
const prodOut = (r) => ({
  id: r.id, name: r.name, cat: r.cat, sub: r.sub, price: r.price, promo: r.promo, desc: r.descr,
  img: r.img, info: r.info, stock: r.stock === null || r.stock === undefined ? null : r.stock,
  out: !!r.out, demo: !!r.demo, variants: parseVariants(r.variants),
});
const unitPrice = (p) => (p.promo > 0 && p.promo < p.price ? p.promo : p.price);
const orderOut = (r) => ({
  id: r.id, ref: r.ref, ts: r.ts, name: r.name, pay: r.pay, status: r.status, voucher: r.voucher,
  items: JSON.parse(r.items || '[]'), subtotal: r.subtotal, discount: r.discount, total: r.total,
  note: r.note, source: r.source, fs: r.fs || 'baru',
});

/* ---------------- util ---------------- */
const rpf = (n) => 'Rp ' + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const int = (v, min, max) => {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
};
const rid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newRef() {
  const a = new Uint8Array(5);
  crypto.getRandomValues(a);
  return 'INV-' + Array.from(a, (b) => REF_CHARS[b % REF_CHARS.length]).join('');
}
function b64u(buf) {
  let s = '';
  new Uint8Array(buf).forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function hit(db, key, limit, count = true) {
  const now = Date.now();
  const r = await db.prepare('SELECT n,t FROM rl WHERE k=?').bind(key).first();
  if (!r || now - r.t > limit.windowMs) {
    if (count) await db.prepare('INSERT OR REPLACE INTO rl (k,n,t) VALUES (?,?,?)').bind(key, 1, now).run();
    return true;
  }
  if (r.n >= limit.n) return false;
  if (count) await db.prepare('UPDATE rl SET n=n+1 WHERE k=?').bind(key).run();
  return true;
}
function cookieGet(req, name) {
  const c = req.headers.get('cookie') || '';
  const m = c.split(/;\s*/).find((x) => x.startsWith(name + '='));
  return m ? m.slice(name.length + 1) : '';
}
async function isAdmin(req, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const tok = cookieGet(req, 'adm');
  const [exp, sig] = tok.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEq(sig, await hmac(env.ADMIN_PASSWORD + '|' + (env.SESSION_SECRET || ''), 'admin.' + exp));
}
async function body(req) {
  try {
    const o = await req.json();
    return o && typeof o === 'object' ? o : {};
  } catch (e) {
    return {};
  }
}

/* ---------------- voucher & stok ---------------- */
function discountOf(v, sub) {
  if (!v || sub < (v.min || 0) || sub <= 0) return 0;
  return v.type === 'pct' ? Math.min(sub, Math.floor((sub * v.value) / 100)) : Math.min(sub, v.value);
}
async function getVoucher(db, code, requireActive) {
  code = str(code, 40).toUpperCase();
  if (!code) return null;
  const v = await db.prepare('SELECT * FROM vouchers WHERE code=?').bind(code).first();
  if (!v || (requireActive && !v.active)) return null;
  return v;
}
// Kurangi stok secara aman. Mengembalikan daftar yang sudah dikurangi, atau null jika ada yang kurang.
async function takeStock(db, items) {
  const done = [];
  for (const it of items) {
    const r = await db
      .prepare('UPDATE products SET stock = stock - ?1 WHERE id = ?2 AND stock IS NOT NULL AND stock >= ?1')
      .bind(it.qty, it.id)
      .run();
    const changed = r && r.meta ? r.meta.changes : 0;
    if (changed) done.push(it);
    else {
      const p = await db.prepare('SELECT stock FROM products WHERE id=?').bind(it.id).first();
      if (p && p.stock !== null && p.stock !== undefined) {
        await giveStock(db, done);
        return { ok: false, item: it, left: p.stock };
      }
      // stok tanpa batas (null) atau produk sudah dihapus: tidak ada yang dikurangi
    }
  }
  return { ok: true, done };
}
async function giveStock(db, items) {
  for (const it of items)
    await db.prepare('UPDATE products SET stock = stock + ? WHERE id = ? AND stock IS NOT NULL').bind(it.qty, it.id).run();
}

async function buildOrder(db, b, { web }) {
  const rawItems = Array.isArray(b.items) ? b.items.slice(0, 40) : [];
  const items = [];
  const seen = new Set();
  for (const r of rawItems) {
    const id = str(r && r.id, 40);
    const qty = int(r && r.qty, 1, 99);
    if (!id || !qty) continue;
    const p = await db.prepare('SELECT * FROM products WHERE id=?').bind(id).first();
    if (!p) return { error: 'Ada produk yang sudah tidak tersedia. Muat ulang halaman.' };
    if (p.out && web) return { error: p.name + ' sedang habis.' };
    const info = str(r.info, 200);
    if (web && p.info && !info) return { error: 'Lengkapi "' + p.info + '" untuk ' + p.name + '.' };
    let add = 0;
    const picked = [];
    const labels = [];
    const sel = Array.isArray(r.sel) ? r.sel : [];
    for (const [gi, g] of parseVariants(p.variants).entries()) {
      let idx = int(sel[gi], 0, g.opts.length - 1);
      if (sel[gi] === undefined || sel[gi] === null || idx === null) {
        if (web) return { error: 'Pilih ' + g.name + ' untuk ' + p.name + '.' };
        idx = 0;
      }
      add += g.opts[idx].add;
      picked.push(idx);
      labels.push(g.name + ': ' + g.opts[idx].l);
    }
    const key = id + '|' + picked.join('.') + '|' + info;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ id, name: p.name, cat: p.cat, qty, price: unitPrice(p) + add, info, opts: labels.join(', ') });
  }
  if (!items.length) return { error: 'Pilih minimal satu produk.' };
  const sub = items.reduce((s, i) => s + i.price * i.qty, 0);
  let v = null;
  const code = str(b.voucher, 40).toUpperCase();
  if (code) {
    v = await getVoucher(db, code, web);
    if (!v) return { error: 'Kode voucher tidak berlaku.' };
    if (sub < v.min) return { error: 'Voucher ' + v.code + ' berlaku untuk belanja minimal ' + rpf(v.min) + '.' };
  }
  const discount = v ? discountOf(v, sub) : 0;
  return { items, sub, discount, total: sub - discount, voucher: v ? v.code : '' };
}

async function createOrder(db, b, { web, status, ts }) {
  const name = str(b.name, 80);
  if (!name) return { error: 'Isi nama pembeli.' };
  const o = await buildOrder(db, b, { web });
  if (o.error) return o;
  if (status !== 'batal') {
    const t = await takeStock(db, o.items);
    if (!t.ok) {
      const left = t.left > 0 ? 'Sisa stok ' + t.left + '.' : 'Stok habis.';
      return { error: t.item.name + ': ' + left, stock: true };
    }
  }
  let ref = str(b.ref, 30);
  if (web || !ref) {
    for (let i = 0; i < 5; i++) {
      ref = newRef();
      if (!(await db.prepare('SELECT 1 AS x FROM orders WHERE ref=?').bind(ref).first())) break;
    }
  }
  const id = rid();
  const row = {
    id, ref, ts: ts || Date.now(), name, pay: str(b.pay, 60), status, voucher: o.voucher,
    items: JSON.stringify(o.items), subtotal: o.sub, discount: o.discount, total: o.total,
    note: str(b.note, 500), source: web ? 'web' : 'admin',
  };
  await db
    .prepare('INSERT INTO orders (id,ref,ts,name,pay,status,voucher,items,subtotal,discount,total,note,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(row.id, row.ref, row.ts, row.name, row.pay, row.status, row.voucher, row.items, row.subtotal, row.discount, row.total, row.note, row.source)
    .run();
  return { order: orderOut(row) };
}

async function expireOld(db) {
  const now = Date.now();
  const last = await db.prepare("SELECT v FROM kv WHERE k='last_expire'").first();
  if (last && now - Number(last.v) < 10 * 60 * 1000) return;
  await db.prepare("INSERT OR REPLACE INTO kv (k,v) VALUES ('last_expire',?)").bind(String(now)).run();
  const { results } = await db
    .prepare("SELECT * FROM orders WHERE status='menunggu' AND source='web' AND ts < ?")
    .bind(now - HOLD_MS)
    .all();
  for (const r of results || []) {
    const upd = await db.prepare("UPDATE orders SET status='batal', note=? WHERE id=? AND status='menunggu'")
      .bind((r.note ? r.note + ' | ' : '') + 'Batal otomatis: belum dibayar 24 jam.', r.id).run();
    if (upd.meta && upd.meta.changes) await giveStock(db, JSON.parse(r.items || '[]'));
  }
}

/* ---------------- gambar ---------------- */
function sniff(u8) {
  if (u8.length > 3 && u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'image/jpeg';
  if (u8.length > 8 && u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return 'image/png';
  if (u8.length > 12 && String.fromCharCode(...u8.slice(0, 4)) === 'RIFF' && String.fromCharCode(...u8.slice(8, 12)) === 'WEBP') return 'image/webp';
  return '';
}

/* ---------------- router ---------------- */
export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');
  const parts = path ? path.split('/') : [];
  const method = request.method;
  if (!env.DB) return fail('Database D1 belum disambungkan (binding bernama DB).', 500);
  const db = env.DB;
  try {
    await init(db);
    const ip = request.headers.get('CF-Connecting-IP') || 'local';

    /* ---- publik ---- */
    if (method === 'GET' && path === 'store') {
      await expireOld(db);
      const settings = await getSettings(db);
      const { results } = await db.prepare('SELECT * FROM products ORDER BY pos, rowid').all();
      return json({ settings, products: (results || []).map(prodOut) });
    }
    if (method === 'GET' && parts[0] === 'img' && parts[1]) {
      const r = await db.prepare('SELECT type,data FROM images WHERE id=?').bind(parts[1]).first();
      if (!r) return new Response('Not found', { status: 404 });
      return new Response(r.data, {
        headers: { 'content-type': r.type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' },
      });
    }
    if (method === 'POST' && path === 'voucher') {
      const b = await body(request);
      const sub = int(b.subtotal, 0, 1e10) || 0;
      const v = await getVoucher(db, b.code, true);
      if (!v) return json({ ok: false, message: 'Kode voucher tidak berlaku.' });
      if (sub < v.min) return json({ ok: false, message: 'Voucher ' + v.code + ' berlaku untuk belanja minimal ' + rpf(v.min) + '.' });
      return json({ ok: true, code: v.code, discount: discountOf(v, sub) });
    }
    if (method === 'POST' && path === 'order') {
      if (!(await hit(db, 'order:' + ip, ORDER_LIMIT))) return fail('Terlalu banyak pesanan dari jaringan ini. Coba lagi beberapa menit lagi.', 429);
      const b = await body(request);
      const r = await createOrder(db, b, { web: true, status: 'menunggu' });
      if (r.error) return fail(r.error, r.stock ? 409 : 400);
      const o = r.order;
      return json({ ref: o.ref, items: o.items, subtotal: o.subtotal, discount: o.discount, total: o.total, voucher: o.voucher });
    }

    /* ---- login ---- */
    if (method === 'GET' && path === 'me') return json({ admin: await isAdmin(request, env), configured: !!env.ADMIN_PASSWORD });
    if (method === 'POST' && path === 'login') {
      if (!env.ADMIN_PASSWORD) return fail('ADMIN_PASSWORD belum diatur di Cloudflare.', 500);
      if (!(await hit(db, 'login:' + ip, LOGIN_LIMIT, false))) return fail('Terlalu banyak percobaan. Coba lagi 15 menit lagi.', 429);
      const b = await body(request);
      const ok = safeEq(await hmac('pw', String(b.password || '')), await hmac('pw', env.ADMIN_PASSWORD));
      if (!ok) {
        await hit(db, 'login:' + ip, LOGIN_LIMIT, true);
        return fail('Kata sandi salah.', 401);
      }
      const exp = String(Date.now() + SESSION_MS);
      const sig = await hmac(env.ADMIN_PASSWORD + '|' + (env.SESSION_SECRET || ''), 'admin.' + exp);
      return json({ ok: true }, 200, {
        'set-cookie': `adm=${exp}.${sig}; Path=/; Max-Age=${SESSION_MS / 1000}; HttpOnly; Secure; SameSite=Strict`,
      });
    }
    if (method === 'POST' && path === 'logout') {
      return json({ ok: true }, 200, { 'set-cookie': 'adm=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict' });
    }

    /* ---- admin ---- */
    if (parts[0] !== 'admin') return fail('Tidak ditemukan.', 404);
    if (!(await isAdmin(request, env))) return fail('Perlu login admin.', 401);
    const a = parts[1], id = parts[2];

    if (method === 'GET' && a === 'data') {
      const { results } = await db.prepare('SELECT * FROM orders ORDER BY ts DESC LIMIT 1500').all();
      const orders = (results || []).map(orderOut);
      const vr = await db.prepare('SELECT * FROM vouchers ORDER BY rowid').all();
      const vouchers = (vr.results || []).map((v) => ({
        code: v.code, type: v.type, value: v.value, min: v.min, active: !!v.active, demo: !!v.demo,
        used: orders.filter((o) => o.voucher === v.code && o.status !== 'batal').length,
      }));
      return json({ orders, vouchers });
    }

    if (a === 'settings' && method === 'PUT') {
      const b = await body(request);
      const subs = (x) => (Array.isArray(x) ? x.map((s) => str(s, 40)).filter(Boolean).slice(0, 20) : []);
      const pay = (Array.isArray(b.pay) ? b.pay : []).slice(0, 12).map((p) => ({
        id: str(p.id, 30) || 'm' + rid().slice(0, 6),
        name: str(p.name, 40) || 'Metode',
        detail: str(p.detail, 600),
        img: /^[a-f0-9]{16}$/.test(str(p.img, 20)) ? p.img : '',
      }));
      const s = {
        shop: str(b.shop, 60) || 'Toko',
        tagline: str(b.tagline, 120),
        wa: str(b.wa, 20).replace(/[^\d+]/g, ''),
        promo: str(b.promo, 200),
        subs: { food: subs(b.subs && b.subs.food), digital: subs(b.subs && b.subs.digital) },
        pay,
      };
      await db.prepare("INSERT OR REPLACE INTO kv (k,v) VALUES ('settings',?)").bind(JSON.stringify(s)).run();
      return json({ ok: true, settings: s });
    }

    if (a === 'products') {
      if (method === 'POST' || method === 'PUT') {
        const b = await body(request);
        const name = str(b.name, 100);
        const price = int(b.price, 1, 1e9);
        let promo = int(b.promo, 0, 1e9) || 0;
        if (!name) return fail('Isi nama produk.');
        if (!price) return fail('Isi harga normal.');
        if (promo && promo >= price) return fail('Harga promo harus lebih kecil dari harga normal.');
        const cat = b.cat === 'digital' ? 'digital' : 'food';
        const stock = b.stock === null || b.stock === '' || b.stock === undefined ? null : int(b.stock, 0, 1e6);
        const img = /^[a-f0-9]{16}$/.test(str(b.img, 20)) ? b.img : '';
        const vals = [name, cat, str(b.sub, 40), price, promo, str(b.desc, 600), img, str(b.info, 80), stock, b.out ? 1 : 0, JSON.stringify(cleanVariants(b.variants))];
        if (method === 'POST') {
          const m = await db.prepare('SELECT COALESCE(MAX(pos),0)+1 AS p FROM products').first();
          const pid = rid();
          await db.prepare('INSERT INTO products (id,pos,name,cat,sub,price,promo,descr,img,info,stock,out,variants,demo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,0)').bind(pid, m.p, ...vals).run();
          return json({ ok: true, id: pid });
        }
        if (!id) return fail('ID produk kosong.');
        await db.prepare('UPDATE products SET name=?,cat=?,sub=?,price=?,promo=?,descr=?,img=?,info=?,stock=?,out=?,variants=?,demo=0 WHERE id=?').bind(...vals, id).run();
        return json({ ok: true });
      }
      if (method === 'DELETE' && id) {
        await db.prepare('DELETE FROM products WHERE id=?').bind(id).run();
        return json({ ok: true });
      }
    }

    if (a === 'upload' && method === 'POST') {
      const buf = await request.arrayBuffer();
      if (!buf.byteLength) return fail('File kosong.');
      if (buf.byteLength > 900 * 1024) return fail('Gambar terlalu besar (maks 900 KB).', 413);
      const type = sniff(new Uint8Array(buf));
      if (!type) return fail('Format gambar tidak didukung. Pakai JPG, PNG, atau WebP.', 415);
      const iid = rid();
      await db.prepare('INSERT INTO images (id,type,data) VALUES (?,?,?)').bind(iid, type, buf).run();
      return json({ ok: true, id: iid });
    }

    if (a === 'vouchers') {
      if (method === 'POST') {
        const b = await body(request);
        const code = str(b.code, 20).toUpperCase();
        const type = b.type === 'rp' ? 'rp' : 'pct';
        const value = int(b.value, 1, 1e9);
        const min = int(b.min, 0, 1e10) || 0;
        if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return fail('Kode 3 sampai 20 karakter: huruf, angka, - atau _.');
        if (!value || (type === 'pct' && value > 100)) return fail(type === 'pct' ? 'Isi persen antara 1 dan 100.' : 'Isi nilai potongan.');
        if (await db.prepare('SELECT 1 AS x FROM vouchers WHERE code=?').bind(code).first()) return fail('Kode itu sudah ada.', 409);
        await db.prepare('INSERT INTO vouchers (code,type,value,min,active) VALUES (?,?,?,?,1)').bind(code, type, value, min).run();
        return json({ ok: true });
      }
      if (method === 'PATCH' && id) {
        const b = await body(request);
        await db.prepare('UPDATE vouchers SET active=? WHERE code=?').bind(b.active ? 1 : 0, id).run();
        return json({ ok: true });
      }
      if (method === 'DELETE' && id) {
        await db.prepare('DELETE FROM vouchers WHERE code=?').bind(id).run();
        return json({ ok: true });
      }
    }

    if (a === 'orders') {
      if (method === 'POST') {
        const b = await body(request);
        const status = ['menunggu', 'lunas', 'batal'].includes(b.status) ? b.status : 'lunas';
        const ts = int(b.ts, 0, 4e12) || Date.now();
        const r = await createOrder(db, b, { web: false, status, ts });
        if (r.error) return fail(r.error, r.stock ? 409 : 400);
        return json({ ok: true, order: r.order });
      }
      if (method === 'PATCH' && id) {
        const b = await body(request);
        const o = await db.prepare('SELECT * FROM orders WHERE id=?').bind(id).first();
        if (!o) return fail('Transaksi tidak ditemukan.', 404);
        if (b.fs !== undefined) {
          if (!['baru', 'proses', 'selesai'].includes(b.fs)) return fail('Tahap pesanan tidak dikenal.');
          await db.prepare('UPDATE orders SET fs=? WHERE id=?').bind(b.fs, id).run();
        }
        if (b.status === undefined) return json({ ok: true });
        if (!['menunggu', 'lunas', 'batal'].includes(b.status)) return fail('Status tidak dikenal.');
        if (o.status !== b.status) {
          const items = JSON.parse(o.items || '[]');
          if (o.status !== 'batal' && b.status === 'batal') await giveStock(db, items);
          if (o.status === 'batal' && b.status !== 'batal') {
            const t = await takeStock(db, items);
            if (!t.ok) return fail(t.item.name + ': stok tidak cukup untuk mengaktifkan lagi (sisa ' + t.left + ').', 409);
          }
          await db.prepare('UPDATE orders SET status=? WHERE id=?').bind(b.status, id).run();
        }
        return json({ ok: true });
      }
      if (method === 'DELETE' && id) {
        const o = await db.prepare('SELECT * FROM orders WHERE id=?').bind(id).first();
        if (o) {
          if (o.status !== 'batal') await giveStock(db, JSON.parse(o.items || '[]'));
          await db.prepare('DELETE FROM orders WHERE id=?').bind(id).run();
        }
        return json({ ok: true });
      }
    }
    return fail('Tidak ditemukan.', 404);
  } catch (e) {
    return fail('Terjadi kesalahan di server: ' + (e && e.message ? e.message : e), 500);
  }
}
