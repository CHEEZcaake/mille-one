import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createShop } from '../server.mjs'

const line = { id: 'brio-racewagen', qty: 2 }
const form = { name: 'Test', email: 'test@example.org', postcode: '1234 AB',
  houseNumber: '1', street: 'Teststraat', city: 'Utrecht', delivery: 'home', pay: 'ideal' }

async function fixture(t) {
  const dir = mkdtempSync(join(import.meta.dirname, '.db-'))
  const dbPath = join(dir, 'shop.sqlite')
  const dist = resolve(import.meta.dirname, '../dist')
  let shop, origin
  t.after(async () => {
    await shop?.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
  })

  async function restart() {
    await shop?.close()
    shop = createShop({ dbPath, dist })
    shop.server.listen(0, '127.0.0.1')
    await once(shop.server, 'listening')
    origin = 'http://127.0.0.1:' + shop.server.address().port
  }
  await restart()

  // The caller controls cookies and revisions so tests can reuse stale values.
  async function request(cookie, method, route, body, revision = 0, overrides = {}) {
    const headers = new Headers()
    if (cookie) headers.set('Cookie', cookie)
    if (method !== 'GET') {
      headers.set('Origin', origin)
      headers.set('Content-Type', 'application/json')
      headers.set('X-Mille-Request', '1')
      headers.set('If-Match', '"' + revision + '"')
    }
    for (const [k, v] of Object.entries(overrides)) {
      if (v === null) headers.delete(k)
      else headers.set(k, v)
    }
    const res = await fetch(origin + '/api/v1' + route, { method, headers, body: JSON.stringify(body) })
    const text = await res.text()
    return { status: res.status, data: text ? JSON.parse(text) : null, headers: res.headers }
  }

  async function guest() {
    const { status, headers, data } = await request(null, 'GET', '/state')
    assert.equal(status, 200)
    assert.deepEqual(data, { cart: [], favs: [], postcode: null, coupon: null, orders: [], revision: 0 })
    const cookie = headers.get('set-cookie')
    assert.match(cookie, /;\s*HttpOnly\b/i)
    assert.match(cookie, /;\s*SameSite=Lax\b/i)
    return request.bind(null, cookie.split(';')[0])
  }
  return { guest, restart, origin }
}

test('only compiled assets and the intended public catalog are served without a session', async t => {
  const { origin } = await fixture(t)
  const get = path => fetch(origin + path)
  assert.equal((await get('/en/')).status, 200)
  assert.equal((await get('/nl/')).status, 200)
  for (const path of ['/var/mille.sqlite', '/server/schema.sql', '/.env', '/server.mjs']) {
    assert.ok([400, 404].includes((await get(path)).status), path)
  }
  assert.equal((await get('/api/v1/orders')).status, 401)
  const product = await get('/api/v1/products/' + line.id)
  assert.equal(product.headers.get('set-cookie'), null)
  assert.equal((await product.json()).id, line.id)
  assert.equal((await get('/api/v1/health')).status, 200)
  const state = await get('/api/v1/state')
  assert.match(state.headers.get('cache-control'), /no-store/)
})

test('cart, favorites, coupon and postcode survive reopening SQLite and stay private', async t => {
  const { guest, restart } = await fixture(t)
  const user = await guest()
  const writes = [
    ['PUT', '/cart', [line]],
    ['PUT', '/favorites', ['fanta-orange']],
    ['PUT', '/cart/coupon', { code: 'mille10' }],
    ['POST', '/delivery', { postcode: form.postcode, delivery: 'home' }]
  ]
  for (const [revision, [method, path, body]] of writes.entries()) {
    const res = await user(method, path, body, revision)
    assert.equal(res.status, 200, path)
    assert.equal(res.headers.get('etag'), '"' + (revision + 1) + '"')
  }
  await restart()
  const state = await user('GET', '/state')
  assert.deepEqual(state.data, { revision: 4, cart: [line], favs: ['fanta-orange'],
    coupon: 'MILLE10', postcode: form.postcode, orders: [] })
  await guest()
  const { data } = await user('GET', '/cart/totals?delivery=home')
  assert.equal(data.total, 2557)
  assert.equal((await user('DELETE', '/cart/coupon', undefined, 4)).status, 204)
  assert.equal((await user('GET', '/state')).data.coupon, null)
  assert.equal((await user('DELETE', '/session', undefined, 5)).status, 204)
  const after = await user('GET', '/state')
  if (after.status === 200) assert.deepEqual(after.data.cart, [])
  else assert.equal(after.status, 401)
})

