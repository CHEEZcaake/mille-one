export const storeGiftIds = [
  "instax-mini-12", "rubiks-cube", "airpods-pro", "nerf-llama", "casio-f91w",
  "kanken", "jbl-flip-3", "switch-lite", "dualsense", "gshock-ga100",
  "homepod-mini", "lego-london-bus", "moccamaster", "rayban-clubmaster", "gshock-rangeman",
]

const locale = lang => lang === 'en' ? 'en' : 'nl'
const formatters = new Map()
export function formatPrice(cents, lang = 'nl') {
  lang = locale(lang)
  if (!formatters.has(lang)) {
    formatters.set(lang, new Intl.NumberFormat(lang, {
      minimumFractionDigits: 2, maximumFractionDigits: 2
    }))
  }
  return (lang === 'nl' ? '€\u00a0' : '€') + formatters.get(lang).format(cents / 100)
}

// A sized product has one cart line and stock code per size: birkenstock-boston~42
export const skuOf = (id, size) => size ? id + '~' + size : id
export function splitSku(sku) {
  const [, id, size] = /^([^~]+)(?:~([^~]+))?$/.exec(String(sku)) ?? []
  return { id, size }
}

// Sale state for the shop pages. Unknown stock can only be ordered in the preview build.
// off: 'stock' or 'size'. sizes: an empty list means the sizes still have to be confirmed.
export function saleState({ stockStatus, sizes }, live = false) {
  if (stockStatus === 'out_of_stock') return { off: 'stock', ...(sizes ? { sizes: sizes.map(s => ({ size: s.size, off: 'stock' })) } : {}) }
  const closed = status => !(status === 'in_stock' || (!live && status === 'unknown'))
  if (!sizes) return closed(stockStatus) ? { off: 'stock' } : {}
  const list = sizes.map(s => ({ size: s.size, ...(closed(s.stockStatus) ? { off: 'stock' } : {}) }))
  const off = !list.length ? 'size' : list.every(s => s.off) ? 'stock' : undefined
  return { ...(off ? { off } : {}), sizes: list }
}

// Why a cart line cannot be ordered, or null. Raw catalog records follow the strict live rules,
// so a server can call this directly. Page data has already been through saleState.
export function lineBlock(product, size) {
  if (product?.stockStatus) product = { ...product, ...saleState(product, true) }
  if (!product || product.off) return product?.off ?? 'stock'
  if (!product.sizes) return size ? 'size' : null
  const match = product.sizes.find(s => s.size === size)
  return match ? match.off ?? null : 'size'
}

const amounts = { ml: ['l', 1], cl: ['l', 10], l: ['l', 1000], g: ['kg', 1], kg: ['kg', 1000] }
// '6 × 50 cl' -> { per: 'l', amount: 3000 }
export function parseAmount(text) {
  const m = /^(?:(\d+)\s*[×x]\s*)?(\d+(?:[.,]\d+)?)\s*(ml|cl|l|g|kg)$/i.exec(String(text ?? '').trim())
  if (!m) return null
  const [per, factor] = amounts[m[3].toLowerCase()]
  return { per, amount: Number(m[1] ?? 1) * Number(m[2].replace(',', '.')) * factor }
}
export const unitPrice = (cents, { amount }) => Math.round(cents * 1000 / amount)

export function dealIds(products, now = new Date(), n = 6) {
  const date = new Date(now)
  // Count local calendar days independently of daylight saving transitions.
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000
  const eligible = products.filter(p => p.deal === true)
  const size = Math.min(Math.trunc(n), eligible.length)
  if (!(size > 0)) return []

  // Spread each category evenly over the remaining slots, largest groups first.
  const groups = new Map()
  for (const p of eligible) {
    if (!groups.has(p.cat)) groups.set(p.cat, [])
    groups.get(p.cat).push(p)
  }
  const ring = Array(eligible.length)
  for (const group of [...groups.values()].sort((a, b) => b.length - a.length)) {
    const free = Array.from(ring.keys()).filter(i => !(i in ring))
    group.forEach((p, i) => { ring[free[Math.floor(i * free.length / group.length)]] = p.id })
  }
  const start = ((day * size) % ring.length + ring.length) % ring.length
  return Array.from({ length: size }, (_, i) => ring[(start + i) % ring.length])
}

export function dealEndsAt(now = new Date()) {
  const end = new Date(now)
  end.setHours(24, 0, 0, 0)
  return end
}

