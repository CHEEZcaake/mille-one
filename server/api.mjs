import { createHmac } from 'node:crypto'
import { normalizePostcode } from '../src/js/store.js'
import { problem, sessionSeconds, digest } from './database.mjs'
import { products, productById, search, quote, validateCart, validateFavorites,
  cartTotals, coupon, deliveryOptions, checkout } from './commerce.mjs'

const maxBody = 32 * 1024
async function readJson(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) problem(415, 'json_required')
  if (Number(req.headers['content-length']) > maxBody) problem(413, 'body_too_large')
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > maxBody) problem(413, 'body_too_large')
    chunks.push(chunk)
  }
  if (req.method === 'DELETE' && !size) return
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) }
  catch { problem(400, 'invalid_json') }
}

function checkRevision(headers, state) {
  if (!headers['if-match']) problem(428, 'revision_required')
  if (headers['if-match'] !== '"' + state.revision + '"') problem(409, 'cart_changed')
}

function pendingOrder(store, session, pricingState, headers, body) {
  const { id, token, state } = session
  const key = headers['idempotency-key']
  if (!/^[\w.:-]{1,128}$/.test(key || '')) problem(422, 'invalid_key')
  const form = checkout(body)
  const expected = headers['x-mille-total']
  // Bind retries to the normalized form and quote without storing contact fields.
  const mac = createHmac('sha256', token).update(JSON.stringify([form, expected])).digest('hex')
  const previous = store.replay(id, key, mac)
  if (previous) return previous
  checkRevision(headers, state)
  if (!state.cart.length) problem(409, 'cart_empty')
  const now = new Date()
  const { postcode, delivery, pay, point } = form
  const { eta, totals } = deliveryOptions(pricingState, { delivery, postcode }, now)
  if (expected !== String(totals.total)) problem(409, 'cart_changed')
  const { lines, subtotal, discount, shipping, total } = totals
  const summary = { date: now.toISOString(), delivery, pay, point, eta, total, lines: state.cart }
  const pricing = { currency: 'EUR', subtotal, discount, shipping, total, coupon: state.coupon,
    lines: lines.map(l => ({ id: l.id || l.product.id, qty: l.qty, unit: l.unit, lineTotal: l.lineTotal })) }
  const fingerprint = digest(JSON.stringify([mac, pricing, eta]))
  state.postcode = postcode
  return store.record(session, key, mac, fingerprint, summary, pricing)
}

function visitorRoute(store, session, route, headers, body, query) {
  const { id, state } = session
  const pricing = { ...state, firstOrder: !state.orders.some(o => ['authorized', 'paid'].includes(o.status)) }
  switch (route) {
    case 'GET /state': return state
    case 'GET /cart': return state.cart
    case 'GET /cart/coupon': return coupon(state.coupon, pricing.firstOrder)
    case 'GET /cart/totals': return cartTotals(pricing, query.get('delivery'))
    case 'GET /favorites': return state.favs
    case 'GET /orders': return state.orders.map(({ status, ...order }) => order)
    case 'GET /account': return { name: null, email: null, postcode: state.postcode }
    case 'POST /orders': return pendingOrder(store, session, pricing, headers, body)
  }
  if (route.startsWith('GET /orders/')) return store.payment(id, route.slice('GET /orders/'.length))
  if (route.startsWith('GET ')) problem(404, 'not_found')
  checkRevision(headers, state)
  let result
  switch (route) {
    case 'PUT /cart': result = state.cart = validateCart(body); break
    case 'PUT /favorites': result = state.favs = validateFavorites(body); break
    case 'DELETE /cart/coupon': state.coupon = null; break
    case 'PUT /cart/coupon': {
      if (typeof body?.code !== 'string' || Object.keys(body).length !== 1) problem(422, 'invalid_coupon')
      result = coupon(body.code, pricing.firstOrder)
      state.coupon = result.ok ? result.code : null
      break
    }
    case 'POST /delivery':
      result = deliveryOptions(pricing, body)
      state.postcode = normalizePostcode(body.postcode)
      break
    case 'DELETE /session':
      store.end(id)
      return
    default: problem(404, 'not_found')
  }
  store.save(session)
  return result
}

export function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' })
  res.end(status === 204 ? undefined : JSON.stringify(data))
}

export async function api(store, req, res, url, origin) {
  const path = url.pathname.slice('/api/v1'.length)
  const route = req.method + ' ' + path
  const query = url.searchParams
  const { headers } = req
  if (headers['sec-fetch-site'] === 'cross-site' || (headers.origin && headers.origin !== origin)) problem(403, 'origin')
  if (route === 'GET /health') return send(res, 200, { status: 'ok', mode: 'preview' })
  if (route === 'GET /products') return send(res, 200, products)
  if (route === 'GET /search') return send(res, 200, search(query.get('q'), query.get('lang') ?? 'nl'))
  const product = /^GET \/products\/([a-z0-9-]+)(\/price)?$/.exec(route)
  if (product) {
    const item = productById(product[1])
    if (!item) problem(404, 'product_not_found')
    return send(res, 200, product[2] ? quote(item.id) : item)
  }

  const write = req.method !== 'GET'
  if (write && (headers.origin !== origin || headers['x-mille-request'] !== '1')) problem(403, 'origin')
  if (route === 'POST /session') problem(501, 'guest_only')
  const body = write ? await readJson(req) : null
  const secure = origin.startsWith('https://')
  const name = secure ? '__Host-mille' : 'mille-local'
  const value = headers.cookie?.split(';').map(s => s.trim()).find(s => s.startsWith(name + '='))?.slice(name.length + 1)
  const token = /^[\w-]{43}$/.test(value || '') ? value : null
  const run = () => {
    const session = store.session(token, route === 'GET /state' || route === 'GET /cart')
    const data = visitorRoute(store, session, route, headers, body, query)
    return { session, data }
  }
  const { session, data } = write ? store.write(run) : run()
  const end = route === 'DELETE /session'
  if (session.fresh || end) {
    res.setHeader('Set-Cookie', name + '=' + (end ? '' : session.token) +
      '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (end ? 0 : sessionSeconds) + (secure ? '; Secure' : ''))
  }
  res.setHeader('ETag', '"' + session.state.revision + '"')
  return send(res, data === undefined ? 204 : route === 'POST /orders' ? 201 : 200, data)
}
