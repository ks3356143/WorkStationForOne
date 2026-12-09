import type { Migration } from './types'

export const migration: Migration = {
  version: 10,
  sql: `
      ALTER TABLE tasks ADD COLUMN parent_id TEXT;
      CREATE INDEX idx_tasks_parent ON tasks(parent_id);
    `
}