function quote(product, deals) {
  const isDeal = deals.has(product.id)
  // 85% of the price in five-cent units, rounded down to guarantee at least 15% off.
  const price = isDeal ? Math.floor(product.price * 85 / 500) * 5 : product.price
  const list = product.list ?? null
  const reference = list ?? product.price
  const offPct = reference ? Math.round((reference - price) * 100 / reference) : 0
  return { price, regular: product.price, list, offPct, isDeal }
}

export function priceOf(product, { products, now }) {
  return quote(product, new Set(dealIds(products, now)))
}

export function removeLine(cart, id) {
  return cart.filter(line => line.id !== id)
}

export function setQty(cart, id, qty) {
  qty = Math.min(10, Math.trunc(qty))
  if (!(qty > 0)) return removeLine(cart, id)
  if (!cart.some(line => line.id === id)) return [...cart, { id, qty }]
  return cart.map(line => line.id === id ? { id, qty } : line)
}

export function addLine(cart, id, qty = 1) {
  if (qty <= 0) return removeLine(cart, id)
  const current = cart.find(line => line.id === id)
  return setQty(cart, id, (current?.qty ?? 0) + Number(qty))
}

export function validateCoupon(code, { firstOrder = true } = {}) {
  code = typeof code === 'string' ? code.replace(/\s/g, '').toUpperCase() : ''
  const ok = firstOrder && code === 'MILLE10'
  return { ok, code, pct: ok ? 10 : 0 }
}

function storeCouponCode(value) {
  if (value?.ok === false) return null
  return validateCoupon(value?.code ?? value).ok ? 'MILLE10' : null
}

function storeCartLines(lines) {
  const cart = new Map()
  for (const line of lines) {
    if (typeof line?.id !== 'string' || !line.id.trim() || !Number.isInteger(line.qty) || line.qty <= 0) continue
    cart.set(line.id, Math.min(10, (cart.get(line.id) ?? 0) + line.qty))
  }
  return Array.from(cart, ([id, qty]) => ({ id, qty }))
}

export function totals(cart, products, { now, coupon, delivery = 'home', firstOrder = true } = {}) {
  const catalog = new Map(products.map(p => [p.id, p]))
  const deals = new Set(dealIds(products, now))
  const lines = []
  let count = 0, subtotal = 0, savings = 0
  for (const { id: sku, qty } of storeCartLines(cart)) {
    const { id, size } = splitSku(sku)
    const product = catalog.get(id)
    if (!product) continue
    const { price: unit, regular, list, isDeal } = quote(product, deals)
    const lineTotal = qty * unit
    lines.push({ product, qty, unit, lineTotal, isDeal, ...(size ? { id: sku, size } : {}) })
    count += qty
    subtotal += lineTotal
    savings += Math.max(0, (list ?? regular) - unit) * qty
  }
  const { pct } = validateCoupon(storeCouponCode(coupon), { firstOrder })
  const discount = Math.min(2000, Math.round(subtotal * pct / 100))
  const net = subtotal - discount
  const toFree = delivery === 'pickup' ? 0 : Math.max(0, 2900 - subtotal)
  const shipping = count && toFree ? 399 : 0
  return { lines, count, subtotal, savings, discount, shipping, total: net + shipping, toFree }
}

const localized = (value, lang) => value?.[locale(lang)] ?? value?.nl ?? value
const fold = text => String(text ?? '').toLowerCase().normalize('NFD')
  .replace(/\p{M}/gu, '').replace(/ı/g, 'i')

// One substitution, insertion, deletion or adjacent transposition.
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false
  if (a.length > b.length) return near(b, a)
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1)
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
}

const storeTokens = text => fold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

// Search the chosen language first. Only without any result, try the names and tags of the other one.
export function searchProducts(products, query, lang = 'nl') {
  const { items, guessed } = storeSearch(products, query, lang)
  if ((items.length && !guessed) || !products.some(p => p.alt)) return items
  const other = locale(lang) === 'nl' ? 'en' : 'nl'
  const byId = new Map(products.map(p => [p.id, p]))
  // A spelling guess only wins when the other language has no exact match.
  const found = storeSearch(products.map(p => ({ ...p, ...p.alt })), query, other, items.length > 0).items
  return found.length ? found.map(p => byId.get(p.id)) : items
}

