import type { Migration } from './types'

export const migration: Migration = {
  // 图片输入：消息只存私有目录里的引用，图片本体不落库。
  version: 40,
  sql: `
      ALTER TABLE agent_messages ADD COLUMN images_json TEXT;
    `
}
