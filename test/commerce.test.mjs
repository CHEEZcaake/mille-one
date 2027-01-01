import test from 'node:test'
import assert from 'node:assert/strict'
import { deliveryDate, priceOf } from '../src/js/store.js'
import {
  cartTotals, checkout, coupon, deliveryOptions, productById, products, quote,
  search, validateCart, validateFavorites
} from '../server/commerce.mjs'

const now = new Date(2026, 11, 30, 10)
const id = 'brio-racewagen'
const cart = [{ id, qty: 2 }]
const state = { cart, coupon: 'MILLE10', firstOrder: true }
const invalid = { status: 422 }

test('catalog search uses localized names but returns original product records', () => {
  assert.equal(search('racewagen')[0], productById(id))
  assert.equal(search('coffee machine', 'en')[0], productById('moccamaster'))
  assert.equal(productById('nonexistent'), undefined)
  assert.deepEqual(quote(id, now), priceOf(productById(id), { products, now }))
  assert.throws(() => quote('nonexistent'), { status: 404 })
  assert.throws(() => search(' '), invalid)
  assert.throws(() => search('coffee', 'fr'), invalid)
})

test('server rejects duplicate, malformed, unknown and unsellable lines before totaling', () => {
  assert.deepEqual(validateCart(cart), cart)
  assert.deepEqual(validateCart([]), [])
  for (const lines of [
    null, [null], [...cart, ...cart], [{ id: 'missing', qty: 1 }], [{ id, qty: 2, price: 1 }],
    ...[0, 1.5, 11, '2'].map(qty => [{ id, qty }])
  ]) assert.throws(() => validateCart(lines), invalid)
  for (const sku of [id + '~42', 'birkenstock-boston', 'birkenstock-boston~42']) {
    assert.throws(() => validateCart([{ id: sku, qty: 1 }]), { status: 409 })
  }
  assert.throws(() => cartTotals(state, 'home', now, true), { status: 409 })
  assert.deepEqual(validateFavorites([id]), [id])
  for (const ids of [null, ['missing'], [id, id], [id + '~42']]) assert.throws(() => validateFavorites(ids), invalid)
})

test('server calculates prices, shipping and first-order eligibility from trusted state', () => {
  assert.deepEqual(coupon(' mille 10 ', true), { ok: true, code: 'MILLE10', pct: 10 })
  assert.deepEqual(coupon(null, true), { ok: false, code: '', pct: 0 })
  assert.equal(coupon('MILLE10', false).ok, false)
  const home = cartTotals(state, 'home', now)
  assert.equal(home.lines[0].product, productById(id))
  assert.equal(home.lines[0].unit, quote(id, now).price)
  assert.equal(home.discount, 240)
  assert.equal(home.total, 2557)
  const pickup = cartTotals({ ...state, firstOrder: false }, 'pickup', now)
  assert.equal(pickup.total, 2398)
  assert.throws(() => cartTotals(state, 'invalid', now), invalid)
})

test('delivery uses the shared calendar, respects cutoff and skips closed days', () => {
  const body = { postcode: '1234 AB', delivery: 'pickup' }
  const result = deliveryOptions(state, body, now)
  assert.equal(result.eta, new Date(2027, 0, 4, 12).toISOString())
  assert.ok(result.points.some(p => p.id === 'centrum'))
  assert.deepEqual(result.totals, cartTotals(state, 'pickup', now))
  assert.equal(deliveryDate(1, new Date(2026, 11, 30, 23)).getDate(), 2)
  assert.equal(now.getDate(), 30)
  assert.throws(() => deliveryOptions(state, { ...body, postcode: '0000 AA' }), invalid)
  assert.throws(() => deliveryOptions(state, { ...body, shipping: 0 }), invalid)
})

test('checkout normalizes contact data and accepts only fields for the chosen delivery', () => {
  const common = { name: ' Test ', email: 'test@example.org', postcode: '1234ab', pay: 'ideal' }
  const home = { ...common, delivery: 'home', houseNumber: '1', street: 'Teststraat', city: 'Utrecht', phone: '+31 6-12345678' }
  assert.deepEqual(checkout(home), { ...home, name: 'Test', postcode: '1234 AB', phone: '+31612345678' })
  const pickup = { ...common, delivery: 'pickup', point: 'centrum' }
  assert.equal(checkout(pickup).point, 'centrum')
  assert.throws(() => checkout(pickup, true), invalid)
  for (const form of [
    null, [], {}, { ...pickup, street: 'Teststraat' }, { ...pickup, point: 'unknown' },
    { ...home, point: 'centrum' }, { ...home, total: 1 }, { ...home, card: 'invalid' },
    { ...home, pay: 'cash' }, { ...home, email: 'bad' }, { ...home, name: [] },
    { ...home, city: '1' }, { ...home, phone: '123' }, { ...home, houseNumber: 'bad' }
  ]) assert.throws(() => checkout(form), invalid)
})
