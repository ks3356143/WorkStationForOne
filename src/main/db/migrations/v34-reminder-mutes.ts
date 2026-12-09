import type { Migration } from './types'

export const migration: Migration = {
  // 提醒静音按「任务 + 本地日期」记录：同一天改时间也不再提醒，换天自动恢复。
  version: 34,
  sql: `
      CREATE TABLE reminder_mutes (
        task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (task_id, day)
      );

      CREATE INDEX idx_reminder_mutes_day ON reminder_mutes(day);
    `
}
