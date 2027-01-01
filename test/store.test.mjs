import test from 'node:test'
import assert from 'node:assert/strict'
import { binHtml, MAX_QTY, priceBlock } from '../src/js/card.js'
import { strings } from '../src/data/i18n.mjs'
import {
  formatPrice, dealIds, dealEndsAt, priceOf, addLine, setQty, removeLine,
  totals, validateCoupon, searchProducts, filterSort, normalizePostcode,
  validateAddress, createStorage, createStoreRepository
} from '../src/js/store.js'

test('card selector covers exactly the quantities accepted by the cart', () => {
  assert.equal(MAX_QTY, 10)
  for (const lang of ['nl', 'en']) {
    const render = qty => binHtml('a', 'A', qty, strings(lang))
    assert.match(render(0), /data-add="a"/)
    for (const qty of [1, 9, 10]) {
      const html = render(qty)
      const options = [...html.matchAll(/<option( selected)?>(\d+)<\/option>/g)]
      assert.deepEqual(options.map(m => +m[2]), [1,2,3,4,5,6,7,8,9,10])
      assert.deepEqual(options.filter(m => m[1]).map(m => +m[2]), [qty])
      assert.equal(html.includes('data-max'), qty === 10)
    }
  }
})

test('card stepper changes only the requested line and persists the 0/10 boundaries', () => {
  const data = new Map()
  const db = createStorage({ getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) })
  const rest = [{ id: 'b', qty: 2 }]
  db.saveCart(rest)
  for (const qty of [1, 2, 9, 10, 11, 99, 10, 1, 0, 0]) {
    const items = db.loadCart()
    const before = structuredClone(items)
    const next = setQty(items, 'a', qty)
    assert.deepEqual(items, before)
    assert.equal(db.saveCart(next), true)
    assert.deepEqual(db.loadCart(), qty ? [...rest, { id: 'a', qty: Math.min(qty, 10) }] : rest)
  }
  const full = setQty(rest, 'a', 10)
  assert.deepEqual(removeLine(full, 'a'), rest)
  assert.deepEqual(removeLine(rest, 'a'), rest)
  assert.deepEqual(setQty(full, 'a', 0), removeLine(full, 'a'))
})

test('device lists stay separate from the remote adapter and cart', () => {
  const db = createStoreRepository({ read: assert.fail, save: assert.fail })
  for (const key of ['seen', 'compare']) {
    assert.deepEqual(db.deviceIds(key, [key]), [key])
    assert.deepEqual(db.deviceIds(key), [key])
  }
  assert.deepEqual(db.deviceIds('cart', ['a']), [])
  assert.deepEqual(db.deviceIds('seen', []), [])
  assert.deepEqual(db.deviceIds('compare'), ['compare'])
})

test('checkout sends contact data only to the remote adapter and awaits confirmation', async () => {
  const form = { email: 'test@example.org' }
  const order = { nr: 'M1-TEST', lines: [{ id: 'a', qty: 1 }] }
  const data = new Map()
  const local = createStorage({ getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) })
  assert.equal(await local.placeOrder(order, form), true)
  assert.deepEqual([...data], [['mille.orders.v1', JSON.stringify([order])]])
  const remote = createStoreRepository({
    read: key => key === 'cart' ? order.lines : null,
    save: () => assert.fail('remote checkout must not save a local order'),
    async placeOrder(o, d) {
      assert.deepEqual([o, d], [order, form])
      return false
    }
  })
  await remote.ready
  assert.deepEqual(remote.loadCart(), order.lines)
  assert.equal(await remote.placeOrder(order, form), false)
  const pending = createStoreRepository({ async placeOrder() { return { status: 'pending' } } })
  assert.equal(await pending.placeOrder(order, form), false)
  const blocked = createStorage({ getItem: () => JSON.stringify([order]), setItem: assert.fail })
  assert.equal(await blocked.placeOrder(order, form), false)
})

