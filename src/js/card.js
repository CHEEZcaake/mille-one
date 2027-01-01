// Hem derlemede hem tarayıcıda kullanılan işaretleme parçaları
import { formatPrice, unitPrice } from './store.js';
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const icon = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="/icons.svg#${n}"/></svg>`;
export const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);

// Flemenk vitrin yazımı: 24⁵⁹ ve yuvarlak tutarda 329,-
export function price(cents, lang) {
  const euro = Math.floor(cents / 100).toLocaleString({ nl: 'nl-NL', en: 'en-GB' }[lang]), rest = cents % 100;
  const tail = !rest && lang === 'nl' ? '<span class="dash">,-</span>' : `<sup>${String(rest).padStart(2, '0')}</sup>`;
  return `<span class="pr" aria-hidden="true"><small>€</small>${euro}${tail}</span><span class="sr">${formatPrice(cents, lang)}</span>`;
}
export function priceBlock(q, T, lang) {
  const down = q.list && q.list > q.price;
  return `<p class="price${down ? ' down' : ''}">${price(q.price, lang)}</p>` +
    (q.isDeal && q.regular > q.price && !down ? `<p class="was">${T.regular} <s>${formatPrice(q.regular, lang)}</s></p>` : '') +
    (down ? `<p class="was">${T.list} ${formatPrice(q.list, lang)} <b>${fill(T.off, { p: q.offPct })}</b></p>` : '');
}
export const perUnit = (cents, content, T, lang) => `${T['per_' + content.per]} ${formatPrice(unitPrice(cents, content), lang)}`;
// Karttaki sepet düğmesi: sepette yoksa +, varsa adet seçici
export const MAX_QTY = 10;
export function binHtml(id, label, qty, T) {
  if (!qty) return `<button class="plus" type="button" data-add="${id}" aria-label="${T.add}: ${label}">${icon('plus')}</button>`;
  return `<div class="bin" role="group" aria-label="${T.qty}: ${label}"><button type="button" data-bq="-1" aria-label="${qty < 2 ? T.remove : T.less}">${icon(qty < 2 ? 'trash' : 'minus')}</button><select aria-label="${T.qty}">${Array.from({ length: MAX_QTY }, (_, i) => `<option${i + 1 === qty ? ' selected' : ''}>${i + 1}</option>`).join('')}</select><button type="button" data-bq="1" aria-label="${T.plus}"${qty >= MAX_QTY ? ' data-max' : ''}>${icon('plus')}</button></div>`;
}
export const baseQuote = p => ({ price: p.price, list: p.list, offPct: p.list ? Math.round((p.list - p.price) * 100 / p.list) : 0, isDeal: false });
export const ph = (id, small = true) => `/img/p/${id}${small ? '-s' : ''}.webp`;
export function card(p, { T, lang, q = baseQuote(p), rank, eager, compare, h = 'h3' }) {
  const name = esc(p.name), href = `/${lang}/p/${p.id}/`;
  return `<article class="card" data-id="${p.id}">
<a class="card-img" href="${href}" tabindex="-1" aria-hidden="true"><img src="${ph(p.id)}" width="400" height="400" alt=""${eager ? '' : ' loading="lazy"'} decoding="async"></a>
${rank ? `<span class="rank">${rank}</span>` : ''}<span class="flag" data-flag>${q.isDeal ? T.daydeal : p.isNew ? T.tag_new : ''}</span>
<button class="fav" type="button" data-fav="${p.id}" aria-pressed="false" aria-label="${T.fav_add}: ${name}">${icon('heart')}</button>
<${h} class="card-t"><a href="${href}"><b>${esc(p.brand)}</b> ${name}</a></${h}>
${p.cond ? `<p class="cond">${esc(p.cond)}</p>` : ''}<div class="card-b"><div data-price="${p.id}">${priceBlock(q, T, lang)}</div></div>
${p.off ? `<p class="eta gone">${T.closed}</p>` : `<p class="eta" data-eta="${p.express ? 1 : 3}">&nbsp;</p>${p.sizes ? `<div class="add"><a class="plus" href="${href}" aria-label="${T.pick_size}: ${esc(p.brand)} ${name}">${icon('plus')}</a></div>` : `<div class="add" data-bin="${p.id}">${binHtml(p.id, `${esc(p.brand)} ${name}`, 0, T)}</div>`}`}${compare ? `
<button class="cmp" type="button" data-cmp="${p.id}" aria-pressed="false" aria-label="${T.compare}: ${esc(p.brand)} ${name}"><i></i>${T.compare}</button>` : ''}
</article>`;
}
