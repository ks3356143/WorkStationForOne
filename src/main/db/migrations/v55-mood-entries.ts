import type { Migration } from './types'

export const migration: Migration = {
  // 每日心情/精力打卡：本地日期一天一条，可编辑；备注不落审计。
  version: 55,
  sql: `
      CREATE TABLE mood_entries (
        day TEXT PRIMARY KEY,
        mood INTEGER NOT NULL,
        energy INTEGER NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL
      );
    `
}
