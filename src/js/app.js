import { addLine, setQty, removeLine, totals, validateCoupon, searchProducts, filterSort, priceOf, dealIds, dealEndsAt, formatPrice, validateAddress, normalizePostcode, deliveryDate, createStorage, skuOf, splitSku, lineBlock } from './store.js';
import { createRemoteStorage } from './remote.js';
import { binHtml, MAX_QTY, card, ph, icon, esc, fill, price, priceBlock, perUnit } from './card.js';
// SERVER, LANG, T, CATS, PRODUCTS derleme sırasında başa eklenir
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const db = SERVER ? createRemoteStorage({ onFailure: serverFailure }) : createStorage();
if (SERVER) {
  T.e_store = T.server_error;
  T.co_place = T.server_place;
  try { await db.ready; } catch { serverUnavailable(); }
}
const firstOrder = () => !db.loadOrders().some(o => !SERVER || ['paid', 'authorized'].includes(o.status));
const byId = new Map(PRODUCTS.map(p => [p.id, p])), url = s => `/${LANG}/${s}`, money = c => formatPrice(c, LANG);
const now = () => new Date(), quote2 = p => priceOf(p, { products: PRODUCTS, now: now() });
let delivery = 'home';
const sum = () => totals(db.loadCart(), PRODUCTS, { now: now(), coupon: db.loadCoupon(), delivery, firstOrder: firstOrder() });
const say = m => { const t = $('[data-toast]'), top = $('dialog[open]') || document.body; if (t.parentElement !== top) top.append(t); // açık pencerenin arkasında kalmasın
  t.textContent = m; t.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => t.classList.remove('on'), 2600); };

// Düzeni kaydıran işlemden (panel açma, silme) hemen sonraki fazladan dokunuş alttaki öğeye düşmesin; klavye etkilenmez
let held = 0, tapX = 0, tapY = 0; const hold = (ms = 450) => { held = performance.now() + ms; };
document.addEventListener('click', e => {
  if (!e.detail) return; // yalnız aynı noktaya yapılan tekrar yutulur, başka yere bilerek basılan çalışır
  if (performance.now() < held && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 32) { e.preventDefault(); e.stopImmediatePropagation(); return hold(250); }
  tapX = e.clientX; tapY = e.clientY;
}, true);
// Sepet satırının kimliği: ürün kimliği, numaralı üründe kimlik~numara
const prod = sku => byId.get(splitSku(sku).id), lid = l => l.id || l.product.id, stop = sku => { const { id, size } = splitSku(sku); return lineBlock(byId.get(id), size); }, blocked = t => t.lines.some(l => stop(lid(l)));
const lineTags = l => `${l.product.cond ? `<span class="cond">${esc(l.product.cond)}</span>` : ''}${l.size ? `<span class="sz">${T.size} ${esc(l.size)}</span>` : ''}`;
// Ürün sayfasında seçilen numara; seçilmediyse uyarır ve null döner
function chosen(id) {
  if (!byId.get(id).sizes) return id; const r = $('.sizes :checked'); if (r) return skuOf(id, r.value);
  $('[data-sizeerr]').textContent = T.e_size; const i = $('.sizes input:not(:disabled)'); i.focus(); i.closest('.sizes').scrollIntoView({ block: 'center' }); return null;
}
const put = c => db.saveCart(c) || (say(T.e_store), false);

// Teslim günü: pazar ve tatiller atlanır, 23.00'ten sonra bir gün kayar
function eta(days) {
  const d = deliveryDate(days, now());
  const tm = now(); tm.setDate(tm.getDate() + 1);
  return { date: d, soon: d.toDateString() === tm.toDateString(), text: d.toLocaleDateString(T.locale, { weekday: 'short', day: 'numeric', month: 'short' }) };
}
const FREE = 2900;
const fastText = () => { const e = eta(1); return e.soon ? T.express : fill(T.express_on, { d: e.text }); }; // yarın teslimat yoksa en erken gün
const etaText = (days, plain) => { const e = eta(days); return e.soon && !plain ? T.tomorrow : `${plain ? '' : T.arrives + ' '}${e.text}`; };

