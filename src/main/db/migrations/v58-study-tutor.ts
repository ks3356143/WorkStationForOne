import type { Migration } from './types'

export const migration: Migration = {
  // 学习助手（学习模块内的纯文本辅导）：与工作 Agent 会话表完全隔离，只存文本问答，不存密钥与文件。
  version: 58,
  sql: `
      CREATE TABLE study_tutor_threads (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        subject TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX idx_study_tutor_threads_updated ON study_tutor_threads (updated_at DESC);
      CREATE TABLE study_tutor_messages (
        id TEXT PRIMARY KEY,
        thread_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (thread_id) REFERENCES study_tutor_threads (id) ON DELETE CASCADE
      );
      CREATE INDEX idx_study_tutor_messages_thread ON study_tutor_messages (thread_id, created_at);
    `
}