const now = new Date(2026, 2, 29, 0, 1)
const tea = {
  id: 'a', cat: 'food', brand: 'Mila', price: 1199, list: 1999, deal: true,
  name: { nl: 'Thee', en: 'Tea' },
  tags: { nl: ['groen'], en: ['green'] }, express: true, isNew: true
}
const soap = { id: 'b', cat: 'care', brand: 'Zonna', price: 1100, list: null,
  name: 'Aloë vera', tags: ['thee'] }
const products = Object.freeze([soap, tea])
const context = { products, now }
const cart = Object.freeze([Object.freeze({ id: 'a', qty: 2 })])

test('duplicate rows cannot bypass quantity limits or qualify for free delivery', () => {
  const rows = [null, { id: 'b', qty: 10 }, { id: 'b', qty: 8 }, { id: 'a', qty: 1.5 }]
  const t = totals(rows, [tea, { ...soap, price: 200 }])
  assert.deepEqual([t.lines.length, t.count, t.subtotal, t.shipping], [1, 10, 2000, 399])
})

test('malformed storage and declined coupon objects cannot grant a discount', () => {
  const rejected = validateCoupon('MILLE10', { firstOrder: false })
  for (const coupon of [rejected, ['MILLE10'], { toString: 'x' }, { code: ['MILLE10'] }]) {
    const db = createStorage({ getItem: () => JSON.stringify(coupon) })
    assert.equal(db.loadCoupon(), null)
    assert.equal(db.loadPostcode(), null)
    assert.equal(totals(cart, products, { coupon }).discount, 0)
  }
})

test('invalid orders cannot consume first-order eligibility or overwrite history', async () => {
  const good = { nr: 'M1-1', lines: cart }
  const bad = ['nr', 'total', 'date', 'eta', 'pay', 'point'].map(k => ({ ...good, [k]: { toString: 'x' } }))
  for (const qty of [0, 11, 1.5, '2', null]) bad.push({ ...good, lines: [{ id: 'a', qty }] })
  const db = createStorage({ getItem: () => JSON.stringify(bad), setItem: assert.fail })
  assert.deepEqual(db.loadOrders(), [])
  for (const order of bad) assert.equal(await db.placeOrder(order, {}), false)
})

test('two tabs detect stale cart writes and can retry after rereading', () => {
  const data = new Map()
  const storage = { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) }
  const a = createStorage(storage), b = createStorage(storage)
  const stale = b.loadCart()
  assert.ok(a.saveCart(addLine(a.loadCart(), 'a')))
  assert.equal(b.saveCart(addLine(stale, 'b')), false)
  assert.ok(b.saveCart(addLine(b.loadCart(), 'b')))
  assert.deepEqual(a.loadCart(), [{ id: 'a', qty: 1 }, { id: 'b', qty: 1 }])
})

test('locale and thousands separators', () => {
  assert.equal(formatPrice(123456), '€\u00a01.234,56')
  assert.equal(formatPrice(123456, 'en'), '€1,234.56')
  assert.equal(formatPrice(5, 'nl'), '€\u00a00,05')
})

test('local midnight rotates eligible IDs, even across a DST weekend', () => {
  const pool = [soap, ...Array.from({ length: 9 }, (_, i) => ({ ...tea, id: String(i) }))]
  const end = dealEndsAt(now)
  assert.deepEqual(end, new Date(2026, 2, 30))
  assert.deepEqual(dealEndsAt(end), new Date(2026, 2, 31))
  const ids = dealIds(pool, now)
  assert.equal(new Set(ids).size, 6)
  assert.ok(!ids.includes('b'))
  assert.deepEqual(dealIds(pool, end.getTime() - 1), ids)
  assert.deepEqual(dealIds(pool, end).slice(3), ids.slice(0, 3))
  assert.deepEqual(dealIds(pool, new Date(1970, 0, 2), 2), ['2', '3'])
  assert.deepEqual(dealIds(pool, now, 0), [])
  assert.deepEqual(dealIds([soap], now), [])
  assert.deepEqual(dealIds(products, now), ['a'])
})

