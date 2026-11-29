import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { migrate, openDatabase } from './database'
import { TaskRepository } from './tasks'

const dirs: string[] = []

afterEach(() => {
  while (dirs.length) {
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})

describe('TaskRepository 清单名称', () => {
  it('返回含已删除任务清单在内的名称，供重命名碰撞检查', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wsfo-task-lists-'))
    dirs.push(dir)
    const db = openDatabase(join(dir, 'workstation.db'))
    migrate(db)
    const repo = new TaskRepository(db)
    repo.create({ title: 'a', list: '工作' })
    repo.create({ title: 'b', list: '工作' })
    const removed = repo.create({ title: 'c', list: '已删除' })
    repo.create({ title: 'd', list: '学习' })
    repo.create({ title: 'e', list: '   ' })
    repo.remove(removed.id)

    expect(repo.listNames()).toEqual(['学习', '工作', '已删除'])
    db.close()
  })
})
