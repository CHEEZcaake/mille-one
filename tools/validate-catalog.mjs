const record = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const text = x => typeof x === 'string' && x.trim().length > 0
const url = x => text(x) && ['https:', 'http:'].includes(URL.parse(x)?.protocol)
const date = x => text(x) && /^\d{4}-\d\d-\d\d$/.test(x) &&
  Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x
const cents = x => Number.isSafeInteger(x) && x > 0
const slug = x => text(x) && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x)
const languages = ['nl', 'en']
const stock = x => ['unknown', 'in_stock', 'out_of_stock'].includes(x)
const validSizes = x => x === undefined || (Array.isArray(x) && new Set(x.map(s => s?.size)).size === x.length &&
  x.every(s => record(s) && text(s.size) && /^[\p{L}\p{N}.,/ -]+$/u.test(s.size) && stock(s.stockStatus)))

function validGTIN(code) {
  if (!text(code) || !/^(?:\d{8}|\d{12,14})$/.test(code) || /^0+$/.test(code)) return false
  return [...code].reverse().reduce((sum, digit, i) => sum + digit * (i % 2 ? 3 : 1), 0) % 10 === 0
}

export function validate(products, copy, photos) {
  const errors = []
  function check(path, obj, rules) {
    if (!record(obj)) {
      errors.push(path + ' must be an object')
      return false
    }
    for (const [key, valid] of Object.entries(rules)) {
      if (!valid(obj[key])) errors.push(path + '.' + key + ' missing or invalid')
    }
    return true
  }
  function localized(path, obj, rules) {
    if (!check(path, obj, rules)) return
    for (const key of Object.keys(obj)) {
      if (!languages.includes(key)) errors.push(path + '.' + key + ' unsupported language')
    }
  }
  const ids = new Set(), codes = new Set()
  const flag = x => typeof x === 'boolean'
  if (!Array.isArray(products) || !products.length) return ['products must be a non-empty array']
  for (const [index, p] of products.entries()) {
    const path = 'products[' + index + ']'
    if (!check(path, p, {
      id: slug, cat: slug, brand: text, model: text, variant: text,
      gtin: x => x == null || validGTIN(x),
      specs: x => record(x) && Object.keys(x).length >= 4 && Object.keys(x).length <= 10,
      sourceUrl: url, checkedAt: date, price: cents,
      list: x => x === null || (cents(x) && x > p.price),
      priceIsSample: x => x === undefined || flag(x),
      priceSourceUrl: x => p.priceIsSample === true ? x === null : url(x),
      priceCheckedAt: x => p.priceIsSample === true ? x === null : date(x),
      stockStatus: stock, ownPhoto: x => x === undefined || flag(x), sizes: validSizes,
      condition: x => x === undefined || ['new', 'used', 'refurbished'].includes(x),
      deal: flag, express: flag, isNew: flag, best: x => Number.isInteger(x) && x >= 1 && x <= 100
    })) continue
    if (((p.condition ?? 'new') !== 'new') !== ('condition' in (p.specs ?? {}))) errors.push(path + '.condition must match specs.condition')
    if (p.conditionNote != null) localized(path + '.conditionNote', p.conditionNote, { nl: text, en: text })
    if (record(p.specs)) {
      for (const [key, value] of Object.entries(p.specs)) {
        if (key === 'condition' || !text(value)) localized(path + '.specs.' + key, value, { nl: text, en: text })
        for (const lang of languages) {
          const label = text(value) ? value : value?.[lang]
          if (!text(label)) continue
          const measurement = label.replace(/\b(?:802\.11\w*|(?:Bluetooth|HyperSmooth) \d+\.\d+)\b/gi, '')
          const invalid = lang === 'en' ? /\d,\d/.test(label) :
            /\d\s*h\b/.test(label) || (key !== 'bluetooth' && /\d\.\d/.test(measurement))
          if (invalid) errors.push(path + '.specs.' + key + '.' + lang + ' invalid decimal or duration')
        }
      }
    }
    if (p.gtin != null && validGTIN(p.gtin)) {
      const code = p.gtin.padStart(14, '0')
      if (codes.has(code)) errors.push(path + '.gtin duplicate')
      codes.add(code)
    }
    if (!slug(p.id)) continue
    const id = p.id
    if (ids.has(id)) errors.push(path + '.id duplicate ' + id)
    ids.add(id)
    const entry = copy?.[id]
    localized('COPY.' + id, entry, { nl: record, en: record })
    for (const lang of languages) {
      if (record(entry?.[lang])) check('COPY.' + id + '.' + lang, entry[lang], {
        name: text, desc: text, tags: x => Array.isArray(x) && x.every(text)
      })
    }
    const shots = photos?.[id]
    if (!Array.isArray(shots) || !shots.length) {
      errors.push('PHOTOS.' + id + ' requires at least one photo')
      continue
    }
    for (const [i, shot] of shots.entries()) {
      const key = 'PHOTOS.' + id + '[' + i + ']'
      if (check(key, shot, {
        file: text, sourceUrl: url, author: text,
        license: x => text(x) && !/\b(NC|ND|noncommercial|noderivatives)\b/i.test(x),
        licenseUrl: url
      })) {
        localized(key + '.alt', shot.alt, { nl: text, en: text })
        if (!text(shot.changes)) localized(key + '.changes', shot.changes, { nl: text, en: text })
      }
    }
  }
  for (const [index, product] of products.entries()) {
    const links = product?.goesWith
    if (!Array.isArray(links) || links.length > 6 ||
        new Set(links).size !== links.length || links.some(id => id === product.id || !ids.has(id))) {
      errors.push('products[' + index + '].goesWith requires 0–6 distinct other product IDs')
    }
  }
  for (const [key, data] of Object.entries({ COPY: copy, PHOTOS: photos })) {
    if (!check(key, data, {})) continue
    for (const id of Object.keys(data)) if (!ids.has(id)) errors.push(key + '.' + id + ' unknown id')
  }
  return errors
}

if (import.meta.main) {
  try {
    const { PRODUCTS } = await import('../src/data/catalog.mjs')
    const { COPY } = await import('../src/data/copy.mjs')
    const { PHOTOS } = await import('../src/data/photos.mjs')
    const errors = validate(PRODUCTS, COPY, PHOTOS)
    if (errors.length) {
      console.error(errors.join('\n'))
      process.exitCode = 1
    } else console.log('Validated ' + PRODUCTS.length + ' products')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