function paint(root = document, all) {
  const deals = new Set(dealIds(PRODUCTS, now())), favs = new Set(db.loadFavs());
  for (const el of $$('[data-price]', root)) { const id = el.dataset.price; if (!deals.has(id) && !all) continue; el.innerHTML = priceBlock(quote2(byId.get(id)), T, LANG); const f = el.closest('.card,.pdp')?.querySelector('[data-flag]'); if (f) f.textContent = deals.has(id) ? T.daydeal : byId.get(id).isNew ? T.tag_new : ''; }
  const memo = {}; for (const el of $$('[data-eta]', root)) { const plain = 'plain' in el.dataset, k = el.dataset.eta + plain; el.textContent = memo[k] ??= etaText(+el.dataset.eta, plain); }
  for (const el of $$('[data-cost]', root)) el.textContent = quote2(byId.get(el.dataset.cost)).price >= FREE ? T.free_ship : T.home_cost;
  for (const el of $$('[data-unit]', root)) { const p = byId.get(el.dataset.unit); el.textContent = perUnit(quote2(p).price, p.content, T, LANG); }
  for (const el of $$('[data-fast]', root)) el.textContent = fastText();
  for (const el of $$('[data-fav]', root)) el.setAttribute('aria-pressed', favs.has(el.dataset.fav));
  bins(root);
}
// Karttaki adet seçiciler sepeti izler
function bins(root = document) {
  const q = Object.fromEntries(db.loadCart().map(l => [l.id, l.qty]));
  for (const el of $$('[data-bin]', root)) {
    const p = byId.get(el.dataset.bin), n = q[p.id] || 0, s = $('select', el);
    if (!s && !n) continue;
    if (s && n) { s.value = n; $('use', el).setAttribute('href', `/icons.svg#${n < 2 ? 'trash' : 'minus'}`); $('[data-bq="-1"]', el).setAttribute('aria-label', n < 2 ? T.remove : T.less); $('[data-bq="1"]', el).toggleAttribute('data-max', n >= QMAX); continue; }
    const had = el.contains(document.activeElement);
    el.innerHTML = binHtml(p.id, `${esc(p.brand)} ${esc(p.name)}`, n, T); if (had) $(n ? '[data-bq="1"]' : 'button', el).focus({ preventScroll: true });
  }
}
function pick(id, n) {
  if (n > 0 && stop(id)) return say(T.closed); const had = qtyIn(id); if (n > QMAX) return say(fill(T.max_qty, { n: QMAX }));
  if (!put(n < 1 ? removeLine(db.loadCart(), id) : had ? setQty(db.loadCart(), id, n) : addLine(db.loadCart(), id, n))) return bins();
  if (n < 1) hold();
  count(); if (page === 'cart') renderCart(); if ($('#mini').open) miniHead(); say(n < 1 ? T.removed : had ? fill(T.in_cart, { n }) : T.added);
}
function count() { const n = db.loadCart().reduce((a, l) => a + (prod(l.id) ? l.qty : 0), 0), all = $$('[data-count]'); for (const b of all) { b.hidden = !n; b.textContent = n; b.parentElement.setAttribute('aria-label', n ? `${T.cart} (${n})` : T.cart); } bins(); }
function postcode() { const p = db.loadPostcode(); for (const e of $$('[data-pc]')) e.textContent = p ? (e.closest('.pc') ? `${T.deliver_to} ${p}` : p) : T.set_pc; }
const cards = (list, o = {}) => list.map(p => card(p, { T, lang: LANG, q: quote2(p), ...o })).join('');
const step = (id, qty) => `<div class="step" role="group" aria-label="${T.qty}"><button type="button" data-set="${id}" data-q="${qty - 1}" aria-label="${T.less}"${qty < 2 ? ' disabled' : ''}>${icon('minus')}</button><output>${qty}</output><button type="button" data-set="${id}" data-q="${qty + 1}" aria-label="${T.plus}"${qty > 9 ? ' disabled' : ''}>${icon('plus')}</button></div>`;
const ship = t => `<p class="ship">${t.toFree && t.shipping ? fill(T.to_free, { x: money(t.toFree) }) : T.is_free}<i style="--p:${t.toFree ? Math.min(100, 100 - t.toFree / 29) : 100}%"></i></p>`;
const thumb = (id, w) => `<img src="${ph(id)}" width="${w}" height="${w}" alt="">`;
// Kısa kimlik listeleri: son bakılanlar ve karşılaştırma
const ids = (k, v) => db.deviceIds(k, v).filter(i => byId.has(i));
const CMAX = 4; let cmpL, cmpLink = false; // karşılaştırma sayfasında görünen liste; bağlantıyla gelen liste kayıtlı olanı ezmez
function tray() {
  const l = ids('compare'); for (const b of $$('[data-cmp]')) b.setAttribute('aria-pressed', l.includes(b.dataset.cmp)); const t = $('[data-tray]'); for (const a of $$('.cmp-l')) a.hidden = !l.length; if (!t) return; t.classList.toggle('on', !!l.length); t.inert = !l.length;
  t.firstElementChild.innerHTML = `<ul>${l.map(i => `<li>${thumb(i, 48)}<button type="button" data-cmp="${i}" aria-label="${T.remove}: ${esc(byId.get(i).name)}">${icon('x')}</button></li>`).join('')}</ul><p>${fill(l.length < 2 ? T.cmp_more : T.cmp_n, { n: l.length })}</p><a class="btn dark${l.length < 2 ? ' off' : ''}" ${l.length < 2 ? 'aria-disabled="true"' : `href="${url('compare/?ids=' + l)}"`}>${T.compare}</a>`;
}
function seen(skip) { const s = $('[data-seen]'); if (!s) return; const l = ids('seen').filter(i => i !== skip); if (!l.length) return; const r = $('.row', s); r.innerHTML = cards(l.slice(0, 12).map(i => byId.get(i))); s.hidden = false; paint(r); }

// Sepete ekleme ve yan panel
let buying = false; addEventListener('pageshow', () => { buying = false; });
let miniId;
const toCo = (t, label = T.checkout) => document.body.hasAttribute('data-demo') || (SERVER && !db.available)
  ? `<span class="note">${SERVER ? T.server_unavailable : T.demo_notice}</span>`
  : `<a class="btn red" ${blocked(t) ? 'aria-disabled="true"' : `href="${url('checkout/')}"`}>${label}</a>`;
function miniHead() { const t = sum(), l = t.lines.find(x => lid(x) === miniId), h = $('[data-mh]'); if (h) h.innerHTML = `${l ? `<div class="line-i">${thumb(l.product.id, 80)}<div><b>${esc(l.product.name)}</b><p>${l.qty} × ${money(l.unit)} ${lineTags(l)}</p></div></div>` : ''}${ship(t)}${toCo(t)}<a class="btn line" href="${url('cart/')}">${T.view_cart} (${t.count})</a>`; }
function mini(id) {
  const p = prod(miniId = id), t = sum(), free = x => !x.off && !t.lines.some(y => y.product.id === x.id), rel = [...new Set([...(p.goesWith || []).map(i => byId.get(i)), ...PRODUCTS.filter(x => x.cat === p.cat)])].filter(x => x && x.id !== p.id && free(x)).slice(0, 2), el = $('[data-mini]');
  el.innerHTML = `<div data-mh></div>${rel.length ? `<h3>${T.for_you}</h3><div class="grid">${cards(rel)}</div>` : ''}`; miniHead(); paint(el);
}
const QMAX = MAX_QTY, qtyIn = id => db.loadCart().find(l => l.id === id)?.qty || 0;
function add(id, qty = 1) {
  if (stop(id)) return say(T.closed);
  const had = qtyIn(id); if (had >= QMAX) return say(fill(T.max_qty, { n: QMAX }));
  if (!put(addLine(db.loadCart(), id, qty))) return; count(); const ok = had + qty > QMAX ? fill(T.max_qty, { n: QMAX }) : T.added; if (page === 'cart') { renderCart(); return say(ok); }
  mini(id); if (!$('#mini').open) { $('#mini').showModal(); hold(); } if (ok !== T.added) say(ok);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button,a'); if (e.target instanceof HTMLDialogElement) return e.target.close(); if (!b) return; const d = b.dataset;
  if (d.bq) { const id = b.closest('[data-bin]').dataset.bin; pick(id, qtyIn(id) + +d.bq); }
  else if (d.add && b.classList.contains('plus')) pick(d.add, qtyIn(d.add) + 1);
  else if (d.add) { const id = page === 'pdp' && 'useqty' in d ? chosen(d.add) : d.add; if (id) add(id, 'useqty' in d ? +$('[data-qty]').textContent : 1); }
  else if (d.buy) { if (buying) return; const id = chosen(d.buy); if (!id) return; if (stop(id)) return say(T.closed); buying = true; const n = +$('[data-qty]').textContent, over = qtyIn(id) + n > QMAX; if (put(addLine(db.loadCart(), id, n))) { count(); if (over) say(fill(T.max_qty, { n: QMAX })); setTimeout(async () => { if (!SERVER || await db.flush()) location.href = url('checkout/'); else buying = false; }, over ? 1600 : 0); } else buying = false; }
  else if (d.fav) { const was = db.loadFavs().includes(d.fav); db.toggleFav(d.fav); const on = db.loadFavs().includes(d.fav); if (on === was) say(T.e_store); for (const x of $$(`[data-fav="${d.fav}"]`)) x.setAttribute('aria-pressed', on); if (page === 'favorites' || page === 'account') { const k = $$('[data-favs] [data-fav]').findIndex(x => x.dataset.fav === d.fav); renderFavs(); const n = $$('[data-favs] [data-fav]'), h = $('h1'); h.tabIndex = -1; (n[Math.min(Math.max(k, 0), n.length - 1)] || h).focus({ preventScroll: true }); } }
  else if (d.open) { const g = $('#' + d.open); g.showModal(); const i = $('input', g); if (i) { i.value = db.loadPostcode() || ''; i.removeAttribute('aria-invalid'); $('#pce').textContent = ''; i.focus(); } }
  else if ('close' in d) b.closest('dialog').close();
  else if ('zoom' in d) { const g = $('#zoom'), i = $('img', g), o = $('[data-stage]'); i.src = o.src; i.alt = o.alt; g.showModal(); const v = i.parentElement; v.scrollTo((v.scrollWidth - v.clientWidth) / 2, (v.scrollHeight - v.clientHeight) / 2); }
  else if (d.set) { if (!put(setQty(db.loadCart(), d.set, +d.q))) return; count(); say(fill(T.in_cart, { n: qtyIn(d.set) })); renderCart(`[data-set="${d.set}"][data-q="${+d.q + (+d.q > +b.parentElement.querySelector('output').textContent ? 1 : -1)}"]`); }
  else if (d.rm) { if (!put(removeLine(db.loadCart(), d.rm))) return; hold(); count(); renderCart('h1'); say(T.removed); }
  else if (d.cmp) { const l = cmpL || ids('compare'), has = l.includes(d.cmp); if (!has && l.length >= CMAX) return say(fill(T.cmp_max, { n: CMAX })); const want = has ? l.filter(i => i !== d.cmp) : [...l, d.cmp], next = cmpLink ? want : ids('compare', want); if (next.length !== want.length) return say(T.e_store); if (page === 'compare') { cmpL = next; PAGES.compare().then(() => { const h = $('.cmp-h .x') || $('h1'); if (h.matches('h1')) h.tabIndex = -1; h.focus({ preventScroll: true }); }); } else { const inTray = b.closest('[data-tray]'); tray(); if (inTray) ($('[data-tray] li button') || $(`[data-cmp="${d.cmp}"]`) || $('h1')).focus({ preventScroll: true }); } }
  else if ('cdel' in d) { if (db.saveCoupon(null) === false) return say(T.e_store); $('#code').value = ''; recode('#code'); }
  else if (b.closest('.lang ul')) { b.search = location.search; b.hash = location.hash; if (page !== 'checkout') return; const same = b.hasAttribute('aria-current'); if (!same && !typed()) return; e.preventDefault(); $('.lang').open = false; if (!same) { $('[data-lnggo]').href = b.href; $('#lng').showModal(); } }
  else if (d.copy) navigator.clipboard?.writeText(d.copy).then(() => say(T.copied), () => say(d.copy));
  else if ('top' in d) { e.preventDefault(); scrollTo({ top: 0 }); $('.home').focus({ preventScroll: true }); }
});
let typed = () => false, onPc = () => {}; // ödeme sayfası doldurur
document.addEventListener('change', e => { if (e.target.name === 'size') $('[data-sizeerr]').textContent = ''; const b = e.target.closest('[data-bin]'); if (b) pick(b.dataset.bin, +e.target.value); });
$('[data-pcform]').addEventListener('submit', e => { e.preventDefault(); const i = $('#pci'), bad = validateAddress({ postcode: i.value }).postcode; i.setAttribute('aria-invalid', !!bad); $('#pce').textContent = bad ? T['e_' + bad] : ''; if (bad) return i.focus(); if (db.savePostcode(i.value) === false) return say(T.e_store); postcode(); $('#pc').close(); onPc(); });

