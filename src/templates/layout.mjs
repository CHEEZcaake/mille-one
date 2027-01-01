import { icon, esc, ph } from '../js/card.js';
import { LANGS, strings } from '../data/i18n.mjs';
import { COMPANY } from '../data/site.mjs';
export const logo = '<span class="logo" aria-hidden="true">Mill<span class="e">e</span> One</span>';
const names = Object.fromEntries(LANGS.map(l => [l, strings(l).lang_name]));

export function layout(c, { title, desc, path = '', body, page, head = '', bar = '', index = true }) {
  const { T, lang, CATS, live, origin, v } = c, u = s => `/${lang}/${s}`;
  const promos = [['truck', T.promo1, 'help/#h_del'], ['bolt', T.promo2, 'all/?deals=1'], ['tag', T.promo3, 'cart/']];
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(desc || T.meta_desc)}">
${live && index ? '' : '<meta name="robots" content="noindex">\n'}<link rel="canonical" href="${origin}${u(path)}">
${LANGS.map(l => `<link rel="alternate" hreflang="${l}" href="${origin}/${l}/${path}">`).join('')}
<meta name="theme-color" content="#2b0b1f"><meta property="og:title" content="${esc(title)}"><meta property="og:type" content="website">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon-180.png"><link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/fonts/sofia-sans-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/sofia-sans-extra-condensed-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css?v=${v}">
${head}<script type="module" src="/js/app-${lang}.js?v=${v}"></script>
</head>
<body data-page="${page}"${c.pages ? ' data-demo' : ''}>
<a class="skip" href="#main">${T.skip}</a>
<div class="top"><div class="wrap">
<details class="lang"><summary>${icon('globe')}<span>${lang.toUpperCase()}</span><span class="lang-n">${T.lang_name}</span></summary><ul>${LANGS.map(l => `<li><a href="/${l}/${path}" lang="${l}" hreflang="${l}"${l === lang ? ' aria-current="true"' : ''}>${names[l]}</a></li>`).join('')}</ul></details>
${c.pages ? `<div class="promo">${T.demo_notice}</div>` : `<div class="promo" data-promo><button type="button" data-dir="-1" aria-label="${T.prev}">${icon('left')}</button><div>${promos.map(([i, t, h], k) => `<a href="${u(h)}"${k ? ' hidden' : ''}>${icon(i)}${t}</a>`).join('')}</div><button type="button" data-dir="1" aria-label="${T.next}">${icon('right')}</button></div>`}
<a class="top-help" href="${u('help/')}">${icon('help')}${T.help}</a>
</div></div>
<header class="head"><div class="wrap">
<a class="home" href="${u('')}" aria-label="Millé One, ${T.home}">${logo}</a>
<button class="pill cats-b" type="button" aria-expanded="false" aria-controls="mega" data-mega>${icon('menu')}<span>${T.menu}</span></button>
<form class="search" action="${u('all/')}" role="search"><label class="sr" for="q">${T.search}</label><input id="q" name="q" type="search" autocomplete="off" placeholder="${T.search_ph}" role="combobox" aria-expanded="false" aria-controls="sug" aria-autocomplete="list"><button type="submit" aria-label="${T.search}">${icon('search')}</button><div id="sug" class="sug" role="listbox" aria-label="${T.search}" hidden></div></form>
<button class="pc" type="button" data-open="pc">${icon('pin')}<span data-pc>${T.set_pc}</span></button>
<a class="round favs-a" href="${u('favorites/')}" aria-label="${T.favs}">${icon('heart')}</a>
<a class="round cart-a" href="${u('cart/')}" aria-label="${T.cart}">${icon('cart')}<span class="count" data-count hidden></span></a>
<a class="pill acc" href="${u('account/')}">${icon('user')}<span>${T.account}</span></a>
</div>
<div class="mega" id="mega" hidden><div class="mega-in"><ul>${CATS.map((k, i) => `<li><a href="${u(`c/${k.id}/`)}" data-cat="${k.id}"${i ? '' : ' class="on"'}>${k.name}</a></li>`).join('')}<li><a href="${u('all/')}">${T.all}</a></li></ul><div class="mega-g">${CATS.map((k, i) => `<div data-panel="${k.id}"${i ? ' hidden' : ''}>${c.PRODUCTS.filter(p => p.cat === k.id).slice(0, 8).map(p => `<a href="${u(`p/${p.id}/`)}"><img src="${ph(p.id)}" width="96" height="96" alt="" loading="lazy"><span>${esc(p.short)}</span></a>`).join('')}</div>`).join('')}</div></div></div>
</header>
<nav class="nav" aria-label="${T.menu}"><ul class="wrap">${CATS.map(k => `<li><a href="${u(`c/${k.id}/`)}"${path === `c/${k.id}/` ? ' aria-current="page"' : ''}>${k.name}</a></li>`).join('')}<li><a class="hot" href="${u('all/?deals=1')}">${T.deals}</a></li></ul></nav>
<noscript><p class="nojs">${T.nojs}</p></noscript>
<main id="main" tabindex="-1">${body}</main>
<footer class="foot"><div class="wrap">
<ul class="usps">${[['truck', T.usp1, T.usp1b], ['back', T.usp2, T.usp2b], ['tag', T.usp3, T.usp3b]].map(([i, a, b]) => `<li>${icon(i)}<p><b>${a}</b> ${b}</p></li>`).join('')}</ul>
<div class="cols"><div class="about">${logo}<p>${T.meta_desc}</p></div>
<div><h2>${T.ft_shop}</h2><ul>${CATS.map(k => `<li><a href="${u(`c/${k.id}/`)}">${k.name}</a></li>`).join('')}</ul></div>
<div><h2>${T.ft_help}</h2><ul>${['h_del', 'h_ret', 'h_pay', 'h_contact', 'h_priv'].map(k => `<li><a href="${u('help/#' + k)}">${T[k]}</a></li>`).join('')}<li><a href="${u('credits/')}">${T.credits}</a></li></ul></div>
<div><h2>${T.account}</h2><ul><li><a href="${u('account/')}">${T.orders}</a></li><li><a href="${u('favorites/')}">${T.favs}</a></li><li><a href="${u('compare/')}">${T.compare}</a></li><li><a href="${u('cart/')}">${T.cart}</a></li></ul></div></div>
<p class="legal">© ${new Date().getFullYear()} ${esc(COMPANY.legalName || 'Millé One')}${COMPANY.address ? `, ${esc(COMPANY.address)}` : ''}${COMPANY.kvk ? `. KVK ${esc(COMPANY.kvk)}` : ''}${COMPANY.btw ? `. Btw ${esc(COMPANY.btw)}` : ''}</p>
</div></footer>
<nav class="tabbar" aria-label="${T.quick}">${[['home', '', T.t_home, page === 'home'], ['cats', 'categories/', T.menu, page === 'categories' || path.startsWith('c/')], ['cart', 'cart/', T.cart, page === 'cart'], ['user', 'account/', T.account, ['account', 'favorites', 'order'].includes(page)]].map(([i, h, t, on]) => `<a href="${u(h)}"${on ? ' aria-current="page"' : ''}>${icon(i)}<span>${t}</span>${i === 'cart' ? '<span class="count" data-count hidden></span>' : ''}</a>`).join('')}</nav>
<a class="totop" href="#" data-top aria-label="${T.top}">${icon('up')}</a>
${bar}
<dialog id="pc" class="dlg" aria-labelledby="pct"><form method="dialog" data-pcform novalidate><button class="x" type="button" data-close aria-label="${T.close}">${icon('x')}</button><h2 id="pct">${T.pc_title}</h2><p>${T.pc_sub}</p><label for="pci">${T.f_pc}</label><input id="pci" name="postcode" autocomplete="postal-code" placeholder="1012 AB" aria-describedby="pce"><p class="err" id="pce" role="alert"></p><button class="btn dark" type="submit">${T.save}</button></form></dialog>
<dialog id="mini" class="mini" aria-labelledby="mit"><div class="mini-h"><h2 id="mit">${T.added}</h2><button class="x" type="button" data-close aria-label="${T.close}">${icon('x')}</button></div><div data-mini></div></dialog>
<div class="toast" role="status" aria-live="polite" data-toast></div>
</body></html>`;
}
