import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { backupDirFor, backupFileName, createBackup, listBackups, pruneBackups } from './backup'
import { migrate, openDatabase } from './database'

const dirs: string[] = []
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-backup-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('backupFileName', () => {
  it('文件名带本地时间戳且定长', () => {
    const name = backupFileName(new Date(2026, 9, 28, 9, 5, 3))
    expect(name).toBe('workstation-20261028-090503.db')
    expect(name).toHaveLength('workstation-20261028-090503.db'.length)
  })
})

describe('backupDirFor', () => {
  it('Windows 路径也能正确取目录', () => {
    expect(backupDirFor(String.raw`C:\data\workstation.db`)).toBe(String.raw`C:\data\backups`)
    // 应用只跑 Windows，路径语义按 win32；不额外断言 POSIX 行为
  })
})

describe('createBackup', () => {
  it('同一秒内重复备份自动加后缀，不覆盖已有文件', () => {
    const dir = tempDir()
    const dbFile = join(dir, 'workstation.db')
    const db = openDatabase(dbFile)
    migrate(db)
    const backupDir = join(dir, 'backups')
    const now = new Date(2026, 9, 28, 9, 5, 3)

    const first = createBackup(db, backupDir, now)
    const second = createBackup(db, backupDir, now)
    expect(first).not.toBe(second)
    expect(existsSync(first)).toBe(true)
    expect(existsSync(second)).toBe(true)
    expect(second.endsWith('-2.db')).toBe(true)
    db.close()
  })
})

describe('listBackups / pruneBackups', () => {
  const make = (dir: string, names: string[]) => {
    for (const name of names) writeFileSync(join(dir, name), 'x')
  }

  it('只认备份文件，按时间排序', () => {
    const dir = tempDir()
    make(dir, ['workstation-20261028-090503.db', 'workstation-20261027-090503.db', 'other.txt'])
    expect(listBackups(dir)).toEqual([
      'workstation-20261027-090503.db',
      'workstation-20261028-090503.db'
    ])
  })

  it('不把非标准命名的文件当备份，裁剪也不会删它们', () => {
    const dir = tempDir()
    make(dir, ['workstation-20261028-090503.db', 'workstation-notes.db', 'workstation-backup.db'])
    expect(listBackups(dir)).toEqual(['workstation-20261028-090503.db'])
    pruneBackups(dir, 0)
    expect(existsSync(join(dir, 'workstation-notes.db'))).toBe(true)
    expect(existsSync(join(dir, 'workstation-backup.db'))).toBe(true)
  })

  it('超出保留份数时删最旧的', () => {
    const dir = tempDir()
    const names = Array.from({ length: 5 }, (_, index) => `workstation-2026102${index}-090503.db`)
    make(dir, names)
    const removed = pruneBackups(dir, 2)
    expect(removed).toEqual(names.slice(0, 3))
    expect(readdirSync(dir).sort()).toEqual(names.slice(3))
  })

  it('目录不存在时返回空，不抛错', () => {
    expect(listBackups(join(tmpdir(), 'wsfo-not-exist-xyz'))).toEqual([])
  })
})