// Başlık: kampanya şeridi, menü, arama
{
  const as = $$('.promo a'); let k = 0; const go = n => { as[k].hidden = true; k = (k + n + as.length) % as.length; as[k].hidden = false; };
  $$('.promo button').forEach(b => b.addEventListener('click', () => { clearInterval(t); go(+b.dataset.dir); }));
  const calm = as.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches; let t = calm ? 0 : setInterval(() => { if (innerWidth > 1000 && !$('.promo').matches(':hover,:focus-within')) go(1); }, 6000);
  const mb = $('[data-mega]'), mg = $('#mega'), set = o => { mg.hidden = !o; mb.setAttribute('aria-expanded', o); };
  mb.addEventListener('click', e => { set(mg.hidden); if (!mg.hidden && !e.detail) $('a', mg)?.focus(); });
  mg.addEventListener('focusout', e => { if (e.relatedTarget && !mg.contains(e.relatedTarget) && e.relatedTarget !== mb) set(false); });
  mg.addEventListener('mouseover', e => { const a = e.target.closest('[data-cat]'); if (a) show(a); }); mg.addEventListener('focusin', e => { const a = e.target.closest('[data-cat]'); if (a) show(a); });
  const show = a => { $$('[data-cat]', mg).forEach(x => x.classList.toggle('on', x === a)); $$('[data-panel]', mg).forEach(x => { x.hidden = x.dataset.panel !== a.dataset.cat; }); };
  document.addEventListener('click', e => { if (!mg.hidden && !e.target.closest('.mega-in,[data-mega]')) set(false); const l = $('.lang'); if (l.open && !e.target.closest('.lang')) l.open = false; });
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!mg.hidden) { set(false); mb.focus(); } const l = $('.lang'); if (l.open) { l.open = false; $('summary', l).focus(); } });
  addEventListener('scroll', () => { $('.head').classList.toggle('up', scrollY > 90); $('.totop').classList.toggle('on', scrollY > 900); }, { passive: true });
  const q = $('#q'), box = $('#sug'); let at = -1; const open = () => { at = -1; q.removeAttribute('aria-activedescendant'); $$('[role=option]', box).forEach(x => x.setAttribute('aria-selected', false)); box.hidden = false; q.setAttribute('aria-expanded', true); }, close = () => { box.hidden = true; at = -1; q.setAttribute('aria-expanded', false); q.removeAttribute('aria-activedescendant'); };
  const hints = T.hints.split('|'); let h = 0; if (!calm) setInterval(() => { if (document.activeElement !== q) q.placeholder = hints[h++ % hints.length]; }, 4000);
  const pop = () => { box.innerHTML = `<p>${T.popular}</p>` + hints.map((s, i) => `<a id="o${i}" role="option" class="pop" aria-selected="false" tabindex="-1" href="${url('all/?q=' + encodeURIComponent(s))}">${icon('search')}<span>${esc(s)}</span></a>`).join(''); open(); };
  q.addEventListener('input', () => { const s = q.value.trim(); if (!s) return pop(); const r = searchProducts(PRODUCTS, s, LANG).slice(0, 6); box.innerHTML = r.length ? r.map((p, i) => `<a id="o${i}" role="option" aria-selected="false" tabindex="-1" href="${url(`p/${p.id}/`)}">${thumb(p.id, 52)}<span><strong>${esc(p.brand)}</strong> ${esc(p.name)}${p.cond ? ` <small>${esc(p.cond)}</small>` : ''}</span><b>${money(quote2(p).price)}</b></a>`).join('') : `<p>${T.no_res}</p>`; open(); });
  q.addEventListener('keydown', e => { const o = $$('[role=option]', box); if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); return close(); } if (box.hidden || !o.length) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + o.length) % o.length; o.forEach((x, i) => x.setAttribute('aria-selected', i === at)); q.setAttribute('aria-activedescendant', 'o' + at); } else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); location.href = o[at].href; } });
  q.addEventListener('focus', () => { if (!q.value.trim()) pop(); else if (box.innerHTML) open(); }); document.addEventListener('click', e => { if (!e.target.closest('.search')) close(); }); $('.search').addEventListener('focusout', e => { if (e.relatedTarget && !e.relatedTarget.closest('.search')) close(); });
  $('.search').addEventListener('submit', e => { if (!q.value.trim()) { e.preventDefault(); q.focus(); } });
}
// Yatay kaydırılan bölümler
function scroller(v, ctl, prog) {
  const [a, b] = $$('button', ctl), up = () => { const m = v.scrollWidth - v.clientWidth; a.disabled = v.scrollLeft < 4; b.disabled = v.scrollLeft > m - 4; if (prog) prog.style.transform = `translateX(${m > 0 ? v.scrollLeft / m * 100 : 0}%)`; else ctl.hidden = m < 4; };
  for (const x of [a, b]) x.addEventListener('click', () => v.scrollBy({ left: +x.dataset.dir * v.clientWidth * (prog ? 1.05 : .8), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  v.addEventListener('scroll', up, { passive: true }); new ResizeObserver(up).observe(v); up();
}
const rails = () => $$('.rail').forEach(s => { if ($('.arrows', s)) scroller($('[data-scroll]', s), $('.arrows', s)); });

function renderFavs() { const l = db.loadFavs().map(i => byId.get(i)).filter(Boolean), el = $('[data-favs]'); el.innerHTML = l.length ? `<div class="grid five">${cards(l, { h: page === 'favorites' ? 'h2' : 'h3' })}</div>` : `<div class="none"><h2>${T.fav_empty}</h2><p>${T.fav_empty_sub}</p><a class="btn dark" href="${url('all/')}">${T.all}</a></div>`; paint(el); }
const rows = t => `<dl><div><dt>${T.subtotal}</dt><dd>${money(t.subtotal)}</dd></div>${t.discount ? `<div class="save"><dt>${T.discount} ${db.loadCoupon()}</dt><dd>− ${money(t.discount)}</dd></div>` : ''}<div><dt>${delivery === 'home' ? T.ship : T.pickup}</dt><dd>${t.shipping ? money(t.shipping) : T.free}</dd></div><div class="tot"><dt>${T.total}</dt><dd>${price(t.total, LANG)}</dd></div>${t.savings ? `<div class="save"><dt>${T.saved}</dt><dd>${money(t.savings + t.discount)}</dd></div>` : ''}</dl><p class="note">${T.vat}</p>`;
// Kupon kutusu sepet ve ödeme sayfasında aynı; recode o sayfayı yeniden çizer
let recode = f => renderCart(f);
const codeBox = code => `<form class="code" data-code><label for="code">${T.coupon}</label><input id="code" name="code" autocomplete="off" value="${esc(code || db.loadCoupon() || '')}"><button class="btn line" type="submit">${T.apply}</button>${db.loadCoupon() ? `<button class="tl" type="button" data-cdel>${T.coupon_del}</button>` : ''}<p role="status" data-cmsg></p></form>`;
function bindCode() {
  $('[data-code]')?.addEventListener('submit', e => { e.preventDefault(); const v = $('#code').value.trim(), c = validateCoupon(v, { firstOrder: firstOrder() }), used = !c.ok && validateCoupon(v).ok; if ((c.ok || !v) && db.saveCoupon(c.ok ? c.code : null) === false) return say(T.e_store); if (!v) return recode('#code'); $('#code').value = v; recode('#code'); $('#code').setAttribute('aria-invalid', !c.ok); const m = $('[data-cmsg]'); m.className = c.ok ? 'save' : 'err'; m.textContent = c.ok ? fill(T.coupon_ok, { c: c.code }) : used ? T.coupon_used : T.coupon_bad; });
}
function renderCart(focus) {
  const el = $('[data-cart]'); if (!el) return; const t = sum(), code = $('#code')?.value;
  el.innerHTML = `<h1 tabindex="-1">${T.cart}</h1>` + (t.count ? `<div class="panel">${t.lines.map(l => { const p = l.product; return `<div class="line-i"><a href="${url(`p/${p.id}/`)}" tabindex="-1" aria-hidden="true">${thumb(p.id, 104)}</a><div><h2><a href="${url(`p/${p.id}/`)}"><b>${esc(p.brand)}</b> ${esc(p.name)}</a></h2>${l.product.cond || l.size ? `<p class="tags">${lineTags(l)}</p>` : ''}${stop(lid(l)) ? `<p class="slow">${T.off_line}</p>` : `<p class="eta">${etaText(t.lines.every(x => x.product.express) ? 1 : 3)}</p>`}${!p.express && t.lines.some(x => x.product.express) ? `<p class="slow">${T.slow}</p>` : ''}<div class="ctl">${stop(lid(l)) ? '' : step(lid(l), l.qty)}<button type="button" class="tl" data-rm="${lid(l)}" aria-label="${T.remove}: ${esc(p.name)}">${T.remove}</button></div></div><div class="end">${price(l.lineTotal, LANG)}${l.qty > 1 ? `<p class="note">${l.qty} × ${money(l.unit)}</p>` : ''}${p.list ? `<p class="was">${T.list} ${money(p.list * l.qty)}</p>` : p.price > l.unit ? `<p class="was">${T.regular} <s>${money(p.price * l.qty)}</s></p>` : ''}</div></div>`; }).join('')}</div>
<div class="sum"><h2>${T.total}</h2>${ship(t)}${t.lines.some(l => l.product.express) && t.lines.some(l => !l.product.express) ? `<p class="note">${fill(T.together, { d: eta(3).text })}</p>` : ''}${rows(t)}${codeBox(code)}${toCo(t, `${T.checkout} (${t.count})`)}</div><div class="paybar"><span>${T.total} <b>${money(t.total)}</b></span>${toCo(t)}</div>`
    : `<div class="empty"><h2>${T.empty}</h2><p>${T.empty_sub}</p><a class="btn red" href="${url('all/?deals=1')}">${T.deals}</a></div>`);
  if (focus) (($(focus, el) && !$(focus, el).disabled ? $(focus, el) : $('h1', el))).focus({ preventScroll: true });
  bindCode();
}
const order = o => `${o.status === 'pending' && page !== 'order' ? `<p class="note">${T.server_pending}</p>` : ''}<div class="ord"><b>${fill(T.ty_nr, { n: esc(o.nr) })}</b><b>${money(o.total)}</b><span>${new Date(o.date).toLocaleDateString(T.locale, { day: 'numeric', month: 'long', year: 'numeric' })}</span><span>${o.delivery === 'pickup' ? T['pt_' + o.point] || T.pickup : T.home_del}${o.eta ? ', ' + new Date(o.eta).toLocaleDateString(T.locale, { weekday: 'short', day: 'numeric', month: 'short' }) : ''}</span>${T['p_' + o.pay] ? `<span>${T['p_' + o.pay]}</span>` : ''}<div>${o.lines.filter(l => prod(l.id)).map(l => { const p = prod(l.id); return `<a href="${url(`p/${p.id}/`)}" class="ord-l">${thumb(p.id, 64)}<span>${+l.qty} × <b>${esc(p.brand)}</b> ${esc(p.name)} ${lineTags({ product: p, size: splitSku(l.id).size })}</span></a>`; }).join('')}</div></div>`;

const page = document.body.dataset.page;
const PAGES = {
  home() {
    const today = dealIds(PRODUCTS, now()).map(i => byId.get(i)), d = $('[data-deals]'); d.innerHTML = cards(today);
    const top = today.filter(p => !p.off).sort((a, b) => b.price - a.price).slice(0, 3); $('[data-today]').innerHTML = top.map((p, i) => { const q = quote2(p); return `<a class="today-a${i ? '' : ' first'}" href="${url(`p/${p.id}/`)}"><img src="${ph(p.id, !!i)}" width="${i ? 400 : 900}" height="${i ? 400 : 900}" alt=""><span class="today-t"><b>${esc(p.brand)}${i ? `<span class="sr"> ${esc(p.short)}</span>` : ` ${esc(p.short)}`}</b><span>${price(q.price, LANG)} <s>${money(q.regular)}</s></span></span></a>`; }).join('');
    const end = dealEndsAt(now()), c = $('[data-clock]'), tick = () => { const s = Math.ceil((end - Date.now()) / 1000); if (s <= 0) return location.reload(); c.textContent = [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':'); }; tick(); setInterval(tick, 1000);
    scroller($('.hero-v'), $('.hero-c'), $('.prog i'));
    const tabs = $$('[role=tab]'), pick = t => tabs.forEach(x => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; $('#' + x.getAttribute('aria-controls')).hidden = !on; });
    tabs.forEach((t, i) => { t.addEventListener('click', () => pick(t)); t.addEventListener('keydown', e => { const n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]; if (n == null) return; e.preventDefault(); const x = tabs[(n + tabs.length) % tabs.length]; pick(x); x.focus(); }); });
    const g = $('[data-foryou]'), all = $$('.card', g), on = new Set(), start = innerWidth < 720 ? 8 : 15; let lim = start;
    const draw = () => { const l = on.size ? all.filter(x => on.has(byId.get(x.dataset.id).cat)) : all; g.replaceChildren(...l); l.forEach((x, i) => { x.hidden = i >= lim; }); paint(g); $('[data-more]').hidden = l.length <= lim; };
    $$('[data-chip]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.chip; on.has(k) ? on.delete(k) : on.add(k); b.setAttribute('aria-pressed', on.has(k)); lim = start; draw(); }));
    draw();
    $('[data-more]').addEventListener('click', () => { const f = lim; lim += 15; draw(); $('a[href]:not([tabindex])', g.children[f])?.focus({ preventScroll: true }); });
  },
  plp() {
    const root = $('[data-plp]'), cat = root.dataset.plp, f = $('[data-filters]'), sort = $('[data-sort]'), grid = $('[data-grid]'), nodes = new Map($$('.card', grid).map(x => [x.dataset.id, x])), base = PRODUCTS.filter(p => !cat || p.cat === cat), title = $('[data-title]').textContent;
    let q = '', ids = null, st = '';
    const load = () => { const s = new URLSearchParams(location.search); q = s.get('q') || ''; ids = s.get('ids') ? [...new Set(s.get('ids').split(','))] : null; st = /^\w+$/.test(s.get('t')) ? s.get('t') : ''; f.reset(); for (const i of f.elements) { if (i.type === 'checkbox') i.checked = s.getAll(i.name).includes(i.value); else if (i.type === 'number' && s.get(i.name)) i.value = +s.get(i.name) >= 0 ? +(s.get(i.name) / 100).toFixed(2) : ''; } sort.value = s.get('sort') || 'relevance'; if (sort.selectedIndex < 0) sort.value = 'relevance'; if (q) $('#q').value = q; };
    const draw = push => {
      const d = new FormData(f), eur = k => d.get(k) ? Math.round(d.get(k) * 100) : undefined;
      let l = q ? searchProducts(PRODUCTS, q, LANG).filter(p => nodes.has(p.id)) : base; if (ids) l = ids.map(i => byId.get(i)).filter(p => p && nodes.has(p.id));
      const pool = l, ctx = { products: PRODUCTS, now: now(), lang: LANG }, flt = { cats: d.getAll('cat'), brands: d.getAll('brand'), conditions: d.getAll('condition'), min: eur('min'), max: eur('max'), onlyDeals: d.has('deals'), onlyExpress: d.has('express'), onlyNew: d.has('new'), sort: sort.value }; l = filterSort(l, flt, ctx);
      grid.replaceChildren(...l.map(p => nodes.get(p.id))); paint(grid, true); tray(); $('[data-none]').hidden = !!l.length; if (!l.length && !$('.card', $('[data-none]'))) { const r = $('[data-best]'); r.innerHTML = cards([...PRODUCTS].sort((a, b) => b.best - a.best).slice(0, 4)); paint(r); }
      const rest = (k, o) => { const by = {}; for (const p of filterSort(pool, { ...flt, [o]: [] }, ctx)) by[p[k]] = (by[p[k]] || 0) + 1; for (const i of f.elements) if (i.name === k) { const n = by[i.value] || 0; i.parentElement.hidden = !n && !i.checked && i !== document.activeElement; $('small', i.parentElement).textContent = n; } }; rest('brand', 'brands'); if (!cat) rest('cat', 'cats'); if (f.elements.condition) rest('condition', 'conditions'); $('[data-n]').textContent = l.length === 1 ? T.result1 : fill(T.results, { n: l.length });
      const tags = []; for (const i of f.elements) if (i.checked) tags.push([`${i.name}:${i.value}`, i.nextElementSibling.firstChild.textContent]); else if (i.type === 'number' && i.value) tags.push([i.name + ':', `${i.name === 'min' ? T.from_ : T.upto} ${money(i.value * 100)}`]); if (q) tags.unshift(['q:', `“${q}”`]); if (ids) tags.unshift(['ids:', T['s_' + st] || T.selection]);
      const on = $('[data-on]'); on.hidden = !tags.length; on.innerHTML = tags.map(([k, t]) => `<button type="button" data-off="${esc(k)}" aria-label="${T.remove}: ${esc(t)}">${esc(t)}${icon('x')}</button>`).join('') + (tags.length > 1 ? `<button type="button" class="tl" data-off="*">${T.f_clear}</button>` : ''); $('[data-fn]').textContent = tags.filter(([k]) => k !== 'q:' && k !== 'ids:').length || '';
      const h = ids ? T['s_' + st] || title : q ? fill(T.res_for, { q }) : d.has('deals') && !cat ? T.deals : d.has('new') && !cat ? T.new_ : title; $('[data-title]').textContent = h; document.title = `${h} | Millé One`;
      if (push) { const s = new URLSearchParams(); if (q) s.set('q', q); if (ids) { s.set('ids', ids); if (st) s.set('t', st); } for (const [k, v] of d) if (v) s.append(k, k === 'min' || k === 'max' ? Math.round(v * 100) : v); if (sort.value !== 'relevance') s.set('sort', sort.value); history.replaceState(null, '', location.pathname + (s.size ? '?' + s : '')); }
    };
    load(); paint(); draw(); f.addEventListener('input', () => draw(true)); sort.addEventListener('change', () => draw(true)); f.addEventListener('submit', e => e.preventDefault());
    const clear = () => { ids = null; setTimeout(() => draw(true)); }; f.addEventListener('reset', clear); const all = () => { q = ''; ids = null; $('#q').value = ''; f.reset(); }; $('[data-freset]').addEventListener('click', all);
    $('[data-on]').addEventListener('click', e => { const k = e.target.closest('[data-off]')?.dataset.off; if (!k) return; if (k === '*') all(); else { const i = k.indexOf(':'), n = k.slice(0, i), v = k.slice(i + 1); if (n === 'ids') ids = null; else if (n === 'q') { q = ''; $('#q').value = ''; } else for (const x of f.elements) if (x.name === n) { if (x.type === 'number') x.value = ''; else if (x.value === v) x.checked = false; } draw(true); } $('[data-title]').focus({ preventScroll: true }); });
    // Dar ekranda filtre tam ekran açılır, arkadaki her şey devre dışı kalır
    let off = []; const shut = back => { if (!f.classList.contains('on')) return; f.classList.remove('on'); off.forEach(x => { x.inert = false; }); off = []; document.documentElement.style.overflow = ''; if (back) op.focus(); };
    const op = $('[data-fopen]'); op.addEventListener('click', () => { f.classList.add('on'); for (let n = f; n !== document.body; n = n.parentElement) for (const x of n.parentElement.children) if (x !== n && !x.inert && !x.matches('script,[data-toast]')) { x.inert = true; off.push(x); } document.documentElement.style.overflow = 'hidden'; $('[data-fclose]', f).focus(); });
    $$('[data-fclose]').forEach(b => b.addEventListener('click', () => shut(true))); document.addEventListener('keydown', e => { if (e.key === 'Escape') shut(true); }); matchMedia('(min-width:62.5625em)').addEventListener('change', () => shut());
  },
  pdp() {
    const ld = $('script[type="application/ld+json"]'), j = JSON.parse(ld.textContent);
    if (j.offers) { j.offers.price = (quote2(byId.get(j.sku)).price / 100).toFixed(2); ld.textContent = JSON.stringify(j); }
    const o = $('[data-qty]'), st = $$('[data-step]'), set = n => { o.textContent = n; st[0].disabled = n < 2; st[1].disabled = n > 9; }; if (o) set(1); st.forEach(b => b.addEventListener('click', () => set(+o.textContent + +b.dataset.step)));
    const im = $('[data-stage]'), th = $$('[data-shot]'); th.forEach(b => b.addEventListener('click', () => { im.src = b.dataset.shot; th.forEach(x => x.setAttribute('aria-pressed', x === b)); }));
    const cut = $('[data-cut]'); if (cut) { const left = () => { const n = now(), m = 23 * 60 - n.getHours() * 60 - n.getMinutes(), h = Math.floor(m / 60); cut.hidden = m <= 0; cut.textContent = fill(T.cut, { t: h ? fill(T.hm, { h, m: m % 60 }) : `${m} min` }); }; left(); setInterval(left, 20000); }
    const me = $('[data-pdp]').dataset.pdp; seen(me); ids('seen', [me, ...ids('seen').filter(i => i !== me)].slice(0, 13));
    const s = $('[data-stick]'); if (s) new IntersectionObserver(([e]) => { const on = !e.isIntersecting && (e.boundingClientRect.top < 0 || matchMedia('(max-width:45em)').matches); s.classList.toggle('on', on); s.inert = !on; }).observe($('.info .buy'));
  },
  cart() { renderCart(); const c = new Set(db.loadCart().map(l => splitSku(l.id).id)), r = $('[data-recs]'), fit = [...c].flatMap(i => byId.get(i)?.goesWith || []), best = [...PRODUCTS].sort((a, b) => b.best - a.best).map(p => p.id); r.innerHTML = cards([...new Set([...fit, ...best])].filter(i => byId.has(i) && !byId.get(i).off && !c.has(i)).slice(0, 6).map(i => byId.get(i))); paint(r); },
  checkout() {
    if (SERVER && !db.available) return;
    const only = $$('.f-houseNumber,.f-street,.f-city'), adr = $('[data-adr]'), pts = $('[data-points]'), pick = () => { const p = f.delivery.value === 'pickup'; pts.hidden = pts.disabled = !p; for (const x of only) { x.hidden = p; $('input', x).disabled = p; } adr.hidden = p; };
    const f = $('[data-co]'), s = $('[data-sum]'); let pc = db.loadPostcode(), ownPc = false; if (pc) f.postcode.value = pc;
    // Teslimat ve ödeme seçimi dil değişince de kalır. Ad ve adres hiçbir depoya yazılmaz.
    const KEEP = 'mille.checkout', picks = ['delivery', 'point', 'pay']; try { const o = JSON.parse(sessionStorage.getItem(KEEP)) || {}; for (const k of picks) for (const r of $$(`[name=${k}]`, f)) if (r.value === o[k]) r.checked = true; } catch { /* oturum deposu kapalı */ }
    const keep = () => { try { sessionStorage.setItem(KEEP, JSON.stringify(Object.fromEntries(picks.map(k => [k, $(`[name=${k}]:checked`, f)?.value])))); } catch { /* oturum deposu kapalı */ } };
    const val = k => f.elements[k].value.trim(), code = v => normalizePostcode(v) || v; typed = () => f.isConnected && (['name', 'email', 'phone', 'houseNumber', 'street', 'city'].some(val) || !!val('postcode') && code(val('postcode')) !== db.loadPostcode());
    // Sayfada tek posta kodu geçerlidir. Elle girilmiş adres varsa hangisinin kalacağı sorulur.
    const ask = $('[data-pcask]'), usePc = v => { f.postcode.value = pc = v; ask.hidden = true; mark('postcode'); draw(); };
    onPc = (focus = true) => {
      const n = db.loadPostcode(), own = val('postcode'); if (!n || !f.isConnected) return; if (code(own) === n) { pc = n; ask.hidden = true; return; } if (n === pc && ask.hidden) return;
      if (!own || !ownPc && !['houseNumber', 'street', 'city'].some(val)) return usePc(n);
      $('p', ask).textContent = fill(T.pc_ask, { a: n, b: code(own) }); $('[data-pcnew]').textContent = fill(T.pc_use, { p: n }); $('[data-pcold]').textContent = fill(T.pc_use, { p: code(own) }); ask.hidden = false; if (focus) $('[data-pcnew]').focus();
    };
    const savePc = () => { const v = normalizePostcode(val('postcode')); if (!v || f.delivery.value !== 'home' || !ask.hidden) return; f.postcode.value = v; if (v !== db.loadPostcode() && db.savePostcode(v) !== false) postcode(); pc = v; };
    $('[data-pcnew]').addEventListener('click', () => { const adrs = ['houseNumber', 'street', 'city'].some(val); usePc(db.loadPostcode()); ownPc = false; if (adrs) say(T.pc_check); f.postcode.focus(); });
    $('[data-pcold]').addEventListener('click', () => { ask.hidden = true; const v = normalizePostcode(val('postcode')); if (v && db.savePostcode(v) !== false) { postcode(); usePc(v); } else mark('postcode', 'postcode'); f.postcode.focus(); });
    f.postcode.addEventListener('input', () => { ownPc = true; if (!ask.hidden) onPc(false); }); f.postcode.addEventListener('change', savePc);
    const days = t => t.lines.every(l => l.product.express) ? 1 : 3, sig = t => JSON.stringify([eta(days(t)).text, t.total, t.lines.map(l => [lid(l), l.qty, l.unit])]); let shown;
    const draw = () => { const coupon = $('#code')?.value; delivery = f.delivery.value; const t = sum(); shown = sig(t); if (!t.count) { f.closest('.co').innerHTML = `<h1>${T.co_title}</h1><div class="empty"><h2>${T.empty}</h2><p>${T.empty_sub}</p><a class="btn red" href="${url('')}">${T.keep}</a></div>`; return; } s.innerHTML = `<div class="sum"><h2>${T.cart}</h2>${t.lines.map(l => `<div class="mini-l">${thumb(l.product.id, 52)}<span>${l.qty} × ${esc(l.product.brand)} ${esc(l.product.name)} ${lineTags(l)}${stop(lid(l)) ? `<span class="slow">${T.off_line}</span>` : ''}</span><b>${money(l.lineTotal)}</b></div>`).join('')}${rows(t)}${blocked(t) ? `<a class="tl" href="${url('cart/')}">${T.view_cart}</a>` : ''}${codeBox(coupon)}<button class="btn red" type="submit" form="cof"${blocked(t) ? ' disabled' : ''}>${T.co_place}</button></div><div class="paybar"><span>${T.total} <b>${money(t.total)}</b></span><button class="btn red" type="submit" form="cof"${blocked(t) ? ' disabled' : ''}>${T.co_place}</button></div>`; const n = days(t); $('[data-homeeta]').textContent = etaText(n); $('[data-pickupeta]').textContent = fill(T.pick_from, { d: etaText(n, true) }); bindCode(); };
    recode = q => { draw(); $(q)?.focus({ preventScroll: true }); };
    const last = db.loadOrders()[0]?.nr; let busy = false;
    const check = () => { if (busy) return true; const t = sum(); if (!f.isConnected) { if (t.count) location.reload(); return true; } if (sig(t) === shown) return true;
      if (!t.count && db.loadOrders()[0]?.nr !== last) { location.replace(url('order/')); return false; } // bu sepet zaten sipariş edildi (geri tuşu veya başka sekme)
      draw(); if (t.count) say(T.co_changed); return false; };
    const mark = (k, er) => { const i = f.elements[k]; i.setAttribute('aria-invalid', !!er); $('#e-' + k).textContent = er ? T['e_' + er] : ''; };
    reloadCheckout = () => {
      if (!f.isConnected) { if (db.loadCart().length) location.reload(); return; }
      if (!db.available) { f.inert = true; s.replaceChildren(); return; }
      draw();
    };
    f.id = 'cof'; draw(); addEventListener('storage', check); addEventListener('focus', check); addEventListener('pageshow', e => { if (e.persisted) { busy = false; check(); } }); f.addEventListener('change', e => { if (picks.includes(e.target.name)) keep(); if (e.target.name === 'delivery') { pick(); draw(); savePc(); } }); pick();
    f.addEventListener('focusout', e => { const k = e.target.name; if ($('#e-' + k) && (e.target.value || k === 'phone')) mark(k, validateAddress(Object.fromEntries(new FormData(f)), { pickup: f.delivery.value === 'pickup' })[k]); });
    f.addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return; const d = Object.fromEntries(new FormData(f)), up = delivery === 'pickup', er = validateAddress(d, { pickup: up }), ks = ['name', 'email', 'phone', 'postcode', ...(up ? [] : ['houseNumber', 'street', 'city'])]; ks.forEach(k => mark(k, er[k])); const bad = ks.find(k => er[k]); if (bad) return f.elements[bad].focus();
      if (!ask.hidden) return $('[data-pcnew]').focus(); if (!check()) return; const t = sum(); if (blocked(t)) return say(T.off_line); const nr = 'M1-' + Date.now().toString(36).toUpperCase().slice(-6); if (!t.count) return draw(); // Formdaki ad ve adres yalnız placeOrder'ın ikinci değeriyle gider, tarayıcıda saklanmaz
      if (SERVER) {
        busy = true;
        try {
          await db.placeOrder(t, d);
          if (db.pendingOrder) location.href = url('order/?nr=' + encodeURIComponent(db.pendingOrder.nr));
        } finally { busy = false; }
        return;
      }
      busy = true; const ok = await db.placeOrder({ nr, date: new Date().toISOString(), total: t.total, delivery, pay: d.pay, ...(up ? { point: d.point } : {}), eta: eta(t.lines.every(l => l.product.express) ? 1 : 3).date.toISOString(), lines: t.lines.map(l => ({ id: lid(l), qty: l.qty })) }, d).catch(() => false); if (ok === false) { busy = false; return say(T.e_store); } // başarıda kilit açılmaz, ikinci basış yok sayılır
      if (!up) db.savePostcode(d.postcode); const got = Object.fromEntries(t.lines.map(l => [lid(l), l.qty])); db.saveCart(db.loadCart().map(l => ({ ...l, qty: l.qty - (got[l.id] || 0) })).filter(l => l.qty > 0)); db.saveCoupon(null); try { sessionStorage.removeItem(KEEP); } catch { /* oturum deposu kapalı */ } // başka sekmede o sırada eklenenler sepette kalır
      location.href = url('order/');
    });
    f.inert = false;
  },
  async compare() {
    const el = $('[data-compare]'), u = [...new Set((new URLSearchParams(location.search).get('ids') || '').split(','))].filter(i => byId.has(i)).slice(0, CMAX), own = ids('compare'), l = cmpL ??= (cmpLink = !!u.length && u.join() !== own.join()) ? u : own, only = l.length > 1 && el.classList.contains('only'); el.classList.toggle('only', only); history.replaceState(null, '', location.pathname + (l.length ? '?ids=' + l : ''));
    if (!l.length) { el.innerHTML = `<div class="none"><h2>${T.cmp_empty}</h2><p>${T.cmp_empty_sub}</p><a class="btn dark" href="${url('all/')}">${T.all}</a></div>`; return; }
    let S; try { S = await (await fetch(`/js/specs-${LANG}.json?v=${V}`)).json(); } catch { el.innerHTML = `<div class="none"><p>${T.cmp_err}</p></div>`; return; }
    const ps = l.map(i => byId.get(i)), keys = [...new Set(l.flatMap(i => Object.keys(S.items[i])))].sort((a, b) => l.filter(i => S.items[i][b]).length - l.filter(i => S.items[i][a]).length), diff = k => new Set(l.map(i => S.items[i][k])).size > 1;
    el.innerHTML = `${l.length > 1 ? `<label class="ck"><input type="checkbox" data-diff${only ? ' checked' : ''}><span>${T.cmp_only}</span></label>` : ''}${l.length > 1 && keys.filter(k => k !== 'condition' && k !== 'color' && l.every(i => S.items[i][k] != null)).length < 2 ? `<p class="note">${T.cmp_mix}</p>` : ''}<div class="cmp-w" tabindex="0" role="region" aria-label="${T.compare}"><table style="--n:${l.length}"><thead><tr><td></td>${ps.map(p => `<th scope="col"><div class="cmp-h"><button class="x" type="button" data-cmp="${p.id}" aria-label="${T.remove}: ${esc(p.name)}">${icon('x')}</button><a href="${url(`p/${p.id}/`)}">${thumb(p.id, 160)}<b>${esc(p.brand)}</b> ${esc(p.name)}</a><div data-price="${p.id}">${priceBlock(quote2(p), T, LANG)}</div>${p.content ? `<p class="note" data-unit="${p.id}">${perUnit(quote2(p).price, p.content, T, LANG)}</p>` : ''}${p.off ? `<p class="gone">${T.closed}</p>` : p.sizes ? `<a class="btn dark sm" href="${url(`p/${p.id}/`)}">${T.pick_size}</a>` : `<button class="btn dark sm" type="button" data-add="${p.id}">${T.add}</button>`}</div></th>`).join('')}</tr></thead><tbody>${keys.map(k => `<tr${diff(k) ? '' : ' class="same"'}><th scope="row"><span>${esc(S.labels[k])}</span></th>${l.map(i => S.items[i][k] == null ? `<td class="na">${T.na}</td>` : `<td>${esc(S.items[i][k]).replace(/(transparantie|transparency|ruisonder)(?=[a-z]{4})/gi, "$1&shy;")}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    $('[data-diff]')?.addEventListener('change', e => el.classList.toggle('only', e.target.checked));
  },
  order() {
    const nr = new URLSearchParams(location.search).get('nr'), list = db.loadOrders();
    const o = SERVER && nr ? list.find(entry => entry.nr === nr) : list[0];
    const pending = o?.status === 'pending';
    $('[data-order]').innerHTML = o ? `<h1>${pending ? T.server_pending : T.ty_title}</h1>${order(o)}<p>${pending ? T.server_saved : T.ty_sub}</p><p style="margin-top:20px"><a class="btn dark" href="${url('')}">${T.keep}</a></p>` : `<div class="none"><h1>${T.ty_none}</h1><a class="btn dark" href="${url('')}">${T.keep}</a></div>`;
  },
  favorites: renderFavs,
  account() { renderFavs(); const l = db.loadOrders(); $('[data-orders]').innerHTML = l.length ? l.map(order).join('') : `<p>${T.ty_none}.</p>`; },
};
let reloadCheckout = () => {};
count(); postcode(); if (page === 'home') seen(); PAGES[page]?.(); paint(); tray(); rails();
const sync = () => { count(); postcode(); onPc(false); renderCart(); tray(); if ($('#mini').open) miniHead(); if (page === 'home') seen(); if ($('[data-favs]')) renderFavs(); paint(document, true); };
function serverUnavailable() {
  if ($('[data-unavailable]')) return;
  for (const button of $$('[data-buy], [data-add], [data-fav]')) button.disabled = true;
  const notice = document.createElement('p');
  notice.className = 'wrap note';
  notice.dataset.unavailable = '';
  notice.setAttribute('role', 'alert');
  notice.textContent = T.server_unavailable;
  $('#main').prepend(notice);
}
function serverChanged() {
  sync();
  if (page === 'account' || page === 'order') PAGES[page]();
  reloadCheckout();
}
function serverFailure(status) {
  if (!db.available) serverUnavailable();
  serverChanged();
  say(status === 409 ? T.server_conflict : T.server_error);
}
if (SERVER) {
  const refresh = async () => {
    if (!db.available) return;
    try { if (await db.refresh()) serverChanged(); } catch { say(T.server_unavailable); }
  };
  addEventListener('focus', refresh);
  addEventListener('pageshow', event => { if (event.persisted) refresh(); });
  // Wait for outstanding updates before same-tab navigation.
  document.addEventListener('click', async event => {
    const link = event.target.closest('a[href]');
    if (!db.busy || !link || event.defaultPrevented || event.button || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey || link.target || link.origin !== location.origin) return;
    event.preventDefault();
    const href = link.href;
    if (await db.flush()) location.href = href;
  });
} else db.ready.then(sync);
addEventListener('storage', sync); addEventListener('pageshow', e => { if (e.persisted) { if ($('#mini').open) $('#mini').close(); sync(); } });
// Gece yarısı fırsatlar değişir: açık sayfadaki fiyatlar yenilenir (ana sayfa ve ödeme bunu kendisi yapar)
// 23.00'te kesim saati geçer: teslim günleri yenilenir
const cutAt = () => { const d = now(); d.setHours(23, 0, 0, 0); return +d; }, wait = () => setTimeout(turn, Math.max(500, (cutAt() > Date.now() ? Math.min(cutAt(), dayEnd) : dayEnd) - Date.now() + 80));
let dayEnd = dealEndsAt(now()), late = Date.now() >= cutAt(), timer; const turn = () => { clearTimeout(timer); const l = Date.now() >= cutAt(), day = Date.now() >= dayEnd; if (day) dayEnd = dealEndsAt(now()); timer = wait(); if (!day) { if (l !== late) { late = l; if (page === 'checkout') dispatchEvent(new Event('focus')); else { sync(); $('[data-filters]')?.dispatchEvent(new Event('input')); } } return; } late = l; if (page === 'home') return location.reload(); if (page === 'checkout') return dispatchEvent(new Event('focus')); sync(); $('[data-filters]')?.dispatchEvent(new Event('input')); if ($('[data-price]') || page === 'cart') say(T.deals_new); };
timer = wait(); addEventListener('focus', turn); document.addEventListener('visibilitychange', turn);
