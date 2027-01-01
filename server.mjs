import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { api, send } from './server/api.mjs'
import { openStore, databasePath, checkPrivatePath, problem } from './server/database.mjs'
import { staticFiles } from './server/static.mjs'

const defaultDist = resolve(import.meta.dirname, 'dist-server')
function allowedOrigin(origin) {
  const url = new URL(origin)
  if (url.origin !== origin || !(url.protocol === 'https:' ||
      url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw Error('PUBLIC_ORIGIN için HTTPS veya yerel önizleme adresi gerekli.')
  }
  return url
}

export function createShop({ dbPath = databasePath(), dist = defaultDist, origin } = {}) {
  const external = origin && allowedOrigin(origin)
  const serve = staticFiles(dist)
  checkPrivatePath(dbPath, dist)
  const store = openStore(dbPath)
  const requests = new Map()
  const minute = setInterval(() => requests.clear(), 60_000).unref()
  const purge = setInterval(() => {
    try { store.cleanup() } catch { console.error('Oturum temizliği tamamlanamadı.') }
  }, 3600_000).unref()

  const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Content-Security-Policy', "base-uri 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self'; object-src 'none'")
    try {
      const expected = external || new URL('http://127.0.0.1:' + req.socket.localPort)
      if (req.headers.host !== expected.host) problem(403, 'host')
      if (!req.url.startsWith('/') || req.url.startsWith('//')) problem(400, 'invalid_path')
      const url = new URL(req.url, expected)
      if (url.origin !== expected.origin) problem(400, 'invalid_origin')
      if (!url.pathname.startsWith('/api/')) return serve(req, res, url)
      if (!url.pathname.startsWith('/api/v1/')) problem(404, 'not_found')
      // The HTTPS reverse proxy must overwrite X-Real-IP. The app binds only to loopback.
      const forwarded = req.headers['x-real-ip']
      const ip = external?.protocol === 'https:' && isIP(forwarded || '') ? forwarded : req.socket.remoteAddress
      const count = (requests.get(ip) || 0) + 1
      if (count > 180 || (!requests.has(ip) && requests.size >= 10000)) {
        res.setHeader('Retry-After', '60')
        problem(429, 'rate_limit')
      }
      requests.set(ip, count)
      await api(store, req, res, url, expected.origin)
    } catch (error) {
      if (res.headersSent) return res.destroy()
      const known = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
      const code = known ? error.code : 'internal_error'
      if (!known) console.error('Sunucu hatası', error.code || error.name)
      send(res, known ? error.status : 500, { code, message: code.replaceAll('_', ' ') })
    }
  })
  return { server, async close() {
    clearInterval(minute)
    clearInterval(purge)
    if (server.listening) await new Promise(done => server.close(done))
    store.close()
  } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.env.TZ = 'Europe/Amsterdam'
  process.umask(0o077)
  const port = Number(process.env.PORT || 4180)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Geçersiz PORT')
  const origin = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:' + port
  const shop = createShop({ origin })
  shop.server.listen(port, '127.0.0.1', () => console.log('Millé One · SQLite · ' + origin))
  let closing = false
  const stop = async () => { if (!closing) { closing = true; await shop.close() } }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