function storeSearch(products, query, lang, exact = false) {
  const none = { items: [], guessed: false }
  const nl = locale(lang) === 'nl'
  const title = storeTokens(query).join(' ')
  const q = fold(query).trim().replace(/\s+/g, ' ')
    .replace(/\b(?:coffee machine|koffiemachine)\b/g, nl ? 'koffiezetapparaat' : 'coffee maker')
    .replace(/\bhair[ -]?dryer\b/g, nl ? 'haardroger' : 'hairdryer')
    .replace(/\b(?:earbuds?|oordopjes)\b/g, nl ? 'oordopjes' : 'earbuds')
    .replace(/\b(?:(?:christmas|kerst) ?)?(?:presents?|gifts?|cadeaus?|kado(?:s|otjes?)?)\b/g, nl ? 'cadeau' : 'gift')
    .replace(/\b(?:kids|children|kinderen)\b/g, nl ? 'kinderen' : 'kids')
    .replace(/\b(?:second[ -]?hand|tweede[ -]?hands|pre[ -]?owned|gebruikte?|used)\b/g, 'tweedehands')
    .replace(/\b(?:refurbished|refurb|gereviseerde?|renewed)\b/g, 'refurbished')
    .split(' ').filter(t => !/^(for|voor|met|een|the|a|de|het)$/.test(t)).join(' ')
  if (!q) return none
  const gift = /^(?:gift|cadeau)(?: (?:hem|haar|him|her|(?:mijn |my )?(?:zus|sister)))?(?: (?:onder|under) €? *(\d+)(?:[.,](\d{1,2}))?(?: euros?)?)?$/.exec(q)
  if (gift) {
    const available = new Map(products.map(p => [p.id, p]))
    const gifts = storeGiftIds.map(id => available.get(id)).filter(Boolean)
    if (!gift[1]) return { items: gifts, guessed: false }
    const limit = Number(gift[1]) * 100 + Number((gift[2] ?? '').padEnd(2, '0'))
    const deals = new Set(dealIds(products))
    return { items: gifts.filter(p => quote(p, deals).price < limit), guessed: false }
  }
  const compact = text => text.replace(/[\s-]+/g, '')
  // Split the query exactly like the product fields, so brackets, commas and colons never matter.
  const terms = storeTokens(q).map(term => ({ term, key: term }))
  if (!terms.length) return none
  const singular = word => word.length >= 5 ? word.replace(/s$/, '') : word
  const matches = []
  let exactTag = false
  const known = new Set()
  for (const product of products) {
    const name = fold(localized(product.name, lang))
    const tags = localized(product.tags, lang) ?? []
    const brand = fold(product.brand)
    const state = { used: ' tweedehands', refurbished: ' refurbished' }[product.condition] ?? ''
    const keywords = fold(tags.join(' ')) + state
    const child = /\b(kids|kinderen)\b/.test(keywords)
    const fields = [name, brand, child ? keywords + ' gift cadeau' : keywords, fold(product.cat)]
    const codes = [fold(product.model), fold(product.gtin)]
    let score = codes.includes(q) ? 40 : name === q ? 20 : name.startsWith(q) ? 5 : 0
    if (storeTokens(product.brand + ' ' + localized(product.name, lang)).join(' ') === title) score += 100
    const words = [...fields, ...codes].map(field => field.split(/[^\p{L}\p{N}]+/u).filter(Boolean))
    // Preserve word boundaries when joining model numbers and split brand names.
    const joined = [0, 1, 4].flatMap(i => words[i].map((_, j) => words[i].slice(j).join('')))
    const missing = []
    let partial = false
    for (const [i, { term, key }] of terms.entries()) {
      const exact = words.findIndex(list => list.some(w => singular(w) === singular(term)))
      const prefix = words.findIndex(list => list.some(w => w.startsWith(term)))
      if (exact >= 0) {
        score += [12, 10, 8, 6, 10, 10][exact]
        if (words[2].some(w => singular(w) === singular(term))) exactTag = true
      } else if (prefix >= 0) {
        score += [7, 6, 4, 3, 5, 5][prefix]
        partial = prefix === 2
      } else if (key.length >= 3 && joined.some(w => w.startsWith(key))) score += 5
      else if (i && joined.some(w => w.startsWith(terms[i - 1].key + key))) score += 5
      else if (key.length >= 4 && key === compact(brand) + 's') score += 4
      else if (key.length >= 5 && [...fields, ...codes].some(field => field.includes(term))) {
        score++
        partial = true
      } else {
        missing.push(term)
        continue
      }
      known.add(term)
    }
    matches.push({ product, score, missing, fields, partial })
  }
  // Only try spelling corrections for terms with no direct hit anywhere.
  const corrected = new Set()
  if (!exact) for (const match of matches) {
    let words
    match.missing = match.missing.filter(term => {
      if (known.has(term) || term.length < 4 || /\d/.test(term)) return true
      words ??= match.fields.join(' ').split(/[^\p{L}\p{N}]+/u)
      if (!words.some(word => near(term, word))) return true
      corrected.add(term)
      match.score++
      return false
    })
  }
  // Ignore one unknown qualifier only when the remaining evidence is strong.
  const results = matches.filter(({ score, missing }) => !missing.length ||
    (!exact && missing.length === 1 && score >= 4 && !known.has(missing[0]) &&
      !corrected.has(missing[0]) && !/\d/.test(missing[0]) &&
      terms.some(({ key }) => key.length >= 4 && known.has(key))))
  const ranked = terms.length === 1 && exactTag ? results.filter(m => !m.partial) : results
  return { items: ranked.sort((a, b) => b.score - a.score).map(m => m.product), guessed: corrected.size > 0 }
}

