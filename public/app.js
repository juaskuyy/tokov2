(function () {
'use strict';

var $ = function (s, r) { return (r || document).querySelector(s); };
var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var rp = function (n) { return 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID'); };
var num = function (v) { return Number(String(v == null ? '' : v).replace(/\D/g, '')) || 0; };
var CATS = { food: 'Makanan', digital: 'Produk Digital' };
function ic(d) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
var ICON = {
  cart: ic('<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.4 11.2a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L21 7H6"/>'),
  search: ic('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  plus: ic('<path d="M12 5v14M5 12h14"/>'),
  x: ic('<path d="M6 6l12 12M18 6 6 18"/>'),
  wa: ic('<path d="M21 12a9 9 0 0 1-13.4 7.8L3 21l1.3-4.4A9 9 0 1 1 21 12Z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.2-1.4-2-1-.9.7a3.6 3.6 0 0 1-1.6-1.6l.7-.9-1-2L9 9.5Z"/>'),
  bag: ic('<path d="M6 7h12l1 13H5L6 7Z"/><path d="M9 7a3 3 0 0 1 6 0"/>'),
  panel: ic('<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  queue: ic('<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>'),
  hist: ic('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>'),
  box: ic('<path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="m3 8 9 5 9-5M12 13v8"/>'),
  tag: ic('<path d="M3 12V4h8l10 10-8 8L3 12Z"/><circle cx="7.5" cy="8.5" r="1"/>'),
  chart: ic('<path d="M4 20V4M4 20h16M8 16l4-5 3 3 5-7"/>'),
  gear: ic('<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2L10 21h4l.6-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z"/>')
};

/* ---------- state ---------- */
var S = null;                       // pengaturan toko + produk dari server
var admin = false, configured = true;
var orders = [], vouchers = [], dataLoaded = false, dataErr = '';
var loadErr = '';
var toastT = 0;
var ui = {
  view: 'land', cat: 'all', sub: '', q: '', pay: '', name: '', note: '', cartOpen: false,
  nav: 'antrean', edit: null, editNew: false, delArm: '', fileTarget: null, per: '7', trx: null,
  vin: '', vcode: '', vres: null, placing: false, done: null, setDirty: false, loginErr: '', busy: false, pick: null
};
var cart = [];
try { cart = JSON.parse(localStorage.getItem('cart_v3') || '[]'); if (!Array.isArray(cart)) cart = []; } catch (e) { cart = []; }
function saveCart() { try { localStorage.setItem('cart_v3', JSON.stringify(cart)); } catch (e) {} }


/* ---------- api ---------- */
function api(method, path, body, raw) {
  var opt = { method: method, credentials: 'same-origin', headers: {} };
  if (raw) { opt.body = raw; opt.headers['content-type'] = raw.type; }
  else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['content-type'] = 'application/json'; }
  return fetch('/api/' + path, opt).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok) { var e = new Error(j.error || 'Terjadi kesalahan, coba lagi.'); e.status = r.status; throw e; }
      return j;
    });
  });
}
function loadStore() {
  return api('GET', 'store').then(function (j) {
    S = j.settings; S.products = j.products; loadErr = '';
    document.title = S.shop;
  }).catch(function (e) { loadErr = e.message || 'Toko belum bisa dimuat.'; });
}
function loadAdminData() {
  return api('GET', 'admin/data').then(function (j) {
    orders = j.orders; vouchers = j.vouchers; dataLoaded = true; dataErr = '';
  }).catch(function (e) {
    if (e.status === 401) { admin = false; }
    dataErr = e.message;
  });
}



/* ---------- helpers ---------- */
var prod = function (id) { return S.products.filter(function (p) { return p.id === id; })[0]; };
var unit = function (p) { return (p.promo > 0 && p.promo < p.price) ? p.promo : p.price; };
var pct = function (p) { return unit(p) < p.price ? Math.round((1 - unit(p) / p.price) * 100) : 0; };
var avail = function (p) { return !p.out && (p.stock === null || p.stock > 0); };
var imgSrc = function (id) { return '/api/img/' + encodeURIComponent(id); };
var mono = function (n) { return String(n).trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase(); };
function addOf(p, sel) { var t = 0; (p.variants || []).forEach(function (g, i) { var o = g.opts[sel[i] || 0]; if (o) t += o.add; }); return t; }
function optLabel(p, sel) { return (p.variants || []).map(function (g, i) { var o = g.opts[sel[i] || 0]; return g.name + ': ' + (o ? o.l : ''); }).join(', '); }
function lineKey(id, sel) { return id + '|' + sel.join('.'); }
function waNum() { var n = String(S.wa || '').replace(/\D/g, ''); if (n.indexOf('0') === 0) n = '62' + n.slice(1); else if (n.indexOf('8') === 0) n = '62' + n; return n; }
function waLink(t) { var n = waNum(); return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(t) : ''; }
function qtyProd(id) { return cart.reduce(function (a, c) { return a + (c.id === id ? c.qty : 0); }, 0); }
function lineQty(k) { var c = cart.filter(function (c) { return c.k === k; })[0]; return c ? c.qty : 0; }
function cartItems() {
  var left = {}, out = [];
  cart.forEach(function (c) {
    var p = prod(c.id); if (!p || !avail(p)) return;
    if (left[p.id] === undefined) left[p.id] = p.stock === null ? 99 : p.stock;
    var q = Math.min(c.qty, left[p.id], 99); if (q <= 0) return;
    left[p.id] -= q; c.qty = q;
    out.push({ c: c, p: p, u: unit(p) + addOf(p, c.sel) });
  });
  return out;
}
function cartCount() { return cartItems().reduce(function (a, x) { return a + x.c.qty; }, 0); }
function cartTotal() { return cartItems().reduce(function (a, x) { return a + x.u * x.c.qty; }, 0); }
function toast(msg) { var t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { t.hidden = true; }, 3800); }
function lock() { document.documentElement.classList.toggle('lock', ui.cartOpen || !!ui.pick); }
function thumb(p, extra) {
  return '<div class="thumb cat-' + esc(p.cat) + '"><span class="mono">' + esc(mono(p.name)) + '</span>' + (p.img ? '<img src="' + imgSrc(p.img) + '" alt="' + esc(p.name) + '" loading="lazy">' : '') + (extra || '') + '</div>';
}
function stepper(k, q) {
  return '<div class="step"><button data-act="dec" data-k="' + esc(k) + '" aria-label="Kurangi">−</button><span>' + q + '</span><button data-act="inc" data-k="' + esc(k) + '" aria-label="Tambah">+</button></div>';
}

/* ---------- kerangka ---------- */
var root = $('#root');
root.innerHTML = '<div id="land" hidden></div>'
  + '<div id="shopv" hidden><header id="hd"></header><div class="wrap"><div id="promo"></div><div id="tb"></div><main><div class="grid" id="grid"></div></main><footer id="ft"></footer></div><div id="bar"></div></div>'
  + '<div id="con" hidden></div>'
  + '<div class="sheet" id="cartSheet" hidden></div><div class="sheet modalw" id="modal" hidden></div>'
  + '<input type="file" id="fileIn" accept="image/*" hidden><div id="toast" role="status" hidden></div><div id="tip" hidden></div>';

/* ---------- pindah halaman ---------- */
function setView(v) {
  ui.view = v; ui.edit = null; ui.trx = null; ui.delArm = '';
  try { sessionStorage.setItem('jv', v === 'land' ? '' : (v === 'admin' ? 'shop' : v)); } catch (e) {}
  try { history.replaceState(null, '', v === 'admin' ? '#admin' : location.pathname + location.search); } catch (e) {}
  renderAll(); window.scrollTo(0, 0);
}

/* ---------- halaman awal ---------- */
function renderLand() {
  var n = S ? S.shop : '';
  $('#land').innerHTML = '<section class="land"><span class="eyebrow">' + esc(n || 'Selamat datang') + '</span>'
    + '<h1>Mau ke mana?</h1><p class="sub2">' + esc(S ? S.tagline : '') + '</p>'
    + '<div class="pick"><button class="pickc main" data-act="goshop"><span class="ic">' + ICON.bag + '</span><b>Saya Pembeli</b><span>Lihat menu dan pesan sekarang.</span><span class="go">Pesan sekarang →</span></button>'
    + '<button class="pickc" data-act="goadmin"><span class="ic">' + ICON.panel + '</span><b>Saya Admin</b><span>Kelola pesanan, produk, dan laporan.</span></button></div>'
    + '<small>' + esc(n) + ' · pesan lewat WhatsApp</small></section>';
}

