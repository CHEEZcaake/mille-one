import test from 'node:test'
import assert from 'node:assert/strict'
import { validate } from '../tools/validate-catalog.mjs'
import { PRODUCTS, GIFTS } from '../src/data/catalog.mjs'
import { SPEC_LABELS } from '../src/data/spec-labels.mjs'
import { missingForLaunch, PHOTOS_TO_REPLACE } from '../src/data/site.mjs'
import { PHOTOS } from '../src/data/photos.mjs'
import { existsSync, readFileSync } from 'node:fs'
import { parseAmount } from '../src/js/store.js'

const sourceUrl = 'https://example.org/item'
const item = {
  id: 'one', cat: 'care', brand: 'A', model: 'B', variant: 'C', gtin: '4006381333931',
  specs: { weight: '5 g', size: '5 cm', material: 'ABS', power: '1 W' }, goesWith: [],
  sourceUrl, checkedAt: '2024-02-29', price: 99, list: null,
  priceSourceUrl: sourceUrl, priceCheckedAt: '2026-01-01', stockStatus: 'in_stock',
  deal: false, express: true, isNew: false, best: 1
}
const entry = { name: 'A', desc: 'B', tags: ['C'] }
const copy = { one: { nl: entry, en: entry } }
const shot = { file: 'one.webp', sourceUrl, author: 'A', license: 'CC BY 4.0',
  licenseUrl: sourceUrl, changes: 'crop', alt: { nl: 'Een', en: 'One' } }
const photos = { one: [shot] }

test('launch checks identify sample prices and outstanding photo replacements', () => {
  const missing = missingForLaunch([...PRODUCTS, { id: 'sample', priceIsSample: true }])
  assert.ok(missing.includes('gerçek fiyat: sample'))
  for (const id of PHOTOS_TO_REPLACE) assert.ok(missing.includes('fotoğraf: ' + id))
})