export function filterSort(products, options = {}, context = {}) {
  const { cats, brands, conditions, min, max, onlyDeals, onlyExpress, onlyNew, sort } = options
  const { products: catalog = products, now, lang = 'nl' } = context
  const deals = new Set(dealIds(catalog, now))
  const categories = new Set(cats), labels = new Set(brands), states = new Set(conditions)
  const rows = []
  for (const p of products) {
    if (categories.size && !categories.has(p.cat)) continue
    if (labels.size && !labels.has(p.brand)) continue
    if (states.size && !states.has(p.condition ?? 'new')) continue
    if ((onlyExpress && !p.express) || (onlyNew && !p.isNew)) continue
    const { price, isDeal, offPct } = quote(p, deals)
    if (onlyDeals && !isDeal) continue
    if ((min != null && price < min) || (max != null && price > max)) continue
    rows.push({ p, price, offPct })
  }
  if (sort === 'price-asc') rows.sort((a, b) => a.price - b.price)
  if (sort === 'price-desc') rows.sort((a, b) => b.price - a.price)
  if (sort === 'discount') rows.sort((a, b) => b.offPct - a.offPct)
  if (sort === 'name') {
    const { compare } = new Intl.Collator(locale(lang))
    rows.sort((a, b) => compare(localized(a.p.name, lang), localized(b.p.name, lang)))
  }
  return rows.map(row => row.p)
}

export function normalizePostcode(s) {
  if (typeof s !== 'string') return null
  const match = /^([1-9]\d{3})\s*([a-z]{2})$/i.exec(String(s ?? '').trim())
  return match ? match[1] + ' ' + match[2].toUpperCase() : null
}

export function validateAddress(form, { pickup = false } = {}) {
  const errors = {}
  const read = key => String(form[key] ?? '').trim()
  const required = ['name', 'email', 'postcode']
  if (!pickup) required.push('houseNumber', 'street', 'city')
  for (const key of required) {
    if (!read(key)) errors[key] = 'required'
  }
  if (!errors.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(read('email'))) errors.email = 'email'
  if (!errors.postcode && !normalizePostcode(form.postcode)) errors.postcode = 'postcode'
  if (!pickup) {
    if (!errors.houseNumber && !/^\d/.test(read('houseNumber'))) errors.houseNumber = 'houseNumber'
    for (const key of ['street', 'city']) {
      if (!errors[key] && (read(key).match(/\p{L}/gu) ?? []).length < 2) errors[key] = key
    }
  }
  const phone = read('phone')
  if (phone && !/^\+?\d{7,15}$/.test(phone.replace(/[\s().-]/g, ''))) errors.phone = 'phone'
  return errors
}

function storeBrowserStorage() {
  try {
    if (globalThis.localStorage) return globalThis.localStorage
  } catch { /* Storage disabled by browser policy. */ }
  const memory = new Map()
  return { getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value) }
}

// Replace this adapter for HTTP. Keep a synchronous snapshot for existing callers.
function storeLocalAdapter(backend) {
  const key = name => 'mille.' + name + '.v1'
  let cartSnapshot
  function read(name) {
    try {
      const raw = backend.getItem(key(name)) ?? null
      if (name === 'cart') cartSnapshot = raw
      return JSON.parse(raw)
    }
    catch { return null }
  }
  function save(name, value) {
    try {
      // Best effort only. localStorage has no atomic compare-and-set.
      if (name === 'cart' && cartSnapshot !== undefined &&
          (backend.getItem(key(name)) ?? null) !== cartSnapshot) return false
      const raw = JSON.stringify(value)
      backend.setItem(key(name), raw)
      if (name === 'cart') cartSnapshot = raw
    }
    catch { return false }
    return true
  }
  function placeOrder(order, _form, previous) {
    if (!order?.nr || !storeValidOrder(order) || !save('orders', [order, ...previous()])) return false
    return previous()[0]?.nr === order.nr
  }
  return { read, save, placeOrder }
}

