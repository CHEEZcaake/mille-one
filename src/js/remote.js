import { createStoreRepository, normalizePostcode } from './store.js'

// Keep the view synchronous without writing session or checkout data to browser storage.
export function createRemoteStorage({ request = fetch, onFailure = () => {}, device } = {}) {
  let state = {}, confirmed = {}, readyToWrite = false
  let tail = Promise.resolve(), pending = 0, generation = 0, pendingOrder = null
  let attempt

  async function api(path, method = 'GET', body, extra) {
    const write = method !== 'GET'
    const response = await request('/api/v1' + path, {
      method, credentials: 'same-origin', mode: 'same-origin', cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(12000), keepalive: write,
      headers: write ? {
        'Content-Type': 'application/json', 'X-Mille-Request': '1',
        'If-Match': '"' + confirmed.revision + '"', ...extra
      } : {},
      body: JSON.stringify(body)
    })
    if (!response.ok) throw Object.assign(new Error('HTTP ' + response.status), { status: response.status })
    const data = response.status === 204 ? null : await response.json()
    if (write) {
      const tag = /^"(\d+)"$/.exec(response.headers.get('etag'))
      if (!tag) throw Error('Missing session revision')
      confirmed.revision = Number(tag[1])
    }
    return data
  }

  async function refresh(background = false) {
    if (background && pending) return false
    const version = generation
    const snapshot = confirmed, revision = confirmed.revision
    const next = await api('/state')
    if (version !== generation || (background && (pending || snapshot !== confirmed || revision !== confirmed.revision))) return false
    if (!Number.isSafeInteger(next?.revision) || !Array.isArray(next.cart) ||
        !Array.isArray(next.favs) || !Array.isArray(next.orders)) throw Error('Invalid session')
    if (readyToWrite && JSON.stringify(next) === JSON.stringify(confirmed)) return false
    confirmed = next
    state = { ...next }
    readyToWrite = true
    return true
  }

  // A failed optimistic update invalidates all later writes based on it.
  function enqueue(action) {
    const version = generation
    pending++
    tail = tail.then(async () => {
      try {
        if (version === generation) await action()
      } catch (error) {
        generation++
        readyToWrite = false
        state = { ...confirmed }
        try { await refresh() } catch { /* Keep the last confirmed snapshot read-only. */ }
        onFailure(error.status)
      } finally { pending-- }
    })
    return tail
  }

  function save(name, value) {
    if (!readyToWrite) return false
    const route = {
      cart: ['/cart', 'PUT', value],
      favs: ['/favorites', 'PUT', value],
      coupon: value ? ['/cart/coupon', 'PUT', { code: value }] : ['/cart/coupon', 'DELETE'],
      postcode: ['/delivery', 'POST', { postcode: value, delivery: 'home' }]
    }[name]
    if (!route) return false
    state[name] = value
    enqueue(async () => {
      const result = await api(...route)
      if (name === 'coupon' && value && !result?.ok) throw Error('Coupon rejected')
      confirmed[name] = value
    })
    return true
  }

  async function placeOrder(shown, form) {
    pendingOrder = null
    if (!readyToWrite) return false
    const checkout = remoteCheckout(form)
    await enqueue(async () => {
      const quote = await api('/cart/totals?delivery=' + encodeURIComponent(checkout.delivery))
      if (!remoteSameQuote(shown, quote)) throw Object.assign(Error('Basket changed'), { status: 409 })
      // Reuse the key if the response to this exact submission was lost.
      const signature = JSON.stringify([confirmed.revision, checkout, shown.total])
      if (attempt?.signature !== signature) attempt = { signature, key: crypto.randomUUID() }
      const payment = await api('/orders', 'POST', checkout, {
        'Idempotency-Key': attempt.key, 'X-Mille-Total': String(shown.total)
      })
      if (payment?.status !== 'pending' || !payment.order?.nr) throw Error('Unexpected payment state')
      attempt = null
      pendingOrder = { ...payment.order, status: payment.status }
      state.orders = confirmed.orders = [pendingOrder, ...confirmed.orders.filter(o => o.nr !== pendingOrder.nr)]
    })
    // Saving a pending order never confirms a payment or clears the basket.
    return false
  }

  const adapter = { ready: refresh(), read: key => state[key], save, placeOrder }
  return {
    ...createStoreRepository(adapter, device),
    get pendingOrder() { return pendingOrder },
    get busy() { return pending > 0 },
    get available() { return readyToWrite },
    async flush() {
      const version = generation
      while (pending) await tail
      return version === generation && readyToWrite
    },
    refresh: () => refresh(true)
  }
}

function remoteCheckout(form) {
  const fields = ['name', 'email', 'delivery', 'pay', ...(form.delivery === 'pickup'
    ? ['point'] : ['houseNumber', 'street', 'city'])]
  const contact = Object.fromEntries(fields.map(k => [k, form[k].trim()]))
  contact.postcode = normalizePostcode(form.postcode)
  if (form.phone?.trim()) contact.phone = form.phone.replace(/[\s().-]/g, '')
  return contact
}

function remoteSameQuote(shown, quote) {
  const amounts = ['total', 'subtotal', 'discount', 'shipping']
  if (!amounts.every(k => shown[k] === quote[k]) || shown.lines.length !== quote.lines.length) return false
  const units = lines => new Map(lines.map(l => [l.id || l.product.id, [l.qty, l.unit]]))
  const actual = units(quote.lines)
  return shown.lines.every(l => {
    const line = actual.get(l.id || l.product.id)
    return line && l.qty === line[0] && l.unit === line[1]
  })
}
