import { createReadStream, statSync, realpathSync } from 'node:fs'
import { resolve, extname, sep } from 'node:path'
import { createGzip } from 'node:zlib'
import { pipeline } from 'node:stream'

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json'
}

export function staticFiles(directory) {
  const root = realpathSync(directory)
  function locate(path) {
    const file = resolve(root, '.' + path)
    if (!file.startsWith(root + sep)) return
    if (!types[extname(file)]) return
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return
    const actual = realpathSync(file)
    if (actual.startsWith(root + sep) && extname(actual) === extname(file)) return actual
  }
  return (req, res, url) => {
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    let path
    try { path = decodeURIComponent(url.pathname) } catch { return res.writeHead(400).end() }
    if (!/^\/(?!\/)/.test(path) || /[\\:\x00-\x1f]|\/\./.test(path)) return res.writeHead(400).end()
    let file = locate(path.endsWith('/') ? path + 'index.html' : path)
    if (!file && !path.endsWith('/') && locate(path + '/index.html')) {
      return res.writeHead(301, { Location: url.pathname + '/' + url.search }).end()
    }
    const status = file ? 200 : 404
    file ||= locate(path.startsWith('/en/') ? '/en/404.html' : '/404.html')
    if (!file) return res.writeHead(404).end()
    const ext = extname(file)
    const gzip = /html|css|js|svg|xml/.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')
    const immutable = path.startsWith('/img/') || (['.js', '.css'].includes(ext) && url.searchParams.has('v'))
    res.writeHead(status, {
      'Content-Type': types[ext], 'Vary': 'Accept-Encoding',
      'Cache-Control': status === 200 && immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(gzip ? { 'Content-Encoding': 'gzip' } : {})
    })
    if (req.method === 'HEAD') return res.end()
    pipeline(createReadStream(file), ...(gzip ? [createGzip()] : []), res, error => { if (error) res.destroy() })
  }
}
