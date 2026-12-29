import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MIGRATIONS, migrate, openDatabase, userVersion } from './database'
import { StudyTutorRepository } from './study-tutor'

const dirs: string[] = []

function tempDb() {
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-tutor-'))
  dirs.push(dir)
  return openDatabase(join(dir, 'workstation.db'))
}

afterEach(() => {
  while (dirs.length) {
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
})

describe('StudyTutorRepository · DB v58', () => {
  it('从 v57 升级到 v58 创建独立的学习助手表', () => {
    const db = tempDb()
    migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 57)
    )
    expect(userVersion(db)).toBe(57)
    expect(
      db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'study_tutor_%'").all()
    ).toEqual([])

    migrate(db)
    expect(userVersion(db)).toBe(58)
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE name LIKE 'study_tutor_%' ORDER BY name")
      .all() as Array<{ name: string }>
    expect(tables.map((t) => t.name)).toEqual(['study_tutor_messages', 'study_tutor_threads'])
    db.close()
  })

  it('创建会话（标题取首问摘要）、追加问答并读取按时间正序的历史', () => {
    const db = tempDb()
    migrate(db)
    const repo = new StudyTutorRepository(db)

    const thread = repo.createThread(
      '这是一段比较长的第一个问题用来验证标题会被截断到二十字以内',
      '数学'
    )
    expect(thread.title.length).toBeLessThanOrEqual(24)
    expect(thread.subject).toBe('数学')

    repo.addMessage(thread.id, 'user', '问题1')
    repo.addMessage(thread.id, 'assistant', '回答1')
    repo.addMessage(thread.id, 'user', '追问2')

    const messages = repo.listMessages(thread.id)
    expect(messages.map((m) => m.content)).toEqual(['问题1', '回答1', '追问2'])
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user'])

    const list = repo.listThreads()
    expect(list).toHaveLength(1)
    expect(list[0].id).toBe(thread.id)
    expect(list[0].messageCount).toBe(3)
    db.close()
  })

  it('删除会话时同一事务清理所属消息，其它会话不受影响；空内容消息拒绝写入', () => {
    const db = tempDb()
    migrate(db)
    const repo = new StudyTutorRepository(db)
    const a = repo.createThread('A', '')
    const b = repo.createThread('B', '')
    repo.addMessage(a.id, 'user', 'a1')
    repo.addMessage(b.id, 'user', 'b1')

    expect(() => repo.addMessage(a.id, 'user', '   ')).toThrow(TypeError)
    expect(repo.removeThread(a.id)).toBe(true)
    expect(repo.removeThread(a.id)).toBe(false)
    expect(repo.listThreads().map((t) => t.id)).toEqual([b.id])
    expect(repo.listMessages(a.id)).toEqual([])
    expect(repo.listMessages(b.id).map((m) => m.content)).toEqual(['b1'])
    db.close()
  })
})