test('catalog rotation covers every eligible product with varied categories', () => {
  const pool = Array.from({ length: 18 }, (_, i) => ({ ...tea, id: String(i), cat: i % 6 }))
  const cats = new Map(pool.map(p => [p.id, p.cat]))
  const seen = new Set()
  let previous = []
  for (let day = 0; day <= cats.size; day++) {
    const ids = dealIds(pool, new Date(2026, 9, 1 + day))
    assert.equal(new Set(ids).size, 6)
    assert.ok(ids.every(id => cats.has(id) && !previous.includes(id)))
    assert.ok(new Set(ids.map(id => cats.get(id))).size >= 5)
    ids.forEach(id => seen.add(id))
    previous = ids
  }
  assert.equal(seen.size, cats.size)
})

test('deal rounds down to five cents and savings use list price', () => {
  assert.deepEqual(priceOf(tea, context), { price: 1015, regular: 1199, list: 1999, offPct: 49, isDeal: true })
  assert.deepEqual(priceOf(soap, context), { price: 1100, regular: 1100, list: null, offPct: 0, isDeal: false })
  assert.deepEqual(totals(cart, products, { now, coupon: 'MILLE10' }), {
    lines: [{ product: tea, qty: 2, unit: 1015, lineTotal: 2030, isDeal: true }],
    count: 2, subtotal: 2030, savings: 1968, discount: 203, shipping: 399,
    total: 2226, toFree: 870
  })
})

test('five-cent rounding never reduces the promised discount', () => {
  for (let price = 100; price <= 600; price++) {
    const item = { ...tea, price, list: null }
    const result = priceOf(item, { products: [item], now })
    assert.equal(result.price % 5, 0)
    assert.ok(result.price * 100 <= price * 85)
    assert.ok((result.price + 5) * 100 > price * 85)
    assert.ok(result.offPct >= 15)
  }
})

test('immutable cart operations cap quantities and remove nonpositive lines', () => {
  assert.deepEqual(addLine(cart, 'a'), [{ id: 'a', qty: 3 }])
  assert.deepEqual(addLine(cart, 'a', 9), [{ id: 'a', qty: 10 }])
  assert.deepEqual(addLine([], 'a', 2), cart)
  assert.deepEqual(setQty(cart, 'a', 11), [{ id: 'a', qty: 10 }])
  assert.deepEqual(setQty(cart, 'a', 0), [])
  assert.deepEqual(addLine(cart, 'a', -1), [])
  assert.deepEqual(removeLine(cart, 'a'), [])
})

test('empty or missing products never incur delivery fees', () => {
  for (const lines of [[], cart]) {
    assert.deepEqual(totals(lines, [soap]), {
      lines: [], count: 0, subtotal: 0, savings: 0, discount: 0,
      shipping: 0, total: 0, toFree: 2900
    })
  }
})

const checkout = (price, coupon, delivery) =>
  totals(addLine([], 'b'), [{ ...soap, price }], { now, coupon, delivery })

test('free shipping begins at exactly 2900 before coupon', () => {
  assert.equal(checkout(2899).shipping, 399)
  assert.equal(checkout(2900).shipping, 0)
  assert.equal(checkout(2899, 'MILLE10').toFree, 1)
  for (let price = 2900; price <= 3221; price++) {
    const t = checkout(price, 'MILLE10')
    assert.equal(t.toFree, 0)
    assert.equal(t.shipping, 0)
    assert.equal(t.total, price - Math.round(price / 10))
  }
  assert.equal(checkout(3222, 'MILLE10').total, 2900)
  assert.equal(checkout(100, null, 'pickup').total, 100)
  assert.equal(checkout(100, null, 'pickup').toFree, 0)
})

test('coupon normalization, rounding, rejection and cap', () => {
  const coupon = validateCoupon(' miLLe 10 ')
  assert.deepEqual(coupon, { ok: true, code: 'MILLE10', pct: 10 })
  assert.deepEqual(validateCoupon('x'), { ok: false, code: 'X', pct: 0 })
  assert.equal(checkout(1000, 'x').discount, 0)
  assert.equal(checkout(105, coupon).discount, 11)
  assert.equal(checkout(20000, coupon).discount, 2000)
  assert.equal(checkout(90000, coupon).discount, 2000)
})

