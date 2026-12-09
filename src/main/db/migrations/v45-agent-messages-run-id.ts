import type { Migration } from './types'

export const migration: Migration = {
  // 回合改动复盘：助手消息关联产生它的运行，用于匹配检查点。
  version: 45,
  sql: `
      ALTER TABLE agent_messages ADD COLUMN run_id TEXT;
    `
}