export function createStorage(backend) {
  const device = storeLocalAdapter(backend ?? storeBrowserStorage())
  return createStoreRepository(device, device)
}

function storeValidOrder(order) {
  return (order?.nr === undefined ? Number.isSafeInteger(order?.id) :
    typeof order.nr === 'string' && order.nr.trim()) &&
    (order.total === undefined || Number.isSafeInteger(order.total) && order.total >= 0) &&
    ['date', 'eta'].every(k => order[k] === undefined ||
      typeof order[k] === 'string' && Number.isFinite(Date.parse(order[k]))) &&
    ['pay', 'point'].every(k => order[k] === undefined || typeof order[k] === 'string') &&
    Array.isArray(order.lines) && order.lines.length > 0 &&
    order.lines.every(line => typeof line?.id === 'string' && line.id.trim() &&
      Number.isInteger(line.qty) && line.qty >= 1 && line.qty <= 10)
}

export function createStoreRepository(adapter, device = storeLocalAdapter(storeBrowserStorage())) {
  const { read, save } = adapter
  function list(name) {
    const value = read(name)
    return Array.isArray(value) ? value : []
  }
  const uniqueIds = ids => [...new Set(ids.filter(id => typeof id === 'string' && id.trim()))]
  const loadFavs = () => uniqueIds(list('favs'))
  const loadOrders = () => list('orders').filter(storeValidOrder)
  function addOrder(order) {
    if (!storeValidOrder(order)) return loadOrders()
    const orders = [order, ...loadOrders()]
    save('orders', orders)
    return orders
  }
  return {
    ready: adapter.ready ?? Promise.resolve(),
    deviceIds(name, ids) {
      if (name !== 'seen' && name !== 'compare') return []
      if (Array.isArray(ids) && !device.save(name, ids)) return []
      const saved = device.read(name)
      return Array.isArray(saved) ? uniqueIds(saved) : []
    },
    loadCart: () => storeCartLines(list('cart')),
    saveCart: cart => save('cart', storeCartLines(cart)),
    loadFavs,
    toggleFav(id) {
      const favs = loadFavs()
      const next = favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id]
      save('favs', next)
      return next
    },
    loadOrders,
    addOrder,
    // Only the remote adapter needs the contact fields. Never persist the form.
    async placeOrder(order, form) {
      return (await adapter.placeOrder?.(order, form, loadOrders)) === true
    },
    loadPostcode: () => normalizePostcode(read('postcode')),
    savePostcode: value => save('postcode', normalizePostcode(value)),
    loadCoupon: () => storeCouponCode(read('coupon')),
    saveCoupon: value => save('coupon', storeCouponCode(value))
  }
}

// Preview delivery calendar shared by the browser and the server.
function storeClosedDay(d) {
  const y = d.getFullYear(), k = `${d.getMonth()}-${d.getDate()}`, f = Math.floor
  if (!d.getDay() || ['0-1', '11-25', '11-26'].includes(k)) return true
  if (k === (new Date(y, 3, 27).getDay() ? '3-27' : '3-26')) return true
  // Easter Monday, Ascension Day and Whit Monday.
  const g = y % 19, c = f(y / 100), h = (c - f(c / 4) - f((8 * c + 13) / 25) + 19 * g + 15) % 30
  const i = h - f(h / 28) * (1 - f(29 / (h + 1)) * f((21 - g) / 11))
  const l = i - (y + f(y / 4) + i + 2 - c + f(c / 4)) % 7, m = 3 + f((l + 40) / 44)
  const easter = new Date(y, m - 1, l + 28 - 31 * f(m / 4))
  return [1, 39, 50].includes(Math.round((new Date(y, d.getMonth(), d.getDate()) - easter) / 864e5))
}

export function deliveryDate(days, now = new Date()) {
  const date = new Date(now)
  if (date.getHours() >= 23) date.setDate(date.getDate() + 1)
  while (days > 0) {
    date.setDate(date.getDate() + 1)
    if (!storeClosedDay(date)) days--
  }
  return date
}
