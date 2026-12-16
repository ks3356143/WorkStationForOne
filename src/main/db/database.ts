import { readdirSync, unlinkSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { quoteIdentifier } from './sql'
import { MIGRATIONS, type Migration } from './migrations'

export { MIGRATIONS }
export type { Migration }

export function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec('PRAGMA foreign_keys = ON;')
  db.exec('PRAGMA busy_timeout = 5000;')
  return db
}

export function userVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined
  return Number(row?.user_version ?? 0)
}

export function migrate(db: DatabaseSync, migrations: Migration[] = MIGRATIONS): number {
  let current = userVersion(db)
  const latest = migrations.reduce((max, migration) => Math.max(max, migration.version), 0)
  if (current > latest) {
    throw new Error(`数据库版本（v${current}）高于当前应用支持的 v${latest}，请升级应用后再打开`)
  }
  const pending = migrations
    .filter((migration) => migration.version > current)
    .sort((a, b) => a.version - b.version)
  if (pending.length === 0) return current

  // 迁移前留一份快照：本地库没有服务端兜底，schema 变更出错就是数据事故。
  backupBeforeMigrate(db, current)

  for (const migration of pending) {
    const fkOff = migration.foreignKeysOff === true
    // PRAGMA foreign_keys 只能在事务外切换；重建表时必须先关，否则 DROP 会级联删数据。
    if (fkOff) db.exec('PRAGMA foreign_keys = OFF')
    db.exec('BEGIN')
    try {
      db.exec(migration.sql)
      if (fkOff) {
        const violations = db.prepare('PRAGMA foreign_key_check').all()
        if (violations.length > 0) throw new Error('迁移后外键校验失败')
      }
      db.exec(`PRAGMA user_version = ${migration.version}`)
      db.exec('COMMIT')
      current = migration.version
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    } finally {
      if (fkOff) db.exec('PRAGMA foreign_keys = ON')
    }
  }

  return current
}

function backupBeforeMigrate(db: DatabaseSync, version: number): void {
  try {
    const row = db.prepare('PRAGMA database_list').all() as { name: string; file: string }[]
    const main = row.find((entry) => entry.name === 'main')
    if (!main?.file) return
    // 保留最近 3 份，避免备份无限增长。
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    db.exec(`VACUUM INTO ${quoteIdentifier(`${main.file}.v${version}-${stamp}.bak`)}`)
    pruneBackups(main.file)
  } catch (error) {
    // 备份失败不应阻断迁移，但要在日志里留痕。
    console.error('[db] 迁移前备份失败', error)
  }
}

function pruneBackups(file: string): void {
  const dir = dirname(file)
  const prefix = `${basename(file)}.v`
  // 版本号变长后字典序不再等于时间序（v10 会排在 v9 前面），按名称里的时间戳排
  const backups = readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.bak'))
    .map((name) => {
      const rest = name.slice(prefix.length, -'.bak'.length)
      const dash = rest.indexOf('-')
      const parsed = dash >= 0 ? Number.parseInt(rest.slice(0, dash), 10) : 0
      return {
        name,
        version: Number.isFinite(parsed) ? parsed : 0,
        stamp: dash >= 0 ? rest.slice(dash + 1) : rest
      }
    })
    .sort((a, b) => a.stamp.localeCompare(b.stamp) || a.version - b.version)
  for (const item of backups.slice(0, Math.max(0, backups.length - 3))) {
    unlinkSync(join(dir, item.name))
  }
}
