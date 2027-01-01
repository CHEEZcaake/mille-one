import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PRODUCTS } from '../src/data/catalog.mjs'
import { priceOf, totals, validateCoupon, validateAddress } from '../src/js/store.js'

const api = JSON.parse(readFileSync(new URL('../docs/openapi.yaml', import.meta.url), 'utf8'))
const schemas = api.components.schemas
const resolve = ref => ref.split('/').slice(1).reduce((obj, key) => obj[key], api)
const media = body => body.content['application/json']

test('daily deal example matches the Fanta quote and cart unit', () => {
  const product = { ...PRODUCTS.find(p => p.id === 'fanta-orange'), deal: true }
  const products = [product]
  const now = new Date(2026, 11, 30)
  const example = schemas.Quote.examples[0]
  assert.ok(matches(schemas.Quote, example))
  assert.deepEqual(priceOf(product, { products, now }), example)
  assert.equal(totals([{ id: product.id, qty: 1 }], products, { now }).lines[0].unit, 90)
})

test('checkout uses normalized contact fields and coupons preserve rejection', () => {
  const form = media(api.paths['/orders'].post.requestBody).example
  for (const fields of [{ street: 'Q-1' }, { city: '123' }, { phone: '123' }, { phone: 'abc' }]) {
    assert.equal(matches(schemas.Checkout, { ...form, ...fields }), false)
    assert.ok(Object.keys(validateAddress({ ...form, ...fields })).length)
  }
  assert.ok(matches(schemas.Checkout, { ...form, street: 'Één', city: 'İz', phone: '+31612345678' }))
  assert.ok(matches(schemas.Coupon, validateCoupon('MILLE10', { firstOrder: false })))
  assert.equal(matches(schemas.Coupon, { ok: false, code: 'MILLE10', pct: 10 }), false)
})

// Dependency-free contract checks for the JSON Schema keywords used by this API.
function matches(s, v) {
  if (s.$ref) return matches(resolve(s.$ref), v)
  if (s.oneOf && s.oneOf.filter(branch => matches(branch, v)).length !== 1) return false
  if (s.not && matches(s.not, v)) return false
  if ('const' in s && s.const !== v || s.enum && !s.enum.includes(v)) return false
  if (!s.type && !s.required && !s.properties) return true
  if (s.type === 'null') return v === null
  if (s.type === 'boolean') return typeof v === 'boolean'
  if (s.type === 'integer') return Number.isSafeInteger(v) && !(v < s.minimum || v > s.maximum)
  if (s.type === 'string') {
    if (typeof v !== 'string' || v.length < s.minLength || s.pattern && !new RegExp(s.pattern, 'u').test(v)) return false
    if (s.format === 'uri') return URL.canParse(v)
    if (s.format === 'date') return /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v))
    if (s.format === 'date-time') return v.includes('T') && Number.isFinite(Date.parse(v))
    if (s.format === 'email') return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)
    return true
  }
  if (s.type === 'array') return Array.isArray(v) && !(v.length < s.minItems || v.length > s.maxItems)
    && (!s.uniqueItems || new Set(v).size === v.length) && v.every(x => matches(s.items, x))
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const keys = Object.keys(v)
  return !(keys.length < s.minProperties || keys.length > s.maxProperties)
    && (s.required ?? []).every(k => Object.hasOwn(v, k))
    && keys.every(k => {
      const field = s.properties?.[k] ?? s.additionalProperties
      return field === undefined || field !== false && matches(field, v[k])
    })
}

test('OpenAPI references and examples resolve to compatible schemas', () => {
  assert.equal(api.openapi, '3.1.0')
  assert.deepEqual(api.paths['/cart'].get.security, [{ session: [] }, {}])
  assert.ok(api.paths['/cart'].get.responses[200].headers['Set-Cookie'])
  assert.equal(typeof api.info.description, 'string')
  function visit(o) {
    if (!o || typeof o !== 'object') return
    if (o.$ref) assert.ok(resolve(o.$ref), o.$ref)
    if ('example' in o) assert.ok(matches(o.schema, o.example), JSON.stringify(o.example))
    Object.values(o).forEach(visit)
  }
  visit(api)
  for (const path of ['/products', '/search', '/cart', '/cart/coupon', '/delivery', '/orders', '/account', '/favorites'])
    assert.ok(api.paths[path], path)
})

