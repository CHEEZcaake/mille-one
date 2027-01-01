import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, extname, resolve, sep } from 'node:path'

const dist = resolve(import.meta.dirname, '..', process.env.DIST || 'dist')
const widths = process.env.WIDTHS
  ? [...new Set(process.env.WIDTHS.split(',').map(Number))]
  : [320, 360, 390, 480, 600, 720, 768, 900, 1000, 1024, 1240, 1366, 1600, 1920]
assert.ok(widths.every(w => Number.isSafeInteger(w) && w > 0), 'WIDTHS örneği 320,360')
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.json': 'application/json' }

async function serve(req, res) {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = resolve(dist, '.' + path, path.endsWith('/') ? 'index.html' : '')
    if (!file.startsWith(dist + sep)) throw Error()
    const bytes = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' })
    res.end(bytes)
  } catch {
    res.writeHead(404).end()
  }
}

async function connect(browser) {
  const endpoint = await new Promise((ok, fail) => {
    let log = ''
    browser.on('error', fail)
    browser.stderr.on('data', chunk => {
      log = (log + chunk).slice(-4096)
      const match = log.match(/DevTools listening on (ws:\/\/\S+)\s/)
      if (match) ok(match[1])
    })
    browser.once('exit', code => fail(Error('Chrome exited ' + code + ' ' + log)))
  })
  const socket = new WebSocket(endpoint)
  await once(socket, 'open')
  const pending = new Map()
  let id = 0
  socket.onmessage = ({ data }) => {
    const msg = JSON.parse(data)
    pending.get(msg.id)?.(msg)
    pending.delete(msg.id)
  }
  socket.onclose = () => {
    for (const settle of pending.values()) settle({ error: { message: 'CDP disconnected' } })
  }
  function send(method, params = {}, sessionId) {
    return new Promise((ok, fail) => {
      pending.set(++id, msg => msg.error ? fail(Error(method + ' ' + msg.error.message)) : ok(msg.result))
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })
  }
  return { send, socket }
}

// Runs inside the page. Ranges measure actual text fragments, including clamped lines.
function inspect() {
  const issues = new Set()
  const root = document.documentElement
  if (root.scrollWidth > root.clientWidth + 1) issues.add('page +' + (root.scrollWidth - root.clientWidth))
  const label = el => el.localName + (el.classList.length ? '.' + [...el.classList].join('.') : '')
  const visible = el => !el.closest('.sr,script,style,noscript,svg,option,[hidden]') &&
    getComputedStyle(el).visibility === 'visible'
  function bounds(el, rects, kind) {
    const detail = label(el) + ' ' + (el.getAttribute('src')?.split('/').pop() || el.textContent.trim().slice(0, 32))
    let first = true
    for (let box = kind === 'image' ? el.parentElement : el; box && box !== root; box = box.parentElement) {
      const css = getComputedStyle(box)
      if (css.display === 'inline' || css.display === 'contents') continue
      const r = box.getBoundingClientRect()
      if (!r.width || !r.height || (r.width <= 1 && r.height <= 1 && css.clipPath !== 'none')) break
      const clipX = /hidden|clip/.test(css.overflowX)
      const clipY = /hidden|clip/.test(css.overflowY)
      for (const t of rects) {
        const x = t.left < r.left - 2 || t.right > r.right + 2
        // Font ascenders and descenders can extend outside a tight line box.
        const inset = kind === 'image' ? 2 : Math.max(3, t.height * 0.26)
        const y = t.top < r.top - inset || t.bottom > r.bottom + inset
        if ((clipX && x) || (clipY && y)) issues.add('clipped ' + kind + ' ' + detail + ' in ' + label(box))
        else if (first && (x || y)) issues.add(kind + ' overflow ' + detail + ' in ' + label(box))
      }
      first = false
      if (/auto|scroll/.test(css.overflowX) || /absolute|fixed/.test(css.position)) break
    }
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (!node.data.trim() || !visible(node.parentElement)) continue
    range.selectNodeContents(node)
    const rects = [...range.getClientRects()].filter(r => r.width && r.height)
    if (rects.length) bounds(node.parentElement, rects, 'text')
  }
  for (const img of document.images) {
    if (img.offsetWidth && visible(img)) bounds(img, [img.getBoundingClientRect()], 'image')
  }
  function fragments(el) {
    if (!el.matches('.card-t,.price,.was,.eta')) return [el.getBoundingClientRect()]
    const nodes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const result = []
    while (nodes.nextNode()) {
      if (!nodes.currentNode.data.trim() || !visible(nodes.currentNode.parentElement)) continue
      range.selectNodeContents(nodes.currentNode)
      // Hidden lines are already reported as clipping, not visible collisions.
      const limit = el.getBoundingClientRect()
      for (const rect of range.getClientRects()) {
        if (!el.matches('.card-t') || (rect.top + rect.bottom) / 2 <= limit.bottom)
          result.push(rect)
      }
    }
    return result
  }
  for (const card of document.querySelectorAll('.card')) {
    const parts = [...card.querySelectorAll('.rank,.flag,.fav,.card-t,.price,.was,.eta,.plus')]
      .filter(el => el.offsetWidth && visible(el))
    for (const [i, a] of parts.entries()) {
      const rects = fragments(a)
      for (const b of parts.slice(i + 1)) {
        const other = fragments(b)
        if (rects.some(r => other.some(s => Math.min(r.right, s.right) > Math.max(r.left, s.left) + 1 &&
            Math.min(r.bottom, s.bottom) > Math.max(r.top, s.top) + 1)))
          issues.add('overlap ' + card.dataset.id + ' ' + label(a) + ' / ' + label(b))
      }
    }
  }
  return { width: innerWidth, issues: [...issues] }
}

