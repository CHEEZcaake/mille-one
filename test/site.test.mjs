import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PRODUCTS } from '../src/data/catalog.mjs'
import { COPY } from '../src/data/copy.mjs'
import { filterSort, searchProducts } from '../src/js/store.js'
import { PHOTOS } from '../src/data/photos.mjs'
import { SPEC_LABELS } from '../src/data/spec-labels.mjs'

const dist = resolve(import.meta.dirname, '..', process.env.DIST || 'dist')
assert.ok(existsSync(dist), dist + ' bulunamadı. Bu test yalnızca mevcut derleme çıktısını okur.')
const files = new Set(readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name).slice(dist.length).replaceAll('\\', '/')))
const read = file => readFileSync(join(dist, file), 'utf8')
const photoRoot = [...files].find(path => /^\/img\/(?:[a-f0-9]{8}\/)?p\//.test(path))?.split('/p/')[0]
const languages = ['nl', 'en']

// Only the static markup emitted by the site templates. Ignore script bodies.
function tags(html) {
  const markup = html.replace(/<!--[\s\S]*?-->|(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1')
  return Array.from(markup.matchAll(/<([a-z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi),
    ([, tag, body]) => {
      const attrs = {}
      for (const [, key, double, single, bare] of body.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        attrs[key.toLowerCase()] = (double ?? single ?? bare ?? '').replaceAll('&amp;', '&')
      }
      return { tag: tag.toLowerCase(), ...attrs }
    })
}

const pages = new Map()
const ids = new Map()
const duplicates = []
for (const file of files) {
  if (!/\.(html|svg)$/.test(file)) continue
  const elements = tags(read(file))
  const names = new Set()
  for (const { id } of elements) {
    if (id == null) continue
    if (names.has(id)) duplicates.push(file + ' #' + id)
    names.add(id)
  }
  ids.set(file, names)
  if (file.endsWith('.html')) pages.set(file, elements)
}

test('nl and en have the same pages', () => {
  assert.ok(pages.has('/index.html'))
  const routes = lang => [...pages.keys()].filter(p => p.startsWith('/' + lang + '/')).map(p => p.slice(3)).sort()
  const nl = routes('nl')
  for (const path of ['/index.html', '/compare/index.html', '/credits/index.html',
    ...PRODUCTS.map(p => '/p/' + p.id + '/index.html')]) assert.ok(nl.includes(path), path)
  for (const lang of languages.slice(1)) assert.deepEqual(routes(lang), nl, lang)
})

for (const lang of languages) {
  test(lang + ' comparison page has localized specs and labels for every product', () => {
    const compare = pages.get('/' + lang + '/compare/index.html')
    assert.ok(compare.some(e => 'data-compare' in e))
    const { items, labels } = JSON.parse(read('/js/specs-' + lang + '.json'))
    assert.deepEqual(Object.keys(items).sort(), PRODUCTS.map(p => p.id).sort())
    for (const { id, specs } of PRODUCTS) {
      for (const [key, value] of Object.entries(specs)) {
        assert.equal(items[id][key], value[lang] ?? value, id + ' ' + key)
        assert.equal(labels[key], SPEC_LABELS[key][lang], key)
      }
    }
  })

  test(lang + ' product galleries and credits cover each catalog photo', () => {
    const credits = read('/' + lang + '/credits/index.html')
    const rows = new Map(Array.from(credits.matchAll(/<li\b[^>]*>[\s\S]*?<\/li>/gi), ([html]) => {
      const elements = tags(html)
      return [elements[0].id, elements.map(e => e.href).filter(Boolean)]
    }))
    for (const { id } of PRODUCTS) {
      const page = pages.get('/' + lang + '/p/' + id + '/index.html')
      assert.ok(PHOTOS[id]?.length && rows.has(id), id)
      for (const photo of PHOTOS[id]) {
        assert.ok(photoRoot, 'Ürün görseli klasörü bulunamadı')
        const path = photoRoot + '/p/' + photo.file
        assert.ok(files.has(path), path)
        assert.ok(page.some(e => e.src === path || e['data-shot'] === path), path)
        assert.ok(rows.get(id).includes(photo.sourceUrl), id + ' ' + photo.sourceUrl)
      }
    }
  })
}

test('unique IDs within each document', () => assert.deepEqual(duplicates, []))

const canonicals = elements => elements.filter(e => e.tag === 'link' && e.rel === 'canonical')
const origin = URL.parse(canonicals(pages.get('/index.html') ?? [])[0]?.href)?.origin ?? 'http://localhost:4173'
const route = file => file.replace(/index\.html$/, '')

test('html language matches each page', () => {
  for (const [file, elements] of pages) {
    const lang = file.split('/').length === 2 ? 'nl' : file.split('/')[1]
    assert.ok(languages.includes(lang), file)
    assert.equal(elements.find(e => e.tag === 'html')?.lang, lang, file)
  }
})

test('each canonical URL matches its page', () => {
  const errors = []
  for (const [file, elements] of pages) {
    const expected = file === '/index.html' ? '/nl/' : file === '/404.html' ? '/nl/404.html' : route(file)
    const links = canonicals(elements)
    if (links.length !== 1 || links[0].href !== origin + expected) errors.push(file + ' canonical expected ' + origin + expected)
  }
  assert.deepEqual(errors, [])
})

test('images have an alt attribute and a source', () => {
  const errors = []
  for (const [file, elements] of pages) {
    for (const e of elements) {
      // Empty alt is intentional for decorative images.
      if (e.tag === 'img' && (e.alt == null || !e.src?.trim())) errors.push(file + ' ' + e.src)
    }
  }
  assert.deepEqual(errors, [])
})

function checkReferences(references) {
  const errors = new Set()
  for (const [file, elements] of pages) {
    const base = new URL(route(file), origin)
    for (const e of elements) {
      for (const ref of references(e)) {
        if (ref == null) continue
        const url = new URL(ref, base)
        if (url.origin !== origin) continue
        let target = decodeURIComponent(url.pathname)
        if (target.endsWith('/')) target += 'index.html'
        else if (files.has(target + '/index.html')) target += '/index.html'
        if (!files.has(target) || (url.hash && !ids.get(target)?.has(decodeURIComponent(url.hash.slice(1))))) {
          errors.add(file + ' -> ' + ref)
        }
      }
    }
  }
  assert.deepEqual([...errors], [])
}

for (const lang of languages) {
  test(lang + ' homepage product links return at least one product', () => {
    const base = new URL('/' + lang + '/', origin)
    const products = PRODUCTS.map(p => ({ ...p, ...COPY[p.id][lang] }))
    const links = pages.get(base.pathname + 'index.html').filter(e => e.tag === 'a' && e.href)
    const empty = []
    let checked = 0
    for (const href of new Set(links.map(e => e.href))) {
      const { origin: host, pathname, searchParams: s } = new URL(href, base)
      const match = pathname.match(/^\/(nl|en)\/(all|c|p|compare)(?:\/([^/]+))?\/?$/)
      if (host !== origin || !match) continue
      const [, , type, id] = match
      if (type === 'compare' && !s.has('ids')) continue
      checked++
      let pool = products
      if (type === 'p') pool = products.filter(p => p.id === id)
      else {
        if (s.has('ids')) {
          const selection = new Set(s.get('ids').split(','))
          pool = products.filter(p => selection.has(p.id))
        } else if (s.get('q')) pool = searchProducts(products, s.get('q'), lang)
        if (type !== 'compare') {
          const cards = new Set((pages.get(pathname + 'index.html') ?? []).map(e => e['data-id']))
          pool = pool.filter(p => cards.has(p.id) && (type !== 'c' || p.cat === id))
          pool = filterSort(pool, {
            cats: s.getAll('cat'), brands: s.getAll('brand'),
            min: s.get('min'), max: s.get('max'), onlyDeals: s.has('deals'),
            onlyExpress: s.has('express'), onlyNew: s.has('new')
          }, { products, lang, now: new Date(2026, 11, 30) })
        }
      }
      if (!pool.length) empty.push(href)
    }
    assert.ok(checked > 0)
    assert.deepEqual(empty, [])
  })
}

test('internal links and fragments resolve', () => {
  checkReferences(e => [e.href, e.action])
})

test('assets, gallery images and responsive image candidates exist', () => {
  checkReferences(e => {
    const refs = [e.src, e['data-shot'], e.poster]
    if (e.srcset) refs.push(...e.srcset.split(',').map(s => s.trim().split(/\s+/)[0]))
    return refs
  })
})

test('structured data never claims unconfirmed stock and uses the condition code', () => {
  const kind = { new: 'New', used: 'Used', refurbished: 'Refurbished' }
  for (const lang of languages) for (const p of PRODUCTS) {
    const html = read('/' + lang + '/p/' + p.id + '/index.html')
    const { offers } = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1])
    assert.equal(offers.itemCondition, 'https://schema.org/' + kind[p.condition] + 'Condition', p.id)
    if (p.sizes ? !p.sizes.length : p.stockStatus === 'unknown') assert.equal(offers.availability, undefined, p.id)
    if (p.sizes && !p.sizes.length) assert.ok(!/data-(?:buy|useqty)/.test(html), p.id)
  }
})
