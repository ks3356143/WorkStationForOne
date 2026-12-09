import type { Migration } from './types'

export const migration: Migration = {
  // 消息模型标签：记录产生该回复的真实模型；旧消息留空回退默认标签。
  version: 46,
  sql: `
      ALTER TABLE agent_messages ADD COLUMN model TEXT;
    `
}
