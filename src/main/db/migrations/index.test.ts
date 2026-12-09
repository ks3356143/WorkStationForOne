import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MIGRATIONS as fromDatabase } from '../database'
import { MIGRATIONS } from './index'

const dir = new URL('.', import.meta.url)

describe('迁移 registry', () => {
  it('版本号从 1 起连续、唯一且已排序', () => {
    const versions = MIGRATIONS.map((migration) => migration.version)
    expect(versions).toEqual(Array.from({ length: versions.length }, (_, index) => index + 1))
  })

  it('每个版本一个文件，文件名与文件内版本号一致', () => {
    const files = readdirSync(dir)
      .filter((name) => /^v\d{2}-[a-z0-9-]+\.ts$/.test(name))
      .sort()
    expect(files.length).toBe(MIGRATIONS.length)
    files.forEach((name, index) => {
      const source = readFileSync(new URL(name, dir), 'utf8')
      const declared = source.match(/version:\s*(\d+)/)
      expect(declared, `${name} 缺少 version`).not.toBeNull()
      expect(Number(declared?.[1]), name).toBe(MIGRATIONS[index].version)
      expect(source, name).toContain('export const migration')
    })
  })

  it('每条迁移都带非空 SQL', () => {
    for (const migration of MIGRATIONS) {
      expect(migration.sql.trim().length, `v${migration.version}`).toBeGreaterThan(0)
    }
  })

  it('database.ts 继续导出同一份迁移表', () => {
    expect(fromDatabase).toBe(MIGRATIONS)
  })
})
