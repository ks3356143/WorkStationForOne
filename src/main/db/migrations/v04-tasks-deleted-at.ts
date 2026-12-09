import type { Migration } from './types'

export const migration: Migration = {
  // 软删：删除先打 deleted_at，撤销只需清空该列。
  version: 4,
  sql: `
      ALTER TABLE tasks ADD COLUMN deleted_at INTEGER;
      CREATE INDEX idx_tasks_live ON tasks(deleted_at, sort_order);
    `
}