test('manufacturer photos awaiting permission block a live build, including alternate views', () => {
  const missing = missingForLaunch(PRODUCTS)
  for (const [id, shots] of Object.entries(PHOTOS)) {
    assert.equal(missing.includes('fotoğraf izni: ' + id), shots.some(shot => shot.permissionPending), id)
    for (const shot of shots.filter(shot => shot.permissionPending)) {
      assert.match(shot.imageUrl, /^https:\/\//)
      assert.match(shot.sourceUrl, /^https:\/\//)
      assert.doesNotMatch(shot.license, /CC BY/i)
    }
  }
})

test('photo files belong to the product and both image sizes exist', () => {
  for (const { id, gtin } of PRODUCTS) {
    for (const { file, sourceUrl } of PHOTOS[id]) {
      assert.match(file, new RegExp('^' + id + '(?:--[0-9]+)?[.]webp$'))
      for (const name of [file, file.replace('.webp', '-s.webp')])
        assert.ok(existsSync(new URL('../public/img/p/' + name, import.meta.url)), name)
      const code = new URL(sourceUrl).pathname.match(/\/(\d{8,14})\/?$/)?.[1]
      if (gtin && code && sourceUrl.includes('openfoodfacts.org')) assert.equal(code, gtin, id)
    }
  }
})

test('catalog requires pairings and four to ten specs like the API', () => {
  for (const n of [3, 4, 10, 11]) {
    const specs = Object.fromEntries(Array.from({ length: n }, (_, i) => ['k' + i, 'x']))
    assert.equal(validate([{ ...item, specs }], copy, photos).length, n === 4 || n === 10 ? 0 : 1)
  }
  assert.ok(validate([{ ...item, goesWith: undefined }], copy, photos).length)
})

test('catalog products have labelled specifications and consistent source data', () => {
  const products = PRODUCTS
  const ids = products.map(p => p.id)
  const keyed = value => Object.fromEntries(ids.map(id => [id, value]))
  assert.deepEqual(validate(products, keyed(copy.one), keyed(photos.one)), [])
  assert.ok(products.filter(p => p.deal).length >= 8)
  for (const p of products) {
    const keys = Object.keys(p.specs)
    assert.ok(keys.length >= 4 && keys.length <= 10, p.id)
    assert.ok(Array.isArray(p.goesWith), p.id)
    for (const key of keys) {
      for (const lang of ['nl', 'en']) assert.ok(SPEC_LABELS[key]?.[lang]?.trim(), key)
    }
  }
})

test('sample prices require explicit opt-in and no retailer or check date', () => {
  const sample = { ...item, priceIsSample: true, priceSourceUrl: null, priceCheckedAt: null }
  assert.deepEqual(validate([sample], copy, photos), [])
  for (const change of [{ priceIsSample: false }, { priceIsSample: 'true' },
    { priceSourceUrl: sourceUrl }, { priceCheckedAt: item.priceCheckedAt },
    { specs: { color: { nl: 'wit' } } }]) {
    assert.ok(validate([{ ...sample, ...change }], copy, photos).length)
  }
})

test('valid catalog accepts absent GTIN and optional comparison price', () => {
  assert.deepEqual(validate([item], copy, photos), [])
  assert.deepEqual(validate([{ ...item, gtin: null, list: 100 }], copy, photos), [])
})

test('reports duplicate IDs, GTIN checksum, dates, prices and approval types', () => {
  const errors = validate([item, item, { ...item, gtin: '4006381333932', price: 0.1,
    list: 0, deal: 'yes', checkedAt: '2025-02-29', sourceUrl: 'file:///a' }], copy, photos).join()
  for (const key of ['id duplicate', 'gtin duplicate', 'gtin missing', 'price', 'list', 'deal', 'checkedAt', 'sourceUrl'])
    assert.ok(errors.includes('.' + key), key)
})

test('requires both languages, matching ids and photo credits', () => {
  const errors = validate([item], { one: { nl: entry, de: entry }, extra: {} },
    { one: [{ ...shot, author: ' ', license: 'CC BY-NC', alt: { en: '' } }] }).join()
  for (const key of ['one.en', 'one.de', 'extra', 'author', 'license', 'alt.en', 'alt.nl'])
    assert.ok(errors.includes(key), key)
  assert.ok(validate([null, item], null, { one: [null] }).length)
  assert.ok(validate([], {}, {}).length)
})

test('ranking is an integer from 1 through 100', () => {
  for (const best of [1, 100]) assert.deepEqual(validate([{ ...item, best }], copy, photos), [])
  for (const best of [false, 0, 101, 2.5, '1']) {
    assert.ok(validate([{ ...item, best }], copy, photos).some(e => e.includes('.best')))
  }
})

test('seller condition and translated photo changes require both languages', () => {
  const condition = { nl: 'Tweedehands', en: 'Pre-owned' }
  const changes = { nl: 'Uitsnede', en: 'Crop' }
  const product = { ...item, condition: 'used', specs: { ...item.specs, condition } }
  assert.deepEqual(validate([product], copy, { one: [{ ...shot, changes }] }), [])
  for (const invalid of ['Used', { nl: 'Gebruikt' }]) {
    assert.ok(validate([{ ...product, specs: { ...item.specs, condition: invalid } }], copy, photos).length)
  }
  assert.ok(validate([item], copy, { one: [{ ...shot, changes: { en: 'Crop' } }] }).length)
})

test('gift selection, pairings and headphone comparison', () => {
  const byId = new Map(PRODUCTS.map(p => [p.id, p]))
  assert.ok(GIFTS.length >= 12 && GIFTS.length <= 16)
  assert.equal(new Set(GIFTS).size, GIFTS.length)
  for (const id of GIFTS) {
    const p = byId.get(id)
    assert.ok(p && !p.specs.condition && p.price >= 1000 && p.price <= 30000, id)
    assert.ok(!['supermarkt', 'wereldkeuken'].includes(p.cat), id)
  }
  assert.deepEqual(byId.get('ps5').goesWith, ['dualsense', 'dualsense-black'])
  assert.deepEqual(byId.get('moccamaster').goesWith, ['de-aroma-rood', 'oatly-barista', 'lotus-speculoos'])
  for (const id of ['airpods-pro', 'airpods-max']) {
    for (const key of ['battery', 'bluetooth', 'transparency', 'anc', 'mass'])
      assert.ok(byId.get(id).specs[key], id + ' ' + key)
  }
  for (const goesWith of [null, ['one'], ['one', 'missing'], ['two', 'two']])
    assert.ok(validate([{ ...item, goesWith }], copy, photos).some(e => e.includes('.goesWith')))
})

test('localized measurements distinguish decimals and durations from versions', () => {
  const check = specs => validate([{ ...item, specs }], copy, photos)
  assert.deepEqual(check({ bluetooth: '5.3', wifi: '802.11n', stabilisation: 'HyperSmooth 3.0',
    chargeTime: { nl: '3,5 uur', en: '3.5 h' } }), [])
  for (const value of ['2 h 45 min', '6.1″', '4,8 L', { nl: '1 uur', en: '1,5 h' },
    { nl: 'f/12.7', en: 'f/12.7' }])
    assert.ok(check({ measurement: value }).some(e => e.includes('.specs.measurement.')))
})

test('directional recommendations and Dutch product data', () => {
  const byId = new Map(PRODUCTS.map(p => [p.id, p]))
  const groceries = new Set(['supermarkt', 'wereldkeuken'])
  for (const p of PRODUCTS.filter(p => groceries.has(p.cat)))
    assert.ok(p.goesWith.every(id => groceries.has(byId.get(id).cat)), p.id)
  for (const id of ['dualsense', 'dualsense-black']) assert.deepEqual(byId.get(id).goesWith, ['ps5'])
  assert.deepEqual(byId.get('mx-master').goesWith, ['macbook-air'])
  for (const id of ['jbl-flip-3', 'homepod-mini']) assert.ok(!byId.get(id).goesWith.includes('macbook-air'))
  assert.ok(byId.get('kanken').goesWith.every(id => !id.startsWith('switch-')))
  assert.equal(byId.get('barilla-spaghetti').specs.time, '9 min')
  assert.equal(byId.get('de-aroma-rood').specs.intensity, '6')
  assert.deepEqual(byId.get('fanta-orange').specs.orange, { nl: '6,5%', en: '6.5%' })
  assert.equal(byId.get('sanpellegrino').specs.orange, '10%')
  assert.equal(byId.get('sanpellegrino').specs.bloodOrange, '5%')
  assert.equal(byId.get('pringles-original').specs.weight, '165 g')
})

test('condition codes, stock and sizes are validated', () => {
  const ok = extra => validate([{ ...item, ...extra }], copy, photos).length === 0
  assert.ok(ok({ sizes: [] }) && ok({ sizes: [{ size: '42', stockStatus: 'in_stock' }] }))
  assert.equal(ok({ condition: 'used' }), false)
  assert.equal(ok({ stockStatus: 'maybe' }), false)
  for (const sizes of [['42'], [{ size: '42' }], [{ size: '4~2', stockStatus: 'in_stock' }],
    [{ size: '42', stockStatus: 'in_stock' }, { size: '42', stockStatus: 'unknown' }]]) assert.equal(ok({ sizes }), false)
  const code = Object.fromEntries(PRODUCTS.map(p => [p.id, p.condition]))
  assert.deepEqual(PRODUCTS.filter(p => p.condition !== 'new').map(p => p.id).sort(), ['gopro-hero9', 'kindle-paperwhite', 'ps5', 'roomba-780'])
  assert.deepEqual([code.ps5, code['roomba-780'], code['kindle-paperwhite'], code['gopro-hero9']], ['used', 'used', 'refurbished', 'refurbished'])
})

test('launch stops on unknown stock, missing sizes and undescribed used items', () => {
  const missing = p => missingForLaunch([{ id: 'x', stockStatus: 'in_stock', ...p }]).filter(m => m.endsWith(': x'))
  assert.deepEqual(missing({}), [])
  assert.deepEqual(missing({ stockStatus: 'out_of_stock' }), [])
  assert.deepEqual(missing({ stockStatus: 'unknown' }), ['stok: x'])
  assert.deepEqual(missing({ sizes: [] }), ['numaralar: x'])
  assert.deepEqual(missing({ sizes: [{ size: '42', stockStatus: 'unknown' }] }), ['stok: x'])
  assert.deepEqual(missing({ condition: 'used' }), ['ürün durumu notu: x', 'satılan parçanın fotoğrafı: x'])
  assert.deepEqual(missing({ condition: 'used', conditionNote: { nl: 'a', en: 'b' }, ownPhoto: true }), [])
})

test('groceries carry one comparable amount that matches the title', () => {
  for (const p of PRODUCTS.filter(p => ['supermarkt', 'wereldkeuken'].includes(p.cat))) {
    const amount = parseAmount(p.specs.volume ?? p.specs.weight)
    const title = /(?:\d+ [×x] )?\d+(?:[.,]\d+)? (?:ml|cl|l|g|kg)\b/i.exec(p.variant)
    assert.deepEqual(amount, parseAmount(title?.[0]), p.id)
  }
})

test('interface text keys are unique', () => {
  const source = readFileSync(new URL('../src/data/i18n.mjs', import.meta.url), 'utf8')
  const keys = Array.from(source.matchAll(/(?:^|[{,]\s+)(\w+): \[['"]/gm), m => m[1])
  assert.ok(keys.length > 150)
  assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [])
})