test('search folds dotted and dotless I and multilingual accents', () => {
  for (const query of ['ışık', 'İŞİK', 'isik', 'ISIK', 'cayi dogal']) {
    const item = { ...tea, name: 'Işık Çayı', tags: ['doğal'] }
    assert.deepEqual(searchProducts([item], query), [item])
  }
  assert.deepEqual(searchProducts(products, 'aloe'), [soap])
  assert.deepEqual(searchProducts(products, 'thee'), [tea, soap])
  assert.deepEqual(searchProducts(products, 'zonna care'), [soap])
  assert.deepEqual(searchProducts(products, '  '), [])
})

test('one typo allowed from four letters', () => {
  for (const query of ['grien', 'gren', 'greeen', 'geren']) {
    assert.deepEqual(searchProducts(products, query, 'en'), [tea])
  }
  assert.deepEqual(searchProducts(products, 'tex', 'en'), [])
  assert.deepEqual(searchProducts(products, 'grxxn', 'en'), [])
})

test('filters and stable sorting use current prices and full catalog', () => {
  const options = { cats: ['food'], brands: ['Mila'], onlyNew: true,
    onlyDeals: true, onlyExpress: true, min: 1015, max: 1015 }
  assert.deepEqual(filterSort(products, options, context), [tea])
  assert.deepEqual(filterSort(products, { ...options, brands: ['Zonna'] }, context), [])
  for (const sort of ['price-asc', 'discount']) {
    assert.deepEqual(filterSort(products, { sort }, context), [tea, soap])
  }
  for (const sort of ['price-desc', 'name', 'relevance']) {
    assert.deepEqual(filterSort(products, { sort }, context), [soap, tea])
  }
  const pool = Array.from({ length: 7 }, (_, i) => ({ ...tea, id: String(i) }))
  const other = pool.find(p => !dealIds(pool, now).includes(p.id))
  assert.deepEqual(filterSort([other], { onlyDeals: true }, { products: pool, now }), [])
})

test('Dutch postcode, optional phone and address errors', () => {
  assert.equal(normalizePostcode('1012AB'), '1012 AB')
  assert.equal(normalizePostcode(' 1012 ab '), '1012 AB')
  assert.equal(normalizePostcode('0123AB'), null)
  const form = { name: 'A', email: 'a@example.org', postcode: '1012 ab',
    houseNumber: '1A', street: 'Dam', city: 'Amsterdam' }
  assert.deepEqual(validateAddress(form), {})
  assert.deepEqual(validateAddress({ ...form, houseNumber: 'A1', street: 'Q-1', city: '123' }),
    { houseNumber: 'houseNumber', street: 'street', city: 'city' })
  assert.deepEqual(validateAddress({ ...form, houseNumber: '12-b', street: 'Één', city: 'İz' }), {})
  assert.deepEqual(validateAddress({ ...form, phone: '+31 6 12345678' }), {})
  assert.deepEqual(validateAddress({ email: 'a@', postcode: '1012', phone: 'abc' }), {
    name: 'required', email: 'email', postcode: 'postcode', phone: 'phone',
    houseNumber: 'required', street: 'required', city: 'required'
  })
})

test('storage round trip, versioned keys and clearing', () => {
  const data = new Map()
  const s = createStorage({ getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) })
  s.saveCart(cart)
  assert.deepEqual(s.loadCart(), cart)
  assert.deepEqual(s.toggleFav('a'), ['a'])
  assert.deepEqual(s.loadFavs(), ['a'])
  assert.deepEqual(s.toggleFav('a'), [])
  const first = { id: 1, lines: cart }
  const second = { id: 2, lines: cart, eta: '2027-01-02T10:00:00.000Z', pay: 'ideal', point: 'A' }
  data.set('mille.orders.v1', JSON.stringify([null, {}, { lines: null }, { lines: {} },
    { lines: [] }, { lines: [null] }, first]))
  assert.deepEqual(s.loadOrders(), [first])
  assert.deepEqual(s.addOrder(second), [second, first])
  assert.deepEqual(s.loadOrders(), [second, first])
  s.savePostcode('1012ab')
  s.saveCoupon('mille10')
  assert.equal(s.loadPostcode(), '1012 AB')
  assert.equal(s.loadCoupon(), 'MILLE10')
  assert.deepEqual([...data.keys()], ['cart', 'favs', 'orders', 'postcode', 'coupon']
    .map(name => 'mille.' + name + '.v1'))
  s.saveCoupon(null)
  assert.equal(s.loadCoupon(), null)
})

