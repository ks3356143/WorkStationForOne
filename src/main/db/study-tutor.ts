import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { runInTransaction } from './transaction'

export interface StudyTutorThreadRow {
  id: string
  title: string
  subject: string
  updatedAt: number
  messageCount: number
}

export interface StudyTutorMessageRow {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
}

interface ThreadDbRow {
  id: string
  title: string
  subject: string
  updated_at: number
  message_count?: number
}

interface MessageDbRow {
  id: string
  role: string
  content: string
  created_at: number
}

const MAX_TITLE = 24
const MAX_SUBJECT = 40
const MAX_CONTENT = 4_000

function toThread(row: ThreadDbRow): StudyTutorThreadRow {
  return {
    id: row.id,
    title: row.title,
    subject: row.subject,
    updatedAt: row.updated_at,
    messageCount: row.message_count ?? 0
  }
}

export class StudyTutorRepository {
  constructor(private readonly db: DatabaseSync) {}

  listThreads(): StudyTutorThreadRow[] {
    const rows = this.db
      .prepare(
        `SELECT t.id, t.title, t.subject, t.updated_at,
                (SELECT COUNT(*) FROM study_tutor_messages m WHERE m.thread_id = t.id) AS message_count
         FROM study_tutor_threads t
         ORDER BY t.updated_at DESC, t.created_at DESC
         LIMIT 50`
      )
      .all() as unknown as ThreadDbRow[]
    return rows.map(toThread)
  }

  findThread(id: string): StudyTutorThreadRow | undefined {
    const row = this.db
      .prepare(
        `SELECT t.id, t.title, t.subject, t.updated_at,
                (SELECT COUNT(*) FROM study_tutor_messages m WHERE m.thread_id = t.id) AS message_count
         FROM study_tutor_threads t WHERE t.id = ?`
      )
      .get(id) as ThreadDbRow | undefined
    return row ? toThread(row) : undefined
  }

  createThread(firstQuestion: string, subject = ''): StudyTutorThreadRow {
    const title = firstQuestion.trim().replace(/\s+/g, ' ').slice(0, MAX_TITLE) || '学习提问'
    const now = Date.now()
    const id = `tutor-${randomUUID()}`
    this.db
      .prepare(
        `INSERT INTO study_tutor_threads (id, title, subject, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, title, subject.trim().slice(0, MAX_SUBJECT), now, now)
    return {
      id,
      title,
      subject: subject.trim().slice(0, MAX_SUBJECT),
      updatedAt: now,
      messageCount: 0
    }
  }

  listMessages(threadId: string, limit = 100): StudyTutorMessageRow[] {
    const rows = this.db
      .prepare(
        `SELECT id, role, content, created_at FROM study_tutor_messages
         WHERE thread_id = ? ORDER BY created_at ASC, rowid ASC LIMIT ?`
      )
      .all(threadId, Math.min(Math.max(1, Math.trunc(limit)), 200)) as unknown as MessageDbRow[]
    return rows.map((row) => ({
      id: row.id,
      role: row.role === 'assistant' ? 'assistant' : 'user',
      content: row.content,
      createdAt: row.created_at
    }))
  }

  addMessage(threadId: string, role: 'user' | 'assistant', content: string): StudyTutorMessageRow {
    const clean = content.trim().slice(0, MAX_CONTENT)
    if (!clean) throw new TypeError('学习助手消息不能为空')
    if (role !== 'user' && role !== 'assistant') throw new TypeError('学习助手消息角色无效')
    if (!this.findThread(threadId)) throw new TypeError('学习助手会话不存在')
    const now = Date.now()
    const id = `msg-${randomUUID()}`
    runInTransaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO study_tutor_messages (id, thread_id, role, content, created_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(id, threadId, role, clean, now)
      this.db
        .prepare('UPDATE study_tutor_threads SET updated_at = ? WHERE id = ?')
        .run(now, threadId)
    })
    return { id, role, content: clean, createdAt: now }
  }

  removeThread(id: string): boolean {
    if (!this.findThread(id)) return false
    runInTransaction(this.db, () => {
      this.db.prepare('DELETE FROM study_tutor_messages WHERE thread_id = ?').run(id)
      this.db.prepare('DELETE FROM study_tutor_threads WHERE id = ?').run(id)
    })
    return true
  }
}
