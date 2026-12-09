import type { Migration } from './types'

export const migration: Migration = {
  // 归档只影响列表可见性；消息、运行历史与工作区都不动，可随时取消。
  version: 33,
  sql: `
      ALTER TABLE agent_sessions ADD COLUMN archived INTEGER NOT NULL DEFAULT 0
        CHECK (archived IN (0, 1));
    `
}