test('malformed JSON, wrong shape, disabled reads and quota failures', () => {
  const fail = () => { throw new Error('unavailable') }
  for (const getItem of [fail, () => '{', () => '{}', () => '[null]']) {
    const s = createStorage({ getItem, setItem: fail })
    assert.deepEqual(s.loadCart(), [])
    assert.deepEqual(s.loadFavs(), [])
    assert.deepEqual(s.loadOrders(), [])
    assert.equal(s.loadPostcode(), null)
    assert.equal(s.loadCoupon(), null)
    assert.equal(s.saveCart(cart), false)
    assert.doesNotThrow(() => s.toggleFav('a'))
    assert.doesNotThrow(() => s.addOrder({ id: 1 }))
  }
})

test('only explicit approval enables a deal, independently of list', () => {
  const approved = { ...soap, deal: true }
  for (const deal of [undefined, false, 1, 'true']) {
    const item = { ...tea, deal }
    assert.deepEqual(dealIds([item, approved], now), ['b'])
    assert.equal(totals(cart, [item], { now }).subtotal, 2398)
    assert.equal(priceOf(approved, { products: [approved], now }).price, 935)
  }
})

test('model and GTIN preserve leading zeros and rank exact matches first', () => {
  const item = { ...tea, model: 'AB-123', gtin: '0012345678905' }
  const other = { ...soap, name: 'AB-123 accessories' }
  assert.deepEqual(searchProducts([other, item], 'ab-123'), [item, other])
  assert.deepEqual(searchProducts([item], 'mila AB-123 0012345678905'), [item])
  assert.deepEqual(searchProducts([item], '0012345678906'), [])
})

test('deal cards show the localized regular price only during a deal', () => {
  const deal = { ...soap, deal: true }
  for (const lang of ['nl', 'en']) {
    const labels = strings(lang)
    const quote = priceOf(deal, { products: [deal], now })
    const html = priceBlock(quote, labels, lang)
    assert.ok(html.includes(labels.regular) && html.includes(formatPrice(soap.price, lang)))
    assert.ok(!priceBlock(priceOf(soap, context), labels, lang).includes(labels.regular))
  }
})

test('deal savings use regular price without a list and count each discount once', () => {
  const extra = { ...soap, deal: true }
  const result = totals([...cart, { id: extra.id, qty: 3 }], [tea, extra], { now, coupon: 'MILLE10' })
  assert.equal(result.savings, 2 * (1999 - 1015) + 3 * (1100 - 935))
  assert.equal(result.discount, 484)
})

test('a saved first-order coupon cannot discount another order', () => {
  const options = { firstOrder: false }
  assert.deepEqual(validateCoupon('MILLE10', options), { ok: false, code: 'MILLE10', pct: 0 })
  for (const coupon of ['MILLE10', validateCoupon('MILLE10')]) {
    assert.deepEqual(totals(cart, products, { now, coupon, ...options }), totals(cart, products, { now }))
  }
})

test('daily deal without list price ranks before smaller list discounts', () => {
  const deal = { ...tea, list: null }, other = { ...soap, list: 1200 }
  const pool = [other, deal], ctx = { products: pool, now }
  assert.equal(priceOf(deal, ctx).offPct, 15)
  assert.deepEqual(filterSort(pool, { sort: 'discount' }, ctx), [deal, other])
})

