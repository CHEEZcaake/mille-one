// node build.mjs [--origin=https://...] [--live]: src + public -> dist
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
import * as CATALOG from './src/data/catalog.mjs'; const { PRODUCTS: RAW } = CATALOG; import { SPEC_LABELS } from './src/data/spec-labels.mjs';
import { CATS } from './src/data/cats.mjs'; import { COPY } from './src/data/copy.mjs'; import { PHOTOS } from './src/data/photos.mjs';
import { LANGS, strings } from './src/data/i18n.mjs'; import { home, listing, product, page, simple, INDEXED } from './src/templates/pages.mjs';
import { LOGOS } from './src/data/logos.mjs'; import { validate } from './tools/validate-catalog.mjs'; import { missingForLaunch } from './src/data/site.mjs'; import { saleState, parseAmount } from './src/js/store.js';
const root = import.meta.dirname, arg = k => process.argv.find(a => a.startsWith('--' + k))?.split('=')[1] ?? process.argv.includes('--' + k);
const pages = !!arg('pages'), server = !!arg('server'), base = pages ? '/mille-one' : '';
const dist = path.resolve(root, arg('out') || (server ? 'dist-server' : pages ? 'dist-pages' : 'dist'));
const origin = arg('origin') || (server ? process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:' + (process.env.PORT || 4180) :
  pages ? 'https://cheezcaake.github.io' + base : 'http://localhost:4173'), live = !!arg('live'), t0 = Date.now(); let n = 0;
