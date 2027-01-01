import test from 'node:test'
import assert from 'node:assert/strict'
import { createRemoteStorage } from '../src/js/remote.js'
import { totals } from '../src/js/store.js'

const line = { id: 'brio-racewagen', qty: 2 }
const initial = { cart: [], favs: [], coupon: null, orders: [], postcode: null, revision: 4 }
const json = (data, revision, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ETag: '"' + revision + '"' } })
const storage = options => createRemoteStorage({
  ...options, device: { read: assert.fail, save: assert.fail }
})

test('remote writes use the latest revision in order and update the view immediately', async () => {
  const calls = []
  const db = storage({ request: async (url, opts) => {
    if (url === '/api/v1/state') return json(initial, 4)
    calls.push([url, opts.method, opts.headers['If-Match'], opts.headers['X-Mille-Request']])
    return opts.method === 'DELETE'
      ? new Response(null, { status: 204, headers: { ETag: '"8"' } })
      : json({ ok: true }, 4 + calls.length)
  } })
  await db.ready
  assert.equal(db.saveCart([line]), true)
  db.toggleFav(line.id)
  db.saveCoupon('mille10')
  db.saveCoupon(null)
  db.savePostcode('1234ab')
  assert.equal(db.busy, true)
  assert.deepEqual(db.loadCart(), [line])
  assert.deepEqual(db.loadFavs(), [line.id])
  assert.equal(db.loadPostcode(), '1234 AB')
  assert.equal(await db.flush(), true)
  assert.deepEqual(calls, [
    ['/api/v1/cart', 'PUT', '"4"', '1'],
    ['/api/v1/favorites', 'PUT', '"5"', '1'],
    ['/api/v1/cart/coupon', 'PUT', '"6"', '1'],
    ['/api/v1/cart/coupon', 'DELETE', '"7"', '1'],
    ['/api/v1/delivery', 'POST', '"8"', '1']
  ])
})

test('a stale cart cancels dependent writes and loads the other tab’s changes', async () => {
  const failures = []
  let writes = 0
  const other = [{ ...line, qty: 3 }]
  const db = storage({ onFailure: status => failures.push(status), request: async path => {
    if (path === '/api/v1/state') return json(writes ? { ...initial, cart: other, revision: 5 } : initial, 4)
    writes++
    return json({}, 5, 409)
  } })
  await db.ready
  db.saveCart([line])
  db.saveCart([])
  assert.equal(await db.flush(), false)
  assert.equal(writes, 1)
  assert.deepEqual(db.loadCart(), other)
  assert.deepEqual(failures, [409])
})

test('a disconnected session rolls back changes and cannot place orders locally', async () => {
  let online = true
  const db = storage({ request: async () => {
    if (!online) throw Error('offline')
    return json({ ...initial, cart: [line] }, 4)
  } })
  await db.ready
  online = false
  db.saveCart([])
  assert.equal(await db.flush(), false)
  assert.deepEqual(db.loadCart(), [line])
  assert.equal(db.saveCart([]), false)
  assert.equal(await db.placeOrder({}, {}), false)
  assert.equal(db.pendingOrder, null)
  assert.deepEqual(db.loadOrders(), [])
})

test('pending checkout submits only normalized fields and keeps cart and coupon', async () => {
  const session = { ...initial, cart: [line], coupon: 'MILLE10' }
  const shown = totals([line], [{ id: line.id, price: 1199 }], { coupon: session.coupon, delivery: 'pickup' })
  const form = { email: ' test@example.org ', name: ' Test ', postcode: '1234ab', phone: '+31 6 1234 5678',
    delivery: 'pickup', point: 'centrum', pay: 'ideal', street: 'ignored', total: 1 }
  const order = { nr: 'M1-TEST', lines: [line], total: shown.total }
  const calls = []
  const db = storage({ request: async (path, opts) => {
    if (path === '/api/v1/state') return json(session, 4)
    if (path === '/api/v1/cart/totals?delivery=pickup') return json(shown, 4)
    calls.push(opts)
    if (calls.length === 1) throw Error('connection lost')
    return json({ order, status: 'pending', redirectUrl: null }, 5, 201)
  } })
  await db.ready
  await db.placeOrder({ ...shown, total: 1 }, form)
  assert.equal(calls.length, 0)
  await db.placeOrder(shown, form)
  assert.equal(db.pendingOrder, null)
  assert.equal(await db.placeOrder(shown, form), false)
  assert.equal(calls.length, 2)
  assert.ok(calls[0].headers['Idempotency-Key'])
  assert.equal(calls[0].headers['Idempotency-Key'], calls[1].headers['Idempotency-Key'])
  assert.equal(calls[1].headers['X-Mille-Total'], String(shown.total))
  assert.deepEqual(JSON.parse(calls[1].body), { name: 'Test', email: 'test@example.org', postcode: '1234 AB',
    phone: '+31612345678', delivery: 'pickup', point: 'centrum', pay: 'ideal' })
  assert.equal(db.pendingOrder.nr, order.nr)
  assert.deepEqual(db.loadOrders(), [{ ...order, status: 'pending' }])
  assert.deepEqual(db.loadCart(), [line])
  assert.equal(db.loadCoupon(), 'MILLE10')
})