async function audit(send, origin, signal) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
  const call = (method, params) => send(method, params, sessionId)
  async function evaluate(expression) {
    const { result, exceptionDetails } = await call('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true
    })
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text)
    return result.value
  }
  const first = dir => readdirSync(join(dist, 'nl', dir)).find(id =>
    existsSync(join(dist, 'nl', dir, id, 'index.html')))
  const product = first('p')
  const routes = ['', 'c/' + first('c') + '/', 'p/' + product + '/', 'cart/', 'checkout/', 'help/']
  await call('Page.enable')
  const cart = JSON.stringify([{ id: product, qty: 2 }])
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: "localStorage.setItem('mille.cart.v1'," + JSON.stringify(cart) + ")"
  })
  const findings = new Map()
  for (const lang of ['nl', 'en']) for (const route of routes) {
    const path = '/' + lang + '/' + route
    await call('Page.navigate', { url: origin + path })
    while (!await evaluate('location.pathname === ' + JSON.stringify(path) + ' && document.readyState === "complete"')) {
      signal.throwIfAborted()
      await new Promise(resolve => setTimeout(resolve, 20))
    }
    assert.equal(await evaluate('document.documentElement.lang'), lang, path)
    if (route === 'cart/' || route === 'checkout/')
      assert.ok(await evaluate('!!document.querySelector(".sum")'), 'empty ' + path)
    await evaluate('document.head.appendChild(document.createElement("style")).textContent = "*{transition:none!important;animation:none!important}"')
    await evaluate('Promise.all([...document.images].map(img => { img.loading = "eager"; return img.decode().catch(() => {}) })).then(() => true)')
    for (const width of widths) {
      signal.throwIfAborted()
      await call('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false })
      const report = await evaluate('new Promise(requestAnimationFrame).then(() => document.fonts.ready).then(() => (' + inspect + ')())')
      assert.equal(report.width, width)
      for (const issue of report.issues) {
        const key = path + ' ' + issue
        if (!findings.has(key)) findings.set(key, [])
        findings.get(key).push(width)
      }
    }
  }
  if (findings.size) assert.fail([...findings].map(([key, sizes]) => key + ' @ ' + sizes.join(',')).join('\n'))
}

test('NL/EN layout at ' + widths.length + ' widths on six routes', { timeout: 60000 }, async () => {
  const exe = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome',
    '/usr/bin/chromium'].find(path => path && existsSync(path))
  assert.ok(exe, 'Set CHROME_PATH to a Chromium browser')
  const profile = mkdtempSync(join(import.meta.dirname, '.chrome-'))
  const server = createServer(serve)
  let browser, cdp, timer
  const controller = new AbortController()
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    browser = spawn(exe, ['--headless=new', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--remote-debugging-port=0', '--user-data-dir=' + profile,
      'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
    const run = async () => {
      cdp = await connect(browser)
      await audit(cdp.send, 'http://127.0.0.1:' + server.address().port, controller.signal)
    }
    await Promise.race([run(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Chrome audit timed out')), 54000)
    })])
  } finally {
    clearTimeout(timer)
    controller.abort()
    server.close()
    server.closeAllConnections()
    if (browser?.pid && browser.exitCode === null) {
      const exited = once(browser, 'exit')
      cdp?.send('Browser.close').catch(() => {})
      const kill = setTimeout(() => browser.kill(), 1200)
      await exited
      clearTimeout(kill)
    }
    cdp?.socket.close()
    if (profile.startsWith(join(import.meta.dirname, '.chrome-')))
      rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
  }
})
