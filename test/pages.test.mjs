import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const dist = resolve(import.meta.dirname, '../dist-pages')
const base = new URL('https://cheezcaake.github.io/mille-one/')

test('GitHub Pages demo stays under /mille-one/ and has no order flow', {
  skip: !existsSync(dist) && 'Run node build.mjs --pages first'
}, () => {
  const files = new Set(readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name).slice(dist.length + 1).replaceAll('\\', '/')))
  const read = file => readFileSync(join(dist, file), 'utf8')
  for (const file of ['.nojekyll', 'index.html', '404.html', 'nl/index.html', 'en/index.html']) {
    assert.ok(files.has(file), file)
  }

  function check(file, ref) {
    const url = new URL(ref, new URL(file, base))
    if (url.origin !== base.origin) return
    const target = decodeURIComponent(url.pathname.slice(base.pathname.length))
    assert.ok(url.pathname.startsWith(base.pathname), file + ' -> ' + ref)
    assert.ok(files.has(target + (url.pathname.endsWith('/') ? 'index.html' : '')), file + ' -> ' + ref)
  }

  for (const file of files) {
    assert.doesNotMatch(file, /(^|\/)(checkout|order)(\/|\.html$)/)
    if (!file.endsWith('.html')) continue
    const html = read(file)
    assert.match(html, /<meta name="robots" content="noindex\b/i, file)
    for (const [, ref] of html.matchAll(/\s(?:href|src|action|data-shot|poster)="([^"]*)"/g)) check(file, ref)
    for (const [, set] of html.matchAll(/\ssrcset="([^"]*)"/g)) {
      for (const item of set.split(',')) check(file, item.trim().split(/\s+/)[0])
    }
  }
  for (const [, ref] of read('site.css').matchAll(/url\(['"]?([^'")]+)['"]?\)/g)) check('site.css', ref)
  const manifest = JSON.parse(read('site.webmanifest'))
  assert.equal(manifest.start_url, base.pathname + 'nl/')
  assert.ok(manifest.icons.length)
  for (const icon of manifest.icons) check('site.webmanifest', icon.src)
  for (const lang of ['nl', 'en']) assert.ok(files.has('js/specs-' + lang + '.json'), lang)
})
