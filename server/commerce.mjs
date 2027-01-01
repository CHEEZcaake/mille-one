import { PRODUCTS as products } from '../src/data/catalog.mjs'
import { COPY } from '../src/data/copy.mjs'
import { LANGS, strings } from '../src/data/i18n.mjs'
import { PICKUP_POINTS } from '../src/data/site.mjs'
import {
  deliveryDate, lineBlock, normalizePostcode, priceOf, saleState, searchProducts, splitSku,
  totals, validateAddress, validateCoupon
} from '../src/js/store.js'

export { products }
const byId = new Map(products.map(p => [p.id, p]))
export const productById = id => byId.get(id)

function reject(code, status = 422) {
  throw Object.assign(new Error(code), { code, status })
}

function fields(value, allowed, code) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !allowed.includes(key))) reject(code)
}

// Keep localized names and tags in the search index only. The API returns raw products.
const index = new Map(LANGS.map(lang => [lang, products.map(p => ({
  ...p, ...COPY[p.id][lang], alt: COPY[p.id][lang === 'nl' ? 'en' : 'nl']
}))]))
export function search(q, lang = 'nl') {
  if (!index.has(lang) || typeof q !== 'string' || !q.trim() || q.length > 200) reject('invalid_search')
  return searchProducts(index.get(lang), q, lang).map(p => productById(p.id))
}

export function quote(id, now = new Date()) {
  const product = productById(id)
  if (!product) reject('product_not_found', 404)
  return priceOf(product, { products, now })
}

export function validateCart(cart, live = false) {
  if (!Array.isArray(cart)) reject('invalid_cart')
  const seen = new Set()
  return cart.map(line => {
    fields(line, ['id', 'qty'], 'invalid_line')
    const { id, qty } = line
    if (typeof id !== 'string' || seen.has(id) || !Number.isInteger(qty) || qty < 1 || qty > 10) reject('invalid_line')
    seen.add(id)
    const sku = splitSku(id)
    const product = productById(sku.id)
    if (!product) reject('unknown_product')
    // lineBlock applies strict availability to raw records. Only previews use the relaxed sale state.
    if ((live && product.priceIsSample) || lineBlock(live ? product : saleState(product), sku.size)) {
      reject('cart_changed', 409)
    }
    return { id, qty }
  })
}

export function validateFavorites(ids) {
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length || !ids.every(id => byId.has(id))) {
    reject('invalid_favorites')
  }
  return [...ids]
}

export function coupon(code, firstOrder) {
  if (code !== null && (typeof code !== 'string' || code.length > 64)) reject('invalid_coupon')
  return validateCoupon(code, { firstOrder })
}

export function cartTotals({ cart, coupon, firstOrder }, delivery, now = new Date(), live = false) {
  if (!['home', 'pickup'].includes(delivery)) reject('invalid_delivery')
  return totals(validateCart(cart, live), products, { now, coupon, delivery, firstOrder })
}

const nl = strings('nl')
function points(live) {
  return PICKUP_POINTS.filter(point => !live || point.address.trim()).map(({ id, address }) => ({
    id, name: nl['pt_' + id], address: address || 'Demo'
  }))
}

export function deliveryOptions(state, body, now = new Date(), live = false) {
  fields(body, ['postcode', 'delivery'], 'invalid_delivery')
  if (!normalizePostcode(body.postcode)) reject('invalid_postcode')
  const totals = cartTotals(state, body.delivery, now, live)
  const eta = deliveryDate(totals.lines.every(l => l.product.express) ? 1 : 3, now)
  eta.setHours(12, 0, 0, 0)
  return { eta: eta.toISOString(), points: points(live), totals }
}

export function checkout(body, live = false) {
  const pickup = typeof body?.delivery === 'string' && body.delivery.trim() === 'pickup'
  const allowed = ['name', 'email', 'phone', 'postcode', 'delivery', 'pay',
    ...(pickup ? ['point'] : ['houseNumber', 'street', 'city'])]
  fields(body, allowed, 'invalid_checkout')
  const form = {}
  for (const key of allowed) {
    if (key === 'phone' && !Object.hasOwn(body, key)) continue
    const value = body[key]
    if (typeof value !== 'string' || value.length > 254 || /[\x00-\x1f\x7f]/.test(value)) reject('invalid_checkout')
    form[key] = value.trim()
  }
  if (!['home', 'pickup'].includes(form.delivery) || !['ideal', 'card', 'paypal', 'later'].includes(form.pay) ||
      Object.keys(validateAddress(form, { pickup })).length) reject('invalid_checkout')
  if (pickup && !points(live).some(p => p.id === form.point)) reject('invalid_point')
  form.postcode = normalizePostcode(form.postcode)
  if (form.phone) form.phone = form.phone.replace(/[\s().-]/g, '')
  return form
}
