import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'

export const root = resolve(import.meta.dirname, '..')
export const sessionSeconds = 30 * 24 * 60 * 60
export const databasePath = () => resolve(root, process.env.DATABASE_PATH || 'var/mille.sqlite')
export const digest = value => createHash('sha256').update(value).digest('hex')

export function checkPrivatePath(file, dist) {
  for (const dir of ['public', 'dist', 'dist-pages', 'dist-server', dist].filter(Boolean)) {
    const prefix = resolve(root, dir).toLowerCase() + sep
    if ((resolve(file).toLowerCase() + sep).startsWith(prefix)) throw Error('Veri dizini web kökünün dışında olmalı.')
  }
}

export function problem(status, code) {
  throw Object.assign(new Error(code), { status, code })
}

export function openStore(file) {
  checkPrivatePath(file)
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(file)
  // Run only synchronous work inside a transaction, including all validation that reads state.
  function write(action) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = action()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  try {
    if (process.platform !== 'win32') chmodSync(file, 0o600)
    db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;')
    write(() => {
      const version = db.prepare('PRAGMA user_version').get().user_version
      if (version === 0) db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
      else if (version !== 1) throw Error('Desteklenmeyen veritabanı sürümü')
    })
  } catch (err) {
    db.close()
    throw err
  }

  const expired = db.prepare('DELETE FROM sessions WHERE expires <= ?')
  const insert = db.prepare('INSERT INTO sessions(id,expires) VALUES(?,?)')
  const read = db.prepare('SELECT * FROM sessions WHERE id=? AND expires>?')
  const update = db.prepare(`UPDATE sessions SET cart=?,favorites=?,postcode=?,coupon=?,revision=revision+1
    WHERE id=? AND revision=?`)
  const remove = db.prepare('DELETE FROM sessions WHERE id=?')
  const all = db.prepare('SELECT summary,status FROM orders WHERE owner=? ORDER BY rowid DESC')
  const detail = db.prepare('SELECT summary,status FROM orders WHERE owner=? AND number=?')
  const byRequest = db.prepare('SELECT payload_mac,number FROM order_requests WHERE owner=? AND request_key=?')
  const byBasket = db.prepare('SELECT number FROM orders WHERE owner=? AND fingerprint=?')
  const addOrder = db.prepare('INSERT INTO orders(number,owner,fingerprint,summary,pricing) VALUES(?,?,?,?,?)')
  const addKey = db.prepare('INSERT INTO order_requests(owner,request_key,payload_mac,number) VALUES(?,?,?,?)')
  const keyCount = db.prepare('SELECT count(*) AS n FROM order_requests WHERE owner=?')
  const cleanup = () => expired.run(Date.now())
  cleanup()

  function session(token, create) {
    const now = Date.now()
    let row = token && read.get(digest(token), now)
    let fresh = false
    if (!row) {
      if (!create) problem(401, 'session_required')
      token = randomBytes(32).toString('base64url')
      insert.run(digest(token), now + sessionSeconds * 1000)
      row = read.get(digest(token), now)
      fresh = true
    }
    const { id, revision, postcode, coupon } = row
    const orders = all.all(id).map(row => ({ ...JSON.parse(row.summary), status: row.status }))
    const state = { cart: JSON.parse(row.cart), favs: JSON.parse(row.favorites), postcode, coupon, orders, revision }
    return { id, fresh, token, state }
  }

  function save({ id, state }) {
    const result = update.run(JSON.stringify(state.cart), JSON.stringify(state.favs),
      state.postcode, state.coupon, id, state.revision)
    if (result.changes !== 1) problem(409, 'cart_changed')
    state.revision++
  }

  function payment(id, nr) {
    const row = detail.get(id, nr)
    if (!row) problem(404, 'order_not_found')
    return { order: JSON.parse(row.summary), status: row.status, redirectUrl: null }
  }

  function replay(id, key, mac) {
    const existing = byRequest.get(id, key)
    if (!existing) return null
    if (existing.payload_mac !== mac) problem(409, 'key_reused')
    return payment(id, existing.number)
  }

  function record({ id, state }, key, mac, fingerprint, summary, pricing) {
    if (keyCount.get(id).n >= 100) problem(429, 'preview_limit')
    let nr = byBasket.get(id, fingerprint)?.number
    if (!nr) {
      nr = 'M1-' + randomBytes(10).toString('hex').toUpperCase()
      addOrder.run(nr, id, fingerprint, JSON.stringify({ ...summary, nr }), JSON.stringify(pricing))
    }
    addKey.run(id, key, mac, nr)
    save({ id, state })
    return payment(id, nr)
  }

  return { write, session, save, payment, replay, record, cleanup,
    end: id => remove.run(id), close: () => db.close() }
}
