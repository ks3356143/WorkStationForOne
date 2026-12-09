import type { Migration } from './types'

export const migration: Migration = {
  // 会话置顶只影响列表排序，不改变状态、消息或运行。
  version: 32,
  sql: `
      ALTER TABLE agent_sessions ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0
        CHECK (pinned IN (0, 1));
    `
}
