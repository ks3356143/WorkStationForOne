import type { Migration } from './types'

export const migration: Migration = {
  // 每个 Agent 会话自己的运行目录；空字符串表示尚未选择，不伪造默认路径。
  version: 21,
  sql: `
      ALTER TABLE agent_sessions ADD COLUMN workspace TEXT NOT NULL DEFAULT '';
    `
}