test('only one concurrent write can replace a given cart revision', async t => {
  const { guest } = await fixture(t)
  const user = await guest()
  const carts = [[line], [{ ...line, qty: 3 }]]
  const responses = await Promise.all(carts.map(cart => user('PUT', '/cart', cart, 0)))
  const codes = responses.map(res => res.status)
  assert.deepEqual([...codes].sort(), [200, 409])
  const state = (await user('GET', '/state')).data
  assert.equal(state.revision, 1)
  assert.deepEqual(state.cart, carts[codes.indexOf(200)])
})

test('unsafe origins, missing request headers and malformed lines cannot change state', async t => {
  const { guest } = await fixture(t)
  const user = await guest()
  for (const headers of [{ Origin: null }, { Origin: 'https://other.example' }, { 'X-Mille-Request': null }]) {
    assert.equal((await user('PUT', '/cart', [line], 0, headers)).status, 403)
  }
  const missing = await user('PUT', '/cart', [line], 0, { 'If-Match': null })
  assert.ok(missing.status >= 400 && missing.status < 500)
  for (const cart of [[line, line], [{ ...line, qty: 11 }], [{ ...line, email: form.email }]]) {
    const res = await user('PUT', '/cart', cart)
    assert.equal(res.status, 422)
    assert.ok(!JSON.stringify(res.data).includes(form.email))
  }
  assert.equal((await user('GET', '/state')).data.revision, 0)
})

test('pending checkout is private, price-checked and idempotent across restarts', async t => {
  const { guest, restart } = await fixture(t)
  const user = await guest()
  assert.equal((await user('PUT', '/cart', [line])).status, 200)
  const { total } = (await user('GET', '/cart/totals?delivery=home')).data
  const headers = { 'Idempotency-Key': randomUUID(), 'X-Mille-Total': String(total) }
  const submit = (body, extra) => user('POST', '/orders', body, 1, { ...headers, ...extra })
  assert.equal((await submit({ ...form, price: 1 })).status, 422)
  assert.equal((await submit(form, { 'X-Mille-Total': '1' })).status, 409)
  const res = await submit(form)
  assert.equal(res.status, 201)
  assert.equal(res.data.status, 'pending')
  assert.equal(res.data.redirectUrl, null)
  assert.equal(res.data.order.total, total)
  assert.deepEqual(res.data.order.lines, [line])
  await restart()
  const retry = await submit(form)
  assert.equal(retry.status, 201)
  assert.deepEqual(retry.data, res.data)
  const state = (await user('GET', '/state')).data
  assert.deepEqual(state.cart, [line])
  assert.equal(state.orders.length, 1)
  assert.equal(state.orders[0].status, 'pending')
  assert.equal(state.orders[0].nr, res.data.order.nr)
  const path = '/orders/' + encodeURIComponent(res.data.order.nr)
  assert.deepEqual((await user('GET', path)).data, res.data)
  for (const key of ['email', 'name', 'street', 'city', 'houseNumber', 'phone', 'postcode']) {
    assert.ok(!Object.hasOwn(state.orders[0], key))
    assert.ok(!Object.hasOwn(res.data.order, key))
  }
  const other = await guest()
  assert.equal((await other('GET', path)).status, 404)
})
