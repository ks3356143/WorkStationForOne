import type { Migration } from './types'

export const migration: Migration = {
  // 专注/番茄钟工时：专注段与休息段落库，任务实际工时按 task_id 汇总派生。
  version: 56,
  sql: `
      CREATE TABLE focus_sessions (
        id TEXT PRIMARY KEY,
        task_id TEXT,
        label TEXT NOT NULL,
        kind TEXT NOT NULL,
        minutes INTEGER NOT NULL,
        started_at INTEGER NOT NULL,
        completed_at INTEGER
      );
      CREATE INDEX idx_focus_task ON focus_sessions (task_id);
      CREATE INDEX idx_focus_started ON focus_sessions (started_at);
    `
}
