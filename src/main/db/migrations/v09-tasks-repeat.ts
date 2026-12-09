import type { Migration } from './types'

export const migration: Migration = {
  version: 9,
  sql: `
      ALTER TABLE tasks ADD COLUMN repeat TEXT
        CHECK (repeat IS NULL OR repeat IN ('daily', 'weekly', 'monthly'));
    `
}
