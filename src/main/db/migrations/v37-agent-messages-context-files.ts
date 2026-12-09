import type { Migration } from './types'

export const migration: Migration = {
  // @ 文件上下文：消息只存工作区相对路径，文件内容不落库。
  version: 37,
  sql: `
      ALTER TABLE agent_messages ADD COLUMN context_files TEXT;
    `
}
