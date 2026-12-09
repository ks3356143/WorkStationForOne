import type { Migration } from './types'

export const migration: Migration = {
  // Codex 任意轮次分叉：消息记录所属 turn，会话记录待使用的 lastTurnId。
  version: 36,
  sql: `
      ALTER TABLE agent_sessions ADD COLUMN fork_turn_id TEXT;
      ALTER TABLE agent_messages ADD COLUMN turn_id TEXT;
    `
}
