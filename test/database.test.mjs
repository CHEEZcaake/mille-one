import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openStore, checkPrivatePath } from '../server/database.mjs'
import { copyDatabase } from '../server/backup.mjs'

test('online backup restores committed changes, preserves privacy and never overwrites a file', async t => {
  const dir = mkdtempSync(join(import.meta.dirname, '.db-'))
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 4 }))
  const file = join(dir, 'source.sqlite'), backup = join(dir, 'backup.sqlite'), restored = join(dir, 'restored.sqlite')
  const db = openStore(file)
  let session
  try {
    session = db.session(null, true)
    session.state.favs = ['fanta-orange']
    db.write(() => db.save(session))
    assert.throws(() => db.write(() => {
      db.end(session.id)
      throw Error('rollback')
    }), /rollback/)
    await copyDatabase(file, backup)
    await assert.rejects(copyDatabase(file, backup), { code: 'EEXIST' })
    db.write(() => db.end(session.id))
    assert.throws(() => db.session(session.token, false), { status: 401 })
  } finally { db.close() }
  assert.equal(readFileSync(backup).includes(session.token), false)
  await copyDatabase(backup, restored)
  const copy = openStore(restored)
  try {
    assert.deepEqual(copy.session(session.token, false).state, session.state)
  } finally { copy.close() }
})

test('SQLite paths cannot be inside compiled or public assets', () => {
  for (const dir of ['public', 'dist', 'dist-server', 'dist-pages']) {
    assert.throws(() => checkPrivatePath(join(import.meta.dirname, '..', dir, 'data.sqlite')))
  }
})
