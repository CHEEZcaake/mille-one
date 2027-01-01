// node serve.mjs: dist klasörünü yerelde sunar (http://localhost:4173)
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const dist = path.resolve(import.meta.dirname, process.env.DIST || 'dist'), port = +process.env.PORT || 4173;
const T = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
http.createServer((q, r) => {
  let u; try { u = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400); return r.end(); }
  let f = path.join(dist, u), code = 200; if (!f.startsWith(dist)) { r.writeHead(403); return r.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) { if (!u.endsWith('/')) { r.writeHead(301, { location: u + '/' }); return r.end(); } f = path.join(f, 'index.html'); }
  if (!fs.existsSync(f)) { code = 404; const l = /^\/(nl|en)\//.exec(u)?.[1]; f = path.join(dist, l || '', '404.html'); }
  const e = path.extname(f), h = { 'content-type': T[e] || 'application/octet-stream', 'cache-control': /webp|woff2/.test(e) || q.url.includes('?v=') ? 'public, max-age=31536000, immutable' : 'no-cache' };
  let b = fs.readFileSync(f); if (/html|css|js|svg|xml/.test(e) && /gzip/.test(q.headers['accept-encoding'] || '')) { b = zlib.gzipSync(b); h['content-encoding'] = 'gzip'; }
  r.writeHead(code, h); r.end(b);
}).listen(port, () => console.log(`http://localhost:${port}`));