/* ---------- tampilan pelanggan ---------- */
function renderHeader() {
  var n = S ? cartCount() : 0;
  $('#hd').innerHTML = '<div class="hrow"><div class="brandrow"><span class="logo">' + esc(S ? mono(S.shop) : '') + '</span><div class="brand"><h1>' + esc(S ? S.shop : 'Memuat...') + '</h1><p>' + esc(S ? S.tagline : '') + '</p></div></div><div class="hact">'
    + '<button class="btn icon cartbtn" data-act="cart" aria-label="Buka keranjang">' + ICON.cart + '<span class="cnt"' + (n ? '' : ' hidden') + '>' + n + '</span></button></div></div>';
  $('#promo').innerHTML = (S && S.promo) ? '<div class="banner"><b>Promo</b><span>' + esc(S.promo) + '</span></div>' : '';
  $('#ft').innerHTML = '<div class="ftrow"><span>Pesanan dikonfirmasi admin lewat WhatsApp.</span><span><button class="link" data-act="goland">Menu awal</button> · <button class="link" data-act="goadmin">Admin</button></span></div>';
}
function renderToolbar() {
  if (!S) { $('#tb').innerHTML = ''; return; }
  var tabs = [['all', 'Semua'], ['food', 'Makanan'], ['digital', 'Produk Digital'], ['promo', 'Promo']];
  var subs = (ui.cat === 'food' || ui.cat === 'digital') ? (S.subs[ui.cat] || []) : [];
  $('#tb').innerHTML = '<div class="shead"><span class="eyebrow">Pilih menu terbaik kami</span><h2>' + esc(S.shop) + ' Menu</h2></div>'
    + '<div class="search">' + ICON.search + '<input id="q" type="search" placeholder="Cari menu" aria-label="Cari produk" value="' + esc(ui.q) + '"></div>'
    + '<div class="seg" role="group" aria-label="Kategori">' + tabs.map(function (t) { return '<button class="pill' + (ui.cat === t[0] ? ' on' : '') + '" data-act="cat" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>'
    + (subs.length ? '<div class="chips">' + [''].concat(subs).map(function (s) { return '<button class="chip' + (ui.sub === s ? ' on' : '') + '" data-act="sub" data-v="' + esc(s) + '">' + (s || 'Semua') + '</button>'; }).join('') + '</div>' : '');
}
function card(p) {
  var d = pct(p), ok = avail(p), hasV = (p.variants || []).length > 0, q = qtyProd(p.id);
  var act;
  if (!ok) act = '<button class="btn sm" disabled>Habis</button>';
  else if (hasV) act = '<button class="addb" data-act="pick" data-id="' + esc(p.id) + '" aria-label="Pilih varian ' + esc(p.name) + '">' + ICON.plus + '</button>';
  else if (q) act = stepper(lineKey(p.id, []), q);
  else act = '<button class="addb" data-act="add" data-id="' + esc(p.id) + '" aria-label="Tambah ' + esc(p.name) + '">' + ICON.plus + '</button>';
  var ask = waNum() ? '<a class="ask" target="_blank" rel="noopener noreferrer" href="' + esc(waLink('Halo admin ' + S.shop + ', saya mau tanya soal ' + p.name)) + '">Tanya admin</a>' : '';
  var badges = (d ? '<span class="off">-' + d + '%</span>' : '') + (!ok ? '<div class="soldout">Stok habis</div>' : '');
  var stk = (ok && p.stock !== null && p.stock <= 5) ? '<span class="stk">Sisa ' + p.stock + '</span>' : '';
  var vn = (ok && hasV) ? '<span class="vnote">' + (q ? q + ' di keranjang · ' : '') + 'Ada pilihan varian</span>' : '';
  return '<article class="card cat-' + esc(p.cat) + '">' + thumb(p, badges)
    + '<div class="cbody"><span class="tag">' + esc(p.sub || CATS[p.cat]) + '</span><h3>' + esc(p.name) + '</h3>' + (p.desc ? '<p class="desc">' + esc(p.desc) + '</p>' : '')
    + '<div class="buy"><div class="price' + (d ? ' sale' : '') + '"><b>' + (hasV ? '' : '') + rp(unit(p)) + '</b>' + (d ? '<s>' + rp(p.price) + '</s>' : '') + '</div>' + act + stk + vn + ask + '</div></div></article>';
}
function renderGrid() {
  var g = $('#grid');
  if (!S) { g.innerHTML = '<div class="empty">' + (loadErr ? esc(loadErr) + '<br><br><button class="btn" data-act="reload">Coba lagi</button>' : 'Memuat toko...') + '</div>'; return; }
  var q = ui.q.trim().toLowerCase();
  var list = S.products.filter(function (p) {
    if (ui.cat === 'food' || ui.cat === 'digital') { if (p.cat !== ui.cat) return false; if (ui.sub && p.sub !== ui.sub) return false; }
    if (ui.cat === 'promo' && !pct(p)) return false;
    if (q && (p.name + ' ' + p.desc + ' ' + p.sub).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  g.innerHTML = list.length ? list.map(card).join('') : '<div class="empty">' + (S.products.length ? 'Produk tidak ditemukan. Coba kata lain atau pilih kategori lain.' : 'Produk segera hadir.') + '</div>';
}
function renderBar() {
  var n = S ? cartCount() : 0;
  $('#bar').innerHTML = (n && !ui.cartOpen && ui.view === 'shop') ? '<button class="barbtn" data-act="cart"><span>' + n + ' item di keranjang</span><b>Lihat · ' + rp(cartTotal()) + '</b></button>' : '';
  var c = $('.cnt'); if (c) { c.textContent = n; c.hidden = !n; }
}
function renderShop() { renderHeader(); renderToolbar(); renderGrid(); renderBar(); }

/* ---------- modal varian ---------- */
function openPick(id) {
  var p = prod(id); if (!p) return;
  ui.pick = { id: id, sel: (p.variants || []).map(function () { return 0; }), qty: 1 };
  renderModal();
}
function renderModal() {
  var el = $('#modal'), k = ui.pick; el.hidden = !k; lock();
  if (!k) { el.innerHTML = ''; return; }
  var p = prod(k.id); if (!p) { ui.pick = null; el.hidden = true; return; }
  var u = unit(p) + addOf(p, k.sel);
  el.innerHTML = '<div class="mcard" role="dialog" aria-label="Pilih varian ' + esc(p.name) + '"><div class="mh"><div><span class="eyebrow">' + esc(p.sub || CATS[p.cat]) + '</span><h3>' + esc(p.name) + '</h3></div><button class="btn icon" data-act="pclose" aria-label="Tutup">' + ICON.x + '</button></div>'
    + (p.desc ? '<p class="desc" style="-webkit-line-clamp:3">' + esc(p.desc) + '</p>' : '')
    + (p.variants || []).map(function (g, gi) {
      return '<div class="vg"><span class="gl">' + esc(g.name) + '</span><div class="vopts">' + g.opts.map(function (o, oi) {
        return '<button class="vo' + (k.sel[gi] === oi ? ' on' : '') + '" data-act="vsel" data-g="' + gi + '" data-i="' + oi + '">' + esc(o.l) + (o.add ? '<small>+' + rp(o.add) + '</small>' : '') + '</button>';
      }).join('') + '</div></div>';
    }).join('')
    + '<div class="mfoot"><div class="tt"><small>Total harga</small><b>' + rp(u * k.qty) + '</b></div><div class="step"><button data-act="vq" data-d="-1" aria-label="Kurangi">−</button><span>' + k.qty + '</span><button data-act="vq" data-d="1" aria-label="Tambah">+</button></div></div>'
    + '<button class="btn primary block" data-act="vadd">Tambah ke keranjang</button></div>';
}

/* ---------- keranjang ---------- */
function addLine(id, sel, q) {
  var p = prod(id); if (!p) return false;
  var k = lineKey(id, sel), c = cart.filter(function (c) { return c.k === k; })[0];
  var cap = p.stock === null ? 99 : p.stock, have = qtyProd(id);
  if (have + q > cap) { toast(p.stock !== null ? 'Stok ' + p.name + ' tersisa ' + p.stock + '.' : 'Maksimal 99.'); q = cap - have; if (q <= 0) return false; }
  if (c) c.qty += q; else cart.push({ k: k, id: id, sel: sel.slice(), qty: q, info: '' });
  return true;
}
function changeLine(k, d) {
  var c = cart.filter(function (c) { return c.k === k; })[0]; if (!c) return;
  if (d > 0) { if (!addLine(c.id, c.sel, 1)) return; }
  else { c.qty -= 1; if (c.qty <= 0) cart = cart.filter(function (x) { return x.k !== k; }); }
  afterCart();
}
function afterCart() {
  saveCart(); renderGrid(); renderBar(); if (ui.cartOpen) renderCart();
  if (ui.vcode) checkVoucher().then(function () { if (ui.cartOpen) renderCart(); });
}
function checkVoucher() {
  if (!ui.vcode) { ui.vres = null; return Promise.resolve(); }
  return api('POST', 'voucher', { code: ui.vcode, subtotal: cartTotal() }).then(function (j) {
    ui.vres = j.ok ? { ok: true, disc: j.discount, code: j.code, msg: 'Voucher ' + j.code + ' dipakai, hemat ' + rp(j.discount) + '.' } : { ok: false, disc: 0, msg: j.message || 'Kode voucher tidak berlaku.' };
  }).catch(function () { ui.vres = { ok: false, disc: 0, msg: 'Voucher belum bisa dicek. Coba lagi.' }; });
}
var voucherState = function () { return ui.vres || { ok: false, disc: 0, msg: '' }; };
function cartIssue() {
  var items = cartItems();
  if (!items.length) return 'Keranjang masih kosong.';
  if (!waNum()) return 'Nomor WhatsApp admin belum diatur.';
  if (!ui.name.trim()) return 'Isi nama kamu dulu.';
  for (var i = 0; i < items.length; i++) { var x = items[i]; if (x.p.info && !String(x.c.info).trim()) return 'Lengkapi "' + x.p.info + '" untuk ' + x.p.name + '.'; }
  if (!ui.pay) return 'Pilih cara pembayaran.';
  return '';
}
function payName() { if (ui.pay === 'ask') return 'Tanya admin dulu'; var m = S.pay.filter(function (x) { return x.id === ui.pay; })[0]; return m ? m.name : ''; }
function waTextFromOrder(o, payLabel) {
  var t = 'Halo admin ' + S.shop + ', saya mau pesan (No. ' + o.ref + '):\n\n';
  o.items.forEach(function (i, k) {
    t += (k + 1) + '. ' + i.name + ' x' + i.qty + ' = ' + rp(i.price * i.qty) + '\n';
    if (i.opts) t += '   ' + i.opts + '\n';
    if (i.info) { var p = prod(i.id); t += '   ' + (p && p.info ? p.info : 'Data') + ': ' + i.info + '\n'; }
  });
  t += '\nSubtotal: ' + rp(o.subtotal) + '\n';
  if (o.discount) t += 'Voucher ' + o.voucher + ': -' + rp(o.discount) + '\n';
  t += 'Total: ' + rp(o.total) + '\n';
  t += payLabel === 'Tanya admin dulu' ? 'Pembayaran: mau tanya admin dulu\n' : (payLabel ? 'Metode bayar: ' + payLabel + '\n' : '');
  if (ui.name.trim()) t += 'Nama: ' + ui.name.trim() + '\n';
  if (ui.note.trim()) t += 'Catatan: ' + ui.note.trim() + '\n';
  return t.trim();
}
function placeOrder() {
  if (ui.placing) return;
  var issue = cartIssue(); if (issue) { toast(issue); return; }
  ui.placing = true; renderCart();
  var w = null; try { w = window.open('about:blank', '_blank'); } catch (e) {}
  var items = cartItems().map(function (x) { return { id: x.p.id, qty: x.c.qty, info: x.c.info, sel: x.c.sel }; });
  var label = payName();
  var m = S.pay.filter(function (x) { return x.id === ui.pay; })[0];
  api('POST', 'order', { name: ui.name, note: ui.note, pay: label, voucher: (ui.vres && ui.vres.ok) ? ui.vres.code : '', items: items }).then(function (o) {
    var url = waLink(waTextFromOrder(o, label));
    ui.done = { ref: o.ref, total: o.total, url: url, m: m || null, ask: ui.pay === 'ask' };
    cart = []; saveCart(); ui.vcode = ''; ui.vin = ''; ui.vres = null; ui.placing = false;
    if (w && !w.closed) { try { w.location.href = url; } catch (e) {} }
    return loadStore();
  }).then(function () { renderAll(); }).catch(function (e) {
    if (w && !w.closed) { try { w.close(); } catch (x) {} }
    ui.placing = false; toast(e.message || 'Pesanan belum terkirim. Coba lagi.');
    loadStore().then(renderAll);
  });
}
function updateCta() {
  var go = $('#waGo'), hint = $('#cartHint'), ask = $('#askGo'); if (!go) return;
  var issue = cartIssue();
  if (issue || ui.placing) { go.setAttribute('aria-disabled', 'true'); hint.textContent = ui.placing ? 'Mengirim pesanan...' : issue; hint.className = 'hint' + (ui.placing ? '' : ' warn'); }
  else { go.removeAttribute('aria-disabled'); hint.textContent = 'Pesanan dicatat dan stok ditahan 24 jam. Lanjutkan di WhatsApp untuk pembayaran.'; hint.className = 'hint'; }
  if (ask) {
    var names = cartItems().map(function (x) { return x.p.name; }).join(', ');
    ask.href = waNum() ? waLink('Halo admin ' + S.shop + ', saya mau tanya dulu' + (names ? ' soal: ' + names : '') + '.') : '#';
    if (!waNum()) ask.setAttribute('aria-disabled', 'true'); else ask.removeAttribute('aria-disabled');
  }
}
function payDetail(m) {
  return '<div class="paybox">' + (m.detail ? '<pre>' + esc(m.detail) + '</pre><button class="btn sm" data-act="copy" data-t="' + esc(m.detail) + '">Salin detail</button>' : '<p>Detail pembayaran dikirim admin lewat WhatsApp setelah pesanan masuk.</p>') + (m.img ? '<img src="' + imgSrc(m.img) + '" alt="Kode bayar ' + esc(m.name) + '">' : '') + '</div>';
}
function renderCart() {
  var el = $('#cartSheet'); el.hidden = !ui.cartOpen; lock();
  if (!ui.cartOpen) { renderBar(); return; }
  var body;
  if (ui.done) {
    var d = ui.done;
    body = '<div class="pbody"><div class="done"><div class="okmark">✓</div><h3>Pesanan ' + esc(d.ref) + ' tercatat</h3>'
      + '<p>Total <b>' + rp(d.total) + '</b>. Kirim pesan WhatsApp ke admin lalu selesaikan pembayaran. Pesanan yang belum dibayar dibatalkan otomatis setelah 24 jam.</p>'
      + (d.ask ? '' : (d.m ? '<div class="sec"><h3>Bayar lewat ' + esc(d.m.name) + '</h3>' + payDetail(d.m) + '</div>' : ''))
      + '<a class="btn primary block" target="_blank" rel="noopener noreferrer" href="' + esc(d.url) + '">' + ICON.wa + ' Buka WhatsApp</a>'
      + '<button class="btn block" data-act="donebtn">Selesai</button></div></div>';
  } else if (!S || !cartItems().length) {
    body = '<div class="pbody"><div class="empty" style="padding:40px 0">Keranjang masih kosong.</div><button class="btn primary" data-act="closecart">Lihat produk</button></div>';
  } else {
    var items = cartItems(), vs = voucherState(), sub = cartTotal();
    var m2 = S.pay.filter(function (x) { return x.id === ui.pay; })[0], detail = '';
    if (ui.pay === 'ask') detail = '<div class="paybox"><p>Kirim pesanan dulu, lalu tanyakan cara bayar langsung ke admin di chat.</p></div>';
    else if (m2) detail = payDetail(m2);
    body = '<div class="pbody"><div class="sec">' + items.map(function (x) {
      var p = x.p;
      return '<div class="ci">' + thumb(p) + '<div class="cinfo"><b>' + esc(p.name) + '</b>' + (p.variants && p.variants.length ? '<span class="sub">' + esc(optLabel(p, x.c.sel)) + '</span>' : '') + '<span class="sub">' + rp(x.u) + ' × ' + x.c.qty + ' = ' + rp(x.u * x.c.qty) + '</span>'
        + (p.info ? '<label>' + esc(p.info) + '<input type="text" data-info="' + esc(x.c.k) + '" value="' + esc(x.c.info) + '" autocomplete="off"></label>' : '')
        + '<div class="crow">' + stepper(x.c.k, x.c.qty) + '<button class="link danger" data-act="rm" data-k="' + esc(x.c.k) + '">Hapus</button></div></div></div>';
    }).join('') + '</div>'
      + '<div class="sec"><h3>Data pemesan</h3><label>Nama<input type="text" id="cName" value="' + esc(ui.name) + '" autocomplete="name"></label><label>Catatan (opsional)<textarea id="cNote" rows="2">' + esc(ui.note) + '</textarea></label></div>'
      + '<div class="sec"><h3>Kode voucher</h3><div style="display:flex;gap:8px"><input type="text" id="cVoucher" value="' + esc(ui.vin) + '" placeholder="Masukkan kode" autocomplete="off" autocapitalize="characters" aria-label="Kode voucher" style="flex:1;min-width:0"><button class="btn" data-act="applyv">Pakai</button></div>' + (vs.msg ? '<p class="hint' + (vs.ok ? '' : ' warn') + '">' + esc(vs.msg) + '</p>' : '') + '</div>'
      + '<div class="sec"><h3>Pembayaran</h3><div class="payopts">' + S.pay.map(function (x) { return '<button class="pill' + (ui.pay === x.id ? ' on' : '') + '" data-act="pay" data-v="' + esc(x.id) + '">' + esc(x.name) + '</button>'; }).join('')
      + '<button class="pill' + (ui.pay === 'ask' ? ' on' : '') + '" data-act="pay" data-v="ask">Tanya admin dulu</button></div>' + detail + '</div></div>'
      + '<div class="pfoot">' + (vs.ok ? '<div class="total"><span>Subtotal</span><span>' + rp(sub) + '</span></div><div class="total"><span>Voucher ' + esc(vs.code) + '</span><span>-' + rp(vs.disc) + '</span></div>' : '') + '<div class="total"><span>Total</span><b>' + rp(sub - vs.disc) + '</b></div>'
      + '<a id="waGo" class="btn primary block" href="#" data-act="order">' + ICON.wa + ' Pesan lewat WhatsApp</a>'
      + '<a id="askGo" class="btn block" target="_blank" rel="noopener noreferrer">Tanya admin dulu</a><p id="cartHint" class="hint"></p></div>';
  }
  el.innerHTML = '<div class="panel" role="dialog" aria-label="Keranjang"><div class="phead"><h2>Order saya</h2><button class="btn icon" data-act="closecart" aria-label="Tutup">' + ICON.x + '</button></div>' + body + '</div>';
  updateCta(); renderBar();
}



/* ---------- admin: login ---------- */
function renderLogin(el) {
  el.innerHTML = '<section class="land"><span class="logo">' + esc(S ? mono(S.shop) : 'A') + '</span><h1>Masuk admin</h1>'
    + '<div class="cbox" style="width:100%;max-width:380px;text-align:left">'
    + (configured ? '<label>Kata sandi<input type="password" id="lpw" autocomplete="current-password"></label>' + (ui.loginErr ? '<p class="hint warn">' + esc(ui.loginErr) + '</p>' : '')
      + '<button class="btn primary" data-act="login"' + (ui.busy ? ' disabled' : '') + '>Masuk</button>'
      : '<p class="hint warn">Kata sandi admin belum diatur. Tambahkan variabel ADMIN_PASSWORD di Cloudflare (lihat panduan), lalu muat ulang.</p>')
    + '<button class="btn" data-act="goland">Kembali</button></div></section>';
  var f = $('#lpw'); if (f) f.focus();
}
function doLogin() {
  var pw = ($('#lpw') || {}).value || ''; if (!pw) return;
  ui.busy = true; ui.loginErr = ''; renderAdmin();
  api('POST', 'login', { password: pw }).then(function () { admin = true; ui.busy = false; return loadAdminData(); })
    .then(function () { ui.nav = 'antrean'; renderAll(); })
    .catch(function (e) { ui.busy = false; ui.loginErr = e.message; renderAdmin(); });
}
function doLogout() { api('POST', 'logout').catch(function () {}).then(function () { admin = false; ui.edit = null; ui.trx = null; orders = []; vouchers = []; dataLoaded = false; setView('land'); }); }

/* ---------- admin: antrean ---------- */
function activeQueue() {
  return orders.filter(function (t) { return (t.status === 'menunggu' || t.status === 'lunas') && t.fs !== 'selesai'; }).sort(function (a, b) { return a.ts - b.ts; });
}
function hhmm(ms) { return new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':'); }
function qCard(t) {
  var b1 = t.status === 'lunas' ? '<span class="badge ok">Lunas</span>' : '<span class="badge warn">Menunggu bayar</span>';
  var b2 = t.fs === 'proses' ? '<span class="badge">Diproses</span>' : '';
  var acts = '';
  if (t.status === 'menunggu') acts += '<button class="btn sm primary" data-act="qpaid" data-id="' + esc(t.id) + '">Tandai lunas</button>';
  if (t.fs !== 'proses') acts += '<button class="btn sm' + (t.status === 'lunas' ? ' primary' : '') + '" data-act="qproc" data-id="' + esc(t.id) + '">Proses</button>';
  else acts += '<button class="btn sm primary" data-act="qdone" data-id="' + esc(t.id) + '">Selesai</button>';
  acts += '<button class="btn sm danger" data-act="qcancel" data-id="' + esc(t.id) + '">' + (ui.delArm === 'q:' + t.id ? 'Yakin batal?' : 'Batal') + '</button>';
  return '<article class="qc"><div class="top"><div><span class="ref">#' + esc(t.ref) + '</span><div class="tm">' + hhmm(t.ts) + '</div><small class="sub">' + esc(t.name) + (t.pay ? ' · ' + esc(t.pay) : '') + '</small></div><div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">' + b1 + b2 + '</div></div>'
    + '<ul>' + (t.items || []).map(function (i) { return '<li><span>' + esc(i.qty) + '× ' + esc(i.name) + (i.opts ? '<small>' + esc(i.opts) + '</small>' : '') + (i.info ? '<small>' + esc(i.info) + '</small>' : '') + '</span></li>'; }).join('') + '</ul>'
    + (t.note ? '<small class="sub">Catatan: ' + esc(t.note) + '</small>' : '')
    + '<div class="tot"><span class="sub">Total' + (t.voucher ? ' (voucher ' + esc(t.voucher) + ')' : '') + '</span><b>' + rp(t.total) + '</b></div><div class="acts">' + acts + '</div></article>';
}
function pageQueue() {
  var q = activeQueue(), t0 = startOf(Date.now());
  var today = orders.filter(function (t) { return t.status === 'lunas' && t.ts >= t0; });
  var note = dataErr ? '<p class="hint warn">' + esc(dataErr) + '</p>' : (!dataLoaded ? '<p class="hint">Memuat pesanan...</p>' : '');
  return head('Kitchen console', 'Antrean Aktif', q.length + ' pesanan menunggu diproses. Halaman ini menyegarkan diri tiap 20 detik.')
    + note + (q.length ? '<div class="qgrid">' + q.map(qCard).join('') + '</div>' : (dataLoaded ? '<div class="cbox qempty">Tidak ada antrean. Pesanan baru dari website muncul di sini otomatis.</div>' : ''))
    + '<div class="darkbar"><div><small>Penjualan lunas hari ini</small><b>' + rp(sumBy(today, function (t) { return t.total; })) + '</b><small style="margin-top:4px;letter-spacing:.1em">' + today.length + ' transaksi</small></div><button class="btn" data-act="nav" data-v="laporan">Laporan</button></div>';
}
function head(eyebrow, title, sub) { return '<div class="chead"><span class="eyebrow">' + esc(eyebrow) + '</span><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>'; }
function patchOrder(id, body, msg) {
  return api('PATCH', 'admin/orders/' + id, body).then(function () { return Promise.all([loadAdminData(), loadStore()]); })
    .then(function () { renderAll(); if (msg) toast(msg); }).catch(function (e) { toast(e.message); loadAdminData().then(renderAdmin); });
}

/* ---------- admin: produk ---------- */
function subOptions(cat, cur) {
  var l = (S.subs[cat] || []).slice(); if (cur && l.indexOf(cur) < 0) l.push(cur);
  return '<option value="">Tanpa sub-kategori</option>' + l.map(function (s) { return '<option value="' + esc(s) + '"' + (s === cur ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('');
}
function stockText(p) { return p.stock === null ? 'Stok tanpa batas' : 'Stok ' + p.stock; }
function adminList() {
  var anyDemo = S.products.some(function (p) { return p.demo; });
  return (anyDemo ? '<p class="hint">Produk bertanda "Contoh" hanya isian awal. Ubah atau hapus sebelum toko dibagikan.</p>' : '')
    + '<button class="btn primary" data-act="padd">' + ICON.plus + ' Tambah produk</button>'
    + '<div class="alist">' + (S.products.length ? S.products.map(function (p) {
      var armed = ui.delArm === p.id;
      return '<div class="arow">' + thumb(p) + '<div class="ainfo"><b>' + esc(p.name) + '</b><span class="sub">' + (p.demo ? '<span class="flag">Contoh</span>' : '') + (p.out ? '<span class="flag">Habis</span>' : '') + esc(CATS[p.cat]) + (p.sub ? ' · ' + esc(p.sub) : '') + '</span><span class="sub">' + rp(unit(p)) + (pct(p) ? ' (normal ' + rp(p.price) + ')' : '') + ' · ' + stockText(p) + '</span>'
        + ((p.variants || []).length ? '<span class="sub">Varian: ' + esc(p.variants.map(function (g) { return g.name + ' (' + g.opts.length + ')'; }).join(', ')) + '</span>' : '') + '</div>'
        + '<div class="abtns"><button class="btn sm" data-act="pedit" data-id="' + esc(p.id) + '">Edit</button><button class="btn sm' + (armed ? ' primary' : '') + '" data-act="pdel" data-id="' + esc(p.id) + '">' + (armed ? 'Yakin hapus?' : 'Hapus') + '</button></div></div>';
    }).join('') : '<p class="hint">Belum ada produk.</p>') + '</div>';
}
function imgPrev(p) { return thumb({ name: p.name || '?', cat: p.cat, img: p.img }); }
function optText(g) { return g.opts.map(function (o) { return o.l + (o.add ? ' +' + o.add : ''); }).join('\n'); }
function adminForm() {
  var p = ui.edit, vs = (p.variants || []).slice(0, 3);
  while (vs.length < 3) vs.push({ name: '', opts: [] });
  return '<button class="link" data-act="pback">← Kembali ke daftar</button><h3>' + (ui.editNew ? 'Tambah produk' : 'Edit produk') + '</h3>'
    + '<div class="imgbox"><div id="imgPrev">' + imgPrev(p) + '</div><div class="sec"><button class="btn sm" data-act="pimg">Pilih foto</button>' + (p.img ? '<button class="btn sm" data-act="pimgrm">Hapus foto</button>' : '') + '<p class="hint">Foto otomatis dikecilkan agar halaman tetap ringan.</p></div></div>'
    + '<label>Nama produk<input type="text" id="f_name" value="' + esc(p.name) + '"></label>'
    + '<div class="two"><label>Kategori<select id="f_cat"><option value="food"' + (p.cat === 'food' ? ' selected' : '') + '>Makanan</option><option value="digital"' + (p.cat === 'digital' ? ' selected' : '') + '>Produk Digital</option></select></label>'
    + '<label>Sub-kategori<select id="f_sub">' + subOptions(p.cat, p.sub) + '</select></label></div>'
    + '<div class="two"><label>Harga normal (Rp)<input type="text" inputmode="numeric" id="f_price" value="' + (p.price || '') + '"></label>'
    + '<label>Harga promo (Rp)<input type="text" inputmode="numeric" id="f_promo" value="' + (p.promo || '') + '" placeholder="Kosongkan jika tidak promo"></label></div>'
    + '<label>Stok<input type="text" inputmode="numeric" id="f_stock" value="' + (p.stock === null || p.stock === undefined ? '' : p.stock) + '" placeholder="Kosongkan jika tanpa batas"></label>'
    + '<p class="hint">Stok berkurang otomatis saat pesanan masuk dan kembali jika pesanan dibatalkan. Untuk produk digital yang tidak terbatas, kosongkan saja.</p>'
    + '<label>Deskripsi<textarea id="f_desc" rows="3">' + esc(p.desc) + '</textarea></label>'
    + '<div class="vbox"><b>Varian (opsional)</b><p class="hint">Contoh grup "Ukuran" dengan pilihan satu per baris. Untuk pilihan yang lebih mahal, tulis tambahan harga di belakangnya, misalnya <b>Large +4000</b>. Pembeli wajib memilih satu pilihan per grup.</p>'
    + vs.map(function (g, i) { return '<label>Nama grup ' + (i + 1) + '<input type="text" data-vname="' + i + '" value="' + esc(g.name) + '" placeholder="' + (i === 0 ? 'Ukuran' : i === 1 ? 'Suhu' : 'Durasi') + '"></label><label>Pilihan (satu per baris)<textarea data-vopts="' + i + '" rows="3">' + esc(optText(g)) + '</textarea></label>'; }).join('') + '</div>'
    + '<label>Data yang diminta dari pembeli (opsional)<input type="text" id="f_info" value="' + esc(p.info) + '" placeholder="Contoh: ID Game + Server, atau Email akun"></label>'
    + '<label class="chk"><input type="checkbox" id="f_out"' + (p.out ? ' checked' : '') + '> Tandai habis (abaikan stok)</label>'
    + '<button class="btn primary" data-act="psave"' + (ui.busy ? ' disabled' : '') + '>Simpan produk</button>';
}
function readVariants() {
  var out = [];
  root.querySelectorAll('[data-vname]').forEach(function (el) {
    var i = el.dataset.vname, name = el.value.trim(), ta = root.querySelector('[data-vopts="' + i + '"]'), opts = [];
    ((ta && ta.value) || '').split('\n').forEach(function (line) {
      line = line.trim(); if (!line) return;
      var m = line.match(/^(.*?)\s*\+\s*([\d.,]+)\s*$/);
      opts.push(m && m[1] ? { l: m[1].trim(), add: num(m[2]) } : { l: line, add: 0 });
    });
    if (name && opts.length) out.push({ name: name, opts: opts });
  });
  return out;
}
function readForm() {
  var p = ui.edit, sv = $('#f_stock').value.trim();
  p.name = $('#f_name').value.trim(); p.cat = $('#f_cat').value; p.sub = $('#f_sub').value;
  p.price = num($('#f_price').value); p.promo = num($('#f_promo').value);
  p.stock = sv === '' ? null : num(sv);
  p.desc = $('#f_desc').value.trim(); p.info = $('#f_info').value.trim(); p.out = $('#f_out').checked;
  p.variants = readVariants();
}
function saveProduct() {
  readForm(); var p = ui.edit;
  if (!p.name) { toast('Isi nama produk dulu.'); return; }
  if (!p.price) { toast('Isi harga normal dulu.'); return; }
  if (p.promo && p.promo >= p.price) { toast('Harga promo harus lebih kecil dari harga normal.'); return; }
  ui.busy = true; renderAdmin();
  var body = { name: p.name, cat: p.cat, sub: p.sub, price: p.price, promo: p.promo, desc: p.desc, img: p.img, info: p.info, stock: p.stock, out: p.out, variants: p.variants };
  (ui.editNew ? api('POST', 'admin/products', body) : api('PUT', 'admin/products/' + p.id, body)).then(function () {
    return loadStore();
  }).then(function () { ui.busy = false; ui.edit = null; ui.editNew = false; renderAll(); toast('Produk tersimpan.'); })
    .catch(function (e) { ui.busy = false; renderAdmin(); toast(e.message); });
}

/* ---------- admin: gambar ---------- */

function shrink(file, png) {
  return createImageBitmap(file).then(function (bmp) {
    var r = Math.min(1, 1000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * r)); c.height = Math.max(1, Math.round(bmp.height * r));
    var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise(function (res) { c.toBlob(function (b) { res(b || file); }, png ? 'image/png' : 'image/jpeg', 0.82); });
  }).catch(function () { return file; });
}
$('#fileIn').addEventListener('change', function () {
  var fi = this, f = fi.files[0]; fi.value = '';
  if (!f || !ui.fileTarget) return;
  if (!/^image\//.test(f.type)) { toast('Pilih file gambar.'); return; }
  var t = ui.fileTarget; toast('Mengunggah foto...');
  shrink(f, t.kind === 'qris').then(function (b) { return api('POST', 'admin/upload', undefined, b); }).then(function (r) {
    if (t.kind === 'product') { if (ui.edit) { readForm(); ui.edit.img = r.id; renderAdmin(); } }
    else { S.pay.forEach(function (x) { if (x.id === t.id) x.img = r.id; }); ui.setDirty = true; renderAdmin(); }
    toast('Foto terunggah.');
  }).catch(function (e) { toast(e.message || 'Gagal mengunggah foto.'); });
});


/* ---------- admin: pengaturan ---------- */
function adminSettings() {
  return '<div class="sec"><h3>Info toko</h3>'
    + '<label>Nama toko<input type="text" data-set="shop" value="' + esc(S.shop) + '"></label>'
    + '<label>Slogan<input type="text" data-set="tagline" value="' + esc(S.tagline) + '"></label>'
    + '<label>Nomor WhatsApp admin<input type="tel" data-set="wa" value="' + esc(S.wa) + '" placeholder="08123456789 atau 628123456789"></label>'
    + '<label>Banner promo (kosongkan untuk menyembunyikan)<textarea data-set="promo" rows="2">' + esc(S.promo) + '</textarea></label></div>'
    + '<div class="sec"><h3>Sub-kategori</h3><p class="hint">Pisahkan dengan koma.</p>'
    + '<label>Makanan<input type="text" data-subs="food" value="' + esc(S.subs.food.join(', ')) + '"></label>'
    + '<label>Produk digital<input type="text" data-subs="digital" value="' + esc(S.subs.digital.join(', ')) + '"></label></div>'
    + '<div class="sec"><h3>Metode pembayaran</h3><p class="hint">Tulis nomor rekening atau e-wallet beserta nama pemilik. Pelanggan melihatnya saat memilih metode.</p>'
    + S.pay.map(function (x) {
      return '<div class="pm"><label>Nama metode<input type="text" data-payf="name" data-pid="' + esc(x.id) + '" value="' + esc(x.name) + '"></label>'
        + '<label>Detail<textarea data-payf="detail" data-pid="' + esc(x.id) + '" rows="3" placeholder="Contoh: DANA 08123456789 a.n. Nama Anda">' + esc(x.detail) + '</textarea></label>'
        + (x.img ? '<img src="' + imgSrc(x.img) + '" alt="Gambar pembayaran">' : '')
        + '<div class="abtns" style="justify-content:flex-start"><button class="btn sm" data-act="payimg" data-id="' + esc(x.id) + '">' + (x.img ? 'Ganti gambar QRIS' : 'Unggah gambar QRIS') + '</button>' + (x.img ? '<button class="btn sm" data-act="payimgrm" data-id="' + esc(x.id) + '">Hapus gambar</button>' : '')
        + '<button class="btn sm danger" data-act="rmpay" data-id="' + esc(x.id) + '">Hapus metode</button></div></div>';
    }).join('') + '<button class="btn" data-act="addpay">' + ICON.plus + ' Tambah metode</button></div>'
    + '<p class="dirty' + (ui.setDirty ? '' : ' ok') + '" id="setNote">' + (ui.setDirty ? 'Ada perubahan pengaturan yang belum disimpan.' : 'Pengaturan sudah tersimpan.') + '</p>'
    + '<button class="btn primary" data-act="saveset"' + (ui.busy ? ' disabled' : '') + '>Simpan pengaturan</button>';
}
function saveSettings() {
  ui.busy = true; renderAdmin();
  api('PUT', 'admin/settings', { shop: S.shop, tagline: S.tagline, wa: S.wa, promo: S.promo, subs: S.subs, pay: S.pay }).then(function () {
    return loadStore();
  }).then(function () { ui.busy = false; ui.setDirty = false; renderAll(); toast('Pengaturan tersimpan.'); })
    .catch(function (e) { ui.busy = false; renderAdmin(); toast(e.message); });
}


/* ---------- admin: voucher ---------- */
function vText(v) { return (v.type === 'pct' ? 'Diskon ' + v.value + '%' : 'Potongan ' + rp(v.value)) + (v.min ? ' · minimal belanja ' + rp(v.min) : ''); }
function voucherFor(code) { code = String(code || '').trim().toUpperCase(); return vouchers.filter(function (v) { return v.code === code; })[0]; }
function discountOf(v, sub) { if (!v || sub < (v.min || 0)) return 0; return v.type === 'pct' ? Math.min(sub, Math.floor(sub * v.value / 100)) : Math.min(sub, v.value); }
function adminVoucher() {
  var rows = vouchers.map(function (v) {
    var armed = ui.delArm === 'v:' + v.code;
    return '<div class="vrow"><div class="ainfo"><b>' + esc(v.code) + '</b><span class="sub">' + (v.demo ? '<span class="flag">Contoh</span>' : '') + '<span class="flag">' + (v.active ? 'Aktif' : 'Nonaktif') + '</span>' + esc(vText(v)) + '</span><span class="sub">Dipakai di ' + v.used + ' transaksi</span></div>'
      + '<div class="abtns"><button class="btn sm" data-act="vtoggle" data-id="' + esc(v.code) + '">' + (v.active ? 'Nonaktifkan' : 'Aktifkan') + '</button><button class="btn sm' + (armed ? ' primary' : '') + '" data-act="vdel" data-id="' + esc(v.code) + '">' + (armed ? 'Yakin hapus?' : 'Hapus') + '</button></div></div>';
  }).join('');
  return '<p class="hint">Pelanggan memasukkan kode di keranjang. Kode dicek di server, jadi daftar voucher tidak terlihat oleh pelanggan.</p>'
    + '<div class="pm"><h3>Tambah voucher</h3><div class="two"><label>Kode<input type="text" id="v_code" placeholder="HEMAT10" autocapitalize="characters" autocomplete="off"></label><label>Jenis<select id="v_type"><option value="pct">Persen (%)</option><option value="rp">Potongan Rupiah</option></select></label></div>'
    + '<div class="two"><label>Nilai<input type="text" inputmode="numeric" id="v_val" placeholder="10 atau 5000"></label><label>Minimal belanja (Rp)<input type="text" inputmode="numeric" id="v_min" placeholder="0"></label></div><button class="btn primary" data-act="vadd">Tambah voucher</button></div>'
    + '<div class="alist">' + (rows || '<p class="hint">Belum ada voucher.</p>') + '</div>';
}
function addVoucher() {
  var code = (($('#v_code') || {}).value || '').trim().toUpperCase(), type = $('#v_type').value, val = num($('#v_val').value), min = num($('#v_min').value);
  api('POST', 'admin/vouchers', { code: code, type: type, value: val, min: min }).then(loadAdminData).then(function () { renderAdmin(); toast('Voucher ditambahkan.'); }).catch(function (e) { toast(e.message); });
}


var DAY = 864e5;
var PERIODS = [['1', 'Hari ini'], ['7', '7 hari'], ['30', '30 hari'], ['all', 'Semua']];
function startOf(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
function fmtDay(ms) { return new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }); }
function fmtDT(ms) { return new Date(ms).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
function localInput(ms) { var d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }
function periodStart() { return ui.per === 'all' ? 0 : startOf(Date.now()) - (Number(ui.per) - 1) * DAY; }
function inPeriod() { var t0 = periodStart(); return orders.filter(function (t) { return t.ts >= t0; }); }
function sumBy(a, f) { return a.reduce(function (s, x) { return s + (Number(f(x)) || 0); }, 0); }
function buckets(list) {
  var out = [], now = Date.now(), i;
  if (ui.per === '1') { var s = startOf(now); for (i = 0; i < 24; i++) out.push({ t0: s + i * 36e5, t1: s + (i + 1) * 36e5, label: (i < 10 ? '0' : '') + i + ':00', v: 0, n: 0 }); }
  else { var n = ui.per === 'all' ? 30 : Number(ui.per), s0 = startOf(now) - (n - 1) * DAY; for (i = 0; i < n; i++) out.push({ t0: s0 + i * DAY, t1: s0 + (i + 1) * DAY, label: fmtDay(s0 + i * DAY), v: 0, n: 0 }); }
  list.forEach(function (t) { if (t.status !== 'lunas') return; for (var k = 0; k < out.length; k++) { if (t.ts >= out[k].t0 && t.ts < out[k].t1) { out[k].v += Number(t.total) || 0; out[k].n++; break; } } });
  return out;
}
function barsChart(bk) {
  var max = Math.max.apply(null, bk.map(function (b) { return b.v; }).concat([0]));
  return '<div class="bars" role="img" aria-label="Pendapatan lunas per ' + (ui.per === '1' ? 'jam' : 'hari') + '">' + bk.map(function (b) {
    return '<div class="bar' + (b.v ? '' : ' zero') + '" style="height:' + (b.v ? Math.max(3, Math.round(b.v / max * 100)) : 0) + '%" data-tip="' + esc(b.label + ': ' + rp(b.v) + (b.n ? ' · ' + b.n + ' transaksi' : '')) + '"></div>'; }).join('')
    + '</div><div class="axis"><span>' + esc(bk[0].label) + '</span><span>Tertinggi ' + rp(max) + '</span><span>' + esc(bk[bk.length - 1].label) + '</span></div>';
}
function hbars(rows) {
  var max = Math.max.apply(null, rows.map(function (r) { return r.value; }).concat([1]));
  return '<div class="hb">' + rows.map(function (r) { return '<div class="hbr" data-tip="' + esc(r.label + ': ' + r.text) + '"><span class="t">' + esc(r.label) + '</span><span class="v">' + esc(r.text) + '</span><div class="track"><div class="fill" style="width:' + Math.max(1, Math.round(r.value / max * 100)) + '%' + (r.color ? ';background:' + r.color : '') + '"></div></div></div>'; }).join('') + '</div>';
}

function txRow(t) {
  var armed = ui.delArm === 't:' + t.id;
  var items = (t.items || []).map(function (i) { return esc(i.name) + (i.opts ? ' [' + esc(i.opts) + ']' : '') + ' ×' + esc(i.qty) + (i.info ? ' (' + esc(i.info) + ')' : ''); }).join(', ');
  function opt(v, l) { return '<option value="' + v + '"' + (t.status === v ? ' selected' : '') + '>' + l + '</option>'; }
  return '<div class="tx"><div class="txh"><b>' + esc(t.name) + '</b><span class="amt">' + rp(t.total) + '</span></div>'
    + '<span class="sub">' + fmtDT(t.ts) + (t.ref ? ' · ' + esc(t.ref) : '') + (t.pay ? ' · ' + esc(t.pay) : '') + (t.voucher ? ' · voucher ' + esc(t.voucher) : '') + (t.source === 'web' ? ' · dari website' : '') + (t.fs === 'selesai' ? ' · selesai' : t.fs === 'proses' ? ' · diproses' : '') + '</span>'
    + '<span class="sub" style="overflow-wrap:anywhere">' + items + '</span>' + (t.note ? '<span class="sub">Catatan: ' + esc(t.note) + '</span>' : '')
    + '<div class="txc"><select data-tstatus="' + esc(t.id) + '" aria-label="Status transaksi">' + opt('menunggu', 'Menunggu bayar') + opt('lunas', 'Lunas') + opt('batal', 'Batal') + '</select>'
    + '<button class="btn sm' + (armed ? ' primary' : '') + '" data-act="tdel" data-id="' + esc(t.id) + '">' + (armed ? 'Yakin hapus?' : 'Hapus') + '</button></div></div>';
}
function periodBar() { return '<div class="seg" role="group" aria-label="Periode">' + PERIODS.map(function (x) { return '<button class="pill' + (ui.per === x[0] ? ' on' : '') + '" data-act="per" data-v="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>'; }
function loadNote() { var n = dataErr ? dataErr : (!dataLoaded ? 'Memuat transaksi...' : ''); return n ? '<p class="hint">' + esc(n) + '</p>' : ''; }
function pageRiwayat() {
  if (ui.trx) return trxForm();
  var L = inPeriod();
  return head('Order history', 'Riwayat Pesanan', 'Semua pesanan dari website dan yang Anda catat sendiri.') + periodBar()
    + '<div class="abtns" style="justify-content:flex-start"><button class="btn primary sm" data-act="tnew">' + ICON.plus + ' Catat transaksi</button><button class="btn sm" data-act="trefresh">Muat ulang</button><button class="btn sm" data-act="csv">Unduh CSV</button></div>'
    + loadNote() + '<div class="cbox">' + (L.length ? L.slice(0, 100).map(txRow).join('') + (L.length > 100 ? '<p class="hint">Menampilkan 100 terbaru. Unduh CSV untuk semuanya.</p>' : '') : '<p class="hint">Belum ada transaksi di periode ini.</p>') + '</div>';
}
function pageLaporan() {
  var L = inPeriod(), live = L.filter(function (t) { return t.status !== 'batal'; }), paid = L.filter(function (t) { return t.status === 'lunas'; }), wait = L.filter(function (t) { return t.status === 'menunggu'; });
  var rev = sumBy(paid, function (t) { return t.total; }), disc = sumBy(paid, function (t) { return t.discount; });
  var h = head('Financial report', 'Laporan Keuangan', 'Hanya transaksi berstatus Lunas yang dihitung sebagai pendapatan.') + periodBar() + loadNote()
    + '<div class="kpis">'
    + '<div class="kpi"><span>Transaksi</span><b>' + live.length + '</b><small>' + paid.length + ' lunas · ' + wait.length + ' menunggu</small></div>'
    + '<div class="kpi"><span>Pendapatan</span><b>' + rp(rev) + '</b><small>' + (disc ? 'Potongan voucher ' + rp(disc) : 'Dari transaksi lunas') + '</small></div>'
    + '<div class="kpi"><span>Rata-rata</span><b>' + (paid.length ? rp(rev / paid.length) : '-') + '</b><small>per transaksi lunas</small></div>'
    + '<div class="kpi"><span>Belum dibayar</span><b>' + rp(sumBy(wait, function (t) { return t.total; })) + '</b><small>' + wait.length + ' transaksi menunggu</small></div></div>'
    + '<div class="chartbox"><h3>' + (ui.per === '1' ? 'Pendapatan per jam' : ui.per === 'all' ? 'Pendapatan 30 hari terakhir' : 'Pendapatan per hari') + '</h3>' + barsChart(buckets(L)) + '</div>';
  if (paid.length) {
    var cat = { food: 0, digital: 0 }, pays = {}, tops = {};
    paid.forEach(function (t) {
      (t.items || []).forEach(function (i) { var v = (Number(i.price) || 0) * (Number(i.qty) || 0); cat[i.cat] = (cat[i.cat] || 0) + v; var k = i.id || i.name; tops[k] = tops[k] || { name: i.name, q: 0, v: 0 }; tops[k].q += Number(i.qty) || 0; tops[k].v += v; });
      var pk = t.pay || 'Lainnya'; pays[pk] = pays[pk] || { n: 0, v: 0 }; pays[pk].n++; pays[pk].v += Number(t.total) || 0;
    });
    h += '<div class="chartbox"><h3>Penjualan per kategori</h3>' + hbars([{ label: 'Makanan', value: cat.food || 0, text: rp(cat.food || 0), color: 'var(--food)' }, { label: 'Produk Digital', value: cat.digital || 0, text: rp(cat.digital || 0), color: 'var(--digital)' }]) + '<p class="hint">Sebelum potongan voucher.</p></div>'
      + '<div class="chartbox"><h3>Produk terlaris</h3>' + hbars(Object.keys(tops).map(function (k) { return tops[k]; }).sort(function (a, b) { return b.q - a.q; }).slice(0, 5).map(function (x) { return { label: x.name, value: x.q, text: x.q + ' terjual · ' + rp(x.v) }; })) + '</div>'
      + '<div class="chartbox"><h3>Metode pembayaran</h3>' + hbars(Object.keys(pays).sort(function (a, b) { return pays[b].v - pays[a].v; }).map(function (k) { return { label: k, value: pays[k].v, text: rp(pays[k].v) + ' · ' + pays[k].n + 'x' }; })) + '</div>';
  } else if (dataLoaded) { h += '<p class="hint">Belum ada transaksi lunas di periode ini. Rincian kategori, produk terlaris, dan metode bayar muncul setelah ada.</p>'; }
  return h;
}
function trxCalc() {
  var items = [];
  root.querySelectorAll('[data-tq]').forEach(function (el) { var p = prod(el.dataset.tq), q = num(el.value); if (p && q > 0) items.push({ id: p.id, name: p.name, qty: q, price: unit(p) + addOf(p, []) }); });
  var sub = sumBy(items, function (i) { return i.price * i.qty; });
  var vcode = ((($('#t_vcode') || {}).value) || '').trim().toUpperCase(), v = vcode ? voucherFor(vcode) : null, vok = !!(v && sub >= (v.min || 0) && sub > 0);
  var disc = vok ? discountOf(v, sub) : 0;
  return { items: items, sub: sub, vcode: vcode, vok: vok, disc: disc, total: sub - disc };
}
function updateTrxSum() {
  var c = trxCalc(), el = $('#t_sum'); if (!el) return;
  el.innerHTML = '<div class="total"><span>Subtotal</span><span>' + rp(c.sub) + '</span></div>' + (c.vcode ? '<div class="total"><span>Voucher ' + esc(c.vcode) + '</span><span>' + (c.vok ? '-' + rp(c.disc) : 'tidak berlaku') + '</span></div>' : '') + '<div class="total"><span>Total</span><b>' + rp(c.total) + '</b></div>';
}
function trxForm() {
  var payOpts = S.pay.map(function (x) { return '<option>' + esc(x.name) + '</option>'; }).join('') + '<option>Lainnya</option>';
  return '<button class="link" data-act="tback">← Kembali ke riwayat</button><h3>Catat transaksi</h3>'
    + '<p class="hint">Untuk pesanan di luar website, misalnya yang masuk langsung lewat WhatsApp. Stok produk ikut berkurang. Produk bervarian dicatat dengan pilihan pertama setiap grup.</p>'
    + '<div class="two"><label>Nama pembeli<input type="text" id="t_name" autocomplete="off"></label><label>No. pesanan (opsional)<input type="text" id="t_ref" autocomplete="off"></label></div>'
    + '<div class="two"><label>Metode bayar<select id="t_pay">' + payOpts + '</select></label><label>Status<select id="t_status"><option value="lunas">Lunas</option><option value="menunggu">Menunggu bayar</option><option value="batal">Batal</option></select></label></div>'
    + '<div class="two"><label>Waktu<input type="datetime-local" id="t_time" value="' + localInput(Date.now()) + '"></label><label>Kode voucher (opsional)<input type="text" id="t_vcode" autocapitalize="characters" autocomplete="off"></label></div>'
    + '<div class="sec"><h3>Produk yang dibeli</h3><div>' + S.products.map(function (p) { return '<div class="qrow"><div><b>' + esc(p.name) + '</b><div class="sub">' + rp(unit(p)) + ' · ' + stockText(p) + '</div></div><input type="text" inputmode="numeric" data-tq="' + esc(p.id) + '" placeholder="0" aria-label="Jumlah ' + esc(p.name) + '"></div>'; }).join('') + '</div></div>'
    + '<label>Catatan (opsional)<textarea id="t_note" rows="2"></textarea></label>'
    + '<div class="paybox" id="t_sum"></div><button class="btn primary" data-act="tsave"' + (ui.busy ? ' disabled' : '') + '>Simpan transaksi</button>';
}
function saveTrx() {
  var c = trxCalc(), name = $('#t_name').value.trim();
  if (!name) { toast('Isi nama pembeli.'); return; }
  if (!c.items.length) { toast('Isi jumlah minimal satu produk.'); return; }
  var ts = new Date($('#t_time').value).getTime(); if (!isFinite(ts)) ts = Date.now();
  ui.busy = true; renderAdmin();
  api('POST', 'admin/orders', { name: name, ref: $('#t_ref').value.trim(), pay: $('#t_pay').value, status: $('#t_status').value, ts: ts, voucher: c.vcode, note: $('#t_note').value.trim(), items: c.items.map(function (i) { return { id: i.id, qty: i.qty }; }) })
    .then(function () { return Promise.all([loadAdminData(), loadStore()]); })
    .then(function () { ui.busy = false; ui.trx = null; renderAll(); toast('Transaksi dicatat.'); })
    .catch(function (e) { ui.busy = false; renderAdmin(); toast(e.message); });
}
function csvCell(v) { var s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }
function exportCsv() {
  var L = inPeriod(); if (!L.length) { toast('Belum ada transaksi di periode ini.'); return; }
  var rows = [['Waktu', 'No pesanan', 'Nama', 'Metode bayar', 'Status', 'Tahap', 'Item', 'Subtotal', 'Potongan', 'Voucher', 'Total', 'Catatan', 'Sumber']];
  L.slice().reverse().forEach(function (t) { rows.push([new Date(t.ts).toLocaleString('id-ID'), t.ref, t.name, t.pay, t.status, t.fs, (t.items || []).map(function (i) { return i.name + (i.opts ? ' [' + i.opts + ']' : '') + ' x' + i.qty; }).join('; '), t.subtotal, t.discount, t.voucher, t.total, t.note, t.source]); });
  var csv = '﻿' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'transaksi-' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
}

/* ---------- admin: kerangka konsol ---------- */
var NAV = [['antrean', 'Antrean Aktif', 'queue'], ['riwayat', 'Riwayat Pesanan', 'hist'], ['produk', 'Manajemen Produk', 'box'], ['voucher', 'Voucher', 'tag'], ['laporan', 'Laporan Keuangan', 'chart'], ['set', 'Pengaturan', 'gear']];
function adminPage() {
  if (ui.nav === 'antrean') return pageQueue();
  if (ui.nav === 'riwayat') return pageRiwayat();
  if (ui.nav === 'laporan') return pageLaporan();
  if (ui.nav === 'voucher') return head('Promo', 'Voucher') + '<div class="cbox">' + adminVoucher() + '</div>';
  if (ui.nav === 'set') return head('Toko', 'Pengaturan') + '<div class="cbox">' + adminSettings() + '</div>';
  return head('Inventory system', 'Manajemen Produk') + '<div class="cbox">' + (ui.edit ? adminForm() : adminList()) + '</div>';
}
function renderAdmin() {
  var el = $('#con'); if (ui.view !== 'admin') { el.hidden = true; return; }
  el.hidden = false;
  if (!admin) { renderLogin(el); return; }
  var main = $('.cmain', el), top = main ? main.scrollTop : 0, y = window.scrollY;
  var n = activeQueue().length;
  el.innerHTML = '<div class="con"><aside class="side"><div class="sbrand"><span class="logo">' + esc(S ? mono(S.shop) : '') + '</span><b>' + esc(S ? S.shop : '') + '<small>Console</small></b></div>'
    + '<nav class="nav" aria-label="Menu admin">' + NAV.map(function (x) { return '<button class="nv' + (ui.nav === x[0] ? ' on' : '') + '" data-act="nav" data-v="' + x[0] + '">' + ICON[x[2]] + x[1] + (x[0] === 'antrean' && n ? '<i>' + n + '</i>' : '') + '</button>'; }).join('') + '</nav>'
    + '<div class="sfoot"><button class="btn sm" data-act="goshop">Lihat toko</button><button class="btn sm" data-act="logout">Keluar</button></div></aside>'
    + '<div class="cmain">' + adminPage() + '</div></div>';
  if (ui.nav === 'riwayat' && ui.trx) updateTrxSum();
  window.scrollTo(0, y);
}
function renderAll() {
  $('#land').hidden = ui.view !== 'land'; $('#shopv').hidden = ui.view !== 'shop';
  if (ui.view === 'land') renderLand();
  if (ui.view === 'shop') renderShop();
  renderAdmin();
  if (ui.cartOpen) renderCart();
  renderModal();
}


/* ---------- events ---------- */
function closeSheets() { ui.cartOpen = false; ui.done = null; ui.pick = null; renderCart(); renderModal(); renderBar(); }
function refreshData(then) { loadAdminData().then(function () { if (ui.view === 'admin' && !ui.edit && !ui.trx) renderAdmin(); if (then) then(); }); }
root.addEventListener('click', function (e) {
  var tg = e.target;
  if (tg.classList && tg.classList.contains('sheet')) { closeSheets(); return; }
  var t = tg.closest('[data-act]'); if (!t) return;
  if (t.getAttribute('aria-disabled') === 'true') { e.preventDefault(); return; }
  var a = t.dataset.act, id = t.dataset.id, v = t.dataset.v, k = t.dataset.k;
  switch (a) {
    case 'goshop': setView('shop'); break;
    case 'goland': setView('land'); break;
    case 'goadmin': ui.loginErr = ''; setView('admin'); if (admin && !dataLoaded) refreshData(); break;
    case 'reload': loadStore().then(renderAll); break;
    case 'cat': ui.cat = v; ui.sub = ''; renderToolbar(); renderGrid(); break;
    case 'sub': ui.sub = v; renderToolbar(); renderGrid(); break;
    case 'add': if (addLine(id, [], 1)) afterCart(); break;
    case 'inc': changeLine(k, 1); break;
    case 'dec': changeLine(k, -1); break;
    case 'rm': cart = cart.filter(function (c) { return c.k !== k; }); afterCart(); break;
    case 'cart': ui.cartOpen = true; renderCart(); break;
    case 'closecart': ui.cartOpen = false; ui.done = null; renderCart(); break;
    case 'donebtn': ui.done = null; ui.cartOpen = false; renderAll(); break;
    case 'pay': ui.pay = v; renderCart(); break;
    case 'applyv': ui.vin = (($('#cVoucher') || {}).value || '').trim().toUpperCase(); ui.vcode = ui.vin; checkVoucher().then(renderCart); break;
    case 'order': e.preventDefault(); placeOrder(); break;
    case 'copy':
      try { navigator.clipboard.writeText(t.dataset.t).then(function () { toast('Disalin.'); }, function () { toast('Tidak bisa menyalin. Pilih teksnya lalu salin manual.'); }); } catch (x) { toast('Tidak bisa menyalin. Pilih teksnya lalu salin manual.'); }
      break;
    case 'pick': openPick(id); break;
    case 'pclose': ui.pick = null; renderModal(); break;
    case 'vsel': ui.pick.sel[Number(t.dataset.g)] = Number(t.dataset.i); renderModal(); break;
    case 'vq': ui.pick.qty = Math.max(1, Math.min(99, ui.pick.qty + Number(t.dataset.d))); renderModal(); break;
    case 'vadd': {
      var pk = ui.pick; if (addLine(pk.id, pk.sel, pk.qty)) { ui.pick = null; renderModal(); afterCart(); toast('Masuk keranjang.'); }
      break;
    }
    case 'login': doLogin(); break;
    case 'logout': doLogout(); break;
    case 'nav':
      ui.nav = v; ui.edit = null; ui.trx = null; ui.delArm = ''; renderAdmin();
      if (v !== 'produk' && v !== 'set') refreshData();
      break;
    case 'qpaid': patchOrder(id, { status: 'lunas' }, 'Ditandai lunas.'); break;
    case 'qproc': patchOrder(id, { fs: 'proses' }); break;
    case 'qdone': patchOrder(id, { fs: 'selesai' }, 'Pesanan selesai.'); break;
    case 'qcancel':
      if (ui.delArm === 'q:' + id) { ui.delArm = ''; patchOrder(id, { status: 'batal' }, 'Pesanan dibatalkan, stok dikembalikan.'); }
      else { ui.delArm = 'q:' + id; renderAdmin(); }
      break;
    case 'padd': ui.edit = { id: '', name: '', cat: 'food', sub: '', price: 0, promo: 0, desc: '', img: '', info: '', out: false, stock: null, variants: [] }; ui.editNew = true; renderAdmin(); break;
    case 'pedit': ui.edit = JSON.parse(JSON.stringify(prod(id))); ui.editNew = false; renderAdmin(); break;
    case 'pback': ui.edit = null; renderAdmin(); break;
    case 'psave': saveProduct(); break;
    case 'pdel':
      if (ui.delArm === id) { ui.delArm = ''; api('DELETE', 'admin/products/' + id).then(loadStore).then(function () { cart = cart.filter(function (c) { return c.id !== id; }); saveCart(); renderAll(); toast('Produk dihapus.'); }).catch(function (er) { toast(er.message); }); }
      else { ui.delArm = id; renderAdmin(); }
      break;
    case 'pimg': readForm(); ui.fileTarget = { kind: 'product' }; $('#fileIn').click(); break;
    case 'pimgrm': readForm(); ui.edit.img = ''; renderAdmin(); break;
    case 'payimg': ui.fileTarget = { kind: 'qris', id: id }; $('#fileIn').click(); break;
    case 'payimgrm': S.pay.forEach(function (x) { if (x.id === id) x.img = ''; }); ui.setDirty = true; renderAdmin(); break;
    case 'addpay': S.pay.push({ id: 'm' + Date.now().toString(36), name: 'Metode baru', detail: '', img: '' }); ui.setDirty = true; renderAdmin(); break;
    case 'rmpay': S.pay = S.pay.filter(function (x) { return x.id !== id; }); if (ui.pay === id) ui.pay = ''; ui.setDirty = true; renderAdmin(); break;
    case 'saveset': saveSettings(); break;
    case 'per': ui.per = v; renderAdmin(); break;
    case 'tnew': ui.trx = {}; renderAdmin(); break;
    case 'tback': ui.trx = null; renderAdmin(); break;
    case 'tsave': saveTrx(); break;
    case 'trefresh': refreshData(); break;
    case 'tdel':
      if (ui.delArm === 't:' + id) { ui.delArm = ''; api('DELETE', 'admin/orders/' + id).then(function () { return Promise.all([loadAdminData(), loadStore()]); }).then(function () { renderAll(); toast('Transaksi dihapus.'); }).catch(function (er) { toast(er.message); }); }
      else { ui.delArm = 't:' + id; renderAdmin(); }
      break;
    case 'csv': exportCsv(); break;
    case 'vadd': addVoucher(); break;
    case 'vtoggle': { var vv = voucherFor(id); if (vv) api('PATCH', 'admin/vouchers/' + encodeURIComponent(id), { active: !vv.active }).then(loadAdminData).then(renderAdmin).catch(function (er) { toast(er.message); }); break; }
    case 'vdel':
      if (ui.delArm === 'v:' + id) { ui.delArm = ''; api('DELETE', 'admin/vouchers/' + encodeURIComponent(id)).then(loadAdminData).then(renderAdmin).catch(function (er) { toast(er.message); }); }
      else { ui.delArm = 'v:' + id; renderAdmin(); }
      break;
  }
});
function dirtyNote() { var n = $('#setNote'); if (n) { n.className = 'dirty'; n.textContent = 'Ada perubahan pengaturan yang belum disimpan.'; } }
root.addEventListener('input', function (e) {
  var t = e.target;
  if (t.id === 'q') { ui.q = t.value; renderGrid(); return; }
  if (t.id === 'cName') { ui.name = t.value; updateCta(); return; }
  if (t.id === 'cNote') { ui.note = t.value; updateCta(); return; }
  if (t.id === 'cVoucher') { ui.vin = t.value.toUpperCase(); return; }
  if (t.dataset && t.dataset.info) { var c = cart.filter(function (c) { return c.k === t.dataset.info; })[0]; if (c) { c.info = t.value; saveCart(); updateCta(); } return; }
  if (t.id === 't_vcode' || (t.dataset && t.dataset.tq !== undefined)) { updateTrxSum(); return; }
  if (t.dataset && t.dataset.set) { S[t.dataset.set] = t.value; ui.setDirty = true; dirtyNote(); return; }
  if (t.dataset && t.dataset.payf) { S.pay.forEach(function (x) { if (x.id === t.dataset.pid) x[t.dataset.payf] = t.value; }); ui.setDirty = true; dirtyNote(); return; }
});
root.addEventListener('change', function (e) {
  var t = e.target;
  if (t.dataset && t.dataset.tstatus) {
    if (['menunggu', 'lunas', 'batal'].indexOf(t.value) < 0) return;
    patchOrder(t.dataset.tstatus, { status: t.value });
    return;
  }
  if (t.id === 'f_cat' && ui.edit) { readForm(); ui.edit.sub = ''; $('#f_sub').innerHTML = subOptions(ui.edit.cat, ''); $('#imgPrev').innerHTML = imgPrev(ui.edit); return; }
  if (t.dataset && t.dataset.subs) {
    S.subs[t.dataset.subs] = t.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    ui.setDirty = true; ui.sub = ''; renderToolbar(); dirtyNote(); return;
  }
});
root.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'lpw') doLogin(); });
function posTip(e) { var tip = $('#tip'); var x = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8), y = e.clientY - tip.offsetHeight - 12; if (y < 4) y = e.clientY + 16; tip.style.left = Math.max(4, x) + 'px'; tip.style.top = y + 'px'; }
root.addEventListener('pointerover', function (e) { var t = e.target.closest && e.target.closest('[data-tip]'), tip = $('#tip'); if (!t) { tip.hidden = true; return; } tip.textContent = t.dataset.tip; tip.hidden = false; posTip(e); });
root.addEventListener('pointermove', function (e) { if (!$('#tip').hidden) posTip(e); });
root.addEventListener('pointerleave', function () { $('#tip').hidden = true; });
root.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'IMG') e.target.remove(); }, true);
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && (ui.cartOpen || ui.pick)) closeSheets(); });
window.addEventListener('hashchange', function () { if (location.hash === '#admin' && ui.view !== 'admin') { ui.view = 'admin'; renderAll(); if (admin && !dataLoaded) refreshData(); } });
setInterval(function () { if (ui.view === 'admin' && admin && ui.nav === 'antrean' && !document.hidden) refreshData(); }, 20000);

/* ---------- mulai ---------- */
var sv = ''; try { sv = sessionStorage.getItem('jv') || ''; } catch (e) {}
ui.view = location.hash === '#admin' ? 'admin' : (sv === 'shop' ? 'shop' : 'land');
renderAll();
Promise.all([
  loadStore(),
  api('GET', 'me').then(function (j) { admin = !!j.admin; configured = j.configured !== false; }).catch(function () {})
]).then(function () {
  cart = cart.filter(function (c) {
    var p = c && c.id && S && prod(c.id); if (!p || !(c.qty > 0) || !Array.isArray(c.sel)) return false;
    var vs = p.variants || []; if (c.sel.length !== vs.length) return false;
    return vs.every(function (g, i) { return g.opts[c.sel[i]]; });
  }).map(function (c) { return { k: lineKey(c.id, c.sel), id: c.id, sel: c.sel, qty: Math.min(99, c.qty | 0), info: String(c.info || '') }; });
  saveCart();
  renderAll();
  if (admin) refreshData();
});
})();
