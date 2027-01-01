import test from 'node:test'
import assert from 'node:assert/strict'
import { PRODUCTS, GIFTS } from '../src/data/catalog.mjs'
import { COPY } from '../src/data/copy.mjs'
import { searchProducts } from '../src/js/store.js'

const queries = {
  nl: [
    ['airpod', 'airpods-pro'],
    ['ps 5', 'ps5'],
    ['playstation controler', 'dualsense'],
    ['koffie zetapparaat', 'moccamaster'],
    ['raybans', 'rayban-clubmaster'],
    ['g shock', 'gshock-ga100'],
    ['kanken', 'kanken'],
    ['stofzuiger robot', 'roomba-780'],
    ['iphone15', 'iphone-15-pro'],
    ['fjallraven rugzak', 'kanken'],
    ['philips one blade', 'oneblade'],
    ['casio f91w', 'casio-f91w'],
    ['sony ps5', 'ps5'],
    ['nintnedo switch', 'switch-oled'],
    ['koffiezetaparaat', 'moccamaster'],
    ['moccamster', 'moccamaster'],
    ['ulker', 'ulker-cikolata'],
    ['soja saus', 'kikkoman'],
    ['lego 10258', 'lego-london-bus'],
    ['dyson 360', 'dyson-vis-nav']
  ],
  en: [
    ['coffee machine', 'moccamaster'],
    ['soy sauce', 'kikkoman'],
    ['robot vacuums', 'dyson-vis-nav'],
    ['airpods max', 'airpods-max'],
    ['wireless headphones', 'airpods-pro'],
    ['apple watch ultra', 'watch-ultra-2'],
    ['bluetooth speakers', 'jbl-flip-3'],
    ['go pro hero 9', 'gopro-hero9'],
    ['kindel paperwhite', 'kindle-paperwhite'],
    ['mxmaster', 'mx-master'],
    ['xbox seriesx', 'xbox-series-x'],
    ['kitchen aid mixer', 'kitchenaid-artisan'],
    ['air fryer', 'airfryer'],
    ['casio ga100', 'gshock-ga100'],
    ['ray ban sunglasses', 'rayban-clubmaster'],
    ['nutela', 'nutella'],
    ['heinz tomato', 'heinz-ketchup'],
    ['instant noodles', 'indomie'],
    ['barilla spagetti', 'barilla-spaghetti'],
    ['coconut milk', 'gotan-kokosmelk']
  ]
}

for (const [lang, cases] of Object.entries(queries)) {
  const catalog = PRODUCTS.map(p => ({ ...p, ...COPY[p.id][lang] }))
  test(lang + ' catalogue searches return the expected product in the top three', () => {
    const misses = []
    for (const [query, expected] of cases) {
      const top = searchProducts(catalog, query, lang).slice(0, 3).map(p => p.id)
      if (!top.includes(expected)) misses.push({ query, expected, top })
    }
    assert.deepEqual(misses, [])
  })
}

for (const lang of ['nl', 'en']) {
  const catalog = PRODUCTS.map(p => ({ ...p, ...COPY[p.id][lang] }))
  const ids = q => searchProducts(catalog, q, lang).map(p => p.id)
  test(lang + ' aliases, missing qualifiers and direct matches', () => {
    for (const q of ['coffee machine', 'koffiemachine', 'een koffiemachine met xyzzy'])
      assert.deepEqual(ids(q), ['moccamaster'])
    assert.deepEqual(ids('hair dryer'), ['supersonic'])
    assert.deepEqual(ids('earbuds'), ['airpods-pro'])
    assert.deepEqual(ids('sony').sort(), ['dualsense', 'dualsense-black', 'ps5'])
    assert.deepEqual(ids('for voor met een the a de het'), [])
    assert.deepEqual(ids('sony nutella'), [])
    assert.deepEqual(ids('sony chocolonely'), [])
    assert.deepEqual(ids('iphone 999999'), [])
    assert.deepEqual(ids('xyzzy foofoo sony'), [])
  })
  test(lang + ' word boundaries and snack plurals', () => {
    if (lang === 'nl') {
      assert.deepEqual(ids('mes'), ['victorinox-fibrox'])
      assert.equal(ids('telefoon')[0], 'iphone-15-pro')
    }
    assert.deepEqual(ids('water'), ['san-pellegrino-6'])
    assert.deepEqual(ids('snacks'), ids('snack'))
    for (const id of ['lays-naturel', 'pringles-original', 'conimex-kroepoek'])
      assert.ok(ids('snacks').slice(0, 3).includes(id))
  })
  test(lang + ' gift intent respects audience', () => {
    for (const q of ['present', 'gift', 'cadeau', 'cadeau voor hem', 'kado', 'kados', 'kadootje', 'cadeau voor mijn zus']) assert.deepEqual(ids(q), GIFTS)
    assert.deepEqual(searchProducts(catalog.filter(p => p.id === GIFTS[1]), 'gift', lang).map(p => p.id), [GIFTS[1]])
    for (const q of ['cadeau onder 25 euro', 'gift under 25']) {
      assert.deepEqual(ids(q), ['rubiks-cube', 'nerf-llama', 'casio-f91w'])
      const items = [2500, 2499, 2600].map((price, i) => ({ id: GIFTS[i], price, deal: i === 2 }))
      assert.deepEqual(searchProducts(items, q, lang), items.slice(1))
    }
    assert.deepEqual(ids('christmas gift'), ids('present'))
    for (const q of ['gift for kids', 'cadeau voor kinderen'])
      assert.deepEqual(ids(q).sort(), ['brio-racewagen', 'hot-wheels-camaro', 'nerf-llama'])
  })
}

test('infix matches require five characters and rank below prefixes', () => {
  const sample = [{ name: 'abcdefg' }, { name: 'bcdefgh' }]
  assert.deepEqual(searchProducts(sample, 'bcde'), [sample[1]])
  assert.deepEqual(searchProducts(sample, 'bcdef'), [sample[1], sample[0]])
})

for (const lang of ['nl', 'en']) {
  const other = lang === 'nl' ? 'en' : 'nl'
  const catalog = PRODUCTS.map(p => ({ ...p, ...COPY[p.id][lang], alt: COPY[p.id][other] }))
  const ids = q => searchProducts(catalog, q, lang).map(p => p.id)
  test(lang + ' every product is first for its own brand and full title', () => {
    const misses = catalog.filter(p => ids(p.brand + ' ' + p.name)[0] !== p.id).map(p => p.id)
    assert.deepEqual(misses, [])
    assert.deepEqual(ids('iPhone 999999'), [])
  })
  test(lang + ' falls back to the other language and knows the item condition', () => {
    const coffee = ['de-aroma-rood', 'lotus-speculoos', 'moccamaster', 'oatly-barista']
    for (const q of ['koffie', 'coffee']) assert.deepEqual(ids(q).sort(), coffee)
    assert.deepEqual(ids('refurbished').sort(), ['gopro-hero9', 'kindle-paperwhite'])
    for (const q of ['tweedehands', 'second hand', 'pre-owned', 'gebruikt', 'used']) assert.deepEqual(ids(q).sort(), ['ps5', 'roomba-780'])
    assert.equal(ids('friet')[0], 'heinz-ketchup')
    assert.equal(ids('nutela')[0], 'nutella')
    assert.ok(searchProducts(catalog, 'koffie', 'en').every(p => catalog.includes(p)))
  })
}
