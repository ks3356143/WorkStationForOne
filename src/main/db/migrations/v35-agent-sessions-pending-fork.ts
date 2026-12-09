import type { Migration } from './types'

export const migration: Migration = {
  // 下一次 --resume 是否要加 --fork-session；真分叉拿到新 CLI session id 后清除。
  version: 35,
  sql: `
      ALTER TABLE agent_sessions ADD COLUMN pending_fork INTEGER NOT NULL DEFAULT 0
        CHECK (pending_fork IN (0, 1));
    `
}