test('pickup needs contact details and postcode only', () => {
  const form = { name: 'Test', email: 'test@example.org', postcode: '1234 ab',
    houseNumber: 'x', street: '1', city: '2' }
  assert.deepEqual(validateAddress(form, { pickup: true }), {})
  assert.deepEqual(validateAddress({}, { pickup: true }),
    { name: 'required', email: 'required', postcode: 'required' })
  assert.deepEqual(validateAddress({ ...form, email: 'x', postcode: '-', phone: '123' }, { pickup: true }),
    { email: 'email', postcode: 'postcode', phone: 'phone' })
  assert.deepEqual(validateAddress(form), { houseNumber: 'houseNumber', street: 'street', city: 'city' })
})

test('sale state: unknown stock is closed live, sizes need a confirmed choice', async () => {
  const { saleState, lineBlock, skuOf, splitSku } = await import('../src/js/store.js')
  assert.deepEqual(saleState({ stockStatus: 'unknown' }), {})
  assert.deepEqual(saleState({ stockStatus: 'unknown' }, true), { off: 'stock' })
  assert.deepEqual(saleState({ stockStatus: 'in_stock' }, true), {})
  assert.deepEqual(saleState({ stockStatus: 'out_of_stock' }), { off: 'stock' })
  assert.deepEqual(saleState({ stockStatus: 'in_stock', sizes: [] }), { off: 'size', sizes: [] })
  const shoe = { id: 'shoe', price: 5000, ...saleState({ sizes: [{ size: '41', stockStatus: 'in_stock' }, { size: '42', stockStatus: 'out_of_stock' }, { size: '43', stockStatus: 'in_stock' }] }, true) }
  assert.equal(shoe.off, undefined)
  assert.deepEqual([undefined, '41', '42', '43', '44'].map(s => lineBlock(shoe, s)), ['size', null, 'stock', null, 'size'])
  assert.deepEqual(splitSku(skuOf('shoe', '41')), { id: 'shoe', size: '41' })
  let cart = addLine(addLine(addLine([], skuOf('shoe', '41')), skuOf('shoe', '43')), skuOf('shoe', '41'))
  assert.deepEqual(cart, [{ id: 'shoe~41', qty: 2 }, { id: 'shoe~43', qty: 1 }])
  const t = totals(cart, [shoe])
  assert.deepEqual(t.lines.map(l => [l.id, l.size, l.qty]), [['shoe~41', '41', 2], ['shoe~43', '43', 1]])
  assert.equal(t.subtotal, 15000)
})

test('unit price uses the comparable amount', async () => {
  const { parseAmount, unitPrice } = await import('../src/js/store.js')
  assert.deepEqual(parseAmount('6 × 50 cl'), { per: 'l', amount: 3000 })
  assert.deepEqual(parseAmount('1,5 kg'), { per: 'kg', amount: 1500 })
  assert.equal(parseAmount('M'), null)
  assert.equal(unitPrice(125, parseAmount('330 ml')), 379)
})

test('malformed line codes and raw catalog stock never sell', async () => {
  const { lineBlock, saleState, splitSku } = await import('../src/js/store.js')
  const item = { id: 'ps5', price: 100 }
  for (const id of ['ps5~', 'ps5~~x', 'ps5~42~x', '~42']) {
    assert.equal(splitSku(id).id, undefined, id)
    assert.equal(totals([{ id, qty: 1 }], [item]).count, 0, id)
  }
  assert.equal(lineBlock({ stockStatus: 'out_of_stock' }), 'stock')
  assert.equal(lineBlock({ stockStatus: 'unknown' }), 'stock')
  assert.equal(lineBlock({ stockStatus: 'in_stock' }), null)
  const sizes = [{ size: '42', stockStatus: 'in_stock' }]
  assert.equal(saleState({ stockStatus: 'out_of_stock', sizes }).off, 'stock')
  assert.equal(lineBlock({ stockStatus: 'out_of_stock', sizes }, '42'), 'stock')
  assert.equal(lineBlock({ stockStatus: 'in_stock', sizes }, '42'), null)
})