test('preview API describes guest sessions, revision checks and pending orders', () => {
  const paths = api.paths
  assert.deepEqual(paths['/health'].get.security, [])
  assert.deepEqual(paths['/state'].get.security, [{ session: [] }, {}])
  assert.ok(paths['/state'].get.responses[200].headers['Set-Cookie'])
  assert.ok(paths['/session'].post.responses[501])
  assert.ok(paths['/session'].delete.responses[204].headers['Set-Cookie'])
  for (const [path, methods] of Object.entries(paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (operation.security?.length === 0) continue
      const success = Object.entries(operation.responses).find(([code]) => code.startsWith('2'))
      assert.ok(success?.[1].headers?.ETag, path)
      if (method === 'get') continue
      const params = operation.parameters.map(p => p.$ref ? resolve(p.$ref) : p)
      const names = ['Origin', 'If-Match', 'X-Mille-Request']
      if (path === '/orders') names.push('X-Mille-Total', 'Idempotency-Key')
      for (const name of names) {
        assert.ok(params.some(p => p.in === 'header' && p.required && p.name === name), path + ' ' + name)
      }
    }
  }
  const state = media(paths['/state'].get.responses[200]).example
  const payment = media(paths['/orders'].post.responses[201]).example
  const account = media(paths['/account'].get.responses[200]).example
  assert.equal(account.name, null)
  assert.equal(account.email, null)
  assert.equal(payment.redirectUrl, null)
  assert.equal(payment.status, 'pending')
  assert.deepEqual(media(paths['/orders/{nr}'].get.responses[200]).example, payment)
  const order = { ...payment.order, status: payment.status }
  assert.ok(matches(schemas.State, { ...state, orders: [order] }))
  assert.equal(matches(schemas.StateOrder, { ...order, status: 'paid' }), false)
  assert.equal(matches(schemas.StateOrder, { ...order, email: 'test@example.org' }), false)
})

test('catalog, priceOf, coupon, totals and order examples match store.js', () => {
  const now = new Date(2026, 11, 30, 12)
  const response = (path, method = 'get', code = 200) => media(api.paths[path][method].responses[code]).example
  for (const p of PRODUCTS) {
    assert.ok(matches(schemas.Product, p), p.id)
    assert.ok(matches(schemas.Quote, priceOf(p, { products: PRODUCTS, now })), p.id)
  }
  const p = response('/products/{id}')
  assert.deepEqual(p, PRODUCTS.find(row => row.id === p.id))
  const cart = media(api.paths['/cart'].put.requestBody).example
  const coupon = validateCoupon(media(api.paths['/cart/coupon'].put.requestBody).example.code)
  assert.deepEqual(coupon, response('/cart/coupon', 'put'))
  const result = totals(cart, PRODUCTS, { now, coupon })
  assert.deepEqual(result, response('/cart/totals'))
  const form = media(api.paths['/orders'].post.requestBody).example
  assert.deepEqual(validateAddress(form), {})
  const { order } = response('/orders', 'post', 201)
  assert.deepEqual(order.lines, cart)
  assert.equal(order.total, result.total)
  assert.equal(matches(schemas.Product, { ...p, priceIsSample: true }), false)
  assert.equal(matches(schemas.Checkout, { ...form, total: 1 }), false)
  assert.equal(matches(schemas.Order, { ...order, delivery: 'pickup' }), false)
  for (const qty of [0, 1, 1.5, 10, 11])
    assert.equal(matches(schemas.Cart, [{ id: p.id, qty }]), qty === 1 || qty === 10)
})

test('sized totals match the API and require the line code', () => {
  const sizes = [{ size: '42', stockStatus: 'in_stock' }], product = { ...PRODUCTS[0], sizes }
  const result = totals([{ id: product.id + '~42', qty: 1 }], [product])
  assert.ok(matches(schemas.Totals, result))
  const { id, ...line } = result.lines[0]
  assert.equal(matches(schemas.Totals, { ...result, lines: [line] }), false)
  assert.equal(matches(schemas.Size, '42~43'), false)
  assert.equal(matches(schemas.Sku, product.id + '~42~43'), false)
})