if (server && (pages || live)) throw Error('Sunuculu önizleme ayrı derlenir. --server tek başına kullanılmalı.');
if (server && (new URL(origin).origin !== origin || !/^https?:\/\//.test(origin))) throw Error('PUBLIC_ORIGIN geçersiz.');
// Derleme hedefi temizlenmeden önce kalıcı verilerin bu hedefte olmadığını doğrula.
if (server || process.env.DATABASE_PATH || process.env.BACKUP_DIR || arg('out')) {
  const { databasePath, checkPrivatePath } = await import('./server/database.mjs');
  checkPrivatePath(databasePath(), dist);
  checkPrivatePath(path.resolve(root, process.env.BACKUP_DIR || 'var/backups'), dist);
}
if (pages && live) throw Error('GitHub Pages yalnızca demo içindir.');
const eksik = live ? [...(/^https:\/\/(?!localhost)[^/]+$/.test(origin) ? [] : ['--origin=https://alanadiniz']), ...missingForLaunch(CATALOG.PRODUCTS)] : [];
if (eksik.length) { console.error('Yayın derlemesi durdu. Önce tamamlayın: ' + eksik.join(', ')); process.exit(1); }
const out = (f, s) => {
  if (typeof s === 'string') {
    s = s.replaceAll('/img/', `/img/${iv}/`);
    // Statik bağlantılar, srcset, CSS url() ve tarayıcı şablonlarındaki yerel yollar.
    if (pages && /\.(html|js|css|webmanifest)$/.test(f)) {
      s = s.replace(/(["'`(\s])\/(?=(?:nl|en|\$\{lang\}|img|js|fonts)\/|icons?[-.]|favicon\.|site\.)/gi, '$1' + base + '/');
    }
  }
  f = path.join(dist, f); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); n++;
};
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
// Görseller içerik sürümüyle adlanan klasöre gider: değişince tarayıcı önbelleği eskisini göstermez
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : path.join(d, e.name)), pub = path.join(root, 'public'), imgs = path.join(pub, 'img');
const iv = walk(imgs).sort().reduce((h, f) => h.update(path.basename(f)).update(fs.readFileSync(f)), crypto.createHash('sha1')).digest('hex').slice(0, 8);
fs.rmSync(dist, { recursive: true, force: true }); fs.cpSync(pub, dist, { recursive: true, filter: f => f !== imgs }); fs.cpSync(imgs, path.join(dist, 'img', iv), { recursive: true });
if (pages) {
  out('.nojekyll', '');
  out('site.webmanifest', read('public/site.webmanifest'));
}
const css = read('src/css/site.css').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '').replace(/\s*([{};,>])\s*/g, '$1');
// Tarayıcı modüllerini tek dosyada topla
const strip = s => s.replace(/^import .*?;?$/gm, '').replace(/^export /gm, '');
const modules = server ? ['store', 'card', 'remote', 'app'] : ['store', 'card', 'app'];
const js = `const SERVER = ${server};\n` + modules.map(f => strip(read(`src/js/${f}.js`))).join('\n');
const bad = validate(RAW, COPY, PHOTOS), full = p => COPY[p.id] && PHOTOS[p.id]?.length && p.price > 0, skip = RAW.filter(p => !full(p)); if (skip.length) console.warn('Eksik olduğu için atlandı: ' + skip.map(p => p.id).join(', ')); if (bad.length) console.warn(`Katalog uyarısı (${bad.length}):\n` + bad.slice(0, 12).map(e => ' - ' + (e.message || e)).join('\n'));
const PRODUCTS = RAW.filter(full).map(p => ({ ...p, stock: p.stockStatus, sizes: undefined, ...saleState(p, live), content: ['supermarkt', 'wereldkeuken'].includes(p.cat) ? parseAmount(['volume', 'weight'].map(k => p.specs[k]).find(Boolean)) : null, inStock: p.sizes?.some(s => s.stockStatus === 'in_stock') }));
const v = crypto.createHash('sha1').update(iv + css + js + JSON.stringify(PRODUCTS) + read('src/data/i18n.mjs') + read('src/data/copy.mjs') + read('src/data/photos.mjs')).digest('hex').slice(0, 8);
out('site.css', css);
const count = {}; PRODUCTS.forEach(p => { count[p.brand] = (count[p.brand] || 0) + 1; });
const BRANDS = Object.keys(count).sort((a, b) => !!LOGOS[b] - !!LOGOS[a] || count[b] - count[a] || a.localeCompare(b, 'nl', { sensitivity: 'base' })), urls = [];
// webp genişliği: küçük kaynak fotoğraflarda büyütme düğmesi basılmaz
const photoW = id => { const b = fs.readFileSync(path.join(root, 'public/img/p', id + '.webp')), k = b.toString('latin1', 12, 16); return Math.max(...k === 'VP8X' ? [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1] : k === 'VP8L' ? [(b.readUInt32LE(21) & 0x3fff) + 1, (b.readUInt32LE(21) >> 14 & 0x3fff) + 1] : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]); };
LANGS.forEach(lang => {
  const T = strings(lang), cats = CATS.map(k => ({ ...k, name: k.name[lang] }));
  const val = v => v && typeof v === 'object' ? v[lang] : String(v);
  const prods = PRODUCTS.map(p => { const t = COPY[p.id][lang], alt = COPY[p.id][LANGS.find(l => l !== lang)]; return { ...p, alt: { name: alt.name, tags: alt.tags }, small: photoW(p.id) < 700, best: p.best || 0, name: t.name, full: `${p.brand} ${t.name}`, desc: t.desc, tags: t.tags, short: t.name.split(/,\s/)[0], photos: PHOTOS[p.id], cond: p.condition === 'new' ? undefined : T['cond_' + p.condition], rows: Object.entries(p.specs.condition || ['supermarkt', 'wereldkeuken'].includes(p.cat) ? p.specs : { ...p.specs, condition: T.is_new }).map(([k, v]) => [k, SPEC_LABELS[k][lang], val(v)]) }; });
  const c = { T, lang, CATS: cats, PRODUCTS: prods, BRANDS, GIFTS: (CATALOG.GIFTS || []).filter(i => prods.some(p => p.id === i)), live, pages, server, origin, v }, w = (u, s, map = true) => { out(`${lang}/${u}index.html`, s); if (map) urls.push(`${lang}/${u}`); };
  // Sayfalara gömülü metinler tarayıcı paketine girmez
  const T2 = Object.fromEntries(Object.entries(T).filter(([k]) => !/^(k_|s_[a-z0-9]+(_b)?$|l_|h_|usp|meta|promo|nojs|ft_|nf|war_|ret_|photo_by|credits|price_|spec_src|sample|co_c|co_d|co_pay|pc_t|pc_s)/.test(k) || ['co_changed', 's_beauty', 's_schoon', 's_opreis', 's_koffie', 's_ontbijt', 's_again', 's_gift'].includes(k)));
  const data = prods.map(({ id, cat, brand, cond, condition, off, sizes, content, model, gtin, price, list, deal, express, isNew, name, tags, alt, short, best, goesWith }) => ({ id, cat, brand, cond, condition, off, sizes, content: content || undefined, model, gtin, price, list, deal, express, isNew, name, tags, alt, short, best, goesWith }));
  out(`js/specs-${lang}.json`, JSON.stringify({ labels: Object.fromEntries(prods.flatMap(p => p.rows.map(([k, l]) => [k, l]))), items: Object.fromEntries(prods.map(p => [p.id, Object.fromEntries(p.rows.map(([k, , v]) => [k, v]))])) }));
  out(`js/app-${lang}.js`, `const LANG=${JSON.stringify(lang)},V=${JSON.stringify(v)},T=${JSON.stringify(T2)},CATS=${JSON.stringify(cats.map(({ id, name }) => ({ id, name })))},PRODUCTS=${JSON.stringify(data)};\n${js}`);
  w('', home(c)); w('all/', listing(c)); cats.forEach(k => w(`c/${k.id}/`, listing(c, k))); prods.forEach(p => w(`p/${p.id}/`, product(c, p)));
  for (const k of Object.keys(simple)) {
    if (pages && ['checkout', 'order'].includes(k)) continue;
    if (k !== '404') w(k + '/', page(c, k), INDEXED.includes(k)); else out(`${lang}/404.html`, page(c, k));
  }
});
fs.copyFileSync(path.join(dist, 'nl/404.html'), path.join(dist, '404.html')); n++;
out('index.html', `<!doctype html><html lang="nl"><meta charset="utf-8"><title>Millé One</title><meta name="viewport" content="width=device-width">${pages ? '<meta name="robots" content="noindex">' : ''}<link rel="canonical" href="${origin}/nl/"><script>const l=(navigator.languages||[]).map(x=>x.slice(0,2)).find(x=>${JSON.stringify(LANGS)}.includes(x))||'nl';location.replace('${base}/'+l+'/')</script><p>${LANGS.map(l => `<a href="/${l}/" lang="${l}">${strings(l).lang_name}</a>`).join(' ')}</p></html>`);
out('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${origin}/${u}</loc></url>`).join('')}</urlset>`);
out('robots.txt', live ? `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
console.log(`${n} dosya, ${Date.now() - t0} ms, sürüm ${v}${live ? '' : ', arama motorlarına kapalı (--live ile açılır)'}`);
