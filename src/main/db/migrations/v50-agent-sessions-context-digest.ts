import type { Migration } from './types'

export const migration: Migration = {
  // 上下文工程：会话级滚动摘要（抽取式压缩），resume / 新回合时续摘要而非断片。
  version: 50,
  sql: `
      ALTER TABLE agent_sessions ADD COLUMN context_digest TEXT NOT NULL DEFAULT '';
    `
}
