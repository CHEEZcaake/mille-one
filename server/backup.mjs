import { DatabaseSync, backup } from 'node:sqlite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkPrivatePath, databasePath, root } from './database.mjs'

// SQLite's backup API includes committed changes still in the WAL. Never overwrite an existing file.
export async function copyDatabase(source, destination) {
  checkPrivatePath(source)
  checkPrivatePath(destination)
  const db = new DatabaseSync(source, { readOnly: true })
  try {
    if (db.prepare('PRAGMA user_version').get().user_version !== 1) throw Error('Beklenmeyen şema sürümü')
    db.prepare('SELECT revision FROM sessions LIMIT 1').get()
    mkdirSync(dirname(destination), { recursive: true, mode: 0o700 })
    writeFileSync(destination, '', { flag: 'wx', mode: 0o600 })
    await backup(db, destination)
  } finally { db.close() }
  const check = new DatabaseSync(destination, { readOnly: true })
  try {
    if (check.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
        check.prepare('PRAGMA foreign_key_check').get()) throw Error('Kopya doğrulanamadı')
  } finally { check.close() }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077)
  const [restore, file] = process.argv.slice(2)
  if (restore && (restore !== '--restore' || !file)) throw Error('Geri yükleme için --restore <yedek> kullanın.')
  const dir = resolve(root, process.env.BACKUP_DIR || 'var/backups')
  const target = restore ? databasePath() : resolve(dir, 'mille-' + new Date().toISOString().replaceAll(':', '-') + '.sqlite')
  await copyDatabase(restore ? resolve(file) : databasePath(), target)
  console.log('Doğrulandı', target)
}
