// Yerel statik önizleme. Veritabanı için npm run start:server kullanın.
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { staticFiles } from './server/static.mjs'

const serve = staticFiles(resolve(import.meta.dirname, process.env.DIST || 'dist'))
const port = Number(process.env.PORT) || 4173
createServer((req, res) => {
  try { serve(req, res, new URL(req.url, 'http://localhost')) }
  catch { res.writeHead(400).end() }
}).listen(port, '127.0.0.1', () => console.log('http://localhost:' + port))
